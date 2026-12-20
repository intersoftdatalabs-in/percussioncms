# Tasks: Refill 2026-12-20 (tables, i18n stragglers, REST docs & Developer hygiene)

## Parent `#4530` — Content Explorer & Unified UI Surfaces

- [ ] **#8727** — Document 4 undocumented REST resources (`JexlResource`, `LocationSchemesResource`, `MimeTypeResource`, `VariantMigrationResource`) in `product-docs/8.2/developer/rest.md` and pass `scripts/ci-smoke-product-docs.sh`.
- [ ] **#8728** — Audit live H2 catalog for `DATA_FLOW_PATH_MARKERS` actions in `actionDispatch.ts` (`:252-265,499-508,684-686,2394-2405`); wire React equivalents or retire dead actions with Vitest + Playwright + `product-docs` check.
- [ ] **#8729** — Catalog remaining unfiled `CmsUi.tmx` `en-us` stragglers (`perc.ui.editor@*` 5, `perc.ui.dashboard.modern@*` 9, `perc.ui.login.modern@*` 2, `perc.ui.contentBrowser@*` 7, and small `message.ts` tail namespaces) and tighten `PSEditorMessagesTmxParityTest` + tail parity tests.
- [ ] **#8730** — Promote `SimpleCatalogTable` (`developer/CatalogTable.tsx:160`) to a shared module and migrate 5 raw-table Content Explorer panels (`DetailList`, `LifecycleAnalysisPanel`, `RevisionRestoreConfirmDialog`, `RevisionsPanel`, `TranslationsPanel`).
- [ ] **#8731** — Migrate 7 raw-table Admin & Packages panels (`TaskLogsSection`, `PackagesSection`, `PackageBuilderView`, `AuthReadinessPanel`, `DoctorPanel`, `SecurityAuditLogViewer`, `VariantMigrationPanel`) to `SimpleCatalogTable`.
- [ ] **#8732** — Migrate 7 raw-table Publishing, Workflow, WidgetBuilder & Assembly panels (`LogsSection`, `StatusSection`, `SiteWorkspace`, `WorkflowSection`, `WorkflowStepList`, `DefinitionList`, `AssemblyCompareHost`) to `SimpleCatalogTable`.
- [ ] **#8733** — Remove unreachable `ProfileShell` `COMING_SOON` fallback & unreferenced `UnavailableView`, migrate `host-content-browser-picker-parity.spec.js` off `window.PercModernUI.mount`, and update `ui-layer-inventory.md` counts (36 views, 31 services, 11 controllers).

## Parent `#1690` — Developer Module & Backend/REST

- [ ] **#8734** — Replace both `window.confirm` calls in `ApplicationFileDetailPanel.tsx` (`:86-87`, `:321-322`) with accessible in-app `CatalogConfirmDialog` + Vitest & Playwright coverage.
- [ ] **#8735** — Retire stale shipped-feature `DesignGap` entries in `ContentTypeAdaptor.java:827-906` (plus ActionMenu/Extension peers) and remove `RETIRED_CONTENT_TYPE_DESIGN_GAPS` / `withoutStale*` client-side filters.
- [ ] **#8736** — Audit & resolve 5 `// TODO Auto-generated method stub` methods (+ 3 `// TODO`) in `AssetAdaptor.java` (`:100,101,351,800,806,812,818,942`) and note sibling adaptor `TODO` stubs with JUnit behavioral tests.
- [ ] **#8737** — Expand Playwright specs for 4 single-spec Developer sections (`relationship-types`, `ce-controls`, `problems`, `object-sorter`) and add Vitest unit tests for prioritized uncovered non-Panel Developer dialogs/sections.
