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
import java.util.LinkedHashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Active Assembly live-preview viewport + override undo/redo keys for issue #9244
 * (parent #8960).
 *
 * <p>{@code assembly/messages.ts} adds {@code OVERRIDE_UNDO_ARIA} and {@code OVERRIDE_REDO_ARIA};
 * the visible Undo/Redo text and viewport preset labels reuse the cataloged design keys, so
 * this test pins only the two new {@code perc.ui.assembly@} keys: exactly one {@code <tu>} each,
 * an {@code en-us} segment matching the TypeScript fallback, and a non-empty segment for
 * every ship-matrix locale (21 non-English locales, {@code lou} included via the Creole draft
 * pass) so the 21-locale parity claim is verified, not assumed.</p>
 */
public class PSAssemblyViewportUndoKeysTmxTest {

  /** English fallback text for every new {@code perc.ui.assembly@} key (#9244). */
  private static final Set<String> EXPECTED_ENGLISH =
      Set.of("Undo last page override change", "Redo page override change");

  /** Ship-matrix locales stored per key: en-us source plus the 21 translated locales. */
  private static final Set<String> EXPECTED_LANGS =
      Set.of(
          "en-us", "de", "it", "es", "fr", "he", "hi", "ar", "bn", "ja-jp", "nb", "nl", "pl",
          "pt", "ru", "sv", "tr", "uk", "zh-cn", "te", "zh-tw", "lou");

  @Test
  public void assemblyViewportUndoKeys_areRegisteredWithFullShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertNotNull(segsByTuid, "CmsUi.tmx not found");
    for (String english : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.assembly@" + english;
      Map<String, String> segs = segsByTuid.get(tuid);
      assertTrue(segs != null && !segs.isEmpty(), "CmsUi.tmx missing assembly key: " + tuid);
      assertEquals(
          EXPECTED_LANGS, segs.keySet(), "CmsUi.tmx locale matrix differs for key: " + tuid);
      assertEquals(english, segs.get("en-us"), "en-us seg differs from TS fallback: " + tuid);
      for (Map.Entry<String, String> seg : segs.entrySet()) {
        assertTrue(
            seg.getValue() != null && !seg.getValue().isBlank(),
            "CmsUi.tmx blank seg for " + tuid + " [" + seg.getKey() + "]");
      }
    }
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
      if (!EXPECTED_ENGLISH.stream().anyMatch(e -> tuid.equals("perc.ui.assembly@" + e))) {
        continue;
      }
      Map<String, String> segs =
          segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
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
    URL url = PSAssemblyViewportUndoKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
