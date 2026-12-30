# Analysis & Audit Trail — `refill-20261227-config-auth-canvas-tests`

**Date:** 2026-12-27
**Baseline `origin/main`:** `bdb3a4a0ac` (`fix(sitemanage): discover audit, logger, objectstore, auth and remaining config.xml sections read-only (#9270) (#9306)`)
**Open PRs at audit time (NOT duplicated):**
- PR `#9313` (`fix/issue-9273-oidc-discovery-refresh` — issue `#9273`)
- PR `#9311` (`fix/issue-9285-scim-previous-token-audit` — issue `#9285`)
**Actionable backlog before refill:** 8
**Issues filed:** 16 (`#9314`–`#9329`)

---

## 1. Reconciliation of Prior Refill Draft (`refill-20261227-config-auth-visual-debt`)

Since baseline `2fcb886e8e`, the following issues from `refill-20261227-config-auth-visual-debt` (`#9268`–`#9283`) and earlier drafts have merged on `origin/main` (`bdb3a4a0ac`):

| Issue | Summary | Status on `origin/main` (`bdb3a4a0ac`) |
|---|---|---|
| `#9268` | Config category filters, CORS pair, retention bound, ISO placeholders | **Merged** (PR `#9299`, `58eb3736f7`) |
| `#9269` | Audit history `action` filter & redacted CSV/JSON export | **Merged** (PR `#9302`) |
| `#9270` | Read-only audit-log, rxlogger, objectstore, authtypes & remaining `config.xml` | **Merged** (PR `#9306`, `bdb3a4a0ac`) |
| `#9271` | Read-only DTS security, catalina, logging & Tomcat 11 configs | **Open** (branch `fix/issue-9271-dts-readonly-config-discovery`) |
| `#9272` | SAML 2.0 `<EncryptedAssertion>` & optional SP encryption keypair | **Merged** (PR `#9303`, `d4da53e976`) |
| `#9273` | OIDC Discovery auto-import / refresh endpoint & UI | **Open PR** (`#9313`) |
| `#9274` | OIDC `userInfoEndpoint` fallback | **Open** |
| `#9275` | SCIM 2.0 `attributes`/`excludedAttributes` projection | **Open** |
| `#9276` | AuthReadiness SAML cert expiry & OIDC config health checks | **Open** |
| `#9277` | Mount 4 remaining `Editor*Panel` components in `AssemblyHost.tsx` | **Merged** (PR `#9295`) |
| `#9278` | Direct Vitest coverage for unreferenced routes/bootstrap/authClient/home + `InlineStepUpPrompt` | **Merged** (PR `#9289`) |
| `#9279`–`#9283` | `@Disabled` Batches (`system` 1–2, `sitemanage` D–E, `cactus` 1) | **Open** |
| `#9249` | `@Disabled` `tlsutils`/`servletutils`/`TableFactory` (18) | **Merged** (PR `#9307`, `2b598b1d0c`) |
| `#9246` | Page template XML export + schedule-warning TMX key + doc | **Merged** (PR `#9292`, `2dd980c0df`) |
| `#9245` | Region column-span resize (`hspan_1`–`hspan_12`) | **Merged** (PR `#9291`) |
| `#9243` | MFA Vitest coverage | **Merged** (PR `#9296`) |
| `#9242` | SCIM 2.0 Bulk & sorting | **Merged** (PR `#9298`) |
| `#9225` | Externalize `MfaChallengePage` placeholder literals | **Merged** (PR `#9293`) |
| `#9266` | `perc-i18n` parity pins (`SCHEDULE_REFRESH_FAILED`) | **Merged** (PR `#9286`) |

---

## 2. Per-Epic Findings vs `origin/main` (`bdb3a4a0ac`)

### `#9029` — Centralized Admin & Developer Configuration Management UI
- **Shipped:** `ConfigurationCatalog.java` has **152** static definitions across 12 categories (0 unmapped keys in `system/config/server.properties` [117/117] and `Default/server.properties` [100/100]). `ReadOnlyConfigDomains.java` discovers **19** read-only files + 4 `config.xml` sections. `ConfigurationCatalogSection.tsx` matches all 20 categories and 21 source files; `admin-config-catalog.spec.js` has 36 Playwright tests; `product-docs/8.2/admin/configuration-catalog.md` (719 lines) is in sync.
- **Remaining Gaps:**
  - Unmapped high-value files: `system/config/Default/rxrepository.properties` (`PWD` secret), `system/config/startupProcessManager.properties`, and `config.xml` `<BrowserUISettings>` (`lines 78-81`).
  - Secret-heuristic drift: `ConfigurationCatalog.SECRET_KEY_MARKER` (`lines 56-58`) omits `pwd|credential|token|authorization|login[-_]?pw`, which `ReadOnlyConfigDomains.SECRET_KEY_NAME` (`lines 150-152`) matches → **Filed as `#9314`**.
  - DTS/Tomcat 11 configs → already open `#9271`. Cognitive complexity → already open `#9309`.

