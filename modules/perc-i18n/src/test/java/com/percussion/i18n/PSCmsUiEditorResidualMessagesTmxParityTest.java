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
import static org.junit.jupiter.api.Assertions.assertFalse;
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
 * 21-locale ship-matrix parity guard for the uncovered editor residual backfill
 * (issue #8949, parent #4530): the 10 {@code perc.ui.editor@} keys that were
 * en-only on {@code main} outside the #8888/#8889 editor slices, plus the 2
 * further en-only editor keys found by re-audit at this slice's baseline
 * ({@code requires comment}, {@code section-1}) — 12 TUs in all, each filled
 * for every ship-matrix locale. Path/URL/placeholder literal keys ship
 * byte-identical in every locale. Also pins the {@code SystemResources.tmx}
 * TU {@code 16363} {@code fr} segment, repaired from its mixed
 * English/French text to the full French {@code fr-ca} translation.
 *
 * <p>The 8 empty-{@code <seg>} TUs listed in #8949 were already populated by
 * #8895 (PR #9031 cluster) and are guarded catalog-wide by {@code
 * PSTmxCatalogIntegrityTest#catalogSegments_haveNoBlankSeg()}.
 *
 * <p>Asserts every in-scope TU ships non-blank {@code en-us} plus 21 ship-matrix
 * segments, placeholders survive in exact order, identity literals are
 * byte-identical, sense pins hold, and the checked-in translation cache
 * agrees with every shipped segment this slice filled ({@code lou} excluded:
 * Kouri-Vini has no MT cache entries, mirroring {@code
 * PSCmsUiResidualMessagesTmxParityTest}).
 */
public class PSCmsUiEditorResidualMessagesTmxParityTest {

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #8949). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Source key of the repaired {@code SystemResources.tmx} TU. */
  private static final String KEY_16363_TUID = "16363";

  /** Exact {@code en-us} source of TU {@code 16363} (cache key pivot). */
  private static final String KEY_16363_EN =
      "A syntax error occurred while reading the RetrievalWare configuration file ''{0}''.  The error was: ''{1}''. The error was encountered near the following text: {2}";

  /**
   * {@code CmsUi.tmx} editor TUs filled by #8949 (en-only on {@code main} at
   * slice start): the 10 keys named in the issue plus {@code requires comment}
   * and {@code section-1}, found en-only by the same re-audit on the current
   * baseline and filled here so the whole {@code perc.ui.editor@} namespace is
   * ship-matrix complete.
   */
  private static final Set<String> EDITOR_TUIDS =
      Set.of(
          "perc.ui.editor@(new row)",
          "perc.ui.editor@(removed)",
          "perc.ui.editor@(stored file)",
          "perc.ui.editor@/Assets/…",
          "perc.ui.editor@/Sites/…",
          "perc.ui.editor@https://…",
          "perc.ui.editor@{0} alternative text",
          "perc.ui.editor@{0} is not one of the choice catalog.",
          "perc.ui.editor@{0} is not one of the keyword catalog choices.",
          "perc.ui.editor@{0}/{1}",
          "perc.ui.editor@requires comment",
          "perc.ui.editor@section-1");

  /** Literal keys that must ship byte-identical to {@code en-us} in every locale. */
  private static final Set<String> IDENTITY_TUIDS =
      Set.of(
          "perc.ui.editor@/Assets/…",
          "perc.ui.editor@/Sites/…",
          "perc.ui.editor@https://…",
          "perc.ui.editor@{0}/{1}",
          "perc.ui.editor@section-1");

  /** Reviewed product-sense pins (source en-us -> locale -> expected segment). */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
          Map.entry(
              "(new row)",
              Map.ofEntries(Map.entry("de", "(neue Zeile)"), Map.entry("ar", "(صف جديد)"))),
          Map.entry("(removed)", Map.ofEntries(Map.entry("fr", "(supprimé)"))),
          Map.entry(
              "(stored file)",
              Map.ofEntries(Map.entry("zh-tw", "(已儲存的檔案)"))),
          Map.entry(
              "{0} alternative text",
              Map.ofEntries(Map.entry("de", "{0} Alternativtext"))),
          Map.entry(
              "{0} is not one of the choice catalog.",
              Map.ofEntries(
                  Map.entry("ja-jp", "{0} は選択カタログの選択肢ではありません。"))),
          Map.entry(
              "{0} is not one of the keyword catalog choices.",
              Map.ofEntries(
                  Map.entry(
                      "de", "{0} gehört nicht zu den Optionen des Schlüsselwortkatalogs."))),
          Map.entry(
              "requires comment",
              Map.ofEntries(Map.entry("es", "requiere comentario"))));

  @Test
  public void editorResidual_coversShipMatrix() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", EDITOR_TUIDS);
    assertEquals(
        EDITOR_TUIDS.size(),
        cms.size(),
        "Backfilled #8949 CmsUi.tmx TU set drifted: update the pin deliberately");
    List<String> gaps = gapsFor(cms);
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx editor residual TUs missing ship-matrix segments (#8949): " + gaps);
  }

  @Test
  public void editorResidual_preservesPlaceholdersInOrder() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", EDITOR_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (String tuid : EDITOR_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      assertNotNull(segs, tuid + " missing");
      String en = segs.get("en-us");
      List<String> expected = placeholderTokens(en == null ? "" : en);
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        List<String> actual = placeholderTokens(segs.getOrDefault(lang, ""));
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Editor residual placeholders not preserved in order (#8949): " + offenders);
  }

  @Test
  public void identityKeys_areByteIdenticalInEveryLocale() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", IDENTITY_TUIDS);
    List<String> offenders = new ArrayList<>();
    for (String tuid : IDENTITY_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      assertNotNull(segs, tuid + " missing");
      String en = segs.get("en-us");
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if (!en.equals(segs.get(lang))) {
          offenders.add(tuid + " [" + lang + "] expected=" + en + " actual=" + segs.get(lang));
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "Identity editor keys must ship byte-identical in every locale (#8949): " + offenders);
  }

  @Test
  public void editorResidualSensePins_hold() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", EDITOR_TUIDS);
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
        offenders.add("pin source not found in editor residual TUs: " + en);
      }
    }
    assertTrue(
        offenders.isEmpty(), "Editor residual product-sense pins failed (#8949): " + offenders);
  }

  /** TU 16363: the {@code fr} segment is fully French and matches {@code fr-ca}. */
  @Test
  public void systemResources16363_frIsFullyFrench() throws Exception {
    Map<String, Map<String, String>> sys = loadSegsByTuid("SystemResources.tmx", Set.of(KEY_16363_TUID));
    Map<String, String> segs = sys.get(KEY_16363_TUID);
    assertNotNull(segs, KEY_16363_TUID + " missing");
    assertEquals(KEY_16363_EN, segs.get("en-us"), "16363 en-us pivot drifted");
    String fr = segs.get("fr");
    assertNotNull(fr, "16363 [fr] missing");
    assertEquals(segs.get("fr-ca"), fr, "16363 [fr] must match the full French fr-ca segment");
    assertTrue(
        fr.startsWith("Une erreur de syntaxe"),
        "16363 [fr] must start with the French syntax-error sentence: " + fr);
    assertFalse(
        fr.contains("syntax error occurred") || fr.contains("The error was encountered near"),
        "16363 [fr] still contains English fragments: " + fr);
    assertEquals(
        List.of("{0}", "{1}", "{2}"),
        placeholderTokens(fr),
        "16363 [fr] placeholders not preserved in order");
  }

  /**
   * Cache agreement for every segment filled by this slice (all 12 editor TUs
   * in the 20 non-{@code lou} ship locales, plus TU 16363 {@code fr}/{@code
   * fr-ca}): the checked-in {@code i18n_translate.json} must hold exactly the
   * shipped text under {@code sha256(target NUL source)}.
   */
  @Test
  public void filledSegments_cacheAgreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> cms = loadSegsByTuid("CmsUi.tmx", EDITOR_TUIDS);
    Map<String, Map<String, String>> sys = loadSegsByTuid("SystemResources.tmx", Set.of(KEY_16363_TUID));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (String tuid : EDITOR_TUIDS) {
      Map<String, String> segs = cms.get(tuid);
      if (segs == null) {
        offenders.add(tuid + " missing");
        continue;
      }
      checkCacheAgreement(offenders, cached, tuid, segs, REQUIRED_NON_EN_LOCALES);
    }
    Map<String, String> segs16363 = sys.get(KEY_16363_TUID);
    if (segs16363 == null) {
      offenders.add(KEY_16363_TUID + " missing");
    } else {
      checkCacheAgreement(offenders, cached, KEY_16363_TUID, segs16363, List.of("fr", "fr-ca"));
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped TMX filled segments (#8949): "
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
    Matcher matcher = PLACEHOLDER.matcher(seg);
    while (matcher.find()) {
      tokens.add(matcher.group());
    }
    return tokens;
  }

  /**
   * Load segments for one canonical bundle. When {@code onlyTuids} is non-null,
   * only those tuids are collected; otherwise every TU in the bundle.
   */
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
    URL url = PSCmsUiEditorResidualMessagesTmxParityTest.class.getResource("/i18n/" + name);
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
