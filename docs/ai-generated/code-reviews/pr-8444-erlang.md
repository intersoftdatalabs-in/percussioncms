# Erlang re-review — PR #8444 (#8396 blog section authoring), one retry after erlang-fix

**Verdict: LGTM** (pending green checks on this docs-only head; merge gated on checks green)
**Branch:** `fix/issue-8396-blog-section-authoring` · **Base:** `origin/main` · **Code head:** `d0ebae6041` (fix `0825f9b27b`) · **Date:** 2026-12-17 · **Persona:** erlang 0.1.1

## Fix verification (prior BLOCK)

- `FolderAdaptor.java:816-817` — `updateSectionInfo` now branches on `section || blog`, routing blog navons through `sectionService.update(req)` (displayTitle/navClass/targetWindow preserved from current section when request fields are null).
- `no_type` preservation verified in source: `PSSiteSectionService.applyValidatedSectionUpdate` (line 1477ff) writes only displayTitle/target/requiresLogin/allowAccessTo/cssClassNames via `setNavonProperties`; `updateSectionFolder` (line 1810ff) touches only folder name/permission/community/locale. Neither writes `no_type` (`NAVON_FIELD_TYPE` is written only on blog create line 281 and external-link update line 2878), so `no_type=blog` survives a SectionInfo update.
- `FolderAdaptorBlogSectionInfoTest` — genuinely behavioral: drives public `FolderAdaptor.updateFolder` (spy `getFolder`), `sectionService.load` returns a blog-typed `PSSiteSection`, asserts captured `PSSiteSectionProperties` (id/folderName/title/navClass/target) and `never()` on `updateExternalLink`. Without the fix the branch is skipped and `verify(sectionService).update(...)` fails ("Wanted but not invoked") — mutation claim spot-verified by logic inspection. Re-run here: `cd projects/sitemanage && ../../mvnw test -Dtest=FolderAdaptorBlogSectionInfoTest -Dsurefire.failIfNoSpecifiedTests=false` -> Tests run: 1, Failures: 0, BUILD SUCCESS.

## Prior NON-BLOCKING adjudication (not overturned)

The 4 prior agy `[NON-BLOCKING]` items remain non-blocking; none is a merge-blocking bug: (1) ArchitectureShell site-change reset / legacy gating — tracked in #8443; modal backdrop prevents site switch while dialog open. (2) Legacy-blog Folder ACL/Rename gating — tracked in #8443. (3) `BlogPropertiesDialog` seedKey omits `description` — narrow stale-textarea edge on in-place `initial` change while open; normal open-after-load seeds correctly. (4) Null `updateBlog` body -> `IllegalArgumentException` (500 vs 400) — guard throws before any state is touched (`PSSiteSectionService.java:724-728`); only malformed empty-body requests hit it. All recorded as residuals, not expanded here.

## Residuals (preexisting, non-blocking)

- #8443 (ArchitectureShell dialog reset + legacy blog gating) — open, pre-existing.
- #8445 `paths.hardcoded_sep` — appended FolderAdaptor rows observed this round (352, 463, 700, 885, 901, 920, 921, 1385, 2059, 2140, 2142, 2176): https://github.com/intersoftdatalabs-in/percussioncms/issues/8445#issuecomment-7815703966
- #8446 `complexity.cognitive` — appended `FolderAdaptor.java:801 updateSectionInfo cognitive=48`: https://github.com/intersoftdatalabs-in/percussioncms/issues/8446#issuecomment-7815704822

## Checks

Code head `d0ebae6041` at re-review: QA wiring pass, product-docs build smoke pass, signed-commits (ubuntu + windows) pass, Detect language changes pass; Analyze (java-kotlin)/(javascript-typescript) were IN_PROGRESS. This report is a docs-only commit on top; merge proceeds only once checks on the final head are green.

## Static gate (mkd-code-review --pack percussion --machine-only, sanitized)

## Summary

