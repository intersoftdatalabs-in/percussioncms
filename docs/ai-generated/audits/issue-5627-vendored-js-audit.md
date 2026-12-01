<!--
 - Copyright (c) 2026 Intersoft Data Labs, Inc.
 -
 - Licensed under the Apache License, Version 2.0 (the "License");
 - you may not use this file except in compliance with the License.
 - You may obtain a copy of the License at
 -
 -     http://www.apache.org/licenses/LICENSE-2.0
 -
 - Unless required by applicable law or agreed to in writing, software
 - distributed under the License is distributed on an "AS IS" BASIS,
 - WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 -
 - See the License for the specific language governing permissions and
 - limitations under the License.
 -->

# Audit: vendored TS/JS libraries (issue #5627)

Scope: every third-party `.js`/`.ts` asset in the tree that is **not** resolved
from `package.json`/`node_modules` at build time. Excluded: `target/` build
output, `WebUI/war/**` (dual-ship mirror of `WebUI/src/**`), `node_modules`,
first-party CM1 code (`cm/app`, `cm/plugins`, `cm/widgets`, `cm/services`,
`cm/views`, `cm/controllers`, `cm/models`), and `*-apidocs/script-dir`
javadoc assets. All versions below were read from file headers on `origin/main`.

Key context: the new React SPA (`WebUI/src/main/frontend/package.json`) already
consumes npm versions of many of these libraries (jquery ^4.0.0, bootstrap
^5.3.8, datatables.net, handlebars ^4.7.10, moment ^2.31.0, …). The vendored
copies below serve the **classic CM1 UI** (`cm/jslib`, loaded via
`cm/app/includes/common_js.jsp` / `finder_js.jsp`), the **DTS p13n service**
(`p13n-ds/lib-js`, served to site visitors), and the **TinyMCE bundle**
(`modules/perc-tinymce`).

## Cluster A — jQuery core / migrate / UI (classic UI)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `WebUI/src/main/webapp/cm/jslib/profiles/3x/jquery/jquery-3.6.0.js` | 3.6.0 | MIT | classic CM1 (common_js.jsp) | `jquery` (SPA: ^4.0.0) |
| `.../3x/jquery/jquery-migrate-3.3.2.js` | 3.3.2 (2020) | MIT | classic CM1 | `jquery-migrate` (SPA: ^4.0.2) |
| `.../3x/jquery/libraries/jquery-ui/jquery-ui.js` (+css) | 1.13.2 (2022) | MIT | classic CM1 | `jquery-ui` (SPA: ^1.14.1) |
| `WebUI/src/main/webapp/cm/api/lib/jquery-3.6.0.min.js` | 3.6.0 | MIT | CM1 content API pages | `jquery` |
| `WebUI/src/main/webapp/cm/jslib/jquery-ui.js` (root copy) | unknown (header has unbuilt `@VERSION` placeholder) | MIT (assumed) | unknown — resolve or delete | — |

Risk: medium. jQuery 3.6.0 is behind 3.7.x but has no direct CVE; jQuery-UI
1.13.2 is behind 1.14.x. Effort: drop-in npm swap. The root `cm/jslib/jquery-ui.js`
with the `@VERSION` placeholder needs a provenance decision (identify or delete).
Follow-on: **#5660** (filed, linked from #5627).

## Cluster B — Bootstrap 4.6.2 (EOL January 2023)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `.../3x/libraries/bootstrap/js/bootstrap.min.js` + `bootstrap.bundle.min.js` + css | 4.6.2 | MIT | classic CM1 | `bootstrap` (SPA: ^5.3.8) |

