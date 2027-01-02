# Analysis & Audit Trail — `refill-20261230-config-auth-visual-explorer`

**Date:** 2026-12-30
**Baseline `origin/main`:** `a6a928de0c` (`fix(codeql): java/xxe in system PSSoapRequest test helper (runtime_fix_and_test) (#9640)`)
**Local worktree `HEAD`:** `88a382bd9e` (12 commits behind `origin/main`; all code, TMX, hygiene, and test-debt verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)
**Actionable product backlog before refill:** 6
**Issues filed:** **17** (`#9653`–`#9669`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

**Open PRs at audit time (NOT duplicated):**
- PR `#9639` (`cluster/night-issue-20261230-codeql-xxe`) — CodeQL XXE cluster
- PR `#9645` (`fix/issue-9634-admin-auth-factor-inspector-404` — issue `#9634`)
- PR `#9647` (`fix/issue-9635-assembly-richtext-asset-fresh-cell` — issue `#9635`)
- PR `#9649` (`fix/issue-9584-template-region-css-migration` — issue `#9584`)
- PR `#9650` (`fix/issue-9563-oidc-frontchannel-logout` — issue `#9563`)
- PR `#9652` (`fix/issue-9625-legacy-soap-region-rename` — issue `#9625`)

---

## 1. Reconciliation of Prior Refill (`refill-20261229-config-auth-visual-polish`) vs `origin/main` (`a6a928de0c`)

Of the 16 issues filed in `refill-20261229-config-auth-visual-polish` (`#9558`–`#9573`):
- **Merged on `origin/main` (9):**
  - `#9558` — `8c9df76036` (PR `#9578`, config catalog export filter parity & CSV/`.properties`)
  - `#9559` — `f714e10beb` (PR `#9579`, read-only discovery for webapp defaults, Tomcat 11 `web.xml`, IIS connector, `sys_macros.xml`)
  - `#9560` — `56f0cbfe3b` (PR `#9596`, replace native reset `window.confirm` with in-app dialog)
  - `#9561` — `d548bf33d6` (PR `#9581`, `.properties` import dry-run diff & apply)
  - `#9562` — `6b3c713114` (PR `#9602`, modularize `ConfigurationCatalogSection.tsx` + panel Escape/focus; follow-up `#9605`/`07f0afeefc`)
  - `#9570` — `7245fe6a9e` (PR `#9585`, template layout region rename)
  - `#9571` — `ffb45e81b8` (PR `#9586`, inline rich-text managed page/asset link & image picker; still open pending QA follow-up `#9635` / PR `#9647`)
  - `#9572` — `d0313c6c35` (PR `#9601`, template layout focus restoration)
  - `#9573` — `7b7b4ab6dc` (PR `#9589`, unlocked-region widget copy/paste parity)
- **Still open / NOT duplicated (7 + `#9571` QA residual):**
  - `#9563` (PR `#9650`), `#9564` (branch exists locally), `#9565`, `#9566`, `#9567`, `#9568`, `#9569`, `#9571`
- **Other notable merges since `cd875ed2db`:**
  - `#9400` (`0d4bddecee`, admin per-user account policy & MFA cohort), `#9401` (`ef1bb5b4c5`, admin SSO account links inspect/force-unlink), `#9436` (`e3c925e96e`, WebAuthn attestation trust anchors), `#9451` (`23c5639722`, restored Batch-3 tests on hermetic H2 harness), `#9484` (`1a0a455a27`), `#9485` (`0b2503077b`), `#9486` (`ccc9917976`), `#9489` (`65e649155f`), `#9512` (`ee82548823`), `#9522` (`263dca3cec`), `#9533` (`95ea87394c`), `#9534` (`0206621ecc`), `#9547` (`293532d8be`), `#9582` (`48e19988d7`), `#9588` (`31ce1bb024`), `#9604` (`c3a6cc9bf1`), `#9605` (`07f0afeefc`), `#9325` (`012cb718e8`), `#9329` (`7dcb2dbc62`), FastForward EI Publish Now alias (`e403cb073a`), `#9619` (`59f1a2fba6`, XSS-through-DOM in `richTextCommands`).

---

## 2. Epic Checklists, `specs/*/tasks.md` & `#000-unified-ui-plan`

- **Parent epic checklists:** `#8960` already has all 10 completed child bullets (`#8961`–`#8970`) struck through (`- [x] ~~...~~`) and only `#8971` (T024 human QA gate) open. `#9029`, `#8977`, `#4530`, `#1690` have 0 checklist lines. No epic body edits were required.
- **`specs/*/tasks.md` (24 total):** **0 / 8** unchecked items are coding vertical slices; all 8 remain human-QA / candidate-build / release-manager gated:
  - `specs/989-react-cui-widget-builder/tasks.md`: 2 (`T056a` `#6083`, `T056c` `#6087`)
  - `specs/992-react-content-explorer/tasks.md`: 3 (`T084` `#6093`, `T087` `#6148`, `T090` `#6149`)
  - `specs/997-developer-workbench-parity/tasks.md`: 2 (`T009`, `T011`)
  - `specs/998-visual-page-template-editor/tasks.md`: 1 (`T024`, `#8971`)
- **`docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122`:** 1 unchecked item (Home manual smoke sign-off artifact — human QA).

---

## 3. Verified Repository Metrics (`origin/main` @ `a6a928de0c`)

**TMX Counts:**

| File | Total `<tu>` | Locales | Empty `<seg>` | `fr-ca` present / missing | Other 22 locales |
|---|---:|---:|---:|---|---|
| `CmsUi.tmx` | 6,428 | 23 | **0** | 5 / 6,423 | `en-us` & `lou`: 0 missing; 20 others: 632–859 missing (all `perc.ui.explorer@*`, `#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,334 | 23 | **0** | 27 / 3,307 | All 22 others complete (0 missing) |
| `SystemResources.tmx` | 645 | 23 | **0** | 7 / 638 | All 22 others complete (0 missing) |

`CmsUi.tmx` non-`en-us`/`fr-ca` missing counts: `bn`:859, `te`:857, `hi`:845, `zh-tw`:816, `ar`/`he`/`ja-jp`/`uk`/`zh-cn`:812, `ru`:811, `fr`:798, `es`:784, `it`/`nb`/`nl`/`pl`/`pt`/`sv`/`tr`:750, `de`:632.

**WebUI Production Hygiene (`WebUI/src/main/ts/`, 1,134 prod TS/TSX, 464 TSX; tests & `.d.ts` excluded):**
- `window.alert(`: **0** | `window.prompt(`: **0** | `console.log(`: **0** | `TODO`/`FIXME`: **0**
- `window.confirm(`: **2** — `ConfigurationCatalogSection.tsx:1221` (`detailDirty`), `:1236` (`importDirty`) -> **filed as `#9656`**
- Raw `<table` in `.tsx`: **4** — `ScimProvisioningSection.tsx:359` (no `aria-label`, open `#9569`); `CatalogTable.tsx:317` (wired); `ChildTableWidget.tsx:64` (`aria-label={table.displayName}`); `TableFieldWidget.tsx:93` (`aria-label`/`aria-labelledby`)
- Hardcoded `aria-label="..."`: **0**
- Hardcoded `placeholder="..."`: **11** — all technical protocol/URI examples in `SsoIdpSection.tsx:1917,1927,1937,1945,1955,1965,1974,2166,2209,2219,2230`

**Active `@Disabled` / `@Ignore` Java Debt (`*.java`, line-start):**
**29** total (down from 57 on 2026-12-29):
- `legacy-batch3-9324/`: **12** (tracked by open `#9636`)
- `system/src/test/java/` external-only (`"External-only: requires a live Rhythmyx..."`): **11** (10 classes; `PSTemplateSlotTest.java:136,187` has 2)
- `system/src/test/java/` `"Temporarily disabled"`: **4** (`PSDatabaseDeliveryHandlerTest.java:43`, `PSManagedLinkDaoTest.java:37`, `PSObjectLockServiceTest.java:34`, `PSNotificationServiceTest.java:34`) -> **filed as `#9669`**
- `modules/CMLight-Main-cactus-tests/`: **2** (`PSPageServiceTest.java:471,536`)

**Playwright E2E check for recently shipped issues:**
- `#9400`, `#9401`, `#9558`, `#9559`, `#9560`, `#9561`, `#9570`, `#9571`, `#9572`, `#9573`, `#9588` all touched `.spec.js` files.
- Only **`#9562`** (panel Escape/focus after modularizing `ConfigurationCatalogSection`) lacked a Playwright `.spec.js` update -> **folded into `#9656`**.

---

## 4. Per-Epic Findings & Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Role-aware read-only UI for Designer callers (`ConfigurationCatalogFacets.canEdit`) | `#9029` | **Filed** | `#9653` (`ConfigurationCatalogFacets.java:43-49`, `ConfigurationCatalogAdaptor.java:488-521,2167`) |
| Catalog table sorting, pagination & result-count summary | `#9029` | **Filed** | `#9654` (`CatalogEntriesTable.tsx:46-186`, `ConfigurationCatalogResource.java:114-149`) |
| Bulk reset-to-default (dry-run preview & apply) | `#9029` | **Filed** | `#9655` (`ConfigurationCatalogResource.java:863-890`) |
| Replace remaining 2 `window.confirm()` calls + `#9562` Escape/focus E2E + doc drift | `#9029` | **Filed** | `#9656` (`ConfigurationCatalogSection.tsx:1221,1236`, `configuration-catalog.md:137,336,368`) |
| Admin active SSO session inspection & force sign-out everywhere | `#8977` | **Filed** | `#9657` (`PSSsoSessionRegistration.java:37-68`, `IPSSsoStateStore.java:187-217`, `AuthReadinessPanel.tsx:1016-1648`) |
| HA/clustered SLO: DB-backed OIDC back-channel logout `jti` replay & SAML pending logout | `#8977` | **Filed** | `#9658` (`SsoSingleLogoutService.java:180,189,475-496,1228-1229,1539-1554`) |
| OIDC `private_key_jwt` zero-downtime key rollover & AuthReadiness cert expiry check | `#8977` | **Filed** | `#9659` (`PSAuthReadinessService.java:503-506`, `SsoSpJwksPublisher.java:75-84`, `SsoIdpConfigsResource.java:295-366`) |
| SCIM 2.0 deprovisioned-user registry visibility & Admin reactivation/cleanup | `#8977` | **Filed** | `#9660` (`ScimDeactivationStore.java:40-53`, `ScimAdminResource.java:44-141`) |
| `AssemblyHost` persisted page template switching with region-override warning | `#8960` | **Filed** | `#9661` (`AssemblyHost.tsx:8808-8827`, `editorPageTemplate.ts:107-112`, `PSPageTemplateService.java:49-69`) |
| `PageTemplateMetadataPanel` live theme/region preview + dirty-state guard | `#8960` | **Filed** | `#9662` (`PageTemplateMetadataPanel.tsx:130-241,430-456`) |
| `PageTemplateLayoutPanel` search/filter & direct editor-to-metadata/sites links | `#8960` | **Filed** | `#9663` (`PageTemplateLayoutPanel.tsx:471-655`, `PageTemplateLayoutEditor.tsx`) |
| `AssemblyCompareHost` one-click draft vs. published revision preset | `#8960` | **Filed** | `#9664` (`AssemblyCompareHost.tsx:131-158,549-585`, `active-assembly.md:748-773`) |
| `RichTextToolbar` block-format parity (`P`/`H2`/`H3`/`H4`, blockquote, unlink) | `#8960` | **Filed** | `#9665` (`RichTextToolbar.tsx:111-145,324-361`) |
| Populate `assignmentType` & `publishableType` in `POST /rest/explorer/identity/batch` | `#4530` | **Filed** | `#9666` (`ItemIdentity.java:72,78,135-147`, `ContentExplorerShell.tsx:1296-1315`) |
| CSV export for Search Results & View Results | `#4530` | **Filed** | `#9667` (`detailCsvExport.ts:20-58`, `SearchPanel.tsx`, `ViewResultsPanel.tsx`) |
| Custom URL saved-search view routing ("Open in Views") & dead message cleanup | `#4530` | **Filed** | `#9668` (`SearchPanel.tsx:209-214,2081-2088,2391-2470`, `messages.ts:1164-1165`) |
| Adjudicate & restore remaining 4 `"Temporarily disabled"` system tests | `#4530` | **Filed** | `#9669` (`PSDatabaseDeliveryHandlerTest`, `PSManagedLinkDaoTest`, `PSObjectLockServiceTest`, `PSNotificationServiceTest`) |
| OIDC front-channel logout, SAML claim preview, WebAuthn `userHandle`, AuthReadiness export, IdP ordering, IdP bundle, SCIM table a11y | `#8977` | Excluded (open) | `#9563`/PR `#9650`, `#9564`–`#9569` |
| Remaining 12 `legacy-batch3-9324/` archived tests | `#4530` | Excluded (open) | `#9636` |
| Explorer `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |
| Developer module (`#1690`) CRUD panels | `#1690` | Excluded (shipped) | `specs/997-developer-workbench-parity/contracts/gap-matrix.md` has 0 `Missing` rows |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **Minor `#1690` residual (too small for a FAT slice):** `Extension.java:81` / `extensionsApi.ts:92` `jexlExtension` boolean is rendered in `ExtensionsPanel.tsx:52` but not in `ExtensionDetailPanel.tsx`.
- **Minor legacy/non-runtime config files not indexed in `ReadOnlyConfigDomains.java`:** `isapi_redirect.properties` (5-line Windows-only IIS bootstrap), `system/config/macros.xml` (2-entry legacy file; `sys_macros.xml` already covered), `Navigation.properties` (content-type mapping), `tomcat11/conf/catalina.policy` (obsolete under Java 25).
- **Local JSON persistence vs HA:** `ScimDeactivationStore.java`, `ScimConfigStore.java`, and `SsoAccountLinkService.java` persist under `rxconfig/` as local JSON files rather than DB tables — candidate for a dedicated HA storage epic if multi-node deployments prioritize SCIM/link consistency.
- **`fr-ca` TMX translation backfill** (6,423 `CmsUi` + 3,307 `DeveloperUi` + 638 `SystemResources` missing) — only if `fr-ca` becomes a target ship locale.
- **11 technical-example `placeholder="..."` strings** in `SsoIdpSection.tsx:1917-2230`.
- **2 legacy-cactus `@Disabled` tests** in `modules/CMLight-Main-cactus-tests/src/test/legacy-cactus/com/percussion/pagemanagement/service/PSPageServiceTest.java:471,536`.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
