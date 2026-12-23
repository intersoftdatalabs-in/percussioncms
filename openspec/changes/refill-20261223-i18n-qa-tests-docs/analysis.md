# Backlog Refill Audit Trail (`2026-12-23`)

- **Baseline:** `origin/main` @ `8083917cba` (`fix(perc-i18n): backfill perc.ui.editor A-M translations across 21 locales (#8888) (#8944)`).
- **Local worktree `HEAD` note:** `9a61fbfdb8` (behind `origin/main`); all code, TMX, spec, and doc counts below were verified directly against `origin/main` (`8083917cba`). *(Note: remote `origin/main` moved to `3f9695c9b5` during the read-only audit; local ref `origin/main` = `8083917cba` was queried consistently.)*
- **Active GH identity:** `natechadwick-intsof` (verified via untruncated `gh auth status --no-refresh`).
- **Open non-blocked epics audited:** `#4530`, `#1690`.
- **Actionable product backlog prior to refill:** 14 (target: up to 10 FAT vertical slices).
- **Issues filed by this refill:** **10** (`#8949`–`#8958`).

---

## 1. Reconciliation of Prior Refill Drafts (`openspec/changes/refill-*/`)

All 7 prior committed refill drafts (`92` total slices across `refill-20261218-*` through `refill-20261222-*`) were reconciled against live GitHub state:

| Draft | Slices | Closed/Merged | Still Open (tracked) |
|---|---:|---:|---|
| `refill-20261218-explorer-developer-parity` (`#8540`–`#8552`) | 13 | 13/13 | none |
| `refill-20261220-explorer-developer` (epics `#4530`/`#1690`) | 13 | 13/13 | none |
| `refill-20261220-i18n-acl-docs-qa` (`#8673`–`#8686`) | 14 | 14/14 | none |
| `refill-20261220-tables-i18n-docs-hygiene` (`#8727`–`#8737`) | 11 | 11/11 | none |
| `refill-20261221-dialogs-tables-docs-tests` (`#8764`–`#8776`) | 13 | 13/13 | none |
| `refill-20261221-tables-dtos-tests-i18n-docs` (`#8821`–`#8833`) | 13 | 13/13 (`#8832`, `#8833` now closed) | none |
| `refill-20261222-i18n-tests-qa-docs` (`#8888`–`#8902`) | 15 | 8/15 (`#8888`, `#8896`–`#8902` closed) | `#8889`, `#8890`, `#8891`, `#8892`, `#8893`, `#8894`, `#8895` |

**Other open issues excluded from refill (not re-filed):**
- Epics: `#4530`, `#1690`
- Blocked: `#1794`, `#6859`, `#7499`, `#8077`
- Manual study: `#6093`
- Explorer TMX: `#8079`, `#8486`, `#8487`
- DeveloperUi TMX (remaining batches — PRs open for `#8932`/`#8933`): `#8932` (PR `#8945`), `#8933` (PR `#8947`), `#8934`, `#8935`
- Product Docs thin admin guides: `#8923` (`#8925` closed)
- Residual / QA / copy-edit: `#8781`, `#8941`, `#8942`, `#8943`

---

## 2. Epic, Spec & Modernization Tracker Findings

### Epics
- **`#4530` (`[8.2] Content Explorer — next product increments`):** All 3 bullets under `## Planned children` are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- **`#1690` (`[8.2] Developer module — post-P0 follow-ons`):** No `## Planned children` section; 7/7 original sub-issues closed.

### `specs/*/tasks.md` (23 files on `origin/main`)
**20 of 23 files have 0 unchecked items. 3 files have 7 total unchecked items — all human/QA/GA-gated (0 agent-only tasks):**
- `specs/989-react-cui-widget-builder/tasks.md:147` (`T056a` `#6083`, manual smoke) & `:149` (`T056c` `#6087`, human i18n sign-off)
- `specs/992-react-content-explorer/tasks.md:267` (`T084` `#6093`, usability study), `:270` (`T087` `#6148`, QA/UAT), `:274` (`T090` `#6149`, GA release manager)
- `specs/997-developer-workbench-parity/tasks.md:26` (`T009`, draft matrix shipped via `#8831`/`#8853`; human execution + QA filing remain) & `:31` (`T011`, closeout gated on `T009`)

