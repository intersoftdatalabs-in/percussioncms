# Tasks — `refill-20261227-config-auth-visual-debt`

All 16 tasks map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Fix Missing Config Category Filters, CORS Cross-Key Validation, Retention Bounds & ISO Placeholders** (Parent: `#9029`, Issue: `#9268`)
  - Add `Assembly`, `Import`, and `Licensing` to `CATEGORIES` in `ConfigurationCatalogSection.tsx:51-62`.
  - Enforce `allowCredentials=true` + `allowedOrigins=*` rejection in `ConfigurationCatalog.java` / `ConfigurationCatalogAdaptor.java` and lower-bound check on `systemAuditLogRetentionDays` (`ConfigurationCatalog.java:487,755-803`).
  - Externalize ISO placeholder literals (`ConfigurationCatalogSection.tsx:1323,1338`) into `CmsUi.tmx` (21 ship-matrix locales) + parity pin + JUnit/Vitest/Playwright + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **Add Audit History `action` Filter & Redacted CSV/JSON Export Endpoint + Admin UI** (Parent: `#9029`, Issue: `#9269`)
  - Add `action` (`UPDATE`/`IMPORT`/`ROLLBACK`) filter and pass `safeOffset`/`safeLimit` in `ConfigurationCatalogResource.java:254-326`.
  - Add Admin-only `GET /configcatalog/audit/export?format=csv|json` with formula-injection-safe CSV escaping + UI dropdown/export control + TMX + tests + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 3. **Read-Only Discovery for Audit Logging, Logger, ObjectStore, AuthTypes & Remaining `config.xml` Sections** (Parent: `#9029`, Issue: `#9270`)
  - Extend `ReadOnlyConfigDomains.java` for `audit-log.properties`, `perc-auditlog.conf`, `rxlogger.properties`, `objectstore.properties`, `authtypes.properties`, and 4 remaining `config.xml` sections (`PSXAcl/PSXAclEntry`, `JdbcDriverConfigs`, `SecurityProviders/PSXSecurityProviderInstance`, `PSXSearchConfig/ResultProcessingExits`).
  - Secret masking, XXE-safe XML, `readOnly=true`, `ADMIN`-only + JUnit/Vitest + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 4. **Read-Only Discovery for DTS Security, Catalina, Logging & Tomcat 11 Configs** (Parent: `#9029`, Issue: `#9271`)
  - Extend `ReadOnlyConfigDomains.java` for DTS `conf/perc/{perc-catalina,perc-security}.properties`, 7 `*-log4j2.xml` files, and Tomcat 11 `conf/{catalina.properties,context.xml,log4j2-tomcat.xml,server.xml}`.
  - Secret masking, XXE-safe XML, graceful degrade when DTS absent, JUnit + `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 5. **SAML 2.0 Encrypted Assertions & Optional SP Encryption Keypair** (Parent: `#8977`, Issue: `#9272`)
  - Add write-only `PSEncryptor`-protected SP encryption keypair on `SsoIdpConfig.java:81-87`, emit `<md:KeyDescriptor use="encryption">` in `SsoSamlLoginService.java:195-260`, and decrypt `<EncryptedAssertion>` (`SsoSamlLoginService.java:491-493`) with allowlisted algorithms.
  - UI fields in `SsoIdpSection.tsx` + TMX + JUnit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **OIDC Discovery Auto-Import / Refresh Endpoint & Admin UI** (Parent: `#8977`, Issue: `#9273`)
  - Add `POST /sso/idp-configs/{id}/discovery/refresh` reusing `SsoLiveIdpProbe.java:262-324` SSRF-safe fetch + diff summary and "Fetch from discovery" UI in `SsoIdpSection.tsx` + TMX + JUnit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 7. **OIDC UserInfo Endpoint Fallback for Missing ID Token Claims** (Parent: `#8977`, Issue: `#9274`)
  - Call configured `userInfoEndpoint` SSRF-safely in `SsoOidcLoginService.java` when `id_token` omits email/username/groups claims, validating `sub` equality + JUnit + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 8. **SCIM 2.0 `attributes` / `excludedAttributes` Projection (RFC 7644 §3.9)** (Parent: `#8977`, Issue: `#9275`)
  - Add dot-path-aware `attributes` / `excludedAttributes` projection to `GET` Users and Groups (list + single) in `ScimUsersResource`, `ScimGroupsResource`, and `ScimProvisioningAdaptor` + JUnit + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 9. **AuthReadiness: SAML IdP Certificate Expiry & OIDC Configuration Health Checks** (Parent: `#8977`, Issue: `#9276`)
  - Extend `PSAuthReadinessService.java:94-120`, `AuthReadinessAdaptor`, and `AuthReadinessPanel.tsx` for SAML cert expiry/30-day warning and incomplete OIDC configs + TMX + JUnit/Vitest + `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 10. **Visual Editor (`AssemblyHost`): Mount Delegation, Related Content, Site Impact & Workflow History Panels** (Parent: `#8960`, Issue: `#9277`)
  - Mount the 4 remaining `Editor*Panel` components in `AssemblyHost.tsx` with state isolation and epoch guards + Vitest + Playwright + `product-docs/8.2/admin/active-assembly.md`.
- [ ] 11. **Direct Vitest Coverage for Unreferenced App Routes, Bootstrap, `authClient` & Home Modules + `InlineStepUpPrompt` Placeholder** (Parent: `#4530`, Issue: `#9278`)
  - Add direct Vitest tests for `loadBootstrap.ts`, `FeaturePlaceholder.tsx`, 12 `app/routes/*.tsx` files, `treeModel.ts`, `authClient.ts`, `BlogWizard.tsx`, `RecentScopeToggle.tsx`, and `LocaleFlag.tsx`; externalize `InlineStepUpPrompt.tsx:158` placeholder literals to `CmsUi.tmx`.
- [ ] 12. **Adjudicate & Restore 20 `@Disabled` Tests in `system/src/test` (Batch 1: Design, ObjectStore, Data, HTTP & XSL)** (Parent: `#4530`, Issue: `#9279`)
  - 18 core non-services test files.
- [ ] 13. **Adjudicate & Restore 15 `@Disabled` Tests in `system/src/test` (Batch 2: Assembly, Content, GUID & Legacy Services)** (Parent: `#4530`, Issue: `#9280`)
  - 15 services test files.
- [ ] 14. **Adjudicate & Restore 16 `@Disabled` Tests in `projects/sitemanage` (Batch D: Dashboard, Category, Role, User & Monitor)** (Parent: `#4530`, Issue: `#9281`)
  - 15 test files.
- [ ] 15. **Adjudicate & Restore 12 `@Disabled` Tests in `projects/sitemanage` (Batch E: SiteManage Core, Web Services & DAO)** (Parent: `#4530`, Issue: `#9282`)
  - 11 test files.
- [ ] 16. **Adjudicate & Restore 13 `@Disabled` Tests in `modules/CMLight-Main-cactus-tests` (Batch 1: Importer, Publish, Page & Path)** (Parent: `#4530`, Issue: `#9283`)
  - 5 integration test files.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
