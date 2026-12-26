# Design — `refill-20261226-config-auth-visual-hygiene`

## Architecture & Slice Boundaries

Each slice is scoped as a self-contained **FAT vertical slice** (backend + UI + unit/Playwright tests + `product-docs/8.2/` where operator-facing) so an autonomous runner can implement and verify it without cross-slice blocking:

### 1. Configuration Management (`#9029`)
- **TMX Backfill (`#9234`):** Pure i18n slice closing the gap between `WebUI/src/main/ts/admin/messages.ts` (107 distinct `perc.ui.admin.configcatalog@*` keys) and `CmsUi.tmx` (76 TUs). Updates `PSAdminConfigCatalogMessagesTmxParityTest.java:81` `EXPECTED_TOTAL_COUNT` pin from `76` → `107`.
- **Writable `config.xml` (`#9235`):** Extends the existing `ConfigurationCatalog` + `ConfigurationCatalogAdaptor` + `ConfigurationCatalogFileStore` pipeline (inheriting `#9121` backup/diff/rollback, `#9189` persistent pending-restart, and `#9190` persistent audit history) to ~17 operational keys in `system/config/config.xml` without disturbing unrelated XML nodes.
- **Read-Only Discovery (`#9236`, `#9237`):** Extends `ReadOnlyConfigDomains.java` with two independent file groups:
  1. CMS Jetty runtime (`etc/perc-ds.{properties,xml}`, `etc/installation.properties`, `etc/perc-ssl.xml`, `start.d/{jvm,perc,shutdown}.ini`). Note: `ReadOnlyConfigDomains.java:74-75,556-566` currently only scans DTS `conf/perc/perc-datasources.*`.
  2. Outbound security & publishing (`system/config/allowedUrls.properties`, `blockedUrls.properties`, `proxy-config.xml`, `delivery-servers.xml`).
  Both enforce XXE-safe XML parsing, portable `Path` resolution, `readOnly=true`, `ADMIN`-only visibility, and strict secret masking across list/detail/export responses.

### 2. Enterprise Authentication (`#8977`)
- **Audit Logging (`#9238`):** Reuses `PSSystemAuditLogger` (matching `PSMfaService.java:266-964`) across the 5 SSO/SCIM classes that currently emit zero audit events; adds `SSO`/`SCIM` filter presets to `SecurityAuditLogViewer.tsx:433-453`.
- **SCIM Token Lifecycle (`#9239`):** Backward-compatible extension of `ScimConfigStore.Config` (`tokenExpiresAt`, `previousTokenHashHex`, `previousTokenExpiresAt`) with constant-time hash checks and overlap grace window.
- **Admin Factor Management (`#9240`):** Extends `AuthReadinessResource` / `AuthReadinessAdaptor` / `AuthReadinessPanel.tsx` with per-user metadata inspection and single-passkey revoke / TOTP reset (Admin RBAC + audit event).
- **OIDC Claim Mapping & Dry-Run (`#9241`):** Adds optional `usernameClaim`, `emailClaim`, `groupsClaim` overrides on `SsoIdpConfig` (defaults unchanged when blank) and a read-only dry-run endpoint evaluated in `SsoIdpSection.tsx`.
- **SCIM Bulk & Sorting (`#9242`):** Flips `bulk.supported` and `sort.supported` in `ScimDiscovery.java:46-50` after implementing bounded `POST /scim/v2/Bulk` and allowlisted `sortBy`/`sortOrder`.
- **MFA Unit Tests (`#9243`):** Adds direct Vitest coverage in `WebUI/src/test/ts/auth/` for `MfaChallengePage`, `MfaSetupPage`, and `recoveryCodeHelpers` without colliding with `#9225`.

### 3. Visual Editor / Spec 998 (`#8960`)
- **Page Editor Viewport + Undo/Redo (`#9244`):** Reuses `visualCanvas/viewportPresets` on `AssemblyHost.tsx:5278-5293` live preview iframe and mirrors `design/pageTemplateLayoutModel.ts` bounded history patterns into `assembly/pageLayoutOverrides.ts`.
- **Design Region Resize (`#9245`):** Replaces hardcoded `hspan_12` (`pageTemplateLayoutModel.ts:226,1262`) with pure `resizeRegion` helpers (clamped `1..12`), drag handles in `LayoutCanvas.tsx`, and keyboard/select controls in `PageTemplateLayoutEditor.tsx`.
- **Template XML Export + Parity Fixes (`#9246`):** Reuses existing `serializePageTemplateXml` (`pageTemplateXml.ts:396`) for client-side XML download; closes the single missing `EDITOR_MSG` TU (`editor/messages.ts:466`) and updates stale `product-docs/8.2/admin/active-assembly.md:234`.

### 4. Test Debt Restoration (`#4530`)
- Three module-scoped, hermetic JUnit restoration batches (`#9247` `modules/utils`, `#9248` `modules/perc-toolkit`, `#9249` `modules/tlsutils` + `servletutils` + `TableFactory`). None require external services or the Spring+H2 harness blocking `modules/extensions-workflow`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
