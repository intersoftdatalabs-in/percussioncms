# Design — `refill-20261229-config-auth-visual-parity`

## Architecture & Slice Boundaries

Each filed slice (`#9480`–`#9489`) is structured as an independent FAT vertical slice spanning the narrowest responsible backend/UI/test/product-docs layers.

### 1. Configuration Catalog (`#9029`)
- **`#9480` (DTS & CMS `secure` webapp read-only discovery):**
  - Extends `projects/sitemanage/src/main/java/com/percussion/apibridge/ReadOnlyConfigDomains.java` with deterministic, collision-free key identities across DTS `comments`, `feeds`, `forms`, `membership`, `metadata`, `polls` and CMS `secure` webapp `conf/perc/`.
  - Enforces secret masking (including `ENC(...)` values) for `recaptcha.secret`, `email.password`, `cacheMgr.password`, and `ldap.manager.password`.
  - Uses portable `java.nio.file.Path` I/O and returns `405` on writes.
- **`#9481` (Reset to default + `\0` list validation):**
  - Fixes `ConfigurationCatalog.java:851` to reuse `rejectLineBreaks()` so `\0` is rejected in `list` values.
  - Adds `POST /configcatalog/{key}/reset` on `ConfigurationCatalogResource.java` + adaptor method; takes a backup snapshot before writing, rejects `readOnly` keys (`405`), handles `defaultValue == null` safely, emits `action=RESET`, and flags `pendingRestart` when `restartRequired=true`.
  - Adds `config-reset-button` and `RESET` audit filter option in `ConfigurationCatalogSection.tsx:2223-2252`.
- **`#9482` (Server-driven facets & server-side browse filters):**
  - Adds `GET /configcatalog/facets` and optional `modifiedOnly`, `pendingRestart`, `readOnly`, `visibility` query params on `GET /configcatalog` (`ConfigurationCatalogResource.java:84-109`).
  - Replaces hardcoded `CATEGORIES` (lines 63–86) and `SOURCE_FILES` (lines 161–227) in `ConfigurationCatalogSection.tsx` with server-returned facets.
- **`#9483` (Schema-driven `list` chip/token editor):**
  - Replaces raw single-line `<input type="text">` fallback for the 9 `dataType === "list"` keys at `ConfigurationCatalogSection.tsx:2155-2213` with an accessible chip/token editor (add/remove, trim, blank/duplicate guard, comma-separated serialization).
  - Leaves the raw `config-history-table` `<table>` at line 2273 untouched (already in open PR `#9476` / `#9374`).

### 2. Enterprise Authentication (`#8977`)
- **`#9484` (AuthReadiness SAML SP cert & metadata refresh health):**
  - Extends `PSSsoProviderReadinessInput.java:35-65`, `AuthReadinessAdaptor.java`, and `PSAuthReadinessService.java:170-260` to report primary/secondary SP signing & encryption cert expiry plus `metadataLastRefreshError` / stale `metadataLastRefreshedAt`.
  - Surfaces findings in `AuthReadinessPanel.tsx` with zero private-key exposure.
- **`#9485` (SAML manual binding & primary SP signing keypair clear):**
  - Adds write-only `clearSigningKeypair` to `SsoIdpConfig.java:207,239,257` + `SsoIdpConfigAdaptor.java` + `WebUI/src/main/ts/api/sso/types.ts`.
  - Adds `ssoServiceBinding` / `sloServiceBinding` `<select>` controls (`redirect` / `post`) and primary signing keypair clear action in `SsoIdpSection.tsx:550-554,1753-1756`.
- **`#9486` (SCIM 2.0 `If-None-Match` & mutation projection):**
  - Evaluates `If-None-Match` (including multi-tag lists and `*`) → `304 Not Modified` with `ETag` on `GET /Users/{id}` (`ScimUsersResource.java:156-176`) and `GET /Groups/{id}` (`ScimGroupsResource.java:151`).
  - Wires `attributes` / `excludedAttributes` query params on `POST`/`PUT`/`PATCH` (`ScimUsersResource.java:196,232,261`; `ScimGroupsResource.java:189,226,255`), computing `ETag` on the full resource before projecting (matching `#9275`).

### 3. Visual Item / Page / Template Editor (`#8960`)
- **`#9487` (`canvasSenderBridge.ts` `host->canvas` envelopes):**
  - Extends `canvasSenderBridge.ts:845` to handle validated `host/select`, `host/hover`, and `host/viewport` alongside `host/inline-ack`, mirroring selection/hover attributes onto annotated DOM nodes and viewport state onto `document.documentElement`, with `null` and `dispose()` cleanup.
  - Coordinate merge sequence with open PR `#9476` / `#9374` (which adds `canvasSenderBridge.test.ts`).
- **`#9488` (Unlocked-region widget properties & `cssClass` inspector):**
  - Adds pure unlocked-region widget metadata helpers in `assembly/pageLayoutOverrides.ts:607`, reuses the `design/WidgetPropertiesDrawer` pattern inside `assembly/PageRegionOverridesPanel.tsx`, and routes changes through `pageOverrideHistory` undo/redo and `PUT /pages/{id}/layout-style-overrides` in `AssemblyHost.tsx`.
- **`#9489` (Template Layout Editor widget duplicate & copy/paste):**
  - Adds pure `duplicateWidget` and clipboard paste helpers in `design/pageTemplateLayoutModel.ts:43,88,856,2097` (unique IDs, preserving definition/properties/CSS), toolbar/context controls in `LayoutCanvas.tsx` and `PageTemplateLayoutEditor.tsx`, and input-guarded `Ctrl/Cmd+D`, `Ctrl/Cmd+C`, `Ctrl/Cmd+V` shortcuts pushing onto `LayoutHistory`.

## Sequencing & Conflict Notes
- `#9487` touches `canvasSenderBridge.test.ts` (added by open PR `#9476` / `#9374`) — rebase after `#9476` lands.
- `#9480`, `#9481`, `#9482`, `#9483` all touch `ConfigurationCatalogSection.tsx` and `product-docs/8.2/admin/configuration-catalog.md` — sequence cleanly or rebase per file.
- `#9484` is independent of open `#9433` (SCIM bearer token expiry) and `#9449` (failed `metadataUrl` save reconciliation), though all live in the auth readiness / SSO area.
- `#9489` operates in `WebUI/src/main/ts/design/` and does not conflict with open PR `#9469` / `#9370` (`assembly/` page-level widget duplicate/cross-region move).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
