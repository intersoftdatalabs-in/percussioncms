## Summary

Machine analysis found **8** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 33 analyzed
- In-diff: 0 finding(s); preexisting: 8
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/services/src/com/percussion/services/pipeline/hooks/PSPipelineHookCondition.java:206 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `parse` cognitive=34 (max 15), cyclomatic=15 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts/developer/pipelineHooks.ts:199 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `hookParamError` cognitive=20 (max 15), cyclomatic=17 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1596` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4967` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:5043` -- *Justification*: : adjudicated intentional (issue #8529, (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2492` -- *Justification*: : adjudicated intentional (BIN-03, same (via in_source_mkd)
- `paths.hardcoded_sep` on `rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java:2510` -- *Justification*: : adjudicated intentional (issue #6759, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:3099` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed the diff (`git diff origin/main...HEAD`, commit `9961188a5f`) across backend, REST, WebUI, tests, i18n, and product docs:

- **Backend & SQL planner**: [PSPipelineIrJsonCodec.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/PSPipelineIrJsonCodec.java), [PSPipelineJsonSchemaBootstrap.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaBootstrap.java), and [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java) fail closed on invalid/null inputs, enforce schema size/depth limits, and preserve transform validation even when a write-direction column is suppressed or null.
- **Hooks**: [PSPipelineHookCondition.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/hooks/PSPipelineHookCondition.java), [PSPipelineHookParameterResolver.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/hooks/PSPipelineHookParameterResolver.java), and [PSPipelineHooksValidator.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/system/services/src/com/percussion/services/pipeline/hooks/PSPipelineHooksValidator.java) consistently support `USER_CONTEXT`, `HEADER`, `COOKIE`, `CMS_ITEM_STATUS`, and `DATE` valueType.
- **REST & Adaptor**: [PipelinesResource.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/rest/src/main/java/com/percussion/rest/pipelines/PipelinesResource.java), [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java), and [PipelineResourceRequest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/rest/src/main/java/com/percussion/rest/pipelines/PipelineResourceRequest.java) wire resource copy and JSON Schema / sample JSON bootstrap cleanly with proper 400/404/409 handling.
- **WebUI & Companions**: [pipelinesApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/WebUI/src/main/ts/api/developer/pipelinesApi.ts), [types.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/WebUI/src/main/ts/api/developer/types.ts), and [pipelineHooks.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b-2310/WebUI/src/main/ts/developer/pipelineHooks.ts) match the backend contract; unit, Playwright, i18n, and `product-docs/` companions are all present.

No `[BLOCK]` or `[NON-BLOCKING]` findings in the inspected diff.
