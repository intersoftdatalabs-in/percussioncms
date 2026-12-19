## Summary

Machine analysis found **10** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 33 analyzed
- In-diff: 5 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: deployer/src/main/java/com/percussion/deployer/server/PSDependencyManager.java:382 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 382)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: deployer/src/main/java/com/percussion/deployer/server/PSDependencyManager.java:535 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `installDependency` cognitive=51 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: bug

- File: deployer/src/main/java/com/percussion/deployer/server/PSDependencyManager.java:1357 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `addMissingDependencies` cognitive=34 (max 15), cyclomatic=28 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/api/client.ts:124 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `extractRestErrorMessage` cognitive=20 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: deployer/src/main/java/com/percussion/deployer/server/PSArchiveHandler.java:86 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `addFiles` cognitive=26 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageBuilder.java:440` -- *Justification*: : display label separator between type and id, not an OS path (#8549). (via in_source_mkd)
- `paths.hardcoded_sep` on `deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageBuilder.java:495` -- *Justification*: : error label separator between type and id, not an OS path (#8549). (via in_source_mkd)
- `paths.hardcoded_sep` on `deployer/src/main/java/com/percussion/rx/services/deployer/PSPackageBuilder.java:826` -- *Justification*: : display label separator between type and id, not an OS path (#8549). (via in_source_mkd)
- `paths.hardcoded_sep` on `deployer/src/test/java/com/percussion/rx/services/deployer/PSPackageBuilderTest.java:350` -- *Justification*: : escaped-quote JSON request fixture, not an OS path (#8549). (via in_source_mkd)
- `paths.hardcoded_sep` on `deployer/src/test/java/com/percussion/rx/services/deployer/PSPackageServiceBuilderEndpointsTest.java:123` -- *Justification*: : escaped-quote JSON request fixture, not an OS path (#8549). (via in_source_mkd)

</details>

### Codex review

No concrete, actionable regressions were identified in the changes relative to the supplied merge base. This assessment is based on code inspection; builds and tests were not run.
