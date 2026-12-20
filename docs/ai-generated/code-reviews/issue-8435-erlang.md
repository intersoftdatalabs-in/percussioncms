## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java:1596` -- *Justification*: : adjudicated intentional (issue #7495, (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:4967` -- *Justification*: : adjudicated intentional (issue #8484) — JSON (via in_source_mkd)
- `paths.hardcoded_sep` on `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java:5043` -- *Justification*: : adjudicated intentional (issue #8529, (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`cec02aecab`):
- `projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java`: behavior-preserving extraction of private static helpers from `nativeIrProblems`, `validateNativeMapper`, and `validateNativeJoins`. Control flow, early-return ordering, null/blank guards, error codes, severities, paths, and messages are unchanged.
- `projects/sitemanage/src/test/java/com/percussion/apibridge/PipelinesAdaptorTest.java`: adds two targeted behavioral tests (`nativeIrProblems_flagsNullBlankDocumentFieldBackendAndBadCondition`, `nativeIrProblems_flagsJoinEdgeBreaksAndJoinCountMismatch`) asserting the extracted validation paths.
- No security, data loss, contract, or path-portability issues found.
