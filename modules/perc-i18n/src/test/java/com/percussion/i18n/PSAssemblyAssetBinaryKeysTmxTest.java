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

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.net.URISyntaxException;
import java.net.URL;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Inline widget-asset binary/image upload keys for issue #9197 (spec 998 FR-010).
 *
 * <p>{@code assembly/messages.ts} adds the seven {@code perc.ui.assembly@}
 * keys for the Layout-mode asset binary upload action, status, lock notice,
 * and shared-asset warning. This test pins the catalog side: exactly one
 * {@code <tu>} each, an {@code en-us} segment matching the TypeScript fallback
 * text, non-blank segments for all 21 ship-matrix non-English locales, and the
 * preserved {@code {0}} owner placeholder.</p>
 */
public class PSAssemblyAssetBinaryKeysTmxTest {

  /** English fallback text for every new {@code perc.ui.assembly@} key (#9197). */
  private static final List<String> EXPECTED_ENGLISH =
      List.of(
          "Upload or replace binary",
          "Uploading…",
          "Asset binary updated.",
          "This asset has no image or file field.",
          "This asset is checked out to {0}.",
          "Upload to shared asset",
          "Could not load this widget asset.");

  /** Non-en ship-matrix locales every pinned TU must cover (22 locales incl. en-us). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  @Test
  public void assetBinaryKeys_coverShipMatrixLocalesAndPlaceholders() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    for (String english : EXPECTED_ENGLISH) {
      String tuid = "perc.ui.assembly@" + english;
      assertEquals(
          1, catalog.tuCounts().getOrDefault(tuid, 0), "CmsUi.tmx tu count for " + tuid);
      Map<String, String> segs = catalog.segsByTuid().get(tuid);
      assertNotNull(segs, "CmsUi.tmx missing assembly key: " + tuid);
      assertEquals(english, segs.get("en-us"), "en-us segment differs for " + tuid);
      List<String> missing = new ArrayList<>();
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String value = segs.get(lang);
        if (value == null || value.trim().isEmpty()) {
          missing.add(lang);
        }
      }
      assertTrue(missing.isEmpty(), tuid + " lacks ship-matrix translations: " + missing);
      if (english.contains("{0}")) {
        List<String> missingPlaceholder = new ArrayList<>();
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          if (!segs.get(lang).contains("{0}")) {
            missingPlaceholder.add(lang);
          }
        }
        assertTrue(
            missingPlaceholder.isEmpty(),
            tuid + " drops the {0} placeholder in: " + missingPlaceholder);
      }
    }
  }

  private record Catalog(Map<String, Map<String, String>> segsByTuid, Map<String, Integer> tuCounts) {}

  private static Catalog loadCatalog() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Document doc = parse(cmsUi);
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Map<String, Integer> tuCounts = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.assembly@")) {
        continue;
      }
      tuCounts.merge(tuid, 1, Integer::sum);
      Map<String, String> segs =
          segsByTuid.computeIfAbsent(tuid, key -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang").toLowerCase(Locale.ROOT);
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segs.put(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return new Catalog(segsByTuid, tuCounts);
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

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSAssemblyAssetBinaryKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "CmsUi.tmx"),
          Paths.get(
              "modules", "perc-i18n", "src", "main", "resources", "i18n", "CmsUi.tmx"),
        };
    for (Path candidate : candidates) {
      Path abs = candidate.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }
}
