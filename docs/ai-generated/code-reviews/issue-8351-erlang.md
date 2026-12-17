# Issue #8351 — pre-push code review (Erlang static gate + agy LLM review)

Sanitized outputs. Static gate: mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only (0 blocking bugs). LLM rounds: agy --mode plan (gemini-pro-orchestrator-neon); round-1/2/3 [BLOCK] findings were fixed and re-verified with targeted/full suites (see PR body). Final agy round-3 non-blocking notes addressed (cache-key immutable maps, BOOLEAN collection validation).

## Summary

Machine analysis found **15** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 19 analyzed
- In-diff: 5 finding(s); preexisting: 10
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:109 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `clientNodeError` cognitive=45 (max 15), cyclomatic=40 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java:469 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapReplacement` cognitive=177 (max 15), cyclomatic=36 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:57 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNode` cognitive=47 (max 15), cyclomatic=52 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:814 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `testInvoke` cognitive=16 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:890 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `populateTrustedContext` cognitive=16 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:194 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `matches` cognitive=26 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:241 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `matchPredicate` cognitive=16 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:334 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toInstant` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:910 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `planGeneratedSelect` cognitive=30 (max 15), cyclomatic=24 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1378 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `compileWherePredicate` cognitive=20 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1136` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1790` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:83` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:93` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:1525` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>

---

## LLM review (agy / gemini-pro-orchestrator-neon) — round 1 [BLOCKs fixed]

Note: `git diff origin/main...HEAD` is empty because `HEAD` is at `origin/main` (`ecb1b48c9d`) and all changes are currently uncommitted in the working tree (19 modified files + 7 untracked files). The review below covers the full working-tree diff and untracked files against `origin/main`.

### [BLOCK]

