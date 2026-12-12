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

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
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
 * Automated parity guard between Content Explorer TypeScript message keys ({@code
 * WebUI/src/main/ts/contentExplorer/messages.ts}) and {@code CmsUi.tmx} (issue #8071, parent
 * #4530).
 *
 * <p>Asserts zero uncataloged {@code perc.ui.explorer@} keys, zero duplicate {@code tuid} entries,
 * and matching {@code en-us} source segments for every key defined in {@code messages.ts}.
 */
public class PSExplorerMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.explorer@";
  private static final Pattern DOUBLE_QUOTED_KEY =
      Pattern.compile("\"(perc\\.ui\\.explorer@[^\"]+)\"");
  private static final Pattern SINGLE_QUOTED_KEY =
      Pattern.compile("'(perc\\.ui\\.explorer@[^']+)'");
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^}]+\\}");

  @Test
  public void allContentExplorerKeys_areCatalogedInCmsUiTmx() throws Exception {
    Path messagesTs = resolveExplorerMessagesTs();
    assertNotNull(messagesTs, "WebUI/src/main/ts/contentExplorer/messages.ts not found");

    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Set<String> tsKeys = extractExplorerKeys(Files.readString(messagesTs, StandardCharsets.UTF_8));
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.explorer@ keys in messages.ts");

    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    Map<String, String> louSegByTuid = new LinkedHashMap<>();
    Map<String, Map<String, String>> nonEnSegsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      Map<String, String> nonEnSegs =
          nonEnSegsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() == 0) {
          continue;
        }
        String text = segs.item(0).getTextContent();
        if ("en-us".equals(lang)) {
          enSegs.add(text);
        } else {
          nonEnSegs.put(lang, text);
          if ("lou".equals(lang)) {
            louSegByTuid.put(tuid, text);
          }
        }
      }
    }

    List<String> missing = new ArrayList<>();
    List<String> mismatchedOrDuplicate = new ArrayList<>();
    List<String> missingLou = new ArrayList<>();
    List<String> placeholderMismatches = new ArrayList<>();

    for (String tuid : tsKeys) {
      String expectedEn = tuid.substring(PREFIX.length());
      List<String> enSegs = enSegsByTuid.get(tuid);
      if (enSegs == null || enSegs.isEmpty()) {
        missing.add(tuid);
        continue;
      }
      if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
        mismatchedOrDuplicate.add(tuid + " -> " + enSegs);
      }
      String lou = louSegByTuid.get(tuid);
      if (lou == null || lou.isBlank()) {
        missingLou.add(tuid);
      }
      List<String> expectedPlaceholders = extractPlaceholders(expectedEn);
      if (!expectedPlaceholders.isEmpty()) {
        for (Map.Entry<String, String> entry :
            nonEnSegsByTuid.getOrDefault(tuid, Map.of()).entrySet()) {
          List<String> actualPlaceholders = extractPlaceholders(entry.getValue());
          if (!expectedPlaceholders.equals(actualPlaceholders)) {
            placeholderMismatches.add(
                tuid
                    + " ["
                    + entry.getKey()
                    + "] expected="
                    + expectedPlaceholders
                    + " actual="
                    + actualPlaceholders);
          }
        }
      }
    }

    assertTrue(
        missing.isEmpty(),
        "Uncataloged perc.ui.explorer@ keys in messages.ts missing from CmsUi.tmx: " + missing);
    assertTrue(
        mismatchedOrDuplicate.isEmpty(),
        "Duplicate or mismatched en-us <seg> for perc.ui.explorer@ keys: "
            + mismatchedOrDuplicate);
    assertTrue(
        missingLou.isEmpty(),
        "perc.ui.explorer@ keys missing lou draft <seg> in CmsUi.tmx: " + missingLou);
    assertTrue(
        placeholderMismatches.isEmpty(),
        "Translated perc.ui.explorer@ segments altered interpolation placeholders: "
            + placeholderMismatches);
  }

  private static List<String> extractPlaceholders(String text) {
    List<String> tokens = new ArrayList<>();
    Matcher m = PLACEHOLDER.matcher(text);
    while (m.find()) {
      tokens.add(m.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  private static Set<String> extractExplorerKeys(String source) {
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

  private static Path resolveExplorerMessagesTs() {
    Path rel = Paths.get("WebUI", "src", "main", "ts", "contentExplorer", "messages.ts");
    Path dir = Paths.get("").toAbsolutePath().normalize();
    for (int i = 0; i < 4 && dir != null; i++) {
      Path candidate = dir.resolve(rel);
      if (Files.isRegularFile(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    return null;
  }

  private static Path resolveCmsUiTmx() {
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx")
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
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
}
