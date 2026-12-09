# Erlang review — issue #7959 (residual, test-only)

Date: 2026-12-09 | Branch: fix/issue-7959-unicode-escape-hardcoded-sep | Base: origin/main

## Static gate (mkd-code-review --machine-only, branch diff)

## Summary

Machine analysis found **5** finding(s) (5 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 1 analyzed
- In-diff: 5 finding(s); preexisting: 0
- Persona: erlang 0.1.1

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (5)

- `paths.hardcoded_sep` on
  `modules/perc-i18n/src/test/java/com/percussion/i18n/PSTmxJsCatalogTest.java`
  (5 rows, fallbackEscape unicode-escape assertions) — adjudicated
  intentional (issue #7959, same as #7955/#7958): backslashes build
  expected JSON unicode-escape strings (`"\" + "uXXXX"`), not OS paths.

## Verdict

Gate: PASS (approve). The 5 `paths.hardcoded_sep` rows are the exact
preexisting rows named in #7959; each now carries an inline
`// mkd-code-review[paths.hardcoded_sep]` suppression citing #7959 with
precedent #7955/#7958, per the suppression protocol (fix-first N/A —
verified false positive; inline comment + this ledger + PR-body record).
No behavioral/test-semantic change: assertions byte-identical.

### Codex review

The diff only adds suppression comments to existing JSON-escaping
assertions. The suppressions accurately identify string escapes rather
than filesystem paths, and no executable code or test behavior changes.

Codex verdict: no actionable regressions (no [P0]/[P1]).
