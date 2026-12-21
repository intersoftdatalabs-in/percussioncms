# Backlog Refill Audit Trail (`2026-12-21`)

- **Baseline:** `origin/main` @ `4c0312d6a2` (local `HEAD` was 2 commits behind at `4f7b88ce60`; all audit commands ran against `origin/main`).
- **Active GH identity:** `natechadwick-intsof` (verified via untruncated `gh auth status --no-refresh`).
- **Open non-blocked epics audited:** `#4530`, `#1690`.
- **Open PRs at audit time:** 0.
- **Open issues at audit time:** 28 total (11 actionable product backlog issues prior to refill).

---

## 1. Reconciliation of Prior Refill Drafts (`openspec/changes/refill-*/`)

Total prior refill slices: **51** (**44 merged**, **7 open and already tracked** — do not re-file).

| Draft | Slices | Merged | Still Open (tracked) |
|---|---:|---:|---|
| `refill-20261218-explorer-developer-parity` | 13 (`#8540`–`#8552`) | 13/13 | none |
| `refill-20261220-explorer-developer` | 13 (`#8644`–`#8656`) | 11/13 | `#8652`, `#8653` |
| `refill-20261220-i18n-acl-docs-qa` | 14 (`#8673`–`#8686`) | 14/14 | none (`#8679` shipped via PR `#8751` `10d2a9c2b4`) |
| `refill-20261220-tables-i18n-docs-hygiene` | 11 (`#8727`–`#8737`) | 6/11 | `#8729`, `#8730`, `#8731`, `#8732`, `#8733` |

Shipped commits from the latest draft (`refill-20261220-tables-i18n-docs-hygiene`):
- `#8727` → PR `#8754` (`9d4d0e7e3d`; `product-docs/8.2/developer/rest.md:3845-3851`)
- `#8728` → PR `#8761` (`0bec8a228f`)
- `#8734` → PR `#8750` (`9683906d74`)
- `#8735` → PR `#8752` (`3e9600af3f`)
- `#8736` → PR `#8757` (`4f7b88ce60`)
- `#8737` → PR `#8762` (`4c0312d6a2`)

*(All 4 prior `tasks.md` files still have unchecked `- [ ]` boxes on disk; rely on the merge table above rather than those checkboxes.)*

---

## 2. Epic & Spec Findings

### Epics
- **`#4530` (`[8.2] Content Explorer — next product increments`):** All 3 bullets under `## Planned children` are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- **`#1690` (`[8.2] Developer module — post-P0 follow-ons`):** No `## Planned children` section. Open child issues at audit time: `#8756`, `#8749`, `#8746`, `#8653`, `#8652`, `#8616`, `#8703`, `#8760`.

### `specs/*/tasks.md` (all 10 checked on `origin/main`)
**0 agent-actionable unshipped product gaps remain.**
- Zero unchecked: `008-dce-phase3-action-depth`, `009-content-explorer-increments`, `990-unified-publishing-ui`, `993-workflow-admin-react-ui`, `995-react-content-editor`, `996-react-active-assembly`.
- Missing file: `2400-dce-explorer-parity/tasks.md` does not exist on `origin/main`.
- Human/QA/release-gate only:
  - `989-react-cui-widget-builder/tasks.md:147,149` (`T056a` `#6083`, `T056c` `#6087`)
  - `992-react-content-explorer/tasks.md:267,270,274` (`T084` `#6093`, `T087` `#6148`, `T090` `#6149`)
  - `997-developer-workbench-parity/tasks.md:26,31` (`T009`, `T011`)

---

## 3. Verified Counts on `origin/main` @ `4c0312d6a2`

### Native Browser Dialogs (`WebUI/src/main/ts/`, non-test)
- `contentExplorer/`: **39** `window.*` hits (`ContentExplorerShell.tsx:2882,4444`, `FolderSecurityPanel.tsx:175`, `ReducedActions.tsx:197,202`, `actionDispatch.ts` 32 `window.confirm` + 2 `window.prompt`). Note: `RevisionsPanel.tsx:253` uses an optional injected `confirm` prop, not a browser global.
- `publishing/`: **22** unconditional `window.confirm` / `window.prompt` hits across 10 files (`SiteWorkspace.tsx` 7, `EditionEditor.tsx` 4, `ContextsPanel.tsx` 2, `RuntimeSection.tsx` 2, `StatusSection.tsx` 2, `DesignSection.tsx` 1, `dirtyFormContext.tsx` 1, `ServerEditor.tsx` 1, `ContentListEditor.tsx` 1, `DeliveryTypesPanel.tsx` 1).
- `admin/`: **3** (`TaskLogsSection.tsx:88`, `TasksSection.tsx:83` hardcoded English `alert(...)`, `TasksSection.tsx:90`).
- `workflowAdmin/`: **7** (`CategoriesSection.tsx:251`, `RolesSection.tsx:78`, `UsersSection.tsx:78`, `WorkflowSection.tsx:385,388,396,450`).
- `editor/`: **8** (`EditorHost.tsx:5719,5760,5804,5857,5939,6788,7101,7430`).
- Singletons: **4** real (`ArchitectureShell.tsx:216`, `AssemblyHost.tsx:1475`, `GoogleSetupWidget.tsx:177`, `WidgetBuilderApp.tsx:209`).
- **Excluded (already fixed):** `developer/ApplicationFileDetailPanel.tsx:106` — `#8734` (PR `#8750`) replaced `window.confirm` with `CatalogConfirmDialog`; line 106 is an injected callback.

