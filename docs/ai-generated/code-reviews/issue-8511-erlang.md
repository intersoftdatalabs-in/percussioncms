# Pre-push local code review — issue #8511 (PSPipelineRuntimeService / PSPipelineHttpAdapter / PSPipelineSqlPlanner complexity.cognitive refactor)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2690` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)

</details>

*Machine-only mode (local Ollama disabled per operator direction 2026-11-22; skipped LLM stage does not block when machine findings are 0 in-diff).*

### LLM review (agy / gemini-pro-orchestrator-neon)

Running the `com.percussion.services.pipeline.**.*Test` suite in `system/` to verify the refactor before reporting the final review.
Running the top-level `com.percussion.services.pipeline.*Test` suite as well.
**Verdict:** no actionable regressions

Reviewed `git diff origin/main...HEAD` (`aec498e292`, 3 files changed, +277 / -131):

- [PSPipelineRuntimeService.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L367-L503): Extracted `execute` sub-steps (`newStageClock`, `appNameOf`, `queryCacheKey`, `applyCachedResult`, `recordAdapterStage`, `updateQueryCache`, `shouldCacheResult`, `applySortAndPagingIfQuery`, `recordExecuteTrace`, `recordExecuteError`). Control flow, cache synchronization/invalidation, validation ordering, and trace/error reporting are behaviorally identical.
- [PSPipelineHttpAdapter.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/http/PSPipelineHttpAdapter.java#L594-L655): Extracted `conditionContext` helpers (`putSourceKeyVariants`, `putMappingAliases`, `mappingAliases`, `addBackendAliases`). Alias generation order, `putIfAbsent` precedence, and nested-path dot-joined spellings are preserved.
- [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L75-L77), [resolveKeyValue](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1221-L1291), [columnMappings](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L2374-L2462):
  - `resolveKeyValue` uses a private `NOT_RESOLVED` sentinel so present-`null` entries in `row`/`sharedParams` still short-circuit identically to the prior code.
  - `columnMappings` extracts `mapperMappings`, `collectPendingColumns`, `isEligibleColumnMapping`, `assignUniqueAliases`, `assignAliasesForPass`, `buildColumnMappings`, and promotes local `Pending` to `private record PendingColumn`; two-pass alias reservation and declaration order are unchanged.

**Verification:**
- `cd system && ../mvnw test -Dtest='com.percussion.services.pipeline.**.*Test' -DfailIfNoTests=true` — 45 tests run, 0 failures, 0 errors.
- `cd system && ../mvnw test -Dtest='com.percussion.services.pipeline.*Test' -DfailIfNoTests=true` — 254 tests run, 0 failures, 0 errors.
- Pure refactor with no behavior/UX/API/config changes (`product-docs/` exempt per `AGENTS.md`); no file I/O, path portability, or security issues introduced.
