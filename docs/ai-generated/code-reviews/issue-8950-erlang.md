# Pre-push local code review — issue #8950

## Erlang (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 25 analyzed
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
in read-only plan mode reported no [BLOCK] issues and "no actionable
regressions". Its one [NON-BLOCKING] nit (admin/messages.ts comment wording
for the newly added TASK_NO_NOTIFICATION key) was fixed in the same commit.

### Review of `origin/main...HEAD` (`170e6df260`)

- **Summary**: No `[BLOCK]` issues found. The diff externalizes hardcoded JSX text across `WebUI/src/main/ts/admin/`, `publishing/`, and `workflowAdmin/` into `message(...)` calls, adds the corresponding 21-locale TUs to [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) and cache entries in [i18n_translate.json](modules/perc-i18n/scripts/cache/i18n_translate.json), updates the expected TU counts in the existing parity tests, and adds [PSPublishDesignJsxTextTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSPublishDesignJsxTextTmxParityTest.java).

- `[NON-BLOCKING]` [messages.ts](WebUI/src/main/ts/admin/messages.ts#L66-L79): The comment says `keys already catalogued in CmsUi.tmx`, but `TASK_NO_NOTIFICATION` (`-- No Notification --`) was newly added in `#8950` (per [PSAdminMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSAdminMessagesTmxParityTest.java#L83)).

no actionable regressions.
