# Analysis & Audit Trail — `refill-20261227-config-auth-visual-search`

**Date:** 2026-12-27  
**Baseline `origin/main`:** `077e90cbe7` (`fix(sitemanage): SCIM PATCH and value-path filter interop for Entra/Okta (#9315) (#9348)`)  
**Local worktree `HEAD`:** `4071819ec1` (behind `origin/main`; all verification ran directly against `origin/main` via `git show` / `git ls-tree` / `git grep` / `git log`)  
**Open PRs at audit time (NOT duplicated):**
- PR `#9356` (`fix/issue-9318-oidc-prompt-acr-maxage` — issue `#9318`)
- PR `#9355` (`fix/issue-9283-restore-disabled-tests-batch1` — issue `#9283`)
- PR `#9354` (`fix/issue-9317-saml-nameid-forceauthn-rollover` — issue `#9317`)
- PR `#9353` (`fix/issue-9281-adjudicate-disabled-tests-batch-d` — issue `#9281`)
- PR `#9352` (`fix/issue-9316-sso-role-sync` — issue `#9316`)
- PR `#9351` (`fix/issue-9280-adjudicate-tests-batch2` — issue `#9280`)
- PR `#9350` (`fix/issue-9279-restore-disabled-tests-batch1` — issue `#9279`)
- PR `#9349` (`fix/issue-9290-hspan-effective-width-edges` — issue `#9290`)
- PR `#9346` (`fix/issue-9331-sso-qa-cleanup-isvisible-races` — issue `#9331`)
- PR `#9330` (`docs/refill-20261227-config-auth-canvas-tests` — prior refill draft filing `#9314`–`#9329`)
- PR `#9313` (`fix/issue-9273-oidc-discovery-refresh` — issue `#9273`)

**Actionable backlog before refill:** 4  
**Issues filed:** 18 (`#9357`–`#9374`)

---

## 1. Reconciliation of Prior Refill Drafts (`refill-20261227-config-auth-visual-debt` & Open PR `#9330`)

All 13 committed refill directories (`refill-20261218` through `refill-20261227-config-auth-visual-debt`) live on `origin/main`, and open PR `#9330` (`refill-20261227-config-auth-canvas-tests`) records `#9314`–`#9329`. Progress since `bdb3a4a0ac`:

| Issue | Summary | Status on `origin/main` (`077e90cbe7`) |
|---|---|---|
| `#9271` | Read-only DTS security, catalina, logging & Tomcat 11 configs | **Merged** (PR `#9335`, `ad0a8b3b74`) |
| `#9273` | OIDC Discovery auto-import / refresh endpoint & UI | **Open PR** (`#9313`) |
| `#9274`–`#9276` | OIDC UserInfo fallback, SCIM projection, AuthReadiness cert/OIDC | **Open** |
| `#9279`–`#9281`, `#9283` | `@Disabled` Batches (`system` 1–2, `sitemanage` D, `cactus` 1) | **Open PRs** (`#9350`, `#9351`, `#9353`, `#9355`) |
| `#9282` | `@Disabled` `sitemanage` Batch E (12/11) | **Open** |
| `#9240` | Admin passkey & MFA factor inspector / selective revocation | **Merged** (PR `#9339`, `1f8ecf259e`) |
| `#9241` | Configurable OIDC claim mapping & dry-run preview UI | **Merged** (PR `#9345`, `5fbc8f167e`) |
| `#9285` | SCIM-3005 audit event for previous-token revocation | **Merged** (PR `#9311`, `4071819ec1`) |
| `#9297` | SCIM bulkId references in `$ref` and display positions | **Merged** (PR `#9342`, `a5ec255efc`) |
| `#9304` | Developer view parent category editor and REST write | **Merged** (PR `#9337`, `b957cd40e6`) |
| `#9308`–`#9310` | Cognitive complexity cleanups (design, configcatalog, TableFactory) | **Merged** (`#9344`, `#9347`, `#9343`) |
| `#9312` | `zh-tw` TMX page-template-export Traditional fix | **Merged** (PR `#9333`, `9c5fd72fc7`) |
| `#9314` | Read-only `rxrepository`, `startupProcessManager`, `BrowserUISettings` | **Merged** (PR `#9336`, `446c81f81b`) |
| `#9315` | SCIM PATCH and value-path filter interop for Entra/Okta | **Merged** (PR `#9348`, `077e90cbe7`) |
| `#9316`–`#9318` | Role sync, SAML NameID/ForceAuthn/rollover, OIDC prompt/acr/max_age | **Open PRs** (`#9352`, `#9354`, `#9356`) |
| `#9319`–`#9320` | WebAuthn attestation/AAGUID policy, MFA trusted/remembered device | **Open** |
| `#9321` | `AssemblyHost` workflow assignee/approve/reject/incremental dialogs | **Merged** (PR `#9338`, `f723dc353e`) |
| `#9322` | Preview-iframe canvas select/hover sender bridge | **Merged** (PR `#9340`, `ba5302f5c8`) |
| `#9323` | Accessible drag-and-drop widget reorder in `PageRegionOverridesPanel` | **Merged** (PR `#9341`, `27fd6f61db`) |
| `#9324`–`#9329` | `@Disabled` Batches (`system` 3–4, `sitemanage` F–G, `extensions-workflow`, 9 small modules) | **Open** |