### `docs/ai-generated/tasks/#000-unified-ui-plan/`
- `unified-ui-plan.md:122`: 1 unchecked item (manual smoke on docker/dev CMS — human-gated).
- `ui-layer-inventory.md`: 0 unchecked items.
- **4 stale refs filed in `#8958`:**
  - `unified-ui-plan.md:9`: `TypeScript 5.8` (actual in `WebUI/package.json`: `"typescript": "^6.0.3"`, `"react": "^19.3.1"`, `"vite": "^8.4.4"`).
  - `unified-ui-plan.md:19`: `frontend/package.json` (actual path: `WebUI/src/main/frontend/package.json`).
  - `unified-ui-plan.md:36`: lists 13 SPA entries and omits `unavailable` (14 entries in `allowlists.ts:19-34`).
  - `ui-layer-inventory.md:363`: `registry.ts:27-116` (actual `loaders` object spans lines `26-118`; count `31` accurate).
- Verified still accurate: `WebUI/war/services` (31), `controllers` (11), `views` (36); retired paths absent (`PCM-PkgMgtUI`, `WebUI/war/cui`, `publishing-faces-config.xml`, `ApplicationFiles/dojo`, `ApplicationFiles/ps`).

---

## 3. Verified Counts on `origin/main` @ `8083917cba`

### TMX Non-English Translation Parity (21 Ship-Matrix Locales)
Locales: `ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`.
Duplicate `tuid` = `0`, missing `en-us` = `0` in all populated files.

| File | Total TUs | Present-tag (21 / 1–20 / 0) | Non-empty `<seg>` (21 / 1–20 / 0) | Empty `<seg>` TUs | Extra `fr-ca` |
|---|---:|---:|---:|---:|---:|
| `CmsUi.tmx` | 5,705 | 3,219 / 1,199 / 1,287 | 3,210 / 1,208 / 1,287 | 9 (`bn`:1, `de`:1, `hi`:1, `ja-jp`:4, `ru`:1, `te`:1, `tr`:1, `zh-cn`:1) | 5 |
| `DeveloperUi.tmx` | 3,295 | 1,415 / 0 / 1,880 | 1,415 / 0 / 1,880 | 0 | 27 |
| `SystemResources.tmx` | 645 | 645 / 0 / 0 | 643 / 2 / 0 | 2 (`ja-jp`:2, in `#8895`) | 7 |
| `ResourceBundle.tmx` | 0 | 0 / 0 / 0 | 0 / 0 / 0 | 0 (empty stub) | 0 |

**`DeveloperUi.tmx` partition (1,880 incomplete, all 0/21 — 0 uncovered):**
- `#8932` (C, PR `#8945`): `570`
- `#8933` (M–Q, PR `#8947`): `372` (`M:56, N:170, O:57, P:86, Q:3`)
- `#8934` (R–S): `522` (`R:167, S:355`)
- `#8935` (T–Z): `416` (`T:241, U:59, V:28, W:33, X:4, Y:51`; no `Z` keys)
- Sum: `570 + 372 + 522 + 416 = 1,880`.

**`CmsUi.tmx` uncovered gaps (filed in `#8949`):**
- **10 `perc.ui.editor@` non-N–Z keys (all 0/21):** `(new row)`, `(removed)`, `(stored file)`, `/Assets/…`, `/Sites/…`, `https://…`, `{0} alternative text`, `{0} is not one of the choice catalog.`, `{0} is not one of the keyword catalog choices.`, `{0}/{1}`.
- **8 empty-`<seg>` TUs outside `#8894`:** `PSFolderHelper@Reserved Folder Name` (`de`), `activity.gadget@Changes` (`te`), `copy.site.dialog@Will Be Created` (`ja-jp`), `deletepagedialog.warning@Confirm` (`ja-jp`), `finder.view@The` (`hi`/`ru`/`tr`), `sitewideFramework@Additional Head Content` (`ja-jp`), `perc.pub.reports@Invalid Site` (`zh-cn`), `users.import.tooltips@UserImportUnavailable` (`bn`). (`perc.ui.home.modern@Select` empty `ja-jp` remains in `#8894`.)
- **`SystemResources.tmx` key `16363`:** mixed English/French `fr` segment vs fully French `fr-ca`.
- **Integrity test gap:** `PSTmxCatalogIntegrityTest.java` checks ASCII artifacts, unique `tuid`s, and header declarations, but does NOT check empty `<seg>` or 21-locale completeness.

