# Refill analysis — 2026-12-20 (tables-i18n-docs-hygiene)

Audit trail for the 2026-12-20 automated backlog refill against `origin/main` @ `10f2b63209` (note: local worktree `HEAD` was 8 commits behind at `5c93563a06`, so every check was run directly against `origin/main`). Backlog at audit start: 8 open product issues. Target cap: up to 16 FAT vertical-slice issues. Filed: **11** (remainder intentionally not padded). Active GH account verified untruncated: `natechadwick-intsof`.

Written for a future auditor with no other context — reconcile this draft and all earlier `openspec/changes/refill-*/` directories against `origin/main` before filing anything new.

## Prior refill reconciliation (`origin/main` @ `10f2b63209`)

### `openspec/changes/refill-20261218-explorer-developer-parity/` (13 slices: `#8540`–`#8552`)
- **Status:** **13 / 13 shipped** (merged on `origin/main`). Zero unshipped items.
  - `#8540` (`7278536f95`, PR `#8553`), `#8541` (`c159e17038`, PR `#8557`), `#8542` (`d8ff14073c`, PR `#8569`), `#8543` (`bddfdf667b`, PR `#8577`), `#8544` (`c50dfb82f4`, PR `#8586`), `#8545` (`f2e3ddc8c1`, PR `#8554`), `#8546` (`2d09a34e71`, PR `#8560`), `#8547` (`9bb6b13fcc`, PR `#8572`), `#8548` (`d7303357f9`, PR `#8580`), `#8549` (`d963830e0d`, PR `#8597`), `#8550` (`f21f5ffb5c`, PR `#8605`), `#8551` (`de15528c61`, PR `#8617`), `#8552` (`3e2106db36`, PR `#8623`).

### `openspec/changes/refill-20261220-explorer-developer/` (13 slices: `#8644`–`#8656`)
- **Shipped (11 / 13):** `#8644` (PR `#8660`), `#8645` (PR `#8665`), `#8646` (PR `#8669`), `#8647` (PR `#8670`), `#8648` (PR `#8688`), `#8649` (PR `#8698`), `#8650` (PR `#8719`), `#8651` (PR `#8709`), `#8654` (PR `#8711`), `#8655` (PR `#8671`), `#8656` (PR `#8668`).
- **Still open / unshipped (2 / 13 — dedupe evidence, NOT re-filed):**
  - `#8652` — `REST-GAPS-01` (B): 5 DTOs still have `List<String> designGaps` (`ApplicationFileSummary.java:61,160`, `ApplicationDetail.java:69,268`, `RelationshipType.java:100,252`, `SearchDef.java:102,317`, `ViewDef.java:91,306`).
  - `#8653` — `UI-TABLE-01` (A): `PipelineDetailPanel.tsx` still has 7 raw `<table>` elements (`:1816,1859,1906,6041,8100,8432,9211`).

### `openspec/changes/refill-20261220-i18n-acl-docs-qa/` (14 slices: `#8673`–`#8686`)
- **Shipped (8 / 14):** `#8673` (PR `#8705`), `#8674` (PR `#8708`), `#8678` (PR `#8707`), `#8680` (PR `#8690`), `#8681` (PR `#8699`), `#8682` (PR `#8721`, batch C), `#8684` (PR `#8704`), `#8686` (PR `#8714`).
- **Related merge:** `#8079` batch-A explorer backfill (60 keys, PR `#8720`, `ffc891113a`).
- **Still open / unshipped (6 / 14 — dedupe evidence, NOT re-filed):**
  - `#8675` — `perc.ui.design.modern` + `perc.ui.architecture.modern` (~211–212 `en-us` keys).
  - `#8676` — `auth.modern` (78) + `profile.modern` (73) + `home.modern` (30) + `explorer@No actions` (1).
  - `#8677` — `admin.*` + `users`/`workflow`/`role`/`categories` (~181 `en-us` keys).
  - `#8679` — `explorer-site-create-type-picker.spec.js:222` unconditional skip + LDAP Playwright spec (note: `bug-2207-empty-recycling.spec.js` has no `skip`/`fixme` on `origin/main` and `us6-scheduled-tasks.spec.js` already exists).
  - `#8683` — Developer i18n batch D (`PSDeveloperMessagesTmxParityTest.java:56-65` ends at `Search title, id, or text`; 623–624 keys remain).
  - `#8685` — 17 unused `*_GAP*` + 2 unused `PLACEHOLDER_*` keys in `developer/messages.ts` (note: API-key & preference Playwright specs already exist on `origin/main`).

