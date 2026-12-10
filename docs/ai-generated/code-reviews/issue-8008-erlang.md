## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 28 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/ApplicationFileDetailPanel.tsx:426 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleSave` cognitive=23 (max 20), cyclomatic=19 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

All in-diff [P0]/[P1] findings were mitigated before opening the PR:

- Slot/Template Save guards: toolbar now receives folded `dirty` (Slot: `dirty && !nameInvalid && !(nameDirty && systemSlot) && !descriptionEditing && !labelEditing`; Template: `dirty && !descriptionEditing && !labelEditing`) so an enabled Save never silently no-ops.
- Playwright spec: `waitUntil` fixed; server-config test restores original content via a second Edit/Save cycle; template test releases its lock via Cancel.
- ApplicationFile tests: inverted lock waits fixed to `/Locked by/i`; save-then-cancel split into a save-release assertion plus a dedicated cancel-discards test; conflict/Retry, toast, 404-vs-error release, and cancel-discard flows covered across the migrated panel suites.

Full sanitized review:

> **Note:** `git diff origin/main...HEAD` is currently empty (`HEAD` has no local commits and is 1 commit behind `origin/main`). The findings below cover the uncommitted working-tree diff (24 modified files + 2 untracked files).

### Prioritized In-Diff Findings

- **[P1]** [SlotDetailPanel.tsx:1013-1029](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1013-L1029) — **Toolbar `Save` bypasses `canSave` validation and inline-edit guards.**
  `DeveloperLockToolbar` receives `dirty={dirty}` instead of `dirty={canSave}` (previously the button used `disabled={!canSave}` at line 1110). Because `DeveloperLockToolbar` enables Save whenever `locked && dirty && !busy`, **Save** now appears enabled when `nameInvalid` is true, when renaming a system slot (`nameDirty && detail?.systemSlot`), or while an inline label/description editor is open — and clicking it silently no-ops at [SlotDetailPanel.tsx:899](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L899).

- **[P1]** [TemplateDetailPanel.tsx:1575-1589](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx#L1575-L1589) — **Toolbar `Save` stays enabled during inline label/description edits.**
  Previously, Save was disabled when `descriptionEditing || labelEditing` was true. Passing bare `dirty={dirty}` drops those guards, so **Save** appears enabled while an inline editor is active and silently no-ops at [TemplateDetailPanel.tsx:1418-1426](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx#L1418-L1426). Pass `dirty={dirty && !descriptionEditing && !labelEditing}`.

- **[P1]** [developer-remaining-lock-save.spec.js:95-97](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/modules/perc-qa-automation/frontend/tests/developer-remaining-lock-save.spec.js#L95-L97), [:139-147](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/modules/perc-qa-automation/frontend/tests/developer-remaining-lock-save.spec.js#L139-L147), [:211-225](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/modules/perc-qa-automation/frontend/tests/developer-remaining-lock-save.spec.js#L211-L225) — **Playwright spec mutates live server config without restoring, leaks a template lock, and uses invalid `page.goto` option.**
  1. Lines 139–147 append ` [#8008-edit-save-cancel]` to the first server config and save it without restoring `before` in a `try/finally`, corrupting/dirtying live config state for subsequent QA tests.
  2. Lines 211–225 acquire a design lock on the first template and finish without clicking **Cancel** (or **Back**), leaving the template locked on the server.
  3. Lines 95–97, 159–161, and 196–198 pass `{ waitFor: "networkidle" }` to `page.goto(...)`; Playwright's option is `waitUntil: "networkidle"` (`waitFor` is ignored).

- **[P1]** [ApplicationFileDetailPanel.test.tsx:161-163](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/test/ts/developer/ApplicationFileDetailPanel.test.tsx#L161-L163), [:195-197](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/test/ts/developer/ApplicationFileDetailPanel.test.tsx#L195-L197), [:269-271](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/test/ts/developer/ApplicationFileDetailPanel.test.tsx#L269-L271), [:322-329](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/test/ts/developer/ApplicationFileDetailPanel.test.tsx#L322-L329) — **Inverted lock-wait assertions and missing behavioral unit tests (`AGENTS.md` hard gate).**
  1. Three tests click `developer-appfile-lock-edit` and then `waitFor` `title` to contain `DEV_MSG.LOCK_TIP_UNLOCKED` (`"Not locked"`) instead of `/Locked by/i`, causing `waitFor` to pass immediately before the lock resolves.
  2. At lines 322–329, `developer-appfile-lock-save` already calls `unlockApplicationFile` and disables `developer-appfile-lock-cancel`, so clicking Cancel on line 326 hits a disabled button and does not test Cancel.
  3. No new unit tests were added across `WebUI/src/test/ts/developer/` for the new non-trivial #8008 flows (409 conflict locker extraction + Retry button, lock-icon toast, Save-then-release with 404 vs non-404 unlock failure, and Cancel discarding drafts with `LOCK_EDIT_DISCARDED`).

- **[P2]** [ApplicationFileDetailPanel.tsx:412](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/ApplicationFileDetailPanel.tsx#L412), [ServerConfigDetailPanel.tsx:204](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/ServerConfigDetailPanel.tsx#L204), [SlotDetailPanel.tsx:565](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L565), [TemplateDetailPanel.tsx:994](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx#L994) — **`handleCancel` clears session-tracked `lastSaveTime`.**
  `handleEdit` explicitly preserves `prev?.lastSaveTime` across re-locks so the toast never forgets a known save, but `handleCancel` calls `setLockInfo(null)`, wiping `lastSaveTime` on Save → Edit → Cancel → Edit.

- **[P3]** [ApplicationFileDetailPanel.tsx:318-358](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/ApplicationFileDetailPanel.tsx#L318-L358), [ServerConfigDetailPanel.tsx:110-150](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/ServerConfigDetailPanel.tsx#L110-L150), [SlotDetailPanel.tsx:481-521](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L481-L521), [TemplateDetailPanel.tsx:868-908](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/TemplateDetailPanel.tsx#L868-L908) — **Fourfold duplication of 409 locker-extraction helpers.**
  `lockerFromText` / `lockerFromRecord` / `extractLockLocker` are copied verbatim across all four panels; consider exporting a single shared helper from [DeveloperLockToolbar.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-run20261210/WebUI/src/main/ts/developer/DeveloperLockToolbar.tsx).
