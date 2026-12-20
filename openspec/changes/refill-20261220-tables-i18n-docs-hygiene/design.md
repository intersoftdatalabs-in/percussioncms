# Design: Refill 2026-12-20 (tables, i18n stragglers, REST docs & Developer hygiene)

## Sequencing & Independence

The 11 slices are intentionally structured as independent, mergeable FAT vertical slices:

- **Shared table promotion (`#8730` → `#8731`, `#8732`):**
  - `#8730` promotes `SimpleCatalogTable` from `WebUI/src/main/ts/developer/CatalogTable.tsx:160` to a shared location (e.g. `WebUI/src/main/ts/components/CatalogTable.tsx`) while re-exporting from `developer/CatalogTable.tsx` so zero existing Developer imports break.
  - `#8731` and `#8732` can run either after `#8730` or directly import from `developer/CatalogTable.tsx` if picked up first (rebase-friendly).
  - Raw `<table>` elements in `WebUI/src/main/ts/editor/` (10 files) were intentionally left out because some represent inline-editable content grids rather than catalog listings.
- **i18n disjoint partitioning (`#8729` vs open `#8675`–`#8677`, `#8683`):**
  - `#8729` covers strictly unfiled namespaces (`perc.ui.editor@*` 5 keys in `editorPageMetadata.ts`, `perc.ui.dashboard.modern@*` 9, `perc.ui.login.modern@*` 2, `perc.ui.contentBrowser@*` 7, and single-key tail namespaces in `i18n/message.ts`).
  - Zero key overlap with `#8675` (`design.modern`/`architecture.modern`), `#8676` (`auth.modern`/`profile.modern`/`home.modern`/`explorer@No actions`), `#8677` (`admin.*`/`users`/`workflow`/`role`/`categories`), or `#8683` (`perc.ui.developer@*` batch D).
- **DesignGap normalization vs retirement (`#8735` vs open `#8652`):**
  - Open `#8652` converts 5 DTOs (`ApplicationFileSummary`, `ApplicationDetail`, `RelationshipType`, `SearchDef`, `ViewDef`) from `List<String> designGaps` to `List<DesignGap>`.
  - New `#8735` stops `ContentTypeAdaptor.java:827-906` (plus ActionMenu/Extension emitters) from emitting stale codes for already-shipped features and deletes the client-side suppression lists (`RETIRED_CONTENT_TYPE_DESIGN_GAPS`, `withoutStaleActionMenuWriteGap`, `withoutStaleExtensionWriteGap`).
- **QA & Hygiene disjoint partitioning (`#8737` vs open `#8685`):**
  - Open `#8685` covers dead `*_GAP_*`/`PLACEHOLDER_*` keys in `messages.ts` and API Keys/Preferences specs.
  - New `#8737` expands Playwright coverage for the other 4 single-spec Developer sections (`relationship-types`, `ce-controls`, `problems`, `object-sorter`) and adds unit tests for uncovered shared non-Panel components.

## Verification Strategy

- **Product docs (`#8727`):** `bash scripts/ci-smoke-product-docs.sh`.
- **i18n (`#8729`):** `cd modules/perc-i18n && ../../mvnw clean install` with non-vacuous parity tests (`PSEditorMessagesTmxParityTest` tightened to 0 missing for `editorPageMetadata.ts`, plus new parity coverage for the added namespaces).
- **WebUI + Playwright (`#8728`, `#8730`–`#8734`, `#8735`, `#8737`):** `cd WebUI && ../mvnw clean install` (Java + Vitest + `build:modern`) and `cd modules/perc-qa-automation && ../../mvnw package` plus H2 Playwright verification for touched screens.
- **Backend adaptors (`#8735`, `#8736`):** `./mvnw -pl projects/sitemanage -am clean install`.

## Risk & Guardrails

- Do not touch `WebUI/war/` or `build:legacy` under `#8733` (blocked `#8077` owns legacy retirement).
- Preserve all existing `data-testid` attributes, ARIA roles/labels, and keyboard behavior during `SimpleCatalogTable` migrations (`#8730`–`#8732`).
- Keep `ApplicationFileDetailPanel` invalid-XML confirmation fail-closed when confirm UI is absent (`#8734`).
