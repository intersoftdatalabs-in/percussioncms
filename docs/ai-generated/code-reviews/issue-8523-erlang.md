# Erlang pre-push review — issue #8523

Branch: `fix/issue-8523-jsonschema-validator-complexity`

## Summary

Machine analysis found **5** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 0 finding(s); preexisting: 5
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (5)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:148` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:157` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:160` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:163` -- *Justification*: : adjudicated FP (issue #8405) — JSON text (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java:298` -- *Justification*: : adjudicated FP (issue #8405) — (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (`f334f11086`, 2 files):

- [PSPipelineJsonSchemaValidator.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/services/src/com/percussion/services/pipeline/PSPipelineJsonSchemaValidator.java#L125-L206): Behavior-preserving extraction of `checkRefKeyword`, `checkTypeKeyword`, `checkTypeName`, `checkTypeList`, `checkRequiredKeyword`, and `checkPatternKeywords` from `checkSchema`. Evaluation order, null/type branching, and exception messages match the original implementation; no path/file I/O, security, or contract changes.
- [PSPipelineJsonSchemaValidatorTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b/system/src/test/java/com/percussion/services/pipeline/PSPipelineJsonSchemaValidatorTest.java#L240-L290): Adds behavioral JUnit 5 tests (`assertValidSchema_rejectsMalformedKeywords`, `assertValidSchema_rejectsSchemaNestedTooDeep`) covering malformed `$ref`, scalar/unknown `type`, non-array `required`, invalid `pattern`, and exceeding `MAX_SCHEMA_DEPTH` (64).
- Verified with `cd system && ../mvnw test -Dtest=PSPipelineJsonSchemaValidatorTest -DfailIfNoTests=false` (`Tests run: 11, Failures: 0, Errors: 0, Skipped: 0`).
- Product docs: N/A (pure internal refactor with no behavior, API, config, or operator-facing change).
