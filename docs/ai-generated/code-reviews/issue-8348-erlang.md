# Erlang review — issue #8348 (parent #1690)

Content Types: FTS field flags, choice lookup PSParam round-trip, create wizard Communities/Workflows.

## Pre-push local code review

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 37 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts/api/developer/contentTypeChoiceCatalog.ts:378 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `toChoiceCatalogPayload` cognitive=36 (max 20), cyclomatic=29 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

No actionable regressions.

Reviewed `git diff origin/main...HEAD` (39 files across `system`, `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs`, and `docs/ai-generated`) against `AGENTS.md`:

- **System & XML persistence ([PSSearchProperties.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/system/src/main/java/com/percussion/design/objectstore/PSSearchProperties.java), [PSSearchPropertiesXmlOrderTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/system/src/test/java/com/percussion/design/objectstore/PSSearchPropertiesXmlOrderTest.java))**: `fromXml` now applies `enableTransformation` before `visibleToGlobalQuery` (matching `copyFrom`), preserving `visibleToGlobalQuery="no"` when `enableTransformation="yes"` across XML round-trips while keeping missing-attribute defaults intact.
- **REST contract & CXF JSON binding ([ContentTypeField.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeField.java), [ContentTypeChoiceCatalog.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeChoiceCatalog.java), [ContentTypeChoiceFilter.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeChoiceFilter.java), [ContentTypeChoiceLookupParam.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeChoiceLookupParam.java), [ContentTypeFieldControlPropertiesJsonReader.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/rest/src/main/java/com/percussion/rest/contenttypes/ContentTypeFieldControlPropertiesJsonReader.java), [sitemanage-beans.xml](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/main/resources/Rhythmyx/AppServer/server/rx/deploy/rxapp.ear/rxapp.war/WEB-INF/config/spring/projects/sitemanage-beans.xml))**: New DTO fields and `@XmlSeeAlso` wiring match Jackson/JAXB expectations; the new `MessageBodyReader` follows the sibling `ContentTypeFieldRuleExpressionsJsonReader` pattern, handles wrapped/flat/blank/malformed JSON cleanly, and is registered ahead of `jacksonProvider` with wire tests.
- **Adaptor logic ([ContentTypeAdaptor.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/projects/sitemanage/src/main/java/com/percussion/apibridge/ContentTypeAdaptor.java))**: Initial create-time workflows are validated before `createContentTypes` allocates identity/locks and applied before `saveContentTypes`; FTS flags honor `isEnableTransformationLocked()` (400 on locked change), preserve omitted flags, update `isSequenceOnlyPatch` so runtime system/shared fields materialize properly, and apply `visibleToGlobalQuery` after `enableTransformation`; choice/filter `lookupParams` round-trip `PSParam` collections and reject blank names with 400.
- **WebUI, i18n, QA & Docs**: 3-step create wizard ([ContentTypeCreatePanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/developer/ContentTypeCreatePanel.tsx)), FTS field flags ([ContentTypeDetailPanel.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/developer/ContentTypeDetailPanel.tsx)), and lookup/filter parameter editors ([ContentTypeFieldChoicesSection.tsx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/developer/ContentTypeFieldChoicesSection.tsx), [contentTypeChoiceCatalog.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/WebUI/src/main/ts/api/developer/contentTypeChoiceCatalog.ts)) respect lock/`canEdit` state and dirty-checking; all 17 new + 3 reused `DEV_MSG_KEYS` are registered and pinned in [DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx) / [PSDeveloperContentTypeFtsLookupWizardKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperContentTypeFtsLookupWizardKeysTmxTest.java); all sibling Vitest and Playwright create-wizard specs are updated alongside the new E2E spec; [developer-content-types.md](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-20261217-b/product-docs/8.2/admin/developer-content-types.md) and 2026 Intersoft Data Labs Apache-2.0 headers on all new files are in place.

> Co-Authored by OpenCode 2.5.1 using deepseek-v4.1-flash with agent night-issue-prs.
