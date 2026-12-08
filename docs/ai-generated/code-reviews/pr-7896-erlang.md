# Erlang review — PR #7896

Status: LGTM (approve) — awaiting green checks before merge

Stamps: operator opencode / night-issue-prs, model:opencode-muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7896, `fix/issue-7890-contenttypeadaptor-complexity`)
- Files: 3 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`ContentTypeAdaptor.java`, new
`ContentTypeAdaptorChoiceCatalogTest.java`, own report). Change class: p8
debt — decompose choice-catalog mappers to cut complexity (issue #7890).

- Extraction is 1:1 and behavior-preserving: `populateChoiceCatalogByType`
  dispatches the four original branches verbatim (global/local/lookup/
  table-info, unknown types still fall through silently as before);
  `newChoicesForCatalogType` + `newGlobal/Local/Lookup/TableInfoChoices`
  keep every validation message byte-identical; `applyChoiceCatalogOptions`
  preserves the option-application order (sortOrder, nullEntry,
  defaultSelected, choiceFilter). No signature change to public API.
- New test file carries the correct 2026 Intersoft Apache header and covers
  the decomposed mappers (per Codex's run: 9 tests green on JDK 25).
  sitemanage adaptor-interface surface keeps its full per-seat suite
  requirement at cycle-verify on the integration tip (tiering exclusion for
  rest/sitemanage adaptors); the focused new-test evidence is the per-seat
  claim, not the closure.
- No path/file I/O, no secrets, no rule-file changes. Product-docs N/A with
  reason (internal refactor, no operator-facing surface).

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> The extracted helpers preserve the existing mapping, validation, and shared-option behavior. No actionable regressions were identified, and all 9 tests in ContentTypeAdaptorChoiceCatalogTest passed with JDK 25.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Verdict

LGTM on the diff. Checks NOT yet green at review time
(`Analyze (java-kotlin)` pending) — merge only after a green re-snapshot
with no red. No `blocked` label, no open review threads seen.
