# Analysis & Audit Trail — `refill-20261225-config-auth-parity-hygiene`

**Date:** 2026-12-25
**Baseline `origin/main`:** `6e25f25027` (`fix(webui): externalize multi-line/expression JSX text in Publishing/Admin/WorkflowAdmin (#9097) (#9117)`)
**Local worktree `HEAD`:** `0702114319` (all verification checks below ran against `origin/main` @ `6e25f25027`)
**Open refill PR at audit time:** PR `#9075` (`docs/refill-20261224-config-canvas-i18n-parity`, issues `#9067`–`#9074`)
**Actionable backlog before refill:** 9
**Issues filed:** 12 (`#9119`–`#9130`)

---

## 1. Reconciliation of Prior Committed Refill Drafts (`openspec/changes/refill-*/`)

All 8 prior refill directories on `origin/main` still show unchecked `- [ ]` boxes in git (never retroactively ticked after merge), **but git history proves 100% shipped**:

| Refill directory | Issues | Status on `origin/main` |
|---|---|---|
| `refill-20261218-explorer-developer-parity` | `#8540`–`#8552` (13) | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261220-explorer-developer` | 13 | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261220-i18n-acl-docs-qa` | `#8673`–`#8686` (14) | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261220-tables-i18n-docs-hygiene` | `#8727`–`#8737` (11) | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261221-dialogs-tables-docs-tests` | `#8764`–`#8776` (13) | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261221-tables-dtos-tests-i18n-docs` | `#8821`–`#8833` (13) | Shipped (reconciled in `refill-20261223/analysis.md`) |
| `refill-20261222-i18n-tests-qa-docs` | `#8888`–`#8902` (15) | 15/15 shipped (`#8895` via cluster PR `f67c7278f6`/`#9031`) |
| `refill-20261223-i18n-qa-tests-docs` | `#8949`–`#8958` (10) | 10/10 shipped (`172c61963f`, `73635b889f`, `5e4dc9419e`, `997591bfe3`, `e0872aeb37`, `b7e8c71c8c`, `f9baa175fa`, `ee14e35899`, `9662bf0c79`, `e3672cc202`) |
| `DeveloperUi` backfill batches | `#8932`–`#8935` (4) | 4/4 shipped (`29c6bb4c13`, `51052ccba5`, `745874dbe6`, `192b6ff262`) |

Also reconciled from `refill-20261224` (open PR `#9075`):
- `#9067` (closed, merged), `#9068` (closed, merged), `#9071` (closed), `#9072` (closed, `df6a72379e`), `#9073` (closed, `d37cc80f20`).
- Still open (NOT duplicated): `#9069` (`visualCanvas/`), `#9070` (7 passkey `perc.ui.login.modern@*` + 2 `perc.ui.editor@*` keys), `#9074` (3 `@Disabled` tests: `PSFolderServiceTest`, `PSItemRestServiceTest`, `PSItemWorkflowRestServiceTest`).

---

## 2. Per-Epic Findings vs `origin/main` (`6e25f25027`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Shipped:** `ConfigurationCatalog.java` has **53** typed definitions (`server.properties`: 45, `config.xml`: 8; `ADMIN`: 38, `DEVELOPER`: 15; secrets: 1 `auth.mail.password`; restart-required: 33). REST supports `GET /configcatalog`, `GET /configcatalog/export`, `GET /configcatalog/{key}`, `PUT /configcatalog/{key}`, `POST /configcatalog/{key}/rollback`. `ConfigurationCatalogSection.tsx` + `admin-config-catalog.spec.js` (9 tests) + `product-docs/8.2/admin/configuration-catalog.md`.
- **Verified Gaps:**
  - `system/config/server.properties` has **117** live keys; **38** mapped, **79** unmapped (including Auth/Mail, Auth/MFA, Auth/RateLimit, Auth/Token, Auth/WebAuthn, HTTP Security Headers, Audit, Publishing, Caching).
  - `WebUI/src/main/ts/admin/messages.ts` defines **57** `perc.ui.admin.configcatalog@*` keys; **0** exist in `modules/perc-i18n/`.
  - `auth.sso.breakGlassLocalAdminEnabled` is documented at `product-docs/8.2/admin/authentication-mfa.md:520` but missing from `system/config/server.properties` and `ConfigurationCatalog.java`.
  - No `POST /configcatalog/import` (dry-run diff + apply).
  - `ConfigurationCatalogFileStore.java` only exposes `latestBackup()` (no list/diff/targeted rollback/retention).
  - No `log4j2.xml` or `perc-datasources` catalog domains.
  - `pendingRestartKeys` in `ConfigurationCatalogAdaptor.java:119` is in-memory only.
  - `admin-config-catalog.spec.js` lacks a Designer-only visibility test.

