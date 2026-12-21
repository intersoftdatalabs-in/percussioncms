# Pre-push local code review — #8768

Admin & Workflow Admin native dialogs: the 10 `window.confirm`/`alert`
calls in `TasksSection`, `TaskLogsSection`, `CategoriesSection`,
`RolesSection`, `UsersSection`, and `WorkflowSection` now resolve through
the accessible in-app confirm dialog (`useAdminDialogs`, mirroring
`usePublishingDialogs` #8766/#8767). Alert outcomes render as inline
`role="status"`/`role="alert"` banners. The hardcoded
"Task execution triggered successfully." notice is externalized to
`perc.ui.admin@…` in `CmsUi.tmx` (en-us).

## Static gate — mkd-code-review (`--machine-only`, advisory)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 18 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/admin-scheduled-tasks.spec.js:190` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #8679) — cleanup only; the missing-card assertion above already failed the test if the UI delete did not run. (via in_source_mkd)

</details>

Note: the suppressed row is preexisting (the `finally` cleanup `.catch` in
the scheduled-tasks spec, adjudicated in-source under #8679); this PR only
moves it by removing the former native-dialog handler above it.

### LLM review (agy / gemini-helium-low)

First pass returned one `[NON-BLOCKING]` nit (WorkflowSection editor cancel
left a prior save-error banner visible); fixed by clearing `error` on
cancel, then re-reviewed:

no actionable regressions

### Summary
Reviewed `git diff origin/main...HEAD` (19 files):
- `adminDialogs.tsx` properly wraps `ExplorerConfirmDialog` with fail-closed resolution (`false`) on Cancel/Escape, displaced second requests, and unmount, with the correct Apache 2.0 Intersoft Data Labs 2026 copyright header.
- All 6 sections replace native `confirm()`/`alert()` calls with `useAdminDialogs(...)` and inline `role="alert"` / `role="status"` notices, and render `{dialogs.element}`.
- i18n key `perc.ui.admin@Task execution triggered successfully.` is added in both `messages.ts` and `CmsUi.tmx`.
- Unit tests and Playwright E2E specs are updated in lockstep to click the new `*-confirm-ok` buttons.
