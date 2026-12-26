/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.sitemanage.importer.theme;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.percussion.sitemanage.importer.IPSSiteImportLogger;
import com.percussion.sitemanage.importer.IPSSiteImportLogger.PSLogObjectType;
import com.percussion.sitemanage.importer.PSSiteImportLogger;
import com.percussion.utils.types.PSPair;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Hermetic unit tests for {@link PSCSSParser} (issue #9200).
 *
 * <p>This file was previously a a disabled migration stub placeholder. The
 * tests use a JUnit {@code @TempDir} theme root and a stub {@link IPSFileDownloader}, so inline
 * CSS rewriting, on-disk CSS rewriting, and {@code @import} following all run offline. Path
 * injection behavior of the private file sinks is covered separately by {@code
 * PSCSSParserPathInjectionTest}.
 */
class PSCSSParserTest {

  private static final String SITE_URL = "http://www.percussion.com";
  private static final String SITE_NAME = "www.percussion.com";
  private static final String THEME_ROOT_URL = "/web_resources/themes/www.percussion.com";

  @TempDir Path themeRoot;

  private PSCSSParser newParser() {
    return newParser(new PSSiteImportLogger(PSLogObjectType.SITE));
  }

  private PSCSSParser newParser(IPSSiteImportLogger logger) {
    return new PSCSSParser(SITE_NAME, themeRoot.toString(), THEME_ROOT_URL, logger);
  }

  @Test
  void constructorRejectsNullArguments() {
    IPSSiteImportLogger logger = mock(IPSSiteImportLogger.class);

    assertThrows(
        NullPointerException.class,
        () -> new PSCSSParser(null, themeRoot.toString(), THEME_ROOT_URL, logger));
    assertThrows(
        NullPointerException.class,
        () -> new PSCSSParser(SITE_NAME, null, THEME_ROOT_URL, logger));
    assertThrows(
        NullPointerException.class, () -> new PSCSSParser(SITE_NAME, themeRoot.toString(), null, logger));
    assertThrows(
        NullPointerException.class,
        () -> new PSCSSParser(SITE_NAME, themeRoot.toString(), THEME_ROOT_URL, null));
  }

  @Test
  void parseInlineCssRewritesRelativeUrlAndRecordsDownload() {
    var parser = newParser();

    var result = parser.parse(SITE_URL, "a { background: url(images/bullet.png); }");

    String converted = THEME_ROOT_URL + "/import/www.percussion.com/images/bullet.png";
    assertEquals("a { background: url(" + converted + "); }", result.getSecond());
    String fullUrl = "http://www.percussion.com/images/bullet.png";
    assertTrue(result.getFirst().containsKey(fullUrl), result.getFirst().toString());
    assertTrue(
        Path.of(result.getFirst().get(fullUrl))
            .endsWith(Path.of("import", "www.percussion.com", "images", "bullet.png")));
  }

  @Test
  void parseInlineCssLeavesAbsoluteUrlUnchangedButRecordsDownload() {
    var parser = newParser();
    String absolute = "http://cdn.example.com/images/logo.png";

    var result = parser.parse(SITE_URL, "a { background: url(" + absolute + "); }");

    assertEquals("a { background: url(" + absolute + "); }", result.getSecond());
    assertTrue(result.getFirst().containsKey(absolute), result.getFirst().toString());
    assertTrue(
        Path.of(result.getFirst().get(absolute))
            .endsWith(Path.of("import", "cdn.example.com", "images", "logo.png")));
  }

  @Test
  void parseInlineCssWithoutUrlsReturnsTextUnchanged() {
    var parser = newParser();

    var result = parser.parse(SITE_URL, "a { color: red; }");

    assertEquals("a { color: red; }", result.getSecond());
    assertTrue(result.getFirst().isEmpty());
  }

  @Test
  void parseInlineCssFollowsImportThroughStubDownloader() throws Exception {
    var parser = newParser();
    IPSFileDownloader downloader = mock(IPSFileDownloader.class);
    when(downloader.downloadFile(anyString(), anyString()))
        .thenAnswer(
            invocation -> {
              String destination = invocation.getArgument(1);
              Path target = Path.of(destination);
              Files.createDirectories(target.getParent());
              Files.writeString(target, "b { background: url(bg.png); }");
              return new PSPair<>(true, "downloaded");
            });
    parser.setFileDownloader(downloader);

    var result = parser.parse(SITE_URL, "@import \"extra.css\";");

    String convertedImport =
        THEME_ROOT_URL + "/import/www.percussion.com/extra.css";
    assertEquals("@import \"" + convertedImport + "\";", result.getSecond());
    // The imported stylesheet was recursively processed, so its background image is recorded.
    assertTrue(
        result.getFirst().keySet().stream().anyMatch(key -> key.endsWith("/bg.png")),
        result.getFirst().toString());
  }

  @Test
  void parseCssFilesRewritesCssFileOnDiskUnderThemeRoot() throws Exception {
    Path cssFile = themeRoot.resolve("main.css");
    Files.writeString(cssFile, "a { background: url(images/pic.png); }");

    var parser = newParser();
    Map<String, String> images = parser.parse(Map.of(SITE_URL + "/main.css", cssFile.toString()));

    String converted = THEME_ROOT_URL + "/import/www.percussion.com/images/pic.png";
    assertEquals("a { background: url(" + converted + "); }", Files.readString(cssFile));
    assertTrue(
        images.containsKey("http://www.percussion.com/images/pic.png"), images.toString());
  }

  @Test
  void parseCssFilesWithMissingFileLogsErrorAndReturnsNoImages() {
    var parser = newParser();
    var logger = new PSSiteImportLogger(PSLogObjectType.SITE);
    parser = newParser(logger);
    String missing = themeRoot.resolve("missing.css").toString();

    Map<String, String> images = parser.parse(Map.of(SITE_URL + "/missing.css", missing));

    assertTrue(images.isEmpty());
    assertTrue(logger.getLog().contains("Error loading " + missing));
  }
}