---

## 2. Epic `## Planned children` Check
- `#4530`: All 3 bullets under `## Planned children` are already struck through (`~~...~~`).
- `#9029`, `#8977`, `#8960`, `#1690`: No `## Planned children` section present.
- No epic body edits required.

---

## 3. Per-Epic Findings vs `origin/main` (`077e90cbe7`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Verified shipped:** `ConfigurationCatalog.java` (1,248 lines) has **152** static writable definitions (**125** `server.properties`, **27** `config.xml`; **12** categories; **78** `restartRequired=true`, **74** live-reload; **125** `ADMIN`, **27** `DEVELOPER`; **0 unmapped active keys** in `system/config/server.properties` [117/117] and `Default/server.properties` [100/100]). `ReadOnlyConfigDomains.java` (3,807 lines) discovers **34** read-only source files + 5 `config.xml` sections. `ConfigurationCatalogSection.tsx` covers **21/21** categories and **36/36** source files, with zero hardcoded `aria-label`/`placeholder`/`title` literals.
- **Note:** `serverType="Both"` ships in `system/config/config.xml` while `PSServerConfiguration.java:1129-1131` checks only `Publishing Hub` else `System Master` — do NOT add an enum rejection for `"Both"`.
- **Remaining gaps filed:**
  - Read-only discovery for `tika-config.xml`, `featureset.xml`, `stylesheetCleanupFilter.xml`, `I18n/sys_createTranslations.properties`, `contentconnector.xml` → **`#9357`**.
  - Browse filter parity (`readOnly`/`writableOnly` + `pendingRestart` pills) → **`#9358`**.

### `#1690` — Developer Module (Spec 997)
- **Verified shipped:** `specs/997-developer-workbench-parity/contracts/gap-matrix.md` has **0 Missing** rows; all 29 `DeveloperShell.tsx` sections render dedicated panels (`PlaceholderPanel.tsx` deleted). Only `T009` and `T011` (human QA/closeout) remain unchecked in `tasks.md`.
- **Remaining gaps (exact peer class of `#9304`) filed:**
  - Searches: `SearchAdaptor.java:377-388,1033-1041,1095-1131` returns/copies `parentCategory`, `maximumResultSize`, `caseSensitive`, `userCustomizable` but `applyWritableFields` writes none of them; `SearchDef.java:47` (`useExternalSearch`) has 0 refs in `SearchDetailPanel.tsx` → **`#9359`**.
  - Views: `#9304` shipped `parentCategory`, leaving `maximumResultSize`, `caseSensitive`, `userCustomizable` read-only (`ViewAdaptor.java:1262,1266-1267,1346-1375`, `ViewDetailPanel.tsx:1099,1103`) and `useExternalSearch` (`ViewDef.java:50`) absent from UI → **`#9360`**.

