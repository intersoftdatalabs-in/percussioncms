# Backlog Refill Proposal — `refill-20261224-config-canvas-i18n-parity`

- **Date:** 2026-12-24
- **Baseline:** `origin/main` @ `853b12255f` (`refactor(WebUI): split withInsertedInsideRegionChild into scan and insert helpers (#9015) (#9044)`)
- **Repository:** `intersoftdatalabs-in/percussioncms`
- **Actionable backlog before refill:** 9 (target: up to 15 FAT vertical slices; 8 genuine non-overlapping slices identified and filed — no filler added)
- **Audited epics:** `#9029`, `#8977`, `#8960`, `#4530`, `#1690`

## Why

After a heavy merge wave through PR `#9065` (including Config Catalog Slice 1 `#9061`, SSO/Passkeys `#8978`–`#8980`/`#8983`/`#8984`, Visual Editor `#8961`–`#8967`/`#9030`, and `DeveloperUi.tmx` Batch 5 T–Z `#8935`), most original planned children on `#8977`, `#8960`, `#4530`, and `#1690` are shipped or already filed. Rather than padding to 15 with duplicate or conflicting work, this refill captures the **8 verified, unfiled, non-overlapping FAT vertical slices** remaining on `origin/main`.

## Proposed Slices (8)

| # | Epic | Slice Title | Risk / Layer |
|---|------|-------------|--------------|
| 1 | `#9029` | Expand Configuration Catalog with 16 Live CORS/Proxy/Security/Search/Diagnostics Keys & Enforce Admin vs. Developer Visibility | Backend (`sitemanage`) + Admin UI + Tests + `product-docs` |
| 2 | `#9029` | Add Redacted Configuration Catalog Export (`GET /configcatalog/export` + Admin UI JSON Download) | Backend (`rest` + `sitemanage`) + Admin UI + Tests + Playwright + `product-docs` |
| 3 | `#8960` | Wire Shared `visualCanvas/` Protocol, Viewport Presets & Focus Helpers into `design/` and `assembly/` | WebUI (`visualCanvas`, `design`, `assembly`) + Vitest + Playwright |
| 4 | `#4530` | Backfill `perc.ui.login.modern@*` Passkey Keys (7 × 20 Locales) & 2 Uncovered `perc.ui.editor@*` Keys (2 × 21 Locales) in `CmsUi.tmx` | `modules/perc-i18n` + Parity test |
| 5 | `#1690` | Audit & Translate Genuine Untranslated `DeveloperUi.tmx` Segments (`non-en == en-us`, excl. `lou`) | `modules/perc-i18n` + Integrity/parity test |
| 6 | `#1690` | Developer `localEditMode` Server-Side Lock Parity Across 8 Detail Panels & `DeveloperLockToolbar` | WebUI (`developer`) + Vitest (+ backend lock verification) |
| 7 | `#1690` | Close `REST-GAPS-01` DTO Tightening (`DesignGapWire[]` → `DesignGap[]`) & Tech-Debt Doc Drift | WebUI (`api/developer`) + Vitest + engineering doc |
| 8 | `#4530` | Replace or Adjudicate 3 Deferred Stubbed `@Disabled` `sitemanage` Tests (`PSFolderServiceTest`, `PSItemRestServiceTest`, `PSItemWorkflowRestServiceTest`) | `projects/sitemanage/src/test/` |

## Non-Goals

- Do not duplicate `#9062` (typed config edits, validation, audit, backup/rollback for Server/JVM domain).
- Do not duplicate `#8981` (SAML login UX, SLO, break-glass enforcement, account linking) or `#8985` (SAML mock-IdP E2E + docs).
- Do not duplicate `#9052`, `#8968`, `#8969`, `#8970`, `#8971`, `#8975`, `#9001`, `#9008`, or `#9048` on `#8960`.
- Do not duplicate `#8486`/`#8487` (`perc.ui.explorer@*` TMX backfills), `#8942` (blocked `lou` drafts), or `#8949` (10 `perc.ui.editor@*` keys + 8 empty `<seg>` TUs).
- Do not add speculative filler or human-gated tasks (e.g., usability studies `#6093`, GA decision `#6149`, T009/T011 trials).
- Do not touch DTS/Log4j2/Jetty config catalog ingestion until `#9062` finishes to avoid merge conflicts in `ConfigurationCatalogAdaptor.java`.

## Expected Impact

- Tightens RBAC visibility and live-key coverage plus adds redacted JSON export to the new `#9029` Configuration Management UI.
- Eliminates dead-code drift in `WebUI/src/main/ts/visualCanvas/` and deduplicates viewport presets across `design/` and `assembly/`.
- Closes the last unfiled non-explorer ship-matrix TMX key gaps (`perc.ui.login.modern@*` and 2 `perc.ui.editor@*` keys) and addresses English-identical prose in `DeveloperUi.tmx`.
- Closes long-deferred Developer `localEditMode` lock parity, `REST-GAPS-01` DTO typing/doc drift, and 3 empty stubbed `@Disabled` tests in `sitemanage`.
