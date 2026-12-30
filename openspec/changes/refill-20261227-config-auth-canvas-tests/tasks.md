# Tasks — `refill-20261227-config-auth-canvas-tests`

All 16 tasks map 1:1 to filed GitHub issues (`backlog-refill`, `p2`, milestone `8.2`, unassigned, unblocked).

- [ ] 1. **Read-Only Discovery for `rxrepository.properties`, `startupProcessManager.properties` & `BrowserUISettings` + Secret-Heuristic Parity** (Parent: `#9029`, Issue: `#9314`)
  - Extend `ReadOnlyConfigDomains.java:102-120,136,150-152`, align `ConfigurationCatalog.SECRET_KEY_MARKER:56-58`, update `SOURCE_FILES` in `ConfigurationCatalogSection.tsx`, tests, and `product-docs/8.2/admin/configuration-catalog.md`.
- [ ] 2. **SCIM 2.0 Entra/Okta PATCH & Value-Path Filter Interop (RFC 7644)** (Parent: `#8977`, Issue: `#9315`)
  - Pathless `PATCH`, `emails` add-merge, `members[value eq "..."]` remove, bounded value-path parsing in `ScimProvisioningAdaptor.java:359-374,498-518,575-584` and `ScimFilter.java:338-399`, tests, and `product-docs/8.2/admin/authentication-mfa.md` (plus line 725 typo fix).
- [ ] 3. **Configurable Authoritative SSO Role Sync (OIDC & SAML) + OIDC JIT `displayName` Parity** (Parent: `#8977`, Issue: `#9316`)
  - Add `roleSyncMode` (`ADDITIVE` default / `AUTHORITATIVE` with local `Admin` break-glass guard) in `SsoIdpConfig`, `SsoOidcLoginService.java:1025-1035,1049-1059`, `SsoSamlLoginService.java:1210-1218`, `SsoIdpSection.tsx`, TMX, tests, and `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 4. **SAML 2.0 `NameIDPolicy`, `ForceAuthn`, `RequestedAuthnContext` & SP Key Rollover** (Parent: `#8977`, Issue: `#9317`)
  - Add optional `nameIdFormat`, `forceAuthn`, `authnContextClassRef`, and staged SP certs in `SsoIdpConfig`, `SsoSamlLoginService.java:110,244-261,685-710`, `SsoIdpSection.tsx`, TMX, tests, and `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 5. **OIDC `prompt` / `acr_values` / `max_age` Policy Controls & `acr`/`amr` Enforcement** (Parent: `#8977`, Issue: `#9318`)
  - Wire optional `prompt`, `acrValues`, `maxAge`, `requiredAcrValues` in `SsoOidcLoginService.java:596-626,837-900`, `SsoIdpSection.tsx`, TMX, tests, and `product-docs/8.2/admin/authentication-mfa.md`.
- [ ] 6. **WebAuthn Attestation & AAGUID Allowlist/Denylist Policy + Passkey Metadata UX** (Parent: `#8977`, Issue: `#9319`)
  - Add `auth.webauthn.{attestation,allowedAaguids,blockedAaguids}` in `PSWebAuthnConfigResolver` / `ConfigurationCatalog`, enforce in `PSPasskeyService.java:411-412,535`, surface metadata in `PasskeysSection.tsx:179`, tests, and docs.
- [ ] 7. **MFA Trusted / Remembered Device (Policy-Gated, Default Disabled)** (Parent: `#8977`, Issue: `#9320`)
  - Add `auth.mfa.rememberDeviceDays` (default `0`), SHA-256-hashed device-trust store & cookie, revocation hooks, `MfaChallengePage.tsx` checkbox, `MfaSecurityPanel.tsx` revoke list, TMX, tests, and docs.
- [ ] 8. **Visual Editor (`AssemblyHost`): Mount Workflow Assignee, Approve/Reject & Incremental Publish Dialogs** (Parent: `#8960`, Issue: `#9321`)
  - Enable `showAssignees` (`AssemblyHost.tsx:4846`) and wire all 5 dialogs matching `EditorHost.tsx:10168-10250`, Vitest, Playwright, and `product-docs/8.2/admin/active-assembly.md`.
- [ ] 9. **Visual Canvas: Preview-Iframe `postMessage` Bridge (`canvas/select` & `canvas/hover` Sender Side)** (Parent: `#8960`, Issue: `#9322`)
  - Implement origin-checked preview-side sender bridge for `canvasProtocol.ts:140-144` wired to `AssemblyHost.tsx:4489-4501` and `PageTemplateLayoutEditor.tsx:465-475`, unit/Playwright tests, and `active-assembly.md`.
- [ ] 10. **Page Template Visual Canvas: Accessible Drag-and-Drop Widget Reorder in `PageRegionOverridesPanel`** (Parent: `#8960`, Issue: `#9323`)
  - Add unlocked-region widget drag reorder (`PageRegionOverridesPanel.tsx:72,243-264`) feeding `layoutOverrideHistory` undo/redo, keeping keyboard buttons & shared-asset drops, tests, and `active-assembly.md`.
- [ ] 11. **Adjudicate & Restore 22 `@Disabled` Tests in `system/src/test` (Batch 3: Publisher, PubServer, Relationship, Schedule, Security, SiteMgr, System, UI, Utils & Workflow)** (Parent: `#4530`, Issue: `#9324`)
  - 19 files.
- [ ] 12. **Adjudicate & Restore 18 `@Disabled` Tests in `system/src/test` (Batch 4: Extension, Install, Search, Server, Testing, Util & XSL)** (Parent: `#4530`, Issue: `#9325`)
  - 16 files.
- [ ] 13. **Adjudicate & Restore 14 `@Disabled` Tests in `projects/sitemanage` (Batch F: Page, Path, Search, Share & Theme)** (Parent: `#4530`, Issue: `#9326`)
  - 14 files.
- [ ] 14. **Adjudicate & Restore 10 `@Disabled` Tests in `projects/sitemanage` (Batch G: User, Utils, WebUI, WidgetBuilder & Workflow)** (Parent: `#4530`, Issue: `#9327`)
  - 9 files.
- [ ] 15. **Adjudicate & Restore 11 `@Disabled` Tests in `modules/extensions-workflow` (Hibernate Workflow Context Tests)** (Parent: `#4530`, Issue: `#9328`)
  - 4 files.
- [ ] 16. **Adjudicate & Restore 11 `@Disabled` Tests in Remaining Small Modules** (Parent: `#4530`, Issue: `#9329`)
  - 9 files (`Simple`, `ImageWidgetService`, `feeds`, `deployer`, `extensions-serverutils`, `extensions-sfp`, `perc-distribution-tree`, `perc-security-utils`, `webservices`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