### Raw `<table>` Elements Outside `#8653` / `#8730` / `#8731` / `#8732`
- `design/`: **3** read-only (`PageTemplateLayoutPanel.tsx:472`, `TemplateSourceEditor.tsx:719`, `TemplateVersionHistoryPanel.tsx:301`).
- `editor/`: **3** read-only (`EditorSiteImpactPanel.tsx:187,213`, `EditorWorkflowHistoryPanel.tsx:98`) + **3** excluded diff/editable widgets (`EditorHost.tsx:9140`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
- `developer/`: **8** (`CatalogTable.tsx:187` wrapper + 7 in `PipelineDetailPanel.tsx` covered by `#8653`).

### `WebUI/src/main/ts/developer/` Vitest Coverage
- 46 `*DetailPanel.tsx` / `*Section.tsx` / `*Dialog.tsx`: 35 tested, **11 missing**.
- Other `.tsx` components: **7 missing**.
- Total missing matching Vitest suites: **18** (split across `#8773` [7], `#8774` [5], `#8775` [6]).

### `apibridge/` & `rest/` Audit (Outside `#8756` & `#8652`)
- `List<String> designGaps` DTOs in `rest/`: **5** — all 5 already in `#8652`.
- Blatant stale `DesignGap` backend emissions: **0**.
- Active `TODO` stubs outside `#8756`: **1** (`MkdGcmCorrectionService.java:76,90`, filed as `#8776`).
- Client-side stale-gap stripping helpers (deferred, overlaps `#8652`): `pipelinesApi.ts:75,78,81,141-155`, `searchesApi.ts:337-338,347`, `viewsApi.ts:406-421`.

### `product-docs/8.2/` Audit
- 73 markdown files, 73 unique `id:` values, 0 broken `id:` refs, 0 broken relative links, 0 `TODO`/`TBD`/`FIXME`.
- 63 class-level `@Path` resources in `rest/`:
  - **1 completely absent** from all `product-docs/8.2/` pages: `/i18n/corrections` (`I18nCorrectionsResource.java:43`).
  - **16 missing from `rest.md`** (mentioned only in `admin/*.md`).

### `modules/perc-qa-automation/frontend/tests/` Audit
- `test.skip` / `.skip(`: 232 non-comment conditional/env-gate lines across 89 files; **0** `test.fixme`; **0** `TODO`/`FIXME`.
- Only 7 non-comment sites carry a `BUG`/issue ref (mostly `--with-dts` / fixture gates).
- Concrete un-covered/shallow areas filed as `#8772`: `SiteRootBrowser.tsx` (0 mentions), `admin-auth-readiness.spec.js` (90 LOC / 2 tests), `admin-server-console.spec.js` (108 LOC / 3 tests).

### TMX Non-English Translation Backlog (Measured, Deferred for Future Refill)
- `DeveloperUi.tmx` (3,303 TUs): `perc.ui.developer` has **2,869** keys missing ALL non-en translations (87%).
- `CmsUi.tmx` (5,626 TUs; `SystemResources.tmx` is 645/645 translated; `ResourceBundle.tmx` has 0 TUs):
  - `perc.ui.editor`: 543 / 658 missing all non-en (83%)
  - `perc.ui.publish`: 423 / 779 missing all non-en (54%)
  - `perc.ui.admin`: 253 / 324 missing all non-en (78%)
  - `perc.ui.design`: 253 / 257 missing all non-en (98%)
  - `perc.ui.assembly`: 121 / 121 missing all non-en (100%)
  - `perc.ui.auth`: 78 / 78 missing all non-en (100%)
  - `perc.ui.architecture`: 74 / 197 missing all non-en (38%)
  - `perc.ui.profile`: 73 / 156 missing all non-en (47%)
  - `perc.ui.home`: 30 / 72 missing all non-en (42%)
  - `perc.ui.workflow`: 29 / 84 missing all non-en (35%)
  - `perc.ui.widgetbuilder`: 24 / 41 missing all non-en (59%)
  - `perc.ui.users`: 21 / 47 missing all non-en (45%)
  - `perc.ui.role`: 7 / 29 missing all non-en (24%)
  - `perc.ui.explorer`: covered by `#8486`, `#8487`, `#8079`.

### Java `@Disabled` / `@Ignore`
- `rest/src/test/`: **0**
- `modules/perc-i18n/src/test/`: **0**
- `projects/sitemanage/src/test/`: **106** across **89** files (legacy migration debt; 0 overlap with `#4530`/`#1690`).

---

## 4. Candidate Dedupe Verdicts

| Candidate | Verdict | Ref |
|---|---|---|
| Explorer native dialogs A (`ContentExplorerShell`, `FolderSecurityPanel`, `ReducedActions`) | **Filed** | `#8764` (`#4530`) |
| Explorer native dialogs B (`actionDispatch.ts` 34 fallbacks) | **Filed** | `#8765` (`#4530`) |
| Publishing native dialogs A (`SiteWorkspace`, `Runtime`, `Status`, `Design`, `dirtyFormContext`) | **Filed** | `#8766` (`#4530`) |
| Publishing native dialogs B (`ServerEditor`, `ContentListEditor`, `ContextsPanel`, `DeliveryTypesPanel`, `EditionEditor`) | **Filed** | `#8767` (`#4530`) |
| Admin & Workflow Admin native dialogs + `TasksSection.tsx:83` i18n | **Filed** | `#8768` (`#4530`) |
| Editor & Shell singleton native dialogs (`EditorHost` + 4 singletons) | **Filed** | `#8769` (`#4530`) |
| UI-TABLE-01 Design & Editor (6 read-only raw `<table>` elements) | **Filed** | `#8770` (`#4530`) |
| Product docs REST reference parity (`/i18n/corrections` + 16 resources) | **Filed** | `#8771` (`#4530`) |
| QA depth (`SiteRootBrowser` + `admin-auth-readiness` + `admin-server-console`) | **Filed** | `#8772` (`#4530`) |
| Developer WebUI Vitest A (7 Workflow components) | **Filed** | `#8773` (`#1690`) |
| Developer WebUI Vitest B (5 Rename/CT-Item-Exits sections) | **Filed** | `#8774` (`#1690`) |
| Developer WebUI Vitest C (6 utility/table components) | **Filed** | `#8775` (`#1690`) |
| Developer Backend `MkdGcmCorrectionService.java:76,90` TODO stub | **Filed** | `#8776` (`#1690`) |
| `ApplicationFileDetailPanel.tsx:106` `confirm()` | **Already shipped** | `#8734` / PR `#8750` (injected callback) |
| Sibling apibridge TODOs (`DisplayFormatAdaptor`, `FolderAdaptor`, `PageAdaptor`, `TemplateAdaptor`, `AssetAdaptor.previewAssetImport`) | **Excluded (existing)** | `#8756` |
| 5 `List<String> designGaps` DTOs | **Excluded (existing)** | `#8652` |
| `PipelineDetailPanel.tsx` 7 raw tables | **Excluded (existing)** | `#8653` |
| Content Explorer / Admin / Publishing raw tables | **Excluded (existing)** | `#8730`, `#8731`, `#8732` |
| Shell/Editor `CmsUi.tmx` en-us stragglers | **Excluded (existing)** | `#8729` |
| Dead Profile `COMING_SOON` / `UnavailableView` / `PercModernUI.mount` | **Excluded (existing)** | `#8733` |
| 15 orphaned `DeveloperUi.tmx` entries | **Excluded (existing)** | `#8746` |
| `developer-application-files-write.spec.js:221` stale notice | **Excluded (existing)** | `#8749` |
| `PSTransitionActionMenuHelper` empty class | **Excluded (existing)** | `#8659` |
| `ACTION_DATA_FLOW_RETIRED` missing TMX key | **Excluded (existing)** | `#8763` |
| `pipelinesApi.ts` / `searchesApi.ts` / `viewsApi.ts` stale-gap stripping helpers | **Deferred** | Re-evaluate after `#8652` merges |
| Non-en TMX backfill beyond `perc.ui.explorer@*` | **Deferred** | See Section 3 counts (`DeveloperUi.tmx` 2,869; `CmsUi.tmx` editor/publish/admin/design/assembly/etc.) |
| `unified-ui-plan.md` Home acceptance 10-item checklist | **Deferred** | Verification/sign-off pass for next refill |
| `editor/` diff & editable widget tables (`EditorHost.tsx:9140`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`) | **Deferred / intentional** | Not suitable for `SimpleCatalogTable` |
| `projects/sitemanage/src/test/` 106 `@Disabled` annotations | **Deferred** | Separate legacy unit-test epic |

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
