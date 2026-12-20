## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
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

No actionable regressions found in `git diff origin/main...HEAD`.

All 9 changed files are scoped and clean:
- **Security fix**: [PSPipelineRuntimeService.java](system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java#L831-L849) properly gates `ROLE`/`GROUP` ACL matching on `authenticated`, covered by new behavioral tests in [PSPipelineRuntimeServiceTest.java](system/src/test/java/com/percussion/services/pipeline/PSPipelineRuntimeServiceTest.java#L2315-L2369).
- **UI disabled-state fix**: [PipelineDetailPanel.tsx](WebUI/src/main/ts/developer/PipelineDetailPanel.tsx#L8675) applies `disabledPrimary` when `fieldsLocked || securityBusy`, covered by [PipelineDetailPanel.test.tsx](WebUI/src/test/ts/developer/PipelineDetailPanel.test.tsx#L4100-L4159) and [developer-pipelines-security.spec.js](modules/perc-qa-automation/frontend/tests/developer-pipelines-security.spec.js#L188-L193).
- **Complexity extractions**: Helper extractions in [PipelineDetailPanel.tsx](WebUI/src/main/ts/developer/PipelineDetailPanel.tsx), [PipelinesAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/PipelinesAdaptor.java), [PSClassicPipelineImporter.java](system/services/src/com/percussion/services/pipeline/PSClassicPipelineImporter.java), [PSPipelineRuntimeService.java](system/services/src/com/percussion/services/pipeline/PSPipelineRuntimeService.java), and [PipelineExecuteRequest.java](system/services/src/com/percussion/services/pipeline/model/PipelineExecuteRequest.java) preserve existing validation order and semantics.
- **License header**: New [PipelineExecuteRequestTest.java](system/src/test/java/com/percussion/services/pipeline/model/PipelineExecuteRequestTest.java#L1-L16) uses the required 2026 Intersoft Data Labs, Inc. Apache 2.0 header.
