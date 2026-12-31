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
 * 21-locale ship-matrix parity guard for the {@code perc.ui.admin.configcatalog@*} namespace in
 * {@code CmsUi.tmx} (issue #9119, parent epic #9029).
 *
 * <p>All 76 {@code perc.ui.admin.configcatalog@*} TUs (the distinct {@code messages.ts} values for
 * the Admin Configuration Catalog screen) shipped absent from {@code CmsUi.tmx} at the #9119
 * baseline. Issue #9234 backfilled the remaining 31 distinct keys added by #9189 (pending-restart
 * detail), #9121 (backup history), and #9190 (audit history), bringing the namespace to 107 TUs
 * (123 {@code CONFIG_*} constants). Issue #9269 added 5 audit action/export keys, bringing the
 * namespace to 112 TUs (128 {@code CONFIG_*} constants). Issue #9268 externalized the last two
 * hardcoded ISO-8601 audit-filter placeholder examples (2026-01-01T00:00:00Z /
 * 2026-12-31T23:59:59Z), bringing the namespace to 114 TUs (130 {@code CONFIG_*} constants) —
 * the literals stay byte-identical in every locale. Issue #9358 added 5 browse-filter keys,
 * bringing the namespace to 119 TUs (135 {@code CONFIG_*} constants). Issue #9397 added 5
 * schema-driven constraint metadata keys (range/min/max hints and min/max validation errors; the
 * non-integer validation term reuses the existing {@code perc.ui.assembly@Enter a whole number.}
 * TU), bringing the namespace to 124 TUs. Issue #9481 added 4 reset-to-default keys
 * (Reset to default / Resetting... / Reset to the shipped default value. / the reset
 * confirmation prompt), bringing the namespace to 128 TUs. Issue #9483 added 7 list chip-editor
 * keys (Add entry / Remove {0} / blank-entry and duplicate-entry guards / generic comma-separated
 * hint / origin-URL hint / AAGUID-UUID hint), bringing the namespace to 135 TUs. The #9483
 * Erlang-fix follow-up added 1 wildcard-free WebAuthn origin hint key (the CORS origin hint's
 * `*` advice is invalid for `auth.webauthn.allowedOrigins`, which `PSWebAuthnConfigResolver`
 * rejects), bringing the namespace to 136 TUs. Issue #9558 added 2 export-format keys
 * (Export format / Export .properties), bringing the namespace to 138 TUs. Issue #9561
 * added 1 .properties import format hint key, bringing the namespace to 139 TUs. Issue #9653
 * added 1 role-aware read-only mode key for Designer callers (canEdit=false), bringing the
 * namespace to 140 TUs. Issue #9654 added 2 browse-table pagination keys (result-count summary
 * / entries-per-page label; Previous/Next reuse the audit keys), bringing the namespace to 142
 * TUs. Issue #9703 added 4 selective-import keys (Show changed / issues only / Select all visible
 * changed import rows / Select {0} for import / Apply selected ({0})), bringing the namespace to
 * 160 TUs in the same lockstep (19 MT locales via `i18n_translate_direct.py`, `zh-tw` derived from
 * `zh-cn` via OpenCC `s2tw`). This test pins the #9119/#9234/#9269/#9268/#9358/#9397/#9481/#9483/#9558/#9561/#9653/#9654
 * backfill: every TU in scope
 * must ship a non-blank segment
 * for {@code en-us} and for each of the 21 ship-matrix non-en locales (same {@code
 * REQUIRED_NON_EN_LOCALES} contract as the sibling admin parity guards), with message
 * placeholders ({@code {0}}) preserved exactly, with embedded technical literals ({@code JSON},
 * {@code server.properties}, {@code config.xml}, {@code ********}) kept byte-identical in every
 * locale, with the reviewed Arabic sense pins holding (the machine pass transliterated {@code
 * JSON} as جسون in two short cells; repaired to keep the literal; the #9234 machine pass also
 * rendered the actor {@code {1}} in "Pending restart since {0} by {1}" as a deadline in nine
 * locales; pinned to the actor sense), and with the shipped segments
 * agreeing with the checked-in {@code scripts/cache/i18n_translate.json} entry (cache key {@code
 * sha256(target + "\0" + source)}, same as {@code i18n_translate.cache_key}).
 *
 * <p>Backfill: TUs seeded with {@code en-us} + {@code lou} mirror, the 19 MT locales filled by
 * {@code i18n_translate_direct.py --tuid-prefix perc.ui.admin.configcatalog@ --batch-size 25},
 * and {@code zh-tw} derived from {@code zh-cn} via OpenCC {@code s2tw} (generic strings reuse
 * their existing accepted zh-tw cache entries). {@code lou} is the pre-existing mirror pattern
 * (identical to {@code en-us}) and is not required to carry a cache entry. Issue #9234 added the
 * 31 missing keys (76 -&gt; 107) with the same pipeline and cache-in-lockstep contract. Issue
 * #9269 added 5 audit action/export keys (107 -&gt; 112) in the same lockstep. Issue #9268 added
 * 2 ISO-8601 placeholder keys (112 -&gt; 114) in the same lockstep. Issue #9358 added 5
 * browse-filter keys (Show / All / Writable / Pending restart only / Clear filters; the
 * Read-only pill reuses the existing Read-only term), bringing the namespace to 119 TUs
 * (135 {@code CONFIG_*} constants) — the common-word cells reuse the existing
 * cross-namespace cache entries verbatim. Issue #9397 added 5 constraint-editor keys
 * (Allowed range / Minimum / Maximum / Value must be at least / Value must be at most),
 * bringing the namespace to 124 TUs with fresh 21-locale segments and cache entries.
 * Issue #9481 added 4 reset-to-default keys in the same lockstep (128 TUs). Issue #9483 added
 * the 7 list chip-editor keys in the same lockstep (135 TUs); cells whose (source, locale) pair
 * already had an accepted cache entry (for example the common-word Add/Remove terms) reuse that
 * cached wording verbatim. The #9483 Erlang-fix follow-up added the wildcard-free WebAuthn origin
 * hint in the same lockstep (136 TUs; `zh-tw` derived from `zh-cn` via OpenCC `s2tw`).
 * Issue #9558 added the 2 export-format keys in the same lockstep (138 TUs; 19 MT locales via
 * `i18n_translate_direct.py`, `zh-tw` derived from `zh-cn` via OpenCC `s2tw`). Issue #9561
 * added 1 .properties import format hint key in the same lockstep (139 TUs; `zh-tw` derived
 * from `zh-cn` via OpenCC `s2tw`). Issue #9653 added 1 role-aware read-only mode key for Designer
 * callers (canEdit=false), bringing the namespace to 140 TUs in the same lockstep. Issue #9654
 * added 2 browse-table pagination keys in the same lockstep (142 TUs).
 */