### WebUI i18n (`WebUI/src/main/ts/`, non-test, 1,087 TS/TSX files)
- Missing literal `perc.ui.*@*` keys: **0** of **8,718** static literal refs.
- Hardcoded prose `aria-label` / `placeholder` / `title`: **0** (7 raw hits are example URLs/emails/masks, template, or JSDoc).
- Hardcoded English JSX inline text (`button`/`label`/`h1-6`/`option`/`th`/`a`/`DialogTitle`): **119 raw hits across 24 `.tsx` files**; genuine prose literals in Publishing/Admin/WorkflowAdmin filed in **`#8950`**.

### WebUI Test Coverage & Hygiene (`WebUI/src/main/ts/` = 1,111; `WebUI/src/test/` = 1,258)
- Named non-panel components (`*Table/*View/*Bar/*Toolbar/*Menu/*Picker/*Widget/*Drawer/*Card/*Form/*Modal/*Browser/*Tree/*Host`): **72 total, 5 no dedicated test, 4 zero refs** (`SitePicker`, `StructureActionBar`, `AssemblerPicker`, `TemplateDetailDrawer`; plus `SiteRootBrowser` no dedicated) — filed in **`#8952`**.
- `hooks/`: **3 total, 1 zero refs** (`home/hooks/useBookmarks.ts`, 6 prod callers) — filed in **`#8952`**.
- `api/`: **129 total, 21 no dedicated, 2 zero refs** (`api/design/pageTemplateXml.ts` → `#8952`; `api/developer/slotLists.ts` with 15 callers → `#8954`).
- All `.tsx` sweep: **447 total, 57 no dedicated, 28 zero refs** (highlights: 5 `auth/` pages + 3 `profile/` components → `#8951`; 13 route/placeholder files deferred).
- Un-tested `.ts` helpers: 10 in `contentExplorer/` (+ 2 subcomponents) → **`#8953`**; 5 in `developer/` (+ 3 APIs) → **`#8954`**.
- Hygiene: `TODO`/`FIXME`/`HACK`/`XXX` = `0`, `@ts-ignore`/`@ts-expect-error` = `0`, empty `catch` = `0`, `window.confirm`/`alert`/`prompt` = `0`, `api/` `any` casts = `0`, lone `console.log` at `Dashboard.tsx:347` → **`#8952`**.
- `contentExplorer/` & `developer/` `onClick` on `div`/`span` = `0`.
- `developer/` `localEditMode` on 8 detail panels (deferred — architectural backend-lock parity slice).
- `projects/sitemanage/src/test/`: 3 `@Disabled("stubbed ...")` tests (`PSFolderServiceTest.java:6`, `PSItemRestServiceTest.java:6`, `PSItemWorkflowRestServiceTest.java:6`) — deferred for future triage.

### Playwright QA (`modules/perc-qa-automation/frontend/tests/`)
- **1,024** `*.spec.*` files (843 root, 137 `publishing/`, 44 `bugs/`).
- `test.fixme` = `0`; unconditional top-level `test.skip` = `0`; `TODO`/`FIXME` = `0`; `@Disabled`/`@Ignore` = `0`.
- Conditional `test.skip(...)`: **214 calls across 81 files**.
- Specs `< 45` lines: **0** (all 3 `#8900` targets expanded: `designInfrastructure` 188L, `statusLogs` 237L, `serverConfig` 208L; shortest overall is `publishing/siteOperations.spec.js` at 49L → `#8956`).
- **3 tautological/simulated `us8-edge-cases-*.spec.js` specs** → **`#8955`**.
- Uncovered UI dialogs/panels with 0 Playwright refs: Explorer/Publishing → **`#8956`**, Developer → **`#8957`**, Design → **`#8958`**.

