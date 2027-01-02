# Proposal — `refill-20261231-config-auth-visual-explorer`

**Date:** 2026-12-31
**Baseline `origin/main`:** `38c057e92b` (`fix(perc-i18n): backfill batch-A explorer translations, slice 6 (#8486) (#9690)`)
**Actionable product backlog before refill:** 11
**Issues filed:** **13** (`#9702`–`#9714`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

## Summary of Vertical Slices
- **Epic `#9029` (3 slices — `#9702`–`#9704`):** File-wide rollback correctness, per-source-file write lock, affected-keys preview & in-app confirmation (+ `writeBusy` disable and `scope="col"` fix); selective import row exclusion & changed-only diff filtering; pending-restart cluster inspection & Admin-only audited clear.
- **Epic `#8977` (4 slices — `#9705`–`#9708`):** HA/clustered DB-backed persistence for SCIM stores (`ScimConfigStore`, `ScimDeactivationStore`, `ScimResourceMetadataStore`); HA/clustered DB-backed persistence for SSO account links (`SsoAccountLinkService`); recent-MFA step-up enforcement (`HTTP 428` + `InlineStepUpPrompt`) on Admin SSO IdP & SCIM mutations; SCIM 2.0 rate limiting (`IPSAuthRateLimiter`, RFC 7644 `429` + `Retry-After`) & single-load `authenticate()`.
- **Epic `#8960` (3 slices — `#9709`–`#9711`):** Page template usage/impact check (`pagesByTemplate`) & pre-delete affected-pages warning; Assembly Compare responsive viewport switcher (Rendered tab) & XSS-safe inline token diff (Fields tab); Page Region Overrides column span (`hspan_1`–`hspan_12`) select & `Alt+[`/`Alt+]` keyboard resize.
- **Epic `#4530` (3 slices — `#9712`–`#9714`):** Explorer List Columns durable per-user persistence & `DELETE` reset-to-default; Search & View Results sort/page-size controls & Select-All / Clear Selection; ActionToolbar dropdown character type-ahead & `ContentExplorerShell` global keyboard shortcuts (`Ctrl+F`, `F2`, `F5`, `Delete`).

## Out of Scope / Not Duplicated
- All open issues and PRs at audit time (`#9564`–`#9569`, `#9571`, `#9614`/PR `#9695`, `#9616`, `#9624`, `#9625`, `#9636`, `#9644`/PR `#9694`, `#9646`, `#9648`, `#9651`, `#9656`/PR `#9697`, `#9657`–`#9659`, `#9660`/PR `#9688`, `#9663`–`#9665`, `#9669`, `#8486`, `#8487`, `#9451`, `#9700`, `#9701`, `#8971`, `#8975`, `#8985`, `#9039`, `#9300`, `#6093`, PR `#9670`, PR `#9671`, PR `#9685`).
- Epic `#1690` (Developer module) — zero `Missing` rows remain in `specs/997-developer-workbench-parity/contracts/gap-matrix.md`.
- All 8 human-QA / UAT / release-manager gated `specs/*/tasks.md` items and `docs/ai-generated/tasks/#000-unified-ui-plan/unified-ui-plan.md:122`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
