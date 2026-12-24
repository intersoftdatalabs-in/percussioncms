## Summary

Machine analysis found **2** finding(s) (2 suppressed), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 27 analyzed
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

- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:258` -- *Justification*: : adjudicated false positive (#8978) — fake (via in_source_mkd)
- `secrets.heuristic` on `projects/sitemanage/src/test/java/com/percussion/apibridge/SsoIdpConfigAdaptorTest.java:267` -- *Justification*: : adjudicated false positive (#8978) — expected (via in_source_mkd)

</details>

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit); agy fallback reviewed commit 3409cc76b0 (final amend faa212ac8b is a mechanical extraction + spec catch-logging on top). Sanitized output:

**no actionable regressions**

I reviewed the diff against `origin/main` (`3409cc76b0`, 28 files). No `[BLOCK]` defects were found across:

- **OIDC / PKCE security & protocol handling** (`SsoOidcLoginService.java`, `PSSsoAuthServlet.java`): Single-use `state`, `nonce`, and PKCE (`S256`) verifier with TTL and constant-time comparisons; `HttpClient.Redirect.NEVER` with same-origin HTTPS endpoint validation (loopback HTTP allowed for dev/QA); Nimbus JOSE+JWT verification allowing only RSA/EC (`none` rejected); `iss`, `aud`/`azp`, `exp`, `nbf`, and `nonce` checks; fixed user-safe error messages that do not reflect IdP/token details.
- **Session & role mapping** (`PSSsoAuthServlet.java`, `PsSsoRoleDirectory.java`): Post-login redirects go through `PSLoginServlet.resolveSafePostLoginRedirect`; MFA step-up policy and audit logging are invoked; `PsSsoRoleDirectory` uses exact case-insensitive `getRoleMembers` matching (avoiding SQL `LIKE` substring privilege escalation) and restores request context in `finally`.
- **UI & change-class completeness** (`LoginPage.tsx`, `web.xml`, `CmsUi.tmx`, `product-docs/8.2/admin/authentication-mfa.md`): Provider IDs are sanitized and URL-encoded, fetch fails soft keeping local login usable, servlet mapping is under anonymous `/auth/sso/*`, and unit tests, Playwright E2E spec, i18n, and product docs are included.

### Completion-seat update (spawn #7, spec-only)

Product code is unchanged from `dfd5d4ed4c`; this seat only redesigned
Playwright test 1 in `login-sso-oidc.spec.js` (capture the login-start
302 `Location` via `page.on("response")` instead of `page.route`
interception of the cross-origin authorize navigation, which never
fires behind the sandbox proxy) and added the live-proof screenshot
capture. The machine-only gate above was re-run for this diff:
approve, 0 blocking, 0 in-diff findings (27 files analyzed). The agy
LLM review above (`no actionable regressions`) covered the product
code, which is byte-identical in this seat; the spec-only change was
gated by the machine pass plus a green live Playwright run
(2 passed, 0 server.log ERROR/FATAL).
