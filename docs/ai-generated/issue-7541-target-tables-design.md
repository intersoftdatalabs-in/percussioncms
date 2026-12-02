# #7541 — Design slice: AS-05 DB publishing target tables

**Date**: 2026-12-02
**Type**: Research/design spike (recommendation + implementation plan — no payload change landed)
**Issue**: [#7541](https://github.com/intersoftdatalabs-in/percussioncms/issues/7541)
**Parent**: #7494 (assembly track; epic #1690). #7494 closed via PR #7542 (AS-10 variants read-first).
**Follow-on**: #7572 ([7541 follow-on] AS-05 read-only DB publishing targets from `$db.*` bindings).

## TL;DR (recommendation)

**Read-only-first, zero new persistence (Option A).** There is no
target-table entity to model — classic or modern. The DB publishing path
(`PSDatabaseAssembler`) is **binding-driven**: target database/table names
ride `$db.*` template bindings (`$db.database`, `$db.drivertype`,
`$db.resource`, `$db.origin`, `$db.parent` + child-table expressions) with
the table def expected as the template `source` (emits `<tabledataset>`
for the DB publishing plugin). The modern `TemplateDetail` REST payload
already exposes every binding row read-only, so the implementation slice
is a **derived SPA section** (filter `$db.*` bindings into a "Database
publishing" read-only block in `TemplateDetailPanel`), mirroring the
AS-10 read-first pattern from #7542 — no `PSX_TEMPLATE` migration, no new
REST wire surface, no new persistence model to invent.

**Cache settings (Results Pager page-size/max-pages/sort) split OUT of
AS-05.** The Results Pager is legacy XML-application state
(`PSResultPager` inside `PSDataSet`), not template-model state — there is
nothing on `PSX_TEMPLATE` or `PSAssemblyTemplate` to surface. It rides
the XML-app modernization track, not the template slice.

## Verify-first evidence (tip `origin/main` @ 2026-12-02)

1. **No target-table concept in the modern assembly model.**
   `system/services/src/com/percussion/services/assembly/data/PSAssemblyTemplate.java`
   maps `PSX_TEMPLATE` with columns `TEMPLATE_ID, NAME, LOCATIONPREFIX,
   LOCATIONSUFFIX, ASSEMBLER, ASSEMBLYURL, STYLESHEETNAME, AATYPE,
   OUTPUTFORMAT, PUBLISHWHEN, TEMPLATE_TYPE, MIME_TYPE, GLOBAL_TEMPLATE_USAGE,
   GLOBAL_TEMPLATE` plus bindings (`PSTemplateBinding`) and slots
   (`RXVARIANTSLOTTYPE` join) — zero table-mapping columns or relations.
2. **Zero `targetTables` hits anywhere product-facing.** Repo-wide grep for
   `targettables` (case-insensitive, `.java`/`.ts`/`.tsx`/`.xml`) returns
   only installer schema-migration locals (`PSMigrationValidator`) and
   generic `TableFactory` compare helpers (`RxTables.compareTables`) —
   no model, no REST, no SPA, no product-docs.
3. **Classic DB publishing is binding-driven, not entity-driven.**
   `system/services/src/com/percussion/services/assembly/impl/plugin/PSDatabaseAssembler.java`:
   class doc — "The table def is expected as the `source` of the template";
   JEXL constants `ROW` (`$row`), `DB_PARENT` (`$db.parent`),
   `SYS_TEMPLATE` (`$sys.template`), `DB_DATABASE` (`$db.database`),
   `DB_DRIVERTYPE` (`$db.drivertype`), `DB_RESOURCE` (`$db.resource`),
   `DB_ORIGIN` (`$db.origin`); parent/child table names evaluated per row
   and emitted as `<table name=...>` / `<childtable>` inside
   `<tabledataset>`. Conclusion: the classic "Target Tables" tab content
   for a template IS its `$db.*` bindings + tabledataset source — there is
   no separate classic persistence table to port (publisher/datasource-side
   search also negative: no `PSDbPublishing*`, no `DatabasePublish*`,
   no `getTargetTable/setTargetTable` outside generic table-set helpers).
4. **Modern read surface already carries the raw material.**
   `TemplateAdaptor.mapBindings` exposes every `PSTemplateBinding`
   (execution order, variable, expression) on `TemplateDetail.bindings`;
   the SPA `TemplateDetailPanel` already renders bindings read-only with
   the `designGaps` (`DesignGap[]`) mechanism available for capability
   notes. No REST wire change is required for read-first.
5. **Results Pager is not template state.** `PSResultPager`
   (`system/src/main/java/com/percussion/design/objectstore/PSResultPager.java`)
   is consumed via `PSDataSet`/`PSQueryHandler`/`PSSearchCommandHandler` —
   the legacy content-editor XML-application query path (inventory §11.2),
   unrelated to `PSX_TEMPLATE`/assembly. No template cache-setting columns
   exist to surface.

## Decision matrix (considered, rejected alternatives)

| Option | Verdict | Why |
|--------|---------|-----|
| A. Read-only derived section from `$db.*` bindings (no persistence) | **Recommended** | Zero migration; mirrors merged AS-10 pattern (#7542); covers "where used" (DB-assembler templates are rare — most templates have no `$db.*` bindings and show nothing) |
| B. New `PSX_*` target-table entity + REST CRUD + SPA edit | Rejected for this track | Invents persistence for state that already lives in bindings; schema migration + backfill with no classic source of truth to migrate from; oversized vs "where used" |
| C. Editable `$db.*` bindings in SPA | Deferred | Binding edit surface does not exist yet in the SPA (bindings are read-only in `TemplateDetailPanel`); editable bindings is its own slice that would subsume this — record as follow-on, not this slice |
| D. Bundle Results Pager / cache settings into AS-05 | Rejected (split) | Different subsystem (XML-app query path, not template model); no template state to read |

## Implementation plan (for the follow-on issue)

1. **SPA (WebUI):** in `TemplateDetailPanel` (or a `TemplateDbTargetsSection`
   beside the bindings block), derive from `TemplateDetail.bindings`: rows
   whose variable starts with `$db.` (case-insensitive, strip/keep prefix
   per designGaps display conventions), shown only when ≥1 present;
   otherwise render nothing (not an empty state — most templates are not
   DB-published). Include a one-line note that targets are binding-derived
   (no separate model). Unit tests: derived-section selector tests
   (bindings with/without `$db.*`, casing, empty).
2. **REST/impl:** none required. If reviewers want an explicit capability
   marker, add a static `DesignGap` code (e.g. `TPL_DB_TARGETS_BINDING_DERIVED`)
   — but prefer no wire change; decide in the implementation PR.
3. **Playwright** (`modules/perc-qa-automation/frontend/tests/`,
   mirror `developer-template-variants.spec.js`): H2 QA-mode spec asserting
   the section renders for a fixture template carrying `$db.*` bindings
   and is absent otherwise. Vitest alone is not sufficient (WebUI screen
   rule).
4. **product-docs:** one subsection in
   `product-docs/8.2/admin/developer-templates.md` (peer of the #7542
   variants notes) documenting that DB publishing targets are read from
   template `$db.*` bindings and are read-only in 8.2.
5. **Out of scope:** editable bindings, new persistence, Results Pager /
   cache settings (XML-app track), template import/export (AS-08, separate).

## Still open (not this slice)

- Follow-on implementation issue #7572 (filed by this slice).
- Editable template bindings as a general capability (would subsume C).
- Results Pager / query-cache settings modernization (XML-app track, inventory §11).
- Template import/export (AS-08).

## Verification evidence (this slice)

- Repo-wide `grep -ri targettables` + `getTargetTable/setTargetTable` + `PSDbPublishing*`
  negative as reported above (only installer/TableFactory generic-table hits).
- `PSX_TEMPLATE` column list read directly from `PSAssemblyTemplate.java`
  `@Column` annotations; `PSDatabaseAssembler.java` `$db.*` constants and
  `<tabledataset>` emission read directly from source.
- Docs-only change: no Maven module sources touched, so no `clean install`
  required (per root AGENTS.md pre-PR gate: docs-only → record commands as N/A).
