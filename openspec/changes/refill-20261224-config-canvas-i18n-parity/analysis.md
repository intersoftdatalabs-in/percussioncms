# Backlog Refill Audit Trail — `refill-20261224-config-canvas-i18n-parity`

- **Run date:** 2026-12-24
- **Baseline:** `origin/main` @ `853b12255f` (`refactor(WebUI): split withInsertedInsideRegionChild into scan and insert helpers (#9015) (#9044)`)
- **Worktree HEAD (stale vs `origin/main`):** `deebdbb7be` (all file checks executed against `origin/main`)
- **Auth verified:** `gh auth status --no-refresh` confirmed `natechadwick-intsof` active (untruncated)
- **Prior refill drafts reconciled:** All 8 (`refill-20261218-*` through `refill-20261223-*`, 99 slices total)
- **Specs scanned:** All 24 `specs/*/tasks.md`
- **Actionable backlog entering run:** 9
- **New FAT slices filed:** 8 (no filler added; see "Excluded & Deferred" below)

---

## 1. Per-Epic Audit Findings (vs `origin/main` @ `853b12255f`)

### `#9029` — `[8.2] Epic: Centralized Admin & Developer Configuration Management UI`
- **Shipped (PR merged, issue still open — needs close + epic table update):**
  - `#9061` — **PR `#9065` merged** (`2026-12-24T21:41:56Z`): Read-only Server/JVM config catalog (`ConfigurationCatalogResource.java`, `ConfigurationCatalog.java` with 31 definitions, `ConfigurationCatalogAdaptor.java`, `ConfigurationCatalogSection.tsx`, `admin-config-catalog.spec.js`, `product-docs/8.2/admin/configuration-catalog.md`).
- **Still open & unshipped (do NOT duplicate):**
  - `#9062` — Typed config edits with validation, audit, backup/rollback & restart-required indicators (Server/JVM domain).
- **Genuine unfiled gaps found:**
  - 16 live `server.properties` keys missing from `ConfigurationCatalog.java` + binary RBAC check in `ConfigurationCatalogAdaptor.java:58-111` failing to filter `VISIBILITY_ADMIN` entries from Designer-only callers → **Filed (Slice 1)**.
  - Redacted JSON export (`GET /configcatalog/export` + UI download) absent → **Filed (Slice 2)**.
  - Additional config domains (DTS `perc-security.properties` / `perc-catalina.properties`, `log4j2.xml`, Jetty `jetty-ee11-env.xml`) intentionally **deferred** until `#9062` lands to avoid merge conflicts in `ConfigurationCatalogAdaptor.java`.

### `#8977` — `[8.2] Epic: Enterprise Authentication — SSO (OpenID Connect / SAML 2.0) & Passkeys (WebAuthn)`
- **Shipped (PRs merged; child checkboxes/issues should be reconciled):**
  - `#8978` — PR `#8996` merged (`2026-12-24T08:03:39Z`); follow-ups PR `#9058` (`#9010`), PR `#9040` (`#9013`), PR `#9064` (`#9039` bidi fix).
  - `#8979` — PR `#9023` merged (`2026-12-24T15:25:25Z`); follow-up PR `#9057` (`#9027` `client_secret_basic`).
  - `#8980` — PR `#9032` merged (`2026-12-24T22:24:33Z`).
  - `#8982` — PR `#6743` (previously closed `verified_no_change`).
  - `#8983` — PR `#9063` merged (`2026-12-24T21:39:09Z`).
  - `#8984` — PR `#9038` merged (`2026-12-24T18:57:41Z`).
- **Still open & unshipped (already filed — do NOT duplicate):**
  - `#8981` — Login Page SAML UX, Single Logout (SLO), break-glass local admin enforcement, and account linking.
  - `#8985` — (`blocked`) SAML mock-IdP Playwright spec (`login-sso-saml.spec.js`) + SLO/break-glass/linking E2E & docs after `#8981`.
  - `#9037` (live C5 re-verification for `#8983`), `#9039` (`blocked`, native-speaker review), `#9045` (`p8` complexity refactor), `#9056` (`p8` token endpoint auth override).
- **New slices filed:** 0 (all genuine remaining gaps are already tracked).

### `#8960` — `[8.2] Epic: Visual Item / Page / Template Editor (CM1 Parity) — Spec 998`
- **Spec 998 status:** 15/24 tasks checked (`T001`–`T015`); remaining `T016`–`T024` are all already filed.
- **Shipped (PRs merged; `#8967` and `#9030` issues still open):**
  - `#8961`–`#8966` (PRs `#8976`, `#8994`, `#8999`, `#8998`, `#9002`, `#9014`) — closed.
  - `#8967` (PR `#9034` merged `2026-12-24T19:09:06Z`) — issue still open.
  - `#9030` (PR `#9051` merged `2026-12-24T21:38:04Z`) — issue still open.
  - `#9015` (PR `#9044` merged `2026-12-24T23:01:08Z`) — `withInsertedInsideRegionChild` refactor.
