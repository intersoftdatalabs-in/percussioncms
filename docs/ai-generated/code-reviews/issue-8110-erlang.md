## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

- File: WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx:856 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ExplorerTreeNodeView` cognitive=22 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
**Verdict: no actionable regressions** (0 `[BLOCK]` findings against `origin/main...HEAD`).

### Verification of Previously Reported BLOCKs

1. **Image `assetType`** — **Addressed.**
   - [explorerDragDrop.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/explorerDragDrop.ts#L389-L402) derives `"image"` from `image/*` MIME types or known image extensions and falls back to `"file"`.
   - [ContentExplorerShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L1593-L1599) passes `assetType: explorerUploadAssetTypeForFile(file)` to `uploadAssetFile`, covered by [explorerDragDrop.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts#L306-L317).
2. **Empty-folder drops** — **Addressed.**
   - [DetailList.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1186-L1205) attaches `data-drop-folder-path`, `onDragOver`, and `onDrop` to the empty-folder container so empty folders accept both item and OS file drops.
3. **Copy-vs-move validation** — **Addressed.**
   - [explorerDragDrop.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/explorerDragDrop.ts#L270-L332) rejects self/descendant folder drops for both move and copy, rejects plain moves onto an item's own parent, and permits copy onto the item's own parent across both finder (`path`) and repository (`folderPath`) forms; covered by [explorerDragDrop.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts#L209-L282).
4. **File-drop ACL** — **Addressed.**
   - [ExplorerTree.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ExplorerTree.tsx#L922-L925) and [DetailList.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1619-L1621) forward `accessLevel` to `onDropFiles`; [ContentExplorerShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L1578-L1591) validates via `validateExplorerUploadTarget` before posting, covered by [explorerDragDrop.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts#L284-L304) and documented in [content-explorer.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/content-explorer.md#L1134-L1139).
5. **Self-drop spec targeting** — **Addressed.**
   - [explorer-drag-drop.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L421-L478) opens the seeded folder, verifies the asset row is visible, targets `[data-testid="detail-list"]` using its `data-folder-path`, asserts rejection (`data-outcome="none"`, `/already in this folder/`), and asserts zero mutation POSTs.
6. **Dragstart / subfolder coverage** — **Addressed.**
   - [ContentExplorerShell.dragDrop.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.dragDrop.test.tsx#L300-L375) covers multi-checked vs. single-row `dragStart` payload serialization and dropping onto a subfolder row (`detail-row-dd-dst`).

### Findings

- `[NON-BLOCKING]` [ContentExplorerShell.dragDrop.test.tsx:57](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.dragDrop.test.tsx#L50-L80): `FILE_ITEM`, `FILE_ITEM2`, and `DST_FOLDER` set `folderPath: "/Assets/drag_src"` (parent path), whereas live `PSPathItem.folderPath` from `PSPathItemService` holds the item's own repository path (e.g., `//Folders/$System$/Assets/.../item1`). Harmless here because `itemDropTransfer` omits `folderPath` and [explorerDragDrop.test.ts:209-256](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/explorerDragDrop.test.ts#L209-L256) tests the real server shape.
- `[NON-BLOCKING]` [ContentExplorerShell.dragDrop.test.tsx:266-298](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/ContentExplorerShell.dragDrop.test.tsx#L266-L298): The OS-file drop integration test uploads `dropped.png` (`image/png`) and asserts `calls.upload` length, but does not assert the multipart `FormData` `assetType` field is `"image"` (already unit-tested via `explorerUploadAssetTypeForFile`).
- `[NON-BLOCKING]` [explorer-drag-drop.spec.js:193](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L193-L200) (also lines [307](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L307) and [500](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-drag-drop.spec.js#L500)): `srcFolder` / `dstFolder` return values from `seedDisposableEmptyFolder` are unused.
