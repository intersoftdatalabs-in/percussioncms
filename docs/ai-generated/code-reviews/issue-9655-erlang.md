# Issue #9655 — Erlang pre-push code review

Base: `origin/main` · Branch: `fix/issue-9655-config-catalog-bulk-reset`

## Static gate (`mkd-code-review analyze --machine-only`)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 22 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java:1577 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `resetEntries` cognitive=22 (max 20), cyclomatic=14 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalogAdaptor.java:1703 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `applyBulkCacheStoragePairRule` cognitive=23 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable regressions were identified in the changes against the specified merge base. The focused Configuration Catalog component and API suites passed all 145 tests; full Maven and live-CMS verification were not run.

### Review rounds

- Static gate: 0 blocking bugs, 2 cognitive-complexity suggestions (non-blocking, recorded above).
- Codex round 1: 2 × P2 fixed (bulk Apply ignored shared write-busy state; open detail/editor retained stale values after apply).
- Codex round 2: 2 × P2 fixed (import apply not included in shared write exclusion; detail opened after preview could stay stale while apply was pending — now inspection disabled during apply, pending detail load blocks apply, and the currently inspected affected key is refreshed under the inspection-generation guard).
- Codex round 3: no actionable regressions.
