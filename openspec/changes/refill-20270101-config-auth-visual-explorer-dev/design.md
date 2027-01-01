# Design — `refill-20270101-config-auth-visual-explorer-dev`

Every slice below is structured as a self-contained FAT vertical slice (backend + UI + unit/Playwright tests + `product-docs/8.2/`).

## 1. Epic `#9029` — Configuration Management UI (`#9836`–`#9839`)
- **`#9836` (`log4j2.xml` typed writable):** Extends `ReadOnlyConfigDomains.java:254,807-845` and `ConfigurationCatalogAdaptor.java:2508-2556` to allow bounded enum updates (`OFF|FATAL|ERROR|WARN|INFO|DEBUG|TRACE|ALL`) on CMS `log4j2.xml` root/named logger levels via `PSSecureXMLUtils` + `withFileWriteLocks`, inheriting backup, audit, rollback, `canEdit`, and `concurrencyToken` (`409` from `#9794`/`#9819`).
- **`#9837` (SSRF lists typed writable):** Promotes `allowedUrls.properties` and `blockedUrls.properties` (`ReadOnlyConfigDomains.java:257-258`) to validated writable list entries using `ListChipEditor.tsx`, rejecting control chars/malformed entries, with full backup/audit/rollback/concurrency closure.
- **`#9838` (`server.properties` live vs disk drift):** Compares in-memory `PSServer.getProperty(key)` (`ConfigurationCatalogAdaptor.java:3037-3049`) against parsed on-disk `server.properties`, exposing `inMemoryDrift` and secret-masked `onDiskValue` on `ConfigurationCatalogEntry` plus `driftedOnly` filter and UI badge/comparison.
- **`#9839` (Audit log retention, rotation & health stats):** Replaces silent tail-dropping at `MAX_AUDIT_ENTRIES = 2000` (`ConfigurationCatalogAuditStore.java:54-100`) with configurable count/age retention, bounded archive rotation, `GET /configcatalog/audit/stats` (or page metadata), and `CatalogAuditPanel.tsx` health banner + **Clear filters** button.

## 2. Epic `#8977` — Enterprise Authentication (`#9840`–`#9842`)
- **`#9840` (`WEBAUTHN_TRUST_ANCHORS` readiness):** Wires `PSWebAuthnTrustAnchorResolver` (`:106-121,252,306`) into `PSAuthReadinessService.java:1050-1155` to validate attestation policy, AAGUID lists, `direct` mode anchor presence, keystore readability/expiry, and FIDO MDS HTTPS/root-cert expiry (secret-free) and surfaces it in `AuthReadinessPanel.tsx`.
- **`#9841` (OIDC/SAML servlet HTTP 429 rate limiting):** Reuses `IPSAuthRateLimiter` in `PSSsoAuthServlet.java:128-132` and `PSSsoSamlAuthServlet.java:103-106` with `auth.sso.rateLimit.*` config keys in `server.properties` + `ConfigurationCatalog.java`, returning `429` + `Retry-After` without session/state creation.
- **`#9842` (Scheduled DB housekeeping):** Adds a configurable scheduler (mirroring `SsoIdpConfigAdaptor.java:311`) invoking `IPSAuthSecurityDao.purgeExpiredTokens`, `purgeExpiredLoginTx`, `purgeExpiredTrustedDevices`, and `IPSSsoStateStore.pruneExpired` with per-table error isolation, sanitized summary logs, and graceful shutdown.

## 3. Epic `#8960` — Visual Item / Page / Template Editor (`#9843`–`#9847`)
- **`#9843` (Orphan / unused assets inspector):** Hardens error reporting on `PSAssetRestService.java:253` (`clearOrphanAssetsWidgetRelationship`) and wires it with `:669` (`unusedAssets/{pageId}`) into an inspector drawer in `PageRegionOverridesPanel.tsx` / `AssemblyHost.tsx`.
- **`#9844` (Server-authoritative asset-widget drop criteria):** Replaces client-side heuristic token matching in `pageLayoutOverrides.ts:1239` with `/asset/assetWidgetDropCriteria/{id}/{isPage}` (`PSAssetRestService.java:317`), failing closed with accessible feedback.
- **`#9845` (Inline rich-text extended formatting & tables):** Adds sanitized table insert/row/col/delete, `<hr>`, `<s>`, `<sub>`, `<sup>` commands in `richTextCommands.ts:394-1622` and controls in `RichTextToolbar.tsx` preserving `sanitizeRichDom` and WAI-APG roving tabindex.
- **`#9846` (Inline rich-text raw HTML, variables & templates):** Reuses `TipTapPercussionBar.tsx:1048-1357` helpers to bring sanitized raw HTML source modal, Percussion variable insertion, and inline template/variant link picking to Active Assembly `RichTextToolbar.tsx` / `AssemblyHost.tsx`.
- **`#9847` (Migration empty-widget banner & clear):** Wires `PSPageRestService.java:314` (`migrationEmptyFlag`) and `:295` (`clearMigrationEmptyFlag`) to a non-blocking, dirty-state-preserving warning banner in `AssemblyHost.tsx`.

## 4. Epic `#4530` — Content Explorer (`#9848`–`#9850`)
- **`#9848` (`FolderSecurityPanel` `USER`/`ROLE` picker):** Replaces hardcoded `type: "USER"` and hidden-label `<input>` (`FolderSecurityPanel.tsx:745-760`) with an accessible `USER`/`ROLE` selector and directory autocomplete backed by `RolesResource` (`rolesApi.ts:176`) and `UsersResource` (`/users/list/{pattern}`, `/users/directory/list/{pattern}`).
- **`#9849` (URL deep-linking & history sync):** Replaces mount-only `params.get("path")` (`ExplorerRoute.tsx:43-46`) with bidirectional React Router `useSearchParams` sync for `?path=`, `?view=`, `?search=`, `?panel=`, cleanly distinguishing `push` vs `replace`.
- **`#9850` (`BulkPublishDialog`):** Upgrades `actionDispatch.ts:1515-1553` (`publishMultiSelection`) from bare `dispatchConfirm` to a `BulkPublishDialog.tsx` mirroring `BulkStageDialog.tsx` / `BulkTakedownDialog.tsx` (eligible/locked preflight, execution, per-item report).

## 5. Epic `#1690` — Developer Module (`#9851`)
- **`#9851` (`isCanonical` write support & UI parity):** Adds transient `canonicalSpecified` marker to `Site.java:58,229-235`, persists `target.setCanonical(...)` in `SitesAdaptor.java:1354-1378` when specified, and adds an editable control in `SiteDetailPanel.tsx` matching `SitesPanel.tsx:33`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
