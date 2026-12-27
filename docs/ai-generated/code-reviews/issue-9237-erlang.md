# Erlang review — issue #9237 (outbound security & publishing read-only discovery)

## Pre-push local code review

## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 7 analyzed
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

- File: projects/sitemanage/src/test/java/com/percussion/apibridge/ReadOnlyConfigDomainsTest.java:54 (in-diff)
- Rule: `secrets.heuristic`
- Tool: `secrets.heuristic`
- Description: Possible secret or credential material (line 54)
- Suggestion: Remove secrets from source; use env, vault, or mkd-secrets.
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Rounds 1–4 raised [P2] sanitizer bypasses (percent-encoded names, glob/query chars in credential values, underscore/digit-led names, bracketed names, nested query values); each was fixed with regression tests. Final round:

No actionable defects were identified in the diff. All 42 ConfigurationCatalogSection tests passed; backend verification was blocked by missing SSO dependency symbols in unchanged code.
