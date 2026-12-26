# Analysis & Audit Trail — `refill-20261226-config-auth-visual-tests`

**Date:** 2026-12-26
**Baseline `origin/main`:** `9e0f9ab2f2` (`fix(sitemanage): table-drive ConfigurationCatalog.validateEnum (#9167) (#9178)`)
**Local worktree `HEAD`:** `36a2c83581` (all verification checks ran directly against `origin/main` @ `9e0f9ab2f2` via `git show` / `git ls-tree` / `git grep`)
**Open PRs at audit time:**
- `#9164` (`fix/issue-9121-config-backup-history-diff-rollback` — issue `#9121`)
- `#9188` (`cluster/night-issue-20261226-tmx-backfills` — absorbs PRs `#9174`, `#9180`, `#9183`, `#9184`, `#9186`, `#9187` touching `#8487`, `#9008`, `#9053`, `#9130`, `#9168`, `#9169`)
**Actionable backlog before refill:** 3 (27 total open issues repo-wide)
**Issues filed:** 15 (`#9189`–`#9203`)

---

## 1. Reconciliation of Prior Committed Refill Drafts (`openspec/changes/refill-*/`)

All 10 prior refill directories (`refill-20261218` through `refill-20261225`) are committed on `origin/main`. Their `tasks.md` checkboxes remain unchecked in git, **but git history proves nearly every slice shipped**:

| Refill directory | Issues | Status on `origin/main` (`9e0f9ab2f2`) |
|---|---|---|
| `refill-20261218` .. `refill-20261223` (8 dirs) | 102 slices + 4 `DeveloperUi` batches | 100% shipped (reconciled in `refill-20261225/analysis.md`) |
| `refill-20261224-config-canvas-i18n-parity` | `#9067`–`#9074` | 100% shipped (`#9069` via `170dacafe3`/`#9133`; `#9070` via `9e446e52a7`/`#9139`; `#9074` via `4816b5a2ec`/`#9181`) |
| `refill-20261225-config-auth-parity-hygiene` | `#9119`–`#9130` | **10/12 shipped**: `#9119` (`a565a5ba49`), `#9120` (`d67187e0bb`), `#9122` (`3a543759c9`), `#9123` (`a92e26c4d0`), `#9124` (`7467b521a0`), `#9125` (`2c04dbe375`), `#9126` (`149a45260a`), `#9127` (`3f1680de0e`), `#9128` (`b209e69e02`), `#9129` (`baf5f6fd88`). **2 still open (NOT duplicated):** `#9121` (PR `#9164`), `#9130` (PR `#9188`). |

Also confirmed merged since `6e25f25027`: `#9175` (remaining search/publishing/import/cache `server.properties` keys mapped into `ConfigurationCatalog`, `2d1e357d82`), `#9167` (table-drive `validateEnum`, `9e0f9ab2f2`), `#9142` (`perc.ui.admin.scim@*` real translations, `5a965c072f`), `#9147`–`#9149` (SCIM bug fixes), `#9154`/`#9157`/`#9158` (base-template read-only fixes), `#9155` (detach live verification), `#9166` (`PSPathUtilsTest` path adjudication).

---

## 2. Per-Epic Findings vs `origin/main` (`9e0f9ab2f2`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Shipped:** **117/117** live keys in `system/config/server.properties` are mapped (0 unmapped; line 379 is a stray bare token `install`). `ConfigurationCatalog.java` maps 125 `server.properties` keys (117 live + 8 optional/extra template keys incl. `auth.sso.breakGlassLocalAdminEnabled`) + 8 `config.xml` keys. `POST /configcatalog/import` (`ConfigurationCatalogResource.java:186-237`), read-only discovered domains (`ReadOnlyConfigDomains.java:69-100`: `log4j2.xml`, `perc-datasources.properties`, `perc-datasources.xml`), **17** Playwright tests in `admin-config-catalog.spec.js`, `perc.ui.admin.configcatalog@*` **76/76** TMX parity (0 missing, 0 extra), and current `product-docs/8.2/admin/configuration-catalog.md`.
- **In-flight (NOT duplicated):** `#9121` / PR `#9164` (backup history, key-level diff & targeted rollback).
- **Verified Remaining Gaps:**
  - `pendingRestartKeys` at `ConfigurationCatalogAdaptor.java:156` is an in-memory `ConcurrentHashMap.newKeySet()` (lost on restart/failover/cluster) → **Filed as `#9189`**.
  - Audit sink at `ConfigurationCatalogAdaptor.java:228,997` defaults to `logAudit` (no persistent queryable audit history API/UI) → **Filed as `#9190`**.

