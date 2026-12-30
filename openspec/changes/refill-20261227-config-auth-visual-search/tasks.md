# Tasks — `refill-20261227-config-auth-visual-search`

All 18 tasks map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Read-Only Discovery for `tika-config.xml`, `featureset.xml`, `stylesheetCleanupFilter.xml` & `sys_createTranslations.properties`** (Parent: `#9029`, Issue: `#9357`)
  - Extend `ReadOnlyConfigDomains.java` (XXE-safe, `ADMIN`-only, secret-masked, graceful missing-file degradation) and `ConfigurationCatalogSection.tsx:145-182` (`SOURCE_FILES`) + unit/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **Configuration Catalog Browse Filter Parity (`readOnly`/`writableOnly` & `pendingRestart` Pills)** (Parent: `#9029`, Issue: `#9358`)
  - Add filter pills in `ConfigurationCatalogSection.tsx:396-405` + TMX (21 locales) + Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Developer Searches: Write/Edit UI & REST Parity for `parentCategory`, `maximumResultSize`, `caseSensitive`, `userCustomizable` & `useExternalSearch`** (Parent: `#1690`, Issue: `#9359`)
  - Wire validation & writes in `SearchAdaptor.java:1095-1131`, `searchesApi.ts`, and `SearchDetailPanel.tsx:952,955` + `DeveloperUi.tmx` + unit/Vitest/Playwright + `product-docs/8.2/admin/developer-searches.md`.
- [ ] 4. **Developer Views: Write/Edit UI & REST Parity for `maximumResultSize`, `caseSensitive`, `userCustomizable` & `useExternalSearch` (#9304 Follow-On)** (Parent: `#1690`, Issue: `#9360`)
  - Wire validation & writes in `ViewAdaptor.java:1346-1375`, `viewsApi.ts`, and `ViewDetailPanel.tsx:1099,1103` + `DeveloperUi.tmx` + unit/Vitest/Playwright + `product-docs/8.2/admin/developer-views.md`.
- [ ] 5. **OIDC `private_key_jwt` Asymmetric Client Authentication (RFC 7523)** (Parent: `#8977`, Issue: `#9361`)
  - Extend `SsoIdpConfig.java:41-49`, `SsoOidcLoginService.java:508-550,655-705`, and `SsoIdpSection.tsx` + TMX + unit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **HA / Clustered SSO State Persistence (SAML Replay Cache, Pending Logins & Session Registries)** (Parent: `#8977`, Issue: `#9362`)
  - Back `SamlAssertionReplayCache` (`SsoSamlLoginService.java:1684-1710`), `pendingLogins` (`PSSsoSamlAuthServlet.java:90,162`), and session registries (`PSSsoOidcSessionRegistry.java:60,67,88`, `PSSsoSamlSessionRegistry.java:46`) with shared DB persistence + unit tests + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 7. **SAML 2.0 IdP-Initiated SSO (Unsolicited `SAMLResponse`) Opt-In Policy** (Parent: `#8977`, Issue: `#9363`)
  - Add fail-closed `allowIdpInitiated` (default `false`) in `SsoIdpConfig.java:96-130`, `SsoSamlLoginService.java:1099-1102`, and `SsoIdpSection.tsx` + TMX + unit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 8. **SAML Persisted `metadataUrl` & Scheduled Background Metadata Refresh** (Parent: `#8977`, Issue: `#9364`)
  - Persist `metadataUrl`, refresh interval, and last-refresh status/error; add SSRF-safe scheduled refresher reusing `SsoIdpConfigAdaptor.java:1196-1278` + UI + TMX + unit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 9. **SCIM 2.0 `POST /.search` (RFC 7644 §3.4.3) & Enterprise User Extension Schema** (Parent: `#8977`, Issue: `#9365`)
  - Add `POST /.search` to `ScimUsersResource` and `ScimGroupsResource`; add optional Enterprise User extension to `ScimUser`, `ScimDiscovery`, and `ScimProvisioningAdaptor` + JUnit + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 10. **SCIM 2.0 Named Multi-Token Management with Per-Token Scopes & Expiry** (Parent: `#8977`, Issue: `#9366`)
  - Replace single global token (`ScimAdminConfig.java:28-45`) with named scoped tokens (`users:read`, `users:write`, `groups:read`, `groups:write`, `bulk`), hashed storage, `401`/`403` enforcement, audit events, and `ScimProvisioningSection.tsx` token table + TMX + tests + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 11. **Visual Editor (`AssemblyHost`): Stage, Unstage, Takedown & Publishing History Dialog** (Parent: `#8960`, Issue: `#9367`)
  - Reuse `EditorHost.tsx:8574-8617,10128` actions and `<PublishingHistoryDialog>` in `AssemblyHost.tsx` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 12. **Visual Editor (`AssemblyHost`): Item Lifecycle Actions (Rename, Move, Copy, New Copy, Promotable Copy & Recycle)** (Parent: `#8960`, Issue: `#9368`)
  - Mount `<MoveDestinationPickerDialog>`, `<CopyDestinationPickerDialog>`, and lifecycle actions from `EditorHost.tsx:8628-8717,10104-10119` in `AssemblyHost.tsx` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 13. **Visual Editor (`AssemblyHost`): Revision Restore / Promote & Force Check-In** (Parent: `#8960`, Issue: `#9369`)
  - Mount revision restore / `<PromoteForm>` (`PromoteForm.tsx:36`) and Force Check-In (`EditorHost.tsx:8739`) in `AssemblyHost.tsx` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 14. **Page & Template Visual Canvas: Cross-Region Widget Drag-and-Drop Move & Widget Duplicate** (Parent: `#8960`, Issue: `#9370`)
  - Add `movePageRegionWidgetToRegion` and `duplicatePageRegionWidget` in `pageLayoutOverrides.ts:102,134`, relax `PageRegionOverridesPanel.tsx:491-496`, add `duplicateWidget` in `pageTemplateLayoutModel.ts:1953` + undo/redo + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 15. **Adjudicate & Restore 12 `@Disabled` Tests in `modules/CMLight-Main-cactus-tests` (Batch 2: Taxonomy & Process)** (Parent: `#4530`, Issue: `#9371`)
  - 3 files (`TaxonomyServiceTest`, `PSProcessTest`, `PSProcessDaemonTest`).
- [ ] 16. **Adjudicate & Restore 11 `@Disabled` Tests in `modules/CMLight-Main-cactus-tests` (Batch 3: Install, Search, Server, Data & WebServices)** (Parent: `#4530`, Issue: `#9372`)
  - 11 files.
- [ ] 17. **Adjudicate & Restore 11 `@Disabled` Tests in `modules/CMLight-Main-cactus-tests` (Batch 4: Debug, Extension, Servlets, Testing & Remote)** (Parent: `#4530`, Issue: `#9373`)
  - 9 files (completes 100% of `CMLight-Main-cactus-tests`).
- [ ] 18. **WebUI Hygiene & Coverage: Direct Unit Tests for `canvasSenderBridge.ts` + Raw `<table>` Migration / A11y Audit** (Parent: `#4530`, Issue: `#9374`)
  - Test `visualCanvas/canvasSenderBridge.ts` (527 lines); migrate `config-history-table` (`ConfigurationCatalogSection.tsx:1983`) and `editor-compare-table` (`EditorHost.tsx:9731`) to `CatalogTable`; verify a11y on `ChildTableWidget.tsx:64` and `TableFieldWidget.tsx:87`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