### `#8977` — Enterprise Authentication (SSO OIDC/SAML 2.0, Passkeys/WebAuthn, MFA, SCIM 2.0)
- **Shipped:** SAML SHA-256+ allowlist, IdP cert rollover, SP encryption/decryption (`#9272`), SLO, SP metadata download; OIDC PKCE `S256` + `nonce`, back-channel logout, JWKS diagnostics; Passkeys conditional UI (`autocomplete="username webauthn"`), `signCount` regression check, `aaguid`/`backupEligible`/`backupState` storage; MFA TOTP + recovery codes + step-up + lockout; `authentication-mfa.md` current through `#9272`.
- **Remaining Gaps:**
  - SCIM pathless `PATCH`, `emails` add-merge, `members[value eq "..."]` remove, and value-path filters (`ScimProvisioningAdaptor.java:359-374,498-518,575-584`, `ScimFilter.java:338-399`) + `authentication-mfa.md:725` typo (`"prefers"` → `"matches"`) → **Filed as `#9315`**.
  - Hardcoded `unionRoles(...)` (`SsoOidcLoginService.java:1025-1035`, `SsoSamlLoginService.java:1210-1218`) + OIDC JIT skipping `displayName` (`:1049-1059`) → **Filed as `#9316`**.
  - Hardcoded `NAMEID_UNSPECIFIED`, missing `ForceAuthn`/`RequestedAuthnContext`, single SP `KeyDescriptor` (`SsoSamlLoginService.java:110,244-261,685-710`) → **Filed as `#9317`**.
  - Missing OIDC `prompt`/`acr_values`/`max_age` and `acr`/`amr` checks (`SsoOidcLoginService.java:596-626,837-900`) → **Filed as `#9318`**.
  - Hardcoded `attestation="none"` (`PSPasskeyService.java:535`), no AAGUID policy, limited metadata UX (`PasskeysSection.tsx:179`) → **Filed as `#9319`**.
  - No optional MFA trusted/remembered device → **Filed as `#9320`**.

### `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
- **Shipped:** `specs/998` 23/24 (`T024` human QA `#8971`). All 7 `Editor*Panel` components now mounted in `AssemblyHost.tsx` (`#9295`). Viewport switcher, undo/redo (`#9259`), region resize (`#9291`), XML export (`#9292`) merged.
- **Remaining Gaps:**
  - `AssemblyHost.tsx:4846` passes `showAssignees={false}` and lacks 5 workflow dialogs mounted in `EditorHost.tsx:10168-10250` → **Filed as `#9321`**.
  - `canvasProtocol.ts:140-144` defines `canvas/select` and `canvas/hover`, subscribed by `AssemblyHost.tsx:4489-4501` and `PageTemplateLayoutEditor.tsx:465-475`, with **0 production emitters** → **Filed as `#9322`**.
  - `PageRegionOverridesPanel.tsx:72,243-264` has button-only widget reorder (no drag-and-drop reorder inside unlocked regions) → **Filed as `#9323`**.

### `#1690` — Developer Module (Spec 997)
- `specs/997-developer-workbench-parity/contracts/gap-matrix.md`: **0 Missing rows**, all 29 `DeveloperShell.tsx:66-96` sections paneled. `specs/997/tasks.md`: only `T009` (human QA) and `T011` (closeout) open. `#9304` already open for remaining-gap audit + first uncovered slice. No additional issue filed.

### `#4530`, `specs/*/tasks.md`, `#000-unified-ui-plan`, WebUI Hygiene
- **`WebUI/src/main/ts` hygiene:** `placeholder="..."`: **0**, `aria-label="..."`: **0**, `TODO`/`FIXME`: **0**, `console.log(`: **0**, `window.alert`/`confirm`/`prompt`: **0**, raw `<table>` (excl. `CatalogTable.tsx`): **4** (`ConfigurationCatalogSection.tsx:1963`, `EditorHost.tsx:9731`, `ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`).
- **`specs/*/tasks.md`:** 20/24 complete; 4 have **8** human/QA/release-manager tasks (`989`: T056a/T056c; `992`: T084/T087/T090; `997`: T009/T011; `998`: T024).
- **`#000-unified-ui-plan`:** 1 unchecked item (`unified-ui-plan.md:122`, Wave 1 Home manual smoke sign-off).

---

## 3. Verified TMX Key Tallies (`origin/main` @ `bdb3a4a0ac`)

21 ship-matrix target locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`):

| File | Total `<tu>` | Missing `<tuv>` Cells | Other Non-EN | Status |
|---|---:|---:|---|---|
| `CmsUi.tmx` | 6,233 | **16,133** | `fr-ca: 5` | Per-locale missing: `lou` -1, `de` -632, `it/nb/nl/pl/pt/sv/tr` -750, `es` -784, `fr` -798, `ru` -811, `ar/he/ja-jp/uk/zh-cn` -812, `zh-tw` -816, `hi` -845, `te` -857, `bn` -859 (open `#8486`/`#8487`) |
| `DeveloperUi.tmx` | 3,296 | **0** | `fr-ca: 27` | 100% complete |
| `SystemResources.tmx` | 645 | **0** | `fr-ca: 7` | 100% complete |
| `ResourceBundle.tmx` | 0 | **0** | — | Empty `<body>` stub |

