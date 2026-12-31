## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 26 analyzed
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

> Codex was unavailable (usage limit), so the agy fallback ran per the night-gates contract.

no actionable regressions

Reviewed `git diff origin/main...HEAD` (commit `040472f842`, issue `#9659`) across backend, REST, WebUI, i18n, tests, and product docs:

- **JWKS & PEM publication**: [SsoSpJwksPublisher.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSpJwksPublisher.java) publishes primary + staged secondary public keys (DER-deduplicated, fails closed on malformed secondary); [SsoOidcLoginService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoOidcLoginService.java) and [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java) expose the same document and role-selected PEM download without leaking private keys.
- **REST contract**: [ISsoIdpConfigAdaptor.java](rest/src/main/java/com/percussion/rest/sso/ISsoIdpConfigAdaptor.java) adds a backward-compatible default method; [SsoIdpConfigsResource.java](rest/src/main/java/com/percussion/rest/sso/SsoIdpConfigsResource.java) validates `?role=` (`primary`/`secondary`, else 400).
- **Persistence & validation**: [SsoIdpConfigAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoIdpConfigAdaptor.java) enforces all-or-nothing secondary cert/key pairing, preserves stored values on blank edits, and honors `clearSecondarySigningKeypair` for OIDC while keeping encryption pairs SAML-only.
- **AuthReadiness**: [AuthReadinessAdaptor.java](projects/sitemanage/src/main/java/com/percussion/apibridge/AuthReadinessAdaptor.java) and [PSAuthReadinessService.java](system/services/src/com/percussion/services/auth/readiness/impl/PSAuthReadinessService.java) add `SSO_OIDC_SP_CERTIFICATE` checking primary/secondary signing certs only (expired → `FAIL`, ≤30 days or unparseable → `WARN`), leaving `SSO_SAML_SP_CERTIFICATE` untouched.
- **WebUI, i18n, docs & tests**: [SsoIdpSection.tsx](WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx), [AuthReadinessPanel.tsx](WebUI/src/main/ts/admin/tools/AuthReadinessPanel.tsx), [paths.ts](WebUI/src/main/ts/api/paths.ts), [ssoIdpApi.ts](WebUI/src/main/ts/api/sso/ssoIdpApi.ts), [CmsUi.tmx](modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx), and [authentication-mfa.md](product-docs/8.2/admin/authentication-mfa.md) match the server contract with corresponding unit and Playwright coverage.
