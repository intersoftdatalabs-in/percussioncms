# Design — `refill-20261226-config-auth-visual-tests`

## Architecture & Slice Design
Every slice is sized as a self-contained **FAT vertical slice** touching all required companion layers (REST/adaptor backend + React UI + unit/Vitest/Playwright tests + `product-docs/8.2/` where product-facing) with zero dependency on other open slices.

### 1. Configuration Catalog Operability (`#9029`: `#9189`–`#9190`)
- **`#9189` (Durable Pending-Restart State):** Replace the in-memory `ConcurrentHashMap.newKeySet()` at `ConfigurationCatalogAdaptor.java:156` with durable metadata (`key`, `changedBy`, `changedAt`, `bootId`/`nodeId`) that survives restarts/failover and auto-clears once a server boots after `changedAt`.
- **`#9190` (Persistent Audit History):** Back `ConfigurationCatalogAdaptor.java:228,997` (`logAudit`) with a durable secret-masked audit store exposed via Admin-only `GET /configcatalog/audit` (filterable by `key`, `actor`, `sourceFile`, date range, paginated) and rendered in a `SimpleCatalogTable` Audit History view inside `ConfigurationCatalogSection.tsx`.

### 2. Enterprise Authentication Completion (`#8977`: `#9191`–`#9195`)
- **`#9191` (SSO TMX Parity + Doc Fixes):** Close the 7-key gap between `WebUI/src/main/ts/admin/messages.ts` (69 keys) and `CmsUi.tmx` (62 keys) across all 21 ship-matrix locales with a permanent parity test, clarify `authentication-mfa.md:200-201` (Passkeys vs. TOTP tab availability), and document the SSO live connectivity test.
- **`#9192` (OIDC Back-Channel Logout & JWKS Diagnostics):** Add signed `logout_token` JWT handler (issuer, audience, `events`, `sid`/`sub`, `jti` replay guard, `SESSION_VERSION` bump) and expose cached JWKS `kid`s/timestamps/SSRF-safe refresh in `SsoIdpConfigsResource` + `SsoIdpSection.tsx`.
- **`#9193` (SAML Multi-Cert Rollover, Metadata Import/Refresh & SLO `LogoutResponse`):** Extend `SsoSamlLoginService.java:351,430-436` from single `idpCertificate` to `idpCertificates` list (backward-compatible), add XXE-hardened metadata XML import/SSRF-safe refresh, and handle incoming SP-initiated SLO `LogoutResponse` with signature & `InResponseTo` validation.
- **`#9194` (SCIM 2.0 Discovery & `ETag`/`If-Match`):** Add RFC 7644 `/scim/v2/ServiceProviderConfig`, `/scim/v2/ResourceTypes`, and `/scim/v2/Schemas` plus strong `ETag`/`meta.version` and `If-Match` → `412 Precondition Failed` enforcement on `ScimUsersResource`/`ScimGroupsResource`.
- **`#9195` (SCIM 2.0 Extended Filter Grammar):** Replace single-predicate `FILTER_RE` (`ScimProvisioningAdaptor.java:680-745`) with a bounded recursive-descent parser + AST evaluator supporting `and`/`or`/`not`, grouping, `eq`/`ne`/`co`/`sw`/`ew`/`pr`/`gt`/`ge`/`lt`/`le`, and `externalId` (bounded depth/clauses, `400 invalidFilter` on malformed input).

### 3. Visual Editor Parity (`#8960`: `#9196`–`#9197`)
- **`#9196` (Scheduled Transitions in `AssemblyHost`):** Reuse `EditorScheduledTransitionsPanel` (currently only at `EditorHost.tsx:421,9417`) inside `AssemblyHost.tsx` workflow/publish chrome with identical dirty-state and permission guards.
- **`#9197` (Inline Shared-Asset Binary/Image Upload in Visual Canvas):** Reuse `WebUI/src/main/ts/api/itemBinaryApi.ts` and existing `AssetsResource` binary endpoints inside `AssemblyHost.tsx` with shared-asset warning + detach link, checkout guard, and immediate canvas refresh.

### 4. Test Coverage, `@Disabled` Debt & i18n Hygiene (`#4530`: `#9198`–`#9203`)
- **`#9198`–`#9199`:** Add direct behavioral Vitest coverage for the 7 remaining untested non-trivial modules outside `publishing/` and all 18 untested active modules under `WebUI/src/main/ts/publishing/`.
- **`#9200`–`#9202`:** Adjudicate and restore 30 `@Disabled`/`@Ignore` test files (44 annotations) in `projects/sitemanage/` across 3 coherent domain batches: importer/HTML/theme (9 files, offline fixtures), page/path/asset (11 files), and delivery/proxy/pubserver (10 files).
- **`#9203`:** Externalize the last 5 hardcoded `placeholder="..."` format-example literals in `WebUI/src/main/ts/` across 21 locales and remove the unused `PUBLISH_PLACEHOLDER_SECTION` constant (`WebUI/src/main/ts/i18n/message.ts:567`).

## Verification & Safety Constraints
- Every PR touching `product-docs/8.2/` must pass `scripts/ci-smoke-product-docs.sh`.
- Every PR touching `CmsUi.tmx` must pass `./mvnw -pl modules/perc-i18n test` with 21/21 ship-matrix locales and zero empty `<seg>` entries.
- Offline/hermetic tests only: importer/HTML/delivery `@Disabled` restorations must use local HTTP/HTML/TempDir fixtures with zero live external network calls.
- All file I/O must use portable `java.nio.file.Path` APIs.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
