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
 * 21-locale ship-matrix parity guard for the {@code perc.ui.assembly*} and {@code perc.ui.auth*}
 * namespaces in {@code CmsUi.tmx} (issue #8833, parent #4530).
 *
 * <p>On {@code main} prior to #8833, all 121 {@code perc.ui.assembly*} and 78 {@code
 * perc.ui.auth*} translation units carried no non-English segment at all (#9017 later backfilled
 * the 18 unified-session assembly keys from #9014, taking the assembly count to 139, and #9048
 * backfilled the 25 #8967 layout/style/region override keys, taking it to 164; #8969 added the
 * 23 widget-asset scope keys, taking it to 187; #9244 added the 2 live-preview viewport
 * undo/redo aria keys, taking it to 196, and #9266 raises the pin to match; #9577 cataloged the
 * #9554 review-revert-unavailable key, taking it to 208). This test pins the
 * #8833 backfill: every TU in scope must ship a non-blank segment for {@code en-us} and for each
 * of the 21 ship-matrix non-en locales (same {@code REQUIRED_NON_EN_LOCALES} contract as {@code
 * PSDesignMessagesTmxParityTest}), with message placeholders ({@code {0}}, {@code {1}})
 * preserved exactly, with embedded executable/identity literals ({@code itemmanagement}, the
 * {@code https://example.com} URL-only segment, the {@code http} / {@code https} / {@code mailto}
 * scheme tokens, {@code YubiKey}, {@code .txt}) kept byte-identical in every locale, and with the
 * shipped segments agreeing with any surviving entry in the checked-in {@code
 * scripts/cache/i18n_translate.json} (cache key {@code sha256(target + "\0" + source)}, same as
 * {@code i18n_translate.cache_key}).
 */
public class PSAssemblyAuthMessagesTmxParityTest {

  /** Namespace pinned by issue #8833: Active Assembly authoring surface in {@code CmsUi.tmx}. */
  private static final String ASSEMBLY_PREFIX = "perc.ui.assembly";

  /** Namespace pinned by issue #8833: modern auth surface in {@code CmsUi.tmx}. */
  private static final String AUTH_PREFIX = "perc.ui.auth";

  /** Non-en ship-matrix locales every in-scope {@code <tu>} must cover (issue #8833). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /** Message placeholders such as {@code {0}} or {@code {name}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /**
   * Executable/identity literals embedded in the assembly/auth source strings that translation
   * must never rewrite (sibling #8832 precedent): the {@code itemmanagement} module token, the
   * URL-only example segment, the link-scheme tokens, the {@code YubiKey} brand token, and the
   * {@code .txt} download suffix. Surrounding prose translates; these tokens stay byte-identical
   * in every locale.
   */
  private static final List<String> EMBEDDED_IDENTIFIERS =
      List.of("itemmanagement", "https://example.com", "YubiKey", ".txt");

  /** Scheme tokens that must survive in the link-address guidance segment. */
  private static final List<String> SCHEME_TOKENS = List.of("http", "https", "mailto");

  @Test
  public void assemblyAuthKeys_haveExpectedCounts() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    long assemblyCount =
        segsByTuid.keySet().stream().filter(t -> t.startsWith(ASSEMBLY_PREFIX)).count();
    long authCount = segsByTuid.keySet().stream().filter(t -> t.startsWith(AUTH_PREFIX)).count();
    assertEquals(
        285,
        assemblyCount,
        "perc.ui.assembly* TU count changed (#8833/#9017/#9048/#9197/#9244 scope; 187 -> 194"
            + " with #9197 widget-asset binary keys, 196 with #9244 viewport undo/redo keys,"
            + " 202 with #9370 widget duplicate/move keys, 207 with #9488 widget inspector"
            + " validation keys, 208 with #9577 review-revert-unavailable key, 213 with #9571"
            + " rich-text managed browse keys, 224 with #9686 page-template switch keys"
            + " (11 perc.ui.assembly@ TUs landed on main after the 213 pin), 230 with #9664"
            + " Assembly Compare draft-vs-published preset and badge keys, 232 with #9711"
            + " page-region Column span keys, 235 with #9710 Assembly Compare inline"
            + " diff toggle keys, 239 with #9665 rich-text block-format keys, 246 with #9802"
            + " create-template-from-page keys, 256 with #9845 rich-text extended"
            + " formatting/table keys, 269 with #9873/#9880 assembly keys landed on main,"
            + " 271 with #9844 asset drop-criteria keys, 273 with #9914"
            + " rich-text indent/outdent keys, 285 with #9823 rich-text link/image"
            + " attribute inspector keys)");
    assertEquals(
        81,
        authCount,
        "perc.ui.auth* TU count changed (#8833 scope; 78 -> 79 with #9203 setup code"
            + " placeholder; 79 -> 80 with #9225 recovery-code placeholder; 80 -> 81 with"
            + " #9320 trust-this-device challenge label)");
  }

  @Test
  public void assemblyAuthKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.assembly*/auth* entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.assembly/auth keys lack ship-matrix translations (#8833): "
            + offenders);
  }

  @Test
  public void assemblyAuthKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.assembly*/auth* entries in CmsUi.tmx");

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
        "CmsUi.tmx perc.ui.assembly/auth translations drop or invent placeholders (#8833): "
            + offenders);
  }

  /**
   * Embedded-identifier guard (#8833 hazard from sibling #8832): every protected literal that
   * appears in the en-us source ({@code itemmanagement}, {@code https://example.com}, {@code
   * YubiKey}, {@code .txt}) must appear byte-identically in every ship-matrix locale segment.
   * Presence as a substring is not enough: at least one occurrence must be cleanly bounded, i.e.
   * not flanked by a letter, digit, mark, or connector punctuation such as {@code _} that would
   * glue the token into surrounding prose in any script. The link-address guidance segment must
   * likewise keep the {@code http} / {@code https} / {@code mailto} scheme tokens.
   */
  @Test
  public void assemblyAuthKeys_preserveEmbeddedIdentifiersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.assembly*/auth* entries in CmsUi.tmx");

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      List<String> tokens = new ArrayList<>(EMBEDDED_IDENTIFIERS);
      if (en.contains("mailto")) {
        tokens.addAll(SCHEME_TOKENS);
      }
      for (String token : tokens) {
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
        "CmsUi.tmx perc.ui.assembly/auth translations rewrote embedded identifiers (#8833): "
            + offenders);
  }

  /**
   * Mutation proof for the boundary-aware guard (sibling #8832 Erlang BLOCK): glued shapes must
   * be rejected and the same tokens with a separating space (or punctuation/edge boundary) must
   * be accepted. Codepoints: U+0648 Arabic waw, U+0C24 Telugu ta. Latin/digit/underscore flanks
   * cover the {@code itemmanagementx} failure mode.
   */
  @Test
  public void embeddedIdentifierBoundary_rejectsGluedFlanksAndAcceptsCleanBoundaries() {
    // Clean boundaries: whitespace, punctuation, brackets, and string edges.
    assertTrue(
        hasCleanlyBoundedOccurrence("saved through itemmanagement.", "itemmanagement"));
    assertTrue(hasCleanlyBoundedOccurrence("(YubiKey)", "YubiKey"));
    assertTrue(hasCleanlyBoundedOccurrence("Download (.txt)", ".txt"));
    assertTrue(
        hasCleanlyBoundedOccurrence("itemmanagement \u0c24\u0c4b", "itemmanagement"));
    assertTrue(hasCleanlyBoundedOccurrence("\u0648 YubiKey", "YubiKey"));

    // Glued after the token: same-script letter flanks.
    assertFalse(
        hasCleanlyBoundedOccurrence("itemmanagement\u0c24\u0c4b", "itemmanagement"));
    assertFalse(hasCleanlyBoundedOccurrence("YubiKey\u0648", "YubiKey"));

    // Glued after the token: Latin letter, digit, and combining-mark flanks.
    assertFalse(hasCleanlyBoundedOccurrence("itemmanagementx", "itemmanagement"));
    assertFalse(hasCleanlyBoundedOccurrence("itemmanagement2", "itemmanagement"));
    assertFalse(hasCleanlyBoundedOccurrence("itemmanagement\u0c3e", "itemmanagement"));

    // Glued before the token: Arabic waw, Latin letter, and underscore flanks.
    assertFalse(hasCleanlyBoundedOccurrence("\u0648itemmanagement.", "itemmanagement"));
    assertFalse(hasCleanlyBoundedOccurrence("xitemmanagement", "itemmanagement"));
    assertFalse(hasCleanlyBoundedOccurrence("_itemmanagement", "itemmanagement"));

    // Absent token is never a clean occurrence; a later clean occurrence counts.
    assertFalse(hasCleanlyBoundedOccurrence("nothing here", "itemmanagement"));
    assertTrue(
        hasCleanlyBoundedOccurrence(
            "\u0648itemmanagement and itemmanagement.", "itemmanagement"));
  }

  /**
   * Cache-agreement guard (same contract as {@code PSDesignMessagesTmxParityTest} for #8832):
   * a re-run of {@code i18n_translate.py} must never write a stale cached segment back over the
   * shipped TMX. Missing cache keys are fine (uncached); disagreements fail.
   */
  @Test
  public void assemblyAuthCache_agreesWithShippedTmx() throws Exception {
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
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#8833): " + offenders);
  }

  /**
   * Returns true when {@code seg} contains {@code token} at an occurrence whose immediate
   * neighbours (if any) are not identifier glue: no Unicode letter, number, combining/enclosing
   * mark, or connector punctuation (which includes {@code _}). Neighbours are read as code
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

  /** Mirror of {@code i18n_translate.cache_key}: {@code sha256(target + "\0" + text)}. */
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
      if (!tuid.startsWith(ASSEMBLY_PREFIX) && !tuid.startsWith(AUTH_PREFIX)) {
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
    URL url = PSAssemblyAuthMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
