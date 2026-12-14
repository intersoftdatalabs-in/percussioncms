## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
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

- File: WebUI/src/main/ts/contentExplorer/actionDispatch.ts:552 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `classifyAction` cognitive=22 (max 20), cyclomatic=35 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon) — round 1

Round 1 raised 4 in-diff [BLOCK] findings; all were fixed before the final diff (unconditional panel/hint callback, `!isFolder` render guards, restored generic legacy-file dispatch tests, history-call assertions in the Playwright folder test), plus 3 adopted [NON-BLOCKING] hardenings. Raw sanitized round-1 report follows:

### Review Findings (`git diff origin/main...HEAD`)

#### `[BLOCK]`

1. **[actionDispatch.ts:3592-3595](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L3592-L3595) & [ContentExplorerShell.tsx:2900-2904](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L2900-L2904)** — Broken empty/folder-selection contract and failing Playwright test ([explorer-lifecycle-analysis.spec.js:396-408](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/modules/perc-qa-automation/frontend/tests/explorer-lifecycle-analysis.spec.js#L396-L408)).
   - `handleLifecycleAnalysisAction` returns `ACTION_NEEDS_ITEM` before calling `ctx.onShowLifecycleAnalysis`, and `ContentExplorerShell` also guards `if (item && !isFolder(item))`.
   - Clicking **Lifecycle Analysis** with no selection or a folder selected never sets `showLifecycleAnalysis` to `true`, so `explorer-lifecycle-hint` ([ContentExplorerShell.tsx:5914-5929](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5914-L5929)) is never rendered. This contradicts [content-explorer.md:318](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/product-docs/8.2/admin/content-explorer.md#L318) and will fail `explorer-lifecycle-analysis.spec.js:397` (`expect(explorer-lifecycle-hint).toBeVisible()`).
   - **Fix:** Match `handleRevisionsAction` ([actionDispatch.ts:3564-3568](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L3564-L3568)): invoke `ctx.onShowLifecycleAnalysis?.()` unconditionally before the item/folder guard (and remove the `if (item && !isFolder(item))` guard in `ContentExplorerShell.tsx:2901`).

2. **[ContentExplorerShell.tsx:5896](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5896) & [ContentExplorerShell.tsx:5917](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5917)** — Incomplete folder check (`selection.item.type !== "folder"` instead of `!isFolder(selection.item)`).
   - Folders with a numeric content ID and `type: "Folder"`, `type: "SITE"`, `category: "FOLDER"`, or an omitted `type` with a trailing-slash path (all handled by `isFolder`) bypass `type !== "folder"` once `showLifecycleAnalysis` is open, mounting `<LifecycleAnalysisPanel>` and firing `revisions`/`pubhistory` requests for a folder.
   - **Fix:** Use `!isFolder(selection.item)` in both render conditions.

3. **[actionDispatch.test.ts:5563-5639](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/test/ts/contentExplorer/actionDispatch.test.ts#L5563-L5639)** — Removed the only unit tests covering `handleLegacyFileAction` (`kind === "legacy-file"` safe navigation and `javascript:` URL rejection).
   - Repurposing those two tests for `Lifecycle_Analysis` (now `"client"`) left zero tests exercising `safeNavigate` or `javascript:` URL rejection on a `"legacy-file"` action (`safeNavigateMock` is now only asserted with `not.toHaveBeenCalled()`).
   - **Fix:** Keep the `handleLegacyFileAction` safe-navigation and `javascript:` rejection tests using a generic legacy-file action name alongside the new `Lifecycle_Analysis` tests.

4. **[explorer-lifecycle-analysis.spec.js:409-412](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/modules/perc-qa-automation/frontend/tests/explorer-lifecycle-analysis.spec.js#L409-L412) (with [explorer-lifecycle-analysis.spec.js:105-119](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/modules/perc-qa-automation/frontend/tests/explorer-lifecycle-analysis.spec.js#L105-L119))** — Vacuous assertion for folder history endpoint calls.
   - The assertion message claims `folder lifecycle must not call history endpoints`, but `watchBlocked` only records legacy URLs (`lifecycleanalysis`, `rx_reports/`, `checkoutaadoc`, `sys_cxsupport/`, `sys_compare`) and ignores `itemmanagement/item/revisions/` and `itemmanagement/item/pubhistory/`.
   - **Fix:** Record/assert on the REST history routes as well in the folder/empty-selection test.

---

#### `[NON-BLOCKING]`

1. **[actionDispatch.ts:224-227](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L224-L227) & [menuCatalogLoad.ts:270-290](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/menuCatalogLoad.ts#L270-L290)** — `isRetiredCatalogActionName` is exported from `actionDispatch.ts` but unused, while `menuCatalogLoad.ts` duplicates the list in `RETIRED_CATALOG_ACTION_NAMES` with a slightly different normalization (`replace(/[\s_-]/g, "")` vs `normalizeActionName`'s `replace(/[\s-]/g, "_")`).
2. **[LifecycleAnalysisPanel.tsx:288-292](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/LifecycleAnalysisPanel.tsx#L288-L292)** — Publishing history column headers `Server`, `Location`, and `Operation` are hardcoded English literals while the sibling headers in the same table use `message(EXPLORER_MSG.*)`.
3. **[LifecycleAnalysisPanel.tsx:149-160](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/LifecycleAnalysisPanel.tsx#L149-L160)** — When both requests fail, `lifecycle-load-error` renders only `revisions.message`, discarding `publishing.message` (and when `revisions` throws an `Error` with its own message, does not show the `Could not load lifecycle analysis` fallback mentioned in [content-explorer.md:318](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/product-docs/8.2/admin/content-explorer.md#L318)).

### LLM re-review (agy / gemini-pro-orchestrator-neon) — full slice

Reviewed `git diff origin/main...HEAD` (`4975b879bc`, 11 files) against `AGENTS.md`, `WebUI/AGENTS.md`, and `modules/perc-qa-automation/AGENTS.md`. Verified `npx tsc --noEmit` (0 errors) and `npx vitest run` on the 3 touched test suites (299/299 passed).

**No `[BLOCK]` findings** (no actionable regressions).

### `[NON-BLOCKING]` Findings

- **[NON-BLOCKING]** [explorer-lifecycle-analysis.spec.js:437-440](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/modules/perc-qa-automation/frontend/tests/explorer-lifecycle-analysis.spec.js#L437-L440): In `"retired aa_table_editor never reaches the toolbar"`, `toHaveCount(0)` runs immediately after `openExplorer(page)` without first waiting for a sibling action injected by the same `stubExplorer` response (e.g. `action-toolbar-item-Lifecycle_Analysis`) to be visible. Waiting for the sibling button first guarantees the stubbed catalog has rendered before asserting `aa_table_editor` was pruned.
- **[NON-BLOCKING]** [LifecycleAnalysisPanel.test.tsx:122-124](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/test/ts/contentExplorer/LifecycleAnalysisPanel.test.tsx#L122-L124): `loaders({ publishing: Promise.reject(new Error("nope")) })` creates an eagerly rejected promise before `render()` attaches a rejection handler. Using `loadPublishingHistory={vi.fn().mockRejectedValue(new Error("nope"))}` (matching the test on line 138) avoids any unhandled-rejection timing hazard across runtimes.
- **[NON-BLOCKING]** [LifecycleAnalysisPanel.tsx:59-67](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/LifecycleAnalysisPanel.tsx#L59-L67): `formatCellDate` formats `Date` instances via `toISOString()` and falls back to `String(value)`. Since `ItemPublishingHistory.publishedDate` allows `number` (epoch ms), a numeric timestamp would render as raw milliseconds rather than an ISO date string.
- **[NON-BLOCKING]** [ContentExplorerShell.tsx:5896-5910](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5896-L5910) / [LifecycleAnalysisPanel.tsx:172-177](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8116/WebUI/src/main/ts/contentExplorer/LifecycleAnalysisPanel.tsx#L172-L177): Both the outer `<section>` in `ContentExplorerShell` and the inner `<section role="region">` in `LifecycleAnalysisPanel` carry the same `aria-label` (`LIFECYCLE_PANEL_REGION`), creating a nested duplicate landmark (mirrors the preexisting `RevisionsPanel` wrapper pattern).

### Post-review delta (static gate re-run, still approve)

After the re-review: side-panels container gained keyboard access (`tabIndex={0}` + `role=region` + `SIDE_PANELS_REGION` label) for the `scrollable-region-focusable` axe finding the tall lifecycle panel exposes; Playwright stub dedupes the live `Lifecycle_Analysis` seed entry. `tsc --noEmit` 0 errors, contentExplorer Vitest 201 files / 2546 tests green, static gate re-run: approve, 0 blocking, 0 in-diff.
