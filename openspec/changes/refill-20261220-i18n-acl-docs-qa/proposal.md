# Proposal: Backlog Refill — 2026-12-20 (i18n, ACL REST Stubs, Docs, QA & Legacy Plan Reconciliation)

## Problem

Actionable product backlog dropped to 5 open items after the earlier `refill-20261220-explorer-developer` batch merged 6 of its 13 slices (`#8644`–`#8647`, `#8655`, `#8656`). Core Content Explorer, Developer Workbench, and Data Pipeline functionality is shipped on `origin/main` (`444f365a72`), so the remaining genuine, unfiled gaps are:

1. **Two unimplemented REST stubs** in `AclResource.java` (`POST /community/filter`, `GET /community`).
2. **Large verified `en-us` TMX parity gaps** across `DeveloperUi.tmx` (`perc.ui.developer@*`: 2,488 missing) and `CmsUi.tmx` (`perc.ui.publish.*`: 326, `perc.ui.design.modern` + `perc.ui.architecture.modern`: 212, `perc.ui.auth.modern` + `perc.ui.profile.modern` + `perc.ui.home.modern` + `perc.ui.explorer@No actions`: 182, `perc.ui.admin.*` + `users`/`workflow`/`role`/`categories`: 181).
3. **Missing `product-docs/8.2/` guides** for shipped Admin/Explorer/Developer screens outside `#8649` (LDAP Import, Site/Subfolder Copy Wizards, Workflow Admin umbrella, Scheduled Tasks/Admin Tools, Auto Translations, Developer Preferences, Community Visibility Navigator, thin `widget-builder.md`, and duplicate step `6.` in `getting-started/index.md`).
4. **Playwright QA skip/coverage gaps** outside `#8650` (`explorer-site-create-type-picker.spec.js:222`, retired `bug-2207-empty-recycling.spec.js:241,310`, dedicated specs for Scheduled Tasks/Notifications, LDAP Import, API Keys, Developer Preferences) plus dead `*_GAP_*`/`PLACEHOLDER_*` keys in `developer/messages.ts`.
5. **Stale Unified UI Plan trackers & dead JSF/stub artifacts** (excluding `#8077` `importTemplate.jsp` / `build:legacy`).

## Goal

File **14 genuine, non-overlapping, FAT vertical-slice GitHub issues** (`#8673`–`#8686`) under milestone `8.2`, unassigned, unblocked, `p2`, labeled `backlog-refill`, against parent epics `#4530` (8 slices) and `#1690` (6 slices). No padding or filler slices were created (target cap was 18).

## Out of scope

- Already-open refill issues `#8648` (`perc.ui.editor@*`), `#8649` (Content Editor / Active Assembly product docs), `#8650` (`contentExplorer.spec.js`), `#8651`–`#8652` (`DesignGap` DTO migrations), `#8653`–`#8654` (`SimpleCatalogTable` conversions).
- Non-en TMX backfill for `perc.ui.explorer@*` (open `#8079`, `#8486`, `#8487`).
- `importTemplate.jsp` / `build:legacy` retirement (open `#8077`).
- Human-only QA/UAT/GA sign-off gates (`specs/989` T056a/T056c, `specs/992` T084/T087/T090, `specs/997` T009/T011).
- Non-en TUV backfill for newly cataloged `perc.ui.assembly@*` (121/121) and `DeveloperUi.tmx` (364/798) — deferred until `en-us` parity lands.
