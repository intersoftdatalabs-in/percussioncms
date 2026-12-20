# OpenSpec Refill Proposal: Content Explorer (#4530) & Developer Module (#1690)

- **Date:** 2026-12-20
- **Baseline:** `origin/main` (`2ee8cd852d`)
- **Actionable product backlog before refill:** 4
- **Slices proposed:** 13 genuine, unblocked, non-duplicate FAT vertical slices (up to 18 target; stopped at 13 to avoid filler)

## Summary

A full audit of `#4530` (Content Explorer / Content Editor / Active Assembly / Publishing) and `#1690` (Developer module — post-P0 follow-ons) against `origin/main` confirmed that most originally tracked feature specs are already implemented:

- **Already shipped on `origin/main`:** `specs/008-dce-phase3-action-depth/tasks.md` (100% checked), `specs/009-content-explorer-increments/tasks.md` (100%), `specs/990-unified-publishing-ui/tasks.md` (100%), `specs/993-workflow-admin-react-ui/tasks.md` (100%), `specs/995-react-content-editor/tasks.md` (100%), `specs/996-react-active-assembly/tasks.md` (100%; Assembly Compare #8117 and RichTextToolbar #8118 shipped), `specs/997-developer-workbench-parity` (0 `Missing` rows), `docs/ai-generated/tasks/developer-module-p0/content-type-api-gaps.md` (items 1–11 done), and `docs/developer-module/data-pipeline-engine-inventory.md` (Slices A–D shipped).
- **Parent epic `#4530` `## Planned children`:** All 3 bullets are already struck through as done (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- **Excluded duplicates / blocked / human-only items:**
  - `perc.ui.explorer@*` non-en translation backfill (open `#8079`, `#8486`, `#8487`) — only 3 keys are missing from `CmsUi.tmx` (`src=1131`, `in_tmx=1128`).
  - `importTemplate.jsp` / legacy `build:legacy` retirement (open, blocked `#8077`).
  - `specs/992` `T084`/`T087`/`T090` (`#6093`, `#6148`, `#6149`), `specs/997` `T009`/`T011`, `specs/989` `T056a`/`T056c` — human QA / sign-off gates, not coding PRs.

## Genuine Remaining Vertical Slices

### Epic #4530 (Content Explorer / Content Editor / Active Assembly) — 7 slices
1. Implement `POST /rest/actions/find/transitions` & `ActionMenuAdaptor.findAllowedTransitions`
2. Honor `contentIds` / folder scope in `ActionMenuAdaptor.findAllowedContentTypes`
3. Implement `ActionMenuResource.loadActions(List<Guid>)` stub
4. Active Assembly i18n: Catalog 117 missing `perc.ui.assembly@*` keys in `CmsUi.tmx` + parity test
5. Content Editor i18n: Catalog 520 missing `perc.ui.editor@*` keys in `CmsUi.tmx` + parity test
6. Product docs: Dedicated Content Editor & Active Assembly pages under `product-docs/8.2/admin/`
7. Explorer QA: Un-skip `contentExplorer.spec.js` known-bug tests & seed deterministic H2 Inbox/Preview fixtures

### Epic #1690 (Developer Module — Post-P0 Follow-Ons) — 6 slices
8. `REST-GAPS-01` completion (A): Migrate 5 Core/Content & System DTOs to structured `List<DesignGap>`
9. `REST-GAPS-01` completion (B): Migrate 5 Pipelines/Apps/Relationships/UI DTOs to structured `List<DesignGap>`
10. `UI-TABLE-01` residual (A): Convert raw tables in `PipelineDetailPanel` to `SimpleCatalogTable`
11. `UI-TABLE-01` residual (B): Convert raw tables in Assembly & UI-Element Developer panels to `SimpleCatalogTable`
12. `UI-TABLE-01` residual (C): Convert raw tables in Content, Security & Workflow Developer panels to `SimpleCatalogTable`
13. Developer & Spec Hygiene: Reconcile stale docs/trackers (`008`, `992`, `996`, pipeline runtime map, content-type API gaps) with `origin/main`

## Scope Boundaries

- No production source edits in this refill.
- No rule-file (`AGENTS.md`, skills, workflows) edits or commits.
- All issues filed unassigned, unblocked, `p2`, milestone `8.2`, labeled `backlog-refill`.
