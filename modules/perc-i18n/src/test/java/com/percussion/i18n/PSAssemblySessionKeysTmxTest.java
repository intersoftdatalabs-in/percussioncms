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
 * Active Assembly unified page-editor session keys backfilled for issue #9017: the 18 {@code
 * perc.ui.assembly@*} keys (Page editor mode / Layout / Style tabs, unsaved-draft restore,
 * check-out/check-in permission and save-conflict messages) introduced by PR #9014 (#8966) that
 * were missing from {@code CmsUi.tmx}.
 *
 * <p>This test pins the catalog side for the 18 keys: exactly one {@code <tu>} each, an {@code
 * en-us} segment matching the TypeScript fallback text, non-blank segments for all 21 ship-matrix
 * locales, preserved {@code {0}} placeholders, and reviewed sense pins for check-out/check-in
 * strings machine translation rendered in a wrong sense. The namespace-wide English parity
 * guard lives in {@code PSAssemblyMessagesTmxParityTest}.</p>
 */
public class PSAssemblySessionKeysTmxTest {

  /** The 18 tuids backfilled by #9017 (English suffix matching the TS key, messages.ts order). */
  private static final List<String> EXPECTED_TUIDS =
      List.of(
          "perc.ui.assembly@Page editor mode",
          "perc.ui.assembly@Layout",
          "perc.ui.assembly@Style",
          "perc.ui.assembly@Style overrides for this page will appear here. Content edits and slot arrangement keep working from the Content and Layout tabs.",
          "perc.ui.assembly@Unsaved changes",
          "perc.ui.assembly@No unsaved changes",
          "perc.ui.assembly@An unsaved draft from {0} is available.",
          "perc.ui.assembly@Restore draft",
          "perc.ui.assembly@Discard draft",
          "perc.ui.assembly@Unsaved draft discarded",
          "perc.ui.assembly@Save or discard your edits before checking in.",
          "perc.ui.assembly@You do not have permission to check out this item.",
          "perc.ui.assembly@You do not have permission to check in this item.",
          "perc.ui.assembly@Could not save: this item changed since you opened it. Reload before saving.",
          "perc.ui.assembly@That choice contains a character that cannot be saved.",
          "perc.ui.assembly@That alt text contains a character that cannot be saved.",
          "perc.ui.assembly@{0} alt text",
          "perc.ui.assembly@Select a choice");