### `#8977` — Enterprise Authentication (OIDC / SAML 2.0 / Passkeys / MFA / SCIM 2.0)
- **Verified non-gaps:** SAML SP-initiated SLO HTTP-POST & HTTP-Redirect bindings (`SsoSingleLogoutService.java:234-245,410`); MFA enforcement scope (`off`/`optional`/`cohort`/`required`); Passkey `backupState`/`backupEligible` UX; 16/16 inspected `SsoIdpConfig` fields rendered in `SsoIdpSection.tsx`.
- **Remaining gaps filed:**
  - OIDC `private_key_jwt` asymmetric client auth (RFC 7523) (`SsoIdpConfig.java:41-49`, `SsoOidcLoginService.java:508-550,655-705`) → **`#9361`**.
  - HA / clustered SSO state persistence (`SsoSamlLoginService.java:1684-1710`, `PSSsoSamlAuthServlet.java:90,162`, `PSSsoOidcSessionRegistry.java:60,67,88`, `PSSsoSamlSessionRegistry.java:46`) → **`#9362`**.
  - SAML IdP-initiated SSO opt-in policy (`SsoSamlLoginService.java:1099-1102`, `SsoIdpConfig.java:96-130`) → **`#9363`**.
  - SAML persisted `metadataUrl` & scheduled background refresh (`SsoIdpConfigAdaptor.java:1196-1278`) → **`#9364`**.
  - SCIM 2.0 `POST /.search` (RFC 7644 §3.4.3) & Enterprise User extension → **`#9365`**.
  - SCIM 2.0 named multi-token management with per-token scopes & expiry (`ScimAdminConfig.java:28-45`) → **`#9366`**.

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Verified shipped:** `cm1-parity-gap-matrix.md` has **35 rows: 27 `Present`, 8 `Partial`, 0 `Missing`** (all 8 `Partial` gated on `#8971`/`#8975`). All recent merges (`#9277`, `#9321`, `#9322`, `#9323`) have Playwright E2E and `active-assembly.md` updates (note: `cm1-parity-gap-matrix.md` citations lag behind `#9244`–`#9323`).
- **Remaining gaps filed:**
  - `AssemblyHost`: Stage, Unstage, Takedown & `<PublishingHistoryDialog>` (`EditorHost.tsx:8574-8617,10128`) → **`#9367`**.
  - `AssemblyHost`: Item lifecycle actions (`MoveDestinationPickerDialog`, `CopyDestinationPickerDialog`, Rename, New Copy, Promotable Copy, Recycle; `EditorHost.tsx:8628-8717,10104-10119`) → **`#9368`**.
  - `AssemblyHost`: Revision restore / `<PromoteForm>` & Force Check-In (`EditorHost.tsx:8739,8776-8785,9159,9465-9528`, `PromoteForm.tsx:36`) → **`#9369`**.
  - Cross-region widget drag-and-drop move & widget duplicate (`pageLayoutOverrides.ts:102,134`, `PageRegionOverridesPanel.tsx:491-496`, `pageTemplateLayoutModel.ts:1953`) → **`#9370`**.