### `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0, Passkeys, SCIM 2.0)
- **Shipped:** OIDC Auth Code + PKCE + explicit `tokenEndpointAuthMethod` + `end_session_endpoint`, SAML 2.0 SP metadata/AuthnRequest/ACS/SLO `LogoutRequest` + SP signing, Passkeys/WebAuthn + recovery codes + break-glass, SCIM 2.0 `/Users` & `/Groups` CRUD/PATCH + pagination + bearer token UI + `perc.ui.admin.scim@*` **17/17** TMX parity.
- **Verified Remaining Gaps:**
  - `WebUI/src/main/ts/admin/messages.ts` defines **69** `perc.ui.admin.sso@*` keys vs **62** in `CmsUi.tmx` (**7 missing**: `Automatic (from discovery)`, `Client secret (HTTP Basic header)`, `Client secret (form body)`, `Download SP Metadata`, `Live Connectivity Test`, `Test Live`, `Token Endpoint Auth Method`) + ambiguous phrasing at `product-docs/8.2/admin/authentication-mfa.md:200-201` + undocumented `"live test"` / `"test connection"` → **Filed as `#9191`**.
  - No OIDC back-channel logout (`logout_token`) or JWKS rotation diagnostics (`SsoOidcLoginService.java:697`) → **Filed as `#9192`**.
  - SAML single-cert only (`SsoSamlLoginService.java:351,430-436`), no IdP metadata XML import/refresh, no SP-initiated SLO `LogoutResponse` handler → **Filed as `#9193`**.
  - SCIM 2.0 missing RFC 7644 `/ServiceProviderConfig`, `/ResourceTypes`, `/Schemas`, and `ETag`/`If-Match` concurrency → **Filed as `#9194`**.
  - SCIM 2.0 filter parser (`ScimProvisioningAdaptor.java:680-745`) uses single-predicate `FILTER_RE` only (no `and`/`or`/`not`, `pr`/`ne`/`ew`/`gt`/`ge`/`lt`/`le`, `externalId`) → **Filed as `#9195`**.

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Shipped:** **23/24** `tasks.md` checked (`T024` human QA sign-off open in `#8971`). `visualCanvas/` is wired into both `design/` and `assembly/` (7 imports). **0** live legacy `?view=` / JSP links in `WebUI/src/main/ts/`. `cm1-parity-gap-matrix.md` has **25 Present, 10 Partial, 0 Missing** (7 of 10 Partial rows are `#8971` human QA sign-off; G4/G5 public REST contract tracked in blocked `#8975`).
- **Verified Remaining Engineering Gaps:**
  - `EditorScheduledTransitionsPanel` is only mounted in `WebUI/src/main/ts/editor/EditorHost.tsx:421,9417`, not in `AssemblyHost.tsx` (`#8968` residual) → **Filed as `#9196`**.
  - Shared asset editing & binary/image upload exists in `EditorHost.tsx` + `itemBinaryApi.ts` + `AssetsResource`, not integrated into visual canvas (`AssemblyHost.tsx`, `#8969` residual) → **Filed as `#9197`**.

