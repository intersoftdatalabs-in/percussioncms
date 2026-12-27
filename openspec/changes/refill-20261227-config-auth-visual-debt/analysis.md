# Analysis & Audit Trail — `refill-20261227-config-auth-visual-debt`

**Date:** 2026-12-27
**Baseline `origin/main`:** `2fcb886e8e852a044a2f6a9a73ee3e86d19a461f` (`fix(assembly): live preview viewport switcher and layout/style undo/redo (#9244) (#9259)`)
**Local worktree `HEAD`:** `833e04c263bc9ba6018f466c78199ff2ae7421ed` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)
**Open PRs at audit time (NOT duplicated):**
- PR `#9263` (`fix/issue-9236-jetty-readonly-discovery` — issue `#9236`)
- PR `#9264` (`fix/issue-9239-scim-token-expiry-overlap` — issue `#9239`)
- PR `#9265` (`fix/issue-9238-structured-sso-scim-audit-logging` — issue `#9238`)
- PR `#9267` (`fix/issue-9237-outbound-security-publishing-discovery` — issue `#9237`)
**Actionable backlog before refill:** 8
**Issues filed:** 16 (`#9268`–`#9283`)

---

## 1. Reconciliation of Prior Refill Draft (`refill-20261226-config-auth-visual-hygiene`)

All 12 prior refill directories (`refill-20261218` through `refill-20261226-config-auth-visual-hygiene`) are committed on `origin/main`. Their `tasks.md` checkboxes remain unchecked in git, but git history confirms rapid drain of `refill-20261226-config-auth-visual-hygiene` (`#9234`–`#9249`):

| Issue | Summary | Status on `origin/main` (`2fcb886e8e`) |
|---|---|---|
| `#9234` | Backfill 31 missing `perc.ui.admin.configcatalog@*` keys | **Merged** (`44d029b41d` / PR `#9258`) |
| `#9235` | Map remaining `config.xml` operational sections | **Merged** (`ca38462684` / PR `#9260`) |
| `#9236` | Read-only CMS Jetty `perc-ds`/TLS/`start.d/*.ini` | **Open PR** (`#9263`) |
| `#9237` | Read-only `allowedUrls`, `blockedUrls`, `proxy-config`, `delivery-servers` | **Open PR** (`#9267`) |
| `#9238` | Structured SSO/SCIM audit logging + viewer presets | **Open PR** (`#9265`) |
| `#9239` | SCIM bearer token expiry & overlap rotation | **Open PR** (`#9264`) |
| `#9240` | Admin passkey & MFA factor inspector / selective revocation | **Open / active branch** (`fix/issue-9240-admin-passkey-factor-inspector`) |
| `#9241` | Configurable OIDC claim mapping & dry-run preview UI | **Open / active branch** (`fix/issue-9241-oidc-claim-mapping-dryrun`) |
| `#9242` | SCIM 2.0 `/scim/v2/Bulk` & `sortBy`/`sortOrder` | **Open** |
| `#9243` | Direct Vitest coverage for `MfaChallengePage`, `MfaSetupPage`, `recoveryCodeHelpers` | **Open** |
| `#9244` | Live preview viewport switcher & layout/style undo/redo | **Merged** (`2fcb886e8e` / PR `#9259`) |
| `#9245` | Design canvas region resize (`hspan_1`–`hspan_12`) | **Open** |
| `#9246` | Page Template XML export + `editor/messages.ts:466` + active-assembly doc fix | **Open** |
| `#9247` | Adjudicate & restore 14 `@Disabled` in `modules/utils` | **Merged** (`89dd23ad6e` / PR `#9254`; issue still open pending closeout) |
| `#9248` | Adjudicate & restore 16 `@Disabled` in `modules/perc-toolkit` | **Merged** (`b73f438dcd` / PR `#9256`; issue still open pending closeout) |
| `#9249` | Adjudicate & restore 18 `@Disabled` in `tlsutils`, `servletutils`, `TableFactory` | **Open** |

Also merged since `6ce03e7144`: `#9253` (`0be0b34721`, Designer session reads to config catalog), `#9218` (`c731838c43`, AssemblyHost widget move accessible names), `#9222` (`2c3fc3f83a`, PSProxyConfigLoader fallback re-encryption), `#9233` (`b8a6bd3dba`, extract `restoreOpenSelection` from `EditorHost`), `#9193` (`833e04c263`, SAML IdP metadata import/refresh & multi-cert rollover), `#9232` (`7be3d75eea`, SSRF fix in `SsoLiveIdpProbe`).

---

