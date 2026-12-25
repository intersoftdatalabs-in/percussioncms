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
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.Paths;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HexFormat;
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
 * 21-locale ship-matrix parity guard for the #9097 JSX externalization
 * (parent #4530, residual of #8950): multi-line JSX text nodes, ternary
 * headings, prefix labels before expressions, and string props rendered as
 * labels/headings in Publishing, Admin and WorkflowAdmin panels.
 *
 * <p>Asserts every in-scope TU ships non-blank {@code en-us} equal to the
 * tuid suffix plus 21 ship-matrix segments, placeholder tokens survive in
 * every locale, sense pins hold, and the checked-in translation cache agrees
 * with every filled segment ({@code lou} excluded: Kouri-Vini is seeded by
 * {@code i18n_lou_draft.py} and has no MT cache entries).</p>
 */
public class PSPublishDesignExpressionJsxTmxParityTest {

  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #9097). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** TUs created by #9097 (absent from {@code CmsUi.tmx} at slice start). */
  private static final Set<String> NEW_TUIDS =
      Set.of(
          "perc.ui.publish.design.contentLists@Save generator",
          "perc.ui.publish.design.contentLists@Save legacy URL",
          "perc.ui.publish.design.contentLists@Saved item filter",
          "perc.ui.publish.design.contentLists@Content list type cannot be changed",
          "perc.ui.publish.design.contentLists@Edit content list",
          "perc.ui.publish.design.contentLists@Create content list",
          "perc.ui.publish.design.editions@Priority",
          "perc.ui.publish.design.editions@Save comment",
          "perc.ui.publish.design.editions@Save schedule",
          "perc.ui.publish.design.editions@Save priority",
          "perc.ui.publish.design.editions@Edit edition",
          "perc.ui.publish.design.editions@Create edition",
          "perc.ui.publish.design.editions@Copy edition",
          "perc.ui.publish.design.site@Clear value",
          "perc.ui.publish.design.site@Delete variable",
          "perc.ui.publish.design.site@Save property",
          "perc.ui.publish.design.site@Current",
          "perc.ui.publish.design.site@Confirm removes only this name after the server accepts. Other variables stay.",
          "perc.ui.publish.design.site@The value stays. Other variables stay.",
          "perc.ui.publish.design.site@The name stays. Other variables stay.",
          "perc.ui.publish.design.site@Confirm clears only this value. The name stays. Other variables stay. The change-value form still requires a value.",
          "perc.ui.publish.design.deliveryTypes@Unpublishing requires assembly",
          "perc.ui.publish.design.deliveryTypes@Save unpublish assembly",
          "perc.ui.publish.design.deliveryTypes@Save bean name",
          "perc.ui.publish.design.deliveryTypes@Rename delivery type",
          "perc.ui.publish.design.deliveryTypes@Copy delivery type",
          "perc.ui.publish.design.deliveryTypes@Delivery type bean name",
          "perc.ui.publish.design.deliveryTypes@Delivery type description",
          "perc.ui.publish.design.deliveryTypes@Unpublish assembly",
          "perc.ui.publish.design.deliveryTypes@Edit delivery type",
          "perc.ui.publish.design.deliveryTypes@Add delivery type",
          "perc.ui.publish.design.contexts@Edit context",
          "perc.ui.publish.design.contexts@Add context",
          "perc.ui.publish.design.contexts@Edit location scheme",
          "perc.ui.publish.design.contexts@Add location scheme",
          "perc.ui.publish.design.contexts@Location schemes stay on this context.",
          "perc.ui.publish.design.contexts@Location schemes stay on the source context.",
          "perc.ui.publish.design.contexts@Generator, description, content type, template, and parameters stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, description, content type, template, and parameters stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, generator, content type, template, and parameters stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, generator, description, template, and parameters stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and parameters stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, type, and sequence stay. Other parameters stay.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, value, and sequence stay. Other parameters stay.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter name, type, and value stay. Other parameters stay, including their sequences.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. This parameter type, value, and sequence stay. Other parameters stay.",
          "perc.ui.publish.design.contexts@Name, generator, description, content type, and template stay on this scheme. Other parameters stay. Removing the last parameter does not delete the scheme.",
          "perc.ui.publish.design.contexts@Hide site root / path browser",
          "perc.ui.publish.design.contexts@Show site root / path browser",
          "perc.ui.publish.design.contexts@Add param",
          "perc.ui.publish.design.contexts@Rename scheme",
          "perc.ui.publish.design.contexts@Save type",
          "perc.ui.publish.design.contexts@Copy scheme",
          "perc.ui.publish.design.contexts@Delete context",
          "perc.ui.publish.design.contexts@Add scheme",
          "perc.ui.publish.logs.details@Logs details",
          "perc.ui.publish.logs.details@{0} publish item(s) attempted",
          "perc.ui.admin@Send Alerts",
          "perc.ui.admin@Task Type (Extension Class)",
          "perc.ui.workflowadmin.workflow.siteassign@Or Subfolder Path");

  /** Reviewed product-sense pins (tuid -> locale -> expected segment). */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
          Map.entry(
              "perc.ui.publish.design.editions@Priority",
              Map.of("de", "Priorität")),
          Map.entry(
              "perc.ui.publish.design.contexts@Edit context",
              Map.of("de", "Kontext bearbeiten")),
          Map.entry(
              "perc.ui.publish.design.site@Current",
              Map.of("zh-cn", "当前")),
          Map.entry(
              "perc.ui.publish.logs.details@{0} publish item(s) attempted",
              Map.of("ja-jp", "{0} 件の公開アイテムを試行しました")));

  @Test
  public void expressionKeys_coverShipMatrixAndMatchTuidSuffix() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", NEW_TUIDS);
    assertEquals(
        NEW_TUIDS.size(), cms.size(), "#9097 CmsUi.tmx TU set drifted: update the pin deliberately");
    List<String> gaps = gapsFor(cms);
    for (Map.Entry<String, Map<String, String>> e : cms.entrySet()) {
      String suffix = e.getKey().substring(e.getKey().indexOf('@') + 1);
      if (!suffix.equals(e.getValue().get("en-us"))) {
        gaps.add(e.getKey() + " [en-us != tuid suffix: " + e.getValue().get("en-us") + "]");
      }
    }
    assertTrue(gaps.isEmpty(), "CmsUi.tmx #9097 TUs missing ship-matrix segments: " + gaps);
  }

  @Test
  public void expressionKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", NEW_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : cms.entrySet()) {
      List<String> expected = placeholderTokens(entry.getValue().get("en-us"));
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        List<String> actual = placeholderTokens(entry.getValue().get(lang));
        if (!expected.equals(actual)) {
          offenders.add(entry.getKey() + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(offenders.isEmpty(), "CmsUi.tmx #9097 translations dropped or invented placeholders: " + offenders);
  }

  @Test
  public void expressionKeys_sensePinsHold() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", NEW_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      Map<String, String> segs = cms.get(pin.getKey());
      if (segs == null) {
        offenders.add(pin.getKey() + " missing");
        continue;
      }
      for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
        if (!e.getValue().equals(segs.get(e.getKey()))) {
          offenders.add(
              pin.getKey() + " [" + e.getKey() + "] expected=" + e.getValue() + " actual=" + segs.get(e.getKey()));
        }
      }
    }
    assertTrue(offenders.isEmpty(), "#9097 sense pins failed: " + offenders);
  }

  /** Cache agreement for every filled segment (20 non-{@code lou} locales). */
  @Test
  public void filledSegments_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", NEW_TUIDS);
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (String tuid : NEW_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      checkCacheAgreement(offenders, cached, tuid, segs, REQUIRED_NON_EN_LOCALES);
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped TMX filled segments (#9097): " + offenders);
  }

  private static void checkCacheAgreement(
      List<String> offenders,
      Map<String, String> cached,
      String tuid,
      Map<String, String> segs,
      List<String> locales)
      throws Exception {
    String en = segs.get("en-us");
    if (en == null || en.isBlank()) {
      offenders.add(tuid + " [en-us] missing");
      return;
    }
    for (String lang : locales) {
      if ("lou".equals(lang)) {
        continue;
      }
      String seg = segs.get(lang);
      String cachedValue = cached.get(translateCacheKey(en, lang));
      if (seg == null || !seg.equals(cachedValue)) {
        offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
      }
    }
  }

  private static List<String> gapsFor(Map<String, Map<String, String>> segsByTuid) {
    List<String> gaps = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> segs = entry.getValue();
      if (isBlank(segs.get("en-us"))) {
        gaps.add(entry.getKey() + " [en-us]");
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if (isBlank(segs.get(lang))) {
          gaps.add(entry.getKey() + " [" + lang + "]");
        }
      }
    }
    return gaps;
  }

  private static boolean isBlank(String s) {
    return s == null || s.isBlank();
  }

  private static List<String> placeholderTokens(String seg) {
    List<String> tokens = new ArrayList<>();
    if (seg == null) {
      return tokens;
    }
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    return tokens;
  }

  private static Map<String, Map<String, String>> loadSegsByTuid(
      String fileName, Set<String> onlyTuids) throws Exception {
    Path tmx = resolveCatalogTmx(fileName);
    assertNotNull(tmx, fileName + " not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(tmx);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (onlyTuids != null && !onlyTuids.contains(tuid)) {
        continue;
      }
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
    return segsByTuid;
  }

  private static Path resolveCatalogTmx(String name) throws URISyntaxException {
    URL url = PSPublishDesignExpressionJsxTmxParityTest.class.getResource("/i18n/" + name);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", name),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", name),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Path resolveTranslateCache() {
    Path[] candidates =
        new Path[] {
          Paths.get("scripts", "cache", "i18n_translate.json"),
          Paths.get("modules", "perc-i18n", "scripts", "cache", "i18n_translate.json"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  private static Document parse(Path tmx) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    try (var reader = Files.newBufferedReader(tmx)) {
      return factory.newDocumentBuilder().parse(new InputSource(reader));
    }
  }

  private static String readXmlLang(Element tuv) {
    String lang = tuv.getAttributeNS("http://www.w3.org/XML/1998/namespace", "lang");
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("xml:lang");
    }
    if (lang == null || lang.isBlank()) {
      lang = tuv.getAttribute("lang");
    }
    return lang != null ? lang : "";
  }

  private static String normalizeLang(String raw) {
    if (raw == null || raw.isBlank()) {
      return "";
    }
    return raw.trim().toLowerCase(Locale.ROOT).replace('_', '-');
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  private static Map<String, String> parseFlatJsonStringMap(Path json) throws Exception {
    String raw = Files.readString(json, StandardCharsets.UTF_8).trim();
    Map<String, String> map = new LinkedHashMap<>();
    int[] pos = {0};
    skipWs(raw, pos);
    expect(raw, pos, '{');
    skipWs(raw, pos);
    if (peek(raw, pos) == '}') {
      return map;
    }
    while (true) {
      skipWs(raw, pos);
      String key = readJsonString(raw, pos);
      skipWs(raw, pos);
      expect(raw, pos, ':');
      skipWs(raw, pos);
      String value = readJsonString(raw, pos);
      map.put(key, value);
      skipWs(raw, pos);
      char c = peek(raw, pos);
      if (c == ',') {
        pos[0]++;
        continue;
      }
      if (c == '}') {
        break;
      }
      throw new IllegalArgumentException("Unexpected char '" + c + "' in cache JSON");
    }
    return map;
  }

  private static void skipWs(String raw, int[] pos) {
    while (pos[0] < raw.length()
        && (raw.charAt(pos[0]) == ' '
            || raw.charAt(pos[0]) == '\n'
            || raw.charAt(pos[0]) == '\r'
            || raw.charAt(pos[0]) == '\t')) {
      pos[0]++;
    }
  }

  private static char peek(String raw, int[] pos) {
    if (pos[0] >= raw.length()) {
      throw new IllegalArgumentException("Truncated cache JSON");
    }
    return raw.charAt(pos[0]);
  }

  private static void expect(String raw, int[] pos, char want) {
    if (peek(raw, pos) != want) {
      throw new IllegalArgumentException("Expected '" + want + "' in cache JSON");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (true) {
      char c = peek(raw, pos);
      if (c == '"') {
        pos[0]++;
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        pos[0]++;
        continue;
      }
      pos[0]++;
      char e = peek(raw, pos);
      pos[0]++;
      switch (e) {
        case '"':
          sb.append('"');
          break;
        case '\\':
          sb.append('\\');
          break;
        case 'f':
          sb.append('\f');
          break;
        case 'n':
          sb.append('\n');
          break;
        case 'r':
          sb.append('\r');
          break;
        case 't':
          sb.append('\t');
          break;
        case 'b':
          sb.append('\b');
          break;
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape in cache JSON");
      }
    }
  }
}
