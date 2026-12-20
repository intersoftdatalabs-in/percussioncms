## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (`178abfb2d8`, 2 files, `+731/-166`):
- [PipelinesAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java): pure helper extractions across `testInvoke`, `populateTrustedContext`, `deleteDatasourceBackend`, `attachSqlBackendTank`, `requireJoinGraphConnected`, `requireValidSqlJoinType` (now backed by `SQL_JOIN_TYPE_ALIASES`), `fromMapperStageIr`, `updateApplicationMetadata`, and `importNativeIr`. Control flow, exception types, HTTP status codes, error messages, and rollback ordering are preserved.
- [PipelinesAdaptorTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java): adds behavioral characterization tests covering the extracted paths.

Note: I did not run the Maven test suite as part of this diff-only review.
