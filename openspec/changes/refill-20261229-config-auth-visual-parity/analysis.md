# Analysis & Audit Trail — `refill-20261229-config-auth-visual-parity`

**Date:** 2026-12-29
**Baseline `origin/main`:** `023d4af2de` (`fix(developer): add DisplayFormat properties editor and invalid-folder warning (#9409) (#9458)`)
**Local worktree `HEAD`:** `67946bb32e` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)
**Actionable backlog before refill:** 10
**Issues filed:** **10** (`#9480`–`#9489`) — stopped at 10 genuine, non-overlapping FAT slices instead of inventing filler to hit 14.

**Open PRs at audit time (NOT duplicated):**
- PR `#9479` (`fix/issue-9450-realm-bean-identity-collision` — issue `#9450`)
- PR `#9478` (`fix/issue-9305-tomcat-connector-toxml-static-map` — issue `#9305`)
- PR `#9476` (`fix/issue-9374-webui-hygiene-canvas-bridge` — issue `#9374`; covers `ConfigurationCatalogSection.tsx` raw `<table>` `config-history-table`, `EditorHost`, `ChildTableWidget`, `TableFieldWidget`, and `canvasSenderBridge.test.ts`)
- PR `#9475` (`fix/issue-9373-adjudicate-batch4-disabled-tests` — issue `#9373`)
- PR `#9474` (`fix/issue-9404-assembly-unsaved-drawer` — issue `#9404`)
- PR `#9472` (`fix/issue-9372-adjudicate-disabled-tests-batch3` — issue `#9372`)
- PR `#9471` (`fix/issue-9403-translations-panel-assembly` — issue `#9403`)
- PR `#9470` (`fix/issue-9366-named-scoped-scim-tokens` — issue `#9366`)
- PR `#9469` (`fix/issue-9370-cross-region-duplicate` — issue `#9370`)
- PR `#9468` (`fix/issue-9282-batch-e-disabled-tests` — issue `#9282`)
- PR `#9467` (`fix/issue-9459-config-catalog-abort-noise` — issue `#9459`)
- PR `#9411` (`docs/refill-20261228-config-auth-visual-dev` — prior refill draft filing `#9397`–`#9410`)
- PR `#9375` (`docs/refill-20261227-config-auth-visual-search` — prior refill draft filing `#9357`–`#9374`)
- PR `#9330` (`docs/refill-20261227-config-auth-canvas-tests` — prior refill draft filing `#9314`–`#9329`)

---

## 1. Reconciliation of Prior Refill Drafts (`refill-20261227-*` & open PR `#9411`) vs `origin/main` (`023d4af2de`)

Recent merges landed on `origin/main` since `refill-20261228-config-auth-visual-dev` (`d395527a3e`):
- `#9409` / PR `#9458`: DisplayFormat properties editor and `invalidFolderFieldNames` warning (at `origin/main` HEAD `023d4af2de`)
- `#9365` / PR `#9460`: SCIM 2.0 `POST /.search` & Enterprise User extension
- `#9406` / PR `#9457`: `PageStyleOverridesPanel` bidirectional selection/hover sync
- `#9405` / PR `#9439`: `canvasProtocol` inline-commit / inline-ack / drop-target / drop
- `#9399` / PR `#9442`: Read-only discovery for DTS realm/Tomcat users & remaining `system/config` routing files (bean collision follow-up `#9450` in open PR `#9479`)
- `#9430` / PR `#9461`: Disambiguate repeated nested Jetty `<New>` elements
- `#9410` / PR `#9440`: Developer DisplayFormat `groupingType` & column data-type indicators
- `#9408` / PR `#9434`: Developer Extensions `resourceLocations`/`suppliedResources`/`requiredApplications`/`restoreRequestParamsOnError`
- `#9407` / PR `#9427`: Developer Sites HTML injection, jQuery overrides, protocol & default document
- `#9398` / PR `#9429`: Read-only CMS Jetty runtime, Artemis MQ, rewrite & JAAS configs
- `#9397` / PR `#9425`: Configuration Catalog schema-driven editor controls & constraint metadata
- `#9276` / PR `#9435`: AuthReadiness SAML cert expiry & OIDC health checks
- `#9275` / PR `#9424`: SCIM `attributes`/`excludedAttributes` projection on GET/search
- `#9319` / PR `#9437`: WebAuthn attestation & AAGUID policy + passkey metadata UX
- `#9364` / PR `#9444`: SAML persisted `metadataUrl` & scheduled background metadata refresh
- `#9369` / PR `#9420`: `AssemblyHost` revision restore/promote & force check-in
- `#9324` / PR `#9455`: `system/src/test` Batch 3 `@Disabled` adjudication (17 residuals in `#9451`)
- `#9371` / PR `#9448`: `CMLight-Main-cactus-tests` Batch 2 `@Disabled` adjudication
- `#9328` / PR `#9395`: `extensions-workflow` 11 `@Disabled` tests
- `#9327` / PR `#9394`: `sitemanage` Batch G `@Disabled` tests
- `#9326` / PR `#9392`: `sitemanage` Batch F `@Disabled` tests
- `#9358` / PR `#9391`: Config catalog browse filter pills
- `#9360` / PR `#9393`: Developer View write/edit parity
- `#9376` / PR `#9390`: Mock SAML IdP EncryptedAssertion variants E2E

