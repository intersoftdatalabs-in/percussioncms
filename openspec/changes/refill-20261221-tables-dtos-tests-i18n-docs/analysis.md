# Backlog Refill Audit Trail (`2026-12-21`, Batch 2)

- **Baseline:** `origin/main` @ `fa185706d8` (`fix(rest): migrate 5 pipelines/apps/relationship/search/view DTOs to structured DesignGap (#8652) (#8820)`).
- **Active GH identity:** `natechadwick-intsof` (verified via untruncated `gh auth status --no-refresh`).
- **Open non-blocked epics audited:** `#4530`, `#1690`.
- **Open PRs at audit time:** 1 (`#8818`, Dependabot `tomcat-catalina` 11.0.26 → 11.0.29).
- **Open issues at audit time:** 23 total (11 actionable product backlog issues prior to refill).
- **Issues filed by this refill:** **13** (`#8821`–`#8833`).

---

## 1. Reconciliation of Prior Refill Drafts (`openspec/changes/refill-*/`)

Total prior refill slices: **64** (**59 closed/merged**, **5 still OPEN and already tracked** — do not re-file).

*(Note: All 5 prior refill directories still exist on disk with unchecked `- [ ]` boxes in `tasks.md`; rely on the verified GitHub merge table below.)*

| Draft | Slices | Closed/Merged | Still Open (tracked) |
|---|---:|---:|---|
| `refill-20261218-explorer-developer-parity` (`#8540`–`#8552`) | 13 | 13/13 | none |
| `refill-20261220-explorer-developer` (`#8644`–`#8656`) | 13 | 13/13 (`#8652`→PR `#8820`, `#8653`→PR `#8815`) | none |
| `refill-20261220-i18n-acl-docs-qa` (`#8673`–`#8686`) | 14 | 14/14 | none |
| `refill-20261220-tables-i18n-docs-hygiene` (`#8727`–`#8737`) | 11 | 11/11 (`#8729`→`#8780`, `#8730`→`#8782`, `#8731`→`#8785`, `#8732`→`#8792`, `#8733`→`#8804`) | none |
| `refill-20261221-dialogs-tables-docs-tests` (`#8764`–`#8776`) | 13 | 8/13 (`#8764`→`#8810`, `#8765`→`#8814`, `#8766`→`#8816`, `#8767`→`#8819`, `#8773`→`#8784`, `#8774`→`#8789`, `#8775`→`#8799`, `#8776`→`#8808`) | `#8768`, `#8769`, `#8770`, `#8771`, `#8772` |

Other open issues excluded from refill:
- Epics: `#4530`, `#1690`
- Blocked: `#1794`, `#6859`, `#7499`, `#8077`
- Manual study: `#6093`
- Non-en Explorer TMX: `#8079`, `#8486`, `#8487`
- Open residual/complexity follow-ons: `#8703`, `#8781`, `#8791`, `#8802`, `#8803`, `#8811`, `#8813`, `#8817`

---

## 2. Epic, Spec & Modernization Tracker Findings

### Epics
- **`#4530` (`[8.2] Content Explorer — next product increments`):** All 3 bullets under `## Planned children` are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- **`#1690` (`[8.2] Developer module — post-P0 follow-ons`):** No `## Planned children` section. All 7 linked sub-issues (`#6062`–`#6067`, `#6070`) are closed.

### `specs/*/tasks.md`
**7 total unchecked items across 3 files:**
- `specs/989-react-cui-widget-builder/tasks.md:147` (`T056a` `#6083`, manual smoke) & `:149` (`T056c` `#6087`, human i18n sign-off) — non-agent gate.
- `specs/992-react-content-explorer/tasks.md:267` (`T084` `#6093`, usability study), `:270` (`T087` `#6148`, QA/UAT), `:274` (`T090` `#6149`, GA release manager) — non-agent gate.
- `specs/997-developer-workbench-parity/tasks.md:26` (`T009`, agent-draftable — **filed inside `#8831`**) & `:31` (`T011`, closeout depending on T009/QA).
- Zero unchecked in: `008-dce-phase3-action-depth`, `009-content-explorer-increments`, `990-unified-publishing-ui`, `993-workflow-admin-react-ui`, `995-react-content-editor`, `996-react-active-assembly`.

