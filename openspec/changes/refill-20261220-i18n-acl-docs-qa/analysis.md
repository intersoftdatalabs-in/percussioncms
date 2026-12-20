# Refill analysis — 2026-12-20 (i18n-acl-docs-qa)

Audit trail for the 2026-12-20 automated backlog refill against `origin/main` @ `444f365a72` (backlog=5, target cap=18, filed=14, 0 open PRs at audit time). Written for a future auditor with no other context — reconcile this draft and `refill-20261220-explorer-developer/` against `origin/main` before filing anything new.

## Prior refill reconciliation (`origin/main` @ `444f365a72`)

### `openspec/changes/refill-20261218-explorer-developer-parity/` (untracked in worktree)
All 13 slices (`#8540`–`#8552`) are **already merged** on `origin/main`:
- `#8540` (`7278536f95`, PR `#8553`), `#8541` (`c159e17038`, PR `#8557`), `#8542` (`d8ff14073c`, PR `#8569`), `#8543` (`bddfdf667b`, PR `#8577`), `#8544` (`c50dfb82f4`, PR `#8586`), `#8545` (`f2e3ddc8c1`, PR `#8554`), `#8546` (`2d09a34e71`, PR `#8560`), `#8547` (`9bb6b13fcc`, PR `#8572`), `#8548` (`d7303357f9`, PR `#8580`), `#8549` (`d963830e0d`, PR `#8597`), `#8550` (`f21f5ffb5c`, PR `#8605`), `#8551` (`de15528c61`, PR `#8617`), `#8552` (`3e2106db36`, PR `#8623`).

### `openspec/changes/refill-20261220-explorer-developer/`
- **Merged on `origin/main`:** `#8644` (`150f2e10b4`, PR `#8660`), `#8645` (`00c3b4b838`, PR `#8665`), `#8646` (`7e72c69112`, PR `#8669`), `#8647` (`a4565df83a`, PR `#8670`), `#8655` (`444f365a72`, PR `#8671`), `#8656` (`6c16c3f9a0`, PR `#8668`).
- **Still open (dedupe evidence — NOT re-filed):** `#8648` (`perc.ui.editor@*`, 138/659 in `CmsUi.tmx`), `#8649` (Content Editor & Active Assembly `product-docs/8.2/admin/`), `#8650` (`contentExplorer.spec.js:59,77` skips), `#8651`–`#8652` (`DesignGap` DTO migrations), `#8653`–`#8654` (`SimpleCatalogTable` conversions for remaining 21 raw `<table>` elements across 7 panels).

## Per-epic findings

### Epic `#4530` (Content Explorer — next product increments)
- All 3 `## Planned children` bullets are already struck through (`#7879`, `#7891`, `ScheduleDatesDialog.tsx` / `#4968` / `#6580`).
- `specs/008-dce-phase3-action-depth/tasks.md` and `specs/009-content-explorer-increments/tasks.md`: **0** unchecked tasks.
- `specs/2400-dce-explorer-parity/contracts/gap-matrix.md`: no unfiled agent-actionable product gaps (`Partial` rows are closed-Failed human QA / citation residuals).
- `WebUI/src/main/ts/contentExplorer/**`: **0** `TODO`/`FIXME`/`XXX`/`HACK`/`not implemented`/`coming soon` hits.
- `ActionMenuResource.java`: both `findAllowedTransitions` (`#8644`) and `loadActions(List<Guid>)` (`#8646`, lines `244-255`) are implemented.
- **Real unfiled REST stubs found:** `rest/src/main/java/com/percussion/rest/acls/AclResource.java:277-286` (`POST /community/filter`) and `:291-300` (`GET /community`) return `null` (`// Not implemented`). Filed as `#8673`.

