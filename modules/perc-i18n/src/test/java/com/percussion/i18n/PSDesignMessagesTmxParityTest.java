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
import java.util.Collections;
import java.util.HexFormat;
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
 * 21-locale ship-matrix parity guard for the {@code perc.ui.design*} namespace in {@code
 * CmsUi.tmx} (issue #8832, parent #4530).
 *
 * <p>On {@code main} prior to #8832, 254 of 258 {@code perc.ui.design*} translation units carried
 * no non-English segment at all. This test pins the #8832 backfill: every {@code
 * perc.ui.design*} TU must ship a non-blank segment for {@code en-us} and for each of the 21
 * ship-matrix non-en locales (same {@code REQUIRED_NON_EN_LOCALES} contract as {@code
 * PSExplorerBatchHelperKeysTmxTest}), with message placeholders ({@code {0}}, {@code {name}},
 * ...) preserved exactly, and with the shipped segments agreeing with any surviving entry in
 * the checked-in {@code scripts/cache/i18n_translate.json} (cache key {@code
 * sha256(target + "\\0" + source)}, same as {@code i18n_translate.cache_key}).
 */
public class PSDesignMessagesTmxParityTest {

  /** Namespace pinned by issue #8832: every {@code perc.ui.design*} TU in {@code CmsUi.tmx}. */
  private static final String DESIGN_PREFIX = "perc.ui.design";

  /** Non-en ship-matrix locales every design {@code <tu>} must cover (issue #8832). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} or {@code {name}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Executable/identity literals embedded in design source strings that machine translation must
   * never rewrite (sibling PR #8911 Erlang BLOCK precedent): runbook/help-doc route ids, the
   * {@code legacyAssembler} identifier, the ADR slot-layout keys, the install-root package path,
   * and the rescan query flag. Surrounding prose translates; these tokens stay byte-identical in
   * every locale.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS =
      List.of(
          "?rescan=true",
          "admin-legacy-definition-xml-upgrade-path",
          "admin-xsl-legacy-assembler",
          "legacyAssembler",
          "ADR-003",
          "slot_layout",
          "slot_styles",
          "modules/perc-packages");

  /**
   * Exact product-sense pins for the three wrong-sense design segments corrected by #8943
   * (residual of #8832): "Property name" is an attribute name (Hebrew {@code שם המאפיין}), not a
   * real-estate asset ({@code שם הנכס}); "Choose an assembler." is a template assembler
   * (Simplified Chinese {@code 选择一个组装器。}, Traditional {@code 選擇一個組裝器。}), not a code
   * assembler/compiler ({@code 汇编器}/{@code 彙編器}). The zh-tw segment is the OpenCC s2tw
   * companion of the zh-cn fix.
   */
  private static final Map<String, Map<String, String>> PINNED_SENSE =
      Map.ofEntries(
          Map.entry("perc.ui.design.modern@Property name", Map.of("he", "שם המאפיין")),
          Map.entry(
              "perc.ui.design.modern@Choose an assembler.",
              Map.of("zh-cn", "选择一个组装器。", "zh-tw", "選擇一個組裝器。")));

  @Test
  public void designKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.design* entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        offenders.add(tuid + " (missing/blank en-us)");
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          offenders.add(tuid + " (missing/blank " + lang + ")");
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.design keys lack ship-matrix translations (#8832): " + offenders);
  }

