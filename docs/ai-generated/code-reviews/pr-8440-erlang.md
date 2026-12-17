# PR #8440 — Erlang independent review (Phase 10, cycle stonemonkey-20261217T162537Z)

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/8440 — "feat(developer): expanded pipeline value bindings & request-context operands (#8351)"
- Issue: #8351 (parent #1690); head `fix/issue-8351-expanded-value-bindings` @ `b21bb240c4`; base `main`
- Persona: erlang 0.1.1 (`~/.agents/skills/erlang/ERLANG.md` + `PATTERNS.md`); reviewer independent of Work implementer; no production source edited in this review.
- Verdict: **BLOCK (request-changes)** — 2 blocking findings (B1 real bug confirmed by agy + manual verification; B2 unsuppressed in-diff static-gate false positive). Do not merge until erlang-fix lands both and Erlang re-review records 0 in-diff blocking bugs + 0 in-diff agy/codex [BLOCK].

## Blocking findings (exact fixes required)

### B1 [bug] — `java.sql.Date`/`java.sql.Time` crash in in-memory date comparison (agy [BLOCK], independently verified)

- `system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:338-340`: `toInstant` calls `d.toInstant()` for any `java.util.Date`. `java.sql.Date` and `java.sql.Time` subclass `java.util.Date` and their `toInstant()` unconditionally throws `UnsupportedOperationException` (verified on JDK 25). `compareValues` (lines 318-319) calls `toInstant` on both operands of every non-null comparison, so filtering any row containing a JDBC DATE/TIME column value crashes `filterRows`.
- Fix: handle `java.sql.Date` before the generic `java.util.Date` branch via `toLocalDate().atStartOfDay(ZoneId.systemDefault()).toInstant()`; handle `java.sql.Time` via `Instant.ofEpochMilli(time.getTime())` (or return `null`); change the generic `java.util.Date` branch to `Instant.ofEpochMilli(d.getTime())`. Keep the `java.sql.Timestamp` branch first.
- Companion (same defect class): `system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java:~539` — `dateLiteral.getDate().toInstant().toString()`; use `java.time.Instant.ofEpochMilli(dateLiteral.getDate().getTime()).toString()`.
- Tests required: behavioral test in `PSPipelineFilterGroupTest` — row value `java.sql.Date.valueOf("2026-01-15")` matched by a `DATE`-typed literal `"2026-01-15"` (1 row, SKU-1), and a `java.sql.Time` row value filtering without throwing. Re-run targeted system classes + full `system` clean install; no signature change, so rest/sitemanage downstream compile is unaffected, but re-run `PSPipelineSqlPlannerValueBindingsTest` too.

### B2 [bug, static gate] — unsuppressed `paths.hardcoded_sep` false positives in new JSON test (2 in-diff blocking rows)

- `rest/src/test/java/com/percussion/rest/pipelines/PipelineFilterGroupJsonTest.java:51-52`: mkd-code-review flags the escaped quotes (`\"`) in the JSON wire-payload literal as non-portable path separators. Verified false positive (Java string escapes, not OS paths; test passes cross-platform semantics unchanged — independently re-ran: Tests run: 1, Failures: 0).
- Fix per repo suppression protocol (AGENTS.md "Review finding suppressions") and sibling precedent `PipelineUpdaterJsonTest.java:44` / `PipelineTestInvokeRequestSerialDeserialTest.java:54`: add above the `String json =` literal:
  `// mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8351, same as #7457/#7495) — JSON wire payload literal; backslashes are Java string escapes, not an OS path.`
- Record the suppression in the Erlang report + PR body (this report; PR-body section replaced below). Re-run mkd-code-review on the fixed head: expect 0 in-diff blocking bugs. Note the PR body's current "0 blocking bugs" claim came from a 19-file working-tree run and does not reproduce on committed head (26 files analyzed, 2 in-diff blocking rows).

## Erlang-fix addendum (B1+B2 fixes, ready for re-review)

