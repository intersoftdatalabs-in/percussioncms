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
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Design modern drag-and-drop keys backfilled for issue #9018 (parent #4530): the 49 {@code
 * perc.ui.design.modern@*} region drag-and-drop / widget palette / properties-drawer keys
 * introduced by PR #8998 (#8964) that were missing from {@code CmsUi.tmx}.
 *
 * <p>Scope is deliberately the #9018 remainder only: the 12 style-preview keys tracked by #9001
 * and the 6 canvas/undo keys tracked by #9008 are not pinned here. This test pins the catalog
 * side for the 49 keys: exactly one {@code <tu>} each, an {@code en-us} segment matching the
 * TypeScript fallback text, non-blank segments for all 21 ship-matrix locales, preserved {@code
 * {0}/{1}} placeholders, and reviewed sense pins for strings machine translation rendered in a
 * wrong sense (bird-nest "nest", remote/protruding "outdent", split-the-stack, piece-widget).
 * The namespace-wide guards live in {@code PSDesignArchitectureMessagesTmxParityTest} (en-us
 * parity for every TS-referenced key) and {@code PSDesignMessagesTmxParityTest} (21-locale
 * completeness and cache agreement for every design TU).</p>
 */
public class PSDesignModernDndKeysTmxTest {

  /** The 49 remainder tuids backfilled by #9018 (English suffix matching the TS key). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.design.modern@Add to selected region",
          "perc.ui.design.modern@Add widget {0} to region {1}",
          "perc.ui.design.modern@Canvas region {0}. Drag to move, or use the drop zones to reorder, nest, or split.",
          "perc.ui.design.modern@Choose destination region…",
          "perc.ui.design.modern@Close widget properties drawer",
          "perc.ui.design.modern@Destination region",
          "perc.ui.design.modern@Display options",
          "perc.ui.design.modern@Drag onto a region to add or split a new region",
          "perc.ui.design.modern@Drag regions to reorder, nest, or split them, and drop widgets from the palette onto a region. Keyboard equivalents live in the region tree below.",
          "perc.ui.design.modern@Drop into region {0}",
          "perc.ui.design.modern@Editable property bindings",
          "perc.ui.design.modern@Insert after region {0}",
          "perc.ui.design.modern@Insert before region {0}",
          "perc.ui.design.modern@Keyboard on a focused region: Alt+Arrow reorders or nests/outdents, S splits, Delete removes.",
          "perc.ui.design.modern@Move region down",
          "perc.ui.design.modern@Move region up",
          "perc.ui.design.modern@Move region {0} down among its siblings",
          "perc.ui.design.modern@Move region {0} up among its siblings",
          "perc.ui.design.modern@Move to region",
          "perc.ui.design.modern@Move widget {0} to region {1}",
          "perc.ui.design.modern@Nest region",
          "perc.ui.design.modern@Nest region {0} inside its previous sibling",
          "perc.ui.design.modern@New region",
          "perc.ui.design.modern@No property bindings configured.",
          "perc.ui.design.modern@No widgets match your search.",
          "perc.ui.design.modern@Outdent region",
          "perc.ui.design.modern@Outdent region {0} one level",
          "perc.ui.design.modern@Position",
          "perc.ui.design.modern@Read-only — layout changes are disabled.",
          "perc.ui.design.modern@Region",
          "perc.ui.design.modern@Remove region {0} from the canvas",
          "perc.ui.design.modern@Search widgets",
          "perc.ui.design.modern@Select a region on the canvas or in the region tree first.",
          "perc.ui.design.modern@Select region {0}",
          "perc.ui.design.modern@Select widget {0} for placement",
          "perc.ui.design.modern@Selected region: {0}",
          "perc.ui.design.modern@Split region",
          "perc.ui.design.modern@Split region {0} into side-by-side regions",
          "perc.ui.design.modern@Split region {0} into stacked regions",
          "perc.ui.design.modern@Split region {0} with a new sibling region",
          "perc.ui.design.modern@Split side by side",
          "perc.ui.design.modern@Split stacked",
          "perc.ui.design.modern@Visual layout canvas",
          "perc.ui.design.modern@Widget id",
          "perc.ui.design.modern@Widget palette",
          "perc.ui.design.modern@Widget properties",
          "perc.ui.design.modern@Widget type",
          "perc.ui.design.modern@Widget {0} in region {1}. Click to open properties.",
          "perc.ui.design.modern@Widget {0} moved to region {1}.");

  /** Non-en ship-matrix locales every pinned TU must cover (same contract as #8832). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive translation exactly. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Reviewed sense pins keyed by {@code tuid|lang}: segments where raw machine translation
   * shipped a wrong sense ("Nest region" as a bird nest, "Outdent region" as a remote or
   * protruding region, "Split stacked" as splitting a stack of objects, Arabic "widget" as a
   * physical piece). Corrections align with each locale's own long-form embedding/move-out
   * phrasing and with the shipped design-namespace widget terms (ar UI element, zh component).
   */
  private static final Map<String, String> SENSE_PINS =
      Map.ofEntries(
          Map.entry("perc.ui.design.modern@Nest region|de", "Region verschachteln"),
          Map.entry("perc.ui.design.modern@Nest region|fr", "Imbriquer la région"),
          Map.entry("perc.ui.design.modern@Nest region|ru", "Вложить регион"),
          Map.entry("perc.ui.design.modern@Nest region|zh-cn", "嵌套区域"),
          Map.entry("perc.ui.design.modern@Outdent region|fr", "Sortir la région d'un niveau"),
          Map.entry("perc.ui.design.modern@Outdent region|ar", "نقل المنطقة إلى الخارج"),
          Map.entry("perc.ui.design.modern@Widget palette|ar", "لوحة عناصر الواجهة"),
          Map.entry("perc.ui.design.modern@Widget palette|zh-cn", "组件面板"),
          Map.entry("perc.ui.design.modern@Split stacked|ru", "Разделить по вертикали"));

