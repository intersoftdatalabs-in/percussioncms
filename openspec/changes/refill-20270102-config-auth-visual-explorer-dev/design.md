# Design: Backlog Refill 2027-01-02 (`#9948`–`#9964`)

Every filed slice is structured as a **FAT vertical slice** touching backend (where required), WebUI React/TS, i18n (`modules/perc-i18n` 21-locale TMX lockstep when adding UI keys), unit tests (JUnit + Vitest), Playwright E2E coverage (`modules/perc-qa-automation/`), and `product-docs/8.2/` updates per `AGENTS.md`.

## Slice Architecture by Epic

### Epic `#9029` — Configuration Management UI
1. **`#9948` Read-Only Discovery & Secret Masking for 5 Remaining Live Config Files**
   - `ReadOnlyConfigDomains.java`: discover `rxworkflow.properties`, `Navigation.properties`, `dispatcher.properties`, `rxW2Ktidy.properties`, `rxW2KserverPageTags.xml` (`restartRequired=true`, Admin visibility, XXE-safe XML parse, `SMTP_PASSWORD` masked).
   - UI verifies source-file facets/masking in `CatalogFilterBar.tsx`, `CatalogEntriesTable.tsx`, `CatalogDetailPanel.tsx`.
2. **`#9949` Live-vs-On-Disk Drift Detection for CMS `log4j2.xml` Logger Levels**
   - Generalize `stampDrift(...)` (`ConfigurationCatalogAdaptor.java:3320`) beyond `SOURCE_SERVER_PROPERTIES` using an injected logger-level supplier (defaulting to `LogManager.getContext(false)`).
   - Feed `inMemoryDrift`, `onDiskValue`, and `driftedOnly=true` filter (`ConfigurationCatalogAdaptor.java:669`).
3. **`#9950` Rotated Audit Archive Inspection/Export & Audit-to-Key Navigation**
   - Add `includeRotated` query param (default `false`) to `GET /configcatalog/audit` and `/audit/export` merging `configuration-catalog-audit-rotated.jsonl` (secret-masked, filtered, newest-first, Admin-only).
   - Add archive toggle + clickable key-jump button in `CatalogAuditPanel.tsx` wired to `ConfigurationCatalogSection.tsx` and `configurationCatalogUrl.ts`.

### Epic `#8977` — Enterprise Authentication (SSO & Passkeys)
4. **`#9951` Single-Session SSO Revocation (Self-Service & Admin)**
   - Add opaque session handle lookup/revocation on `IPSSsoStateStore` (`PSInMemorySsoStateStore`, `PSSsoStateStoreDao`). Never expose raw registration IDs.
   - Add single-session `DELETE` on `AuthMfaResource` (caller-scoped, 404 on cross-user) and `AuthReadinessResource` (Admin, `requireStepUpIfEnrolled` 428 + audit event).
   - Per-row inline-confirmed Revoke in `ActiveSsoSessionsSection.tsx` and `AuthReadinessPanel.tsx`.
5. **`#9952` SAML 2.0 Extended `NameIDFormat` Support**
   - Implement canonicalization/validation for `kerberos`, `X509SubjectName`, and `WindowsDomainQualifiedName` (`SsoIdpConfig.java:113-130`); enable in `SsoIdpConfigAdaptor.NAMEID_FORMATS` and `SsoIdpSection.tsx` `NAMEID_FORMAT_OPTIONS`. Fail closed on malformed values.
6. **`#9953` SAML 2.0 `AuthnRequest` Policy Controls (`IsPassive` & `Comparison`)**
   - Add `isPassive` and `authnContextComparison` (`exact`/`minimum`/`better`/`maximum`) to `SsoIdpConfig`, validate mutual exclusion (`forceAuthn` + `isPassive` -> 400), persist/bundle round-trip, emit in `SsoSamlLoginService.java:939-943`, add UI controls in `SsoIdpSection.tsx`.
7. **`#9954` OIDC `amr` Claim Enforcement & `login_hint` / `ui_locales` Passthrough**
   - Add `requiredAmrValues` and `uiLocales` to `SsoIdpConfig` / `SsoIdpConfigAdaptor`; append validated/URL-encoded `ui_locales` and `login_hint` (from `PSSsoAuthServlet`) in `SsoOidcLoginService.java:779-790`; enforce `requiredAmrValues` fail-closed in `enforceAuthenticationPolicy` (`:1497-1544`); add UI controls in `SsoIdpSection.tsx`.

