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
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * Cross-namespace variant parity guard for the 36 adjudicated {@code (en, lang)} groups of issue
 * #8941 (parent #4530), discovered during #8833 (PR #8940): 47 segments whose shipped TMX text
 * disagreed with the checked-in translation cache for EN strings shared with the {@code
 * perc.ui.assembly*}/{@code perc.ui.auth*} scope, plus the zh-tw {@code New folder} companion of
 * the {@code Folder} adjudication (48 filed segments).
 *
 * <p>Each group below pins the single canonical segment every TU carrying that EN string must ship
 * in that locale across {@code CmsUi.tmx}, {@code SystemResources.tmx} and {@code
 * DeveloperUi.tmx}, together with the exact TU count carrying the pair and cache agreement
 * ({@code sha256(lang + "\0" + en)} in {@code scripts/cache/i18n_translate.json}, same contract as
 * the sibling {@code *MessagesTmxParityTest} guards). Adjudications corrected wrong-sense cache
 * entries where the cache was wrong (Apply in ar/bn/he/hi/it/nb/sv/zh-cn/zh-tw, Folder/New folder
 * zh-tw Taiwan lexeme, Italic pl) and aligned minority TMX variants to the correct-sense shipped
 * form elsewhere. English sources are unchanged; a re-run of {@code i18n_translate.py} must never
 * write a divergent variant back.
 */
public class PSCrossNamespaceVariantTmxParityTest {

  /** Canonical TMX files scanned for every adjudicated group. */
  private static final List<String> TMX_FILES =
      List.of("CmsUi.tmx", "SystemResources.tmx", "DeveloperUi.tmx");

