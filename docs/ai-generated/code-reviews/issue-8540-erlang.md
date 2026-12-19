# Pre-push local code review — issue #8540

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **6** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
- In-diff: 0 finding(s); preexisting: 6
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java:944 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 944)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java:948 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 948)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java:952 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 952)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/pagemanagement/dao/impl/PSTemplateDao.java:983 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 983)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: suggestion

- File: WebUI/src/main/ts/design/TemplateLibraryPanel.tsx:91 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `TemplateLibraryPanel` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md:170` -- *Justification*: ` with issue + precedent citation on the sink; the `String` field maps a CMS page reference like its `LOGIN_PAGE`/`REGISTRATION_PAGE`/`RESET_PAGE` siblings. Tests: `PSSiteResetPageColumnMappingTest` (column-name pin, String page-path type, getter/setter round-trip, sibling page-column family). | 2026-11-20 | fix/issue-6728-pssite-secret | 2027-11-20 | (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (0 `[BLOCK]` findings).

### Findings

- **[NON-BLOCKING]** [PSTemplateService.java:515-521](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/pagemanagement/service/impl/PSTemplateService.java#L515-L521) — `validateForSave` dereferences `object.getId()` before delegating to `validate(object)`; guarding `if (object != null && isBlank(object.getId()))` preserves null handling if a caller passes `null`.
- **[NON-BLOCKING]** [pageTemplateLayoutApi.ts:371-386](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/api/design/pageTemplateLayoutApi.ts#L371-L386) — `htmlMetadataFromXml` parses `<options><entry>...</entry></options>`, whereas JAXB `PSMetadataDocType` serializes un-wrapped repeated `<options>` elements. Low impact because `loadPageTemplateHtmlMetadata` requests JSON via `get()`.
- **[NON-BLOCKING]** [pageTemplateLayoutApi.ts:624-632](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/main/ts/api/design/pageTemplateLayoutApi.ts#L624-L632) — `stripTemplateXmlForImport` uses `doc.getElementsByTagName("readOnly")`; targeting `directChildren(doc.documentElement, "readOnly")` would avoid touching any future nested `<readOnly>` element.
- **[NON-BLOCKING]** [pageTemplateLayoutApi.test.ts:51-59](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/WebUI/src/test/ts/api/design/pageTemplateLayoutApi.test.ts#L51-L59) — `postMultipart` is mocked and reset in `beforeEach` but unused after switching import to `postText`.

### Verified Gates
- **Backend contracts & tests**: `PSTemplateDao.firstFolderPath`, `PSTemplateRestService.saveForSite` (with inline `// codeql[java/xss]` and matching [suppressions.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/docs/ai-generated/tasks/gh-codeql-alerts/suppressions.md#L120) row), and `PSTemplateService` create-on-save blank-id handling all have targeted JUnit tests.
- **Frontend contracts & guards**: `docType.selected` key contract matches `PSMetadataDocTypeUtils`, `PageTemplateSitesDialog` disables Save when the site catalog is empty/failed to prevent wiping assignments, all new UI copy uses `DESIGN_MSG`, and both Vitest and Playwright coverage are included.
- **Companions & headers**: [design-templates.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/design-templates.md#L446-L529) is updated, no rule files were modified, and all new 2026 files carry the Intersoft Data Labs copyright header.