### `docs/ai-generated/tasks/#000-unified-ui-plan/`
- `unified-ui-plan.md:107-116` — 10/10 Wave 1 Home acceptance checklist items still unchecked (**filed inside `#8830`**).
- `ui-layer-inventory.md:122-177` — stale historical tables referencing `dojoType`/Dojo script tags deleted in `#8541`/`#8344` (**filed inside `#8830`**).
- Residual legacy noted (out of scope / delete-bound debt): jQuery Layer 5 (`WebUI/war/services/` 31, `controllers/` 11, `views/` 36), Publishing Reports, XML Application Editor (Workbench external).

---

## 3. Verified Counts on `origin/main` @ `fa185706d8`

### Client-Side Stale-Gap Helpers & `designGaps` DTOs
- Stale-gap stripping helpers (`withoutStalePipeline*Gap`, `withoutStaleSearchWriteGap`, `withoutStaleViewWriteGap`) were **already deleted** in `fa185706d8` (`#8652` / PR `#8820`). `git grep -n -E 'strip.*gap|stale.*gap|STALE_.*GAP' -- 'WebUI/src/main/ts/'` returns **0 matches**.
- All **20** `rest/src/main/` DTOs with `getDesignGaps()` now use `List<DesignGap>`.
- **4** client-side-only DTOs in `WebUI/src/main/ts/api/developer/types.ts` still use `designGaps?: string[]` (**filed as `#8822`**): `ActionMenu` (`:1576` / `actionMenusApi.ts:396`), `ExtensionDef` (`:1788` / `extensionsApi.ts:331`), `WorkflowDef` (`:2011` / `workflowsApi.ts:130`), `Site` (`:2102` / `sitesApi.ts:327`).

### Native Browser Dialogs (`WebUI/src/main/ts/`, non-test)
- **15** remaining `window.confirm` calls (0 `window.alert`, 0 `window.prompt`).
- **0 outside `#8768` (5 calls) and `#8769` (11 calls across `EditorHost.tsx` + 3 singletons).**

