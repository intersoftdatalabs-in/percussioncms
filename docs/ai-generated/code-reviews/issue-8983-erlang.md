# Pre-push local code review — issue #8983

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 16 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-helium-low; codex unavailable — quota exhausted Dec 24, resets Dec 27 2026)

**no actionable regressions**

No `[BLOCK]` findings in `git diff origin/main...HEAD` (17 files changed across `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs`, `projects/sitemanage`, and `rest`).

### Findings

- `[NON-BLOCKING]` [authMfaApi.ts](WebUI/src/main/ts/api/auth/authMfaApi.ts#L230-L249) — `asInstantString` drops the `nano` field when normalizing `[epochSeconds, nano]` arrays and `{ epochSecond, nano }` bean objects, truncating sub-second precision. Acceptable for UI display, and `PasskeySummary` now serializes ISO-8601 strings directly on the wire.
- `[NON-BLOCKING]` [authMfaApi.ts](WebUI/src/main/ts/api/auth/authMfaApi.ts#L227) — the `value > 1e11` heuristic treats negative timestamps (pre-1970) as seconds even if passed as milliseconds; not reachable for WebAuthn passkey timestamps.

### Summary
- **REST/DTO contract**: `PasskeySummary` ([PasskeySummary.java](rest/src/main/java/com/percussion/rest/auth/PasskeySummary.java)), `AuthMfaAdaptor` ([AuthMfaAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AuthMfaAdaptor.java)), and test stubs/tests are aligned on ISO-8601 UTC strings, with JSON serialization pinned in [PasskeySummaryJsonTest.java](rest/src/test/java/com/percussion/rest/auth/PasskeySummaryJsonTest.java).
- **UI & tests**: [PasskeysSection.tsx](WebUI/src/main/ts/profile/PasskeysSection.tsx) handles timestamp formatting with ` · ` separator, synced/not-synced badges, inline delete confirmation, blank-label guard, rename failure draft preservation, and the unsupported notice; covered by [PasskeysSection.test.tsx](WebUI/src/test/ts/profile/PasskeysSection.test.tsx), [authMfaApi.test.ts](WebUI/src/test/ts/api/auth/authMfaApi.test.ts), and [auth-mfa-passkey.spec.js](modules/perc-qa-automation/frontend/tests/auth-mfa-passkey.spec.js).
- **i18n & product docs**: 5 new message keys in [messages.ts](WebUI/src/main/ts/profile/messages.ts) and [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx) with parity count updated (`155 → 160`) in [PSArchitectureProfileMessagesTmxParityTest.java](modules/perc-i18n/src/test/java/com/percussion/i18n/PSArchitectureProfileMessagesTmxParityTest.java), plus companion docs in [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md) and [users-roles.md](product-docs/8.2/admin/users-roles.md).
- **Untracked file** (outside diff at review time): `docs/ai-generated/proofs/issue-8983-passkey-row.png`.

## Review history

- Erlang static gate: clean on final rebased diff (0 findings), re-run 2026-12-24 after rebase onto origin/main 5d725c0944 (includes #8984 login passkey flow).
- codex review: unavailable (usage limit reached, resets Dec 27 2026); agy fallback used per work contract.
- agy round 1 (prior seat): [BLOCK] missing separator between Created and Last used segments when lastUsedAt is null — fixed (7bd53ecd65) and pinned in Vitest.
- agy round 2 (prior seat) + this seat: no actionable regressions; 2 NON-BLOCKING notes on asInstantString sub-second/negative heuristics (accepted; wire is now ISO strings via rest DTO).
