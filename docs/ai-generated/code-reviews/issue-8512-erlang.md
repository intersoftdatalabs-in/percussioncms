## Summary

Machine analysis found **10** finding(s) (8 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 5 analyzed
- In-diff: 0 finding(s); preexisting: 10
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java:125 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `checkSchema` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:353 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=26 (max 15), cyclomatic=26 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (8)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:148` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:157` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:160` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:163` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:246` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:88` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:98` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java:1530` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

Reviewed `git diff origin/main...HEAD` (`80ba9aaaae`, 5 files) against repo `AGENTS.md`:

- **No `[BLOCK]` findings** — `no actionable regressions`.
  - [PSPipelineJsonSchemaValidator.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java#L148-L160) & [L538-L541](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java#L538-L541): Rejects empty `type` arrays up front in `checkSchema` and fails closed (`return false`) in `matchesType`.
  - [PSPipelineRuntimeService.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L399-L423): Invalidates dependent query caches immediately after a committed non-query adapter call (before `validateJsonSchemaResponse`), while keeping query cache writes strictly after response validation.
  - [PSPipelineJsonSchemaValidatorTest.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java#L197-L225) & [PSPipelineRuntimeServiceTest.java](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java#L1846-L1911): Behavioral tests directly exercise both changes (empty/non-string `type` arrays at root & nested paths, and cache invalidation surviving post-mutation response-validation failure).
  - [developer-pipelines.md](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/product-docs/8.2/admin/developer-pipelines.md#L670-L673): Product docs companion accurately reflects the save-time rejection of empty/non-string `type` arrays.

### Findings
- `[NON-BLOCKING]` [PSPipelineRuntimeServiceTest.java:40](file://~/.worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java#L40) — `import com.percussion.services.pipeline.model.PageTankStageIr;` is slightly out of alphabetical order among the `model.*` imports (minor style nit).
