## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 14 analyzed
- In-diff: 0 finding(s); preexisting: 2
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

_No active issues._

### Suppressed Findings (2)

<details>
<summary>Click to view suppressed findings (not blocking gate)</summary>

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:309` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:318` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit); agy plan-mode fallback per night-gates. Round 1: no [BLOCK] findings; two [NON-BLOCKING] nits (intOrNull truncation, raw acr echo in error message) fixed in the follow-up commit and re-verified (125 targeted tests green, Erlang round 2 approve).

Reviewed `git diff origin/main...HEAD` (commit `7ac6296b2d`, `#9318`) across backend REST/sitemanage, WebUI, i18n, tests, and `product-docs/8.2/admin/authentication-mfa.md`.

No `[BLOCK]` findings; the change properly validates and persists `prompt`, `acrValues`, `maxAge`, and `requiredAcrValues`, omits them from the authorization URL when unconfigured, fails closed on missing/mismatched `acr` and missing/stale `auth_time` with no session or JIT provisioning, and includes unit, i18n parity, Playwright, and product-doc coverage.

- `[NON-BLOCKING]` [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L2043-L2052): `intOrNull` checks `value.isNumber()` and calls `value.intValue()`, which would truncate fractional or out-of-range numbers from a manually edited registry file (save-time `cleanMaxAge` already enforces `0..604800`). Checking `value.canConvertToInt()` would be stricter.
- `[NON-BLOCKING]` [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java#L1658-L1661): `cleanAcrValues` includes the raw `entry` in the `IllegalArgumentException` message even when it fails the control-character check; omitting or sanitizing it avoids echoing control characters in error responses.