Risk: medium-high. Bootstrap 4 is end-of-life (no security fixes since Jan 2023).
Effort: API migration (v4 → v5 has breaking changes). **Usage evidence (Nov
2026, PR #5669 review): the vendored 4.6.2 copy is still live-loaded by the
classic UI** — `cm/app/includes/common_js.jsp:4` (`bootstrap.bundle.js`,
mirrored in `cm/pages/...`) and `cm/app/adminWorkflow.jsp:51,71`
(`bootstrap.min.css`, `bootstrap.bundle.min.js`). The checked-in
`cm/{app,}/assets/js/bootstrap5-compat.js` shim is loaded by **nothing**
(zero JSP/JS references) and no Bootstrap 5 is present on classic pages (BS 5
exists only as the SPA's npm dep). Removal now would break classic pages:
migrate first, then delete. Follow-on: **#5661** (kept as migration).

## Cluster C — Tree widgets: FancyTree 2.38.3 + DynaTree 1.1.0 (EOL)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `.../3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all*.js` | 2.38.3 | MIT | classic CM1 finder/tree | `jquery.fancytree` (SPA: ^2.38.3) |
| `.../3x/jquery/plugins/jquery-dynatree/jquery.dynatree.js` | 1.1.0 (~2014, EOL predecessor of FancyTree) | MIT/GPL dual (MIT option OK) | legacy classic UI | n/a (dead upstream) |

Risk: medium. DynaTree upstream is dead; FancyTree copy matches the npm version
the SPA already uses. **Usage evidence (Nov 2026, PR #5669 review): the finder
itself is migrated** — `cm/widgets/PercFinderTree.js` calls `.fancytree()`
only, and there are **zero `.dynatree(` invocations in WebUI classic source**.
But `jquery.dynatree.js` is still `<script>`-loaded by
`cm/app/includes/finder_js.jsp:3` (mirrored in `cm/pages/...`, included by
adminWorkflow/dashboard/editTemplate/users/webmgt JSPs) — dead-weight include.
One stale caller remains outside WebUI source: the packaged widget artifact
`perc.widget.categoryList/.../widgets/category/js/category.min.js` still calls
`.dynatree(` even though its sibling source
`perc-common-ui-bundle/.../views/PercCategoryListView.js` was already migrated
to `.fancytree("destroy")` (stale "Dynatree" comments remain). **Disposition:
flag the vendored DynaTree copy for removal**; the removal PR must also drop
the `finder_js.jsp` include and rebuild/replace the packaged
`category.min.js`. Effort: retire DynaTree in favor of FancyTree; npm-swap
FancyTree. Follow-on: **#5662** (updated to removal-first).

## Cluster D — jQuery plugin cluster (classic UI)

| Path | Version | License | npm |
|------|---------|---------|-----|
| `.../plugins/jquery-datatables/js/jquery.dataTables.js` (+bootstrap/bulma/foundation/semanticui/jqueryui integrations) | DataTables 1.12.1 | MIT | `datatables.net` (SPA: ^3.1.5) |
| `.../plugins/jquery-form/*` | (header check in follow-on) | MIT/GPL dual | `jquery-form` (SPA: ^4.3.0) |
| `.../plugins/jquery-validation/*` | (header check in follow-on) | MIT | `jquery-validation` (SPA: ^1.21.0) |
| `.../plugins/jquery-jeditable`, `-superfish`, `-timeago`, `-layout`, `-print-this`, `-dropdown`, `-hoverintent`, `-collapser`, `jquery-ui-multiselect-widget`, `-testrunner` | various legacy | MIT/GPL-dual (verify each) | mixed availability — verify per plugin |
| `cm/api/lib/jquery.ba-bbq.min.js` | 1.2.1 (2010) | MIT/GPL dual | dead upstream — remove or replace |
| `cm/api/lib/jquery.slideto.min.js`, `jquery.wiggle.min.js` | ancient | verify | dead upstream — remove or replace |

Risk: medium. Several upstreams are dead (ba-bbq, slideto, wiggle). Effort: mixed
— drop-in swap where npm exists, removal/replacement where it does not.
Follow-on: **#5663**.

## Cluster E — Backbone 1.4.0 + Underscore 1.13.1 + Backgrid (EOL)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `.../3x/libraries/backbone/backbone.js` | 1.4.0 (2019) | MIT | classic CM1 | `backbone` (SPA: ^1.6.0) |
| `.../3x/libraries/underscore/underscore.js` | 1.13.1 | MIT | classic CM1 | `underscore` (SPA: ^1.13.7) |
| `cm/jslib/backgridjs/backgrid.js` (+extensions) | ~0.3.x era (header ©2013; upstream EOL ~2017) | MIT | classic CM1 grids | dead upstream — replace |

Risk: medium. Backgrid upstream is dead. Effort: npm swap for Backbone/Underscore;
Backgrid needs a replacement decision. Follow-on: **#5664**.

## Cluster F — Handlebars 4.0.12 (known CVEs) + 4.7.8

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `.../3x/libraries/handlebars/handlebars-v4.0.12.js` | 4.0.12 | MIT | classic CM1 | `handlebars` (SPA: ^4.7.10) |
| `.../3x/libraries/handlebars/handlebars-v4.7.8.js` | 4.7.8 | MIT | classic CM1 | `handlebars` |

Risk: **high (security)**. Handlebars < 4.7.7 is affected by known template-escape
CVEs (e.g. CVE-2021-20922 and related), fixed in ≥ 4.7.7. **Usage evidence
(Nov 2026, PR #5669 review): `handlebars-v4.0.12.js` (vulnerable) is
live-loaded by `cm/app/includes/common_js.jsp:29`** (mirrored in `cm/pages/`,
i.e. every classic page); sole classic-JS consumer is
`cm/app/js/legacy/views/PercCommonMinuetView.js`
(`Handlebars.compile` + 6 `registerHelper` calls). The
`handlebars-v4.7.8.js` copy (229 KB vs 274 KB) has **zero references anywhere**
— orphaned, flag for removal. Disposition: delete the orphaned 4.7.8 copy,
upgrade the live 4.0.12 path to npm-tracked ≥ 4.7.7. Effort: drop-in swap.
Follow-on: **#5666** (highest classic-UI priority).

## Cluster G — Moment 2.29.4 (upstream maintenance mode / EOL)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `.../3x/libraries/momentjs/moment-with-locales.js` (+plugins) | 2.29.4 | MIT | classic CM1; DTS widgets via `perc-common-ui-bundle` | `moment` (SPA: ^2.31.0, last release) |

Risk: low-medium. Moment is in upstream maintenance mode (no new features; Moment
team recommends Luxon/date-fns/dayjs for new code). 2.29.4 includes the ReDoS fix
(CVE-2022-31129). Effort: npm swap now; `date-fns` (already an SPA dep) for new
code. Follow-on: **#5665**.

## Cluster H — DTS p13n-ds `lib-js` (served to site visitors)

| Path | Version | License | Consumers | npm |
|------|---------|---------|-----------|-----|
| `deliverytiersuite/delivery-tier-suite/p13n-ds/lib-js/jquery.min.js` | **1.3.2 (2009)** | MIT/GPL dual | p13n tracking/profile delivery pages | `jquery` |
| `.../jquery-treeview/*` | Treeview 1.4 | MIT/GPL dual | p13n admin/demo | dead upstream |
| `.../jquery-dialog/jquery.simplemodal.js` | SimpleModal 1.1.1 | MIT/GPL dual | p13n dialogs | dead upstream |
| `.../jquery-form/jquery.form.js` | legacy | MIT/GPL dual | p13n forms | `jquery-form` |
| `.../jquery-splitter/splitter.js` | legacy | verify | p13n UI | verify |
| `.../json2.js` | 2008-11-19 | Public Domain | legacy JSON shim | remove (native JSON) |
| `.../log4javascript/log4javascript.js` | 1.3.1 | Apache-2.0 | p13n client logging | dead upstream (EOL ~2015) — replace or remove |

Risk: **high (security + external exposure)**. jQuery 1.3.2 predates every modern
XSS hardening pass (affected by the pre-3.5.0 selector/HTML CVEs, e.g.
CVE-2020-11022/11023 class) and is served to public site visitors by the p13n
service. Effort: mixed — jQuery/form/json2 are drop-in; treeview/simplemodal/
log4javascript need replacement decisions. Follow-on: **#5668** (highest
overall priority — externally facing).

## Cluster I — Loader / misc infra + icon/font/CSS libs

| Path | Version | License | npm |
|------|---------|---------|-----|
| `.../3x/libraries/requirejs/require.js` (+`init.js` loader config, first-party) | RequireJS 2.3.6 | MIT | `requirejs` (or retire with classic UI) |
| `.../3x/libraries/qunit/qunit.js` (+css) | QUnit 2.6.2 (2018) | MIT | `qunit` devDep — test-only, low risk |
| `cm/jslib/modernizer/modernizr-custom.js` | custom build (version TBD in follow-on) | MIT | drop (baseline browsers no longer need it) or `modernizr` |
| `.../3x/libraries/bowser/es5.js` | (header TBD in follow-on) | MIT | `bowser` (SPA: ^2.15.0) |
| `.../3x/libraries/mousetrap/mousetrap.js` (+plugins) | 1.6.2 | Apache-2.0 | `mousetrap` (SPA: ^1.6.5) |
| `.../3x/libraries/popper/popper.js` | @popperjs/core 2.11.8 | MIT | dupe of SPA `@popperjs/core ^2.11.8` — delete vendored copy |
| `.../3x/libraries/animate.css/animate.css` | 3.7.1 | MIT | `animate.css` (SPA: ^4.1.1) |
| `.../3x/libraries/fontawesome/{css/all.css, js/fontawesome-all.js, js/v4-shims.js}` | CSS 5.6.1 / JS 5.3.1 (**mismatched**) | CC-BY-4.0 (Free) — **flag to legal**; CC-BY is attribution, not code copyleft, but confirm distribution terms | `@fortawesome/*` v5+ or v7 |
| `WEB-INF/Owasp.CsrfGuard.js` | ©2011 (CSRFGuard JS, version TBD) | BSD | verify against current OWASP CSRFGuard |
| `.../3x/libraries/perc-retiredjs/*` (date.js, jquery.xmldom-1.0.js, json2.js, rAF.js, simpledateformat.js) | first-party shims | n/a (first-party) | document-and-keep; drop json2.js (native JSON) |

Risk: low-medium, except the **FontAwesome version mismatch (5.6.1 CSS vs 5.3.1
JS)** and the **CC-BY-4.0 font license**, which needs an explicit legal nod.
Effort: mostly drop-in or delete. Follow-on: **#5667**.

## Record-only (no new issue)

- **TinyMCE 6.8.6** bundle + emoticons/theme assets + first-party plugins
  (`percadvimage`, `percadvlink`, `percglobalvariables`, `percmorelink`,
  `rxinline`, `rxinserthtml`) in `modules/perc-tinymce` — tracked by replacement
  epic **#5622**. pom.xml already documents the MIT-only ≤ 6.8.x constraint
  (7+ is GPL-2.0 — incompatible).
- **CodeMirror via Maven WebJar + Ant unpack** — migration to npm (`codemirror`
  5.65.21 in `modules/perc-tinymce/package.json`, esbuild bundle) is **#5626**
  (in progress).
- `modules/perc-common-ui-bundle` (jquery ^4.0.0, moment ^2.31.0 via esbuild) —
  already npm-based. No action.
- `WebUI/war/**` — dual-ship mirror of `WebUI/src/**`; follows automatically.
- `cm/app`, `cm/plugins`, `cm/widgets`, `cm/services`, `cm/views`,
  `cm/controllers`, `cm/models` — first-party CM1 product code, not vendored
  third-party. Out of scope.

## Usage evidence (Nov 2026 refresh — PR #5669 review threads)

Per-component consumer mapping, verified by repo grep on `origin/main`
(excluding `target/`, `node_modules`, `WebUI/war/**` mirrors). "Live" = a
`<script>`/`<link>` include from a shipped JSP or a code reference from
shipped first-party JS; "orphaned" = vendored file with zero such references.

| Component (cluster) | Verdict | Evidence |
|---------------------|---------|----------|
| jQuery 3.6.0 / Migrate / UI (A) | live | `common_js.jsp` (app+pages) loads `jquery-3.6.0.js`, `jquery-ui.js`; `cm/api/index.html` loads `cm/api/lib/jquery-3.6.0.min.js` |
| Bootstrap 4.6.2 (B) | live — migrate first, then delete | `common_js.jsp:4`, `adminWorkflow.jsp:51,71`; `bootstrap5-compat.js` shim loaded by nothing |
| DynaTree 1.1.0 (C) | dead include — **flag for removal** | zero `.dynatree(` calls in WebUI source; still `<script>`-loaded by `finder_js.jsp:3` (app+pages); stale caller only in packaged `category.min.js` |
| FancyTree 2.38.3 (C) | live | `PercFinderTree.js`, `PercCopySiteDialog.js`, `PercDataTree.js`, `PercSectionTreeDialog.js`, workflow/category views (`.fancytree(` calls) |
| DataTables 1.12.1 (D) | live | `common_js.jsp` + `common_css.jsp` includes; `PercDataTable*` / `PercFinderListView` widgets |
| jquery-form / validation / jeditable / layout / superfish / bbq / dropdown / multiselect (D) | live | all `<script>`-loaded by `common_js.jsp` (app+pages) |
| ba-bbq / slideto / wiggle (D, `cm/api/lib`) | live (legacy API-doc page) | `cm/api/index.html` loads all three |
| Backbone / Underscore / Backgrid `3x/libraries` copies (E) | no static refs — verify at runtime before removal | zero JSP/JS references outside `jslib/`+`vendor/`; note `cm/api/lib` carries *separate* `backbone-min.js`/`underscore-min.js` used by `cm/api/index.html` (see audit gap below) |
| Handlebars 4.0.12 (F) | live + vulnerable | `common_js.jsp:29`; consumer `PercCommonMinuetView.js` |
| Handlebars 4.7.8 (F) | orphaned — **flag for removal** | zero references anywhere |
| Moment 2.29.4 (G) | used but not statically included — verify at runtime | `PercCommonMinuetView.js:301,311` calls `moment()`; **no** JSP includes `moment-with-locales.js` (runtime provider unresolved statically — do not delete blindly) |
| p13n `lib-js` (H) | served static — verify at runtime | no JSP/Java references inside `p13n-ds`; consumed as published web resources by the DTS service |
| RequireJS 2.3.6 (I) | orphaned — **flag for removal** | `init.js` loader config is empty; zero JSP/JS references webapp-wide |
| modernizr-custom / mousetrap 1.6.2 (I) | orphaned — **flag for removal** | zero JSP references; `Mousetrap`/`Modernizr` globals unused in classic app JS |
| popper.js (I) | redundant — **flag for removal** | also loaded by `common_js.jsp`, but Bootstrap 4 `bootstrap.bundle.js` already embeds Popper (281 mentions) and no classic JS uses the `Popper` global |
| animate.css 3.7.1 (I) | not statically included — verify at runtime | no JSP loads it, yet `PercCommonMinuetView.js` `animateCss()` helper uses its class names (`fadeInUp`, …); check `@import` chain / runtime before removal |
| FontAwesome 5.6.1/5.3.1 (I) | live | `all.css` linked from adminWorkflow/dashboard/editTemplate/importTemplate/pageNotFound/users/webmgt JSPs (app+pages) |
| Owasp.CsrfGuard.js (I) | live | referenced by 60+ classic JSPs |
| QUnit 2.6.2 (I) | test-only, live | used by `cm/testing/*.html` + `cm/pages/testing/*.html` in-browser test pages — keep vendored explicitly or move to npm devDep |
| `perc-retiredjs/*` shims (I) | live | `json2.js` + others loaded by `common_js.jsp` |

### Audit gap (not covered by #5660–#5668)

`cm/api/lib/` (legacy Swagger API-doc page) carries vendored copies this audit
did not inventory: `handlebars-1.0.0.js`, `backbone-min.js`,
`underscore-min.js`, `highlight.7.3.pack.js`, `shred.bundle.js`, `swagger.js`,
`swagger-oauth.js` — all loaded by `cm/api/index.html`. Tracked as residual
**#5672** (filed alongside the PR amending this audit).

## Slice 14 refresh (Nov 2026 — full-tree re-sweep, issues #6686/#6687 filed)

Re-verified on `origin/main`: every migration child of this audit is now
CLOSED (#5660–#5668, #5672, #6068, #6069 + #6273/#6274, #6071, #6319 + #6403
+ #6502 + #6522 + #6562 + #6563 + #6564/PR #6656 + #6654/PR #6669, #6592,
#6564 human-gate decisions recorded). Zero `*.min.js` remain under
`WebUI/src/main/webapp/cm`; the `WidgetPayloadVendoredJsAuditTest` guard
pins the whole `Packages` payload tree (22 packages, third-party +
first-party expected sets, version-banner pins, no-unlisted-minified-bundle
check). Remaining vendored rows and their dispositions:

- **npm-tracked (Dependabot-visible):** calendarTwo fullcalendar 2.9.1 pair
  (+ 2 documented Percussion mods), gcal.js + lang-all.js (2.9.1 dists),
  moment 2.31.0, lodash, list.js 1.2.0, slick 2.0.0, superfish 1.7.10,
  lightbox2 2.10.0 (+ #1441 hunks), qtip2 3.0.3, baseWidgets jquery-ui
  1.14.2 (byte-identical to npm dist).
- **Documented keep-vendored:** MiniColors twins (MIT-ok ruling, PR #6656),
  nav hoverIntent pair (pending spike #6655).
- **Open follow-ons (not duplicated):** #6655 (hoverIntent spike), #6667
  (dead overrideSystemFoundation flag), #5626 (CodeMirror, in flight),
  #5622 (TinyMCE replacement epic, record-only).
- **Newly filed by this slice (deduped against open issues):** #6686
  (MiniColors npm-tracked alternate, per the #6564 "may need alternate
  plugin" decision) and #6687 (calendarTwo EOL FullCalendar 2.9.1
  replacement plan — Dependabot-visible but upstream-dead since 2016).
- **Dropped since the last refresh:** v1 percCalendar widget (FullCalendar
  1.6.7, PR #6656) and the perc.responsiveTemplates package (Foundation
  4.x, PR #6669, product-docs upgrade notes included).

No other uncovered third-party JS/TS found; no further filings warranted
(cap 8, filed 2, deferred remainder: none — the only unactioned rows are
the four open follow-ons above, each already owned).

## Slice 17 refresh (Nov 2026 — post-#6687 full-tree re-sweep, issue #6919 filed)

Re-verified on `origin/main` (`b0c991ca22`): every migration child of this
audit is now CLOSED except the two record-only/in-flight tracks — #5626
(CodeMirror npm migration, sibling lane this cycle, read-only overlap) and
#5622 (TinyMCE replacement epic). Closed since the slice-14 refresh:
#6655 (hoverIntent spike → first-party `perc-hover-intent.js` shim + byte-
identical compat aliases, PR #6725), #6667 (dead foundation flag), #6686
(MiniColors twins rebased to `@claviska/jquery-minicolors@2.3.6`,
PRs #6724/#6766, Dependabot #6762), #6723 (added-row picker defect),
#6751 (jquery.dropdown MIT notice), #6687 (FC 2.9.1 replacement plan +
surface lock, PR #6792), #6804 (spike 2a CSS class-delta, PR #6812).
`cm/api/lib` (the § "Audit gap" swagger-era copies) is gone with the
`cm/api` retirement; still zero `*.min.js` under
`WebUI/src/main/webapp/cm`; the DTS tree holds 7 first-party `.js`
(#6071 guard); `system/**` `.js` is generated help content + first-party
FastForward samples (no third-party banners); no TinyMCE bundle remains in
the tree (first-party `TinymceConfig.js` twins only, guard-pinned).
Remaining vendored rows and their dispositions:

- **npm-tracked (Dependabot-visible):** unchanged from slice 14, plus
  MiniColors 2.3.6 (zero-patch byte-identical twins + sprite payload) and
  the first-party hoverIntent shim (compat aliases keep published pages
  resolving).
- **Documented keep-vendored:** none — every remaining third-party row is
  npm-tracked; the only un-owned EOL row is FullCalendar 2.9.1 below.
- **Open follow-ons (not duplicated):** #5626 (CodeMirror, in flight),
  #5622 (TinyMCE replacement epic, record-only).
- **Newly filed by this slice (deduped against open issues):** #6919
  (execute the FullCalendar v6 migration for calendarTwo — plan #6687
  slices 3 migration + 4 cleanup plus the unlanded #6804 spike remnants
  2b print / 3 mini-calendar contract / 3b gcal CSP; 2.9.1 payload still
  ships, v6 alias pinned spike-only). No other uncovered third-party
  JS/TS found; no further filings warranted.

## Conclusion

Nine coherent migration clusters (#5660–#5668, modulo numbering) cover every
vendored third-party JS/TS asset found, plus the § "Audit gap" residual for
the un-inventoried `cm/api/lib` swagger-era copies; two areas are record-only (#5622
TinyMCE replacement, #5626 CodeMirror npm migration). Prioritize #5668
(externally facing jQuery 1.3.2) and #5666 (Handlebars 4.0.12 CVEs) first,
then the EOL upstreams (Bootstrap 4, DynaTree, Backgrid, Moment), then the
drop-in npm swaps. Flagged for outright removal (no live consumers — removal
PRs still owe a runtime check): DynaTree copy + `finder_js.jsp` include,
orphaned Handlebars 4.7.8, RequireJS, modernizr-custom, mousetrap, standalone
popper.js. Not removable yet (still live-loaded): Bootstrap 4.6.2, Handlebars
4.0.12, FontAwesome, CsrfGuard, QUnit (test-only), DataTables/plugin cluster. All clusters are MIT/BSD/Apache-2.0/PD (MIT option on
duals) except FontAwesome Free (CC-BY-4.0 — legal confirmation in #5667).

## License compatibility notes (Apache-2.0 distribution)

All third-party clusters are MIT, BSD, Apache-2.0, Public Domain, or dual
MIT/GPL (MIT option selectable) — compatible. Two flags: (1) FontAwesome Free
(CC-BY-4.0 fonts) — needs legal confirmation for redistribution; (2) never
upgrade TinyMCE past 6.8.x without legal review (GPL-2.0). No GPL-only code found.

## Slice 18 refresh (Nov 2026 — WebUI/CM1 slice 1, issue #7471)

Re-verified on `origin/main` (`d156617276`): fresh inventory of the slice-1
scope — `WebUI/src/main/webapp/cm/jslib/**`, the TinyMCE bundle +
emoticons/theme assets, CodeMirror WebJar/Ant-unpacked output, and
`modules/perc-tinymce/**/plugins` (first-party vs third-party). Method: file
listing + header reads + byte-identity diffs across the three trees
(`cm/jslib`, `cm/vendor/js/legacy`, `WebUI/war/jslib`) + repo-wide banner
sweep + npm-registry availability checks. Full table was posted on #5627
(issue #7471 comment); this section is the merge record.

### Table — WebUI/CM1 vendored inventory (tip d156617276)

| Path | What / version | SPDX license | How it loads | Consuming surfaces | npm availability | Apache-2.0 compat |
|------|---------------|--------------|--------------|--------------------|------------------|-------------------|
| `cm/jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.deparam.js` | First-party BBQ-replacement shim (#5663; parse/merge derived from jQuery BBQ v1.1 MIT lineage, upstream notice retained #6734) | Apache-2.0 (file) + MIT notice | `<script>` in `common_js.jsp` twins + minify bundles | Classic schedule/asset surfaces via `$.deparam` | n/a (first-party) | n/a |
| `cm/jslib/.../jquery-perc-retiredjs/timepicker.js` | Milesich jQuery UI Timepicker **0.2.1** (2009-08-11, dead upstream) — recorded fork, #7179 | **UNSTATED** (copyright, no grant) | `<script>` in `common_js.jsp` twins + `common-bundles.json` / `common-minuet-bundles.json` | sys_CalendarSimple control, PercScheduleDialog, PercFinderView, PercPageView | **none same-lineage** (`jquery-ui-timepicker-addon@1.6.3` verified incompatible lineage, itself stale since 2016) | n/a — dead upstream, keep-vendored decision stands |
| `cm/jslib/.../jquery-percutils/jquery.percscrollable.js` | First-party scrollable shim, same `$.fn.scrollable` API (#7181) | Apache-2.0 | `<script>` in `common_js.jsp` twins (`DIRECT_LOADS` pin) | Classic template dialogs | n/a (first-party) | n/a |
| `cm/jslib/.../jquery-percutils/jquery.percutils.js` | First-party classic-UI utils | Apache-2.0 | `<script>` in `common_js.jsp` twins | Classic CM1 UI | n/a (first-party) | n/a |
| `cm/jslib/.../jquery-percutils/jquery.percxmldom.js` | First-party xmlDOM shim, same `$.xmlDOM` API (#7180) | Apache-2.0 | Packs + JSP tags (byte-identical in all three trees) | webmgt/editTemplate packs, JSP tags | n/a (first-party) | n/a |
| `cm/jslib/.../momentjs/plugins/moment-jdateformatparser/simpledateformat.js` | Tim Down **2007-06-02** | Apache-2.0 | minify `common-ui-bundle.json` | Classic date-format consumers | **none usable** (npm `simpledateformat@0.0.0` is a 2012 README-less stub, not the Tim Down lib) | ✔ Apache-2.0 |
| `cm/jslib/.../perc-retiredjs/simpledateformat.js` | Tim Down twin, **byte-identical** to the row above | Apache-2.0 | same bundle | same | same | ✔ Apache-2.0 |
| `cm/vendor/js/legacy/...` (7-file mirror) | Mirror of the jslib set | same | mirror includes | same | same | same — **except** its `jquery.deparam.js` is the pre-#6734-notice cut (drift recorded in closed #7181; persists on tip) |
| `WebUI/war/jslib/...` (8-file mirror) | Stale mirror (never packaged — #7167) | same | none (dead tree) | none | same | same — formatting/banner drift vs live (recorded #7181) |
| `modules/perc-tinymce/**` (bundle + emoticons/theme + `plugins/percadvimage`, `percadvlink`, `percglobalvariables`, `percmorelink`, `rxinline`, `rxinserthtml`) | TinyMCE **6.8.6** bundle + first-party plugins — **REMOVED** (#5734, merged via #6638: 91 files, +409/−10128) | was MIT-only ≤ 6.8.x | gone (no loads) | none — editor is now TipTap (below) | n/a | n/a |
| Editor replacement | **TipTap 3.33.0** (`@tiptap/*` in `WebUI/package.json` + `frontend/package.json`, lockfile-pinned, Dependabot-visible) | MIT (upstream) | npm graph | React editor host | ✔ tracked | ✔ |
| CodeMirror WebJar/Ant-unpacked output | **none remains** — npm `codemirror@5.65.21` via `modules/perc-common-ui-bundle` esbuild (lockfile-pinned) | MIT (upstream) | npm bundle | delivery + editor surfaces | ✔ tracked | ✔ (#5626 CLOSED) |
| `cm/widgets/htmldiff.js` (+ war twin, byte-identical) | tnwinc lineage pinned at `htmldiff@0.0.4` (2012-08-14, upstream repo deleted post-2026-04-archive) — RETAINED #7378 | MIT (banner + full text in file) | direct `<script>` (compare.jsp twins, common_js.jsp twins, static-bundles.json) | Revision-compare surface, PercCompareService | **REJECTED with evidence** (`htmldiff@0.0.4` verified still latest; source-only tarball, broken main) | ✔ |
| `cm/WEB-INF/Owasp.CsrfGuard.js` | OWASP CSRFGuard client (©2011 Sheridan) — version-locked to server filter, recorded human gate (#5667 precedent) | BSD | 60+ classic JSPs | classic app | n/a (version-locked) | ✔ |
| `WebUI/vendor/mkd-language/dist/index.js` | `@mkd/language@0.4.0` **file:-vendored** build dep (`file:./vendor/mkd-language`, MIT, `private: true`, "Do not edit dist") | MIT | build-time (both frontend package.jsons + vite.config.ts) | WebUI frontend build tooling (HTTP submission client), not shipped classic UI | **not registry-tracked** (`file:` dep — invisible to Dependabot version tracking) | ✔ — **new row for #7473 to adjudicate** (first-party-adjacent tooling; refresh-from-build provenance recorded in its package.json) |

Non-rows (checked, no action): zero `*.min.js` under `cm/`; repo-wide
third-party banner sweep under `cm/` returns only the files above (no
unclassified vendors); `cm/testing/*` manual pages load QUnit from the npm
devDep (#6068/#6271); `WebUI/war/` stays a never-packaged stale mirror
(#7167 guard); first-party `TinymceConfig.js` twins in perc-packages widget
payloads are out of slice (widget payloads owned by the #6319 cluster);
`system/.../editorinline.js` + FastForward sample XML carry only stale
first-party plugin *names*, no plugin code.

### Disposition

- **No new third-party rows** beyond the already-pinned set; **no GPL-only
  code** (jModal removal landed, #7181 CLOSED).
- **No new migration issues filed by this slice** — filing/ranking is slice 3
  (#7473) scope. Two inputs handed to #7473: (1) the new
  `@mkd/language` file:-vendored row above; (2) the `cm/vendor` +
  `WebUI/war` mirror-drift consolidation follow-on (drift recorded in closed
  #7181, still present on tip: vendor deparam lacks the #6734 notice, war
  formatting drift).
- **No code changes; no vendored copies added** (issue #7471 acceptance).
  Open tracks stay open: #5622 (TinyMCE→TipTap epic), #7472 (slice 2),
  #7473 (slice 3).

## Slice 19 refresh (Nov 2026 — DTS/installer slice 2, issue #7472)

Re-verified on `origin/main` (`0f54704654`): fresh inventory of the slice-2
scope — every third-party JS/TS asset in DTS service web resources
(`deliverytiersuite/**`: comments, feeds, forms, membership, metadata,
polls, p13n-ds, register, secure-membership widgets) and installer payload
scripts (`system/release/installer/**`, `modules/perc-toolkit`
`InstallDir/**`, `modules/perc-distribution-tree/**`) that is **not**
resolved from `package.json` at build time. Method: `find` sweeps for
`*.js`/`*.ts`/`*.tsx`/`*.min.js` across all four trees + header reads +
`package.json`/`package-lock.json` pin checks + CDN `<script src>` sweep +
existing guard re-run (`no_vendored_legacy_libs_test.js` 4/4 green on tip).
Full table was posted on #5627 (issue #7472 comment); this section is the
merge record.

### Table — DTS/installer vendored inventory (tip 0f54704654)

| Path | What / version | SPDX license | How it loads | Consuming surfaces | npm availability | Apache-2.0 compat |
|------|---------------|--------------|--------------|--------------------|------------------|-------------------|
| `deliverytiersuite/.../p13n-ds/src-js/p13n/p13nMain.js` | First-party profile-editor boot (splitter init already removed with vendored jquery-splitter, #5668) | Apache-2.0 (first-party) | `<script>` in `solution/jsp` profile-editor pages | Legacy p13n profile editor | n/a (first-party) | n/a |
| `deliverytiersuite/.../p13n-ds/src-js/p13n/perc_p13n_delivery.js` | First-party delivery rule-item rendering | Apache-2.0 (first-party) | `<script>` in delivery/test pages (jQuery global supplied by host page) | Site-visitor delivery surfaces, `pages/testDelivery.jsp` | n/a (first-party) | n/a |
| `deliverytiersuite/.../p13n-ds/src-js/p13n/perc_p13n_profile.js` | First-party profile-editor model (retains a dead log4javascript call from before the #5668 removal — not a vendored asset) | Apache-2.0 (first-party) | `<script>` in `solution/jsp/scripts.jsp` | Legacy p13n profile editor | n/a (first-party) | n/a |
| `deliverytiersuite/.../p13n-ds/src-js/p13n/perc_p13n_track.js` | First-party tracking-pixel client | Apache-2.0 (first-party) | `<script>` in tracking test pages | `pages/testTrack.jsp` + taglib variants | n/a (first-party) | n/a |
| `deliverytiersuite/.../register/rootContent/resources/js/perc_constants.js` | First-party delivery-server domain/URL constants | Apache-2.0 (first-party) | `<script>` in register resources (jQuery global supplied by host page) | DTS register service | n/a (first-party) | n/a |
| `InstallDir/rx_resources/js/jquery.Jcrop.min.js` | Jcrop **0.9.12** (2013-02-02, Tapmodo, upstream dead since 2013) — only `.min.js` allowed in scope | MIT | `FileDescriptor type="script"` in `rx_ImageCroppingControl.xsl` | Image-crop control UI | ✔ tracked (`jcrop-0.9.12@0.9.12` in `modules/perc-toolkit/package.json` + lockfile, byte-identical #6273) | ✔ |
| `InstallDir/rx_resources/js/jquery.color.js` | jQuery Color Animations **3.0.0** (OpenJS) | MIT | `FileDescriptor type="script"` in `rx_ImageCroppingControl.xsl` | Animated crop-region shading for the Jcrop UI | ✔ tracked (`jquery-color@3.0.0`, `npm run sync` #6273) | ✔ |
| `InstallDir/.../psoimageeditor/js/form.js` | jQuery Form Plugin **4.5.0** (Kevin Morris / M. Alsup) | LGPL-2.1+ OR MIT, MIT option taken | Loaded by the PSO image-editor host page (`ajaxSubmit` async submit path) | PSO image editor add-in | ✔ tracked (`jquery-form@4.5.0`, `npm run sync` #6274) | ✔ (MIT option) |
| `InstallDir/rx_resources/js/cropper_custom.js` | First-party Percussion glue (Jcrop selection contract, x/y/w/h JSON postback) | Apache-2.0 (first-party) | `FileDescriptor type="script"` in `rx_ImageCroppingControl.xsl` | Image-crop control UI | n/a (first-party) | n/a |
| `InstallDir/.../psoimageeditor/js/image_editor_general.js` | First-party PSO glue (crop-box on jQuery UI resizable + draggable since #6274) | Apache-2.0 (first-party) | Loaded by the PSO image-editor host page | PSO image editor add-in | n/a (first-party; peer dep `jquery-ui` npm-tracked per #5660) | n/a |
| `InstallDir/.../psoimageeditor/js/psoimageeditor.js` | First-party PSO glue (dirty-flag / close-confirm helpers) | Apache-2.0 (first-party) | Loaded by the PSO image-editor host page | PSO image editor add-in | n/a (first-party) | n/a |

Non-rows (checked, no action): `system/release/installer/**` holds **zero**
`.js`/`.ts` (40 files: shell scripts, `.so`, `.bat`, config — no script
payload); `modules/perc-distribution-tree/**` holds **zero** `.js`/`.ts`
(Java + Python only); comments/feeds/forms/membership/metadata/polls/
secure-membership services ship **no** JS web resources (only static
`forms/.../WEB-INF/error.html` + `success.html` with no `<script>`);
zero `.ts`/`.tsx` anywhere in slice scope; zero `lib-js/` trees
suite-wide (guard 4/4); zero CDN `<script src>` loads in the payload
(post-#7369/#7371, pinned by `InstallerPayloadCdnGuardTest`) and in DTS
webapp JSPs; Interface Elements (`iutil.js`/`iresizable.js`, dead since
2006, no npm artifact) stay deleted per #6274.

### Disposition

- **No new third-party rows** beyond the already-pinned set (3
  npm-tracked installer rows, all Dependabot-visible via
  `modules/perc-toolkit/package.json` + committed `package-lock.json`);
  **no GPL-only code**; zero unknown-version/unknown-license rows.
- **No new migration issues filed by this slice** — filing/ranking is slice 3
  (#7473) scope, which now has both inputs (slice-1 #7471 + this slice).
  The 3 installer third-party rows need no new migration (already
  npm-tracked); the dead-upstream Jcrop 0.9.12 row (MIT, byte-identical to
  its npm tarball, no live upstream) is recorded here for #7473 to rank.
- **No code changes; no vendored copies added** (issue #7472 acceptance).
  Open tracks stay open: #5622 (TinyMCE→TipTap epic), #7473 (slice 3).

## Slice 20 refresh (Nov 2026 — ranking + filings slice 3, issue #7473)

Re-verified on `origin/main` (`b5aed1f142`): both slice inputs still hold
(slice-1 rows at `d156617276`, slice-2 rows at `0f54704654` — no in-scope
tree changes between those tips and this one beyond pipeline/updater work).
Method: `git show origin/main:<path>` hash checks (simpledateformat 4
copies byte-identical at `31e4a9dc`, war twin drifted at `a9f7b3d9`;
vendor deparam lacks the #6734 notice the live copy carries), `git grep`
consumer/reference sweeps, open-issue dedupe search (no covering migration
issues — only #5627 itself matched). Ranked table + resolution of the
unknown-license acceptance row were posted on #5627 (issue comment
2026-12-01); this section is the merge record.

### Ranking (risk first, effort second)

| Rank | Library / row | Risk | Effort | Disposition |
|------|---------------|------|--------|-------------|
| 1 | `@mkd/language@0.4.0` (`WebUI/vendor/mkd-language`, `file:` dep in both frontend package.jsons) | **Medium** — only Dependabot-invisible third-party left; README says 0.2.0 vs package.json 0.4.0 drift | Low-medium (registry publish + spec swap) | **NEW #7499** |
| 2 | Milesich jQuery UI Timepicker 0.2.1 fork, UNSTATED license (`cm/jslib`) | Medium license, **no action available** — no same-lineage npm | n/a | Record-only — keep-vendored decided in closed #7179 |
| 3 | `cm/vendor/js/legacy` + `WebUI/war/jslib` stale mirrors (deparam pre-#6734-notice cut; war formatting drift) | Low (no unique loads) | Low (sync-at-build or retire + guard) | **NEW #7500** |
| 4 | Jcrop 0.9.12 (dead upstream 2013; npm-tracked, byte-identical, MIT) | Low (EOL pin, installer-only, no CVEs) | Medium (evaluate maintained cropper) | **NEW #7501** (#6687 plan precedent) |
| 5 | Tim Down simpledateformat (Apache-2.0; 4 byte-identical copies + 1 drifted war twin; npm stub unusable) | Very low | Low (collapse + banner) | **NEW #7502** (#7378 precedent) |
| — | htmldiff.js | None retained | n/a | Record-only — closed #7378 |
| — | `Owasp.CsrfGuard.js` (BSD, version-locked) | None retained | n/a | Record-only — human gate (#5667 precedent) |
| — | TinyMCE 6.8.6 bundle + first-party plugins | Removed (#5734) | n/a | Related open epic #5622 (record-only) |
| — | CodeMirror WebJar/Ant output | None | n/a | Done — npm `codemirror@5.65.21`, closed #5626 |
| — | Clusters #5660–#5668, #6319-family, #6686, #6919, #7175–#7181, #7280/#7281, #7379–#7381, #7369 | Landed | n/a | Done — all closed on tip |

### Disposition

- **Unknown-version/license acceptance row resolved:** zero unknown rows
  remain — timepicker UNSTATED → keep-vendored (#7179, no registry lineage
  exists); simpledateformat → Tim Down 2007 Apache-2.0 (#7502). No legal-flag
  rows outstanding (jModal GPL-only removed #7181).
- **Newly filed by this slice (deduped against open issues):** #7499
  (@mkd/language registry), #7500 (mirror consolidation), #7501 (Jcrop EOL
  plan), #7502 (simpledateformat dedupe) — all unassigned, operator/model
  labels, `Parent: #5627`.
- **No code changes; no vendored copies added** (issue #7473 acceptance is
  table-posted + issues-filed, both met by the #5627 table comment + #7499–
  #7502). Open tracks stay open: #5622 (TinyMCE→TipTap epic), #7499–#7502
  (follow-on nights per the epic's out-of-scope rule).
