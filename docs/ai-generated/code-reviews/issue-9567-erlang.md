## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 21 analyzed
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:314` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:323` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit), so the agy fallback ran per night-gates step 6a. Sanitized output:

**Review verdict:** no actionable regressions.

Summary of what was checked in `git diff origin/main...HEAD` (23 files, `+642 / -25`):
- **Backend ordering & contract** (`SsoIdpConfigAdaptor.java`, `SsoIdpConfig.java`, `SsoOidcLoginService.java`, `PSSsoProviderSummary.java`, `PSSsoAuthServlet.java`): `DISPLAY_ORDER_COMPARATOR` sorts `displayOrder` ascending with `null` last and case-insensitive `id` tie-break across Admin list and both login-page listings. `displayOrder` uses full-replace semantics on save for both OIDC and SAML, is omitted from `/providers` JSON when `null` (preserving pre-#9567 payloads), and keeps back-compat constructors on `PSSsoProviderSummary`.
- **WebUI** (`SsoIdpSection.tsx`, `ssoIdpApi.ts`, `ssoProviders.ts`, `messages.ts`): validates optional 32-bit signed whole integers client-side, sends `undefined` when cleared, drops non-number wire values without coercion, and preserves server row order in `sanitizeSsoProviders`.
- **Tests & companions**: unit tests added in `SsoIdpSection.test.tsx`, `ssoIdpApi.test.ts`, `ssoProviders.test.ts`, `SsoIdpConfigAdaptorTest.java`, `SsoOidcLoginServiceTest.java`, `SsoIdpConfigsResourceTest.java`, `PSSsoAuthServletTest.java`; TMX parity count updated in `PSAdminSsoMessagesTmxParityTest.java` (169 → 172); Playwright coverage added in `admin-sso-idp.spec.js`; operator docs updated in `product-docs/8.2/admin/authentication-mfa.md`.
- **Security / path portability**: no file I/O, path, or security regressions introduced.
