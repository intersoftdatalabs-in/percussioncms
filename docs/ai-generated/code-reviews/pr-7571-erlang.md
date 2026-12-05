# Pre-push local code review — PR #7571 (issue #7539)

Scope: `EditorHost.tsx` leave-dialog modal backdrop + first-pending-action
guard, `EditorHost.module.css` overlay/card, new `EditorHost.leaveIsolation`
Vitest (3 tests), new Playwright isolation spec, product-docs Save & close row.
Base: origin/main. Persona: Erlang Shen (strict, independent of implementer).

## Static gate

Author evidence: `mkd-code-review --machine-only` 0 findings; Codex [P2]
(transparent surface) fixed in-branch with opaque card + re-captured live
proof. Full WebUI `clean install` green (Java 84, Vitest 1055 files / 10646
tests), `tsc` clean, C5 Tier L live proof 2 passed, 0 console/page errors,
0 server ERROR/FATAL. Checks: all green.

## Erlang this-run verdict: LGTM

- Backdrop covers the editor chrome (`position: fixed`, `inset: 0`) so pointer
  re-entry cannot reach leave actions; `aria-modal="true"` on the dialog.
- `pendingLeaveRef` guard only ignores a *second* trigger while a decision is
  pending; clean/seam short-circuits and `alreadyConfirmed` bypass unchanged;
  cancel releases the guard (tested) so no stuck-dialog path.
- Buttons keep `disabled={saving}`; discard/save paths untouched.
- Tests are behavioral (backdrop presence, `elementFromPoint` pointer
  isolation, discard-still-closes-then-navigates, cancel-releases-guard);
  Playwright asserts the real browser hit-test, not just DOM presence.

Findings: none blocking. Non-blocking notes: none.
