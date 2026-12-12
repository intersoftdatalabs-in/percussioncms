# Pre-push local code review — issue #8069

Branch: `fix/issue-8069-developer-shell-cleanup` · Base: `origin/main`
Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (no Ollama, no paid fallbacks).
LLM review: `agy --print ... --mode plan --model gemini-pro-orchestrator-neon` (read-only plan).

## Static gate (mkd-code-review, machine-only)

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

## LLM review (agy / gemini-pro-orchestrator-neon)

First pass found one [BLOCK] (Playwright `developer-ia-shell.spec.js` still asserting the removed `developer-navigator-slot-problems` testid); fixed in this diff (spec now asserts the real problems table + slot absence). Re-run below is clean.

No actionable regressions (`[BLOCK]` findings: none).

### Verified fix
- [developer-ia-shell.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-ia-shell.spec.js#L102-L115): Verified updated — no longer asserts visibility of the removed `developer-navigator-slot-problems` testid; it now asserts `developer-navigator-slot-problems` has count `0`, `perc-developer-detail-rail` is visible, and `developer-prob-table` is visible (matching the live `GET /services/problems` `invalid-session` fixture contract enforced by [developer-problems-panel.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-problems-panel.spec.js#L65-L95)).
- Also verified zero remaining references to deleted `PlaceholderPanel.tsx` / `developer-placeholder` and no remaining positive assertions on `developer-navigator-slot-*`.
- [WorkflowCopyPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/WorkflowCopyPanel.test.tsx#L1-L202) covers validation gating, back/cancel, trimmed submit + blank-description omission, 409/400/403/404 error mapping, and the synchronous double-click `inflight` guard. (Note: Vitest could not be executed in this worktree because `WebUI/node_modules` is not installed here.)

### Non-blocking notes
- **[NON-BLOCKING]** [developer-ia-shell.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-ia-shell.spec.js#L108): Asserting `developer-prob-table` couples this IA shell test to `GET /services/problems` always returning at least one row; if the fixture is ever removed or empty, `ProblemsPanel` renders `developer-prob-panel` + `developer-prob-empty` instead of `developer-prob-table`. Asserting `developer-prob-panel` (or `panel-developer-problems`) would decouple the shell test from problem row data.
- **[NON-BLOCKING]** [DeveloperShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/DeveloperShell.tsx#L148-L153): Removing the navigator slot branch and `PlaceholderPanel.tsx` leaves three now-unreferenced message constants in [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/messages.ts#L146) (`SHELL_NAVIGATOR_SLOT_HINT`, plus `PLACEHOLDER_TITLE` and `PLACEHOLDER_BODY` at [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/developer/messages.ts#L3600-L3601)).
- **[NON-BLOCKING]** [DeveloperShell.iaShell.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/developer/DeveloperShell.iaShell.test.tsx#L85-L94): The test title mentions `"with the rail hint"` (as does [developer-ia-shell.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/developer-ia-shell.spec.js#L102)), but asserts only that `perc-developer-detail-rail` is present rather than checking `DEV_MSG.SHELL_RAIL_HINT` text (consistent with the preexisting sibling test at lines 96–102).
