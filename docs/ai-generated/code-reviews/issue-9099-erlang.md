## Summary

Machine analysis found **9** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- In-diff: 2 finding(s); preexisting: 7
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/pathmanagement/service/PSPathUtilsTest.java:38 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 38)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/pathmanagement/service/PSPathUtilsTest.java:39 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 39)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/pathmanagement/service/PSPathUtilsTest.java:40 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 40)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: projects/sitemanage/src/test/java/com/percussion/pathmanagement/service/PSPathUtilsTest.java:41 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 41)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1154` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1469` -- *Justification*: : adjudicated intentional (issue #8969, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PageAdaptor.java:1834` -- *Justification*: : adjudicated intentional (issue #9066, same as (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/widget-asset-detach-live.spec.js:103` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9099, same precedent as #5946) — best-effort SPA mount for CSRF meta tags; token extraction below fails loudly if the shell never mounted. (via in_source_mkd)
- `patterns.hard_gate` on `modules/perc-qa-automation/frontend/tests/widget-asset-detach-live.spec.js:209` -- *Justification*: : adjudicated intentional tests.empty-catch (issue #9099, (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex review was unavailable (usage limit reached on this host, 2026-12-25); agy plan-mode review follows. Its one NON-BLOCKING doc-placement nit was fixed in b72e08b004.

No actionable `[BLOCK]` regressions found in `git diff origin/main...HEAD`.

### `[NON-BLOCKING]`
- `projects/sitemanage/src/main/java/com/percussion/pagemanagement/assembler/PSWidgetContentFinderUtils.java:102-121`: `resolveOwnerGuid` (and its Javadoc) was inserted between `getAssetRelationships`'s existing Javadoc comment (ending at line 101) and the `getAssetRelationships` method signature (line 121), detaching `getAssetRelationships`'s doc comment. Moving `resolveOwnerGuid` below `getAssetRelationships` (or above line 90) restores the association.
