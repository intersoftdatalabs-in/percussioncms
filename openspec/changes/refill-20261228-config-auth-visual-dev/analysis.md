# Analysis & Audit Trail — `refill-20261228-config-auth-visual-dev`

**Date:** 2026-12-28
**Baseline `origin/main`:** `d395527a3e` (`fix(mfa): policy-gated trusted device (remembered MFA) (#9320) (#9384)`)
**Local worktree `HEAD`:** `42f9a001b8` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)
**Open PRs at audit time (NOT duplicated):**
- PR `#9395` (`fix/issue-9328-adjudicate-disabled-workflow-tests` — issue `#9328`)
- PR `#9394` (`fix/issue-9327-adjudicate-disabled-tests-batch-g` — issue `#9327`)
- PR `#9393` (`fix/issue-9360-view-write-settings-parity` — issue `#9360`)
- PR `#9392` (`fix/issue-9326-adjudicate-disabled-tests-batch-f` — issue `#9326`)
- PR `#9391` (`fix/issue-9358-config-catalog-filter-parity` — issue `#9358`)
- PR `#9390` (`fix/issue-9376-saml-encrypted-variants-e2e` — issue `#9376`)
- PR `#9375` (`docs/refill-20261227-config-auth-visual-search` — prior refill draft filing `#9357`–`#9374`)
- PR `#9356` (`fix/issue-9318-oidc-prompt-acr-maxage` — issue `#9318`)
- PR `#9354` (`fix/issue-9317-saml-nameid-forceauthn-rollover` — issue `#9317`)
- PR `#9350` (`fix/issue-9279-restore-disabled-tests-batch1` — issue `#9279`)
- PR `#9330` (`docs/refill-20261227-config-auth-canvas-tests` — prior refill draft filing `#9314`–`#9329`)

**Actionable backlog before refill:** 10
**Issues filed:** 14 (`#9397`–`#9410`)

---

## 1. Reconciliation of Prior Refill Drafts (`#9330` & `#9375`) vs `origin/main` (`d395527a3e`)

All 13 committed refill directories (`refill-20261218` through `refill-20261227-config-auth-visual-debt`) live on `origin/main`. Two additional refill drafts are currently in open PRs (`#9330` covering `#9314`–`#9329`, and `#9375` covering `#9357`–`#9374`). Merges landed on `origin/main` since `#9375`'s baseline (`077e90cbe7`):

| Commit | Issue / PR | Summary |
|---|---|---|
| `d395527a3e` | `#9320` / PR `#9384` | MFA policy-gated trusted / remembered device |
| `2e1d55119e` | `#9368` / PR `#9382` | `AssemblyHost` item lifecycle actions (rename/move/copy/new copy/promotable copy/recycle) |
| `a52529bab8` | `#9331` / PR `#9346` | SSO IdP/JWKS QA cleanup wait for provider list settle |
| `9038c4af63` | `#9290` / PR `#9349` | `hspan` inline width strip & full width for no-span regions |
| `2f3f89cacb` | `#9274` / PR `#9381` | OIDC UserInfo fallback for missing ID token claims |
| `dc13d05cf9` | `#9367` / PR `#9380` | `AssemblyHost` Stage/Unstage/Takedown & Publishing History dialog |
| `01a3e99593` | `#9357` / PR `#9379` | Read-only discovery for `tika`, `featureset`, `stylesheet`, `translations`, `content-connector` |
| `3be0b45486` | `#9359` / PR `#9378` | Developer Search write/edit parity for execution and placement settings |
| `0bf7677ea6` | `#9273` / PR `#9313` | OIDC discovery auto-import/refresh endpoint and Admin UI |
| `42f9a001b8` | `#9283` / PR `#9355` | `CMLight-Main-cactus-tests` Batch 1 (13 `@Disabled` tests) |
| `56fc3932b7` | `#9316` / PR `#9352` | Authoritative SSO role sync + OIDC JIT `displayName` parity |
| `01a2204af9` | `#9281` / PR `#9353` | `sitemanage` Batch D (16 `@Disabled` tests) |
| `c63d65a435` | `#9280` / PR `#9351` | `system/src/test` Batch 2 (15 `@Disabled` tests) |

*(Note: none of these shipped items were re-filed.)*

