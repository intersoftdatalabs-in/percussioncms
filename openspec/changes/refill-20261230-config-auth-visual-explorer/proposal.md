# Proposal — `refill-20261230-config-auth-visual-explorer`

**Date:** 2026-12-30
**Baseline `origin/main`:** `a6a928de0c` (`fix(codeql): java/xxe in system PSSoapRequest test helper (runtime_fix_and_test) (#9640)`)
**Actionable product backlog before refill:** 6
**Target refill count:** up to 18 FAT vertical-slice issues
**Filed:** **17** (`#9653`–`#9669`) across `#9029` (4), `#8977` (4), `#8960` (5), and `#4530` (4).

## Why
All 5 Configuration Catalog slices (`#9558`–`#9562`) and all 4 Visual Editor slices (`#9570`–`#9573`, with `#9571` open only for residual QA) from `refill-20261229-config-auth-visual-polish` have landed on `origin/main`, along with `#9484`–`#9489`, `#9512`, `#9522`, `#9436`, `#9451`, `#9325`, `#9329`, `#9533`, `#9534`, `#9547`, `#9400`, `#9401`, `#9582`, `#9588`, and `#9604`. Deep audits of the 5 open epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), all 24 `specs/*/tasks.md`, `#000-unified-ui-plan`, WebUI production hygiene, TMX counts, and `@Disabled` test debt identified 17 concrete, non-overlapping product, security, HA, parity, hygiene, and test-debt gaps ready to ship as FAT vertical slices.

## Scope Summary
- **Epic `#9029` (4 slices — `#9653`–`#9656`):** Role-aware read-only UI for Designer callers (`ConfigurationCatalogFacets.canEdit`); catalog table sorting, pagination & result-count summary; bulk reset-to-default (dry-run preview & apply); replace the remaining 2 native `window.confirm()` calls (`ConfigurationCatalogSection.tsx:1221,1236`) and add Playwright E2E coverage for `#9562` panel Escape/focus restore (+ fix minor `configuration-catalog.md` "Import JSON" drift).
- **Epic `#8977` (4 slices — `#9657`–`#9660`):** Admin active SSO session inspection & force sign-out everywhere; HA/clustered single-logout completion (DB-backed OIDC back-channel logout `jti` replay cache & SAML pending logout correlation); OIDC `private_key_jwt` zero-downtime signing key rollover & AuthReadiness cert expiry check; SCIM 2.0 deprovisioned-user registry visibility & Admin reactivation/cleanup.
- **Epic `#8960` (5 slices — `#9661`–`#9665`):** Visual Editor (`AssemblyHost`) persisted page template switching with region-override warning; `PageTemplateMetadataPanel` live theme & layout-region preview + dirty-state guard; `PageTemplateLayoutPanel` search/filter & direct editor-to-metadata/sites links; `AssemblyCompareHost` one-click draft vs. published revision preset; `RichTextToolbar` block-format parity (`P`/`H2`/`H3`/`H4`, blockquote, unlink).
- **Epic `#4530` (4 slices — `#9666`–`#9669`):** Populate `assignmentType` & `publishableType` in `POST /rest/explorer/identity/batch` (`#6618`); CSV export for Search Results & View Results (`detailCsvExport.ts` parity); custom URL saved-search view routing ("Open in Views") & dead `VIEWS_CUSTOM_UNSUPPORTED` cleanup; adjudicate & restore remaining 4 `"Temporarily disabled"` tests in `system/src/test/java/`.

## Out of Scope / Not Duplicated
- All open issues and PRs at audit time (`#9563`/PR `#9650`, `#9564`–`#9569`, `#9571`, `#9584`/PR `#9649`, `#9624`, `#9625`/PR `#9652`, `#9634`/PR `#9645`, `#9635`/PR `#9647`, `#9636`, `#9639`, `#9646`, `#9648`, `#9651`, `#9616`, `#8486`, `#8487`, `#9451`, `#8971`, `#8975`, `#8985`, `#9039`, `#9300`, `#6093`).
- Epic `#1690` (Developer module) — zero `Missing` rows remain in `specs/997-developer-workbench-parity/contracts/gap-matrix.md`.
- All 8 human-QA gated `specs/*/tasks.md` items and `docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