### Epic `#8960` — Visual Item / Page / Template Editor (Spec 998)
8. **`#9955` Design Manager: Web Resources Panel (`/webresources`)**
   - Harden `PSWebResourcesRestService.java` (path-traversal & role-gate tests) and add `webResourcesApi.ts`, `WebResourcesPanel.tsx`, and `web-resources` tab in `DesignShell.tsx:31-35` (browse, pre-flight validated upload, download, in-app delete confirm).
9. **`#9956` Active Assembly: Inline Rich-Text Color, Highlight, Clear Style & Named Anchors**
   - Port TipTap parity controls (`TipTapToolbar.tsx:234-237,270-272,821,834`) to iframe-realm-safe helpers in `richTextCommands.ts` and `RichTextToolbar.tsx` with strict color allowlist and validated anchor IDs.
10. **`#9957` Inline Rich-Text Custom Styles Picker (`GET /theme/customstyles`)**
    - Reuse `listRichTextCustomStyles` (`themeManagementApi.ts:373`) via a shared cached loader in both `RichTextToolbar.tsx` and `TipTapToolbar.tsx`; restrict applied classes strictly to server-configured entries.
11. **`#9958` Design Manager: Theme CSS Inline Editor & Persistence**
    - Add validated `PUT /theme/css/{name}` on `PSThemeRestService` / `PSThemeService` (traversal guard, role check, atomic write, cache invalidation) and upgrade `ThemeManagementPanel.tsx:595` from read-only viewer to editor with dirty guard, revert, and save status.

### Epic `#4530` — Content Explorer & Unified UI Plan
12. **`#9959` Home Dashboard: Server-Side Layout & Widget Settings Persistence**
    - Extend `PSDashboardService` (`GET/POST /dashboard/`) to store React widget layout (`widgetKey`, `column`, `order`, `settings`) per authenticated user without requiring legacy Shindig URLs; wire `useDashboardConfig.ts` mutations with optimistic rollback and inline error display.
13. **`#9960` Content Explorer Clipboard: Per-Item Remove, Append/Merge & Session Persistence**
    - Respect `model.ts:21-23` safety invariant (no auto-re-paste across server session restore) by using `sessionStorage` with explicit `Clear`; add pure `appendClipboardItems` (deduped) & `removeClipboardItem`, empty-state UI, mode badge, and Append vs Replace actions in `ClipboardPanel.tsx`.
14. **`#9961` Content Explorer: Favorites for Folders & Assets + Recent-Items Server Sync**
    - Add per-user preference keys via existing `PreferenceResource` / `preferencesApi` for pinned folders/assets and capped recent items (preserving `item/mycontent` page bookmarks); enable star/pin toggles in `FavoritesPanel.tsx` / `DetailList.tsx` and sync `RecentPanel.tsx` with `localStorage` cache.

### Epic `#1690` — Developer Module (Post-P0 Follow-Ons)
15. **`#9962` Developer Pipelines: Validation / Problems REST Endpoint & UI Wiring**
    - Implement pipeline design-time validation problems endpoint matching `problemsApi` / Admin `.../validation` shape; replace `PIPE_PROBLEMS_UNAVAILABLE` banner in `PipelineDetailPanel.tsx:8896-8945`.
16. **`#9963` Developer Sites: `folderRoot` Write Parity & `managedNavigation` Visibility**
    - Reuse existing backend `folderRoot` persistence/validation/conflict checks (`SitesAdaptor.java:1439-1501`); add lock-gated editable `folderRoot` input + read-only `managedNavigation` display in `SiteDetailPanel.tsx:710-840`.
17. **`#9964` Developer Relationship Types: `processChecks` Read/Write Parity**
    - Add `RelationshipTypeProcessCheck` DTO and map `PSProcessCheck` read/write in `RelationshipTypeAdaptor.copyConfig` (`:1272-1304`) with partial-PUT preservation; add read-only (system) / editable (user-defined) UI in `RelationshipTypeDetailPanel.tsx`.

## Cross-Cutting Constraints
- Follow **Cross-Platform File I/O & Paths** (`Path`, `Path.of()`, `File.separator`).
- Run `perc-i18n` parity checks when adding/changing TMX keys.
- Ship matching `product-docs/8.2/` updates with every operator/user-facing slice.
- No production code modified in this draft; host script commits the `docs/refill-*` PR.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