## 2. Per-Epic Findings vs `origin/main` (`2fcb886e8e`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Shipped:** `ConfigurationCatalog.java` now has **152** static `DEFINITIONS` (**125** `server.properties`, **27** `config.xml`; **125** `ADMIN`, **27** `DEVELOPER`; **78** `restartRequired=true`, **74** live-reload; **0 unmapped active keys** in `system/config/server.properties` [117] or `Default/server.properties` [100]). `perc.ui.admin.configcatalog@*` is **107/107** complete across all 22 locales. `ReadOnlyConfigDomains.java` covers 3 files (`log4j2.xml`, `perc-datasources.{properties,xml}`). `admin-config-catalog.spec.js` has 26 Playwright tests.
- **Verified Remaining Gaps:**
  - `ConfigurationCatalogSection.tsx:51-62` omits `Assembly` (3 keys), `Import` (3 keys), `Licensing` (1 key) from `CATEGORIES`; `ConfigurationCatalog.java:207-208` documents CORS `allowCredentials`/`allowedOrigins` pair rule but does not enforce it; `systemAuditLogRetentionDays` (`ConfigurationCatalog.java:487`) lacks lower-bound check in `validateInteger` (`lines 755-803`); hardcoded ISO placeholders remain at `ConfigurationCatalogSection.tsx:1323,1338` → **Filed as `#9268`**.
  - `ConfigurationCatalogResource.java:254-326` lacks `action` filter and `/configcatalog/audit/export` endpoint; lines 300-303 pass raw `offset`/`limit` instead of `safeOffset`/`safeLimit` → **Filed as `#9269`**.
  - Unmapped `system/config/` files (`audit-log.properties`, `perc-auditlog.conf`, `rxlogger.properties`, `objectstore.properties`, `authtypes.properties`) + remaining `config.xml` sections (`PSXAcl/PSXAclEntry`, `JdbcDriverConfigs`, `SecurityProviders/PSXSecurityProviderInstance`, `PSXSearchConfig/ResultProcessingExits`) → **Filed as `#9270`**.
  - Unmapped DTS configs (`conf/perc/{perc-catalina,perc-security}.properties`, 7 `*-log4j2.xml`, Tomcat 11 `conf/{catalina.properties,context.xml,log4j2-tomcat.xml,server.xml}`) → **Filed as `#9271`**.

### `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0, Passkeys, SCIM 2.0)
- **Shipped:** All checked TMX namespaces are **100% present (0 missing)**: `perc.ui.admin.sso@` **90/90**, `perc.ui.admin.scim@` **18/18**, `perc.ui.admin.authreadiness@` **42/42**, `perc.ui.admin.configcatalog@` **107/107**, `perc.ui.auth.modern@` **79/79**, `perc.ui.login.modern@` **17/17**, `perc.ui.profile.modern@` **167/167**.
- **Verified Remaining Gaps:**
  - `SsoSamlLoginService.java:491-493` rejects `<EncryptedAssertion>`; `SsoIdpConfig.java:81-87` & `SsoSamlLoginService.java:195-260` lack SP encryption keypair and `<md:KeyDescriptor use="encryption">` → **Filed as `#9272`**.
  - `SsoIdpConfigsResource.java:294-366` lacks OIDC discovery auto-import/refresh endpoint & UI (reuse `SsoLiveIdpProbe.java:262-324`) → **Filed as `#9273`**.
  - `userInfoEndpoint` is modeled/persisted/editable (`SsoIdpConfig.java:74,244-257`, `SsoIdpSection.tsx:292`) but never called in `SsoOidcLoginService.java` → **Filed as `#9274`**.
  - `ScimUsersResource.java:81-85,109-110` and `ScimGroupsResource.java:78-82,106-107` lack RFC 7644 §3.9 `attributes`/`excludedAttributes` projection → **Filed as `#9275`**.
  - `PSAuthReadinessService.java:94-120` lacks SAML IdP cert expiry (`SsoIdpCertificate.notAfter`) and OIDC configuration health checks → **Filed as `#9276`**. (SCIM token expiry intentionally deferred until PR `#9264`/`#9239` merges.)

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Shipped:** `specs/998` 23/24 (`T024` human QA in `#8971`). `#9244` and `#9218` merged. `cm1-parity-gap-matrix.md`: 0 Missing, 8 Partial (owned by `#8971`/`#8975`).
- **Verified Remaining Gap:**
  - `EditorHost.tsx` mounts 7 `Editor*Panel` components; `AssemblyHost.tsx` mounts only 3 (`EditorPageMetadataPanel`, `EditorScheduledTransitionsPanel`, `EditorWorkflowPanel`), omitting `EditorDelegationPanel`, `EditorRelatedContentPanel`, `EditorSiteImpactPanel`, and `EditorWorkflowHistoryPanel` → **Filed as `#9277`**.

