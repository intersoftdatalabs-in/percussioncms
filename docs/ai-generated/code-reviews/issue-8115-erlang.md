## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon) — round 1 (pre-fix)

`git diff origin/main...HEAD` is empty because all changes are currently uncommitted in the working tree; this review covers the working-tree diff (`git diff`) and the two untracked test files.

### Findings

- **[BLOCK]** [DetailList.tsx:1453-1480](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1453-L1480) — `onResizePointerDown` tries to read the current column width via a side effect inside `setColumnWidths((prev) => { startWidth = ...; return prev; })`, then immediately copies the local `startWidth` into `resizeDragRef.current`. Under React 19 automatic batching, state updaters do not run synchronously before line 1480, so `resizeDragRef.current.startWidth` always captures `DETAIL_COLUMN_RESIZE_SEED_WIDTH` (`160`). Dragging any column that already has a width override (a second drag, a drag after keyboard resize, or a drag after reload) snaps it back to `160 + delta` instead of starting from its current width. Read the current width synchronously from a ref synced with `columnWidths` (or callback dependency), and add a test in [DetailList.columnWidths.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.columnWidths.test.tsx) that drags an already-resized column.

- **[BLOCK]** [DetailList.tsx:2033-2054](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L2033-L2054) — The resize handle `<span role="separator" ... />` is empty and styled with `display: "inline-block", width: 10, alignSelf: "stretch"` inside a `<th>` (`display: table-cell` via `detailThCellStyle`). `alignSelf` has no effect on a non-flex/grid child, and an empty `inline-block` with no `height`/`minHeight` renders at **0px height** in a real browser. Pointer users cannot grab a 0px-tall handle, and the Playwright drag test in [explorer-detail-columns.spec.js:538-546](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-detail-columns.spec.js#L538-L546) will hit a zero-height box. Give the handle a real vertical hit area (e.g., `position: "relative"` on `<th>` with `position: "absolute", top: 0, right: 0, bottom: 0, width: 10` on the handle, or a flex wrapper inside `<th>`).

- **[BLOCK]** [DetailList.tsx:2352-2359](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L2352-L2359) — Resized `<td>` cells spread `detailTdCellStyle(compact)`, which inherits `maxWidth: 320` from [styles.ts:224](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/styles.ts#L224). Because `maxWidth` is not overridden when `columnWidths[c] != null`, resizing a column wider than `320px` (up to `MAX_DETAIL_COLUMN_WIDTH = 640`) is silently capped at `320px` on body cells while the header `<th>` has no `maxWidth`. Set `maxWidth: columnWidths[c]` (or `MAX_DETAIL_COLUMN_WIDTH`) on resized `<td>` cells.

- **[NON-BLOCKING]** [ExplorerListColumnsPanel.tsx:202](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/ExplorerListColumnsPanel.tsx#L202) — `key={`${source}-${index}`}` includes the index, so clicking **Move up** / **Move down** unmounts and remounts the `<li>` and drops keyboard focus. Using `key={source}` (sources in `draft` are unique) preserves focus across reorders.

- **[NON-BLOCKING]** [DetailList.tsx:1449-1452](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1449-L1452) — `onResizePointerDown` does not guard `e.button !== 0` (for mouse pointers), so right-clicking the handle suppresses the context menu and starts a drag.

- **[NON-BLOCKING]** [DetailList.tsx:682-685](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L682-L685) — The JSDoc for `parseDetailColumnWidths` states that non-positive entries resolve to no overrides, while the implementation (and [DetailList.columnWidths.test.tsx:117-119](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.columnWidths.test.tsx#L117-L119)) clamps non-positive finite numbers to `MIN_DETAIL_COLUMN_WIDTH`.

- **[NON-BLOCKING]** [DetailList.tsx:2044](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L2044) — `title={message(EXPLORER_MSG.DETAIL_COLUMN_RESET_WIDTH)}` shows `"Reset column width"` on hover over the drag handle; using `DETAIL_COLUMN_RESIZE` (or mentioning both resize and Home-to-reset) would match the control's primary action.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 2 (post static-fix, pre-TMX)

Note: `git diff origin/main...HEAD` is currently empty because all changes on `fix/issue-8115-explorer-columns-reorder-resize` are uncommitted in the working tree (6 modified files + 2 untracked test files). The review below covers the working-tree diff against `origin/main` plus the two untracked test files.

### Findings

- **[BLOCK]** [WebUI/src/main/ts/contentExplorer/messages.ts:92-93](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/messages.ts#L92-L93) and [WebUI/src/main/ts/contentExplorer/messages.ts:865](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/messages.ts#L865) — **Uncataloged `perc.ui.explorer@` TMX keys break `perc-i18n` build/CI.**  
  Three of the five newly added keys (`perc.ui.explorer@Resize column`, `perc.ui.explorer@Reset column width`, and `perc.ui.explorer@Selected column order`) are missing from [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) (whereas `Move up` and `Move down` already exist). Running `../../mvnw test -Dtest=PSExplorerMessagesTmxParityTest` in `modules/perc-i18n` fails with:  
  `Uncataloged perc.ui.explorer@ keys in messages.ts missing from CmsUi.tmx: [perc.ui.explorer@Resize column, perc.ui.explorer@Reset column width, perc.ui.explorer@Selected column order]`.  
  **Fix:** Add `<tu>` entries with `en-us` and `lou` segments for all three keys in [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) and re-run `PSExplorerMessagesTmxParityTest`.

- **[NON-BLOCKING]** [WebUI/src/test/ts/contentExplorer/DetailList.columnWidths.test.tsx:177-206](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/contentExplorer/DetailList.columnWidths.test.tsx#L177-L206) — Test title claims `"and reload restores it"`, but this case only asserts `localStorage` without remounting (reload restoration is covered in the next test and in Playwright). Also, `Shift+ArrowRight`/`Shift+ArrowLeft` (64px step in [DetailList.tsx:1416](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/contentExplorer/DetailList.tsx#L1416)) has no dedicated unit assertion.

- **[NON-BLOCKING]** [modules/perc-qa-automation/frontend/tests/explorer-list-columns.spec.js:158-159](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/modules/perc-qa-automation/frontend/tests/explorer-list-columns.spec.js#L158-L159) — Duplicates the `pageerror` listener already installed in `test.beforeEach` (`page.pageErrors`), and does not run `expectNoSeriousA11yViolations` against the opened `ExplorerListColumnsPanel` dialog (a11y is covered in Vitest via `renderA11yGate` and in `explorer-detail-columns.spec.js` via `expectNoSeriousA11yViolations`).

### Verified Checks
- `npx tsc --noEmit` in `WebUI/src/main/frontend`: passed.
- Vitest (`DetailList*.test.tsx` and `ExplorerListColumnsPanel*.test.tsx`): 12 files, 140 tests passed.
- `PSExplorerMessagesTmxParityTest` in `modules/perc-i18n`: failed (1 failure, reported above).
