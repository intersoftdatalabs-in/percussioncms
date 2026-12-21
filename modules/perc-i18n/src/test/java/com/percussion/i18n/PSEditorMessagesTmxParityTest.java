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
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Parity guard between Content Editor TypeScript message keys ({@code
 * WebUI/src/main/ts/editor/messages.ts}, {@code perc.ui.editor@...}) and {@code CmsUi.tmx}
 * (issue #8648, parent #4530), following {@code PSAssemblyMessagesTmxParityTest} /
 * {@code PSExplorerMessagesTmxParityTest}.
 *
 * <p>Asserts every {@code perc.ui.editor@} key defined in {@code messages.ts} is cataloged in
 * {@code CmsUi.tmx} exactly once with a matching {@code en-us} source segment. This is an
 * English-catalog parity guard only: non-en locales back-fill later via {@code
 * i18n_translate.py}, so no non-en (or {@code lou}) segment is required here.
 *
 * <p>Also asserts every {@code perc.ui.editor@} key defined in {@code editorPageMetadata.ts}
 * (issue #8729: Page Summary, SEO, Tags And Categories, Calendar, Additional Code) is cataloged
 * the same way, so that file cannot drift from the TMX catalog.
 */
public class PSEditorMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.editor@";
  private static final Pattern DOUBLE_QUOTED_KEY =
      Pattern.compile("\"(perc\\.ui\\.editor@[^\"]+)\"");
  private static final Pattern SINGLE_QUOTED_KEY =
      Pattern.compile("'(perc\\.ui\\.editor@[^']+)'");

  @Test
  public void allEditorKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path messagesTs = resolveEditorMessagesTs();
    assertNotNull(messagesTs, "WebUI/src/main/ts/editor/messages.ts not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractEditorKeys(Files.readString(messagesTs, StandardCharsets.UTF_8));
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.editor@ keys in editor/messages.ts");
    assertEditorKeysCataloged(tsKeys, cmsUi);
  }

  @Test
  public void allEditorPageMetadataKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path metadataTs = resolveEditorPageMetadataTs();
    assertNotNull(metadataTs, "WebUI/src/main/ts/editor/editorPageMetadata.ts not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys =
        extractEditorKeys(Files.readString(metadataTs, StandardCharsets.UTF_8));
    assertFalse(
        tsKeys.isEmpty(), "Expected perc.ui.editor@ keys in editor/editorPageMetadata.ts");
    assertTrue(
        tsKeys.contains(PREFIX + "Page Summary")
            && tsKeys.contains(PREFIX + "SEO")
            && tsKeys.contains(PREFIX + "Tags And Categories")
            && tsKeys.contains(PREFIX + "Calendar")
            && tsKeys.contains(PREFIX + "Additional Code"),
        "Expected the #8729 editorPageMetadata.ts keys in editor/editorPageMetadata.ts: "
            + tsKeys);
    assertEditorKeysCataloged(tsKeys, cmsUi);
  }

  private static void assertEditorKeysCataloged(Set<String> tsKeys, Path cmsUi) throws Exception {
    Map<String, List<String>> enSegsByTuid = loadEditorEnSegments(parse(cmsUi));
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : tsKeys) {
      collectKeyMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    assertTrue(missing.isEmpty(), "CmsUi.tmx missing perc.ui.editor@ keys: " + missing);
    assertTrue(
        mismatched.isEmpty(), "CmsUi.tmx en-us segments differ from messages.ts: " + mismatched);
  }

  private static Map<String, List<String>> loadEditorEnSegments(Document doc) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      collectEnglishSegments(tu, enSegs);
    }
    return enSegsByTuid;
  }

  private static void collectEnglishSegments(Element tu, List<String> enSegs) {
    NodeList tuvs = tu.getElementsByTagName("tuv");
    for (int j = 0; j < tuvs.getLength(); j++) {
      Element tuv = (Element) tuvs.item(j);
      if (!"en-us".equals(tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT))) {
        continue;
      }
      NodeList segs = tuv.getElementsByTagName("seg");
      if (segs.getLength() > 0) {
        enSegs.add(segs.item(0).getTextContent());
      }
    }
  }

  private static void collectKeyMismatch(
      String tuid, List<String> enSegs, List<String> missing, List<String> mismatched) {
    if (enSegs == null || enSegs.isEmpty()) {
      missing.add(tuid);
      return;
    }
    String expectedEn = tuid.substring(PREFIX.length());
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      mismatched.add(tuid + " -> " + enSegs);
    }
  }

  private static Set<String> extractEditorKeys(String source) {
    Set<String> keys = new LinkedHashSet<>();
    Matcher doubleMatcher = DOUBLE_QUOTED_KEY.matcher(source);
    while (doubleMatcher.find()) {
      keys.add(doubleMatcher.group(1));
    }
    Matcher singleMatcher = SINGLE_QUOTED_KEY.matcher(source);
    while (singleMatcher.find()) {
      keys.add(singleMatcher.group(1));
    }
    return keys;
  }

  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (var in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /**
   * Resolve {@code WebUI/src/main/ts/editor/<fileName>} portably: walk up from the process
   * working directory (Maven surefire runs with the module dir as CWD), then fall back to the
   * classpath TMX location and module-relative candidates. All joins use {@link Path#resolve}
   * so the test runs on Windows, Linux, and macOS.
   */
  private static Path resolveEditorMessagesTs() throws URISyntaxException {
    return resolveEditorTsFile("messages.ts");
  }

  private static Path resolveEditorPageMetadataTs() throws URISyntaxException {
    return resolveEditorTsFile("editorPageMetadata.ts");
  }

  private static Path resolveEditorTsFile(String fileName) throws URISyntaxException {
    Path rel = Paths.get("WebUI", "src", "main", "ts", "editor", fileName);
    Path dir = Paths.get("").toAbsolutePath().normalize();
    for (int i = 0; i < 4 && dir != null; i++) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    URL url = PSEditorMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path tmx = Paths.get(url.toURI());
      Path root = tmx;
      for (int i = 0; i < 6 && root != null; i++) {
        root = root.getParent();
      }
      if (root != null) {
        Path candidate = root.resolve(rel);
        if (Files.isRegularFile(candidate)) {
          return candidate;
        }
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("..", "..", "WebUI", "src", "main", "ts", "editor", fileName),
          Paths.get("WebUI", "src", "main", "ts", "editor", fileName),
        };
    for (Path candidate : candidates) {
      Path abs = candidate.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSEditorMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }
}
