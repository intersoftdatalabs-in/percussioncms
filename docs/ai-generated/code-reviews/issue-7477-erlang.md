## Summary

Machine analysis found **7** finding(s), **2** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 3 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

request-changes

## Gate

- Blocking bugs: 2
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1500 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1500)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:81 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 81)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:89 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 89)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: bug

- File: system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:1208 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 1208)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 5 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:279 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `planUpdates` cognitive=32 (max 15), cyclomatic=19 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:368 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `planDeletes` cognitive=32 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:484 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resolveKeySpec` cognitive=29 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.


### Codex review (post-static-gate, LLM)

> Codex ran before the [P2] fix below; the finding was addressed in-branch
> (bare-column normalization + qualified-keys test) after the review.

The new fallback rejects qualified persisted keys that the existing save API explicitly accepts. This leaves valid updater configurations unable to execute without request-level key overrides.

Review comment:

- [P2] Resolve persisted keys as backend column identifiers — ~/.opencode/worktrees/intersoft-workspace-percussioncms/work-7477/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:501-506
  When a saved key is qualified (for example, `T.ID`), `PipelinesAdaptor.requireValidKeyColumns` accepts and preserves it, but this call passes it to `findMappingForParam`, which compares only bare columns and document-field names. Consequently, a valid saved configuration fails UPDATE/DELETE execution with “persisted updater keyColumns entry does not match a mapped column.” Normalize persisted keys to their bare backend column names and resolve against backend columns, rather than request-field aliases; add coverage for qualified saved keys.
