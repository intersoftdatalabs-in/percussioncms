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
package com.percussion.xmldom;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.io.File;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.io.TempDir;

/**
 * Guards the {@code paths.hardcoded_sep} adjudication in {@link
 * PSXmlDomUtils#getFullStyleName(String, String)} (issue #9680, system twin of #9642): the '/'
 * joins a {@code file:} URI stylesheet spec (URIs always use '/'), never an OS filesystem path
 * built in this method. Downstream consumers ({@code PSXdTransformDom}/{@code
 * PSXdTransformDomToText}) strip the {@code file:} prefix and resolve the remainder under the Rx
 * directory via {@code new File(PSServer.getRxDir(), spec.substring(5))}, which accepts '/' as a
 * separator on Windows and Unix alike, so the spec stays portable without {@code File.separator}
 * (which would corrupt the URI on Windows).
 */
class PSXmlDomUtilsFullStyleNameTest {

  @Test
  void plainStylesheetIsJoinedUnderCurrentApplicationAsFileUri() {
    assertEquals(
        "file:MyApp/style.xsl", PSXmlDomUtils.getFullStyleName("style.xsl", "MyApp"));
  }

  @Test
  void crossApplicationStylesheetSkipsDotDotPrefix() {
    assertEquals(
        "file:OtherApp/style.xsl",
        PSXmlDomUtils.getFullStyleName("../OtherApp/style.xsl", "MyApp"));
  }

  @Test
  void nestedStylesheetKeepsLogicalSlashSeparators() {
    assertEquals(
        "file:MyApp/sub/dir/style.xsl",
        PSXmlDomUtils.getFullStyleName("sub/dir/style.xsl", "MyApp"));
  }

  @Test
  void fileUriSpecResolvesUnderRxDirOnEveryPlatform(@TempDir Path rxDir) {
    // Mirror the downstream consumer: new File(rxDir, spec.substring(5)) must land on the
    // same normalized path as the segment-wise Path resolution, on Windows and Unix alike.
    String plain = PSXmlDomUtils.getFullStyleName("style.xsl", "MyApp");
    File plainFile = new File(rxDir.toFile(), plain.substring("file:".length()));
    assertEquals(
        rxDir.resolve("MyApp").resolve("style.xsl").toAbsolutePath().normalize(),
        plainFile.toPath().toAbsolutePath().normalize());

    String crossApp = PSXmlDomUtils.getFullStyleName("../OtherApp/style.xsl", "MyApp");
    File crossFile = new File(rxDir.toFile(), crossApp.substring("file:".length()));
    assertEquals(
        rxDir.resolve("OtherApp").resolve("style.xsl").toAbsolutePath().normalize(),
        crossFile.toPath().toAbsolutePath().normalize());
  }

  @Test
  void sourceKeepsHardcodedSepAdjudicationMarker() throws Exception {
    // Issue #9680: the '/' join builds a file: URI spec, not an OS path; pin the in-source
    // suppression marker adjacent to its sink so a portability sweep cannot strip it and
    // re-introduce the preexisting paths.hardcoded_sep row.
    List<String> lines = Files.readAllLines(locateSource());
    int markers = 0;
    for (int i = 0; i < lines.size(); i++) {
      if (!lines.get(i).contains("mkd-code-review[paths.hardcoded_sep]")) {
        continue;
      }
      markers++;
      int end = Math.min(i + 5, lines.size());
      String window = String.join("\n", lines.subList(i, end));
      assertTrue(
          window.contains("\"file:\" + appName"),
          "marker at line " + (i + 1) + " is not adjacent to the file: URI sink: " + window);
    }
    assertEquals(1, markers, "the getFullStyleName file: URI sink must keep its marker");
  }

  private static Path locateSource() {
    Path moduleRel =
        Path.of(
            "src", "main", "java", "com", "percussion", "xmldom", "PSXmlDomUtils.java");
    Path rootRel = Path.of("system").resolve(moduleRel);
    Path dir = Path.of(System.getProperty("user.dir")).toAbsolutePath();
    while (dir != null) {
      Path moduleCandidate = dir.resolve(moduleRel);
      if (Files.isRegularFile(moduleCandidate)) {
        return moduleCandidate;
      }
      Path rootCandidate = dir.resolve(rootRel);
      if (Files.isRegularFile(rootCandidate)) {
        return rootCandidate;
      }
      dir = dir.getParent();
    }
    throw new IllegalStateException("PSXmlDomUtils.java not found under user.dir");
  }
}
