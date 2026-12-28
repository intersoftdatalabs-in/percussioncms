# Issue #9290 — Pre-push local code review (Erlang static gate + LLM review)

## Static gate — mkd-code-review (machine-only, advisory)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 8 analyzed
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

- File: WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx:742 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `handleRegionKeyDown` cognitive=30 (max 20), cyclomatic=30 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

codex review was unavailable (quota limit), so the agy fallback ran per the night-gates contract.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `0992ee1bdd`, 8 files):
- [LayoutCanvas.tsx](WebUI/src/main/ts/design/LayoutCanvas.tsx), [PageTemplateLayoutEditor.tsx](WebUI/src/main/ts/design/PageTemplateLayoutEditor.tsx), and [pageTemplateLayoutModel.ts](WebUI/src/main/ts/design/pageTemplateLayoutModel.ts) consistently guard same-span and token-less 12-column resizes with `hasInlineWidth` / `hasFullInlineWidth`, strip legacy inline `width:` on numeric resizes, and enforce `width:100%` on **Full width (no span)** while preserving other declarations, classes, and attributes.
- Unit tests ([pageTemplateLayoutModel.test.ts](WebUI/src/test/ts/design/pageTemplateLayoutModel.test.ts), [LayoutCanvas.test.tsx](WebUI/src/test/ts/design/LayoutCanvas.test.tsx), [PageTemplateLayoutEditor.test.tsx](WebUI/src/test/ts/design/PageTemplateLayoutEditor.test.tsx)), Playwright E2E ([design-page-template-layout.spec.js](modules/perc-qa-automation/frontend/tests/design-page-template-layout.spec.js)), and product docs ([design-templates.md](product-docs/8.2/admin/design-templates.md)) are all updated and aligned.
