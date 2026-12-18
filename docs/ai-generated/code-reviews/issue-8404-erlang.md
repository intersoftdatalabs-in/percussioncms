## Summary

Machine analysis found **9** finding(s) (6 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- In-diff: 7 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:3185 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `requireValidKeyColumns` cognitive=21 (max 15), cyclomatic=12 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:4673 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateNativeJoins` cognitive=25 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:532 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `orderedMutationTables` cognitive=24 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Suppressed Findings (6)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1363` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2481` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:77` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:82` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:503` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:516` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions (`0 [BLOCK]` findings).

### Non-blocking observations

- `[NON-BLOCKING]` [PSPipelineSqlPlanner.java:1210-1260](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1210-L1260): In `resolveKeyValue` / `hasKeyPresent`, `sharedParams` is checked under `keyRef`, bare `keyCol`, and `keyMapping.jsonField`, but not under `qualifiedMappingKey(keyMapping)` (`alias.column`). When a multi-table key is declared by physical table name (e.g., `SH_PARENT.ID`) and the value is supplied in `request.params` under the alias (`P.ID`) rather than in the row, lookup misses `sharedParams`. Checking `qualifiedMappingKey(keyMapping)` against `sharedParams` would make alias/table-name parity complete.
- `[NON-BLOCKING]` [PSPipelineSqlPlanner.java:532](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L532) and [PipelinesAdaptor.java:3185](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L3185): `orderedMutationTables` and `requireValidKeyColumns` are slightly above the cognitive-complexity threshold (24 and 21 vs. 15), as also noted in [issue-8404-erlang.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/docs/ai-generated/code-reviews/issue-8404-erlang.md). Extracting the join-attachment loop / key-dedupe branch would simplify both without changing behavior.

### Verification notes

- **Planner & runtime**: Multi-table INSERT/UPDATE join-order fan-out, reverse-order DELETE, disconnected-graph rejection, qualified key enforcement, shared-column disambiguation, and `transactionMode=all` vs. `row` behavior are consistent between [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java) and [PSPipelineMultiTableMutationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java).
- **Adaptor, REST, UI, i18n, QA & docs**: `putSqlBackendTank` revalidation, `requireValidKeyColumns` / `validateNativeUpdaterKeys` diagnostics, WebUI qualified key picker/hints, `DeveloperUi.tmx` + TMX test, Playwright E2E spec, Apache 2026 headers, portable `Path` usage, suppression records, and [developer-pipelines.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-cycle-lane-b/product-docs/8.2/admin/developer-pipelines.md) all align with `AGENTS.md` gates.