---

## 2. Epic `## Planned children`, `specs/*/tasks.md` & `#000-unified-ui-plan` Check

- **Open epic `## Planned children`:** No epic required strikethrough edits (`#4530` already struck through; `#9029`, `#8977`, `#8960`, `#1690` have no `## Planned children` section).
- **Unchecked `specs/*/tasks.md` items (8 total across 4 specs — ALL human-QA / UAT / release-manager gated):**
  - `specs/989-react-cui-widget-builder/tasks.md` (2): `T056a` (main-nav smoke `#6083`), `T056c` (human i18n sign-off `#6087`).
  - `specs/992-react-content-explorer/tasks.md` (3): `T084` (manual usability study `#6093`), `T087` (8.2 candidate quickstart `#6148`), `T090` (SC-012 release-manager decision `#6149`).
  - `specs/997-developer-workbench-parity/tasks.md` (2): `T009` (QA trial matrix execution), `T011` (closeout note after `T009`).
  - `specs/998-visual-page-template-editor/tasks.md` (1): `T024` (human QA parity sign-off `#8971`).
- **Unchecked `#000-unified-ui-plan`:** `docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122` (1 item — Wave 1 Home manual smoke sign-off).

---

## 3. Per-Epic Findings vs `origin/main` (`d395527a3e`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Verified shipped:**
  - `101/101` unique keys in `system/config/Default/server.properties` and `119/119` in `system/config/server.properties` are mapped in `ConfigurationCatalog.java`.
  - `ConfigurationCatalogResource.java` exposes 9 endpoints (list, export, import, audit, audit/export, detail, put, history, rollback).
  - `ConfigurationCatalogSection.tsx` (2,059 lines): 0 hardcoded English UI strings; 41 `SOURCE_FILES` (lines 146–188); 21 `CATEGORIES` (lines 62–84); 36 Playwright tests in `admin-config-catalog.spec.js`.
  - `config.xml` sections mapped except legacy `<PSXJavaPluginConfig>` (`system/config/config.xml:82`).
- **Verified unfiled gaps filed:**
  - `#9397`: Expose `allowedValues`, `allowEmpty`, `minValue`, `maxValue` from `ConfigurationCatalog.java:795-870,1116-1189` (**12** enum rules + **46** bounded numeric keys) onto `ConfigurationCatalogEntry.java:40-57` and render `<select>` / numeric inputs in `ConfigurationCatalogSection.tsx:1894-1929`.
  - `#9398`: Read-only discovery for 5 unmapped CMS Jetty files under `modules/perc-jetty/src/main/jetty/defaults/`: `etc/artemis/broker.xml` (65 lines), `etc/perc-mq.xml` (46 lines), `etc/jetty-rewrite.xml` (59 lines), `etc/login.conf` (5 lines), `start.d/perc-logging.ini` (7 lines).
  - `#9399`: Read-only discovery for DTS realm/Tomcat-user security files (`dts-realm.properties` 34 lines, `dts-realm.xml` 55 lines, `tomcat-users.xml` 31 lines — strict credential masking) + remaining `system/config/` routing/operational files (`addThumbnailURL.properties`, `RequestHandlers.xml`, 7 `requestHandlers/*.xml`, `mimemap.properties`, `Deployer/sys_PackageConfiguration.xml`, `Deployment/sys_DependencyMap.xml`, `sys_library_loader.xml`, `csmaps.xml`, `rw_processes.xml`, `sys_processes.xml`).