  @Test
  public void designKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.design* entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      List<String> enTokens = placeholderTokens(en);
      if (enTokens.isEmpty()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null || seg.isBlank()) {
          continue;
        }
        List<String> segTokens = placeholderTokens(seg);
        if (!enTokens.equals(segTokens)) {
          offenders.add(
              tuid
                  + " ["
                  + lang
                  + "] en="
                  + enTokens
                  + " seg="
                  + segTokens
                  + " text="
                  + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.design translations drop or invent placeholders (#8832): "
            + offenders);
  }

  /**
   * Embedded-identifier guard (#8832 hazard from sibling PR #8911): every protected literal that
   * appears in the en-us source (route ids, {@code legacyAssembler}, {@code slot_layout} /
   * {@code slot_styles}, {@code modules/perc-packages}, {@code ?rescan=true}) must appear
   * byte-identically in every ship-matrix locale segment; translation may only change the
   * surrounding prose. Presence as a substring is not enough (Erlang BLOCK on PR #8913): at
   * least one occurrence must be cleanly bounded, i.e. not flanked by a letter, digit, mark, or
   * connector punctuation such as {@code _} that would glue the token into surrounding prose in
   * any script (for example a Telugu/Arabic/Bengali letter directly against the token, or a
   * Latin suffix as in {@code slot_styleseller}).
   */
  @Test
  public void designKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.design* entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String token : EMBEDDED_IDENTIFIERS) {
        if (!en.contains(token)) {
          continue;
        }
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          String seg = segs.get(lang);
          if (seg == null || seg.isBlank()) {
            continue;
          }
          if (!hasCleanlyBoundedOccurrence(seg, token)) {
            offenders.add(
                tuid
                    + " ["
                    + lang
                    + "] lost or glued embedded identifier '"
                    + token
                    + "' (no cleanly bounded occurrence) in: "
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.design translations rewrote embedded identifiers (#8832): "
            + offenders);
  }

  /**
   * Mutation proof for the boundary-aware guard (Erlang BLOCK on PR #8913): the five glued
   * shapes that shipped under the old {@code contains()} check must be rejected, and the same
   * tokens with a separating space (or punctuation/edge boundary) must be accepted. Codepoints:
   * U+0648 Arabic waw, U+09B8 Bengali sa, U+0C24 Telugu ta. Latin/digit/underscore flanks cover
   * the PR #8911 {@code slot_styleseller} failure mode.
   */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    // Clean boundaries: whitespace, punctuation, brackets, and string edges.
    assertTrue(hasCleanlyBoundedOccurrence("retry with ?rescan=true (see)", "?rescan=true"));
    assertTrue(
        hasCleanlyBoundedOccurrence(
            "(admin-xsl-legacy-assembler)", "admin-xsl-legacy-assembler"));
    assertTrue(
        hasCleanlyBoundedOccurrence("ADR-003 slot_layout and slot_styles.", "slot_styles"));
    assertTrue(
        hasCleanlyBoundedOccurrence("slot_styles \u0c24\u0c4b", "slot_styles"));
    assertTrue(hasCleanlyBoundedOccurrence("\u0648 legacyAssembler", "legacyAssembler"));

    // Glued after the token: same-script letter flanks from the PR #8913 findings.
    assertFalse(hasCleanlyBoundedOccurrence("?rescan=true\u0c24\u0c4b", "?rescan=true"));
    assertFalse(hasCleanlyBoundedOccurrence("slot_styles\u09b8\u09b9", "slot_styles"));
    assertFalse(hasCleanlyBoundedOccurrence("slot_styles\u0c24\u0c4b", "slot_styles"));

    // Glued after the token: Latin letter, digit, and combining-mark flanks.
    assertFalse(hasCleanlyBoundedOccurrence("slot_styleseller", "slot_styles"));
    assertFalse(hasCleanlyBoundedOccurrence("slot_styles2", "slot_styles"));
    assertFalse(hasCleanlyBoundedOccurrence("slot_styles\u0c3e", "slot_styles"));

    // Glued before the token: Arabic waw, Latin letter, and underscore flanks.
    assertFalse(hasCleanlyBoundedOccurrence("\u0648legacyAssembler", "legacyAssembler"));
    assertFalse(hasCleanlyBoundedOccurrence("\u0648slot_styles.", "slot_styles"));
    assertFalse(hasCleanlyBoundedOccurrence("xslot_styles", "slot_styles"));
    assertFalse(hasCleanlyBoundedOccurrence("_slot_styles", "slot_styles"));

    // Absent token is never a clean occurrence; a later clean occurrence counts.
    assertFalse(hasCleanlyBoundedOccurrence("slot_layout only", "slot_styles"));
    assertTrue(
        hasCleanlyBoundedOccurrence("\u0648slot_styles and slot_styles.", "slot_styles"));
  }

  @Test
  public void designKeys_usePinnedProductSenses() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : PINNED_SENSE.entrySet()) {
      Map<String, String> segs = segsByTuid.get(pin.getKey());
      if (segs == null) {
        offenders.add(pin.getKey() + " missing");
        continue;
      }
      for (Map.Entry<String, String> e : pin.getValue().entrySet()) {
        String actual = segs.get(e.getKey());
        if (!e.getValue().equals(actual)) {
          offenders.add(
              pin.getKey()
                  + " ["
                  + e.getKey()
                  + "] expected="
                  + e.getValue()
                  + " actual="
                  + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.design product-sense pins failed (#8943): " + offenders);
  }

  /**
   * Cache-agreement guard (same contract as {@code PSExplorerBatchHelperKeysTmxTest} for issue
   * #7116): a re-run of {@code i18n_translate.py} must never write a stale cached segment back
   * over the shipped TMX. Missing cache keys are fine (uncached); disagreements fail.
   */
  @Test
  public void designCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (cachedValue != null && !cachedValue.equals(seg)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8832): " + offenders);
  }

  /**
   * Returns true when {@code seg} contains {@code token} at an occurrence whose immediate
   * neighbours (if any) are not identifier glue: no Unicode letter, number, combining/enclosing
   * mark, or connector punctuation (which includes {@code _}). This rejects glued flankings in
   * any script (for example an Arabic, Bengali, or Telugu letter directly against the token, a
   * Latin suffix as in {@code slot_styleseller}, or a trailing digit) while accepting
   * whitespace, punctuation, bracket, and string-edge boundaries. Neighbours are read as code
   * points, not UTF-16 chars, so supplementary-plane letters are handled correctly.
   */
  static boolean hasCleanlyBoundedOccurrence(String seg, String token) {
    int idx = seg.indexOf(token);
    while (idx >= 0) {
      boolean beforeGlued = idx > 0 && isBoundaryGlueCodePoint(seg.codePointBefore(idx));
      int afterIdx = idx + token.length();
      boolean afterGlued =
          afterIdx < seg.length() && isBoundaryGlueCodePoint(seg.codePointAt(afterIdx));
      if (!beforeGlued && !afterGlued) {
        return true;
      }
      idx = seg.indexOf(token, idx + 1);
    }
    return false;
  }

  private static boolean isBoundaryGlueCodePoint(int codePoint) {
    int type = Character.getType(codePoint);
    return type == Character.UPPERCASE_LETTER
        || type == Character.LOWERCASE_LETTER
        || type == Character.TITLECASE_LETTER
        || type == Character.MODIFIER_LETTER
        || type == Character.OTHER_LETTER
        || type == Character.DECIMAL_DIGIT_NUMBER
        || type == Character.LETTER_NUMBER
        || type == Character.OTHER_NUMBER
        || type == Character.COMBINING_SPACING_MARK
        || type == Character.NON_SPACING_MARK
        || type == Character.ENCLOSING_MARK
        || type == Character.CONNECTOR_PUNCTUATION;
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

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\\0" + text)}. */
  private static String translateCacheKey(String text, String target) throws Exception {
    MessageDigest digest = MessageDigest.getInstance("SHA-256");
    digest.update(target.getBytes(StandardCharsets.UTF_8));
    digest.update((byte) 0);
    digest.update(text.getBytes(StandardCharsets.UTF_8));
    return HexFormat.of().formatHex(digest.digest());
  }

  /**
   * Resolve {@code scripts/cache/i18n_translate.json} portably: prefer the module-relative path
   * (Maven surefire runs with the module dir as CWD), then fall back to repo-root-relative.
   */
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
   * Parse a flat JSON {@code {"key": "value", ...}} object. Only string keys/values are
   * supported; full JSON is not needed for the checked-in string cache.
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
        case '/':
          sb.append('/');
          break;
        case 'b':
          sb.append('\b');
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
        case 'u':
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
          break;
        default:
          throw new IllegalArgumentException("Bad escape '\\" + e + "' in cache JSON"); // mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #7116) — backslash is JSON-escape in test helper message, not OS path; real paths use Paths.get joins
      }
    }
  }

  private static Map<String, Map<String, String>> loadSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");

    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(DESIGN_PREFIX)) {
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

  /**
   * Resolve {@code CmsUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSDesignMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
