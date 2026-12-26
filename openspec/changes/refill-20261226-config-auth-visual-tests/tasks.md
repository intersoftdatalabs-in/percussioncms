# Tasks — `refill-20261226-config-auth-visual-tests`

All 15 tasks below map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Persist Configuration Catalog Pending-Restart State Across Restarts & Cluster Nodes** (Parent: `#9029`, Issue: `#9189`)
  - Replace in-memory `pendingRestartKeys` at `ConfigurationCatalogAdaptor.java:156` with durable metadata (`key`, `changedBy`, `changedAt`, `bootId`/`nodeId`) that auto-clears after a newer boot timestamp.
  - Expose metadata via `ConfigurationCatalogResource` and render in `ConfigurationCatalogSection.tsx` banner/rows + unit/Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **Add Persistent Configuration Change Audit History Endpoint & Admin UI** (Parent: `#9029`, Issue: `#9190`)
  - Persist secret-masked audit records from `ConfigurationCatalogAdaptor.java:228,997` (update/import/rollback).
  - Add Admin-only `GET /configcatalog/audit` (filterable/paginated, `403` for non-Admin), Audit History view in `ConfigurationCatalogSection.tsx` (`SimpleCatalogTable`), unit/Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Backfill 7 Missing `perc.ui.admin.sso@*` Keys in `CmsUi.tmx` Across 21 Locales + Doc Fixes** (Parent: `#8977`, Issue: `#9191`)
  - Add `en-us` + 21 ship-matrix locales for all 7 keys present in `WebUI/src/main/ts/admin/messages.ts` (69) but missing from `CmsUi.tmx` (62).
  - Add/extend parity test in `modules/perc-i18n`, clarify WebAuthn vs. TOTP tab availability at `product-docs/8.2/admin/authentication-mfa.md:200-201`, and document the SSO live connectivity test.
- [ ] 4. **OIDC Back-Channel Logout Endpoint & JWKS Rotation Diagnostics** (Parent: `#8977`, Issue: `#9192`)
  - Add signed `logout_token` JWT handler (iss/aud/`events`/`sid`/`sub`/`jti` replay guard + `SESSION_VERSION` bump) and JWKS diagnostics/SSRF-safe refresh in `SsoIdpConfigsResource` (`SsoOidcLoginService.java:697`).
  - Display back-channel logout URL and JWKS diagnostics in `SsoIdpSection.tsx` (+ TMX 21 locales), unit/Vitest/Playwright + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 5. **SAML 2.0 IdP Metadata XML Import/Refresh, Multi-Cert Rollover & SLO `LogoutResponse`** (Parent: `#8977`, Issue: `#9193`)
  - Extend `SsoSamlLoginService.java:351,430-436` for multiple signing certs (`idpCertificates` list) + XXE-hardened metadata XML import/SSRF-safe refresh.
  - Handle SP-initiated SLO `LogoutResponse` in `SsoSingleLogoutService.java` / `PSSsoSamlAuthServlet.java`, add UI in `SsoIdpSection.tsx` (+ TMX 21 locales), unit/Vitest/Playwright + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **SCIM 2.0 RFC 7644 Discovery Endpoints & `ETag`/`If-Match` Optimistic Concurrency** (Parent: `#8977`, Issue: `#9194`)
  - Implement `/scim/v2/ServiceProviderConfig`, `/scim/v2/ResourceTypes`, `/scim/v2/Schemas`, plus `ETag`/`meta.version` and `If-Match` → `412` on `ScimUsersResource`/`ScimGroupsResource`.
  - Surface discovery URLs in `ScimProvisioningSection.tsx`, unit/Vitest/Playwright + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 7. **SCIM 2.0 Extended RFC 7644 Filter Grammar (Compound `and`/`or`/`not`, `pr`/`ne`/`gt`/`ge`/`lt`/`le`, `externalId`)** (Parent: `#8977`, Issue: `#9195`)
  - Replace `FILTER_RE` at `ScimProvisioningAdaptor.java:680-745` with a bounded recursive-descent parser + AST evaluator returning `400 invalidFilter` on malformed/excessively nested expressions.
  - Add comprehensive unit tests and update `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 8. **Mount `EditorScheduledTransitionsPanel` in Visual Editor (`AssemblyHost`) Chrome** (Parent: `#8960`, Issue: `#9196`)
  - Mount `EditorScheduledTransitionsPanel` (currently only at `EditorHost.tsx:421,9417`) inside `AssemblyHost.tsx` sharing dirty-state/permission guards.
  - Add Vitest + `assembly-editor-modes.spec.js` assertions; update `product-docs/8.2/admin/content-editor.md` and `cm1-parity-gap-matrix.md`.
