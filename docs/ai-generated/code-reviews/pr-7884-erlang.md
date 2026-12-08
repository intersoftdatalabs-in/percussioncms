# Erlang review — PR #7884

Status: LGTM (approve)

Stamps: operator opencode / night-issue-prs, model:muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7884, `fix/issue-7878-autosave-discard-preserve-current-errors`)
- Files: 8 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`EditorHost.tsx`, Vitest companion, Playwright spec, proof
PNG, own report). Change class: narrow error-lifecycle correction (issue
#7878, residual edge from Codex P2 on PR #7874, parent #4532).

- Scoping is exact: a single `autosaveFreshErrorsRef` flag, set only in
  `persistFieldErrorAnchors` (the one funnel every fresh-error write uses)
  while the recovery notice is open, reset on the item-load effect.
  Restores and per-field drops use the clear/drop helpers and never set it,
  so preserved-vs-cleared partitions correctly between restored pre-reload
  errors (still dropped, #7842 behavior kept) and post-notice current errors
  (kept with their persisted anchors, which already agree).
- Confirm-discard branches are complementary and total: flag set → drop only
  the stored recovery draft, flag cleared with the dismissed notice; flag
  unset → legacy clear path unchanged. No stale-flag leak across items (load
  effect resets) or across notices (confirm resets).
- Documented adjacency holds: touches only the autosave state declaration,
  the load-effect reset, `persistFieldErrorAnchors`, and
  `handleConfirmDiscardAutosave` — sibling #7877 (stale-409 retry) and #7875
  (review drawer) paths untouched. The mixed pre-reload + post-notice map
  preserves the whole current map; the undecidability note (per-key scoping
  when re-validation reproduces an identical message) is honest and covered
  by tests for the common cases.
- Change-class closure complete: 2 new Vitest cases (preserve + legacy-clear,
  8/8 affected, 10910 full), new Playwright case (blank required title →
  blocked save → discard confirm → errors persist, zero PUTs) run 4/4 live
  on the H2 cell with zero console/page errors and zero `server.log`
  ERROR/FATAL, committed proof screenshot, `qa-down` after the run.
- C1: full WebUI `clean install` (Surefire 84/0/0). C5 Tier L satisfied
  (provisioned cell, hot-deploy, detached restart, `qa-health` before/after).
- Product-docs: N/A with reason (no operator-facing behavior change — the
  documented recovery-notice flow is unchanged). Copyright: no new source
  files. No path/file I/O, no secrets.

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> No actionable regressions were found. The change preserves current-draft
> validation errors while retaining cleanup of restored errors, with component
> and Playwright regression coverage. Static analysis also reported no
> findings; runtime tests were not run.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Verdict

LGTM. Checks green except one in-flight `Analyze (javascript-typescript)`
run — re-snapshot required before merge; merge only when no red. No `blocked`
label, no open review threads. Merged via squash.
`Fixes #7878` close claim is supported: post-notice current errors survive
autosave-discard confirm; pre-reload restored errors still drop.
