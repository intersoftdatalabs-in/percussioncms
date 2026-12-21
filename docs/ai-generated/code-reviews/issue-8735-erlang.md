## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 19 analyzed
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

no actionable regressions

Reviewed `git diff origin/main...HEAD` (`f35fcea131`, 22 files changed):

- [ContentTypeAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java) retires the shipped-feature `DesignGap` entries and retains only `CT_WF_TEMPLATE_ASSOC_SEMANTICS`, `CT_TEMPLATE_ASSOC_SAVE_ORDER`, and conditional `CT_CONTROL_RESOLUTION`.
- [actionMenusApi.ts](WebUI/src/main/ts/api/developer/actionMenusApi.ts), [extensionsApi.ts](WebUI/src/main/ts/api/developer/extensionsApi.ts), [ActionMenuDetailPanel.tsx](WebUI/src/main/ts/developer/ActionMenuDetailPanel.tsx), [ExtensionDetailPanel.tsx](WebUI/src/main/ts/developer/ExtensionDetailPanel.tsx), and [ContentTypeDetailPanel.tsx](WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx) cleanly remove the obsolete client-side filters (`withoutStaleActionMenuWriteGap`, `withoutStaleExtensionWriteGap`, `withoutRetiredContentTypeDesignGaps`, `RETIRED_CONTENT_TYPE_DESIGN_GAPS`) with no dangling code references.
- Unit tests ([DesignGapsStructuredTest.java](projects/sitemanage/src/test/java/com/percussion/apibridge/DesignGapsStructuredTest.java), [actionMenusApi.test.ts](WebUI/src/test/ts/api/developer/actionMenusApi.test.ts), [extensionsApi.test.ts](WebUI/src/test/ts/api/developer/extensionsApi.test.ts), [ContentTypeDetailPanel.test.tsx](WebUI/src/test/ts/developer/ContentTypeDetailPanel.test.tsx)), Playwright specs, and `product-docs/` are updated in lockstep.