### `#4530`, WebUI Hygiene & `specs/*/tasks.md`
- **WebUI hygiene (`origin/main` @ `077e90cbe7`, 1,118 prod TS files vs 1,380 test files):**
  - `window.alert`/`confirm`/`prompt`: **0**. `console.log(`: **0**. `TODO`/`FIXME`: **0**. Hardcoded `aria-label="..."`: **0**.
  - Hardcoded `placeholder="..."`: **3** (all technical OIDC claim names at `SsoIdpSection.tsx:1195,1205,1215`: `preferred_username`, `email`, `groups`).
  - Raw `<table>` JSX (excl. `CatalogTable.tsx`): **4** (`ConfigurationCatalogSection.tsx:1983`, `EditorHost.tsx:9731`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
  - **Untested substantive TS modules:** **1** (`visualCanvas/canvasSenderBridge.ts`, 527 lines). Remaining 8 unreferenced files are 3 barrels, 3 style files, and 2 message maps. `WebUI/src/main/ts/explorer/` has **0 untested modules**.
- **`specs/*/tasks.md`:** 20/24 have 0 unchecked items. Remaining **8** are human/QA/GA gates (`989`: T056a/T056c; `992`: T084/T087/T090; `997`: T009/T011; `998`: T024).
- **`#000-unified-ui-plan`:** 1 unchecked item (`unified-ui-plan.md:122`, Wave 1 Home manual smoke sign-off).

---

## 4. Verified TMX Key Tallies (`origin/main` @ `077e90cbe7`)

21 ship-matrix target locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`):

| File | Total `<tu>` | Missing `<tuv>` Slots | Other Non-EN | Status |
|---|---:|---:|---|---|
| `CmsUi.tmx` | 6,272 | **15,713** (978 `<tu>`) | `fr-ca: 5` | **100% under `perc.ui.explorer`** (`ar:812, bn:859, de:632, es:784, fr:798, he:812, hi:845, it:750, ja-jp:812, lou:1, nb:750, nl:750, pl:750, pt:750, ru:811, sv:750, te:857, tr:750, uk:812, zh-cn:812, zh-tw:816`; open `#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,297 | **0** | `fr-ca: 27` | 100% complete |
| `SystemResources.tmx` | 645 | **0** | `fr-ca: 7` | 100% complete |
| `ResourceBundle.tmx` | 0 | **0** | — | Empty `<body>` stub |

---

## 5. Verified Active `@Disabled` / `@Ignore` Debt (`origin/main` @ `077e90cbe7`)

Total: **197** active `@Disabled` (**0** `@Ignore`) across **159 files** (comments/javadocs/string literals stripped).

| Module / Directory | Active `@Disabled` | Files | Status |
|---|---:|---:|---|
| `system/src` | 77 | 70 | Open `#9279`/PR `#9350`, `#9280`/PR `#9351`, `#9324`, `#9325` |
| `projects/sitemanage` | 51 | 48 | Open `#9281`/PR `#9353`, `#9282`, `#9326`, `#9327` *(overlap note: `user/web/service/PSUserServiceRestTest.java` appears in both `#9281` and `#9327`; 0 uncovered files)* |
| `modules/CMLight-Main-cactus-tests` | 47 | 28 | `#9283`/PR `#9355` (13/5); Batch 2 **`#9371`** (12/3); Batch 3 **`#9372`** (11/11); Batch 4 **`#9373`** (11/9) — **100% covered** |
| `modules/extensions-workflow` | 11 | 4 | Open `#9328` |
| 9 small modules (`Simple` 2, `system/Tools` 2, `feeds` 1, `deployer` 1, `extensions-serverutils` 1, `extensions-sfp` 1, `perc-distribution-tree` 1, `perc-security-utils` 1, `system/webservices` 1) | 11 | 9 | Open `#9329` |

---

## 6. Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Read-only `tika-config.xml`, `featureset.xml`, `stylesheetCleanupFilter.xml`, `sys_createTranslations.properties`, `contentconnector.xml` | `#9029` | **Filed** | `#9357` |
| Config catalog `readOnly`/`writableOnly` & `pendingRestart` pills | `#9029` | **Filed** | `#9358` |
| Developer Searches write parity (5 fields) | `#1690` | **Filed** | `#9359` |
| Developer Views write parity (4 fields, `#9304` follow-on) | `#1690` | **Filed** | `#9360` |
| OIDC `private_key_jwt` (RFC 7523) | `#8977` | **Filed** | `#9361` |
| HA / clustered SSO state persistence | `#8977` | **Filed** | `#9362` |
| SAML IdP-initiated SSO opt-in policy | `#8977` | **Filed** | `#9363` |
| SAML persisted `metadataUrl` & scheduled refresh | `#8977` | **Filed** | `#9364` |
| SCIM 2.0 `POST /.search` & Enterprise User extension | `#8977` | **Filed** | `#9365` |
| SCIM 2.0 named multi-token management & scopes | `#8977` | **Filed** | `#9366` |
| `AssemblyHost` Stage/Unstage/Takedown & `<PublishingHistoryDialog>` | `#8960` | **Filed** | `#9367` |
| `AssemblyHost` Rename/Move/Copy/New Copy/Promotable Copy/Recycle | `#8960` | **Filed** | `#9368` |
| `AssemblyHost` Revision Restore / `<PromoteForm>` & Force Check-In | `#8960` | **Filed** | `#9369` |
| Cross-region widget drag-and-drop move & widget duplicate | `#8960` | **Filed** | `#9370` |
| `@Disabled` `CMLight-Main-cactus-tests` Batch 2 (Taxonomy & Process, 12/3) | `#4530` | **Filed** | `#9371` |
| `@Disabled` `CMLight-Main-cactus-tests` Batch 3 (Install/Search/Server/Data/WS, 11/11) | `#4530` | **Filed** | `#9372` |
| `@Disabled` `CMLight-Main-cactus-tests` Batch 4 (Debug/Extension/Servlets/Testing/Remote, 11/9) | `#4530` | **Filed** | `#9373` |
| `canvasSenderBridge.ts` unit tests + raw `<table>` migration/a11y audit | `#4530` | **Filed** | `#9374` |
| `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |
| `system` / `sitemanage` / `extensions-workflow` / small-module `@Disabled` | `#4530` | Excluded (open/PR) | `#9279`–`#9283`, `#9324`–`#9329` |
| OIDC discovery refresh, UserInfo, SCIM projection, AuthReadiness, role sync, SAML NameID/rollover, OIDC prompt/acr, WebAuthn attestation, MFA trusted device | `#8977` | Excluded (open/PR) | `#9273`–`#9276`, `#9316`–`#9320` |
| `hspan` edges, Spec 998 T024 & G4/G5 | `#8960` | Excluded (open/blocked) | `#9290`/PR `#9349`, `#8971`, `#8975` |
| `PSTomcatConnector.toXml()`, `tokenEndpointAuthMethod` UI save bug | `#9029`/`#8977` | Excluded (open) | `#9305`, `#9332` |

---

## 7. Intentionally Deferred Items (for Future Refills)
- `#8977`: WebAuthn ceremony policy (`CEREMONY_TIMEOUT_MS`, `residentKey`, `authenticatorAttachment`, `userVerification`) + bounded SSO clock-skew/algorithm settings (`PSPasskeyService.java:79,527,532-534`, `PSWebAuthnConfigResolver.java:32-36`, `SsoOidcLoginService.java:141`).
- `#8977`: OIDC PAR/JAR, refresh token/session lifetime policies (`SsoOidcLoginService.java:700-705`), and SCIM `/Me` (RFC 7644 §3.11) / group membership pagination.
- `#8960`: Unwired `canvasProtocol.ts:132-145` messages (`canvas/drop-target`, `canvas/drop`, `canvas/inline-commit`, `host/inline-ack`), `<TranslationsPanel>` (`EditorHost.tsx:10291`), `<ContentPickerDialog>` (`EditorHost.tsx:10268`), and refreshing `cm1-parity-gap-matrix.md` citations for `#9244`–`#9323`.
- `#8977`/`#4530`: 3 hardcoded OIDC claim-name placeholders (`SsoIdpSection.tsx:1195,1205,1215`: `preferred_username`, `email`, `groups`).
- `#9029`: `mimemap.properties` (571 lines), `addThumbnailURL.properties` (comments-only), toolkit `clientproxy.properties` / `dispatcher.properties`, and legacy `<PSXJavaPluginConfig>`.
- `#4530` cleanup note: deduplicate `user/web/service/PSUserServiceRestTest.java` between `#9281` and `#9327`.
- All 8 human-gated spec tasks (`specs/989`, `992`, `997`, `998`) and Wave 1 Home manual smoke (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
