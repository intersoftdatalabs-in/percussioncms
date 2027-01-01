# Proposal — `refill-20270101-config-auth-visual-explorer-dev`

**Date:** 2027-01-01
**Baseline `origin/main`:** `ea48bb477b` (`feat(design): per-region theme CSS editor and cache lifecycle (#9801) (#9817)`)
**Repository:** `intersoftdatalabs-in/percussioncms`
**Milestone:** `8.2`

## Why
Actionable product backlog dropped to 8 open unblocked items after rapid completion of the prior refill waves (`refill-20261229-*`, `#9715`, `#9807`). Auditing the five open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), `specs/*/tasks.md`, prior refill drafts, and `docs/ai-generated/tasks/#000-unified-ui-plan/` directly against `origin/main` (`ea48bb477b`) surfaced **16 genuine, unfiled, unblocked FAT vertical-slice gaps** spanning backend, REST/adaptors, React WebUI, unit/Playwright tests, and `product-docs/8.2/`.

## Scope
All 16 slices are filed as unassigned, unblocked `p2` issues under milestone `8.2` with label `backlog-refill`:

- **Epic `#9029` (Configuration Management UI):** 4 slices (`#9836`–`#9839`) — promoting `log4j2.xml` logger levels and SSRF outbound lists to typed writable, `server.properties` live in-memory vs on-disk drift detection, and configurable audit log retention/rotation/health stats + Clear filters.
- **Epic `#8977` (Enterprise Authentication):** 3 slices (`#9840`–`#9842`) — `WEBAUTHN_TRUST_ANCHORS` AuthReadiness health check, HTTP 429 rate limiting (`Retry-After`) for OIDC/SAML servlets, and scheduled background housekeeping for expired Auth/MFA/SSO DB rows.
- **Epic `#8960` (Visual Item / Page / Template Editor — Spec 998):** 5 slices (`#9843`–`#9847`) — orphan/unused assets inspector & cleanup, server-authoritative asset-widget drop criteria, Active Assembly inline rich-text extended formatting & tables, inline rich-text raw HTML / Percussion variable / template insertion, and page migration empty-widget banner & clear action.
- **Epic `#4530` (Content Explorer):** 3 slices (`#9848`–`#9850`) — Folder Security Panel `USER`/`ROLE` selector & directory picker, URL deep-linking & browser history sync (`?path=`, `?view=`, `?search=`, `?panel=`), and `BulkPublishDialog` with lock preflight and per-item report.
- **Epic `#1690` (Developer Module):** 1 slice (`#9851`) — `isCanonical` write support (`canonicalSpecified` marker + `SitesAdaptor.applyWritableFields`) & `SiteDetailPanel` UI parity.

## Out of Scope / Non-Goals
- No production source files or agent rules modified in this draft PR.
- Does not duplicate any open issue, closed/merged PR, or open PR (`#9825`, `#9828`, `#9830`–`#9835`, `#9670`, `#9715`, `#9807`).
- Does not convert human-gated QA/UAT/linguistic tasks into autonomous coding slices.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
