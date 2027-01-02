# Backlog Refill Audit Trail — `2027-01-02`

Written for a future auditor with no other context. All repository checks were verified directly against `origin/main` at commit **`2212d63dc4`** (`2027-01-02`). Local worktree `HEAD` was `8c381dd855` (slightly behind `origin/main`); every `file:line` citation below was read from `origin/main` via `git show` / `git grep` / `git ls-tree` / `git log`.

## Summary
- **Active GH account verified:** `natechadwick-intsof` (`gh auth status --no-refresh`, untruncated).
- **Pre-refill actionable product backlog:** 7
- **Target refill count:** up to 17 FAT vertical-slice issues
- **Issues filed:** **17** (`#9948`–`#9964`, `--milestone 8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`).
- **Parent epic `## Planned children` check:** Only `#4530` has a `## Planned children` section; all 3 bullets are already struck through (`#7879`, `#7891`, `#4968`/`#6580`). No epic edits required.

---

## Verified Counts & Prior-Refill Reconciliation
- **`DeveloperUi.tmx` (`origin/main`):** **3,339** TUs, **0 missing** and **0 empty `<seg>`** across all 22 non-`fr-ca` locales. (`fr-ca` missing 3,312/3,339 TUs, 0 empty.)
- **`specs/997-developer-workbench-parity/contracts/gap-matrix.md`:** **0 Missing** rows; all 29 sections paneled.
- **`specs/998-visual-page-template-editor/tasks.md`:** T001–T023 `[x]`; only T024 (`#8971`, human QA parity sign-off) remains unchecked.
- **`specs/009-content-explorer-increments/tasks.md`:** All 27 tasks `[x]`.
- **`specs/992-react-content-explorer/tasks.md`:** Only 3 human/release-gated tasks unchecked: T084 (`#6093`), T087 (`#6148`), T090 (`#6149`).
- **Prior refill baseline (`openspec/changes/refill-20261229-config-auth-visual-polish/`):**
  - `#9029`: `#9558`–`#9562` all shipped on `origin/main`.
  - `#8977`: `#9563`, `#9564`, `#9566`–`#9569` all shipped on `origin/main`.
  - `#8960`: `#9570`–`#9573` all shipped on `origin/main`.
  - `#1690`: `#9508`, `#9407`–`#9410` all shipped on `origin/main`.

### Notable Open Issues That Already Have Merge Commits on `origin/main` (Dedupe Evidence)
- `#9906` — PR `#9933` (`2212d63dc4`): `startupProcessManager.properties` promoted to typed writable (`audit-log.properties` stayed read-only; see `#9932`).
- `#9909` — PR `#9930` (`6429a20d4f`): self-service active SSO sessions & sign-out everywhere.
- `#9917` — PR `#9931` (`99cdddc52e`): Content Explorer structured `SearchPanel` filters & date-range criteria.
- `#9921` — PR `#9925` (`6439f68d42`): `SiteDetailPanel` `canonicalDist` & `canonicalReplace` write parity.
- `#9843` — PR `#9873` (`7f98ff1238`): orphan/unused assets inspector & structured clear.
- `#9802` — PR `#9828` (`8cea9b9465`): create template from existing page.

---

## Per-Epic Candidate & Dedupe Table

