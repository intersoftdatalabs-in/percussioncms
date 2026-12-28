## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1140 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1122 (max 20), cyclomatic=981 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (rounds 1-4, all findings fixed)

Round 1:
The patch introduces concurrent-write and stale-session defects that can overwrite restored content, act on a previous item, or leave controls locked. Both focused test files pass, but they do not cover these failure scenarios.

Full review comments:

- [P1] Serialize revision writes with field and override saves — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4772-4779
  With the revisions panel already open, Restore and Promote can run during a field or Layout/Style save: this guard omits `savingFields` and `savingPageOverrides`, and the save handlers likewise ignore the revision action lock. Consequently, a pending save can overwrite the restored content, or the restore refresh can discard edits while their save is still running. Include both save paths in the same write serialization, in both directions.

- [P1] Validate the active item and mode before promoting — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:5049-5055
  If the author navigates to another item while the Promote confirmation is pending, the form unmounts but its `itemIdRef` retains the old ID, so accepting the confirmation still reaches this handler. It writes the previous item and sets the host's shared action lock, which its `finally` never releases because `isCurrent()` is false. Switching to Preview only during confirmation similarly still permits the write. Reject mismatched active IDs and read-only mode before acquiring the lock or calling `restoreRevision`.

- [P2] Reset the working state when the promoted item changes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/editor/widgets/PromoteForm.tsx:123-126
  When `PromoteForm` receives a new `itemId` during an outstanding promotion, `working` remains true. The old request now skips `setWorking(false)` because the item changed, and the item-loading effect does not reset it either. The new item's Promote button therefore remains disabled indefinitely. Reset the per-item working state while preserving stale-completion protection.

- [P2] Guard the canvas update before applying a restore refresh — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4882-4883
  If navigation occurs while this canvas request is pending, `refreshCanvas()` still applies the previous item's result through `applyCanvasRefresh`, which unconditionally calls `setCanvas` and increments `slotCanvasVersion`. Checking `isCurrent()` afterward only suppresses the success notice; it cannot undo the stale canvas update. Pass the epoch guard into the canvas refresh and check it before committing its result so the new item cannot display the restored item's slots.

Fixes applied after round 1: revision-write lock serializing field/override saves in both directions; promote seam validates live item + mode before locking; PromoteForm unmount guard + per-item working reset; guarded canvas refresh (epoch checked before commit).

Round 2:
The existing focused suites passed all 28 tests, but two additional regression tests reproduced stale editor state after promotion and missing serialization with check-in. Both issues affect the new revision-write flows.

Full review comments:

- [P2] Refresh promoted content even after the form unmounts — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:5088-5095
  If the author switches to Preview only while promotion is in flight, the PromoteForm unmounts and skips `onPromoted` after the write succeeds. This handler releases its locks without refreshing anything, so switching back to editing leaves the old fields and drafts loaded over the newly promoted server revision. A regression test reproduces the title remaining `Welcome` instead of `Restored welcome`. Keep the same-item refresh inside the host-owned promotion flight rather than depending on the form remaining mounted.

- [P2] Make workflow and checkout actions honor the revision lock — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4992-4994
  While restore is pending, Check In, Check Out, and the workflow transition controls remain enabled, and their handlers do not inspect either lock acquired here. Consequently, another same-item write can run during restoration despite the intended serialization; a regression test confirms `checkInPage("42")` executes before the restore resolves. These operations can release the checkout or change workflow state underneath the revision write and race its refresh. Apply the revision-write exclusion to these controls and handlers as well.

Fixes applied after round 2: promote refresh moved inside the host-owned promote flight; check-out/check-in/workflow transitions honor the revision-write lock (handlers + disabled controls).

Round 3:
The restore flow reloads a revision-pinned preview without updating its URL and mishandles partial refresh failures. The two focused Vitest files pass all 30 tests, but do not cover these scenarios.

Full review comments:

