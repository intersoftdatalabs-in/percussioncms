# Proposal: Backlog Refill — 2026-12-22 (i18n, Tests, QA & Product Docs)

- **Baseline:** `origin/main` @ `545c8987da` (`test(perc-qa-automation): expand shallow QA specs and tighten brittle skips (#8829) (#8884)`)
- **Open non-blocked epics:** `#4530` (Content Explorer — next product increments), `#1690` (Developer module — post-P0 follow-ons)
- **Prior actionable product backlog:** 9
- **Filed slices:** **15** (`#8888`–`#8902`, milestone `8.2`, `p2`, `backlog-refill`, unassigned, unblocked)

## Why

The previous refill batch (`#8821`–`#8833` + `#8768`–`#8772`) is almost completely drained on `origin/main`: only `#8832` (`perc.ui.design`) and `#8833` (`perc.ui.assembly` + `perc.ui.auth`) remain open alongside the pre-existing `perc.ui.explorer` translation issues (`#8079`, `#8486`, `#8487`). Codebase checks confirm:

- Executable `window.confirm` / `window.alert` / `window.prompt` calls in `WebUI/src/main/ts/`: **0**
- Non-intentional raw `<table>` elements in `WebUI/src/main/ts/`: **0**
- `designGaps?: string[]` / `List<String> designGaps` in `WebUI/src/main/ts/` and `rest/src/main/`: **0**
- Missing `perc.ui.*@*` literal keys across 7,380 distinct keys: **0**
- Real remaining product gaps concentrate in:
  1. **21-locale TMX translation backfills** (`CmsUi.tmx` non-explorer/non-design/non-assembly/non-auth: **1,614** incomplete TUs; `SystemResources.tmx`: **2** `ja-jp` gaps; `DeveloperUi.tmx`: **2,891** incomplete TUs).
  2. **Final WebUI dedicated Vitest coverage** (16 of 282 `*Panel/*Section/*Dialog/*Editor.tsx` components).
  3. **Shallow publishing Playwright specs & Explorer fallback a11y** (3 specs <30 lines; 2 `aria-label` `??` fallback literals).
  4. **Product docs & inventory closure** (`AuthReadinessPanel` undocumented; 3 thin admin guides + 3 thin developer guides; stale `unified-ui-plan.md` / `ui-layer-inventory.md` lines; 10 `*_DESIGN_GAPS` client constants).

## Scope

15 FAT vertical slices split across `#4530` (11 slices) and `#1690` (4 slices). No production source files are edited by this refill PR.

## Out of Scope / Deferred

- `DeveloperUi.tmx` keys starting with `C` (570) and `M`–`Z` (1,310) = **1,880** TUs deferred for the next refill run.
- Existing open i18n issues (`#8079`, `#8486`, `#8487`, `#8832`, `#8833`).
- Human/QA/GA-gated items in `specs/989`, `specs/992`, `specs/997` (`T009`, `T011`), and `unified-ui-plan.md:122` manual smoke sign-off.
- Legacy jQuery Layer 5 removal (`#8077`, blocked) and `sitemanage/src/test/` `@Disabled` backlog (0 in `apibridge|developer|contentexplorer|explorer`).

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
