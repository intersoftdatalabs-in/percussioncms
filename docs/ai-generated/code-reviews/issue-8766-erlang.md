## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 169 analyzed
- In-diff: 0 finding(s); preexisting: 1
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/publishing/design/DeliveryTypesPanel.tsx:70 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `DeliveryTypesPanel` cognitive=51 (max 20), cyclomatic=52 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Reviewed `git diff origin/main...HEAD` (170 files: `publishingDialogs.tsx`, `dirtyFormContext.tsx`, Publishing panels/sections, unit tests, Playwright specs, and review doc).

- `[NON-BLOCKING]` [dirtyFormContext.tsx](WebUI/src/main/ts/publishing/dirtyFormContext.tsx#L50-L59): `confirmIfDirty` depends on the full `dialogs` object returned by `usePublishingDialogs(...)`, which is a new object literal every render. Depending on `dialogs.confirm` (already `useCallback`-memoized) instead of `dialogs` avoids unnecessary recreation of `confirmIfDirty`.

No `[BLOCK]` findings — **no actionable regressions**.