### `#4530`, `#1690`, `specs/*/tasks.md`, `#000-unified-ui-plan`
- **Epic `## Planned children`:** `#4530` already has all 3 bullets struck through; `#9029`, `#8977`, `#8960`, `#1690` have no `## Planned children` section.
- **`specs/*/tasks.md`:** 20 of 24 have 0 unchecked items. Remaining 4 have **8** human-QA/UAT/release-manager tasks (`989`: T056a/T056c; `992`: T084/T087/T090; `997`: T009/T011; `998`: T024).
- **Unified UI Plan:** 1 unchecked item (`unified-ui-plan.md:122`, Wave 1 Home manual smoke sign-off).
- **WebUI Hygiene (`origin/main` @ `2fcb886e8e`):**
  - `window.alert`/`confirm`/`prompt`: **0**. `console.log(`: **0**. `TODO`/`FIXME`: **0**. Hardcoded `aria-label="..."`: **0**.
  - Hardcoded `placeholder="..."`: **2** (`ConfigurationCatalogSection.tsx:1323,1338` → folded into `#9268`; `InlineStepUpPrompt.tsx:158` ternary placeholder → folded into `#9278`; `MfaChallengePage.tsx:266` ternary placeholder → open `#9225`).
  - Raw `<table>` (excl. `CatalogTable.tsx`): **4** (`ConfigurationCatalogSection.tsx:1817`, `EditorHost.tsx:9731`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
  - **24** active `WebUI/src/main/ts/` modules with zero test references (functional non-style/non-messages/non-`#9243` subset → **Filed as `#9278`**).

---

## 3. Verified TMX Key Tallies (`origin/main` @ `2fcb886e8e`)

21 ship-matrix target locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`):

| File | Total `<tu>` | Incomplete Keys | Other Non-EN | Status |
|---|---:|---:|---|---|
| `CmsUi.tmx` | 6,196 | **978** | `fr-ca: 5` | **100% under `perc.ui.explorer`** (15,713 missing cells; open `#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,296 | **0** | `fr-ca: 27` | 100% complete |
| `SystemResources.tmx` | 645 | **0** | `fr-ca: 7` | 100% complete |
| `ResourceBundle.tmx` | 0 | **0** | — | Empty `<body>` |

**Missing-in-TMX literal key refs across 9,311 TS keys:** **1** (`WebUI/src/main/ts/editor/messages.ts:466` `SCHEDULE_REFRESH_FAILED` — already tracked in open `#9246`).

---

## 4. Verified Active `@Disabled` / `@Ignore` Debt (`origin/main` @ `2fcb886e8e`)

Total: **215** active `@Disabled` (**0** `@Ignore`) across **165 files** (6 commented/javadoc/string-literal hits excluded). Both `modules/utils` and `modules/perc-toolkit` are now **0**.

| Module / Directory | Active `@Disabled` | Files | Status |
|---|---:|---:|---|
| `system/src/test` | 77 | 70 | Batch 1 (20/18) **→ `#9279`**, Batch 2 (15/15) **→ `#9280`**, Batches 3–4 (42/37) deferred |
| `projects/sitemanage/src/test` | 51 | 48 | Batch D (16/15) **→ `#9281`**, Batch E (12/11) **→ `#9282`**, Batches F–G (23/22) deferred |
| `modules/CMLight-Main-cactus-tests` | 47 | 28 | Batch 1 (13/5) **→ `#9283`**, remaining (34/23) deferred |
| `modules/extensions-workflow` | 11 | 4 | Deferred (Spring+H2 harness) |
| `modules/tlsutils` / `servletutils` / `TableFactory` | 18 (7+6+5) | 6 | Open `#9249` |
| 9 smaller modules (1–2 each) | 11 | 9 | Deferred |
| `modules/utils` | **0** | 0 | Merged (`#9254` / `#9247`) |
| `modules/perc-toolkit` | **0** | 0 | Merged (`#9256` / `#9248`) |

---

## 5. Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Config category filters + CORS cross-key + `systemAuditLogRetentionDays` + ISO placeholders | `#9029` | **Filed** | `#9268` |
| Audit history `action` filter & CSV/JSON export + `safeOffset`/`safeLimit` | `#9029` | **Filed** | `#9269` |
| Read-only `audit-log`, `perc-auditlog`, `rxlogger`, `objectstore`, `authtypes` + 4 `config.xml` sections | `#9029` | **Filed** | `#9270` |
| Read-only DTS `perc-catalina`, `perc-security`, `*-log4j2.xml`, Tomcat 11 configs | `#9029` | **Filed** | `#9271` |
| SAML 2.0 `<EncryptedAssertion>` & optional SP encryption keypair | `#8977` | **Filed** | `#9272` |
| OIDC Discovery auto-import / refresh endpoint & UI | `#8977` | **Filed** | `#9273` |
| OIDC `userInfoEndpoint` fallback for missing ID token claims | `#8977` | **Filed** | `#9274` |
| SCIM 2.0 `attributes` / `excludedAttributes` projection (RFC 7644 §3.9) | `#8977` | **Filed** | `#9275` |
| AuthReadiness SAML cert expiry & OIDC config health checks | `#8977` | **Filed** | `#9276` |
| Mount 4 remaining `Editor*Panel` components in `AssemblyHost.tsx` | `#8960` | **Filed** | `#9277` |
| Direct Vitest coverage for unreferenced routes/bootstrap/authClient/home + `InlineStepUpPrompt:158` | `#4530` | **Filed** | `#9278` |
| `@Disabled` `system/src/test` Batch 1 (20/18) | `#4530` | **Filed** | `#9279` |
| `@Disabled` `system/src/test` Batch 2 (15/15) | `#4530` | **Filed** | `#9280` |
| `@Disabled` `projects/sitemanage` Batch D (16/15) | `#4530` | **Filed** | `#9281` |
| `@Disabled` `projects/sitemanage` Batch E (12/11) | `#4530` | **Filed** | `#9282` |
| `@Disabled` `CMLight-Main-cactus-tests` Batch 1 (13/5) | `#4530` | **Filed** | `#9283` |
| `editor/messages.ts:466` TMX key & `exportPageTemplateXml` | `#8960` | Excluded (open) | `#9246` |
| CMS Jetty / outbound security read-only configs | `#9029` | Excluded (open PR) | `#9236` / PR `#9263`, `#9237` / PR `#9267` |
| SSO/SCIM audit logging & SCIM token expiry | `#8977` | Excluded (open PR) | `#9238` / PR `#9265`, `#9239` / PR `#9264` |
| Admin factor inspector, OIDC claim mapping, SCIM Bulk/sort, MFA Vitest | `#8977` | Excluded (open) | `#9240`–`#9243` |
| `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |
| `MfaChallengePage.tsx:266` ternary placeholder | `#4530` | Excluded (open) | `#9225` |
| `@Disabled` `tlsutils`/`servletutils`/`TableFactory` | `#4530` | Excluded (open) | `#9249` |
| Audit-history filter QA cell failure | `#9029` | Excluded (open) | `#9252` |
| Spec 998 G4/G5 & T024 closeout | `#8960` | Excluded (blocked) | `#8975`, `#8971` |

---

## 6. Intentionally Deferred Items (for Future Refills)
- `system/src/test` Batches 3–4 (**42** active `@Disabled` / **37** files: Publisher/PubServer/Relationship/Schedule/Security/SiteMgr/Workflow + Services Utils/Search/Server/Extension/Install/Testing).
- `projects/sitemanage/src/test` remaining (**23** active `@Disabled` / **22** files: Page/Path/Search/Share/Theme + Utils/WebUI/WidgetBuilder/Workflow).
- `modules/CMLight-Main-cactus-tests` remaining (**34** active `@Disabled` / **23** files: Taxonomy [8], Install/Debug/Extension/Data/Search [12], Process/Server/Servlets/Testing/Util/WS [14]).
- `modules/extensions-workflow` (**11** `@Disabled` / **4** files — Spring+H2 harness).
- 9 small `@Disabled` modules (**11** total: `Simple` 2, `ImageWidgetService` 2, `feeds` 1, `deployer` 1, `extensions-serverutils` 1, `extensions-sfp` 1, `perc-distribution-tree` 1, `perc-security-utils` 1, `webservices` 1).
- `system/config/config.xml` legacy `PSXJavaPluginConfig` (lines 82-86, Java 1.5 applet), `Default/rxrepository.properties`, `Default/installation.properties`, `startupProcessManager.properties`, `addThumbnailURL.properties`.
- SCIM bearer token expiry check in `PSAuthReadinessService` (sequence after PR `#9264`/`#9239` merges).
- All 8 human-gated spec tasks (`specs/989`, `992`, `997`, `998`) and Wave 1 Home manual smoke.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
