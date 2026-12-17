# Erlang review — #8396 Architecture SPA first-class blog section authoring

**Branch:** `fix/issue-8396-blog-section-authoring`  
**Base:** `origin/main`  
**Code commit:** `b1bab87d32`  
**Date:** 2026-12-17  
**Operator:** night-issue-prs

## Static gate (mkd-code-review --pack percussion --machine-only)

## Summary

Machine analysis found **13** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 33 analyzed
- In-diff: 0 finding(s); preexisting: 13
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:322 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 322)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:380 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 380)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:392 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 392)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:407 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 407)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:539 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 539)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1158 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1158)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2027 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2027)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 8 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2030 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2030)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 9 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2709 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2709)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 10 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2752 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2752)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 11 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:2861 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 2861)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 12 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:606 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getBlogPosts` cognitive=25 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 13 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java:1922 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `loadSiteSection` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`b1bab87d32`, 35 files) against repo `AGENTS.md` (correctness, security, cross-platform paths, copyright headers, change-class completeness, product docs, and behavioral tests).

**Verdict:** no actionable regressions (`0 [BLOCK]`, `2 [NON-BLOCKING]`).

### Findings

- **[NON-BLOCKING]** [PSSiteSectionService.java:278-283](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/sitemanage/service/impl/PSSiteSectionService.java#L278-L283) — Persisting `no_type=blog` on newly created blog navons is properly accounted for across `PSSiteSectionService` (`getBlogPosts`, `loadChildSections`, `loadSiteSection`, `loadSectionTree`). However, the preexisting public-REST caller in [FolderAdaptor.java:814](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L814) still checks `currentSection.getSectionType() == PSSectionTypeEnum.section`, so updating `SectionInfo` on a newly created blog folder via `/rest/folders` will now silently skip calling `sectionService.update(req)`. Worth tracking if `/rest/folders` updates on blog sections are expected.
- **[NON-BLOCKING]** [ArchitectureShell.tsx:459-466](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-162537-b/WebUI/src/main/ts/architecture/ArchitectureShell.tsx#L459-L466) — The `[selectedSite]` reset effect closes `blogPostsOpen` and bumps `blogPostsLoadGen`, but does not reset `createBlogOpen`, `blogPropertiesOpen`, or `blogPropsLoadGen`. While the modal overlay normally blocks switching sites while a dialog is open (matching the preexisting `createOpen`/`propertiesOpen` behavior), resetting `blogPropsLoadGen` and the two new dialog flags on site change would prevent stale state if `selectedSite` ever changes programmatically.

### Gate Checks Summary
- **Backend & REST:** `PSSiteSectionService.updateBlog` validates inputs, verifies blog folder/template existence, guards against site copy, checks out and releases the landing page in `finally`, and avoids mutating navon/folder on checkout failure. `PSSiteSectionService.create` now saves `blogIndexTemplate` and persists `no_type=blog`.
- **Frontend & API:** URL encoding (`encodeURIComponent`), Jackson root wrapping (`SiteBlogProperties`), client validation, Escape/busy guards, and legacy blog detection (`isBlogNode`) are consistent and well-tested.
- **i18n, Docs, QA, & Headers:** All new files use the 2026 Intersoft Apache 2.0 header; `PSArchitectureBlogKeysTmxTest.java` uses portable `Paths.get`/`Files.newInputStream` with XXE disabled; `CmsUi.tmx`, Playwright specs, and `product-docs/8.2/` (`architecture-navigation.md`, `rest.md`) are all updated in lockstep.

## Erlang-fix record — PR #8444 BLOCK (2026-12-17)

Independent Erlang review BLOCKed PR #8444: `FolderAdaptor.updateSectionInfo` branched only on
`section`/`externallink`, so REST Folders `SectionInfo` updates to blog folders (which now persist
`no_type=blog` via `PSSiteSectionService.create`) silently skipped `sectionService.update(req)`.

- **Fix commit:** `0825f9b27b1d08cdbc4682648c78e3f01e9f3af1` — `FolderAdaptor.java` now includes
  `PSSectionTypeEnum.blog` alongside `section` in `updateSectionInfo`;
  `PSSiteSectionService.update` does not overwrite `no_type`, so the blog type is preserved.
- **Test:** `FolderAdaptorBlogSectionInfoTest` drives public `FolderAdaptor.updateFolder` with a
  blog-typed section and asserts `sectionService.update` is invoked with the new
  displayTitle/navClass/targetWindow. Mutation-checked: fails without the fix
  ("Wanted but not invoked: sectionService.update").
- **Machine gate:** `mkd-code-review analyze --pack percussion --machine-only` on the fix diff →
  0 in-diff findings, approve (15 preexisting findings in `FolderAdaptor.java`).
- **Full suite:** `cd projects/sitemanage && ../../mvnw package` → BUILD SUCCESS,
  Tests run: 5360, Failures: 0, Errors: 0, Skipped: 124. No new warnings in touched files.
- Scope: BLOCK + test only. Non-blocking residuals remain tracked in #8443/#8445/#8446.
  This record is not an approval; Erlang re-review is pending.

## Erlang re-review — PR #8444 LGTM (2026-12-17, one retry after erlang-fix)

Independent re-review verdict: **LGTM**, subject to green checks on the final head.
Full sanitized static gate + agy review: `docs/ai-generated/code-reviews/pr-8444-erlang.md`.

- **BLOCK closed:** `FolderAdaptor.java:816-817` includes `blog` alongside `section`;
  `PSSiteSectionService.update` (`applyValidatedSectionUpdate` + `updateSectionFolder`) never
  writes `no_type`, so blog type is preserved. `FolderAdaptorBlogSectionInfoTest` drives public
  `updateFolder` with a blog-typed section, asserts the captured properties, and fails without
  the fix (mutation claim spot-verified); re-run green (1 test).
- **Static gate:** `mkd-code-review analyze --pack percussion --machine-only` → 0 in-diff
  findings, 28 preexisting (2 suppressed). New preexisting FolderAdaptor rows appended to
  #8445 (paths) / #8446 (complexity `updateSectionInfo` cognitive=48).
- **agy (`gemini-pro-orchestrator-neon`, full diff vs `origin/main`):** `0 [BLOCK]`,
  `1 [NON-BLOCKING]` (ArchitectureShell site-change reset — already #8443). Explicitly confirms
  the FolderAdaptor blog fix + regression test. The 4 prior `[NON-BLOCKING]` items were
  re-adjudicated and remain non-blocking residuals (#8443; seedKey description; null
  `updateBlog` 500-vs-400) — not overturned, with evidence in `pr-8444-erlang.md`.
- **Checks:** code head `d0ebae6041` — QA wiring/product-docs/signed-commits pass;
  CodeQL Analyze jobs were IN_PROGRESS at append time. Merge only after checks green on
  this docs-only head.