### Epic `#1690` (Developer module — post-P0 follow-ons)
- No `## Planned children` section.
- `docs/developer-module/workbench-functional-inventory.md` §15: all 29 sections in `DeveloperShell.tsx` have dedicated panels (`PlaceholderPanel.tsx` deleted in `#8069`).
- `docs/developer-module/data-pipeline-engine-inventory.md` (§16 Slices A–D) & `PipelinesResource.java`: full CRUD/IR/OpenAPI/execute/tanks/hooks/filterGroup/mapper/binary/tracing/security/pager/cache/export-import shipped. Visual canvas explicitly scoped out.
- `docs/ai-generated/tasks/developer-module-p0/content-type-api-gaps.md`: all 11 recommended items done.
- `WebUI/src/main/ts/developer/**`: **0** `TODO`/`FIXME`/`XXX`/`HACK` or hardcoded disabled buttons; **21** raw `<table>` elements remain after `#8655`/`#8671`, **already covered by open `#8653` (7 in `PipelineDetailPanel.tsx`) and `#8654` (14 in Assembly & UI-Element panels)**.
- Dead i18n keys verified unused in `WebUI/src/main/ts/developer/messages.ts`: 14 `*_GAP_*`/`PLACEHOLDER_*` keys (`:2509`, `:2636-2638`, `:2665`, `:2706-2707`, `:3005`, `:3072`, `:3747`, `:3779`, `:3782`, `:4088`, `:4353-4354`). Bundled into `#8685`.

## Verified TMX counts (`origin/main` @ `444f365a72`)

| File | Total TUs | Dup `tuid` | `supportedlanguage` headers | Active TUV langs |
|---|---:|---:|---:|---|
| `CmsUi.tmx` | 4,186 | 0 | 61 | 23 (`en-us` + 21 core non-en + sparse `fr-ca`: 5) |
| `DeveloperUi.tmx` | 798 | 0 | 61 | 23 (`en-us` + 21 core non-en + sparse `fr-ca`: 28) |
| `SystemResources.tmx` | 645 | 0 | 61 | 23 (all 645 TUs have all 21 core non-en; `fr-ca`: 7) |
| `ResourceBundle.tmx` | 0 | 0 | 23 | 0 |

21 core non-en locales: `ar`, `bn`, `de`, `es`, `fr`, `he`, `hi`, `it`, `ja-jp`, `lou`, `nb`, `nl`, `pl`, `pt`, `ru`, `sv`, `te`, `tr`, `uk`, `zh-cn`, `zh-tw`.
Total WebUI literal scan: 1,079 TS/JS files, 7,347 unique literal `perc.ui.*@*` keys, 108 namespaces, **3,984** literal keys missing across all TMX catalogs.

Key namespace tallies:
- `perc.ui.explorer@*` (`CmsUi.tmx`): 1,130 refs, 1,129 present, **1 missing** (`'perc.ui.explorer@No actions'` at `ActionToolbar.tsx:438`). Filed in `#8676`.
- `perc.ui.assembly@*` (`CmsUi.tmx`): 121 refs, 121 present, **0 missing** (closed by `#8647` / PR `#8670`). All 121 lack non-en TUVs.
- `perc.ui.editor@*` (`CmsUi.tmx`): 659 refs, 138 present, **521 missing** — excluded (open `#8648`).
- `perc.ui.developer@*` (`DeveloperUi.tmx`): 3,178 refs, 690 present, **2,488 missing** (XML-aware; naive regex ~2,503). Filed as `#8680`–`#8683` (4 batches).
- `perc.ui.publish.*` (`CmsUi.tmx`): `modern` (254), `design.editions` (31), `sections.site` (15), `design.contexts` (11), `design.contentLists` (5), `design.site` (5), `server.editor` (5) = **326 missing**. Filed as `#8674`.
- `perc.ui.design.modern` (176) + `perc.ui.architecture.modern` (36) = **212 missing**. Filed as `#8675`.
- `perc.ui.auth.modern` (78) + `perc.ui.profile.modern` (73) + `perc.ui.home.modern` (30) + `perc.ui.explorer@No actions` (1) = **182 missing**. Filed as `#8676`.
- `perc.ui.admin.authreadiness` (41) + `perc.ui.admin` (39) + `perc.ui.admin.variantmigration` (16) + `perc.ui.admin.shell.task.option` (7) + `perc.ui.admin.shell.task` (6) + `perc.ui.admin.tools.consistencychecker` (5) + `perc.ui.users` (21) + `perc.ui.workflow.view` (15) + `perc.ui.workflow.steps.view` (9) + `perc.ui.role.view` (7) + `perc.ui.workflow` (5) + `perc.ui.categories` (10) = **181 missing**. Filed as `#8677`.

