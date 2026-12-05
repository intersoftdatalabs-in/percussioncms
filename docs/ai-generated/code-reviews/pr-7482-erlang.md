# Erlang review — PR #7482 (BLOCK)

**Status: BLOCKED — do not merge.** One verified in-diff [P1] (wrong bind VALUE on
persisted-key alias collision). Host: dispatch `erlang-fix`, then one re-review.

- PR: #7482 — "fix(pipeline): execute falls back to persisted updater key columns (#7477)",
  branch `fix/issue-7477-updater-exec-fallback`, head `22fe5a303b`, base `origin/main`.
- Reviewer: Erlang (independent third eye; not the Work implementer). Persona: erlang 0.1.1.
- Engine: mkd-code-review 0.6.0, pack `percussion`, `--gate advisory --machine-only`
  (machine-only per operator direction 2026-11-22: no Ollama, no paid fallbacks, no
  `--require-llm`). LLM reviewer: Codex CLI (`codex review --base origin/main`,
  `model_reasoning_effort=medium`). Scope: Base origin/main, Head `22fe5a303b`, 6 files.
- Inline finding posted: PR review comment 4747058449 on
  `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:512`
  (same-login author identity, so REQUEST_CHANGES review event is rejected by GitHub;
  finding recorded as an inline comment instead — still a BLOCK verdict, no merge).

## Recommendation

**BLOCK** — one real in-diff [P1] (Codex, confirmed by Erlang against the code):
persisted backend keys resolve the correct WHERE *column* after `22fe5a303b`, but
`resolveKeyValue` / `hasKeyPresent` still re-resolve through the 3-namespace alias
matcher and can bind the wrong mapping's *value*. Wrong-row UPDATE / multi-row DELETE
= data-loss footgun = hard BLOCK under the strict gate.

## Gate

- Blocking bugs: 1 (Codex [P1] below, verified in code).
- Missing behavioral tests: none for the claimed behavior (11 new planner + live-H2
  execute tests, all behavioral SQL/row-count assertions) — but the alias-collision
  tests assert SQL text only, not binds, so they miss this [P1] (fix must extend them).
- Non-portable paths: none (4 preexisting `paths.hardcoded_sep` rows adjudicated false
  positives — see Adjudication).
- Change-class closure: complete (planner + tests + dev-doc + 2 product-docs pages).

## Issues

### Machine findings (sanitized CLI output)

Machine analysis found **7** finding(s), **2** blocking bug(s). LLM skipped
(machine_only_mode). In-diff: 3 finding(s); preexisting: 4.

- `PSPipelineSqlPlanner.java` (preexisting) `paths.hardcoded_sep` — FALSE POSITIVE.
- `PSPipelineRuntimeServiceTest.java` (preexisting, x3) `paths.hardcoded_sep` — FALSE POSITIVES.
- `PSPipelineSqlPlanner.java` (in-diff) `complexity.cognitive`: `planUpdates` cognitive=32
  (max 15) — maintainability only, residual #7487 (already open, reused).
- `PSPipelineSqlPlanner.java` (in-diff) `complexity.cognitive`: `planDeletes` cognitive=32 —
  maintainability only, residual #7488 (already open, reused).
- `PSPipelineSqlPlanner.java` (in-diff) `complexity.cognitive` suggestion: `resolveKeySpec`
  cognitive=29 — maintainability only, residual #7489 (already open, reused).

### Codex review

> Persisted keys select the correct SQL columns but can still bind values from unrelated
> mappings, causing incorrect UPDATE or DELETE targeting.
>
> - [P1] Preserve backend-column identity when resolving key values —
>   `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:509-515`
>   When a persisted key collides with another mapping's document/JSON alias, this resolves
>   the WHERE column correctly, but `resolveKeyValue` and `hasKeyPresent` subsequently call
>   `findMappingForParam` and select the alias-owning mapping again. For example, with mappings
>   `NAME -> T.STATUS` and `Id -> T.NAME`, persisted key `NAME`, and row
>   `{STATUS: "active", Id: "wf1"}`, the predicate becomes `WHERE "NAME" = 'active'` instead
>   of targeting `wf1`. UPDATE and DELETE can therefore affect the wrong records. Carry the
>   backend-column mapping through value/presence resolution and extend the collision tests to
>   assert bound parameters, not just SQL column names.

### Erlang adjudication

- **Codex [P1] is REAL and in-diff — BLOCKS.** Verified in code: `findMappingForParam`
  matches against `m.column`, `m.jsonField`, and `m.documentField` in mapping-list order;
  `resolveKeyValue` (~line 614) and `hasKeyPresent` (~line 640) both use it to re-resolve
  the already-column-correct persisted key. A persisted key colliding with an earlier
  mapping's document/JSON alias therefore binds the alias owner's row value while emitting
  the correct column — `WHERE <right-col> = <wrong-value>`. The `22fe5a303b` collision
  tests only assert the SQL string, never `plan.getBinds()`, and their rows use backend
  keys that coincide across the colliding mappings, so they pass despite the mis-bind.
  This fallback path is new in this PR (persisted keys previously never reached key
  resolution), so the exposure is in-diff even though the matcher quirk predates it.
  Scoped fix (per Codex): carry the backend-column `ColumnMapping` through to
  value/presence resolution; extend both collision tests to assert bind values.
  Request-key behavior stays untouched.
- **Machine complexity "bugs" do NOT block.** `planUpdates`/`planDeletes` were already
  complex; the slice added fallback branches while extracting helpers. No behavior defect
  rides with the complexity. Already tracked: #7487 / #7488 / #7489 (reused, no dupes).
- **Machine `paths.hardcoded_sep` rows are FALSE POSITIVES, no residuals:** SQL identifier
  quoting (`"\"" + ident + "\""`), SQL DDL string concatenations, and a JSON string
  literal — no OS-path join in any of them (PATTERNS.md FP guards: SQL/URL/JSON text is
  not an OS path).
- Precedence request > persisted > params, bare-name persisted matching, and fail-closed
  guards spot-checked against the code and tests: sound as far as they go; the gap is
  strictly the value/presence re-resolution above.

## Build evidence (spot-check, not re-run)

- PR claims `cd system && ../mvnw clean install` (JDK 21) → BUILD SUCCESS, Tests run:
  3278, Failures: 0, Errors: 0, Skipped: 265; `PSPipelineRuntimeServiceTest`: 47 tests
  green. Plausible (test count grew with the 11 new tests; suite green is consistent
  with checks passing). Not re-run here — Cycle verify covers the tip later.
- Required checks on the PR are green (CodeQL, Analyze java-kotlin, product-docs smoke,
  signed-commits); `mergeStateStatus` is BLOCKED on the open review requirement, which
  this BLOCK verdict sustains. No `--admin` merge.

## Residuals

- Reused (already open, not re-filed): #7487, #7488, #7489 (in-diff complexity).
- New issues filed this run: none (no other genuine qualifying rows).
