# Erlang review — issue 9906 (startupProcessManager typed writable; audit-log residual #9932)

## Static gate (mkd-code-review --machine-only, final HEAD)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/ConfigurationCatalog.java:1239 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateListValue` cognitive=24 (max 20), cyclomatic=13 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review — round 4 (final)

No actionable regressions were identified. All 30 focused backend tests passed; packaging reported Javadoc errors in unchanged files. UI tests were not run.

## Codex rounds 1-3 (fixed)

- Round 1: retired audit-log settings presented as editable (no runtime consumer) → audit promotion reverted to read-only, residual #9932 filed; DISABLED had no consumer → wired into PSRxFixStartupProcess (DISABLED wins) with behavioral test; FQCN list tokens silently unmatched → restricted to simple class names.
- Round 2: spaced list tokens persisted unnormalized → persist trimmed/comma-joined and trim in consumer parser; missing promoted keys retained with default-effective semantics → retention dropped (absent means disabled/empty to consumers).
- Round 3: runtime-generated empty RXFIX segments (removeStartupProcess blanks executed names) broke export/import → validator skips blank segments for startup lists, round-trip tested.
- Round 4: no actionable regressions.

## Suppressions adjudicated

- None in the final diff. Earlier rounds carried two `paths.hardcoded_sep` suppressions
  (shipped audit-log default literal; Windows-shaped traversal test payload), both removed
  together with the audit-log promotion reversion and the test rewrite — the final static
  run reports no paths findings.