  /** Adjudicated groups (#8941): en text -> (lang -> canonical segment). */
  private static final Map<String, Map<String, String>> CANONICAL =
      Map.ofEntries(
      Map.entry("Apply", Map.ofEntries(Map.entry("ar", "\u062a\u0637\u0628\u064a\u0642"), Map.entry("bn", "\u09aa\u09cd\u09b0\u09af\u09bc\u09cb\u0997 \u0995\u09b0\u09c1\u09a8"), Map.entry("he", "\u05d4\u05d7\u05dc"), Map.entry("hi", "\u0932\u093e\u0917\u0942 \u0915\u0930\u0928\u093e"), Map.entry("it", "Applica"), Map.entry("nb", "Bruk"), Map.entry("pl", "Stosowa\u0107"), Map.entry("ru", "\u041f\u0440\u0438\u043c\u0435\u043d\u044f\u0442\u044c"), Map.entry("sv", "Verkst\u00e4ll"), Map.entry("te", "\u0c35\u0c30\u0c4d\u0c24\u0c3f\u0c02\u0c2a\u0c1c\u0c47\u0c2f\u0c02\u0c21\u0c3f"), Map.entry("zh-cn", "\u5e94\u7528"), Map.entry("zh-tw", "\u61c9\u7528"))),
      Map.entry("Bold", Map.ofEntries(Map.entry("uk", "\u0436\u0438\u0440\u043d\u0438\u0439"))),
      Map.entry("Cancel", Map.ofEntries(Map.entry("hi", "\u0930\u0926\u094d\u0926 \u0915\u0930\u0928\u093e"))),
      Map.entry("Close", Map.ofEntries(Map.entry("bn", "\u09ac\u09a8\u09cd\u09a7"), Map.entry("hi", "\u092c\u0902\u0926 \u0915\u0930\u0928\u093e"), Map.entry("pl", "Zamkn\u0105\u0107"), Map.entry("ru", "\u0417\u0430\u043a\u0440\u044b\u0432\u0430\u0442\u044c"))),
      Map.entry("Content", Map.ofEntries(Map.entry("hi", "\u0938\u093e\u092e\u0917\u094d\u0930\u0940"))),
      Map.entry("Enter a valid email address.", Map.ofEntries(Map.entry("lou", "Enter yon valid im\u00e8l address."))),
      Map.entry("Folder", Map.ofEntries(Map.entry("zh-tw", "\u8cc7\u6599\u593e"))),
      Map.entry("Italic", Map.ofEntries(Map.entry("es", "Cursiva"), Map.entry("pl", "Kursywa"))),
      Map.entry("Loading workflow\u2026", Map.ofEntries(Map.entry("bn", "\u0995\u09b0\u09cd\u09ae\u09aa\u09cd\u09b0\u09ac\u09be\u09b9 \u09b2\u09cb\u09a1 \u09b9\u099a\u09cd\u099b\u09c7\u2026"))),
      Map.entry("New folder", Map.ofEntries(Map.entry("zh-tw", "\u65b0\u5efa\u8cc7\u6599\u593e"))),
      Map.entry("Preview", Map.ofEntries(Map.entry("lou", "Pr\u00e9vi"))),
      Map.entry("Remove", Map.ofEntries(Map.entry("es", "Eliminar"), Map.entry("te", "\u0c24\u0c40\u0c38\u0c3f\u0c35\u0c47\u0c2f\u0c02\u0c21\u0c3f"), Map.entry("zh-tw", "\u79fb\u9664"))),
      Map.entry("Removed", Map.ofEntries(Map.entry("hi", "\u0928\u093f\u0915\u093e\u0932\u093e \u0917\u092f\u093e"))),
      Map.entry("Slots", Map.ofEntries(Map.entry("te", "\u0c38\u0c4d\u0c32\u0c3e\u0c1f\u0c4d\u200c\u0c32\u0c41"))),
      Map.entry("Template", Map.ofEntries(Map.entry("es", "Plantilla"), Map.entry("hi", "\u0916\u093e\u0915\u093e"))),
      Map.entry("This field is required.", Map.ofEntries(Map.entry("bn", "\u098f\u0987 \u0995\u09cd\u09b7\u09c7\u09a4\u09cd\u09b0\u099f\u09bf \u09aa\u09cd\u09b0\u09af\u09bc\u09cb\u099c\u09a8\u0964"), Map.entry("es", "Este campo es obligatorio."))),
      Map.entry("Yes", Map.ofEntries(Map.entry("es", "S\u00ed"))));
  /**
   * Exact number of TUs carrying each adjudicated (en, lang) pair across the three TMX files.
   * Counts include the Publish sub-namespace backfill TUs added by PR #8995 (#8891), the
   * admin backfill TUs added by PR #8997 (#8892), the Architecture & Profile backfill
   * TUs added by PR #9000 (#8893), and the DeveloperUi Batch 5 T-Z backfill TU added by
   * issue #8935 (DeveloperUi Template es/hi) after #8941 landed (Remove es/te/zh-tw via
   * profile.modern@Remove, Template es/hi, Cancel hi via profile.modern@Cancel, Close
   * bn/hi/pl/ru via architecture.modern@Close, Preview lou); canonical segments are
   * unchanged. Counts are the recount-verified union actuals after the #8997 rebase onto
   * #9000 and the #8935 T-Z backfill (Cancel hi=22, Close=13, Remove es/te/zh-tw=10/9/9,
   * Template es/hi=7/7), plus the #8895 residual backfill (Cancel hi=23 via
   * contentBrowser@Cancel, canonical segment unchanged), plus the #9013 SSO
   * backfill (Remove es/te/zh-tw=11/10/10 and Yes es=8 via the new
   * perc.ui.admin.sso@Remove / @Yes segments, canonical segments unchanged), plus
   * the #9119 config-catalog backfill (Cancel hi=24 and Yes es=9 via the new
   * perc.ui.admin.configcatalog@Cancel / @Yes segments, canonical segments unchanged), plus
   * the #9240 factor-inspector backfill (Cancel hi=25 via the new
   * perc.ui.admin.authreadiness@Cancel segment, canonical segments unchanged), plus
   * the #8487 final batch-B explorer backfill (Content hi=9 via perc.ui.explorer@Content,
   * Removed hi=3 via perc.ui.explorer@Removed, Remove te/zh-tw=11/11 via
   * perc.ui.explorer@Remove; canonical segments unchanged, re-verified by
   * adjudicatedGroups_shipCanonicalSegmentInEveryNamespace).
   */
  private static final Map<String, Map<String, Integer>> EXPECTED_COUNTS =
      Map.ofEntries(
      Map.entry("Apply", Map.ofEntries(Map.entry("ar", 6), Map.entry("bn", 6), Map.entry("he", 6), Map.entry("hi", 6), Map.entry("it", 6), Map.entry("nb", 6), Map.entry("pl", 6), Map.entry("ru", 6), Map.entry("sv", 6), Map.entry("te", 6), Map.entry("zh-cn", 6), Map.entry("zh-tw", 6))),
      Map.entry("Bold", Map.ofEntries(Map.entry("uk", 4))),
      Map.entry("Cancel", Map.ofEntries(Map.entry("hi", 25))),
      Map.entry("Close", Map.ofEntries(Map.entry("bn", 13), Map.entry("hi", 13), Map.entry("pl", 13), Map.entry("ru", 13))),
      Map.entry("Content", Map.ofEntries(Map.entry("hi", 9))),
      Map.entry("Enter a valid email address.", Map.ofEntries(Map.entry("lou", 2))),
      Map.entry("Folder", Map.ofEntries(Map.entry("zh-tw", 8))),
      Map.entry("Italic", Map.ofEntries(Map.entry("es", 4), Map.entry("pl", 4))),
      Map.entry("Loading workflow\u2026", Map.ofEntries(Map.entry("bn", 2))),
      Map.entry("New folder", Map.ofEntries(Map.entry("zh-tw", 3))),
      Map.entry("Preview", Map.ofEntries(Map.entry("lou", 11))),
      Map.entry("Remove", Map.ofEntries(Map.entry("es", 11), Map.entry("te", 11), Map.entry("zh-tw", 11))),
      Map.entry("Removed", Map.ofEntries(Map.entry("hi", 3))),
      Map.entry("Slots", Map.ofEntries(Map.entry("te", 3))),
      Map.entry("Template", Map.ofEntries(Map.entry("es", 7), Map.entry("hi", 7))),
      Map.entry("This field is required.", Map.ofEntries(Map.entry("bn", 3), Map.entry("es", 3))),
      Map.entry("Yes", Map.ofEntries(Map.entry("es", 9))));
  @Test
  public void adjudicatedGroups_shipCanonicalSegmentInEveryNamespace() throws Exception {
    Map<String, List<String>> offendersByGroup = collectOffenders();
    List<String> offenders = new ArrayList<>();
    offendersByGroup.forEach((g, list) -> offenders.addAll(list));
    assertTrue(
        offenders.isEmpty(),
        "Cross-namespace variants diverged from the #8941 adjudication: " + offenders);
  }