*(None of these shipped items were re-filed.)*

---

## 2. Epic `## Planned children`, `specs/*/tasks.md` & `#000-unified-ui-plan` Check

- **Epic `## Planned children`:** `#4530` already has all 3 bullets struck through (`#7879`, `#7891`, `#4968`/`#6580`); `#9029`, `#8977`, `#8960`, `#1690` have no `## Planned children` section. No epic body edits required.
- **`specs/*/tasks.md` (24 total):** 20 specs have **0** unchecked items. Only 4 specs have unchecked items (**8 total — ALL human-QA / UAT / release-manager gates**):
  - `specs/989-react-cui-widget-builder/tasks.md` (2/68): `T056a` (`#6083`), `T056c` (`#6087`).
  - `specs/992-react-content-explorer/tasks.md` (3/143): `T084` (`#6093`), `T087` (`#6148`), `T090` (`#6149`).
  - `specs/997-developer-workbench-parity/tasks.md` (2/12): `T009` (`#8831`), `T011`.
  - `specs/998-visual-page-template-editor/tasks.md` (1/24): `T024` (`#8971`).
- **`docs/ai-generated/tasks/#000-unified-ui-plan/`:** `ui-layer-inventory.md` **0/0** unchecked; `unified-ui-plan.md` **1/10** unchecked (`line 122`: manual smoke sign-off — human gate).

---

## 3. Per-Epic Findings vs `origin/main` (`023d4af2de`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **`ConfigurationCatalog.java` (1,447 lines):** **156** unique `def(...)` entries (`server.properties`: 129, `config.xml`: 27; `ADMIN`: 129, `DEVELOPER`: 27; `restartRequired=true`: 78; `secret=true`: 1). Data types: `boolean` 59, `integer` 44, `string` 38, `list` 9, `long` 4, `path` 2. **48/48** numeric keys in `NUMERIC_RULES`; **13/38** strings in enum rules.
  - `system/config/server.properties`: **121/121** active keys mapped (0 unmapped).
  - `system/config/Default/server.properties`: **104/104** active keys mapped (0 unmapped).
  - Minor bug: `list` case at `ConfigurationCatalog.java:851` rejects `\n`/`\r` but not `\0` (unlike `rejectLineBreaks()` at line 1413).
- **`ReadOnlyConfigDomains.java` (6,991 lines):** **49** `SOURCE_*` constants, **17** `CATEGORY_*` constants, **64** distinct filename literals.
  - Unmapped operator-facing DTS & CMS `secure` webapp files: `perc-context.properties` (6 services), `perc-form-processor.properties` (`recaptcha.secret`), `perc-email.properties` (membership + CMS secure; `email.password`), `perc-membership-services.properties`, `cacheManage.properties` (`cacheMgr.password`), `perc-metadata-services.properties`, `perc-polls-services.properties`, `perc-encryption.properties`, `perc-secured-sections.properties` (`ldap.manager.password`) → **Filed as `#9480`**.
- **`ConfigurationCatalogResource.java` (613 lines):** 9 endpoints shipped; missing `POST /configcatalog/{key}/reset` → **Filed as `#9481`**; missing `GET /configcatalog/facets` and server-side `modifiedOnly`/`pendingRestart`/`readOnly`/`visibility` filters → **Filed as `#9482`**.
- **`ConfigurationCatalogSection.tsx` (2,342 lines):** `CATEGORIES` (22) & `SOURCE_FILES` (65) currently match Java but are manually duplicated (stale comment line 57 says 152 vs 156) → replaced by `#9482`. `list` keys (9) use plain `<input type="text">` at lines 2155–2213 → **Filed as `#9483`**. Raw `<table>` `config-history-table` at line 2273 is already in open PR `#9476` / `#9374` (excluded).

