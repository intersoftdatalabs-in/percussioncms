# Proposal — `refill-20270101-config-auth-visual-explorer-parity`

**Date:** 2027-01-01
**Baseline `origin/main`:** `14afaa1b70` (`fix(configcatalog): last-modified metadata and explicit clear-secret (#9797) (#9893)`)
**Actionable product backlog before refill:** 6
**Issues filed:** **18** (`#9905`–`#9922`) — milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`.

## Why
With the actionable product backlog down to 6 items and rapid merges across Configuration Catalog (`#9029`), Enterprise Authentication (`#8977`), Visual Editor (`#8960`), Content Explorer (`#4530`), and Developer Workbench (`#1690`), we audited all five open non-blocked epics directly against `origin/main` (`14afaa1b70`), reconciled prior refill drafts and open PRs, and filed 18 cohesive **FAT vertical slices** (backend/API + UI + unit/Playwright tests + `product-docs/8.2/`).

## Summary of Filed Slices

| Epic | Count | Issues | Focus |
|---|---:|---|---|
| `#9029` Configuration Catalog | 4 | `#9905`–`#9908` | Multi-key/secondary 409 concurrency, `audit-log.properties` & `startupProcessManager.properties` writable promotion, CSV round-trip import & snapshot export format picker, facet filtering (`secret`, `restartRequired`, `type`) |
| `#8977` Enterprise Authentication | 4 | `#9909`–`#9912` | Self-service active SSO sessions & sign-out everywhere, SCIM token in-place rotate & metadata edit, provider-scoped SSO session kill switch, step-up MFA on self-service SSO account unlink |
| `#8960` Visual Editor (Spec 998) | 4 | `#9913`–`#9916` | Inline rich-text Word/Office paste cleanup, alignment/indent/code parity, inline rich-text undo/redo history stack, Design Manager `UnassignedPagesPanel` |
| `#4530` Content Explorer | 4 | `#9917`–`#9920` | `SearchPanel` structured filters & date-range backend, multi-file upload dialog with progress/cancel/retry/conflict, Recycle Bin restore-to-alternate-location, server-backed UI preferences sync |
| `#1690` Developer Module | 2 | `#9921`–`#9922` | `SiteDetailPanel` `canonicalDist` & `canonicalReplace` write parity, `SlotDetailPanel` `slotLayout` & `slotStyles` editor parity |

## Non-Goals
- No production source files were modified by this refill.
- No duplicate filing of open PRs (`#9892`–`#9904`), open refill drafts (`#9807`, `#9852`), or human-gated spec tasks (`specs/989`, `992`, `997`, `998`).
- Full audit trail, verified metrics, excluded candidates, and intentionally deferred items are recorded in [`analysis.md`](./analysis.md).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