- **B1 fixed** — `PSPipelineFilterGroup.toInstant`: `java.sql.Timestamp` branch kept first; `java.sql.Date` via `toLocalDate().atStartOfDay(ZoneId.systemDefault()).toInstant()`; `java.sql.Time` and generic `java.util.Date` via `Instant.ofEpochMilli(getTime())`. Companion at `PSClassicPipelineImporter.java:540` now `java.time.Instant.ofEpochMilli(dateLiteral.getDate().getTime()).toString()`. Behavioral tests added in `PSPipelineFilterGroupTest`: `filterRows_sqlDateRowMatchesDateLiteral` (sql.Date row `2026-01-15` vs DATE literal, 1 row SKU-1) and `filterRows_sqlTimeRowFiltersWithoutThrowing` (sql.Time row filters without throwing, 1 row SKU-1); class now 13 tests.
- **B2 fixed (suppression recorded per AGENTS.md suppression contract)** — `rest/src/test/java/com/percussion/rest/pipelines/PipelineFilterGroupJsonTest.java`: added `// mkd-code-review[paths.hardcoded_sep]: adjudicated intentional (issue #8351, same as #7457/#7495) — JSON wire payload literal; backslashes are Java string escapes, not an OS path.` above the JSON literal (rule-id `paths.hardcoded_sep` matches the flagged rule and sibling precedent `PipelineUpdaterJsonTest.java:44` / `PipelineTestInvokeRequestSerialDeserialTest.java:54`). The concatenated literal was collapsed to a single line (same precedent shape) because the analyzer only honors a suppression immediately above the flagged line — with concatenation the flagged continuation lines sat below the window and still blocked; the single-line form is suppressed and the test is unchanged semantically.
- **Machine gate re-run (erlang-fix, pre-commit, sanitized):** `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` on the fix diff → **0 blocking bugs**, recommendation approve, 18 findings (8 in-diff, all preexisting complexity suggestions), B2 file no longer flagged.
- **Build evidence (JDK 25, no `-DskipTests`):** `cd system && ../mvnw package` → BUILD SUCCESS, Tests run: 3571, Failures: 0, Errors: 0, Skipped: 265 (3569 prior + 2 new B1 tests; preexisting unrelated javadoc report error in `AssemblyWsWrapper`, no warnings in changed files). `cd rest && ../mvnw package` → BUILD SUCCESS, Tests run: 2235, Failures: 0, Errors: 0. `projects/sitemanage` unchanged by these fixes (no signature change) — not re-run, disclosed here and in the PR mitigation comment.
- Scope held: no spec-exercised paths changed (C5 timing acceptance stands); the 3 agy [NON-BLOCKING] items and complexity residuals (#8441/#8446/#8447) remain residuals, untouched.

## Non-blocking agy notes (recorded, not gating)

- `PipelineDetailPanel.tsx` `onKindChange` leaves stale `rightValues` when switching away from COLLECTION (inert at runtime); closed USER_CONTEXT/CMS_ITEM_STATUS catalogs do not list every server-valid key (`communities`, `CONTENTSTATUS.TITLE`) — UI select visual fallback only, server accepts any valid key via API/import.
- `PSPipelineValueCoercion.normalizeCgiHeaderName` does not re-capitalize after `-` (`X-QA-Type` -> `X-qa-type`); harmless because header lookup is case-insensitive.
- In-diff/preexisting `complexity.cognitive` suggestion rows: filed as residuals (below), not blocking.

## C1–C5 verification (against diff + independent spot-checks)

- C1 modules: diff touches system, rest, projects/sitemanage, WebUI, modules/perc-i18n (+ perc-qa-automation spec, product-docs). PR body lists all five Maven modules with standalone clean-install evidence (system 3569, rest 2235, sitemanage 5351, perc-i18n 115, WebUI Java 136 + Vitest). Independent Erlang spot-checks on final head `b21bb240c4` (JDK 25): rest `PipelineFilterGroupJsonTest` 1/1 green; system `PSPipelineSqlPlannerValueBindingsTest` (9) + `PSClassicPipelineImporterValueBindingsTest` (2) + `PSPipelineFilterGroupTest` (11) + runtime cache-key test (1) = 23/23 green; sitemanage 4 new `PipelinesAdaptorTest` trusted-context tests green. No new warnings attributable to the diff observed in spot-check output (warnings seen are preexisting in unrelated `PSQueryJoinerTest`).
- C2 API shape: additive only — new IR/DTO fields + constants, `PipelineExecuteRequest` context maps, retained public `filterRows(group, rows, Map)` overload; no public signature removals. `IPipelinesAdaptor` unchanged; preexisting `TestPipelinesAdaptor` Spring stub on rest classpath remains sufficient (no new injectable bean; adaptor reuses existing injected `userService`). OpenAPI execute-request schema omits the new context fields correctly (they are server-populated, discarded from wire).
- C3 evidence in PR body: structured Build evidence section present; after B1/B2 fixes erlang-fix must append its re-run evidence and correct the stale Erlang claim in the Pre-push section (replaced by this review).
- C5 UI live proof: Tier F Playwright pass claimed (1 passed, console/server-log clean, screenshot committed). Timing disclosure judged **adequate, no re-proof BLOCK**: the confirmation run exercised COLLECTION IN + HEADER + NUMBER literal on the in-memory HTTP-fixture path with JSON string rows. Round-2/3 + B1-fix changes touch paths the spec does not exercise behaviorally — query-cache keying (single execute; key now includes context), `LocalDateTime`/`OffsetDateTime` compare (spec uses no DATE), canonical classic-literal import (UI-authored spec), blank-literal SQL omit (SQL planner; spec is in-memory with non-blank values), frontend NUMBER/BOOLEAN validation (spec predicates valid under both; logic covered by green Vitest), and B1 `java.sql.Date` handling (spec rows are JSON strings; new unit test required by B1 covers the fixed path). Full unit suites on final code cover the changed paths more precisely than a spec re-run. If erlang-fix changes any spec-exercised path beyond these, re-review must re-judge.
- Security: SQL planner binds every context/literal/collection element as JDBC `?` parameters (one per IN element, values never concatenated — behavioral tests assert SQL text excludes values); adaptor overwrites all four trusted maps from session/servlet request on both `execute` and `testInvoke` (spoof test green); credential headers excluded (test green); query-cache key includes immutable copies of all four maps (cross-user poisoning test green); missing context fails closed unless `omitWhenNull`.
- Cross-platform: no OS path construction in diff (NIO `Path`/`Paths.get(varargs)` in TMX test; `/` only in logical header/CGI names and URLs). Copyright: all new source files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.` + Apache block (verified per added file). TMX parity: 3 new DeveloperUi keys + structural parity test. Product docs: `product-docs/8.2/admin/developer-pipelines.md` expanded-bindings section added. Playwright spec: surface-filtered, console-clean guards, reload persistence assertions.

## CI checks (head `b21bb240c4`, snapshot at review)

All required-style checks SUCCESS/SKIPPED as designed: CodeQL pass (java-kotlin + javascript-typescript analyzes SUCCESS), product-docs build smoke SUCCESS, signed-commits SUCCESS, QA wiring SUCCESS; Windows JDK 25 opt-in + live Playwright jobs SKIPPED (not required gates). No failing checks. `MERGEABLE`, `REVIEW_REQUIRED`, 0 review threads.

## Residuals filed (non-blocking, cap 100)

- https://github.com/intersoftdatalabs-in/percussioncms/issues/8441 — comment appended: refreshed preexisting rows `clientNodeError` (pipelineFilterGroup.ts:109, 45/40), `mapReplacement` (PSClassicPipelineImporter.java:469, 177/36), `validateNode` (PSPipelineFilterGroup.java:57, 47/52).
- https://github.com/intersoftdatalabs-in/percussioncms/issues/8446 — comment appended: sitemanage `testInvoke` (PipelinesAdaptor.java:814, preexisting, 16/17) + `populateTrustedContext` (PipelinesAdaptor.java:890, in-diff suggestion, 16/16).
- https://github.com/intersoftdatalabs-in/percussioncms/issues/8447 — new: `Residual: system: complexity.cognitive` (p8) — `planGeneratedSelect` (preexisting) + in-diff suggestions in `PSPipelineSqlPlanner`/`PSPipelineFilterGroup`/`PSPipelineValueCoercion`.

## Summary

Machine analysis found **20** finding(s) (5 suppressed), **2** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 10 finding(s); preexisting: 10
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 2
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/pipelines/PipelineFilterGroupJsonTest.java:51 (in-diff)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 51)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: rest/src/test/java/com/percussion/rest/pipelines/PipelineFilterGroupJsonTest.java:52 (in-diff)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 52)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:109 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `clientNodeError` cognitive=45 (max 15), cyclomatic=40 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java:469 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapReplacement` cognitive=177 (max 15), cyclomatic=36 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:57 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNode` cognitive=47 (max 15), cyclomatic=52 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:814 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `testInvoke` cognitive=16 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:890 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `populateTrustedContext` cognitive=16 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:194 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `matches` cognitive=26 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:241 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `matchPredicate` cognitive=16 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:334 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toInstant` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 11 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java:71 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `coerce` cognitive=15 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 12 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java:147 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resolveValues` cognitive=21 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 13 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java:210 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `flattenInto` cognitive=20 (max 15), cyclomatic=13 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 14 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:910 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `planGeneratedSelect` cognitive=30 (max 15), cyclomatic=24 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 15 -- Severity: suggestion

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

### LLM review (agy / gemini-pro-orchestrator-neon)

### Review Summary (`git diff origin/main...HEAD`)

#### `[BLOCK]`
- **[PSPipelineFilterGroup.java:338-340](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java#L338-L340)**: `toInstant(Object)` calls `d.toInstant()` for any `java.util.Date`. Both `java.sql.Date` and `java.sql.Time` subclass `java.util.Date` and override `toInstant()` to unconditionally throw `UnsupportedOperationException`. Because `compareValues` invokes `toInstant(left)` and `toInstant(right)` on every non-null comparison, filtering any row containing a `java.sql.Date` (e.g. a JDBC `DATE` column) or `java.sql.Time` will crash `PSPipelineFilterGroup.filterRows(...)` with `UnsupportedOperationException`.
  - **Fix**: Handle `java.sql.Date` explicitly via `sqlDate.toLocalDate().atStartOfDay(java.time.ZoneId.systemDefault()).toInstant()` (matching `LocalDate` and `PSPipelineValueCoercion.toTimestamp`), avoid `d.toInstant()` on `java.sql.Time` (return `null` or `Instant.ofEpochMilli(d.getTime())`), and use `java.time.Instant.ofEpochMilli(d.getTime())` for other `java.util.Date` instances. Add a unit test in `PSPipelineFilterGroupTest` covering a `java.sql.Date` row value against a `DATE`-typed literal.

#### `[NON-BLOCKING]`
- **[PSClassicPipelineImporter.java:539-540](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java#L539-L540)**: `dateLiteral.getDate().toInstant().toString()` would similarly throw if a `PSDateLiteral` were constructed programmatically with a `java.sql.Date`; `java.time.Instant.ofEpochMilli(dateLiteral.getDate().getTime()).toString()` is safer.
- **[PipelineDetailPanel.tsx:238-267](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L238-L267)**: `onKindChange` leaves stale `rightValues` on the node when switching away from `COLLECTION` to another kind (ignored at runtime, but persists unused JSON). Also, `USER_CONTEXT` and `CMS_ITEM_STATUS` use closed `<select>` catalogs (`FILTER_USER_CONTEXT_KEYS` / `FILTER_CMS_ITEM_STATUS_REFS`), so valid server-supported keys outside those lists (e.g. `communities`, `CONTENTSTATUS.TITLE`) visually fall back to the first option in the dropdown.
- **[PSPipelineValueCoercion.java:283-303](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineValueCoercion.java#L283-L303)**: `normalizeCgiHeaderName` only re-capitalizes after `_`, not `-`, so an already-hyphenated name like `X-QA-Type` normalizes to `X-qa-type` (harmless for lookup since `lookupHeader` is case-insensitive).

#### Checked & Clean
- Trusted context overwrite & credential-header filtering in [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java), and `sys_ContentItemStatus` attribute extraction matches `PSContentItemStatusExtractor`.
- Cache key isolation in [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java) (full immutable copies of all four trusted context maps).
- Parameterized JDBC binding in [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-a/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java), REST DTO serialization, TMX i18n keys + test, Playwright E2E spec, product docs, copyright headers, and cross-platform path handling.
