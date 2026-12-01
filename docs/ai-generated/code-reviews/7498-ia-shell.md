# Code review — #7498 IA shell (different-model review + self-check)

- **Issue:** #7498 (`[1690/IA-shell]` 3-pane Developer shell + density tokens)
- **Branch:** `fix/issue-7498-ia-shell`; base `origin/main@a201f54d38`
- **Reviewer:** `codex review --base origin/main -c model_reasoning_effort=medium`
  (sanitized via `scripts/sanitize-erlang-review.py`; raw output withheld)
- **Verdict:** no P0/P1. 5× P2, all fixed in-seat with tests (see below).
  No P2/P3 residuals filed — nothing left unaddressed.

## Findings and dispositions

1. **P2 — focus-return used `document.activeElement` instead of
   `relatedTarget`.** Fixed: `captureFocusReturn` now prefers the focus
   event's `relatedTarget` (correct for Tab/click entry), falling back to
   the old containment check. Test dispatches `focusIn` with
   `relatedTarget` (`DeveloperDomainTree.test.tsx`).
2. **P2 — tree shortcuts hijacked filter-input keys (Home/End/arrows).**
   Fixed: `handleTreeKeyDown` returns early for `INPUT`/`TEXTAREA`/`SELECT`
   targets so the domain filter keeps native editing. Covered by the new
   "leaves filter-input editing keys alone" test.
3. **P2 — section panel lost its accessible name** (`aria-labelledby`
   pointed at a testid with no matching `id`). Fixed both ways: tree items
   now carry `id="tab-developer-<section>"` (exact legacy contract) AND the
   panel is labelled by the always-visible toolbar title
   (`developer-shell-section-title`), which survives domain filtering.
   Covered by the new "labels the section panel" test.
4. **P2 — fixed 240/280px sidebars could squeeze the catalog to zero.**
   Fixed: center column `minmax(320px, 1fr)` with `overflow-x: auto` on the
   panes container (scroll instead of clip on narrow/zoomed displays).
5. **P2 — density control didn't reach catalog rows** (`cellPadding` /
   `sectionGap` unconsumed). Fixed: `SimpleCatalogTable` consumes
   `--perc-catalog-cell-padding` / `--perc-catalog-font-size` with fallbacks
   identical to the old values (no visual change for existing consumers);
   the shell sets both vars per density. Covered by the CSS-var assertion
   in `DeveloperShell.iaShell.test.tsx`.

## Verification

- `cd WebUI && ../mvnw clean install` → **BUILD SUCCESS**; Surefire 84/0;
  Vitest full suite green (1041 files).
- Focused: `DeveloperDomainTree` (7) + `DeveloperShell.iaShell` (6) +
  `developerDomains` (4) + `DeveloperShell` (44) + `CatalogTable` — all pass.
- Playwright `developer-ia-shell.spec.js` landed (tree keyboard, filter,
  density, navigator slot, axe gate + live-proof screenshot). Live run
  deferred: the night loop held the only H2 QA cell (`qa-rebuild-chain`
  for #7492) during this seat — spec runs in CI / next cell window.
- product-docs: new `8.2/developer/shell-ia.md` + index link.
- No sibling-seat files touched (DatabaseExplorer/Problems/ObjectSorter
  render only as placeholder slots). No rule/skill/workflow docs touched.
- New files carry 2026 Intersoft headers. No hardcoded path separators
  (TS/CSS only; no FS I/O in this change).

## Incidents

- A stray `node_modules/node_modules` symlink (created by an in-seat
  `ln -s` probe) poisoned Vite resolution (duplicate React, null
  dispatcher, 49 phantom failures). Removed; root-caused, not code.
- A foreign uncommitted change to
  `projects/sitemanage/.../PipelinesAdaptor.java` (pipeline updater
  QUERY→UPDATE kind promotion, refs #7464) appeared in this worktree
  without seat action. It is NOT part of this change: preserved verbatim
  in `stash@{FOREIGN-NOT-MINE-…}` — owner should check `git stash list`
  in work-7498 before that stash expires.
