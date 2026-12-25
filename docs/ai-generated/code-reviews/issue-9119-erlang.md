## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 9 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:652 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateEnum` cognitive=27 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex primary unavailable (usage limit until 2026-12-27); agy fallback run 1 found one [BLOCK] (contentSecurityPolicy default retained Properties.load-escaped `data\:` colons, falsely reporting modified-from-default on stock installs), fixed in commit 205871c53a with a regression pin. Run 1 output (sanitized):

- **[BLOCK]** `ConfigurationCatalog.java` — `contentSecurityPolicy` defaultValue literal contained backslash-escaped colons (`data\\:`); `Properties.load()` unescapes them, so the catalog default would never match the loaded value. Unescape the colons in the Java literal. **[Fixed in 205871c53a]**
- **[NON-BLOCKING]** `i18n_translate.json` cache diff (+1,032 lines) — intended; shared translation cache is tracked upstream (same pattern as #9013).
- Otherwise well-scoped: catalog keys/visibility/restart semantics, tri-state break-glass validation, ratelimit non-secret marker, tests, Playwright, product-docs, commented break-glass property.

Run 2 (post-fix): **no actionable regressions**.