  @Test
  public void dndKeys_areRegisteredExactlyOnceWithEnglish() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      assertEquals(
          1,
          catalog.tuCounts().getOrDefault(tuid, 0),
          () -> "CmsUi.tmx must carry exactly one <tu> for #9018 key: " + tuid);
      String en = catalog.segsByTuid().get(tuid).get("en-us");
      String english = tuid.substring(tuid.indexOf('@') + 1);
      assertEquals(
          english, en, "CmsUi.tmx en-us seg differs from TS fallback for #9018 key: " + tuid);
    }
  }

  @Test
  public void dndKeys_shipAllLocalesAndPreservePlaceholders() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    List<String> offenders = new ArrayList<>();
    for (String tuid : EXPECTED_TUIDS) {
      Map<String, String> segs = catalog.segsByTuid().get(tuid);
      String en = segs == null ? null : segs.get("en-us");
      if (en == null || en.isBlank()) {
        offenders.add(tuid + " (missing/blank en-us)");
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          offenders.add(tuid + " (missing/blank " + lang + ")");
        } else if (!placeholderTokens(en).equals(placeholderTokens(seg))) {
          offenders.add(tuid + " [" + lang + "] placeholder mismatch in: " + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "#9018 design-modern DnD keys lack ship-matrix translations or placeholders: "
            + offenders);
  }

  @Test
  public void dndKeys_keepReviewedSenses() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    for (Map.Entry<String, String> pin : SENSE_PINS.entrySet()) {
      String tuid = pin.getKey().substring(0, pin.getKey().indexOf('|'));
      String lang = pin.getKey().substring(pin.getKey().indexOf('|') + 1);
      Map<String, String> segs = catalog.segsByTuid().get(tuid);
      String seg = segs == null ? null : segs.get(lang);
      assertEquals(pin.getValue(), seg, () -> "Reviewed sense pin drifted for " + tuid + " [" + lang + "]");
    }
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

  private record Catalog(Map<String, Map<String, String>> segsByTuid, Map<String, Integer> tuCounts) {}

  private static Catalog loadCatalog() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    if (cmsUi == null) {
      return new Catalog(null, Map.of());
    }
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Map<String, Integer> tuCounts = new LinkedHashMap<>();
    NodeList tus = parse(cmsUi).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!EXPECTED_TUIDS.contains(tuid)) {
        continue;
      }
      tuCounts.merge(tuid, 1, Integer::sum);
      Map<String, String> segs = segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        if (lang.isBlank()) {
          continue;
        }
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segs.putIfAbsent(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return new Catalog(segsByTuid, tuCounts);
  }

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSDesignModernDndKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
