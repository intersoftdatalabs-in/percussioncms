## Summary

Machine analysis found **4** finding(s), **0** blocking bug(s). LLM skipped (machine_only_mode)

## Scope

- Base: origin/main
- Head: HEAD
- Files: 56 analyzed
- In-diff: 0 finding(s); preexisting: 4
- Persona: erlang 0.1.1
- Persona source: ~/.local/share/mkd/agents/erlang

## Recommendation

approve

## Gate

- Blocking bugs: 0
- May commit/push: yes

## Issues

### Issue 1 -- Severity: bug

- File: system/src/main/java/com/percussion/servlets/PSLoginServlet.java:711 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 711)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 2 -- Severity: bug

- File: system/src/main/java/com/percussion/servlets/PSLoginServlet.java:723 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 723)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 3 -- Severity: bug

- File: system/src/main/java/com/percussion/servlets/PSLoginServlet.java:735 (preexisting)
- Rule: `paths.hardcoded_sep`
- Tool: `paths.hardcoded_sep`
- Pattern-id: paths.hardcoded-sep
- Description: Possible non-portable path construction (line 735)
- Suggestion: Use Path/PathBuf, path.join, File.separator, or pathSeparator — not literal / or \ joins.
- Status: open

### Issue 4 -- Severity: suggestion

- File: projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSamlLoginService.java:319 (preexisting)
- Rule: `complexity.cognitive`
- Tool: `arborist-metrics`
- Description: Function `completeLogin` cognitive=20 (max 20), cyclomatic=24 (max 20)
- Suggestion: Extract helpers, reduce nesting, use guard clauses (see CODE_STANDARDS).
- Status: open

> Tip: To suppress false positives, add `// mkd-code-review[<rule_id>] <reason>` (e.g. `// mkd-code-review[paths.hardcoded_sep] web url join`) or `// codeql[<rule_id>] <reason>` on or above the line, or add an entry in `.mkd-code-review.toml`.

### LLM review (agy / gemini-helium-low)

Codex was unavailable (usage limit reached); fallback `agy --mode plan
--model gemini-helium-low` reviewed the diff with no actionable
regressions (0 BLOCK). Two [NON-BLOCKING] notes: a redundant
baseUrl branch in `resolveSloReturnTarget` (fixed post-review), and
discovery body buffering in `SsoSingleLogoutService.fetchDiscovery`
(bounded by the 10s request timeout + post-read length cap; recorded
as accepted).

**Review result: no actionable regressions** (0 `[BLOCK]` findings).

### `[NON-BLOCKING]`
- [PSSsoSamlAuthServlet.java](system/src/main/java/com/percussion/servlets/PSSsoSamlAuthServlet.java#L528-L534): In `resolveSloReturnTarget`, the `http://`/`https://` `RelayState` branch returns `ctxPath + "/login"` in both cases, making the `baseUrl` check redundant dead code.
- [SsoSingleLogoutService.java](projects/sitemanage/src/main/java/com/percussion/apibridge/SsoSingleLogoutService.java#L186-L190): `fetchDiscovery` checks `response.body().length() > MAX_DISCOVERY_BYTES` after buffering the full response body into a `String` rather than bounding the read stream.

### Checked & clean
- **Account linking & REST**: Self-service list/unlink only (`SsoAccountLinksResource`, `SsoAccountLinkAdaptor`, `TestSsoAccountLinkAdaptor` stub, `sitemanage-beans.xml` registration); linking requires an authenticated session or verified email (`email_verified=true`); constant-time subject comparison and strict read on mutation in `SsoAccountLinkService`.
- **SSO-only / break-glass**: Server-side enforcement after credential verification in `PSLoginServlet` and `PSAuthServlet`, fail-soft to hybrid on policy/config errors.
- **Single Logout**: XXE-hardened bounded inflate in `PSSsoSamlAuthServlet.parseSamlLogoutRequest`; issuer-origin checks and XML escaping in `SsoSingleLogoutService`; local-session-only termination on IdP-initiated SLO.
- **UI, docs & tests**: `LoginPage`, `SsoLinkedAccountsSection`, `CmsUi.tmx`, `product-docs/8.2/admin/authentication-mfa.md`, unit tests, and Playwright E2E spec are all present and consistent.
