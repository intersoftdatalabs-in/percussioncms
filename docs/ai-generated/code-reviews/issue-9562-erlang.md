# Erlang review — issue #9562

## Pre-push local code review (`mkd-code-review analyze --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 12 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (codex unavailable; agy / gemini-helium-low fallback)

LLM review (codex/agy): codex review unavailable (usage limit reached); fell back to `agy --mode plan --model gemini-helium-low`.

Review of `git diff origin/main...HEAD` (`a244257c28`, `fix(webui): modularize ConfigurationCatalogSection and add panel Escape/focus (#9562)`):

- **[NON-BLOCKING]** [useEscapeDismiss.ts:28-54](WebUI/src/main/ts/admin/configuration/useEscapeDismiss.ts#L28-L54): Module-level `listenerInstalled` attaches a `keydown` listener to `document` permanently on first activation and never detaches it when `escapeHandlers` becomes empty. It returns early when no handlers are registered, so it is functionally harmless, but detaching when `escapeHandlers.length === 0` would be cleaner.

Otherwise, no actionable regressions. The panel extraction, `useEscapeDismiss` stack semantics (IME composition guard, top-down dismissal, dirty-state confirmation, in-flight guards), focus restoration, `messages.ts` reuse of `CONFIG_UNSAVED_CHANGES_CONFIRM`, `product-docs/8.2/admin/configuration-catalog.md` update, and `ConfigurationCatalogSection.escape.test.tsx` behavioral tests all look sound.
