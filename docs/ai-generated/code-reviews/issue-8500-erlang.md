## Summary

Machine analysis found **7** finding(s) (7 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
- In-diff: 0 finding(s); preexisting: 7
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (7)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1536` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4751` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java:2818` -- *Justification*: : adjudicated FP (issue #7521, cf. #6759/#6730) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:77` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:82` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:633` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java:646` -- *Justification*: : adjudicated false positive (issue #7940) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

Round 1 raised one [BLOCK] (missing behavioral test for the groupKeysByAlias 3-part change) and one [NON-BLOCKING] note (present-null hasKeyPresent branch unexercised); both addressed by added tests. Round 2 verdict:

`no actionable regressions`

Reviewed the `git diff origin/main` across all 4 modified files against `AGENTS.md`:

- [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L4115-L4187): Behavior-preserving helper extractions (`normalizeOrderedKeyColumns`, `keyDedupeKey`, `requireValidSingleTableKeyColumns`) from `requireValidKeyColumns`.
- [PipelinesAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java#L7288-L7299): `groupKeysByAlias` now delegates qualifier and bare-column extraction to `keyQualifierSegment` and `bareColumnName`, aligning 3-part `db.alias.column` handling with multi-table key validation.
- [PipelinesAdaptorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java#L10297-L10343): Adds a behavioral test covering both valid (`cms.o.ID`) and mismatched-alias (`cms.zzz.ID` → 400) 3-part qualified keys against unique-index metadata validation.
- [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L539-L645): Behavior-preserving helper extractions (`nonNullBackendTables`, `attachTablesInJoinOrder`, `attachReachableJoins`) from `orderedMutationTables`.
- [PSPipelineSqlPlanner.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/services/src/com/percussion/services/pipeline/sql/PSPipelineSqlPlanner.java#L1251-L1380): `resolveKeyValue` and `hasKeyPresent` add matching `qualifiedMappingKey(keyMapping)` shared-param fallback while preserving row-over-shared precedence and present-`null` parity.
- [PSPipelineMultiTableMutationTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-a/system/src/test/java/com/percussion/services/pipeline/PSPipelineMultiTableMutationTest.java#L253-L314): Adds behavioral coverage for physical-table keys resolving alias-qualified shared params across `DELETE`, `UPDATE`, and present-`null` binds.
