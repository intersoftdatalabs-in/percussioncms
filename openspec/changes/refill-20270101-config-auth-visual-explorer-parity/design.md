# Design — `refill-20270101-config-auth-visual-explorer-parity`

Each filed issue (`#9905`–`#9922`) is scoped as an independent, mergeable FAT vertical slice reusing existing repository patterns, services, and UI components.

## Architectural Reuse by Epic

### Epic `#9029` — Configuration Catalog (`#9905`–`#9908`)
- **Concurrency (`#9905`)**: Reuse the single-key `concurrencyToken` / `expectedCurrentValue` / HTTP `409` pattern from `#9794` inside `ConfigurationCatalogAdaptor`'s per-file write lock before mutating or auditing.
- **Writable domain promotion (`#9906`)**: Follow `#9836` (`log4j2.xml`) and `#9837` (SSRF lists) patterns; remove duplicate read-only discovery entries in `ReadOnlyConfigDomains.java` when promoting `audit-log.properties` and `startupProcessManager.properties`.
- **CSV import & snapshot formats (`#9907`)**: Mirror `ConfigurationCatalogPropertiesParser` with an RFC 4180 CSV parser feeding the exact same dry-run/apply pipeline, enforcing Admin RBAC before parsing. Reuse existing backend snapshot export formats (`json`, `csv`, `properties`) in the UI download picker.
- **Facet filtering (`#9908`)**: Extend `IConfigurationCatalogAdaptor.listEntries`, `facets()`, `GET /export`, `CatalogFilterBar.tsx`, and `configurationCatalogUrl.ts` so list, export, and deep-linked URLs stay in parity.

### Epic `#8977` — Enterprise Authentication (`#9909`–`#9912`)
- **Self-service sessions (`#9909`)**: Reuse the session revocation sequence from `AuthReadinessAdaptor.revokeAllAdminUserSsoSessions` (`#9657`), preserving lock-order separation and `#9751` pending-login cancellation failure propagation.
- **SCIM token rotate/edit (`#9910`)**: Add mutators to `ScimConfigStore.Token` (distinct from legacy single-slot `#9239`), gated by `requireAdmin()` + `requireStepUpIfEnrolled()` (HTTP `428`) and `ScimAuditErrorCodes`.
- **Provider-scoped session kill switch (`#9911`)**: Add `*ByProvider` methods across `IPSSsoStateStore`, `PSSsoStateStoreDao`, and `PSInMemorySsoStateStore`; bump `SESSION_VERSION` for affected users and terminate local SSO sessions after DB locks commit.
- **Unlink step-up (`#9912`)**: Inject `IPSMfaService` into `SsoAccountLinkAdaptor`, enforce `requireStepUpIfEnrolled` in `unlinkMyLink`, map `PSStepUpRequiredException` to HTTP `428`, and reuse `InlineStepUpPrompt` (with passkey availability check matching `#9777`).

### Epic `#8960` — Visual Editor / Design (`#9913`–`#9916`)
- **Word paste cleanup (`#9913`)**: Extract/reuse the pure Word-HTML cleaner from `WebUI/src/main/ts/editor/tiptap/tiptapWordPaste.ts` combined with `sanitizeRichHtml` / `stripUnsafeAttributes` in `richTextCommands.ts`.
- **Alignment / indent / code (`#9914`)**: Mirror `TipTapToolbar.tsx` behavior using pure DOM commands in `richTextCommands.ts` with allow-listed `text-align` values, roving tabindex, `aria-pressed`, and 21-locale TMX parity.
- **Undo/redo stack (`#9915`)**: Mirror `WebUI/src/main/ts/assembly/pageOverrideHistory.ts` with a bounded per-field HTML snapshot stack reset on field switch/save/reload.
- **Unassigned pages (`#9916`)**: Add a thin typed client over existing `GET /services/pagemanagement/page/unassignedPagesBySite/{sitename}` (`PSPageRestService.java:280-292`) and reuse `ChangePageTemplateDialog` inside `WebUI/src/main/ts/design/`.

### Epic `#4530` — Content Explorer (`#9917`–`#9920`)
- **SearchPanel filters (`#9917`)**: Extend `PSSearchCriteria` / `PSSearchService` beyond hardcoded `"="` to support `createdFrom`/`createdTo` and `modifiedFrom`/`modifiedTo`, keeping saved-search round-trip parity.
- **Upload dialog (`#9918`)**: Upgrade `uploadAssetFile` with `onProgress` and `AbortSignal`; share `UploadAssetsDialog` between the new toolbar Upload button and existing OS drag-and-drop.
- **Restore to alternate location (`#9919`)**: Add target-folder restore overloads in `IPSRecycleService` / `PSRecycleService` / `PSPathService` with destination existence, ACL, and name-collision validation; extend `RestoreConfirmDialog.tsx`.
- **UI preferences sync (`#9920`)**: Reuse existing `/rest/preferences` (`PreferenceResource.java:45-100`) with `localStorage` as fast initial cache and offline fallback.

### Epic `#1690` — Developer Module (`#9921`–`#9922`)
- **Sites canonical parity (`#9921`)**: Wire already-persisted `canonicalDist` and `canonicalReplace` (`SitesAdaptor.java:1526-1534`) into `SiteDetailPanel.tsx` alongside `isCanonical` (`#9851`).
- **Slots layout/styles parity (`#9922`)**: Reuse `WebUI/src/main/ts/design/slotLayoutStyles.ts` helpers in a new `Layout & Styles` tab inside `SlotDetailPanel.tsx` against existing `SlotsResource` GET/PUT parity.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