### `#4530`, `#1690`, `specs/*/tasks.md` & `#000-unified-ui-plan`
- **No epic `## Planned children` bullets needed striking** (`#4530` already has all 3 bullets struck through; `#9029`, `#8977`, `#8960`, `#1690` have no `## Planned children` section).
- **20 of 24** `specs/*/tasks.md` have 0 unchecked items. Remaining 4 specs have **8** unchecked items total — **all human QA/UAT/release-manager gates**: `specs/989` (`T056a`/`T056c`), `specs/992` (`T084`/`T087`/`T090`), `specs/997` (`T009`/`T011`), `specs/998` (`T024`).
- `docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md`: 1 unchecked item (Wave 1 Home manual smoke sign-off). All legacy Dojo/JSF/GWT/CUI stacks retired.
- **Verified WebUI Hygiene & Coverage Counts (`origin/main` @ `9e0f9ab2f2`):**
  - `window.alert`/`confirm`/`prompt`: **0**.
  - `console.log(`: **0**.
  - Non-test `TODO`/`FIXME`: **0**.
  - Raw `<table>` (excl. `CatalogTable.tsx`): **3** (none are listing tables: `EditorHost.tsx:9157`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
  - Hardcoded `aria-label="..."`: **0**.
  - Hardcoded format-example `placeholder="..."`: **5** (`AuthReadinessPanel.tsx:348`, `ExternalLinkDialog.tsx:212`, `MfaSetupPage.tsx:479`, `IframeWidget.tsx:145`, `MfaSecurityPanel.tsx:149`) + 1 dead key `PUBLISH_PLACEHOLDER_SECTION` (`WebUI/src/main/ts/i18n/message.ts:567`) → **Filed as `#9203`**.
  - Untested active non-helper modules outside `publishing/`: **7** (`PageRegionOverridesPanel.tsx`, `PageStyleOverridesPanel.tsx`, `UserEditor.tsx`, `tiptapPercussionNodes.ts`, `tiptapSetup.ts`, `publishApi.ts`, `statusApi.ts`) → **Filed as `#9198`**. (All 32 untested `developer/` files are `*Messages.ts` helper files; `contentExplorer/styles.ts` and `dashboard/dashboard.styles.ts` are style-only.)
  - Untested active `publishing/` modules: **18** of 210 → **Filed as `#9199`**.
- **Verified `@Disabled` / `@Ignore` Counts (`origin/main` @ `9e0f9ab2f2`):**
  - `rest/`: **0** annotations / **0** files.
  - `projects/sitemanage/`: **95** annotations / **78** files (30 files / 44 annotations filed as Batches A/B/C: `#9200`–`#9202`; 48 files / 51 annotations remain deferred).
  - `system/`: **80** annotations / **72** files (deferred).
  - `modules/`: **112** annotations / **67** files (deferred).
- **Playwright E2E (`modules/perc-qa-automation/frontend/tests/`):** **1,040** `*.spec.*` files (0 missing `expect(`) + 122 `*.test.*` unit files. **92** specs contain environment-gated `test.skip`/`test.fixme`/`TODO`/`FIXME`.
- **`product-docs/8.2/`:** **74** markdown files, 74 indexed frontmatter IDs, 0 stubs (`<120` chars), 0 `TODO`/`FIXME`/`TBD`, 0 broken `(id:...)` links.

---

## 3. Verified TMX Key Tallies (`modules/perc-i18n/src/main/resources/i18n/`, `origin/main` @ `9e0f9ab2f2`)

21 ship-matrix target locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`):

| File | Total TUs | Dups | Empty `<seg>` | Complete (21/21) | Partial (1–20) | Zero (0/21) | Missing slots |
|---|---:|---:|---:|---:|---:|---:|---:|
| `CmsUi.tmx` | 6,118 | 0 | 0 | 5,077 | 1,040 | 1 | 16,371 |
| `DeveloperUi.tmx` | 3,296 | 0 | 0 | 3,296 | 0 | 0 | 0 |
| `SystemResources.tmx` | 645 | 0 | 0 | 645 | 0 | 0 | 0 |
| `ResourceBundle.tmx` | 0 | 0 | 0 | 0 | 0 | 0 | 0 |

Incomplete prefixes inside TMX:
1. `perc.ui.explorer@`: 1,135 total (97 complete, 1,037 partial, 1 zero `perc.ui.explorer@No actions`, 16,311 missing slots) — actively draining via `#8079`/`#8486`/`#8487` (PR `#9188`).
2. `perc.ui.login.modern@`: 17 total (14 complete, 3 partial, 60 missing slots) — open in `#9130` (PR `#9188`).

**Important cross-check gap caught:** TMX completeness alone missed keys present in TS `messages.ts` but absent from TMX: `perc.ui.admin.sso@*` has **69** keys in `WebUI/src/main/ts/admin/messages.ts` vs **62** in `CmsUi.tmx` (**7 missing**) — filed as `#9191`.

---

## 4. Candidate Deduplication & Filing Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Durable pending-restart state across restarts/cluster | `#9029` | **Filed** | `#9189` |
| Persistent secret-masked audit history API & Admin UI | `#9029` | **Filed** | `#9190` |
| Backfill 7 missing `perc.ui.admin.sso@*` keys + doc fixes | `#8977` | **Filed** | `#9191` |
| OIDC back-channel logout & JWKS rotation diagnostics | `#8977` | **Filed** | `#9192` |
| SAML metadata XML import/refresh, multi-cert rollover & SLO `LogoutResponse` | `#8977` | **Filed** | `#9193` |
| SCIM 2.0 RFC 7644 discovery endpoints & `ETag`/`If-Match` | `#8977` | **Filed** | `#9194` |
| SCIM 2.0 extended filter grammar (`and`/`or`/`not`, `pr`/`ne`/range, `externalId`) | `#8977` | **Filed** | `#9195` |
| Mount `EditorScheduledTransitionsPanel` in `AssemblyHost` | `#8960` | **Filed** | `#9196` |
| Inline shared-asset binary/image upload in visual canvas | `#8960` | **Filed** | `#9197` |
| Vitest for 7 untested `assembly`/`workflowAdmin`/`tiptap`/`api/publishing` modules | `#4530` | **Filed** | `#9198` |
| Vitest for 18 untested `publishing/` modules | `#4530` | **Filed** | `#9199` |
| `@Disabled` Batch A: 9 `sitemanage/importer` & HTML/theme tests | `#4530` | **Filed** | `#9200` |
| `@Disabled` Batch B: 11 `sitemanage` page/path/asset tests | `#4530` | **Filed** | `#9201` |
| `@Disabled` Batch C: 10 `sitemanage` delivery/proxy/pubserver tests | `#4530` | **Filed** | `#9202` |
| Externalize 5 hardcoded `placeholder` literals + remove dead `PUBLISH_PLACEHOLDER_SECTION` | `#4530` | **Filed** | `#9203` |
| Config backup history, key-level diff & targeted rollback | `#9029` | Excluded (open PR) | `#9121` / PR `#9164` |
| 3 SSO/break-glass `perc.ui.login.modern@*` keys | `#4530` | Excluded (open PR) | `#9130` / PR `#9188` |
| `perc.ui.explorer@*` non-en backfill batches | `#4530` | Excluded (active) | `#8079`, `#8486`, `#8487` / PR `#9188` |
| `perc.ui.design.modern` visual-canvas keys | `#4530` | Excluded (open PR) | `#9008` / PR `#9188` |
| Public REST contract for CM1 page-template layout + HTML metadata (G4/G5) | `#8960` | Excluded (blocked) | `#8975` |
| Spec 998 `T024` human QA parity sign-off | `#8960` | Excluded (blocked) | `#8971` |
| `refill-20261218`..`refill-20261225` (10/12 of `20261225` + all prior) | All | Already shipped | Section 1 |

---

## 5. Intentionally Deferred Items (for Future Refills)
- Remaining **48** `@Disabled`/`@Ignore` files (51 annotations) in `projects/sitemanage/` outside `#9200`–`#9202`.
- `system/` (**80** annotations / **72** files) and `modules/` (**112** annotations / **67** files) `@Disabled`/`@Ignore` debt.
- SCIM 2.0 `/scim/v2/Bulk` endpoint (not requested by baseline Okta/Entra sync flows).
- Raw editable/diff `<table>` elements (`EditorHost.tsx:9157`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`) — intentionally kept as semantic grid/diff tables, not `SimpleCatalogTable`.
- Human-gated spec tasks: `specs/989` `T056a`/`T056c`, `specs/992` `T084`/`T087`/`T090`, `specs/997` `T009`/`T011`, `specs/998` `T024`, Wave 1 Home manual smoke.
- 92 environment-gated Playwright specs with `test.skip`/`test.fixme` guards.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
