# Pre-push code review — issue #9727 (fence SSO/MFA session finalization)

## Static gate (mkd-code-review analyze --machine-only)

## Summary

Machine analysis found **3** finding(s) (3 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- In-diff: 0 finding(s); preexisting: 3
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (3)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `paths.hardcoded_sep` on `system/src/main/java/com/percussion/servlets/PSLoginServlet.java:754` -- *Justification*: : adjudicated intentional (issue #9090, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/main/java/com/percussion/servlets/PSLoginServlet.java:768` -- *Justification*: : adjudicated intentional (issue #9090, same as (via in_source_mkd)
- `paths.hardcoded_sep` on `system/src/main/java/com/percussion/servlets/PSLoginServlet.java:782` -- *Justification*: : adjudicated intentional (issue #9090, same as (via in_source_mkd)

</details>

### LLM review (codex unavailable: usage limit -> agy / gemini-helium-low)

Codex review failed with usage-limited quota; fallback agy plan-mode review:

No actionable regressions found in `git diff origin/main...HEAD`.

Summary of what was checked:
- **Session generation fence (`PSSecurityFilter.java`, `PSSsoAuthServlet.java`, `PSSsoSamlAuthServlet.java`, `PSLoginServlet.java`, `PSAuthServlet.java`)**: Captures `SESSION_VERSION` before revocation checks, propagates it via `ATTR_EXPECTED_SESSION_VERSION` / `PendingMfaContext.expectedSessionVersion()`, and fails closed on mismatch in both `finalizeMfaSession` and `finalizeAuthenticatedSession`. Moving session creation/rotation in `PSSecurityFilter.finalizeAuthenticatedSession` after the expected-version and trusted-device checks avoids mutating session state on rejected logins.
- **Tests**: Unit and concurrency-interleaving tests cover `PSAuthServletTest`, `PSSecurityBoundaryTest`, `PSSsoAuthServletTest`, and `PSSsoSamlAuthServletTest`.
- **Product docs & AGENTS.md gates**: [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md#L133) is updated in the same commit; no path/file I/O or agent-rule changes are present.
