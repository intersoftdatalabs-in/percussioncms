/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Slice-1 audit of vendored JS in the WebUI jslib/cm trees (issue #7165,
 * parent audit #5627).
 *
 * Every third-party `.js`/`.css` asset under
 * `src/main/webapp/cm/jslib/**` that is NOT resolved from the npm graph
 * (no `NPM_LIBRARY_MAPPINGS` entry in `scripts/build-legacy-bundles.cjs`)
 * is pinned below with its version banner, license marker, consumer, npm
 * availability, and follow-on migration issue. Migrated assets leave this
 * list: jquery-dropdown (#7176, now `@claviska/jquery-dropdown` 2.0.3 via
 * the generated-webui overlay) is pinned in `buildLegacyBundles.test.js`
 * instead. The same files were formerly mirrored
 * under `cm/vendor/js/legacy/` and `WebUI/war/jslib/`; both mirrors are
 * retired by #7500 (zero live loads, war/ never packaged — see the
 * stays-deleted guard in webjarBuildCopiedAudit.test.js) and pinned
 * absent below. Broader content drift between the mirrors was recorded
 * in #7181.
 *
 * Inventory (canonical path under cm/jslib):
 *
 * | path | version | license | consumer | npm | migration |
 * |------|---------|---------|----------|-----|-----------|
 * | jquery-layout/jquery.layout_and_plugins.js | 1.6.3 (2018, Dalman) | MIT/GPL | REMOVED #7175 (zero callers; dead upstream) | none (name taken) |
 * | jquery-layout/jquery.layout_customresizer.js | unstated (no banner; Percussion glue) | UNSTATED | REMOVED #7175 (same) | none |
 * | jquery-layout/layout-default.css | 1.6.3-era | MIT/GPL | REMOVED #7175 (zero refs) | none |
 * | jquery-dropdown/jquery.dropdown.js + .css | MIGRATED #7176: npm @claviska/jquery-dropdown 2.0.3 | MIT (dist banner + pkg) | same stable URLs, npm-backed | @claviska/jquery-dropdown | #7176 DONE |
 * | retiredjs/jquery.blockUI.js | MIGRATED #7177: npm block-ui 2.70.1 (malsup lineage) | MIT/GPL (dist banner + pkg) | same stable URLs, npm-backed | block-ui | #7177 DONE |
 * | retiredjs/jquery.cookie.js | MIGRATED #7177: npm jquery.cookie 1.4.1 (Klaus Hartl lineage) | MIT (dist banner + pkg) | same stable URLs, npm-backed | jquery.cookie | #7177 DONE |
 * | retiredjs/jquery.tooltip.js + .css | REMOVED #7178 (dead upstream; jQuery UI 1.14 tooltip owns $.fn.tooltip, call sites ported) | none | #7178 |
 * | retiredjs/jquery.autocomplete.js + .css | MIGRATED #7178: same-URL npm jQuery UI 1.14 (call sites ported to the widget API) | MIT (dist banner + pkg) | same stable URL, npm-backed | jquery-ui | #7178 DONE |
 * | retiredjs/jquery.metadata.js | REMOVED #7178 (dead upstream; last live call was a no-op temp-object write) | none | #7178 |
 * | retiredjs/jquery.text-overflow.js | REMOVED #7178 (dead upstream; native CSS ellipsis everywhere) | none | #7178 |
 * | retiredjs/jquery.caret.js | REMOVED #7178 (dead upstream; native selectionStart/End port) | none | #7178 |
 * | retiredjs/jquery.print-this.js | MIGRATED #7178: npm print-this 2.0.0 (jasonday lineage) | MIT (dist banner + pkg) | same stable URL, npm-backed | print-this | #7178 DONE |
 * | retiredjs/timepicker.js | RETAINED #7179 (fork decision recorded: Milesich
 * 0.2.1, dead upstream, no same-lineage npm artifact; the only npm
 * candidate jquery-ui-timepicker-addon 1.6.3 is an incompatible lineage —
 * datetimepicker()/timepicker() methods + div.ui-timepicker-div class vs
 * the Milesich datepicker({showTime}) options + #ui-timepicker-div id the
 * live sys_CalendarSimple/Schedule/Finder/Page call sites rely on) | UNSTATED (copyright, no grant) | common_js.jsp; Schedule/Finder/Page views | none (same lineage) | #7179 |
 * | retiredjs/datepicker.js | REMOVED #7179 (UNKNOWN @VERSION stub, never built; zero callers) | n/a (UI npm #5660) | #7179 |
 * | libraries/perc-retiredjs/date.js | REMOVED #7179 (Matt Kruse v1.02; zero API callers, vestigial control descriptors dropped) | n/a (moment npm #5665) | #7179 |
 * | retiredjs/jquery.jsonp.js | 2012 Aubourg | MIT | REMOVED #7180 (zero callers; CORS $.ajax) | none |
 * | retiredjs/jquery.jfeed.js | 2007 Hovinne | MIT/GPL | REMOVED #7180 (native jfeed-shim) | none |
 * | retiredjs/jquery.xmldom-1.0.js + libraries duplicate | v1.0 2009 Out West | MIT/GPL | REMOVED #7180 (first-party percxmldom shim) | none |
 * | retiredjs/jquery.jmodal.js | v2.0 2009 Jericho | GPL-ONLY | REMOVED #7181 (confirm_dialog) | n/a |
 * | retiredjs/tools.scrollable-1.1.2.js + mousewheel | 2009 Piirainen | MIT/GPL-2+ | REMOVED #7181 (percscrollable shim) | n/a |
 * | libraries/perc-retiredjs/rAF.js | 2011 Moller polyfill | snippet/PD | REMOVED #7181 (native rAF) | n/a |
 * | jquery-testrunner/testrunner.js | 2009 QUnit-era | MIT/GPL | REMOVED #7181 (dead 404 refs) | n/a |
 * | retiredjs/json2.js | 2017-06-12 Crockford | Public Domain | REMOVED #7181 (native JSON) | n/a |
 *
 * First-party (no migration): jquery-percutils/jquery.percutils.js,
 * jquery-percutils/jquery.percscrollable.js (the #7181 carousel shim with
 * the retired scrollable's $.fn.scrollable API), and
 * jquery-perc-retiredjs/jquery.deparam.js carry Intersoft headers (the
 * deparam shim is the #5663 BBQ replacement, upstream notice retained).
 *
 * Retained (not on npm, #5665 precedent): Tim Down simpledateformat.js,
 * single pinned copy at
 * libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js
 * with a #7502 provenance banner (four byte-identical twins collapsed:
 * the jslib perc-retiredjs twin, both cm/vendor/js/legacy mirrors, and
 * the perc-common-ui-bundle vendor copy). The WebUI/war stale-mirror
 * twin is owned by the mirror-consolidation filing, not this one.
 *
 * Slice-5A re-sweep (issue #7375, parent audit #5627): post-merge tip
 * re-sweep of the WebUI + perc-common-ui-bundle surface (zero WebUI/bundle
 * commits since the [5627/4A] re-sweep #7367). The jslib/cm third-party
 * list stays drained, but the sweep surfaced live/unpinned assets outside
 * the jslib trees that no earlier guard pinned:
 *
 * | path | version | license | consumer | npm | migration |
 * |------|---------|---------|----------|-----|-----------|
 * | widgets/htmldiff.js (+ war twin, reconciled byte-identical #7378) | htmldiff@0.0.4 lineage (2012-08-14 tnwinc cut; upstream repo deleted post-2026-04-archive) | MIT (SPDX: MIT; (c) 2012 The Network Inc., banner + full text in file) | LIVE: common_js.jsp twins + PercCompareService.js global | htmldiff@0.0.4 REJECTED (source-only coffee, broken main, dead upstream) | #7378 RETAINED (provenance banner + parity lock, stay-pinned guard) |
 * | css/superfish.css + app/css/legacy/superfish.css (identical orphans, older cut than npm 1.7.10) | pre-1.7.10 superfish | MIT (upstream) | NONE (live pages use npm-backed jslib copies) | superfish@1.7.10 (#6430) | #7380 RETIRED: orphans + war twin deleted, PercDropdown consumers retargeted to jslib |
 * | {gadgets,widgets}/repository/common/lib/uploadify/ (v2.1.0 css+swf+fla dupes) + uploadify feature.xml twins | Uploadify 2.1.0 (2009 Garcia/Nickels) | MIT-style grant in css header | NONE (feature.xml points at swfobject.js + jquery.uploadify.v2.1.0.min.js which do not exist; Flash dead 2020) | n/a (dead upstream) | #7380 RETIRED: dirs + feature entries (src twins + war mirror) deleted |
 * | themes/smoothness/jquery-ui-1.8.9.custom.css | MIGRATED #7381: npm jquery-ui 1.14 dist theme at corrected URL themes/smoothness/jquery-ui.css (stock 1.12.1 bundle, not a custom cut) | MIT (dist banner + pkg) | same smoothness theme, npm-backed | jquery-ui | #7381 DONE |
 * | WEB-INF/Owasp.CsrfGuard.js | 2011 Sheridan | BSD | live app (version-locked to server filter) | n/a | recorded human gate (#5667 precedent, no migration issue) |
 * | {css,app/css/legacy}/minuet/perc_fonts_minuet.css (@import https://fonts.googleapis.com/…) | remote font import, not vendored | n/a | bundled via common-minuet-bundles.json (zero direct JSP refs) | n/a | recorded: self-host-or-allowlist decision owned by CDN-guard follow-on, no vendored-migration issue |
 *
 * Bundle rows (modules/perc-common-ui-bundle, pinned in
 * bundleVendorInventory.test.js): vendor/jquery.timeago.js 1.6.3 MIT
 * (Ryan McGeary; bundle.mjs concat comment claims "not on npm" — STALE:
 * timeago@1.6.7 is npm-tracked in WebUI frontend) -> #7379; vendor/
 * simpledateformat.js Tim Down 2007 Apache-2.0 -> DEDUPED #7502 (vendored
 * copy deleted; bundle.mjs concats the single pinned WebUI jslib copy).
 */

import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const FRONTEND_ROOT = path.dirname(
  path.dirname(path.dirname(__dirname)),
);
const WEBAPP_CM = path.join(
  FRONTEND_ROOT,
  "..",
  "webapp",
  "cm",
);
const MINIFY_DIR = path.join(FRONTEND_ROOT, "..", "resources", "minify");
const WAR_ROOT = path.join(FRONTEND_ROOT, "..", "..", "..", "war");
// Packaged content-editor control descriptors (perc-packages): control XSLs
// declare cm/jslib FileDescriptors that render into live editor pages, so
// retired-vendored audits must cover them too (issue #7175 Codex review).
const PACKAGES_ROOT = path.join(
  FRONTEND_ROOT,
  "..",
  "..",
  "..",
  "..",
  "modules",
  "perc-packages",
  "src",
  "main",
  "resources",
  "Packages",
);

function readHead(abs, bytes = 4096) {
  const fd = fs.openSync(abs, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = fs.readSync(fd, buf, 0, bytes, 0);
    return buf.subarray(0, n).toString("utf8");
  } finally {
    fs.closeSync(fd);
  }
}

const JSLIB = "jslib/profiles/3x";

/**
 * Third-party rows: [relative path, banner RegExp, license RegExp, migration issue].
 * `licenseRe: null` pins UNKNOWN/UNSTATED provenance: the head must NOT
 * match any license marker, so adding (or silently changing) provenance
 * forces a conscious test update alongside the migration.
 */
const THIRD_PARTY = [
  // #7175 rows retired: jquery-layout (Dalman UI Layout 1.6.3) deleted from
  // all three trees (see RETIRED_7175 below). Dead upstream (npm
  // `jquery-layout` is an unrelated scravy engine), zero in-repo
  // instantiations ($("body").layout only in a broken manual testing page
  // whose jQuery 1.3.2 deps are long gone), layout-default.css had zero
  // references, and the ui-layout-* classes left in markup are inert
  // without the plugin (the CSS only styled plugin-generated
  // resizers/togglers/masks that never existed).
  // #7178 rows retired: tooltip/autocomplete/metadata/text-overflow/caret
  // deleted from all three trees (see RETIRED_7178 below). Dead upstream
  // (Zaefferer 2008, bassistance 2007, Resig 2006, Bram Stein 2011, Wong
  // 2010); tooltips/autocompletes moved to the already-npm-tracked jQuery
  // UI 1.14 dist (#5660; autocomplete has no per-URL file left), metadata's
  // last live call was a no-op temp-object write, text-overflow folded into
  // native CSS ellipsis, caret ported to selectionStart/setSelectionRange.
  // #7179: datepicker.js (never-built @VERSION stub) and Matt Kruse
  // date.js (zero API callers; vestigial sys_CalendarSimple and
  // widget-control FileDescriptors dropped) are deleted from all three
  // trees (see RETIRED_7179 below). The Milesich timepicker stays vendored
  // under the recorded fork decision (see RETAINED_TIMEPICKER_FORK below):
  // dead upstream, no same-lineage npm artifact, and the only npm candidate
  // (Trent Richardson jquery-ui-timepicker-addon 1.6.3) is an incompatible
  // lineage, so it leaves this third-party list.
  // #7180 rows removed: jsonp / jfeed / both xmldom dupes were retired (see
  // RETIRED_7180 below). The full bundle now concatenates the native
  // ../../delivery/common/js/shims/jfeed-shim.js and the slim bundle is just
  // PercServiceUtils (jsonp had zero callers); webmgt/editTemplate packs and
  // JSP tags load the first-party jquery.percxmldom.js shim instead.
];

const FIRST_PARTY = [
  `${JSLIB}/jquery/plugins/jquery-percutils/jquery.percutils.js`,
  `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.deparam.js`,
  // #7181 carousel shim: same $.fn.scrollable API as the retired jTools
  // plugin, first-party maintained.
  `${JSLIB}/jquery/plugins/jquery-percutils/jquery.percscrollable.js`,
  // #7180 xmlDOM shim: same $.xmlDOM API as the retired Out West Media
  // plugin (native DOMParser, no IE ActiveX fallback), first-party
  // maintained.
  `${JSLIB}/jquery/plugins/jquery-percutils/jquery.percxmldom.js`,
];

/** Issue #7180 retired feed/XML cluster: deleted from all three trees. */
const RETIRED_7180 = [
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.jsonp.js`,
    needles: ["jquery-perc-retiredjs/jquery.jsonp", "$.jsonp"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.jfeed.js`,
    needles: ["jquery-perc-retiredjs/jquery.jfeed", "jquery.jfeed"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.xmldom-1.0.js`,
    needles: ["jquery-perc-retiredjs/jquery.xmldom", "jquery.xmldom-1.0"],
  },
  {
    rel: `${JSLIB}/libraries/perc-retiredjs/jquery.xmldom-1.0.js`,
    needles: ["libraries/perc-retiredjs/jquery.xmldom", "jquery.xmldom-1.0"],
  },
];

/** Issue #7175 retired layout cluster: deleted from all three trees, refs dropped.
 *
 * Dalman UI Layout 1.6.3 is dead upstream (layout.jquery-dev.com unmaintained
 * since ~2018; the npm name `jquery-layout` is an unrelated scravy engine, so
 * no npm swap exists). The plugin was never instantiated in-product: no
 * `.layout(` / `$.layout` / `resizeAll` / `resizeJQuery` callers outside the
 * vendored files (the single `$("body").layout({})` lived in the broken
 * manual testing page `layout_view.html`, whose jQuery 1.3.2 deps are long
 * gone). `layout-default.css` had zero references and only styled
 * plugin-generated resizers/togglers/masks, so the bare `ui-layout-*`
 * classes left in classic markup are inert. Retired outright (#7180/#7181
 * precedent): no first-party shim, because there are zero callers to shim.
 */
const RETIRED_7175 = [
  {
    rel: `${JSLIB}/jquery/plugins/jquery-layout/jquery.layout_and_plugins.js`,
    needles: ["jquery-layout/jquery.layout_and_plugins", "$.layout", "resizeJQuery"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-layout/jquery.layout_customresizer.js`,
    needles: ["jquery-layout/jquery.layout_customresizer", "resizeJQuery"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-layout/layout-default.css`,
    needles: ["jquery-layout/layout-default", "layout-default.css"],
  },
];
/** Issue #7181 retired cluster: deleted from all three trees, refs dropped. */
/** Issue #7178 retired bassistance-era form plugins (parent audit #5627).
 *
 * Dead upstream with no npm equivalent (Zaefferer tooltip 2008, bassistance
 * autocomplete 2007, Resig metadata 2006, Bram Stein text-overflow 2011,
 * Wong caret 2010): deleted from all three trees (cm/jslib,
 * cm/vendor/js/legacy, WebUI/war) with the common_js.jsp tags,
 * common_js/minuet bundle entries, common_css.jsp links, dashboard and
 * testing-page tags, and perc-packages control FileDescriptors dropped.
 * Replaced in kind: tooltips/autocompletes moved to the already-npm-tracked
 * jQuery UI 1.14 dist (#5660, call sites ported to the widget API;
 * autocomplete has no per-URL file left, the widget ships inside the
 * already-loaded jQuery UI bundle); metadata's last live call
 * (perc_site_map) was a no-op write to a temp object, removed;
 * text-overflow folded into native CSS ellipsis (same $.PercTextOverflow
 * API); caret ported to selectionStart/setSelectionRange. The sibling
 * print-this is npm-served at the same stable URL instead (pinned in
 * buildLegacyBundles.test.js), so only these six rows assert unreferenced
 * here.
 */
const RETIRED_7178 = [
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.tooltip.js`,
    needles: ["jquery-perc-retiredjs/jquery.tooltip"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.metadata.js`,
    needles: ["jquery-perc-retiredjs/jquery.metadata"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.text-overflow.js`,
    needles: ["jquery-perc-retiredjs/jquery.text-overflow"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.caret.js`,
    needles: ["jquery-perc-retiredjs/jquery.caret"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.autocomplete.js`,
    needles: ["jquery-perc-retiredjs/jquery.autocomplete"],
  },
];

/** Issue #7179 retired date cluster: deleted from all three trees, refs dropped.
 *
 * datepicker.js was a never-built jQuery UI stub (literal `@VERSION` stamp,
 * MIT header but no usable version): zero callers, superseded by the
 * npm-tracked jQuery UI 1.14 dist (#5660). Matt Kruse date.js v1.02 had
 * zero API callers repo-wide (no Date.parseString/Date.isValid/format
 * consumers outside its own copy); the FileDescriptors that declared it in
 * sys_CalendarSimple-adjacent widget controls (percQueryControl, image/page
 * auto-list, categoryList, fileAutoList, tagList, plus the PageAutoList
 * psx_archiveInfo user dependency) were vestigial and are dropped. Neither
 * file is replaced: there is nothing to shim with zero callers.
 */
const RETIRED_7179 = [
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/datepicker.js`,
    needles: ["jquery-perc-retiredjs/datepicker"],
  },
  {
    rel: `${JSLIB}/libraries/perc-retiredjs/date.js`,
    needles: ["libraries/perc-retiredjs/date"],
  },
];

/** Issue #7179 fork decision: the live Milesich timepicker stays vendored.
 *
 * jQuery UI Timepicker 0.2.1 (Martin Milesich, 2009, copyright-without-grant
 * = UNSTATED provenance) extends the jQuery UI datepicker with the
 * showTime/stepMinutes/stepHours/altTimeField/time24h options and renders
 * into #ui-timepicker-div — the exact surface the live sys_CalendarSimple
 * control, PercScheduleDialog, and PercPageView rely on (PercFinderView
 * retired in #8394).
 * Upstream is dead (milesich.com long gone) with no same-lineage npm
 * artifact; the only npm candidate, Trent Richardson's
 * jquery-ui-timepicker-addon 1.6.3 (MIT, 2016), is an incompatible lineage:
 * it exposes datetimepicker()/timepicker() methods (no datepicker()
 * showTime passthrough — the option would be silently ignored and the time
 * UI would disappear) and renders div.ui-timepicker-div (a class) instead
 * of the #ui-timepicker-div id the views' z-index handling targets, with
 * differently-named step options and value formats. Serving the addon at
 * the same stable URL would silently break the live schedule/calendar
 * controls, so the file stays vendored at its stable URLs (common_js.jsp
 * tags + common/minuet bundle entries unchanged) until those legacy
 * controls are rewritten or retired. This pin fails loudly on any banner,
 * license-marker, or consumer drift so the decision is revisited
 * consciously.
 */
const RETAINED_TIMEPICKER_FORK = {
  rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/timepicker.js`,
  bannerRe: /jQuery UI Timepicker 0\.2\.1/,
};

/** Issue #7500 mirror consolidation: both stale mirrors retired outright.
 *
 * The 7-file `cm/vendor/js/legacy` mirror of the live `cm/jslib` set and
 * the 9-file `WebUI/war/jslib` stale mirror carried zero live loads (no
 * JSP/bundle/minify reference outside audit prose; war/ is never
 * packaged — the WAR builds from src/main/webapp + target/generated-webui
 * + config overlays, see the #7167 guard in
 * webjarBuildCopiedAudit.test.js). Retired outright instead of synced at
 * build time: there was nothing to keep in sync. Single source of truth
 * is the live `cm/jslib` tree. This guard fails loudly if either mirror
 * resurrects.
 */
const RETIRED_MIRRORS_7500 = [
  "profiles/3x/jquery/plugins/jquery-perc-retiredjs/indicator.gif",
  "profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.deparam.js",
  "profiles/3x/jquery/plugins/jquery-perc-retiredjs/timepicker.js",
  "profiles/3x/jquery/plugins/jquery-percutils/jquery.percscrollable.js",
  "profiles/3x/jquery/plugins/jquery-percutils/jquery.percutils.js",
  "profiles/3x/jquery/plugins/jquery-percutils/jquery.percxmldom.js",
  "profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
  "profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
  "profiles/readme.txt",
];

/** Issue #7181 retired cluster: deleted from all three trees, refs dropped. */
const RETIRED_7181 = [
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/jquery.jmodal.js`,
    needles: ["jquery.jmodal", "fn.jmodal", "hideJmodal"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/tools.scrollable-1.1.2.js`,
    needles: ["tools.scrollable-1.1.2"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/tools.scrollable.mousewheel-1.0.1.js`,
    needles: ["scrollable.mousewheel"],
  },
  {
    rel: `${JSLIB}/libraries/perc-retiredjs/rAF.js`,
    needles: ["perc-retiredjs/rAF"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-testrunner/testrunner.js`,
    needles: ["testrunner/testrunner"],
  },
  {
    rel: `${JSLIB}/jquery/plugins/jquery-perc-retiredjs/json2.js`,
    needles: ["retiredjs/json2"],
  },
];

/** Issue #7502 single pinned copy (four byte-identical twins collapsed).
 *
 * Survivor: the stable CMS jslib URL the minify common-ui-bundle.json
 * entry already pointed at. Deleted: the jslib perc-retiredjs twin (zero
 * live consumers — no bundle entry, no JSP tag; the perc-packages
 * control XSLs note the controls never loaded it), both
 * cm/vendor/js/legacy mirrors, and both WebUI/war stale-mirror twins
 * (retired by the #7500 mirror consolidation: the mirrors carried zero
 * live loads and war/ is never packaged, so they were deleted outright
 * instead of synced).
 */
const PINNED_SIMPLEDATEFORMAT =
  `${JSLIB}/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js`;
const DEDUPED_SIMPLEDATEFORMAT = [
  {
    rel: `${JSLIB}/libraries/perc-retiredjs/simpledateformat.js`,
    needles: ["libraries/perc-retiredjs/simpledateformat"],
  },
  {
    rel: "profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
    vendor: true,
    needles: [
      "vendor/js/legacy/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat",
    ],
  },
  {
    rel: "profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
    vendor: true,
    needles: ["libraries/perc-retiredjs/simpledateformat"],
  },
];


/** Direct script loads in common_js.jsp that must survive until migration. */
const DIRECT_LOADS = [
  "jquery-perc-retiredjs/jquery.blockUI.js",
  "jquery-dropdown/jquery.dropdown.js",
  "jquery-perc-retiredjs/jquery.deparam.js",
  "jquery-perc-retiredjs/jquery.cookie.js",
  "jquery-perc-retiredjs/timepicker.js",
  // jQuery UI owns $.fn.tooltip/$.fn.autocomplete now (issue #7178); the
  // bassistance caret/text-overflow/metadata/tooltip/autocomplete tags are
  // gone from all three common_js.jsp twins.
  // #7181 carousel shim (first-party replacement for tools.scrollable).
  "jquery-percutils/jquery.percscrollable.js",
];

describe("jslib vendored-JS slice-1 audit (issue #7165)", () => {
  it("pins every third-party row with version + license banners", () => {
    // Slice #7179 drains the list: every audited third-party row is now
    // migrated to npm, retained under a recorded decision (timepicker fork,
    // simpledateformat), or retired. The loop below stays as the gate for
    // any row a future slice adds back.
    for (const [rel, bannerRe, licenseRe] of THIRD_PARTY) {
      const abs = path.join(WEBAPP_CM, rel);
      expect(fs.existsSync(abs), `missing audited file: ${rel}`).toBe(true);
      const head = readHead(abs);
      if (bannerRe !== null) {
        expect(head, `${rel} lost its version banner`).toMatch(bannerRe);
      }
      if (licenseRe !== null) {
        expect(head, `${rel} lost its license marker`).toMatch(licenseRe);
      } else {
        // UNKNOWN/UNSTATED provenance pinned: no license grant marker may
        // appear without a conscious test + migration-issue update. (Bare
        // copyright lines without a grant, e.g. timepicker.js, still count
        // as UNSTATED.)
        expect(head, `${rel} gained an unrecorded license marker`).not.toMatch(
          /licen[sc]e|\bmit\b|gpl|apache|public domain/i,
        );
      }
    }
  });

  it("retired #7181 cluster stays deleted and unreferenced (GPL jmodal gone)", () => {
    // The GPL-only jmodal grant must not reappear anywhere in the source
    // tree: the file is deleted and no reference to it (or its $.fn API)
    // may remain. Same for the retired scrollable pair, rAF, testrunner,
    // and json2.
    for (const { rel, needles } of RETIRED_7181) {
      for (const tree of [WEBAPP_CM, WAR_ROOT]) {
        const relNoJslib = rel.replace(/^jslib\//, "");
        const candidates =
          tree === WEBAPP_CM
            ? [
                path.join(tree, rel),
                path.join(tree, "vendor/js/legacy", relNoJslib),
              ]
            : [path.join(tree, rel)];
        for (const abs of candidates) {
          expect(fs.existsSync(abs), `retired file resurrected: ${abs}`).toBe(
            false,
          );
        }
      }
    }
    const roots = [WEBAPP_CM, MINIFY_DIR];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    for (const { rel, needles } of RETIRED_7181) {
      const base = path.basename(rel);
      const hits = [];
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|xls|xsl|js|json|css)$/.test(entry.name)) {
              // The first-party shim documents what it replaces in prose
              // ("retired jQuery Tools Scrollable"); only dotted file/API
              // references count as resurrections.
              if (full.endsWith("jquery.percscrollable.js")) continue;
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
      expect(hits, `retired ${base} still referenced`).toEqual([]);
    }
  });

  it("retired #7180 feed/XML cluster stays deleted and unreferenced (native shims in)", () => {
    // jsonp had zero callers (delivery calls use CORS $.ajax), jfeed is
    // replaced by the native delivery jfeed-shim, and both xmldom dupes are
    // replaced by the first-party jquery.percxmldom.js shim: the vendored
    // files are deleted and no reference to them (or their APIs) may remain
    // outside the shims that document what they replace.
    for (const { rel, needles } of RETIRED_7180) {
      for (const tree of [WEBAPP_CM, WAR_ROOT]) {
        const relNoJslib = rel.replace(/^jslib\//, "");
        const candidates =
          tree === WEBAPP_CM
            ? [
                path.join(tree, rel),
                path.join(tree, "vendor/js/legacy", relNoJslib),
              ]
            : [path.join(tree, rel)];
        for (const abs of candidates) {
          expect(fs.existsSync(abs), `retired file resurrected: ${abs}`).toBe(
            false,
          );
        }
      }
    }
    const roots = [WEBAPP_CM, MINIFY_DIR];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    for (const { rel, needles } of RETIRED_7180) {
      const base = path.basename(rel);
      const hits = [];
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|xls|xsl|js|json|css)$/.test(entry.name)) {
              // The first-party shim documents what it replaces in prose
              // ("retired jQuery xmlDOM Plugin"); only dotted file/API
              // references count as resurrections.
              if (full.endsWith("jquery.percxmldom.js")) continue;
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
      expect(hits, `retired ${base} still referenced`).toEqual([]);
    }
    // The replacement shim ships only from the single live tree: the
    // #7500 mirror consolidation retired the cm/vendor/js/legacy and
    // WebUI/war mirrors (zero live loads, war/ never packaged), pinned
    // absent by the RETIRED_MIRRORS_7500 guard below.
    const shim = `${JSLIB}/jquery/plugins/jquery-percutils/jquery.percxmldom.js`;
    const live = path.join(WEBAPP_CM, shim);
    expect(fs.existsSync(live), `percxmldom shim missing: ${live}`).toBe(
      true,
    );
  });

  it("retired #7175 layout cluster stays deleted and unreferenced (dead upstream, zero callers)", () => {
    // Dalman UI Layout 1.6.3: dead upstream, never instantiated in-product
    // (see RETIRED_7175). The vendored files are deleted and no reference
    // to them (or the $.layout plugin API) may remain outside the deleted
    // copies. Unlike #7180 there is no first-party shim: zero callers
    // means nothing to shim. (Bare ui-layout-* classes left in classic
    // markup and in the orphan droppable_layout.css are inert: no .layout()
    // instantiation exists to generate panes, resizers, or togglers.)
    for (const { rel, needles } of RETIRED_7175) {
      for (const tree of [WEBAPP_CM, WAR_ROOT]) {
        const relNoJslib = rel.replace(/^jslib\//, "");
        const candidates =
          tree === WEBAPP_CM
            ? [
                path.join(tree, rel),
                path.join(tree, "vendor/js/legacy", relNoJslib),
              ]
            : [path.join(tree, rel)];
        for (const abs of candidates) {
          expect(fs.existsSync(abs), `retired file resurrected: ${abs}`).toBe(
            false,
          );
        }
      }
    }
    // The reference walk covers the packaged control descriptors too:
    // control XSLs emit their FileDescriptors into live editor pages.
    const roots = [WEBAPP_CM, MINIFY_DIR, PACKAGES_ROOT];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    for (const { rel, needles } of RETIRED_7175) {
      const base = path.basename(rel);
      const hits = [];
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|xls|xsl|js|json|css)$/.test(entry.name)) {
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
      expect(hits, `retired ${base} still referenced`).toEqual([]);
    }
  });

  it("retired #7178 bassistance-era form plugins stay deleted and unreferenced", () => {
    // Dead upstream (2006-2011, no npm equivalent): the files are deleted
    // and no reference to them (or their stable jslib URLs) may remain —
    // the common_js.jsp tags, bundle entries, CSS links, and perc-packages
    // control FileDescriptors are all dropped. Tooltips/autocompletes live
    // on as the jQuery UI widgets (call sites ported; no per-URL
    // autocomplete file remains); metadata's last live call was a no-op;
    // text-overflow/caret are native now. The sibling print-this is
    // npm-served at the same URL (pinned in buildLegacyBundles.test.js),
    // so it is not in this list.
    for (const { rel, needles } of RETIRED_7178) {
      for (const tree of [WEBAPP_CM, WAR_ROOT]) {
        const relNoJslib = rel.replace(/^jslib\//, "");
        const candidates =
          tree === WEBAPP_CM
            ? [
                path.join(tree, rel),
                path.join(tree, "vendor/js/legacy", relNoJslib),
              ]
            : [path.join(tree, rel)];
        for (const abs of candidates) {
          expect(fs.existsSync(abs), `retired file resurrected: ${abs}`).toBe(
            false,
          );
        }
      }
    }
    // The reference walk covers the packaged control descriptors too:
    // control XSLs emit their FileDescriptors into live editor pages.
    const roots = [WEBAPP_CM, MINIFY_DIR, PACKAGES_ROOT];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    for (const { rel, needles } of RETIRED_7178) {
      const base = path.basename(rel);
      const hits = [];
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|xls|xsl|js|json|css)$/.test(entry.name)) {
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
      expect(hits, `retired ${base} still referenced`).toEqual([]);
    }
  });

  it("marks first-party shims with the Intersoft header (no migration)", () => {
    for (const rel of FIRST_PARTY) {
      const head = readHead(path.join(WEBAPP_CM, rel));
      expect(head, `${rel} is not marked first-party`).toMatch(
        /Intersoft Data Labs/,
      );
    }
  });

  it("pins the single Tim Down simpledateformat copy with provenance (issue #7502, not on npm)", () => {
    // Slice-3 dedupe: four byte-identical twins collapsed to one
    // provenance-bannered copy (same "not on npm, kept as committed
    // source" rule as #5665 — simpledateformat@0.0.0 is a README-less
    // stub, not the Tim Down lib). The duplicate must not come back, and
    // the banner must survive so the retain decision stays recorded.
    const survivor = path.join(WEBAPP_CM, PINNED_SIMPLEDATEFORMAT);
    expect(fs.existsSync(survivor), "pinned copy missing").toBe(true);
    const head = readHead(survivor, 8192);
    expect(head, "pinned copy lost its Tim Down header").toMatch(
      /Copyright 2007 Tim Down/,
    );
    expect(head, "pinned copy lost its Apache grant").toMatch(
      /Apache License/,
    );
    for (const [label, re] of [
      ["lineage marker", /timdown\.co\.uk\/code\/simpledateformat/],
      ["retain issue", /#7502/],
      ["stay-pinned guard", /stay-pinned/i],
      ["SPDX license", /SPDX:\s*Apache-2\.0/],
    ]) {
      expect(head, `pinned copy lost its ${label}`).toMatch(re);
    }
    // The collapsed twins stay deleted from every in-scope tree and
    // unreferenced (stable-URL loads, bundle entries). The WebUI/war
    // stale-mirror twins were retired by the #7500 mirror consolidation
    // (mirrors carried zero live loads, war/ never packaged), so the war
    // twins are pinned absent here too.
    for (const { rel, vendor, war, needles } of [
      ...DEDUPED_SIMPLEDATEFORMAT,
      {
        rel: "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
        war: true,
        needles: ["moment-jdateformatparser/simpledateformat"],
      },
      {
        rel: "jslib/profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
        war: true,
        needles: ["libraries/perc-retiredjs/simpledateformat"],
      },
    ]) {
      const abs = vendor
        ? path.join(WEBAPP_CM, "vendor/js/legacy", rel)
        : war
          ? path.join(WAR_ROOT, rel)
          : path.join(WEBAPP_CM, rel);
      expect(fs.existsSync(abs), `deduped twin resurrected: ${abs}`).toBe(
        false,
      );
    }
    const roots = [WEBAPP_CM, MINIFY_DIR];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    const hits = [];
    for (const { needles } of DEDUPED_SIMPLEDATEFORMAT) {
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|js|json|css)$/.test(entry.name)) {
              // The survivor documents what it replaced in prose ("the
              // jslib perc-retiredjs twin ..."); only dotted file/URL
              // references count as resurrections.
              if (full === path.join(WEBAPP_CM, PINNED_SIMPLEDATEFORMAT)) {
                continue;
              }
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
    }
    expect(hits, "deduped simpledateformat twin still referenced").toEqual(
      [],
    );
  });

  it("retired #7179 date cluster stays deleted and unreferenced", () => {
    // The never-built datepicker.js stub and the caller-less Matt Kruse
    // date.js are deleted from all three trees (cm/jslib,
    // cm/vendor/js/legacy, WebUI/war); the vestigial sys_CalendarSimple
    // datepicker.js descriptor and the widget-control date.js descriptors
    // (+ PageAutoList psx_archiveInfo user dependency) are dropped. Neither
    // file is replaced: zero callers means nothing to shim.
    for (const { rel, needles } of RETIRED_7179) {
      for (const tree of [WEBAPP_CM, WAR_ROOT]) {
        const relNoJslib = rel.replace(/^jslib\//, "");
        const candidates =
          tree === WEBAPP_CM
            ? [
                path.join(tree, rel),
                path.join(tree, "vendor/js/legacy", relNoJslib),
              ]
            : [path.join(tree, rel)];
        for (const abs of candidates) {
          expect(fs.existsSync(abs), `retired file resurrected: ${abs}`).toBe(
            false,
          );
        }
      }
    }
    // The reference walk covers the packaged control descriptors too:
    // control XSLs emit their FileDescriptors into live editor pages.
    const roots = [WEBAPP_CM, MINIFY_DIR, PACKAGES_ROOT];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    for (const { rel, needles } of RETIRED_7179) {
      const base = path.basename(rel);
      const hits = [];
      for (const root of roots) {
        const walk = (dir) => {
          for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, entry.name);
            if (entry.isDirectory()) {
              if (!skipDir(full)) walk(full);
            } else if (/\.(jsp|html|xls|xsl|js|json|css)$/.test(entry.name)) {
              const content = fs.readFileSync(full, "utf8");
              for (const needle of needles) {
                if (content.includes(needle)) hits.push(`${full} :: ${needle}`);
              }
            }
          }
        };
        walk(root);
      }
      expect(hits, `retired ${base} still referenced`).toEqual([]);
    }
    // sys_Templates.xsl lives outside the walked roots: the
    // sys_CalendarSimple datepicker.js descriptor must be gone while the
    // live timepicker.js descriptor (same AssociatedFileList) survives.
    const sysTemplates = path.join(
      FRONTEND_ROOT,
      "..",
      "..",
      "..",
      "..",
      "system",
      "cms",
      "content",
      "applications",
      "sys_resources",
      "ApplicationFiles",
      "stylesheets",
      "sys_Templates.xsl",
    );
    const sysContent = fs.readFileSync(sysTemplates, "utf8");
    expect(
      sysContent.includes("jquery-perc-retiredjs/datepicker"),
      "sys_CalendarSimple still declares the retired datepicker.js",
    ).toBe(false);
    expect(
      sysContent.includes("jquery-perc-retiredjs/timepicker.js"),
      "sys_CalendarSimple lost its live timepicker.js descriptor",
    ).toBe(true);
    // The retired stub used to supply $.datepicker on single-field editor
    // hosts (which load only jQuery + migrate); the npm-tracked jQuery UI
    // dist takes its place and must precede the fork that extends it.
    const uiIdx = sysContent.indexOf(
      "jquery/libraries/jquery-ui/jquery-ui.min.js",
    );
    const forkIdx = sysContent.indexOf("jquery-perc-retiredjs/timepicker.js");
    expect(uiIdx, "sys_CalendarSimple lost its jQuery UI descriptor").toBeGreaterThanOrEqual(
      0,
    );
    expect(
      uiIdx < forkIdx,
      "jQuery UI descriptor must precede the timepicker fork it feeds",
    ).toBe(true);
  });

  it("retains the Milesich timepicker under the recorded fork decision (issue #7179)", () => {
    // Dead upstream, no same-lineage npm artifact; the only npm candidate
    // (jquery-ui-timepicker-addon) is an incompatible lineage, so the file
    // stays vendored at its stable URLs. This pin fails loudly on banner,
    // provenance, or consumer drift so the decision is revisited
    // consciously instead of rotting.
    const { rel, bannerRe } = RETAINED_TIMEPICKER_FORK;
    // Single live tree: the #7500 mirror consolidation retired the
    // cm/vendor/js/legacy and WebUI/war mirrors (zero live loads, war/
    // never packaged), pinned absent by the RETIRED_MIRRORS_7500 guard
    // below — the pre-existing war byte-drift is gone with the mirror.
    const live = path.join(WEBAPP_CM, rel);
    expect(fs.existsSync(live), `retained timepicker missing: ${live}`).toBe(
      true,
    );
    expect(readHead(live), `retained timepicker lost its banner: ${live}`).toMatch(
      bannerRe,
    );
    // UNSTATED provenance pinned: no license grant may appear without a
    // conscious migration-issue update (bare copyright lines are not a
    // grant). The behavioral parity contract lives in
    // timepickerForkParity.test.js.
    expect(
      readHead(live),
      "retained timepicker gained an unrecorded license marker",
    ).not.toMatch(/licen[sc]e|\bmit\b|gpl|apache|public domain/i);
    // Live consumers must survive: direct common_js.jsp tags (both twins)
    // and the common/minuet bundle entries.
    for (const tree of ["app", "pages/app"]) {
      const jsp = path.join(WEBAPP_CM, tree, "includes", "common_js.jsp");
      expect(fs.readFileSync(jsp, "utf8")).toContain(
        "jquery-perc-retiredjs/timepicker.js",
      );
    }
    for (const bundle of [
      "common-bundles.json",
      "common-minuet-bundles.json",
    ]) {
      expect(fs.readFileSync(path.join(MINIFY_DIR, bundle), "utf8")).toContain(
        "jquery-perc-retiredjs/timepicker.js",
      );
    }
  });

  it("retired #7500 mirrors stay deleted (vendor + war consolidation)", () => {
    // Issue #7500 (parent audit #5627): the cm/vendor/js/legacy mirror and
    // the WebUI/war/jslib stale mirror of the live cm/jslib set are
    // retired outright — zero live loads, war/ never packaged. Neither
    // mirror may reappear (no file, no directory), and no live source may
    // reference either mirror path. The war/jslib tree is gone entirely
    // (its simpledateformat twins included); the htmldiff war twin under
    // war/widgets/ is separately owned (#7378 stay-pinned) and untouched.
    for (const rel of RETIRED_MIRRORS_7500) {
      const vendorAbs = path.join(WEBAPP_CM, "vendor/js/legacy", rel);
      expect(
        fs.existsSync(vendorAbs),
        `retired vendor mirror resurrected: ${vendorAbs}`,
      ).toBe(false);
      // The war mirror roots its own jslib/; the perc-retiredjs twin only
      // ever existed in war (live jslib copy was deduped by #7502).
      const warAbs = path.join(WAR_ROOT, "jslib", rel);
      expect(
        fs.existsSync(warAbs),
        `retired war mirror resurrected: ${warAbs}`,
      ).toBe(false);
    }
    expect(
      fs.existsSync(path.join(WEBAPP_CM, "vendor/js/legacy")),
      "retired vendor/js/legacy tree resurrected",
    ).toBe(false);
    expect(
      fs.existsSync(path.join(WAR_ROOT, "jslib")),
      "retired war/jslib tree resurrected",
    ).toBe(false);
    // No live source may load either mirror: walk the shipped trees and
    // the minify inputs (audit tests are the only allowed mention).
    const roots = [WEBAPP_CM, MINIFY_DIR];
    const skipDir = (p) =>
      p.split(path.sep).includes("jslib") ||
      p.split(path.sep).includes("vendor");
    const hits = [];
    for (const root of roots) {
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            if (!skipDir(full)) walk(full);
          } else if (/\.(jsp|html|js|json|css)$/.test(entry.name)) {
            const content = fs.readFileSync(full, "utf8");
            if (
              content.includes("vendor/js/legacy") ||
              content.includes("war/jslib")
            ) {
              hits.push(full);
            }
          }
        }
      };
      walk(root);
    }
    expect(hits, "live source references a retired mirror").toEqual([]);
  });

  it("common_js.jsp still loads the documented direct set", () => {
    for (const tree of ["app", "pages/app"]) {
      const jsp = path.join(
        WEBAPP_CM,
        tree,
        "includes",
        "common_js.jsp",
      );
      const content = fs.readFileSync(jsp, "utf8");
      for (const suffix of DIRECT_LOADS) {
        expect(content, `${tree} common_js.jsp lost ${suffix}`).toContain(
          suffix,
        );
      }
    }
  });

  it("slice-5A-F1: htmldiff.js RETAINED with provenance (#7378, stay-pinned)", () => {
    // Retain-with-provenance decision (issue #7378, parent audit #5627):
    // the revision-compare surface (compare.jsp twins) loads
    // cm/widgets/htmldiff.js directly. The cut is the tnwinc lineage
    // pinned at npm htmldiff@0.0.4 (2012-08-14, MIT); npm-track was
    // rejected with evidence (0.0.4 tarball ships no compiled JS, broken
    // main, coffee-script dep; upstream repo deleted after the 2026-04
    // archive, so no newer release can appear). This pin fails loudly on
    // banner, license, tree-divergence, or consumer drift so any silent
    // re-vendor or "upgrade" is revisited consciously. The behavioral
    // parity contract lives in htmldiffRetainParity.test.js.
    const live = path.join(WEBAPP_CM, "widgets/htmldiff.js");
    const warTwin = path.join(WAR_ROOT, "widgets/htmldiff.js");
    for (const abs of [live, warTwin]) {
      expect(fs.existsSync(abs), `htmldiff copy missing: ${abs}`).toBe(true);
      expect(readHead(abs), `${abs} lost its tnwinc marker`).toMatch(
        /tnwinc\/htmldiff\.js/,
      );
    }
    // #7378 reconciled the byte-drifted war twin: both trees ship the
    // same bannered cut (dual-ship lockstep per root AGENTS.md).
    expect(
      fs.readFileSync(live).equals(fs.readFileSync(warTwin)),
      "htmldiff live + war copies diverged (re-run the #7378 sync)",
    ).toBe(true);
    // Provenance banner pins (all recorded in the file head):
    // version lineage, SPDX license, copyright holder, retain issue, and
    // the archived-then-deleted upstream note.
    const head = readHead(live, 8192);
    for (const [label, re] of [
      ["version lineage", /htmldiff@0\.0\.4/],
      ["SPDX license", /SPDX:\s*MIT/],
      ["copyright holder", /The Network Inc/],
      ["retain issue", /#7378/],
      ["upstream deletion", /deleted/i],
      ["stay-pinned guard", /stay-pinned/i],
    ]) {
      expect(head, `retained htmldiff lost its ${label}: ${live}`).toMatch(re);
    }
    expect(head, "retained htmldiff lost its MIT grant").toMatch(
      /Permission is hereby granted/,
    );
    // #8117 retired the compare.jsp htmldiff window: compare.jsp now only
    // redirects to the React Assembly Compare view, so the remaining live
    // consumer is includes/common_js.jsp (the perc_webmgt pack retired in
    // #8394).
    for (const tree of ["app", "pages/app"]) {
      const common = fs.readFileSync(
        path.join(WEBAPP_CM, tree, "includes", "common_js.jsp"),
        "utf8",
      );
      expect(common, `${tree}/includes/common_js.jsp lost htmldiff`).toContain(
        "widgets/htmldiff.js",
      );
      const compare = fs.readFileSync(
        path.join(WEBAPP_CM, tree, "compare.jsp"),
        "utf8",
      );
      expect(
        compare,
        `${tree}/compare.jsp should be the #8117 SPA redirect`,
      ).toContain("spa.jsp?entry=assembly&mode=compare");
      expect(
        compare,
        `${tree}/compare.jsp must not load the retired htmldiff window`,
      ).not.toContain("widgets/htmldiff.js");
    }
    // The retired perc_webmgt page pack (#8394) no longer carries htmldiff.
    expect(
      fs.readFileSync(
        path.join(FRONTEND_ROOT, "..", "resources", "minify", "static-bundles.json"),
        "utf8",
      ),
      "static-bundles.json should not resurrect perc_webmgt/htmldiff",
    ).not.toContain("htmldiff");
  });

  it("slice-5A: orphan superfish.css twins stay deleted (retired #7380)", () => {
    // #7380 deleted the byte-identical pre-1.7.10 orphan twins
    // (cm/css/superfish.css, cm/app/css/legacy/superfish.css) plus the
    // WebUI/war mirror: live pages load the npm-backed jslib copies via
    // common_css.jsp instead. This guard fails loudly if any twin
    // resurrects or a JSP loads a non-jslib superfish.css.
    for (const abs of [
      path.join(WEBAPP_CM, "css/superfish.css"),
      path.join(WEBAPP_CM, "app/css/legacy/superfish.css"),
      path.join(WAR_ROOT, "css/superfish.css"),
    ]) {
      expect(fs.existsSync(abs), `orphan superfish.css resurrected: ${abs}`).toBe(
        false,
      );
    }
    const hits = [];
    for (const tree of ["app", "pages/app"]) {
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (entry.name.endsWith(".jsp")) {
            for (const line of fs.readFileSync(full, "utf8").split("\n")) {
              if (line.includes("superfish.css") && !line.includes("jslib/")) {
                hits.push(`${full} :: ${line.trim()}`);
              }
            }
          }
        }
      };
      walk(path.join(WEBAPP_CM, tree));
    }
    expect(hits, "orphan superfish.css gained a live JSP load").toEqual([]);
  });

  it("slice-5A: uploadify Flash payload stays deleted (retired #7380)", () => {
    // #7380 deleted the Uploadify 2.1.0 (2009, Flash-era) dirs plus both
    // perc_uploadify feature.xml entries (src twins + WebUI/war mirror):
    // the payload held only css+swf+fla while feature.xml declared
    // swfobject.js + jquery.uploadify.v2.1.0.min.js, which never existed in
    // the tree. This guard fails loudly if any of it resurrects.
    for (const sub of ["gadgets", "widgets"]) {
      const dir = path.join(
        WEBAPP_CM,
        sub,
        "repository/common/lib/uploadify",
      );
      expect(fs.existsSync(dir), `uploadify dir resurrected: ${dir}`).toBe(
        false,
      );
    }
    expect(
      fs.existsSync(
        path.join(
          WAR_ROOT,
          "gadgets/repository/common/lib/uploadify",
        ),
      ),
      `war uploadify dir resurrected`,
    ).toBe(false);
    for (const feat of [
      path.join(
        WEBAPP_CM,
        "..",
        "WEB-INF/classes/features/perc/uploadify/feature.xml",
      ),
      path.join(WEBAPP_CM, "WEB-INF/classes/features/perc/uploadify/feature.xml"),
      path.join(
        WAR_ROOT,
        "WEB-INF/classes/features/perc/uploadify/feature.xml",
      ),
    ]) {
      expect(fs.existsSync(feat), `uploadify feature.xml resurrected: ${feat}`).toBe(
        false,
      );
    }
    for (const missing of ["swfobject.js", "jquery.uploadify.v2.1.0.min.js"]) {
      const hits = [];
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (entry.name === missing) {
            hits.push(full);
          }
        }
      };
      walk(WEBAPP_CM);
      expect(hits, `declared uploadify script reappeared: ${missing}`).toEqual(
        [],
      );
    }
    const refHits = [];
    const roots = [
      path.join(WEBAPP_CM, "app"),
      path.join(WEBAPP_CM, "pages"),
      MINIFY_DIR,
    ];
    for (const root of roots) {
      const walk = (dir) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) {
            walk(full);
          } else if (/\.(jsp|js|json)$/.test(entry.name)) {
            if (full.includes("uploadify")) continue;
            if (fs.readFileSync(full, "utf8").includes("uploadify")) {
              refHits.push(full);
            }
          }
        }
      };
      walk(root);
    }
    expect(refHits, "uploadify gained a live reference").toEqual([]);
  });

  it("slice-5A: jQuery-UI theme served from npm (issue #7381 MIGRATED)", () => {
    // The vendored cm/themes/smoothness/jquery-ui-1.8.9.custom.css was the
    // stock 1.12.1 ThemeRoller smoothness bundle (filename drift, not a
    // custom cut — same widget set as the npm dist, MIT), so #7381 deleted
    // it and serves the Dependabot-tracked jquery-ui 1.14 dist theme at the
    // corrected URL themes/smoothness/jquery-ui.css via the
    // generated-webui overlay (STANDALONE_NPM_COPIES + NPM_LIBRARY_MAPPINGS
    // in scripts/build-legacy-bundles.cjs). This pin fails loudly if the
    // lie filename resurrects, the new URL loses its npm mapping/overlay
    // entries, an image url() stops resolving, or a consumer drifts back.
    const retired = path.join(
      WEBAPP_CM,
      "themes/smoothness/jquery-ui-1.8.9.custom.css",
    );
    expect(
      fs.existsSync(retired),
      "vendored lie-filename theme resurrected",
    ).toBe(false);
    // Mirror trees carry no live copy either (vendor/css/legacy + war
    // snapshots deleted with the live file; the perc-packages
    // web_resources images-only mirror has no css companion and stays for
    // the #7377 re-sweep to adjudicate).
    for (const abs of [
      path.join(
        WEBAPP_CM,
        "vendor/css/legacy/themes/smoothness/jquery-ui-1.8.9.custom.css",
      ),
      path.join(
        WAR_ROOT,
        "themes/smoothness/jquery-ui-1.8.9.custom.css",
      ),
    ]) {
      expect(fs.existsSync(abs), `mirror lie-filename theme present: ${abs}`).toBe(
        false,
      );
    }
    // #8074: editTemplate/users/webmgt/dashboard (+ pages twins) are retired —
    // no shipped JSP consumes the npm theme link anymore (PercPageModel.js
    // twins below remain the only theme-link consumers). The retired hosts
    // themselves must be gone from every tree.
    for (const tree of ["app", "pages/app"]) {
      for (const jspName of [
        "editTemplate.jsp",
        "users.jsp",
        "webmgt.jsp",
        "dashboard.jsp",
      ]) {
        expect(
          fs.existsSync(path.join(WEBAPP_CM, tree, jspName)),
          `#8074 retired host still present: ${tree}/${jspName}`,
        ).toBe(false);
      }
    }
    const NEW_URL = "themes/smoothness/jquery-ui.css";
    for (const jsRel of [
      "models/PercPageModel.js",
      "app/js/legacy/models/PercPageModel.js",
    ]) {
      const content = fs.readFileSync(path.join(WEBAPP_CM, jsRel), "utf8");
      expect(content, `${jsRel} lost npm theme load`).toContain(
        `/cm/${NEW_URL}`,
      );
      expect(content, `${jsRel} still loads the lie filename`).not.toContain(
        "jquery-ui-1.8.9.custom.css",
      );
    }
    // Image-path parity: every images/*.png the npm css references must
    // exist in the npm dist (copied to the sibling images/ dir by the
    // overlay). The two legacy ui-bg_flat_* files the npm theme dropped are
    // still served from src for the PercDatetimePicker/PercMultiDropDown
    // rules that reference them (see buildLegacyBundles.test.js).
    const npmCss = fs.readFileSync(
      path.join(
        FRONTEND_ROOT,
        "node_modules/jquery-ui/dist/themes/smoothness/jquery-ui.css",
      ),
      "utf8",
    );
    const refs = new Set(
      [...npmCss.matchAll(/url\("?images\/([^")]+)"?\)/g)].map((m) => m[1]),
    );
    expect(refs.size, "npm theme references no images").toBeGreaterThan(0);
    for (const img of refs) {
      expect(
        fs.existsSync(
          path.join(
            FRONTEND_ROOT,
            `node_modules/jquery-ui/dist/themes/smoothness/images/${img}`,
          ),
        ),
        `npm theme image missing from dist: ${img}`,
      ).toBe(true);
    }
  });

  it("slice-5A: CsrfGuard client + googleapis font import recorded (no migration issue)", () => {
    // Owasp.CsrfGuard.js (OWASP CSRFGuard, BSD 2011 Sheridan) is
    // version-locked to the server filter: recorded human-gate residual
    // (#5667 precedent), not an npm migration.
    const csrf = path.join(WEBAPP_CM, "WEB-INF/Owasp.CsrfGuard.js");
    expect(fs.existsSync(csrf), "CsrfGuard client missing").toBe(true);
    expect(readHead(csrf), "CsrfGuard lost its OWASP header").toMatch(
      /OWASP CSRFGuard Project/,
    );
    // perc_fonts_minuet.css carries a remote Google Fonts @import (a CDN
    // dependency, not a vendored lib): it ships inside the minuet bundle
    // with zero direct JSP loads. Recorded so a CDN-guard follow-on can
    // decide self-host vs allowlist; not a vendored-migration row.
    for (const rel of [
      "css/minuet/perc_fonts_minuet.css",
      "app/css/legacy/minuet/perc_fonts_minuet.css",
    ]) {
      const abs = path.join(WEBAPP_CM, rel);
      expect(fs.existsSync(abs), `font css missing: ${rel}`).toBe(true);
      expect(
        fs.readFileSync(abs, "utf8"),
        `${rel} lost its googleapis import`,
      ).toContain("fonts.googleapis.com");
    }
    expect(
      fs.readFileSync(
        path.join(MINIFY_DIR, "common-minuet-bundles.json"),
        "utf8",
      ),
      "minuet bundle lost perc_fonts_minuet",
    ).toContain("css/minuet/perc_fonts_minuet.css");
  });
});
