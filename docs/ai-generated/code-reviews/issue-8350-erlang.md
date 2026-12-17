## Summary

Machine analysis found **17** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 24 analyzed
- In-diff: 6 finding(s); preexisting: 11
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:389 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `clientMapperRowError` cognitive=30 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3009 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveFilterGroup` cognitive=16 (max 15), cyclomatic=16 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/PipelineDetailPanel.tsx:3097 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `onSaveMapper` cognitive=21 (max 15), cyclomatic=22 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2506 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toMapperStageIr` cognitive=16 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 5 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2560 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `fromMapperStageIr` cognitive=20 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 6 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3811 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `nativeIrProblems` cognitive=22 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 7 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3848 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNativeMapper` cognitive=25 (max 15), cyclomatic=23 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 8 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3992 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNativeJoins` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 9 -- Severity: suggestion

- File: rest/src/main/java/com/percussion/rest/pipelines/PipelineMapper.java:72 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireWriteFields` cognitive=24 (max 15), cyclomatic=18 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 10 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineMappingEvaluator.java:169 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyTransform` cognitive=15 (max 15), cyclomatic=26 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 11 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:504 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mapRows` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 12 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java:576 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `conditionContext` cognitive=18 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:931` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:1724` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:83` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:93` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:1525` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (27 files) against [AGENTS.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/AGENTS.md): **no `[BLOCK]` regressions** found.

### `[NON-BLOCKING]` findings

1. **[NON-BLOCKING]** [PSPipelineHttpAdapter.java:460-489](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java#L460-L489) — Minor HTTP/SQL parity nit on `allowEmptyDocReturn=false` with zero mappings: when a mapper stage is present with an empty `mappings` list, [PSPipelineSqlPlanner.java:1886-1889](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1886-L1889) (`forcedEmptyRow`) returns `null` (yielding 0 rows), whereas `emptyDocReturnRows` returns `List.of(Map.of())` (one empty `{}` row). Returning `List.of()` when `mappings.isEmpty()` would match SQL behavior.
2. **[NON-BLOCKING]** [PipelinesAdaptor.java:4040-4053](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4040-L4053) — In `validateNativeJoins`, a hand-edited join side with a leading dot (e.g. `".COL"`) passes `side.contains(".")`, yields `qualifiedAlias(side) == ""`, and skips the `!alias.isEmpty()` check without emitting a `NATIVE_IR_JOIN` diagnostic (the SQL planner still fails closed at execute time). Treating `alias.isEmpty()` as an invalid `ALIAS.COLUMN` reference would close that minor diagnostic gap.

### Summary
- **No actionable regressions.** Behavioral tests cover the new evaluator, HTTP/SQL runtime policies (including all-suppressed rows, native backend-keyed rows, unmodifiable rows, and fail-closed tampered IR), REST DTO validation, adaptor persistence/native IR validation merge, i18n TMX keys, WebUI Vitest (including #8424 numeric literals and hung IR refresh), Playwright E2E, and [developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-a/product-docs/8.2/admin/developer-pipelines.md). Copyright headers and cross-platform path handling are compliant.
