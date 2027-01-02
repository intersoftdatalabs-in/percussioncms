# Proposal — `refill-20270101-config-auth-visual-dev`

**Date:** 2027-01-01 (UTC; local 2026-12-31)
**Baseline `origin/main`:** `f3b070f89c` (`test(system): restore PSHibernateInterceptorTest hermetically on H2 harness (#9760) (#9790)`)
**Actionable product backlog before refill:** 11
**Target refill:** up to 13 FAT vertical-slice GitHub issues (`#9794`–`#9806`)

## Why
Following the merge of prior refill slices across Configuration Catalog (`#9702`, `#9703`, `#9653`–`#9656`), Enterprise Auth (`#9564`, `#9705`–`#9708`, `#9777`), Visual Editor (`#9585`, `#9586`, `#9589`, `#9601`, `#9661`–`#9663`), Content Explorer (`#9666`–`#9668`, `#9712`, `#9713`), and System test restoration (`#9669`, `#9759`, `#9760`), the actionable product backlog dropped to 11.

This refill adds 13 cohesive, backend-to-UI-to-test-to-docs FAT vertical slices spanning all 5 open non-blocked epics:
- **Epic `#9029` (Configuration Management UI, 4 slices):** `#9794`–`#9797`
- **Epic `#8977` (Enterprise Authentication, 3 slices):** `#9798`–`#9800`
- **Epic `#8960` (Visual Item / Page / Template Editor, 3 slices):** `#9801`–`#9803`
- **Epic `#4530` (Content Explorer, 2 slices):** `#9804`–`#9805`
- **Epic `#1690` (Developer Module, 1 slice):** `#9806`

## Scope
Docs-only OpenSpec refill draft (`proposal.md`, `design.md`, `tasks.md`, `analysis.md`). No production source files, rule files, or tests are modified by this change.

## Non-Goals
- No duplication of open/in-progress issues or PRs (including PR `#9715`, PR `#9670`, `#9704`, `#9761`, `#9780`, `#9568`, `#9569`, `#9657`–`#9659`, `#9709`–`#9711`, `#9714`, `#8486`, `#8487`, `#9451`, `#9636`).
- No re-filing of already-shipped items (e.g., SCIM dual-token overlap rotation `#9239`, WebAuthn `userHandle` cross-check `#9565`, `SsoIdpSection` SAML claim-mapping dry-run `#9564`).
- No filler tickets for human-QA-gated spec tasks (`specs/989`, `992`, `997`, `998`, `unified-ui-plan.md:122`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
