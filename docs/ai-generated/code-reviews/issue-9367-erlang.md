# Erlang review: issue #9367 Visual Editor (AssemblyHost) Stage, Unstage, Takedown & Publishing history

## Static gate (mkd-code-review machine-only)

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 4 analyzed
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

- File: WebUI/src/main/ts/assembly/AssemblyHost.tsx:1052 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `AssemblyHost` cognitive=872 (max 20), cyclomatic=716 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

No actionable regressions were identified in the changes. The focused AssemblyHost publishing-action test suite passed all 24 tests.

Codex round 1 findings (2 in-diff P2) fixed in `5c4cd5ba0c`: shared cross-action pending/lock guard across Stage, Remove from staging, Take down, and Publish Now with Vitest cross-action coverage; live Preview only recheck after the linked-page lookup and confirm awaits in Stage, Remove from staging, and Take down with Vitest coverage. Codex re-review on HEAD `5c4cd5ba0c`: no actionable regressions.
