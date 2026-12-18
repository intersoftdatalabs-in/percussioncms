## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java:200 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateSlot` cognitive=24 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java:344 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `createSlot` cognitive=15 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: system/services/src/com/percussion/services/filter/impl/PSFilterManager.java:249 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `persistOrMergeFilter` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 1

Reviewed `git diff origin/main...HEAD` (empty) and all working-tree changes (`git status` / `git diff HEAD`, 27 modified + 10 untracked files) per `AGENTS.md`.

### Findings

1. **[BLOCK]** [SlotDetailPanel.tsx:1053-1101](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1053-L1101) — **Design lock leak / corrupted edit state when Copy or Rename form is opened before clicking Edit.**
   - The trigger buttons (`developer-slot-copy-edit` at [SlotDetailPanel.tsx:1717](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1717) and `developer-slot-rename-edit` at [SlotDetailPanel.tsx:1797](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1797)) disable on `busy || heldLock`, but neither `copyReady` / `renameReady` nor `handleCopy()` / `handleRename()` checks `!heldLock`, and `handleEdit()` does not close `copyEditing` / `renameEditing`.
   - If a user opens the Copy or Rename inline form and then clicks **Edit** (acquiring a server lock on the original slot), clicking **Copy slot** still succeeds and switches the panel to the new copy via `applySavedSlot(copied)` without releasing the server lock on the original slot—leaking the original slot's design lock and leaving `heldLock === true` on the unlocked copy.
   - **Fix:** Gate `copyReady` and `renameReady` on `!heldLock` (and/or close `copyEditing` / `renameEditing` when `handleEdit()` acquires the lock).

2. **[BLOCK]** [ItemFilterDetailPanel.tsx:388-445](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L388-L445) (and buttons at [ItemFilterDetailPanel.tsx:911](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L911), [ItemFilterDetailPanel.tsx:978](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L978)) — **Copy and Rename remain enabled during Edit mode (`heldLock === true`), silently discarding unsaved edits.**
   - Unlike `SlotDetailPanel.tsx`, the Copy/Rename triggers and `copyReady`/`renameReady` do not check `heldLock`. Running Copy or Rename while editing unsaved description/rules/parent/authtype changes executes against the stale server state and then calls `applySaved(...)`, silently wiping unsaved form edits while leaving `heldLock === true` on the copied/renamed filter.
   - **Fix:** Disable Copy/Rename triggers and `copyReady`/`renameReady` while `heldLock` is true (and close open copy/rename editors in `handleEdit()`), matching `SlotDetailPanel.tsx`.

3. **[BLOCK]** [SlotsAdaptor.java:416-425](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L416-L425) — **Post-save `PSErrorResultsException` on reload returns `null` (404) after the copy was already persisted.**
   - `resolveSlot(name, false)` at line 417 runs *after* `designWs.saveSlots(...)` at line 416 inside the same `try` block whose `catch (PSErrorResultsException e)` (lines 423–425) logs "Slot not found for copy" and returns `null`, causing `SlotsResource.copySlot` to respond with HTTP `404` even though the slot was created and saved.
   - **Fix:** Scope the `PSErrorResultsException` → `null` mapping to the source `resolveSlot(idOrName.trim(), false)` lookup only; on post-save reload failure, fall back to `toDetail(copy)`.