  /** Non-en ship-matrix locales every pinned TU must cover (22 locales incl. en-us). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive translation exactly. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Reviewed sense pins keyed by {@code tuid|lang}: segments where raw machine translation
   * rendered check-out/check-in in a wrong sense (verify/inspect, log in, checking an item),
   * or rendered "character" (a text/NUL character that cannot be saved) as zh 角色
   * (role/persona) instead of the text-character sense (zh-cn 字符, zh-tw 字元; #9022 Erlang
   * review, same source string as the {@code perc.ui.editor@} twin sharing the cache key).
   * Corrections swap only the verb phrase to the same locale's shipped assembly phrasing
   * (for example fr extraire, ru извлечь, uk вилучити/здати, zh-cn 签出, bn চেক আউট, te చెక్
   * అవుట్) and re-derive zh-tw from the corrected zh-cn via OpenCC s2tw.
   */
  private static final Map<String, String> SENSE_PINS =
      Map.ofEntries(
          Map.entry("perc.ui.assembly@Save or discard your edits before checking in.|ar", "احفظ تعديلاتك أو تجاهلها قبل الإيداع."),
          Map.entry("perc.ui.assembly@Save or discard your edits before checking in.|es", "Guarde o descarte sus ediciones antes de registrarlo."),
          Map.entry("perc.ui.assembly@Save or discard your edits before checking in.|fr", "Enregistrez ou supprimez vos modifications avant l'archivage."),
          Map.entry("perc.ui.assembly@Save or discard your edits before checking in.|pl", "Zapisz lub odrzuć zmiany przed oddaniem."),
          Map.entry("perc.ui.assembly@Save or discard your edits before checking in.|tr", "Teslim etmeden önce düzenlemelerinizi kaydedin veya atın."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|ar", "ليس لديك إذن بإيداع هذا العنصر."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|bn", "আপনার কাছে এই আইটেমটি চেক ইন করার অনুমতি নেই।"),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|hi", "आपके पास इस आइटम को चेक इन करने की अनुमति नहीं है।"),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|it", "Non hai l'autorizzazione per effettuare il check-in di questo elemento."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|nb", "Du har ikke tillatelse til å sjekke inn dette elementet."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|pl", "Nie masz uprawnień, aby oddać ten element."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|te", "ఈ అంశాన్ని చెక్ ఇన్ చేయడానికి మీకు అనుమతి లేదు."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|tr", "Bu öğeyi teslim etme izniniz yok."),
          Map.entry("perc.ui.assembly@You do not have permission to check in this item.|uk", "Ви не маєте дозволу здати цей елемент."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|ar", "ليس لديك إذن بسحب هذا العنصر."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|bn", "আপনার কাছে এই আইটেমটি চেক আউট করার অনুমতি নেই।"),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|es", "No tienes permiso para extraer este artículo."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|fr", "Vous n'avez pas l'autorisation d'extraire cet élément."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|he", "אין לך הרשאה לבצע צ'ק-אאוט לפריט זה."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|hi", "आपके पास इस आइटम को चेक आउट करने की अनुमति नहीं है।"),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|it", "Non hai il permesso per effettuare il check-out di questo articolo."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|nb", "Du har ikke tillatelse til å sjekke ut dette elementet."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|pl", "Nie masz uprawnień, aby pobrać ten element."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|pt", "Você não tem permissão para fazer check-out deste item."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|ru", "У вас нет разрешения извлечь этот элемент."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|sv", "Du har inte behörighet att checka ut det här objektet."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|te", "ఈ అంశాన్ని చెక్ అవుట్ చేయడానికి మీకు అనుమతి లేదు."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|tr", "Bu öğeyi teslim alma izniniz yok."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|uk", "Ви не маєте дозволу вилучити цей елемент."),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|zh-cn", "您没有权限签出该内容项。"),
          Map.entry("perc.ui.assembly@You do not have permission to check out this item.|zh-tw", "您沒有權限簽出該內容項。"),
          Map.entry("perc.ui.assembly@That choice contains a character that cannot be saved.|zh-cn", "该选择包含无法保存的字符。"),
          Map.entry("perc.ui.assembly@That choice contains a character that cannot be saved.|zh-tw", "該選擇包含無法保存的字元。"));

  @Test
  public void sessionKeys_areRegisteredExactlyOnceWithEnglish() throws Exception {
    Catalog catalog = loadCatalog();
    assertNotNull(catalog.segsByTuid(), "CmsUi.tmx not found");
    for (String tuid : EXPECTED_TUIDS) {
      assertEquals(
          1,
          catalog.tuCounts().getOrDefault(tuid, 0),
          () -> "CmsUi.tmx must carry exactly one <tu> for #9017 key: " + tuid);
      String en = catalog.segsByTuid().get(tuid).get("en-us");
      String english = tuid.substring(tuid.indexOf('@') + 1);
      assertEquals(
          english, en, "CmsUi.tmx en-us seg differs from TS fallback for #9017 key: " + tuid);
    }
  }

  @Test
  public void sessionKeys_shipAllLocalesAndPreservePlaceholders() throws Exception {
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
        "#9017 assembly session keys lack ship-matrix translations or placeholders: "
            + offenders);
  }


  @Test
  public void sessionKeys_keepReviewedSenses() throws Exception {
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
    URL url = PSAssemblySessionKeysTmxTest.class.getResource("/i18n/CmsUi.tmx");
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
