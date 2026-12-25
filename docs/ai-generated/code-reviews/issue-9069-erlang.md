## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (codex / agy)

- `codex review --base origin/main -c model_reasoning_effort=medium`: unavailable (usage limit / rate limited; no findings emitted).
- Fallback `agy --mode plan --model gemini-helium-low`:

no actionable regressions

Reviewed `git diff origin/main...HEAD` (16 files, +790 / -78) across `AssemblyHost.tsx`, `SlotChangeDialog.tsx`, `SlotCreateDialog.tsx`, `PageTemplateLayoutEditor.tsx`, `PageTemplateStylePreviewPanel.tsx`, `WidgetPropertiesDrawer.tsx`, `pageTemplateStylePreview.ts`, and their corresponding tests:

- **Protocol & origin safety:** Both [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx) and [PageTemplateStylePreviewPanel.tsx](WebUI/src/main/ts/design/PageTemplateStylePreviewPanel.tsx) use `normalizeOrigin`, `postCanvasMessage`, and `subscribeCanvasMessages` with an explicit origin allow-list and `expectedSource` bound to the iframe `contentWindow` (never `"*"`).
- **Focus & keyboard handling:** [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx), [SlotChangeDialog.tsx](WebUI/src/main/ts/assembly/SlotChangeDialog.tsx), [SlotCreateDialog.tsx](WebUI/src/main/ts/assembly/SlotCreateDialog.tsx), and [WidgetPropertiesDrawer.tsx](WebUI/src/main/ts/design/WidgetPropertiesDrawer.tsx) wire the shared `visualCanvas` roving-tabindex, focus-trap, and focus-restoration helpers cleanly with unmount cleanup.
- **Shared viewport constants:** [pageTemplateStylePreview.ts](WebUI/src/main/ts/design/pageTemplateStylePreview.ts) delegates preset constants and validation/parsing helpers directly to `../visualCanvas`.
- **Behavioral tests:** Companion tests cover focus restoration, roving tab navigation, outgoing `host/*` messages, and rejection of invalid origin/source/schema `canvas/*` messages.
