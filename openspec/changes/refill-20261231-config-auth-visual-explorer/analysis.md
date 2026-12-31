# Analysis & Audit Trail — `refill-20261231-config-auth-visual-explorer`

**Date:** 2026-12-31
**Baseline `origin/main`:** `38c057e92b` (`fix(perc-i18n): backfill batch-A explorer translations, slice 6 (#8486) (#9690)`)
**Local worktree `HEAD`:** `38c057e92b` (exact match with `origin/main`)
**Actionable product backlog before refill:** 11
**Issues filed:** **13** (`#9702`–`#9714`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

**Open PRs at audit time (NOT duplicated):**
- PR `#9699` (`dependabot/npm_and_yarn/WebUI/npm_and_yarn-412d7f340e`)
- PR `#9697` (`fix/issue-9656-config-confirm-escape-e2e` — issue `#9656`)
- PR `#9695` (`fix/issue-9614-rhythmyxservlet-roles-complexity` — issue `#9614`)
- PR `#9694` (`fix/issue-9644-psfudfilenode-complexity` — issue `#9644`)
- PR `#9688` (`fix/issue-9660-scim-deactivation-registry` — issue `#9660`)
- PR `#9685` (`fix/issue-9566-authreadiness-report-export` — issue `#9566`)
- PR `#9671` (`fix/issue-8487-explorer-batch-b-181-240` — issue `#8487`)
- PR `#9670` (`docs/refill-20261230-config-auth-visual-explorer` — unmerged prior refill draft for `#9653`–`#9669`)

---

## 1. Reconciliation of Prior Refills vs `origin/main` (`38c057e92b`)

- **`refill-20261228-config-auth-visual-dev/tasks.md` (`#9397`–`#9410`, 14 items):** **14/14 merged** on `origin/main`.
- **`refill-20261229-config-auth-visual-parity/tasks.md` (`#9480`–`#9489`, 10 items):** **10/10 merged** on `origin/main`.
- **`refill-20261229-config-auth-visual-polish/tasks.md` (`#9558`–`#9573`, 16 items):** **10/16 merged**, **6/16 still open** under `#8977` (NOT duplicated):
  - Merged: `#9558` (`#9578`), `#9559` (`#9579`), `#9560` (`#9596`), `#9561` (`#9581`), `#9562` (`#9602`), `#9563` (`#9650`), `#9570` (`#9585`), `#9571` (`#9586`; issue open for QA residual), `#9572` (`#9601`), `#9573` (`#9589`).
  - Open: `#9564`, `#9565`, `#9566` (PR `#9685`), `#9567`, `#9568`, `#9569`.
- **Unmerged PR `#9670` (`refill-20261230-config-auth-visual-explorer`, `#9653`–`#9669`, 17 items):**
  - **Merged on `origin/main` (8):** `#9653` (PR `#9674`), `#9654` (PR `#9678`), `#9655` (PR `#9684`), `#9661` (PR `#9686`), `#9662` (PR `#9689`), `#9666` (PR `#9672`), `#9667` (PR `#9677`), `#9668` (PR `#9679`).
  - **Open / in progress (9, NOT duplicated):** `#9656` (PR `#9697`), `#9657`, `#9658`, `#9659`, `#9660` (PR `#9688`), `#9663`, `#9664`, `#9665`, `#9669`.
- **Earlier Developer refills (`refill-20261218-explorer-developer-parity` slices 6–13, `#8545`–`#8552`):** **8/8 merged**.
- **Other notable merges since PR `#9670` (`a6a928de0c`):** `#9615` (`#9683`), `#9616` (`#9696`), `#9624` (`#9687`), `#9625` (`#9652`), `#9642` (`#9681`), `#9643` (`#9682`), `#9646` (`#9675`), `#9673` (`#9691`), `#9676` (`#9692`), `#9680` (`#9693`), `#8486` slice 6 (`#9690`).

---

## 2. Epic Checklists, `specs/*/tasks.md` & `#000-unified-ui-plan`

- **Parent epic checklists:** `#8960` already has all 10 completed child bullets (`#8961`–`#8970`) checked and struck through (`- [x] ~~...~~`) and only `#8971` (T024 human QA gate) open. `#9029`, `#8977`, `#4530`, `#1690` have 0 checklist items. No epic body edits were needed.
- **`specs/*/tasks.md`:** **0 / 8** unchecked items are coding vertical slices; all 8 remain human-QA / UAT / release-manager gated:
  - `specs/989-react-cui-widget-builder/tasks.md:147,149` (`T056a` `#6083`, `T056c` `#6087`)
  - `specs/992-react-content-explorer/tasks.md:267,270,274` (`T084` `#6093`, `T087` `#6148`, `T090` `#6149`)
  - `specs/997-developer-workbench-parity/tasks.md:26,31` (`T009`, `T011`)
  - `specs/998-visual-page-template-editor/tasks.md:42` (`T024`, `#8971`)
- **`docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122`:** 1 unchecked item (Home manual smoke sign-off artifact — human QA). Residual non-SPA debt documented in `ui-layer-inventory.md` (`MetaDataTable.jsp`, 301 redirect stubs under `ui/publishing/` & `ui/pubruntime/`, `importTemplate.jsp` Playwright host, inert `.dojo*` CSS in `css/aa/styles.css`, `WebUI/war/services|controllers|views` delete-bound legacy JS).

---

## 3. Verified Repository Metrics (`origin/main` @ `38c057e92b`)

**TMX Counts (`modules/perc-i18n/src/main/resources/i18n/`):**

| File | Total `<tu>` | Locales | Empty `<seg>` | `fr-ca` present / missing | Other 22 locales |
|---|---:|---:|---:|---|---|
| `CmsUi.tmx` | 6,460 | 23 | **0** | 5 / 6,455 | `en-us` & `lou`: 0 missing; 20 others: 513–860 missing (`#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,334 | 23 | **0** | 27 / 3,307 | All 22 others complete (0 missing) |
| `SystemResources.tmx` | 645 | 23 | **0** | 7 / 638 | All 22 others complete (0 missing) |
| `ResourceBundle.tmx` | 0 | — | **0** | — | — |

`CmsUi.tmx` non-`en-us`/`fr-ca` missing counts: `bn`:860, `te`:858, `hi`:846, `zh-tw`:817, `ar`/`he`/`ja-jp`/`uk`/`zh-cn`:813, `ru`:812, `fr`:525, `es`:520, `de`/`it`/`nb`/`nl`/`pl`/`pt`/`sv`/`tr`:513.

**WebUI Production Hygiene (`WebUI/src/main/ts/`, 1,137 prod TS/TSX, 466 TSX; tests & `.d.ts` excluded):**
- `window.alert(`: **0** | `window.prompt(`: **0** | `console.log(`: **0** | `TODO`/`FIXME`: **0**
- `window.confirm(`: **2** — `ConfigurationCatalogSection.tsx:1520,1535` (covered by open PR `#9697` / `#9656`)
- Raw `<table` JSX tags: **4** (19 total grep hits incl. JSDoc) — `ScimProvisioningSection.tsx:359` (no `aria-label`, open `#9569`), `CatalogTable.tsx:317` (wired), `ChildTableWidget.tsx:64` (`aria-label={table.displayName}`), `TableFieldWidget.tsx:93` (`aria-label`/`aria-labelledby`)
- Hardcoded `aria-label="..."` / `'...'`: **0 / 0**
- Hardcoded `placeholder="..."`: **11** — all technical claim/URI/numeric examples in `SsoIdpSection.tsx:1955-2268`

**Active `@Disabled` / `@Ignore` Java Debt (`*.java`, line-start):**
**29** `@Disabled` annotations across 24 files (`@Ignore`: **0**):
- `system/src/test/legacy-batch3-9324/`: **12** across 9 files (open `#9636` / `#9451`)
- `system/src/test/java/` external-only (`"External-only: requires a live Rhythmyx..."`): **11** across 10 files (`PSTemplateSlotTest.java:136,187` has 2)
- `system/src/test/java/` `"Temporarily disabled"`: **4** (`PSDatabaseDeliveryHandlerTest.java:43`, `PSManagedLinkDaoTest.java:37`, `PSObjectLockServiceTest.java:34`, `PSNotificationServiceTest.java:34` — open `#9669`)
- `modules/CMLight-Main-cactus-tests/src/test/legacy-cactus/`: **2** (`PSPageServiceTest.java:471,536`)

---

## 4. Per-Epic Findings & Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| File-wide rollback correctness, per-file write lock, affected-keys preview & confirm, `writeBusy` disable, `scope="col"` | `#9029` | **Filed** | `#9702` (`ConfigurationCatalogAdaptor.java:1436-1495`, `CatalogDetailPanel.tsx:391-409`, `CatalogEntriesTable.tsx:212`) |
| Selective import row exclusion & changed-only diff filtering | `#9029` | **Filed** | `#9703` (`ConfigurationCatalogResource.java:374-455`, `CatalogImportPanel.tsx:148-160`) |
| Pending-restart cluster inspection & orphaned entry clearing | `#9029` | **Filed** | `#9704` (`ConfigurationCatalogPendingRestartStore.java:69-70`, `ConfigurationCatalogSection.tsx:1672-1699`) |
| SCIM 2.0 HA / clustered DB-backed persistence (config, deactivation, metadata) | `#8977` | **Filed** | `#9705` (`ScimConfigStore.java:49,213`, `ScimDeactivationStore.java:42`, `ScimResourceMetadataStore.java:45`) |
| SSO Account Links HA / clustered DB-backed persistence & legacy JSON migration | `#8977` | **Filed** | `#9706` (`SsoAccountLinkService.java:52,97`, `PSAuthReadinessService.java:1039-1074`) |
| Recent-MFA step-up (`HTTP 428` / `InlineStepUpPrompt`) on Admin SSO IdP & SCIM mutations | `#8977` | **Filed** | `#9707` (`SsoIdpConfigAdaptor.java:563,1019,1994`, `ScimAdminAdaptor.java:116,129,181`) |
| SCIM 2.0 rate limiting (`IPSAuthRateLimiter`, `429` + `Retry-After`) & single-load `authenticate()` | `#8977` | **Filed** | `#9708` (`ScimProvisioningAdaptor.java:225-245`, `ScimDiscovery.java:46-49`) |
| Page template usage/impact check (`pagesByTemplate`) & pre-delete warning | `#8960` | **Filed** | `#9709` (`PSPageRestService.java:244`, `PageTemplateDeleteDialog.tsx:58-133`) |
| Assembly Compare responsive viewport switcher & XSS-safe inline token diff | `#8960` | **Filed** | `#9710` (`AssemblyCompareHost.tsx:177-179,314-332,669-705,725-747`) |
| Page Region Overrides column span (`hspan_1`–`hspan_12`) controls & keyboard resize | `#8960` | **Filed** | `#9711` (`PageRegionOverridesPanel.tsx:791`, `pageLayoutOverrides.ts:706-717`) |
| Explorer List Columns durable per-user persistence & `DELETE` reset-to-default | `#4530` | **Filed** | `#9712` (`ExplorerListColumnStore.java:24-44`, `ExplorerListColumnsResource.java:58-100`) |
| Explorer Search & View Results sort/page-size controls & Select-All / Clear Selection | `#4530` | **Filed** | `#9713` (`SearchPanel.tsx:332,1706-1707`, `ViewResultsPanel.tsx:36`, `viewSearchResultRows.tsx:222-350`) |
| Explorer `ActionToolbar` dropdown character type-ahead & shell keyboard shortcuts | `#4530` | **Filed** | `#9714` (`ActionToolbar.tsx:43-44`, `ContentExplorerShell.tsx`) |
| `PageTemplateLayoutEditor` → Metadata/Sites links | `#8960` | Excluded (open) | Covered by `#9663` (`onOpenMetadata` / `onOpenSites` with dirty guard) |
| `AssemblyCompareHost` draft vs. published revision preset | `#8960` | Excluded (open) | Covered by `#9664` |
| Replace remaining 2 `window.confirm()` calls + Escape/focus E2E | `#9029` | Excluded (open PR) | Covered by `#9656` / PR `#9697` |
| SCIM deactivated-user visibility & reactivation | `#8977` | Excluded (open PR) | Covered by `#9660` / PR `#9688` |
| AuthReadiness export, SAML claim preview, WebAuthn `userHandle`, IdP order/bundle, SCIM table a11y | `#8977` | Excluded (open) | `#9564`–`#9569` |
| Developer module (`#1690`) CRUD panels | `#1690` | Excluded (shipped) | `specs/997-developer-workbench-parity/contracts/gap-matrix.md` has 0 `Missing` rows |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **`PageTemplateMetadataPanel.tsx:152` editable `description` field + `Metadata -> Edit layout` reverse link:** Too small for a standalone FAT slice now that `#9663` covers `Editor -> Metadata/Sites`; bundle into a future `#8960` polish slice if desired.
- **Content Explorer embedded quick-preview pane/drawer (`previewItem.ts:20-55`):** Currently popup/new-tab (`window.open`); consider if inline preview is prioritized for `#4530`.
- **Minor `#1690` residual:** `Extension.java:81` / `extensionsApi.ts:92` `jexlExtension` is shown in `ExtensionsPanel.tsx:52` but not in `ExtensionDetailPanel.tsx`.
- **`SsoIdpConfigAdaptor.java:88,3720` (`rxconfig/SsoIdp/idp-configs.json`):** Also node-local JSON; candidate for HA DB-backed persistence after `#9705` (SCIM) and `#9706` (account links).
- **`fr-ca` TMX translation backfill** (6,455 `CmsUi` + 3,307 `DeveloperUi` + 638 `SystemResources` missing) — only if `fr-ca` becomes a target ship locale.
- **11 technical-example `placeholder="..."` strings** in `SsoIdpSection.tsx:1955-2268`.
- **2 legacy-cactus `@Disabled` tests** (`PSPageServiceTest.java:471,536`) and **11 external-only live-Rhythmyx `@Disabled` tests** in `system/src/test/java/`.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