- [P1] Fetch a fresh preview URL after restoring a revision — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4923-4924
  The production preview URL is revision-pinned: `AssemblyAdaptor.buildPreviewUrl()` includes `sys_revision`. Incrementing this tick only remounts the iframe with the unchanged `previewHref`, and the preview-location effect does not depend on this tick. Consequently, restore/promote reloads the old revision's rendered layout and snippets even while fields show restored values. Fetch a new preview location for the new head revision before remounting.

- [P2] Keep saves blocked until the post-restore refresh succeeds — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4908-4911
  If restoration succeeds but `loadTransitions` fails, this return occurs after adopting the restored field payload but before clearing the pre-restore metadata draft. Both callers subsequently release the write lock, allowing Save to submit that old draft against the newly loaded revision and overwrite restored metadata, despite confirmation that unsaved edits would be discarded. Preserve a refresh-required state that blocks saves and offers a refresh-only retry rather than immediately returning to an editable session.

- [P2] Propagate page-override reload failures — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4892-4896
  When `loadPageOverrides` rejects after a successful restore, this catch clears the override context and histories without marking the refresh unsuccessful. The operation then announces success and closes the restore panel, while Layout/Style editing loses its loaded context until the host is reloaded. Treat this as a refresh failure and provide a retry instead of silently treating an unavailable override document as an empty one.

Fixes applied after round 3: fresh revision-pinned preview URL fetched before remount; adopt-then-clear drafts with a save-blocking refresh-retry state; page-override reload failure propagates as refresh failure.

Round 4:
The existing 33 focused tests pass, but additional probes reproduce a broken override-refresh retry and concurrent schedule/restore writes. These leave recovery incomplete or allow conflicting changes to the same item.

Full review comments:

- [P2] Reload page overrides when retrying a failed refresh — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4895-4897
  If `loadPageOverrides` fails after a restore, the catch block clears `pageOverrideContext`. The refresh retry then skips this branch because the context is null, clears the refresh error, and announces success without reloading overrides. Layout/Style remain unavailable until navigation or reload. Base the reload requirement on the item being a page, or preserve that requirement across retries. Adding a third-call assertion to the existing override-failure test reproduces this failure.

- [P2] Serialize revision writes with schedule saves — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a-20261228T074807Z/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4821-4828
  While a restore request is pending, the scheduled-transitions controls still allow `handleSaveSchedule` to call `saveScheduleDates`; conversely, this gate omits `scheduleSaving` and `clearScheduleSaving`. Scheduling performs an approval transition server-side, so it can advance the revision and release the checkout underneath the restore and its refresh. A focused test confirms that a schedule save reaches the API during an unresolved restore. Make schedule saves and revision writes honor the same lock in both directions.

Fixes applied after round 4: overrides-reload requirement persisted across retries; schedule saves and revision writes serialize in both directions. Round 5: codex quota exhausted (usage limit), fell back to agy below.

### LLM review (agy / gemini-helium-low)

Review of `git diff origin/main...HEAD` (6 files, +2740 / -14):

No `[BLOCK]` findings — no actionable regressions.

**Notes:**
- `[NON-BLOCKING]` [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx) (`handleForceCheckin`, post-`confirmFn` guard): re-checks `canForceCheckInFromEditor(..., checkoutOwner, sessionUser)` using the closure-captured `checkoutOwner` rather than a live ref, so it is identical to the pre-confirm `owner` check. Safe in practice because `isCurrent()` guards against item switches and `revisionWriteLockRef` serializes same-item writes.
- Change-class companions per `AGENTS.md` are all present: unit tests ([AssemblyHost.revisionRestore.test.tsx](WebUI/src/test/ts/assembly/AssemblyHost.revisionRestore.test.tsx), [PromoteForm.test.tsx](WebUI/src/test/ts/editor/widgets/PromoteForm.test.tsx)), Playwright E2E ([assembly-editor-modes.spec.js](modules/perc-qa-automation/frontend/tests/assembly-editor-modes.spec.js)), and product documentation ([active-assembly.md](product-docs/8.2/admin/active-assembly.md)).
- Note: review was performed by inspecting the diff; tests were not executed as part of this review.
