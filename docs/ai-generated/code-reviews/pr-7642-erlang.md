# Erlang review — PR #7642 (issue #7636)

- PR: https://github.com/intersoftdatalabs-in/percussioncms/pull/7642
- Branch: `fix/issue-7636-rescan-stale-fallback` → `main`
- Cycle: stonemonkey-20261203T131050Z (night-issue-prs, this-run review)
- Reviewer persona: erlang 0.1.1 (independent; did not author the change)
- Engine: `mkd-code-review 0.6.0` analyze `--pack percussion --format markdown
  --gate advisory --git-base origin/main --machine-only`
- Codex: recorded review in PR body (zero in-diff P0/P1) — see below
- Checks at review time: all green (CodeQL pass, Analyze java-kotlin pass,
  product-docs build smoke pass, signed-commits ubuntu+windows pass,
  non-applicable language jobs skipping; no failures)
- Review threads at review time: none open

## Verdict

**LGTM — approve.** No in-diff bugs, no missing behavioral tests, no
non-portable path handling. Change-class closure complete (DTO + adaptor +
DAO + unit tests on both stale paths and the fresh/UNAVAILABLE negatives +
product-docs). Preexisting findings: none (machine reported 0 rows, so no
residuals to file).

Manual read of the diff (independent of the machine gate):

- `PSWidgetDao.tryRescanLegacyDefinitionXml()` returns
  `RescanOutcome(report, fresh)`; the old `rescanLegacyDefinitionXml()`
  keeps its signature and delegates, so the fail-open contract is unchanged
  for existing callers.
- `LegacyDefinitionXmlMigrationAdaptor.getStatus()` marks `stale=true` only
  when a report is served from a failed rescan (`report != null &&
  !outcome.fresh()`); the `UNAVAILABLE` (null report) path leaves
  `stale=false` and is untouched otherwise. 503/403 mappings untouched.
- `LegacyDefinitionXmlStatus.stale` is an additive boolean (default false)
  with a `@Schema` description; wire-compatible.
- Stale summary note is appended only on the stale path and asserts on the
  `"last-known"` marker in tests.
- Tests are behavioral, not string-greps: forced-rescan failure serves the
  cached report with `stale=true`, fallback-scan failure is stale, fresh
  scans and UNAVAILABLE stay non-stale, plus DAO-level fresh/not-fresh
  outcome tests. No new filesystem path construction (scan root logic
  pre-exists). No secrets. Docs updated in the same slice.

## Pre-push local code review (sanitized machine output)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The changes distinguish failed on-demand rescans from fresh results while
preserving the existing fail-open behavior and compatibility method. No
actionable defects were found in the diff; tests were not rerun. Zero
in-diff P0/P1 — satisfies the dual-model merge trigger alongside this
Erlang LGTM.

(Note: FULL `rest` + `sitemanage` suites were run by the author — see Build
evidence in the PR body: rest 1964/1964, sitemanage 4606 with 0 failures.)
