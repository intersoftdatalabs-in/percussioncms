# Design — `refill-20261227-config-auth-canvas-tests`

## Architecture & Slice Boundaries

Each filed issue (`#9314`–`#9329`) is sized as a self-contained FAT vertical slice (backend + UI + unit/Playwright tests + `product-docs` check) with exact `file:line` citations against `origin/main` (`bdb3a4a0ac`).

### 1. Configuration Catalog (`#9314`)
- Extend `ReadOnlyConfigDomains.java` with `Default/rxrepository.properties`, `startupProcessManager.properties`, and `config.xml` `<BrowserUISettings>` (`lines 78-81`).
- Unify secret-key fallback regex between `ConfigurationCatalog.SECRET_KEY_MARKER` (`lines 56-58`) and `ReadOnlyConfigDomains.SECRET_KEY_NAME` (`lines 150-152`) while preserving `NON_SECRET_KEY_MARKER` exemptions.
- Update `SOURCE_FILES` in `ConfigurationCatalogSection.tsx`, unit/Playwright specs, and `product-docs/8.2/admin/configuration-catalog.md`.

### 2. Enterprise Authentication (`#9315`–`#9320`)
- **`#9315` SCIM 2.0 PATCH/Filters:** Extend `ScimProvisioningAdaptor.java` (`lines 359-374, 498-518, 575-584`) for pathless `PATCH`, `emails` add-merge, and value-filter paths; extend `ScimFilter.java` (`lines 338-399`) for bounded value-path parsing.
- **`#9316` Authoritative SSO Role Sync:** Add optional `roleSyncMode` (`ADDITIVE` default / `AUTHORITATIVE` with local `Admin` break-glass guard) to `SsoIdpConfig`, `SsoOidcLoginService.java` (`lines 1025-1035, 1049-1059` incl. JIT `displayName`), `SsoSamlLoginService.java` (`lines 1210-1218`), and `SsoIdpSection.tsx`.
- **`#9317` SAML Protocol Controls & SP Key Rollover:** Optional `nameIdFormat`, `forceAuthn`, `authnContextClassRef`, and staged SP signing/encryption certs in `SsoIdpConfig` and `SsoSamlLoginService.java` (`lines 110, 244-261, 685-710`).
- **`#9318` OIDC Auth Policy Controls:** Optional `prompt`, `acrValues`, `maxAge`, and `requiredAcrValues` in `SsoOidcLoginService.java` (`lines 596-626, 837-900`) and `SsoIdpSection.tsx`.
- **`#9319` WebAuthn Attestation & AAGUID Policy:** Add `auth.webauthn.{attestation,allowedAaguids,blockedAaguids}` in `PSWebAuthnConfigResolver` / `ConfigurationCatalog` and enforce in `PSPasskeyService.java` (`lines 411-412, 535`); expose metadata in `PasskeysSection.tsx` (`line 179`).
- **`#9320` MFA Trusted Device:** Default-disabled (`auth.mfa.rememberDeviceDays=0`) SHA-256-hashed opaque device-trust store + HttpOnly/Secure/SameSite cookie, revoked on password change, admin recovery, `SESSION_VERSION` bump, or self-service revoke.

### 3. Visual Editor / Canvas (`#9321`–`#9323`)
- **`#9321` `AssemblyHost` Workflow Dialogs:** Flip `showAssignees={false}` (`AssemblyHost.tsx:4846`) and mount the 5 workflow dialogs mirroring `EditorHost.tsx:10168-10250`.
- **`#9322` Preview-Iframe `postMessage` Sender Bridge:** Implement the missing sender side for `canvasProtocol.ts:140-144` (`canvas/select`, `canvas/hover`) with strict same-origin `targetOrigin` (never `*`) so `AssemblyHost.tsx:4489-4501` and `PageTemplateLayoutEditor.tsx:465-475` receive live iframe interactions.
- **`#9323` `PageRegionOverridesPanel` Drag-and-Drop Reorder:** Add accessible drag-and-drop widget reorder within unlocked regions (`PageRegionOverridesPanel.tsx:72,243-264`), pushing to `layoutOverrideHistory` undo/redo while preserving keyboard move buttons and shared-asset drops.

### 4. `@Disabled` Test Debt Reduction (`#9324`–`#9329`)
- Six disjoint, module-scoped batches totaling **86** active `@Disabled` annotations across **71** files, leaving only the 34 remaining `CMLight-Main-cactus-tests` annotations (plus `projects/sitemanage` Activity/Dashboard/Role/Queue/Monitor 14 annotations) for a future refill.

## Cross-Cutting Gates
- All UI string additions ship with 21 ship-matrix locales in `CmsUi.tmx` and updated parity pins.
- All product/operator-facing slices (`#9314`–`#9323`) update `product-docs/8.2/admin/{configuration-catalog,authentication-mfa,active-assembly}.md`.
- Test-only slices (`#9324`–`#9329`) mark `product-docs` as N/A and must restore or justify every `@Disabled` site without weakening assertions.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
