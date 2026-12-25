# Tasks — `refill-20261224-config-canvas-i18n-parity`

All 8 tasks below correspond 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Expand Configuration Catalog with 16 Live Keys & Enforce Admin vs. Developer Visibility** (Parent: `#9029`, Issue: `#9067`)
  - Register missing CORS/Proxy/Cookie/Auth/Security/Search/Diagnostics `server.properties` keys in `ConfigurationCatalog.java:91-213`.
  - Filter `VISIBILITY_ADMIN` entries out of `listEntries` and reject `findEntryByKey` for Designer-only callers in `ConfigurationCatalogAdaptor.java:58-111`.
  - Add visibility badge/filter in `ConfigurationCatalogSection.tsx`, tests in `ConfigurationCatalogAdaptorTest.java` & `ConfigurationCatalogSection.test.tsx`, and update `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **Add Redacted Configuration Catalog Export (`GET /configcatalog/export` + Admin UI JSON Download)** (Parent: `#9029`, Issue: `#9068`)
  - Add `GET /configcatalog/export` in `ConfigurationCatalogResource.java`, `IConfigurationCatalogAdaptor.java`, `TestConfigurationCatalogAdaptor.java`, and `ConfigurationCatalogAdaptor.java` reusing secret masking and RBAC.
  - Add download client in `WebUI/src/main/ts/api/configcatalog.ts` and button in `ConfigurationCatalogSection.tsx`.
  - Update unit/Vitest tests, `admin-config-catalog.spec.js`, and `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Wire Shared `visualCanvas/` Protocol, Viewport Presets & Focus Helpers into `design/` and `assembly/`** (Parent: `#8960`, Issue: `#9069`)
  - Replace duplicated preset table in `design/pageTemplateStylePreview.ts:61-63` with import from `visualCanvas/viewportPresets.ts:61-66`.
  - Wire `canvasProtocol.ts` and `focusManagement.ts` into `PageTemplateStylePreviewPanel.tsx:324`, `PageTemplateLayoutEditor.tsx`, and `AssemblyHost.tsx:3709`.
  - Add Vitest coverage for bad-origin/schema rejection and focus capture/restore; verify Playwright specs pass.
- [ ] 4. **Backfill `perc.ui.login.modern@*` Passkey Keys (7 × 20 Locales) & 2 Uncovered `perc.ui.editor@*` Keys (2 × 21 Locales) in `CmsUi.tmx`** (Parent: `#4530`, Issue: `#9070`)
  - Translate the 7 `perc.ui.login.modern@*` passkey keys across 20 non-`lou` locales and `perc.ui.editor@requires comment` + `perc.ui.editor@section-1` across all 21 ship-matrix locales.
  - Add parity assertions in `modules/perc-i18n/src/test/java/com/percussion/i18n/`.
- [ ] 5. **Audit & Translate Genuine Untranslated `DeveloperUi.tmx` Segments (`non-en == en-us`, excl. `lou`)** (Parent: `#1690`, Issue: `#9071`)
  - Classify the 60–114 `non-en == en-us` hits per real non-en locale (excluding `lou`, tracked in `#8942`) into technical literals vs. translatable UI prose.
  - Translate genuine prose across the 20 real non-en locales and add an integrity guard/allowlist in `PSDeveloperMessagesTmxParityTest.java`.
- [ ] 6. **Developer `localEditMode` Server-Side Lock Parity Across 8 Detail Panels & `DeveloperLockToolbar`** (Parent: `#1690`, Issue: `#9072`)
  - Audit and migrate `ActionMenuDetailPanel`, `PipelineDetailPanel`, `RelationshipTypeDetailPanel`, `SearchDetailPanel`, `SharedFieldGroupDetailPanel`, `SiteDetailPanel`, `ViewDetailPanel`, and `WorkflowDetailPanel` where backend object locking exists; pin rationale for any genuinely lockless object types.
  - Update Vitest suites for each affected panel and `DeveloperLockToolbar.tsx`.
- [ ] 7. **Close `REST-GAPS-01` DTO Tightening (`DesignGapWire[]` → `DesignGap[]`) & Tech-Debt Doc Drift** (Parent: `#1690`, Issue: `#9073`)
  - Confirm backend DTOs emit `{ code, message }` and tighten remaining `DesignGapWire[]` fields in `WebUI/src/main/ts/api/developer/types.ts` and `contentTypeFieldRules.ts:84`.
  - Update `WebUI/src/main/ts/api/developer/designGaps.ts:19-24`, `docs/ai-generated/tasks/developer-module-p0/review-followups-tech-debt.md`, and Vitest fixtures.
- [ ] 8. **Replace or Adjudicate 3 Deferred Stubbed `@Disabled` `sitemanage` Tests** (Parent: `#4530`, Issue: `#9074`)
  - Recover original intent from git history or supersede with focused JUnit 5 tests for `PSFolderServiceTest`, `PSItemRestServiceTest`, and `PSItemWorkflowRestServiceTest`.
  - Ensure all 3 classes either run real green behavioral assertions or are cleanly adjudicated/removed.
