# Erlang review — issue #9105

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

### Codex review

LLM review unavailable (`codex review` hit its usage limit; no actionable findings to record).

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` across all 7 changed files:
- [PageTemplateLayoutPanel.tsx](WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx#L550-L574): Disables the `Sites` button for `item.readOnly` rows with an explanatory `title`, defensive `if (item.readOnly) return;` guard, and disabled styling.
- [messages.ts](WebUI/src/main/ts/design/messages.ts#L452-L453): Adds `PT_SITES_READONLY_HINT` following the existing `perc.ui.design.modern@` key convention.
- [PageTemplateLayoutPanel.test.tsx](WebUI/src/test/ts/design/PageTemplateLayoutPanel.test.tsx#L84-L372): Adds behavioral coverage verifying read-only rows disable `Sites`, never invoke `listPageTemplateSites`/`listPageTemplateSiteIds`, do not open the dialog, and keep `Clone` enabled; updates site-assignment tests to use `WRITABLE_ROW`.
- [design-page-template-readonly-sites.spec.js](modules/perc-qa-automation/frontend/tests/design-page-template-readonly-sites.spec.js) & [design-page-template-dialogs.spec.js](modules/perc-qa-automation/frontend/tests/design-page-template-dialogs.spec.js#L33-L37): Playwright companion verifies disabled `Sites`, enabled `Clone`, zero `/sitemanage/sitetemplates/sites` requests even on forced click, and captures proof screenshot.
- [design-templates.md](product-docs/8.2/admin/design-templates.md#L563-L566): Product documentation updated to describe the disabled `Sites` action on read-only base templates.

No `[BLOCK]` or `[NON-BLOCKING]` issues found.