- [ ] 9. **Integrate Shared Asset Editing & Binary/Image Upload Into Visual Canvas** (Parent: `#8960`, Issue: `#9197`)
  - Reuse `WebUI/src/main/ts/api/itemBinaryApi.ts` inside `AssemblyHost.tsx` for inline binary/image upload & replace with shared-asset warning/detach link and immediate preview refresh.
  - Add TMX keys (21 locales), Vitest + Playwright E2E, and update `product-docs/8.2/admin/content-editor.md` and `cm1-parity-gap-matrix.md`.
- [ ] 10. **Add Direct Vitest Coverage for Untested `assembly/`, `workflowAdmin/`, `editor/tiptap/` & `api/publishing/` Modules** (Parent: `#4530`, Issue: `#9198`)
  - Direct behavioral Vitest tests for `PageRegionOverridesPanel.tsx`, `PageStyleOverridesPanel.tsx`, `UserEditor.tsx`, `tiptapPercussionNodes.ts`, `tiptapSetup.ts`, `publishApi.ts`, `statusApi.ts`.
- [ ] 11. **Add Direct Vitest Coverage for 18 Untested `publishing/` Components, Design Editors & Sections** (Parent: `#4530`, Issue: `#9199`)
  - Direct behavioral Vitest tests for `EmptyState.tsx`, `ServerEditor.tsx`, `SitePublishingHistoryPanel.tsx`, `StatusJobDetailPanel.tsx`, `DatabaseDriverFields.tsx`, `FileDriverFields.tsx`, `contextVariableSaveErrors.ts`, `logDetails.ts`, `ContentListEditor.tsx`, `ContextsPanel.tsx`, `DeliveryTypesPanel.tsx`, `EditionEditor.tsx`, `SiteDesignPanel.tsx`, `SiteRootBrowser.tsx`, `DesignSection.tsx`, `LogsSection.tsx`, `SiteWorkspace.tsx`, `SitesSection.tsx`.
- [ ] 12. **Adjudicate & Restore 9 `@Disabled` `sitemanage/importer` & HTML/Theme Tests (Batch A)** (Parent: `#4530`, Issue: `#9200`)
  - Hermetic offline fixtures for `PSSiteImportLoggerTest`, `PSSiteImporterTest` (6), `PSLinkExtractionHelperTest`, `PSThemeHelperTest`, `PSCSSParserTest`, `PSHTMLHeaderImporterTest`, `LinkExtractorHarness`, `PSHtmlRetrieverTest` (3), `TestPSLinkExtractor`.
- [ ] 13. **Adjudicate & Restore 11 `@Disabled` `sitemanage` Page/Path/Asset Tests (Batch B)** (Parent: `#4530`, Issue: `#9201`)
  - `PSRenderLinkServiceTest`, `PSRenderServiceTest`, `PSMergedRegionTreeTest` (2), `PSCategoryConfigurationDaoTest` (2), `PSPageRegionBranchesSerializationTest`, `PSRegionTreeTest` (2), `PSPageServiceValidationTest` (2), `PSTemplateServiceValidationTest` (2), `PSDispatchingPathServicePathParsingTest`, `PSDispatchingPathServiceTest`, `PSAssetNewFolderPathResolverTest`.
- [ ] 14. **Adjudicate & Restore 10 `@Disabled` `sitemanage` Delivery/Proxy/PubServer Tests (Batch C)** (Parent: `#4530`, Issue: `#9202`)
  - `DeliveryServerConfigTest`, `PSDeliveryInfoLoaderTest`, `PSDeliveryInfoServiceTest` (2), `PSDeliveryContentGeneratorTest` (2), `PSDeliveryClientTests`, `PSProxyConfigServiceTest`, `ProxyConfigTest`, `PSProxyConfigLoaderTest`, `PSDatabasePubServerFilesServiceTest`, `PSPubServerServiceTest`.
- [ ] 15. **Externalize 5 Remaining Hardcoded `placeholder` Literals & Remove Dead `PUBLISH_PLACEHOLDER_SECTION` Key** (Parent: `#4530`, Issue: `#9203`)
  - Externalize `AuthReadinessPanel.tsx:348`, `ExternalLinkDialog.tsx:212`, `MfaSetupPage.tsx:479`, `IframeWidget.tsx:145`, `MfaSecurityPanel.tsx:149` across 21 ship-matrix locales + remove dead `PUBLISH_PLACEHOLDER_SECTION` (`WebUI/src/main/ts/i18n/message.ts:567`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
