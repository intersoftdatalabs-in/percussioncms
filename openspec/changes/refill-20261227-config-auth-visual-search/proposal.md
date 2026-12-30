# Proposal — `refill-20261227-config-auth-visual-search`

**Date:** 2026-12-27  
**Baseline `origin/main`:** `077e90cbe7` (`fix(sitemanage): SCIM PATCH and value-path filter interop for Entra/Okta (#9315) (#9348)`)  
**Actionable product backlog before refill:** 4  
**Issues filed:** 18 (`#9357`–`#9374`)

## Why

The previous refill drafts (`refill-20261227-config-auth-visual-debt` and open PR `#9330` / `refill-20261227-config-auth-canvas-tests`) drained rapidly, leaving only 4 actionable product backlog items while substantial, verified parity gaps remain across all five open 8.2 epics (`#9029`, `#1690`, `#8977`, `#8960`, `#4530`).

## What Changes

1. **Epic `#9029` — Configuration Catalog (2 slices, `#9357`–`#9358`):**
   - Read-only discovery for the remaining operational XML/properties files under `system/config/` (`tika-config.xml`, `featureset.xml`, `stylesheetCleanupFilter.xml`, `I18n/sys_createTranslations.properties`, `contentconnector.xml`).
   - Browse filter parity (`readOnly`/`writableOnly` and `pendingRestart` filter pills) + TMX + docs.
2. **Epic `#1690` — Developer Module (2 slices, `#9359`–`#9360`):**
   - Peer slices to `#9304`: write/edit REST + UI parity for Search execution/placement fields (`parentCategory`, `maximumResultSize`, `caseSensitive`, `userCustomizable`, `useExternalSearch`) and View execution fields (`maximumResultSize`, `caseSensitive`, `userCustomizable`, `useExternalSearch`).
3. **Epic `#8977` — Enterprise Authentication & SCIM 2.0 (6 slices, `#9361`–`#9366`):**
   - OIDC `private_key_jwt` asymmetric client auth (RFC 7523).
   - HA / clustered SSO state persistence (SAML assertion replay cache, pending logins, session registries).
   - SAML 2.0 IdP-initiated SSO opt-in policy (default disabled).
   - SAML persisted `metadataUrl` and scheduled background metadata refresh.
   - SCIM 2.0 `POST /.search` (RFC 7644 §3.4.3) and Enterprise User extension schema.
   - SCIM 2.0 named multi-token management with per-token scopes and expiry.
4. **Epic `#8960` — Visual Item / Page / Template Editor (4 slices, `#9367`–`#9370`):**
   - `AssemblyHost` publishing actions (`Stage`, `Unstage`, `Takedown`) and `<PublishingHistoryDialog>`.
   - `AssemblyHost` item lifecycle actions (`Rename`, `Move`, `Copy`, `New Copy`, `Promotable Copy`, `Recycle`).
   - `AssemblyHost` revision restore / `<PromoteForm>` and Force Check-In.
   - Cross-region widget drag-and-drop move and widget duplicate on page/template visual canvases.
5. **Epic `#4530` — Content Explorer, `@Disabled` Debt & WebUI Hygiene (4 slices, `#9371`–`#9374`):**
   - Final 3 batches completing **100%** of `modules/CMLight-Main-cactus-tests` `@Disabled` debt (`12 + 11 + 11 = 34` tests / `23` files).
   - Direct Vitest coverage for `visualCanvas/canvasSenderBridge.ts` (sole untested substantive TS module) + raw `<table>` migration/a11y audit.

## Out of Scope

- All 8 human-gated `specs/*/tasks.md` items (`989`, `992`, `997`, `998`) and Wave 1 Home manual smoke (`unified-ui-plan.md:122`).
- Existing open/PR-open issues (`#9273`–`#9276`, `#9279`–`#9283`, `#9316`–`#9320`, `#9324`–`#9329`, `#9331`, `#9332`, `#9305`, `#9310`, `#9290`, `#8486`/`#8487`, `#8971`, `#8975`, `#8985`, `#9300`, `#9228`, `#8942`).
- Production source edits in this refill PR (docs-only OpenSpec draft).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
