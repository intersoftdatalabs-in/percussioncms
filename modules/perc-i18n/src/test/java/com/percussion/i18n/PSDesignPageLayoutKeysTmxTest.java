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
 * Design SPA CM1 page-template layout editor keys for issue #8395 (Phase D4 / G-10, parent #4530).
 *
 * <p>{@code design/messages.ts} adds the {@code perc.ui.design.modern@} page-template layout keys.
 * This test pins the catalog side: each key has exactly one {@code <tu>} whose {@code en-us}
 * segment matches the TypeScript fallback text (same mechanics as
 * {@code PSBlogBaseTemplateKeysTmxTest}).</p>
 */
public class PSDesignPageLayoutKeysTmxTest {

  /** Expected {@code perc.ui.design.modern@...} tupleids (English suffix matching the TS key). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.design.modern@Page templates",
          "perc.ui.design.modern@CM1 page templates on this CMS. Open a row to edit its region"
              + " tree, widgets, and theme/CSS.",
          "perc.ui.design.modern@Loading page templates…",
          "perc.ui.design.modern@No page templates found.",
          "perc.ui.design.modern@Could not load page templates.",
          "perc.ui.design.modern@Read-only",
          "perc.ui.design.modern@Edit layout",
          "perc.ui.design.modern@Edit page template layout for {0}",
          "perc.ui.design.modern@Back to page templates",
          "perc.ui.design.modern@Loading page template layout…",
          "perc.ui.design.modern@Could not load page template layout.",
          "perc.ui.design.modern@Could not save page template layout.",
          "perc.ui.design.modern@Page template layout saved.",
          "perc.ui.design.modern@Read-only template — layout changes are disabled.",
          "perc.ui.design.modern@Theme and CSS",
          "perc.ui.design.modern@Theme",
          "perc.ui.design.modern@(no theme)",
          "perc.ui.design.modern@CSS override",
          "perc.ui.design.modern@CSS rules applied to this page template.",
          "perc.ui.design.modern@Regions",
          "perc.ui.design.modern@Edit region CSS classes, add or remove regions, then place and"
              + " configure widgets in each region.",
          "perc.ui.design.modern@Region id",
          "perc.ui.design.modern@CSS class",
          "perc.ui.design.modern@Add child region",
          "perc.ui.design.modern@Add child region under {0}",
          "perc.ui.design.modern@Remove region",
          "perc.ui.design.modern@Remove region {0}",
          "perc.ui.design.modern@Widgets",
          "perc.ui.design.modern@No widgets in this region.",
          "perc.ui.design.modern@Widget definition",
          "perc.ui.design.modern@Widget name",
          "perc.ui.design.modern@Widget description",
          "perc.ui.design.modern@Widget configuration",
          "perc.ui.design.modern@Properties (JSON values)",
          "perc.ui.design.modern@CSS properties (JSON values)",
          "perc.ui.design.modern@Choose widget…",
          "perc.ui.design.modern@Add widget",
          "perc.ui.design.modern@Add widget to region {0}",
          "perc.ui.design.modern@Move up",
          "perc.ui.design.modern@Move down",
          "perc.ui.design.modern@Move widget {0} up",
          "perc.ui.design.modern@Move widget {0} down",
          "perc.ui.design.modern@Remove widget",
          "perc.ui.design.modern@Remove widget {0} from region {1}",
          "perc.ui.design.modern@Property name",
          "perc.ui.design.modern@JSON value",
          "perc.ui.design.modern@Add property",
          "perc.ui.design.modern@Remove property {0}",
          "perc.ui.design.modern@Current (custom)",
          "perc.ui.design.modern@Widget catalog unavailable — existing widgets can still be"
              + " edited.");

  @Test
  public void pageLayoutKeys_areRegisteredWithEnglish() throws Exception {
    Map<String, List<String>> enSegsByTuid = loadEnSegsByTuid();
    assertNotNull(enSegsByTuid, "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      List<String> segs = enSegsByTuid.get(tuid);
      assertTrue(segs != null && !segs.isEmpty(), "CmsUi.tmx missing page layout key: " + tuid);
      assertTrue(segs.size() == 1, "CmsUi.tmx has duplicate page layout keys: " + tuid);
      String english = tuid.substring(tuid.indexOf('@') + 1);
      assertTrue(
          english.equals(segs.get(0)),
          "CmsUi.tmx en-us seg differs from TS fallback: " + tuid + " -> " + segs.get(0));
    }
  }

  private static Map<String, List<String>> loadEnSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith("perc.ui.design.modern@")) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if (!"en-us".equals(normalizeLang(readXmlLang(tuv)))) {
          continue;
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          enSegsByTuid
              .computeIfAbsent(tuid, k -> new ArrayList<>())
              .add(segs.item(0).getTextContent());
        }
      }
    }
    return enSegsByTuid;
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSDesignPageLayoutKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
