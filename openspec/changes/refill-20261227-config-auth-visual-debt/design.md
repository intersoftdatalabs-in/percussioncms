# Design — `refill-20261227-config-auth-visual-debt`

## Cross-Cutting Constraints
- **Platform portability:** All file I/O and path construction in `ReadOnlyConfigDomains.java`, test fixtures, and scripts must use `java.nio.file.Path` / portable separators.
- **Security defaults:**
  - Every new XML parser (`ReadOnlyConfigDomains`, SAML `<EncryptedAssertion>`) must keep XXE/DTD protections enabled.
  - Every read-only config domain (`#9270`, `#9271`) must enforce `readOnly=true` (HTTP 405 on writes), `ADMIN`-only visibility, and secret masking for passwords/tokens/passphrases/keys.
  - OIDC discovery refresh (`#9273`) and `/userinfo` fallback (`#9274`) must reuse `SsoLiveIdpProbe`'s SSRF-safe HTTP client/allowlist, enforce bounded timeouts/body sizes, and never log bearer tokens.
  - CSV export (`#9269`) must neutralize formula-injection prefixes (`=`, `+`, `-`, `@`) and remain Admin-only with redacted values.
- **i18n parity:** Any slice adding/externalizing UI strings (`#9268`, `#9269`, `#9272`, `#9273`, `#9276`, `#9278`) must update `CmsUi.tmx` across all 21 ship-matrix locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`) and bump parity test pins in lockstep.
- **Product documentation:** All operator/user-facing slices include updates to `product-docs/8.2/admin/configuration-catalog.md`, `product-docs/8.2/admin/authentication-mfa.md`, or `product-docs/8.2/admin/active-assembly.md`.
- **No silent test deletions:** All `@Disabled` adjudication slices (`#9279`–`#9283`) must restore hermetically (preferred), migrate to mocks/stubs, or retain with an explicit documented rationale.

## Sequencing & Independence
- All 16 issues are **unblocked** and **unassigned** on milestone `8.2` (`p2`, `backlog-refill`).
- `#9276` intentionally omits SCIM bearer token expiry checking so it does not block on open PR `#9264` (`#9239`).
- `#9270` and `#9271` target distinct config file sets from open PRs `#9263` (`#9236`) and `#9267` (`#9237`); coordinate merge conflicts only if both touch `ReadOnlyConfigDomains.java` registration lines.
- `#9272`, `#9273`, `#9274` touch SSO files — `#9274` is backend-only (`SsoOidcLoginService.java`), while `#9272` and `#9273` touch distinct sections of `SsoIdpSection.tsx`.
- `#9279`–`#9283` touch disjoint test file sets across `system`, `projects/sitemanage`, and `modules/CMLight-Main-cactus-tests` and can execute in parallel with zero overlap.

## Verification Strategy
- **Backend Java:** `mvn package -Dtest=<targeted>` inside each changed module (`rest`, `projects/sitemanage`, `system`, `modules/CMLight-Main-cactus-tests`, `modules/perc-i18n`) on JDK 25.
- **Frontend WebUI:** `npm test -- <pattern>` inside `WebUI/`.
- **E2E QA:** Targeted Playwright specs under `modules/perc-qa-automation/frontend/tests/` for UI-facing slices (`#9268`, `#9269`, `#9277`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