| # | Epic | Candidate Slice | Verdict | Evidence / Notes |
|---|------|-----------------|---------|------------------|
| 1 | `#9029` | Read-Only Discovery & Secret Masking for 5 Remaining Live Config Files (`rxworkflow.properties`, `Navigation.properties`, `dispatcher.properties`, `rxW2Ktidy.properties`, `rxW2KserverPageTags.xml`) | **Filed as `#9948`** | Zero hits in `ConfigurationCatalog.java` / `ReadOnlyConfigDomains.java`; `SMTP_PASSWORD` needs masking. Disjoint from `#9905`–`#9908`, `#9837`, `#9932`. |
| 2 | `#9029` | Extend Live-vs-On-Disk Drift Detection to CMS `log4j2.xml` Logger Levels | **Filed as `#9949`** | `ConfigurationCatalogAdaptor.java:3320` restricts `stampDrift(...)` to `SOURCE_SERVER_PROPERTIES`. Disjoint from `#9905`–`#9908`, `#9837`. |
| 3 | `#9029` | Rotated Audit Archive Inspection/Export & Audit-to-Key Navigation | **Filed as `#9950`** | `ConfigurationCatalogAuditStore.java:49,219-237,315-324` writes rotated archive, no REST/UI to read/export; `CatalogAuditPanel.tsx:356-380` key column is plain text. |
| 4 | `#8977` | Single-Session SSO Revocation (Self-Service & Admin) with Step-Up MFA & Audit Events | **Filed as `#9951`** | `AuthMfaResource.java:318-336` & `AuthReadinessResource.java:654-695` only expose list + `revoke-all`; `IPSSsoStateStore.java:248,270,290,322` supports removal. Distinct from `#9909` & `#9911`. |
| 5 | `#8977` | SAML 2.0 Extended `NameIDFormat` Support (`kerberos`, `X509SubjectName`, `WindowsDomainQualifiedName`) | **Filed as `#9952`** | `SsoIdpConfig.java:113-130` defines URNs marked deferred (`#9354 round 2`); `SsoIdpConfigAdaptor.java:193-212,3783-3813` rejects on save; `SsoIdpSection.tsx:80-87` omits. Follow-on to closed `#9317`. |
| 6 | `#8977` | SAML 2.0 `AuthnRequest` Policy Controls: `IsPassive` & `RequestedAuthnContext` `Comparison` | **Filed as `#9953`** | `SsoSamlLoginService.java:939-943` hardcodes `Comparison="exact"`, zero `IsPassive` handling. Follow-on to closed `#9317`. |
| 7 | `#8977` | OIDC `amr` Claim Enforcement & `login_hint` / `ui_locales` Authorization Passthrough | **Filed as `#9954`** | `SsoOidcLoginService.java:779-790,1497-1544` checks `acr`/`max_age` only; zero hits for `requiredAmrValues`, `login_hint`, or `ui_locales`. Closed `#9318` did not land these on `origin/main`. |
| 8 | `#8960` | Design Manager: Web Resources File Browser, Upload & Delete Panel (`/webresources`) | **Filed as `#9955`** | `PSWebResourcesRestService.java:60,103,134,168,225` has zero consumers in `WebUI/src/main/ts/`; `DesignShell.tsx:31-35` only mounts `templates` & `page-templates`. |
| 9 | `#8960` | Active Assembly: Inline Rich-Text Table Merge/Split, Caption & Header Parity | **Excluded (existing `#9874`)** | Open issue `#9874` / open PR `#9900` already covers Active Assembly table merge/split and caption parity. |
| 10 | `#8960` | Active Assembly: Inline Rich-Text Text Color, Highlight Color, Clear Text Style & Named Anchors | **Filed as `#9956`** | TipTap ships controls at `TipTapToolbar.tsx:234-237,270-272,821,834`; `RichTextToolbar.tsx:89-112` has zero hits. Disjoint from `#9913`–`#9915`, `#9874`, `#9823`. |
| 11 | `#8960` | Inline Rich-Text Custom Styles Picker (`GET /theme/customstyles` -> Active Assembly & Content Editor) | **Filed as `#9957`** | `themeManagementApi.ts:373` only feeds read-only table in `ThemeManagementPanel.tsx:599` (`#9822`); zero hits in `assembly/` or `editor/`. |
| 12 | `#8960` | Design Manager: Theme CSS Inline Editor & Persistence (`PUT /theme/css/{name}`) | **Filed as `#9958`** | `ThemeManagementPanel.tsx:595` is read-only; `PSThemeRestService.java:82` only exposes `GET /theme/css/{name}`. |
| 13 | `#4530` | Home Dashboard: Server-Side Layout & Widget Settings Persistence (`PSDashboardService`) | **Filed as `#9959`** | `useDashboardConfig.ts:42-67,70,243-290` is session-local React state only; `PSDashboardService.java:41,53-89` already exists. |
| 14 | `#4530` | Content Explorer Clipboard: Per-Item Remove, Append/Merge & Cross-Reload Session Persistence | **Filed as `#9960`** | `ClipboardPanel.tsx:111-113,258-278` & `model.ts:20-23,56-84` are ephemeral in-memory state, no per-item remove, Add overwrites. |
| 15 | `#4530` | Content Explorer: Favorites for Folders & Assets + Recent-Items Server Sync | **Filed as `#9961`** | Favorites (`#9824`) is pages-only (`contentExplorerFavorites.ts:27-31,82-88`); recents (`recentItems.ts:22-23,36,39,82-85`) is `localStorage`-only. Distinct from `#9920`. |
| 16 | `#1690` | Developer Pipelines: Validation / Problems REST Endpoint & `PipelineDetailPanel` Diagnostics Wiring | **Filed as `#9962`** | `messages.ts:2134-2139` (`PIPE_PROBLEMS_UNAVAILABLE`) & `PipelineDetailPanel.tsx:8896-8945` show hard-coded deferred banner. |
| 17 | `#1690` | Developer Sites: `folderRoot` Write Parity & `managedNavigation` Visibility in `SiteDetailPanel` | **Filed as `#9963`** | Backend wired (`SitesAdaptor.java:1439-1501`), API typed (`sitesApi.ts:117,345`), zero hits for `folderRoot` in `WebUI/src/main/ts/developer/`. Sibling to `#9851`/`#9921`. |
| 18 | `#1690` | Developer Relationship Types: `processChecks` (`PSProcessCheck`) Read/Write Parity | **Filed as `#9964`** | `PSRelationshipConfig.java:410-424` stores `processChecks`; `RelationshipTypeAdaptor.copyConfig` (`:1272-1304`) omits it; zero hits in `rest/` or `WebUI/`. |
| 19 | `#1690` | Developer Content Types: `editorUrl` Read-Only Metadata Parity in `ContentTypeDetailPanel` | **Deferred (17-slice cap)** | `ContentTypeDetail.java:65,175-180` & `ContentTypeAdaptor.java:453,761` populate `editorUrl`; small read-only follow-on. |
| 20 | `#1690` | Developer Action Menus: `parentId` Read-Only Display & Parent-Menu Navigation | **Deferred (17-slice cap)** | `ActionMenu.java:97,315-324` & `ActionMenuAdaptor.java:1981-1996` populate `parentId` in `toDtoWithChildren`; small read-only follow-on. |

