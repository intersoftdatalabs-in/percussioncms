# Backlog Refill Audit Trail (`2026-12-22`)

- **Baseline:** `origin/main` @ `545c8987da` (`test(perc-qa-automation): expand shallow QA specs and tighten brittle skips (#8829) (#8884)`).
- **Local worktree `HEAD` note:** `2a1ab2cc30` (6 commits behind `origin/main`); all code/TMX/spec counts below were verified directly against `origin/main`.
- **Active GH identity:** `natechadwick-intsof` (verified via untruncated `gh auth status --no-refresh`).
- **Open non-blocked epics audited:** `#4530`, `#1690`.
- **Open issues prior to refill:** 17 total (9 actionable product backlog issues prior to refill; rest are epics `#4530`/`#1690`, blocked `#1794`/`#6859`/`#7499`/`#8077`, manual study `#6093`, cycle-verify/bug/residual `#8781`/`#8883`/`#8885`/`#8886`/`#8887`).
- **Issues filed by this refill:** **15** (`#8888`–`#8902`).

---

## 1. Reconciliation of Prior Refill Drafts (`openspec/changes/refill-*/`)

All 6 prior refill drafts on disk (`77` total slices across `refill-20261218-*` through `refill-20261221-*`) were reconciled against live GitHub state:

| Draft | Slices | Closed/Merged | Still Open (tracked) |
|---|---:|---:|---|
| `refill-20261218-explorer-developer-parity` (`#8540`–`#8552`) | 13 | 13/13 | none |
| `refill-20261220-explorer-developer` (epics `#4530`/`#1690`) | 13 | 13/13 | none |
| `refill-20261220-i18n-acl-docs-qa` (`#8673`–`#8686`) | 14 | 14/14 | none |
| `refill-20261220-tables-i18n-docs-hygiene` (`#8727`–`#8737`) | 11 | 11/11 | none |
| `refill-20261221-dialogs-tables-docs-tests` (`#8764`–`#8776`) | 13 | 13/13 (`#8768`→`#8836`, `#8769`→`#8847`, `#8770`→`#8854`, `#8771`→`#8860`, `#8772`→`#8867`) | none |
| `refill-20261221-tables-dtos-tests-i18n-docs` (`#8821`–`#8833`) | 13 | 11/13 (`#8821`–`#8831` merged incl. `#8829`→`#8884`, `#8830`→`#8881`, `#8831`→`#8853`) | `#8832`, `#8833` |

**Other open issues excluded from refill:**
- Epics: `#4530`, `#1690`
- Blocked: `#1794`, `#6859`, `#7499`, `#8077`
- Manual study: `#6093`
- Non-en Explorer TMX: `#8079`, `#8486`, `#8487`
- Cycle verify / bug / residual: `#8781`, `#8883`, `#8885`, `#8886`, `#8887`

---

## 2. Epic, Spec & Modernization Tracker Findings

### Epics
- **`#4530` (`[8.2] Content Explorer — next product increments`):** All 3 bullets under `## Planned children` are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- **`#1690` (`[8.2] Developer module — post-P0 follow-ons`):** No `## Planned children` section; 7/7 linked sub-issues closed. Note: `#1690` comments flag `specs/997` `T009`/`T011` as human-gated and record repeated auto-unblock flips citing `#2065`.

### `specs/*/tasks.md` (23 files)
**20 files have 0 unchecked items. 3 files have 7 total unchecked items (all human/QA/UAT/GA-gated; 0 purely agent-doable):**
- `specs/989-react-cui-widget-builder/tasks.md:147` (`T056a` `#6083`, manual smoke) & `:149` (`T056c` `#6087`, human i18n sign-off)
- `specs/992-react-content-explorer/tasks.md:267` (`T084` `#6093`, usability study), `:270` (`T087` `#6148`, QA/UAT), `:274` (`T090` `#6149`, GA release manager)
- `specs/997-developer-workbench-parity/tasks.md:26` (`T009`, draft matrix shipped in `#8831`/`#8853`; human execution + QA filing remain) & `:31` (`T011`, closeout gated on `T009`)

### `docs/ai-generated/tasks/#000-unified-ui-plan/`
- `unified-ui-plan.md:122`: 1 unchecked item (Home manual smoke on docker/dev CMS — human-gated).
- `ui-layer-inventory.md`: 0 unchecked items.
- **Stale entries filed in `#8901`:**
  - `unified-ui-plan.md:38` — stale `UnavailableView` reference (0 matches in `WebUI/src/main/ts/`).
  - `unified-ui-plan.md:130` & `ui-layer-inventory.md:363` — `registry.ts` line range drifted to `27-116` (31 components accurate).
  - `ui-layer-inventory.md:176` — omits `.PsDojoLabelText` at line `72` of `css/aa/styles.css`.
  - `unified-ui-plan.md:149` — no active `PercModernUI.mount` bridge JSPs remain in `WebUI/`.
- Verified still accurate: `WebUI/war/services/*.js` (31), `controllers/*.js` (11), `views/*.js` (36); `PCM-PkgMgtUI/` and `WebUI/war/cui/` absent; `PSSearchResult.java:64,73` stale Javadoc comments.