1. **[PSClassicPipelineImporter.java:496-499](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java#L496-L499) (and [L543-L546](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java#L543-L546)) / [PipelinesAdaptor.java:970-994](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L970-L994)** — Imported classic `<PSXCgiVariable>` bindings cannot resolve at runtime. Classic apps use CGI names like `HTTP_HOST`, `HTTP_USER_AGENT`, or `HTTP_X_QA_TYPE`, which the importer writes verbatim as `KIND_HEADER` (`right = "HTTP_X_QA_TYPE"`). `PipelinesAdaptor.trustedHeaders` only stores raw servlet header names (`Host`, `User-Agent`, `X-QA-Type`), and `PSPipelineValueCoercion.resolveValues` only performs exact case-insensitive lookup, so every imported `HTTP_*` CGI variable misses and fails closed at runtime. Normalize `HTTP_*` CGI names to HTTP header names on import (or resolve `HTTP_<FOO_BAR>` aliases against `<FOO-BAR>` headers) and add an end-to-end test.

2. **[PSPipelineFilterGroup.java:264-279](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L264-L279)** — Regression in `omitWhenNull` for blank `LITERAL` predicates. For a non-null blank literal (`""` or `"   "`), `PSPipelineValueCoercion.resolveValues` returns a non-empty 1-element list (`[""]`), so `if (values.isEmpty())` at line 266 is skipped and the `literalBlank` / `omitWhenNull` handling at lines 268–276 is never reached. Previously, a blank literal with `omitWhenNull=true` returned `null` (omitting the predicate); now it evaluates `compare(leftVal, op, "")`.

3. **[PSPipelineFilterGroup.java:304-320](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L304-L320)** — `DATE` typed literals break in-memory comparison in `compareValues`, and `DATE`/`BOOLEAN` coercion paths lack behavioral tests. `PSPipelineValueCoercion.coerce` turns `DATE` literals (e.g. `"2026-01-15"`) into `java.sql.Timestamp` (`"2026-01-15 00:00:00.0"`), but `compareValues` has no temporal comparison branch and falls back to `stringify(left).compareTo(stringify(right))`. Matching an ISO date string `"2026-01-15"` in a row against a `DATE`-typed literal `"2026-01-15"` fails (`"2026-01-15"` != `"2026-01-15 00:00:00.0"`). Add temporal comparison support in `compareValues` and add behavioral unit tests for `DATE` and `BOOLEAN` coercion in [PSPipelineFilterGroupTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineFilterGroupTest.java) and [PSPipelineSqlPlannerValueBindingsTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/sql/PSPipelineSqlPlannerValueBindingsTest.java).

4. **[PipelineDetailPanel.tsx:291-305](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L291-L305)** — The `COLLECTION` values `<input>` cannot be typed into interactively. On every `onChange`, it runs `.split(",").map(v => v.trim()).filter(v => v.length > 0)` and re-renders `value={(node.rightValues || []).join(", ")}`. Typing `,` or a space at the end of a token is immediately stripped and overwritten, so a user cannot enter a second value (or a value containing spaces); Playwright only passed because `.fill()` replaces the entire string at once. Maintain raw input text (or parse on blur / preserve trailing delimiters) while editing.

5. **[pipelineFilterGroup.ts:158-168](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/pipelineFilterGroup.ts#L158-L168) and [PipelineDetailPanel.tsx:223-241](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L223-L241)** — Stale hidden `valueType` permanently blocks saving after switching `rightKind`. `onKindChange` does not clear `valueType` when switching away from `LITERAL`/`COLLECTION` (e.g., to `HEADER`, `PARAM`, `USER_CONTEXT`, `COOKIE`, or `CMS_ITEM_STATUS`), while `showsValueType` hides the `Literal type` `<select>`. Then `clientNodeError` still runs the `valueType === "NUMBER"` check against `node.right` (now a header/param/key name like `X-QA-Name`), returning `"Filter predicate NUMBER literal is not numeric"` with no visible control to clear `valueType`. Scope `valueType` validation in `clientNodeError` to `LITERAL`/`COLLECTION` and clear `valueType` in `onKindChange` when switching to non-literal kinds.

---

### [NON-BLOCKING]

1. **[PipelineDetailPanel.tsx:223-241](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L223-L241)** — Switching `rightKind` from `LITERAL` to `COLLECTION` leaves the previous `node.right` intact; if the user clears `rightValues`, both client validation and backend `resolveValues` treat the stale `node.right` as a source parameter name. Clearing `right: undefined` on switch to `COLLECTION` (or when editing `rightValues`) avoids unintended fallback.
2. **[PipelineDetailPanel.tsx:254-362](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L254-L362)** — `FilterPredicateRow` reuses identical `aria-label` strings across the root and nested predicate rows; previously the nested rows appended the row index (`${DEV_MSG.PIPE_FILTER_COLUMN} ${i + 1}`) for distinct accessible names.
3. **[PSPipelineValueCoercion.java:141-147](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java#L141-L147) and [L260-L273](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java#L260-L273)** — `hasValue` and `containsIgnoreCase` are unused dead helpers in the diff.
4. **[PipelinesAdaptorTest.java:438-473](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L438-L473)** — Consider adding direct unit tests for `trustedHeaders` credential-header exclusion (`Authorization`, `Cookie`, `Set-Cookie`, `Proxy-Authorization`) and `cmsItemStatusFromDocument`.

## LLM review (agy) — round 2 [BLOCKs fixed]

Note: `git diff origin/main...HEAD` was empty because `HEAD` currently points to `origin/main` (`ecb1b48c9d`) and all `#8351` changes are uncommitted in the working tree (19 modified files + 7 untracked files). The findings below are from reviewing that full working-tree diff and all untracked files against `origin/main`.

### `[BLOCK]`

1. **[PSPipelineRuntimeService.java:830-855](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L830-L855)** (with [PSPipelineRuntimeService.java:338-371](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L338-L371) and [PSPipelineRuntimeService.java:1117](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L1117)) — **Cross-user / cross-request cache poisoning on cached queries using trusted context bindings.**
   `buildQueryCacheKey` only keys cached `"query"` and `"http-query"` responses on `(appName, resourceName, fingerprint, params, additionalKeys)` and ignores `req.getUserContext()`, `req.getHeaders()`, `req.getCookies()`, and `req.getCmsItemStatus()`. Because this change enables `USER_CONTEXT`, `HEADER`, `COOKIE`, and `CMS_ITEM_STATUS` predicates in both SQL (`PSPipelineSqlPlanner`) and HTTP (`PSPipelineFilterGroup`) execution, a cached query resource that filters on any of those bindings will return User A's / Request A's rows to User B / Request B.
   **Fix:** Include the trusted context maps (or bypass query caching when the resource's selector `whereClauses`/`filterGroup` references a request-context kind) in `QueryCacheKey`, and add a behavioral unit test proving requests with distinct `userContext`/`headers`/`cookies`/`cmsItemStatus` do not share a cached result.

2. **[PSClassicPipelineImporter.java:525-532](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java#L525-L532)** — **Imported `PSNumericLiteral` and `PSDateLiteral` use formatted `getValueText()` instead of canonical values, breaking execution coercion.**
   `PSDateLiteral.getValueText()` formats with its `FastDateFormat` (e.g., `MM/dd/yyyy` → `"01/15/2026"`) and `PSNumericLiteral.getValueText()` formats with its `DecimalFormat` (e.g., `"1,000.50"`). `PSPipelineValueCoercion.coerce` strictly parses ISO-8601 dates and plain `BigDecimal` strings, so classic XML Applications with non-ISO date formats or grouped/formatted numeric literals will import with `valueType=DATE`/`NUMBER` and then fail at runtime with `PSPipelineIrException`.
   **Fix:** Extract canonical values from `((PSNumericLiteral) value).getNumber().toPlainString()` and `((PSDateLiteral) value).getDate().toInstant().toString()` (falling back to `getValueText()` only if null), and add unit tests in [PSClassicPipelineImporterValueBindingsTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/PSClassicPipelineImporterValueBindingsTest.java) covering a non-ISO `PSDateLiteral` and a formatted `PSNumericLiteral`.

3. **[PSPipelineFilterGroup.java:350-364](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L350-L364)** — **`toInstant` omits `LocalDateTime` and `OffsetDateTime` parsing supported by `PSPipelineValueCoercion.toTimestamp`, breaking in-memory `DATE` comparisons.**
   `PSPipelineValueCoercion.toTimestamp` coerces ISO `Instant`, `OffsetDateTime`, `LocalDateTime`, and `LocalDate` literals to `java.sql.Timestamp`, but `PSPipelineFilterGroup.toInstant` only attempts `Instant.parse` and `LocalDate.parse`. When a `DATE`-typed literal like `"2026-01-15T10:30:00"` (or `"+02:00"`) is compared against a row containing `"2026-01-15T10:30:00"`, `toInstant(left)` returns `null` and `compareValues` falls back to `String.compareTo` against `Timestamp.toString()` (`"2026-01-15 10:30:00.0"`), causing equal date-times to fail to match.
   **Fix:** Parse `OffsetDateTime` and `LocalDateTime` in `toInstant` (matching `PSPipelineValueCoercion.toTimestamp`) and add a behavioral test in [PSPipelineFilterGroupTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineFilterGroupTest.java).

---

### `[NON-BLOCKING]`

1. **[PSPipelineValueCoercion.java:162-170](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java#L162-L170)** — `KIND_COLLECTION` checks `declared != null && !declared.isEmpty()` and only skips `null` elements, whereas `PSPipelineFilterGroup.validateNode` checks `anyMatch(v -> v != null && !v.isBlank())`. A `rightValues` list containing only blank/null entries alongside a `right` param name passes validation but blocks fallback to the param and binds blank strings (or fails numeric/date coercion). Filter blank entries before deciding whether declared values are present.
2. **[PSPipelineValueCoercion.java:205-209](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java#L205-L209)** — Dead private overload `flattenInto(List<Object>, Object, WhereClauseIr, boolean)` is unused and can be removed.
3. **[pipelineFilterGroup.ts:158-171](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/pipelineFilterGroup.ts#L158-L171)** — When `rightKind === "COLLECTION"` uses a source param name (`rightValues` empty, `node.right` set) with `valueType === "NUMBER"`, `clientNodeError` validates `node.right` as a numeric literal and rejects the parameter name. Only validate declared `rightValues` for `COLLECTION`.

## LLM review (agy) — round 3 [BLOCKs fixed]

Note: `git diff origin/main...HEAD` is empty because `HEAD` matches `origin/main` (`ecb1b48c9d`); all changes are currently uncommitted in the working tree (20 modified files + 7 untracked files). The findings below cover the full working-tree diff and untracked files against `origin/main`.

### Findings

1. **`[BLOCK]`** [PSClassicPipelineImporterValueBindingsTest.java:264](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/PSClassicPipelineImporterValueBindingsTest.java#L264) — Timezone-dependent assertion in `importClassic_formattedLiteralsImportCanonicalValues`.
   - `PSDateLiteral.fromXml` parses `<date>01/15/2026</date>` with `FastDateFormat.getInstance("MM/dd/yyyy")` in the JVM's default timezone, and `PSClassicPipelineImporter` serializes it via `dateLiteral.getDate().toInstant().toString()`.
   - On any host/CI runner east of UTC (e.g., `Asia/Kolkata` UTC+5:30 or `Europe/Berlin` UTC+1), local midnight `2026-01-15 00:00` converts to `2026-01-14T...Z`, so `assertEquals("2026-01-15T", clauses.get(1).getRight().substring(0, 11))` will deterministically fail.
   - **Fix:** Assert `Instant.parse(clauses.get(1).getRight())` equals `LocalDate.of(2026, 1, 15).atStartOfDay(ZoneId.systemDefault()).toInstant()` (and optionally verify `PSPipelineValueCoercion.coerce(..., WhereClauseIr.TYPE_DATE)` succeeds).

2. **`[BLOCK]`** [PSPipelineSqlPlanner.java:1491-1504](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1491-L1504) — Blank `LITERAL` with `omitWhenNull = true` is not omitted on the SQL planning path and fails coercion when `valueType` is non-`STRING`.
   - `PSPipelineFilterGroup.validate` accepts a predicate with `rightKind = LITERAL`, blank `right`, and `omitWhenNull = true`, and the in-memory evaluator ([PSPipelineFilterGroup.java:266-272](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L266-L272)) omits it.
   - In `compileBindablePredicate`, `PSPipelineValueCoercion.resolveValues(clause, request)` treats a blank string `""`/`"  "` as a non-null literal and either returns `List.of("  ")` (so `values.isEmpty()` is `false` and SQL binds `"  "` instead of omitting the predicate) or throws `PSPipelineIrException` during `coerce` when `valueType` is `NUMBER`/`BOOLEAN`/`DATE`.
   - **Fix:** Short-circuit `WhereClauseIr.KIND_LITERAL.equals(rightKind) && clause.isOmitWhenNull() && (clause.getRight() == null || clause.getRight().isBlank())` to return `null` before calling `resolveValues`, and add a regression test in [PSPipelineSqlPlannerValueBindingsTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/src/test/java/com/percussion/services/pipeline/sql/PSPipelineSqlPlannerValueBindingsTest.java).

3. **`[NON-BLOCKING]`** [PSPipelineRuntimeService.java:92](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L92) and [PSPipelineRuntimeService.java:852-854](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L852-L854) — `QueryCacheKey` keys trusted request context by a 32-bit `int` hash (`Objects.hash(...)`) rather than immutable map copies (unlike `params` on line 90). Storing immutable copies of the four context maps in the cache key avoids any theoretical hash-collision cross-user cache hit.

4. **`[NON-BLOCKING]`** [pipelineFilterGroup.ts:174-179](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/pipelineFilterGroup.ts#L174-L179) — Client-side `BOOLEAN` validation only checks `rightKind === "LITERAL"` (not `COLLECTION`, unlike `NUMBER` on lines 158-173). Server-side `PSPipelineValueCoercion.coerce` still fails closed at execution time.
