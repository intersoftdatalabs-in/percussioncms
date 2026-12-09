# Erlang review — PR #7933 (issue #7928)

Independent review of PR #7933 (`issue-7928` @ `f7399e3445`) vs `origin/main`.
Persona: erlang 0.1.1. Engine: `mkd-code-review 0.6.0` (`--pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`). Sanitized via `scripts/sanitize-erlang-review.py`.

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (`f7399e3445`)
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/RelationshipTypeDetailPanel.tsx:537 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `writeBody` cognitive=18 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open — preexisting, out of scope for this slice (deduped to #7923, no new residual filed).

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Sending effect removals before additions matches the server's sequential processing and fixes replacement of the same extension reference. The added component and Playwright tests cover that scenario; no actionable regressions were identified. Tests were not executed during this review.

Codex verdict: zero in-diff [P0]/[P1] (non-blocking). Full stdout: `scratch/codex-review-7933.md` in the review checkout.

## Independent reviewer notes (Erlang)

- Read the full diff (4 files). The fix is minimal and correct: `writeBody()` now builds `rows` from `removedEffects` tombstones first, then appends `completeEffectRows(effectRows)`. Previously adds were emitted before tombstones, so a remove + re-add of the same `extensionRef` in one save hit the server's sequential `applyEffectEdits` duplicate-add 400.
- Verified the tombstone source is safe: the remove handler only tombstones persisted rows (`e.added == false`); rows created via Add (`added: true`) are dropped from chrome with no tombstone. Added rows carry `addEffect: true` via `completeEffectRows`; tombstones carry only `removeEffect: true`. No client-emitted sequence changes meaning beyond the intended delete-before-add ordering.
- Genuine duplicates (two `addEffect` rows, no removal) still take the 400 path; existing server test `update_addEffectWithoutRefIs400AndDuplicateAddIs400` coverage is untouched.
- Change-class closure: complete for this WebUI-only slice — production fix + Vitest behavioral test (order assertion `[removeEffect, addEffect]`) + Playwright replace-in-one-save spec + `tsc` clean. No Java/Maven modules touched, so no `clean install` required. Product-docs N/A is accepted (bugfix restoring expected save behavior on new functionality, no new operator surface). No portable-path concerns (no filesystem I/O).
- Checks snapshot at review time: `signed-commits` (ubuntu + windows) pass, `Detect language changes` pass, `QA wiring` pass, `Analyze (java-kotlin)` skipping, `H2 qa-up + Playwright (live)` skipping, `Analyze (javascript-typescript)` pending — merge waits on green.
- Dual-model gate: Erlang LGTM + Codex zero in-diff P0/P1 recorded above. Merge authorized only once checks are green.