### `#8977` — Enterprise Authentication (SSO / Passkeys / SCIM / MFA)
- **Verified shipped:** Passwordless passkey + conditional mediation login, OIDC Back-Channel Logout, SAML SLO, SCIM `SESSION_VERSION` bump on deactivation, self-service trusted devices (`#9320`), OIDC discovery refresh (`#9273`), OIDC UserInfo fallback (`#9274`), authoritative role sync (`#9316`). Zero `TODO`/`FIXME`/`UnsupportedOperationException` stubs remain in production auth code.
- **Verified unfiled gaps filed:**
  - `#9400`: Admin per-user `accountPolicy` & `mfaEnforcementCohort` REST + UI (`PSAccountSecurity.java:62,65,136-150`, `PSAuthPolicyService.java:91,113-119,146,171-175`; `POLICY_SSO_EXTERNAL_MFA` is never written in production code today).
  - `#9401`: Admin SSO account-link inspection & force-unlink (`IPSSsoAccountLinkService.java:43-76`, `SsoAccountLinkService.java:63-155`, `SsoAccountLinksResource.java:51-125`).
  - `#9402`: Admin inspection & revocation of user trusted MFA devices (follow-up to merged `#9320`; `AuthMfaResource.java:281-315`, `IPSMfaService.java:149-181`, missing from `AuthReadinessResource.java`).

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Verified shipped:** Autosave & restore, layout/style undo-redo shortcuts, item lifecycle actions (`#9368`), Stage/Unstage/Takedown & Publishing History (`#9367`), `hspan` inline width / no-span fix (`#9290`). All remaining `Partial` rows in `cm1-parity-gap-matrix.md` are owned by `#8971`/`#8975`.
- **Verified unfiled gaps filed:**
  - `#9403`: Mount reusable `<TranslationsPanel>` inside `AssemblyHost.tsx` (matching `EditorHost.tsx:427-435,1594-1595,10291`).
  - `#9404`: Unsaved-changes Review Drawer & per-field/bulk Revert in `AssemblyHost.tsx` (matching `EditorHost.tsx:253-262,2907-2916,6513,9012-9065`).
  - `#9405`: Wire remaining 4 `canvasProtocol.ts:136,142-144,197,203-205,667-674` message types (`canvas/inline-commit`, `host/inline-ack`, `canvas/drop-target`, `canvas/drop`).
  - `#9406`: Wire bidirectional selection/hover sync (`selectedTarget`, `hoveredTarget`, `onCanvasMessage`) on `PageStyleOverridesPanel.tsx:178-190` matching `PageTemplateLayoutEditor.tsx:1178-1204`.

### `#1690` — Developer Module — Post-P0 Follow-Ons
- **Verified shipped:** All 29 Developer shell sections paneled (`gap-matrix.md` has 0 **Missing** rows). Searches (`#9359`) merged; Views (`#9360`) in open PR `#9393`. `ActionMenu.sortRank`, `ContentTypeField` expressions, `ItemFilter`, `KeywordSummary`, `LocaleDetail`, `Community`, `SlotDetail`, `SharedFieldGroupDetail`, `SharedFieldSummary` have no missing DTO field names vs their React panels.
- **Verified unfiled gaps filed:**
  - `#9407`: Developer Sites edit parity (`Site.java:59-63,66-71,90` vs `SiteDetailPanel.tsx:82-85,344,478-485` & `types.ts:2094`).
  - `#9408`: Developer Extensions UI parity (`Extension.java:69-98` vs `ExtensionDetailPanel.tsx:341,655-663`).
  - `#9409`: Developer Display Formats `properties` editor & `invalidFolderFieldNames` warning (`DisplayFormat.java:58,230-250` vs `DisplayFormatDetailPanel.tsx:1198-1203`).
  - `#9410`: Developer Display Format Columns `groupingType` & `*Type` indicators (`DisplayFormatColumn.java:39-48,91` vs `DisplayFormatDetailPanel.tsx:1684-1704`).

### `#4530` — Content Explorer & WebUI Hygiene
- **Verified clean on `origin/main` (`d395527a3e`):**
  - Native dialogs (`window.alert`/`confirm`/`prompt`): **0** in non-test `WebUI/src/main/ts/`.
  - `console.log(`: **0** in non-test `WebUI/src/main/ts/`.
  - Raw JSX `<table>` outside `CatalogTable.tsx`: **0**.
  - `TODO`/`FIXME`/`HACK`/`XXX`: **0** real hits (only `XXXXX-XXXXX` recovery-code masks).
  - Untested active TS modules (out of **1,029** non-message/non-style/non-`index`/`types` files, excl. `canvasSenderBridge.ts` in open `#9374`): **0** functional gaps (only `app/main.tsx`, `contentExplorer/styles.ts`, `login/i18n.ts`).

---

## 4. Candidate Deduplication Table