---

## 4. Verified Active `@Disabled` / `@Ignore` Debt (`origin/main` @ `bdb3a4a0ac`)

Total: **197** active `@Disabled` (**0** `@Ignore`) across **159 files** (string literal false positive at `PSPublishMessagesTmxParityTest.java:88` excluded).

| Module / Directory | Active `@Disabled` | Files | Status |
|---|---:|---:|---|
| `system/src/test` (Batch 1–2) | 35 | 33 | Open `#9279`, `#9280` |
| `system/src/test` (Batch 3) | 22 | 19 | **Filed as `#9324`** |
| `system/src/test` (Batch 4) | 18 | 16 | **Filed as `#9325`** |
| `projects/sitemanage` (Batch D–E + Activity/etc.) | 27 | 25 | Open `#9281`, `#9282` + 14 deferred |
| `projects/sitemanage` (Batch F) | 14 | 14 | **Filed as `#9326`** |
| `projects/sitemanage` (Batch G) | 10 | 9 | **Filed as `#9327`** |
| `modules/CMLight-Main-cactus-tests` | 47 | 28 | Open `#9283` (13/5); 34/23 deferred |
| `modules/extensions-workflow` | 11 | 4 | **Filed as `#9328`** |
| 9 small modules | 11 | 9 | **Filed as `#9329`** |

---

## 5. Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Read-only `rxrepository.properties`, `startupProcessManager.properties`, `BrowserUISettings` + secret parity | `#9029` | **Filed** | `#9314` |
| SCIM 2.0 Entra/Okta PATCH & value-path filters | `#8977` | **Filed** | `#9315` |
| Authoritative SSO role sync + OIDC JIT `displayName` | `#8977` | **Filed** | `#9316` |
| SAML `NameIDPolicy`, `ForceAuthn`, `RequestedAuthnContext` & SP key rollover | `#8977` | **Filed** | `#9317` |
| OIDC `prompt`/`acr_values`/`max_age` & `acr`/`amr` checks | `#8977` | **Filed** | `#9318` |
| WebAuthn attestation/AAGUID policy + metadata UX | `#8977` | **Filed** | `#9319` |
| MFA trusted/remembered device | `#8977` | **Filed** | `#9320` |
| `AssemblyHost` 5 workflow dialogs parity | `#8960` | **Filed** | `#9321` |
| Preview-iframe `postMessage` bridge (`canvas/select`, `canvas/hover`) | `#8960` | **Filed** | `#9322` |
| `PageRegionOverridesPanel` drag-and-drop widget reorder | `#8960` | **Filed** | `#9323` |
| `@Disabled` `system/src/test` Batch 3 (22/19) | `#4530` | **Filed** | `#9324` |
| `@Disabled` `system/src/test` Batch 4 (18/16) | `#4530` | **Filed** | `#9325` |
| `@Disabled` `projects/sitemanage` Batch F (14/14) | `#4530` | **Filed** | `#9326` |
| `@Disabled` `projects/sitemanage` Batch G (10/9) | `#4530` | **Filed** | `#9327` |
| `@Disabled` `modules/extensions-workflow` (11/4) | `#4530` | **Filed** | `#9328` |
| `@Disabled` 9 remaining small modules (11/9) | `#4530` | **Filed** | `#9329` |
| DTS read-only discovery | `#9029` | Excluded (open) | `#9271` |
| OIDC discovery refresh | `#8977` | Excluded (open PR) | `#9273` / PR `#9313` |
| SCIM previous-token revoke audit | `#8977` | Excluded (open PR) | `#9285` / PR `#9311` |
| OIDC UserInfo, SCIM projection, AuthReadiness, admin factors, OIDC claim mapping | `#8977` | Excluded (open) | `#9274`–`#9276`, `#9240`, `#9241` |
| Developer module remaining-gap audit | `#1690` | Excluded (open) | `#9304` |
| `hspan` edges, complexity residuals, `zh-tw` regression | `#8960`/`#9029`/`#4530` | Excluded (open) | `#9290`, `#9308`–`#9310`, `#9312` |
| `perc.ui.explorer@*` TMX backfills | `#4530` | Excluded (open) | `#8486`, `#8487` |

---

## 6. Intentionally Deferred Items (for Future Refills)
- `modules/CMLight-Main-cactus-tests` remaining **34** `@Disabled` / **23** files (beyond `#9283`).
- `projects/sitemanage` Activity/Analytics/Asset/Category/Dashboard/Integrations/Monitor/Package/Queue/Role remaining **14** `@Disabled` / **13** files (verify overlap with `#9281` before filing).
- `system/config/config.xml` `<PSXJavaPluginConfig>` (legacy Java 1.5 applet, lines 82–86).
- Clustered/shared persistence for `SamlAssertionReplayCache` and `pendingLogins` (multi-node HA SSO without sticky sessions).
- OIDC `private_key_jwt` asymmetric client authentication.
- All 8 human-gated spec tasks (`specs/989`, `992`, `997`, `998`) and Wave 1 Home manual smoke (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
