# Pre-push local code review — issue #8395

## Static gate (mkd-code-review --pack percussion --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-pro-orchestrator-neon)

Review of `git diff origin/main...HEAD` (29 files across `WebUI`, `projects/sitemanage`, `modules/perc-i18n`, `modules/perc-qa-automation`, and `product-docs/8.2`) against repo `AGENTS.md`:

**Verdict:** no actionable regressions (0 `[BLOCK]` findings).

### Findings

- `[NON-BLOCKING]` [types.ts:52](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/api/design/types.ts#L52) and [PSTemplateLayoutWireTest.java:38](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/test/java/com/percussion/pagemanagement/data/PSTemplateLayoutWireTest.java#L38) — Stale comments state that new widgets carry a blank `id` for server-side generation, whereas [pageTemplateLayoutModel.ts:368-393](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/design/pageTemplateLayoutModel.ts#L368-L393) generates a positive numeric id client-side (matching `PSWidgetItem`'s Oval `@MatchPattern` and the test's own assertion on [PSTemplateLayoutWireTest.java:159-164](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/test/java/com/percussion/pagemanagement/data/PSTemplateLayoutWireTest.java#L159-L164)).
- `[NON-BLOCKING]` [pageTemplateLayoutApi.ts:229-245](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/api/design/pageTemplateLayoutApi.ts#L229-L245) — `parseWidgetSummaryXml` instantiates `DOMParser` directly and uses `el.getElementsByTagName(tag)[0]` instead of reusing `parseXmlDocument` / direct-child lookup from [pageTemplateXml.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/api/design/pageTemplateXml.ts#L62-L88); harmless for the current flat `PSWidgetSummary` shape, but reusing the shared XML helpers would keep XML parsing consistent.

### Gate Checks Summary
- **Backend JAXB/wire compatibility:** `PSWidgetItem` (`@XmlAccessorType(XmlAccessType.FIELD)`), `PSWidgetProperties` (mutable list), and no-arg constructors on `PSThemeSummaryList` / `PSRichTextCustomStyleList` are sound and covered by [PSTemplateLayoutWireTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/test/java/com/percussion/pagemanagement/data/PSTemplateLayoutWireTest.java) and [PSThemeSummaryListJaxbTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/test/java/com/percussion/theme/data/PSThemeSummaryListJaxbTest.java).
- **Routing / allowlist lockstep:** `DESIGN_SECTIONS` and `DESIGN_SECTION_ALIASES` match across [allowlists.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/app/deepLinks/allowlists.ts), [cm/app/index.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/webapp/cm/app/index.jsp), and [cm/pages/app/index.jsp](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/webapp/cm/pages/app/index.jsp).
- **i18n / TMX:** All 51 new `perc.ui.design.modern@` keys in [messages.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/design/messages.ts) exist once in [CmsUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) with matching `en-us` segments, pinned by [PSDesignPageLayoutKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDesignPageLayoutKeysTmxTest.java).
- **Change-class completeness, headers, portability:** All 14 new files have `Copyright (c) 2026 Intersoft Data Labs, Inc.` Apache 2.0 headers; no rule files touched; portable `Path`/`Files` APIs used; Vitest, Playwright ([design-page-template-layout.spec.js](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/modules/perc-qa-automation/frontend/tests/design-page-template-layout.spec.js)), and product docs ([design-templates.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/product-docs/8.2/admin/design-templates.md)) companions are present. (Note: Vitest was not executed because `node_modules` is not installed in this worktree.)
