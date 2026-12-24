# Pre-push local code review — issue #8983

## Erlang static gate (mkd-code-review, machine-only)

## Summary

Machine analysis found **0** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 15 analyzed
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No issues._

## LLM review (agy / gemini-helium-low; codex unavailable — quota exhausted Dec 24)

**no actionable regressions**

### Summary
All 16 changed files across `WebUI`, `modules/perc-i18n`, `modules/perc-qa-automation`, `product-docs`, `projects/sitemanage`, and `rest` are consistent, localized (TMX parity count updated `155 -> 160`), documented in `product-docs/8.2/admin/`, and covered by unit and Playwright tests.

- [NON-BLOCKING] `WebUI/src/main/ts/api/auth/authMfaApi.ts:230-249` — `asInstantString` drops the `nano` field when normalizing `[epochSeconds, nano]` arrays and `{ epochSecond, nano }` bean objects, truncating sub-second precision. Acceptable for UI display, and `PasskeySummary` now serializes ISO-8601 strings directly on the wire.
- [NON-BLOCKING] `WebUI/src/main/ts/api/auth/authMfaApi.ts:227` — the `value > 1e11` heuristic treats negative timestamps (pre-1970) as seconds even if passed as milliseconds; not reachable for WebAuthn passkey timestamps.

No `[BLOCK]` findings.

## Review history

- Erlang static gate: clean on final diff (0 findings).
- agy round 1: [BLOCK] missing separator between Created and Last used segments when lastUsedAt is null — fixed (7bd53ecd65) and pinned in Vitest.
- agy round 2: no actionable regressions; 2 NON-BLOCKING notes on asInstantString sub-second/negative heuristics (accepted; wire is now ISO strings via rest DTO).
- codex review: unavailable (usage limit reached, resets Dec 27 2026); agy fallback used per work contract.
