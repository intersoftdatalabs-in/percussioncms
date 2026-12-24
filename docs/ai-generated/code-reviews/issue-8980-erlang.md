# Erlang review — issue #8980

## Static review (mkd-code-review --machine-only)

## Summary

Machine analysis found **2** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 23 analyzed
- In-diff: 2 finding(s); preexisting: 0
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java:298 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `completeLogin` cognitive=19 (max 20), cyclomatic=23 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

### Issue 2 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java:613 (in-diff)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `validateAlgorithmsAndReferences` cognitive=28 (max 20), cyclomatic=17 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### Codex review

Codex review unavailable (usage limit exceeded for the Codex account; exit 1). Fell back to agy (`gemini-helium-low`) in read-only plan mode.

### LLM review (agy / gemini-helium-low)

No `[BLOCK]` issues found.

- **[NON-BLOCKING]** [PSSsoSamlAuthServlet.java](system/src/main/java/com/percussion/servlets/PSSsoSamlAuthServlet.java#L365-L384): `handleAcs` removes the pending login via `takePendingLogin(relayState)` before verifying the correlation cookie and `providerId`. Because `RelayState` is a 32-byte random token this isn't practically guessable, but checking the cookie/provider before consuming the entry would avoid burning a legitimate user's pending state if a token were ever leaked.
- **[NON-BLOCKING]** [PSSsoSamlAuthServlet.java](system/src/main/java/com/percussion/servlets/PSSsoSamlAuthServlet.java#L492-L497): When `pendingLogins` reaches `MAX_PENDING_LOGINS`, eviction removes the first entry returned by `ConcurrentHashMap.keySet().iterator()`, which is arbitrary rather than oldest-first.

All other checked areas—exact HQL role lookup in [PSBackEndRoleMgr.java](system/services/src/com/percussion/services/security/impl/PSBackEndRoleMgr.java#L172-L189), scoped CSRFGuard exemptions in all three `Owasp.CsrfGuard.properties` files, XXE/XMLDSig/replay/assertion checks in [SsoSamlLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java), test coverage, and `product-docs/8.2/admin/authentication-mfa.md`—have no actionable regressions.
