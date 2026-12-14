# Erlang review — issue #8117 (React Assembly Compare / compare.jsp retirement)

Branch: `fix/issue-8117-assembly-compare` · base `origin/main` · parent #4530

## Machine analysis (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 34 analyzed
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

- File: WebUI/src/main/ts/contentExplorer/actionDispatch.ts:565 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `classifyAction` cognitive=23 (max 20), cyclomatic=36 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

## LLM review (agy / gemini-pro-orchestrator-neon)

The independent review ran after the machine gate was clean. Findings are
recorded per pass; every `[BLOCK]` was fixed and re-reviewed before the PR.

### Pass 1 (initial head `git diff origin/main...HEAD`)

### `[BLOCK]` Findings

1. **[compare.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/app/compare.jsp#L35-L48)** (and identical mirrors [pages/app/compare.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/pages/app/compare.jsp#L35-L48), [war/app/compare.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/war/app/compare.jsp#L35-L48)):
   - Uses `javax.servlet.http.HttpServletRequest` (line 35) and `javax.servlet.http.HttpServletResponse` (line 48) in a Jakarta EE (`jakarta.servlet.*`) webapp. All other JSPs in `WebUI/src/main/webapp/` use `jakarta.servlet.*`, so `compare.jsp` will fail JSP compilation at runtime with a 500 `JasperException`. Switch both references to `jakarta.servlet.http.*`.

2. **[PercCompareService.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/services/PercCompareService.js#L65-L79)** (and identical mirrors [legacy/services/PercCompareService.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/app/js/legacy/services/PercCompareService.js#L65-L79), [war/services/PercCompareService.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/war/services/PercCompareService.js#L65-L79)):
   - `buildCompareUrl()` interpolates `params.itemId` verbatim as `contentId`. The live caller (`PercRevisionDialog.js:300` → `perc_finder.js:1826`) passes a CM1 GUID (e.g. `16777215-101-505`), which `AssemblyCompareHost.tsx:320` (`parsePositiveInt`) rejects as `null`, causing the view to always fail with `MISSING_ITEM`. Extract the trailing numeric content ID from GUIDs before building the URL.

3. **[explorer-assembly-compare.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/explorer-assembly-compare.spec.js#L151-L202)** (and [line 255](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/explorer-assembly-compare.spec.js#L255)):
   - `stubExplorerWithCompare(page)` registers `page.route(...)` for `/itemmanagement/item/revisions/**`, `/actions/find/templates**`, and `/assembly/revision-compare**`, but those requests are made by the **popup** `Page` opened via `window.open(...)`. In Playwright, `page.route` does not intercept popup requests (peer specs like `explorer-assembler-preview.spec.js` and `editor-host-preview.spec.js` use `page.context().route(...)`), so the popup hits the live server for synthetic `contentId=42` instead of the stubs. Also, line 255 asserts `/spa\.jsp\?entry=assembly.*mode=compare/i`, which can race with `BrowserRouter` rewriting the popup URL to `/cm/app/assembly?…`.

4. **[AssemblyRevisionCompareBuilder.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java#L128-L136)** & **[AssemblyAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyAdaptor.java#L133-L159)**:
   - Missing revisions return HTTP **500** instead of **404**: `PSContentItemDao.find(revisionGuid, false)` throws checked `LoadException` (`PSDataServiceException`) when a revision cannot be loaded, and `AssemblyRevisionCompareBuilder.compare` wraps checked exceptions in `IllegalStateException` (which `AssemblyResource:146-147` turns into 500; compare `PSItemService.compareRevisions:424-425`, which maps `PSDataServiceException` to 404).
   - `AssemblyAdaptor.liveRevisionCompare` runs `assertCanRead(contentId)` before verifying item existence, so a missing `contentId` returns HTTP **403** instead of **404** (contradicting `AssemblyResource:120` and `PSItemService.compareRevisions:391-395`).

5. **[actionDispatch.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/contentExplorer/actionDispatch.ts#L4025-L4030)**:
   - `handleAssemblyCompareAction` is registered *after* `handleTemplatePreviewAction` (line 4029 vs 4026). Because `handleTemplatePreviewAction` (lines 3939–3940) claims any item action with `parseTemplateIdFromAction(action) != null`, any Compare action carrying `sys_template` / `sys_variantid` is hijacked as a template preview and never reaches `handleAssemblyCompareAction` (making `parseTemplateIdFromAction(action)` at line 3929 unreachable). Move `handleAssemblyCompareAction` before `handleTemplatePreviewAction`.

6. **[AssemblyCompareHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L74-L83)**:
   - `resolveComparePreviewHref` permits any arbitrary `http://` or `https://` origin as long as the string contains `/assembler/render` (e.g. `https://evil.example/assembler/render`), weakening the `<iframe src>` guard. Restrict to same-origin URLs or relative paths.

7. **[AssemblyCompareHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L104-L125)** (with [lines 402–408](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L402-L408) & [423–431](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L423-L431)):
   - Single-revision items can still trigger `loadCompare`: when `summary` has only `[1]` and the URL has `?rev1=1&rev2=1` (or the user picks `1` in both selects), `defaultRevisionPair` returns `{ rev1: 1, rev2: 1 }` and the compare effect fires while `COMPARE_NEEDS_TWO_REVISIONS` is displayed, violating the documented contract ("An item with fewer than two revisions says there is nothing to compare and does not call the compare API"). Return `{ rev1: null, rev2: null }` when `ids.length < 2` and guard the compare effect on `revisionOptions.length >= 2`.

---

### `[NON-BLOCKING]` Findings

1. **[AssemblyRevisionCompareBuilder.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java#L178-L182)**:
   - Slot change detection only checks `contentId` presence and index (`added`, `removed`, `moved`); if a snippet stays in the same slot and position with a different `templateId`, `slot.isChanged()` remains `false`.
2. **[AssemblyCompareHost.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L343-L421)**:
   - Changing `contentId` in-place does not reset `compare` to `null` before reloading, so a prior item's diff can remain visible if the new item fails template/revision loading.
3. **[AssemblyResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/assembly/AssemblyResource.java#L113-L123)**:
   - `@Operation(responses = ...)` omits `@ApiResponse(responseCode = "403", ...)` even though `AssemblyAdaptor.assertCanRead` returns HTTP 403 for unauthorized items.

**Disposition:** all seven `[BLOCK]` findings were fixed (jakarta servlet
types and GUID-tolerant ids in the redirect, content id from legacy GUIDs in
`PercCompareService`, context-level Playwright routing with an updated URL
assertion, 404-before-403 and unloadable-revision-as-404 in sitemanage,
compare dispatched before template preview, same-origin-only iframe targets,
and no compare call for a single-revision item). The non-blocking items were
also taken: template-change detection (`retemplated`), clearing the stale
compare payload while loading, and the documented 403 response.

### Pass 2

Reviewed `git diff origin/main...HEAD` (38 files, `86cdc61ca8`) against repo `AGENTS.md`.

### Findings

1. **`[BLOCK]` Protocol-relative URL & path-check bypass in iframe preview sanitizer** — [AssemblyCompareHost.tsx:78-102](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L78-L102)
   - `resolveComparePreviewHref` only runs the same-origin `URL` check when `/^https?:\/\//i.test(trimmed)` matches. A protocol-relative URL such as `//evil.example/assembler/render?sys_contentid=42` falls into the `else` branch, passes through `withCmsContextPrefix` unchanged on root-context (`/`) deployments, satisfies `href.toLowerCase().includes("/assembler/render")`, and is loaded directly in `<iframe src={href} />`.
   - Using `.includes("/assembler/render")` on the full string also accepts non-assembler paths that put `/assembler/render` in the query string or fragment.
   - **Fix:** Reject `//`-prefixed strings (or resolve every candidate via `new URL(candidate, window.location.origin)` after single-slash normalization), enforce `url.origin === window.location.origin`, and check `url.pathname.toLowerCase().endsWith("/assembler/render")`. Add regression cases in [AssemblyCompareHost.test.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/assembly/AssemblyCompareHost.test.tsx#L333-L339).

2. **`[BLOCK]` Retired `compare.jsp` redirect breaks legacy GUID bookmarks (HTTP 400) and accepts `0`** — [compare.jsp:33-51](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/app/compare.jsp#L33-L51) (and identical twins [pages/app/compare.jsp:33-51](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/pages/app/compare.jsp#L33-L51), [war/app/compare.jsp:33-51](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/war/app/compare.jsp#L33-L51))
   - Legacy `PercCompareService.js` constructed `/cm/app/compare.jsp?sys_revision1=<rev>&sys_contentid1=<itemId>` where `itemId` was a CMS GUID (e.g. `16777215-101-505`), which the new [PercCompareService.js:83-90](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/services/PercCompareService.js#L83-L90) explicitly extracts via `trailingContentId`. Because `compare.jsp` requires `POSITIVE_ID = Pattern.compile("[0-9]{1,18}")`, those existing bookmarks/links now fail with `400 Bad Request` instead of redirecting.
   - `Pattern.compile("[0-9]{1,18}")` also accepts `"0"` / `"000"` (non-positive), which `AssemblyCompareHost` rejects.
   - **Fix:** Tighten positive-id matching to `[1-9][0-9]{0,17}` and, for `sys_contentid1` / `sys_contentid`, also accept `<digits>-<digits>-<positiveDigits>` GUIDs by extracting the trailing content id across all three `compare.jsp` twins.

3. **`[NON-BLOCKING]` Stale `TEMPLATE_MISMATCH` alert after selecting a valid template** — [AssemblyCompareHost.tsx:527-530](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L527-L530)
   - When an invalid `templateId` deep-link sets `errorKey = ASSEMBLY_MSG.TEMPLATE_MISMATCH` and the user then picks a valid template from the dropdown, `errorKey` is never cleared, leaving the error banner visible above the loaded compare view.

4. **`[NON-BLOCKING]` Duplicate snippet `contentId` in a slot** — [AssemblyRevisionCompareBuilder.java:255-284](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java#L255-L284) and [AssemblyCompareHost.tsx:220](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L220)
   - If the same snippet `contentId` appears twice in one slot, `movedIds`/`retemplatedIds` overwrite earlier map entries keyed by `contentId`, and `key={`${side}-${item.contentId}`}` produces duplicate React keys.

5. **`[NON-BLOCKING]` Minor nits**
   - [AssemblyRevisionCompareBuilder.java:269](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java#L269) & [AssemblyRevisionCompareSlot.java:124](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/assembly/AssemblyRevisionCompareSlot.java#L124): Javadoc says `retemplated` is for items "at the same position", whereas `retemplatedIds` reports any item on both sides whose snippet template changed regardless of position.
   - [AssemblyAdaptor.java:138-139](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyAdaptor.java#L138-L139): `liveRevisionCompare` calls `PSServer.getRequestRoot()` directly instead of using the instance's `requestRoot` field.
   - [explorer-assembly-compare.spec.js:246-251](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/modules/perc-qa-automation/frontend/tests/explorer-assembly-compare.spec.js#L246-L251): `retiredRequests` only listens on `page`, not `popup` (attaching to `page.context()` would cover both).

**Disposition:** both `[BLOCK]` findings were fixed (protocol-relative and
path-only iframe targets rejected; `compare.jsp` accepts legacy GUID content
ids and rejects zero ids). The non-blocking select/error-clearing and duplicate
id notes were fixed in the follow-up pass.

### Pass 3

Review of `git diff origin/main...HEAD` (`fix/issue-8117-assembly-compare`, 39 files):

### Findings

1. **`[BLOCK]` [AssemblyCompareHost.tsx:526-545](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L526-L545) — Template mismatch state leaves the `<select>` without a blank option, making `templates[0]` (or the only template) unselectable in a real browser.**
   When `requestedTemplateId` is not in `templates`, `templateId` is set to `null` and `TEMPLATE_MISMATCH` is shown. However, the `<select data-testid="assembly-compare-template">` only renders `<option value="">—</option>` when `templates.length === 0`. When `templates.length >= 1` and `templateId === null`, the browser renders `templates[0]` as the active selection even though state is `null`, so clicking/selecting `templates[0]` (including the sole template when `templates.length === 1`) does not fire `onChange` in a real browser (jsdom's synthetic `fireEvent.change` in `AssemblyCompareHost.test.tsx:372` masks this).
   - **Fix:** Always include `<option value="">—</option>` (or include it whenever `templateId == null`), matching the `rev1`/`rev2` `<select>` controls at lines 556 and 574.

2. **`[NON-BLOCKING]` [AssemblyCompareHost.tsx:551-572](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L551-L572) — Changing `rev1` or `rev2` unconditionally clears `errorKey`.**
   If `errorKey` is currently `TEMPLATE_MISMATCH` or `NO_TEMPLATE` (`templateId == null`), changing either revision dropdown calls `setErrorKey(null)` and hides the template error while leaving the view blank (since the compare effect still bails out on `templateId == null`). Only clear revision-related errors on revision change (or leave `errorKey` untouched when `templateId == null`).

### Checked and Clean
- **REST & sitemanage backend** ([AssemblyResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/main/java/com/percussion/rest/assembly/AssemblyResource.java), [AssemblyAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyAdaptor.java), [AssemblyRevisionCompareBuilder.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java), [TestAssemblyAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/rest/src/test/java/com/percussion/rest/test/apibridge/TestAssemblyAdaptor.java)): 400/403/404/500/503 semantics, `PSLegacyGuid` / `PSItemRevisionCompare.revisionGuid` usage, slot sort-rank ordering and diffing (`added`/`removed`/`moved`/`retemplated`), and Spring test stub companion are all consistent.
- **Legacy redirect & security** ([compare.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/app/compare.jsp) + `pages/app` & `war` twins, [PercCompareService.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/webapp/cm/services/PercCompareService.js) + `legacy` & `war` twins, `resolveComparePreviewHref`): all twin copies are byte-identical; Jakarta EE types, strict positive-ID / GUID regex allowlists, same-origin + `/assembler/render` iframe validation, and `actionDispatch` ordering look solid.
- **Repo gates**: All new source/test files carry the 2026 Intersoft Apache 2.0 header, `product-docs/8.2/admin/content-explorer.md` is updated, Playwright + Vitest + JUnit behavioral tests are present, and no agent rule files were altered.

**Disposition:** fixed the blank template option (the only template is
selectable after a mismatch) and scoped template-error clearing.

### Pass 4 (occurrence-aware slot diff and injectable guards)

Review of `git diff origin/main...HEAD` per repo `AGENTS.md`:

### Findings

1. **`[BLOCK]` [AssemblyRevisionCompareBuilder.java:237-284](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyRevisionCompareBuilder.java#L237-L284)** — Slot diffing (`missingIds`, `movedIds`, `retemplatedIds`) keys solely by `contentId` in a `Set` / `Map`, which breaks when the same snippet `contentId` appears more than once in a slot:
   - `movedIds` (`rightIndex.put(right.get(i).getContentId(), i)`) overwrites earlier indices, so **identical** left and right slot lists with a repeated snippet (e.g., `[201, 201]` vs `[201, 201]`) falsely report `201` as moved and set `slot.changed = true`.
   - `retemplatedIds` (`rightTemplates.put(...)`) similarly overwrites earlier templates, so identical lists with two templates for the same snippet (`[201@tpl9, 201@tpl10]` vs `[201@tpl9, 201@tpl10]`) falsely report `201` as retemplated and set `slot.changed = true`.
   - `missingIds` uses a `Set<Integer>`, so adding or removing a duplicate occurrence of an already-present `contentId` is not detected.
   - Fix: compare occurrences by index/multiset (or `(contentId, occurrenceIndex)`) and add a unit test covering duplicate snippet IDs in a slot.

2. **`[BLOCK]` [AssemblyAdaptor.java:140-183](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/AssemblyAdaptor.java#L140-L183)** (and **[AssemblyAdaptorTest.java:95-117](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/projects/sitemanage/src/test/java/com/percussion/apibridge/AssemblyAdaptorTest.java#L95-L117)**) — Missing behavioral unit tests for the new authorization and existence-check logic (`liveRevisionCompare`, `assertItemExists`, `assertCanRead`). `AssemblyAdaptorTest.revisionCompare_delegatesToComparer` bypasses `liveRevisionCompare` via the injected `RevisionCompare` lambda, leaving the 404-before-403 ordering and `PSAssignmentTypeEnum.NONE` → 403 rejection completely untested. Inject the existence/read-assignment lookups (matching the existing `RevisionLookup`/`CacheFlusher`/`NavReset` pattern) and add unit tests for missing item (404), `NONE`/empty assignment (403), and authorized compare.

3. **`[BLOCK]` [AssemblyCompareHost.tsx:452-460](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L452-L460)** and **[AssemblyCompareHost.tsx:529-533](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L529-L533)** — Two picker state bugs:
   - When the user clears Template, Revision 1, or Revision 2 to the blank `—` option (`null`), the compare `useEffect` at lines 452-460 returns early without calling `setCompare(null)` / `setCompareError(null)`, leaving the stale diff (or error) from the previous selection rendered on screen while the picker shows `—`.
   - In the template `<select>` `onChange` (lines 529-533), `setErrorKey(null)` runs unconditionally, which clears `ASSEMBLY_MSG.COMPARE_NEEDS_TWO_REVISIONS` (or a revisions-load failure) when the item still has fewer than two revisions—unlike lines 550/568, which guard against clearing a template error. Only clear template-scoped errors (`TEMPLATE_MISMATCH` / `NO_TEMPLATE`) on template change.

4. **`[BLOCK]` [AssemblyCompareHost.tsx:125-149](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/main/ts/assembly/AssemblyCompareHost.tsx#L125-L149)** — `defaultRevisionPair` produces a self-compare (`rev1 === rev2`) when only `requestedRev1` is supplied (e.g., from a legacy `compare.jsp?sys_contentid1=42&sys_revision1=3` link where `3` is the current revision and `rev2` is omitted): `right` defaults to `current` (`3`) and `left` keeps `requestedRev1` (`3`), yielding `{ rev1: 3, rev2: 3 }` instead of selecting a distinct second revision for `right`. Add a guard (matching the existing `ids.find((id) => id !== right)` fallback on line 147) so an omitted `requestedRev2` picks a revision distinct from `requestedRev1`.

### Verified Clean / No Issues Found
- **Copyright headers & mirror parity**: New files carry 2026 Intersoft Data Labs Apache 2.0 headers; `compare.jsp` (3 copies) and `PercCompareService.js` (3 copies) are byte-identical across `webapp/cm`, `pages/app`, and `war`.
- **Security / URL validation**: `compare.jsp` allowlists positive numeric IDs / GUID trailing IDs only; `resolveComparePreviewHref` rejects foreign origins, protocol-relative URLs, and non-`/assembler/render` paths.
- **Change-class companions**: `TestAssemblyAdaptor`, `AssemblyResourceTest`, Vitest suites, Playwright spec (`explorer-assembly-compare.spec.js`) + proof screenshot, and `product-docs/8.2/admin/content-explorer.md` are all present.

**Disposition:** fixed all four `[BLOCK]` findings: slot occurrences are
matched by content id plus occurrence index (with a duplicate-id unit test),
`AssemblyAdaptor` exposes injectable existence / read-assignment / builder
seams with 404-before-403 tests, a cleared picker clears the stale diff and
template-scoped errors only, and `defaultRevisionPair` never returns a
self-compare.

### Final pass

Reviewed `git diff origin/main...HEAD` (39 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-qa-automation`, `product-docs`, and `specs`) against repo `AGENTS.md`.

### Findings

- **[NON-BLOCKING]** [WebUI/src/test/ts/assembly/AssemblyCompareHost.test.tsx:384-401](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/WebUI/src/test/ts/assembly/AssemblyCompareHost.test.tsx#L384-L401): The test titled `"keeps a template error when only a revision changes"` changes `assembly-compare-template` to `"7"` and asserts the error clears, duplicating the next test (`"clears a template mismatch once a valid template is selected"`, lines 403–424). The revision-change behavior itself is already asserted at lines 441–445, so this is a test-naming/duplication nit rather than missing coverage.

### Summary

No `[BLOCK]` findings — **no actionable regressions**.

- **REST & sitemanage**: `AssemblyResource` validates required positive IDs (400/404/500/503), `TestAssemblyAdaptor` keeps the Spring test classpath closed, `AssemblyAdaptor` checks item existence (404) before read assignment (403) with a `PSLegacyGuid`-backed lookup, and `AssemblyRevisionCompareBuilder` handles occurrence-aware slot diffs (added/removed/moved/retemplated) with behavioral unit tests.
- **WebUI & legacy mirrors**: `resolveComparePreviewHref` enforces same-origin `/assembler/render` iframe targets; all three `compare.jsp` mirrors validate positive numeric/GUID IDs before redirecting; all three `PercCompareService.js` mirrors stay byte-identical; `product-docs/8.2/admin/content-explorer.md`, Playwright E2E (`explorer-assembly-compare.spec.js`), and 2026 Intersoft headers meet `AGENTS.md` gates.

**Result:** no `[BLOCK]` findings; one non-blocking test-name overlap accepted
(the assertion covers real behavior and is not vacuous).