public class PSAdminConfigCatalogMessagesTmxParityTest {

  /** Namespace pinned by issue #9119: Admin Configuration Catalog surface in CmsUi.tmx. */
  private static final String CONFIGCATALOG_PREFIX = "perc.ui.admin.configcatalog@";

  /** Non-en ship-matrix locales every in-scope TU must cover (issue #9119). */
  private static final List<String> REQUIRED_NON_EN_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Total {@code perc.ui.admin.configcatalog@*} translation units in {@code CmsUi.tmx}: 76 from
   * #9119 plus 31 backfilled by #9234 plus 5 audit action/export keys added by #9269 plus
   * 2 ISO-8601 placeholder examples externalized by #9268 plus 5 browse-filter keys added
   * by #9358 plus 5 constraint-editor keys added by #9397 plus 4 reset-to-default keys
   * added by #9481 plus 7 list chip-editor keys added by #9483 plus 1 wildcard-free WebAuthn
   * origin hint key added by the #9483 Erlang-fix follow-up, plus 2 export-format keys added
   * by #9558, plus 1 .properties import format hint key added by #9561, plus 1 role-aware
   * read-only mode key added by #9653, plus 2 browse-table pagination keys added by #9654,
   * plus 14 bulk reset-to-default keys added by #9655, plus 4 selective-import keys added by
   * #9703 (Show changed / issues only / Select all visible changed import rows / Select {0} for
   * import / Apply selected ({0})).
   */
  private static final int EXPECTED_TOTAL_COUNT = 160;

  /** Message placeholders such as {@code {0}} that must survive translation. */
  private static final Pattern PLACEHOLDER = Pattern.compile("\\{[^{}]*\\}");

  /** Technical/product literals that must survive translation verbatim. */
  private static final List<String> EMBEDDED_LITERALS =
      List.of("JSON", "server.properties", "config.xml", "********", "ISO-8601");

  /**
   * Reviewed product-sense pins (source en-us -> locale -> expected segment) for the #9119
   * config-catalog backfill. The machine pass transliterated the technical literal {@code
   * JSON} in the two short Arabic cells; these pins keep the reviewed repair so a
   * cache/engine re-run cannot regress it.
   */
  private static final Map<String, Map<String, String>> SENSE_PINS =
      Map.ofEntries(
          Map.entry("Import JSON", Map.ofEntries(Map.entry("ar", "استيراد JSON"))),
          Map.entry("Paste JSON", Map.ofEntries(Map.entry("ar", "لصق JSON"))),
          // #9234 review repair: {1} is the actor (changedBy), not a deadline; the machine pass
          // rendered "by" as "until/by-deadline" in these locales.
          Map.entry(
              "Pending restart since {0} by {1}",
              Map.ofEntries(
                  Map.entry("fr", "Redémarrage en attente depuis {0} par {1}"),
                  Map.entry("hi", "{0} से {1} द्वारा पुनरारंभ लंबित है"),
                  Map.entry("ja-jp", "{0} 以降、{1} による再起動が保留されています"),
                  Map.entry("pl", "Oczekuje na ponowne uruchomienie od {0} przez {1}"),
                  Map.entry("pt", "Reinicialização pendente desde {0} por {1}"),
                  Map.entry(
                      "tr",
                      "{0} tarihinden itibaren {1} tarafından yeniden başlatma bekleniyor"),
                  Map.entry("uk", "Очікує перезавантаження з {0} від {1}"),
                  Map.entry("zh-cn", "自 {0} 起由 {1} 等待重新启动"),
                  Map.entry("zh-tw", "自 {0} 起由 {1} 等待重新啟動"))),
          // #9234 review repair: the button hides the audit history panel, so "close" must be
          // the dismiss verb, not the adjective "near/tight" or "finish the audit".
          Map.entry(
              "Close audit",
              Map.ofEntries(
                  Map.entry("de", "Audit-Historie schließen"),
                  Map.entry("fr", "Fermer l'audit"),
                  Map.entry("he", "סגור ביקורת"),
                  Map.entry("ja-jp", "監査を閉じる"),
                  Map.entry("nb", "Lukk revisjon"),
                  Map.entry("sv", "Stäng revision"))),
          // #9234 review repair: the audit date filters need the temporal "since/until" sense
          // (not "because") and the ISO-8601 literal untransliterated.
          Map.entry(
              "Since (ISO-8601)",
              Map.ofEntries(
                  Map.entry("bn", "থেকে (ISO-8601)"),
                  Map.entry("hi", "से (ISO-8601)"),
                  Map.entry("ru", "Начиная с (ISO-8601)"),
                  Map.entry("uk", "Починаючи з (ISO-8601)"))),
          Map.entry(
              "Until (ISO-8601)",
              Map.ofEntries(Map.entry("hi", "जब तक (ISO-8601)"))),
          // #9234 review repair: "masked" on audit before/after headers is data masking, matching
          // the sibling "Configured (masked)" / "masked secrets" vocabulary (not a face mask).
          // Follow-up round: hi used the face-covering person sense and ar "After" used the
          // masked-people sense; both now use the shipped data-concealment vocabulary.
          Map.entry(
              "Before (masked)",
              Map.ofEntries(
                  Map.entry("ar", "قبل (مقنع)"),
                  Map.entry("he", "לפני (מסווה)"),
                  Map.entry("hi", "पहले (छिपा हुआ)"),
                  Map.entry("ru", "До (замаскировано)"),
                  Map.entry("uk", "Раніше (замасковано)"),
                  Map.entry("zh-cn", "之前（屏蔽）"),
                  Map.entry("zh-tw", "之前（屏蔽）"))),
          Map.entry(
              "After (masked)",
              Map.ofEntries(
                  Map.entry("ar", "بعد (مقنع)"),
                  Map.entry("he", "אחרי (מסווה)"),
                  Map.entry("hi", "के बाद (छिपा हुआ)"),
                  Map.entry("ru", "После (замаскировано)"),
                  Map.entry("uk", "Після (замасковано)"),
                  Map.entry("zh-cn", "之后（屏蔽）"),
                  Map.entry("zh-tw", "之後（屏蔽）"))),
          // #9234 review repair: "Backup time" heads the timestamp column (when the backup was
          // taken), so tr must not read as a duration and uk must not read as a spare hour.
          Map.entry(
              "Backup time",
              Map.ofEntries(
                  Map.entry("tr", "Yedekleme zamanı"),
                  Map.entry("uk", "Час резервного копіювання"))),
          // #9261: "Configured (masked)" labels a masked secret value, so hi must use the
          // shipped data-concealment vocabulary (छिपा हुआ), not the face-covering-person sense.
          Map.entry(
              "Configured (masked)",
              Map.ofEntries(Map.entry("hi", "विन्यस्त (छिपा हुआ)"))));

  @Test
  public void adminConfigCatalogKeys_haveExpectedCount() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
    assertEquals(
        EXPECTED_TOTAL_COUNT,
        segsByTuid.size(),
        "perc.ui.admin.configcatalog@* TU count changed: update the #9119/#9234 parity pin"
            + " deliberately");
  }

  @Test
  public void adminConfigCatalogKeys_haveNonBlankTranslationsForShipMatrix() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
    assertFalse(segsByTuid.isEmpty(), "Expected perc.ui.admin.configcatalog@* entries in CmsUi.tmx");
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
    assertTrue(
        gaps.isEmpty(), "CmsUi.tmx perc.ui.admin.configcatalog TUs missing ship-matrix segments (#9119): " + gaps);
  }

  @Test
  public void adminConfigCatalogKeys_preservePlaceholdersInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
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
              tuid + " [" + lang + "] en=" + enTokens + " seg=" + segTokens + " text=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.configcatalog translations drop or invent placeholders (#9119): " + offenders);
  }

  @Test
  public void adminConfigCatalogKeys_preserveEmbeddedLiteralsInEveryLocale() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> segs = entry.getValue();
      String en = segs.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      for (String literal : EMBEDDED_LITERALS) {
        int expected = countOccurrences(en, literal);
        if (expected == 0) {
          continue;
        }
        for (String lang : REQUIRED_NON_EN_LOCALES) {
          String seg = segs.get(lang);
          if (seg == null || seg.isBlank()) {
            continue;
          }
          int actual = countOccurrences(seg, literal);
          if (actual != expected) {
            offenders.add(
                tuid
                    + " ["
                    + lang
                    + "] literal '"
                    + literal
                    + "' expected="
                    + expected
                    + " actual="
                    + actual
                    + " text="
                    + seg);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.configcatalog translations rewrote embedded literals (#9119): " + offenders);
  }

  @Test
  public void adminConfigCatalogSensePins_hold() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> pin : SENSE_PINS.entrySet()) {
      String en = pin.getKey();
      boolean matchedAnyTu = false;
      for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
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
        offenders.add("pin source not found in config-catalog TUs: " + en);
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.configcatalog product-sense pins failed (#9119): " + offenders);
  }

  /**
   * Regression guard: non-RTL locale segments must not carry stray bidi /
   * directional format controls (one Telugu cell had a U+061C ARABIC LETTER MARK instead of
   * the ZWNJ used by its sibling Telugu suffixes).
   */
  @Test
  public void adminConfigCatalogKeys_noStrayBidiControlsInNonRtlLocales() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      for (String lang : REQUIRED_NON_EN_LOCALES) {
        if ("ar".equals(lang) || "he".equals(lang)) {
          continue;
        }
        String seg = entry.getValue().get(lang);
        if (seg == null) {
          continue;
        }
        for (int i = 0; i < seg.length(); i++) {
          char c = seg.charAt(i);
          if (isForbiddenBidiControl(c)) {
            offenders.add(
                entry.getKey()
                    + " ["
                    + lang
                    + "] U+"
                    + String.format("%04X", (int) c)
                    + " at "
                    + i);
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "CmsUi.tmx perc.ui.admin.configcatalog segments carry stray bidi controls (#9119): " + offenders);
  }

  private static boolean isForbiddenBidiControl(char c) {
    return c == 0x061C
        || c == 0x200E
        || c == 0x200F
        || (c >= 0x202A && c <= 0x202E)
        || (c >= 0x2066 && c <= 0x2069);
  }

  /**
   * Cache-agreement guard: a re-run of {@code i18n_translate.py} must never write a stale cached
   * segment back over the shipped TMX. {@code lou} is the en-us mirror and is not
   * required to be cached.
   */
  @Test
  public void adminConfigCatalogCache_agreesWithShippedTmx() throws Exception {
    Map<String, Map<String, String>> segsByTuid = loadConfigCatalogSegsByTuid();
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
        if ("lou".equals(lang)) {
          continue;
        }
        String seg = segs.get(lang);
        if (seg == null) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (!seg.equals(cachedValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with shipped CmsUi.tmx (#9119): " + offenders);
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
    Collections.sort(tokens);
    return tokens;
  }

  private static int countOccurrences(String haystack, String needle) {
    int count = 0;
    int idx = haystack.indexOf(needle);
    while (idx >= 0) {
      count++;
      idx = haystack.indexOf(needle, idx + needle.length());
    }
    return count;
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

  private static Map<String, Map<String, String>> loadConfigCatalogSegsByTuid() throws Exception {
    Path cmsUi = resolveCmsUiTmx();
    assertNotNull(cmsUi, "CmsUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid = new LinkedHashMap<>();
    Document doc = parse(cmsUi);
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(CONFIGCATALOG_PREFIX)) {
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

  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSAdminConfigCatalogMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