4. **[NON-BLOCKING]** [SlotsAdaptor.java:397-409](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L397-L409) — **`idOrName` wildcard check and source-vs-target check ordering.**
   - Unlike `lockSlot` ([SlotsAdaptor.java:284](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L284)) and `deleteSlot` ([SlotsAdaptor.java:493](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L493)), `copySlot` does not reject `idOrName.contains("*")` (which can match via `resolveSlot`'s single-result fallback).
   - `assertNameUnique(name)` (line 404) runs before `resolveSlot(idOrName.trim(), false)` (line 406), so copying a non-existent source to an already-taken name returns `409` instead of `404` (unlike `ItemFilterAdaptor.copyItemFilter`).

5. **[NON-BLOCKING]** [SlotDetailPanel.tsx:1076](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1076), [SlotDetailPanel.tsx:1096](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1096), [ItemFilterDetailPanel.tsx:402](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L402) — **Unused new error-fallback message keys.**
   - `DEV_MSG.SLOT_COPY_ERROR`, `DEV_MSG.SLOT_RENAME_ERROR`, `DEV_MSG.IF_COPY_ERROR`, and `DEV_MSG.IF_RENAME_ERROR` were added to `messages.ts` and `DeveloperUi.tmx`, but the catch blocks fall back to `SLOT_SAVE_ERROR` / `IF_SAVE_ERROR` instead of using them.

---

**Checked and clean:** `PSFilterManager.findExistingById` rename-in-place lookup matches `PSItemFilter`'s `@Id long filter_id` (`getGUID().longValue()`) and `PSItemFilter.merge()` updates `@NaturalId(mutable = true) name`; REST test stubs (`TestItemFilterAdaptor`, `TestSlotsAdaptor`), Jackson root wrappers (`SlotCopy`, `ItemFilterCopy`, `ItemFilterRename`), copyright headers (2026 Intersoft Data Labs on all new files), TMX key test, Playwright E2E spec, and `product-docs/8.2/` companions are all present and consistent.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 2

### Prior `[BLOCK]` Findings Verification

1. **Slot / item-filter copy-rename during held design lock — Fixed**
   - [SlotDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L496-L499), [SlotDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1057-L1067), [SlotDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1736), [SlotDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1816): `handleEdit()` closes `copyEditing`/`renameEditing` on lock acquisition, `copyReady`/`renameReady` require `!heldLock`, `handleCopy`/`handleRename` guard on `!copyReady`/`!renameReady`, and both trigger buttons are `disabled={busy || heldLock}`. Covered by [SlotDetailPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/test/ts/developer/SlotDetailPanel.test.tsx).
   - [ItemFilterDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L295-L298), [ItemFilterDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L392-L401), [ItemFilterDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L925), [ItemFilterDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L992): identical guards and `disabled={busy || heldLock}` on both trigger buttons, covered by [ItemFilterDetailPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/test/ts/developer/ItemFilterDetailPanel.test.tsx).

2. **`SlotsAdaptor.copySlot` post-save reload error mapping — Fixed**
   - [SlotsAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L427-L439): post-`saveSlots` reload (`resolveSlot(name, false)`) is wrapped in its own `try/catch (Exception reloadFailure)` that logs a warning and falls back to `toDetail(copy)`, so reload failures cannot turn a persisted copy into a 404 or 500. Covered by `copy_reloadFailureAfterSave_returnsInHandCopy` in [SlotsAdaptorCopyTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/test/java/com/percussion/apibridge/SlotsAdaptorCopyTest.java#L130-L147).

3. **Wildcard / source ordering — Fixed**
   - [SlotsAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/SlotsAdaptor.java#L397-L419): `copySlot` validates blank/wildcard `idOrName` and `newName` (400), resolves the source slot first (404 when missing), and only then calls `assertNameUnique(name)` (409), matching [ItemFilterAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/main/java/com/percussion/apibridge/ItemFilterAdaptor.java#L256-L275). Wildcard rejection is covered by `copy_wildcardSource_is400` in [SlotsAdaptorCopyTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/projects/sitemanage/src/test/java/com/percussion/apibridge/SlotsAdaptorCopyTest.java#L149-L156).

4. **Unused copy/rename error message keys — Fixed**
   - `SLOT_COPY_ERROR`, `SLOT_RENAME_ERROR`, `IF_COPY_ERROR`, and `IF_RENAME_ERROR` in [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/messages.ts#L999-L1004) / [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/messages.ts#L2281-L2286) are all wired into `copyFallback` / `renameFallback` in [SlotDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/SlotDetailPanel.tsx#L1069-L1080) and [ItemFilterDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L403-L417), and registered in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx#L5058-L5100) + [PSDeveloperSlotItemFilterCopyRenameKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperSlotItemFilterCopyRenameKeysTmxTest.java).

---

### Remaining In-Diff Findings

- `[NON-BLOCKING]` [ItemFilterDetailPanel.tsx:155-168](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L155-L168) / [ItemFilterDetailPanel.tsx:222](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFilterDetailPanel.tsx#L222): Now that `writeKey` prefers `createdKey` over `idOrName` (`createdKey || idOrName || normalizeFilterName(name)`), the `useEffect([idOrName])` reset block should also call `setCreatedKey(null)` so a direct `idOrName` prop change without unmounting (e.g., deep-linking from one filter to another in [ItemFiltersPanel.tsx:176](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a2-20261218/WebUI/src/main/ts/developer/ItemFiltersPanel.tsx#L176)) cannot leave a stale `createdKey` from a prior copy/rename overriding the newly loaded `idOrName`.

No `[BLOCK]` findings remain.
