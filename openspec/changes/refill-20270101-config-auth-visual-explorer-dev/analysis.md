# Analysis & Audit Trail — `refill-20270101-config-auth-visual-explorer-dev`

**Date:** 2027-01-01
**Baseline `origin/main`:** `ea48bb477b` (`feat(design): per-region theme CSS editor and cache lifecycle (#9801) (#9817)`)
**Local worktree `HEAD`:** `f3b070f89c` (behind `origin/main`; all code/file audits ran directly against `origin/main` via `git show` / `git grep` / `git ls-tree`)
**Open issues before refill:** 55 total (actionable product backlog: 8)
**Issues filed:** **16** (`#9836`–`#9851`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

**Open PRs at audit time (NOT duplicated):**
- `#9835` (`fix/issue-9809-recycle-nonempty-folder`)
- `#9834` (`fix/issue-9824-explorer-favorites-star`)
- `#9833` (`fix/issue-9793-takedown-fr-it-pt-nl-sense`)
- `#9832` (`fix/issue-9795-config-url-deeplink`)
- `#9831` (`fix/issue-9804-explorer-quick-preview-drawer`)
- `#9830` (`fix/issue-9815-toolkit-rxconfig-server-path`)
- `#9828` (`fix/issue-9802-create-template-from-page`)
- `#9825` (`fix/issue-9798-sso-idp-db-persistence`)
- `#9807` (`docs/refill-20270101-config-auth-visual-dev` — prior unmerged draft for `#9794`–`#9806`)
- `#9750` (`chore/webui-bump-eslint-minimatch`)
- `#9749` (`chore/webui-typescript-7.1.2`)
- `#9715` (`docs/refill-20261231-config-auth-visual-explorer` — prior unmerged draft)
- `#9699` (`dependabot/npm_and_yarn/WebUI/npm_and_yarn-412d7f340e`)
- `#9670` (`docs/refill-20261230-config-auth-visual-explorer` — prior unmerged draft)

---

## 1. Reconciliation of Prior Refills & Stale Open Issues vs `origin/main` (`ea48bb477b`)

### Recently Merged PRs Whose Issues Remain Open (eligible to close — do NOT re-file)
| Issue | Epic | Merged PR / Commit on `origin/main` | Proof |
|---|---|---|---|
| `#9794` | `#9029` | PR `#9819` (`65c0da3177`) | `ConfigurationCatalogEntry.java:63,337` (`concurrencyToken`), `ConfigurationCatalog.java:702-704` |
| `#9780` | `#9029` | PR `#9816` (`1622b0d89d`) | `ReadOnlyConfigDomains.java:215,8789` (`discoverRemainingDeployed`), `configuration-catalog.md:1195` |
| `#9800` | `#8977` | PR `#9813` (`7dd06afd7b`) | SCIM `clearDeactivatedUser` step-up enforcement merged |
| `#9657` | `#8977` | PR `#9812` (`04cb89d6df`) | `AuthReadinessResource.java:654-719`, `authentication-mfa.md:1822` |
| `#9706` | `#8977` | PR `#9775` | `PSSsoAccountLinkDao.java:47`, `PSAuthReadinessService.java:81` |
| `#9785` | `#8977` | PR `#9808` (`9b0ee7dc03`) | Qualified SSO account-link injection to delegating bean |
| `#9801` | `#8960` | PR `#9817` (`ea48bb477b`) | `PageTemplateRegionCssPanel.tsx`, `PageTemplateLayoutEditor.tsx:566-584` |
| `#9803` | `#8960` | PR `#9811` | `PageTemplateMetadataPanel.tsx:152,557-572` |
| `#9805` | `#4530` | PR `#9810` | Bulk move/recycle parity for folders |
| `#9806` | `#1690` | PR `#9814` (`f8bc488cc4`) | `jexlExtension` read-only parity in `ExtensionDetailPanel` |

### Prior OpenSpec Refill Drafts
- **`refill-20261228-config-auth-visual-dev`** (`#9397`–`#9410`): All 4 `#1690` items (`#9407`–`#9410`) are closed & merged on `origin/main`.
- **`refill-20261229-config-auth-visual-polish`** (`#9558`–`#9573`): Merged via PR `#9574` (`#9029`, `#8977`, `#8960`).
- **`refill-20270101-config-auth-visual-dev`** (open PR `#9807`, `#9794`–`#9806`): **5** already merged (`#9794`, `#9800`, `#9801`, `#9803`, `#9806`), **4** have open PRs (`#9795`→`#9832`, `#9798`→`#9825`, `#9802`→`#9828`, `#9804`→`#9831`), **1** merged (`#9805`→`#9810`), and **3** remain open without PRs (`#9796`, `#9797`, `#9799`). Its 4 "Intentionally Deferred" items were already filed as `#9821`–`#9824` (with `#9824` already in open PR `#9834`).

---

## 2. Per-Epic Findings (`## Planned children` & Remaining Gaps)

- **Epic `#9029`:** No `## Planned children` checklist; `## Agent progress` table has stale `pr_opened` rows for `#9794`/`#9780` (both merged). Open un-PR'd issues: `#9796`, `#9797`, `#9821`. Verified counts: `ReadOnlyConfigDomains.java` is 10,085 lines (all `readOnly=true`); `ConfigurationCatalog.java` has 166 static writable keys; `ConfigurationCatalogSection.tsx` is 2,608 lines; `admin-config-catalog.spec.js` has 15 layout-guarded `test.skip(...)` calls (lines `2906`–`6613`).
- **Epic `#8977`:** No `## Planned children` checklist; `## Agent progress` table has stale `pr_opened` rows for merged PRs (`#9813`, `#9812`, `#9775`, `#9808`, etc.). Open un-PR'd unblocked: `#9799`, `#9751`. Zero production callers of `IPSAuthSecurityDao.purgeExpiredTokens`/`purgeExpiredLoginTx`/`purgeExpiredTrustedDevices` or `IPSSsoStateStore.pruneExpired` in `system/` or `projects/sitemanage/`; zero rate-limit/429 hits in `PSSsoAuthServlet.java` or `PSSsoSamlAuthServlet.java`; zero callers of `PSWebAuthnTrustAnchorResolver` in `PSAuthReadinessService.java`.
- **Epic `#8960`:** Only unchecked child bullet is `#8971` (T022 shipped via `#9125`/`#9140`; T023 shipped via `#8965`/`#8968`/`#9125`; T024 human QA parity sign-off remains open). Zero WebUI callers for `PSAssetRestService.unusedAssets`, `clearOrphanAssetsWidgetRelationship`, `assetWidgetDropCriteria`, `PSPageRestService.migrationEmptyFlag`, `clearMigrationEmptyFlag`, and `PSWidgetRestService.packageinfo`.
- **Epic `#4530`:** All 3 `## Planned children` bullets are already struck through as shipped (`#7879`, `#7891`, `#4968`/`#6580`). Zero hits for `thumbnail|gridView|cardView|viewMode` in `WebUI/src/main/ts/contentExplorer/` and zero hits for `filterQuery|treeFilter|searchTree` in `ExplorerTree.tsx`.
- **Epic `#1690`:** No `## Planned children` checklist; 9/9 GitHub sub-issues completed. All 279 Developer-domain REST DTOs audited; 0 Developer TSX files lack a matching test file; 0 `TODO`/`FIXME`/`HACK`/`console.log`/`window.(alert|confirm|prompt)` hits in `WebUI/src/main/ts/developer/`. Largest Developer TSX files (size/tech-debt reference): `PipelineDetailPanel.tsx` (9,070 lines), `ContentTypeDetailPanel.tsx` (5,773 lines), `LocaleDetailPanel.tsx` (5,297 lines), `TemplateDetailPanel.tsx` (3,756 lines).

### Verified Specs & Modernization Tracker Counts
- **`specs/*/tasks.md`:** **0** unchecked autonomous coding slices. Only **8** unchecked human-QA/UAT/release-manager gated tasks across 4 specs: `specs/997` (`T009`, `T011`), `specs/989` (`T056a`, `T056c`), `specs/992` (`T084`, `T087`, `T090`), `specs/998` (`T024` / `#8971`).
- **`docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122`:** Only **1** unchecked item (Wave 1 Home human manual-smoke sign-off).

---

## 3. Candidate Slice Dedupe Table

| Candidate Slice | Epic | Verdict | Evidence / Issue |
|---|---|---|---|
| Promote CMS `log4j2.xml` logger levels to typed writable | `#9029` | **Filed** | `#9836` (`#9122` was read-only discovery only) |
| Promote SSRF outbound lists (`allowedUrls`/`blockedUrls`) to typed writable | `#9029` | **Filed** | `#9837` (`#9237` was read-only discovery only) |
| Live in-memory vs on-disk drift detection for `server.properties` | `#9029` | **Filed** | `#9838` (cross-issue search: no match) |
| Configurable audit log retention, rotation & health stats + Clear filters | `#9029` | **Filed** | `#9839` (cross-issue search: NONE) |
| `WEBAUTHN_TRUST_ANCHORS` AuthReadiness health check | `#8977` | **Filed** | `#9840` (cross-issue search: NONE) |
| OIDC & SAML servlet HTTP 429 rate limiting & `Retry-After` | `#8977` | **Filed** | `#9841` (cross-issue search: no match) |
| Scheduled background housekeeping for expired Auth/MFA/SSO DB rows | `#8977` | **Filed** | `#9842` (cross-issue search: NONE) |
| Orphan / unused assets inspector & cleanup drawer | `#8960` | **Filed** | `#9843` (cross-issue search: NONE) |
| Server-authoritative asset-widget drop criteria validation | `#8960` | **Filed** | `#9844` (cross-issue search: NONE) |
| Active Assembly inline rich-text extended formatting & tables | `#8960` | **Filed** | `#9845` (distinct from `#9823` link/image attribute inspector) |
| Active Assembly inline rich-text raw HTML, variables & templates | `#8960` | **Filed** | `#9846` (`TipTapPercussionBar.tsx:1048-1357`) |
| Page migration empty-widget banner & clear action | `#8960` | **Filed** | `#9847` (cross-issue search: NONE) |
| Folder Security Panel `USER`/`ROLE` selector & directory picker | `#4530` | **Filed** | `#9848` (`FolderSecurityPanel.tsx:745-760`) |
| Explorer URL deep-linking & browser history sync | `#4530` | **Filed** | `#9849` (cross-issue search: NONE) |
| `BulkPublishDialog` (lock preflight, eligible list, per-item report) | `#4530` | **Filed** | `#9850` (cross-issue search: NONE) |
| Developer Sites `isCanonical` write support & UI parity | `#1690` | **Filed** | `#9851` (cross-issue search: NONE; `canonicalDist`/`canonicalReplace` already in Publishing UI) |
| Config pre-save masked diff confirmation / Theme CRUD / Inline attribute inspector / Explorer Favorites | various | **Excluded (open)** | Already filed as `#9821`, `#9822`, `#9823`, `#9824` (PR `#9834`) |
| Live-IdP interop, native-speaker TMX review, SSO E2E umbrella | `#8977` | **Excluded (blocked)** | `#9300`, `#9039`, `#8985` |
| Spec 998 T024 parity sign-off, public REST G4/G5, SOAP region CSS | `#8960` | **Excluded (blocked/open)** | `#8971`, `#8975`, `#9651`, `#9827` |
| Explorer manual usability study, Batch-A TMX, Batch-3 system tests | `#4530` | **Excluded (blocked/open)** | `#6093`, `#8486`, `#9451` |

---

## 4. Intentionally Deferred Items (Candidates for Next Refill)

1. **`#8960` — Widget Package Info / Version Diagnostics in Design Properties Drawer:** `PSWidgetRestService.java:127` (`POST /widget/packageinfo`, 0 WebUI callers) → `WidgetPropertiesDrawer.tsx` & `WidgetPalette.tsx`.
2. **`#4530` — Multi-Select Purge Parity for Recycled Folders:** `multiSelectPurge.ts:47-55` skips all folders while single-item purge (`actionDispatch.ts:2978-2984`) and `multiSelectRestore.ts:47-51` support folders (verify alongside `#9809`/PR `#9835`).
3. **`#4530` — Detail List Grid / Thumbnail View Mode:** `DetailList.tsx` tabular-only today (0 hits for `thumbnail|gridView|cardView|viewMode`).
4. **`#4530` — Tree Quick-Filter Input in `ExplorerTree`:** 0 hits for `filterQuery|treeFilter|searchTree` in `ExplorerTree.tsx`.
5. **`#1690` — `pageBasedSite` Edit Parity in `SiteDetailPanel.tsx:716-719`:** Backend (`SitesAdaptor.java:1375-1377`) already supports writing it; confirm product intent on post-create toggle.
6. **`#8977` — Passkey Sign-Count Regression Dedicated Audit Event:** `PSPasskeyService.java:356-358` throws without dedicated cloned-authenticator audit event (`PSMfaService.java:589-592`).
7. **`#9029` — Tech debt `ConfigurationCatalogSection.tsx` hook extraction:** Regrew to 2,608 lines; defer until PR `#9832` (`#9795`) merges to avoid conflicts.
8. **Human-gated items:** 8 unchecked `specs/*/tasks.md` QA/UAT/GA items and 1 Wave 1 Home smoke item (`unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
