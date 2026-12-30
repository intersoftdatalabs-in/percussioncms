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

### Issue 1 -- Severity: bug

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1241 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=1195 (max 20), cyclomatic=1135 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable regressions were identified in the changes. All 117 tests across the three affected Vitest suites passed; live-CMS Playwright verification was not run.

## Independent LLM review history

- Codex round 1: [P2] stale focused-widget region won over the currently focused region — fixed by clearing cross-region widget focus in the region focus-capture, with a behavioral Vitest (verified failing pre-fix).
- Codex round 2: [P2] clipboard snapshot omitted empty properties/CSS/description, letting post-copy source edits leak through server duplicateOfId cloning, and [P2] remembered widget index survived focus leaving the row — fixed by explicit empty-configuration snapshots and row blur-clearing, with behavioral Vitests (verified failing pre-fix: exactly those 2 tests).
- Codex round 3 (final): no actionable regressions.