---

## 3. Verified Counts on `origin/main` @ `545c8987da`

### TMX Non-English Translation Backlog (21 Ship-Matrix Locales)
TMX directory: `modules/perc-i18n/src/main/resources/i18n/`.
Ship-matrix locales (21): `ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`.

| Bundle | Total TUs | Complete (21/21) | Partial (1–20/21) | Missing all 21 (0/21) | Non-ship langs |
|---|---:|---:|---:|---:|---|
| `CmsUi.tmx` | 5,701 | 2,535 | 1,208–1,217 | 1,958 | `en-us: 5701`, `fr-ca: 5` |
| `DeveloperUi.tmx` | 3,295 | 404 | 23–24 | 2,868 | `en-us: 3295`, `fr-ca: 27` |
| `SystemResources.tmx` | 645 | 643 | 2 (`ja-jp` only) | 0 | `en-us: 645`, `fr-ca: 7` |
| `ResourceBundle.tmx` | 0 | 0 | 0 | 0 | none |

*(Minor +1 delta vs `refill-20261221` on `perc.ui.design`: `#8832` title cites 253, `origin/main` now has 254 incomplete `perc.ui.design.modern` TUs.)*

**Disjoint `CmsUi.tmx` incomplete TU partition (`3,166` total verified via Python script):**
- **Already open (`1,552`):** `perc.ui.explorer*` (`#8079`/`#8486`/`#8487`), `perc.ui.design*` (`#8832`), `perc.ui.assembly*` + `perc.ui.auth*` (`#8833`).
- **`#8888`:** `perc.ui.editor` `A`–`M` = **228** (226 missing-all, 2 partial).
- **`#8889`:** `perc.ui.editor` `N`–`Z` = **321** (318 missing-all, 3 partial).
- **`#8890`:** `perc.ui.publish.modern` = **292** (292 missing-all).
- **`#8891`:** `perc.ui.publish.*` non-modern + `perc.ui.publishing` = **141** (141 missing-all).
- **`#8892`:** `perc.ui.admin*` = **293** (255 missing-all, 38 partial).
- **`#8893`:** `perc.ui.architecture.modern` (74) + `perc.ui.profile.modern` (73) = **147** (147 missing-all).
- **`#8894`:** `perc.ui.home*` + `perc.ui.workflow*` + `perc.ui.widgetbuilder*` = **114** (84 missing-all, 30 partial).
- **`#8895`:** Residual non-explorer `CmsUi.tmx` = **78** (41 missing-all, 37 partial) + `SystemResources.tmx` `ja-jp` = **2**.
- Check: `1,552 + 228 + 321 + 292 + 141 + 293 + 147 + 114 + 78 = 3,166`.

**`DeveloperUi.tmx` incomplete TU partition (`2,891` by script: 23 partial + 2,868 missing-all):**
- **`#8896` (Batch 1):** 23 partial + `#` (12) + `A` (273) + `B` (33) = **341 TUs**.
- **`#8897` (Batch 2):** `D` (137) + `E` (130) + `F` (68) + `G` (16) = **351 TUs**.
- **`#8898` (Batch 3):** `H` (18) + `I` (69) + `J` (14) + `K` (14) + `L` (204) = **319 TUs**.
- **Deferred for next refill (`1,880` TUs):** `C` (570) + `M`–`Z` (1,310: `M:56, N:170, O:57, P:86, Q:3, R:167, S:355, T:241, U:59, V:28, W:33, X:4, Y:51`).

**Missing literal keys & parity guard:**
- **0** missing out of **7,380** unique literal `perc.ui.*@*` keys across 1,087 non-test `.ts`/`.tsx` files.
- **No** catalog-wide 21-locale parity guard in `modules/perc-i18n/src/test/` (only 8 per-slice `*TmxTest` files mention `zh-tw`).

### Hardcoded English `aria-label` / `placeholder` / `title` (`WebUI/src/main/ts/`, non-test)
- **2** remaining prose fallbacks (**filed in `#8900`**): `contentExplorer/ActionToolbar.tsx:425` (`aria-label={ariaLabel ?? "Action toolbar"}`), `contentExplorer/ContextMenu.tsx:241` (`aria-label={ariaLabel ?? "Context menu"}`).
- All other areas: **0** prose literals (remaining matches are example URLs/emails/masks like `admin@example.com`, `https://example.com`, `000000`, `XXXXX-XXXXX`).

