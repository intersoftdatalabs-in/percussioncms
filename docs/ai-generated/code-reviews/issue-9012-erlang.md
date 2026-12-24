## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 11 analyzed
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

Codex review unavailable (usage limit); agy fallback used.

No actionable regressions found in `git diff origin/main...HEAD` (1 commit: `07a273e604`).

Summary of what was checked:
- **Servlet & mappings** (`PSRxResourcesServlet.java`, `web.xml`, `system-security-conf.xml`): `web_resources` is added alongside `rx_resources` and `sys_resources` with both `/web_resources/*` and `/Rhythmyx/web_resources/*` mappings and an explicit `authType="form"` guard in `system-security-conf.xml`.
- **Preview `<base href>` anchoring** (`PageTemplateStylePreviewPanel.tsx`, `pageTemplateStylePreview.ts`): `themeBaseHref` is resolved to an absolute origin URL when available, attribute-escaped, emitted before the `<style>` tags in `<head>`, and omitted whenever `themeCss.css` is empty or fails sanitization.
- **Tests**: Unit tests cover `web_resources` CSS serving, `/Rhythmyx` prefix, traversal rejection (404), missing files (404), `web.xml` mappings, `system-security-conf.xml` form-auth enforcement, `<base href>` placement/omission, and non-CSS response handling; the Playwright spec enforces CSS serving and captures the proof screenshot.
- **Docs**: `product-docs/8.2/admin/design-templates.md` is updated to match the new serving behavior.