## Per-epic findings

### Epic `#4530` (Content Explorer — next product increments)
- All 3 `## Planned children` bullets are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`) — no epic edit needed.
- Zero `TODO`/`FIXME`/`HACK`/`XXX` comments across `WebUI/src/main/ts/contentExplorer/**` and all `WebUI/src/main/ts/`.
- Zero residual `PercModernUI.mount` product hosts in `WebUI/src/main/webapp` (only `bridge.ts:136` registration and QA harness `host-content-browser-picker-parity.spec.js:97,109`).
- **New real gaps found:**
  - 4 of 60 `*Resource.java` classes lack endpoint docs in `product-docs/8.2/developer/rest.md` (`JexlResource`, `LocationSchemesResource`, `MimeTypeResource`, `VariantMigrationResource`) → **#8727**.
  - `DATA_FLOW_PATH_MARKERS` in `actionDispatch.ts:252-265,499-508,684-686,2394-2405` still funnels matching catalog URLs to `ACTION_UNAVAILABLE` → **#8728**.
  - Unfiled `CmsUi.tmx` `en-us` stragglers (`editorPageMetadata.ts` 5, `dashboard.modern` 9, `login.modern` 2, `contentBrowser` 7, small `message.ts` tail namespaces) → **#8729**.
  - `SimpleCatalogTable` (`developer/CatalogTable.tsx:160`) is used 49x in `developer/`, 1x in `design/`, and **0x** in `contentExplorer/`, `admin/`, `publishing/`, `workflowAdmin/`, `widgetbuilder/`, `assembly/` → **#8730**, **#8731**, **#8732**.
  - Dead `ProfileShell.tsx:173` `COMING_SOON`, unreferenced `UnavailableView.tsx` in `registry.ts:54-55`, last `PercModernUI.mount` test harness, and `ui-layer-inventory.md` count drift (36 views / 31 services / 11 controllers) → **#8733**.

### Epic `#1690` (Developer module — post-P0 follow-ons)
- No `## Planned children` section — no epic edit needed.
- Zero `TODO`/`FIXME`/`HACK`/`XXX` in `WebUI/src/main/ts/developer/` and `rest/src/main/`.
- All 29/29 sections in `developerDomains.ts` have ≥1 matching `developer*.spec.js` (316 total specs, 0 `test.fixme`, 41 conditional empty-catalog guards).
- **New real gaps found:**
  - Native `window.confirm` in `ApplicationFileDetailPanel.tsx:86-87,321-322` → **#8734**.
  - Stale shipped-feature `DesignGap` codes emitted by `ContentTypeAdaptor.java:827-906` plus client-side suppression lists (`RETIRED_CONTENT_TYPE_DESIGN_GAPS`, `withoutStaleActionMenuWriteGap`, `withoutStaleExtensionWriteGap`) → **#8735**.
  - 5 `// TODO Auto-generated method stub` (+ 3 `// TODO`) in `AssetAdaptor.java:100,101,351,800,806,812,818,942` (plus sibling adaptor TODOs) → **#8736**.
  - 4 single-spec Developer sections (`relationship-types`, `ce-controls`, `problems`, `object-sorter`) + 28 non-Panel `.ts`/`.tsx` files lacking matching unit test filenames → **#8737**.

## Verified counts (`origin/main` @ `10f2b63209`)

### TMX catalogs (`modules/perc-i18n/src/main/resources/i18n/`)
| File | Unique `tuid`s | Dup `tuid` | Non-blank `en-us` | Active locales | Key notes |
|---|---:|---:|---:|---:|---|
| `CmsUi.tmx` | 5,048 | 0 | 5,048 | 23 | `lou`: 3,682; `de`: 2,887; `it/nl/pt/pl/nb/sv`: 2,765; `tr`: 2,764; `es`: 2,731; `fr`: 2,716 |
| `DeveloperUi.tmx` | 2,673 | 0 | 2,673 | 23 | `lou`: 433; `es/fr/it/nl/de/pt/sv`: 426; `ar/bn/hi`: 425 (large non-en backlog) |

### Missing `en-us` literal keys (single-line scan: 7,332 literal keys, **1,248 missing**)
- `perc.ui.developer`: 617/3,173 (623/3,190 escape-aware; 624 per `PSDeveloperMessagesTmxParityTest`) — open `#8683`
- `perc.ui.design.modern`: 176/255 — open `#8675`
- `perc.ui.architecture.modern`: 35/188 — open `#8675`
- `perc.ui.auth.modern`: 78/78 — open `#8676`
- `perc.ui.profile.modern`: 73/152 — open `#8676`
- `perc.ui.home.modern`: 30/64 — open `#8676`
- `perc.ui.explorer`: 1/1,129 (`ActionToolbar.tsx:438`, `No actions`) — open `#8676`
- `perc.ui.admin.authreadiness` (41), `admin` (38), `variantmigration` (16), `admin.shell.task.option` (7), `admin.shell.task` (6), `consistencychecker` (5), `admin.tools` (2), `users` (20), `workflow.view` (14), `categories` (9), `workflow.steps.view` (8), `role.view` (6), `workflow` (5) — open `#8677`
- **Unfiled (filed in `#8729`):** `perc.ui.editor` (5/659 in `editorPageMetadata.ts:75,87,93,99,105`), `perc.ui.dashboard.modern` (9/237 in `i18n/message.ts:1029-1039`), `perc.ui.login.modern` (2/7 in `login/i18n.ts:39-40`), `perc.ui.contentBrowser` (7/10), `perc.ui.roles` (4), `perc.ui.widgetbuilder` (3), `contentexplorer.copyconfirm`/`.sitecopy` (4), and single-key tail namespaces (`workflowadmin.*`, `workflowactions.*`, `app.shell`, `contentbrowser`, `contentexplorer.relationships`, `home`, `roles.view`, `workflowAdmin`).

### Raw HTML `<table>` counts by `WebUI/src/main/ts/` area
- `developer/`: 2 files (`CatalogTable.tsx:187` wrapper + `PipelineDetailPanel.tsx` 7 tables — open `#8653`)
- `contentExplorer/`: 5 files (**#8730**)
- `admin/`: 7 files (**#8731**)
- `publishing/`: 3 files / 4 tables, `workflowAdmin/`: 2 files, `widgetbuilder/`: 1 file, `assembly/`: 1 file (**#8732**)
- `design/`: 3 files (not filed yet — check if catalog vs layout)
- `editor/`: 10 files (deferred — may include inline-editable content grids, audit before migrating)

### Product docs (`product-docs/8.2/`)
- 73 unique frontmatter `id`s, 0 duplicates, 0 broken `id:` or relative `.md` links.
- 56/60 `*Resource.java` matched; 4 undocumented (`JexlResource`, `LocationSchemesResource`, `MimeTypeResource`, `VariantMigrationResource`) → **#8727**.

### `specs/*/tasks.md` unchecked lines
- **0** agent-actionable unchecked tasks remain. Only 7 literal `- [ ]` lines exist, all human QA/UAT/GA sign-off gates (`989` T056a/T056c, `992` T084/T087/T090, `997` T009/T011).

## Dedupe verdicts

| Candidate | Verdict |
|---|---|
| 4 undocumented REST resources in `product-docs/8.2/developer/rest.md` | Filed as `#8727` |
| Content Explorer `DATA_FLOW_PATH_MARKERS` catalog actions | Filed as `#8728` |
| Unfiled `CmsUi.tmx` `en-us` stragglers (`editor` 5, `dashboard` 9, `login` 2, `contentBrowser` 7, tail) | Filed as `#8729` |
| `UI-TABLE-01` Content Explorer (promote `SimpleCatalogTable` + 5 files) | Filed as `#8730` |
| `UI-TABLE-01` Admin & Tools (7 files) | Filed as `#8731` |
| `UI-TABLE-01` Publishing, Workflow, WidgetBuilder & Assembly (7 files) | Filed as `#8732` |
| Dead `COMING_SOON` / `UnavailableView` / `host-content-browser-picker-parity` / `ui-layer-inventory` | Filed as `#8733` |
| `ApplicationFileDetailPanel` `window.confirm` → `CatalogConfirmDialog` | Filed as `#8734` |
| Retire stale `ContentTypeAdaptor` `DesignGap` entries + client filters | Filed as `#8735` |
| `AssetAdaptor` `TODO Auto-generated method stub` audit & resolution | Filed as `#8736` |
| 4 single-spec Developer sections + uncovered non-Panel unit tests | Filed as `#8737` |
| `REST-GAPS-01` (B) 5 `List<String> designGaps` DTOs | Excluded — open `#8652` |
| `UI-TABLE-01` (A) `PipelineDetailPanel` 7 raw tables | Excluded — open `#8653` |
| `design.modern` + `architecture.modern` `en-us` TMX | Excluded — open `#8675` |
| `auth.modern` + `profile.modern` + `home.modern` + `explorer@No actions` | Excluded — open `#8676` |
| `admin.*` + `users`/`workflow`/`role`/`categories` `en-us` TMX | Excluded — open `#8677` |
| `explorer-site-create-type-picker.spec.js:222` skip + LDAP spec | Excluded — open `#8679` |
| `perc.ui.developer@*` batch D (623–624 keys) | Excluded — open `#8683` |
| Developer dead `*_GAP_*`/`PLACEHOLDER_*` keys + preferences/API-key specs | Excluded — open `#8685` |
| `perc.ui.explorer@*` non-en translation backfill | Excluded — open `#8079`, `#8486`, `#8487` |
| `build:legacy` / `WebUI/war/` Layer 5 JS/CSS deletion | Excluded — blocked `#8077` |
| `specs/989` T056a/T056c, `992` T084/T087/T090, `997` T009/T011 | Excluded — human QA/UAT/GA gates |
| `refill-20261218-explorer-developer-parity` (`#8540`–`#8552`) | Already shipped on `origin/main` |
| `editor/` 10 raw `<table>` files & `design/` 3 raw `<table>` files | Intentionally deferred (verify inline-editable vs catalog) |
| `DeveloperUi.tmx` & newly cataloged `CmsUi.tmx` non-en TUV backfill | Intentionally deferred until `en-us` parity lands (`#8675`–`#8677`, `#8683`, `#8729`) |
| `PipelinesAdaptor.java` (9,647 lines) / `PipelineDetailPanel.tsx` (9,348 lines) decomposition | Intentionally deferred (large refactor; keep separate from feature refill) |
| `deployer/src/main/` legacy `TODO` / `UnsupportedOperationException` | Intentionally deferred (low product priority; audit if deployer track opens) |

## Reconciliation instructions for the next refill

1. Check merge/close status of `#8727`–`#8737` and `#8652`, `#8653`, `#8675`–`#8677`, `#8679`, `#8683`, `#8685` against `origin/main`.
2. Re-run an escape-aware `en-us` TMX scan on `CmsUi.tmx` and `DeveloperUi.tmx` — once `#8675`–`#8677`, `#8683`, and `#8729` merge, `en-us` parity should be ~100%, leaving non-`en-us` translation backfill (`DeveloperUi.tmx` ~426/2,673 translated; `CmsUi.tmx` `assembly`/`editor`/`publish`/etc.) as the main i18n track.
3. Audit `editor/` (10 files) and `design/` (3 files) raw `<table>` sites to determine whether any are catalog tables suitable for `SimpleCatalogTable`.
