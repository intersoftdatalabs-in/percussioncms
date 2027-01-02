# Design — `refill-20270101-config-auth-visual-dev`

Each issue (`#9794`–`#9806`) is scoped as an independent, full-stack vertical slice (backend contract/fix + React UI + unit/Vitest/Playwright tests + `product-docs/8.2/` check) with minimal cross-slice coupling.

## Architectural Notes by Epic

### 1. Configuration Management UI (`#9029`: `#9794`–`#9797`)
- **`#9794` Optimistic Concurrency (`409 Conflict`):** Add an optional `expectedCurrentValue` / opaque hash token (for secret entries, never raw secret material) to `ConfigurationValueUpdate` (`rest/.../ConfigurationValueUpdate.java:37`). Check inside `ConfigurationCatalogAdaptor.withFileWriteLocks` (`:1435`). Omitting the token remains backwards-compatible.
- **`#9795` URL Deep-Linking + Audit Shortcut + Cluster Table a11y:** Mirror filter state and selected `?key=` in URL query parameters inside `ConfigurationCatalogSection.tsx` with graceful RBAC fallback for Designer callers. Wire **View audit history** in `CatalogDetailPanel.tsx:304-343` to open `CatalogAuditPanel` pre-filtered to `selected.key`. Add localized `aria-label`/`aria-labelledby` to `config-pending-restart-cluster-table` (`ConfigurationCatalogSection.tsx:2191`), resolving the sole unlabelled raw `<table>` in `WebUI/src/main/ts/`.
- **`#9796` Backup Snapshot Compare & Redacted Export:** Expose Admin-only `GET /{key}/history/compare?fromBackupId=...&toBackupId=...` and `GET /{key}/history/{backupId}/export` reusing `ConfigurationCatalogFileStore.readBackup` traversal guards and secret masking. Surface selectors and download action in `CatalogDetailPanel.tsx:364-423`.
- **`#9797` Last-Modified Metadata & Clear-Secret:** Populate non-sensitive `lastModifiedAt`/`lastModifiedBy` on `ConfigurationCatalogEntry` from `ConfigurationCatalogAuditStore` even when `pendingRestart=false`. Add explicit Admin-only clear-secret support for `allowEmpty`/nullable secrets (`ConfigurationCatalogAdaptor.java:1450-1455` continues preserving secrets on blank/masked saves).

### 2. Enterprise Authentication (`#8977`: `#9798`–`#9800`)
- **`#9798` HA DB-Backed SSO IdP Configs + AuthReadiness HA Checks:** Mirror `#9705` (SCIM) and `#9706` (SSO account links) with a DB table/DAO/service/resolver for `rxconfig/SsoIdp/idp-configs.json` (idempotent one-time legacy import, preserving secret re-encryption compatibility and avoiding duplicate Spring beans per `#9785`). Extend `PSAuthReadinessService` (`:75-81,245-246`) with `CHECK_SSO_IDP_CONFIG_STORAGE` and `CHECK_SSO_SCIM_STORAGE` (reusing `ScimStateStoreResolver` / `PSScimLegacyImport`).
- **`#9799` Keypair Promotion:** Add Admin-only `POST /{id}/signing-keypair/promote` and `POST /{id}/encryption-keypair/promote` gated by `requireStepUpIfEnrolled()` (`428`). Atomically promote encrypted secondary ciphertext + cert to primary and clear secondary inside `registryLock`/DB transaction. Add confirmation + step-up retry in `SsoIdpSection.tsx:469-570,784-816`.
- **`#9800` SCIM `clearDeactivatedUser` Step-Up Parity:** Add `requireStepUpIfEnrolled()` at `ScimAdminAdaptor.java:285`, `@ApiResponse(responseCode = "428")` on `ScimAdminResource.java:200-226`, and `reactivate` handling in `ScimProvisioningSection.tsx:108,298-325`.

### 3. Visual Item / Page / Template Editor (`#8960`: `#9801`–`#9803`)
- **`#9801` Per-Region Theme CSS Editor:** Wire the 6 existing endpoints on `PSThemeRestService.java:126-209` into `paths.ts` + a per-region CSS editor/reset drawer in `PageTemplateLayoutEditor.tsx:2048,2082` with preview sanitization and dirty-state guard.
- **`#9802` Create Template from Page:** Fix the `additionalHeadContent` clear-before-copy ordering bug in `PSSiteTemplateService.java:620,628-629` and wire `POST /sitemanage/sitetemplates/createFromPage` into `AssemblyHost` / `PageTemplateLayoutPanel`.
- **`#9803` Template Metadata `description` Round-Trip & Reverse Navigation:** Copy `description` in `PSHtmlMetadataUtils.copy` (`:71-80`), render editable `description` textarea in `PageTemplateMetadataPanel.tsx:433-640`, and add dirty-guarded **Edit layout** (`onEditLayout`) reverse navigation matching `PageTemplateLayoutEditor.tsx:1860`.

### 4. Content Explorer (`#4530`: `#9804`–`#9805`)
- **`#9804` Embedded Quick-Preview Drawer:** Introduce a sandboxed iframe quick-preview drawer inside `ContentExplorerShell.tsx:1749` with desktop/mobile toggle, asset URL view, **Open in new tab** fallback (`previewItem.ts`, `mobilePreview.ts`, `snippetPreview.ts`), Escape dismiss, and focus restoration.
- **`#9805` Multi-Select Bulk Move & Recycle for Folders:** Bring `multiFolderMove.ts:51-72` and `multiFolderRecycle.ts:51-72` up to parity with `multiFolderCopy.ts:50-71`, adding self/descendant cycle guards on move, recursive backend closure check on recycle, and clear partial-failure summaries.

### 5. Developer Module (`#1690`: `#9806`)
- **`#9806` `jexlExtension` Read-Only Parity:** Render derived `JEXL Extension` indicator in `ExtensionDetailPanel.tsx` (matching `ExtensionsPanel.tsx:52`) with live preview from `supportedInterfaces` containing `IPSJexlExpression`, and remove the dead ignored `jexlExtension?: boolean` field from `ExtensionWriteBody` (`extensionsApi.ts:92`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
