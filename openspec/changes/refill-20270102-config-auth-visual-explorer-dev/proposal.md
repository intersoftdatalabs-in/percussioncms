# Proposal: Backlog Refill 2027-01-02 (`#9029`, `#8977`, `#8960`, `#4530`, `#1690`)

## Context
- **Repository:** `intersoftdatalabs-in/percussioncms`
- **Audited baseline:** `origin/main` at `2212d63dc4` (`2027-01-02`)
- **Actionable product backlog prior to refill:** 7
- **Target refill count:** up to 17 FAT vertical-slice GitHub issues (backend + UI + unit/Playwright tests + `product-docs`)
- **Filed issues:** `#9948`–`#9964` (17 issues, `--milestone 8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`)

## Why
After reconciling prior refill drafts (`openspec/changes/refill-*/`), `specs/*/tasks.md`, `docs/ai-generated/tasks/#000-unified-ui-plan/`, open issues/PRs, and recent merges on `origin/main`, 17 genuine, disjoint, high-value vertical-slice gaps remain across the 5 open non-blocked epics:

1. **Epic `#9029` (Configuration Management UI) — 3 slices (`#9948`–`#9950`):**
   5 live config files (`rxworkflow.properties`, `Navigation.properties`, `dispatcher.properties`, `rxW2Ktidy.properties`, `rxW2KserverPageTags.xml`) have zero catalog discovery; live-vs-on-disk drift detection (`#9838`) does not yet cover writable CMS `log4j2.xml` logger levels (`#9836`); and rotated audit archives (`configuration-catalog-audit-rotated.jsonl`) cannot be inspected/exported or jumped from audit rows back to `CatalogDetailPanel`.
2. **Epic `#8977` (Enterprise Authentication — SSO & Passkeys) — 4 slices (`#9951`–`#9954`):**
   Users/admins lack single-session SSO revocation (only `revoke-all` exists); 3 SAML 2.0 `NameIDFormat` URNs (`kerberos`, `X509SubjectName`, `WindowsDomainQualifiedName`) are defined but rejected on save; SAML `AuthnRequest` lacks `IsPassive` and `RequestedAuthnContext` `Comparison` controls; and OIDC lacks `amr` enforcement and `login_hint` / `ui_locales` passthrough on `origin/main`.
3. **Epic `#8960` (Visual Item / Page / Template Editor — Spec 998) — 4 slices (`#9955`–`#9958`):**
   `PSWebResourcesRestService` (`/webresources`) has zero React UI consumers; Active Assembly inline rich-text lacks text/highlight color, clear style, and named anchors present in TipTap; `GET /theme/customstyles` is only rendered read-only in `ThemeManagementPanel` (not wired into editors); and `ThemeManagementPanel` CSS view is read-only with no `PUT /theme/css/{name}` save endpoint.
4. **Epic `#4530` (Content Explorer & Unified UI Plan) — 3 slices (`#9959`–`#9961`):**
   Home Dashboard mutations are session-local only (never persisted via `PSDashboardService`); Explorer Clipboard is ephemeral in-memory state with no per-item remove or append/merge; and Favorites supports pages only while Recent items is `localStorage`-only.
5. **Epic `#1690` (Developer Module — Post-P0 Follow-Ons) — 3 slices (`#9962`–`#9964`):**
   `PipelineDetailPanel` renders a hard-coded deferred banner for validation/problems diagnostics; `SiteDetailPanel` omits `folderRoot` (already writable on backend) and `managedNavigation` (already read-populated); and `RelationshipTypeAdaptor.copyConfig` omits `PSProcessCheck` (`processChecks`).

## Non-Goals / Excluded
- No production code edits in this refill draft.
- Excluded all currently open issues (notably `#9905`–`#9922`, `#9874`, `#9837`, `#9823`, `#9821`, `#9706`, `#8985`, `#8975`, `#8971`, `#9932`, `#9937`).
- Dropped Active Assembly Table Merge/Split & Caption Parity because open issue `#9874` (PR `#9900`) already covers it.
- Deferred smaller read-only metadata slices (`ContentTypeDetail.editorUrl`, `ActionMenu.parentId`) and human/QA-gated tasks to stay within the 17-slice cap.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
