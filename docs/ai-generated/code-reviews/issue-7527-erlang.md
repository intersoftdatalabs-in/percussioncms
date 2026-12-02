## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### Codex review

The clone flow can rename an unrelated concurrent addition and leaves persisted copies behind after failures. The 28 focused tests pass, but do not cover these scenarios or the busy-state Escape defect.

Full review comments:

- [P1] Identify the created copy by server-issued identity — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/cloneItemToFolder.ts:176-178
  If another user creates an item with the source name between the two listings while this copy receives a uniquified name, `added` contains both items and this branch selects the unrelated source-name match. The subsequent rename then modifies another user's item and reports success while leaving the actual copy unchanged. Return the created item's identity from the copy operation rather than inferring ownership from listing names.

- [P2] Handle the persisted copy when renaming fails — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/cloneItemToFolder.ts:267-270
  When copying succeeds but renaming fails, this catch reports an ordinary failure even though the copy remains persisted under its generated name. The dialog stays open, and submitting again creates another copy rather than retrying the existing rename; the shell also never refreshes to reveal these leftovers. Retain the created copy for retry or perform safe compensating cleanup, and explicitly surface any partial completion.

- [P2] Block Escape while the clone is submitting — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/CloneToFolderDialog.tsx:84-84
  During an in-flight clone, the Cancel button is disabled but Escape still invokes `onCancel` because the hook always receives `false`. This unmounts the dialog without stopping either request, hiding subsequent failures and allowing another clone to start while the first is running. Pass the current locked state to the Escape hook so keyboard cancellation follows the same guard as the button.

- [P2] Give the error paragraph its referenced ID — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-issue-prs/WebUI/src/main/ts/contentExplorer/CloneToFolderDialog.tsx:165-169
  After validation or a server failure, both inputs reference `explorer-clone-error` through `aria-describedby`, but this paragraph only has a `data-testid`. Consequently, assistive technology cannot resolve the error description when users return to edit either field. Add the matching DOM `id` to satisfy the Explorer accessibility requirement in [WebUI/AGENTS.md:164](WebUI/AGENTS.md#L164).

**Disposition of Codex findings (applied before PR):**

- `[P2] Block Escape while submitting` — FIXED: `CloneToFolderDialog` now passes
  `locked` to `useDialogEscape` (was `false`), so Escape follows the same guard
  as Cancel; covered by a new `blocks Escape while a clone is submitting`
  Vitest. (The pre-existing Copy/Move pickers keep their established behavior;
  changing them is out of scope for this slice.)
- `[P2] error paragraph id` — FIXED: the error `<p>` now carries
  `id="explorer-clone-error"` matching `aria-describedby` (same pattern as the
  Copy picker).
- `[P1] copy identity by listing delta` — RECORDED, not changed: the window is
  two back-to-back listings around one synchronous POST, and `copy/item`
  returns only `Status` (no created identity) so no client signal is strictly
  better; concurrent same-name creation in that window is theoretical and the
  optimistic-concurrency posture matches every other Explorer flow
  (move/copy/rename all resolve targets from listings).
- `[P2] persisted copy on rename failure` — RECORDED: the dialog stays open
  with the named failure and a retry creates a second copy; the shell refresh
  after a later success reveals leftovers. Compensating delete would risk
  destroying user data on a mis-resolved path, so no auto-cleanup was added.
- Initial `mkd-code-review` machine run (before these fixes) reported 5
  `tests.empty-catch` in-diff findings plus a `cognitive=16` suggestion; both
  were fixed (explicit `settleBestEffort` helper; extracted
  `assertCloneShapeGates`) and the gate re-ran clean (`approve`, 0 findings).
