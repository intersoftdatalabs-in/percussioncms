# Analysis & Audit Trail — `refill-20270101-config-auth-visual-explorer-parity`

**Date:** 2027-01-01
**Baseline `origin/main`:** `14afaa1b70` (`fix(configcatalog): last-modified metadata and explicit clear-secret (#9797) (#9893)`)
**Local worktree `HEAD`:** `a109190e2c` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep`)
**Actionable product backlog before refill:** 6
**Issues filed:** **18** (`#9905`–`#9922`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.
**GitHub auth verified:** `gh auth status --no-refresh` confirmed `natechadwick-intsof` active.

---

## 1. Open PRs & Draft Refills at Audit Time (NOT Duplicated)

- **Open product/fix PRs:** `#9904` (`#9823` link/image attr inspector), `#9903` (`#9854` `recycleFolder` complexity), `#9902` (`#9881` finder-path sep), `#9901` (`#9821` config catalog pre-save masked-diff confirm & revert draft), `#9900` (`#9874` table merge/split & caption), `#9899` (`#9889` TMX money-sense save), `#9898` (`#9838` live in-memory vs on-disk drift detection), `#9897` (`#9876` single-item/folder Publish Now lock guard), `#9896` (`#9870` `perc-auditlog` `findAll` order), `#9895` (`#9822` theme management panel), `#9894` (`#9867` `RolesResource.findRoles` `{pattern}`), `#9892` (`#9846` inline rich-text raw HTML/variable/inline template).
- **Open refill draft PRs (distinct directories, NOT duplicated):**
  - PR `#9852`: `openspec/changes/refill-20270101-config-auth-visual-explorer-dev/`
  - PR `#9807`: `openspec/changes/refill-20270101-config-auth-visual-dev/`
- **Recently merged PRs on `origin/main` (dedupe evidence):** `#9893` (`#9797`), `#9891` (`#9878`), `#9890` (`#9796`), `#9888` (`#9849`), `#9885` (`#9856`), `#9884` (`#9844`), `#9883` (`#9855`), `#9880` (`#9845`), `#9879` (`#9842`), `#9877` (`#9850`), `#9873` (`#9843`), `#9871` (`#9841`), `#9869` (`#9848`), `#9868` (`#9839`), `#9866` (`#9385`), `#9865` (`#9840`), `#9864` (`#9836`), `#9863` (`#9820`), `#9862` (`#9651`), `#9860` (`#9829`), `#9859` (`#9826`), `#9858` (`#9751`), `#9857` (`#9851`), `#9853` (`#9799`), `#9835` (`#9809`), `#9834` (`#9824`), `#9833` (`#9793`), `#9832` (`#9795`), `#9831` (`#9804`), `#9830` (`#9815`), `#9828` (`#9802`), `#9825` (`#9798`), `#9819` (`#9794`), `#9817` (`#9801`), `#9816` (`#9780`), `#9814` (`#9806`), `#9813` (`#9800`), `#9812` (`#9657`), `#9811` (`#9803`), `#9810` (`#9805`), `#9808` (`#9785`), `#9789` (`#9777`).

---

## 2. Epic Checklists, `specs/*/tasks.md` & `#000-unified-ui-plan`

- **Parent epic `## Planned children` checklists:**
  - `#9029`, `#8977`, `#1690`: no `## Planned children` checklist.
  - `#8960`: `#8961`–`#8970` already `[x] ~~...~~`; only `#8971` (blocked human QA gate) remains `[ ]`.
  - `#4530`: all planned child bullets already struck through.
  - **0** epic bullets required updates in this run.
- **`specs/*/tasks.md` (24 files):** **0** codeable vertical slices left; **8** unchecked items total across 4 specs (all human-QA / release-manager gated):
  - `specs/989-react-cui-widget-builder/tasks.md`: 2 (`T056a`, `T056c`)
  - `specs/992-react-content-explorer/tasks.md`: 3 (`T084`, `T087`, `T090`)
  - `specs/997-developer-workbench-parity/tasks.md`: 2 (`T009`, `T011`)
  - `specs/998-visual-page-template-editor/tasks.md`: 1 (`T024`, `#8971`)
- **`docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md`:** 1 unchecked item (`L122`: manual smoke on docker/dev CMS — human QA).

---

## 3. Verified Repository Metrics (`origin/main` @ `14afaa1b70`)

### TMX Key Tallies (`modules/perc-i18n/src/main/resources/i18n/`)

| File | Total `<tu>` | Locales | Empty `<seg>` | `fr-ca` present / missing |
|---|---:|---:|---:|---|
| `CmsUi.tmx` | 6,666 | 23 | **0** | 5 / 6,661 |
| `DeveloperUi.tmx` | 3,336 | 23 | **0** | 27 / 3,309 |
| `SystemResources.tmx` | 645 | 23 | **0** | 7 / 638 |
| `ResourceBundle.tmx` | 0 | 0 | **0** | 0 / 0 |

