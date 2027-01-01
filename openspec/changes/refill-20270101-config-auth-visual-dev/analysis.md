# Analysis & Audit Trail — `refill-20270101-config-auth-visual-dev`

**Date:** 2027-01-01 UTC (2026-12-31 local)
**Baseline `origin/main`:** `f3b070f89c` (`test(system): restore PSHibernateInterceptorTest hermetically on H2 harness (#9760) (#9790)`)
**Local worktree `HEAD`:** `c3f3a2c6e7` (behind `origin/main` by 16 commits; all audits ran directly against `origin/main` via `git show` / `git grep` / `git ls-tree`)
**Actionable product backlog before refill:** 11
**Issues filed:** **13** (`#9794`–`#9806`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

**Open PRs at audit time (NOT duplicated):**
- PR `#9750` (`chore/webui-bump-eslint-minimatch`)
- PR `#9749` (`chore/webui-typescript-7.1.2`)
- PR `#9715` (`docs/refill-20261231-config-auth-visual-explorer` — unmerged prior refill draft for `#9702`–`#9714`)
- PR `#9699` (`dependabot/npm_and_yarn/WebUI/npm_and_yarn-412d7f340e`)
- PR `#9670` (`docs/refill-20261230-config-auth-visual-explorer` — unmerged prior refill draft for `#9653`–`#9669`)

---

## 1. Reconciliation of Prior Refills vs `origin/main` (`f3b070f89c`)

- **Unmerged PR `#9715` (`refill-20261231-config-auth-visual-explorer`, `#9702`–`#9714`, 13 items):**
  - **Merged / closed on `origin/main` (4+):** `#9702` (PR `#9721`), `#9703` (PR `#9740`), `#9712`, `#9713`; code commits also landed on `origin/main` for `#9705` (`1d4fd83a33`), `#9706` (`7aa5e85e5f`), `#9707` (`c3f3a2c6e7`), `#9708` (`c8204f1984`) (issues still open pending final close/verification).
  - **Still open / in progress (NOT duplicated):** `#9704`, `#9705`, `#9706`, `#9707`, `#9708`, `#9709`, `#9710`, `#9711`, `#9714`.
- **Unmerged PR `#9670` (`refill-20261230-config-auth-visual-explorer`, `#9653`–`#9669`, 17 items):**
  - **Merged / closed on `origin/main`:** `#9653`, `#9654`, `#9655`, `#9656`, `#9660`, `#9661`, `#9662`, `#9663`, `#9666`, `#9667`, `#9668`, `#9669` (`f653104b27`).
  - **Still open / in progress (NOT duplicated):** `#9657`, `#9658`, `#9659`, `#9664`, `#9665`.
- **`refill-20261229-config-auth-visual-polish` (`#9558`–`#9573`):**
  - **Merged / closed (12):** `#9558`–`#9563`, `#9564` (`b47a3c12a4` — issue still open), `#9565` (present on `origin/main` at `PSPasskeyService.java:346,387-402` `verifyUserHandleCrossCheck`), `#9566`, `#9567`, `#9570`–`#9573`.
  - **Still open (NOT duplicated):** `#9568`, `#9569`.
- **Other notable commits on `origin/main`:** `#9759` (`d33d17d4fc`), `#9760` (`f3b070f89c`), `#9777` (`2158738b33`), `#9761` (`1f1b77b205`), `#9753` (`4454c36359`), `#9748` (`54457782f8`), `#9767` (`ba0ddd19aa`), `#9766` (`f674487bf1`), `#9764` (`c5ac194f5e`), `#9755` (`9c2e2d1db8`), `#9768` (`57aa129e17`), `#9671` (`bb385cf7e9`), `#9774` (`283f791a89`).

---

## 2. Epic Checklists, `specs/*/tasks.md` & `#000-unified-ui-plan`

- **Parent epic checklists:** `#8960` already has all 10 completed child bullets (`#8961`–`#8970`) checked and struck through; only `#8971` (T024 human QA gate) remains open. `#9029`, `#8977`, `#4530`, `#1690` have no `## Planned children` checklist. No epic body edits were needed.
- **`specs/*/tasks.md` (24 files total):** **0 / 8** unchecked items are coding vertical slices; all 8 remain human-QA / UAT / reviewer / release-manager gated (20 specs have 0 unchecked items):
  - `specs/989-react-cui-widget-builder/tasks.md:147,149` (`T056a` `#6083`, `T056c` `#6087`)
  - `specs/992-react-content-explorer/tasks.md:267,270,274` (`T084` `#6093`, `T087` `#6148`, `T090` `#6149`)
  - `specs/997-developer-workbench-parity/tasks.md:26,31` (`T009` `#8831`, `T011`)
  - `specs/998-visual-page-template-editor/tasks.md:42` (`T024` `#8971`)
- **`docs/ai-generated/tasks/#000-unified-ui-plan/`:** `ui-layer-inventory.md` has 0 unchecked items; `unified-ui-plan.md:122` has 1 unchecked item (manual smoke sign-off artifact — human QA).

---

## 3. Verified Repository Metrics (`origin/main` @ `f3b070f89c`)

**TMX Counts (`modules/perc-i18n/src/main/resources/i18n/`):**

| File | Total `<tu>` | Locales in `<body>` | Empty `<seg>` | `fr-ca` present / missing | Other 22 locales missing |
|---|---:|---:|---:|---|---|
| `CmsUi.tmx` | 6,550 | 23 | **0** | 5 / 6,545 | 12 locales at **0** missing (`ar`, `bn`, `en-us`, `he`, `hi`, `ja-jp`, `lou`, `ru`, `te`, `uk`, `zh-cn`, `zh-tw`). 10 Batch-A locales missing: `fr`:535, `es`:530, `de`/`it`/`nb`/`nl`/`pl`/`pt`/`sv`/`tr`:523 (`#8486`). |
| `DeveloperUi.tmx` | 3,334 | 23 | **0** | 27 / 3,307 | All 22 others at **0** missing. |
| `SystemResources.tmx` | 645 | 23 | **0** | 7 / 638 | All 22 others at **0** missing. |
| `ResourceBundle.tmx` | 0 | 0 | **0** | — | Header-only empty TMX. |

**WebUI Production Hygiene (`WebUI/src/main/ts/`, excluding `src/test`):**
- `window.alert(` / `window.confirm(` / `window.prompt(`: **0**
- `console.log(`: **0**
- `TODO` / `FIXME`: **0**
- Hardcoded `aria-label="..."`: **0**
- Hardcoded `placeholder="..."`: **12** (all in `WebUI/src/main/ts/admin/sso/SsoIdpSection.tsx:2450-3066`, technical/example values)
- Raw `<table>` JSX tags: **5** (4 labelled; **1 missing** `aria-label`/`aria-labelledby` at `WebUI/src/main/ts/admin/configuration/ConfigurationCatalogSection.tsx:2191`, `config-pending-restart-cluster-table` — folded into `#9795`!)

**Active `@Disabled` / `@Ignore` Debt (`*.java` on `origin/main`):**
**22** total (`@Disabled`=22, `@Ignore`=0 — down from 57):
- `system/src`: **20** (11 external-only live-Rhythmyx tests in `system/src/test/java/`; 9 archived tests in `system/src/test/legacy-batch3-9324/` covered by `#9451`/`#9636`)
- `modules/CMLight-Main-cactus-tests`: **2** (`PSPageServiceTest.java:471,536`)
- Note: `@Disabled` matches in `modules/extensions-workflow/` (`PSContentTypesContextLoadFromHibernateTest.java:41`, `PSTransitionsContextLoadFromHibernateTest.java:40`) are **Javadoc comments only**, not active annotations.

---

## 4. Per-Epic Findings & Candidate Deduplication Table

| Candidate | Epic | Verdict | Issue / Evidence |
|---|---|---|---|
| Optimistic concurrency (`409 Conflict`) on `PUT /configcatalog/{key}` | `#9029` | **Filed** | `#9794` (`ConfigurationValueUpdate.java:37`, `ConfigurationCatalogAdaptor.java:1418-1489`, `ConfigurationCatalogResource.java:896-941`, `ConfigurationCatalogSection.tsx:1117-1152`) |
| URL deep-linking + per-key audit shortcut + `config-pending-restart-cluster-table` a11y | `#9029` | **Filed** | `#9795` (`ConfigurationCatalogSection.tsx:2191`, `CatalogDetailPanel.tsx:304-343`, `product-docs/8.2/admin/configuration-catalog.md:12-13`) |
| Backup snapshot compare (`fromBackupId` vs `toBackupId`) & redacted export | `#9029` | **Filed** | `#9796` (`ConfigurationCatalogFileStore.java:60`, `ConfigurationCatalogResource.java:950-1058`, `CatalogDetailPanel.tsx:364-423`) |
| Last-modified/last-rotated entry metadata & explicit clear-secret workflow | `#9029` | **Filed** | `#9797` (`ConfigurationCatalogEntry.java:253-284`, `ConfigurationCatalogAdaptor.java:1450-1455`) |
| HA DB-backed SSO IdP configs (`idp-configs.json`) + AuthReadiness HA storage checks (`CHECK_SSO_IDP_CONFIG_STORAGE` + `CHECK_SSO_SCIM_STORAGE`) | `#8977` | **Filed** | `#9798` (`SsoIdpConfigAdaptor.java:94,133-134,4331-4336`, `PSAuthReadinessService.java:75-81,245-246`, `ScimStateStoreResolver.java:30`) |
| Zero-downtime SP signing & encryption keypair promotion (SAML + OIDC `private_key_jwt`) | `#8977` | **Filed** | `#9799` (`SsoIdpConfig.java:204-291`, `SsoIdpConfigAdaptor.java:3101`, `SsoIdpSection.tsx:469-570,784-816`) |
| SCIM `clearDeactivatedUser` step-up (`428`) + UI `reactivate` retry | `#8977` | **Filed** | `#9800` (`ScimAdminAdaptor.java:285`, `ScimAdminResource.java:200-226`, `ScimProvisioningSection.tsx:108,298-325`) |
| Per-region theme CSS editor & cache lifecycle | `#8960` | **Filed** | `#9801` (`PSThemeRestService.java:126-209`, `PageTemplateLayoutEditor.tsx:2048,2082`) |
| Create template from existing page (`createFromPage`) + `htmlHeader` clear-order fix | `#8960` | **Filed** | `#9802` (`PSSiteTemplateService.java:587-648`; bug at `:620,628-629`) |
| Template metadata `description` round-trip fix & `Metadata ↔ Edit layout` navigation | `#8960` | **Filed** | `#9803` (`PSHtmlMetadataUtils.java:71-80`, `PageTemplateMetadataPanel.tsx:152,164-187,433-640`) |
| Content Explorer embedded quick-preview drawer (desktop/mobile + asset view) | `#4530` | **Filed** | `#9804` (`previewItem.ts:288-353`, `mobilePreview.ts:122-160`, `snippetPreview.ts:75-115`, `ContentExplorerShell.tsx:1749`) |
| Content Explorer multi-select bulk move & recycle parity for folders | `#4530` | **Filed** | `#9805` (`multiFolderCopy.ts:50-71` vs `multiFolderMove.ts:51-72` & `multiFolderRecycle.ts:51-72`) |
| Developer Extensions `jexlExtension` read-only parity & dead write-field cleanup | `#1690` | **Filed** | `#9806` (`ExtensionsPanel.tsx:52`, `ExtensionDetailPanel.tsx:502,703,877,1392`, `extensionsApi.ts:92`, `ExtensionAdaptor.java:123`, `PSExtensionDef.java:384-391`) |
| SCIM dual-token overlap rotation | `#8977` | **Excluded (closed)** | Already shipped via `#9239` |
| WebAuthn assertion `userHandle` cross-check | `#8977` | **Excluded (shipped)** | Present on `origin/main` at `PSPasskeyService.java:346,387-402` (`verifyUserHandleCrossCheck`) |
| `extensions-workflow` `@Disabled` Hibernate-loader tests | `#4530` | **Excluded (not active)** | Javadoc comments only (`PSContentTypesContextLoadFromHibernateTest.java:41`, `PSTransitionsContextLoadFromHibernateTest.java:40`) |
| Remaining config discovery (`#9761`, `#9780`), pending-restart cluster UI (`#9704`) | `#9029` | **Excluded (open)** | `#9704`, `#9761`, `#9780` |
| SSO bundle export/import, SCIM token table a11y, active sessions, HA SLO, `private_key_jwt` rollover | `#8977` | **Excluded (open)** | `#9568`, `#9569`, `#9657`, `#9658`, `#9659` |
| Template region CSS rename, SOAP save, Compare preset/viewport/diff, `hspan` controls, `pagesByTemplate`, rich-text block format | `#8960` | **Excluded (open)** | `#9584`, `#9625`/`#9651`, `#9664`, `#9665`, `#9709`–`#9711` |
| Explorer Batch-A TMX, Batch-3 system tests, Explorer keyboard shortcuts | `#4530` | **Excluded (open)** | `#8486`, `#9451`/`#9636`, `#9714` |

---

## 5. Intentionally Deferred Items (for Future Refills)
- **Configuration Catalog pre-save confirmation dialog & masked diff** for high-impact single-key edits (`restartRequired=true`, secret rotation, paired constraints) + inline **Revert draft** button (`ConfigurationCatalogSection.tsx:1117-1152`, `CatalogDetailPanel.tsx:216-343`).
- **Theme Management CRUD panel** (`GET /theme/css/{name}`, `GET /theme/create/{new}/{existing}`, `DELETE /theme/delete/{theme}`) & **custom rich-text styles** (`GET /theme/customstyles`) (`PSThemeRestService.java:81-125,211-215`).
- **Active Assembly inline rich-text attribute inspector** (`RichTextToolbar.tsx:68-80`, `richTextCommands.ts:918-920,948-1001`) for link `target`/`title` and image `alt`/`title`/`width`/`height` editing.
- **Content Explorer Favorites / Pinned Pages & Folders** — wiring existing `Page.bookmarkedUsers` (`Page.java:90-113`) / `User.bookmarkedPages` (`User.java:66-67,169-177`) + optional durable folder pins.
- **`fr-ca` TMX translation backfill** (6,545 `CmsUi` + 3,307 `DeveloperUi` + 638 `SystemResources` missing) — only if `fr-ca` becomes a target ship locale.
- **12 technical-example `placeholder="..."` strings** in `SsoIdpSection.tsx:2450-3066`.
- **2 legacy-cactus `@Disabled` tests** (`PSPageServiceTest.java:471,536`) and **11 external-only live-Rhythmyx `@Disabled` tests** in `system/src/test/java/`.
- **All 8 human-gated spec tasks** (`specs/989`, `992`, `997`, `998`) and **Home manual smoke** (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
