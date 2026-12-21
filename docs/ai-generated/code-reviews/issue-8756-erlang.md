## Summary

Machine analysis found **9** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- In-diff: 0 finding(s); preexisting: 9
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:161 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 161)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:318 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 318)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:484 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 484)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/AssetAdaptor.java:964 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 964)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1142 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1142)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 6 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1420 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1420)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 7 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:965 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `reorderSiteSection` cognitive=34 (max 20), cyclomatic=15 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2409` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2697` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

No actionable regressions found in `git diff origin/main...HEAD`.

### Summary of reviewed changes
- **Asset import preview (`AssetAdaptor.java`, `AssetsResource.java`, `IAssetAdaptor.java`, `rest.md`)**: Cleanly replaces the dead OS-folder traversal stub with a structured `501 Not Implemented` (`RestExceptionBase` / `RestErrorCode.OTHER`) after `checkAPIPermission()`, and rethrows `WebApplicationException` in `AssetsResource.importPreview` so 403/404/501 responses are not collapsed to 500.
- **Display format properties (`DisplayFormatAdaptor.java`, `rest.md`)**: Copies `PSDFMultiProperty` entries into `DisplayFormatProperty` (single value → `propertyValue`, otherwise → `propertyValues`) with owning `displayId`.
- **Folder subsection reorder (`FolderAdaptor.java`)**: Implements `reorderSubSections` via `navSrv.moveNavon`, matching children by the same key (name, or `name-href` for section links), and simplifies the generic catch in `copyFolderItem` to wrap unexpected exceptions in `BackendException` preserving cause.
- **PageAdaptor injection (`PageAdaptor.java`)**: Marks `siteDataService`, `migrationService`, `recentService`, and `itemService` with `@Autowired(required = false)`, removes the previous constructor self-assignments, and adds package-private test setters.
- **Template filter (`TemplateAdaptor.java`, `rest.md`)**: Implements intersection filtering for `contentId`, `contentTypeId`, `siteId`, `communityId`, and `workflowId`, returning 404 on unknown content item or community and returning all templates when no filter fields are populated.
- **Tests**: Unit tests cover the new 501/500 paths, `copyFolderItem` exception mapping/rethrow, display format properties, subsection reordering, page body loading, and template filtering.

**Note:** Verification of the full truncated diff for the 4 newly added test files (`DisplayFormatAdaptorPropertiesTest.java`, `FolderAdaptorSectionReorderTest.java`, `PageAdaptorGetBodyTest.java`, `TemplateAdaptorFilterTest.java`) and the middle lines of `TemplateAdaptor.resolveTemplateFilter` was not run inline due to tool output truncation; consider running the targeted module test suite before merging.
