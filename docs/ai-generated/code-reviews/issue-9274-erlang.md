## Summary

Machine analysis found **1** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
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

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java:818 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `mergeUserInfoClaims` cognitive=30 (max 20), cyclomatic=20 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Independent LLM review via `codex review --base origin/main` (4 rounds, converged):

- Round 1 [P1] imported `email_verified=true` could verify a different retained ID-token email — fixed by binding the flag to the address it verifies, with matching/mismatching regression tests.
- Round 2 [P1] a UserInfo-filled address could inherit an unbound ID-token `email_verified=true` — fixed by merging email+verification as a bound pair in both directions; [P2] a header-invalid access token now degrades instead of aborting sign-in. Regression tests for both.
- Round 3 [P1] the binding now covers every email claim username resolution consumes (configured email claim and standard `email`), not only the email-storage claim; [P2] a missing configured username claim triggers the fallback even when a fallback name is present. Regression tests for both.
- Round 4 verdict:

No actionable regressions were identified in the changes. The UserInfo fallback preserves existing ID-token claims, validates subject consistency, and handles optional endpoint failures without unnecessarily rejecting sign-in.
