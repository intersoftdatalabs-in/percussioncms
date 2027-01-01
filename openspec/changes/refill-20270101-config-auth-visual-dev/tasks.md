# Tasks — `refill-20270101-config-auth-visual-dev`

All 13 FAT vertical-slice issues filed under milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`:

## Epic `#9029` — Configuration Management UI
- [ ] **#9794** — Optimistic Concurrency Control (`409 Conflict`) on Single-Key `PUT /configcatalog/{key}` (`ConfigurationValueUpdate.java:37`, `ConfigurationCatalogAdaptor.java:1418-1489`, `ConfigurationCatalogResource.java:896-941`, `ConfigurationCatalogSection.tsx:1117-1152`, tests, `product-docs`)
- [ ] **#9795** — URL Deep-Linking for Filtered Views & Selected Key + Per-Key Audit Shortcut & `config-pending-restart-cluster-table` a11y (`ConfigurationCatalogSection.tsx:2191`, `CatalogDetailPanel.tsx:304-343`, tests, `product-docs`)
- [ ] **#9796** — Backup Snapshot Comparison (`fromBackupId` vs `toBackupId`) & Redacted Export (`ConfigurationCatalogFileStore.java:60`, `ConfigurationCatalogResource.java:950-1058`, `CatalogDetailPanel.tsx:364-423`, tests, `product-docs`)
- [ ] **#9797** — Last-Modified / Last-Rotated Entry Metadata & Explicit Clear-Secret Workflow (`ConfigurationCatalogEntry.java:253-284`, `ConfigurationCatalogAdaptor.java:1450-1455`, `CatalogDetailPanel.tsx`, tests, `product-docs`)

## Epic `#8977` — Enterprise Authentication
- [ ] **#9798** — HA DB-Backed SSO IdP Configurations & Legacy `idp-configs.json` Migration + AuthReadiness HA Storage Checks (`SsoIdpConfigAdaptor.java:94,133-134,4331-4336`, `PSAuthReadinessService.java:75-81,245-246`, `AuthReadinessPanel.tsx`, tests, `product-docs`)
- [ ] **#9799** — Zero-Downtime SP Signing & Encryption Keypair Promotion for SAML + OIDC `private_key_jwt` (`SsoIdpConfig.java:204-291`, `SsoIdpConfigAdaptor.java:3101`, `SsoIdpConfigsResource.java`, `SsoIdpSection.tsx:469-570,784-816`, tests, `product-docs`)
- [ ] **#9800** — SCIM Admin Step-Up Hardening: Enforce `requireStepUpIfEnrolled` (`428`) on `clearDeactivatedUser` + UI Reactivate Retry (`ScimAdminAdaptor.java:285`, `ScimAdminResource.java:200-226`, `ScimProvisioningSection.tsx:108,298-325`, tests, `product-docs`)

## Epic `#8960` — Visual Item / Page / Template Editor (Spec 998)
- [ ] **#9801** — Per-Region Theme CSS Editor & Cache Lifecycle (`PSThemeRestService.java:126-209` → `PageTemplateLayoutEditor.tsx:2048,2082`, tests, `product-docs`)
- [ ] **#9802** — Create Template from Existing Page (`createFromPage`) + `htmlHeader` Clear-Order Fix (`PSSiteTemplateService.java:587-648`, `AssemblyHost` / `PageTemplateLayoutPanel`, tests, `product-docs`)
- [ ] **#9803** — Page Template Metadata `description` Round-Trip Fix & Bidirectional `Metadata ↔ Edit layout` Navigation (`PSHtmlMetadataUtils.java:71-80`, `PageTemplateMetadataPanel.tsx:152,164-187,433-640`, tests, `product-docs`)

## Epic `#4530` — Content Explorer
- [ ] **#9804** — Embedded Quick-Preview Drawer (Desktop/Mobile Toggle & Asset View) (`previewItem.ts:288-353`, `mobilePreview.ts:122-160`, `snippetPreview.ts:75-115`, `ContentExplorerShell.tsx:1749`, tests, `product-docs`)
- [ ] **#9805** — Multi-Select Bulk Move & Recycle Parity for Folders (`multiFolderCopy.ts:50-71`, `multiFolderMove.ts:51-72`, `multiFolderRecycle.ts:51-72`, tests, `product-docs`)

## Epic `#1690` — Developer Module
- [ ] **#9806** — Developer Extensions: `jexlExtension` Read-Only Parity in `ExtensionDetailPanel` & Dead Write-Field Cleanup (`ExtensionsPanel.tsx:52`, `ExtensionDetailPanel.tsx:502,703,877,1392`, `extensionsApi.ts:92`, `ExtensionAdaptor.java:123`, `PSExtensionDef.java:384-391`, tests, `product-docs`)

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
