## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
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

codex review unavailable (usage limit hit); fell back to `agy --mode plan --model gemini-helium-low`.

**no actionable regressions**

- `[NON-BLOCKING]` [messages.ts](WebUI/src/main/ts/assembly/messages.ts#L187-L188): `ASSEMBLY_MSG.REGION_WIDGET_MOVE_UP_LABEL` and `ASSEMBLY_MSG.REGION_WIDGET_MOVE_DOWN_LABEL` are now unreferenced in `WebUI/` after removing the `aria-label` props in [PageRegionOverridesPanel.tsx](WebUI/src/main/ts/assembly/PageRegionOverridesPanel.tsx#L326-L347). Leaving them is fine if they are kept for i18n compatibility, or they can be cleaned up in a follow-up.

Summary of checks:
- [AssemblyHost.module.css](WebUI/src/main/ts/assembly/AssemblyHost.module.css#L388-L400): `.srOnly` helper is standard and scoped cleanly.
- [PageRegionOverridesPanel.tsx](WebUI/src/main/ts/assembly/PageRegionOverridesPanel.tsx#L326-L347): Keeps visible `Move up` / `Move down` text first in the button and appends the widget label in `.srOnly`, resolving the WCAG 2.5.3 / `label-content-name-mismatch` override.
- [PageRegionOverridesPanel.test.tsx](WebUI/src/test/ts/assembly/PageRegionOverridesPanel.test.tsx#L156-L174): Direct behavioral test verifies text prefix, lack of `aria-label`, accessible role/name (`getByRole`), and hidden span content.
- [assembly-editor-modes.spec.js](modules/perc-qa-automation/frontend/tests/assembly-editor-modes.spec.js#L46-L49): Widens axe scans to `[data-testid="assembly-host"]` and adds a scan while the Layout panel is visible.
