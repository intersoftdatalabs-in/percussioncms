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
package com.percussion.i18n;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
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
 * Visual canvas widget duplicate + cross-region move keys for issue #9370 (parent #8960).
 *
 * <p>{@code assembly/messages.ts} adds the page-panel duplicate/move labels and announcements;
 * {@code design/messages.ts} adds the template-layout duplicate action. Destination
 * select/button copy reuses cataloged design keys. This test pins the nine new tuids:
 * exactly one {@code <tu>} each, an {@code en-us} segment matching the TypeScript fallback,
 * non-blank segments for all 21 ship-matrix locales, and preserved {@code {0}/{1}}
 * placeholders.</p>
 */
public class PSVisualCanvasWidgetDuplicateMoveKeysTmxTest {

  /** The nine #9370 tuids (English suffix matching the TS fallback text). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.assembly@Duplicate",
          "perc.ui.assembly@Duplicate {0}",
          "perc.ui.assembly@Move {0} to region {1}",
          "perc.ui.assembly@Widget {0} moved to region {1}.",
          "perc.ui.assembly@Widget {0} duplicated.",
          "perc.ui.assembly@Drag to reorder or move to another region",
          "perc.ui.design.modern@Duplicate widget",
          "perc.ui.design.modern@Duplicate widget {0}",
          "perc.ui.design.modern@Widget {0} duplicated.");

  /** Ship-matrix locales stored per key: en-us source plus the 21 translated locales. */
  private static final Set<String> EXPECTED_LANGS =
      Set.of(
          "en-us", "de", "it", "es", "fr", "he", "hi", "ar", "bn", "ja-jp", "nb", "nl", "pl",
          "pt", "ru", "sv", "tr", "uk", "zh-cn", "te", "zh-tw", "lou");

  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  @Test
  public void widgetDuplicateMoveKeys_areRegisteredWithFullShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertNotNull(segsByTuid, "CmsUi.tmx not found");
    List<String> offenders = new ArrayList<>();
    for (String tuid : EXPECTED_TUIDS) {
      Map<String, String> segs = segsByTuid.get(tuid);
      String english = tuid.substring(tuid.indexOf('@') + 1);
      if (segs == null || segs.isEmpty()) {
        offenders.add(tuid + " (missing)");
        continue;
      }
      if (!EXPECTED_LANGS.equals(segs.keySet())) {
        offenders.add(tuid + " (locale matrix differs: " + segs.keySet() + ")");
      }
      if (!english.equals(segs.get("en-us"))) {
        offenders.add(tuid + " (en-us differs from TS fallback)");
      }
      for (Map.Entry<String, String> seg : segs.entrySet()) {
        if (seg.getValue() == null || seg.getValue().isBlank()) {
          offenders.add(tuid + " [" + seg.getKey() + "] blank");
        } else if (!placeholderTokens(english).equals(placeholderTokens(seg.getValue()))) {
          offenders.add(tuid + " [" + seg.getKey() + "] placeholder mismatch");
        }
      }
    }
    assertTrue(offenders.isEmpty(), "#9370 duplicate/move keys incomplete: " + offenders);
  }

  private static List<String> placeholderTokens(String seg) {
    List<String> tokens = new ArrayList<>();
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    Collections.sort(tokens);
    return tokens;
  }

  private static Map<String, Map<String, String>> loadSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!EXPECTED_TUIDS.contains(tuid)) {
        continue;
      }
      Map<String, String> segs = segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (!lang.isEmpty() && segNodes.getLength() > 0) {
          segs.put(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSVisualCanvasWidgetDuplicateMoveKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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

  private static Document parse(Path file) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setNamespaceAware(true);
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var in = Files.newInputStream(file)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttribute("xml:lang");
    if ((lang == null || lang.isEmpty())
        && tuv.hasAttributeNS("http://www.w3.org/XML/1998/namespace", "lang")) {
      lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    }
    return lang == null ? "" : lang;
  }

  private static String normalizeLang(String lang) {
    return (lang == null ? "" : lang).trim().replace('_', '-').toLowerCase(Locale.ROOT);
  }
}
