# Analysis & Audit Trail — `refill-20261226-config-auth-visual-hygiene`

**Date:** 2026-12-26 (second refill of the day, after `refill-20261226-config-auth-visual-tests` merged and drained)
**Baseline `origin/main`:** `6ce03e7144` (`fix(webui): externalize remaining placeholder literals & remove dead publish key (#9203) (#9224)`)
**Local worktree `HEAD`:** `e013d51d67` (17 commits behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep`)
**Open PRs at audit time:**
- `#9219` (`fix/issue-9193-saml-idp-metadata-rollover-slo` — issue `#9193`)
- `#9232` (`fix/codeql-2129-java-ssrf-sso-probe` — critical SSRF fix)
**Actionable backlog before refill:** 6
**Issues filed:** 16 (`#9234`–`#9249`)

---

## 1. Reconciliation of Prior Committed Refill Drafts (`openspec/changes/refill-*/`)

All 11 prior refill directories (`refill-20261218` through `refill-20261226-config-auth-visual-tests`) are committed on `origin/main`. Their `tasks.md` checkboxes remain unchecked in git, **but git history confirms nearly every single item shipped**:

| Refill directory | Issues | Status on `origin/main` (`6ce03e7144`) |
|---|---|---|
| `refill-20261218` .. `refill-20261224` (9 dirs) | All slices | 100% shipped (reconciled in prior `analysis.md` files) |
| `refill-20261225-config-auth-parity-hygiene` | `#9119`–`#9130` | **12/12 shipped** (`#9121` merged via PR `#9164`, `#9130` merged via cluster PR `#9188`) |
| `refill-20261226-config-auth-visual-tests` | `#9189`–`#9203` | **14/15 merged on `origin/main`**: `#9189` (PR `#9216`), `#9190` (PR `#9215`), `#9191` (PR `#9227`), `#9192` (PR `#9208`), `#9194` (PR `#9210`), `#9195` (PR `#9221`), `#9196` (PR `#9213`), `#9197` (PR `#9217`), `#9198` (PR `#9205`), `#9199` (PR `#9209`), `#9200` (PR `#9207`), `#9201` (PR `#9211`), `#9202` (PR `#9223`), `#9203` (PR `#9224`). **1 in-flight PR (NOT duplicated):** `#9193` (PR `#9219`). |

---

## 2. Per-Epic Findings vs `origin/main` (`6ce03e7144`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Shipped:**
  - `ConfigurationCatalog.java`: **133** static writable definitions (**125** `server.properties`, **8** `config.xml`; **113** `ADMIN`, **20** `DEVELOPER`; **59** `restartRequired=true`, **74** live-reload). **0 unmapped active keys** in `system/config/server.properties` (117 active) or `Default/server.properties` (100 active).
  - `ConfigurationCatalogAuditStore.java` (`#9190`/PR `#9215`), `ConfigurationCatalogPendingRestartStore.java` (`#9189`/PR `#9216`), backup history + key-level diff + targeted rollback (`#9121`/PR `#9164`), redacted JSON export (`#9068`) & import (`#9120`).
  - `ReadOnlyConfigDomains.java` (`#9122`): `log4j2.xml` + DTS `conf/perc/perc-datasources.{properties,xml}`.
  - `admin-config-catalog.spec.js`: **25** Playwright tests. `product-docs/8.2/admin/configuration-catalog.md` is up to date.
- **Verified Remaining Gaps:**
  - **TMX parity gap:** `WebUI/src/main/ts/admin/messages.ts` defines **123** `CONFIG_*` constants (**107** distinct `perc.ui.admin.configcatalog@*` values), while `CmsUi.tmx` has **76** TUs (pinned at `PSAdminConfigCatalogMessagesTmxParityTest.java:81` `EXPECTED_TOTAL_COUNT = 76`). **31 distinct TUs (33 constants) missing** (1 from `#9189`, 11 from `#9121`, 19 distinct/21 constants from `#9190`) + 2 hardcoded ISO placeholders at `ConfigurationCatalogSection.tsx:1314,1329` → **Filed as `#9234`**.
  - **Unmapped `system/config/config.xml` sections:** `<PSXLogger>` (line 29), `<PSXServerCacheSettings>` (line 73), `<PSXSearchConfig>` (line 87), `<AllowDetailedAuthErrorMsgs>` (line 24), `<DisableSandboxSecurity>` (line 76), `<PSXAcl>` (line 6), `<CxAppletOptions>` (line 110) → **Filed as `#9235`**.
  - **CMS Jetty runtime blind spot:** `ReadOnlyConfigDomains.java:74-75,556-566` scans only DTS `conf/perc/perc-datasources.*`, missing CMS Jetty `etc/perc-ds.{properties,xml}`, `installation.properties`, `perc-ssl.xml`, `start.d/{jvm,perc,shutdown}.ini` → **Filed as `#9236`**.
  - **Outbound security & publishing configs unmapped:** `allowedUrls.properties`, `blockedUrls.properties`, `proxy-config.xml`, `delivery-servers.xml` → **Filed as `#9237`**.

### `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0, Passkeys, SCIM 2.0)
- **Shipped:** OIDC + back-channel logout & JWKS (`#9192`), SAML 2.0 + SP signing + metadata download + live probe (`#9123`), Passkeys backend/UI/login (`#8982`–`#8984`), SCIM 2.0 CRUD/PATCH/discovery/ETag/compound filter (`#9124`, `#9194`, `#9195`), 12 Playwright specs, `product-docs/8.2/admin/authentication-mfa.md` (700+ lines).
- **TMX matrix on `origin/main`:** `perc.ui.admin.sso@` **81/81**, `perc.ui.admin.scim@` **18/18**, `perc.ui.login.modern@` **17/17**, `perc.ui.auth.modern@` **79/79**, `perc.ui.profile.modern@` **171/171** (all 0 missing / 0 blank).
- **In-flight (NOT duplicated):** `#9193`/PR `#9219`, `#9232` (SSRF CodeQL), `#8985` (blocked closeout).
- **Verified Remaining Gaps:**
  - Zero `PSSystemAuditLogger` calls in `SsoIdpConfigAdaptor`, `SsoAccountLinkService`, `SsoOidcLoginService`, `SsoSamlLoginService`, `ScimAdminAdaptor`, `ScimProvisioningAdaptor` (vs. 19 in `PSMfaService.java:266-964`) + no `SSO`/`SCIM` presets in `SecurityAuditLogViewer.tsx:433-453` → **Filed as `#9238`**.
  - `ScimConfigStore.java:57` / `ScimAdminResource.java:96-140` single-slot token with no expiry or overlap grace window → **Filed as `#9239`**.
  - `AuthReadinessAdaptor.java:365-469` / `AuthReadinessPanel.tsx:454` aggregate counts only; no per-user passkey/TOTP inspector or selective revoke → **Filed as `#9240`**.
  - `SsoOidcLoginService.java:1111-1145` hardcoded claim order; `SsoIdpConfig.java:52-88` lacks username/email/groups claim overrides and dry-run preview → **Filed as `#9241`**.
  - `ScimDiscovery.java:46-50` advertises `bulk.supported=false` and `sort.supported=false` → **Filed as `#9242`**.
  - `WebUI/src/test/ts/auth/` missing direct Vitest tests for `MfaChallengePage.tsx`, `MfaSetupPage.tsx`, `recoveryCodeHelpers.ts` → **Filed as `#9243`**.

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Shipped:** `specs/995` **15/15**, `specs/996` **17/17**, `specs/998` **23/24** (`T024` human QA in `#8971`). `cm1-parity-gap-matrix.md`: **27 Present, 8 Partial, 0 Missing** (all 8 Partial owned by `#8971`/`#8975`). `#9196` and `#9197` both merged on `origin/main`.
- **Verified Remaining Gaps (excluding `#9197`, `#9218`, `#8975`, `#8971`):**
  - No responsive viewport switcher on `AssemblyHost.tsx:5278-5293` live preview iframe and **0** undo/redo support in `assembly/` → **Filed as `#9244`**.
  - `hspan_12` hardcoded at `pageTemplateLayoutModel.ts:226,1262`; no drag resize handles or column-span controls in `LayoutCanvas.tsx` (contradicting `cm1-parity-gap-matrix.md:52`) → **Filed as `#9245`**.
  - No Page Template XML Export in `pageTemplateLayoutApi.ts:624-651`, 1 missing `EDITOR_MSG` TMX key (`editor/messages.ts:466`), and stale `product-docs/8.2/admin/active-assembly.md:234` → **Filed as `#9246`**.
  - *(Note: `perc.ui.editor@Save & close` was spot-checked on `origin/main` and IS present in `CmsUi.tmx`; excluded from `#9246`.)*

### `#4530`, `#1690`, `specs/*/tasks.md` & `#000-unified-ui-plan`
- **Epic `## Planned children`:** `#4530` already has all 3 bullets struck through; `#9029`, `#8977`, `#8960`, `#1690` have no `## Planned children` section.
- **`specs/*/tasks.md`:** **20 of 24** have 0 open tasks. Remaining 4 have **8** open human-QA/UAT/release-manager tasks (`989`: T056a/T056c; `992`: T084/T087/T090; `997`: T009/T011; `998`: T024).
- **Unified UI Plan:** 1 unchecked item (Wave 1 Home manual smoke sign-off). `window.alert`/`confirm`/`prompt`: **0**. Raw `<table>` outside `CatalogTable.tsx`: **3** (all intentional form/diff grids: `EditorHost.tsx:9746`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`). Remaining hardcoded `placeholder` literals: 4 (`ConfigurationCatalogSection.tsx:1314,1329` folded into `#9234`; `MfaChallengePage.tsx:266` in open `#9225`; `InlineStepUpPrompt.tsx:158` minor/deferred).
- **Verified Active `@Disabled` Counts on `origin/main` (`6ce03e7144`, 0 `@Ignore` repo-wide):**
  - `system/src/test`: **77** hits / **70** files (deferred)
  - `projects/sitemanage/src/test`: **51** hits / **48** files (deferred; Batches A/B/C `#9200`–`#9202` already merged)
  - `modules/CMLight-Main-cactus-tests`: **47** hits / **28** files (deferred)
  - `modules/perc-toolkit`: **16** hits / **12** files → **Filed as `#9248`**
  - `modules/utils`: **14** hits / **12** files → **Filed as `#9247`**
  - `modules/extensions-workflow`: **11** hits / **4** files (deferred — requires Spring+H2 test harness)
  - `modules/tlsutils`: **7** hits / **1** file → **Filed as `#9249`**
  - `modules/servletutils`: **6** hits / **3** files → **Filed as `#9249`**
  - `modules/TableFactory`: **5** hits / **2** files → **Filed as `#9249`**
  - Smaller modules (1–2 hits each): `ImageWidgetService` (2), `Simple` (2), `webservices/test` (1), `perc-security-utils` (1), `perc-distribution-tree` (1), `extensions-sfp` (1), `extensions-serverutils` (1), `deployer` (1), `deliverytiersuite` (1) (deferred).

---

## 3. Candidate Deduplication & Filing Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Backfill 31 missing `perc.ui.admin.configcatalog@*` TUs | `#9029` | **Filed** | `#9234` |
| Map remaining `config.xml` operational sections | `#9029` | **Filed** | `#9235` |
| Read-only CMS Jetty `perc-ds`, HTTP/TLS & `start.d/*.ini` | `#9029` | **Filed** | `#9236` |
| Read-only `allowedUrls`, `blockedUrls`, `proxy-config`, `delivery-servers` | `#9029` | **Filed** | `#9237` |
| SSO & SCIM structured security audit logging + viewer presets | `#8977` | **Filed** | `#9238` |
| SCIM 2.0 bearer token expiry & overlap rotation | `#8977` | **Filed** | `#9239` |
| Admin passkey & MFA factor inspector / selective revocation | `#8977` | **Filed** | `#9240` |
| Configurable OIDC claim mapping & dry-run preview UI | `#8977` | **Filed** | `#9241` |
| SCIM 2.0 `/scim/v2/Bulk` & `sortBy`/`sortOrder` | `#8977` | **Filed** | `#9242` |
| Direct Vitest tests for `MfaChallengePage`, `MfaSetupPage`, `recoveryCodeHelpers` | `#8977` | **Filed** | `#9243` |
| Page Visual Editor live viewport switcher & undo/redo | `#8960` | **Filed** | `#9244` |
| Design canvas region resize (`hspan_1`–`hspan_12`) | `#8960` | **Filed** | `#9245` |
| Page Template XML export + `editor/messages.ts:466` TMX + doc fix | `#8960` | **Filed** | `#9246` |
| Adjudicate & restore 14 `@Disabled` in `modules/utils` | `#4530` | **Filed** | `#9247` |
| Adjudicate & restore 16 `@Disabled` in `modules/perc-toolkit` | `#4530` | **Filed** | `#9248` |
| Adjudicate & restore 18 `@Disabled` in `tlsutils`, `servletutils`, `TableFactory` | `#4530` | **Filed** | `#9249` |
| `perc.ui.editor@Save & close` TMX backfill | `#8960` | Excluded (already shipped) | Present in `CmsUi.tmx` on `origin/main` |
| `api/contentExplorer/` wrapper tests | `#4530` | Excluded (indirectly tested) | Covered by `contentExplorer/setFolder*.test.ts` etc. |
| SAML IdP metadata import, multi-cert rollover & SLO `LogoutResponse` | `#8977` | Excluded (open PR) | `#9193` / PR `#9219` |
| `MfaChallengePage` ternary placeholder literals | `#4530` | Excluded (open issue) | `#9225` |
| `PSProxyConfigLoader` cipher re-encryption bug | `#4530` | Excluded (open issue) | `#9222` |
| `PageRegionOverridesPanel` widget move accessible-name | `#8960` | Excluded (open issue) | `#9218` |
| Designer-only catalog visibility re-proof | `#9029` | Excluded (open issue) | `#9214` |
| Spec 998 G4/G5 public REST contract & T024 sign-off | `#8960` | Excluded (blocked) | `#8975`, `#8971` |
| `refill-20261226-config-auth-visual-tests` (14/15 items) | All | Already shipped | Section 1 |

---

## 4. Intentionally Deferred Items (for Future Refills)
- `system/src/test` (**77** `@Disabled` / **70** files) — break into thematic batches (`security`/`workflow`, `design`/`objectstore`, `publisher`/`assembly`).
- `projects/sitemanage/src/test` (**51** `@Disabled` / **48** files remaining after Batches A/B/C).
- `modules/CMLight-Main-cactus-tests` (**47** `@Disabled` / **28** files).
- `modules/extensions-workflow` (**11** `@Disabled` / **4** files — explicitly blocked on Spring+H2 test harness).
- Small single/double `@Disabled` modules (`ImageWidgetService`, `Simple`, `webservices/test`, `perc-security-utils`, `perc-distribution-tree`, `extensions-sfp`, `extensions-serverutils`, `deployer`, `deliverytiersuite`).
- `system/config/{audit-log.properties,perc-auditlog.conf,rxlogger.properties,objectstore.properties}` read-only discovery.
- `InlineStepUpPrompt.tsx:158` placeholder literal (`XXXXX-XXXXX` / `000000`).
- Minor English `IdP SSO URL` cognates in `perc.ui.admin.sso@*`.
- All 8 human-gated spec tasks (`specs/989`, `992`, `997`, `998`) and Wave 1 Home manual smoke.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
