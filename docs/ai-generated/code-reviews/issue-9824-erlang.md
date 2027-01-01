# Erlang code review — issue #9824 (Content Explorer Favorites, parent #4530)

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 20 analyzed
- In-diff: 1 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: WebUI/src/main/ts~/useBookmarks.ts:118 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `useBookmarks` cognitive=26 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

> `codex review` was unavailable (usage limit reached); fell back to `agy --mode plan --model gemini-helium-low` per the work.md contract.

Review of `git diff origin/main...HEAD` (Content Explorer Favorites, #9824):

No actionable regressions. The implementation, reuse of `useBookmarks`, keyboard/ARIA handling, folder exclusion, error handling, unit/Playwright tests, i18n entries, and `product-docs/8.2/admin/content-explorer.md` updates are clean and in scope.

- `[NON-BLOCKING]` [ContentExplorerShell.tsx](WebUI/src/main/ts/contentExplorer/ContentExplorerShell.tsx#L5302-L5311): `favoritesError` is rendered as a `role="alert"` banner in the shell header and also passed into [FavoritesPanel.tsx](WebUI/src/main/ts/contentExplorer/FavoritesPanel.tsx#L98-L106) (`role="alert"`), so when the Favorites panel is open both alerts appear simultaneously.