  @Test
  public void adjudicatedGroups_cacheAgreesWithCanonical() throws Exception {
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> enEntry : CANONICAL.entrySet()) {
      String en = enEntry.getKey();
      for (Map.Entry<String, String> langEntry : enEntry.getValue().entrySet()) {
        String lang = langEntry.getKey();
        String canonical = langEntry.getValue();
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!canonical.equals(cachedValue)) {
          offenders.add(
              en + " [" + lang + "] cache=" + cachedValue + " canonical=" + canonical);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with the #8941 canonical segments: " + offenders);
  }

  @Test
  public void adjudicatedGroups_haveExpectedCounts() throws Exception {
    Map<String, Map<String, Integer>> counts = countAdjudicatedPairs();
    assertEquals(
        EXPECTED_COUNTS,
        counts,
        "Adjudicated (en, lang) TU counts changed (#8941 scope); update the pin deliberately");
  }

  private Map<String, List<String>> collectOffenders() throws Exception {
    Map<String, List<String>> offenders = new LinkedHashMap<>();
    for (String file : TMX_FILES) {
      Path tmx = resolveTmx(file);
      assertNotNull(tmx, file + " not found");
      NodeList tus = parse(tmx).getElementsByTagName("tu");
      for (int i = 0; i < tus.getLength(); i++) {
        Element tu = (Element) tus.item(i);
        String tuid = tu.getAttribute("tuid");
        Map<String, String> segs = segsByLang(tu);
        String en = segs.get("en-us");
        if (en == null || !CANONICAL.containsKey(en)) {
          continue;
        }
        CANONICAL
            .get(en)
            .forEach(
                (lang, canonical) -> {
                  String seg = segs.get(lang);
                  if (seg != null && !seg.equals(canonical)) {
                    offenders
                        .computeIfAbsent(en + " [" + lang + "]", k -> new ArrayList<>())
                        .add(file + " " + tuid + " seg=" + seg + " canonical=" + canonical);
                  }
                });
      }
    }
    return offenders;
  }

  private Map<String, Map<String, Integer>> countAdjudicatedPairs() throws Exception {
    Map<String, Map<String, Integer>> counts = new LinkedHashMap<>();
    for (String file : TMX_FILES) {
      Path tmx = resolveTmx(file);
      assertNotNull(tmx, file + " not found");
      NodeList tus = parse(tmx).getElementsByTagName("tu");
      for (int i = 0; i < tus.getLength(); i++) {
        Element tu = (Element) tus.item(i);
        Map<String, String> segs = segsByLang(tu);
        String en = segs.get("en-us");
        if (en == null || !CANONICAL.containsKey(en)) {
          continue;
        }
        String enKey = en;
        CANONICAL
            .get(en)
            .keySet()
            .forEach(
                lang -> {
                  if (segs.containsKey(lang)) {
                    counts
                        .computeIfAbsent(enKey, k -> new LinkedHashMap<>())
                        .merge(lang, 1, Integer::sum);
                  }
                });
      }
    }
    return counts;
  }

  private static Map<String, String> segsByLang(Element tu) {
    Map<String, String> segs = new LinkedHashMap<>();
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
    return segs;
  }

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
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

  /**
   * Parse a flat JSON {@code {"key": "value", ...}} object. Only string keys/values are supported;
   * full JSON is not needed for the checked-in string cache.
   */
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
          throw new IllegalArgumentException("Bad escape '" + e + "' in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7116) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
      }
    }
  }

  /**
   * Resolve a TMX file portably: prefer the test classpath resource (Maven surefire), then fall
   * back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveTmx(String file) throws URISyntaxException {
    URL url = PSCrossNamespaceVariantTmxParityTest.class.getResource("/i18n/" + file);
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", file),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", file),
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
}
