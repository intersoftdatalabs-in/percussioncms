# Refill analysis — 2026-12-20 (explorer-developer)

Audit trail for the 2026-12-20 automated backlog refill (runner: `agy`
`gemini-helium-medium`, deficit 18 at product=4 / debt=8). Written so the
next refill can reconcile this draft against `origin/main` instead of
re-auditing from zero. The run summary is in the host log
`~/.cache/night-issue-prs/night-refill.log` (entry `deficit=18`,
start epoch 1797750836).

## Parent epic audit

- `#4530` (Content Explorer): all 3 `## Planned children` bullets already
  struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` /
  `#6580`). Functional spec tasks across `specs/009`, `989`, `990`, `992`,
  `993`, `995`, `996`, `2400` and the unified-ui plan are shipped on
  `origin/main`; remaining items are human QA/UAT sign-offs or the
  ActionMenu/i18n/catalog gaps filed below.
- `#1690` (Developer module): no `## Planned children` section. Feature
  specs largely shipped (`specs/997` gap-matrix zero `Missing`,
  CD-01–CD-19 shipped, Data Pipeline slices A–D shipped); remaining
  genuine items were `REST-GAPS-01` DTO migration, `UI-TABLE-01` raw-table
  residuals, and stale doc/tracker reconciliation — filed below.

## Dedupe verdicts (considered, not re-filed)

- `perc.ui.explorer@*` non-en translations: already covered by open
  `#8079` / `#8486` / `#8487` — excluded. Verified directly: only 3/1131
  keys missing, not filed as a separate slice.
- `importTemplate.jsp` / `build:legacy` retirement: covered by open
  `#8077` — excluded.
- Human-only gates excluded: `992` T084/T087/T090, `997` T009/T011,
  `989` T056a/T056c (QA/UAT/GA sign-off, not agent slices).
- Verified TMX gaps filed instead: `perc.ui.assembly@*` 117/121 missing,
  `perc.ui.editor@*` 520/658 missing (counts taken from `CmsUi.tmx`).

## Filed slices (13 of deficit 18; remainder intentionally not padded)

Parent `#4530`:

1. #8644 — `POST /rest/actions/find/transitions` + `ActionMenuAdaptor.findAllowedTransitions`
2. #8645 — honor `contentIds`/folder scope in `findAllowedContentTypes`
3. #8646 — implement `ActionMenuResource.loadActions(List<Guid>)` stub
4. #8647 — Active Assembly i18n: 117 missing `perc.ui.assembly@*` keys + parity test
5. #8648 — Content Editor i18n: 520 missing `perc.ui.editor@*` keys + parity test
6. #8649 — product-docs: dedicated Content Editor & Active Assembly pages
7. #8650 — Explorer QA: un-skip `contentExplorer.spec.js` known-bug tests + H2 fixtures

Parent `#1690`:

8. #8651 — `REST-GAPS-01` (A): 5 Core/Content & System DTOs to structured `List<DesignGap>`
9. #8652 — `REST-GAPS-01` (B): 5 Pipelines/Apps/Relationships/UI DTOs
10. #8653 — `UI-TABLE-01` (A): `PipelineDetailPanel` → `SimpleCatalogTable`
11. #8654 — `UI-TABLE-01` (B): Assembly & UI-Element panels → `SimpleCatalogTable`
12. #8655 — `UI-TABLE-01` (C): Content, Security & Workflow panels → `SimpleCatalogTable`
13. #8656 — stale docs/trackers reconciliation (`008`, `992`, `996`, pipeline runtime map, content-type API gaps)

Note: the auditor labeled #8651–#8655 `tech-debt` in addition to `p2`;
triage therefore classes them DEBT. #8644–#8650 and #8656 are PRODUCT.

## Reconciliation instructions for the next refill

1. For each filed issue above, check whether it closed/merged; strike the
   matching `tasks.md` items here rather than re-filing.
2. Re-verify TMX counts from `CmsUi.tmx` before re-filing any i18n slice
   (#8079/#8486/#8487 batches may have landed in the meantime).
3. Re-check ActionMenu stubs (`loadActions`, `findAllowedTransitions`)
   against `rest` sources — several were stubs at audit time.
4. Any slice here still open and unassigned is dedupe evidence — link,
   don't duplicate.
