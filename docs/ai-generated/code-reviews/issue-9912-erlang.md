# Pre-push local code review — issue #9912

## Static gate (`mkd-code-review analyze --pack percussion --format markdown --gate advisory --git-base origin/main --machine-only`)

Final tip `33187f4bf7` (10 files):

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 10 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review

- `codex review --base origin/main`: unavailable — usage limit hit (recorded per contract; fell back to `agy --mode plan --model gemini-helium-low`).

### LLM review (agy / gemini-helium-low)

no actionable regressions

Reviewed the diff against `origin/main` (`git diff origin/main...HEAD`) across the 10 changed files (REST adaptor/resource and tests, sitemanage `SsoAccountLinkAdaptor` and tests, `SsoLinkedAccountsSection.tsx` and its unit test, the Playwright spec, `product-docs/8.2/admin/authentication-mfa.md`, and the Erlang review note). Step-up MFA enforcement on self-service SSO account unlink is properly guarded before mutation, mapped to HTTP `428` (`STEP_UP_REQUIRED`), handled inline in the profile UI with lazy passkey availability detection, covered by behavioral tests, and documented in `product-docs/8.2/admin/authentication-mfa.md`.
