# Design — `refill-20261224-config-canvas-i18n-parity`

Baseline: `origin/main` @ `853b12255f`.

## Architectural Decisions & Slice Boundaries

### 1. Configuration Catalog Visibility & Live-Key Expansion (`#9029`)
- **Gap:** `ConfigurationCatalog.java:91-213` defines 31 keys, omitting 16 live `server.properties` keys already read in production code via `PSServer.getProperty(...)` / `getServerProps().getProperty(...)` (`allowedOrigins`, `allowedMethods`, `allowCredentials`, `sameSiteCookieMode`, `proxyProtocol`, `publicCmsHostname`, `auth.publicBaseUrl`, `disableFolderItemSecurity`, `folderSecurityOverridesWorkflowSecurity`, `loginAutoComplete`, `allowItemValidationOnPublicItems`, `maxIndexWriterRamBeforeFlush`, `enableDebugTools`, `enableEstimateStatistics`, `enablePagination`, `domain`).
- **Security defect:** `ConfigurationCatalogAdaptor.java:58-111` checks `isCurrentUserAdminOrDesigner()` as a binary gate and returns `VISIBILITY_ADMIN` entries to Designer-only callers.
- **Design:** Register the 16 missing keys with accurate type, category, default, restart-required flag, secret flag (where applicable), and `ADMIN` vs `DEVELOPER` visibility. Enforce visibility filtering in both `listEntries` and `findEntryByKey` (returning 404/403 so non-Admin Designers cannot probe Admin keys). Surface visibility badge/filter in `ConfigurationCatalogSection.tsx` and update `product-docs/8.2/admin/configuration-catalog.md`.

### 2. Redacted Configuration Catalog Export (`#9029`)
- **Gap:** Proposed Slice 3 of `#9029` calls for redacted export; no export endpoint or UI download control exists.
- **Design:** Add `GET /configcatalog/export` in `ConfigurationCatalogResource.java` (with `IConfigurationCatalogAdaptor` + `TestConfigurationCatalogAdaptor` + `ConfigurationCatalogAdaptor` reusing `toEntries` masking and the same `q`/`category`/`sourceFile` filters and RBAC). Return JSON envelope `{ schemaVersion, exportedAt, entries }` with `Cache-Control: no-store`. Add an "Export redacted JSON" action in `ConfigurationCatalogSection.tsx` via `WebUI/src/main/ts/api/configcatalog.ts`. Update `admin-config-catalog.spec.js` and `product-docs/8.2/admin/configuration-catalog.md`.

### 3. Shared `visualCanvas/` Integration (`#8960`)
- **Gap:** PR `#8994` (`#8962`) shipped `WebUI/src/main/ts/visualCanvas/` (`canvasProtocol.ts`, `focusManagement.ts`, `viewportPresets.ts`, `index.ts`), but `git grep` shows **zero imports** in `WebUI/src/main/ts/`. Meanwhile `design/pageTemplateStylePreview.ts:61-63` duplicates the viewport presets from `visualCanvas/viewportPresets.ts:61-66`.
- **Design:** Make `visualCanvas/viewportPresets.ts` the single source of truth; wire `canvasProtocol.ts` (schema + origin validation) and `focusManagement.ts` (capture/restore focus across drawer/tablist/iframe transitions) into `design/PageTemplateStylePreviewPanel.tsx`, `design/PageTemplateLayoutEditor.tsx`, and `assembly/AssemblyHost.tsx`. Add unit tests covering bad-origin/bad-schema rejection and focus restore. Keep existing UI behavior unchanged (`product-docs`: N/A).

### 4. `CmsUi.tmx` Uncovered Passkey & Editor Keys (`#4530`)
- **Gap:** Exact XML parse of `origin/main:modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` shows:
  - **7 `perc.ui.login.modern@*` keys** missing all 20 non-`lou` ship-matrix locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`).
  - **2 `perc.ui.editor@*` keys** (`requires comment`, `section-1`) missing all 21 ship-matrix locales and **not** in open `#8949` (which covers the other 10 editor keys).
- **Design:** Translate all 7 × 20 + 2 × 21 = 182 segments preserving placeholders/ellipses, keep `lou` untouched on the 7 passkey keys, and add parity assertions in `modules/perc-i18n/src/test/java/com/percussion/i18n/`.

### 5. `DeveloperUi.tmx` `non-en == en-us` Prose Audit & Translation (`#1690`)
- **Gap:** `DeveloperUi.tmx` has **3,295 / 3,295** keys populated across all 21 ship-matrix non-`en-us` locales (0 missing keys!). The remaining quality gap is 60–114 `non-en == en-us` segments per real non-en locale (excluding `lou`'s 838 tracked in `#8942`).
- **Design:** Classify English-identical segments into intentional technical literals (API names, XML tags, URLs, product acronyms) vs. genuine translatable UI prose; translate the genuine prose across the 20 real non-en locales (leaving `lou` to `#8942`); add an integrity guard/allowlist in `PSDeveloperMessagesTmxParityTest.java` so future untranslated prose is caught.

### 6. Developer `localEditMode` Server-Side Lock Parity (`#1690`)
- **Gap:** Eight Developer detail panels still pass `localEditMode` to `DeveloperLockToolbar.tsx`:
  - `ActionMenuDetailPanel.tsx:1847`
  - `PipelineDetailPanel.tsx:8991`
  - `RelationshipTypeDetailPanel.tsx:1922`
  - `SearchDetailPanel.tsx:1262`
  - `SharedFieldGroupDetailPanel.tsx:1541`
  - `SiteDetailPanel.tsx:424`
  - `ViewDetailPanel.tsx:1446`
  - `WorkflowDetailPanel.tsx:731`
- **Design:** Audit each panel's backend object-lock capability; migrate panels whose backend supports server-side locks to real acquire/release/conflict handling, and explicitly document/keep client-only `localEditMode` with a test-pinned reason only where the server genuinely has no lock contract. Add/update Vitest suites for each migrated panel and `DeveloperLockToolbar.tsx`.

### 7. `REST-GAPS-01` DTO Tightening & Doc Drift (`#1690`)
- **Gap:** `WebUI/src/main/ts/api/developer/types.ts` still has 12 `designGaps?: DesignGapWire[]` fields (lines 192, 251, 298, 375, 410, 524, 1236, 1303, 1331, 1377, 1389, 1419) plus `contentTypeFieldRules.ts:84`, while `docs/ai-generated/tasks/developer-module-p0/review-followups-tech-debt.md` lags behind `designGaps.ts:19-24` (13 DTOs migrated).
- **Design:** Verify each backend DTO emits structured `{ code, message }` objects; narrow `DesignGapWire[]` to `DesignGap[]` (or normalize in the API boundary) for every confirmed DTO, update Vitest fixtures, and reconcile `review-followups-tech-debt.md`.

### 8. Deferred Stubbed `@Disabled` `sitemanage` Tests (`#4530`)
- **Gap:** Three empty placeholder test classes carry `@Disabled("stubbed ... batch failures")`:
  - `projects/sitemanage/src/test/java/com/percussion/foldermanagement/service/PSFolderServiceTest.java:6`
  - `projects/sitemanage/src/test/java/com/percussion/itemmanagement/web/service/PSItemRestServiceTest.java:6`
  - `projects/sitemanage/src/test/java/com/percussion/itemmanagement/web/service/PSItemWorkflowRestServiceTest.java:6`
- **Design:** Check git history for the original test methods before stubbing; restore meaningful unit tests (using Mockito/current JUnit 5 conventions without Spring context fragility) or document explicit adjudication and remove empty placeholders if superseded by newer test classes.
