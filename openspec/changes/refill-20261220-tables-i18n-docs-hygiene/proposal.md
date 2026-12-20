# Proposal: Refill 2026-12-20 (tables, i18n stragglers, REST docs & Developer hygiene)

## Why

The actionable product backlog for `intersoftdatalabs-in/percussioncms` dropped to 8 open issues after rapid merges across `#4530` (Content Explorer) and `#1690` (Developer module). Auditing `origin/main` @ `10f2b63209` across both epics, all prior `openspec/changes/refill-*/` drafts, `specs/*/tasks.md`, `docs/ai-generated/tasks/#000-unified-ui-plan/`, `modules/perc-i18n/`, `WebUI/src/main/ts/`, `rest/`, `projects/sitemanage/`, `modules/perc-qa-automation/`, and `product-docs/8.2/` identified **11 genuine, unfiled, non-overlapping FAT vertical slices** (of an up-to-16 cap; remainder intentionally not padded).

## What Changes

### Parent `#4530` — Content Explorer & Unified UI Surfaces (7 slices)
1. **#8727** — `product-docs/8.2/developer/rest.md`: document 4 undocumented REST resources (`JexlResource`, `LocationSchemesResource`, `MimeTypeResource`, `VariantMigrationResource`).
2. **#8728** — Content Explorer `DATA_FLOW_PATH_MARKERS`: audit live H2 action catalog and wire or retire actions currently falling through to `ACTION_UNAVAILABLE`.
3. **#8729** — `CmsUi.tmx` unfiled `en-us` stragglers: `perc.ui.editor@*` (5 in `editorPageMetadata.ts`), `perc.ui.dashboard.modern@*` (9), `perc.ui.login.modern@*` (2), `perc.ui.contentBrowser@*` (7), plus small `message.ts` tail namespaces.
4. **#8730** — `UI-TABLE-01` (Content Explorer): promote `SimpleCatalogTable` to a shared location and migrate 5 raw-table Explorer panels.
5. **#8731** — `UI-TABLE-01` (Admin & Tools): migrate 7 raw-table Admin, Packages & Tools panels to `SimpleCatalogTable`.
6. **#8732** — `UI-TABLE-01` (Publishing, Workflow, WidgetBuilder & Assembly): migrate 7 raw-table panels to `SimpleCatalogTable`.
7. **#8733** — WebUI Hygiene: remove dead `ProfileShell` `COMING_SOON` fallback & unreferenced `UnavailableView`, migrate `host-content-browser-picker-parity.spec.js` off `window.PercModernUI.mount`, and fix minor `ui-layer-inventory.md` file counts.

### Parent `#1690` — Developer Module & Backend/REST (4 slices)
8. **#8734** — Developer UI: replace native `window.confirm` in `ApplicationFileDetailPanel.tsx` with accessible in-app `CatalogConfirmDialog`.
9. **#8735** — Developer Backend & UI: retire stale shipped-feature `DesignGap` entries emitted by `ContentTypeAdaptor` (and ActionMenu/Extension peers) and remove client-side gap-suppression filters.
10. **#8736** — Developer Backend: audit and resolve 5 `// TODO Auto-generated method stub` methods (+ 3 `// TODO`) in `AssetAdaptor.java` and sibling adaptors.
11. **#8737** — Developer QA & Unit Tests: expand Playwright specs for 4 single-spec sections (`relationship-types`, `ce-controls`, `problems`, `object-sorter`) and add Vitest coverage for prioritized uncovered non-Panel Developer dialogs/sections.

## Out of Scope / Not Re-filed
- Already open and unassigned (dedupe evidence): `#8652`, `#8653`, `#8675`, `#8676`, `#8677`, `#8679`, `#8683`, `#8685`.
- Non-en ship-matrix translation backfill tracks: open `#8079`, `#8486`, `#8487` (plus deferred `DeveloperUi.tmx` & newly cataloged `CmsUi.tmx` non-en backfill).
- Blocked / human-only items: `#8077` (`build:legacy` / `WebUI/war/` deletion), `#7499`, `#6859`, `#6093`, `#1794`, and the 7 human QA/UAT/GA sign-off lines across `specs/989`, `992`, `997`.
- Production code is untouched by this refill draft.
