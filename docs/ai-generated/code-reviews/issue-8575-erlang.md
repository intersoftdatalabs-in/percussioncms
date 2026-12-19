# Erlang review — issue #8575 (WebUI template complexity extraction)

Static gate run from branch head `fix/issue-8575-template-detail-complexity` with
`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`
(CLI 0.4.0, persona erlang 0.1.1), sanitized via `scripts/sanitize-erlang-review.py`.
The change preserves behavior while lowering `templateSavePayload` and
`discardTemplateDrafts` below the cognitive/cyclomatic thresholds; 0 in-diff findings.

Independent LLM review: `agy --model gemini-pro-orchestrator-neon` was unavailable
(quota `RESOURCE_EXHAUSTED` 429), so the `codex review` fallback ran and reported
no actionable regressions.

## Pre-push local code review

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

### Codex review

The extracted payload-building and draft-reset helpers preserve the previous behavior. No actionable regressions were identified, and all nine tests in the new test file passed.
