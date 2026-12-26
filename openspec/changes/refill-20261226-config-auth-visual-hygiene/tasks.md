# Tasks — `refill-20261226-config-auth-visual-hygiene`

All 16 tasks map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Backfill 31 Missing `perc.ui.admin.configcatalog@*` Keys in `CmsUi.tmx` Across 21 Locales** (Parent: `#9029`, Issue: `#9234`)
  - Add `en-us` + 21 ship-matrix locales for 31 distinct missing TUs (33 constants from `#9121`, `#9189`, `#9190`).
  - Raise `PSAdminConfigCatalogMessagesTmxParityTest.java:81` `EXPECTED_TOTAL_COUNT` from `76` → `107`; externalize ISO placeholder examples at `ConfigurationCatalogSection.tsx:1314,1329`.
- [ ] 2. **Map Remaining `config.xml` Operational Sections (Logger, ServerCache, Search & Security Flags)** (Parent: `#9029`, Issue: `#9235`)
  - Register ~17 typed keys from `system/config/config.xml` (`<PSXLogger>`, `<PSXServerCacheSettings>`, `<PSXSearchConfig>`, `<AllowDetailedAuthErrorMsgs>`, `<DisableSandboxSecurity>`, `<PSXAcl><multiMembershipBehavior>`, `<CxAppletOptions selectiveViewRefresh>`).
  - Preserve unrelated XML nodes atomically; include JUnit, Vitest, Playwright, and `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Add Read-Only Discovery for CMS Jetty Datasources (`perc-ds`), HTTP/TLS & JVM/Shutdown Configs** (Parent: `#9029`, Issue: `#9236`)
  - Extend `ReadOnlyConfigDomains.java:74-75,556-566` for CMS Jetty `etc/perc-ds.{properties,xml}`, `etc/installation.properties`, `etc/perc-ssl.xml`, and `start.d/{jvm,perc,shutdown}.ini`.
  - Mask DB, keystore/truststore, keyManager, and shutdown secrets; enforce `readOnly=true` and `ADMIN`-only visibility + tests + `product-docs`.
- [ ] 4. **Add Read-Only Discovery for Outbound Security & Publishing Configs** (Parent: `#9029`, Issue: `#9237`)
  - Extend `ReadOnlyConfigDomains.java` for `allowedUrls.properties`, `blockedUrls.properties`, `proxy-config.xml`, and `delivery-servers.xml` (XXE-safe, masked passwords, `readOnly=true`, `ADMIN`-only) + tests + `product-docs`.
- [ ] 5. **Add Structured Security Audit Logging for SSO Config, Account Linking & SCIM Provisioning** (Parent: `#8977`, Issue: `#9238`)
  - Emit `PSSystemAuditLogger` events from `SsoIdpConfigAdaptor`, `SsoAccountLinkService`, `SsoOidcLoginService`/`SsoSamlLoginService`, `ScimAdminAdaptor`, and `ScimProvisioningAdaptor` (redacted metadata).
  - Add `SSO`/`SCIM` filter presets in `SecurityAuditLogViewer.tsx:433-453` + TMX + JUnit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **SCIM 2.0 Bearer Token Expiry & Zero-Downtime Dual-Token Overlap Rotation** (Parent: `#8977`, Issue: `#9239`)
  - Extend `ScimConfigStore.java:57`, `ScimAdminResource.java:96-140`, `ScimAdminAdaptor`, and `ScimProvisioningSection.tsx` with optional expiry and overlap grace window + TMX + tests + `product-docs`.
- [ ] 7. **Admin Passkey & MFA Factor Inspector with Selective Revocation** (Parent: `#8977`, Issue: `#9240`)
  - Add Admin-only user factor metadata endpoint + single-passkey revoke / TOTP reset (RBAC `403` + audit event) in `AuthReadinessResource` / `AuthReadinessAdaptor` / `AuthReadinessPanel.tsx` + TMX + tests + `product-docs`.
