# Erlang review — issue #8348 (parent #1690)

Content Types: FTS field flags, choice lookup PSParam round-trip, create wizard Communities/Workflows.

## Pre-push local code review

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 29 analyzed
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

Reviewed `git diff origin/main...HEAD` (30 files across `rest`, `projects/sitemanage`, `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, and `product-docs/8.2/admin/developer-content-types.md`) against `AGENTS.md`:

- **Backend (`ContentTypeAdaptor`, `rest/contenttypes/*`)**: Initial create-time workflow refs are validated before `createContentTypes` allocates identity/locks (`validateInitialWorkflows`) and applied atomically before `saveContentTypes`; `PSSearchProperties` FTS flags honor `isEnableTransformationLocked()` (400 on locked change), preserve omitted flags on PUT, and apply `visibleToGlobalQuery` after `enableTransformation`; choice/filter `lookupParams` round-trip `PSParam` collections and reject blank names with 400.
- **WebUI & i18n**: 3-step create wizard (`ContentTypeCreatePanel`), FTS field checkboxes/dirty-checking/patch emission (`ContentTypeDetailPanel`), and lookup/filter `lookupParams` editors (`ContentTypeFieldChoicesSection` / `contentTypeChoiceCatalog`) match the REST wire contract and respect `canEdit`/lock state; all new `DEV_MSG_KEYS` entries exist in `DeveloperUi.tmx`.
- **Tests, Docs & Headers**: Behavioral unit tests (Java + Vitest), updated sibling Playwright specs for the 3-step wizard, new end-to-end Playwright spec (`developer-content-type-fts-lookup-params-create.spec.js`), `product-docs/8.2/admin/developer-content-types.md` updates, and 2026 Intersoft Data Labs Apache-2.0 headers on all new files are in place.

Rounds: agy round 1 BLOCKs (sibling ContentTypesPanel create test; missing local-field-create FTS test) fixed in follow-up commits; round 2 BLOCK (validate initial workflows before createContentTypes allocation) fixed; round 3 verdict above (no actionable regressions). Static gate: 0 in-diff findings (1 preexisting complexity suggestion on toChoiceCatalogPayload).

> Co-Authored by OpenCode 2.5.1 using muse-ember-1.1 with agent night-issue-prs.
