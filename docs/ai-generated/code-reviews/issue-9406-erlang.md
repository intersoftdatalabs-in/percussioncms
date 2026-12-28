## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1178 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1131 (max 20), cyclomatic=1075 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

codex review unavailable (usage limit quota); fallback agy --mode plan --model gemini-helium-low:

No actionable regressions found in `git diff origin/main...HEAD` (12 files: `AssemblyHost.module.css`, `AssemblyHost.tsx`, `PageStyleOverridesPanel.tsx`, `pageLayoutOverrides.ts`, `pageStyleCanvasTargets.ts`, unit/integration/Playwright tests, proof screenshot, and `product-docs/8.2/admin/active-assembly.md`).

Summary of checks:
- **Fail-closed target validation** ([pageStyleCanvasTargets.ts](WebUI/src/main/ts/assembly/pageStyleCanvasTargets.ts)): blank/non-string IDs, unknown regions/widgets, and `slot`/`field` targets return `null`; `canvas/select` ignores invalid targets and `canvas/hover` clears them.
- **State hygiene** ([PageStyleOverridesPanel.tsx](WebUI/src/main/ts/assembly/PageStyleOverridesPanel.tsx), [AssemblyHost.tsx](WebUI/src/main/ts/assembly/AssemblyHost.tsx)): `stylePreviewRegions` is memoized so the staleness effect only reruns when `pageRegions` changes, and stale selections/hovers are cleared when `!available` or a target disappears.
- **Empty widget IDs** ([pageLayoutOverrides.ts](WebUI/src/main/ts/assembly/pageLayoutOverrides.ts)): widgets without an ID keep `""` and are left unselectable rather than fabricating IDs.
- **Product docs & tests**: `product-docs/8.2/admin/active-assembly.md` is updated alongside unit, integration, and Playwright test coverage.
