# Design — `refill-20261228-config-auth-visual-dev`

## Vertical-Slice Architecture

Every filed issue (`#9397`–`#9410`) is scoped as a self-contained FAT vertical slice combining backend/REST contract (where applicable), React/TypeScript UI, unit tests (JUnit/Vitest), Playwright E2E coverage where user-visible, i18n parity (`CmsUi.tmx` / `DeveloperUi.tmx` across 21 ship-matrix locales when new strings are introduced), and `product-docs/8.2/` updates.

### 1. Configuration Catalog (`#9029`: `#9397`–`#9399`)
- **Single-source-of-truth validation metadata (`#9397`):** Project `ENUM_RULES`, `EXACT_ENUM_RULES`, and numeric min/max bounds from `ConfigurationCatalog.java` onto optional fields on `ConfigurationCatalogEntry` so `ConfigurationCatalogSection.tsx` renders `<select>` and bounded numeric inputs directly from server rules instead of duplicating constraints in client code.
- **Read-only Jetty/Artemis/JAAS (`#9398`) & DTS/routing (`#9399`):** Follow the established `ReadOnlyConfigDomains.java` pattern — portable `Path` resolution, XXE-safe XML parsing, strict credential masking (especially `dts-realm.properties`, `dts-realm.xml`, and `tomcat-users.xml`), graceful degradation when optional files/DTS are absent, `readOnly=true`, `ADMIN`-only RBAC, `405` on mutations, and `SOURCE_FILES` dropdown updates.

### 2. Enterprise Authentication Admin Controls (`#8977`: `#9400`–`#9402`)
- Reuse the established `AuthReadinessResource` / `AuthReadinessAdaptor` / `AuthReadinessPanel.tsx` admin surface (same RBAC, recent step-up auth, `@Transactional` safety, and `PSSystemAuditLogger` audit logging introduced by `#9240`).
- **Policy & cohorts (`#9400`):** Expose existing `PSAccountSecurity` fields (`accountPolicy`, `mfaEnforcementCohort`) without introducing parallel policy models.
- **SSO links (`#9401`):** Add admin listing and force-unlink over `IPSSsoAccountLinkService` to unblock offboarding and `ALREADY_LINKED_TO_OTHER` collisions.
- **Trusted devices (`#9402`):** Expose metadata-only trusted-device lists and single/all revocation alongside existing TOTP/passkey admin controls (strictly never returning raw cookie/token hashes).

### 3. Visual Item / Page / Template Editor (`#8960`: `#9403`–`#9406`)
- Prefer reuse over duplication: mount existing `<TranslationsPanel>` (`#9403`) and reuse `reviewDrawerEntries` / `revertedEditorDraft` (`#9404`) inside `AssemblyHost.tsx`, routing navigation through `switchOpenItem` with unsaved-changes and epoch guards.
- Enforce strict origin and `event.source` verification (fail closed) on all `canvasProtocol.ts` message handlers (`#9405`) and mirror `PageTemplateLayoutEditor.tsx` wiring in `PageStyleOverridesPanel.tsx` (`#9406`).

### 4. Developer Workbench DTO→UI Parity (`#1690`: `#9407`–`#9410`)
- Follow the `#9359` (Searches) and `#9360` (Views) pattern: backend REST DTOs and adaptors already model and populate these fields on `origin/main`.
- Surface lock-gated controls with dirty-state tracking, save/cancel round-trips, and explicit validation across `SiteDetailPanel.tsx` (`#9407`), `ExtensionDetailPanel.tsx` (`#9408`), and `DisplayFormatDetailPanel.tsx` (`#9409`, `#9410`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