### `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0, Passkeys, SCIM 2.0)
- **REST inventory:** **73** endpoints across 10 resources (`AuthMfaResource` 16, `AuthProfileResource` 3, `AuthReadinessResource` 6, `ScimAdminResource` 5, `ScimBulkResource` 1, `ScimDiscoveryResource` 5, `ScimUsersResource` 7, `ScimGroupsResource` 7, `SsoAccountLinksResource` 2, `SsoIdpConfigsResource` 11).
- **Verified already implemented (NOT gaps):** SAML SLO & OIDC Back-Channel / RP-Initiated Logout (`SsoSingleLogoutService.java`), SCIM PATCH/filter/`changePassword`/`sortBy`/`If-Match`/Bulk/`POST /.search`/`EnterpriseUser`/GET projection, WebAuthn discoverable/`userHandle`/conditional UI/`userVerification:"required"`/signCount check, and all 57 `SsoIdpConfig` fields mapped in TS/UI.
- **Verified gaps:**
  - `PSAuthReadinessService.java:170-260` / `PSSsoProviderReadinessInput.java:35-65` lack SAML **SP** primary/secondary signing & encryption cert expiry and scheduled metadata-refresh error/staleness checks → **Filed as `#9484`**.
  - `SsoIdpSection.tsx:550-554` has no UI `<select>` for `ssoServiceBinding` / `sloServiceBinding`; `SsoIdpConfig.java:207,239,257` lacks `clearSigningKeypair` → **Filed as `#9485`**.
  - `ScimUsersResource.java` & `ScimGroupsResource.java` lack `If-None-Match` → `304 Not Modified` on `GET /{id}` and `attributes`/`excludedAttributes` projection on `POST`/`PUT`/`PATCH` → **Filed as `#9486`**.

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Host parity:** All **7/7** `Editor*Panel` and **6/6** `Editor*Dialog` components are mounted in both `EditorHost.tsx` and `AssemblyHost.tsx`.
- **Spec 998:** 23/24 `[x]` (`T024` human QA in `#8971`); `cm1-parity-gap-matrix.md` has 0 Missing rows.
- **Verified gaps:**
  - `canvasProtocol.ts:154-166`: all 5/5 `canvas->host` types wired, but **3/4** `host->canvas` types (`host/select`, `host/hover`, `host/viewport`) are silently dropped at `canvasSenderBridge.ts:845` → **Filed as `#9487`**.
  - `assembly/PageRegionOverridesPanel.tsx` lacks a widget properties / `cssClass` inspector for unlocked page regions (`pageLayoutOverrides.ts:607`) → **Filed as `#9488`**.
  - `design/` Template Layout Editor has only internal `cloneWidgetItem` (`pageTemplateLayoutModel.ts:43,88,856,2097`) with no user-facing duplicate or copy/paste workflow → **Filed as `#9489`**.

### `#1690` — Developer Module
- Core REST DTOs (`DisplayFormat`, `DisplayFormatColumn`, `DisplayFormatProperty`, `Extension*`, `SearchDef`, `ViewDef`, `Site`, `ActionMenu`, `RelationshipType`, `ItemFilter`, `KeywordSummary`, `LocaleDetail`, `SlotDetail`, `TemplateDetail`, `AutoTranslationRow`) are essentially 100% covered on `origin/main` after `#9359`, `#9360`, `#9407`, `#9408`, `#9410`, and `#9458`. No new filler slices created.

### `#4530` — Content Explorer, Hygiene, TMX & `@Disabled` Debt

**Verified TMX Tallies (`origin/main` @ `023d4af2de`):**
| File | Total `<tu>` | Empty `<seg>` | Missing Non-Explorer (21 locales) | Notes |
|---|---:|---:|---:|---|
| `CmsUi.tmx` | 6,339 | 0 | **0** | `fr-ca`: 5/6,339; explorer keys tracked in `#8486`/`#8487` |
| `DeveloperUi.tmx` | 3,328 | 0 | **0** | `fr-ca`: 27/3,328 |
| `SystemResources.tmx` | 645 | 0 | **0** | `fr-ca`: 7/645 |

