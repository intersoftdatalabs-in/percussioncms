# Issue #9565 — WebAuthn assertion userHandle cross-check — pre-push local code review

## Erlang static gate (mkd-code-review --machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 3 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

### LLM review (agy / gemini-helium-low)

Codex review unavailable (usage limit); agy fallback in read-only plan mode used per night-gates §6a.

**No actionable regressions.**

Reviewed `git diff origin/main...HEAD` (3 files, +201 / -5):
- [PSPasskeyService.java](system/services/src/com/percussion/services/auth/mfa/impl/PSPasskeyService.java#L346-L401): `verifyUserHandleCrossCheck` runs after credential lookup and before signature verification / sign-count updates, uses `MessageDigest.isEqual` on the base64url-encoded authenticator handle vs. trimmed stored handle, preserves compatibility for absent/empty authenticator handles and blank stored handles, and fails closed with the generic `"Unrecognized passkey credential."` message without leaking handle bytes.
- [PSPasskeyServiceTest.java](system/src/test/java/com/percussion/services/auth/mfa/impl/PSPasskeyServiceTest.java#L588-L705): Behavioral coverage exercises matching/mismatched handles on both step-up and discoverable login paths (including generic error text, no handle leakage, and unchanged `signCount`), absent/empty authenticator handles, and blank stored handles.
- [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md#L154): Product documentation matches the implemented behavior.
