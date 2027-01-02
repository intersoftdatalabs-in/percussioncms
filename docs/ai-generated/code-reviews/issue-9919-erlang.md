# Issue #9919 — pre-push local code review (completion seat, branch fix/issue-9919-restore-alternate-location)

## Pre-push local code review

## Summary

Machine analysis found **19** finding(s) (8 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- In-diff: 13 finding(s); preexisting: 6
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/main/java/com/percussion/pathmanagement/service/impl/PSDispatchingPathService.java:430 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 430)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:95 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 95)
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:116 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 116)
- Status: open

### Issue 4 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:123 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 123)
- Status: open

### Issue 5 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:132 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 132)
- Status: open

### Issue 6 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:133 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 133)
- Status: open

### Issue 7 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:178 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 178)
- Status: open

### Issue 8 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:192 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 192)
- Status: open

### Issue 9 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:245 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 245)
- Status: open

### Issue 10 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:261 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 261)
- Status: open

### Issue 11 -- Severity: suggestion

- File: modules/perc-qa-automation/frontend/tests/explorer-restore-alternate.spec.js:301 (in-diff)
- Rule: `patterns.hard_gate`
- Tool: `patterns`
- Pattern-id: tests.empty-catch
- Description: Empty catch block swallows failures (line 301)
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (8)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2488` -- *Justification*: : adjudicated intentional (issue #6257) — (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java:2776` -- *Justification*: : adjudicated intentional (issue #8113, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/pathmanagement/service/impl/PSDispatchingPathService.java:580` -- *Justification*: : adjudicated intentional (issue #9919, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:116` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:119` -- *Justification*: : adjudicated intentional (issue #6359, same as #5898/#5910/#5927/#6325/#6358) — CMS repository path, not an OS path. (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:703` -- *Justification*: : adjudicated intentional (issue #9919, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:732` -- *Justification*: : adjudicated intentional (issue #9919, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java:1424` -- *Justification*: : adjudicated intentional (issue #6359, (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

codex review unavailable this seat: usage limit (reset 2027-01-07). Fallback agy --mode plan run read-only against origin/main...HEAD.

`no actionable regressions`

Reviewed `git diff origin/main...HEAD` (commits `53a711fccd`, `acd22bb2ca`, `e52415a50b`) against repo `AGENTS.md`:

- **REST / sitemanage**:
  - [IFolderAdaptor.java](rest/src/main/java/com/percussion/rest/folders/IFolderAdaptor.java#L130-L133) and [IPSRecycleService.java](projects/sitemanage/src/main/java/com/percussion/recycle/service/IPSRecycleService.java#L72-L88) preserve backwards compatibility via `default` overloads delegating to the single-arg methods.
  - [FolderAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/FolderAdaptor.java#L2118-L2156) rejects recycle-bin targets (409) and missing targets (404) before mutating, and converts finder paths via `PSPathUtils.toRepositoryPath` + `PSPathUtils.fixSiteFolderPath`.
  - [PSPathService.java](projects/sitemanage/src/main/java/com/percussion/pathmanagement/service/impl/PSPathService.java#L840-L863) validates `id` and `targetFolderPath` with `SecureStringUtils` and avoids recursion between the 1-arg and 2-arg overloads.
  - [PSDispatchingPathService.java](projects/sitemanage/src/main/java/com/percussion/pathmanagement/service/impl/PSDispatchingPathService.java#L505-L585) and [PSRecycleService.java](projects/sitemanage/src/main/java/com/percussion/recycle/service/impl/PSRecycleService.java#L612-L851) validate target existence, self/descendant cycles, and name collisions before re-owning the relationship.
  - `// mkd-code-review[paths.hardcoded_sep]` suppressions are placed immediately above their CMS logical-path sink lines and cite `#9919` with precedent.
- **WebUI**:
  - [pathApi.ts](WebUI/src/main/ts/api/contentExplorer/pathApi.ts#L795-L822) properly URI-encodes `guid` and optional `targetFolderPath`.
  - [restoreDestination.ts](WebUI/src/main/ts/contentExplorer/restoreDestination.ts#L65-L102) safely handles both repository and finder Recycling prefixes and returns `null` when the original parent cannot be derived.
- **Tests / docs**: Unit tests (`FoldersTest`, `FolderAdaptorRestoreRecycledItemTest`, `PSDispatchingPathServiceRestoreTest`, `PSPathServiceTest`, `PSRecycleServiceRestoreAlternateTest`, `RestoreConfirmDialog.test.tsx`, `pathApi.test.ts`, `restoreDestination.test.ts`, `PSExplorerRestoreOriginalMissingKeysTmxTest`), Playwright spec, and `product-docs/8.2/admin/content-explorer.md` are all present in the diff.

*(Note: Review was read-only against the diff; no builds or tests were executed.)*