### Native Browser Dialogs, Raw `<table>`, `designGaps` & Backend Hygiene
- `window.confirm` / `window.alert` / `window.prompt`: **0** executable calls (6 comment-only mentions).
- Raw `<table>` in JSX: **4** intentional only (`CatalogTable.tsx:305`, `EditorHost.tsx:9143`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
- `designGaps?: string[]` / `List<String> designGaps`: **0** in `WebUI/src/main/ts/` and `rest/src/main/`.
- `*_DESIGN_GAPS` static fallback constants in `WebUI/src/main/ts/api/developer/`: **5 empty + 5 non-empty** (**filed in `#8902`**).
- `TODO` / `FIXME` / `@ts-ignore` / `@ts-expect-error`: **0** each in `WebUI/src/main/ts/`, `rest/src/main/`, and `apibridge/`.
- `sitemanage/src/test/` `@Disabled`/`@Ignore` matching `apibridge|developer|contentexplorer|explorer`: **0** across 210 files.

### WebUI Vitest Coverage (`*Panel/*Section/*Dialog/*Editor.tsx`, 282 total)
- **266** have dedicated test files under `WebUI/src/test/`.
- **2** have **0** test refs anywhere (`architecture/RenameSectionDialog.tsx`, `architecture/SectionTreePickerDialog.tsx`) + **14** ref-only (`contentExplorer`: 6, `design`: 1, `editor`: 2, `home/sections`: 1, `publishing/components`: 2, `publishing/sections`: 2) — **filed in `#8899`**.

### Playwright QA Coverage (`modules/perc-qa-automation/frontend/tests/`)
- **1,024** `*.spec.*` files; **0** `test.fixme`; **215** conditional `test.skip(` (0 unconditional top-level skips).
- **3** shallow specs (<40 lines) — **filed in `#8900`**: `publishing/designInfrastructure.spec.js` (23L), `publishing/statusLogs.spec.js` (27L), `publishing/serverConfig.spec.js` (28L).

### `product-docs/8.2/` (73 Markdown files)
- `AuthReadinessPanel.tsx`: **0** mentions (**filed in `#8901`**).
- 6 non-index thin guides (<100 lines):
  - `admin/package-manager.md` (80L), `admin/action-page.md` (88L), `admin/workflow-admin.md` (91L) (**filed in `#8901`**).
  - `developer/build-source.md` (80L), `developer/nav-slots-manifest.md` (83L), `developer/extensions.md` (84L) (**filed in `#8902`**).

---

## 4. Candidate Dedupe Verdicts

| Candidate | Verdict | Ref |
|---|---|---|
| `CmsUi.tmx` Editor `A`–`M` (228 TUs, 21 locales) | **Filed** | `#8888` (`#4530`) |
| `CmsUi.tmx` Editor `N`–`Z` (321 TUs, 21 locales) | **Filed** | `#8889` (`#4530`) |
| `CmsUi.tmx` Publish Modern (292 TUs, 21 locales) | **Filed** | `#8890` (`#4530`) |
| `CmsUi.tmx` Publish Sub-namespaces & `publishing` (141 TUs) | **Filed** | `#8891` (`#4530`) |
| `CmsUi.tmx` Admin (293 TUs: 255 missing-all + 38 partial) | **Filed** | `#8892` (`#4530`) |
| `CmsUi.tmx` Architecture & Profile (147 TUs) | **Filed** | `#8893` (`#4530`) |
| `CmsUi.tmx` Home, Workflow & Widget Builder (114 TUs) | **Filed** | `#8894` (`#4530`) |
| `CmsUi.tmx` Residual (78 TUs) + `SystemResources.tmx` `ja-jp` (2) | **Filed** | `#8895` (`#4530`) |
| `DeveloperUi.tmx` Batch 1 (23 partial + `#`, `A`–`B` = 341 TUs) | **Filed** | `#8896` (`#1690`) |
| `DeveloperUi.tmx` Batch 2 (`D`–`G` = 351 TUs) | **Filed** | `#8897` (`#1690`) |
| `DeveloperUi.tmx` Batch 3 (`H`–`L` = 319 TUs) | **Filed** | `#8898` (`#1690`) |
| WebUI Vitest final 16 components (2 untested + 14 ref-only) | **Filed** | `#8899` (`#4530`) |
| 3 shallow publishing Playwright specs + 2 `aria-label` fallbacks | **Filed** | `#8900` (`#4530`) |
| `AuthReadinessPanel` docs, 3 thin admin guides, stale UI inventory | **Filed** | `#8901` (`#4530`) |
| 3 thin developer guides + 10 `*_DESIGN_GAPS` client constants | **Filed** | `#8902` (`#1690`) |
| `perc.ui.design` & `perc.ui.assembly`+`auth` 21-locale backfills | **Excluded (existing)** | `#8832`, `#8833` |
| `perc.ui.explorer@` non-en translation batches | **Excluded (existing)** | `#8079`, `#8486`, `#8487` |
| Native dialogs, raw `<table>`, `designGaps?: string[]`, prior Vitest/QA/docs | **Already shipped** | `#8764`–`#8776`, `#8821`–`#8831` |
| `DeveloperUi.tmx` `C` (570) & `M`–`Z` (1,310) | **Deferred** | Next refill run (`1,880` TUs remaining) |
| Human/QA/GA gates (`specs/989`, `992`, `997`, `unified-ui-plan.md:122`) | **Deferred (human gate)** | `#6083`, `#6087`, `#6093`, `#6148`, `#6149`, `T009`/`T011` |
| Blocked / legacy jQuery Layer 5 / cycle-verify / bug | **Excluded (existing)** | `#1794`, `#6859`, `#7499`, `#8077`, `#8781`, `#8883`, `#8885`–`#8887` |

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
