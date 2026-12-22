# Design: Refill Slices (`refill-20261222-i18n-tests-qa-docs`)

## Partitioning Strategy

### 1. Disjoint `CmsUi.tmx` 21-Locale Partition (`3,166` incomplete TUs on `origin/main`)
Using dotted namespace matching (`prefix == ns || prefix.startsWith(ns + ".")`) against the 21 ship-matrix locales (`ar, bn, de, es, fr, he, hi, it, ja-jp, lou, nb, nl, pl, pt, ru, sv, te, tr, uk, zh-cn, zh-tw`):

- **Excluded (already open):** **1,552** TUs (`perc.ui.explorer*`, `perc.ui.design*` `#8832`, `perc.ui.assembly*` + `perc.ui.auth*` `#8833`).
- **Filed here (disjoint, 0 overlap):** **1,614** TUs across 8 slices (`#8888`–`#8895`), plus the **2** `ja-jp` gaps in `SystemResources.tmx` folded into `#8895`.
- Sum check: `1,552 + 228 + 321 + 292 + 141 + 293 + 147 + 114 + 78 = 3,166` (100% of incomplete `CmsUi.tmx` TUs accounted for).

Each TMX slice requires:
- Non-empty, faithful translations preserving `{0}` placeholders and escaping (Traditional Chinese for `zh-tw`).
- Focused unit test under `modules/perc-i18n/src/test/java/com/percussion/i18n/tmx/` asserting 21-locale completeness for its key set, plus passing `PSTmxCatalogIntegrityTest`.

### 2. `DeveloperUi.tmx` First-Batch Partition (`2,891` incomplete TUs)
- Filed here (first 3 slices, **1,011 TUs**):
  - `#8896`: 23 partial + `#` (12) + `A` (273) + `B` (33) = **341 TUs**
  - `#8897`: `D` (137) + `E` (130) + `F` (68) + `G` (16) = **351 TUs**
  - `#8898`: `H` (18) + `I` (69) + `J` (14) + `K` (14) + `L` (204) = **319 TUs**
- Deferred for next refill (**1,880 TUs**): `C` (570) and `M`–`Z` (1,310).

### 3. Tests, QA Depth, Product Docs & Inventory Hygiene (`#8899`–`#8902`)
- `#8899`: Brings dedicated Vitest coverage for `*Panel/*Section/*Dialog/*Editor.tsx` from **266/282** to **282/282 (100%)** (2 untested `architecture/` dialogs + 14 ref-only components).
- `#8900`: Expands the final 3 shallow (<40-line) publishing Playwright specs (`designInfrastructure`, `statusLogs`, `serverConfig`) and externalizes the final 2 hardcoded English `aria-label` fallbacks (`ActionToolbar.tsx:425`, `ContextMenu.tsx:241`).
- `#8901`: Documents `AuthReadinessPanel` (0 docs), expands 3 thin admin guides (`package-manager.md`, `action-page.md`, `workflow-admin.md`), and fixes stale `unified-ui-plan.md` / `ui-layer-inventory.md` references.
- `#8902`: Expands 3 thin developer guides (`build-source.md`, `nav-slots-manifest.md`, `extensions.md`) and audits/cleans 10 `*_DESIGN_GAPS` client constants in `WebUI/src/main/ts/api/developer/`.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
