# Erlang pre-push review — issue #8685

> Co-Authored by OpenCode 2.6.6 using deepseek-v4.1-flash with agent night-issue-prs.

## Static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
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

Checked `git diff origin/main...HEAD` (commit `aa1c123cee`, 5 files):
- [messages.ts](WebUI/src/main/ts/developer/messages.ts): all 15 pruned `*_GAP_*` and `PLACEHOLDER_*` keys have no remaining references in production code (`git grep` only hits the new test assertions and historical docs).
- [ControlDetailPanel.test.tsx](WebUI/src/test/ts/developer/ControlDetailPanel.test.tsx) and [messages.i18n.test.ts](WebUI/src/test/ts/developer/messages.i18n.test.ts): updated/added behavioral assertions matching the pruned keys.
- [developer-api-keys.spec.js](modules/perc-qa-automation/frontend/tests/developer-api-keys.spec.js) and [developer-preferences.spec.js](modules/perc-qa-automation/frontend/tests/developer-preferences.spec.js): cover create/edit/save/persist/cleanup plus empty/error states with portable `path.join(...)` usage. No hardcoded secrets or OS-specific path separators.
