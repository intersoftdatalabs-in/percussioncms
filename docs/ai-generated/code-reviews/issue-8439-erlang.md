# Erlang review — issue 8439

## Pre-push local code review (mkd-code-review, machine-only)

## Summary

Machine analysis found **1** finding(s) (1 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (1)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperContentTypeKeysTmxTest.java:313` -- *Justification*: : adjudicated intentional (issue #7138, same as #7116) — backslash is a JSON-escape in the test helper message, not an OS path; real paths use Paths.get joins (via in_source_mkd)

</details>

### LLM review (agy / gemini-pro-orchestrator-neon)

`no actionable regressions`

### Review Summary (`git diff origin/main...HEAD`, commit `a7f9294429`)

- **XML parsing hardening** ([pageTemplateLayoutApi.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/api/design/pageTemplateLayoutApi.ts#L232-L249), [pageTemplateXml.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/api/design/pageTemplateXml.ts#L42-L88), [pageTemplateLayoutApi.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/test/ts/api/design/pageTemplateLayoutApi.test.ts#L312-L328)): Reuses `parseXmlDocument`, `directChildren`, and `directChildText` in `parseWidgetSummaryXml`, matching the CXF `PSWidgetSummaryList` (`<WidgetSummarys><WidgetSummary>...`) wire contract and preventing nested descendant tags from shadowing direct children, with behavioral unit-test coverage added.
- **Widget ID documentation alignment** ([types.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/main/ts/api/design/types.ts#L52-L55), [PSTemplateLayoutWireTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/projects/sitemanage/src/test/java/com/percussion/pagemanagement/data/PSTemplateLayoutWireTest.java#L38-L39)): Comments now accurately describe client-generated positive numeric widget IDs matching the `WIRE_XML` fixture and Oval validation.
- **i18n TMX / cache / test backfill** ([DeveloperUi.tmx](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx#L5036-L5038), [i18n_translate.json](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-i18n/scripts/cache/i18n_translate.json), [PSDeveloperContentTypeKeysTmxTest.java](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperContentTypeKeysTmxTest.java#L60-L80), [messages.i18n.test.ts](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/WebUI/src/test/ts/developer/messages.i18n.test.ts#L46-L48)): Validated `DeveloperUi.tmx` XML and `i18n_translate.json` JSON syntax; verified `perc.ui.developer@Fields table (scrollable horizontally)` is unique, covers `en-us` + all 21 non-en ship-matrix locales, and has exact SHA-256 cache-key/value agreement across all 20 engine-backed locales.

### Non-blocking note (out-of-diff)
- `[NON-BLOCKING]` [PSDeveloperContentTypeKeysTmxTest.java:137](file://~/.opencode/worktrees/intersoft-workspace-percussioncms/night-lane-b2/modules/perc-i18n/src/test/java/com/percussion/i18n/PSDeveloperContentTypeKeysTmxTest.java#L137): Preexisting Javadoc on `contentTypeCache_agreesWithShippedTmx` still says `"these 15 content-type sources"` (now 16 entries in `EXPECTED_ENGLISH`).