### `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0 & Passkeys WebAuthn)
- **Shipped:** Admin IdP config CRUD (`SsoIdpConfigsResource.java`, `SsoIdpSection.tsx`, `admin-sso-idp.spec.js`), OIDC Auth Code+PKCE (`SsoOidcLoginService.java`, `PSSsoAuthServlet.java`, `login-sso-oidc.spec.js`), SAML 2.0 SP (`SsoSamlLoginService.java`, `PSSsoSamlAuthServlet.java`, `SamlSpSigner.java`, `PSSsoSamlSessionRegistry.java`), Account Linking & Break-Glass (`SsoAccountLinksResource.java`, `SsoLoginPolicyService.java`, `login-sso-breakglass-linking.spec.js`), SLO (`SsoSingleLogoutService.java`), Passkeys/WebAuthn (`PSPasskeyService.java`, `PasskeysSection.tsx`, `auth-mfa-passkey.spec.js`, `login-passkey.spec.js`), TMX parity (69 entries for 66 `perc.ui.admin.sso@*` keys).
- **Verified Gaps:**
  - `GET /auth/saml/{providerId}/metadata` exists (`PSSsoSamlAuthServlet.java:70,98,296`), but `SsoIdpSection.tsx` has zero metadata download link/button.
  - `POST /services/sso/idp-configs/{id}/test` validates local config shape only; no SSRF-safe live connectivity test (`authentication-mfa.md:390-391`).
  - No mock-IdP SAML AuthnRequest→ACS→SLO Playwright E2E spec.
  - Stale doc contradiction at `product-docs/8.2/admin/authentication-mfa.md:440-441` (*"SAML 2.0 sign-in handshakes are not yet offered; SAML providers remain configuration-only"*).
  - Zero SCIM 2.0 provisioning/deprovisioning code or docs anywhere on `origin/main`.
  - No OIDC back-channel logout or JWKS rotation diagnostics (deferred; lower priority than metadata/live-test/SCIM).

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Shipped:** 21 of 24 tasks (`T001`–`T021`) `[x]` in `specs/998-visual-page-template-editor/tasks.md`.
- **Verified Gaps:**
  - `WebUI/src/main/ts/visualCanvas/` has 0 production imports — already open as `#9069`.
  - Public REST contract for template layout/HTML metadata (G4/G5) absent from `rest/` — already open & blocked as `#8975`.
  - `WebUI/src/main/ts/dashboard/SitewideFrameworkWidget.tsx:135` still links to `/cm/app/?view=design`.
  - `product-docs/8.2/admin/content-editor.md` and `content-explorer.md` lack direct Spec 998 cross-links/workflow notes (`T023`).
  - `specs/998-visual-page-template-editor/checklists/cm1-parity-gap-matrix.md` has 6 stale `Missing` rows (all shipped in `T005`–`T012`). Human QA sign-off (`T024`) remains open & blocked as `#8971`.

