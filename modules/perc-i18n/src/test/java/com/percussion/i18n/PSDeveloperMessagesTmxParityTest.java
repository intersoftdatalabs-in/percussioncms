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

import java.io.IOException;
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
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import java.util.stream.Stream;
import javax.xml.parsers.DocumentBuilderFactory;
import org.junit.jupiter.api.Test;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;

/**
 * XML-aware parity scanner between Developer TypeScript message keys ({@code
 * perc.ui.developer@*}) referenced under {@code WebUI/src/main/ts/} and their English
 * catalog entries in {@code DeveloperUi.tmx} (issue #8680, parent #1690), modeled after
 * {@code PSAssemblyMessagesTmxParityTest}.
 *
 * <p>Batch A (#8680) added the alphabetical slice {@code $.data.items} through {@code Could not
 * lock configuration.}; batch B (#8681) added {@code Could not lock content type.} through {@code
 * Locale}; batch C (#8682) added {@code Locale auto-translations cleared.} through {@code Search
 * title, id, or text}; batch D (#8683) adds the remaining keys ({@code Section} through the end of
 * the namespace) and locks 100% parity. This test asserts every referenced {@code
 * perc.ui.developer@*} key has an exact {@code en-us} entry in {@code DeveloperUi.tmx}.
 *
 * <p>Non-en Batch 1 back-fill (issue #8896, parent #1690) translates the former partial TUs plus
 * every missing-all key whose name starts with a non-alpha character or {@code A}/{@code B} (342
 * keys total: 24 former partials + 318 {@code #}/A/B keys) across all 21 ship-matrix locales
 * ({@code ar}, {@code bn}, {@code de}, {@code es}, {@code fr}, {@code he}, {@code hi}, {@code
 * it}, {@code ja-jp}, {@code lou}, {@code nb}, {@code nl}, {@code pl}, {@code pt}, {@code ru},
 * {@code sv}, {@code te}, {@code tr}, {@code uk}, {@code zh-cn}, {@code zh-tw}). The Batch 1
 * guards below assert 21-locale non-blank coverage for those keys, zero remaining partial TUs,
 * placeholder preservation, and shared-cache agreement with the shipped TMX segments.
 */
public class PSDeveloperMessagesTmxParityTest {

  private static final String PREFIX = "perc.ui.developer@";

  /**
   * Dead {@code *_GAP_*} / {@code PLACEHOLDER_*} message keys pruned from {@code
   * WebUI/src/main/ts/developer/messages.ts} by #8685 (parent #1690). Their orphaned catalog
   * entries were removed from {@code DeveloperUi.tmx} by #8746 and must not be re-added.
   */
  private static final List<String> RETIRED_GAP_TUIDS =
      List.of(
          PREFIX + "Rule and parameter editing not supported via this chrome",
          PREFIX + "Allowed-community editing is not in this chrome.",
          PREFIX + "Default sort column and direction can be set on user formats.",
          PREFIX + "Allowed-community editing not supported via this API",
          PREFIX + "Cascading child menu composition not supported via this API",
          PREFIX + "Usage / command / visibility tab completeness is a later slice.",
          PREFIX + "Visibility context editing not supported via this API",
          PREFIX + "View field criterion editing not supported via this API",
          PREFIX + "Extension method map editing not supported via this chrome",
          PREFIX + "Workflow update / delete is not supported from this Developer surface",
          PREFIX + "Configuration create / update / save not supported via this API",
          PREFIX + "Locking and concurrent edit are not exposed on this Developer surface",
          PREFIX + "Control XSL source editing not supported via this API",
          PREFIX + "Not implemented yet",
          PREFIX
              + "This section is planned for Developer P0. See"
              + " docs/ai-generated/tasks/developer-module-p0 and docs/developer-module.");

  /** 21 ship-matrix locales back-filled by issue #8896 (Batch 1, parent #1690). */
  private static final List<String> SHIP_MATRIX_21_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Technical/identity en-us segments that stay byte-identical in every locale: JSON schema
   * samples, a JSONPath expression, a relative document path, and a YAML config filename.
   */
  private static final Set<String> IDENTITY_EN_SEGMENTS =
      Set.of(
          "{\"type\":\"object\",\"required\":[\"address\"]}",
          "{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\"}}}",
          "$.data.items",
          "../sys_cx/mainpage.html",
          "_config.yaml");

  /**
   * The 24 partial TUs in {@code DeveloperUi.tmx} at the #8896 baseline (missing at least one of
   * the 21 ship-matrix locales, not all 21). They are pinned explicitly because after Batch 1 no
   * TU is partial, so they can no longer be derived from the TMX gap state.
   */
  private static final List<String> PARTIAL_KEYS_8896 =
      List.of(
          "Per-object ACL entry add/remove remains a separate object editor slice",
          "Usable for content",
          "New-search defaults",
          "Check Content Explorer searches offered as new search for this community, then save. An"
              + " empty set clears explicit defaults. This list does not create searches — use"
              + " Developer Searches.",
          "Unsaved new-search default changes.",
          "Loading new-search defaults...",
          "Could not load new-search defaults.",
          "No searches in the catalog. Create searches under Developer Searches, then return"
              + " here.",
          "Save new-search defaults",
          "New-search defaults saved.",
          "New-search defaults saved ({0} searches).",
          "New-search defaults cleared.",
          "Could not save new-search defaults.",
          "Unknown search in the default set.",
          "Could not save new-search defaults; a design lock is required or held by another"
              + " user.",
          "Search name",
          "Usage flags",
          "Choose where this display format is available. Usage flags are saved with the format.",
          "Categorized",
          "Flat",
          "Text",
          "Number",
          "Date",
          "Image");

  /**
   * Copy-paste / executable literals embedded in DeveloperUi segments that must stay
   * byte-identical in every locale (PR #8911 Erlang BLOCK): the {@code
   * builtin/pipeline/sys_markResult} PIPE_HOOKS_REF_PLACEHOLDER example, the {@code
   * Java/global/percussion/itemfilter} extension-name prefix (trailing ellipsis style varies by
   * locale, so only the prefix is guarded), the {@code application/json} Accept value and {@code
   * pages/result.xsl} relative path, the {@code :param} named-parameter token, the {@code
   * meta.<key>} pipeline-hook condition subject ({@code meta.} is the literal prefix
   * {@code PSPipelineHookCondition.parseSubject} accepts), , the {@code $db.action} binding
   * identifier, and the {@code true}/{@code false} literals in the BOOLEAN hook-parameter
   * validation message ({@code PSPipelineHookParameterResolver.coerceBoolean} accepts only the
   * English literals, case-insensitively, so translating them — as Batch 1 did in 15 locales —
   * would leave a message naming values the resolver itself rejects), the {@code
   * pipeline-binary-fixture} bundled-fixture path token ({@code
   * PSPipelineBinaryPath.isBundledFixture} matches it case-sensitively via {@code equals}, so
   * the 16 locales that translated/transliterated it pointed operators at a nonexistent
   * literal path), the {@code en-us} example locale code, the {@code fieldType} REST property
   * name, the {@code sourceKind=asyncapi-yaml} assignment, the {@code CD-08} detail-section
   * code, the canonical {@code AnyCommunity} principal name, the {@code AsyncAPI} proper name,
   * and the {@code llms.txt}/{@code OpenAPI YAML}/{@code AsyncAPI YAML}/{@code GraphQL SDL}
   * source-kind names in the Virtual Site build list (all restored in the round-2 same-pass
   * sweep of this PR's diff), the {@code none}/{@code row}/{@code all} transaction-mode
   * vocabulary in the PIPE_TX_SCOPE_HINT guidance and the leading {@code all} mode token in
   * the PIPE_TX_SCOPE_MODE_ALL label ({@code PipelineTransactionMode.MODE_NONE/ROW/ALL} is a
   * closed vocabulary — unknown modes fail closed with 400 — so Batch 1 translating the mode
   * identifiers themselves, and inverting the {@code none} clause in bn/hi/he/ja-jp/zh-cn/zh-tw
   * so mode {@code none} read as "no one commits each plan" instead of auto-committing each
   * plan independently, pointed operators at mode names the scope selector never shows;
   * round-3 Erlang BLOCK), the {@code SELECT}/{@code DISTINCT} SQL keywords in the
   * PIPE_SELECTOR_HINT guidance ({@code PSPipelineSqlPlanner.validateNativeSelectStatement}
   * accepts only statements starting with {@code SELECT} or {@code WITH}, {@code SELECT} is
   * typed verbatim into the native SQL statement field, and the {@code @DISTINCT} flag label
   * stays the literal {@code DISTINCT} in every locale), the {@code FAIL}/{@code CONTINUE}
   * onError policies in the PIPE_HOOKS_HINT guidance ({@code pipelineHooks.ts}
   * {@code HOOK_ON_ERROR_FAIL}/{@code HOOK_ON_ERROR_CONTINUE} and
   * {@code PSPipelineHooksValidator} enforce exactly those literals), and the {@code
   * QUERY}/{@code UPDATE}/{@code BINARY} kind selectors in the PIPE_RES_CRUD_HINT guidance
   * ({@code PipelineDetailPanel.tsx} hardcodes those literal {@code <option>} values and
   * {@code PipelineResourceIr.KIND_QUERY}/{@code KIND_UPDATE}/{@code KIND_BINARY} are the
   * closed kind vocabulary) — Batch 1 translated these in bn/hi/te, bn/hi, and
   * es/zh-cn/zh-tw respectively (round-4 Erlang BLOCK). Machine
   * translation must translate only the surrounding prose; if any of these is translated or
   * transliterated the shipped example value can no longer be copied into its field verbatim.
   * Descriptive prose acronyms (for example {@code DML/DDL} or {@code TO/CC}) are intentionally
   * not in this map — they are not values a user types or copies.
   */
  private static final Map<String, List<String>> EMBEDDED_EXECUTABLE_LITERALS_BY_EN =
      new LinkedHashMap<>();

