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
 * Active Assembly create-template-from-page keys for issue #9802 (parent #8960): the 7 {@code
 * perc.ui.assembly@*} keys (header action, dialog hint, session-guard notices, failure/done
 * notices, Design landing link) introduced by the AssemblyHost create-from-page slice.
 *
 * <p>This test pins the catalog side for the 7 keys: exactly one {@code <tu>} each, an {@code
 * en-us} segment matching the TypeScript fallback text, non-blank segments for all 21 ship-matrix
 * locales, and preserved {@code {0}} placeholders. Localized text backfills via {@code
 * i18n_translate.py} (the #8647 precedent ships English copies at introduction); the
 * namespace-wide guards live in {@code PSAssemblyMessagesTmxParityTest} and {@code
 * PSAssemblyAuthMessagesTmxParityTest}.</p>
 */
public class PSAssemblyCreateFromPageKeysTmxTest {

  /** The 7 tuids added by #9802 (English suffix matching the TS key, messages.ts order). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.assembly@Create template from page",
          "perc.ui.assembly@Creates a new template from this page's layout and head content, moves this page's head content into the new template, and switches this page to the new template.",
          "perc.ui.assembly@Save or discard your edits before creating a template from this page.",
          "perc.ui.assembly@The site for this page could not be determined, so a template cannot be created from it here.",
          "perc.ui.assembly@Could not create a template from this page.",
          "perc.ui.assembly@Template {0} created from this page. This page now uses the new template.",
          "perc.ui.assembly@Open template in Design");

  /** Non-en ship-matrix locales every pinned TU must cover (22 locales incl. en-us). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive translation exactly. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  @Test
  public void createFromPageKeys_areRegisteredExactlyOnceWithEnglish() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      assertEquals(
          1,
          catalog.tuCounts().getOrDefault(tuid, 0),
          () -> "CmsUi.tmx must carry exactly one <tu> for #9802 key: " + tuid);
      String en = catalog.segsByTuid().get(tuid).get("en-us");
      String english = tuid.substring(tuid.indexOf('@') + 1);
      assertEquals(
          english, en, "CmsUi.tmx en-us seg differs from TS fallback for #9802 key: " + tuid);
    }
  }

  @Test
  public void createFromPageKeys_shipAllLocalesAndPreservePlaceholders() throws Exception {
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
        "#9802 assembly create-from-page keys lack ship-matrix translations or placeholders: "
            + offenders);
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

  private static record Catalog(Map<String, Map<String, String>> segsByTuid, Map<String, Integer> tuCounts) {}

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
    URL url = PSAssemblyCreateFromPageKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
    if ((lang == null || lang.isEmpty()) && tuv.hasAttributeNS("http://www.w3.org/XML/1998/namespace", "lang")) {
      lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    }
    return lang == null ? "" : lang;
  }

  private static String normalizeLang(String lang) {
    return (lang == null ? "" : lang).trim().replace('_', '-').toLowerCase(Locale.ROOT);
  }
}