- [ ] 8. **Configurable OIDC Claim Mapping & Claim-to-Role Dry-Run Preview UI** (Parent: `#8977`, Issue: `#9241`)
  - Add optional `usernameClaim`/`emailClaim`/`groupsClaim` overrides to `SsoIdpConfig.java:52-88` and `SsoOidcLoginService.java:1111-1145` + dry-run preview endpoint & UI in `SsoIdpSection.tsx` + TMX + tests + `product-docs`.
- [ ] 9. **SCIM 2.0 Bulk Operations (`/scim/v2/Bulk`) & RFC 7644 Sorting (`sortBy`/`sortOrder`)** (Parent: `#8977`, Issue: `#9242`)
  - Update `ScimDiscovery.java:46-50`, add bounded `ScimBulkResource` (`bulkId`, `failOnErrors`, `413` limits), and allowlisted `sortBy`/`sortOrder` in `ScimProvisioningAdaptor.java` + JUnit + `product-docs`.
- [ ] 10. **Add Direct Vitest Coverage for MFA Pages (`MfaChallengePage`, `MfaSetupPage`, `recoveryCodeHelpers`)** (Parent: `#8977`, Issue: `#9243`)
  - Add `MfaChallengePage.test.tsx`, `MfaSetupPage.test.tsx`, and `recoveryCodeHelpers.test.ts` under `WebUI/src/test/ts/auth/`.
- [ ] 11. **Page Visual Editor: Live Preview Responsive Viewport Switcher & Layout/Style Undo/Redo** (Parent: `#8960`, Issue: `#9244`)
  - Wire `visualCanvas/viewportPresets` onto `AssemblyHost.tsx:5278-5293` live iframe and add bounded undo/redo stack + shortcuts for `pageLayoutOverrides.ts` / `PageRegionOverridesPanel.tsx` / `PageStyleOverridesPanel.tsx` + TMX + Vitest + Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 12. **Page Template Visual Canvas: Region Resize (`hspan_1`–`hspan_12` Drag Handles & Keyboard Controls)** (Parent: `#8960`, Issue: `#9245`)
  - Replace hardcoded `hspan_12` (`pageTemplateLayoutModel.ts:226,1262`) with `resizeRegion` helper + drag handles in `LayoutCanvas.tsx` + accessible span controls in `PageTemplateLayoutEditor.tsx` + TMX + Vitest + Playwright + `product-docs/8.2/admin/design-templates.md`.
- [ ] 13. **Page Template XML Export + Missing Schedule-Warning TMX Key & Stale Active-Assembly Doc Fix** (Parent: `#8960`, Issue: `#9246`)
  - Add client-side `exportPageTemplateXml` in `pageTemplateLayoutApi.ts:624-651` + Export XML action; backfill `editor/messages.ts:466` in `CmsUi.tmx`; update `product-docs/8.2/admin/active-assembly.md:234` and `design-templates.md` + tests.
- [ ] 14. **Adjudicate & Restore 14 `@Disabled` Unit Tests in `modules/utils`** (Parent: `#4530`, Issue: `#9247`)
  - 12 test files covering security, XML security, container, IO, and string utilities.
- [ ] 15. **Adjudicate & Restore 16 `@Disabled` Tests in `modules/perc-toolkit`** (Parent: `#4530`, Issue: `#9248`)
  - 12 test files (migrate JMock to Mockito where needed, restore hermetic fixtures).
- [ ] 16. **Adjudicate & Restore 18 `@Disabled` Tests in `modules/tlsutils`, `servletutils` & `TableFactory`** (Parent: `#4530`, Issue: `#9249`)
  - 6 test files (`WrappedTrustManagerTest`, `PSJBossJndiDatasourceTest`, `PSInputValidatorFilterTest`, `PSTomcatUtilsTest`, `PSJdbcTableSchemaTest`, `PSTablefactoryLoadTest`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
