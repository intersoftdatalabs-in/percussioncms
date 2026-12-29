## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 6 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1191 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1165 (max 20), cyclomatic=1103 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex primary was unavailable (usage limit), so the agy fallback ran in
read-only plan mode against `origin/main...HEAD`:

No actionable regressions.

One minor observation:

- **[NON-BLOCKING]** `WebUI/src/main/ts/assembly/AssemblyHost.tsx:6921-6931` — When `baselineValue` is `undefined` and `entry.oldKnown` is `false` (a non-owner snippet row with no baseline snapshot), `revertReviewField` falls back to `overlayFieldsRef.current.find((field) => field.name === entry.name)?.value` (the page owner's stored value). If a snippet shares a field name with the page owner in that rare race, reverting could write the page owner's stored value into the snippet. (This behavior is intentional/documented in `assemblyReviewDrawer.ts`.)
