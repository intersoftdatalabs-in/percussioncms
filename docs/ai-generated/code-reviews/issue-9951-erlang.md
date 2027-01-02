# Erlang pre-push code review — issue #9951

- Base: `origin/main` (tip `ee421eab49`)
- Branch: `fix/issue-9951-single-session-sso-revoke`
- Reviewed head: `35a84fcec8` plus proof-screenshot follow-up `2ef0810b6e`

## Static gate (`mkd-code-review --machine-only`)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 39 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## Independent LLM review

`codex review` unavailable — OpenAI usage limit (quota) hit; fell back to `agy --mode plan --model gemini-helium-low` in read-only mode.

### LLM review (agy / gemini-helium-low)

No actionable regressions found in `git diff origin/main...HEAD`.

### Verification summary
- **System / Store / Registries**: `removeSessionRegistrationByHandle` validates hex handles via `normalizeRegistrationHandle`, scopes queries case-insensitively to `userName`, prunes expired rows first, caps results at 2 to distinguish `REMOVED` from `AMBIGUOUS`, and omits tombstones/`SESSION_VERSION` bumps so sibling sessions remain live.
- **REST & Adaptors**: `AuthMfaResource` / `AuthReadinessResource` map `NOT_FOUND` → 404, `AMBIGUOUS` → 409, invalid handle → 400, and step-up → 428. `AuthMfaAdaptor` and `AuthReadinessAdaptor` enforce step-up MFA, admin/self-target/system-service checks, and count-only audit logging (`SSO-2012`).
- **Companions & Change-Class Completeness**:
  - Spring test stubs updated in `TestAuthMfaAdaptor.java` and `TestAuthReadinessAdaptor.java`.
  - WebUI API helpers, `ActiveSsoSessionsSection.tsx`, `AuthReadinessPanel.tsx`, and `messages.ts` wired with inline confirmation and step-up retry.
  - `CmsUi.tmx` and i18n parity tests updated.
  - Unit/hermetic tests, Vitest tests, and Playwright E2E specs (`admin-auth-readiness.spec.js`, `profile-sso-sessions.spec.js`) added.
  - Product docs updated in [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md).
