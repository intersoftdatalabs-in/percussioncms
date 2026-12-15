# Pre-push local code review — issue #8169

Parent: #4530. Branch: fix/issue-8169-explorer-view-search-select-actions.

## Static gate (mkd-code-review --machine-only, final re-run)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-pro-orchestrator-neon, first pass — 3 BLOCKs, all fixed)

> **Note:** `git diff origin/main...HEAD` is empty because `HEAD` is at `origin/main` (`684829d3cf`) and the 11 changed files are currently **staged in the index**. The review below covers the staged diff against `origin/main` (`git diff origin/main`).

### Findings

1. **[BLOCK]** [viewSearchResultRows.tsx:61-75](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L61-L75) (wired at [ContentExplorerShell.tsx:5325-5329](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5325-L5329), [ContentExplorerShell.tsx:5391-5395](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5391-L5395)) — **Data loss / wrong-target mutation & broken contract: parent folder path is placed in `PSPathItem.path`.**
   - `viewSearchResultToPathItem` sets `path: result.folderPath ?? ""`, where `result.folderPath` is the **parent folder** path (e.g. `/Sites/Demo`, as used in `handleSearchReveal` at [ContentExplorerShell.tsx:3048-3051](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L3048-L3051)).
   - Previously that shape was only passed to `openInEditor` / `recordRecentOpen`. Now it is fed into `selection.item`, `multiSelectedItems`, and `handleItemContextMenu`, where path-based shell actions treat `item.path` as the **target item's own path**:
     - `ReducedActions.tsx` (`onDelete`, `onRename`, `onMove`, `onCopy`, `onClone` at [ReducedActions.tsx:760-836](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ReducedActions.tsx#L760-L836)) sends `item.path` (the parent folder) to `deleteFolderItem` / `deleteItem` / `renameFolderItem` / `moveFolderItem` / `copyFolderItem`.
     - `ItemPropertiesPanel` ([ContentExplorerShell.tsx:5492-5494](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5492-L5494)) receives `itemPath={String(selection.item.path)}` (the parent folder).
     - If `result.folderPath` has a trailing `/` and `result.type` is unrecognized/omitted, `isFolder` ([selection.ts:248-249](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/selection.ts#L248-L249)) misclassifies the item as a folder.
     - For rows without an `id`, `explorerMultiSelectKey` ([selection.ts:235-237](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/selection.ts#L235-L237)) collides all sibling rows on the same parent `folderPath`, and `handleSelectItem` ([ContentExplorerShell.tsx:2034](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L2034)) calls `findItemByPath(bound.path)` on the parent folder.
   - **Fix:** Derive the item's actual path (or leave `path` empty rather than storing the parent folder path as `item.path`) so path-based actions cannot target the parent folder, and add unit coverage verifying `path` is never the bare parent folder for non-folder items.

2. **[BLOCK]** [viewSearchResultRows.tsx:215-233](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L215-L233) — **Keyboard `Enter` bubbles from child controls and fires `onOpen` erroneously.**
   - `<li onKeyDown={...}>` invokes `onOpen?.(r)` on `e.key === "Enter"` without checking `e.target === e.currentTarget`.
   - Because the checkbox `<input>`, **Open** `<button>`, and **Reveal** `<button>` are descendants of `<li>` and do not stop `keydown` propagation:
     - Pressing `Enter` on the **Reveal** button fires both `onOpen(r)` and `onReveal(r)`.
     - Pressing `Enter` on the **Open** button fires `onOpen(r)` twice (once on `keydown`, once on `click`).
     - Pressing `Enter` on the checkbox fires `onOpen(r)`.
   - **Fix:** Only handle `Enter` when `e.target === e.currentTarget` (and add a regression test for pressing `Enter` on the Reveal/Open buttons and checkbox).

3. **[BLOCK]** [viewSearchResultRows.tsx:153-163](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L153-L163), [viewSearchResultRows.tsx:251-254](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L251-L254) & [viewSearchResultRows.test.tsx:177-194](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/viewSearchResultRows.test.tsx#L177-L194) — **Stale `rowRefs.current.length` breaks keyboard row navigation after `rows` shrinks, and Arrow/Home/End navigation has no unit tests.**
   - `rowRefs.current` is never truncated when `rows` shrinks (e.g., paging to a shorter last page or re-running search with fewer results). Unmounted slots become `null`, while `rowRefs.current.length` remains at the prior max length.
   - `focusRow` uses `const total = rowRefs.current.length` and `End` calls `focusRow(rowRefs.current.length - 1)`, which resolves to `null` (making `End` a no-op and breaking `ArrowDown`/`ArrowUp` wrap-around).
   - Additionally, `viewSearchResultRows.test.tsx` has no behavioral tests for `ArrowDown`, `ArrowUp`, `Home`, or `End` navigation (which is new logic in this diff and documented in [content-explorer.md:1393-1394](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/product-docs/8.2/admin/content-explorer.md#L1393-L1394)).
   - **Fix:** Truncate `rowRefs.current.length = rows.length` (and use `rows.length` in `focusRow` / `End`), and add behavioral unit tests covering `ArrowDown`, `ArrowUp`, `Home`, `End`, and rerendering with fewer rows.

4. **[NON-BLOCKING]** [viewSearchResultRows.tsx:155-156](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L155-L156) — `selectedCount` uses `checkedKeys.size` (global shell `multiSelectedIds.size`), so if selections persist across view/search switches or while both a view and search panel are open, the panel's live region announces the shell-wide count even when none of the current panel's rows are checked. Acceptable if intended to mirror the menu bar, otherwise consider clarifying or scoping.

## LLM review (agy, re-run after fixes — no actionable regressions)

All three prior `[BLOCK]` findings are fixed, and there are **no actionable regressions** (`[BLOCK]` findings) in the diff against `origin/main`.

### Prior `[BLOCK]` verification

1. **`PSPathItem.path` is empty, never parent `folderPath` — Fixed**
   - [viewSearchResultRows.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L63-L77): `viewSearchResultToPathItem` sets `path: ""` and keeps `folderPath: result.folderPath`.
   - [ContentExplorerShell.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L3040-L3048): `handleSearchOpen` now delegates to `viewSearchResultToPathItem(result)` instead of assigning `result.folderPath` to `path`.
   - Verified by unit assertions in [viewSearchResultRows.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/viewSearchResultRows.test.tsx#L77-L97), [SearchPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/SearchPanel.test.tsx#L535-L541), and [ViewResultsPanel.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/ViewResultsPanel.test.tsx#L198-L202).

2. **Row-level `Enter` does not fire on child buttons/checkbox — Fixed**
   - [viewSearchResultRows.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L237-L246): `if (e.target !== e.currentTarget) return;` guards `onOpen?.(r)` so `Enter` on Open/Reveal buttons or the checkbox does not double-fire or trigger row open.
   - Verified by behavioral test in [viewSearchResultRows.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/viewSearchResultRows.test.tsx#L196-L211).

3. **`rowRefs` truncation + Arrow/Home/End tests — Fixed**
   - [viewSearchResultRows.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L155-L170): `rowRefs.current.length` is truncated to `rows.length` when rows shrink, and `focusRow` bounds indices by `rows.length`.
   - Verified by behavioral tests covering `ArrowDown`, `ArrowUp`, `Home`, `End`, wrap-around, and post-shrink `End`/`ArrowDown` in [viewSearchResultRows.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/test/ts/contentExplorer/viewSearchResultRows.test.tsx#L213-L254).

### Findings

- `[NON-BLOCKING]` [viewSearchResultRows.tsx:32](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L32): The file-header JSDoc still says `id, name/title, parent folder path, type, plus folder path and display properties`; updating it to match the function JSDoc on lines 55–61 (that `path` is intentionally empty and `folderPath` carries the parent folder) would avoid confusion.
- `[NON-BLOCKING]` [viewSearchResultRows.tsx:199-201](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L199-L201): When `rows` shrinks, React invokes the unmounting `<li>`'s ref callback with `null` during commit, setting `rowRefs.current[idx] = null` and re-extending the array with a trailing `null` until the next render. Harmless because `focusRow` bounds by `rows.length` and the entry is `null`, not a stale node; checking `if (el == null) { if (idx < rowRefs.current.length) rowRefs.current[idx] = null; } else { rowRefs.current[idx] = el; }` avoids re-extending.
- `[NON-BLOCKING]` [viewSearchResultRows.tsx:227-236](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-20261215/WebUI/src/main/ts/contentExplorer/viewSearchResultRows.tsx#L227-L236): Unlike `onContextMenu` (which returns early on `!onItemContextMenu`), `ContextMenu` / `Shift+F10` still calls `e.preventDefault()`, `e.stopPropagation()`, and `onSelectItem?.(item)` when `onItemContextMenu` is unwired. Guarding with `if (!onItemContextMenu) return;` would keep keyboard and mouse behavior identical on unwired rows.

*(Note: `WebUI/node_modules` is not present in this worktree, so Vitest was not executed here; review is based on static inspection of the full diff.)*
