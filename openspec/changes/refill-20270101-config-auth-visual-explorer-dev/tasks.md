# Tasks — `refill-20270101-config-auth-visual-explorer-dev`

All 16 FAT vertical-slice issues filed under milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`:

## Epic `#9029` — Configuration Management UI
- [ ] **#9836** — Promote CMS `log4j2.xml` Logger Levels to Typed Writable (`ReadOnlyConfigDomains.java:254,807-845`, `ConfigurationCatalogAdaptor.java:2508-2556`, `CatalogDetailPanel.tsx`, tests, `product-docs`)
- [ ] **#9837** — Promote SSRF Outbound Lists (`allowedUrls`/`blockedUrls`) to Typed Writable (`ReadOnlyConfigDomains.java:257-258`, `ConfigurationCatalogAdaptor.java`, `ListChipEditor.tsx`, tests, `product-docs`)
- [ ] **#9838** — Live In-Memory vs On-Disk Drift Detection for `server.properties` (`ConfigurationCatalogEntry.java`, `ConfigurationCatalogAdaptor.java:3037-3049`, `CatalogFilterBar.tsx`, `CatalogEntriesTable.tsx`, `CatalogDetailPanel.tsx`, tests, `product-docs`)
- [ ] **#9839** — Configurable Audit Log Retention, Rotation & Health Stats + Clear Filters (`ConfigurationCatalogAuditStore.java:54-100`, `ConfigurationCatalogResource.java:689`, `CatalogAuditPanel.tsx:134-255`, tests, `product-docs`)

## Epic `#8977` — Enterprise Authentication
- [ ] **#9840** — AuthReadiness: WebAuthn Attestation Policy, Trust-Anchor Keystore & FIDO MDS Health Check (`PSWebAuthnTrustAnchorResolver.java:106-121,252,306`, `PSAuthReadinessService.java:1050-1155`, `AuthReadinessPanel.tsx`, tests, `product-docs`)
- [ ] **#9841** — SSO Servlets: HTTP 429 Rate Limiting & `Retry-After` for OIDC and SAML Endpoints (`PSSsoAuthServlet.java:128-132`, `PSSsoSamlAuthServlet.java:103-106`, `server.properties:695-717`, `ConfigurationCatalog.java`, tests, `product-docs`)
- [ ] **#9842** — Auth/MFA/SSO: Scheduled Background Housekeeping for Expired DB Rows (`IPSAuthSecurityDao.java:72,84,161`, `PSAuthSecurityDao.java:428,557,1130`, `IPSSsoStateStore.java:422`, `PSSsoStateStoreDao.java:839`, tests, `product-docs`)

## Epic `#8960` — Visual Item / Page / Template Editor (Spec 998)
- [ ] **#9843** — Active Assembly: Orphan / Unused Assets Inspector & Cleanup Drawer (`PSAssetRestService.java:253,669`, `PageRegionOverridesPanel.tsx`, `AssemblyHost.tsx`, tests, `product-docs`)
- [ ] **#9844** — Active Assembly: Server-Authoritative Asset-Widget Drop Criteria Validation (`PSAssetRestService.java:317`, `pageLayoutOverrides.ts:1239`, `AssemblyHost.tsx`, `PageRegionOverridesPanel.tsx`, tests, `product-docs`)
- [ ] **#9845** — Active Assembly: Inline Rich-Text Extended Formatting & Table Editing (TipTap Parity) (`richTextCommands.ts:394-1622`, `RichTextToolbar.tsx`, `perc.ui.assembly@` TMX, tests, `product-docs`)
- [ ] **#9846** — Active Assembly: Inline Rich-Text Raw HTML, Percussion Variable & Inline Template Insertion (`TipTapPercussionBar.tsx:1048-1357`, `RichTextToolbar.tsx`, `AssemblyHost.tsx`, tests, `product-docs`)
- [ ] **#9847** — Active Assembly: Page Migration Empty-Widget Banner & Clear Action (`PSPageRestService.java:295,314`, `AssemblyHost.tsx`, tests, `product-docs`)

## Epic `#4530` — Content Explorer
- [ ] **#9848** — Content Explorer: Folder Security Panel `USER`/`ROLE` Selector & Directory Picker (`PSFolderPermission.java:48-49`, `FolderSecurityPanel.tsx:745-760`, `RolesResource.java:343,372`, `UsersResource.java:155,210`, tests, `product-docs`)
- [ ] **#9849** — Content Explorer: URL Deep-Linking & Browser History Sync (`ExplorerRoute.tsx:43-46`, `ContentExplorerShell.tsx:829,901-905`, `breadcrumbPath.ts:116`, tests, `product-docs`)
- [ ] **#9850** — Content Explorer: Bulk Publish Now Dialog (Lock Preflight, Eligible List & Per-Item Report) (`actionDispatch.ts:1515-1553`, `ContentExplorerShell.tsx:1446-1498,2400-2565`, `BulkPublishDialog.tsx`, tests, `product-docs`)

## Epic `#1690` — Developer Module
- [ ] **#9851** — Developer Sites: `isCanonical` Write Support & UI Parity in `SiteDetailPanel` (`Site.java:58,229-235`, `SitesAdaptor.java:1354-1378`, `PSSiteProperties.java:274-286`, `SiteDetailPanel.tsx`, tests, `product-docs`)

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
