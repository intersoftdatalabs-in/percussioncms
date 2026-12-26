# Proposal — `refill-20261226-config-auth-visual-tests`

## Why
Actionable product backlog dropped to **3** open issues ahead of this refill after the rapid ship-down of `refill-20261224` and `refill-20261225` (including Config Catalog keys/import/read-only domains, SAML metadata/live-test/SCIM 2.0, `visualCanvas/` wiring, Spec 998 T022–T023, `window.confirm` removal, Admin `SimpleCatalogTable` migrations, and 11 `@Disabled` REST/service tests).

A fresh audit of all 5 open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), all 24 `specs/*/tasks.md`, all 10 prior committed `openspec/changes/refill-*/` directories, `#000-unified-ui-plan`, TMX key parity, `WebUI/src/main/ts/` coverage/hygiene, and `projects/sitemanage/` `@Disabled`/`@Ignore` tests against `origin/main` (`9e0f9ab2f2`) identified **15 genuine, unblocked, non-duplicate FAT vertical slices** (`#9189`–`#9203`).

## What Changes
- **`#9029` (Configuration Catalog — 2 slices, `#9189`–`#9190`):** Durable pending-restart tracking across restarts/cluster nodes, and persistent secret-masked audit history API + Admin UI.
- **`#8977` (Enterprise Auth: SSO/OIDC/SAML/SCIM — 5 slices, `#9191`–`#9195`):** Backfill 7 missing `perc.ui.admin.sso@*` keys across 21 locales + doc fixes; OIDC back-channel logout & JWKS rotation diagnostics; SAML 2.0 IdP metadata XML import/refresh + multi-cert rollover + SLO `LogoutResponse`; SCIM 2.0 RFC 7644 discovery endpoints & `ETag`/`If-Match` concurrency; SCIM 2.0 bounded recursive-descent extended filter grammar.
- **`#8960` (Spec 998 Visual Editor — 2 slices, `#9196`–`#9197`):** Mount `EditorScheduledTransitionsPanel` in `AssemblyHost` chrome, and integrate inline shared-asset editing / binary & image upload into the visual canvas.
- **`#4530` (Quality, Test Coverage, `@Disabled` Debt & i18n Hygiene — 6 slices, `#9198`–`#9203`):** Direct Vitest coverage for 7 untested `assembly/`/`workflowAdmin/`/`editor/tiptap/`/`api/publishing/` modules; direct Vitest coverage for 18 untested `publishing/` modules; adjudicate & restore 30 `@Disabled` `projects/sitemanage/` test files across Batches A/B/C (44 annotations); externalize 5 remaining hardcoded `placeholder="..."` literals & remove dead `PUBLISH_PLACEHOLDER_SECTION` key.

## Non-Goals
- Do not duplicate open in-flight work: `#9121` (PR `#9164`, config backup history/diff/targeted rollback), `#9130` (PR `#9188`, 3 SSO/break-glass `perc.ui.login.modern@*` keys), `#8079`/`#8486`/`#8487` (`perc.ui.explorer@*` non-en backfills), or `#9008` (`perc.ui.design.modern` visual-canvas keys).
- Do not fabricate slices for human-gated sign-off tasks (`#6083`, `#6087`, `#6093`, `#6148`, `#6149`, `#8971`, Spec 997 `T009`/`T011`, Wave 1 manual smoke) or blocked spec decisions (`#8975` G4/G5).
- No production source files are edited by this OpenSpec refill PR.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