---

## Intentionally Deferred / Out-of-Scope Items
- **Epic `#9029`:** `rxconfig/Server/rx_macros.xml` (not shipped; `sys_macros.xml` covered by `#9559`); promoting `rxworkflow.properties` to writable (separate follow-up after read-only discovery `#9948`); complex XML write promotion for `proxy-config.xml` / `delivery-servers.xml`; `audit-log.properties` runtime consumer decision (`#9932`).
- **Epic `#8977`:** Duplicate global MFA mode/cohorts UI in `AuthReadinessPanel.tsx` (already writable in `ConfigurationCatalog.java:468-471,1890`); 11 technical-example `placeholder="..."` strings in `SsoIdpSection.tsx:2699-3361`; self-service account-link REST `POST` (intentionally forbidden per `SsoAccountLinksResource.java:45-48`).
- **Epic `#8960`:** Public `rest` OpenAPI contracts G4/G5 (`#8975`); Spec 998 T024 human QA sign-off (`#8971`); full `PercRichTextCustomStyles.properties` CRUD (no write endpoint on `PSThemeRestService.java`).
- **Epic `#4530`:** Human/QA-gated `992` tasks (`#6093`, `#6148`, `#6149`); field-bearing saved-search REST PUT child updates (`specs/009/closeout.md:45-48`); global `language`/`density` profile prefs; retired Explorer catalog actions (`#8116`/`#8728`).
- **Epic `#1690`:** `Site.pageBasedSite` (intentionally owned by Publishing shell); `specs/997` T009/T011 human QA; `fr-ca` TMX backfill (3,312/3,339 missing TUs).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