### Raw `<table>` Elements (`WebUI/src/main/ts/`, non-test)
- Outside `CatalogTable.tsx:305` (shared wrapper), `#8770` (6 Design/Editor read-only tables), and 3 intentional diff/editable widgets (`EditorHost.tsx:9140`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`):
- **5 remaining in `publishing/components/`** (**filed as `#8821`**): `ItemPublishingHistoryPanel.tsx:210`, `ItemStagedStatusPanel.tsx:239`, `LogDetailsPanel.tsx:190`, `SitePublishingHistoryPanel.tsx:289`, `StatusJobDetailPanel.tsx:219`.

### Backend `TODO` / `FIXME` / `UnsupportedOperationException` & `@Disabled`
- `rest/src/main/`: **0** matches.
- `projects/sitemanage/src/main/java/com/percussion/apibridge/`: only intentional `AssetAdaptor.java:1210` (binary multipart) and default methods in `PipelinesAdaptor.java:9264,9275,9286`.
- `projects/sitemanage/src/test/`: **106** `@Disabled`/`@Ignore` annotations (**0** matching `apibridge|developer|contentexplorer|explorer`).
- `modules/perc-i18n/src/test/`: **0** `@Disabled`/`@Ignore`.

### Hardcoded English `aria-label` / `placeholder` Literals (`WebUI/src/main/ts/`, non-test)
- `contentExplorer/`: **0** hits.
- `developer/`: **12** hits (**filed as `#8824`**): `KeywordEditorPanel.tsx:2566,2599,2631`, `ObjectAclSection.tsx:1011`, `PipelineDetailPanel.tsx:5786,7618`, `RelationshipTypeDetailPanel.tsx:1578`, `SlotDetailPanel.tsx:2110`, `TemplateCreatePanel.tsx:422`, `VirtualSiteSourcePanel.tsx:616,631,652`.
- `publishing/` (9), `admin/` (3, excl. `TasksSection.tsx:83` in `#8768`), `editor/` (1) (**filed as `#8823`**): `LogDetailsPanel.tsx:187`, `ContextsPanel.tsx:1769,1778,2845`, `SiteDesignPanel.tsx:502,512,517`, `DesignSection.tsx:548`, `LogsSection.tsx:279,335`, `TasksSection.tsx:312`, `AuthReadinessPanel.tsx:344`, `SecurityAuditLogViewer.tsx:439`, `TipTapToolbar.tsx:1194`.

### WebUI Vitest Coverage (`*Panel/*Section/*Dialog/*Editor.tsx`)
Total **253** components: **192** exact `.test.ts(x)`, **25** ref-only, **36 NO test ref anywhere**:
- `admin/`: 8/8 exact (**0** missing)
- `developer/`: 87/87 exact (**0** missing)
- `design/`: 8 missing (**filed as `#8825`**)
- `editor/`: 8 missing (**filed as `#8826`**)
- `publishing/`: 11 missing (**filed as `#8827`**)
- `contentExplorer/`: 7 missing + `workflowAdmin/`: 2 missing (**filed as `#8828`**)

### Playwright E2E Coverage (`modules/perc-qa-automation/frontend/tests/`)
- **1,022** spec files; **0** `test.fixme`; **229** non-comment `test.skip`/`.skip(` lines (30 DTS, mostly empty-catalog gates; 34 non-standard `test.skip(true, ...)`).
- Brittle skip gates (`bug-3362`, `bug-3363`, `bug-2284`, `developer-content-type-workflow-association`, `explorer-views`) + 7 shallow specs outside `#8772` **filed as `#8829`**.

### `product-docs/8.2/` (73 files)
- `SiteRootBrowser` — **0** mentions (**filed in `#8830`**).
- Thin Developer workbench guides (`developer-server-configs.md` 70L, `developer-database-explorer.md` 77L, `developer-problems.md` 77L, `developer-file-explorer.md` 82L, `developer-object-sorter.md` 84L, `developer-api-keys.md` 88L, `developer/shell-ia.md` 58L) — **filed in `#8831`**.

### TMX Non-English Translation Backlog (21 Ship-Matrix Locales)
Ship-matrix locales: `ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`.
- **Missing literal keys in `WebUI/src/main/ts/`:** **0** out of **7,360** distinct `perc.ui.*@*` literals.
- `SystemResources.tmx`: **645 / 645** complete across all 21 locales. `ResourceBundle.tmx`: 0 TUs.
- `DeveloperUi.tmx`: **3,288** TUs — **2,861 missing ALL 21**, **23 partial** (incl. `nb` on 23 TUs), **404 complete** (deferred for dedicated refill slices).
- `CmsUi.tmx`: **5,687** TUs — **1,944 missing ALL 21**, **1,208 partial**, **2,535 complete**:
  - `perc.ui.design`: 253 / 257 missing all 21 (**filed as `#8832`**)
  - `perc.ui.assembly`: 121 / 121 missing all 21 (**filed as `#8833`**)
  - `perc.ui.auth`: 78 / 78 missing all 21 (**filed as `#8833`**)
  - Deferred namespaces for next refills:
    - `perc.ui.editor`: 543 / 663 missing all 21 (+5 partial)
    - `perc.ui.publish`: 423 / 779 missing all 21
    - `perc.ui.admin`: 253 / 324 missing all 21 (+38 partial)
    - `perc.ui.architecture`: 74 / 197 missing all 21
    - `perc.ui.profile`: 73 / 155 missing all 21
    - `perc.ui.home`: 30 / 73 missing all 21 (+5 partial)
    - `perc.ui.workflow`: 29 / 84 missing all 21
    - `perc.ui.widgetbuilder`: 24 / 51 missing all 21 (+10 partial)
    - `perc.ui.users`: 21 / 47 missing all 21
    - `perc.ui.categories`: 10 / 16 missing all 21
    - `perc.ui.role`: 7 / 29 missing all 21
    - `perc.ui.explorer`: tracked in `#8079`, `#8486`, `#8487` (`ACTION_DATA_FLOW_RETIRED` exists in `CmsUi.tmx` with `en-us` + `lou` only).
- **Parity guard gap:** No catalog-wide 21-locale completeness guard exists in `modules/perc-i18n/src/test/`; only targeted per-slice tests enforce all 21 locales.

---

## 4. Candidate Dedupe Verdicts

| Candidate | Verdict | Ref |
|---|---|---|
| `UI-TABLE-01` Publishing 5 remaining raw `<table>` elements | **Filed** | `#8821` (`#4530`) |
| Developer 4 client-side `designGaps?: string[]` DTOs | **Filed** | `#8822` (`#1690`) |
| Hardcoded `aria-label`/`placeholder` in `publishing/`, `admin/`, `editor/` | **Filed** | `#8823` (`#4530`) |
| Hardcoded `aria-label`/`placeholder` in `developer/` (12 hits) | **Filed** | `#8824` (`#1690`) |
| Design WebUI Vitest (8 untested dialogs/panels) | **Filed** | `#8825` (`#4530`) |
| Editor WebUI Vitest (8 untested dialogs/panels) | **Filed** | `#8826` (`#4530`) |
| Publishing WebUI Vitest (11 untested panels) | **Filed** | `#8827` (`#4530`) |
| Explorer (7) & Workflow Admin (2) WebUI Vitest | **Filed** | `#8828` (`#4530`) |
| QA depth (7 shallow specs) & brittle `test.skip` hygiene | **Filed** | `#8829` (`#4530`) |
| `SiteRootBrowser` docs, Dojo table refresh & Home acceptance checklist | **Filed** | `#8830` (`#4530`) |
| Developer thin product docs (7 guides) & `T009` trial matrix | **Filed** | `#8831` (`#1690`) |
| `CmsUi.tmx` 21-locale backfill: `perc.ui.design` (253 keys) | **Filed** | `#8832` (`#4530`) |
| `CmsUi.tmx` 21-locale backfill: `perc.ui.assembly` (121) + `perc.ui.auth` (78) | **Filed** | `#8833` (`#4530`) |
| `pipelinesApi`/`searchesApi`/`viewsApi` stale-gap helpers | **Already shipped** | `#8652` / PR `#8820` (`fa185706d8`) |
| `perc.ui.design.modern` & `perc.ui.assembly@*` `en-us` cataloging | **Already shipped** | `#8675`, `#8647` (distinct from 21-locale backfill `#8832`/`#8833`) |
| Admin/WorkflowAdmin & Editor/Singleton native dialogs | **Excluded (existing)** | `#8768`, `#8769` |
| Design & Editor 6 read-only raw `<table>` elements | **Excluded (existing)** | `#8770` |
| REST API reference (`/i18n/corrections` + 16 resources) | **Excluded (existing)** | `#8771` |
| `SiteRootBrowser` Playwright + `admin-auth-readiness`/`admin-server-console` | **Excluded (existing)** | `#8772` |
| `perc.ui.explorer@` non-en translation batches A/B | **Excluded (existing)** | `#8079`, `#8486`, `#8487` |
| Residual complexity/bug issues | **Excluded (existing)** | `#8703`, `#8781`, `#8791`, `#8802`, `#8803`, `#8811`, `#8813`, `#8817` |
| `DeveloperUi.tmx` (2,861 missing-all) & remaining `CmsUi.tmx` namespaces (`editor`, `publish`, `admin`, `architecture`, `profile`, `home`, `workflow`, `widgetbuilder`, `users`, `categories`, `role`) | **Deferred** | Next refill candidates (see Section 3 exact counts) |
| `projects/sitemanage/src/test/` 106 `@Disabled` annotations | **Deferred** | Separate legacy unit-test epic |

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
