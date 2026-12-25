# Proposal — `refill-20261225-config-auth-parity-hygiene`

## Why
Actionable product backlog on `intersoftdatalabs-in/percussioncms` dropped to 9 open items. Prior refills (`refill-20261218` through `refill-20261223`, 102 slices plus 4 `DeveloperUi` batches) are 100% shipped on `origin/main` (`6e25f25027`), and `DeveloperUi.tmx` (3,295 TUs) and `SystemResources.tmx` (645 TUs) are now 100% complete across all 21 ship-matrix locales.

Auditing the 5 open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), `specs/*/tasks.md`, and `docs/ai-generated/tasks/#000-unified-ui-plan/` against `origin/main` (`6e25f25027`) identified **12 genuine, non-overlapping FAT vertical slices** covering:
- **Epic `#9029` (Config Management UI — 4 slices):** remaining live `server.properties` keys (79 unmapped of 117) + 57 missing `perc.ui.admin.configcatalog@*` TMX keys, redacted JSON import (dry-run diff + apply), backup history/diff/targeted rollback, and read-only masked `log4j2.xml` / `perc-datasources` inspection.
- **Epic `#8977` (Enterprise Auth — 2 slices):** SAML SP metadata download UI + SSRF-safe live IdP connectivity test + stale `authentication-mfa.md` fix + mock-IdP SAML E2E, and SCIM 2.0 user/group provisioning & deprovisioning.
- **Epic `#8960` (Spec 998 Visual Editor — 1 slice):** retiring the last live legacy `/cm/app/?view=design` link, updating `content-editor.md` / `content-explorer.md` cross-links (`T023`), and refreshing 6 stale `Missing` rows in `cm1-parity-gap-matrix.md`.
- **Epic `#4530` (Content Explorer / Unified UI Hygiene — 5 slices):** replacing the last native `window.confirm` in `WebUI/src/main/ts/`, converting the 2 remaining Admin raw `<table>` listings to `SimpleCatalogTable`, adding direct Vitest coverage for untested `TaskNotifications.tsx` + 3 API modules + 2 hardcoded fallback strings, adjudicating 8 `@Disabled` `sitemanage` service/REST test stubs outside `#9074`, and backfilling 3 new `perc.ui.login.modern@*` SSO/break-glass keys outside `#9070`.

## Scope
Each slice is sized as a FAT vertical slice bundling backend/UI code (where applicable), unit/Vitest/Playwright tests, `perc-i18n` parity (where applicable), and `product-docs/8.2/` updates.

## Out of Scope / Deferred
- Human QA / release-gate items (`T084`/`#6093`, `T087`/`#6148`, `T090`/`#6149`, `T009`, `T011`, `T024`/`#8971`).
- Open/in-flight slices already filed: `#9069` (`visualCanvas/`), `#9070` (7 passkey + 2 editor TMX keys), `#9074` (3 `@Disabled` tests), `#8975` (blocked G4/G5 public REST template layout), `#8079`/`#8486`/`#8487` (`perc.ui.explorer@*` translations), `#8978`/`#8980`/`#8983`/`#8984`/`#8985` (open Auth slices).
- Editable form grids (`ChildTableWidget.tsx:64`, `TableFieldWidget.tsx:87`) and compare diff table (`EditorHost.tsx:9157`).
- Non-deterministic/env-gated conditional `test.skip(...)` calls across live-service Playwright matrix specs (231 occurrences).
