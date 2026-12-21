# Proposal: OpenSpec Backlog Refill (`2026-12-21`, Batch 2)

- **Baseline:** `origin/main` @ `fa185706d8` (includes `#8652` / PR `#8820`)
- **Open epics audited:** `#4530` (`[8.2] Content Explorer — next product increments`), `#1690` (`[8.2] Developer module — post-P0 follow-ons`)
- **Pre-refill actionable backlog:** 11 open items (out of 23 total open issues; 1 open Dependabot PR `#8818`)
- **Filed slices:** **13** FAT vertical-slice GitHub issues (`#8821`–`#8833`, milestone `8.2`, `p2`, `backlog-refill`, unassigned, unblocked)

## Why

The prior refill (`refill-20261221-dialogs-tables-docs-tests`, `#8764`–`#8776`) has already closed **8 of 13** slices (and all 4 earlier drafts are 100% merged on `origin/main`). A fresh audit of `origin/main` @ `fa185706d8` uncovered concrete, non-overlapping product gaps across five themes:

1. **Remaining raw HTML tables** — 5 `<table>` elements in `WebUI/src/main/ts/publishing/components/` outside `#8770`.
2. **Client-side DTO parity** — 4 client-side-only DTOs in `WebUI/src/main/ts/api/developer/types.ts` still using `designGaps?: string[]` after `#8652` migrated all 20 backend DTOs to `List<DesignGap>`.
3. **Hardcoded UI strings** — remaining `aria-label`, `placeholder`, and JSX prose literals across `developer/`, `publishing/`, `admin/`, and `editor/`.
4. **WebUI Vitest & Playwright QA gaps** — 36 untested `*Dialog/*Panel/*Editor.tsx` components across `design/` (8), `editor/` (8), `publishing/` (11), `contentExplorer/` (7), and `workflowAdmin/` (2); plus 7 shallow Playwright specs and brittle `test.skip(true, ...)` gates.
5. **Product docs, tracker hygiene & TMX non-en backfill** — missing `SiteRootBrowser` docs, stale Dojo tables in `ui-layer-inventory.md`, unchecked Wave 1 Home acceptance checklist, 7 thin Developer workbench guides + `T009`, and two 0%/98%-untranslated `CmsUi.tmx` namespaces (`perc.ui.design`, `perc.ui.assembly` + `perc.ui.auth`) across all 21 ship-matrix locales.

## Out of Scope

- Already-open refill issues `#8768`–`#8772` (do not duplicate).
- Already-open `perc.ui.explorer@` translation issues `#8079`, `#8486`, `#8487`.
- Open residual/complexity issues `#8703`, `#8781`, `#8791`, `#8802`, `#8803`, `#8811`, `#8813`, `#8817`.
- Human/release-gate spec items (`T056a`, `T056c`, `T084`, `T087`, `T090`, `T011`).
- Large remaining non-en TMX backfills deferred for future refills (`DeveloperUi.tmx` 2,861 missing-all, `perc.ui.editor` 543, `perc.ui.publish` 423, `perc.ui.admin` 253).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
