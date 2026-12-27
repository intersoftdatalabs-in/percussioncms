# Pre-push local code review — issue 9277
## Erlang (mkd-code-review, machine-only)
## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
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
Converge rounds (max 3): round 1 P2s (unstable related loader identity; related dialog state across item navigation) fixed in dd289106d8; round 2 P2s (preview-only dialog loophole; stale related rows after host slot mutations) fixed in b533a3acb0; round 3 P2 (bulk-attach report destroyed by related-originated canvas version bump) fixed in c33071197d by construction (related-originated writes refresh the host canvas quietly; only host-originated refreshes bump the related sync version) plus a bulk-preservation Vitest. Per the converge cap no fourth Codex round was run; the Erlang static gate was re-run clean after the round-3 fix.

#### Round 1 (fixed)

The related-content integration causes unnecessary reloads during ordinary editing and retains actionable dialog state across item navigation. The 10 added component tests pass, but do not cover these scenarios.

Full review comments:

- [P2] Stabilize the default related-canvas loader — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-9277/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4921-4924
  When `loadRelatedCanvas` is omitted in production, this inline function changes identity on every AssemblyHost render. `EditorRelatedContentPanel` includes `loadCanvas` in its loading effect dependencies, so typing in an assembly field or opening another panel triggers both relationship reads again. That effect also clears choices and hides the insertion form while loading, disrupting ongoing related-content interactions. Memoize the adapter using `loadCanvas` and `templateId` as dependencies.

- [P2] Reset related-content dialog state when the item changes — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-9277/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4917-4918
  When navigating between items without remounting AssemblyHost, the related panel stays open and this component instance is reused. Its item-change loading effect refreshes rows but does not clear `templateRow`, `slotMoveRow`, or insertion drafts. Consequently, a template-change dialog opened for item A can remain visible on item B, and Apply still submits A's relationship ID. Key the panel by content ID or explicitly reset its interaction state on item changes.

#### Round 2 (fixed)

The companion panels introduce a read-only-mode mutation loophole and stale relationship displays after existing assembly slot actions. The 12 added component tests pass, but do not cover these interactions.

Full review comments:

- [P2] Close mutation dialogs when switching to Preview only — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-9277/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4933-4936
  If an author opens the related-content template or slot-move dialog and then selects Preview only, the mounted panel retains that dialog. `EditorRelatedContentPanel` renders these dialogs independently of `readOnly`, and their Apply handlers do not recheck it, so Apply still reaches these mutation callbacks in the supposedly read-only mode. Close/reset pending mutation dialogs on the mode change and guard writes against the current preview-only state.

- [P2] Refresh the related panel after host slot mutations — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-9277/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4937-4938
  With Related content open, removing, inserting, reordering, or moving a relationship through the existing assembly slot controls refreshes only the host canvas; the related panel continues displaying its old rows. Its loading effect depends on `itemId`, `loadCanvas`, `loadLocal`, and its internal reload token, none of which changes when `refreshCanvas()` updates the host. Consequently authors can see removed relationships and act on stale relationship IDs until they close and reopen the panel. Pass an explicit relationship refresh version or otherwise synchronize the panel after host slot mutations without refetching on every field edit.

#### Round 3 (fixed)

The related-content integration unmounts ongoing bulk operations after their first successful insert, losing progress and failure reporting. All 14 supplied companion-panel tests pass, but they do not exercise bulk attach.

Review comment:

- [P2] Preserve the related panel during its own bulk mutations — ~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-9277/WebUI/src/main/ts/assembly/AssemblyHost.tsx:4961-4965
  When bulk attach successfully inserts its first item, this callback calls `refreshCanvas()`, which increments `slotCanvasVersion` and remounts `EditorRelatedContentPanel`. That destroys the active bulk dialog, busy state, and eventual attached/skipped/failed report while `saveRelatedBulkAttach()` continues processing the remaining items on the unmounted instance. Consequently, partial failures disappear and users can start another operation before the original batch finishes. Refresh the host canvas without remounting the originating panel, or defer invalidation until the batch report is dismissed.