**Verified WebUI Hygiene (`origin/main` @ `023d4af2de`):**
- `window.alert`/`confirm`/`prompt`: **0**
- `console.log(`: **0**
- `TODO`/`FIXME`: **0**
- Hardcoded `aria-label="..."`: **0**
- Hardcoded `placeholder="..."`: **11** (all technical examples in `SsoIdpSection.tsx:1645-1885`)
- Raw `<table>` in TSX (excl. `CatalogTable`): **4** (`ConfigurationCatalogSection.tsx:2273`, `EditorHost.tsx:9731`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87` — **all 4 inside open PR `#9476` / `#9374`**)
- Zero-test-ref active TS/TSX modules (1,124 scanned vs 1,359 test files, excl. `index`/`types`/`messages`/`main`): **6** (`canvasSenderBridge.ts` in PR `#9476`, 2 `*Messages.ts`, 3 `*.styles.ts`).

**Verified Active `@Disabled` / `@Ignore` Debt (`origin/main` @ `023d4af2de`):**
**95** actual line-start annotations (103 raw grep hits; 8 comments/Javadoc/string literals excluded):
- `system/src/test/legacy-batch3-9324/`: **17** (14 files) — tracked by open `#9451`
- `system/src/test/java/`: **31** (27 files) — 10 external-only live server/DB + 17 replaced/infra/sample/non-hermetic
- `modules/CMLight-Main-cactus-tests`: **24** (19 files) — Batches 3 & 4 in open PRs `#9472` (`#9372`) & `#9475` (`#9373`)
- `projects/sitemanage`: **12** (11 files) — Batch E in open PR `#9468` (`#9282`)
- Small modules: **11** (9 modules) — tracked by open `#9329` (`#9465`/`#9466`/`#9396` residuals)

---

## 4. Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Read-only DTS & CMS `secure` webapp `conf/perc` / `WEB-INF` properties | `#9029` | **Filed** | `#9480` |
| One-click Reset to Default + `RESET` audit + `\0` list validation | `#9029` | **Filed** | `#9481` |
| Server-driven facets & server-side browse filtering | `#9029` | **Filed** | `#9482` |
| Schema-driven multi-token / chip editor for `list` keys | `#9029` | **Filed** | `#9483` |
| AuthReadiness SAML SP cert expiry & metadata-refresh health | `#8977` | **Filed** | `#9484` |
| SAML manual binding `<select>` & `clearSigningKeypair` lifecycle | `#8977` | **Filed** | `#9485` |
| SCIM 2.0 `If-None-Match` (304) & mutation projection | `#8977` | **Filed** | `#9486` |
| Wire `host/select`, `host/hover`, `host/viewport` in `canvasSenderBridge.ts` | `#8960` | **Filed** | `#9487` |
| Unlocked-region widget properties & `cssClass` inspector in `AssemblyHost` | `#8960` | **Filed** | `#9488` |
| Template Layout Editor (`design/`) widget duplicate & copy/paste | `#8960` | **Filed** | `#9489` |
| `ConfigurationCatalogSection.tsx:2273` `config-history-table` raw `<table>` | `#9029` | Excluded (open PR) | PR `#9476` / `#9374` |
| Admin trusted MFA devices inspect & revoke | `#8977` | Excluded (open) | `#9402` |
| AuthReadiness SCIM bearer token expiry | `#8977` | Excluded (open) | `#9433` |
| SAML failed refresh `metadataUrl` reconciliation | `#8977` | Excluded (open) | `#9449` |
| Small-module `@Disabled` batch (`DispatchTemplateUtilTest`, `PSCalendarMonthModelTest`, etc.) | `#4530` | Excluded (open) | `#9329` (plus `#9465`/`#9466`/`#9396`) |
| `system/src/test/legacy-batch3-9324/` (17 annotations) | `#4530` | Excluded (open) | `#9451` |
| `cactus-tests` Batches 3 & 4, `sitemanage` Batch E | `#4530` | Excluded (open PR) | `#9472`, `#9475`, `#9468` |
| `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **Developer Controls `deprecated` / `deprecatedReplacement` badge** (carried forward from open PR `#9411`; verify after PR `#9411` settles).
- **`system/src/test/java/` remaining 31 `@Disabled`** (mostly external-only live DB/server or replaced tests; requires triage of which few can become hermetic without duplicating `#9451`).
- **Minor `#8977` polish items:** OIDC Front-Channel Logout, SAML claim-mapping preview parity (`SsoIdpConfigAdaptor.java:1046-1049`), WebAuthn `userHandle` cross-check (`PSPasskeyService.java:267-285`), AuthReadiness report JSON/CSV export.
- **Minor `#9029` polish items:** Read-only summaries for `perc-webdefault.xml` / `tomcat11/conf/web.xml` and optional `modules/perc-toolkit/.../rxconfig/` files (`clientproxy.properties`, `dispatcher.properties`); multi-format catalog export (`.properties` / CSV).
- **11 technical-example `placeholder="..."` strings** in `SsoIdpSection.tsx:1645-1885`.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Wave 1 Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
