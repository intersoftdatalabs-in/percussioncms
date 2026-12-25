# Pre-push local code review — issue #9097

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 27 analyzed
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

Codex primary was unavailable (usage limit, resets 2026-12-27); agy fallback
in read-only plan mode reported no `[BLOCK]` issues.

No actionable regressions found in `origin/main...HEAD`.

### Summary of reviewed changes
- **JSX externalization (`#9097`, commit `dcc4ba63a0`)**: Replaces hardcoded/multi-line/expression JSX labels in Publishing, Admin, and WorkflowAdmin components with `message(...)` lookups (`WebUI/src/main/ts/admin/messages.ts`, `WebUI/src/main/ts/workflowAdmin/messages.ts`, `WebUI/src/main/ts/i18n/message.ts`), alongside `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`, `modules/perc-i18n/scripts/cache/i18n_translate.json`, and updated/added TMX parity tests (`PSAdminMessagesTmxParityTest.java`, `PSHomeWorkflowWidgetBuilderMessagesTmxParityTest.java`, `PSPublishSubNamespacesMessagesTmxParityTest.java`, `PSPublishDesignExpressionJsxTmxParityTest.java`).
- **Escape discard guard & QA spec alignment (commit `021e933e0e`)**:
  - [ContentListCopyPanel.tsx](WebUI/src/main/ts/publishing/design/ContentListCopyPanel.tsx#L69-L76) stops `Escape` keydown propagation so the newly mounted dirty-discard dialog does not immediately cancel itself on the same event, covered by a new Vitest case in [ContentListCopyPanel.test.tsx](WebUI/src/test/ts/publishing/ContentListCopyPanel.test.tsx#L118-L130).
  - [designContextCopy.spec.js](modules/perc-qa-automation/frontend/tests/publishing/designContextCopy.spec.js#L200-L202) and [designLocationSchemeAddParameter.spec.js](modules/perc-qa-automation/frontend/tests/publishing/designLocationSchemeAddParameter.spec.js#L350-L352) align assertions with current UI behavior.
