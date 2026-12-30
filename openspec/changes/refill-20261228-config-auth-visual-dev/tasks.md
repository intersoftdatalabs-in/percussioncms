# Tasks — `refill-20261228-config-auth-visual-dev`

All 14 tasks map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Configuration Catalog: Schema-Driven Editor Controls & Constraint Metadata (`allowedValues`, `allowEmpty`, `minValue`, `maxValue`)** (Parent: `#9029`, Issue: `#9397`)
  - Expose optional constraint metadata on `ConfigurationCatalogEntry` from `ConfigurationCatalog.java` (`ENUM_RULES`, `EXACT_ENUM_RULES`, 46 numeric bounds).
  - Render `<select>` for enums and bounded numeric inputs + hints in `ConfigurationCatalogSection.tsx:1894-1929` + TMX + JUnit/Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **Read-Only Discovery for CMS Jetty Runtime, Artemis MQ, Rewrite & JAAS Configs** (Parent: `#9029`, Issue: `#9398`)
  - Extend `ReadOnlyConfigDomains.java` for `etc/artemis/broker.xml`, `etc/perc-mq.xml`, `etc/jetty-rewrite.xml`, `etc/login.conf`, and `start.d/perc-logging.ini`.
  - Update `SOURCE_FILES`, XXE-safe parsing, secret masking, `405` on mutations, JUnit/Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Read-Only Discovery for DTS Realm / Tomcat Users & Remaining `system/config/` Routing/Operational Files** (Parent: `#9029`, Issue: `#9399`)
  - Extend `ReadOnlyConfigDomains.java` for DTS `dts-realm.properties`, `dts-realm.xml`, `tomcat-users.xml` (strict credential masking) plus `system/config/` `addThumbnailURL.properties`, `RequestHandlers.xml`, `requestHandlers/*.xml`, `mimemap.properties`, `Deployer/sys_PackageConfiguration.xml`, `Deployment/sys_DependencyMap.xml`, `sys_library_loader.xml`, `csmaps.xml`, `rw_processes.xml`, `sys_processes.xml`.
  - Update `SOURCE_FILES`, tests, Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 4. **Admin Per-User Account Security Policy & MFA Enforcement Cohort Management** (Parent: `#8977`, Issue: `#9400`)
  - Add Admin-only `GET`/`PUT /auth/admin/users/{userName}/policy` in `AuthReadinessResource` / `AuthReadinessAdaptor` / `PSAccountSecurityService` (with step-up auth, audit log, lockout guardrails) and UI in `AuthReadinessPanel.tsx` + TMX + tests + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 5. **Admin Management of SSO Account Links (Inspect & Force-Unlink)** (Parent: `#8977`, Issue: `#9401`)
  - Add Admin-only `GET /auth/admin/users/{userName}/sso-links` and `DELETE /auth/admin/users/{userName}/sso-links/{providerId}?subject=...` with step-up auth and audit log + UI in `AuthReadinessPanel.tsx` + TMX + tests + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **Admin Inspection & Revocation of User Trusted MFA Devices (`#9320` Follow-On)** (Parent: `#8977`, Issue: `#9402`)
  - Include metadata-only trusted-device summaries in `AdminUserFactorsResponse` and add `DELETE /auth/admin/users/{userName}/trusted-devices/{deviceId}` + bulk `DELETE` + UI in `AuthReadinessPanel.tsx` + TMX + tests + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 7. **Visual Editor (`AssemblyHost`): Mount `TranslationsPanel` Parity** (Parent: `#8960`, Issue: `#9403`)
  - Mount reusable `TranslationsPanel` in `AssemblyHost.tsx` routing `onOpenVariant` / single-created `onCreated` through `switchOpenItem` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 8. **Visual Editor (`AssemblyHost`): Unsaved-Changes Review Drawer & Per-Field / Bulk Revert** (Parent: `#8960`, Issue: `#9404`)
  - Reuse `reviewDrawerEntries` / `revertedEditorDraft` in `AssemblyHost.tsx` for Content-mode inline edits with overlay DOM restore, autosave update, focus/escape helpers + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 9. **Visual Canvas: Wire Remaining `canvasProtocol.ts` Messages (`inline-commit` / `inline-ack` / `drop-target` / `drop`)** (Parent: `#8960`, Issue: `#9405`)
  - Wire strict origin/source-checked `canvas/inline-commit` ↔ `host/inline-ack`, `canvas/drop-target`, and `canvas/drop` through `canvasSenderBridge.ts` and `AssemblyHost.tsx` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 10. **Visual Editor (`PageStyleOverridesPanel`): Bidirectional Region/Widget Selection & Hover Sync** (Parent: `#8960`, Issue: `#9406`)
  - Wire `selectedTarget`, `hoveredTarget`, and `onCanvasMessage` on `<PageTemplateStylePreviewPanel>` inside `PageStyleOverridesPanel.tsx:178-190` matching `PageTemplateLayoutEditor.tsx:1178-1204` + Vitest/Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 11. **Developer Sites: Edit Parity for HTML Injection, jQuery Overrides, Protocol & Default Document** (Parent: `#1690`, Issue: `#9407`)
  - Add missing fields to `api/developer/types.ts` and lock-gated editable controls in `SiteDetailPanel.tsx` + TMX + Vitest/Playwright + `product-docs/8.2/`.
- [ ] 12. **Developer Extensions: UI Parity for `resourceLocations`, `suppliedResources`, `requiredApplications` & `restoreRequestParamsOnError`** (Parent: `#1690`, Issue: `#9408`)
  - Add checkbox for `restoreRequestParamsOnError` and editable list sections in `ExtensionDetailPanel.tsx` matching `supportedInterfaces` + TMX + Vitest/Playwright + `product-docs/8.2/`.
- [ ] 13. **Developer Display Formats: `properties` Key/Value Editor & `invalidFolderFieldNames` Warning** (Parent: `#1690`, Issue: `#9409`)
  - Surface `invalidFolderFieldNames` when `validForFolder` is true and add lock-gated key/value `properties` editor in `DisplayFormatDetailPanel.tsx` + `displayFormatSavePayload.ts` (+ backend write persistence check) + TMX + tests + `product-docs/8.2/`.
- [ ] 14. **Developer Display Format Columns: `groupingType` & Column Data-Type Indicators** (Parent: `#1690`, Issue: `#9410`)
  - Add `groupingType` to TS `DisplayFormatColumn`, surface read-only `*Type` indicators, and support `groupingType` edit/round-trip in `DisplayFormatDetailPanel.tsx` + TMX + Vitest/Playwright + `product-docs/8.2/`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