- **Already filed (do NOT duplicate):** `#9052`, `#8968`, `#8969`, `#8970`, `#8971` (`blocked`), `#8975` (`blocked`), `#9001`, `#9008`, `#9048`.
- **Genuine unfiled gap found:**
  - `WebUI/src/main/ts/visualCanvas/` (PR `#8994`) has **zero imports** in `WebUI/src/main/ts/`, and `design/pageTemplateStylePreview.ts:61-63` duplicates viewport presets from `visualCanvas/viewportPresets.ts:61-66` → **Filed (Slice 3)**.
- **Minor hygiene deferred:** `WebUI/src/main/ts/dashboard/SitewideFrameworkWidget.tsx:135` still links `<a href="/cm/app/?view=design">` (fold into `#8971` T022).

### `#4530` — `[8.2] Content Explorer — next product increments`
- **`## Planned children`:** All 3 original bullets are already shipped and struck through (`#7879`, `#7891`, `#4968`/`#6580`).
- **Specs:** `009-content-explorer-increments/tasks.md` 27/27 checked; `992-react-content-explorer/tasks.md` 140/143 (3 remaining are human/QA/GA-gated: `#6093`, `#6148`, `#6149`).
- **Coverage:** 152 files / 230 Vitest files under `contentExplorer/`.
- **Genuine unfiled gaps found:**
  - 7 `perc.ui.login.modern@*` passkey keys missing 20 non-`lou` locales + 2 `perc.ui.editor@*` keys (`requires comment`, `section-1`) missing all 21 locales and NOT in `#8949` → **Filed (Slice 4)**.
  - 3 empty stubbed `@Disabled` test classes in `projects/sitemanage/src/test/` → **Filed (Slice 8)**.

### `#1690` — `[8.2] Developer module — post-P0 follow-ons`
- **Coverage:** All 29 `DeveloperShell` sections and **57/57** `*Panel.tsx` files have Playwright coverage (317 `developer-*.spec.js` specs); 230 files / 221 Vitest files under `developer/`. `gap-matrix.md` has 0 `Missing` rows.
- **`specs/997-developer-workbench-parity/tasks.md`:** 10/12 checked; remaining T009 & T011 are human QA trials.
- **Genuine unfiled gaps found:**
  - `DeveloperUi.tmx` key presence is **100% (3,295/3,295 × 21 ship-matrix locales)**, leaving only `non-en == en-us` prose audit/translation (60–114 hits per real non-en locale, excl. `lou`) → **Filed (Slice 5)**.
  - `localEditMode` still present across 8 detail panels + `DeveloperLockToolbar.tsx` → **Filed (Slice 6)**.
  - `REST-GAPS-01` DTO tightening (`DesignGapWire[]` in `types.ts` + `contentTypeFieldRules.ts:84`) & stale `review-followups-tech-debt.md` → **Filed (Slice 7)**.

---

## 2. Verified TMX Key Tallies (`origin/main` @ `853b12255f`)

Ship-matrix non-`en-us` locales (21): `ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw` (optional `fr-ca` tracked separately).

| TMX File | Total TUs | Missing ≥1 Ship-Matrix Locale | Notes |
|---|---:|---:|---|
| `modules/perc-i18n/src/main/resources/i18n/DeveloperUi.tmx` | 3,295 | **0** | 100% populated across all 21 ship-matrix locales! Optional `fr-ca`: 27 present / 3,268 missing. `non-en == en-us`: 2,344 total (`lou`: 838; real locales: 60–114 each, e.g., `fr`: 114, `de`: 102, `nl`: 101, `nb`: 93, `sv`: 89, `it`: 85, `es`: 82, `pt`: 78, `pl`: 76, `uk`: 67, `tr`: 64, `te`: 63, `zh-tw`/`zh-cn`/`he`: 62, `ar`/`bn`/`ru`/`ja-jp`: 61, `hi`: 60). |
| `modules/perc-i18n/src/main/resources/i18n/CmsUi.tmx` | 5,846 | **1,108** | `perc.ui.explorer`: 1,089 (tracked by `#8486`/`#8487`); `perc.ui.editor`: 12 (10 in `#8949`, **2 unfiled: `requires comment`, `section-1`**); `perc.ui.login.modern`: **7 unfiled** (missing 20 non-`lou` locales). Optional `fr-ca`: 5 present / 5,841 missing. |

---

## 3. Prior Refill Reconciliation (`openspec/changes/refill-*/`)

