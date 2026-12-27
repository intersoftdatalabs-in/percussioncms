## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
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

All changes in `git diff origin/main...HEAD` are cleanly scoped to #9218 (WCAG 2.5.3 label-content-name-mismatch, contrast fixes, and keyboard-reachable scroll region) with matching unit, contract, and Playwright coverage.

- `[NON-BLOCKING]` [PageRegionOverridesPanel.tsx](WebUI/src/main/ts/assembly/PageRegionOverridesPanel.tsx#L326-L347): Removing the `aria-label` props leaves `ASSEMBLY_MSG.REGION_WIDGET_MOVE_UP_LABEL` and `ASSEMBLY_MSG.REGION_WIDGET_MOVE_DOWN_LABEL` unreferenced (already noted in [issue-9218-erlang.md](docs/ai-generated/code-reviews/issue-9218-erlang.md#L32)). Safe to keep for i18n compatibility or clean up in a follow-up.

Summary of checks:
- [AssemblyHost.module.css](WebUI/src/main/ts/assembly/AssemblyHost.module.css#L388-L400): `.srOnly` helper is standard and scoped cleanly; `.fieldEdit` adds `background: #0f172a` behind `#f8fafc` text ([L475-L478](WebUI/src/main/ts/assembly/AssemblyHost.module.css#L475-L478)).
- [PageRegionOverridesPanel.tsx](WebUI/src/main/ts/assembly/PageRegionOverridesPanel.tsx#L326-L347): Keeps visible `Move up` / `Move down` text first and appends the widget label in `.srOnly`.
- [PageTemplateStylePreviewPanel.tsx](WebUI/src/main/ts/design/PageTemplateStylePreviewPanel.tsx#L306-L308): Explicitly sets `color: catalogColors.text` on the light card and makes the `overflowX: "auto"` wrapper a keyboard-reachable named `region` ([L438-L444](WebUI/src/main/ts/design/PageTemplateStylePreviewPanel.tsx#L438-L444)).
- Tests ([PageRegionOverridesPanel.test.tsx](WebUI/src/test/ts/assembly/PageRegionOverridesPanel.test.tsx#L156-L174), [PageStyleOverridesPanel.test.tsx](WebUI/src/test/ts/assembly/PageStyleOverridesPanel.test.tsx#L131-L152), [assemblyStylesContract.test.ts](WebUI/src/test/ts/assembly/assemblyStylesContract.test.ts#L45-L54), [assembly-editor-modes.spec.js](modules/perc-qa-automation/frontend/tests/assembly-editor-modes.spec.js#L743-L1447)): Directly cover the accessible names, card color, scroll region attributes, CSS background rule, and full-root `assembly-host` axe scans.