Machine analysis found **28** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 36 analyzed
- In-diff: 0 finding(s); preexisting: 28
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:352 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 352)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:463 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 463)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:700 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 700)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:885 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 885)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:901 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 901)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:920 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 920)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:921 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 921)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 8 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:1385 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1385)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 9 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2059 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2059)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 10 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2140 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2140)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 11 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2142 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2142)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 12 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2176 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2176)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 13 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:322 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 322)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 14 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:380 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 380)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 15 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:392 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 392)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 16 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:407 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 407)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 17 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:539 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 539)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 18 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1158 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1158)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 19 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2027 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2027)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 20 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2030 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2030)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 21 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2709 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2709)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 22 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2752 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2752)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 23 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2861 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2861)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 24 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:801 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `updateSectionInfo` cognitive=48 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 25 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:606 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getBlogPosts` cognitive=25 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 26 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1922 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `loadSiteSection` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2295` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2583` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)

</details>


### LLM review (agy / gemini-pro-orchestrator-neon)

**Verdict:** no actionable regressions (`0 [BLOCK]`, `1 [NON-BLOCKING]`).

### Findings

- **[NON-BLOCKING]** [ArchitectureShell.tsx:457-466](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/architecture/ArchitectureShell.tsx#L457-L466) — The `[selectedSite]` reset effect closes `blogPostsOpen` and increments `blogPostsLoadGen`, but does not close `createBlogOpen` / `blogPropertiesOpen` or bump `blogPropsLoadGen`. While the modal backdrop normally prevents switching sites while a dialog is open (matching preexisting `createOpen` / `propertiesOpen` behavior), resetting those two dialogs and `blogPropsLoadGen` on site change would prevent stale state if `selectedSite` ever changes programmatically.

### Verification Summary (per `AGENTS.md`)

- **Backend & REST:**
  - [PSSiteSectionService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java) persists `no_type=blog` and `blogIndexTemplate` on blog creation, extends `getBlogPosts`/`loadChildSections`/`loadSiteSection`/`loadSectionTree` via `isSectionOrBlogType`, and implements `updateBlog` with input validation, blog-folder and template checks, site-copy guard, landing-page checkout with `finally` release, and audit logging.
  - [FolderAdaptor.java:816-817](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L816-L817) now routes `PSSectionTypeEnum.blog` through `sectionService.update(req)` (preserving `no_type=blog`), covered by the behavioral regression test [FolderAdaptorBlogSectionInfoTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/test/java/com/percussion/apibridge/FolderAdaptorBlogSectionInfoTest.java).
  - [PSSiteBlogProperties.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/sitemanage/data/PSSiteBlogProperties.java) and [PSSiteSectionRestService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionRestService.java) match the Jackson root `SiteBlogProperties` contract used by the SPA.
- **Frontend & API:**
  - [blogApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/api/architecture/blogApi.ts), [sectionMutations.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/api/architecture/sectionMutations.ts), [CreateBlogSectionDialog.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/architecture/CreateBlogSectionDialog.tsx), [BlogPropertiesDialog.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/architecture/BlogPropertiesDialog.tsx), and [BlogPostsDialog.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/architecture/BlogPostsDialog.tsx) properly encode URL parameters, validate inputs, handle session-redirect errors, guard Escape/backdrop while busy, and preserve legacy blog detection via `isBlogNode`.
- **Change-Class Companions, Headers, & Portability:**
  - All new Java/TS/JS files carry `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 headers.
  - No non-portable OS path joins were introduced in the diff.
  - i18n keys ([CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) + [PSArchitectureBlogKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSArchitectureBlogKeysTmxTest.java)), Playwright specs ([architecture-blog-section-authoring.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/modules/perc-qa-automation/frontend/tests/architecture-blog-section-authoring.spec.js), [architecture-nav-blog-disposition.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/modules/perc-qa-automation/frontend/tests/architecture-nav-blog-disposition.spec.js)), and product docs ([architecture-navigation.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/product-docs/8.2/admin/architecture-navigation.md), [rest.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/product-docs/8.2/developer/rest.md)) are updated in lockstep; no agent rule files were modified.
