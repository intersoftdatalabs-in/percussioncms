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
 * Ship-matrix parity guard for the login passkey backfill (issue #9070, parent
 * #4530): the 7 {@code perc.ui.login.modern@*} passkey keys that were
 * {@code en-us} + {@code lou} only on {@code main}, each filled for the 20
 * non-{@code lou} ship-matrix locales ({@code lou} untouched, already present).
 * The two uncovered editor keys named in #9070 ({@code requires comment},
 * {@code section-1}) were already filled and are guarded by {@code
 * PSCmsUiEditorResidualMessagesTmxParityTest} (#8949), so they need no segment
 * change here.
 *
 * <p>Asserts every in-scope TU ships non-blank {@code en-us} plus all 21
 * segments, placeholders survive in exact order, reviewed sense pins hold
 * (including the Traditional-script {@code zh-tw} repair and the Telugu
 * U+200C escape-artifact repair applied to fresh {@code te} segments), and
 * the checked-in translation cache agrees with every shipped non-{@code lou}
 * segment ({@code lou} excluded: Kouri-Vini has no MT cache entries).
 */
public class PSLoginPasskeyMessagesTmxParityTest {

  /** Non-en ship-matrix locales filled by #9070 ({@code lou} pre-existing). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** All non-en locales every in-scope TU must cover, {@code lou} included. */
  private static final List<String> ALL_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** {@code CmsUi.tmx} passkey TUs filled by #9070 (en-us + lou on main at slice start). */
  private static final Set<String> PASSKEY_TUIDS =
      Set.of(
          "perc.ui.login.modern@Sign in with",
          "perc.ui.login.modern@Sign in with a passkey",
          "perc.ui.login.modern@Waiting for passkey…",
          "perc.ui.login.modern@Passkey sign-in was cancelled or did not complete. Try again"
              + " or use your password.",
          "perc.ui.login.modern@Passkey sign-in is not available right now. Use your password"
              + " or another sign-in method.",
          "perc.ui.login.modern@Passkey sign-in failed. Try again or use your password or"
              + " single sign-on.",
          "perc.ui.login.modern@Too many failed sign-in attempts. Your account is temporarily"
              + " locked. Try again later or use your password.");

  /** Reviewed product-sense pins (source en-us -> locale -> expected segment). */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
          Map.entry(
              "Sign in with a passkey",
              Map.ofEntries(
                  Map.entry("de", "Melden Sie sich mit einem Passkey an"),
                  Map.entry("fr", "Connectez-vous avec une clé d'accès"),
                  Map.entry("it", "Accedi con una passkey"),
                  Map.entry("zh-cn", "使用密钥登录"))),
          Map.entry(
              "Waiting for passkey…",
              Map.ofEntries(Map.entry("ja-jp", "パスキーを待っています…"))),
          Map.entry(
              "Sign in with",
              // zh-tw must be Traditional; identical-to-zh-cn Simplified (登录方式)
              // is rejected by PSZhTwTraditionalTmxTest.
              Map.ofEntries(Map.entry("zh-tw", "登錄方式"))));

  @Test
  public void passkeyKeys_coverShipMatrix() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", PASSKEY_TUIDS);
    assertEquals(
        PASSKEY_TUIDS.size(),
        cms.size(),
        "Backfilled #9070 CmsUi.tmx TU set drifted: update the pin deliberately");
    List<String> gaps = gapsFor(cms);
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx passkey TUs missing ship-matrix segments (#9070): " + gaps);
  }

  @Test
  public void passkeyKeys_preservePlaceholdersInOrder() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", PASSKEY_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (String tuid : PASSKEY_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      assertNotNull(segs, tuid + " missing");
      String en = segs.get("en-us");
      List<String> expected = placeholderTokens(en == null ? "" : en);
      for (String lang : ALL_NON_EN_LOCALES) {
        List<String> actual = placeholderTokens(segs.getOrDefault(lang, ""));
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Passkey placeholders not preserved in order (#9070): " + offenders);
  }

  @Test
  public void passkeyKeys_sensePins_hold() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", PASSKEY_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      String en = pin.getKey();
      boolean matchedAnyTu = false;
      for (Map.Entry<String, Map<String, String>> entry : cms.entrySet()) {
        Map<String, String> segs = entry.getValue();
        if (!en.equals(segs.get("en-us"))) {
          continue;
        }
        matchedAnyTu = true;
        for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
          String actual = segs.get(e.getKey());
          if (!e.getValue().equals(actual)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + e.getKey()
                    + "] expected="
                    + e.getValue()
                    + " actual="
                    + actual);
          }
        }
      }
      if (!matchedAnyTu) {
        offenders.add("pin source not found in passkey TUs: " + en);
      }
    }
    assertTrue(offenders.isEmpty(), "Passkey product-sense pins failed (#9070): " + offenders);
  }

  /** Fresh {@code te} segments carry a real U+200C, never the ASCII escape artifact. */
  @Test
  public void passkeyKeys_teSegments_haveNoEscapeArtifacts() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", PASSKEY_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (String tuid : PASSKEY_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      assertNotNull(segs, tuid + " missing");
      String te = segs.get("te");
      assertNotNull(te, tuid + " [te] missing");
      if (te.contains("u200c") || te.contains("u200b")) {
        offenders.add(tuid + " [te] contains ASCII escape artifact: " + te);
      }
    }
    assertTrue(
        offenders.isEmpty(), "Telugu passkey segments contain escape artifacts (#9070): " + offenders);
  }

  /**
   * Cache agreement for every segment filled by this slice (7 passkey TUs in
   * the 20 non-{@code lou} ship locales): the checked-in {@code
   * i18n_translate.json} must hold exactly the shipped text under {@code
   * sha256(target NUL source)}.
   */
  @Test
  public void filledSegments_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", PASSKEY_TUIDS);
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (String tuid : PASSKEY_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      checkCacheAgreement(offenders, cached, tuid, segs, REQUIRED_NON_EN_LOCALES);
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped TMX filled segments (#9070): "
            + offenders);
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
      if (!seg.equals(cachedValue)) {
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
      for (String lang : ALL_NON_EN_LOCALES) {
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
      Map<String, String> segsByLang =
          segsByTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = normalizeLang(readXmlLang(tuv));
        if (lang.isBlank()) {
          continue;
        }
        NodeList segNodes = tuv.getElementsByTagName("seg");
        if (segNodes.getLength() > 0) {
          segsByLang.putIfAbsent(lang, segNodes.item(0).getTextContent());
        }
      }
    }
    return segsByTuid;
  }

  private static Path resolveCatalogTmx(String name) throws URISyntaxException {
    URL url = PSLoginPasskeyMessagesTmxParityTest.class.getResource("/i18n/" + name);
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