### WebUI Hygiene (`WebUI/src/main/ts/`, prod only)
- `window.alert`/`confirm`/`prompt`: **0**
- `console.log(`: **0**
- `TODO`/`FIXME`: **0**

### Configuration Catalog Counts (`origin/main` @ `14afaa1b70`)
- Static `def(...)` entries in `ConfigurationCatalog.java`: **174** (`server.properties` + 28 `config.xml`), plus dynamic writable `log4j2.xml` logger levels (`#9836`).
- Read-only discovery `static final String SOURCE_*` constants in `ReadOnlyConfigDomains.java`: **87**.
- REST endpoints in `ConfigurationCatalogResource.java`: **19**.
- Minor doc/OpenAPI drift found: `CLEAR_SECRET` is in `AUDIT_ACTION_OPTIONS` (`configurationCatalogShared.ts:184`) and `#9797`, but omitted from audit export action list in `ConfigurationCatalogResource.java:831,861` and `product-docs/8.2/admin/configuration-catalog.md:1719`.

---

## 4. Per-Epic Findings & Candidate Deduplication Table

| Candidate | Epic | Verdict | Evidence / Issue |
|---|---|---|---|
| Optimistic concurrency (`409`) for import, bulk reset, reset, rollback & clear-secret | `#9029` | **Filed** | `#9905` (`ConfigurationCatalogResource.java:491-575, 1366-1410`, `ConfigurationCatalogAdaptor.java:1517-1564`; distinct from single-key `#9794`) |
| Promote `audit-log.properties` & `startupProcessManager.properties` to typed writable | `#9029` | **Filed** | `#9906` (`ReadOnlyConfigDomains.java:2244-2253, 2303`; distinct from `#9836`, `#9837`) |
| CSV round-trip import (`text/csv`) & backup snapshot export format picker | `#9029` | **Filed** | `#9907` (`ConfigurationCatalogResource.java:359-451, 491-548, 1194-1251`, `ConfigurationCatalogSection.tsx:1185`) |
| Facet filtering for `secret`, `restartRequired`, and data `type` (+ URL deep-link) | `#9029` | **Filed** | `#9908` (`IConfigurationCatalogAdaptor.listEntries:65-72`, `facets:616-653`, `CatalogFilterBar.tsx`) |
| Cluster pending-restart bulk clear-by-node UI (+ `CLEAR_SECRET` doc drift) | `#9029` | **Deferred** | Backend already supports `clearPendingRestarts({ nodeId })` (`IConfigurationCatalogAdaptor.java:475-491`); UI only renders per-key clear (`ConfigurationCatalogSection.tsx:2652-2715`) |
| Self-service active SSO sessions & sign out everywhere (Profile -> Security) | `#8977` | **Filed** | `#9909` (`SecuritySection.tsx:396-398`; distinct from admin `#9657` `requireNotSelfTarget`) |
| SCIM 2.0 bearer token in-place rotate & metadata edit | `#8977` | **Filed** | `#9910` (`ScimConfigStore.java:109-125`, `ScimAdminAdaptor.java:167-307`; distinct from legacy single-slot `#9239`) |
| Provider-scoped active SSO session inspection & emergency kill switch | `#8977` | **Filed** | `#9911` (`IPSSsoStateStore.java:257-290`, `PSSsoStateStoreDao.java:366-446`, `PSInMemorySsoStateStore.java:222-274`) |
| Step-up MFA enforcement on self-service SSO account unlink | `#8977` | **Filed** | `#9912` (`SsoAccountLinkAdaptor.java:82-85`, `SsoAccountLinksResource.java`, `SsoLinkedAccountsSection.tsx`; distinct from `#9777`) |
| Security audit log presets for MFA/Auth events & deep-link filter handoff | `#8977` | **Deferred** | `SecurityAuditLogViewer.tsx:61-64` only defines `SSO` and `SCIM` presets |
| OIDC & SAML claim-mapping dry-run preview | `#8977` | Excluded (shipped) | `SsoIdpConfigsResource.java:732`, `SsoIdpConfigAdaptor.java:1575`, `SsoIdpSection.tsx:3340-3449` |
| SCIM step-up MFA on all 4 mutations | `#8977` | Excluded (shipped) | `ScimAdminAdaptor.java:175,189,242,287` |
| Active Assembly inline rich-text Word/Office paste cleanup & safe HTML interceptor | `#8960` | **Filed** | `#9913` (`overlayFields.ts:1945-1969, 2080-2086`; reuse `tiptapWordPaste.ts`) |
| Active Assembly inline rich-text text alignment, indent/outdent, inline code & code block | `#8960` | **Filed** | `#9914` (`RichTextToolbar.tsx:76-100`, `TipTapToolbar.tsx:899-926, 955-963, 995-1004`) |
| Active Assembly inline rich-text undo/redo history stack | `#8960` | **Filed** | `#9915` (`RichTextToolbar.tsx`, mirror `pageOverrideHistory.ts`) |
| Design Manager `UnassignedPagesPanel` (`unassignedPagesBySite`) | `#8960` | **Filed** | `#9916` (`PSPageRestService.java:280-292`, `PSPageService.java:537-547`; 0 WebUI callers) |
| Inline rich-text Table Properties dialog (header `scope` + accessible summary) | `#8960` | **Deferred** | Avoids churn next to open PR `#9900` (`#9874` table merge/split & caption) on `RichTextToolbar.tsx` |
| Inline rich-text text color, highlight color & named anchor/bookmark parity | `#8960` | **Deferred** | Peer exists in `TipTapToolbar.tsx:822-855, 1175-1222`; queued for next refill |
| `SearchPanel` structured filters, date-range backend support & Clear Filters | `#4530` | **Filed** | `#9917` (`PSSearchService.java:236-245`, `SearchPanel.tsx:457-470, 511-514, 2419-2467`) |
| Multi-file upload dialog with live progress, cancel/retry & conflict handling | `#4530` | **Filed** | `#9918` (`ContentExplorerShell.tsx:1814-1855`, `shellGadgetsApi.ts:71-76`, `explorerDragDrop.ts:555-580`) |
| Recycle Bin restore-to-alternate-location | `#4530` | **Filed** | `#9919` (`IPSRecycleService.java:48-55`, `PSRecycleService.java:558-585`, `PSPathService.java:837-845`, `RestoreConfirmDialog.tsx:26-42`) |
| Server-backed Explorer UI preferences sync (column visibility, widths & row density) | `#4530` | **Filed** | `#9920` (`DetailList.tsx:531-555, 637-657, 745-765`, `PreferenceResource.java:45-100`; distinct from `#9712`) |
| Favorites parity: pin folders & assets beyond pages-only | `#4530` | **Deferred** | `contentExplorerFavorites.ts:27-32` (`#9824` was pages-only) |
| Developer Sites `canonicalDist` & `canonicalReplace` write parity in `SiteDetailPanel` | `#1690` | **Filed** | `#9921` (`Site.java:113-128, 363-392`, `SitesAdaptor.java:1526-1534`, `SiteDetailPanel.tsx:744-757`; distinct from `#9851`) |
| Developer Slots `slotLayout` & `slotStyles` editor parity in `SlotDetailPanel` | `#1690` | **Filed** | `#9922` (`SlotDetail.java:75-87, 180-193`, `SlotsResource.java:147-152`, `SlotDetailPanel.tsx:1393, 1861, 1999, 2138`) |
| Developer Workbench unsaved-changes guard (`beforeunload` + Back confirm dialog) | `#1690` | **Deferred** | Cross-cutting across ~10 panels (`DeveloperObjectEditor.tsx:35-55, 87-105`; 0 `beforeunload` matches) |
| `ActionMenu.sortRank`, `partialOverlay`, `RelationshipType.copyFrom`/`cloneOverrides`, `DisplayFormat.invalidFolderFieldNames`, `DisplayFormatColumn` sort fields, `SharedFieldGroupDetailPanel` Playwright, `ControlDef.deprecated`, `ContentTypeField` properties | `#1690` | Excluded (shipped) | Verified present on `origin/main` |

---

## 5. Intentionally Deferred Items for Next Refill
1. **Cluster Pending-Restart Bulk Clear-by-Node UI** + `CLEAR_SECRET` audit export doc/OpenAPI fix (`#9029`).
2. **Security Audit Log Presets for MFA/Auth Events** & deep-link handoff from AuthReadiness/SSO/SCIM (`#8977`).
3. **Inline Rich-Text Table Properties Dialog** (header `scope` + accessible summary) — sequence after PR `#9900` merges (`#8960`).
4. **Inline Rich-Text Text Color, Highlight Color & Named Anchor / Bookmark Parity** (`#8960`).
5. **Content Explorer Favorites: Pin Folders & Assets** beyond pages-only (`#4530`).
6. **Developer Workbench Unsaved-Changes Guard** (`beforeunload` + Back confirm dialog across ~10 panels, `#1690`).
7. **`fr-ca` TMX backfill** (6,661 `CmsUi` + 3,309 `DeveloperUi` + 638 `SystemResources` missing) — only if `fr-ca` becomes a target ship locale.
8. **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
