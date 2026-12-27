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

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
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
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Design SPA region column-span resize keys for issue #9245 (#8960 slice).
 *
 * <p>{@code design/messages.ts} adds the {@code perc.ui.design.modern@} resize
 * keys (canvas slider aria, tree column-span select, Alt+[ / Alt+] hint). This
 * test pins the catalog side harder than the English-only guards: each key
 * has exactly one {@code <tu>} whose {@code en-us} segment matches the
 * TypeScript fallback text, plus a single non-blank segment for every other
 * shipped locale (21-locale parity per the issue acceptance criteria).</p>
 */
public class PSDesignRegionResizeKeysTmxTest {

  /** Expected {@code perc.ui.design.modern@...} tupleids (English suffix matching the TS key). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.design.modern@Column span",
          "perc.ui.design.modern@Full width (no span)",
          "perc.ui.design.modern@{0} of 12 columns",
          "perc.ui.design.modern@Column span for region {0}",
          "perc.ui.design.modern@Column spans: use a region's Column span select, Alt+[ / Alt+]"
              + " on a focused region, or drag the canvas resize handle to set its width from 1"
              + " to 12 columns.",
          "perc.ui.design.modern@Resize region {0} width. Drag, or use arrow keys. Current"
              + " span: {1} of 12 columns");

  /** Shipped CmsUi locales besides {@code en-us} (21 total including English). */
  private static final List<String> SHIPPED_LOCALES =
      List.of(
          "de", "fr", "es", "it", "pt", "nl", "ar", "he", "hi", "bn", "te", "ja-jp", "nb", "pl",
          "ru", "sv", "tr", "uk", "zh-cn", "zh-tw");

  @Test
  public void regionResizeKeys_areRegisteredWith21LocaleParity() throws Exception {
    Map<String, Map<String, List<String>>> segsByTuid = loadSegsByTuid();
    assertNotNull(segsByTuid, "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      Map<String, List<String>> byLocale = segsByTuid.get(tuid);
      assertTrue(byLocale != null && !byLocale.isEmpty(), "CmsUi.tmx missing resize key: " + tuid);
      String english = tuid.substring(tuid.indexOf('@') + 1);
      List<String> enSegs = byLocale.get("en-us");
      assertTrue(enSegs != null && enSegs.size() == 1, "CmsUi.tmx en-us seg missing/dup: " + tuid);
      assertTrue(
          english.equals(enSegs.get(0)),
          "CmsUi.tmx en-us seg differs from TS fallback: " + tuid + " -> " + enSegs.get(0));
      for (String locale : SHIPPED_LOCALES) {
        List<String> segs = byLocale.get(locale);
        assertTrue(
            segs != null && segs.size() == 1,
            "CmsUi.tmx missing/duplicate " + locale + " seg for resize key: " + tuid);
        assertFalse(
            segs.get(0).isBlank(), "CmsUi.tmx blank " + locale + " seg for resize key: " + tuid);
      }
    }
  }

  private static Map<String, Map<String, List<String>>> loadSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Map<String, List<String>>> out = new LinkedHashMap<>();
    Set<String> wanted = new LinkedHashSet<>(EXPECTED_TUIDS);
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!wanted.contains(tuid)) {
        continue;
      }
      Map<String, List<String>> byLocale = out.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          byLocale.computeIfAbsent(lang, k -> new ArrayList<>()).add(segs.item(0).getTextContent());
        }
      }
    }
    return out;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSDesignRegionResizeKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
