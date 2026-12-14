## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 42 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ViewAdaptor.java:640 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 640)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ViewAdaptor.java:269 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `saveView` cognitive=21 (max 20), cyclomatic=25 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.
Note: `HEAD` is currently at `origin/main` (`git diff origin/main...HEAD` is empty); this review covers the 40 staged files in the index (`git diff --cached`).

### [BLOCK]

1. **Rename success notice is immediately wiped/unmounted after parent re-selects the renamed key**
   - [SearchRenameSection.tsx:68-71](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SearchRenameSection.tsx#L68-L71), [SearchDetailPanel.tsx:171-208](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SearchDetailPanel.tsx#L171-L208), [SearchDetailPanel.tsx:433-437](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SearchDetailPanel.tsx#L433-L437), [SearchesPanel.tsx:105](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SearchesPanel.tsx#L105)
   - [ViewRenameSection.tsx:68-71](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewRenameSection.tsx#L68-L71), [ViewDetailPanel.tsx:178-215](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewDetailPanel.tsx#L178-L215), [ViewDetailPanel.tsx:434-438](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewDetailPanel.tsx#L434-L438), [ViewsPanel.tsx:111-119](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewsPanel.tsx#L111-L119)
   - [SiteRenameSection.tsx:59-62](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SiteRenameSection.tsx#L59-L62), [SiteDetailPanel.tsx:184-187](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SiteDetailPanel.tsx#L184-L187)
   - [developer-search-view-rename.spec.js:194](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/modules/perc-qa-automation/frontend/tests/developer-search-view-rename.spec.js#L194), [developer-search-view-rename.spec.js:252](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/modules/perc-qa-automation/frontend/tests/developer-search-view-rename.spec.js#L252), [developer-search-view-rename.spec.js:315](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/modules/perc-qa-automation/frontend/tests/developer-search-view-rename.spec.js#L315)
   - **Problem**: On rename success, each `*RenameSection` sets `renameNotice` and calls `onRenamedSuccess`, which causes the parent panel (`SearchesPanel`, `ViewsPanel`, `SitesPanel`) to update `selected` to the new name. That prop change immediately triggers `useEffect(() => { setRenameError(null); setRenameNotice(null); }, [name|siteName])` (clearing the notice on the next effect flush), and for Search/View also triggers `useEffect([idOrName])` in `SearchDetailPanel`/`ViewDetailPanel`, which sets `detail(null)`, `notice(null)`, and `loading(true)`—unmounting the rename section and wiping both notices. This breaks the confirmation UX and directly fails the three `developer-*-rename-notice` visibility assertions in `developer-search-view-rename.spec.js`. (Unit tests missed this because `onRenamed`/`onUpdated` is a no-op mock that never updates props.)
   - **Fix**: Guard the `useEffect` reset against self-triggered renames (e.g., track a `justRenamedToRef` or skip resetting `renameNotice` / refetching when `idOrName` already matches `detail?.name`), and add a panel-level test that updates the prop on `onRenamed`/`onUpdated` and asserts the notice persists.

2. **Site rename leaves the Sites catalog stale when returning to the list**
   - [SiteDetailPanel.tsx:184-187](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SiteDetailPanel.tsx#L184-L187) (and [SitesPanel.tsx:107](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SitesPanel.tsx#L107))
   - [developer-search-view-rename.spec.js:274-331](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/modules/perc-qa-automation/frontend/tests/developer-search-view-rename.spec.js#L274-L331)
   - **Problem**: `SiteDetailPanel.handleRenamedSuccess` calls `onUpdated?.(renamed)`, and `SitesPanel` passes `onUpdated={(s) => setSelected(s)}` without updating `items` or calling `reload()`. Clicking Back after renaming a site still displays the old site name in the catalog table, and opening that stale row calls `getSite(oldName)` (404). The Playwright test is named `"Developer site rename updates the detail and catalog"` but never clicks Back to verify the catalog row.
   - **Fix**: Update `SitesPanel` (`onUpdated` or a dedicated `onRenamed` handler) to replace the old row in `items` and reload the catalog, and verify the catalog row in `SitesPanel.test.tsx` and `developer-search-view-rename.spec.js`.

3. **Broken contract on case-only renames between frontend and backend**
   - [searchRename.ts:36-48](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/searchRename.ts#L36-L48), [viewRename.ts:37-52](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/viewRename.ts#L37-L52), [searchViewRename.test.ts:38](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/test/ts/developer/searchViewRename.test.ts#L38), [searchViewRename.test.ts:59](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/test/ts/developer/searchViewRename.test.ts#L59)
   - [SearchAdaptor.java:279-281](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java#L279-L281), [ViewAdaptor.java:354-356](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/projects/sitemanage/src/main/java/com/percussion/apibridge/ViewAdaptor.java#L354-L356)
   - **Problem**: The frontend explicitly enables and tests case-only renames (`"NightlyQA"` -> `"nightlyqa"`, `"a case-only change still counts"`), POSTs the new casing, and displays `"Search renamed."` / `"View renamed."`. However, `SearchAdaptor.renameSearch` and `ViewAdaptor.renameView` short-circuit on `name.equalsIgnoreCase(existing.getName().trim())` and return `toDef(existing, true)` without calling `setName` or saving—silently discarding the rename while returning 200.
   - **Fix**: Either support case-only renames in both adaptors (short-circuit only on exact `name.equals(...)`, and skip `assertNameUnique(name)` when `name.equalsIgnoreCase(existingName)`), or reject case-only changes client-side (`next.toLowerCase() !== current.toLowerCase()`).

4. **Renaming a freshly created view leaves `createdKey` / `writeKey` stale (subsequent Save/Delete 404)**
   - [ViewsPanel.tsx:111-119](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewsPanel.tsx#L111-L119), [ViewDetailPanel.tsx:434-438](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/ViewDetailPanel.tsx#L434-L438)
   - **Problem**: If a user creates a view (`selected.idOrName === "new"` -> `idOrName={null}`, `createdKey` set to the created name) and immediately renames it without clicking Back, `ViewsPanel.handleRenamed` leaves `selected` as `"new"` and `ViewDetailPanel.handleRenamedSuccess` does not update `createdKey`. `writeKey` (`idOrName || createdKey || normalizeViewName(name)`) stays stuck on the pre-rename name, causing subsequent Save (`PUT`) or Delete (`DELETE`) requests to 404.
   - **Fix**: Update `setCreatedKey(renamed.name)` when `createdKey != null` in `ViewDetailPanel.handleRenamedSuccess` (and `SearchDetailPanel.handleRenamedSuccess` for consistency), or update `selected` in `ViewsPanel.handleRenamed` to the renamed key.

5. **Missing `product-docs/` companion update for the new Site rename UI (AGENTS.md hard gate)**
   - [SiteRenameSection.tsx:1-193](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SiteRenameSection.tsx#L1-L193), [SiteDetailPanel.tsx:369-376](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/SiteDetailPanel.tsx#L369-L376), [sites.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/product-docs/8.2/admin/sites.md)
   - **Problem**: `developer-searches.md` and `developer-views.md` were updated, but `product-docs/8.2/admin/sites.md` was not updated for the new **Rename site** UI (`POST /services/sites/{nameOrId}/rename`). Per repo `AGENTS.md` (*Product documentation (HARD GATE)*), user-visible WebUI flows must ship with matching `product-docs/` updates in the same PR.

### [NON-BLOCKING]

1. **Missing target-name packaged guard for search rename (asymmetric with views)**
   - [SearchAdaptor.java:275-282](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/projects/sitemanage/src/main/java/com/percussion/apibridge/SearchAdaptor.java#L275-L282), [searchRename.ts:36-48](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/WebUI/src/main/ts/developer/searchRename.ts#L36-L48)
   - `ViewAdaptor.renameView` (`ViewAdaptor.java:357-360`) and `isViewRenameReady` (`viewRename.ts:49-51`) reject renaming a custom view *to* a packaged name (403 / disabled). `SearchAdaptor.renameSearch` and `isSearchRenameReady` only check the source name, not `isPackagedSearch(name)` / `isPackagedSearchName(next)`. If `Default_Search`/`RC_Search` is absent in a minimal DB, a custom search could be renamed into a packaged name and locked out of future edits/renames.

2. **Out-of-scope edits mixed into the staged diff**
   - [ContentTypeAdaptor.java:876-877](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java#L876-L877) (`CT_ICON_STRATEGY` gap text) and [shell-ia.md:22](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-wl-8124/product-docs/8.2/developer/shell-ia.md#L22) (Detail rail description) are unrelated to #8125 and should be dropped from this commit unless intentionally bundled.

## Follow-up — LLM review mitigations (same turn, before PR)

All five `[BLOCK]` findings above were fixed and covered by tests before the
PR was opened:

1. Rename-notice wipe on parent reselect — `renamedToRef` guards skip the
   `[idOrName]` refetch in `SearchDetailPanel`/`ViewDetailPanel`, and
   `lastRenamedRef` guards keep the section notice across the reselect;
   panel tests rerender under the new key and assert the notice persists
   with no refetch.
2. Stale Sites catalog after rename — `SitesPanel.handleRenamed` replaces
   the row, reselects, and reloads; `SiteDetailPanel.onRenamed` added;
   `SitesPanel.test.tsx` and the Playwright spec assert the catalog row.
3. Case-only rename contract — adaptors short-circuit only on exact match
   and skip the uniqueness probe on case-only change; frontend keeps
   offering case-only renames; JUnit covers both.
4. Stale `createdKey` after create-then-rename — detail panels re-key
   `createdKey` on rename success.
5. `product-docs/8.2/admin/sites.md` — added a "Rename a site" section.

`[NON-BLOCKING]` 1 (search→packaged-name guard) was also fixed on both
layers. `[NON-BLOCKING]` 2 (drop the `CT_ICON_STRATEGY` / `shell-ia.md`
edits) was rejected: #8125 explicitly requires those stale-gap cleanups.
