## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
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

- File: WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx:88 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `PageTemplateLayoutPanel` cognitive=42 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

_Codex review unavailable (`codex` hit its usage limit); agy plan-mode fallback per night-gates. Sanitized._

**no actionable regressions**

Reviewed `git diff origin/main...HEAD` (16 files, commit `3b701f0d1c`):

- [pageTemplateUsageApi.ts](WebUI/src/main/ts/api/design/pageTemplateUsageApi.ts): normalizes `PagedItemList`/unwrapped/bare-array payloads safely, clamps `startIndex`/`maxResults` to `>= 1`, validates blank `templateId`, and encodes it with `encodeURIComponent`.
- [PageTemplateUsagePanel.tsx](WebUI/src/main/ts/design/PageTemplateUsagePanel.tsx): guards against stale async responses with `requestIdRef`, handles loading/error/empty/pagination states, supports Escape close via `useDialogEscape`, and sets `rel="noopener"` on Active Assembly links.
- [PageTemplateDeleteDialog.tsx](WebUI/src/main/ts/design/PageTemplateDeleteDialog.tsx): degrades gracefully when the usage lookup fails without blocking deletion.
- [PageTemplateLayoutPanel.tsx](WebUI/src/main/ts/design/PageTemplateLayoutPanel.tsx): cancels in-flight affected-pages preview requests on close/retarget via effect cleanup.
- Companion tests, i18n TMX entries + test, Playwright spec, and [design-templates.md](product-docs/8.2/admin/design-templates.md) are all present and consistent.
