## Summary

Machine analysis found **3** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
- In-diff: 3 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: modules/perc-i18n/src/main/java/com/percussion/i18n/PSLocaleCodeMigrator.java:482 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeDuplicateLocales` cognitive=24 (max 20), cyclomatic=13 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: modules/perc-i18n/src/main/java/com/percussion/i18n/PSLocaleCodeMigrator.java:565 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeLocaleRow` cognitive=34 (max 20), cyclomatic=26 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 3 -- Severity: suggestion

- File: modules/perc-i18n/src/main/java/com/percussion/i18n/PSLocaleCodeMigrator.java:838 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `rekeyLocaleFormat` cognitive=33 (max 20), cyclomatic=18 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable regressions were identified in the changes. The 18 existing migration and content-usability tests also passed when executed locally.

_Review history: static gate clean throughout; Codex LLM review iterated over five rounds (P1 MySQL-1093 + seed-selection, P2 usability-carry/PG-types/merge-order/canonicalization/format-merge/collation/savepoints, all fixed with H2 regression tests); final round: no actionable regressions._
