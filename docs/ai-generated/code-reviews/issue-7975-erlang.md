# Code review — issue #7975 (PSUser.clone field-copy fix)

Static gate: `mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only` (run pre-push from the branch; 2 files analyzed).
LLM gate: `codex review --base origin/main` (read-only, repo AGENTS.md as policy).

## Erlang (static, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 2 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Codex (LLM reviewer)

The explicit copy preserves PSUser fields and independent role-list semantics while avoiding the superclass clone failure. The added tests cover field copying, role-list isolation, and null roles; no actionable regressions were identified.
