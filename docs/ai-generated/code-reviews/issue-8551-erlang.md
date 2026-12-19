# Erlang pre-commit review — issue #8551

Command: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (sanitized)

## Static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **17** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 34 analyzed
- In-diff: 8 finding(s); preexisting: 9
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:792 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `for` cognitive=68 (max 15), cyclomatic=31 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: bug

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:298 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `clientNodeError` cognitive=53 (max 15), cyclomatic=44 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFilterGroup.java:69 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNode` cognitive=53 (max 15), cyclomatic=59 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:126 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `splitSqlFunctionTokens` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/pipelineFilterGroup.ts:156 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `isSqlFunctionLiteral` cognitive=23 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFunctionCatalog.java:268 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `splitArguments` cognitive=17 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineFunctionCatalog.java:301 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `parseLiteral` cognitive=21 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineUdfRegistry.java:402 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requestContextProxy` cognitive=6 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:542 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapRows` cognitive=26 (max 15), cyclomatic=21 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1773 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `collectTransformFieldDependencies` cognitive=23 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 11 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:3045 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyMapperPostProjection` cognitive=21 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1593` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4910` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4986` -- *Justification*: : adjudicated intentional (issue #8529, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2446` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2464` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2977` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)

</details>


### LLM review (agy / gemini-helium-low)

agy unavailable: quota exhausted (`RESOURCE_EXHAUSTED` 429, individual quota reached). Fallback per workflow: `codex review --base origin/main -c model_reasoning_effort=medium`.

### Codex review

No concrete, actionable regressions were identified in the reviewed changes. Tests were not executed, so runtime correctness remains unverified.
