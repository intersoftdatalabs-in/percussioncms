# Erlang pre-push review — issue #8543

Machine gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`, sanitized) followed by independent LLM review (`agy --mode plan --model gemini-pro-orchestrator-neon`). Round 1 agy raised 4 [BLOCK] findings (workflow search field key, non-folder delete endpoint, non-existent recent endpoint for PageWizard, missing hook tests) — all fixed in commits e264eca57b..2b6e273c31 and re-verified (round 2: no BLOCK; round 3 below: no actionable regressions).

## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- In-diff: 3 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts~/ContentListRow.tsx:72 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `ContentListRow` cognitive=18 (max 15), cyclomatic=20 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: WebUI/src/main/ts~/useHomeRowActions.ts:76 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `useHomeRowActions` cognitive=30 (max 15), cyclomatic=21 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: WebUI/src/main/ts~/BookmarksSection.tsx:48 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `BookmarksSection` cognitive=20 (max 15), cyclomatic=11 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 4 -- Severity: suggestion

- File: WebUI/src/main/ts~/LibrarySection.tsx:61 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `LibrarySection` cognitive=19 (max 15), cyclomatic=14 (max 15)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-pro-orchestrator-neon)

`no actionable regressions`

All in-diff contracts, tests, and repo `AGENTS.md` gates were verified:
- **REST & search contracts**: `GET /recentmanagement/recent/{template/{siteName},site-folder/{siteName},asset-folder,asset-type}` match [PSRecentRestService.java](projects/sitemanage/src/main/java/com/percussion/recent/service/rest/impl/PSRecentRestService.java#L75-L108) and their Jackson root names; `sys_workflowname` / `sys_statename` / `sys_contenttypename` match `ContentEditorSystemDef.xml`; Preview / Copy / Delete reuse `openPreviewItem`, `createNewCopy`, and `deleteFolderItem`.
- **Verification**: `npx tsc --noEmit` exits 0; all 7 home Vitest suites (66 tests) pass.
- **Companions & headers**: Playwright spec ([home-search-filters-row-actions-8543.spec.js](modules/perc-qa-automation/frontend/tests/home-search-filters-row-actions-8543.spec.js)), product docs ([product-docs/8.2/admin/index.md](product-docs/8.2/admin/index.md#L78-L107)), capability matrix, and 2026 Intersoft Apache headers on all new files are present.

Optional `[NON-BLOCKING]` nits:
- `[NON-BLOCKING]` [ContentListRow.tsx:240](WebUI/src/main/ts~/ContentListRow.tsx#L240) — `window.setTimeout(..., 0)` is not cleared on unmount (benign in React 19, just minor cleanup hygiene).
- `[NON-BLOCKING]` [BookmarksSection.tsx:66-76](WebUI/src/main/ts~/BookmarksSection.tsx#L66-L76) — `load` (used as `rowActions.onRefresh`) does not share the `mountedRef` guard added to [RecentSection.tsx](WebUI/src/main/ts~/RecentSection.tsx#L55-L81) (benign in React 19).