Cross-checked via `gh issue list --state all --search` against open AND closed issues plus open PRs:

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Config catalog `allowedValues`/`allowEmpty`/`minValue`/`maxValue` controls | `#9029` | **Filed** | `#9397` (`allowedValues` search: NONE) |
| Read-only CMS Jetty Artemis/MQ/rewrite/JAAS configs | `#9029` | **Filed** | `#9398` (`broker.xml` hits only runtime bugs `#8319`/`#8309`/`#666`) |
| Read-only DTS realm/Tomcat-users + `system/config/` routing/operational | `#9029` | **Filed** | `#9399` (`dts-realm` hit only `#8220` credential removal) |
| Admin per-user `accountPolicy` & `mfaEnforcementCohort` | `#8977` | **Filed** | `#9400` (`accountPolicy` search: NONE) |
| Admin SSO account links inspect & force-unlink | `#8977` | **Filed** | `#9401` (no existing admin link-management issue) |
| Admin trusted MFA devices inspect & revoke | `#8977` | **Filed** | `#9402` (`#9320` is self-service only) |
| `AssemblyHost` `TranslationsPanel` parity | `#8960` | **Filed** | `#9403` (prior hits only `EditorHost`) |
| `AssemblyHost` Review Drawer & per-field/bulk Revert | `#8960` | **Filed** | `#9404` (prior hits `#7524`/`#8300` only `EditorHost`) |
| Wire remaining 4 `canvasProtocol.ts` messages | `#8960` | **Filed** | `#9405` (`#9322` covered select/hover only) |
| `PageStyleOverridesPanel` selection/hover sync | `#8960` | **Filed** | `#9406` (no prior bidirectional sync issue) |
| Developer Sites HTML injection, jQuery overrides, protocol/default doc | `#1690` | **Filed** | `#9407` (`#5033` was PublishingShell only) |
| Developer Extensions `resourceLocations`/`suppliedResources`/`requiredApplications`/`restoreRequestParamsOnError` | `#1690` | **Filed** | `#9408` (prior `#7912` closed; UI absent on `origin/main`) |
| Developer Display Formats `properties` & `invalidFolderFieldNames` | `#1690` | **Filed** | `#9409` (`invalidFolderFieldNames` search: NONE) |
| Developer Display Format Columns `groupingType` & `*Type` | `#1690` | **Filed** | `#9410` (`groupingType` search: NONE) |
| Developer Controls `deprecated` & `deprecatedReplacement` badge | `#1690` | **Deferred** | Hit 14-issue refill cap; queue for next refill |
| `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |
| `@Disabled` test batches (`system`, `sitemanage`, `cactus`, `workflow`, small) | `#4530` | Excluded (open/PR) | `#9279`–`#9283`, `#9324`–`#9329`, `#9371`–`#9373`, `#9396` |
| `canvasSenderBridge.ts` unit tests + raw `<table>` audit | `#4530` | Excluded (open) | `#9374` |
| Config catalog browse filter pills | `#9029` | Excluded (open PR) | `#9358` / PR `#9391` |
| Developer Views write parity | `#1690` | Excluded (open PR) | `#9360` / PR `#9393` |
| Open `#8977` auth slices | `#8977` | Excluded (open/PR) | `#9275`, `#9276`, `#9317`–`#9319`, `#9361`–`#9366`, `#9376` |
| Open `#8960` editor slices | `#8960` | Excluded (open/blocked) | `#9369`, `#9370`, `#8971`, `#8975` |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **Developer Controls `deprecated` & `deprecatedReplacement` visibility:** `ControlDef.java:30,95-104` / `ControlAdaptor.java:231-232` populated but not rendered in `ControlDetailPanel.tsx:430-460` (deferred solely to stay within the 14-issue cap).
- **WebUI `modules/perc-jetty/src/main/jetty/defaults/etc/perc-webdefault.xml`** (474 lines) and **DTS `tomcat11/conf/web.xml`** (4,678 lines) — summarize only if operators need default-servlet visibility.
- **`#8977` remaining protocol options from prior refills:** WebAuthn ceremony policy (`CEREMONY_TIMEOUT_MS`, `residentKey`, `authenticatorAttachment`, `userVerification`), bounded SSO clock-skew/algorithm settings, OIDC PAR/JAR, SCIM `/Me` (RFC 7644 §3.11) / group membership pagination.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Wave 1 Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
