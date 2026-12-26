# Proposal — `refill-20261226-config-auth-visual-hygiene`

## Why
Following rapid completion of `refill-20261226-config-auth-visual-tests` (14 of 15 issues `#9189`–`#9203` already merged on `origin/main` @ `6ce03e7144`; only `#9193` / PR `#9219` remains open), the actionable product backlog dropped to 6. A fresh audit of the 5 open epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), `specs/*/tasks.md`, and `#000-unified-ui-plan` against `origin/main` identified **16 genuine, un-duplicated FAT vertical slices** across Configuration Management, Enterprise Authentication, Visual Editor parity, and `@Disabled` test debt.

## What Changes
- **Epic `#9029` (Configuration Management UI — 4 slices, `#9234`–`#9237`):**
  - Backfill 31 missing `perc.ui.admin.configcatalog@*` TUs (33 constants from `#9121`, `#9189`, `#9190`) across 21 ship-matrix locales and raise `PSAdminConfigCatalogMessagesTmxParityTest` from `76` → `107`.
  - Map remaining `system/config/config.xml` operational sections (`<PSXLogger>`, `<PSXServerCacheSettings>`, `<PSXSearchConfig>`, auth/sandbox/ACL flags).
  - Add read-only, secret-masked discovery for CMS Jetty datasources (`etc/perc-ds.{properties,xml}`), HTTP/TLS (`installation.properties`, `perc-ssl.xml`), and JVM/shutdown (`start.d/{jvm,perc,shutdown}.ini`).
  - Add read-only, secret-masked discovery for outbound security & publishing configs (`allowedUrls.properties`, `blockedUrls.properties`, `proxy-config.xml`, `delivery-servers.xml`).
- **Epic `#8977` (Enterprise Auth — 6 slices, `#9238`–`#9243`):**
  - Emit structured `PSSystemAuditLogger` events across SSO config, account linking, JIT/role-sync, SCIM admin/token, and SCIM provisioning + viewer presets.
  - Add SCIM 2.0 bearer token expiry and zero-downtime dual-token overlap rotation.
  - Add Admin Passkey & MFA factor inspector with selective revocation.
  - Add configurable OIDC username/email/groups claim overrides and claim-to-role dry-run preview UI.
  - Add SCIM 2.0 `/scim/v2/Bulk` operations and RFC 7644 `sortBy`/`sortOrder`.
  - Add direct Vitest behavioral tests for `MfaChallengePage.tsx`, `MfaSetupPage.tsx`, and `recoveryCodeHelpers.ts`.
- **Epic `#8960` (Visual Item/Page/Template Editor — 3 slices, `#9244`–`#9246`):**
  - Add live preview responsive viewport switcher (`visualCanvas/viewportPresets`) and bounded Layout/Style undo/redo in `assembly/`.
  - Implement region resize (`hspan_1`–`hspan_12` drag handles & keyboard/select controls) in `design/`.
  - Add client-side Page Template XML export, backfill missing `editor/messages.ts:466` TMX key, and fix stale `product-docs/8.2/admin/active-assembly.md:234`.
- **Epic `#4530` (Test Restoration — 3 slices, `#9247`–`#9249`):**
  - Adjudicate and restore 14 `@Disabled` unit tests in `modules/utils` (security, XML, container, IO).
  - Adjudicate and restore 16 `@Disabled` tests in `modules/perc-toolkit`.
  - Adjudicate and restore 18 `@Disabled` tests in `modules/tlsutils`, `modules/servletutils`, and `modules/TableFactory`.

## Non-Goals
- No production source edits in this refill PR.
- Does not duplicate `#9193` (PR `#9219`), `#9232` (SSRF CodeQL PR), `#9225` (`MfaChallengePage` placeholder literals), `#9222` (`PSProxyConfigLoader`), `#9218` (`PageRegionOverridesPanel` a11y name), `#9214` (Designer-only catalog visibility re-proof), `#9212`, `#9206`, `#8985`, `#8975`, `#8971`, or `#8486`/`#8487`.
- Does not invent filler for human-gated spec tasks (`specs/989`, `992`, `997`, `998`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
