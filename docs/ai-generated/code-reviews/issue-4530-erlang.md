# Erlang review — issue #4530 (Content Explorer next increments)

## 2026-11-25 slice (prior, on main)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s).

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

---

## 2026-12-06 slice #7741 — bulk takedown per-row report

Branch: `fix/issue-4530-takedown-stage-schedule` against `origin/main`.
Slice issue: #7741 (Parent: #4530). Triage child proposals for takedown /
stage / schedule deduped to shipped #7434 / #7435 / #7436; this PR ships the
next increment: multi-select takedown parity with a per-item report.

### Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The new dialog removes the existing safeguard against accidental keyboard confirmation of destructive bulk takedowns. The focused component and dispatcher suites pass all 262 tests, but currently encode the unsafe initial focus.

Review comment:

- [P2] Keep initial focus on Cancel for bulk takedown — BulkTakedownDialog.tsx (confirm step)
  When this dialog opens, the confirm-step focus pointed to the destructive confirmation button, so an accidental Enter immediately unpublishes every eligible selected item. This removes the explicit Cancel-first safeguard in the previous `TakedownConfirmDialog`. Focus Cancel during confirmation and Close during reporting, and preserve that behavior in the keyboard tests.

Mitigation (in-branch, pre-PR): `BulkTakedownDialog` now mounts initial
focus on Cancel (`cancelRef` via `useDialogFocusTrap`, re-anchored per
wizard step: Cancel on confirm, Close on report), matching
`TakedownConfirmDialog`. `BulkTakedownDialog.test.tsx` keyboard test
asserts Cancel-first focus plus both trap-wrap directions, and
`explorer-multi-takedown.spec.js` asserts the Cancel control is focused
before confirm. Vitest affected scope (8 + 272) and `tsc --noEmit` re-ran
green after the fix; static gate re-ran clean (0 findings, approve).
