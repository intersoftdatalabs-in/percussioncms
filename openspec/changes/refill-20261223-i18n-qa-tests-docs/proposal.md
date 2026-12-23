# Proposal: OpenSpec Backlog Refill — 2026-12-23 (`i18n`, `qa`, `tests`, `docs`)

- **Repository:** `intersoftdatalabs-in/percussioncms`
- **Baseline:** `origin/main` @ `8083917cba` (`fix(perc-i18n): backfill perc.ui.editor A-M translations across 21 locales (#8888) (#8944)`)
- **Active GH identity:** `natechadwick-intsof`
- **Parent epics:** `#4530` (Content Explorer — next product increments), `#1690` (Developer module — post-P0 follow-ons)
- **Actionable product backlog prior to refill:** 14
- **Target refill count:** up to 10 FAT vertical-slice issues
- **Issues filed:** **10** (`#8949`–`#8958`)

## Why

The 7 prior refill drafts (`refill-20261218-*` through `refill-20261222-*`) have been heavily burned down: **6 of 7** drafts are 100% closed, and `refill-20261222-i18n-tests-qa-docs` is **8/15 closed** (`#8888`, `#8896`–`#8902` merged). A fresh audit against `origin/main` (`8083917cba`) surfaced real, uncovered, non-blocked gaps across four areas:

1. **TMX residual & inline JSX i18n (`#8949`, `#8950`):** 10 uncovered `perc.ui.editor@` non-N–Z keys (0/21), 8 uncovered empty-`<seg>` TUs in `CmsUi.tmx`, a mixed English/French `SystemResources.tmx` `fr` segment, no catalog-wide empty-`<seg>` integrity check, and remaining hardcoded English JSX text inside Publishing/Admin/WorkflowAdmin panels (`ContextsPanel`, `LogsSection`, `SiteDesignPanel`, `TasksSection`, etc.).
2. **WebUI unit test & product-doc closure (`#8951`–`#8954`):** 5 zero-ref auth pages + 3 zero-ref profile components alongside missing end-user walkthrough sections in `authentication-mfa.md`; 6 active non-panel components/hook/API without dedicated tests (plus `Dashboard.tsx:347` `console.log` and `TemplateDetailDrawer.tsx` triage); 10 untested `contentExplorer/*.ts` helpers + 2 subcomponents; and Developer `slotLists.ts` (15 prod callers, 0 test refs) + 3 APIs + 5 helpers.
3. **Playwright QA hardening & coverage (`#8955`–`#8957`):** 3 tautological/simulated `us8-edge-cases-*.spec.js` specs, uncovered Content Explorer/Publishing dialogs & panels (plus 49-line `siteOperations.spec.js`), and 4 uncovered Developer Workbench editors/panels.
4. **Design SPA QA + docs/tracker closure (`#8958`):** 4 uncovered Design dialogs/panels in Playwright, 3 REST `@Path` resources absent from `developer/rest.md`, and 4 stale references in `docs/ai-generated/tasks/#000-unified-ui-plan/`.

## Non-Goals

- Do not re-file any slice already covered by open issues (`#8079`, `#8486`, `#8487`, `#8781`, `#8889`–`#8895`, `#8923`, `#8932`–`#8935`, `#8941`–`#8943`).
- Do not touch blocked issues (`#1794`, `#6859`, `#7499`, `#8077`) or human/QA/GA-gated items in `specs/989`, `992`, `997`, or `unified-ui-plan.md:122`.
- Do not modify production source files in this refill draft PR.

> Co-Authored by Antigravity CLI using Gemini 4 Neon (Medium) with agent Antigravity.