### `product-docs/8.2/` (73 `.md` files)
- **0** non-index admin/developer/getting-started guides under 120 lines outside `#8923`.
- **0** duplicate or broken `id:` refs, **0** broken relative markdown links.
- **63** REST `@Path` resources: **0** missing from `product-docs/8.2/`, **3** absent from `developer/rest.md` (`/migration`, `/pages`, `/users`) → **`#8958`**.
- End-user auth UI walkthroughs (`MfaSetupPage`, `ResetPasswordPage`, `VerifyEmailPage`) absent from `admin/authentication-mfa.md` → **`#8951`**.

---

## 4. Candidate Dedupe Verdicts

| Candidate | Verdict | Ref |
|---|---|---|
| `CmsUi.tmx` 10 uncovered `perc.ui.editor@` + 8 empty-`<seg>` + `SystemResources` `16363` `fr` + empty-`<seg>` test guard | **Filed** | `#8949` (`#4530`) |
| Externalize hardcoded English JSX text in Publishing/Admin/WorkflowAdmin + 21-locale `CmsUi.tmx` | **Filed** | `#8950` (`#4530`) |
| Auth (5 pages) & Profile (3 components) Vitest + `authentication-mfa.md` end-user UI walkthroughs | **Filed** | `#8951` (`#4530`) |
| Untested active components/hook/API (`SitePicker`, `StructureActionBar`, `AssemblerPicker`, `SiteRootBrowser`, `useBookmarks`, `pageTemplateXml`) + `Dashboard.tsx:347` + `TemplateDetailDrawer` triage | **Filed** | `#8952` (`#4530`) |
| Content Explorer 10 untested helpers + 2 subcomponents Vitest | **Filed** | `#8953` (`#4530`) |
| Developer `slotLists.ts` + 3 APIs + 5 helpers Vitest | **Filed** | `#8954` (`#1690`) |
| Replace 3 tautological `us8-edge-cases-*.spec.js` Playwright specs | **Filed** | `#8955` (`#4530`) |
| Explorer & Publishing uncovered dialogs/panels Playwright + expand 49L `siteOperations.spec.js` | **Filed** | `#8956` (`#4530`) |
| Developer Workbench 4 uncovered editors/panels Playwright | **Filed** | `#8957` (`#1690`) |
| Design SPA 4 uncovered dialogs/panels Playwright + `rest.md` (3 `@Path`) + `#000-unified-ui-plan` (4 stale refs) | **Filed** | `#8958` (`#4530`) |
| `CmsUi.tmx` `N`–`Z`, `publish*`, `admin*`, `architecture`, `profile`, `home`/`workflow`/`widgetbuilder`, residual 78 | **Excluded (existing)** | `#8889`–`#8895` |
| `DeveloperUi.tmx` `C`, `M`–`Q`, `R`–`S`, `T`–`Z` (1,880 TUs) | **Excluded (existing)** | `#8932`–`#8935` |
| `perc.ui.explorer@` non-en translations | **Excluded (existing)** | `#8079`, `#8486`, `#8487` |
| 5 thin admin guides | **Excluded (existing)** | `#8923` |
| `design` / `assembly`+`auth` / `editor A-M` / `DeveloperUi` B1–B3 / Vitest 16 / Publishing 3 specs / thin dev guides | **Already shipped** | `#8832`, `#8833`, `#8888`, `#8896`–`#8902`, `#8925` |
| `developer/` `localEditMode` server-side lock parity (8 panels) | **Deferred** | Architectural slice for future refill |
| `sitemanage` 3 `@Disabled` tests (`PSFolderServiceTest`, `PSItemRestServiceTest`, `PSItemWorkflowRestServiceTest`) | **Deferred** | Triage in future refill |
| 19 non-zero-ref `api/` modules without dedicated test & 13 route/placeholder `.tsx` files | **Deferred** | Low-priority coverage backlog |
| 214 conditional `test.skip(...)` calls across 81 live-service matrix specs | **Deferred** | Audit when live-service fixtures available |
| Human/QA/GA gates (`specs/989`, `992`, `997`, `unified-ui-plan.md:122`) | **Deferred (human gate)** | `#6083`, `#6087`, `#6093`, `#6148`, `#6149`, `T009`/`T011` |
| Blocked / cycle-verify / residual | **Excluded (existing)** | `#1794`, `#6859`, `#7499`, `#8077`, `#8781`, `#8941`–`#8943` |

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
