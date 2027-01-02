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
   * #9947: the {@code Replace rendered location with canonical URL} segments added complete by
   * #9921 (copied from the {@code perc.ui.publish.modern@} bundle) dropped the embedded {@code
   * URL} literal in {@code he} (rendered as the generic website-address wording) and {@code hi}
   * (transliterated), failing {@code batchRsDeveloperTranslations_preserveEmbeddedLiterals}.
   * Both locales now keep the {@code URL} token byte-identical, in the DeveloperUi TU and in its
   * CmsUi publish.modern companion (same en-us source, so the shared translate-cache key is the
   * same), and the checked-in cache agrees so a re-translate cannot resurrect the dropped
   * literal. Mirrors {@link #slotsFrTranslation_matchesTemplateSenseAndCache()}.
   */
  @Test
  public void replaceRenderedLocation_heHiPreserveUrlLiteralAndCache() throws Exception {
    String en = "Replace rendered location with canonical URL";
    Map<String, String> expected = new LinkedHashMap<>();
    expected.put("he", "החלף את המיקום המעובד בכתובת URL קנונית");
    expected.put("hi", "रेंडर किए गए स्थान को कैनोनिकल URL से बदलें");
    Map<String, String> droppedByLang = new LinkedHashMap<>();
    droppedByLang.put("he", "החלף את המיקום המעובד בכתובת אתר קנונית");
    droppedByLang.put("hi", "रेंडर किए गए स्थान को कैनोनिकल यूआरएल से बदलें");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsByTuid(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));

    Path cmsTmx = resolveCmsUiTmx();
    assertNotNull(cmsTmx, "CmsUi.tmx not found");
    Map<String, String> cmsTu = new LinkedHashMap<>();
    NodeList cmsTus = parse(cmsTmx).getElementsByTagName("tu");
    for (int i = 0; i < cmsTus.getLength(); i++) {
      Element element = (Element) cmsTus.item(i);
      if (!("perc.ui.publish.modern@" + en).equals(element.getAttribute("tuid"))) {
        continue;
      }
      NodeList tuvs = element.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        NodeList segs = tuv.getElementsByTagName("seg");
        if (segs.getLength() > 0) {
          cmsTu.put(tuv.getAttribute("xml:lang"), segs.item(0).getTextContent());
        }
      }
    }
    assertEquals(en, cmsTu.get("en-us"), "CmsUi.tmx missing perc.ui.publish.modern@" + en);

    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(),
          tu.get(entry.getKey()),
          "DeveloperUi.tmx " + entry.getKey() + " segment for " + PREFIX + en);
      assertTrue(
          containsAsToken(tu.get(entry.getKey()), "URL"),
          "DeveloperUi.tmx "
              + entry.getKey()
              + " segment dropped URL literal for "
              + PREFIX
              + en);
      assertEquals(
          entry.getValue(),
          cmsTu.get(entry.getKey()),
          "CmsUi.tmx "
              + entry.getKey()
              + " segment for perc.ui.publish.modern@"
              + en);
      assertTrue(
          containsAsToken(cmsTu.get(entry.getKey()), "URL"),
          "CmsUi.tmx "
              + entry.getKey()
              + " segment dropped URL literal for perc.ui.publish.modern@"
              + en);
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      String key = translateCacheKey(en, entry.getKey());
      assertEquals(
          entry.getValue(),
          cached.get(key),
          "i18n_translate.json " + entry.getKey() + " cache entry must keep the URL literal");
      assertFalse(
          droppedByLang.get(entry.getKey()).equals(cached.get(key)),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected dropped-URL segment for en="
              + en);
    }
  }

  /**
   * #9053 (residual of #8943): every Hebrew {@code perc.ui.developer@*} segment that shipped the
   * real-estate/asset stem {@code נכס} for an English attribute {@code propert*} source now ships
   * the attribute stem {@code מאפיין}, matching the sibling stems already in {@code
   * DeveloperUi.tmx} ({@code System properties} = {@code מאפייני מערכת}, {@code Field properties}
   * = {@code מאפייני שדה}, {@code Could not load control property values.} = {@code ... ערכי
   * מאפייני בקרה}). The shared translate cache is keyed by {@code (target, en-us source)} only,
   * so the {@code Properties} and {@code Add property} sources also pin their {@code CmsUi.tmx}
   * companion TUs ({@code perc.ui.widget.properties.dialog@Properties}, {@code
   * perc.ui.architecture.modern@Properties}, {@code perc.ui.design.modern@Add property}) and the
   * cache entries, or a re-translate could resurrect the wrong sense in one file while the
   * others shipped the correction. {@code Property name} was already cache-corrected by #8943;
   * this pin keeps the DeveloperUi TU in agreement with that cache entry.
   */
  @Test
  public void developerPropertyHeTranslations_matchAttributeSenseAndCache() throws Exception {
    Map<String, String> expectedByEn = new LinkedHashMap<>();
    expectedByEn.put("Property name", "שם המאפיין");
    expectedByEn.put("Properties", "מאפיינים");
    expectedByEn.put("Property", "מאפיין");
    expectedByEn.put("Add property", "הוסף מאפיין");
    expectedByEn.put(
        "Assembly and publishing properties", "מאפייני הרכבה והוצאה לאור");
    expectedByEn.put("Control property values", "ערכי מאפייני בקרה");
    expectedByEn.put("Loading control property values...", "טוען ערכי מאפייני בקרה...");
    expectedByEn.put(
        "Fields available to all content types as system fields. Property and control "
            + "write are not exposed yet.",
        "שדות זמינים לכל סוגי התוכן כשדות מערכת. " + "כתיבת מאפיין ושליטה לא נחשפו עדיין.");
    expectedByEn.put(
        "Lock to edit display-control parameter values and the choice catalog for the"
            + " selected field, then save. Save replaces property values. Unchanged catalogs"
            + " are omitted so they are not cleared. Type none clears the catalog. Save does"
            + " not unlock.",
        "נעל כדי לערוך ערכי פרמטרים של בקרת תצוגה ואת קטלוג הבחירה עבור השדה שנבחר, ולאחר מכן"
            + " שמור. שמירה מחליפה ערכי מאפיין. קטלוגים ללא שינוי מושמטים כך שהם אינם נמחקים."
            + " הקלד none מנקה את הקטלוג. שמירה לא נפתחת.");
    Map<String, String> wrongByEn = new LinkedHashMap<>();
    wrongByEn.put("Property name", "שם הנכס");
    wrongByEn.put("Properties", "נכסים");
    wrongByEn.put("Property", "נֶכֶס");
    wrongByEn.put("Add property", "הוסף נכס");
    wrongByEn.put(
        "Assembly and publishing properties", "נכסי הרכבה והוצאה לאור");
    wrongByEn.put("Control property values", "בקרת ערכי נכסים");
    wrongByEn.put("Loading control property values...", "טוען ערכי נכסי בקרה...");
    wrongByEn.put(
        "Fields available to all content types as system fields. Property and control "
            + "write are not exposed yet.",
        "שדות זמינים לכל סוגי התוכן כשדות מערכת. " + "כתיבת נכס ושליטה לא נחשפו עדיין.");
    wrongByEn.put(
        "Lock to edit display-control parameter values and the choice catalog for the"
            + " selected field, then save. Save replaces property values. Unchanged catalogs"
            + " are omitted so they are not cleared. Type none clears the catalog. Save does"
            + " not unlock.",
        "נעל כדי לערוך ערכי פרמטרים של בקרת תצוגה ואת קטלוג הבחירה עבור השדה שנבחר, ולאחר מכן"
            + " שמור. שמירה מחליפה ערכי נכס. קטלוגים ללא שינוי מושמטים כך שהם אינם נמחקים."
            + " הקלד none מנקה את הקטלוג. שמירה לא נפתחת.");

    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    for (Map.Entry<String, String> entry : expectedByEn.entrySet()) {
      Map<String, String> tu = segments.get(PREFIX + entry.getKey());
      assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + entry.getKey());
      assertEquals(entry.getKey(), tu.get("en-us"));
      assertEquals(
          entry.getValue(),
          tu.get("he"),
          "DeveloperUi.tmx he segment for " + PREFIX + entry.getKey());
    }

    // Shared-cache companions in CmsUi.tmx for the same en-us sources.
    Map<String, String> cmsExpectedByTuid =
        Map.of(
            "perc.ui.widget.properties.dialog@Properties", "מאפיינים",
            "perc.ui.architecture.modern@Properties", "מאפיינים",
            "perc.ui.design.modern@Add property", "הוסף מאפיין");
    Path cmsTmx = resolveCmsUiTmx();
    assertNotNull(cmsTmx, "CmsUi.tmx not found");
    Map<String, String> cmsHeByTuid = new LinkedHashMap<>();
    NodeList cmsTus = parse(cmsTmx).getElementsByTagName("tu");
    for (int i = 0; i < cmsTus.getLength(); i++) {
      Element tu = (Element) cmsTus.item(i);
      String tuid = tu.getAttribute("tuid");
      if (!cmsExpectedByTuid.containsKey(tuid)) {
        continue;
      }
      NodeList tuvs = tu.getElementsByTagName("tuv");
      for (int j = 0; j < tuvs.getLength(); j++) {
        Element tuv = (Element) tuvs.item(j);
        if ("he".equals(tuv.getAttribute("xml:lang"))) {
          NodeList segs = tuv.getElementsByTagName("seg");
          if (segs.getLength() > 0) {
            cmsHeByTuid.put(tuid, segs.item(0).getTextContent());
          }
        }
      }
    }
    for (Map.Entry<String, String> entry : cmsExpectedByTuid.entrySet()) {
      assertEquals(
          entry.getValue(),
          cmsHeByTuid.get(entry.getKey()),
          "CmsUi.tmx he segment for " + entry.getKey());
    }

    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    for (Map.Entry<String, String> entry : expectedByEn.entrySet()) {
      String key = translateCacheKey(entry.getKey(), "he");
      assertEquals(
          entry.getValue(),
          cached.get(key),
          "i18n_translate.json he cache entry for en="
              + entry.getKey()
              + " must be the attribute-sense segment");
      assertFalse(
          wrongByEn.get(entry.getKey()).equals(cached.get(key)),
          "i18n_translate.json he cache entry resurrected wrong-sense segment for en="
              + entry.getKey());
    }
  }

  /** Resolve {@code CmsUi.tmx} portably, mirroring {@link #resolveDeveloperUiTmx()}. */
  private static Path resolveCmsUiTmx() throws URISyntaxException {
    URL url = PSDeveloperMessagesTmxParityTest.class.getResource("/i18n/CmsUi.tmx");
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
    expected.put("ar", "قم بتكوين إعدادات ترقيم صفحات النتائج للمورد المحدد: حجم الصفحة، وحدود الصفحات، وأعمدة "
        + "الفرز المرتبة. يعد ترقيم الصفحات أحد اهتمامات مسار الاستعلام - -1 يعني جميع الصفوف أو جميع الص"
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
    expected.put("nb", "Konfigurer innstillinger for resultatpaginering for den valgte ressursen: sidestørrelse, side"
        + "grenser og sorteringskolonner. Paginering er et problem med søkebane — -1 betyr alle r"
        + "ader eller alle sider.");
    expected.put("nl", "Configureer de resultatenpagerinstellingen voor de geselecteerde bron: paginagrootte, pa"
        + "ginalimieten en geordende sorteerkolommen. Paging is een probleem met het zoekpad — -1 b"
        + "etekent alle rijen of alle pagina's.");
    expected.put("pl", "Skonfiguruj ustawienia pagera wyników dla wybranego zasobu: rozmiar strony, limity stron"
        + " i uporządkowane kolumny sortowania. Stronicowanie dotyczy ścieżki zapytania — -1 oznacz"
        + "a wszystkie wiersze lub wszystkie strony.");
    expected.put("sv", "Konfigurera inställningar för resultatpaginering för den valda resursen: sidstorlek, sidgrän"
        + "ser och ordnade sorteringskolumner. Paginering är en fråga om sökväg — -1 betyder all"
        + "a rader eller alla sidor.");
    expected.put("te", "ఎంచుకున్న వనరు కోసం రిజల్ట్-పేజర్ సెట్టింగ్‌లను కాన్ఫిగర్ చేయండి: పేజీ పరిమాణం, పేజీ పరి"
        + "మితులు మరియు ఆర్డర్ చేసిన క్రమబద్ధమైన నిలువు వరుసలు. పేజింగ్ అనేది క్వెరీ-పాత్ ఆందోళన — "
        + "-1 అంటే అన్ని అడ్డు వరుసలు లేదా అన్ని పేజీలు.");
    expected.put("tr", "Seçilen kaynak için sonuç sayfalama ayarlarını yapılandırın: sayfa boyutu, sayfa limi"
        + "tleri ve sıralı sıralama sütunları. Sayfalama bir sorgu yolu sorunudur — -1 tüm satırlar"
        + " veya tüm sayfalar anlamına gelir.");
    expected.put("uk", "Налаштуйте параметри пагінації результатів для вибраного ресурсу: розмір сторінки, обмеже"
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
   * #8932 (Erlang-fix round 5): application file is a software application
   * file, not a job application; fr rendered fichier de candidature in the
   * download/replace/save TUs, while the lock/unlock siblings correctly use
   * fichier d'application. The checked-in translate cache must agree.
   */
  @Test
  public void applicationFileFrTranslation_matchesSoftwareApplicationSenseAndCache() throws Exception {
    Map<String, String> expectedByEn = new LinkedHashMap<>();
    Map<String, String> wrongByEn = new LinkedHashMap<>();
    expectedByEn.put("Could not download application file.", "Impossible de télécharger le fichier d'application.");
    wrongByEn.put("Could not download application file.", "Impossible de télécharger le fichier de candidature.");
    expectedByEn.put("Could not replace application file.", "Impossible de remplacer le fichier d'application.");
    wrongByEn.put("Could not replace application file.", "Impossible de remplacer le fichier de candidature.");
    expectedByEn.put("Could not save application file.", "Impossible d'enregistrer le fichier d'application.");
    wrongByEn.put("Could not save application file.", "Impossible d'enregistrer le fichier de candidature.");
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expectedByEn.entrySet()) {
      String en = entry.getKey();
      Map<String, String> tu = segments.get(PREFIX + en);
      assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
      assertEquals(en, tu.get("en-us"));
      assertEquals(entry.getValue(), tu.get("fr"), "DeveloperUi.tmx fr segment for " + en);
      String key = translateCacheKey(en, "fr");
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json fr cache entry must be the corrected segment: " + entry.getValue());
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongByEn.get(en) + "\""),
          "i18n_translate.json fr cache entry resurrected candidature sense: " + wrongByEn.get(en));
    }
  }

  /**
   * #8932 (Erlang-fix round 5): binary fixture bytes is stored pipeline
   * data (cf. the in-TU de Fixture-Bytes / pt fixture / sv fixturbyte loan
   * senses), not lighting/fixed hardware; fr luminaire, nl armatuurbytes,
   * es/it dispositivo, pl urzadzenia, zh-cn/zh-tw fixed-apparatus, he
   * binary-device, uk fixing-bytes and ar fixed-bytes rendered the hardware
   * sense. Corrected segments use the software-fixture loan sense (zh
   * fixture-path term, as in the fixture-path TUs) and the cache must agree.
   */
  @Test
  public void binaryFixtureBytesTranslation_matchesSoftwareFixtureSenseAndCache() throws Exception {
    String en = "Could not retrieve binary fixture bytes.";
    Map<String, String> expected = new LinkedHashMap<>();
    Map<String, String> wrongSense = new LinkedHashMap<>();
    expected.put("ar", "تعذر استرداد بايتات fixture الثنائية.");
    wrongSense.put("ar", "تعذر استرداد وحدات البايت الثنائية الثابتة.");
    expected.put("es", "No se pudieron recuperar los bytes del fixture binario.");
    wrongSense.put("es", "No se pudieron recuperar los bytes del dispositivo binario.");
    expected.put("fr", "Impossible de récupérer les octets binaires du fixture.");
    wrongSense.put("fr", "Impossible de récupérer les octets binaires du luminaire.");
    expected.put("he", "לא ניתן היה לאחזר בתים של fixture בינארי.");
    wrongSense.put("he", "לא ניתן היה לאחזר בתים של מתקן בינארי.");
    expected.put("it", "Impossibile recuperare i byte del fixture binario.");
    wrongSense.put("it", "Impossibile recuperare i byte del dispositivo binario.");
    expected.put("nl", "Kan binaire fixturebytes niet ophalen.");
    wrongSense.put("nl", "Kan binaire armatuurbytes niet ophalen.");
    expected.put("pl", "Nie można pobrać bajtów binarnego fixture.");
    wrongSense.put("pl", "Nie można pobrać bajtów urządzenia binarnego.");
    expected.put("uk", "Не вдалося отримати байти двійкової фікстури.");
    wrongSense.put("uk", "Не вдалося отримати двійкові фіксувальні байти.");
    expected.put("zh-cn", "无法检索二进制夹具字节。");
    wrongSense.put("zh-cn", "无法检索二进制固定装置字节。");
    expected.put("zh-tw", "無法檢索二進制夾具字節。");
    wrongSense.put("zh-tw", "無法檢索二進制固定裝置字節。");
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
      String key = translateCacheKey(en, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the corrected segment: "
              + entry.getValue());
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense.get(entry.getKey()) + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense segment: "
              + wrongSense.get(entry.getKey()));
    }
  }

  /**
   * #8932 (Erlang-fix round 5, codex [P2]): result-pager is a pagination
   * control (page size/caps/sort columns), not a physical people-pager; es
   * rendered buscapersonas and ar/nb/sv/tr/ru/uk rendered
   * calling/person-search/pager devices. Corrected segments use pagination
   * terminology and the checked-in cache must agree. Complements the
   * pagerHintPageCaps test (page-caps sense) for the same TU.
   */
  @Test
  public void resultPagerTranslation_matchesPaginationSenseAndCache() throws Exception {
    String en = "Configure result-pager settings for the selected resource: page size, page c" +
        "aps, and ordered sort columns. Paging is a query-path concern — -1 means all" +
        " rows or all pages.";
    Map<String, String> expected = new LinkedHashMap<>();
    Map<String, String> wrongSense = new LinkedHashMap<>();
    expected.put("ar", "قم بتكوين إعدادات ترقيم صفحات النتائج للمورد المحدد: حجم الصفحة، وحدود الصفح" +
        "ات، وأعمدة الفرز المرتبة. يعد ترقيم الصفحات أحد اهتمامات مسار الاستعلام - -1" +
        " يعني جميع الصفوف أو جميع الصفحات.");
    wrongSense.put("ar", "قم بتكوين إعدادات جهاز استدعاء النتائج للمورد المحدد: حجم الصفحة، وحدود الصف" +
        "حات، وأعمدة الفرز المرتبة. يعد الترحيل أحد اهتمامات مسار الاستعلام - -1 يعني" +
        " جميع الصفوف أو جميع الصفحات.");
    expected.put("es", "Configure los ajustes del paginador de resultados para el recurso selecciona" +
        "do: tamaño de página, límites de página y columnas de clasificación ordenada" +
        ". La paginación es una cuestión de ruta de consulta: -1 significa todas las " +
        "filas o todas las páginas.");
    wrongSense.put("es", "Configure los ajustes del buscapersonas de resultados para el recurso selecc" +
        "ionado: tamaño de página, límites de página y columnas de clasificación orde" +
        "nada. La paginación es una cuestión de ruta de consulta: -1 significa todas " +
        "las filas o todas las páginas.");
    expected.put("nb", "Konfigurer innstillinger for resultatpaginering for den valgte ressursen: si" +
        "destørrelse, sidegrenser og sorteringskolonner. Paginering er et problem med" +
        " søkebane — -1 betyr alle rader eller alle sider.");
    wrongSense.put("nb", "Konfigurer innstillinger for resultatsøker for den valgte ressursen: sidestø" +
        "rrelse, sidegrenser og sorteringskolonner. Personsøking er et problem med sø" +
        "kebane — -1 betyr alle rader eller alle sider.");
    expected.put("sv", "Konfigurera inställningar för resultatpaginering för den valda resursen: sid" +
        "storlek, sidgränser och ordnade sorteringskolumner. Paginering är en fråga o" +
        "m sökväg — -1 betyder alla rader eller alla sidor.");
    wrongSense.put("sv", "Konfigurera inställningar för resultatsökare för den valda resursen: sidstor" +
        "lek, sidgränser och ordnade sorteringskolumner. Personsökning är en fråga om" +
        " sökväg — -1 betyder alla rader eller alla sidor.");
    expected.put("tr", "Seçilen kaynak için sonuç sayfalama ayarlarını yapılandırın: sayfa boyutu, s" +
        "ayfa limitleri ve sıralı sıralama sütunları. Sayfalama bir sorgu yolu sorunu" +
        "dur — -1 tüm satırlar veya tüm sayfalar anlamına gelir.");
    wrongSense.put("tr", "Seçilen kaynak için sonuç çağrı cihazı ayarlarını yapılandırın: sayfa boyutu" +
        ", sayfa limitleri ve sıralı sıralama sütunları. Sayfalama bir sorgu yolu sor" +
        "unudur — -1 tüm satırlar veya tüm sayfalar anlamına gelir.");
    expected.put("ru", "Настройте параметры пагинации результатов для выбранного ресурса: размер стр" +
        "аницы, ограничения страниц и столбцы упорядоченной сортировки. Разбиение на " +
        "страницы зависит от пути запроса: -1 означает все строки или все страницы.");
    wrongSense.put("ru", "Настройте параметры пейджера результатов для выбранного ресурса: размер стра" +
        "ницы, ограничения страниц и столбцы упорядоченной сортировки. Разбиение на с" +
        "траницы зависит от пути запроса: -1 означает все строки или все страницы.");
    expected.put("uk", "Налаштуйте параметри пагінації результатів для вибраного ресурсу: розмір сто" +
        "рінки, обмеження сторінок та впорядковане сортування стовпців. Розбиття стор" +
        "інок є проблемою шляху запиту — -1 означає всі рядки або всі сторінки.");
    wrongSense.put("uk", "Налаштуйте параметри пейджера результатів для вибраного ресурсу: розмір стор" +
        "інки, обмеження сторінок та впорядковане сортування стовпців. Розбиття сторі" +
        "нок є проблемою шляху запиту — -1 означає всі рядки або всі сторінки.");
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsForBatch2(parse(developerTmx));
    Map<String, String> tu = segments.get(PREFIX + en);
    assertNotNull(tu, "DeveloperUi.tmx missing " + PREFIX + en);
    assertEquals(en, tu.get("en-us"));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    for (Map.Entry<String, String> entry : expected.entrySet()) {
      assertEquals(
          entry.getValue(), tu.get(entry.getKey()), "DeveloperUi.tmx " + entry.getKey() + " segment");
      String key = translateCacheKey(en, entry.getKey());
      assertTrue(
          cache.contains("\"" + key + "\": \"" + entry.getValue() + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry must be the corrected segment: "
              + entry.getValue());
      assertFalse(
          cache.contains("\"" + key + "\": \"" + wrongSense.get(entry.getKey()) + "\""),
          "i18n_translate.json "
              + entry.getKey()
              + " cache entry resurrected wrong-sense segment: "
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
   * Issue #9128 added one further complete C key ({@code Catalog...}), #9409 added two ({@code
   * Custom properties hint} and {@code Could not save display format properties}), #9588 added
   * one ({@code Category validation hint}), and #9921 added two ({@code Canonical distribution}
   * and {@code Choose pages or sections. Any other value is not saved}), so the backfilled scope
   * is 576 and the C scope is 672 (#9947).
   */
  @Test
  public void batch4DeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatch4Scope8932(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 672,
        "Expected at least 672 C Developer keys (576 backfilled + 96 already complete), got "
            + scope.size());
    assertEquals(
        576,
        resolveBatch4BackfilledScope8932(segsByTuid.keySet()).size(),
        "Expected exactly 576 Batch 4 C backfilled keys (672 C scope minus 96 pre-existing;"
            + " 570 from #8932 plus Catalog... added complete by #9128 plus Custom properties"
            + " hint and Could not save display format properties added complete by #9409 plus"
            + " Category validation hint added complete by #9588 plus Canonical distribution"
            + " and Choose pages or sections. Any other value is not saved added complete by"
            + " #9921)");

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
   * 570 missing-all-21 keys this batch translated, plus {@code Catalog...} added complete by
   * #9128 and the later complete additions pinned in {@code
   * batch4DeveloperTranslations_haveAll21ShipLocales}); the coverage guard still verifies all
   * 672 C keys.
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

  /**
   * The C keys back-filled by issue #8932 (Batch 4) plus the later complete additions ({@code
   * Catalog...} #9128, two keys #9409, one key #9588, two keys #9921): C scope minus
   * pre-existing keys (576 keys).
   */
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
        scope.size() >= 439,
        "Expected at least 439 M-Q Developer keys (374 missing-all + 65 already complete), got "
            + scope.size());
    assertEquals(
        379,
        resolveBatch5BackfilledScope8933(segsByTuid.keySet()).size(),
        "Expected exactly 379 Batch 5 M-Q backfilled keys (440 M-Q scope minus 65 pre-existing;"
            + " 372 from #8933 plus Parent category added complete by #9304 plus Max results"
            + " validation added complete by #9359 plus Override system jQuery, Override system"
            + " jQuery UI, and Protocol validation added complete by #9407 plus No custom"
            + " properties added complete by #9409 plus Optional category hint added complete by"
            + " #9588)");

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
      if (!"lou".equals(lang)
          && !(PREFIX + "Stage").equals(tuid)
          && !((PREFIX + "Schema").equals(tuid) && "hi".equals(lang))) {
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

  /** 21 ship-matrix locales back-filled by issue #8934 (Batch 5 R-S, parent #1690). */
  private static final List<String> BATCH_RS_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Plain-prose slash pairs in the R-S range that are translated naturally instead of being
   * preserved as executable literals: {@code date/time}, {@code rename/move}, {@code AND/OR},
   * {@code Enable/Disable}, {@code Start/Stop}, {@code loopback/local}, {@code local/H2}, and
   * {@code decimal/grouping}. Mirrors the #8898/#8933 prose slash exemption precedent.
   */
  private static final Set<String> BATCH_RS_PROSE_SLASH_EXEMPTIONS =
      Set.of(
          "date/time",
          "rename/move",
          "AND/OR",
          "Enable/Disable",
          "Start/Stop",
          "loopback/local",
          "local/H2",
          "decimal/grouping");

  /**
   * Issue #8934 (Batch 5 R-S, parent #1690): R-S technical identity segments that stay
   * byte-identical to {@code en-us} in all 21 ship-matrix locales: the {@code REGULAR} slot-type
   * label, the {@code RSS / Atom} feed-format name, the literal {@code SELECT contentid FROM
   * CONTENTSTATUS WHERE contentid = :id} SQL example, the {@code schemas/item.json} relative path,
   * the {@code rtl} text-direction code label, and the {@code Robots.txt} file name.
   */
  private static final Map<String, String> BATCH_RS_IDENTITY_EN = new LinkedHashMap<>();

  static {
    BATCH_RS_IDENTITY_EN.put(PREFIX + "REGULAR", "REGULAR");
    BATCH_RS_IDENTITY_EN.put(PREFIX + "RSS / Atom", "RSS / Atom");
    BATCH_RS_IDENTITY_EN.put(
        PREFIX + "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id",
        "SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id");
    BATCH_RS_IDENTITY_EN.put(PREFIX + "schemas/item.json", "schemas/item.json");
    BATCH_RS_IDENTITY_EN.put(PREFIX + "rtl", "rtl");
    BATCH_RS_IDENTITY_EN.put(PREFIX + "Robots.txt", "Robots.txt");
  }

  /**
   * Issue #8934 technical-syntax guard beyond {@link #BATCH2_EMBEDDED_LITERAL}: pins product terms
   * and closed-vocabulary literals the general extractor does not cover ({@code href}, {@code
   * System-def}, {@code Pipe IR}/{@code pipe IR}, the sort-column syntax {@code column:asc|desc},
   * the {@code developer.objectSorter.<catalog>} preference key, the pipeline transaction mode
   * literal {@code row}, the dimension/choice default literals {@code single}/{@code none}, the
   * locale direction codes {@code ltr}/{@code rtl}, measurement-system codes {@code us}/{@code
   * uk}/{@code metric}, the first-day-of-week range {@code 1–7}, slot type literals {@code
   * REGULAR}/{@code INLINE}, the cascade parent literal {@code MENU}, the link report file {@code
   * link-report.txt}, {@code SQL}/{@code BLOB}, {@code SMTP}, and {@code H2}).
   */
  private static final Map<String, List<String>> BATCH_RS_TECHNICAL_SYNTAX_LITERALS =
      new LinkedHashMap<>();

  static {
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Redirect href", List.of("href"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Stylesheet href", List.of("href"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "System-def application flow saved.", List.of("System-def"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "System-def stylesheets saved.", List.of("System-def"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Request pages and content editors listed on the classic application catalog. Pipe"
            + " IR structure (stages, tanks, mapper) is shown below when available. Use a data-set"
            + " name as the Test invoke resource when the app has native pipe IR.",
        List.of("Pipe IR", "pipe IR"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Server applications (classic XML Applications). Open a row for detail, data sets,"
            + " pipe IR, OpenAPI, Admin Start/Stop, Admin Enable/Disable, HTTP backend tank"
            + " (loopback/local fixture), nested filter groups, Test invoke, and Problems when"
            + " available. Graph editor remains a later slice.",
        List.of("pipe IR", "OpenAPI", "fixture"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "RSS / Atom uses the root path only (no Git remote). Point at a local RSS or Atom"
            + " fixture directory (feed.xml / atom.xml or _config.yaml rss.file). Save"
            + " sourceKind=rss-atom, then Build Virtual Site, then Preview assembled site. Publish"
            + " Virtual Site copies assembled files to the Site filesystem target. Live feed URLs"
            + " and credentials are never sent on the REST envelope.",
        List.of("fixture"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Robots.txt uses the root path only (no Git remote). Point at a local robots.txt"
            + " fixture directory (robots.txt or _config.yaml robots.file). Save"
            + " sourceKind=robots-txt, then Build Virtual Site, then Preview assembled site."
            + " Publish Virtual Site copies assembled files to the Site filesystem target after a"
            + " local robots.txt Build. Missing build stays unavailable. Live crawl URLs and"
            + " credentials are never sent on the REST envelope.",
        List.of("fixture"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sitemap XML uses the root path only (no Git remote). Point at a local sitemap.xml"
            + " fixture directory (sitemap.xml or _config.yaml sitemap.file). Save"
            + " sourceKind=sitemap-xml, then Build Virtual Site, then Preview assembled site."
            + " Publish Virtual Site copies assembled files to the Site filesystem target after a"
            + " local sitemap.xml Build. Missing build stays unavailable. Live crawl URLs and"
            + " credentials are never sent on the REST envelope.",
        List.of("fixture"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Save ordered document to backend mapping rows on this native resource. Test"
            + " invoke projects HTTP fixture rows through these mappings. An empty row list"
            + " clears the stage.",
        List.of("fixture"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Rename this item filter to a new unique name. Description, rules, parent, and"
            + " legacy authtype are unchanged.",
        List.of("authtype"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sites API returned entries but none had a usable name. Check GET"
            + " /services/sites JSON bind.",
        List.of("JSON bind"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Sort columns (column:asc|desc per line)", List.of("column:asc|desc"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sort order is saved to your CMS user preferences"
            + " (developer.objectSorter.<catalog>) and restored in any browser session.",
        List.of("developer.objectSorter.<catalog>"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "row — commit per plan", List.of("row"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Save sends display name, description, dimension, choice set, and XSL source as"
            + " shown. A blank description is cleared. Blank dimension or choice set uses single /"
            + " none. Leave XSL blank to regenerate the server default stylesheet.",
        List.of("single", "none"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sets the locale text direction with the locale update. Choose ltr or rtl. The new"
            + " direction shows only after that save succeeds. The language string stays. The"
            + " label, description, enabled status, date/time patterns, separators, currency"
            + " fields, and other format fields stay because this update does not send them. A"
            + " blank direction clears the text direction. Cancel does not write.",
        List.of("ltr", "rtl"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sets the locale measurement system (us, uk, or metric) with the locale update. The"
            + " new value shows only after that save succeeds. The language string stays. The"
            + " label, description, enabled status, date/time patterns, separators, currency"
            + " fields, text direction, first day of week, and other format fields stay because"
            + " this update does not send them. A blank measurement system clears the measurement"
            + " system. Values other than us, uk, and metric do not write. Cancel does not write.",
        List.of("us", "uk", "metric"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Sets the locale first day of week (1=Monday through 7=Sunday) with the locale"
            + " update. The new value shows only after that save succeeds. The language string"
            + " stays. The label, description, enabled status, date/time patterns, separators,"
            + " currency fields, text direction, and other format fields stay because this update"
            + " does not send them. A blank first day of week clears the first day of week. Values"
            + " outside 1–7 do not write. Cancel does not write.",
        List.of("1–7"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Slot type must be REGULAR or INLINE.", List.of("REGULAR", "INLINE"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "System action menus are read-only. Child add, remove, reorder, and save are"
            + " available on user cascading MENU parents only.",
        List.of("MENU"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Same lines as link-report.txt under the output directory. Link problems do not"
            + " fail the build (HTTP 200).",
        List.of("link-report.txt", "HTTP", "200"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "SQL BLOB column", List.of("SQL", "BLOB"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "SQL BLOB table", List.of("SQL", "BLOB"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Set all SQL BLOB fields (table, column, key column, key param) or clear them all.",
        List.of("SQL", "BLOB"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "SMTP mail notification settings for application errors.", List.of("SMTP"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "SQL database uses the root path only (no Git remote). JDBC URL, user, and query"
            + " stay in _config.yaml (in-memory H2). Save, then Build Virtual Site, then Publish"
            + " Virtual Site to copy assembled files to the Site filesystem target. Passwords are"
            + " never sent on the REST envelope.",
        List.of("_config.yaml", "H2"));
    BATCH_RS_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Save nested AND/OR selector groups on this native resource. Test invoke honors the"
            + " nested predicate against the local/H2 fixture. Malformed groups and non-local HTTP"
            + " backends are rejected.",
        List.of("fixture", "H2", "HTTP"));
  }

  /**
   * Issue #8934 (Batch 5 R-S, parent #1690): all R-S Developer keys have non-blank segments in all
   * 21 ship-matrix locales; exactly 522 were back-filled and 72 were already complete. Later
   * complete additions (#9407 one key, #9408 seven keys, #9409 one key, #9921 one key) bring the
   * backfilled scope to 532 and the R-S scope to 604 (#9947). #9962 added two more complete R-S
   * keys ({@code Re-validate}, {@code Re-validating…}), bringing the backfilled scope to 534 and
   * the R-S scope to 606.
   */
  @Test
  public void batchRsDeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatchRsScope8934(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 606,
        "Expected at least 606 R-S Developer keys (534 backfilled + 72 already complete), got "
            + scope.size());
    assertEquals(
        534,
        resolveBatchRsBackfilledScope8934(segsByTuid.keySet()).size(),
        "Expected exactly 534 Batch 5 R-S backfilled keys (522 from #8934 plus Stored-as-text"
            + " injection hint added complete by #9407 plus seven extension resource/restore"
            + " keys added complete by #9408 plus Save properties added complete by #9409 plus"
            + " Replace rendered location with canonical URL added complete by #9921 plus"
            + " Re-validate and Re-validating… added complete by #9962)");

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH_RS_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx R-S keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8934 embedded-literal guard: every executable literal, path/FQN, URL, identifier, code
   * literal, generic acronym, and placeholder in an R-S en-us segment stays byte-identical in all
   * 21 locales (prose slash compounds in {@link #BATCH_RS_PROSE_SLASH_EXEMPTIONS} are exempted).
   */
  @Test
  public void batchRsDeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatchRsBackfilledScope8934(segsByTuid.keySet())) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        continue;
      }
      List<String> literals = extractBatchRsEmbeddedLiterals(en);
      if (literals.isEmpty()) {
        continue;
      }
      checkedKeys++;
      for (String lang : BATCH_RS_SHIP_LOCALES) {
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
        checkedKeys >= 43,
        "Expected at least 43 backfilled R-S Developer keys with embedded literals, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx R-S translations altered embedded literals: " + offenders);
  }

  /** Issue #8934: MessageFormat placeholders in R-S translations match the en-us source. */
  @Test
  public void batchRsDeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatchRsBackfilledScope8934(segsByTuid.keySet())) {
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
      for (String lang : BATCH_RS_SHIP_LOCALES) {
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
        checkedKeys >= 6,
        "Expected at least 6 R-S Developer keys with MessageFormat placeholders, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx R-S translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Issue #8934: R-S technical identity segments ({@link #BATCH_RS_IDENTITY_EN}) stay byte-identical
   * to en-us in all 21 ship-matrix locales.
   */
  @Test
  public void batchRsDeveloperTranslations_keepTechnicalExamplesVerbatim() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : BATCH_RS_IDENTITY_EN.entrySet()) {
      Map<String, String> byLang = segsByTuid.get(entry.getKey());
      if (byLang == null) {
        offenders.add(entry.getKey() + " [missing TU]");
        continue;
      }
      for (String lang : BATCH_RS_SHIP_LOCALES) {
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
        offenders.isEmpty(), "DeveloperUi.tmx R-S technical examples were translated: " + offenders);
  }

  /** Issue #8934: closed-vocabulary and technical syntax literals stay verbatim in all 21 locales. */
  @Test
  public void batchRsDeveloperTranslations_preserveTechnicalSyntax() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : BATCH_RS_TECHNICAL_SYNTAX_LITERALS.entrySet()) {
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
      for (String lang : BATCH_RS_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        for (String literal : entry.getValue()) {
          if (seg == null || !containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] missing literal " + literal);
          }
        }
      }
    }
    assertTrue(
        BATCH_RS_TECHNICAL_SYNTAX_LITERALS.size() >= 20,
        "Expected at least 20 R-S technical syntax keys, got "
            + BATCH_RS_TECHNICAL_SYNTAX_LITERALS.size());
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx R-S translations altered technical syntax: " + offenders);
  }

  /**
   * Issue #8934 cache/TMX agreement: every non-{@code lou} ship-matrix segment of the 522
   * back-filled R-S keys has an identical checked-in {@code i18n_translate.json} entry, so a
   * pipeline re-run cannot overwrite the shipped translations. The single exception is {@code
   * perc.ui.developer@Stage}: its English text collides with the shipped CmsUi {@code
   * perc.ui.editor@Stage} (content-staging sense), so the shared cache entry stays aligned with
   * CmsUi while DeveloperUi ships the pipeline-stage term (same shared-cache divergence precedent
   * as #8898/#8932/#8945). The same collision applies to the {@code hi} locale of {@code
   * perc.ui.developer@Schema} (CmsUi {@code perc.ui.publish.modern@Schema}); both are covered by
   * the sense pins below.
   */
  @Test
  public void batchRsDeveloperTranslations_cacheAgreesWithShippedTmx() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);

    List<String> offenders = new ArrayList<>();
    int verified = 0;
    for (String tuid : resolveBatchRsBackfilledScope8934(segsByTuid.keySet())) {
      if ((PREFIX + "Stage").equals(tuid)) {
        continue; // shared-cache divergence documented above
      }
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        offenders.add(tuid + " [missing en-us]");
        continue;
      }
      for (String lang : BATCH_RS_SHIP_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        if ((PREFIX + "Schema").equals(tuid) && "hi".equals(lang)) {
          continue; // shared-cache divergence documented above
        }
        String cachedValue = cacheValueFor(cache, translateCacheKey(en, lang));
        String tmxValue = byLang.get(lang);
        if (cachedValue == null) {
          offenders.add(tuid + " [" + lang + "] missing cache entry");
        } else if (!cachedValue.equals(tmxValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + tmxValue);
        } else {
          verified++;
        }
      }
    }
    assertTrue(
        verified >= 10419,
        "Expected 10419 R-S non-lou cache entries to be verified (521 keys x 20 locales minus"
            + " Schema hi), got "
            + verified);
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with DeveloperUi.tmx R-S back-fill: " + offenders);
  }

  private static final String BATCH_RS_REQUEST_PAGES_EN =
      PREFIX
          + "Request pages and content editors listed on the classic application catalog. Pipe"
          + " IR structure (stages, tanks, mapper) is shown below when available. Use a data-set"
          + " name as the Test invoke resource when the app has native pipe IR.";

  private static final String BATCH_RS_SAVE_ORDERED_EN =
      PREFIX
          + "Save ordered document to backend mapping rows on this native resource. Test invoke"
          + " projects HTTP fixture rows through these mappings. An empty row list clears the"
          + " stage.";

  private static final String BATCH_RS_RSS_ATOM_EN =
      PREFIX
          + "RSS / Atom uses the root path only (no Git remote). Point at a local RSS or Atom"
          + " fixture directory (feed.xml / atom.xml or _config.yaml rss.file). Save"
          + " sourceKind=rss-atom, then Build Virtual Site, then Preview assembled site. Publish"
          + " Virtual Site copies assembled files to the Site filesystem target. Live feed URLs"
          + " and credentials are never sent on the REST envelope.";

  private static final String BATCH_RS_SAVE_NESTED_EN =
      PREFIX
          + "Save nested AND/OR selector groups on this native resource. Test invoke honors the"
          + " nested predicate against the local/H2 fixture. Malformed groups and non-local HTTP"
          + " backends are rejected.";

  private static final String BATCH_RS_SERVER_APPS_EN =
      PREFIX
          + "Server applications (classic XML Applications). Open a row for detail, data sets,"
          + " pipe IR, OpenAPI, Admin Start/Stop, Admin Enable/Disable, HTTP backend tank"
          + " (loopback/local fixture), nested filter groups, Test invoke, and Problems when"
          + " available. Graph editor remains a later slice.";

  private static final String BATCH_RS_SERVER_CONFIG_EN =
      PREFIX
          + "Server configuration files (logging, tidy, navigation, velocity macros). Open a"
          + " row, acquire the design lock, edit, and save the file body (Admin). Create of new"
          + " config types remains a design gap.";

  /**
   * Issue #8934 sense-pin guard: the machine-translated Batch 5 R-S segments that had wrong-sense
   * renderings (money/economy Save, rescue Children/Communities, "Save time pattern" time-saving
   * idiom, "Save value" worth/value, email Subject vs grammatical subject, Right (join side) vs
   * correct, pipeline Stage vs staging/theater stage, tank as military hardware, fixture as
   * lighting/device hardware, software application flow as job application, ordered document as
   * purchased/requested, projects verb as projects noun, and unnamed English PIpe IR/authtype/JSON
   * bind literals) are pinned in TMX and the checked-in translate cache.
   */
  @Test
  public void batchRsDeveloperTranslations_matchCorrectedSenseAndCache() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    String[][] exactCases = {
      {"Saving...", "de", "Speichern...", "Sparen..."},
      {"Saving...", "fr", "Enregistrement...", "Économie..."},
      {"Saving...", "es", "Guardando...", "Ahorro..."},
      {"Saving...", "it", "Salvataggio...", "Risparmio..."},
      {"Saving...", "nl", "Opslaan...", "Besparing..."},
      {"Saving...", "pl", "Zapisywanie...", "Oszczędność..."},
      {"Saving...", "he", "שומר...", "חִסָכוֹן..."},
      {"Saving...", "hi", "सहेजा जा रहा है...", "बचाया..."},
      {"Saving...", "ja-jp", "保存中...", "節約..."},
      {"Saving...", "ar", "جارٍ الحفظ...", "توفير..."},
      {"Saving...", "te", "సేవ్ చేస్తోంది...", "పొదుపు..."},
      {"Saving...", "sv", "Sparar...", "Sparande..."},
      {"Saving...", "tr", "Kaydediliyor...", "Tasarruf..."},
      {"Saving...", "uk", "Збереження...", "Економія..."},
      {"Saving...", "zh-cn", "正在保存...", "节省..."},
      {"Saving...", "zh-tw", "正在儲存...", "節省..."},
      {"Save anyway", "de", "Trotzdem speichern", "Sparen Sie trotzdem"},
      {"Save anyway", "it", "Salva comunque", "Risparmia comunque"},
      {"Save anyway", "nl", "Toch opslaan", "Toch sparen"},
      {"Save anyway", "hi", "फिर भी सहेजें", "फिर भी बचा लो"},
      {"Save value", "de", "Wert speichern", "Wert sparen"},
      {"Save value", "fr", "Enregistrer la valeur", "Enregistrer de la valeur"},
      {"Save value", "it", "Salva valore", "Risparmia valore"},
      {"Save value", "nl", "Waarde opslaan", "Bespaar waarde"},
      {"Save value", "ru", "Сохранить значение", "Сохранить ценность"},
      {"Save value", "uk", "Зберегти значення", "Зберегти цінність"},
      {"Save value", "zh-cn", "保存值", "节省价值"},
      {"Save value", "zh-tw", "儲存值", "節省價值"},
      {"Save time pattern", "de", "Speichern Sie das Zeitmuster", "Sparen Sie Zeitmuster"},
      {"Save time pattern", "es", "Guardar el patrón de tiempo", "Ahorrar patrón de tiempo"},
      {"Save time pattern", "fr", "Enregistrez le modèle de temps", "Modèle de gain de temps"},
      {"Save time pattern", "it", "Salva lo schema temporale", "Risparmia tempo"},
      {"Save time pattern", "nl", "Bewaar het tijdpatroon", "Bespaar tijdpatroon"},
      {"Save time pattern", "pl", "Zapisz wzór czasu", "Wzór oszczędzania czasu"},
      {"Save time pattern", "pt", "Salve o padrão de tempo", "Padrão de economia de tempo"},
      {"Save time pattern", "ru", "Сохраните шаблон времени", "Схема экономии времени"},
      {"Save time pattern", "sv", "Spara tidsmönstret", "Spara tid mönster"},
      {"Save time pattern", "uk", "Збережіть шаблон часу", "Збережіть час шаблон"},
      {"Save time pattern", "he", "שמור את דפוס הזמן", "דפוס חיסכון בזמן"},
      {"Save time pattern", "hi", "समय पैटर्न सहेजें", "समय की बचत पैटर्न"},
      {"Save time pattern", "ja-jp", "時間パターンを保存する", "保存時間パターン"},
      {"Save time pattern", "ar", "حفظ نمط الوقت", "توفير نمط الوقت"},
      {"Save time pattern", "zh-cn", "保存时间模式", "节省时间模式"},
      {"Save time pattern", "te", "సమయ నమూనాను సేవ్ చేయండి", "సమయ నమూనాను ఆదా చేయండి"},
      {"Save time pattern", "tr", "Zaman modelini kaydet", "Zamandan tasarruf etme modeli"},
      {"Save children", "de", "Untermenüs speichern", "Rette Kinder"},
      {"Save children", "es", "Guardar submenús", "salvar a los niños"},
      {"Save children", "fr", "Enregistrer les sous-menus", "Sauver les enfants"},
      {"Save children", "ja-jp", "サブメニューの保存", "子どもたちを救う"},
      {"Save children", "ru", "Сохранить подменю", "Спасите детей"},
      {"Save children", "he", "שמור תפריטי משנה", "הצילו ילדים"},
      {"Save children", "ar", "حفظ القوائم الفرعية", "إنقاذ الأطفال"},
      {"Save children", "tr", "Alt menüleri kaydet", "Çocukları kurtar"},
      {"Saving children...", "fr", "Enregistrement des sous-menus...", "Sauver les enfants..."},
      {"Save communities", "de", "Ausgewählte Communities speichern", "Rette Gemeinschaften"},
      {"Save communities", "fr", "Enregistrer les communautés sélectionnées", "Sauver les communautés"},
      {"Save communities", "es", "Guardar comunidades seleccionadas", "Salvar comunidades"},
      {"Save communities", "ru", "Сохранить выбранные сообщества", "Спасение сообществ"},
      {"Save communities", "zh-cn", "保存选定的社区", "拯救社区"},
      {"Save communities", "tr", "Seçili toplulukları kaydet", "Toplulukları kurtar"},
      {"Save lifecycle hooks", "he", "שמור ווים למחזור חיים", "ווים למחזור חיים"},
      {"Save lifecycle hooks", "tr", "Yaşam döngüsü kancalarını kaydet", "tasarruf"},
      {"Repeated aging transition saved.", "fr", "Transition de vieillissement répétée enregistrée.", "évitée"},
      {"Save HTTP tank", "pl", "Zapisz zbiornik HTTP", "Oszczędź HTTP czołgu"},
      {"Save HTTP tank", "it", "Salva serbatoio HTTP", "Risparmia HTTP serbatoio"},
      {"Save HTTP tank", "ja-jp", "HTTP タンクを保存する", "節約"},
      {"Save HTTP tank", "zh-cn", "保存HTTP储罐", "节省HTTP坦克"},
      {"Save HTTP tank", "zh-tw", "保存HTTP儲罐", "節省HTTP坦克"},
      {"Save HTTP tank", "he", "שמור מיכל HTTP", "טנק"},
      {"Save SQL backend tank", "pt", "Salvar tanque de back-end SQL", "Economize"},
      {"Save SQL backend tank", "es", "Guardar tanque backend SQL", "Guardar SQL tanque backend"},
      {"Save SQL backend tank", "fr", "Enregistrer le réservoir backend SQL", "Enregistrer SQL le réservoir backend"},
      {"Save SQL backend tank", "it", "Salva serbatoio back-end SQL", "Salva SQL serbatoio back-end"},
      {"Save Page Data Tank", "ru", "Сохранить резервуар данных страницы", "Резервуар данных страницы сохранения"},
      {"SQL backend tank saved.", "he", "SQL המיכל האחורי נשמר.", "טנק"},
      {"Save file", "hi", "फाइल सहेजें", "सुरक्षित करें"},
      {"Subject", "es", "Asunto", "Sujeto"},
      {"Subject", "de", "Betreff", "Thema"},
      {"Subject", "it", "Oggetto", "Soggetto"},
      {"Right (alias.column)", "hi", "दाएँ (alias.column)", "सही (alias.column)"},
      {"Right (alias.column)", "ar", "اليمين (alias.column)", "حق (alias.column)"},
      {"Right (alias.column)", "he", "ימין (alias.column)", "מימין (alias.column)"},
      {"Stage", "de", "Stufe", "Bereitstellen"},
      {"Stage", "fr", "Étape", "Staging"},
      {"Stage", "es", "Etapa", "Staging"},
      {"Stage", "it", "Fase", "Palcoscenico"},
      {"Stage", "nb", "Trinn", "Scene"},
      {"Stage", "sv", "Stadie", "Etapp"},
      {"Stage", "hi", "चरण", "स्टेजिंग में रखें"},
      {"Stage", "zh-cn", "阶段", "暂存"},
      {"Stage", "zh-tw", "階段", "暫存"},
      {"Stage", "tr", "Aşama", "Sahne"},
      {"Stages present", "de", "Vorhandene Stufen", "Vorhandene Phasen"},
      {"Stages present", "he", "שלבים קיימים", "נוכחים שלבים"},
      {"Stages present", "it", "Fasi presenti", "Tappe presenti"},
      {"Stages present", "zh-cn", "存在的阶段", "存在的段阶"},
      {"String", "ar", "سلسلة نصية", "خيط"},
      {"String", "he", "מחרוזת", "חוּט"},
      {"String", "hi", "स्ट्रिंग", "डोरी"},
      {"String", "it", "Stringa", "Corda"},
      {"String", "ja-jp", "文字列", "弦"},
      {"String", "nl", "Tekenreeks", "Snaar"},
      {"String", "pl", "Ciąg znaków", "Smyczkowy"},
      {"String", "pt", "Cadeia de caracteres", "Corda"},
      {"String", "ru", "Строка", "Нить"},
      {"String", "tr", "Dize", "Sicim"},
      {"String", "zh-cn", "字符串", "细绳"},
      {"String", "zh-tw", "字串", "細繩"},
      {"Schema", "hi", "स्कीमा", "योजना"},
      {"Request extension", "de", "Anfrageerweiterung", "Verlängerung beantragen"},
      {"Request extension", "es", "Extensión de solicitud", "Solicitar extensión"},
      {"Request extension", "fr", "Extension de la requête", "Demander une prolongation"},
      {"Request extension", "it", "Estensione della richiesta", "Richiedi proroga"},
      {"Request extension", "ja-jp", "リクエスト拡張子", "延長リクエスト"},
      {"Request extension", "nb", "Forespørselsutvidelse", "Be om utvidelse"},
      {"Request extension", "nl", "Verzoekextensie", "Verlenging aanvragen"},
      {"Request extension", "pl", "Rozszerzenie żądania", "Poproś o przedłużenie"},
      {"Request extension", "pt", "Extensão da solicitação", "Solicitar extensão"},
      {"Request extension", "ru", "Расширение запроса", "Запросить продление"},
      {"Request extension", "sv", "Förfrågningstillägg", "Begär förlängning"},
      {"Request extension", "te", "అభ్యర్థన పొడిగింపు", "పొడిగింపును అభ్యర్థించండి"},
      {"Request extension", "tr", "İstek uzantısı", "Uzatma iste"},
      {"Request extension", "uk", "Розширення запиту", "Запит на продовження"},
      {"Request extension", "ar", "امتداد الطلب", "طلب التمديد"},
      {"Request extension", "he", "סיומת הבקשה", "בקש הארכה"},
      {"Request extension", "hi", "अनुरोध एक्सटेंशन", "विस्तार का अनुरोध करें"},
      {"Request extension", "bn", "রিকোয়েস্ট এক্সটেনশন", "এক্সটেনশনের অনুরোধ করুন"},
      {"Request extension", "zh-cn", "请求扩展名", "请求延期"},
      {"Request extension", "zh-tw", "請求副檔名", "請求延期"},
      {"Slots and content types", "fr", "Emplacements et types de contenu", "Machines à sous et types de contenu"},
      {"Slots and content types", "nb", "Spor og innholdstyper", "Spilleautomater og innholdstyper"},
      {"Slots and content types", "pl", "Sloty i typy zawartości", "Automaty i typy zawartości"},
      {"Slots and content types", "es", "Ranuras y tipos de contenido", "Máquinas tragamonedas"},
      {"Slots and content types", "zh-cn", "插槽和内容类型", "老虎机和内容类型"},
      {"Slot design session", "fr", "Session de conception des emplacements", "machines à sous"},
      {"Slot design session", "nb", "Spordesign-økt", "Spilleautomatdesignøkt"},
      {"Slot design session", "pl", "Sesja projektowania slotów", "automatów"},
      {"Slot design session", "es", "Sesión de diseño de ranuras", "tragamonedas"},
      {"Slot design session", "zh-cn", "插槽设计会话", "老虎机设计会议"},
      {"Slot design session", "zh-tw", "插槽設計會議", "老虎機設計會議"},
      {"Slot editor sections", "fr", "Sections de l'éditeur d'emplacements", "machines à sous"},
      {"Slot editor sections", "nb", "Sporredigeringsseksjoner", "Spilleautomatdesignøkt"},
      {"Slot editor sections", "pl", "Sekcje edytora slotów", "automatów"},
      {"Slot editor sections", "es", "Secciones del editor de ranuras", "tragamonedas"},
      {"Slot editor sections", "zh-cn", "插槽编辑器部分", "老虎机编辑器部分"},
      {"Save pager", "ar", "حفظ ترقيم الصفحات", "حفظ النداء"},
      {"Save pager", "bn", "পেজিং সংরক্ষণ করুন", "পেজার সংরক্ষণ করুন"},
      {"Save pager", "de", "Seitennummerierung speichern", "Pager speichern"},
      {"Save pager", "es", "Guardar paginación", "guardar buscapersonas"},
      {"Save pager", "fr", "Enregistrer la pagination", "Enregistrer le téléavertisseur"},
      {"Save pager", "he", "שמור עימוד", "שמור את הביפר"},
      {"Save pager", "hi", "पेजिंग सहेजें", "पेजर सहेजें"},
      {"Save pager", "it", "Salva impaginazione", "Salva cercapersone"},
      {"Save pager", "ja-jp", "ページングを保存", "ポケベルの保存"},
      {"Save pager", "nb", "Lagre paginering", "Lagre personsøker"},
      {"Save pager", "nl", "Paginering opslaan", "Bewaar pager"},
      {"Save pager", "pl", "Zapisz stronicowanie", "Zapisz pager"},
      {"Save pager", "pt", "Salvar paginação", "Salvar pager"},
      {"Save pager", "ru", "Сохранить пагинацию", "Сохранить пейджер"},
      {"Save pager", "sv", "Spara paginering", "Spara personsökare"},
      {"Save pager", "te", "పేజింగ్ను సేవ్ చేయండి", "పేజర్ని సేవ్ చేయండి"},
      {"Save pager", "tr", "Sayfalamayı kaydet", "Çağrı cihazını kaydet"},
      {"Save pager", "uk", "Зберегти пагінацію", "Зберегти пейджер"},
      {"Save pager", "zh-cn", "保存分页", "保存寻呼机"},
      {"Save pager", "zh-tw", "儲存分頁", "保存尋呼機"},
      {"Results paging", "ar", "ترقيم صفحات النتائج", "ترحيل النتائج"},
      {"Results paging", "de", "Ergebnis-Paginierung", "Ergebnisseite"},
      {"Results paging", "he", "עימוד תוצאות", "דף תוצאות"},
      {"Results paging", "nb", "Resultatpaginering", "Resultatsøking"},
      {"Results paging", "nl", "Resultatenpaginering", "Paginaresultaten"},
      {"Results paging", "sv", "Resultatpaginering", "Resultatsökning"},
      {"Results paging", "uk", "Пагінація результатів", "Розгортка результатів"},
      {"Results paging saved.", "ar", "تم حفظ ترقيم صفحات النتائج.", "تم حفظ ترحيل النتائج."},
      {"Results paging saved.", "de", "Ergebnis-Paginierung gespeichert.", "Ergebnisseite gespeichert."},
      {"Results paging saved.", "nb", "Resultatpaginering er lagret.", "Resultatsiden er lagret."},
      {"SQL BLOB table", "ar", "جدول SQL BLOB", "SQL BLOB طاولة"},
      {"SQL BLOB table", "es", "Tabla SQL BLOB", "SQL BLOB mesa"},
      {"SQL BLOB table", "fr", "Table SQL BLOB", "Tableau SQL BLOB"},
      {"SQL BLOB table", "pt", "Tabela SQL BLOB", "SQL BLOB mesa"},
      {"SQL BLOB table", "uk", "Таблиця SQL BLOB", "SQL BLOB стіл"},
      {"Remove table", "de", "Tabelle entfernen", "Tisch entfernen"},
      {"Remove table", "fr", "Supprimer la table", "Supprimer le tableau"},
      {"Remove table", "nb", "Fjern tabellen", "Fjern bordet"},
      {"Remove table", "nl", "Tabel verwijderen", "Tafel verwijderen"},
      {"Remove table", "sv", "Ta bort tabellen", "Ta bort bordet"},
      {"Store format profile", "ar", "تخزين ملف تعريف التنسيق", "ملف تعريف تنسيق المتجر"},
      {"Store format profile", "bn", "ফরম্যাট প্রোফাইল সংরক্ষণ করুন", "স্টোর ফরম্যাট প্রোফাইল"},
      {"Store format profile", "es", "Almacenar perfil de formato", "Perfil de formato de tienda"},
      {"Store format profile", "fr", "Stocker le profil de format", "Profil de format de magasin"},
      {"Store format profile", "he", "אחסן פרופיל פורמט", "פרופיל פורמט חנות"},
      {"Store format profile", "hi", "प्रारूप प्रोफ़ाइल संग्रह करें", "स्टोर प्रारूप प्रोफ़ाइल"},
      {"Store format profile", "it", "Archivia profilo di formato", "Profilo del formato del negozio"},
      {"Store format profile", "ja-jp", "フォーマットプロファイルを保存", "ストアフォーマットプロファイル"},
      {"Store format profile", "pl", "Zapisz profil formatu", "Profil formatu sklepu"},
      {"Store format profile", "pt", "Armazenar perfil de formato", "Perfil de formato de loja"},
      {"Store format profile", "ru", "Сохранить профиль формата", "Профиль формата магазина"},
      {"Store format profile", "te", "ఫార్మాట్ ప్రొఫైల్ను నిల్వ చేయండి", "స్టోర్ ఫార్మాట్ ప్రొఫైల్"},
      {"Store format profile", "tr", "Biçim profilini sakla", "Mağaza biçimi profili"},
      {"Store format profile", "uk", "Зберегти профіль формату", "Профіль формату магазину"},
      {"SQL type", "ar", "نوع SQL", "SQL النوع"},
      {"SQL type", "de", "SQL-Typ", "SQL Typ"},
      {"SQL type", "es", "Tipo SQL", "SQL tipo"},
      {"SQL type", "fr", "Type SQL", "Tapez SQL"},
      {"SQL type", "pl", "Typ SQL", "Wpisz SQL"},
      {"SQL type", "pt", "Tipo SQL", "SQL tipo"},
      {"SQL type", "ru", "Тип SQL", "SQL тип"},
      {"SQL type", "tr", "SQL türü", "SQL yazın"},
      {"Return type", "es", "Tipo de retorno", "Tipo de devolución"},
      {"Return type", "pl", "Typ zwracany", "Typ zwrotu"},
      {"Reset order", "ar", "إعادة تعيين الترتيب", "إعادة ضبط الطلب"},
      {"Reset order", "bn", "ক্রম রিসেট করুন", "অর্ডার রিসেট করুন"},
      {"Reset order", "fr", "Réinitialiser l'ordre", "Réinitialiser la commande"},
      {"Reset order", "hi", "क्रम रीसेट करें", "आदेश रीसेट करें"},
      {"Reset order", "nl", "Volgorde opnieuw instellen", "Bestelling opnieuw instellen"},
      {"Reset order", "pl", "Zresetuj kolejność", "Zresetuj zamówienie"},
      {"Reset order", "pt", "Redefinir ordem", "Redefinir pedido"},
      {"Reset order", "ru", "Сбросить порядок", "Сбросить заказ"},
      {"Reset order", "te", "క్రమాన్ని రీసెట్ చేయండి", "ఆర్డర్ని రీసెట్ చేయండి"},
      {"Reset order", "tr", "Sırayı sıfırla", "Siparişi sıfırla"},
      {"Reset order", "uk", "Скинути порядок", "Скинути замовлення"},
      {"Reset order", "zh-cn", "重置顺序", "重置订单"},
      {"Reset order", "zh-tw", "重設順序", "重置訂單"},
      {"Request root", "ar", "جذر الطلب", "طلب الجذر"},
      {"Request root", "bn", "অনুরোধের রুট", "রুট অনুরোধ করুন"},
      {"Request root", "de", "Anfrage-Root", "Root anfordern"},
      {"Request root", "es", "Raíz de la solicitud", "Solicitar raíz"},
      {"Request root", "fr", "Racine de la requête", "Demander la racine"},
      {"Request root", "he", "שורש הבקשה", "בקש שורש"},
      {"Request root", "hi", "अनुरोध का रूट", "रूट का अनुरोध करें"},
      {"Request root", "it", "Root della richiesta", "Richiedi root"},
      {"Request root", "nb", "Forespørselsrot", "Be om root"},
      {"Request root", "nl", "Verzoek-root", "Root aanvragen"},
      {"Request root", "pl", "Korzeń żądania", "Poproś o root"},
      {"Request root", "pt", "Raiz da solicitação", "Solicitar raiz"},
      {"Request root", "ru", "Корень запроса", "Запрос root"},
      {"Request root", "sv", "Förfrågans rot", "Begär root"},
      {"Request root", "te", "అభ్యర్థన రూట్", "రూట్ని అభ్యర్థించండి"},
      {"Request root", "tr", "İstek kökü", "Kök iste"},
      {"Request root", "uk", "Корінь запиту", "Запит root"},
      {"Request param", "ar", "معلمة الطلب", "طلب المعلمة"},
      {"Request param", "bn", "অনুরোধ প্যারামিটার", "অনুরোধ পরম"},
      {"Request param", "de", "Anfrageparameter", "Parameter anfordern"},
      {"Request param", "es", "Parámetro de solicitud", "Solicitar parámetro"},
      {"Request param", "fr", "Paramètre de requête", "Paramètre de demande"},
      {"Request param", "he", "פרמטר בקשה", "בקש פראם"},
      {"Request param", "hi", "अनुरोध पैराम", "अनुरोध परम"},
      {"Request param", "it", "Parametro della richiesta", "Richiedi param"},
      {"Request param", "nb", "Forespørselsparameter", "Be om param"},
      {"Request param", "nl", "Verzoekparameter", "Vraag param"},
      {"Request param", "pl", "Parametr żądania", "Zapytanie o param"},
      {"Request param", "ru", "Параметр запроса", "Запросить параметр"},
      {"Request param", "sv", "Förfrågningsparameter", "Begär param"},
      {"Request param", "te", "అభ్యర్థన పారామితి", "అభ్యర్థన పారామ్"},
      {"Request param", "tr", "İstek parametresi", "Param isteği"},
      {"Request headers", "ar", "رؤوس الطلب", "طلب رؤوس"},
      {"Request headers", "bn", "অনুরোধের হেডার", "শিরোনাম অনুরোধ করুন"},
      {"Request headers", "de", "Anfrage-Header", "Header anfordern"},
      {"Request headers", "es", "Encabezados de solicitud", "Solicitar encabezados"},
      {"Request headers", "he", "כותרות הבקשה", "כותרות בקשה"},
      {"Request headers", "hi", "अनुरोध हेडर", "हेडर का अनुरोध करें"},
      {"Request headers", "it", "Intestazioni della richiesta", "Richiedi intestazioni"},
      {"Request headers", "nl", "Verzoekheaders", "Vraag headers aan"},
      {"Request headers", "pl", "Nagłówki żądania", "Nagłówki żądań"},
      {"Request headers", "pt", "Cabeçalhos da solicitação", "Solicitar cabeçalhos"},
      {"Request headers", "ru", "Заголовки запроса", "Заголовки запросов"},
      {"Request headers", "sv", "Förfrågningshuvuden", "Begär rubriker"},
      {"Request headers", "tr", "İstek başlıkları", "Başlıkları iste"},
      {"Request headers", "uk", "Заголовки запиту", "Заголовки запитів"},
      {"Request JSON", "it", "JSON della richiesta", "Richiedi JSON"},
      {"Request JSON", "sv", "Förfrågan JSON", "Begär JSON"},
      {"Request tracing", "ar", "تتبع الطلب", "طلب التتبع"},
      {"Request tracing", "bn", "অনুরোধ ট্রেসিং", "ট্রেসিং অনুরোধ"},
      {"Request tracing", "de", "Anfrageverfolgung", "Fordern Sie eine Rückverfolgung an"},
      {"Request tracing", "es", "Rastreo de solicitudes", "Solicitar rastreo"},
      {"Request tracing", "fr", "Traçage des requêtes", "Demander un traçage"},
      {"Request tracing", "he", "מעקב בקשות", "בקש איתור"},
      {"Request tracing", "hi", "अनुरोध ट्रेसिंग", "अनुरेखण का अनुरोध करें"},
      {"Request tracing", "it", "Tracciamento della richiesta", "Richiedi il tracciamento"},
      {"Request tracing", "nb", "Forespørselssporing", "Be om sporing"},
      {"Request tracing", "nl", "Verzoektracering", "Tracering aanvragen"},
      {"Request tracing", "pl", "Śledzenie żądań", "Poproś o śledzenie"},
      {"Request tracing", "pt", "Rastreamento de solicitações", "Solicitar rastreamento"},
      {"Request tracing", "ru", "Отслеживание запросов", "Запросить отслеживание"},
      {"Request tracing", "sv", "Förfrågningsspårning", "Begär spårning"},
      {"Request tracing", "te", "అభ్యర్థన ట్రేసింగ్", "ట్రేసింగ్ను అభ్యర్థించండి"},
      {"Request tracing", "tr", "İstek izleme", "İzleme isteği"},
      {"Show clear field for binary", "ar", "إظهار حقل مسح للبيانات الثنائية", "إظهار حقل واضح للثنائي"},
      {"Show clear field for binary", "bn", "বাইনারির জন্য মুছে ফেলার ক্ষেত্র দেখান", "বাইনারি জন্য পরিষ্কার ক্ষেত্র দেখান"},
      {"Show clear field for binary", "de", "Feld zum Leeren für Binärdateien anzeigen", "Leeres Feld für Binärdatei anzeigen"},
      {"Show clear field for binary", "es", "Mostrar campo para borrar binario", "Mostrar campo claro para binario"},
      {"Show clear field for binary", "fr", "Afficher le champ d'effacement pour le binaire", "Afficher le champ vide pour le binaire"},
      {"Show clear field for binary", "he", "הצג שדה לניקוי עבור בינארי", "הצג שדה נקי עבור בינארי"},
      {"Show clear field for binary", "hi", "बाइनरी के लिए साफ़ करने का फ़ील्ड दिखाएँ", "बाइनरी के लिए स्पष्ट फ़ील्ड दिखाएँ"},
      {"Show clear field for binary", "it", "Mostra campo di cancellazione per binario", "Mostra campo vuoto per binario"},
      {"Show clear field for binary", "nb", "Vis tøm-felt for binær", "Vis klart felt for binær"},
      {"Show clear field for binary", "nl", "Toon wisveld voor binaire gegevens", "Toon leeg veld voor binair getal"},
      {"Show clear field for binary", "pl", "Pokaż pole do wyczyszczenia dla danych binarnych", "Pokaż czyste pole dla plików binarnych"},
      {"Show clear field for binary", "pt", "Mostrar campo para limpar binário", "Mostrar campo limpo para binário"},
      {"Show clear field for binary", "ru", "Показать поле очистки для двоичных данных", "Показать чистое поле для двоичных файлов"},
      {"Show clear field for binary", "sv", "Visa rensningsfält för binär", "Visa rent fält för binär"},
      {"Show clear field for binary", "te", "బైనరీ కోసం క్లియర్ ఫీల్డ్ను చూపించు", "బైనరీ కోసం స్పష్టమైన ఫీల్డ్ను చూపించు"},
      {"Show clear field for binary", "tr", "İkili veriler için temizleme alanını göster", "İkili için temiz alanı göster"},
      {"Show clear field for binary", "uk", "Показати поле очищення для двійкових даних", "Показати чисте поле для двійкового"},
      {"Show clear field for binary", "zh-tw", "顯示二進位的清除欄位", "顯示二進制的清除字段"},
      {"Save required", "ar", "حفظ الحالة المطلوبة", "الحفظ مطلوب"},
      {"Save required", "bn", "প্রয়োজনীয় স্ট্যাটাস সংরক্ষণ করুন", "সংরক্ষণ প্রয়োজন"},
      {"Save required", "de", "Erforderlich-Status speichern", "Speichern erforderlich"},
      {"Save required", "es", "Guardar estado obligatorio", "Guardar requerido"},
      {"Save required", "fr", "Enregistrer le statut obligatoire", "Enregistrement requise"},
      {"Save required", "he", "שמור סטטוס חובה", "נדרש שמירה"},
      {"Save required", "hi", "आवश्यक स्थिति सहेजें", "सहेजना आवश्यक है"},
      {"Save required", "it", "Salva stato obbligatorio", "Salvataggio richiesto"},
      {"Save required", "ja-jp", "必須設定を保存", "保存が必要です"},
      {"Save required", "nb", "Lagre påkrevd-status", "Lagring kreves"},
      {"Save required", "nl", "Vereiste status opslaan", "Opslaan vereist"},
      {"Save required", "pl", "Zapisz status wymagany", "Wymagane zapisanie"},
      {"Save required", "pt", "Salvar status obrigatório", "Salvar obrigatório"},
      {"Save required", "ru", "Сохранить статус обязательного поля", "Требуется сохранение"},
      {"Save required", "sv", "Spara obligatorisk status", "Spara krävs"},
      {"Save required", "te", "అవసరమైన స్థితిని సేవ్ చేయండి", "సేవ్ అవసరం"},
      {"Save required", "tr", "Zorunlu durumunu kaydet", "Gerekli kaydet"},
      {"Save required", "uk", "Зберегти статус обов'язкового поля", "Необхідно зберегти"},
      {"Save required", "zh-cn", "保存必填状态", "保存必填"},
      {"Save required", "zh-tw", "儲存必填狀態", "保存必填"},
      {"Shared and system fields have no required editor.", "ar", "لا تحتوي الحقول المشتركة وحقول النظام على محرر لعلامة مطلوب.", "لا تحتوي الحقول المشتركة وحقول النظام على محرر مطلوب."},
      {"Shared and system fields have no required editor.", "bn", "ভাগ করা এবং সিস্টেম ক্ষেত্রের জন্য প্রয়োজনীয় ফ্ল্যাগের কোনো সম্পাদক নেই।", "ভাগ করা এবং সিস্টেম ক্ষেত্রের কোনো প্রয়োজনীয় সম্পাদক নেই।"},
      {"Shared and system fields have no required editor.", "de", "Für freigegebene und Systemfelder gibt es keinen Editor für das Erforderlich-Flag.", "Für freigegebene Felder und Systemfelder ist kein Editor erforderlich."},
      {"Shared and system fields have no required editor.", "es", "Los campos compartidos y del sistema no tienen editor para el indicador obligatorio.", "Los campos compartidos y del sistema no tienen ningún editor obligatorio."},
      {"Shared and system fields have no required editor.", "fr", "Les champs partagés et système n'ont pas d'éditeur pour l'indicateur obligatoire.", "Les champs partagés et système n’ont pas d’éditeur requis."},
      {"Shared and system fields have no required editor.", "he", "לשדות משותפים ולשדות מערכת אין עורך עבור דגל חובה.", "לשדות משותפים ושדות מערכת אין עורך נדרש."},
      {"Shared and system fields have no required editor.", "hi", "साझा और सिस्टम फ़ील्ड में आवश्यक फ़्लैग के लिए कोई संपादक नहीं है।", "साझा और सिस्टम फ़ील्ड में कोई आवश्यक संपादक नहीं है।"},
      {"Shared and system fields have no required editor.", "it", "I campi condivisi e di sistema non hanno un editor per il flag obbligatorio.", "I campi condivisi e di sistema non hanno un editor richiesto."},
      {"Shared and system fields have no required editor.", "ja-jp", "共有フィールドとシステム フィールドには、必須フラグのエディターがありません。", "共有フィールドとシステム フィールドには必須のエディターはありません。"},
      {"Shared and system fields have no required editor.", "nb", "Felt i delt og system har ingen editor for påkrevd-flagget.", "Felt i delt og system har ingen påkrevd editor."},
      {"Shared and system fields have no required editor.", "nl", "Gedeelde en systeemvelden hebben geen editor voor de vereiste-vlag.", "Gedeelde en systeemvelden hebben geen vereiste editor."},
      {"Shared and system fields have no required editor.", "pl", "Pola współdzielone i systemowe nie mają edytora flagi wymagany.", "Pola współdzielone i systemowe nie posiadają wymaganego edytora."},
      {"Shared and system fields have no required editor.", "pt", "Os campos compartilhados e do sistema não têm editor para o sinalizador obrigatório.", "Os campos compartilhados e do sistema não possuem editor obrigatório."},
      {"Shared and system fields have no required editor.", "ru", "У общих и системных полей нет редактора флага обязательности.", "Общие и системные поля не имеют обязательного редактора."},
      {"Shared and system fields have no required editor.", "sv", "Delade fält och systemfält har ingen redigerare för obligatorisk-flaggan.", "Delade fält och systemfält har ingen nödvändig redigerare."},
      {"Shared and system fields have no required editor.", "te", "షేర్డ్ మరియు సిస్టమ్ ఫీల్డ్‌లకు అవసరమైన ఫ్లాగ్ కోసం ఎడిటర్ లేదు.", "షేర్డ్ మరియు సిస్టమ్ ఫీల్డ్‌లకు అవసరమైన ఎడిటర్ లేదు."},
      {"Shared and system fields have no required editor.", "tr", "Paylaşılan ve sistem alanlarında zorunlu bayrağı için düzenleyici yoktur.", "Paylaşılan ve sistem alanlarında gerekli düzenleyici yoktur."},
      {"Shared and system fields have no required editor.", "uk", "Спільні та системні поля не мають редактора прапорця обов'язковості.", "Спільні та системні поля не мають обов’язкового редактора."},
      {"Shared and system fields have no required editor.", "zh-cn", "共享字段和系统字段没有必填标志的编辑器。", "共享字段和系统字段不需要编辑器。"},
      {"Shared and system fields have no required editor.", "zh-tw", "共享欄位和系統欄位沒有必填旗標的編輯器。", "共享字段和系統字段不需要編輯器。"},
      {"Signed-in user is required to save preferences.", "ar", "يجب تسجيل الدخول لحفظ التفضيلات.", "مطلوب من المستخدم الذي قام بتسجيل الدخول حفظ التفضيلات."},
      {"Signed-in user is required to save preferences.", "bn", "পছন্দ সংরক্ষণ করতে সাইন-ইন প্রয়োজন।", "পছন্দগুলি সংরক্ষণ করতে সাইন-ইন করা ব্যবহারকারীর প্রয়োজন৷"},
      {"Signed-in user is required to save preferences.", "es", "Se requiere un usuario con sesión iniciada para guardar las preferencias.", "Se requiere un usuario registrado para guardar las preferencias."},
      {"Signed-in user is required to save preferences.", "fr", "Un utilisateur connecté est requis pour enregistrer les préférences.", "L'utilisateur connecté doit enregistrer ses préférences."},
      {"Signed-in user is required to save preferences.", "he", "נדרשת התחברות כדי לשמור העדפות.", "המשתמש המחובר נדרש לשמור העדפות."},
      {"Signed-in user is required to save preferences.", "hi", "प्राथमिकताएँ सहेजने के लिए साइन-इन आवश्यक है।", "प्राथमिकताएँ सहेजने के लिए साइन-इन उपयोगकर्ता की आवश्यकता होती है।"},
      {"Signed-in user is required to save preferences.", "it", "Per salvare le preferenze è necessario un utente con accesso effettuato.", "L'utente registrato deve salvare le preferenze."},
      {"Signed-in user is required to save preferences.", "pt", "É necessário um usuário conectado para salvar as preferências.", "O usuário conectado é necessário para salvar as preferências."},
      {"Signed-in user is required to save preferences.", "tr", "Tercihleri kaydetmek için oturum açmış bir kullanıcı gerekir.", "Oturum açmış kullanıcının tercihleri kaydetmesi gerekir."},
      {"Signed-in user is required to save preferences.", "uk", "Для збереження налаштувань потрібен користувач із виконаним входом.", "Користувач, який увійшов у систему, має зберегти налаштування."},
      {"Review clone", "ar", "مراجعة النسخة المستنسخة", "مراجعة الاستنساخ"},
      {"Review clone", "fr", "Examiner le clone", "Cloner l'avis"},
      {"Review clone", "he", "בדוק שיבוט", "סקירת שיבוט"},
      {"Review clone", "it", "Rivedi clone", "Recensione clone"},
      {"Review clone", "ja-jp", "クローンをレビュー", "クローンのレビュー"},
      {"Review clone", "nl", "Kloon beoordelen", "Review kloon"},
      {"Review clone", "ru", "Просмотреть клон", "Обзор клона"},
      {"Review clone", "te", "క్లోన్ను సమీక్షించండి", "సమీక్ష క్లోన్"},
      {"Review clone", "uk", "Переглянути клон", "Огляд клону"},
      {"row — commit per plan", "ar", "row — تثبيت لكل خطة", "row — الالتزام بكل خطة"},
      {"row — commit per plan", "bn", "row — প্রতি পরিকল্পনায় কমিট", "row — পরিকল্পনা অনুযায়ী প্রতিশ্রুতিবদ্ধ"},
      {"row — commit per plan", "es", "row: confirmar por plan", "row - compromiso por plan"},
      {"row — commit per plan", "fr", "row — validation par plan", "row — engagement par plan"},
      {"row — commit per plan", "he", "row - אישור לכל תוכנית", "row - התחייבות לכל תוכנית"},
      {"row — commit per plan", "hi", "row - प्रति योजना कमिट", "row - प्रति योजना प्रतिबद्ध"},
      {"row — commit per plan", "it", "row: commit per piano", "row: impegno per piano"},
      {"row — commit per plan", "nb", "row — bekreft per plan", "row — forplikte seg per plan"},
      {"row — commit per plan", "nl", "row — vastleggen per plan", "row — vastlegging per plan"},
      {"row — commit per plan", "pt", "row — confirmação por plano", "row — compromisso por plano"},
      {"row — commit per plan", "sv", "row — bekräfta per plan", "row — åta sig per plan"},
      {"row — commit per plan", "te", "row — ప్రతి ప్లాన్కు కమిట్", "row — ప్రతి ప్రణాళికకు కట్టుబడి"},
      {"row — commit per plan", "tr", "row — plan başına commit", "row — plan başına taahhüt"},
      {"row — commit per plan", "uk", "row — фіксація для плану", "row — фіксація за планом"},
      {"Step-role recipients", "ar", "مستلمو أدوار الخطوة", "متلقو الأدوار الخطوة"},
      {"Step-role recipients", "de", "Empfänger nach Workflow-Schrittrolle", "Empfänger von Stiefrollen"},
      {"Step-role recipients", "es", "Destinatarios de roles de etapa", "Destinatarios de roles de paso"},
      {"Step-role recipients", "he", "מקבלי תפקידי שלב", "מקבלי תפקידים מדרגה"},
      {"Step-role recipients", "it", "Destinatari del ruolo di fase", "Destinatari del ruolo graduale"},
      {"Step-role recipients", "pt", "Destinatários de função de etapa", "Destinatários de função passo a passo"},
      {"Step-role recipients", "ru", "Получатели ролей шага workflow", "Получатели пошаговых ролей"},
      {"Step-role recipients", "uk", "Одержувачі ролей кроку", "Одержувачі ступінчастих ролей"},
      {"Step-role recipients", "zh-cn", "步骤角色接收者", "阶梯角色接收者"},
      {"Step-role recipients", "zh-tw", "步驟角色接收者", "階梯角色接收者"},
      {"Remote URL", "ar", "URL عن بُعد", "عن بعد URL"},
      {"Remote URL", "de", "Remote-URL", "Fernbedienung URL"},
      {"Remote URL", "es", "URL remota", "Remoto URL"},
      {"Remote URL", "fr", "URL distante", "À distance URL"},
      {"Remote URL", "he", "URL מרוחק", "שלט URL"},
      {"Remote URL", "it", "URL remota", "Remoto URL"},
      {"Remote URL", "nb", "Ekstern URL", "Fjernkontroll URL"},
      {"Remote URL", "nl", "Externe URL", "Op afstand URL"},
      {"Remote URL", "pt", "URL remota", "Remoto URL"},
      {"Remote URL", "sv", "Fjärr-URL", "Fjärrkontroll URL"},
      {"Remote URL", "uk", "Віддалений URL", "Пульт URL"},
      {"Save date column", "de", "Datumsspalte speichern", "Spalte „Datum speichern“."},
      {"Save date column", "fr", "Enregistrer la colonne de date", "Colonne Date de sauvegarde"},
      {"Save date column", "he", "שמור עמודת תאריך", "עמודת שמור תאריך"},
      {"Save date column", "ja-jp", "日付列を保存", "保存日列"},
      {"Save date column", "nb", "Lagre datokolonnen", "Lagre dato-kolonnen"},
      {"Save date column", "pt", "Salvar coluna de data", "Coluna de data de salvamento"},
      {"Save date column", "ru", "Сохранить столбец даты", "Столбец с датой сохранения"},
      {"Save date column", "sv", "Spara datumkolumnen", "Spara datum kolumnen"},
      {"Shared field detached.", "ar", "تم فصل الحقل المشترك.", "المجال المشترك منفصل"},
      {"Shared field detached.", "es", "Campo compartido desvinculado.", "Campo compartido independiente."},
      {"Shared field detached.", "fr", "Champ partagé détaché.", "Terrain partagé détaché."},
      {"Shared field detached.", "hi", "साझा फ़ील्ड अलग किया गया।", "साझा फ़ील्ड अलग."},
      {"Shared field detached.", "nb", "Delt felt frakoblet.", "Delt felt frittliggende."},
      {"Shared field detached.", "nl", "Gedeeld veld losgekoppeld.", "Gedeeld veld vrijstaand."},
      {"Shared field detached.", "ru", "Общее поле отсоединено.", "Общее поле отключено."},
      {"Shared field detached.", "sv", "Delat fält frånkopplat.", "Delat fält fristående."},
    };
    String[][] phraseCases = {
      {BATCH_RS_REQUEST_PAGES_EN, "de", "Anforderungsseiten", "Fordern Sie"},
      {BATCH_RS_REQUEST_PAGES_EN, "es", "páginas de solicitud", "Solicite"},
      {BATCH_RS_REQUEST_PAGES_EN, "fr", "pages de requêtes", "Demandez"},
      {BATCH_RS_REQUEST_PAGES_EN, "ar", "صفحات الطلب", "اطلب"},
      {BATCH_RS_REQUEST_PAGES_EN, "it", "pagine di richiesta", "Richiedi"},
      {BATCH_RS_REQUEST_PAGES_EN, "nl", "aanvraagpagina's", "Vraag pagina"},
      {BATCH_RS_REQUEST_PAGES_EN, "uk", "Сторінки запитів", "Запитувати"},
      {BATCH_RS_REQUEST_PAGES_EN, "tr", "istek sayfaları", "isteyin"},
      {BATCH_RS_REQUEST_PAGES_EN, "fr", "réservoirs", "chars"},
      {BATCH_RS_REQUEST_PAGES_EN, "it", "fasi, serbatoi", "stadi"},
      {BATCH_RS_REQUEST_PAGES_EN, "nl", "fasen, tanks", "trappen"},
      {BATCH_RS_REQUEST_PAGES_EN, "uk", "резервуари", "танки"},
      {BATCH_RS_REQUEST_PAGES_EN, "zh-cn", "储罐", "坦克"},
      {BATCH_RS_REQUEST_PAGES_EN, "he", "מיכלים", "טנקים"},
      {BATCH_RS_RSS_ATOM_EN, "fr", "fixture", "luminaire"},
      {BATCH_RS_RSS_ATOM_EN, "nl", "fixture", "armatuur"},
      {BATCH_RS_RSS_ATOM_EN, "de", "fixture", "Geräteverzeichnis"},
      {BATCH_RS_RSS_ATOM_EN, "es", "fixture", "dispositivos"},
      {BATCH_RS_SAVE_NESTED_EN, "fr", "local/H2 fixture", "dispositif"},
      {BATCH_RS_SAVE_NESTED_EN, "nl", "local/H2 fixture", "armatuur"},
      {BATCH_RS_SAVE_NESTED_EN, "de", "lokalen/H2 fixture", "Vorrichtung"},
      {BATCH_RS_SAVE_NESTED_EN, "es", "local/H2 fixture", "dispositivo"},
      {PREFIX + "Save application flow", "fr", "flux d'application", "candidature"},
      {PREFIX + "System-def application flow saved.", "fr", "flux d'application", "candidature"},
      {PREFIX
              + "Rename this slot to a new unique name. System slots cannot be renamed. Save or"
              + " cancel the current edit first.",
          "nb",
          "dette sporet",
          "spilleautomaten"},
      {BATCH_RS_SERVER_APPS_EN, "tr", "daha sonraki bir aşama", "dilim"},
      {BATCH_RS_SERVER_APPS_EN, "hi", "बाद का चरण", "टुकड़ा"},
      {BATCH_RS_SERVER_APPS_EN, "fr", "Démarrage/arrêt de l'administrateur", "Admin Start/Stop"},
      {BATCH_RS_SAVE_ORDERED_EN, "de", "löscht die Stufe", "Bühne"},
      {BATCH_RS_SAVE_ORDERED_EN, "fr", "efface l'étape", "scène"},
      {BATCH_RS_SAVE_ORDERED_EN, "es", "despeja la etapa", "escenario"},
      {BATCH_RS_SAVE_ORDERED_EN, "he", "מנקה את השלב", "הבמה"},
      {BATCH_RS_SAVE_ORDERED_EN, "nl", "maakt de fase leeg", "podium"},
      {BATCH_RS_SAVE_ORDERED_EN, "pl", "czyści etap", "scenę"},
      {BATCH_RS_SAVE_ORDERED_EN, "pt", "limpa o estágio", "cenário"},
      {BATCH_RS_SAVE_ORDERED_EN, "ru", "очищает этап", "сцену"},
      {BATCH_RS_SAVE_ORDERED_EN, "sv", "rensar stadiet", "scenen"},
      {BATCH_RS_SAVE_ORDERED_EN, "tr", "aşamayı temizler", "sahneyi"},
      {BATCH_RS_SAVE_ORDERED_EN, "uk", "очищає етап", "сцену"},
      {BATCH_RS_SAVE_ORDERED_EN, "zh-cn", "清除阶段", "舞台"},
      {BATCH_RS_SAVE_ORDERED_EN, "zh-tw", "清除階段", "舞臺"},
      {BATCH_RS_SAVE_ORDERED_EN, "it", "cancella la fase", "cancella lo stage"},
      {BATCH_RS_SAVE_ORDERED_EN, "nb", "tømmer trinnet", "scenen"},
      {BATCH_RS_SAVE_ORDERED_EN, "pl", "uporządkowaną listę", "zamówiony"},
      {BATCH_RS_SAVE_ORDERED_EN, "pt", "lista ordenada", "solicitado"},
      {BATCH_RS_SAVE_ORDERED_EN, "ja-jp", "順序付きリスト", "注文した"},
      {BATCH_RS_SAVE_ORDERED_EN, "nb", "ordnede listen", "bestilt"},
      {BATCH_RS_SAVE_ORDERED_EN, "sv", "ordnade listan", "beställt"},
      {BATCH_RS_SAVE_ORDERED_EN, "ar", "القائمة المرتبة", "المطلوب"},
      {BATCH_RS_SAVE_ORDERED_EN, "te", "క్రమబద్ధమైన జాబితాను", "ఆర్డర్ చేసిన"},
      {BATCH_RS_SAVE_ORDERED_EN, "bn", "সাজানো তালিকা", "অর্ডার করা"},
      {BATCH_RS_SAVE_ORDERED_EN, "fr", "L'invocation de test projette", "projets d'appel"},
      {BATCH_RS_SAVE_ORDERED_EN, "de", "Testaufruf projiziert", "Aufrufprojekte"},
      {PREFIX
              + "Sets the locale currency pattern with the locale update. The new pattern shows"
              + " only after that save succeeds. The language string stays. The label,"
              + " description, enabled status, date/time patterns, separators, currency code,"
              + " text direction, and other format fields stay because this update does not send"
              + " them. A blank currency pattern clears the currency pattern. Cancel does not"
              + " write.",
          "sv",
          "sparningen lyckats",
          "räddningen lyckats"},
      {BATCH_RS_SERVER_CONFIG_EN, "de", "Tidy", "Ordnung"},
      {BATCH_RS_SERVER_CONFIG_EN, "de", "Velocity-Makros", "Geschwindigkeitsmakros"},
      {BATCH_RS_SERVER_CONFIG_EN, "es", "Tidy", "orden"},
      {BATCH_RS_SERVER_CONFIG_EN, "es", "macros de Velocity", "macros de velocidad"},
      {BATCH_RS_SERVER_CONFIG_EN, "fr", "Tidy", "spice"},
      {BATCH_RS_SERVER_CONFIG_EN, "fr", "macros Velocity", "macros de vitesse"},
      {BATCH_RS_SERVER_CONFIG_EN, "ar", "Tidy", "مرتب"},
      {BATCH_RS_SERVER_CONFIG_EN, "he", "Tidy", "סדר"},
      {BATCH_RS_SERVER_CONFIG_EN, "it", "Tidy", "tidy,"},
      {BATCH_RS_SERVER_CONFIG_EN, "ja-jp", "Tidy", "整頓"},
      {BATCH_RS_SERVER_CONFIG_EN, "nb", "Tidy", "rydding"},
      {BATCH_RS_SERVER_CONFIG_EN, "nl", "Tidy", "opruimen"},
      {BATCH_RS_SERVER_CONFIG_EN, "pl", "Tidy", "porządkowanie"},
      {BATCH_RS_SERVER_CONFIG_EN, "ru", "Tidy", "приборка"},
      {BATCH_RS_SERVER_CONFIG_EN, "sv", "Tidy", "städning"},
      {BATCH_RS_SERVER_CONFIG_EN, "tr", "Tidy", "düzenli"},
      {BATCH_RS_SERVER_CONFIG_EN, "zh-cn", "Tidy", "整洁"},
      {BATCH_RS_SERVER_CONFIG_EN, "zh-tw", "Tidy", "整潔"},
      {BATCH_RS_SERVER_CONFIG_EN, "de", "Velocity", "Geschwindigkeitsmakros"},
      {BATCH_RS_SERVER_CONFIG_EN, "fr", "Velocity", "vitesse"},
      {BATCH_RS_SERVER_CONFIG_EN, "es", "Velocity", "velocidad"},
      {BATCH_RS_SERVER_CONFIG_EN, "zh-cn", "Velocity", "速度宏"},
      {BATCH_RS_SERVER_CONFIG_EN, "zh-tw", "Velocity", "速度宏"},
      {PREFIX
              + "Read-only listing. Directories open; files open a read-only preview with"
              + " download. Drag into CMS and upload are not supported on this surface.",
          "fr",
          "téléversement ne sont pas pris en charge",
          "téléchargement ne sont pas pris en charge"},
      {PREFIX
              + "Read-only listing. Directories open; files open a read-only preview with"
              + " download. Drag into CMS and upload are not supported on this surface.",
          "ar",
          "والرفع غير مدعومين",
          "والتحميل غير مدعوم"},
      {PREFIX
              + "Read-only listing. Directories open; files open a read-only preview with"
              + " download. Drag into CMS and upload are not supported on this surface.",
          "ru",
          "Перетаскивание в CMS и загрузка",
          "Перетащите на CMS"},
      {PREFIX
              + "Read-only listing. Directories open; files open a read-only preview with"
              + " download. Drag into CMS and upload are not supported on this surface.",
          "uk",
          "вивантаження не підтримуються",
          "завантаження не підтримуються"},
      {PREFIX
              + "Read-only listing. Directories open; files open a read-only preview with"
              + " download. Drag into CMS and upload are not supported on this surface.",
          "de",
          "Vorschau mit Download",
          "beim Herunterladen"},
    };
    for (String[] c : exactCases) {
      String en = c[0];
      String lang = c[1];
      String tuid = PREFIX + en;
      Map<String, String> tu = segments.get(tuid);
      assertNotNull(tu, "DeveloperUi.tmx missing " + tuid);
      assertEquals(en, tu.get("en-us"), tuid + " en-us source");
      assertEquals(c[2], tu.get(lang), "DeveloperUi.tmx " + lang + " segment for " + en);
      if (!"lou".equals(lang)
          && !(PREFIX + "Stage").equals(tuid)
          && !((PREFIX + "Schema").equals(tuid) && "hi".equals(lang))) {
        String cached = cacheValueFor(cache, translateCacheKey(en, lang));
        assertNotNull(cached, "i18n_translate.json missing cache entry for " + en + " [" + lang + "]");
        assertEquals(c[2], cached, "i18n_translate.json " + lang + " cache entry for " + en);
        if (!c[3].isEmpty()) {
          assertFalse(
              cached.equals(c[3]),
              "i18n_translate.json resurrected wrong-sense value for " + en + " [" + lang + "]");
        }
      }
    }
    for (String[] c : phraseCases) {
      String key = c[0];
      String text = key.startsWith(PREFIX) ? key.substring(PREFIX.length()) : key;
      String lang = c[1];
      Map<String, String> tu = segments.get(PREFIX + text);
      assertNotNull(tu, "DeveloperUi.tmx missing " + key);
      String seg = tu.get(lang);
      assertNotNull(seg, "DeveloperUi.tmx missing " + lang + " for " + text);
      assertTrue(seg.contains(c[2]), "DeveloperUi.tmx " + lang + " must carry " + c[2] + " for " + text);
      assertFalse(seg.contains(c[3]), "DeveloperUi.tmx " + lang + " resurrected " + c[3] + " for " + text);
      if (!"lou".equals(lang)) {
        String cached = cacheValueFor(cache, translateCacheKey(text, lang));
        assertNotNull(cached, "i18n_translate.json missing cache entry for " + text + " [" + lang + "]");
        assertTrue(cached.contains(c[2]), "i18n_translate.json " + lang + " must carry " + c[2]);
        assertFalse(cached.contains(c[3]), "i18n_translate.json " + lang + " resurrected " + c[3]);
      }
    }
    assertTrue(
        exactCases.length >= 80,
        "Expected at least 80 exact sense cases, got " + exactCases.length);
    assertTrue(
        phraseCases.length >= 35,
        "Expected at least 35 phrase sense cases, got " + phraseCases.length);
  }

  /**
   * R-S Developer keys that were already complete in all 21 ship-matrix locales on
   * {@code origin/main} before issue #8934 (72 keys). Excluded from the Batch 5 R-S backfill
   * guards, which cover exactly the 522 missing-all-21 keys this PR back-filled.
   */
  private static final Set<String> BATCH_RS_PREEXISTING_COMPLETE_RS_KEYS =
      Set.of(
          PREFIX + "Read-only",
          PREFIX + "Read-only field catalog for this shared group. Control properties and write are not exposed yet.",
          PREFIX + "Registered server extensions (handlers, contexts, interfaces). Open a row for parameters. Install/remove is a later slice.",
          PREFIX + "Related content",
          PREFIX + "Relationship",
          PREFIX + "Relationship Types",
          PREFIX + "Relationship type create / update / delete not supported via this API",
          PREFIX + "Remove",
          PREFIX + "Render type",
          PREFIX + "Request page",
          PREFIX + "Request pages and content editors defined in this application. Pipe IR and mappers are not exposed yet.",
          PREFIX + "Required",
          PREFIX + "Role GUID",
          PREFIX + "Role id",
          PREFIX + "Role membership",
          PREFIX + "Role membership saved.",
          PREFIX + "Role name",
          PREFIX + "Role, user, or community name",
          PREFIX + "Roles",
          PREFIX + "Rule",
          PREFIX + "Rule and parameter editing not supported via this API",
          PREFIX + "Rules",
          PREFIX + "Runtime parameters",
          PREFIX + "Save",
          PREFIX + "Save ACL",
          PREFIX + "Save content type",
          PREFIX + "Save new-search defaults",
          PREFIX + "Save roles",
          PREFIX + "Save slot",
          PREFIX + "Save template",
          PREFIX + "Saving…",
          PREFIX + "Scope",
          PREFIX + "Search create / update / delete not supported via this API",
          PREFIX + "Search field conditions. Criterion editing is not exposed yet.",
          PREFIX + "Search field criterion editing not supported via this API",
          PREFIX + "Search indexing",
          PREFIX + "Search name",
          PREFIX + "Searchable",
          PREFIX + "Searches",
          PREFIX + "Searches are a separate catalog (Developer Searches / UI-06)",
          PREFIX + "Select a community to view and edit role membership. Object ACL dialogs are not available yet.",
          PREFIX + "Select a content type to view fields and edit label, description, enabled, field flags, workflows, and templates.",
          PREFIX + "Select a slot to edit label, description, and content-type/template associations.",
          PREFIX + "Select a template to edit label, description, source, bindings, and contained slots.",
          PREFIX + "Sequence",
          PREFIX + "Server applications (classic XML Applications). Open a row for read-only detail and data sets. Editor, start/stop, and IR import are later slices.",
          PREFIX + "Server applications (classic XML Applications). Read-only catalog — editor, start/stop, and IR import are later slices.",
          PREFIX + "Session expired — redirecting to login…",
          PREFIX + "Shared Fields",
          PREFIX + "Shared field groups from the content-editor shared definition. Open a row for the field catalog. Create/edit and system def are later slices.",
          PREFIX + "Site create / update / delete is not supported from this Developer surface",
          PREFIX + "Site definitions for association browse (SY-04). Open a row for URL and defaults. Site design/write is a later surface.",
          PREFIX + "Sites",
          PREFIX + "Slot saved.",
          PREFIX + "Slot type",
          PREFIX + "Slots",
          PREFIX + "Sort rank",
          PREFIX + "Source",
          PREFIX + "Source field",
          PREFIX + "Specified file",
          PREFIX + "Staging roles",
          PREFIX + "Standard",
          PREFIX + "Status",
          PREFIX + "Step",
          PREFIX + "Steps",
          PREFIX + "System",
          PREFIX + "System Def",
          PREFIX + "System and user relationship types (category, cloning flags, effects). Open a row for properties. Create/edit is a later slice.",
          PREFIX + "System controls are read-only packaged defaults",
          PREFIX + "System fields",
          PREFIX + "System properties",
          PREFIX + "System slot");

  private static List<String> resolveBatchRsScope8934(Set<String> developerTuids) {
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
                  && "RS".indexOf(Character.toUpperCase(first)) >= 0;
            })
        .sorted()
        .toList();
  }

  private static List<String> resolveBatchRsBackfilledScope8934(Set<String> developerTuids) {
    return resolveBatchRsScope8934(developerTuids).stream()
        .filter(tuid -> !BATCH_RS_PREEXISTING_COMPLETE_RS_KEYS.contains(tuid))
        .toList();
  }

  private static List<String> extractBatchRsEmbeddedLiterals(String text) {
    List<String> out = new ArrayList<>();
    for (String token : extractBatch2EmbeddedLiterals(text)) {
      if (!BATCH_RS_PROSE_SLASH_EXEMPTIONS.contains(token)) {
        out.add(token);
      }
    }
    return out;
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

  /** 21 ship-matrix locales back-filled by issue #8935 (Batch 5 T-Z, parent #1690). */
  private static final List<String> BATCH_TZ_SHIP_LOCALES =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "lou", "nb", "nl", "pl", "pt",
          "ru", "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  /**
   * Issue #8935 (Batch 5 T-Z, parent #1690): T-Z technical identity segments that stay
   * byte-identical to {@code en-us} in all 21 ship-matrix locales: the SQL/expression labels
   * {@code TYPE == locale} and {@code TYPE, NAME}, the access-constant names
   * {@code useMaximumAccess} and {@code useMinimumAccess}, and the acronym-only labels {@code
   * UDFs}, {@code UI}, and {@code YAML}.
   */
  private static final Map<String, String> BATCH_TZ_IDENTITY_EN = new LinkedHashMap<>();

  static {
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "TYPE == locale", "TYPE == locale");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "TYPE, NAME", "TYPE, NAME");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "useMaximumAccess", "useMaximumAccess");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "useMinimumAccess", "useMinimumAccess");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "UDFs", "UDFs");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "UI", "UI");
    BATCH_TZ_IDENTITY_EN.put(PREFIX + "YAML", "YAML");
  }

  /**
   * Issue #8935 technical-syntax guard beyond {@link #BATCH2_EMBEDDED_LITERAL}: pins product terms
   * and syntax tokens the general extractor does not cover (the template-name rule characters
   * {@code '.'}/{@code '_'}/{@code '-'}, transform argument names {@code default}/{@code prefix}/
   * {@code suffix}/{@code replace}, SQL/param tokens {@code :param}/{@code :sku}/{@code
   * SELECT/WITH}/{@code PSXPARAM}/{@code ${...}}/{@code DML/DDL}, handler/stylesheets paths and
   * {@code href}, conditional tokens {@code ref:}/{@code GET}/{@code applyWhen}/{@code
   * readOnlyRules}, the exit example {@code sys_communityid}/{@code 1001}, {@code idOrName}, the
   * visibility context {@code 1–11}/{@code community}/{@code contentType}, the label range {@code
   * 1–50}, {@code RXLOCALEFORMAT}, {@code UTF-8}, the {@code X-Pipe-Test: yes} header, the choice
   * literal {@code none}, {@code className}/{@code version}/{@code PUT}, {@code HTML}/{@code
   * JSON}/{@code XML}/{@code XSL}/{@code OpenAPI}/{@code UDF}/{@code API}, and the TLS/HTTP status
   * literals {@code TLS}/{@code 403}/{@code 400}).
   */
  private static final Map<String, List<String>> BATCH_TZ_TECHNICAL_SYNTAX_LITERALS =
      new LinkedHashMap<>();

  static {
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Template name is required, must start with a letter, and use only letters, digits, '.', '_' or '-'.",
        List.of("'.'", "'_'", "'-'"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Transform arguments do not match the selected transform. default, prefix, and suffix"
            + " need one argument; replace needs a search and a replacement argument; other"
            + " transforms take none.",
        List.of("default", "prefix", "suffix", "replace"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Use named :param tokens only (for example :sku). One SELECT/WITH statement;"
            + " PSXPARAM tokens, ${...} interpolation, positional ? placeholders, and DML/DDL are"
            + " rejected.",
        List.of(":param", ":sku", "SELECT/WITH", "PSXPARAM", "${...}", "DML/DDL"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Use a letter-start handler name and a ../sys_* or ../rx_* path ending in .html,"
            + " .xml, or .jsp (or leave href empty).",
        List.of("../sys_*", "../rx_*", ".html", ".xml", ".jsp", "href"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Use a letter-start handler name and a file:../sys_resources or"
            + " rx_resources/stylesheets/*.xsl href.",
        List.of("file:../sys_resources", "rx_resources/stylesheets/*.xsl", "href"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "When field validation runs. Same conditional lines as visibility (no ref:). Empty"
            + " clears. Save round-trips GET applyWhen.",
        List.of("ref:", "GET", "applyWhen"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "When the field is read-only. Same conditional/extension lines as visibility (no"
            + " ref:). Empty clears. Save round-trips GET readOnlyRules.",
        List.of("ref:", "GET", "readOnlyRules"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "When this exit runs. Conditional lines such as sys_communityid = 1001. Empty always"
            + " runs.",
        List.of("sys_communityid", "1001"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Workflow name on the update body does not match the path idOrName.",
        List.of("idOrName"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Workbench Visibility. Context name is 1–11 or an alias such as community or contentType.",
        List.of("1–11", "community", "contentType"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Transition label must be 1–50 characters: letters, digits, space, hyphen, or"
            + " underscore.",
        List.of("1–50"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "Uncheck and save to remove the RXLOCALEFORMAT row for this language.",
        List.of("RXLOCALEFORMAT"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "UTF-8 text body. Empty content is allowed. Binary and non-UTF-8 files switch to"
            + " download and replace instead of the text editor.",
        List.of("UTF-8"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "X-Pipe-Test: yes (one per line)", List.of("X-Pipe-Test: yes"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "View and save control parameter name/value pairs and optional choices for the"
            + " selected shared field. Omit choices on save to leave the catalog unchanged; set"
            + " type none to clear. The request lock is acquired and released on save.",
        List.of("none"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Workbench-parity init parameters (name/value). className and version stay on the"
            + " main form. Open the dialog to add, edit, or remove extra keys. Save writes the map;"
            + " removed keys are deleted on PUT.",
        List.of("className", "version", "PUT"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Test HTML", List.of("HTML"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Testing HTML…", List.of("HTML"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Test JSON", List.of("JSON"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Testing JSON…", List.of("JSON"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Test XML", List.of("XML"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "Testing XML…", List.of("XML"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "View OpenAPI", List.of("OpenAPI"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "XML result", List.of("XML"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(PREFIX + "XSL source", List.of("XSL"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "XSL source is invalid (must be a stylesheet with one matching control).",
        List.of("XSL"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "UDF params (comma-separated)", List.of("UDF"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX + "You need the Admin role to revoke an API key.", List.of("API"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "When required, execute rejects non-TLS requests or keys below the minimum strength"
            + " (403).",
        List.of("TLS", "403"));
    BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.put(
        PREFIX
            + "Test invoke is read-only by default. Update-kind resources and resources with"
            + " webhook hooks need this checked or the server answers 400 and nothing executes.",
        List.of("400"));
  }

  /**
   * Issue #8935 (Batch 5 T-Z, parent #1690): all T-Z Developer keys have non-blank segments in all
   * 21 ship-matrix locales; exactly 416 were back-filled and 42 were already complete.
   */
  @Test
  public void batchTzDeveloperTranslations_haveAll21ShipLocales() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> scope = resolveBatchTzScope8935(segsByTuid.keySet());
    assertTrue(
        scope.size() >= 459,
        "Expected at least 459 T-Z Developer keys (417 missing-all + 42 already complete), got "
            + scope.size());
    assertEquals(
        418,
        resolveBatchTzBackfilledScope8935(segsByTuid.keySet()).size(),
        "Expected exactly 418 Batch 5 T-Z backfilled keys (416 from #8935 plus Use external"
            + " search added complete by #9359 plus Uncategorized added complete by #9588)");

    List<String> gaps = new ArrayList<>();
    for (String tuid : scope) {
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank()) {
          gaps.add(tuid + " [" + lang + "]");
        }
      }
    }
    assertTrue(
        gaps.isEmpty(), "DeveloperUi.tmx T-Z keys missing 21-locale ship-matrix TUVs: " + gaps);
  }

  /**
   * Issue #8935 embedded-literal guard: every executable literal, path/FQN, URL, identifier, code
   * literal, generic acronym, and placeholder in a T-Z en-us segment stays byte-identical in all
   * 21 locales.
   */
  @Test
  public void batchTzDeveloperTranslations_preserveEmbeddedLiterals() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatchTzBackfilledScope8935(segsByTuid.keySet())) {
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
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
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
    // #9962 retired the deferred validation banner key (embedded literal "REST"), so the
    // backfilled T-Z scope now carries 40 keys with embedded literals instead of 41.
    assertTrue(
        checkedKeys >= 40,
        "Expected at least 40 backfilled T-Z Developer keys with embedded literals, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx T-Z translations altered embedded literals: " + offenders);
  }

  /** Issue #8935: MessageFormat placeholders in T-Z translations match the en-us source. */
  @Test
  public void batchTzDeveloperTranslations_preserveMessageFormatPlaceholders() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    int checkedKeys = 0;
    List<String> offenders = new ArrayList<>();
    for (String tuid : resolveBatchTzBackfilledScope8935(segsByTuid.keySet())) {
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
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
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
        checkedKeys >= 2,
        "Expected at least 2 T-Z Developer keys with MessageFormat placeholders, got "
            + checkedKeys);
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx T-Z translations altered MessageFormat placeholders: " + offenders);
  }

  /**
   * Issue #8935: T-Z technical identity segments ({@link #BATCH_TZ_IDENTITY_EN}) stay
   * byte-identical to en-us in all 21 ship-matrix locales.
   */
  @Test
  public void batchTzDeveloperTranslations_keepTechnicalExamplesVerbatim() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, String> entry : BATCH_TZ_IDENTITY_EN.entrySet()) {
      Map<String, String> byLang = segsByTuid.get(entry.getKey());
      if (byLang == null) {
        offenders.add(entry.getKey() + " [missing TU]");
        continue;
      }
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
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
        "DeveloperUi.tmx T-Z technical examples were translated: " + offenders);
  }

  /** Issue #8935: closed-vocabulary and technical syntax literals stay verbatim in all 21 locales. */
  @Test
  public void batchTzDeveloperTranslations_preserveTechnicalSyntax() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, List<String>> entry : BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.entrySet()) {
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
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
        String seg = byLang.get(lang);
        for (String literal : entry.getValue()) {
          if (seg == null || !containsAsToken(seg, literal)) {
            offenders.add(tuid + " [" + lang + "] missing literal " + literal);
          }
        }
      }
    }
    assertTrue(
        BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.size() >= 28,
        "Expected at least 28 T-Z technical syntax keys, got "
            + BATCH_TZ_TECHNICAL_SYNTAX_LITERALS.size());
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx T-Z translations altered technical syntax: " + offenders);
  }

  /**
   * Issue #8935 cache/TMX agreement: every non-{@code lou} ship-matrix segment of the 416
   * back-filled T-Z keys has an identical checked-in {@code i18n_translate.json} entry, so a
   * pipeline re-run cannot overwrite the shipped translations. The single exception is {@code
   * perc.ui.developer@View}: its English text collides with the shipped CmsUi/SystemResources
   * verb sense ({@code perc.ui.editor@View}, {@code perc.ui.page.menu@View}, {@code
   * perc.ui.explorer@View} = "display/view" verb), so the shared cache entry stays aligned with
   * those CmsUi peers while DeveloperUi ships the catalog-noun term (same shared-cache divergence
   * precedent as #8898/#8932/#8934). The sense pin below covers it.
   */
  @Test
  public void batchTzDeveloperTranslations_cacheAgreesWithShippedTmx() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);

    List<String> offenders = new ArrayList<>();
    int verified = 0;
    for (String tuid : resolveBatchTzBackfilledScope8935(segsByTuid.keySet())) {
      if ((PREFIX + "View").equals(tuid)) {
        continue; // shared-cache divergence documented above
      }
      Map<String, String> byLang = segsByTuid.getOrDefault(tuid, Map.of());
      String en = byLang.get("en-us");
      if (en == null) {
        offenders.add(tuid + " [missing en-us]");
        continue;
      }
      for (String lang : BATCH_TZ_SHIP_LOCALES) {
        if ("lou".equals(lang)) {
          continue;
        }
        String cachedValue = cacheValueFor(cache, translateCacheKey(en, lang));
        String tmxValue = byLang.get(lang);
        if (cachedValue == null) {
          offenders.add(tuid + " [" + lang + "] missing cache entry");
        } else if (!cachedValue.equals(tmxValue)) {
          offenders.add(tuid + " [" + lang + "] cache=" + cachedValue + " tmx=" + tmxValue);
        } else {
          verified++;
        }
      }
    }
    assertTrue(
        verified >= 8300,
        "Expected 8300 T-Z non-lou cache entries to be verified (416 keys x 20 locales minus View),"
            + " got "
            + verified);
    assertTrue(
        offenders.isEmpty(),
        "i18n_translate.json cache disagrees with DeveloperUi.tmx T-Z back-fill: " + offenders);
  }

  /**
   * Issue #8935 sense-pin guard: the T-Z catalog-noun {@code View} label ships as the entity noun
   * in DeveloperUi.tmx (matching the shipped {@code Views} peer term) while the shared cache entry
   * stays aligned with the CmsUi verb sense, so a re-run cannot swap the noun back and the CmsUi
   * readers keep their verb sense.
   */
  @Test
  public void batchTzDeveloperTranslations_matchCorrectedViewSense() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segments = loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    String cache = Files.readString(cacheFile, StandardCharsets.UTF_8);
    Map<String, String> byLang = segments.get(PREFIX + "View");
    assertNotNull(byLang, "DeveloperUi.tmx missing perc.ui.developer@View");
    String[][] cases = {
      {"ar", "عرض", "عرض"},
      {"bn", "ভিউ", "দেখুন"},
      {"de", "Ansicht", "Anzeigen"},
      {"es", "Vista", "Ver"},
      {"fr", "Vue", "Voir"},
      {"he", "תצוגה", "הצג"},
      {"hi", "दृश्य", "देखना"},
      {"it", "Vista", "Visualizza"},
      {"ja-jp", "ビュー", "ビュー"},
      {"nb", "Visning", "Vis"},
      {"nl", "Weergave", "Weergeven"},
      {"pl", "Widok", "Wyświetl"},
      {"pt", "Visualização", "Visualizar"},
      {"ru", "Представление", "Просмотр"},
      {"sv", "Vy", "Visa"},
      {"te", "వీక్షణ", "చూడండి"},
      {"tr", "Görünüm", "Görünüm"},
      {"uk", "Перегляд", "Перегляд"},
      {"zh-cn", "视图", "查看"},
      {"zh-tw", "檢視", "查看"},
    };
    for (String[] c : cases) {
      String lang = c[0];
      String seg = byLang.get(lang);
      assertEquals(c[1], seg, "DeveloperUi.tmx View must ship the catalog noun for " + lang);
      String cached = cacheValueFor(cache, translateCacheKey("View", lang));
      assertNotNull(cached, "i18n_translate.json missing shared View cache entry for " + lang);
      assertEquals(c[2], cached, "i18n_translate.json View must stay aligned with CmsUi for " + lang);
    }
  }

  /**
   * T-Z Developer keys that were already complete in all 21 ship-matrix locales on
   * {@code origin/main} before issue #8935 (42 keys). Excluded from the Batch 5 backfill guards,
   * which cover exactly the 416 missing-all-21 keys this PR back-filled.
   */
  private static final Set<String> BATCH_TZ_PREEXISTING_COMPLETE_TZ_KEYS =
      Set.of(
          PREFIX + "Template GUID",
          PREFIX + "Template GUID (e.g. 0-10-1)",
          PREFIX + "Template name or GUID (0-10-347)",
          PREFIX + "Template saved.",
          PREFIX + "Template source",
          PREFIX + "Template type",
          PREFIX + "Templates",
          PREFIX + "Text",
          PREFIX + "Text direction",
          PREFIX + "This community has no role memberships.",
          PREFIX + "Time pattern",
          PREFIX + "Toggle searchable / required for local fields. Save acquires a design lock, writes, and releases.",
          PREFIX + "Type",
          PREFIX + "URL",
          PREFIX + "URL parameters for this menu action. Parameter editing is not exposed yet.",
          PREFIX + "Unknown search in the default set.",
          PREFIX + "Unsaved new-search default changes.",
          PREFIX + "Usable for content",
          PREFIX + "Usage",
          PREFIX + "Usage flags",
          PREFIX + "User",
          PREFIX + "User control create / edit / delete not supported via this API",
          PREFIX + "User or role that owns the ACL",
          PREFIX + "User properties",
          PREFIX + "Value",
          PREFIX + "Variable",
          PREFIX + "Version",
          PREFIX + "View create / update / delete not supported via this API",
          PREFIX + "View field conditions. Criterion editing is not exposed yet.",
          PREFIX + "Views",
          PREFIX + "Views & searches",
          PREFIX + "Views are a separate catalog (Developer Views / UI-07)",
          PREFIX + "Width",
          PREFIX + "Workflow association is browsed under the Workflows catalog",
          PREFIX + "Workflow create / update / delete is not supported from this Developer surface",
          PREFIX + "Workflow definitions for association and step browse (SY-04). Full graph design stays on the workflow management surface.",
          PREFIX + "Workflow name",
          PREFIX + "Workflows",
          PREFIX + "Yes",
          PREFIX + "validation",
          PREFIX + "value is required when source is not none",
          PREFIX + "visibility");

  private static List<String> resolveBatchTzScope8935(Set<String> developerTuids) {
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
                  && "TUVWXYZ".indexOf(Character.toUpperCase(first)) >= 0;
            })
        .sorted()
        .toList();
  }

  private static List<String> resolveBatchTzBackfilledScope8935(Set<String> developerTuids) {
    return resolveBatchTzScope8935(developerTuids).stream()
        .filter(tuid -> !BATCH_TZ_PREEXISTING_COMPLETE_TZ_KEYS.contains(tuid))
        .toList();
  }


  /**
   * Issue #9071 (parent #1690): every remaining {@code non-en == en-us} segment in the 20
   * real non-en locales ({@code lou} excluded, tracked in #8942) after the genuine-gap
   * back-fill. Entries are exactly the post-fix audit state (173 distinct en-us segments,
   * 1,476 locale pairs): universal technical identities/acronyms/paths/code examples stay
   * byte-identical in all 20 locales ({@link #NON_EN_20_SET_9071}), and the partial entries
   * are cognate/loanword spellings that are legitimately identical in the listed locales
   * only (for example French {@code Action}/{@code Date}, German {@code System}, Dutch
   * {@code Update}, or the computing loanwords {@code Cookie}/{@code Slot}/{@code Tooltip})
   * or product-attested literals (for example Portuguese {@code Download} in
   * {@code perc.ui.editor@Download}, Norwegian {@code Base URL} in
   * {@code perc.ui.publish.modern@Base URL}, Italian {@code Reset} in the CmsUi dashboard
   * keys, and the {@code Test invoke} term the French/Italian sibling key {@code Test
   * invoke (read-only)} already ships). Any future {@code non-en == en-us} segment outside
   * this map fails {@link #nonEnSegmentsEqualToEn_areAllowlisted9071()}; a stale entry whose
   * segment no longer matches en-us also fails there, so the allowlist cannot rot.
   */
  private static final List<String> NON_EN_20_LOCALES_9071 =
      List.of(
          "ar", "bn", "de", "es", "fr", "he", "hi", "it", "ja-jp", "nb", "nl", "pl", "pt", "ru",
          "sv", "te", "tr", "uk", "zh-cn", "zh-tw");

  private static final Set<String> NON_EN_20_SET_9071 = Set.copyOf(NON_EN_20_LOCALES_9071);

  private static final Map<String, Set<String>> NON_EN_EQUALS_EN_ALLOWLIST_9071 =
      new LinkedHashMap<>();

  static {
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("$.data.items", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("../sys_cx/mainpage.html", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Action", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Action ($db.action)", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Adapter", Set.of("de", "nb", "nl", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Alias", Set.of("de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Application", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Archive", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Assembler", Set.of("de", "nb", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("AsyncAPI YAML", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Backend", Set.of("de", "it", "nb", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Base URL", Set.of("nb"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Base locale", Set.of("fr", "it"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Boolean", Set.of("tr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("COMMUNITY (system)", Set.of("nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Code", Set.of("de", "fr", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Compact", Set.of("fr", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Conditions", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Content-Disposition", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Context", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Control", Set.of("es"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Cookie", Set.of("de", "es", "fr", "it", "nl", "pt", "ru", "sv", "uk", "zh-cn", "zh-tw"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("DISTINCT", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Database ($db.database)", Set.of("nb", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Date", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Date (ISO)", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Description", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Details", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Dimension", Set.of("de", "fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Direction", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Directory", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Download", Set.of("pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Effect", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Error", Set.of("es"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Expression", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Extension", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Extension FQN (Java/global/percussion/generic/sys_ToUpperCase)", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("FQN", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("File", Set.of("it"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Filter", Set.of("de", "nb", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Finder", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Flat", Set.of("nb"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("GUID", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("General", Set.of("es", "nb"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Graph", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("GraphQL SDL", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("HTTP", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("HTTP JSON", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Handler", Set.of("de", "nb"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("INLINE", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("IR version", Set.of("sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("ITEMS.NAME:asc", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Id", Set.of("it", "nl", "pl", "pt", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Image", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Interfaces", Set.of("es", "fr", "nl", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("JEXL", Set.of("bn", "de", "es", "fr", "he", "hi", "it", "nb", "nl", "pt", "sv", "te", "tr", "uk"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("JSON", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("JSON Schema", Set.of("de", "it", "nl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Java/global/percussion/assembly/htmlAssembler", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Java/global/…", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("L.ID, X.ID", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Label", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Literal", Set.of("es", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Locale", Set.of("it"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("MIME", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Message", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Mode", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("NULL", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Name", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("No", Set.of("es"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Notifications", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Occurrence", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("OpenAPI", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("OpenAPI YAML", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Operator", Set.of("de", "pl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("PK", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("PSXUserContext/User/Name", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Page", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Parameter", Set.of("de", "nb", "nl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Parameters", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Parent", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Pipe", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Pipe IR", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Pipelines", Set.of("de", "fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Pos", Set.of("de", "fr", "he", "it", "nb", "nl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Protocol", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("REGULAR", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("RSS / Atom", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Repository", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Reset", Set.of("it"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Resource", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Robots.txt", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Roles", Set.of("es"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("SELECT contentid FROM CONTENTSTATUS WHERE contentid = :id", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("SQL database", Set.of("nb", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("SQL type", Set.of("nb"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Schema", Set.of("de", "it", "nl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Section", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Selector", Set.of("es", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Sitemap XML", Set.of("de", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Sites", Set.of("fr", "nl", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Slot", Set.of("de", "it", "nl", "pl", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Slots", Set.of("de", "es", "nl", "pt", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Source", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Standard", Set.of("de", "fr", "it", "nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Start", Set.of("de", "nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Status", Set.of("de", "nb", "nl", "pl", "pt", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Stop", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Stylesheet", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Stylesheet URI", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Stylesheet href", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Stylesheets", Set.of("de"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("System", Set.of("de", "nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("TYPE == locale", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("TYPE, NAME", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Test HTML", Set.of("de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv", "tr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Test JSON", Set.of("de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv", "tr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Test XML", Set.of("de", "es", "fr", "it", "nb", "nl", "pl", "pt", "sv", "tr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Test invoke", Set.of("fr", "it"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Text", Set.of("de", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Tooltip", Set.of("de", "es", "it", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Trace", Set.of("de", "es", "fr", "it", "nl", "pl", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Transaction", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Transform", Set.of("sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Transition", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Transitions", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Type", Set.of("nb", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("UDFs", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("UI", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("URL", Set.of("bn", "de", "es", "fr", "it", "ja-jp", "nb", "nl", "pt", "sv", "te", "uk"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("USER (system)", Set.of("nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Update", Set.of("nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Updater", Set.of("de", "fr", "it", "nl"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Usage", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Validation", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Validations", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Variable", Set.of("de", "es", "fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Variant", Set.of("nb", "nl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Version", Set.of("de", "fr", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("Visible", Set.of("es", "fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("XSL source", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("YAML", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("_config.yaml", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("cms", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("file:../sys_resources/stylesheets/activeEdit.xsl", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("http://127.0.0.1/pipeline-http-fixture", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("http://127.0.0.1/pipeline-webhook-fixture", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("http://localhost/schema/content.dtd", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("https://git.example.com/org/docs.git", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("iCalendar", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("id, orderId, customerName", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("in-xform", Set.of("ar", "de", "fr", "it", "te", "uk", "zh-cn", "zh-tw"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("items", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("llms.txt", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("ltr", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("main", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("mergeMaximumAccess", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("mergeMinimumAccess", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("minutes", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("my_pipeline_app", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("otherApp/otherResource", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("out-xform", Set.of("ar", "de", "he", "it", "pl", "pt"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("pipeline-binary-fixture", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("pipeline-xsl-result-fixture", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("qty > 5", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("rtl", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("schemas/item.json", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("system", Set.of("nb", "pl", "sv"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("useMaximumAccess", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("useMinimumAccess", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("validation", Set.of("fr"));
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("{\"type\":\"object\",\"properties\":{\"id\":{\"type\":\"integer\"}}}", NON_EN_20_SET_9071);
    NON_EN_EQUALS_EN_ALLOWLIST_9071.put("{\"type\":\"object\",\"required\":[\"address\"]}", NON_EN_20_SET_9071);
  }

  /**
   * Issue #9071 integrity guard: no non-en segment in the 20 real non-en locales may
   * silently equal its en-us source. Every remaining equality must be an explicitly
   * allowlisted technical identity or cognate/loanword spelling in
   * {@link #NON_EN_EQUALS_EN_ALLOWLIST_9071} (and {@code lou} is out of scope here). The
   * guard also fails on stale allowlist entries, and pins the exact audit counts
   * (173 segments / 1,476 pairs) so a change in either direction is a conscious edit.
   */
  @Test
  public void nonEnSegmentsEqualToEn_areAllowlisted9071() throws Exception {
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));

    List<String> offenders = new ArrayList<>();
    for (Map.Entry<String, Map<String, String>> entry : segsByTuid.entrySet()) {
      Map<String, String> byLang = entry.getValue();
      String en = byLang.get("en-us");
      if (en == null || en.isBlank()) {
        continue;
      }
      Set<String> allowed = NON_EN_EQUALS_EN_ALLOWLIST_9071.get(en);
      for (String lang : NON_EN_20_LOCALES_9071) {
        String seg = byLang.get(lang);
        if (seg == null || seg.isBlank() || !seg.trim().equals(en.trim())) {
          continue;
        }
        if (allowed == null || !allowed.contains(lang)) {
          offenders.add(entry.getKey() + " [" + lang + "] segment equals en-us: " + seg);
        }
      }
    }
    for (Map.Entry<String, Set<String>> entry : NON_EN_EQUALS_EN_ALLOWLIST_9071.entrySet()) {
      Map<String, String> byLang = segsByTuid.get(PREFIX + entry.getKey());
      if (byLang == null) {
        offenders.add(PREFIX + entry.getKey() + " [missing TU for allowlist entry]");
        continue;
      }
      String en = byLang.get("en-us");
      for (String lang : entry.getValue()) {
        String seg = byLang.get(lang);
        if (seg == null || !seg.trim().equals(en == null ? "" : en.trim())) {
          offenders.add(
              PREFIX
                  + entry.getKey()
                  + " ["
                  + lang
                  + "] stale allowlist entry, segment no longer equals en-us: "
                  + seg);
        }
      }
    }
    int allowlistPairs =
        NON_EN_EQUALS_EN_ALLOWLIST_9071.values().stream().mapToInt(Set::size).sum();
    assertEquals(
        173,
        NON_EN_EQUALS_EN_ALLOWLIST_9071.size(),
        "Expected the 173 allowlisted en-us segments from the #9071 audit");
    assertEquals(
        1476,
        allowlistPairs,
        "Expected the 1,476 allowlisted non-en == en-us pairs from the #9071 audit");
    assertTrue(
        offenders.isEmpty(),
        "DeveloperUi.tmx has unallowlisted non-en == en-us segments (or stale #9071 "
            + " allowlist entries): "
            + offenders);
  }

  /**
   * Issue #9071 genuine-gap back-fill: the 28 locale pairs whose shipped segment was
   * untranslated English (for example Norwegian {@code Blank}/{@code String},
   * Ukrainian {@code Backend}/{@code Trace}, Spanish {@code Role}/{@code Transforms},
   * French {@code Nullable}/{@code Type id}) now ship the translations below, and the
   * checked-in translate cache agrees en-by-en so a pipeline re-run cannot resurrect
   * the English text. Renderings follow attested peers in this repo where they exist:
   * {@code perc.ui.profile.modern@Not set} in CmsUi supplies the es/it/pt {@code Unset}
   * forms, {@code perc.ui.publish.sections.site@Id} in CmsUi supplies the te {@code Id}
   * form, the sibling {@code Test invoke (read-only)} key supplies the ja-jp/nb/zh-cn/zh-tw
   * {@code Test invoke} forms, {@code Templates}/{@code Workflows} in this file supply the
   * pt {@code Templates & Workflows} form, and Norwegian {@code streng} is attested
   * throughout this file. The translate-shell engine returned empty responses for every
   * locale during this run (verified with direct {@code trans} calls), so the segments
   * were seeded through the same {@code i18n_translate_direct} cache/TmxFile write path
   * and are pinned here for review.
   */
  @Test
  public void genuineUntranslated9071Translations_matchTmxAndCache() throws Exception {
    String[][] cases = {
      {"(blank)", "nb", "(tom)"},
      {"Backend", "uk", "Бекенд"},
      {"Blank", "nb", "Tom"},
      {"Boolean", "sv", "Boolesk"},
      {"Id", "te", "ఐడీ"},
      {"Lookup href", "sv", "Uppslag href"},
      {"Nullable", "fr", "Peut être nul"},
      {"Role", "es", "Rol"},
      {"String", "nb", "Streng"},
      {"System Def", "nb", "Systemdefinisjon"},
      {"System Def", "sv", "Systemdefinition"},
      {"System Def", "uk", "Визначення системи"},
      {"Templates & Workflows", "pt", "Modelos e Fluxos de Trabalho"},
      {"Test invoke", "ja-jp", "テスト呼び出し"},
      {"Test invoke", "nb", "Testanrop"},
      {"Test invoke", "zh-cn", "测试调用"},
      {"Test invoke", "zh-tw", "測試調用"},
      {"Trace", "uk", "Трасування"},
      {"Transforms", "es", "Transformaciones"},
      {"Type id", "fr", "ID de type"},
      {"Type id", "nb", "Type-ID"},
      {"Type id", "nl", "Type-id"},
      {"Unassign", "it", "Annulla assegnazione"},
      {"Unset", "es", "No establecido"},
      {"Unset", "it", "Non impostato"},
      {"Unset", "pt", "Não definido"},
      {"Unset", "ru", "Не задано"},
      {"Unset", "uk", "Не задано"},
    };
    Path developerTmx = resolveDeveloperUiTmx();
    assertNotNull(developerTmx, "DeveloperUi.tmx not found");
    Map<String, Map<String, String>> segsByTuid =
        loadDeveloperSegmentsByTuid(parse(developerTmx));
    Path cacheFile = resolveTranslateCache();
    assertNotNull(cacheFile, "i18n_translate.json not found");
    Map<String, String> cached = parseFlatJsonStringMap(cacheFile);
    for (String[] c : cases) {
      String en = c[0];
      String lang = c[1];
      Map<String, String> byLang = segsByTuid.get(PREFIX + en);
      assertNotNull(byLang, "DeveloperUi.tmx missing " + PREFIX + en);
      assertEquals(en, byLang.get("en-us"), "DeveloperUi.tmx en-us segment for " + en);
      assertEquals(
          c[2],
          byLang.get(lang),
          "DeveloperUi.tmx #9071 genuine translation for " + en + " [" + lang + "]");
      assertEquals(
          c[2],
          cached.get(translateCacheKey(en, lang)),
          "i18n_translate.json #9071 cache entry for " + en + " [" + lang + "]");
    }
  }
}