### `#4530` & `#1690` — Content Explorer, Developer Module & Unified UI Plan
- `specs/009-content-explorer-increments/tasks.md`: 0 unchecked items.
- `specs/992-react-content-explorer/tasks.md`: 3 unchecked items — all human/release-gate (`T084`/`#6093`, `T087`/`#6148`, `T090`/`#6149`).
- `specs/997-developer-workbench-parity/tasks.md`: 2 unchecked items — both human QA/closeout (`T009`, `T011`). All 29 `DeveloperShell.tsx` panels implemented (`PlaceholderPanel.tsx` deleted; 0 `Missing` rows).
- `docs/ai-generated/tasks/#000-unified-ui-plan/`: Dojo 0.4.3, `ps.*`, JSF Publishing, GWT `PCM-PkgMgtUI/`, and CUI all retired.
- `#4530` `## Planned children`: all 3 bullets already struck through in GitHub (`#7879`, `#7891`, `ScheduleDatesDialog.tsx`/`#4968`/`#6580`).
- **Verified Hygiene/Coverage Counts on `origin/main` (`6e25f25027`):**
  - `window.alert`/`confirm`/`prompt` in `WebUI/src/main/ts/`: **1** (`design/PageTemplateLayoutEditor.tsx:381`).
  - Raw `<table>` in `WebUI/src/main/ts/` (excl. `CatalogTable.tsx`): **5** (2 Admin listings: `ConfigurationCatalogSection.tsx:516`, `SsoIdpSection.tsx:412`; 3 non-listing: `EditorHost.tsx:9157`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
  - `console.log(` in prod `WebUI/src/main/ts/`: **0**.
  - Non-comment `jQuery`/`dojo`/`FancyTree`/`$.ajax`/`$.perc_` in `WebUI/src/main/ts/`: **0**.
  - Hardcoded `aria-label="..."`/`placeholder="..."` in 7 target dirs: **1** (`admin/tools/AuthReadinessPanel.tsx:346`) + fallback `"Catalog..."` at `developer/PipelineCatalogPicker.tsx:56`.
  - Untested active `.ts`/`.tsx` modules across 8 dirs (900 files): **1** real UI component (`admin/TaskNotifications.tsx`), **3** API modules (`api/categoryTree.ts`, `api/sso/ssoAccountLinksApi.ts`, `api/sso/ssoProviders.ts`), **3** low-value/constants files.
  - `@Disabled`/`@Ignore`: `rest/` = **0**; `projects/sitemanage/` = **106** lines across **89** files.
  - `modules/perc-qa-automation/frontend/tests/`: **1,035** specs (0 tautological, 0 missing `expect(`, 0 `<25` lines); **231** conditional `test.skip`/`fixme` calls across live-service matrix specs.
  - `product-docs/8.2/`: **74** markdown files (0 stubs under 20 lines).

---

## 3. Verified TMX Key Tallies (`modules/perc-i18n/src/main/resources/i18n/`, `origin/main` @ `6e25f25027`)

21 ship-matrix locales: `ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`.

| File | Total TUs | Dups | Empty `<seg>` | Complete (21/21) | Partial (1–20) | Zero (0/21) |
|---|---:|---:|---:|---:|---:|---:|
| `CmsUi.tmx` | 6,025 | 0 | 0 | 4,977 | 1,047 | 1 |
| `DeveloperUi.tmx` | 3,295 | 0 | 0 | 3,295 | 0 | 0 |
| `SystemResources.tmx` | 645 | 0 | 0 | 645 | 0 | 0 |
| `ResourceBundle.tmx` | 0 | 0 | 0 | 0 | 0 | 0 |

Incomplete `CmsUi.tmx` prefixes:
1. `perc.ui.login.modern@*` — 10 partial TUs (1/21 each, 200 missing slots): 7 passkey keys already open in `#9070`; **3 SSO/break-glass keys filed as `#9130`**.
2. `perc.ui.explorer@*` — 1,135 total (97 full, 1,037 partial, 1 zero `perc.ui.explorer@No actions`, 16,911 missing slots) — actively draining via `#8079`/`#8486`/`#8487` (NOT duplicated).

---

## 4. Candidate Deduplication & Filing Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Map remaining Auth/Mail/MFA/RateLimit/Token/WebAuthn & HTTP Security Header `server.properties` keys + 57 `perc.ui.admin.configcatalog@*` TMX keys + Designer-only E2E | `#9029` | **Filed** | `#9119` |
| Redacted JSON import (`POST /configcatalog/import`, dry-run diff + apply) | `#9029` | **Filed** | `#9120` |
| Backup history list, masked key-level diff & targeted rollback | `#9029` | **Filed** | `#9121` |
| Multi-file read-only masked domains (`log4j2.xml` & `perc-datasources`) | `#9029` | **Filed** | `#9122` |
| SAML SP metadata download UI, SSRF-safe live IdP test, mock-IdP SAML E2E & stale doc fix (`authentication-mfa.md:440-441`) | `#8977` | **Filed** | `#9123` |
| SCIM 2.0 user/group provisioning & deprovisioning (`/services/scim/v2/*`) | `#8977` | **Filed** | `#9124` |
| Spec 998 legacy `/cm/app/?view=design` link cleanup (`SitewideFrameworkWidget.tsx:135`), cross-link docs (`T023`) & parity matrix refresh | `#8960` | **Filed** | `#9125` |
| Replace last native `window.confirm` (`PageTemplateLayoutEditor.tsx:381`) | `#4530` | **Filed** | `#9126` |
| Convert remaining 2 Admin raw `<table>` listings (`ConfigurationCatalogSection.tsx:516`, `SsoIdpSection.tsx:412`) to `SimpleCatalogTable` | `#4530` | **Filed** | `#9127` |
| Direct Vitest for `TaskNotifications.tsx`, `categoryTree.ts`, `ssoAccountLinksApi.ts`, `ssoProviders.ts` + 2 fallback strings | `#4530` | **Filed** | `#9128` |
| Adjudicate & restore 8 `@Disabled` `rest`/`web/service` tests in `projects/sitemanage` (excl. `#9074`) | `#4530` | **Filed** | `#9129` |
| Backfill 3 new `perc.ui.login.modern@*` SSO/break-glass keys across 20 locales in `CmsUi.tmx` | `#4530` | **Filed** | `#9130` |
| Wire `visualCanvas/` into `design/` and `assembly/` | `#8960` | Excluded (open) | `#9069` |
| 7 passkey `perc.ui.login.modern@*` + 2 `perc.ui.editor@*` TMX keys | `#4530` | Excluded (open) | `#9070` |
| 3 `@Disabled` tests (`PSFolderServiceTest`, `PSItemRestServiceTest`, `PSItemWorkflowRestServiceTest`) | `#4530` | Excluded (open) | `#9074` |
| Public REST contract for CM1 page-template layout + HTML metadata (G4/G5) | `#8960` | Excluded (blocked) | `#8975` |
| Spec 998 `T024` human QA parity sign-off | `#8960` | Excluded (blocked) | `#8971` |
| `perc.ui.explorer@*` non-en backfill batches | `#4530` | Excluded (active) | `#8079`, `#8486`, `#8487` |
| Config catalog 16 live keys + Admin/Developer visibility / redacted JSON export | `#9029` | Already shipped | `#9067`, `#9068` |
| `localEditMode` lock parity / `REST-GAPS-01` DTO tightening | `#1690` | Already shipped | `#9072` (`df6a72379e`), `#9073` (`d37cc80f20`) |
| `refill-20261218`..`refill-20261223` (102 slices) + `DeveloperUi` batches (4) | `#4530`/`#1690` | Already shipped | Verified in Section 1 |

---

## 5. Intentionally Deferred Items (for Future Refills)
- Remaining ~32 non-auth/security unmapped `server.properties` keys (audit/publishing/caching/misc) after `#9119` lands.
- Remaining ~78 `@Disabled`/`@Ignore` files in `projects/sitemanage/` outside `#9074` and `#9129`.
- Editable form grids (`ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`) and compare diff table (`EditorHost.tsx:9157`) — intentionally excluded from `SimpleCatalogTable` conversion.
- OIDC back-channel logout and JWKS rotation diagnostics under `#8977`.
- Durable/cluster-replicated `pendingRestartKeys` state under `#9029`.
- Human-gated spec tasks: `specs/989` `T056a`/`T056c`, `specs/992` `T084`/`T087`/`T090`, `specs/997` `T009`/`T011`, `specs/998` `T024`.
- 231 conditional `test.skip(...)` calls across live-service Playwright matrix specs.
