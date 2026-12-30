# Design — `refill-20261230-config-auth-visual-explorer`

## Vertical-Slice Architecture
Every filed issue (`#9653`–`#9669`) is scoped as a self-contained FAT vertical slice covering:
1. **Backend / Model / Protocol layer** (REST resource + adaptor, `IPSSsoStateStore`, or shared pure TS helpers) preserving backwards compatibility, Admin RBAC/step-up, audit logging (`PSSystemAuditLogger`), fail-closed capacity/security guards, and XSS-safe DOM handling (`#9619`).
2. **React WebUI layer** reusing shared components (`useAdminDialogs` / `dialogs.confirm`, `SimpleCatalogTable`, `detailCsvExport.ts`, `util/csvFormula.ts`, `PageTemplateStylePreviewPanel`, `loadPageTemplates` / `changePageTemplate`, `ViewsCatalogTree`) and localized TMX keys in `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx`.
3. **Verification layer** — targeted JUnit tests (`system`, `rest`, `projects/sitemanage`), Vitest unit tests (`WebUI`), and Playwright E2E specs (`modules/perc-qa-automation/frontend/tests/`).
4. **Product documentation** — updating `product-docs/8.2/admin/` (`configuration-catalog.md`, `authentication-mfa.md`, `design-templates.md`, `active-assembly.md`, and Content Explorer pages) for every user-/operator-visible surface.

## Cross-Slice Sequencing Notes
- **`#9656` (replace remaining 2 `window.confirm()` calls in `ConfigurationCatalogSection.tsx:1221,1236`)** should ideally land before `#9653` (`canEdit`) and `#9655` (bulk reset), since all touch `ConfigurationCatalogSection.tsx`.
- **`#9654` (table sort/pagination)** and **`#9655` (bulk reset checkboxes)** both touch `CatalogEntriesTable.tsx`; ensure select-all-visible stays consistent with the active page/filter.
- **`#9657` (active SSO sessions API/UI)** and **`#9658` (HA SLO replay & pending logout)** both extend `IPSSsoStateStore` / `PSSsoStateStoreDao` / `PSInMemorySsoStateStore`; sequence cleanly to avoid merge conflicts in `IPSSsoStateStore.java`.
- **`#9660` (SCIM deactivated users section)** adds a separate section in `ScimProvisioningSection.tsx` so it avoids colliding with open `#9569` (SCIM token table accessibility).
- **`#9667` (Search/View CSV export)** and **`#9668` (custom URL saved-search routing)** both touch `SearchPanel.tsx`.
- **`#9669` (4 `"Temporarily disabled"` tests)** explicitly excludes the 12 tests in `legacy-batch3-9324/` tracked by `#9636`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