## Dedupe verdicts

| Candidate | Verdict |
|---|---|
| `AclResource` `POST /community/filter`, `GET /community` | Filed as `#8673` |
| `perc.ui.publish.*` (326 missing `en-us`) | Filed as `#8674` |
| `perc.ui.design.modern` + `perc.ui.architecture.modern` (212 missing `en-us`) | Filed as `#8675` |
| `perc.ui.auth.modern` + `profile.modern` + `home.modern` + `explorer@No actions` (182 missing) | Filed as `#8676` |
| `perc.ui.admin.*` + `users`/`workflow`/`role`/`categories` (181 missing) | Filed as `#8677` |
| Product docs: LDAP Import, Copy Wizards, Workflow Admin, Scheduled Tasks, `getting-started/index.md` | Filed as `#8678` |
| QA: `explorer-site-create-type-picker.spec.js:222`, `bug-2207-empty-recycling.spec.js:241,310`, Scheduled Tasks & LDAP specs | Filed as `#8679` |
| `perc.ui.developer@*` batches A–D (2,488 missing `en-us`) | Filed as `#8680`–`#8683` |
| Product docs: Auto Translations, Developer Preferences, Community Visibility Navigator, `widget-builder.md` | Filed as `#8684` |
| Developer QA (API Keys, Preferences) + 14 dead `*_GAP_*`/`PLACEHOLDER_*` keys | Filed as `#8685` |
| Unified UI Plan reconciliation & dead JSF/stub cleanup (excludes `#8077`) | Filed as `#8686` |
| `perc.ui.editor@*` (521 missing `en-us`) | Excluded — open `#8648` |
| Content Editor & Active Assembly `product-docs` | Excluded — open `#8649` |
| `contentExplorer.spec.js:59,77` skips | Excluded — open `#8650` |
| Legacy `List<String> designGaps` DTOs | Excluded — open `#8651`–`#8652` |
| 21 remaining raw `<table>` elements in 7 Developer panels | Excluded — open `#8653` (`PipelineDetailPanel`, 7) & `#8654` (Assembly/UI, 14) |
| `perc.ui.explorer@*` non-en backfill | Excluded — open `#8079`, `#8486`, `#8487` |
| `importTemplate.jsp` / `build:legacy` | Excluded — open `#8077` |
| `specs/989` T056a/T056c, `specs/992` T084/T087/T090, `specs/997` T009/T011 | Excluded — human QA/UAT/GA gates |
| `perc.ui.assembly@*` (121/121) & `DeveloperUi.tmx` (364/798) non-en TUV backfill | Intentionally deferred until `en-us` parity lands |
| Small 1–9-key tail namespaces (`perc.ui.dashboard.modern` 9, `contentBrowser` 7, etc.) | Intentionally deferred until larger namespaces land |
| `ActionMenuResource.loadActions` / `findAllowedTransitions` | Already shipped (`#8646` / `#8644`) |
| `refill-20261218-explorer-developer-parity` (`#8540`–`#8552`) | Already shipped on `origin/main` |

## Reconciliation instructions for the next refill

1. Check merge/close status of `#8673`–`#8686` and `#8648`–`#8654` before filing anything new.
2. Re-run an XML-aware TMX parity scan against `CmsUi.tmx` and `DeveloperUi.tmx` on `origin/main` — once `#8680`–`#8683` and `#8674`–`#8677` close, non-en backfill for `perc.ui.assembly@*`, `perc.ui.developer@*`, and the newly cataloged `CmsUi.tmx` namespaces will be the main remaining i18n backlog.
3. Also check if `#8686` and `#8077` left any remaining legacy JSPs (`MetaDataTable.jsp`, `cm/widgets/*`, `cm/testing/*`, `webapp/test/*`).
