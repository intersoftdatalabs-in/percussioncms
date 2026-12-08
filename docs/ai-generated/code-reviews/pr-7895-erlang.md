# Erlang review — PR #7895

Status: LGTM (approve) — awaiting green checks before merge

Stamps: operator opencode / night-issue-prs, model:opencode-muse-spark-1.3-contributor, tool OpenCode 2.4.3.
Persona: erlang 0.1.1. Engine: mkd-code-review 0.6.0.
Mode: independent reviewer (did not author the change; no fixes implemented in this turn).

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD (pr-7895, `fix/issue-7720-role-pipeline-wizard`)
- Files: 20 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Manual review (Erlang, independent)

Diff read in full (`PipelinesPanel.tsx`, `RolesPanel.tsx`, `messages.ts`,
both Vitest companions, new + touched Playwright specs, product-docs,
proofs, own report). Change class: Developer create-flow wizard fan-out to
roles and XML-application import (issue #7720, parent #1690).

- Reuses the preexisting `DeveloperCreateWizardShell` (no new wizard
  framework invented): roles create becomes identity-first/details-last,
  pipe import becomes file-first/name-last. Stable testids preserved
  (`developer-pipe-import-submit` stays on the final step; wizard stepper
  uses its own `*-wizard-next` testids), so existing specs needed only
  stepper-aware updates, which are in-diff.
- Async-safety details are right: `importReadGen` generation guard drops
  late `readFileText` completions after `resetImport` (busy-guarded exit),
  and `importFileKey` remounts the native file input so re-picking the same
  file fires `change` again. Enter on the identity step advances instead of
  creating (`canAdvanceCreate` gate), creation lives on the final step.
- `canAdvanceImport` requires non-blank staged XML; the file-step
  `toBeDisabled` assertion on the Next button covers the gated path.
- Change-class closure complete: extended Vitest companions for both
  panels, new `developer-create-wizard-role-pipeline.spec.js` (correct
  2026 Intersoft Apache header), 11 touched role/pipe Playwright specs
  updated for the stepper, product-docs pages for both surfaces, proof
  screenshots. No path/file I/O, no secrets, no rule-file changes.
- C5 evidence as recorded in the PR body stands as the author's claim;
  Erlang did not re-run the cell in this turn.

## Residuals

None — zero machine findings (in-diff or preexisting) on PR-touched files.

### Codex review

Codex verdict (recorded 2026-12-08, `codex review --base origin/main`):

> No actionable regressions were identified against the supplied merge base. The wizard changes include corresponding component tests, Playwright updates, and product documentation. Tests were not run because frontend dependencies were unavailable in this checkout.

Zero in-diff [P0]/[P1]. Dual-model leg satisfied (Erlang LGTM + Codex clean).

## Verdict

LGTM on the diff. Checks NOT yet green at review time
(`Analyze (javascript-typescript)` and product-docs smoke pending) — merge
only after a green re-snapshot with no red. No `blocked` label, no open
review threads seen.