  static {
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "builtin/pipeline/sys_markResult or extension FQN",
        List.of("builtin/pipeline/sys_markResult"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Add, edit, or remove filter rule definitions and parameters. Save writes rules[] on the"
            + " Admin item-filter PUT. Clear all rules and Save sends rules: []. Extension names"
            + " are typically Java/global/percussion/itemfilter/…",
        List.of("Java/global/percussion/itemfilter"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Associate a local XSL stylesheet with this resource. Test HTML applies the stylesheet"
            + " merge. Use raw structured output to omit presentation so Test invoke returns JSON"
            + " or XML without XSL. JSON (.json / Accept: application/json) never applies XSL even"
            + " when a result page remains. Cloud URLs, credentials, and path traversal are"
            + " rejected. Legacy file:pages/result.xsl values are normalized to the portable"
            + " relative path; operators stage app-owned sheets under the pipeline store app"
            + " directory.",
        List.of("application/json", "pages/result.xsl"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Author a native single-SELECT statement (with :param bindings) and/or the DISTINCT flag."
            + " DML/DDL, multi-statement, and non-SELECT SQL are rejected. Blank statement clears"
            + " native execution; saving reloads the IR.",
        List.of(":param", "SELECT", "DISTINCT"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Attach ordered pre/post lifecycle hooks to this native resource. Each hook takes an"
            + " extension reference, typed named parameters, an optional condition over request"
            + " params (or meta.<key> for post hooks), and a FAIL or CONTINUE error policy."
            + " Saving reloads the IR; Test invoke records hook trace.",
        List.of("meta.<key>", "FAIL", "CONTINUE"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Add, rename, or remove native pipeline resources (QUERY, UPDATE, BINARY).",
        List.of("QUERY", "UPDATE", "BINARY"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put("Action ($db.action)", List.of("$db.action"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "BOOLEAN hook parameter values must be true or false.", List.of("true", "false"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Attach a portable-safe local fixture path (bundled token pipeline-binary-fixture)."
            + " Cloud URLs, credentials, and path traversal are rejected. Retrieve returns"
            + " fixture bytes — missing files are 404, not invented content.",
        List.of("pipeline-binary-fixture"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Add locale code, e.g. en-us", List.of("en-us"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "After lock, pick origin (system or shared) and a catalog field, or type a name."
            + " Include keeps the origin (not copied as local). Duplicate or unlocked is 409."
            + " Unknown catalog field is 404. Invalid fieldType is 400.",
        List.of("fieldType"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "AsyncAPI YAML uses the root path only (no Git remote). Point at a local AsyncAPI 2/3"
            + " YAML fixture directory (asyncapi.yaml or _config.yaml asyncapi.file). Save"
            + " sourceKind=asyncapi-yaml, then Build Virtual Site, then Preview assembled"
            + " site. Publish Virtual Site copies assembled files to the Site filesystem"
            + " target after a local AsyncAPI YAML Build. Missing build stays unavailable."
            + " Live spec fetches, remote URLs, and credentials are never sent on the REST"
            + " envelope.",
        List.of("sourceKind=asyncapi-yaml"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Admin: add or remove content types by name, then save. Save replaces the allowed set"
            + " for this workflow (server locks each affected content type). Content-type side"
            + " editing remains on Content Type detail (CD-08).",
        List.of("CD-08"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Add AnyCommunity entry", List.of("AnyCommunity"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put("AsyncAPI YAML", List.of("AsyncAPI"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Builds this Virtual Site using saved source properties, then copies assembled files"
            + " to the Site filesystem publish location (Git filesystem, CSV filesystem, SQL"
            + " database, HTTP JSON, Object storage, RSS / Atom, iCalendar, Sitemap XML,"
            + " Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, or JSON"
            + " Schema). Requires Admin. Traditional repository Sites do not show this"
            + " control.",
        List.of("llms.txt", "OpenAPI YAML", "AsyncAPI YAML", "GraphQL SDL"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "Atomicity for multi-plan update mutations on this native update resource: none commits"
            + " each plan independently, row commits each plan in its own transaction, all shares"
            + " one transaction so any failure rolls back every plan, including multi-table"
            + " fan-out writes (TXN-02). Unknown modes are rejected; classic XML Applications are"
            + " not rewritten.",
        List.of("none", "row", "all"));
    EMBEDDED_EXECUTABLE_LITERALS_BY_EN.put(
        "all — one transaction, roll back all on failure", List.of("all"));
  }

  private static final Pattern PLACEHOLDER_TOKEN = Pattern.compile("\\{[0-9]+(?:,[0-9]+)*\\}");

  private static final Pattern DOUBLE_QUOTED_LITERAL =
      Pattern.compile("\"(?:[^\"\\\\\\r\\n]|\\\\.)*\"");
  private static final Pattern SINGLE_QUOTED_LITERAL =
      Pattern.compile("'(?:[^'\\\\\\r\\n]|\\\\.)*'");
  private static final Pattern BACKTICK_LITERAL = Pattern.compile("`(?:[^`\\\\]|\\\\.)*`");

  @Test
  public void allDeveloperKeys_areCatalogedInDeveloperUiTmx() throws Exception {
    Path tsRoot = resolveWebUiTsRoot();
    assertNotNull(tsRoot, "WebUI/src/main/ts directory not found");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Set<String> tsKeys = extractDeveloperKeys(tsRoot);
    assertFalse(tsKeys.isEmpty(), "Expected perc.ui.developer@ keys under WebUI/src/main/ts");

    List<String> allKeys = tsKeys.stream().sorted().toList();

    Document doc = parse(developerTmx);
    Map<String, List<String>> enSegsByTuid = loadDeveloperEnSegments(doc);
    List<String> missing = new ArrayList<>();
    List<String> mismatched = new ArrayList<>();
    for (String tuid : allKeys) {
      collectParityMismatch(tuid, enSegsByTuid.get(tuid), missing, mismatched);
    }
    System.out.printf(
        "PSDeveloperMessagesTmxParityTest: all %d referenced perc.ui.developer@ keys have en-us"
            + " parity%n",
        allKeys.size());

    assertTrue(
        missing.isEmpty(), "DeveloperUi.tmx missing perc.ui.developer@ keys: " + missing);
    assertTrue(
        mismatched.isEmpty(),
        "DeveloperUi.tmx en-us segments differ from WebUI/src/main/ts literals: " + mismatched);
  }

  /**
   * Every cataloged {@code perc.ui.developer@*} entry appears at most once; duplicate {@code
   * tuid}s resolve last-wins at runtime and are order-fragile (see {@code
   * PSTmxCatalogIntegrityTest}).
   */
  @Test
  public void catalogEntries_haveNoDuplicateTuids() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Map<String, Integer> counts = new LinkedHashMap<>();
    NodeList tus = parse(developerTmx).getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      String tuid = ((Element) tus.item(i)).getAttribute("tuid");
      if (tuid.startsWith(PREFIX)) {
        counts.merge(tuid, 1, Integer::sum);
      }
    }
    List<String> duplicates = new ArrayList<>();
    counts.forEach(
        (tuid, count) -> {
          if (count > 1) {
            duplicates.add(tuid + " x" + count);
          }
        });
    assertFalse(counts.isEmpty(), "Expected perc.ui.developer@ entries in DeveloperUi.tmx");
    assertTrue(duplicates.isEmpty(), "DeveloperUi.tmx has duplicate developer tuids: " + duplicates);
  }

  /**
   * #8746: the 15 orphaned {@code *_GAP_*} / {@code PLACEHOLDER_*} catalog entries whose
   * message keys #8685 pruned from {@code messages.ts} are gone from {@code DeveloperUi.tmx}.
   */
  @Test
  public void retiredGapKeys_areAbsentFromDeveloperUiTmx() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");

    Map<String, List<String>> enSegsByTuid = loadDeveloperEnSegments(parse(developerTmx));
    List<String> present =
        RETIRED_GAP_TUIDS.stream().filter(enSegsByTuid::containsKey).sorted().toList();
    assertTrue(
        present.isEmpty(),
        "DeveloperUi.tmx still carries retired #8685 gap/placeholder keys: " + present);
  }

  /**
   * Issue #8896 (Batch 1, parent #1690): every former partial TU and every missing-all key whose
   * name starts with a non-alphabetic character or {@code A}/{@code B} has a non-blank segment in
   * all 21 ship-matrix locales.
   */
  @Test
  public void batch1NonEnLocales_haveNonBlankCoverageForDeveloperUiKeys() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatch1Scope8896(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 342,
        "Expected at least the 342 #8896 Batch 1 keys (318 #/A/B + 24 partials), got "
            + scope.size());

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : SHIP_MATRIX_21_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(),
        "DeveloperUi.tmx #8896 Batch 1 keys missing non-blank ship-matrix TUVs: " + gaps);
  }

  /**
   * Guards the #7116 cache/TMX agreement for the #8896 Batch 1 back-fill: every cached non-{@code
   * lou} ship-matrix segment for the Batch 1 keys must match the shipped TMX segment, otherwise a
   * pipeline re-run could write a different rendering over the shipped translation.
   */
  @Test
  public void batch1Translations_cacheAgreesWithShippedTmx() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");

    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    List<String> offenders = new ArrayList<>();
    int verified = 0;
    for (String tuid : resolveBatch1Scope8896(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null || IDENTITY_EN_SEGMENTS.contains(en)) {
        continue;
      }
      for (String lang : SHIP_MATRIX_21_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String cachedValue = cached.get(translateCacheKey(en, lang));
        if (cachedValue == null) {
          continue;
        }
        String tmxValue = byLang.get(lang);
        if (!cachedValue.equals(tmxValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + tmxValue);
        } else {
          verified++;
        }
      }
    }
    assertTrue(
        verified >= 6448,
        "Expected at least the 6448 #8896 Batch 1 non-lou cache entries to be verified, got "
            + verified);
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with DeveloperUi.tmx #8896 back-fill: " + offenders);
  }

  /** MessageFormat placeholders in every translated DeveloperUi segment match its en-us source. */
  @Test
  public void developerTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> byLang = entry.getValue();
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> expected = extractPlaceholdersSorted(en);
      if (expected.isEmpty()) {
        continue;
      }
      for (Map.Entry<String, String> seg : byLang.entrySet()) {
        if ("en-us".equals(seg.getKey())) {
          continue;
        }
        List<String> actual = extractPlaceholdersSorted(seg.getValue());
        if (!expected.equals(actual)) {
          offenders.add(
              entry.getKey()
                  + " ["
                  + seg.getKey()
                  + "] expected="
                  + expected
                  + " actual="
                  + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Embedded-identifier preservation (PR #8911 Erlang BLOCK): executable/copy-paste literals in
   * {@link #EMBEDDED_EXECUTABLE_LITERALS_BY_EN} must appear byte-identically in every locale
   * segment present for their TU. The Batch 1 machine translation corrupted {@code
   * builtin/pipeline/sys_markResult} in 13 locales (including altering the identifier itself to
   * {@code sys_markResultat} in {@code nb}); the shipped hook-reference example must remain
   * copyable verbatim, with only the surrounding {@code or extension FQN} prose translated.
   * Presence is boundary-aware via {@link #containsAsToken} (not plain {@code contains}): a
   * glued occurrence such as {@code sys_markResulteller} in {@code nb} contains the literal as
   * a prefix substring yet is not the token, so it must fail. The round-2 corruptions of
   * {@code meta.<key>} (bn/hi/ru/te/es/sv) and {@code $db.action} (es/hi/it/pl) are covered by
   * the corresponding map entries. The {@code true}/{@code false} map entry covers the
   * Phase-7 peer-review corruption of the BOOLEAN validation message (translated in 15 locales:
   * ar/bn/de/es/fr/he/hi/nb/nl/pt/ru/sv/te/tr/uk). The {@code pipeline-binary-fixture} entry
   * covers the round-2 re-review corruption (translated/transliterated in 16 locales:
   * ar/bn/de/es/he/hi/ja-jp/nb/nl/pl/ru/sv/te/tr/zh-cn/zh-tw), and the remaining entries cover
   * same-class tokens found by the round-2 sweep of this PR's diff ({@code en-us} example in
   * 13 locales, {@code fieldType} in 17, {@code sourceKind=} capitalisation in tr, {@code
   * CD-08} transliteration in hi, {@code AnyCommunity} in hi/te, {@code AsyncAPI} heading in
   * es/it/ja-jp/ru/zh-cn/zh-tw, and the garbled/dropped proper names in the Virtual Site build
   * list in bn/te/he/nb). The round-3 entries cover the {@code none}/{@code row}/{@code all}
   * PipelineTransactionMode closed vocabulary in the PIPE_TX_SCOPE_HINT guidance (missing in
   * 21/20/21 locales, semantically inverted for {@code none} in bn/hi/he/ja-jp/zh-cn/zh-tw)
   * and the leading {@code all} token of the PIPE_TX_SCOPE_MODE_ALL label (missing in 17
   * locales). The round-4 entries extend the PIPE_SELECTOR_HINT entry with {@code SELECT}
   * (missing in bn/hi/te) and {@code DISTINCT} (missing in te), extend the PIPE_HOOKS_HINT
   * entry with {@code FAIL}/{@code CONTINUE} (missing in bn/hi), and add {@code
   * QUERY}/{@code UPDATE}/{@code BINARY} for PIPE_RES_CRUD_HINT (translated in
   * es/zh-cn/zh-tw).
   */
  @Test
  public void developerTranslations_preserveEmbeddedExecutableLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : EMBEDDED_EXECUTABLE_LITERALS_BY_EN.entrySet()) {
      String tuid = PREFIX + entry.getKey();
      Map<String, String> byLang = segsByTuid.get(tuid);
      if (byLang == null) {
        offenders.add(tuid + " [missing TU]");
        continue;
      }
      String en = byLang.get("en-us");
      for (String literal : entry.getValue()) {
        if (en == null || !containsAsToken(en, literal)) {
          offenders.add(tuid + " [en-us] source segment no longer carries literal: " + literal);
        }
      }
      for (Map.Entry<String, String> seg : byLang.entrySet()) {
        for (String literal : entry.getValue()) {
          if (seg.getValue() == null || !containsAsToken(seg.getValue(), literal)) {
            offenders.add(
                tuid
                    + " ["
                    + seg.getKey()
                    + "] missing literal "
                    + literal
                    + ": "
                    + seg.getValue());
          }
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx translations altered embedded executable literals (must stay"
            + " byte-identical in every locale): "
            + offenders);
  }

  private static List<String> resolveBatch1Scope8896(Set<String> developerTuids) {
    Set<String> scope = new LinkedHashSet<>();
    for (String tuid : developerTuids) {
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      String name = tuid.substring(PREFIX.length());
      if (name.isEmpty()) {
        continue;
      }
      char first = name.charAt(0);
      char upper = Character.toUpperCase(first);
      if (!Character.isLetter(first) || upper == 'A' || upper == 'B') {
        scope.add(tuid);
      }
    }
    for (String name : PARTIAL_KEYS_8896) {
      scope.add(PREFIX + name);
    }
    return scope.stream().sorted().toList();
  }

  private static List<String> extractPlaceholdersSorted(String text) {
    List<String> out = new ArrayList<>();
    Matcher matcher = PLACEHOLDER_TOKEN.matcher(text);
    while (matcher.find()) {
      out.add(matcher.group());
    }
    Collections.sort(out);
    return out;
  }

  private static Map<String, Map<String, String>> loadDeveloperSegmentsByTuid(Document doc) {
    Map<String, Map<String, String>> byTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      Map<String, String> byLang = byTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang");
        if (lang == null || lang.isBlank()) {
          lang = tuv.getAttribute("lang");
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0 && lang != null && !lang.isBlank()) {
          byLang.put(lang.toLowerCase(Locale.ROOT), segs.item(0).getTextContent());
        }
      }
    }
    return byTuid;
  }

  /**
   * Parse a flat JSON {@code {"key": "value", ...}} object. Only string keys/values are supported;
   * the checked-in translation cache has that shape.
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
    return pos[0] < raw.length() ? raw.charAt(pos[0]) : '\0';
  }

  private static void expect(String raw, int[] pos, char expected) {
    if (peek(raw, pos) != expected) {
      throw new IllegalArgumentException(
          "Expected '" + expected + "' at " + pos[0] + " but found '" + peek(raw, pos) + "'");
    }
    pos[0]++;
  }

  private static String readJsonString(String raw, int[] pos) {
    expect(raw, pos, '"');
    StringBuilder sb = new StringBuilder();
    while (pos[0] < raw.length()) {
      char c = raw.charAt(pos[0]++);
      if (c == '"') {
        return sb.toString();
      }
      if (c != '\\') {
        sb.append(c);
        continue;
      }
      if (pos[0] >= raw.length()) {
        break;
      }
      char esc = raw.charAt(pos[0]++);
      switch (esc) {
        case '"' -> sb.append('"');
        case '\\' -> sb.append('\\');
        case '/' -> sb.append('/');
        case 'b' -> sb.append('\b');
        case 'f' -> sb.append('\f');
        case 'n' -> sb.append('\n');
        case 'r' -> sb.append('\r');
        case 't' -> sb.append('\t');
        case 'u' -> {
          if (pos[0] + 4 > raw.length()) {
            throw new IllegalArgumentException("Truncated unicode escape in cache JSON");
          }
          sb.append((char) Integer.parseInt(raw.substring(pos[0], pos[0] + 4), 16));
          pos[0] += 4;
        }
        default -> throw new IllegalArgumentException("Invalid JSON escape \\" + esc);
      }
    }
    throw new IllegalArgumentException("Unterminated JSON string in cache JSON");
  }

  /**
   * #8920: the French {@code perc.ui.developer@Slots} segment read "Machines à sous" (gambling
   * machines) instead of template slots. It now ships "Emplacements" (matching {@code
   * perc.ui.design.modern@Slots} in {@code CmsUi.tmx}, #8913) and the checked-in translate cache
   * agrees for {@code fr} plus the cached {@code fr-fr}/{@code fr-ca} targets so a re-translate
   * cannot resurrect the wrong sense. No {@code fr-fr}/{@code fr-ca} segment ships for this TU;
   * if one is added it must use the template-slot sense too.
   */
  @Test
  public void slotsFrTranslation_matchesTemplateSenseAndCache() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> slots = segments.get(PREFIX + "Slots");
    assertNotNull(slots, "DeveloperUi.tmx missing perc.ui.developer@Slots");
    assertEquals("Slots", slots.get("en-us"));
    assertEquals("Emplacements", slots.get("fr"), "DeveloperUi.tmx fr Slots segment");
    for (String regional : List.of("fr-fr", "fr-ca")) {
      String seg = slots.get(regional);
      if (seg != null) {
        assertEquals("Emplacements", seg, "DeveloperUi.tmx " + regional + " Slots segment");
      }
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (String target : List.of("fr", "fr-fr", "fr-ca")) {
      String key = translateCacheKey("Slots", target);
      assertTrue(
          cache.contains("\"" + key + "\": \"Emplacements\""),
          "i18n_translate.json " + target + " Slots cache entry must be \"Emplacements\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"Machines à sous\""),
          "i18n_translate.json " + target + " Slots cache entry resurrected gambling sense");
    }
  }

  /**
   * #8932 (Erlang re-review round 3): the {@code Content may not be well-formed XML. Save
   * anyway?} confirmation originally shipped save-money verbs in de/es/it/nl ( {@code sparen}/
   * {@code Ahorrar}/{@code Risparmiare}) and a non-file-save verb in hi ({@code बचाएं}) instead of
   * persisting the document to file. The corrected segments use the file-save word forms
   * matching the canonical {@code Save} TU (Speichern/Guardar/Salva/Opslaan/सहेजें), fitted as
   * infinitives/imperatives to the existing question structure, and the checked-in translate
   * cache agrees so a re-translate cannot resurrect the wrong sense. Mirrors {@link
   * #slotsFrTranslation_matchesTemplateSenseAndCache()}.
   */
  @Test
  public void wellFormedXmlSaveAnywayTranslation_matchesFileSaveSenseAndCache() throws Exception {
    String en = "Content may not be well-formed XML. Save anyway?";
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put(
        "de", "Der Inhalt ist möglicherweise nicht wohlgeformt XML. Trotzdem speichern?");
    expected.put(
        "es", "Es posible que el contenido no esté bien formado XML. ¿Guardar de todos modos?");
    expected.put("hi", "सामग्री अच्छी तरह से तैयार नहीं हो सकती XML. फिर भी सहेजें?");
    expected.put(
        "it", "Il contenuto potrebbe non essere ben formato XML. Salvare comunque?");
    expected.put("nl", "Inhoud is mogelijk niet goed opgemaakt XML. Toch opslaan?");
    Map<String, String> wrongSense = new LinkedHashMap<>();
    wrongSense.put(
        "de", "Der Inhalt ist möglicherweise nicht wohlgeformt XML. Trotzdem sparen?");
    wrongSense.put(
        "es", "Es posible que el contenido no esté bien formado XML. ¿Ahorrar de todos modos?");
    wrongSense.put("hi", "सामग्री अच्छी तरह से तैयार नहीं हो सकती XML. फिर भी बचाएं?");
    wrongSense.put(
        "it", "Il contenuto potrebbe non essere ben formato XML. Risparmiare comunque?");
    wrongSense.put("nl", "Inhoud is mogelijk niet goed opgemaakt XML. Toch sparen?");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      String key = translateCacheKey(en, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the file-save segment: "
              + entry.getValue());
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense.get(entry.getKey()) + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense save verb: "
              + wrongSense.get(entry.getKey()));
    }
  }

  /**
   * #8932 (Erlang re-review round 4): the {@code Configure result-pager settings}:
   * {@code page caps} denotes pagination limits (the Max pages / Max page links
   * settings in PipelineDetailPanel), not capital letters. fr/nl rendered capital
   * letters ({@code majuscules de page}/{@code paginahoofdletters}); ar/de/he/nb/pl/sv/tr/uk
   * rendered lids, roofs, headings/titles, capsules, or the top of the page; bn/hi/ja-jp/te/lou
   * kept transliterated English caps. All fifteen now use the limit word attested for
   * that locale elsewhere in DeveloperUi.tmx (e.g. bn সীমা, hi सीमाएँ, te పరిమితులు, uk обмеження)
   * and the checked-in translate cache agrees (lou has no cache entry, as before), so a
   * re-translate cannot resurrect the wrong sense. Mirrors {@link
   * #wellFormedXmlSaveAnywayTranslation_matchesFileSaveSenseAndCache()}.
   */
  @Test
  public void pagerHintPageCapsTranslation_matchesPageLimitSenseAndCache() throws Exception {
    String en =
        "Configure result-pager settings for the selected resource: page size, page caps, and order"
            + "ed sort columns. Paging is a query-path concern — -1 means all rows or all pages.";
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put("ar", "قم بتكوين إعدادات جهاز استدعاء النتائج للمورد المحدد: حجم الصفحة، وحدود الصفحات، وأعمدة "
        + "الفرز المرتبة. يعد الترحيل أحد اهتمامات مسار الاستعلام - -1 يعني جميع الصفوف أو جميع الص"
        + "فحات.");
    expected.put("bn", "নির্বাচিত সংস্থানগুলির জন্য ফলাফল-পেজার সেটিংস কনফিগার করুন: পৃষ্ঠার আকার, পৃষ্ঠার সীমা,"
        + " এবং সাজানো কলামগুলি। পেজিং একটি কোয়েরি-পাথ উদ্বেগ — -1 মানে সমস্ত সারি বা সমস্ত পৃষ্ঠা"
        + "৷");
    expected.put("de", "Konfigurieren Sie die Ergebnissepager-Einstellungen für die ausgewählte Ressource: Seite"
        + "ngröße, Seitengrenzen und geordnete Sortierspalten. Paging ist ein Problem des Abfragepf"
        + "ads – -1 bedeutet alle Zeilen oder alle Seiten.");
    expected.put("fr", "Configurez les paramètres du pager de résultats pour la ressource sélectionnée : taille "
        + "de page, limites de page et colonnes de tri ordonnées. La pagination est un problème de "
        + "chemin de requête — -1 signifie toutes les lignes ou toutes les pages.");
    expected.put("he", "הגדר הגדרות של דף תוצאות עבור המשאב הנבחר: גודל עמוד, מגבלות עמוד ועמודות מיון מסודרות. "
        + "ההחלפה היא עניין של נתיב שאילתה - -1 פירושו כל השורות או כל הדפים.");
    expected.put("hi", "चयनित संसाधन के लिए परिणाम-पेजर सेटिंग्स कॉन्फ़िगर करें: पृष्ठ आकार, पृष्ठ सीमाएँ, और क्"
        + "रमबद्ध सॉर्ट कॉलम। पेजिंग एक क्वेरी-पथ चिंता का विषय है - -1 का अर्थ है सभी पंक्तियाँ या"
        + " सभी पृष्ठ।");
    expected.put("ja-jp", "選択したリソースの結果ページャー設定 (ページ サイズ、ページ上限、順序付けされた並べ替え列) を構成します。ページングは​​クエリ パスの問題です。-1 はすべての行またはす"
        + "べてのページを意味します。");
    expected.put("lou", "Configure result-pager réglaj pou la chwazi resource: paj size, paj limit, épi ordered s"
        + "ort columns. Paging sé yon query-path concern — -1 means tout rows oswa tout pages.");
    expected.put("nb", "Konfigurer innstillinger for resultatsøker for den valgte ressursen: sidestørrelse, side"
        + "grenser og sorteringskolonner. Personsøking er et problem med søkebane — -1 betyr alle r"
        + "ader eller alle sider.");
    expected.put("nl", "Configureer de resultatenpagerinstellingen voor de geselecteerde bron: paginagrootte, pa"
        + "ginalimieten en geordende sorteerkolommen. Paging is een probleem met het zoekpad — -1 b"
        + "etekent alle rijen of alle pagina's.");
    expected.put("pl", "Skonfiguruj ustawienia pagera wyników dla wybranego zasobu: rozmiar strony, limity stron"
        + " i uporządkowane kolumny sortowania. Stronicowanie dotyczy ścieżki zapytania — -1 oznacz"
        + "a wszystkie wiersze lub wszystkie strony.");
    expected.put("sv", "Konfigurera inställningar för resultatsökare för den valda resursen: sidstorlek, sidgrän"
        + "ser och ordnade sorteringskolumner. Personsökning är en fråga om sökväg — -1 betyder all"
        + "a rader eller alla sidor.");
    expected.put("te", "ఎంచుకున్న వనరు కోసం రిజల్ట్-పేజర్ సెట్టింగ్‌లను కాన్ఫిగర్ చేయండి: పేజీ పరిమాణం, పేజీ పరి"
        + "మితులు మరియు ఆర్డర్ చేసిన క్రమబద్ధమైన నిలువు వరుసలు. పేజింగ్ అనేది క్వెరీ-పాత్ ఆందోళన — "
        + "-1 అంటే అన్ని అడ్డు వరుసలు లేదా అన్ని పేజీలు.");
    expected.put("tr", "Seçilen kaynak için sonuç çağrı cihazı ayarlarını yapılandırın: sayfa boyutu, sayfa limi"
        + "tleri ve sıralı sıralama sütunları. Sayfalama bir sorgu yolu sorunudur — -1 tüm satırlar"
        + " veya tüm sayfalar anlamına gelir.");
    expected.put("uk", "Налаштуйте параметри пейджера результатів для вибраного ресурсу: розмір сторінки, обмеже"
        + "ння сторінок та впорядковане сортування стовпців. Розбиття сторінок є проблемою шляху за"
        + "питу — -1 означає всі рядки або всі сторінки.");
    Map<String, String> wrongSense = new LinkedHashMap<>();
    wrongSense.put("ar", "قم بتكوين إعدادات جهاز استدعاء النتائج للمورد المحدد: حجم الصفحة، وأحرف استهلالية الصفحا"
        + "ت، وأعمدة الفرز المرتبة. يعد الترحيل أحد اهتمامات مسار الاستعلام - -1 يعني جميع الصفوف أ"
        + "و جميع الصفحات.");
    wrongSense.put("bn", "নির্বাচিত সংস্থানগুলির জন্য ফলাফল-পেজার সেটিংস কনফিগার করুন: পৃষ্ঠার আকার, পৃষ্ঠার ক্যাপ"
        + "স, এবং সাজানো কলামগুলি। পেজিং একটি কোয়েরি-পাথ উদ্বেগ — -1 মানে সমস্ত সারি বা সমস্ত পৃষ্"
        + "ঠা৷");
    wrongSense.put("de", "Konfigurieren Sie die Ergebnissepager-Einstellungen für die ausgewählte Ressource: Seite"
        + "ngröße, Seitendeckel und geordnete Sortierspalten. Paging ist ein Problem des Abfragepfa"
        + "ds – -1 bedeutet alle Zeilen oder alle Seiten.");
    wrongSense.put("fr", "Configurez les paramètres du pager de résultats pour la ressource sélectionnée : taille "
        + "de page, majuscules de page et colonnes de tri ordonnées. La pagination est un problème "
        + "de chemin de requête — -1 signifie toutes les lignes ou toutes les pages.");
    wrongSense.put("he", "הגדר הגדרות של דף תוצאות עבור המשאב הנבחר: גודל עמוד, כותרות עמוד ועמודות מיון מסודרות. "
        + "ההחלפה היא עניין של נתיב שאילתה - -1 פירושו כל השורות או כל הדפים.");
    wrongSense.put("hi", "चयनित संसाधन के लिए परिणाम-पेजर सेटिंग्स कॉन्फ़िगर करें: पृष्ठ आकार, पृष्ठ कैप्स, और क्र"
        + "मबद्ध सॉर्ट कॉलम। पेजिंग एक क्वेरी-पथ चिंता का विषय है - -1 का अर्थ है सभी पंक्तियाँ या "
        + "सभी पृष्ठ।");
    wrongSense.put("ja-jp", "選択したリソースの結果ページャー設定 (ページ サイズ、ページ キャップ、順序付けされた並べ替え列) を構成します。ページングは​​クエリ パスの問題です。-1 はすべての行ま"
        + "たはすべてのページを意味します。");
    wrongSense.put("lou", "Configure result-pager réglaj pou la chwazi resource: paj size, paj caps, épi ordered so"
        + "rt columns. Paging sé yon query-path concern — -1 means tout rows oswa tout pages.");
    wrongSense.put("nb", "Konfigurer innstillinger for resultatsøker for den valgte ressursen: sidestørrelse, side"
        + "tak og sorteringskolonner. Personsøking er et problem med søkebane — -1 betyr alle rader"
        + " eller alle sider.");
    wrongSense.put("nl", "Configureer de resultatenpagerinstellingen voor de geselecteerde bron: paginagrootte, pa"
        + "ginahoofdletters en geordende sorteerkolommen. Paging is een probleem met het zoekpad — "
        + "-1 betekent alle rijen of alle pagina's.");
    wrongSense.put("pl", "Skonfiguruj ustawienia pagera wyników dla wybranego zasobu: rozmiar strony, tytuły stron"
        + " i uporządkowane kolumny sortowania. Stronicowanie dotyczy ścieżki zapytania — -1 oznacz"
        + "a wszystkie wiersze lub wszystkie strony.");
    wrongSense.put("sv", "Konfigurera inställningar för resultatsökare för den valda resursen: sidstorlek, sidkaps"
        + "lar och ordnade sorteringskolumner. Personsökning är en fråga om sökväg — -1 betyder all"
        + "a rader eller alla sidor.");
    wrongSense.put("te", "ఎంచుకున్న వనరు కోసం రిజల్ట్-పేజర్ సెట్టింగ్‌లను కాన్ఫిగర్ చేయండి: పేజీ పరిమాణం, పేజీ క్య"
        + "ాప్‌లు మరియు ఆర్డర్ చేసిన క్రమబద్ధమైన నిలువు వరుసలు. పేజింగ్ అనేది క్వెరీ-పాత్ ఆందోళన — "
        + "-1 అంటే అన్ని అడ్డు వరుసలు లేదా అన్ని పేజీలు.");
    wrongSense.put("tr", "Seçilen kaynak için sonuç çağrı cihazı ayarlarını yapılandırın: sayfa boyutu, sayfa kapa"
        + "kları ve sıralı sıralama sütunları. Sayfalama bir sorgu yolu sorunudur — -1 tüm satırlar"
        + " veya tüm sayfalar anlamına gelir.");
    wrongSense.put("uk", "Налаштуйте параметри пейджера результатів для вибраного ресурсу: розмір сторінки, верхню"
        + " частину сторінки та впорядковане сортування стовпців. Розбиття сторінок є проблемою шля"
        + "ху запиту — -1 означає всі рядки або всі сторінки.");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      if ("lou".equals(entry.getKey())) {
        // lou has no checked-in translate-cache entry (pre-existing); the exact TMX
        // assert above still pins its segment.
        continue;
      }
      String key = translateCacheKey(en, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the page-limit segment: "
              + entry.getValue());
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense.get(entry.getKey()) + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense page caps: "
              + wrongSense.get(entry.getKey()));
    }
  }

  /**
   * #8932 (Erlang-fix round 4, codex pass 2 [P2]): {@code Remove drops that handler} uses
   * {@code drops} as a verb meaning discards/deletes the handler entry; most locales
   * rendered liquid drops instead (de {@code Tropfen}, fr {@code suppressions}, es/it/pt
   * gotas/gocce/gotas, pl krople, sv droppar, tr damlalar, uk краплі, ar قطرات, he טיפות,
   * ja ドロップ). Corrected phrases mirror the locales that already translate the verb
   * sense in the sibling stylesheet TU (de/fr) and the correct locales here (hi/ru/te/zh);
   * the cache must not resurrect the liquid-drops phrases. lou has no cache entry, as
   * before, so its TMX segment is pinned by the same phrase asserts without a cache check.
   */
  @Test
  public void commandHandlerRemoveDropsTranslation_matchesHandlerRemovalSense() throws Exception {
    String appFlow = "Command-handler default application-flow redirects (Workbench System Def application flo"
        + "w). Save acquires and releases the system-definition lock. Remove drops that handler. At"
        + " least one handler is required. Empty href keeps an empty default path. Expand Condition"
        + "als to add, edit, reorder, or remove conditional redirect entries and their variable/ope"
        + "rator/value rule clauses.";
    String stylesheets = "Command-handler default stylesheet associations (Workbench System Def stylesheets). Save"
        + " acquires and releases the system-definition lock. Blank href or Remove drops that handl"
        + "er. At least one handler is required. Expand Conditionals to add, edit, reorder, or remo"
        + "ve conditional stylesheet entries and their variable/operator/value rule clauses.";
    Map<String, String[]> phrasesByTuAndLang = new LinkedHashMap<>();
    // lang -> {wrongPhrase, correctedPhrase} per TU, in FIX order below.
    phrasesByTuAndLang.put(appFlow + "\n" + "ar", new String[] {"إزالة قطرات هذا المعالج.", "إزالة هذا المعالج."});
    phrasesByTuAndLang.put(appFlow + "\n" + "bn", new String[] {"ড্রপস যে হ্যান্ডলার সরান.", "সেই হ্যান্ডলারটি সরান."});
    phrasesByTuAndLang.put(appFlow + "\n" + "de", new String[] {"Entfernen Sie Tropfen, die der Handler entfernt.", "Entfernen löscht diesen Handler."});
    phrasesByTuAndLang.put(appFlow + "\n" + "es", new String[] {"Quitar las gotas de ese manejador.", "Quitar elimina ese controlador."});
    phrasesByTuAndLang.put(appFlow + "\n" + "fr", new String[] {"Supprimez les suppressions de ce gestionnaire.", "Supprimer supprime ce gestionnaire."});
    phrasesByTuAndLang.put(appFlow + "\n" + "he", new String[] {"הסר את הטיפות המטפל הזה.", "הסר את המטפל הזה."});
    phrasesByTuAndLang.put(appFlow + "\n" + "it", new String[] {"Rimuovi le gocce da quel gestore.", "Rimuovi quel gestore."});
    phrasesByTuAndLang.put(appFlow + "\n" + "ja-jp", new String[] {"ハンドラーのドロップを削除します。", "そのハンドラーを削除します。"});
    phrasesByTuAndLang.put(appFlow + "\n" + "lou", new String[] {"Wété drops sa handler.", "Wété sa handler."});
    phrasesByTuAndLang.put(appFlow + "\n" + "nb", new String[] {"Fjern dråper som behandler.", "Fjern behandleren."});
    phrasesByTuAndLang.put(appFlow + "\n" + "nl", new String[] {"Verwijder druppels die handler.", "Verwijder de handler."});
    phrasesByTuAndLang.put(appFlow + "\n" + "pl", new String[] {"Usuń krople tego handlera.", "Usuń tego handlera."});
    phrasesByTuAndLang.put(appFlow + "\n" + "pt", new String[] {"Remova as gotas desse manipulador.", "Remova esse manipulador."});
    phrasesByTuAndLang.put(appFlow + "\n" + "sv", new String[] {"Ta bort droppar som hanteraren.", "Ta bort hanteraren."});
    phrasesByTuAndLang.put(appFlow + "\n" + "tr", new String[] {"İşleyicinin damlalarını kaldırın.", "İşleyiciyi kaldırın."});
    phrasesByTuAndLang.put(appFlow + "\n" + "uk", new String[] {"Видаліть краплі цього обробника.", "Видаліть цей обробник."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "ar", new String[] {"فارغ href أو قم بإزالة القطرات التي يحملها المعالج.", "فارغ href أو إزالة هذا المعالج."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "bn", new String[] {"খালি href বা যে হ্যান্ডলার ড্রপ সরান.", "খালি href বা সেই হ্যান্ডলারটি সরান."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "he", new String[] {"ריק href או הסר טיפות המטפל הזה.", "ריק href או הסר את המטפל הזה."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "hi", new String[] {"खाली href या उस हैंडलर की बूंदों को हटा दें।", "खाली href या उस हैंडलर को हटा दें।"});
    phrasesByTuAndLang.put(stylesheets + "\n" + "lou", new String[] {"Blank href oswa Wété drops sa handler.", "Blank href oswa Wété sa handler."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "nb", new String[] {"Blank href eller Fjern dråper som behandler.", "Blank href eller Fjern behandleren."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "nl", new String[] {"Leeg href of Verwijder druppels die handler.", "Leeg href of Verwijder de handler."});
    phrasesByTuAndLang.put(stylesheets + "\n" + "tr", new String[] {"İşleyicinin damlalarını kaldır.", "İşleyiciyi kaldır."});
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String[]> entry : phrasesByTuAndLang.entrySet()) {
      String[] parts = entry.getKey().split("\n", -1);
      String tuid = PREFIX + parts[0];
      String lang = parts[1];
      Map<String, String> tu = segments.get(tuid);
      assertNotNull(tu, "DeveloperUi.tmx missing " + tuid);
      String seg = tu.get(lang);
      assertNotNull(seg, "DeveloperUi.tmx " + lang + " segment missing for " + tuid);
      assertTrue(
          seg.contains(entry.getValue()[1]),
          "DeveloperUi.tmx " + lang + " segment must carry handler-removal phrase: "
              + entry.getValue()[1]);
      assertFalse(
          seg.contains(entry.getValue()[0]),
          "DeveloperUi.tmx " + lang + " segment resurrected liquid-drops phrase: "
              + entry.getValue()[0]);
      if (!"lou".equals(lang)) {
        assertTrue(
            cache.contains(entry.getValue()[1]),
            "i18n_translate.json must contain corrected handler-removal phrase for " + lang);
        assertFalse(
            cache.contains(entry.getValue()[0]),
            "i18n_translate.json resurrected liquid-drops phrase for " + lang);
      }
    }
  }

  /**
   * #8932 (Erlang-fix round 4, codex pass 2 [P2]): {@code the set is locked} in the
   * auto-translations save errors denotes the locked translation set; fr/it/nl rendered
   * a locked device (appareil/apparecchio/toestel) in both lock TUs. Corrected segments
   * name the set (fr ensemble, it insieme, nl set — the loanword already used by
   * de/he/hi/ja/nb/sv/te/tr) and the checked-in cache agrees. Mirrors {@link
   * #wellFormedXmlSaveAnywayTranslation_matchesFileSaveSenseAndCache()}.
   */
  @Test
  public void autoTranslationsLockedSetTranslation_matchesSetSenseAndCache() throws Exception {
    String en1 = "Could not save auto-translations; the set is locked.";
    String en2 = "Could not save locale auto-translations; the set is locked.";
    Map<String, String> expected1 = new LinkedHashMap<>();
    Map<String, String> wrongSense1 = new LinkedHashMap<>();
    expected1.put("fr", "Impossible d'enregistrer les traductions automatiques ; l'ensemble est verrouillé.");
    wrongSense1.put("fr", "Impossible d'enregistrer les traductions automatiques ; l'appareil est verrouillé.");
    expected1.put("it", "Impossibile salvare le traduzioni automatiche; l'insieme è bloccato.");
    wrongSense1.put("it", "Impossibile salvare le traduzioni automatiche; l'apparecchio è bloccato.");
    expected1.put("nl", "Kon automatische vertalingen niet opslaan; de set is vergrendeld.");
    wrongSense1.put("nl", "Kon automatische vertalingen niet opslaan; het toestel is vergrendeld.");
    Map<String, String> expected2 = new LinkedHashMap<>();
    Map<String, String> wrongSense2 = new LinkedHashMap<>();
    expected2.put("fr", "Impossible d'enregistrer les traductions automatiques des paramètres régionaux ; l'ensem" + "ble est verrouillé.");
    wrongSense2.put("fr", "Impossible d'enregistrer les traductions automatiques des paramètres régionaux ; l'appar" + "eil est verrouillé.");
    expected2.put("it", "Impossibile salvare le traduzioni automatiche delle impostazioni locali; l'insieme è blo" + "ccato.");
    wrongSense2.put("it", "Impossibile salvare le traduzioni automatiche delle impostazioni locali; l'apparecchio è" + " bloccato.");
    expected2.put("nl", "Kan lokale automatische vertalingen niet opslaan; de set is vergrendeld.");
    wrongSense2.put("nl", "Kan lokale automatische vertalingen niet opslaan; het toestel is vergrendeld.");
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    Map<String, String> tu1 = segments.get(PREFIX + en1);
    assertNotNull(tu1, "DeveloperUi.tmx missing " + PREFIX + en1);
    assertEquals(en1, tu1.get("en-us"));
    for (Map.Entry<String, String> entry : expected1.entrySet()) {
      assertEquals(
          entry.getValue(), tu1.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment");
    }
    for (Map.Entry<String, String> entry : expected1.entrySet()) {
      String key = translateCacheKey(en1, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry must be the set segment");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense1.get(entry.getKey()) + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry resurrected locked-device sense");
    }
    Map<String, String> tu2 = segments.get(PREFIX + en2);
    assertNotNull(tu2, "DeveloperUi.tmx missing " + PREFIX + en2);
    assertEquals(en2, tu2.get("en-us"));
    for (Map.Entry<String, String> entry : expected2.entrySet()) {
      assertEquals(
          entry.getValue(), tu2.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment");
    }
    for (Map.Entry<String, String> entry : expected2.entrySet()) {
      String key = translateCacheKey(en2, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry must be the set segment");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense2.get(entry.getKey()) + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry resurrected locked-device sense");
    }
  }

  /**
   * #8932 (Erlang re-review round 1, display-name-blocks-noun): "Clearing the display name
   * blocks save" uses {@code blocks} as a verb meaning prevents saving; 17 locales rendered
   * noun "blocks" (display-name blocks) and omitted the saving constraint. Corrected segments
   * explicitly say clearing the display name prevents saving, preserving the shipped tails
   * (stored display name is kept; press Escape to cancel without writing) verbatim. he/it/ja-jp
   * already used the verb sense and are unchanged. lou is TMX-only in its attested register
   * ({@code Could pa sové} / {@code cannot été} + verb, as in "cannot été copied"): clearing
   * "cannot été sové" (cannot be saved); lou has no checked-in cache entry, as before, so its
   * exact TMX assert above pins it without a cache check. The cache agrees for the other 17
   * locales so a re-translate cannot resurrect the noun sense. Mirrors {@link
   * #pagerHintPageCapsTranslation_matchesPageLimitSenseAndCache()}.
   */
  @Test
  public void displayNameClearingTranslation_matchesPreventsSavingSenseAndCache() throws Exception {
    String en = "Clearing the display name blocks save; the stored display name is kept. Press "
        + "Escape in the field to cancel the edit without writing.";
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put("ar", "مسح اسم العرض يمنع الحفظ؛ يتم الاحتفاظ باسم العرض المخزن. اضغط على Escape في "
        + "الحقل لإلغاء التعديل دون الكتابة.");
    expected.put("bn", "প্রদর্শন নাম সাফ করলে সংরক্ষণ করা যাবে না; সংরক্ষিত প্রদর্শন নাম রাখা হয়. "
        + "লেখা ছাড়া সম্পাদনা বাতিল করতে ক্ষেত্রে Escape টিপুন।");
    expected.put("de", "Das Löschen des Anzeigenamens verhindert das Speichern; der gespeicherte "
        + "Anzeigename bleibt erhalten. Drücken Sie im Feld die Esc-Taste, um die "
        + "Bearbeitung abzubrechen, ohne etwas zu schreiben.");
    expected.put("es", "Borrar el nombre para mostrar impide que se guarde; se conserva el nombre "
        + "para mostrar almacenado. Presione Escape en el campo para cancelar la edición "
        + "sin escribir.");
    expected.put("fr", "Effacer le nom d'affichage empêche l'enregistrement ; le nom d’affichage "
        + "stocké est conservé. Appuyez sur Échap dans le champ pour annuler la "
        + "modification sans écrire.");
    expected.put("hi", "प्रदर्शन नाम साफ़ करने से सहेजा नहीं जा सकेगा; संग्रहीत प्रदर्शन नाम रखा जाता "
        + "है. बिना लिखे संपादन रद्द करने के लिए फ़ील्ड में एस्केप दबाएँ।");
    expected.put("lou", "Clearing la display non cannot été sové; la stored display non sé kept. Press "
        + "Escape nan la field a anulé la édité san writing.");
    expected.put("nb", "Sletting av visningsnavnet hindrer lagring; det lagrede visningsnavnet "
        + "beholdes. Trykk Escape i feltet for å avbryte redigeringen uten å skrive.");
    expected.put("nl", "Het wissen van de weergavenaam blokkeert het opslaan; de opgeslagen "
        + "weergavenaam blijft behouden. Druk op Escape in het veld om de bewerking te "
        + "annuleren zonder te schrijven.");
    expected.put("pl", "Wyczyszczenie nazwy wyświetlanej uniemożliwia zapis; zapisana nazwa "
        + "wyświetlana zostaje zachowana. Naciśnij Escape w polu, aby anulować edycję "
        + "bez pisania.");
    expected.put("pt", "Limpar o nome de exibição impede o salvamento; o nome de exibição armazenado "
        + "é mantido. Pressione Escape no campo para cancelar a edição sem escrever.");
    expected.put("ru", "Очистка отображаемого имени предотвращает сохранение; сохраненное "
        + "отображаемое имя сохраняется. Нажмите Escape в поле, чтобы отменить "
        + "редактирование без записи.");
    expected.put("sv", "Att rensa visningsnamnet hindrar sparandet; det lagrade visningsnamnet "
        + "behålls. Tryck på Escape i fältet för att avbryta redigeringen utan att "
        + "skriva.");
    expected.put("te", "డిస్ప్లే పేరును క్లియర్ చేస్తే సేవ్ చేయడం నిరోధించబడుతుంది; నిల్వ చేయబడిన "
        + "ప్రదర్శన పేరు ఉంచబడుతుంది. వ్రాయకుండానే సవరణను రద్దు చేయడానికి ఫీల్డ్‌లో "
        + "ఎస్కేప్ నొక్కండి.");
    expected.put("tr", "Görünen adı silmek kaydetmeyi engeller; saklanan görünen ad korunur. "
        + "Düzenlemeyi yazmadan iptal etmek için alanda Escape tuşuna basın.");
    expected.put("uk", "Очищення відображуваної назви перешкоджає збереженню; збережена відображувана "
        + "назва зберігається. Натисніть Escape у полі, щоб скасувати редагування без "
        + "написання.");
    expected.put("zh-cn", "清除显示名称会阻止保存；保留已存储的显示名称。在字段中按 Esc 键可取消编辑而不写入。");
    expected.put("zh-tw", "清除顯示名稱會阻止保存；保留已存儲的顯示名稱。在字段中按 Esc 鍵可取消編輯而不寫入。");
    Map<String, String> wrongSense = new LinkedHashMap<>();
    wrongSense.put("ar", "مسح حفظ كتل اسم العرض؛ يتم الاحتفاظ باسم العرض المخزن. اضغط على Escape في "
        + "الحقل لإلغاء التعديل دون الكتابة.");
    wrongSense.put("bn", "ডিসপ্লে নাম ব্লক সাফ করা সংরক্ষণ; সংরক্ষিত প্রদর্শন নাম রাখা হয়. লেখা ছাড়া "
        + "সম্পাদনা বাতিল করতে ক্ষেত্রে Escape টিপুন।");
    wrongSense.put("de", "Löschen der Anzeigenamenblöcke speichern; Der gespeicherte Anzeigename bleibt "
        + "erhalten. Drücken Sie im Feld die Esc-Taste, um die Bearbeitung abzubrechen, "
        + "ohne etwas zu schreiben.");
    wrongSense.put("es", "Borrar los bloques de nombres para mostrar guardar; se conserva el nombre "
        + "para mostrar almacenado. Presione Escape en el campo para cancelar la edición "
        + "sin escribir.");
    wrongSense.put("fr", "Effacement des blocs de nom d'affichage enregistrés ; le nom d’affichage "
        + "stocké est conservé. Appuyez sur Échap dans le champ pour annuler la "
        + "modification sans écrire.");
    wrongSense.put("hi", "प्रदर्शन नाम ब्लॉक सहेजने को साफ़ करना; संग्रहीत प्रदर्शन नाम रखा जाता है. "
        + "बिना लिखे संपादन रद्द करने के लिए फ़ील्ड में एस्केप दबाएँ।");
    wrongSense.put("lou", "Clearing la display non blocks sové; la stored display non sé kept. Press "
        + "Escape nan la field a anulé la édité san writing.");
    wrongSense.put("nb", "Sletting av visningsnavnblokkene lagre; det lagrede visningsnavnet beholdes. "
        + "Trykk Escape i feltet for å avbryte redigeringen uten å skrive.");
    wrongSense.put("nl", "Het wissen van de weergavenaamblokken opslaan; de opgeslagen weergavenaam "
        + "blijft behouden. Druk op Escape in het veld om de bewerking te annuleren "
        + "zonder te schrijven.");
    wrongSense.put("pl", "Wyczyszczenie bloków wyświetlanych nazw; zapisana nazwa wyświetlana zostaje "
        + "zachowana. Naciśnij Escape w polu, aby anulować edycję bez pisania.");
    wrongSense.put("pt", "Limpar os blocos de nome de exibição salvos; o nome de exibição armazenado é "
        + "mantido. Pressione Escape no campo para cancelar a edição sem escrever.");
    wrongSense.put("ru", "Очистка блоков отображаемых имен; сохранение; сохраненное отображаемое имя "
        + "сохраняется. Нажмите Escape в поле, чтобы отменить редактирование без записи.");
    wrongSense.put("sv", "Rensa visningsnamnsblocken spara; det lagrade visningsnamnet behålls. Tryck "
        + "på Escape i fältet för att avbryta redigeringen utan att skriva.");
    wrongSense.put("te", "డిస్ప్లే పేరు బ్లాక్స్ సేవ్ క్లియర్; నిల్వ చేయబడిన ప్రదర్శన పేరు ఉంచబడుతుంది. "
        + "వ్రాయకుండానే సవరణను రద్దు చేయడానికి ఫీల్డ్‌లో ఎస్కేప్ నొక్కండి.");
    wrongSense.put("tr", "Görünen ad bloklarının silinmesi kaydı; saklanan görünen ad korunur. "
        + "Düzenlemeyi yazmadan iptal etmek için alanda Escape tuşuna basın.");
    wrongSense.put("uk", "Очищення відображуваних імен блоків збереження; збережена відображувана назва "
        + "зберігається. Натисніть Escape у полі, щоб скасувати редагування без "
        + "написання.");
    wrongSense.put("zh-cn", "清除显示名称块保存；保留已存储的显示名称。在字段中按 Esc 键可取消编辑而不写入。");
    wrongSense.put("zh-tw", "清除顯示名稱塊保存；保留已存儲的顯示名稱。在字段中按 Esc 鍵可取消編輯而不寫入。");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      if ("lou".equals(entry.getKey())) {
        // lou has no checked-in translate-cache entry (pre-existing); the exact TMX
        // assert above still pins its segment.
        continue;
      }
      String key = translateCacheKey(en, entry.getKey());
      String expectedJson = entry.getValue().replace("\\", "\\\\").replace("\"", "\\\"");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + expectedJson + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the prevents-saving segment: "
              + entry.getValue());
      String wrongJson = wrongSense.get(entry.getKey()).replace("\\", "\\\\").replace("\"", "\\\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongJson + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense phrase: "
              + wrongSense.get(entry.getKey()));
    }
  }

  /**
   * #8932 (Erlang re-review round 1, copy-slot-noun-fr-es-it): {@code Copy slot} is an action
   * shared by the SLOT_COPY heading and SLOT_COPY_SAVE submit. es/fr/it rendered physical-slot
   * noun phrases ({@code Ranura de copia}/{@code Fente de copie}/{@code Slot per copia}) instead
   * of a copy action, and fr named the wrong object ({@code Fente}=slit, vs the peer "Could not
   * copy slot." {@code emplacement}). Corrected segments are copy-action phrases on the peer
   * terms (es copiar la ranura, fr copier l'emplacement, it copiare lo slot). Same-class audit
   * of the rest of the TU: pt {@code Slot de cópia} and uk {@code Слот для копіювання} are the
   * same slot-of/for-copying noun class, and the nominal ar/bn/he/ja-jp constructs likewise, so
   * all nine are pinned here. Locales already using a verb or verb-object phrase (de, hi, lou,
   * nb, nl, pl, ru, sv, te, tr, zh-cn, zh-tw) are unchanged. Mirrors {@link
   * #slotsFrTranslation_matchesTemplateSenseAndCache()}.
   */
  @Test
  public void copySlotTranslation_matchesCopyActionSenseAndCache() throws Exception {
    String en = "Copy slot";
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put("es", "Copiar la ranura");
    expected.put("fr", "Copier l'emplacement");
    expected.put("it", "Copiare lo slot");
    expected.put("pt", "Copiar o slot");
    expected.put("uk", "Скопіювати слот");
    expected.put("ar", "انسخ الفتحة");
    expected.put("bn", "স্লট অনুলিপি করুন");
    expected.put("he", "העתק חריץ");
    expected.put("ja-jp", "スロットをコピー");
    Map<String, String> wrongSense = new LinkedHashMap<>();
    wrongSense.put("es", "Ranura de copia");
    wrongSense.put("fr", "Fente de copie");
    wrongSense.put("it", "Slot per copia");
    wrongSense.put("pt", "Slot de cópia");
    wrongSense.put("uk", "Слот для копіювання");
    wrongSense.put("ar", "فتحة النسخ");
    wrongSense.put("bn", "কপি স্লট");
    wrongSense.put("he", "חריץ העתקה");
    wrongSense.put("ja-jp", "コピースロット");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      String key = translateCacheKey(en, entry.getKey());
      String expectedJson = entry.getValue().replace("\\", "\\\\").replace("\"", "\\\"");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + expectedJson + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the copy-action segment: "
              + entry.getValue());
      String wrongJson = wrongSense.get(entry.getKey()).replace("\\", "\\\\").replace("\"", "\\\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongJson + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense phrase: "
              + wrongSense.get(entry.getKey()));
    }
  }

  /**
   * #8932 (Erlang re-review round 1, conditional-operand-order-es-fr): both conditional hints
   * teach the three-token rule-entry syntax {@code variable operator value} parsed by
   * {@code parseFieldRuleLine}. es/fr rendered "value of the variable operator", reversing the
   * order a user must type, in both TUs. Corrected segments present variable, operator, and
   * value as three ordered components in both TUs, preserving the remainder of each shipped
   * segment verbatim. Same-reversal audit: it/pt/pl/uk/ar/he/ru presented the same reversed
   * (or, for ru, operator/value-swapped) order in both TUs and are pinned here too; bn, de, hi,
   * ja-jp, lou, nb, nl, sv, te, tr, zh-cn, and zh-tw already present the three components in
   * variable/operator/value order and are unchanged. The cache agrees in both TUs so a
   * re-translate cannot resurrect the reversed order. Mirrors {@link
   * #autoTranslationsLockedSetTranslation_matchesSetSenseAndCache()}.
   *
   * <p>Erlang re-review on PR #8945 head {@code 8968e44} found the same reversal in the
   * sibling Clauses conditional-help TU ("Clauses are variable operator value joined by
   * AND/OR...") in ar/es/fr/he/it/pl/pt/ru/uk. That TU is pinned below (en3) with the
   * same ordered triples ("variable operador valor", "variable opérateur valeur",
   * "zmienna operator wartość", etc.), TMX and cache identically; bn, de, hi, ja-jp,
   * lou, nb, nl, sv, te, tr, zh-cn, and zh-tw already present the three components in
   * variable/operator/value order there and are unchanged.
   */
  @Test
  public void conditionalOperandOrderTranslation_matchesVariableOperatorValueOrderAndCache() throws Exception {
    String en1 = "Conditional: variable operator value (e.g. sys_title <> \"\"). Extension: "
        + "ext:FQN. Named rule: ref:name.";
    String en2 = "Conditional: variable operator value. Extension: ext:FQN. Visibility cannot "
        + "use ref:.";
    String en3 = "Clauses are variable operator value joined by AND/OR. The join on the last "
        + "clause in a rule is ignored.";
    Map<String, String> expected1 = new LinkedHashMap<>();
    expected1.put("es", "Condicional: variable operador valor (e.g. sys_title <> \"\"). Extensión: "
        + "ext:FQN. Regla nombrada: ref:name.");
    expected1.put("fr", "Conditionnel : variable opérateur valeur (e.g. sys_title <> \"\"). Extension : "
        + "ext:FQN. Règle nommée : ref:name.");
    expected1.put("it", "Condizionale: variabile operatore valore (e.g. sys_title <> \"\"). Estensione: "
        + "ext:FQN. Regola denominata: ref:name.");
    expected1.put("pt", "Condicional: variável operador valor (e.g. sys_title <> \"\"). Extensão: "
        + "ext:FQN. Regra nomeada: ref:name.");
    expected1.put("pl", "Warunkowe: zmienna operator wartość (e.g. sys_title <> \"\"). Rozszerzenie: "
        + "ext:FQN. Nazwana zasada: ref:name.");
    expected1.put("uk", "Умовний: змінна оператор значення (e.g. sys_title <> \"\"). Розширення: "
        + "ext:FQN. Назване правило: ref:name.");
    expected1.put("ar", "الشرطية: المتغير العامل القيمة (e.g. sys_title <> \"\"). التمديد: ext:FQN. "
        + "القاعدة المسماة: ref:name.");
    expected1.put("he", "מותנה: משתנה אופרטור ערך (e.g. sys_title <> \"\"). הרחבה: ext:FQN. כלל עם שם: "
        + "ref:name.");
    expected1.put("ru", "Условно: переменная оператор значение (e.g. sys_title <> \"\"). Расширение: "
        + "ext:FQN. Именованное правило: ref:name.");
    Map<String, String> wrongSense1 = new LinkedHashMap<>();
    wrongSense1.put("es", "Condicional: valor del operador variable (e.g. sys_title <> \"\"). Extensión: "
        + "ext:FQN. Regla nombrada: ref:name.");
    wrongSense1.put("fr", "Conditionnel : valeur de l'opérateur variable (e.g. sys_title <> \"\"). "
        + "Extension : ext:FQN. Règle nommée : ref:name.");
    wrongSense1.put("it", "Condizionale: valore dell'operatore variabile (e.g. sys_title <> \"\"). "
        + "Estensione: ext:FQN. Regola denominata: ref:name.");
    wrongSense1.put("pt", "Condicional: valor do operador variável (e.g. sys_title <> \"\"). Extensão: "
        + "ext:FQN. Regra nomeada: ref:name.");
    wrongSense1.put("pl", "Warunkowe: wartość operatora zmiennej (e.g. sys_title <> \"\"). Rozszerzenie: "
        + "ext:FQN. Nazwana zasada: ref:name.");
    wrongSense1.put("uk", "Умовний: значення оператора змінної (e.g. sys_title <> \"\"). Розширення: "
        + "ext:FQN. Назване правило: ref:name.");
    wrongSense1.put("ar", "الشرطية: قيمة العامل المتغير (e.g. sys_title <> \"\"). التمديد: ext:FQN. "
        + "القاعدة المسماة: ref:name.");
    wrongSense1.put("he", "מותנה: ערך אופרטור משתנה (e.g. sys_title <> \"\"). הרחבה: ext:FQN. כלל עם שם: "
        + "ref:name.");
    wrongSense1.put("ru", "Условно: переменное значение оператора (e.g. sys_title <> \"\"). Расширение: "
        + "ext:FQN. Именованное правило: ref:name.");
    Map<String, String> expected2 = new LinkedHashMap<>();
    expected2.put("es", "Condicional: variable operador valor. Extensión: ext:FQN. La visibilidad no "
        + "puede usar ref:.");
    expected2.put("fr", "Conditionnel : variable opérateur valeur. Extension : ext:FQN. La visibilité "
        + "ne peut pas utiliser ref:.");
    expected2.put("it", "Condizionale: variabile operatore valore. Estensione: ext:FQN. La visibilità "
        + "non può utilizzare ref:.");
    expected2.put("pt", "Condicional: variável operador valor. Extensão: ext:FQN. A visibilidade não "
        + "pode usar ref:.");
    expected2.put("pl", "Warunkowe: zmienna operator wartość. Rozszerzenie: ext:FQN. Widoczność nie "
        + "może używać ref:.");
    expected2.put("uk", "Умовний: змінна оператор значення. Розширення: ext:FQN. Видимість не може "
        + "використовувати ref:.");
    expected2.put("ar", "الشرطية: المتغير العامل القيمة. التمديد: ext:FQN. لا يمكن استخدام الرؤية ref:.");
    expected2.put("he", "מותנה: משתנה אופרטור ערך. הרחבה: ext:FQN. הראות אינה יכולה להשתמש ב-ref:.");
    expected2.put("ru", "Условное: переменная оператор значение. Расширение: ext:FQN. Для видимости "
        + "нельзя использовать ref:.");
    Map<String, String> wrongSense2 = new LinkedHashMap<>();
    wrongSense2.put("es", "Condicional: valor del operador variable. Extensión: ext:FQN. La visibilidad "
        + "no puede usar ref:.");
    wrongSense2.put("fr", "Conditionnel : valeur d'opérateur variable. Extension : ext:FQN. La "
        + "visibilité ne peut pas utiliser ref:.");
    wrongSense2.put("it", "Condizionale: valore dell'operatore variabile. Estensione: ext:FQN. La "
        + "visibilità non può utilizzare ref:.");
    wrongSense2.put("pt", "Condicional: valor do operador variável. Extensão: ext:FQN. A visibilidade "
        + "não pode usar ref:.");
    wrongSense2.put("pl", "Warunkowe: wartość operatora zmiennej. Rozszerzenie: ext:FQN. Widoczność nie "
        + "może używać ref:.");
    wrongSense2.put("uk", "Умовний: значення оператора змінної. Розширення: ext:FQN. Видимість не може "
        + "використовувати ref:.");
    wrongSense2.put("ar", "الشرطية: قيمة عامل متغير. التمديد: ext:FQN. لا يمكن استخدام الرؤية ref:.");
    wrongSense2.put("he", "מותנה: ערך אופרטור משתנה. הרחבה: ext:FQN. הראות אינה יכולה להשתמש ב-ref:.");
    wrongSense2.put("ru", "Условное: переменное значение оператора. Расширение: ext:FQN. Для видимости "
        + "нельзя использовать ref:.");
    Map<String, String> expected3 = new LinkedHashMap<>();
    expected3.put("es", "Las cláusulas son variable operador valor unidos por AND/OR. Se ignora "
        + "la unión de la última cláusula de una regla.");
    expected3.put("fr", "Les clauses sont variable opérateur valeur jointes par AND/OR. La jointure "
        + "sur la dernière clause d'une règle est ignorée.");
    expected3.put("it", "Le clausole sono variabile operatore valore uniti da AND/OR. Il join "
        + "sull'ultima clausola di una regola viene ignorato.");
    expected3.put("pt", "As cláusulas são variável operador valor unidos por AND/OR. A junção na "
        + "última cláusula de uma regra é ignorada.");
    expected3.put("pl", "Klauzule są zmienna operator wartość połączonymi operatorem AND/OR. "
        + "Połączenie ostatniej klauzuli reguły jest ignorowane.");
    expected3.put("uk", "Речення — це змінна оператор значення, об’єднане І/АБО. Об’єднання в "
        + "останньому пункті правила ігнорується.");
    expected3.put("ar", "الجمل هي المتغير العامل القيمة مرتبطة بـ AND/OR. يتم تجاهل الصلة الموجودة في "
        + "الجملة الأخيرة في القاعدة.");
    expected3.put("he", "סעיפים הם משתנה אופרטור ערך שמצטרף על ידי AND/OR. התעלמות מהצירוף בסעיף "
        + "האחרון בכלל.");
    expected3.put("ru", "Предложения представляют собой переменная оператор значение, соединенные "
        + "оператором AND/OR. Соединение в последнем предложении правила игнорируется.");
    Map<String, String> wrongSense3 = new LinkedHashMap<>();
    wrongSense3.put("es", "Las cláusulas son valores de operadores variables unidos por AND/OR. Se "
        + "ignora la unión de la última cláusula de una regla.");
    wrongSense3.put("fr", "Les clauses sont des valeurs d'opérateur variables jointes par AND/OR. "
        + "La jointure sur la dernière clause d'une règle est ignorée.");
    wrongSense3.put("it", "Le clausole sono valori operatori variabili uniti da AND/OR. Il join "
        + "sull'ultima clausola di una regola viene ignorato.");
    wrongSense3.put("pt", "As cláusulas são valores de operadores variáveis \u200b\u200bunidos por AND/OR. "
        + "A junção na última cláusula de uma regra é ignorada.");
    wrongSense3.put("pl", "Klauzule są wartościami operatora zmiennej połączonymi operatorem AND/OR. "
        + "Połączenie ostatniej klauzuli reguły jest ignorowane.");
    wrongSense3.put("uk", "Речення — це значення оператора змінної, об’єднане І/АБО. Об’єднання в "
        + "останньому пункті правила ігнорується.");
    wrongSense3.put("ar", "الجمل هي قيمة مشغل متغيرة مرتبطة بـ AND/OR. يتم تجاهل الصلة الموجودة في "
        + "الجملة الأخيرة في القاعدة.");
    wrongSense3.put("he", "סעיפים הם ערך אופרטור משתנה שמצטרף על ידי AND/OR. התעלמות מהצירוף בסעיף "
        + "האחרון בכלל.");
    wrongSense3.put("ru", "Предложения представляют собой переменные значения оператора, соединенные "
        + "оператором AND/OR. Соединение в последнем предложении правила игнорируется.");
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    Map<String, String> tu1 = segments.get(PREFIX + en1);
    assertNotNull(tu1, "DeveloperUi.tmx missing " + PREFIX + en1);
    assertEquals(en1, tu1.get("en-us"));
    for (Map.Entry<String, String> entry : expected1.entrySet()) {
      assertEquals(
          entry.getValue(), tu1.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment");
    }
    for (Map.Entry<String, String> entry : expected1.entrySet()) {
      String key = translateCacheKey(en1, entry.getKey());
      String expectedJson = entry.getValue().replace("\\", "\\\\").replace("\"", "\\\"");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + expectedJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry must be the variable-operator-value segment");
      String wrongJson = wrongSense1.get(entry.getKey()).replace("\\", "\\\\").replace("\"", "\\\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry resurrected reversed order");
    }

    Map<String, String> tu2 = segments.get(PREFIX + en2);
    assertNotNull(tu2, "DeveloperUi.tmx missing " + PREFIX + en2);
    assertEquals(en2, tu2.get("en-us"));
    for (Map.Entry<String, String> entry : expected2.entrySet()) {
      assertEquals(
          entry.getValue(), tu2.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment");
    }
    for (Map.Entry<String, String> entry : expected2.entrySet()) {
      String key = translateCacheKey(en2, entry.getKey());
      String expectedJson = entry.getValue().replace("\\", "\\\\").replace("\"", "\\\"");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + expectedJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry must be the variable-operator-value segment");
      String wrongJson = wrongSense2.get(entry.getKey()).replace("\\", "\\\\").replace("\"", "\\\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry resurrected reversed order");
    }

    Map<String, String> tu3 = segments.get(PREFIX + en3);
    assertNotNull(tu3, "DeveloperUi.tmx missing " + PREFIX + en3);
    assertEquals(en3, tu3.get("en-us"));
    for (Map.Entry<String, String> entry : expected3.entrySet()) {
      assertEquals(
          entry.getValue(), tu3.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment");
    }
    for (Map.Entry<String, String> entry : expected3.entrySet()) {
      String key = translateCacheKey(en3, entry.getKey());
      String expectedJson = entry.getValue().replace("\\", "\\\\").replace("\"", "\\\"");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + expectedJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry must be the variable-operator-value segment");
      String wrongJson = wrongSense3.get(entry.getKey()).replace("\\", "\\\\").replace("\"", "\\\"");
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongJson + "\""),
          "i18n_translate.json " + entry.getKey() + " cache entry resurrected reversed order");
    }

  }

  private static Map<String, List<String>> loadDeveloperEnSegments(Document doc) {
    Map<String, List<String>> enSegsByTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      List<String> enSegs = enSegsByTuid.computeIfAbsent(tuid, k -> new ArrayList<>());
      collectEnglishSegments(tu, enSegs);
    }
    return enSegsByTuid;
  }

  private static void collectEnglishSegments(Element tu, List<String> enSegs) {
    NodeList tuvs = tu.getElementsByTagName("tuv");
    for (int j = 0; j < tuvs.getLength(); j++) {
      Element tuv = (Element) tuvs.item(j);
      String lang = tuv.getAttribute("xml:lang");
      if (lang == null || lang.isBlank()) {
        lang = tuv.getAttribute("lang");
      }
      if (!"en-us".equalsIgnoreCase(lang)) {
        continue;
      }
      NodeList segs = tuv.getElementsByTagName("seg");
      if (segs.getLength() > 0) {
        enSegs.add(segs.item(0).getTextContent());
      }
    }
  }

  private static void collectParityMismatch(
      String tuid, List<String> enSegs, List<String> missing, List<String> mismatched) {
    if (enSegs == null || enSegs.isEmpty()) {
      missing.add(tuid);
      return;
    }
    String expectedEn = tuid.substring(PREFIX.length());
    if (enSegs.size() != 1 || !expectedEn.equals(enSegs.get(0))) {
      mismatched.add(tuid + " -> " + enSegs);
    }
  }

  private static Set<String> extractDeveloperKeys(Path tsRoot) throws IOException {
    Set<String> keys = new LinkedHashSet<>();
    try (Stream<Path> paths = Files.walk(tsRoot)) {
      for (Path file : paths.filter(Files::isRegularFile).sorted().toList()) {
        String name = file.getFileName().toString();
        if (!name.endsWith(".ts") && !name.endsWith(".tsx")) {
          continue;
        }
        String source = Files.readString(file, StandardCharsets.UTF_8);
        if (!source.contains(PREFIX)) {
          continue;
        }
        collectKeys(source, DOUBLE_QUOTED_LITERAL, keys);
        collectKeys(source, SINGLE_QUOTED_LITERAL, keys);
        collectTemplateKeys(source, keys);
      }
    }
    return keys;
  }

  private static void collectKeys(String source, Pattern literalPattern, Set<String> keys) {
    Matcher matcher = literalPattern.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(PREFIX)) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(PREFIX)) {
        keys.add(decoded);
      }
    }
  }

  private static void collectTemplateKeys(String source, Set<String> keys) {
    Matcher matcher = BACKTICK_LITERAL.matcher(source);
    while (matcher.find()) {
      String literal = matcher.group();
      if (!literal.contains(PREFIX) || literal.contains("${")) {
        continue;
      }
      String decoded = unescapeJsString(literal.substring(1, literal.length() - 1));
      if (decoded.startsWith(PREFIX)) {
        keys.add(decoded);
      }
    }
  }

  /**
   * Decode the JavaScript string escapes used inside {@code perc.ui.developer@} literals. Keys
   * such as {@code Conditional: ... sys_title <> ""} are written with {@code \"} in TypeScript,
   * while the XML {@code tuid} value is decoded by the DOM parser, so both sides must be compared
   * after unescaping.
   */
  private static String unescapeJsString(String raw) {
    StringBuilder out = new StringBuilder(raw.length());
    for (int i = 0; i < raw.length(); i++) {
      char c = raw.charAt(i);
      if (c != '\\' || i + 1 >= raw.length()) {
        out.append(c);
        continue;
      }
      char next = raw.charAt(++i);
      switch (next) {
        case 'n' -> out.append('\n');
        case 'r' -> out.append('\r');
        case 't' -> out.append('\t');
        case 'b' -> out.append('\b');
        case 'f' -> out.append('\f');
        case 'v' -> out.append('\u000B');
        case '0' -> out.append('\0');
        default -> out.append(next);
      }
    }
    return out.toString();
  }

  private static Document parse(Path xml) throws Exception {
    DocumentBuilderFactory factory = DocumentBuilderFactory.newInstance();
    factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
    factory.setFeature("http://xml.org/sax/features/external-general-entities", false);
    factory.setFeature("http://xml.org/sax/features/external-parameter-entities", false);
    factory.setXIncludeAware(false);
    factory.setExpandEntityReferences(false);
    try (var in = Files.newInputStream(xml)) {
      return factory.newDocumentBuilder().parse(new InputSource(in));
    }
  }

  /**
   * Resolve {@code WebUI/src/main/ts} portably: walk up from the process working directory
   * (Maven surefire runs with the module dir as CWD), then fall back to parents of the resolved
   * TMX path and module-relative candidates. All joins use {@link Path#resolve} so the test runs
   * on Windows, Linux, and macOS.
   */
  private static Path resolveWebUiTsRoot() throws URISyntaxException {
    Path rel = Paths.get("WebUI", "src", "main", "ts");
    Path dir = Paths.get("").toAbsolutePath().normalize();
    for (int i = 0; i < 4 && dir != null; i++) {
      Path candidate = dir.resolve(rel);
      if (Files.isDirectory(candidate)) {
        return candidate;
      }
      dir = dir.getParent();
    }
    Path tmx = resolveDeveloperUiTmx();
    if (tmx != null) {
      Path root = tmx.toAbsolutePath().normalize();
      for (int i = 0; i < 8 && root != null; i++) {
        Path candidate = root.resolve(rel);
        if (Files.isDirectory(candidate)) {
          return candidate;
        }
        root = root.getParent();
      }
    }
    Path fallback = Paths.get("..", "..", "WebUI", "src", "main", "ts").toAbsolutePath().normalize();
    return Files.isDirectory(fallback) ? fallback : null;
  }

  /**
   * Resolve {@code DeveloperUi.tmx} portably: prefer the test classpath resource (Maven surefire),
   * then fall back to common source-tree locations relative to the process working directory.
   */
  private static Path resolveDeveloperUiTmx() throws URISyntaxException {
    URL url = PSDeveloperMessagesTmxParityTest.class.getResource("/i18n/DeveloperUi.tmx");
    if (url != null && "file".equalsIgnoreCase(url.getProtocol())) {
      Path p = Paths.get(url.toURI());
      if (Files.isRegularFile(p)) {
        return p;
      }
    }
    Path[] candidates =
        new Path[] {
          Paths.get("src", "main", "resources", "i18n", "DeveloperUi.tmx"),
          Paths.get("modules", "perc-i18n", "src", "main", "resources", "i18n", "DeveloperUi.tmx"),
        };
    for (Path c : candidates) {
      Path abs = c.toAbsolutePath().normalize();
      if (Files.isRegularFile(abs)) {
        return abs;
      }
    }
    return null;
  }

  /** 21 ship-matrix locales back-filled by issue #8897 (Batch 2, parent #1690). */
  private static final List<String> BATCH2_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Partial D-G keys owned by #8896 (Batch 1); excluded from the #8897 scope because Batch 1
   * fills their missing locales, while #8897 only back-fills the 351 missing-all-21 D-G TUs.
   */
  private static final Set<String> BATCH2_EXCLUDED_BATCH1_PARTIALS =
      Set.of(PREFIX + "Date", PREFIX + "Flat");

  /**
   * Embedded executable literals, FQNs/paths, dotted/underscore/camel identifiers, code
   * literals, generic acronyms (ACL/URL/GUID/XML/REST/HTTP/JSON/SDL/FQN, claimed in the #8897
   * sweep), the {@code en-us} locale tag, the {@code ms} duration unit, and MessageFormat
   * placeholders guarded on the #8897 D-G key range. The acronym/{@code en-us}/{@code ms}
   * alternatives close the #8914 Erlang coverage gap: the previous pattern extracted nothing
   * for the {@code en-us} segment at {@code DeveloperUi.tmx:13761} or {@code Duration (ms)}.
   */
  private static final Pattern BATCH2_EMBEDDED_LITERAL =
      Pattern.compile(
          "\\{[0-9]+(?:,[0-9]+)*\\}"
              + "|https?://[^\\s<>\"']+"
              + "|\\bhttp\\(s\\)"
              + "|\\b(?:USER|COMMUNITY|DATE|ISO|FAIL|DISTINCT|GET|POST|PUT|PATCH|DELETE|QUERY|UPDATE|ACL|URL|GUID|XML|REST|HTTP|JSON|SDL|FQN)\\b"
              + "|\\bSE-05\\b"
              + "|(?<![\\w$])ms(?![\\w$])"
              + "|(?<![\\w$])en-us(?![\\w$])"
              + "|(?<![\\w$])(?:[A-Za-z0-9_.$:\\-…]|\\.{2,})+(?:/[A-Za-z0-9_.$\\-{}]+)+(?![\\w$])"
              + "|(?<![\\w])[A-Za-z_][\\w.]*=[A-Za-z0-9_.\\-]+"
              + "|(?<![\\w$])[A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)+(?![\\w$])"
              + "|(?<![\\w$])\\d+(?:-\\d+)+(?![\\w$])"
              + "|(?<![\\w$])[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+(?![\\w$])"
              + "|(?<![\\w$])[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*(?![\\w$])"
              + "|(?<![\\w$])[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*(?![\\w$])");

  private static final Pattern BATCH2_PLACEHOLDER = Pattern.compile("\\{[0-9]+(?:,[0-9]+)*\\}");

  /**
   * Issue #8897 (Batch 2, parent #1690): all D-G Developer keys (except the two #8896 Batch 1
   * partials {@code Date}/{@code Flat}) have non-blank segments in all 21 ship-matrix locales.
   */
  @Test
  public void batch2DeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsForBatch2(parse(developerTmx));

    List<String> scope = resolveBatch2Scope8897(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 414,
        "Expected at least 414 D-G Developer keys (351 missing-all + 63 already complete), got "
            + scope.size());

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH2_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx D-G keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8897 embedded-literal guard: every executable literal, extension/FQN path, URL,
   * identifier, code literal, generic acronym, locale tag, unit, and placeholder in a D-G en-us
   * segment stays byte-identical in all 21 locales (the #8896 Batch 1 regression translated
   * {@code builtin/pipeline/sys_markResult}). Presence is boundary-aware ({@link
   * #containsAsToken}): a glued occurrence (flanked by {@code [A-Za-z0-9_$]}) fails even though
   * {@code contains} would pass — the #8914 zh {@code PUT.../systemdef/...} defect class, same
   * as the #8911 round-2 {@code sys_markResulteller} block. #8915 restored the 28 pre-existing
   * {@code main} token gaps (FQN/GUID/ACL/en-us), so there are no exemptions.
   */
  @Test
  public void batch2DeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsForBatch2(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch2Scope8897(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> literals = extractBatch2EmbeddedLiterals(en);
      if (literals.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH2_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          offenders.add(tuid + " [" + lang + "] missing");
          continue;
        }
        for (String literal : literals) {
          if (!containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] dropped embedded literal '" + literal + "'");
          }
        }
      }
    }
    assertTrue(
        checkedKeys >= 56,
        "Expected at least 56 D-G Developer keys with embedded literals (33 pre-acronym-expansion"
            + " + acronym/ms/en-us coverage), got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx D-G translations altered embedded literals: " + offenders);
  }

  /** Issue #8897: MessageFormat placeholders in D-G translations match the en-us source. */
  @Test
  public void batch2DeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsForBatch2(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch2Scope8897(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> expected = extractBatch2Placeholders(en);
      if (expected.isEmpty()) {
        continue;
      }
      for (String lang : BATCH2_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          continue;
        }
        List<String> actual = extractBatch2Placeholders(seg);
        if (!expected.equals(actual)) {
          offenders.add(
              tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx D-G translations altered MessageFormat placeholders: " + offenders);
  }

  /** 21 ship-matrix locales back-filled by issue #8898 (Batch 3, parent #1690). */
  private static final List<String> BATCH3_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Issue #8898 (Batch 3, parent #1690): all H/I/J/K/L Developer keys have non-blank segments in
   * all 21 ship-matrix locales.
   */
  @Test
  public void batch3DeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatch3Scope8898(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 383,
        "Expected at least 383 H-L Developer keys (319 missing-all + 64 already complete), got "
            + scope.size());

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH3_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx H-L keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8898 embedded-literal guard: every executable literal, extension/FQN path, URL,
   * identifier, code literal, generic acronym, locale tag, unit, and placeholder in an H-L en-us
   * segment stays byte-identical in all 21 locales. Reuses the #8897 {@link
   * #BATCH2_EMBEDDED_LITERAL} pattern and boundary-aware {@link #containsAsToken} so glued
   * corruptions (such as the #8914 {@code PUT.../systemdef/...} class) fail; the two plain-prose
   * slash pairs {@code input/output} and {@code pre/post} are exempted via {@link
   * #extractBatch3EmbeddedLiterals}.
   */
  @Test
  public void batch3DeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch3Scope8898(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> literals = extractBatch3EmbeddedLiterals(en);
      if (literals.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH3_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          offenders.add(tuid + " [" + lang + "] missing");
          continue;
        }
        for (String literal : literals) {
          if (!containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] dropped embedded literal '" + literal + "'");
          }
        }
      }
    }
    assertTrue(
        checkedKeys >= 62,
        "Expected at least 62 H-L Developer keys with embedded literals, got " + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx H-L translations altered embedded literals: " + offenders);
  }

  /** Issue #8898: MessageFormat placeholders in H-L translations match the en-us source. */
  @Test
  public void batch3DeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch3Scope8898(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> expected = extractBatch2Placeholders(en);
      if (expected.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH3_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          continue;
        }
        List<String> actual = extractBatch2Placeholders(seg);
        if (!expected.equals(actual)) {
          offenders.add(
              tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        checkedKeys >= 5,
        "Expected at least 5 H-L Developer keys with MessageFormat placeholders, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx H-L translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Batch 3 (#8898) technical/example segments that stay byte-identical to en-us in every locale
   * because they are literal tokens/examples rather than prose: {@code ltr} is the locale
   * text-direction code shown as the select option label, {@code items} is an example resource
   * name placeholder, {@code ITEMS.NAME:asc} is the sort-column syntax example ({@code
   * column:asc|desc}), and {@code id, orderId, customerName} is an example list of field names
   * shown in the mapper guess placeholder. Machine translation rendered {@code ltr} as litres in
   * several locales, so these are pinned verbatim.
   */
  @Test
  public void batch3DeveloperTranslations_keepTechnicalExamplesVerbatim() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put(PREFIX + "ltr", "ltr");
    expected.put(PREFIX + "items", "items");
    expected.put(PREFIX + "ITEMS.NAME:asc", "ITEMS.NAME:asc");
    expected.put(PREFIX + "id, orderId, customerName", "id, orderId, customerName");
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      Map<String, String> byLang = segsByTuid.get(entry.getKey());
      if (byLang == null) {
        offenders.add(entry.getKey() + " [missing TU]");
        continue;
      }
      for (String lang : BATCH3_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (!entry.getValue().equals(seg)) {
          offenders.add(
              entry.getKey()
                  + " ["
                  + lang
                  + "] expected="
                  + entry.getValue()
                  + " actual="
                  + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx H-L technical examples were translated: " + offenders);
  }

  /**
   * Batch 3 (#8898) closed-vocabulary lowercase mode literals embedded in H-L guidance
   * prose, mirroring the #8911/#8897 closed-vocabulary precedent (PipelineTransactionMode
   * none/row/all): icon strategy modes {@code none}/{@code specified}/{@code
   * fromFileField} ({@code contentTypesApi.CONTENT_TYPE_ICON_FROM_FILE_FIELD} and the
   * none/specified/fromFileField source validation) and the choice catalog "Type none"
   * clear token. These are values a user types or selects; they must stay byte-identical
   * in every locale while surrounding prose is translated.
   */
  private static final Map<String, List<String>> BATCH3_MODE_LITERALS_BY_EN =
      new LinkedHashMap<>();

  static {
    BATCH3_MODE_LITERALS_BY_EN.put(
        PREFIX
            + "Lock to edit. none clears the icon. specified is a file path or name. fromFi"
            + "leField is a file field name. Save writes while the lock is held and does no"
            + "t unlock. This chrome does not upload icon binaries.",
        List.of("none", "specified", "fromFileField"));
    BATCH3_MODE_LITERALS_BY_EN.put(
        PREFIX
            + "Icon uploaded and set to specified.",
        List.of("specified"));
    BATCH3_MODE_LITERALS_BY_EN.put(
        PREFIX
            + "Lock to edit display-control parameter values and the choice catalog for the"
            + " selected field, then save. Save replaces property values. Unchanged catalog"
            + "s are omitted so they are not cleared. Type none clears the catalog. Save do"
            + "es not unlock.",
        List.of("none"));
    BATCH3_MODE_LITERALS_BY_EN.put(
        PREFIX
            + "Lock to edit. none clears the icon. specified is a file path or name. fromFi"
            + "leField is a file field name. Save writes while the lock is held and does no"
            + "t unlock. Upload a binary icon (.png, .gif, .jpg, .jpeg, .ico) to store it u"
            + "nder rx_resources/images/ContentTypeIcons/ and set specified.",
        List.of("none", "specified", "fromFileField"));
    BATCH3_MODE_LITERALS_BY_EN.put(
        PREFIX
            + "Lock to set or clear this field's choice source (none, local list, keyword, "
            + "lookup, or table). Properties-only save leaves the catalog unchanged. Type n"
            + "one clears it.",
        List.of("none"));
  }

  /** Issue #8898: H-L closed-vocabulary mode literals stay byte-identical in all 21 locales. */
  @Test
  public void batch3DeveloperTranslations_preserveModeLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : BATCH3_MODE_LITERALS_BY_EN.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> byLang = segsByTuid.get(tuid);
      if (byLang == null) {
        offenders.add(tuid + " [missing TU]");
        continue;
      }
      String en = byLang.get("en-us");
      for (String literal : entry.getValue()) {
        if (en == null || !containsAsToken(en, literal)) {
          offenders.add(tuid + " [en-us] source segment no longer carries literal: " + literal);
        }
      }
      for (String lang : BATCH3_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        for (String literal : entry.getValue()) {
          if (seg == null || !containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] missing mode literal " + literal);
          }
        }
      }
    }
    assertTrue(
        BATCH3_MODE_LITERALS_BY_EN.size() >= 5,
        "Expected at least 5 H-L Developer mode-literal keys, got "
            + BATCH3_MODE_LITERALS_BY_EN.size());
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx H-L translations altered mode literals (must stay byte-identical): "
            + offenders);
  }

  /** 21 ship-matrix locales back-filled by issue #8932 (Batch 4, parent #1690). */
  private static final List<String> BATCH4_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Issue #8932 pinned technical syntax/example segments: these literals are values a user types,
   * copies, or selects, so they must stay byte-identical in all 21 ship-matrix locales while the
   * surrounding prose is translated. Covers the {@code cms} datasource-id placeholder (rendered as
   * local words in ar/bn by MT), the {@code Content-Disposition} header name (translated as
   * "disposition of content" in every locale), the choice pipe-row syntax, both conditional-rule
   * example forms ({@code sys_title <> ""}, {@code ext:FQN}, {@code ref:name}, {@code ref:}), the
   * config-file {@code '..'} path traversal literal, the {@code PSXApplication} design type, and
   * the {@code $db.*} database-binding namespace literal ({@code BATCH4_EMBEDDED_LITERAL} cannot
   * extract it because its dotted-identifier alternative requires a letter after the dot, so it
   * is pinned explicitly here).
   * The three {@code href} keys are checked dynamically in the test.
   */
  private static final Map<String, List<String>> BATCH4_PINNED_SYNTAX_LITERALS =
      new LinkedHashMap<>();

  static {
    BATCH4_PINNED_SYNTAX_LITERALS.put(PREFIX + "cms", List.of("cms"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX + "Content-Disposition", List.of("Content-Disposition"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX
            + "Choices (one per line: label|value|seq, optional description after another |)",
        List.of("label|value|seq"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX
            + "Conditional: variable operator value (e.g. sys_title <> \"\"). Extension: ext:FQN."
            + " Named rule: ref:name.",
        List.of("sys_title <> \"\"", "ext:FQN", "ref:name"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX
            + "Conditional: variable operator value. Extension: ext:FQN."
            + " Visibility cannot use ref:.",
        List.of("ext:FQN", "ref:"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX + "Config file must be a simple file name (no path separators or '..').",
        List.of("'..'"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX + "Choose a PSXApplication XML file to import.", List.of("PSXApplication"));
    BATCH4_PINNED_SYNTAX_LITERALS.put(
        PREFIX
            + "Configure database publishing connection and target table bindings ($db.*)."
            + " Edits update template bindings and persist when you save.",
        List.of("$db.*"));
  }

  /**
   * Issue #8932 (Batch 4, parent #1690): all C Developer keys have non-blank segments in all 21
   * ship-matrix locales (570 missing-all-21 keys back-filled; all 666 C keys complete after
   * backfill, including the two lowercase-initial {@code cms}/{@code content types} keys).
   */
  @Test
  public void batch4DeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatch4Scope8932(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 666,
        "Expected at least 666 C Developer keys (570 missing-all + 96 already complete), got "
            + scope.size());
    assertEquals(
        570,
        resolveBatch4BackfilledScope8932(segsByTuid.keySet()).size(),
        "Expected exactly 570 Batch 4 C backfilled keys (666 C scope minus 96 pre-existing)");

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx C keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8932 embedded-literal guard: every executable literal, extension/FQN path, URL,
   * identifier, generic acronym, code id, number, locale tag, unit, and placeholder in a C en-us
   * segment stays byte-identical in all 21 locales. Uses the same boundary-aware {@link
   * #containsAsToken} check as Batch 2/3 so glued corruptions fail, and exempts the prose slash
   * compounds ({@code AND/OR}, {@code Blank/repository}, {@code add/delete}, etc.) that MT
   * translates naturally.
   */
  @Test
  public void batch4DeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch4BackfilledScope8932(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> literals = extractBatch4EmbeddedLiterals(en);
      if (literals.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          offenders.add(tuid + " [" + lang + "] missing");
          continue;
        }
        for (String literal : literals) {
          if (!containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] dropped embedded literal '" + literal + "'");
          }
        }
      }
    }
    assertTrue(
        checkedKeys >= 68,
        "Expected at least 68 backfilled C Developer keys with embedded literals, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx C translations altered embedded literals: " + offenders);
  }

  /** Issue #8932: MessageFormat placeholders in C translations match the en-us source. */
  @Test
  public void batch4DeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch4BackfilledScope8932(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> expected = extractBatch2Placeholders(en);
      if (expected.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          continue;
        }
        List<String> actual = extractBatch2Placeholders(seg);
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        checkedKeys >= 7,
        "Expected at least 7 C Developer keys with MessageFormat placeholders, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx C translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Issue #8932: pinned technical syntax/example literals stay byte-identical in all 21 locales,
   * {@code cms}/{@code Content-Disposition} remain exact en-us copies, the choice pipe-row syntax
   * keeps its three {@code |} separators, and every C {@code href} key keeps the {@code href}
   * literal.
   */
  @Test
  public void batch4DeveloperTranslations_preserveTechnicalSyntax() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : BATCH4_PINNED_SYNTAX_LITERALS.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> byLang = segsByTuid.get(tuid);
      if (byLang == null) {
        offenders.add(tuid + " [missing TU]");
        continue;
      }
      String en = byLang.get("en-us");
      for (String literal : entry.getValue()) {
        if (en == null || !containsAsToken(en, literal)) {
          offenders.add(tuid + " [en-us] source segment no longer carries literal: " + literal);
        }
      }
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          offenders.add(tuid + " [" + lang + "] missing");
          continue;
        }
        for (String literal : entry.getValue()) {
          if (!containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] missing literal " + literal + ": " + seg);
          }
        }
        if ((tuid.equals(PREFIX + "Content-Disposition") || tuid.equals(PREFIX + "cms"))
            && !seg.equals(en)) {
          offenders.add(tuid + " [" + lang + "] expected verbatim en-us copy, got " + seg);
        }
      }
    }
    Map<String, String> choices =
        segsByTuid.get(
            PREFIX
                + "Choices (one per line: label|value|seq, optional description after another |)");
    if (choices != null) {
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = choices.get(lang);
        long pipes = seg == null ? -1 : seg.chars().filter(c -> c == '|').count();
        if (pipes != 3) {
          offenders.add(
              "Choices pipe syntax [" + lang + "] expected 3 '|' separators but found " + pipes);
        }
      }
    }
    int hrefKeys = 0;
    for (String tuid : resolveBatch4BackfilledScope8932(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.get(tuid);
      String en = byLang == null ? null : byLang.get("en-us");
      if (en == null || !containsAsToken(en, "href")) {
        continue;
      }
      hrefKeys++;
      for (String lang : BATCH4_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || !containsAsToken(seg, "href")) {
          offenders.add(tuid + " [" + lang + "] dropped href literal: " + seg);
        }
      }
    }
    assertTrue(
        BATCH4_PINNED_SYNTAX_LITERALS.size() >= 7,
        "Expected at least 7 pinned C syntax keys, got " + BATCH4_PINNED_SYNTAX_LITERALS.size());
    assertTrue(hrefKeys >= 3, "Expected at least 3 C keys with href literal, got " + hrefKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx C translations altered pinned technical syntax: " + offenders);
  }

  /**
   * Issue #8932 pre-existing C-range keys that were already 21-locale complete on origin/main
   * (96 keys: status labels, validation messages, and C-scope strings already translated by
   * earlier feature slices). Excluded from the Batch 4 backfill guards (which cover exactly the
   * 570 missing-all-21 keys this batch translated); the coverage guard still verifies all 666 C
   * keys.
   */
  private static final Set<String> BATCH4_PREEXISTING_COMPLETE_C_KEYS =
      Set.of(
      PREFIX + "CE Controls",
      PREFIX + "CMS locales (RXLOCALE) including base-locale flag and whether an exact RXLOCALEFORMAT profile exists. Open a row for format fields. Create/edit is a later slice.",
      PREFIX + "Calendar",
      PREFIX + "Cancel",
      PREFIX + "Canonical",
      PREFIX + "Case sensitive",
      PREFIX + "Categorized",
      PREFIX + "Category",
      PREFIX + "Check Content Explorer searches offered as new search for this community, then save. An empty set clears explicit defaults. This list does not create searches — use Developer Searches.",
      PREFIX + "Check roles to associate with this community, then save.",
      PREFIX + "Check slots contained by this template, then save (full replace).",
      PREFIX + "Child field sets",
      PREFIX + "Choice set",
      PREFIX + "Choices",
      PREFIX + "Choices (label, value, sequence per line: label|value|seq)",
      PREFIX + "Choose where this display format is available. Usage flags are saved with the format.",
      PREFIX + "Cloning",
      PREFIX + "Cloning field override editor not supported via this API",
      PREFIX + "Column and sort configuration write not supported via this API",
      PREFIX + "Column definitions for this display format. Column create/edit is not exposed yet.",
      PREFIX + "Column label",
      PREFIX + "Columns",
      PREFIX + "Communities",
      PREFIX + "Community GUID not available — cannot load visibility.",
      PREFIX + "Content Explorer action menus (types, handlers, URL parameters). Open a row for parameters and properties. Create/edit is a later slice.",
      PREFIX + "Content Explorer display formats (columns, folder/view/search usage). Open a row for the column catalog. Create/edit is a later slice.",
      PREFIX + "Content Explorer search definitions (not views). Open a row for field criteria. Create/edit is a later slice.",
      PREFIX + "Content Explorer view definitions. Open a row for field criteria. Create/edit is a later slice.",
      PREFIX + "Content Types",
      PREFIX + "Content editor system and user controls (UI-01). Open a row for parameters. User control registration is a later slice.",
      PREFIX + "Content editor system definition",
      PREFIX + "Content type / template associations",
      PREFIX + "Content type GUID",
      PREFIX + "Content type GUID (e.g. 0-2-301)",
      PREFIX + "Content type saved.",
      PREFIX + "Content type workflow association is edited on the content type detail panel",
      PREFIX + "Context",
      PREFIX + "Control",
      PREFIX + "Could not create object ACL.",
      PREFIX + "Could not delete keyword.",
      PREFIX + "Could not load action menu.",
      PREFIX + "Could not load action menus.",
      PREFIX + "Could not load communities.",
      PREFIX + "Could not load community detail.",
      PREFIX + "Could not load community visibility.",
      PREFIX + "Could not load content type detail.",
      PREFIX + "Could not load content types.",
      PREFIX + "Could not load control.",
      PREFIX + "Could not load controls.",
      PREFIX + "Could not load display format.",
      PREFIX + "Could not load display formats.",
      PREFIX + "Could not load extension.",
      PREFIX + "Could not load extensions.",
      PREFIX + "Could not load icon strategy.",
      PREFIX + "Could not load item filter.",
      PREFIX + "Could not load item filters.",
      PREFIX + "Could not load keywords.",
      PREFIX + "Could not load locale.",
      PREFIX + "Could not load locales.",
      PREFIX + "Could not load new-search defaults.",
      PREFIX + "Could not load object ACL.",
      PREFIX + "Could not load pipeline application.",
      PREFIX + "Could not load pipelines.",
      PREFIX + "Could not load relationship type.",
      PREFIX + "Could not load relationship types.",
      PREFIX + "Could not load search indexing. Default is on.",
      PREFIX + "Could not load search.",
      PREFIX + "Could not load searches.",
      PREFIX + "Could not load shared field group.",
      PREFIX + "Could not load shared field groups.",
      PREFIX + "Could not load sites.",
      PREFIX + "Could not load slot detail.",
      PREFIX + "Could not load slots.",
      PREFIX + "Could not load system definition.",
      PREFIX + "Could not load template detail.",
      PREFIX + "Could not load templates.",
      PREFIX + "Could not load view.",
      PREFIX + "Could not load views.",
      PREFIX + "Could not load workflow.",
      PREFIX + "Could not load workflows.",
      PREFIX + "Could not save content type.",
      PREFIX + "Could not save icon strategy.",
      PREFIX + "Could not save keyword.",
      PREFIX + "Could not save new-search defaults.",
      PREFIX + "Could not save new-search defaults; a design lock is required or held by another user.",
      PREFIX + "Could not save object ACL.",
      PREFIX + "Could not save role membership.",
      PREFIX + "Could not save search indexing.",
      PREFIX + "Could not save slot.",
      PREFIX + "Could not save template.",
      PREFIX + "Create ACL",
      PREFIX + "Create a design-time ACL with an owner principal. You can add more entries after it is created.",
      PREFIX + "Create, edit, or delete keyword definitions and their choices.",
      PREFIX + "Creating…",
      PREFIX + "Currency",
      PREFIX + "Custom");

  /** The 570 C keys back-filled by issue #8932 (Batch 4): C scope minus pre-existing keys. */
  private static List<String> resolveBatch4BackfilledScope8932(Set<String> developerTuids) {
    return resolveBatch4Scope8932(developerTuids).stream()
        .filter(tuid -> !BATCH4_PREEXISTING_COMPLETE_C_KEYS.contains(tuid))
        .toList();
  }

  private static List<String> resolveBatch4Scope8932(Set<String> developerTuids) {
    return developerTuids.stream()
        .filter(tuid -> tuid.startsWith(PREFIX))
        .filter(
            tuid -> {
              String name = tuid.substring(PREFIX.length());
              if (name.isEmpty()) {
                return false;
              }
              char first = name.charAt(0);
              return Character.isLetter(first) && Character.toUpperCase(first) == 'C';
            })
        .sorted()
        .toList();
  }

  private static List<String> resolveBatch3Scope8898(Set<String> developerTuids) {
    return developerTuids.stream()
        .filter(tuid -> tuid.startsWith(PREFIX))
        .filter(
            tuid -> {
              String name = tuid.substring(PREFIX.length());
              if (name.isEmpty()) {
                return false;
              }
              char first = name.charAt(0);
              return Character.isLetter(first)
                  && "HIJKL".indexOf(Character.toUpperCase(first)) >= 0;
            })
        .sorted()
        .toList();
  }

  private static List<String> resolveBatch2Scope8897(Set<String> developerTuids) {
    return developerTuids.stream()
        .filter(tuid -> tuid.startsWith(PREFIX))
        .filter(
            tuid -> {
              String name = tuid.substring(PREFIX.length());
              if (name.isEmpty()) {
                return false;
              }
              char first = name.charAt(0);
              return Character.isLetter(first) && "DEFG".indexOf(Character.toUpperCase(first)) >= 0;
            })
        .filter(tuid -> !BATCH2_EXCLUDED_BATCH1_PARTIALS.contains(tuid))
        .sorted()
        .toList();
  }

  /**
   * Boundary-aware literal presence: an occurrence counts only when the characters immediately
   * flanking it are not identifier characters {@code [A-Za-z0-9_$]} (segment edges count as
   * clean). Glued tokens such as {@code sys_markResulteller} or {@code PUT.../systemdef/...}
   * therefore fail even though {@code contains} succeeds, while occurrences flanked by spaces,
   * punctuation, or CJK characters (zh segments often omit spaces around Latin tokens) pass.
   */
  private static boolean containsAsToken(String seg, String literal) {
    int from = 0;
    int idx;
    while ((idx = seg.indexOf(literal, from)) >= 0) {
      boolean beforeOk = idx == 0 || !isTokenFlank(seg.charAt(idx - 1));
      int afterIdx = idx + literal.length();
      boolean afterOk = afterIdx >= seg.length() || !isTokenFlank(seg.charAt(afterIdx));
      if (beforeOk && afterOk) {
        return true;
      }
      from = idx + 1;
    }
    return false;
  }

  private static boolean isTokenFlank(char c) {
    return (c >= 'A' && c <= 'Z')
        || (c >= 'a' && c <= 'z')
        || (c >= '0' && c <= '9')
        || c == '_'
        || c == '$';
  }

  /**
   * Batch 3 (#8898) prose slash-pairs in the H-L range that are ordinary shorthand, not executable
   * literals: {@code input/output} and {@code pre/post} are translated naturally by the pipeline
   * (they are not values a user types or copies), so they are exempt from the #8897 literal-
   * presence guard that would otherwise match them through its path alternative.
   */
  private static final Set<String> BATCH3_PROSE_SLASH_EXEMPTIONS =
      Set.of("input/output", "pre/post");

  private static List<String> extractBatch3EmbeddedLiterals(String text) {
    List<String> out = new ArrayList<>();
    for (String token : extractBatch2EmbeddedLiterals(text)) {
      if (!BATCH3_PROSE_SLASH_EXEMPTIONS.contains(token)) {
        out.add(token);
      }
    }
    return out;
  }

  /**
   * Batch 4 (#8932) embedded-literal pattern: extends the #8897 D-G pattern with generic ALLCAPS
   * acronyms (CC/CMS/CSV/CONTINUE/MENU/API/SQL/RSS/DB/URI), generic hyphenated code ids (UI-01,
   * UPD-02, UPD-03), and standalone numbers (255, 50, 503, 403, 0, 1) that the C slice carries.
   */
  private static final Pattern BATCH4_EMBEDDED_LITERAL =
      Pattern.compile(
          "\\{[0-9]+(?:,[0-9]+)*\\}"
              + "|https?://[^\\s<>\"']+"
              + "|\\bhttp\\(s\\)"
              + "|\\b(?:USER|COMMUNITY|DATE|ISO|FAIL|DISTINCT|GET|POST|PUT|PATCH|DELETE|QUERY|UPDATE|ACL|URL|GUID|XML|REST|HTTP|JSON|SDL|FQN)\\b"
              + "|\\bSE-05\\b"
              + "|\\b[A-Z]{2,}-\\d+\\b"
              + "|(?<![\\w$])ms(?![\\w$])"
              + "|(?<![\\w$])en-us(?![\\w$])"
              + "|(?<![\\w$])(?:[A-Za-z0-9_.$:\\-…]|\\.{2,})+(?:/[A-Za-z0-9_.$\\-{}]+)+(?![\\w$])"
              + "|(?<![\\w])[A-Za-z_][\\w.]*=[A-Za-z0-9_.\\-]+"
              + "|(?<![\\w$])[A-Za-z_$][\\w$]*(?:\\.[A-Za-z_$][\\w$]*)+(?![\\w$])"
              + "|(?<![\\w$])\\d+(?:-\\d+)+(?![\\w$])"
              + "|(?<![\\w$])[A-Za-z][A-Za-z0-9]*_[A-Za-z0-9_]+(?![\\w$])"
              + "|(?<![\\w$])[a-z][a-z0-9]*[A-Z][A-Za-z0-9]*(?![\\w$])"
              + "|(?<![\\w$])[A-Z][a-z0-9]+[A-Z][A-Za-z0-9]*(?![\\w$])"
              + "|\\b[A-Z][A-Z0-9]{1,}\\b"
              + "|(?<![\\w$])\\d+(?![\\w$])");

  /**
   * Batch 4 (#8932) prose slash compounds in the C range that are ordinary shorthand, not
   * executable literals (the #8898 input/output and pre/post precedent), so MT translates them
   * naturally and they are exempt from the embedded-literal presence guard.
   */
  private static final Set<String> BATCH4_PROSE_SLASH_EXEMPTIONS =
      Set.of(
          "AND/OR.",
          "AND/OR",
          "Blank/repository",
          "Packaged/system",
          "add/delete",
          "date/number/currency",
          "name/value",
          "user/standard",
          "variable/operator/value");

  private static List<String> extractBatch4EmbeddedLiterals(String text) {
    List<String> out = new ArrayList<>();
    Matcher matcher = BATCH4_EMBEDDED_LITERAL.matcher(text);
    while (matcher.find()) {
      String token = matcher.group();
      if ("e.g".equals(token) || "i.e".equals(token)) {
        continue;
      }
      if (BATCH4_PROSE_SLASH_EXEMPTIONS.contains(token)) {
        continue;
      }
      out.add(token);
    }
    return out;
  }

  private static List<String> extractBatch2EmbeddedLiterals(String text) {
    List<String> out = new ArrayList<>();
    Matcher matcher = BATCH2_EMBEDDED_LITERAL.matcher(text);
    while (matcher.find()) {
      String token = matcher.group();
      if ("e.g".equals(token) || "i.e".equals(token)) {
        continue;
      }
      out.add(token);
    }
    return out;
  }

  private static List<String> extractBatch2Placeholders(String text) {
    List<String> out = new ArrayList<>();
    Matcher matcher = BATCH2_PLACEHOLDER.matcher(text);
    while (matcher.find()) {
      out.add(matcher.group());
    }
    out.sort(null);
    return out;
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

  /** 21 ship-matrix locales back-filled by issue #8933 (Batch 5 M-Q, parent #1690). */
  private static final List<String> BATCH5_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Plain-prose slash pairs in the M-Q range that are translated naturally instead of being
   * preserved as executable literals: {@code Packaged/system} (packaged or system searches/formats),
   * {@code CMS/resource} (CMS resource files), and {@code loopback/local} (loopback or local URL).
   * Mirrors the #8898 {@link #BATCH3_PROSE_SLASH_EXEMPTIONS} precedent.
   */
  private static final Set<String> BATCH5_PROSE_SLASH_EXEMPTIONS =
      Set.of("Packaged/system", "CMS/resource", "loopback/local", "add/remove");

  /**
   * Issue #8933 (Batch 5, parent #1690): M-Q technical identity segments that stay byte-identical
   * to {@code en-us} in all 21 ship-matrix locales: acronyms/format labels ({@code MIME},
   * {@code NULL}, {@code OpenAPI}, {@code OpenAPI YAML}, {@code PK}), the {@code
   * PSXUserContext/User/Name} path, the {@code mergeMaximumAccess}/{@code
   * mergeMinimumAccess} access constants, placeholder examples ({@code my_pipeline_app}, {@code
   * otherApp/otherResource}, {@code main}, {@code qty > 5}, {@code pipeline-binary-fixture}, {@code
   * pipeline-xsl-result-fixture}), and the product-technical column labels {@code Pipe}/{@code
   * Pipe IR}. Machine translation had rendered {@code main} as the adjective "primary", translated
   * {@code qty} and the fixture paths as prose, and translated {@code Pipe IR} as "infrared pipe".
   */
  private static final Map<String, String> BATCH5_IDENTITY_EN = new LinkedHashMap<>();

  static {
    BATCH5_IDENTITY_EN.put(PREFIX + "MIME", "MIME");
    BATCH5_IDENTITY_EN.put(PREFIX + "NULL", "NULL");
    BATCH5_IDENTITY_EN.put(PREFIX + "OpenAPI", "OpenAPI");
    BATCH5_IDENTITY_EN.put(PREFIX + "OpenAPI YAML", "OpenAPI YAML");
    BATCH5_IDENTITY_EN.put(PREFIX + "PK", "PK");
    BATCH5_IDENTITY_EN.put(PREFIX + "PSXUserContext/User/Name", "PSXUserContext/User/Name");
    BATCH5_IDENTITY_EN.put(PREFIX + "mergeMaximumAccess", "mergeMaximumAccess");
    BATCH5_IDENTITY_EN.put(PREFIX + "mergeMinimumAccess", "mergeMinimumAccess");
    BATCH5_IDENTITY_EN.put(PREFIX + "my_pipeline_app", "my_pipeline_app");
    BATCH5_IDENTITY_EN.put(PREFIX + "otherApp/otherResource", "otherApp/otherResource");
    BATCH5_IDENTITY_EN.put(PREFIX + "main", "main");
    BATCH5_IDENTITY_EN.put(PREFIX + "qty > 5", "qty > 5");
    BATCH5_IDENTITY_EN.put(PREFIX + "pipeline-binary-fixture", "pipeline-binary-fixture");
    BATCH5_IDENTITY_EN.put(PREFIX + "pipeline-xsl-result-fixture", "pipeline-xsl-result-fixture");
    BATCH5_IDENTITY_EN.put(PREFIX + "Pipe", "Pipe");
    BATCH5_IDENTITY_EN.put(PREFIX + "Pipe IR", "Pipe IR");
  }

  /**
   * Issue #8933 (Batch 5, parent #1690): all M-Q Developer keys have non-blank segments in all 21
   * ship-matrix locales.
   */
  @Test
  public void batch5DeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatch5Scope8933(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 437,
        "Expected at least 437 M-Q Developer keys (372 missing-all + 65 already complete), got "
            + scope.size());
    assertEquals(
        372,
        resolveBatch5BackfilledScope8933(segsByTuid.keySet()).size(),
        "Expected exactly 372 Batch 5 M-Q backfilled keys (437 M-Q scope minus 65 pre-existing)");

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH5_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx M-Q keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8933 embedded-literal guard: every executable literal, extension/FQN path, URL,
   * identifier, code literal, generic acronym, and placeholder in an M-Q en-us segment stays
   * byte-identical in all 21 locales (prose slash compounds in {@link
   * #BATCH5_PROSE_SLASH_EXEMPTIONS} are exempted).
   */
  @Test
  public void batch5DeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch5BackfilledScope8933(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> literals = extractBatch5EmbeddedLiterals(en);
      if (literals.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH5_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          offenders.add(tuid + " [" + lang + "] missing");
          continue;
        }
        for (String literal : literals) {
          if (!containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] dropped embedded literal '" + literal + "'");
          }
        }
      }
    }
    assertTrue(
        checkedKeys >= 45,
        "Expected at least 45 backfilled M-Q Developer keys with embedded literals, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx M-Q translations altered embedded literals: " + offenders);
  }

  /** Issue #8933: MessageFormat placeholders in M-Q translations match the en-us source. */
  @Test
  public void batch5DeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatch5BackfilledScope8933(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> expected = extractBatch2Placeholders(en);
      if (expected.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH5_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null) {
          continue;
        }
        List<String> actual = extractBatch2Placeholders(seg);
        if (!expected.equals(actual)) {
          offenders.add(tuid + " [" + lang + "] expected=" + expected + " actual=" + actual);
        }
      }
    }
    assertTrue(
        checkedKeys >= 3,
        "Expected at least 3 M-Q Developer keys with MessageFormat placeholders, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx M-Q translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Issue #8933: M-Q technical identity segments ({@link #BATCH5_IDENTITY_EN}) stay byte-identical
   * to en-us in all 21 ship-matrix locales.
   */
  @Test
  public void batch5DeveloperTranslations_keepTechnicalExamplesVerbatim() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : BATCH5_IDENTITY_EN.entrySet()) {
      Map<String, String> byLang = segsByTuid.get(entry.getKey());
      if (byLang == null) {
        offenders.add(entry.getKey() + " [missing TU]");
        continue;
      }
      for (String lang : BATCH5_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (!entry.getValue().equals(seg)) {
          offenders.add(
              entry.getKey()
                  + " ["
                  + lang
                  + "] expected="
                  + entry.getValue()
                  + " actual="
                  + seg);
        }
      }
    }
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx M-Q technical examples were translated: " + offenders);
  }

  /**
   * Issue #8933 technical-syntax guard beyond {@link #BATCH2_EMBEDDED_LITERAL}: pins product terms
   * and syntax tokens the general extractor does not cover ({@code Native IR}, {@code
   * pipeline-ir-v1}, {@code $db.origin}/{@code $db.parent}, {@code BIN-02}/{@code BLOB}/{@code
   * SQL}, mode literal {@code all}/{@code none}, HTTP header names {@code Authorization}/{@code
   * Cookie}, literal {@code Name: value}, {@code {name}.xml}, the rule-character literals {@code
   * '.'}/{@code '_'}/{@code '-'}, the extension parameter pipe, and the Git remote URL forms {@code
   * https://,}/{@code ssh://,}/{@code file://,}/{@code git@host:path} plus the literal branch
   * {@code main}).
   */
  private static final Map<String, List<String>> BATCH5_TECHNICAL_SYNTAX_LITERALS =
      new LinkedHashMap<>();

  static {
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Origin / schema ($db.origin)", List.of("$db.origin"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Parent table ($db.parent)", List.of("$db.parent"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Mode-uicontext mappings. modeId and contextId must be numeric. Leave empty to keep"
            + " stored mappings.",
        List.of("modeId", "contextId"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Multi-table tanks require table-qualified keys (alias.column) for every table"
            + " written. The planner fans out one plan per table in join order and fails closed"
            + " when a written table has no key.",
        List.of("alias.column"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Multi-table writes fan out one plan per table in join order (DELETE runs in"
            + " reverse). Use all to roll back every table when any plan fails.",
        List.of("DELETE", "all"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "none — each plan auto-commits", List.of("none"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Native IR already exists for this application.", List.of("Native IR"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Native IR imported.", List.of("Native IR"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Paste Native IR JSON to import.", List.of("Native IR"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Promote to Native IR", List.of("Native IR"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Promoting…", List.of("Native IR"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Paste a Native IR (pipeline-ir-v1) JSON document. Import is create-only: duplicate"
            + " application names are rejected.",
        List.of("Native IR", "pipeline-ir-v1"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Pipeline-ir-v1 structure (resources, stage presence, backend tanks, mapper"
            + " mappings, imported result pages). Native IR when present; otherwise a classic"
            + " import preview. Path-safe classic stylesheets are listed for inspect; Admins can"
            + " persist an HTTP backend tank (loopback/local fixture URL) without a graph editor.",
        List.of("Pipeline-ir-v1", "Native IR", "HTTP", "URL"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Optional Git remote. Leave blank to keep the local root path. When set, Build"
            + " clones or fetches on the CMS host (https://, ssh://, file://, or git@host:path)."
            + " Branch defaults to main. The server validates the URL.",
        List.of("https://,", "ssh://,", "file://,", "git@host:path", "main", "URL"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Optional Name: value lines sent with the request. Credential and hop-by-hop"
            + " headers (Authorization, Cookie, …) are rejected.",
        List.of("Name: value", "hop-by-hop", "Authorization", "Cookie"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Optional. Defaults to {name}.xml when blank.", List.of("{name}.xml"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Name is required, must start with a letter, and use only letters, digits, '.', '_'"
            + " or '-'.",
        List.of("'.'", "'_'", "'-'"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "One extension FQN per line. Optional literal parameter after | (e.g."
            + " Java/global/percussion/generic/sys_ToUpperCase | sys_title).",
        List.of("|", "Java/global/percussion/generic/sys_ToUpperCase", "sys_title"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Optional SQL BLOB binding (BIN-02): set table, BLOB column, key column, and key"
            + " param together; the fixture path may then be left blank. Identifiers are"
            + " validated server-side and the key value is bound as a parameter.",
        List.of("BIN-02", "BLOB", "SQL"));
    BATCH5_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Opens the last assembled home in a new tab after Build (Git filesystem, CSV"
            + " filesystem, SQL database, HTTP JSON, Object storage, RSS / Atom, iCalendar,"
            + " Sitemap XML, Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, or"
            + " JSON Schema). Same-origin preview of the build output. Requires Admin.",
        List.of("RSS", "Atom"));
  }

  @Test
  public void batch5DeveloperTranslations_preserveTechnicalSyntax() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : BATCH5_TECHNICAL_SYNTAX_LITERALS.entrySet()) {
      String tuid = entry.getKey();
      Map<String, String> byLang = segsByTuid.get(tuid);
      if (byLang == null) {
        offenders.add(tuid + " [missing TU]");
        continue;
      }
      for (String lang : BATCH5_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        for (String literal : entry.getValue()) {
          if (seg == null || !containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] missing literal " + literal);
          }
        }
      }
    }
    assertTrue(
        BATCH5_TECHNICAL_SYNTAX_LITERALS.size() >= 18,
        "Expected at least 18 M-Q technical syntax keys, got "
            + BATCH5_TECHNICAL_SYNTAX_LITERALS.size());
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx M-Q translations altered technical syntax: " + offenders);
  }

  /**
   * Issue #8933 sense-pin guard: the machine-translated Batch 5 M-Q segments that had
   * wrong-sense renderings (adjective/noun Open, intransitive/noun Move, hook "up" as connect,
   * field-set as field/configuration, Holzhacken/road Path, gift Present, infinitive Notify,
   * verb Name A-Z, adjective None clear, wrong required/searchable, On/Off prepositions,
   * verb Preset, "people" Public, book-publishing eligibility, origin/parent table terms,
   * death-execution Pre/Post exits, verb/infinitive URL hooks, create-only and dotted-path
   * prose, fail-closed senses, literal mode all/none, {name}.xml preservation, Russian
   * same-origin "source code", Arabic SQL BLOB word order, Polish Name person-name, and the
   * bn XML transliteration) are pinned in TMX and the checked-in translate cache.
   * Entries are boundary-checked as full segments (exactCases) or distinctive phrases
   * (phraseCases); cache values are decoded from the same JSON key/escaping as the test
   * parity checker uses.
   */
  @Test
  public void batch5DeveloperTranslations_matchCorrectedSenseAndCache() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    String[][] exactCases = {
      {"Open", "de", "Öffnen Sie das Objekt", "Offen"},
      {"Open", "es", "Abrir el objeto", "Abierto"},
      {"Open table", "de", "Öffnen Sie die Datenbanktabelle", "Offener Tisch"},
      {"Open table", "es", "Abrir la tabla de la base de datos", "mesa abierta"},
      {"Open source", "de", "Öffnen Sie das Quellobjekt", "Open Source"},
      {"Open source", "es", "Abrir el objeto fuente", "Código abierto"},
      {"Open source", "ar", "افتح الكائن المصدر", "مفتوح المصدر"},
      {"Open {0}", "es", "Abre el {0}", "Abierto {0}"},
      {"Open {0}", "it", "Apri il {0}", "Aperto {0}"},
      {"Move", "fr", "Déplacer l'élément", "Se déplacer"},
      {"Move", "it", "Sposta l'oggetto", "Mossa"},
      {"Move", "ja-jp", "アイテムを移動する", "動く"},
      {"Move", "ru", "Переместить элемент", "Двигаться"},
      {"Move hook up", "es", "Mueva el gancho hacia arriba", "Mover conectar"},
      {"Move hook up", "fr", "Déplacez le crochet vers le haut", "Déplacer le branchement"},
      {"Move set up", "fr", "Déplacer l'ensemble de champs vers le haut", "Déplacer la configuration"},
      {"Move set up", "it", "Sposta l'insieme di campi verso l'alto", "Sposta la configurazione"},
      {"Move set down", "es", "Mover el conjunto de campos hacia abajo", "Mover conjunto hacia abajo"},
      {"Move set down", "de", "Verschieben Sie den Feldsatz nach unten", "Absetzen"},
      {"Path", "de", "Dateipfad", "Weg"},
      {"Path", "zh-cn", "文件路径", "小路"},
      {"Present", "de", "Existiert", "Gegenwärtig"},
      {"Present", "ru", "Существует", "Подарок"},
      {"Notify saved.", "de", "Benachrichtigung gespeichert.", "Benachrichtigen gespeichert."},
      {"Notify saved.", "es", "Notificación guardada.", "Notificar guardado."},
      {"Name A to Z", "de", "Sortieren Sie nach Namen von A bis Z", "Nennen Sie A bis Z"},
      {"None (clear catalog)", "de", "Keine (Katalog leeren)", "Keine (klarer Katalog)"},
      {"Mark field required", "ar", "ضع علامة على الحقل إلزاميًا", "حقل العلامة مطلوب"},
      {"Mark field searchable", "fr", "Marquer le champ comme consultable", "Champ de marquage consultable"},
      {"On", "ru", "Включено", "На"},
      {"Off", "ar", "إيقاف", "عن"},
      {"Preset", "es", "Preajuste", "Programar"},
      {"Public", "zh-cn", "公开", "民众"},
      {"Publishing eligibility", "ja-jp", "公開可否", "出版資格"},
      {"Origin / schema ($db.origin)", "zh-cn", "来源 / 模式 ($db.origin)", "起源/模式 ($db.origin)"},
      {"Parent table ($db.parent)", "ar", "جدول الأصل ($db.parent)", "جدول الوالدين ($db.parent)"},
      {"Page tank", "uk", "Резервуар сторінки", "Паж танк"},
      {"Param name", "ar", "اسم المعلمة", "اسم بارام"},
      {"Pre-exits", "ru", "Выходы перед обработкой", "Предварительные выходы"},
      {"Post-execute URL", "ru", "URL-адрес после выполнения", "После казни URL"},
      {"Pick table", "de", "Wählen Sie eine Datenbanktabelle aus", "Tisch auswählen"},
      {"Mime type mode", "ar", "وضع نوع MIME", "وضع نوع Mime"},
      {"Packaged/system searches cannot be field-edited.", "de", "Paket- oder Systemsuchen können nicht bearbeitet werden.", "Packaged/system Suchen können nicht vor Ort bearbeitet werden."},
      {"Native IR imported.", "zh-cn", "已导入 Native IR。", "原生IR进口。"},
      {"Page Data Tank", "it", "Serbatoio dati pagina", "Pagina Serbatoio dati"},
      {"New API key", "de", "Neuer API-Schlüssel", "Neue API-Taste"},
      {"New API key", "es", "Nueva clave API", "Nueva tecla API"},
      {"New API key", "fr", "Nouvelle clé API", "Nouvelle touche API"},
      {"New API key", "it", "Nuova chiave API", "Nuovo tasto API"},
      {"New API key", "pl", "Nowy klucz API", "Nowy klawisz API"},
      {"New API key", "ru", "Новый ключ API", "Новая клавиша API"},
      {"New API key", "tr", "Yeni API anahtarı", "Yeni API tuşu"},
      {"Parent", "pl", "Sekcja nadrzędna", "Roślina mateczna"},
      {"Parent", "zh-cn", "父级", "家长"},
      {"New parent", "pl", "Nowy element nadrzędny", "Nowy rodzic"},
      {"Only if null", "ru", "Только если NULL", "Только если ноль"},
      {"Only if null", "uk", "Тільки якщо NULL", "Тільки якщо нуль"},
      {"Omit when null", "ru", "Пропустить, если значение NULL", "Пропустить, если значение равно нулю"},
      {"Omit when null", "uk", "Пропускати, якщо значення NULL", "Пропускати, коли значення нульове"},
      {"Null sort", "ru", "Сортировка значений NULL", "Сортировка нулевых значений"},
      {"Null sort", "pl", "Sortuj wartości NULL", "Sortuj wartości zerowe"},
      {"Null label", "ru", "Метка NULL", "Нулевая метка"},
      {"Null value", "ru", "Значение NULL", "Нулевое значение"},
      {"Nullable", "ru", "Допускает NULL", "Обнуляемый"},
      {"Nullable", "tr", "NULL değer alabilir", "Geçersiz kılınabilir"},
      {"Move set up", "zh-cn", "上移字段集", "将字段集移至顶部"},
      {"Move set up", "zh-tw", "上移字段集", "將字段集移至頂部"},
      {"Move set down", "zh-cn", "下移字段集", "将字段集移至底部"},
      {"Move set down", "zh-tw", "下移字段集", "將字段集移至底部"},
      {"New view", "zh-cn", "新视图", "新观点"},
      {"New view", "zh-tw", "新視圖", "新觀點"},
      {"New system field", "zh-cn", "新系统字段", "新系统领域"},
      {"New system field", "zh-tw", "新系統字段", "新系統領域"},
    };
    String[][] phraseCases = {
      {"Multi-table tanks require table-qualified keys (alias.column) for every table written. The planner fans out one plan per table in join order and fails closed when a written table has no key.", "de", "verweigert das Schreiben", "schließt nicht"},
      {"Multi-table tanks require table-qualified keys (alias.column) for every table written. The planner fans out one plan per table in join order and fails closed when a written table has no key.", "it", "serbatoi multitabella", "carri armati"},
      {"Multi-table writes fan out one plan per table in join order (DELETE runs in reverse). Use all to roll back every table when any plan fails.", "it", "scritture multi-tabella", "La tabella multipla scrive"},
      {"none — each plan auto-commits", "fr", "chaque plan est validé automatiquement", "'engage automatiquement"},
      {"Marks one field searchable, or clears that flag, with the content type field update. Other fields stay. The type-level search indexing flag stays. The new flag shows only after that save succeeds. Cancel does not write.", "fr", "Les autres champs restent.", "Les autres domaines restent."},
      {"Marks one local field required, or clears that flag, with the content type field update. Other fields stay. The content type label and the description stay. Shared and system fields have no required editor. The new flag shows only after that save succeeds. Cancel does not write.", "fr", "Les autres champs restent.", "Les autres domaines restent."},
      {"Optional dotted JSON path selecting the records node (e.g. $.data.items). Blank keeps the whole-document heuristic.", "de", "Wenn Sie das Feld leer lassen", "Blank behält"},
      {"Optional. Pick the workflows this type may use and the default; they are saved when the type is created. Leave none picked to keep the server default.", "zh-cn", "可选。", "选修的。"},
      {"Pipeline-ir-v1 structure (resources, stage presence, backend tanks, mapper mappings, imported result pages). Native IR when present; otherwise a classic import preview. Path-safe classic stylesheets are listed for inspect; Admins can persist an HTTP backend tank (loopback/local fixture URL) without a graph editor.", "ar", "Native IR عند توفرها", "Native IR عند الحضور"},
      {"Optional Git remote. Leave blank to keep the local root path. When set, Build clones or fetches on the CMS host (https://, ssh://, file://, or git@host:path). Branch defaults to main. The server validates the URL.", "es", "Repositorio remoto Git", "Control remoto Git"},
      {"Opens the last assembled home in a new tab after Build (Git filesystem, CSV filesystem, SQL database, HTTP JSON, Object storage, RSS / Atom, iCalendar, Sitemap XML, Robots.txt, llms.txt, OpenAPI YAML, AsyncAPI YAML, GraphQL SDL, or JSON Schema). Same-origin preview of the build output. Requires Admin.", "ru", "в рамках того же источника", "в том же исходном коде"},
      {"Optional SQL BLOB binding (BIN-02): set table, BLOB column, key column, and key param together; the fixture path may then be left blank. Identifiers are validated server-side and the key value is bound as a parameter.", "ar", "ربط SQL BLOB اختياري", "اختياري SQL BLOB ربط"},
      {"Name is required, must start with a letter, and use only letters, digits, '.', '_' or '-'.", "pl", "Nazwa jest wymagana", "Imię i nazwisko"},
      {"Point this resource at a loopback or bundled local HTTP fixture. Cloud URLs and credentials are rejected. Classic XML Applications are not rewritten.", "bn", "ক্লাসিক XML অ্যাপ্লিকেশনগুলি", "এক্সএমএল"},
    };
    for (String[] c : exactCases) {
      String en = c[0];
      String lang = c[1];
      String tuid = PREFIX + en;
      Map<String, String> tu = segments.get(tuid);
      assertNotNull(tu, "DeveloperUi.tmx missing " + tuid);
      assertEquals(en, tu.get("en-us"), tuid + " en-us source");
      assertEquals(c[2], tu.get(lang), "DeveloperUi.tmx " + lang + " segment for " + en);
      if (!"lou".equals(lang)) {
        String cached = cacheValueFor(cache, translateCacheKey(en, lang));
        assertNotNull(cached, "i18n_translate.json missing cache entry for " + en + " [" + lang + "]");
        assertEquals(c[2], cached, "i18n_translate.json " + lang + " cache entry for " + en);
        if (!c[3].isEmpty()) {
          assertFalse(cached.equals(c[3]), "i18n_translate.json resurrected wrong-sense value for " + en + " [" + lang + "]");
        }
      }
    }
    for (String[] c : phraseCases) {
      String en = c[0];
      String lang = c[1];
      Map<String, String> tu = segments.get(PREFIX + en);
      assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
      String seg = tu.get(lang);
      assertNotNull(seg, "DeveloperUi.tmx missing " + lang + " for " + en);
      assertTrue(seg.contains(c[2]), "DeveloperUi.tmx " + lang + " must carry " + c[2] + " for " + en);
      assertFalse(seg.contains(c[3]), "DeveloperUi.tmx " + lang + " resurrected " + c[3] + " for " + en);
      if (!"lou".equals(lang)) {
        String cached = cacheValueFor(cache, translateCacheKey(en, lang));
        assertNotNull(cached, "i18n_translate.json missing cache entry for " + en + " [" + lang + "]");
        assertTrue(cached.contains(c[2]), "i18n_translate.json " + lang + " must carry " + c[2]);
        assertFalse(cached.contains(c[3]), "i18n_translate.json " + lang + " resurrected " + c[3]);
      }
    }
    assertTrue(exactCases.length >= 40, "Expected at least 40 exact sense cases, got " + exactCases.length);
    assertTrue(phraseCases.length >= 10, "Expected at least 10 phrase sense cases, got " + phraseCases.length);
  }

  /** Decode one string value from the checked-in JSON translate cache by sha256 key. */
  private static String cacheValueFor(String cache, String key) {
    String marker = "\"" + key + "\": \"";
    int idx = cache.indexOf(marker);
    if (idx < 0) {
      return null;
    }
    StringBuilder out = new StringBuilder();
    int i = idx + marker.length();
    while (i < cache.length()) {
      char c = cache.charAt(i);
      if (c == '\\' && i + 1 < cache.length()) {
        char n = cache.charAt(i + 1);
        if (n == '"' || n == '\\' || n == '/') {
          out.append(n);
          i += 2;
        } else if (n == 'n') {
          out.append('\n');
          i += 2;
        } else if (n == 'r') {
          out.append('\r');
          i += 2;
        } else if (n == 't') {
          out.append('\t');
          i += 2;
        } else if (n == 'u' && i + 6 <= cache.length()) {
          out.append((char) Integer.parseInt(cache.substring(i + 2, i + 6), 16));
          i += 6;
        } else {
          out.append(n);
          i += 2;
        }
      } else if (c == '"') {
        break;
      } else {
        out.append(c);
        i++;
      }
    }
    return out.toString();
  }

  /**
   * M-Q Developer keys that were already complete in all 21 ship-matrix locales on
   * {@code origin/main} before issue #8933 (65 keys). Excluded from the Batch 5 backfill
   * guards, which cover exactly the 372 missing-all-21 keys this PR back-filled.
   */
  private static final Set<String> BATCH5_PREEXISTING_COMPLETE_MQ_KEYS =
      Set.of(
          PREFIX + "MIME type",
          PREFIX + "Max results",
          PREFIX + "Measurement",
          PREFIX + "Member",
          PREFIX + "Menu type",
          PREFIX + "Name",
          PREFIX + "New keyword",
          PREFIX + "New-search defaults",
          PREFIX + "New-search defaults cleared.",
          PREFIX + "New-search defaults saved ({0} searches).",
          PREFIX + "New-search defaults saved.",
          PREFIX + "No",
          PREFIX + "No ACL defined for this object.",
          PREFIX + "No ACL entries yet — add a principal below.",
          PREFIX + "No action menus returned.",
          PREFIX + "No communities returned.",
          PREFIX + "No content types returned.",
          PREFIX + "No controls returned.",
          PREFIX + "No display formats returned.",
          PREFIX + "No exact format row stored for this language string.",
          PREFIX + "No extensions returned.",
          PREFIX + "No item filters returned.",
          PREFIX + "No keywords returned.",
          PREFIX + "No locales returned.",
          PREFIX + "No pipeline applications returned.",
          PREFIX + "No relationship types returned.",
          PREFIX + "No searches in the catalog. Create searches under Developer Searches, then return here.",
          PREFIX + "No searches returned.",
          PREFIX + "No security roles are defined in the system.",
          PREFIX + "No shared field groups returned.",
          PREFIX + "No sites returned.",
          PREFIX + "No slots returned.",
          PREFIX + "No system fields returned.",
          PREFIX + "No templates returned.",
          PREFIX + "No views returned.",
          PREFIX + "No visible objects returned for this community.",
          PREFIX + "No workflows returned.",
          PREFIX + "None",
          PREFIX + "Number",
          PREFIX + "Numbering system",
          PREFIX + "Object ACL",
          PREFIX + "Object ACL saved.",
          PREFIX + "Object GUID not available — cannot load ACL.",
          PREFIX + "Object visibility",
          PREFIX + "Occurrence",
          PREFIX + "Operator",
          PREFIX + "Order",
          PREFIX + "Origin",
          PREFIX + "Output format",
          PREFIX + "Owner principal",
          PREFIX + "Page-based",
          PREFIX + "Parameter",
          PREFIX + "Parameters",
          PREFIX + "Parent filter",
          PREFIX + "Per-object ACL entry add/remove remains a separate object editor slice",
          PREFIX + "Permissions",
          PREFIX + "Pipelines",
          PREFIX + "Pos",
          PREFIX + "Principal / name",
          PREFIX + "Principal name",
          PREFIX + "Properties",
          PREFIX + "Property",
          PREFIX + "Protocol",
          PREFIX + "minutes",
          PREFIX + "out-xform"
          );

  private static List<String> resolveBatch5BackfilledScope8933(Set<String> developerTuids) {
    return resolveBatch5Scope8933(developerTuids).stream()
        .filter(tuid -> !BATCH5_PREEXISTING_COMPLETE_MQ_KEYS.contains(tuid))
        .toList();
  }

  private static List<String> resolveBatch5Scope8933(Set<String> developerTuids) {
    return developerTuids.stream()
        .filter(tuid -> tuid.startsWith(PREFIX))
        .filter(
            tuid -> {
              String name = tuid.substring(PREFIX.length());
              if (name.isEmpty()) {
                return false;
              }
              char first = name.charAt(0);
              return Character.isLetter(first)
                  && "MNOPQ".indexOf(Character.toUpperCase(first)) >= 0;
            })
        .sorted()
        .toList();
  }

  private static List<String> extractBatch5EmbeddedLiterals(String text) {
    List<String> out = new ArrayList<>();
    for (String token : extractBatch2EmbeddedLiterals(text)) {
      if (!BATCH5_PROSE_SLASH_EXEMPTIONS.contains(token)) {
        out.add(token);
      }
    }
    return out;
  }

  private static Map<String, Map<String, String>> loadDeveloperSegmentsForBatch2(Document doc) {
    Map<String, Map<String, String>> byTuid = new LinkedHashMap<>();
    NodeList tus = doc.getElementsByTagName("tu");
    for (int i = 0; i < tus.getLength(); i++) {
      Element tu = (Element) tus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!tuid.startsWith(PREFIX)) {
        continue;
      }
      Map<String, String> byLang = byTuid.computeIfAbsent(tuid, k -> new LinkedHashMap<>());
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        String lang = tuv.getAttribute("xml:lang");
        if (lang == null || lang.isBlank()) {
          lang = tuv.getAttribute("lang");
        }
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0 && lang != null && !lang.isBlank()) {
          byLang.put(lang.toLowerCase(java.util.Locale.ROOT), segs.item(0).getTextContent());
        }
      }
    }
    return byTuid;
  }
}