| Draft | Slices | Closed / Shipped | Open (unshipped) | Open (PR already merged) |
|---|---:|---:|---:|---:|
| `refill-20261218-explorer-developer-parity` | 13 | 13 | 0 | 0 |
| `refill-20261220-explorer-developer` | 13 | 13 | 0 | 0 |
| `refill-20261220-i18n-acl-docs-qa` | 14 | 14 | 0 | 0 |
| `refill-20261220-tables-i18n-docs-hygiene` | 11 | 11 | 0 | 0 |
| `refill-20261221-dialogs-tables-docs-tests` | 13 | 13 | 0 | 0 |
| `refill-20261221-tables-dtos-tests-i18n-docs` | 13 | 13 | 0 | 0 |
| `refill-20261222-i18n-tests-qa-docs` | 15 | 15 | 0 | 0 |
| `refill-20261223-i18n-qa-tests-docs` | 10 | 1 (`#8954`) | 3 (`#8949`, `#8950`, `#8958`) | 6 (`#8951`–`#8953`, `#8955`–`#8957`) |

**Zero unfiled items remained inside `refill-*/tasks.md`.**

---

## 4. Candidate Dedupe Table (Filed vs Excluded / Deferred)

| Candidate | Epic | Verdict | Evidence / Reference |
|---|---|---|---|
| Expand Config Catalog (16 live keys) + enforce ADMIN vs DEVELOPER visibility | `#9029` | **Filed (Slice 1 — `#9067`)** | `ConfigurationCatalog.java:91-213`, `ConfigurationCatalogAdaptor.java:58-111` |
| Redacted Configuration Catalog Export (`GET /configcatalog/export` + UI download) | `#9029` | **Filed (Slice 2 — `#9068`)** | `ConfigurationCatalogResource.java`, `ConfigurationCatalogSection.tsx` |
| Wire dead `visualCanvas/` into `design/` and `assembly/` | `#8960` | **Filed (Slice 3 — `#9069`)** | 0 imports of `visualCanvas/`; duplicated presets at `pageTemplateStylePreview.ts:61-63` |
| Backfill `perc.ui.login.modern@*` (7×20) + 2 `perc.ui.editor@*` keys (2×21) | `#4530` | **Filed (Slice 4 — `#9070`)** | Uncovered by `#8486`/`#8487`/`#8949` |
| Audit & translate genuine `DeveloperUi.tmx` `non-en == en-us` prose (excl. `lou`) | `#1690` | **Filed (Slice 5 — `#9071`)** | 60–114 hits/locale; separate from `#8942` (`lou`) |
| Developer `localEditMode` server-side lock parity (8 panels + toolbar) | `#1690` | **Filed (Slice 6 — `#9072`)** | Verified at exact lines in `WebUI/src/main/ts/developer/*` |
| Close `REST-GAPS-01` DTO tightening (`DesignGapWire[]` → `DesignGap[]`) + doc drift | `#1690` | **Filed (Slice 7 — `#9073`)** | `api/developer/types.ts` (12 fields) + `contentTypeFieldRules.ts:84` |
| Replace/adjudicate 3 stubbed `@Disabled` `sitemanage` tests | `#4530` | **Filed (Slice 8 — `#9074`)** | `PSFolderServiceTest:6`, `PSItemRestServiceTest:6`, `PSItemWorkflowRestServiceTest:6` |
| Config Catalog DTS/Log4j2/Jetty read-only domain ingestion | `#9029` | **Deferred** | Wait for `#9062` to merge to avoid `ConfigurationCatalogAdaptor.java` conflicts |
| Typed config edits, validation, audit, backup/rollback | `#9029` | **Excluded (open `#9062`)** | Already filed |
| SAML login UX, SLO, break-glass enforcement, account linking | `#8977` | **Excluded (open `#8981`)** | Already filed |
| SAML mock-IdP E2E + docs | `#8977` | **Excluded (open `#8985`)** | Already filed (`blocked`) |
| Page layout/style REST wiring, chrome, assets promote/detach/DnD, non-page routing, legacy retirement | `#8960` | **Excluded (open `#9052`, `#8968`–`#8971`, `#8975`)** | Already filed |
| `CmsUi.tmx` visual-editor keys | `#8960` | **Excluded (open `#9001`, `#9008`, `#9048`)** | Already filed |
| `perc.ui.explorer@*` TMX backfills (1,089 TUs) | `#4530` | **Excluded (open `#8486`, `#8487`)** | Already filed |
| `lou` draft English copies | `#1690`/`#4530` | **Excluded (open `#8942`)** | Already filed (`blocked`) |
| 10 `perc.ui.editor@*` keys + 8 empty `<seg>` TUs | `#4530` | **Excluded (open `#8949`)** | Already filed |
| Human QA / usability / GA gates (`#6093`, `#6148`, `#6149`, T009/T011, Wave 1 Home smoke) | All | **Deferred (human-gated)** | Not agent-actionable |
| Remaining 86 `@Disabled` files in `projects/sitemanage/src/test/` | `#4530` | **Deferred** | Audit beyond the 3 empty placeholders in a future pass |
