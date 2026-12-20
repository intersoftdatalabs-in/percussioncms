## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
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

- File: scripts/night-backlog-refill.py:420 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `commit_and_open_spec_pr` cognitive=21 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed `git diff origin/main...HEAD` ([night-backlog-refill.py](scripts/night-backlog-refill.py), [test_night_backlog_refill.py](scripts/test_night_backlog_refill.py), [issue-8642-erlang.md](docs/ai-generated/code-reviews/issue-8642-erlang.md)):
- Extracted helpers in `scripts/night-backlog-refill.py` preserve `run_refill` behavior, payload schemas, exit codes, runner-injection precedence, quota-marker offset handling, and cooldown-stamping rules.
- File I/O and path handling remain portable (`pathlib.Path`, explicit `encoding="utf-8"`).
- Added unit tests cover `_classify_open_issues`, `_actionable_counts`, `_dry_run_payload`, `_resolve_runners` (including the real subprocess `127` path), and `_run_agy_with_quota`.
