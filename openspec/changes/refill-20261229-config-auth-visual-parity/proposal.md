# Proposal — `refill-20261229-config-auth-visual-parity`

**Date:** 2026-12-29
**Baseline `origin/main`:** `023d4af2de` (`fix(developer): add DisplayFormat properties editor and invalid-folder warning (#9409) (#9458)`)
**Actionable Backlog Before Refill:** 10
**Target Refill Count:** Up to 14 FAT vertical-slice issues
**Filed Issues:** **10** (`#9480`–`#9489`) — stopped at 10 genuine, zero-overlap slices rather than inventing filler.

## Summary
This backlog refill audits the 5 open non-blocked epics (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`), all 24 `specs/*/tasks.md`, prior committed and open refill drafts (`openspec/changes/refill-*/` and open PR `#9411`), `docs/ai-generated/tasks/#000-unified-ui-plan/`, TMX completeness, WebUI hygiene, and repo-wide `@Disabled` / `@Ignore` debt directly against `origin/main` (`023d4af2de`).

## Filed Slices (`#9480`–`#9489`)

### Epic `#9029` — Centralized Admin & Developer Configuration Management UI
1. `#9480` — Read-Only Discovery for DTS & CMS Secure Webapp `conf/perc` and `WEB-INF` Properties (with Secret Masking)
2. `#9481` — Configuration Catalog: One-Click Reset to Default Action, `RESET` Audit Event & Null-Byte List Validation
3. `#9482` — Configuration Catalog: Server-Driven Facets & Server-Side Browse Filtering
4. `#9483` — Configuration Catalog: Schema-Driven Multi-Token / Chip Editor for List Keys

### Epic `#8977` — Enterprise Authentication (SSO OIDC / SAML 2.0, Passkeys, SCIM 2.0)
5. `#9484` — AuthReadiness: SAML SP Certificate Expiry & Scheduled Metadata-Refresh Health Checks
6. `#9485` — SAML Manual Binding Selection (Redirect/POST) & Primary SP Signing Keypair Clear Lifecycle
7. `#9486` — SCIM 2.0 RFC 7644 Completeness: `If-None-Match` (304) & Mutation `attributes`/`excludedAttributes` Projection

### Epic `#8960` — Visual Item / Page / Template Editor (CM1 Parity) — Spec 998
8. `#9487` — Visual Canvas: Wire `host/select`, `host/hover` & `host/viewport` Envelopes in `canvasSenderBridge.ts`
9. `#9488` — Visual Editor (`AssemblyHost`): Unlocked-Region Widget Properties & CSS-Class Inspector
10. `#9489` — Template Layout Editor (`design/`): Widget Duplicate & Copy/Paste with Shortcuts & Undo/Redo

## Non-Goals / Excluded
- No production code modified in this refill draft PR.
- Developer Workbench (`#1690`) DTO parity is essentially exhausted on `origin/main` after `#9359`, `#9360`, `#9407`, `#9408`, `#9410`, and `#9458` (`#9409`).
- All 8 unchecked `specs/*/tasks.md` items and the 1 unchecked `#000-unified-ui-plan` item remain human QA / release-manager gates.
- Existing open work is never duplicated (see `analysis.md` Section 5 for the full dedupe table).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
