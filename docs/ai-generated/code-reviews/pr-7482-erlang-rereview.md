# Erlang re-review — PR #7482 (Fixes #7477), head `22fe5a303b`

- Reviewer: Erlang (independent third eye; not the Work implementer). Persona: erlang 0.1.1.
- Engine: mkd-code-review 0.6.0, pack `percussion`, `--gate advisory --machine-only`
  (machine-only per operator direction 2026-11-22). LLM reviewer: Codex CLI
  (`codex review --base origin/main`, `model_reasoning_effort=medium`, gpt-6.1-sol).
- Scope: Base origin/main, Head `22fe5a303b` (`fix/issue-7477-updater-exec-fallback`), 6 files.
- Verdict: **BLOCKED — request-changes. Do NOT merge.**
- Prior pass BLOCKED on Codex [P1] (persisted-key wrong-mapping WHERE footgun). The fix agent
  introduced `findMappingForBackendColumn` (commit `22fe5a303b`, signed, no force).

## Static gate: clean (0 real in-diff bugs)

Machine-only CLI at head reports the same 7 findings as the base commit — no new findings
from the fix commit:

- 4× preexisting `paths.hardcoded_sep` (planner:1532, test:81/89/1300): all adjudicated
  FALSE POSITIVES — SQL `"` identifier quoting, SQL DDL string literals, one JSON literal.
  No filesystem path joins. No residuals filed (noise).
- 3× in-diff `complexity.cognitive` (`planUpdates` 32, `planDeletes` 32, `resolveKeySpec` 29):
  maintainability only, no behavior defect. Already tracked as residuals #7487/#7488/#7489
  (p8, tech-debt). Do NOT block. None re-filed (dedupe hit).

## Prior [P1]: CLOSED

Verified in code: `findMappingForBackendColumn` matches `m.column` only (case-insensitive);
`ColumnMapping.column` is the bare last-segment column (`parseBackendColumn`), so a persisted
key colliding with another mapping's document/json alias binds its own column's mapping.
Collision regression tests on both plan paths assert `WHERE "NAME"` and exclude `"STATUS"`;
unknown-persisted-key fail-closed tested on both paths; qualified `ALIAS.COLUMN` bare-name
normalization tested. Request-key path untouched. The Work claim (collision tests fail
pre-fix, pass post-fix; `system` clean install 3278 tests / 0 failures) is uncontested.

## New Codex [P1]: BLOCKS (real, in-diff)

> Preserve backend-only mapping lookup when resolving key values —
> `PSPipelineSqlPlanner.java:561-564`. `resolveKeyValue` and `hasKeyPresent` use
> `findMappingForParam`, selecting the alias owner again … DELETE binds
> `WHERE "NAME" = 'active'` instead of `'wf1'` … carry the resolved backend mapping
> through value/presence resolution, and assert bind values in the collision tests.

Erlang trace confirms: `collectKeyColumns` (backend-only) stores `match.column` in
`KeySpec.orderedKeyColumns` (WHERE column correct), but per-row `resolveKeyValue` /
`hasKeyPresent` re-resolve that column via `findMappingForParam`, which returns the FIRST
mapping matching column/jsonField/documentField in list order — the alias owner, not the
column owner. `findValue` then reads the alias owner's row key and binds it to the true
column. When the row carries no value for the true column at all, this binds a foreign
value instead of failing closed ("row missing key column value for WHERE") — the
fail-closed guard is defeated in collision configurations. Existing collision tests pass
only because they assert SQL text, not bind values, and their row shape resolves the right
value through the wrong mapping by coincidence. The inconsistency is reachable only via
this PR's new fallback path → in-diff. Data-loss footgun → hard BLOCK. No second fix this
run per cycle direction; host records blocked.

## Cross-platform checklist

No file I/O or path construction in the diff (SQL planning strings + unit tests). Nothing
to normalize. The 4 machine path rows are SQL/JSON text, not OS paths.

## Close evidence — Fixes #7477: NOT ok yet (`close_evidence_ok: false`)

Acceptance structure present (both plan paths, precedence pinned, fail-closed tests,
qualified-key test, live H2 execute proofs, docs) — but wrong-record targeting is possible
in alias-collision configs and bind values are unasserted.

## Residuals

None new. (#7487/#7488/#7489 reused via dedupe; path rows are FPs.)

## Build / checks snapshot (informational; merge blocked regardless)

- `system` clean install per Work evidence: BUILD SUCCESS, 3278 tests, 0 failures.
- PR checks at re-review: product-docs smoke SUCCESS, signed-commits SUCCESS (both),
  Detect language changes SUCCESS, Analyze (javascript-typescript) SKIPPED,
  Analyze (java-kotlin) IN_PROGRESS.
- Labels: neither PR #7482 nor issue #7477 carries `blocked` (verified live).
- Review comment posted: https://github.com/intersoftdatalabs-in/percussioncms/pull/7482#issuecomment-7294445040
  Prior mitigation thread left unresolved (new BLOCK supersedes it).
