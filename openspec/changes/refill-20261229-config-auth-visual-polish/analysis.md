# Analysis & Audit Trail — `refill-20261229-config-auth-visual-polish`

**Date:** 2026-12-29
**Baseline `origin/main`:** `cd875ed2db` (`feat(WebUI): schema-driven chip editor for list config keys (#9483) (#9541)`)
**Local worktree `HEAD`:** `07db7cee3c` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)
**Actionable product backlog before refill:** 7
**Issues filed:** **16** (`#9558`–`#9573`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

**Open PRs at audit time (NOT duplicated):**
- PR `#9557` (`fix/issue-9477-editor-table-field-stubs` — issue `#9477`)
- PR `#9556` (`fix/issue-9325-disabled-tests-batch4` — issue `#9325`; includes `PSExtensionHandlerHandlerTest.java`, `PSTextConverterTest.java`, `PSActionSetRequestHandlerTest.java`, `PSContentItemDependencyTreeTest.java`, `RxFileManagerTest.java`, `PSUrlUtilsTest.java`)
- PR `#9554` (`fix/issue-9473-review-revert-fallback` — issue `#9473`)
- PR `#9553` (`fix/issue-9485-saml-binding-clear-signing` — issue `#9485`)
- PR `#9552` (`fix/issue-9522-region-cssclass-render` — issue `#9522`)
- PR `#9551` (`fix/issue-9484-saml-sp-cert-metadata-readiness` — issue `#9484`)
- PR `#9550` (`fix/issue-9436-webauthn-attestation-trust` — issue `#9436`)
- PR `#9549` (`fix/issue-9535-saml-handleacs-complexity` — issue `#9535`)
- PR `#9548` (`fix/issue-9533-ha-sso-state-store` — issue `#9533`)
- PR `#9546` (`fix/issue-9329-restore-disabled-small-modules` — issue `#9329`)
- PR `#9545` (`fix/issue-9536-widget-property-trailing-tokens` — issue `#9536`)
- PR `#9543` (`fix/issue-9489-template-layout-duplicate-paste` — issue `#9489`)

---

## 1. Reconciliation of Prior Refill (`refill-20261229-config-auth-visual-parity`) vs `origin/main` (`cd875ed2db`)

Of the 10 issues filed in `refill-20261229-config-auth-visual-parity` (`#9480`–`#9489`):
- **Merged on `origin/main` (6):**
  - `#9480` — commit `87a29b9369` (`ReadOnlyConfigDomains.java:158,2022,6028-6539`, `ConfigurationCatalogSecureWebapp9480Test.java`, `product-docs/8.2/admin/configuration-catalog.md:831,1066-1067`)
  - `#9481` — commit `6d6ba75a91` (`ConfigurationCatalogResource.java:712-761`, `ConfigurationCatalogAdaptor.java:1462-1527`, `ConfigurationCatalog.java:860,884,902`; introduced `window.confirm()` at `ConfigurationCatalogSection.tsx:1402`, filed as `#9560`)
  - `#9482` — commit `f9d9d4ff8c` (`ConfigurationCatalogResource.java:84-223`, `ConfigurationCatalogFacets.java:26`, `ConfigurationCatalogFacetsTest.java`)
  - `#9483` — commit `cd875ed2db` (`ConfigurationCatalogSection.tsx:326-441,467`, `product-docs/8.2/admin/configuration-catalog.md:165-184`)
  - `#9487` — commit `0008f07d66` (PR `#9494`; all 9 `canvasProtocol.ts` message types wired in `canvasSenderBridge.ts` & `canvasHostBridge.ts`)
  - `#9488` — commit `e5d4e874a9` (PR `#9523`; unlocked-region widget properties & `cssClass` inspector in `AssemblyHost`)
- **Still open / in progress (4, NOT duplicated):**
  - `#9484` (PR `#9551`), `#9485` (PR `#9553`), `#9486` (open), `#9489` (PR `#9543`)
- **Also merged since previous refill:**
  - `#9508` — commit `d23e872b88` (PR `#9521`; Developer Controls `deprecated` / `deprecatedReplacement` badge)
  - `#9507` — commit `07db7cee3c` (PR `#9528`; hermetic H2/Spring harness pilot)
  - `#9433` — commit `e342bd1122` (PR `#9539`; AuthReadiness SCIM bearer token expiry check)
  - `#9449` — commit `24c10105df` (PR `#9500`; SAML failed refresh reconciliation)
  - `#9509` — commit `a11d314e82` (PR `#9510`; `confirmDiscardForLeave` epoch guard)
  - `#9518` — commit `0ec547508a` (PR `#9526`; `PSTrustedLocalDtdEntityResolver` decouple open path)

---

## 2. Epic Checklists, `specs/*/tasks.md` & `#000-unified-ui-plan`

- **Epic `#8960` body updated:** Child issues `#8961`–`#8970` were all verified `CLOSED [COMPLETED]` on GitHub, yet remained `- [ ]` in `#8960`. All 10 bullets were checked and struck through (`- [x] ~~#8961 — ...~~ *(completed/closed)*`). `#8971` (`T024`, human QA gate) remains `- [ ]`.
- **Other epics:** `#9029`, `#8977`, `#1690` have no `## Planned children` checklist; `#4530` already had all 3 planned bullets struck through.
- **`specs/*/tasks.md` (24 total):** **0 / 8** unchecked items are coding vertical slices; 20 specs have 0 unchecked items:
  - `specs/989-react-cui-widget-builder/tasks.md`: 2 (`T056a`, `T056c`) — human-QA gated
  - `specs/992-react-content-explorer/tasks.md`: 3 (`T084`, `T087`, `T090`) — human-QA / candidate-build / GA release-manager gated
  - `specs/997-developer-workbench-parity/tasks.md`: 2 (`T009`, `T011`) — human-QA trial matrix gated
  - `specs/998-visual-page-template-editor/tasks.md`: 1 (`T024`, `#8971`) — human-QA parity sign-off gated
- **`docs/ai-generated/tasks/#000-unified-ui-plan/`:** `unified-ui-plan.md:122` has 1 unchecked item (Home manual smoke sign-off artifact — human QA). `ui-layer-inventory.md:251` notes 2 legacy JSP stubs only.

---

## 3. Verified Repository Metrics (`origin/main` @ `cd875ed2db`)

**TMX Counts:**

| File | Total `<tu>` | Locales | Empty `<seg>` | `fr-ca` present / missing | Other 22 locales |
|---|---:|---:|---:|---|---|
| `CmsUi.tmx` | 6,382 | 23 | **0** | 5 / 6,377 | `en-us` & `lou`: 0 missing; 20 others: 632–859 missing (all Explorer keys, `#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,330 | 23 | **0** | 27 / 3,303 | All 22 others complete (0 missing) |
| `SystemResources.tmx` | 645 | 23 | **0** | 7 / 638 | All 22 others complete (0 missing) |

**WebUI Hygiene (`WebUI/src/main/ts/`, prod only):**
- `window.alert`/`confirm`/`prompt`: **1** — `ConfigurationCatalogSection.tsx:1402` (filed as `#9560`)
- `console.log(`: **0**
- `TODO`/`FIXME`: **0**
- Hardcoded `aria-label="..."`: **0**
- Raw `<table>` in TSX: **2** — `ScimProvisioningSection.tsx:359` (no `aria-label`, filed as `#9569`) and `ChildTableWidget.tsx:64` (already has `aria-label={table.displayName}`)
- Hardcoded `placeholder="..."`: **11** — all technical protocol/URI examples in `SsoIdpSection.tsx:1773-2029`

**Active `@Disabled` / `@Ignore` Debt (`*.java`, line-start):**
**57** total (`@Disabled`=57, `@Ignore`=0):
- `system/`: **49** (`16` in `legacy-batch3-9324/` tracked by `#9451`, `2` in `ImageWidgetService/` requiring Batik/JPEG2000, `31` in `system/src/test/java/` — 11 external/live DB, 6 replaced/sample/base, 14 investigate of which 6 are in open PR `#9556` / `#9325`)
- `modules/CMLight-Main-cactus-tests`: **2** (`PSPageServiceTest.java:471,536`)
- `feeds`, `deployer`, `extensions-serverutils`, `extensions-sfp`, `perc-distribution-tree`, `perc-security-utils`: **1 each** (6 total, covered by open `#9329` / PR `#9546`)

---

## 4. Per-Epic Findings & Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Export filter parity (`#9482`) + CSV/`.properties` export | `#9029` | **Filed** | `#9558` (`ConfigurationCatalogResource.java:232-284`, `ConfigurationCatalogSection.tsx:1216-1235,1756-1762`; distinct from JSON-only `#9068`) |
| Read-only discovery: `perc-webdefault.xml`, `tomcat11/conf/web.xml`, Jetty webapp descriptors, IIS connector props, `sys_macros.xml` | `#9029` | **Filed** | `#9559` (0 hits in `ReadOnlyConfigDomains.java`) |
| Replace sole `window.confirm()` on reset | `#9029` | **Filed** | `#9560` (`ConfigurationCatalogSection.tsx:1402`; distinct from `#9126`) |
| `.properties` import (dry-run & apply) | `#9029` | **Filed** | `#9561` (`ConfigurationCatalogResource.java:295-298` JSON-only) |
| Modularize `ConfigurationCatalogSection.tsx` (2,869 lines) + Escape/focus | `#9029` | **Filed** | `#9562` (only 1 `onKeyDown` at `:2621`) |
| OIDC Front-Channel Logout | `#8977` | **Filed** | `#9563` (0 hits for `frontchannel`; `Owasp.CsrfGuard.properties:567-568`) |
| SAML claim-mapping dry-run preview parity | `#8977` | **Filed** | `#9564` (`SsoIdpConfigAdaptor.java:1066-1073` rejects non-OIDC; distinct from OIDC `#9241`) |
| WebAuthn assertion `userHandle` cross-check | `#8977` | **Filed** | `#9565` (`PSPasskeyService.java:303-346`) |
| AuthReadiness report export (JSON/CSV) | `#8977` | **Filed** | `#9566` (`AuthReadinessResource.java`, `AuthReadinessPanel.tsx`) |
| SSO IdP display ordering | `#8977` | **Filed** | `#9567` (`SsoIdpConfigAdaptor.java:497,539,558` sorts strictly by `id`) |
| SSO IdP bundle export/import (secret-redacted) | `#8977` | **Filed** | `#9568` (`SsoIdpConfigsResource.java:51-413`) |
| Admin SCIM token table a11y (`CatalogTable` / `aria-label`) | `#8977` | **Filed** | `#9569` (`ScimProvisioningSection.tsx:359`) |
| Template Layout Editor region rename | `#8960` | **Filed** | `#9570` (`PageTemplateLayoutEditor.tsx:1409-1411` read-only `regionId`) |
| Inline rich-text managed page/asset link & image picker | `#8960` | **Filed** | `#9571` (`RichTextToolbar.tsx:54-71,164-194` raw URL input only) |
| Template Layout Editor focus restoration on remove/duplicate/move | `#8960` | **Filed** | `#9572` (`PageTemplateLayoutEditor.tsx:683-707,1744,1767,1786`) |
| Unlocked-region widget copy/paste parity (`AssemblyHost`) | `#8960` | **Filed** | `#9573` (`PageRegionOverridesPanel.tsx:948-1075`; mirrors `#9489`) |
| Template Layout Editor widget duplicate & copy/paste | `#8960` | Excluded (open) | `#9489` / PR `#9543` |
| `AssemblyHost` review revert fallback & page region `cssClass` render | `#8960` | Excluded (open) | `#9473` / PR `#9554`, `#9522` / PR `#9552` |
| `system/src/test/java/` `PSExtensionHandlerHandlerTest`, `PSUrlUtilsTest`, `RxFileManagerTest`, etc. | `#4530` | Excluded (open PR) | `#9325` / PR `#9556` |
| Small-module `@Disabled` tests & `legacy-batch3-9324/` | `#4530` | Excluded (open) | `#9329` / PR `#9546`, `#9451` |
| Explorer `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |
| AuthReadiness SAML cert expiry/metadata, SAML binding/clearSigning, SCIM `If-None-Match`, OIDC SP JWKS | `#8977` | Excluded (open) | `#9484`, `#9485`, `#9486`, `#9512` |
| Config catalog `clientproxy.properties` / `dispatcher.properties` / `ehcache` | `#9029` | Excluded (absent) | Files do not exist on `origin/main` at those paths |
| Developer module (`#1690`) CRUD panels | `#1690` | Excluded (shipped) | `specs/997-developer-workbench-parity/contracts/gap-matrix.md` has 0 Missing rows; `#9508` merged |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **Active HTTP / SSO session list & revoke (self-service / admin)** — heavier cross-cutting scope requiring live session registry tracking beyond OIDC back-channel logout (`#8977`).
- **Custom-view saved search execution in Content Explorer** (`SearchPanel.tsx:2079-2088`) — requires product decision on whether legacy custom-view saved searches should execute in React Explorer.
- **`fr-ca` TMX translation backfill** (6,377 `CmsUi` + 3,303 `DeveloperUi` + 638 `SystemResources` missing) — only needed if `fr-ca` is designated a target ship locale.
- **11 technical-example `placeholder="..."` strings** in `SsoIdpSection.tsx:1773-2029`.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Home manual smoke** (`unified-ui-plan.md:122`).
- **Remaining non-PR `#9325` `system/src/test/java/` `@Disabled` tests** (after PR `#9556` merges, re-triage the remaining ~8 `"Temporarily disabled"` tests alongside `#9451`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
