# Pre-push local code review — issue #8373

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (no committed delta) and the uncommitted working-tree diff across:
- [EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/EditorHost.tsx#L4171-L4175) and [EditorHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/EditorHost.tsx#L4313-L4317)
- [EditorHost.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/test/ts/editor/EditorHost.test.tsx#L33-L50) and [EditorHost.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/test/ts/editor/EditorHost.test.tsx#L12200-L12236)
- [editor-host-required-fields.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/modules/perc-qa-automation/frontend/tests/editor-host-required-fields.spec.js#L78-L149) and [editor-host-required-fields.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/modules/perc-qa-automation/frontend/tests/editor-host-required-fields.spec.js#L270-L322)

**Result:** no actionable regressions

- `focusInvalidRef.current = null` in `handleSave` and `handleRetryStaleSave` runs before `firstSaveValidationFailure()`, so a clean save/retry drops any pending restored-anchor focus pass while failed client/server validations still re-queue focus via `queueFocusFirstInvalid(...)`.
- The top-level `beforeEach`/`afterEach` `localStorage.clear()` / `sessionStorage.clear()` hooks in `EditorHost.test.tsx` isolate persisted error anchors and autosave drafts without conflicting with any existing storage mocks in the file.
- Both the Vitest regression test and the Playwright spec match the persisted `perc-editor-fielderrors-42` (`version: 1`) schema in [editorFieldErrors.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-d1/WebUI/src/main/ts/editor/editorFieldErrors.ts#L426-L542) and assert focus preservation, error clearing, and storage cleanup.
