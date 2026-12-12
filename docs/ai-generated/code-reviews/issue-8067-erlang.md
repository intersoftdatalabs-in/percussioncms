## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 28 analyzed
- In-diff: 1 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:2951 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `getCacheConfig` cognitive=29 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java:193 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `execute` cognitive=25 (max 20), cyclomatic=21 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/model/PipelineResourceIr.java:149 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `presentStageInventory` cognitive=23 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review (fallback after agy CLI flag error)

All P1 and P2 findings from `codex review` were addressed and re-verified:
- Preserved selected resource kind (`resNewKind`) when renaming/updating existing resources (`PipelineDetailPanel.tsx`).
- Honored explicitly empty native `sort: []` in `PipelinesAdaptor.loadPager` without falling back to classic sort.
- Advanced `draftSnapshotRef` baseline on `onSavePager`, `onSaveCache`, and resource switches (`PipelineDetailPanel.tsx`).
- Applied `PagerStageIr.getSort()` before paging in `PSPipelineRuntimeService.applyPagerSort` (even when `pager.present` is false), covered by `PSPipelineRuntimeServiceTest`.
- Connected `CacheStageIr` to `PSPipelineRuntimeService` with a typed `QueryCacheKey` (including resource definition fingerprint), LRU eviction cleanup of `cacheDependencies`, and mutation invalidation, covered by `PSPipelineRuntimeServiceTest`.
