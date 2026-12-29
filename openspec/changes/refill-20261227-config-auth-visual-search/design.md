# Design — `refill-20261227-config-auth-visual-search`

## Architecture & Sequencing

All 18 slices are independent, unassigned, unblocked (`p2`, milestone `8.2`, labeled `backlog-refill`), and sized as FAT vertical slices (backend/REST + UI + i18n + unit/Playwright tests + `product-docs/8.2/` where product-facing).

### 1. Configuration Catalog (`#9029`)
- **`#9357` (Read-only discovery):** Follows the established `ReadOnlyConfigDomains.java` pattern (XXE-hardened DOM/SAX parsing, `SECRET_KEY_NAME` masking, `readOnly=true`, `ADMIN`-only, graceful missing-file degradation) and registers new entries in `ConfigurationCatalogSection.tsx:145-182` (`SOURCE_FILES`).
- **`#9358` (Browse filter parity):** Adds `readOnly`/`writableOnly` and `pendingRestart` pills alongside existing `modifiedOnly` and `visibility` client-side filters (`ConfigurationCatalogSection.tsx:396-405`), keeping Clear Filters and empty-state reset coherent.

### 2. Developer Searches & Views Write Parity (`#1690`)
- **`#9359` & `#9360`:** Mirror the exact `#9304` pattern (`ViewAdaptor.java:1363,1384-1400`).
  - Partial-update null safety: omitting a field preserves its stored value.
  - Lock-gated controls and dirty tracking in `SearchDetailPanel.tsx` / `ViewDetailPanel.tsx`.
  - All new strings placed in `DeveloperUi.tmx` across all 21 ship-matrix locales.

### 3. Enterprise Authentication & SCIM 2.0 (`#8977`)
- **`#9361` (OIDC `private_key_jwt`):** Reuses `PSEncryptor` write-only private-key storage; generates short-lived `RS256`/`ES256` `client_assertion` JWTs without transmitting `client_secret`; fails closed if key is missing.
- **`#9362` (HA SSO state):** Introduces a storage interface with DB/persistent default and in-memory fallback (unit tests/single-node) for SAML replay IDs, pending transactions, and revocation tombstones.
- **`#9363` (IdP-initiated SAML):** Default `allowIdpInitiated = false`; only empty/absent `InResponseTo` is permitted when enabled, while mismatched non-empty `InResponseTo` remains rejected. Open-redirect-safe `RelayState`.
- **`#9364` (Scheduled SAML metadata refresh):** Reuses the existing SSRF guard from `SsoIdpConfigAdaptor.refreshSamlMetadata` with bounded interval, timeout, payload limit, and last-known-good certificate retention.
- **`#9365` (SCIM `.search` & Enterprise User):** Reuses `ScimFilter`, pagination, sorting, and projection; advertises Enterprise User schema as `required: false` in `ScimDiscovery`.
- **`#9366` (SCIM multi-token & scopes):** Backward-compatible migration from single global token; stores hashed secrets with constant-time compare; enforces `401` (expired/revoked) and `403` (missing scope) with structured audit events.

### 4. Visual Editor Parity (`#8960`)
- **`#9367`–`#9369` (`AssemblyHost` parity):** Reuse existing `EditorHost` helpers, destination picker dialogs, `<PublishingHistoryDialog>`, `<PromoteForm>`, and confirmation modals (no `window.alert`/`confirm`/`prompt`), preserving epoch guards against stale async completions on item switch.
- **`#9370` (Cross-region drag & duplicate):** Relaxes `PageRegionOverridesPanel.tsx:491-496` for unlocked target regions, adds `movePageRegionWidgetToRegion` and `duplicatePageRegionWidget` in `pageLayoutOverrides.ts`, and adds `duplicateWidget` in `pageTemplateLayoutModel.ts` — all integrated into the existing undo/redo stack.

### 5. `@Disabled` Debt & WebUI Hygiene (`#4530`)
- **`#9371`–`#9373` (`CMLight-Main-cactus-tests`):** Complete Batches 2–4 (`12 + 11 + 11 = 34` tests / `23` files) hermetically (temp dirs / mocks, no live CMS or external network), clearing 100% of `CMLight-Main-cactus-tests` `@Disabled` debt alongside `#9283`.
- **`#9374` (WebUI hygiene):** Adds direct Vitest coverage for `visualCanvas/canvasSenderBridge.ts` (527 lines) and migrates read-only raw `<table>` elements (`config-history-table`, `editor-compare-table`) to `CatalogTable` while verifying accessibility on editable grid widgets (`ChildTableWidget`, `TableFieldWidget`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
