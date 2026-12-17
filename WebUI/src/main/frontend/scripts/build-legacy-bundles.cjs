#!/usr/bin/env node

/**
 * Legacy Bundle Builder
 * Concatenates JavaScript and CSS files according to the minify JSON bundle configs.
 * This replaces the functionality of the removed minify-maven-plugin.
 */

const fs = require("fs");
const path = require("path");

// Paths are relative to the WebUI directory (4 levels up from scripts/)
// scripts/ -> src/main/frontend/ -> src/main/ -> src/ -> WebUI/
const WEBUI_DIR = path.dirname(
  path.dirname(path.dirname(path.dirname(__dirname))),
);
// Legacy source tree lives under cm/ (plugins, jslib, services, css, …).
// Bundle configs list paths relative to that root (e.g. plugins/perc_utils.js).
// Served as /cm/ — do NOT use src/main/webapp alone (WAR root without those trees).
const WAR_DIR = path.join(WEBUI_DIR, "src/main/webapp", "cm");
const BUNDLE_CONFIG_DIR = path.join(WEBUI_DIR, "src/main/resources/minify");
// Generated only — never commit these. Maven war plugin overlays this dir.
const OUTPUT_DIR = path.join(WEBUI_DIR, "target/generated-webui/cm");
const NODE_MODULES_DIR = path.join(__dirname, "../node_modules");
// Delivery-tier common UI sources used by perc_common_ui.js (historically
// referenced as ../../delivery/common/js/... from WebUI/war/).
const DELIVERY_COMMON_JS_DIR = path.join(
  WEBUI_DIR,
  "..",
  "modules",
  "perc-common-ui-bundle",
  "src",
  "main",
  "js",
);

/** Intermediate bundles that must not be empty (phase-1 outputs). */
const REQUIRED_INTERMEDIATE_BUNDLES = [
  "shared-common.js",
  "shared-common-minuet.js",
  "shared-finder.js",
  "shared-common.css",
  "shared-common-minuet.css",
];

// Mapping of jslib paths to npm package names for npm-managed libraries.
// Classic-UI direct <script> loads use the npm-backed files
// (jquery.min.js / jquery-migrate.min.js / jquery-ui.min.js from issue #5660;
// popper.js / bowser es5.js from issue #5667), synced into
// target/generated-webui by STANDALONE_NPM_COPIES below.
const NPM_LIBRARY_MAPPINGS = {
  "jslib/profiles/3x/jquery/jquery.min.js": "jquery/dist/jquery.min.js",
  "jslib/profiles/3x/jquery/jquery-migrate.min.js":
    "jquery-migrate/dist/jquery-migrate.min.js",
  "jslib/profiles/3x/jquery/libraries/jquery-ui/jquery-ui.min.js":
    "jquery-ui/dist/jquery-ui.min.js",
  // jQuery-UI smoothness theme from npm (issue #7381, parent audit #5627).
  // The live cm/themes/smoothness/jquery-ui-1.8.9.custom.css was the stock
  // 1.12.1 ThemeRoller smoothness bundle (not a custom cut: same widget set
  // as the npm dist, MIT), so classic pages load the Dependabot-tracked
  // jquery-ui 1.14 dist theme at the corrected URL below via the
  // generated-webui overlay (STANDALONE_NPM_COPIES) instead. The mapping
  // also lets bundle configs resolve the theme path into node_modules.
  "themes/smoothness/jquery-ui.css":
    "jquery-ui/dist/themes/smoothness/jquery-ui.css",
  "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.js":
    "bootstrap/dist/js/bootstrap.bundle.js",
  // Bootstrap 4.6.2 (EOL) retired (issue #5661): every directly loaded or
  // bundled jslib bootstrap path resolves to npm bootstrap 5 (same package
  // the React SPA already tracks as ^5.3.8, Dependabot-visible).
  "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.min.js":
    "bootstrap/dist/js/bootstrap.bundle.min.js",
  "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.js":
    "bootstrap/dist/js/bootstrap.js",
  "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.min.js":
    "bootstrap/dist/js/bootstrap.min.js",
  "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.css":
    "bootstrap/dist/css/bootstrap.css",
  "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.min.css":
    "bootstrap/dist/css/bootstrap.min.css",
  // FontAwesome from npm (issue #6321, audit #5627): the vendored
  // cm/jslib copy was a CSS/JS VERSION MISMATCH (all.css 5.6.1 vs
  // fontawesome-all.js + v4-shims.js 5.3.1 — icons could silently miss)
  // and the JS pair had zero in-repo consumers (no bundle config or
  // page loads fontawesome-all.js / v4-shims.js; classic pages load only
  // all.css and use FA5-native `fas fa-*` classes). The single npm
  // 5.15.4 (5.x-final, exact-pinned: 6.x renames the `Font Awesome 5`
  // font families the widget CSS references) serves the consumed
  // all.css + webfonts via the generated-webui overlay; the unreferenced
  // 5.3.1 JS pair is retired outright with no mapping (Backgrid
  // precedent, issue #5664).
  "jslib/profiles/3x/libraries/fontawesome/css/all.css":
    "@fortawesome/fontawesome-free/css/all.css",
  "jslib/profiles/3x/libraries/bowser/es5.js": "bowser/es5.js",
  "jslib/profiles/3x/libraries/handlebars/handlebars-v4.7.8.js":
    "handlebars/dist/handlebars.js",
  "jslib/profiles/3x/libraries/popper/popper.js":
    "@popperjs/core/dist/umd/popper.js",
  // Classic-UI Moment.js (issue #5665): the vendored 2.29.4 copies were
  // deleted. Bundles resolve the stable jslib path from npm moment 2.31.0
  // (Dependabot-tracked). The with-locales dist preserves the locale data
  // the vendored file carried (delivery views call moment.locale()).
  // simpledateformat.js stays vendored: Tim Down's file is not on npm.
  "jslib/profiles/3x/libraries/momentjs/moment-with-locales.js":
    "moment/min/moment-with-locales.js",
  "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/moment-jdateformatparser.js":
    "moment-jdateformatparser/moment-jdateformatparser.js",
  // Classic-UI MVC stack (issue #5664): the vendored Backbone 1.4.0 and
  // Underscore 1.13.1 copies were deleted. Bundles keep resolving the stable
  // jslib paths from the npm graph (Dependabot-tracked: backbone ^1.6.0,
  // underscore ^1.13.7). Backgrid (~0.3.x, EOL ~2017) had zero in-repo
  // consumers, so it is retired with no mapping; DataTables
  // (datatables.net, already npm-tracked) is the grid going forward.
  "jslib/profiles/3x/libraries/underscore/underscore.js":
    "underscore/underscore.js",
  "jslib/profiles/3x/libraries/backbone/backbone.js": "backbone/backbone.js",
  "jslib/profiles/3x/libraries/qunit/qunit.js": "qunit/qunit/qunit.js",
  "jslib/profiles/3x/libraries/mousetrap/mousetrap.js":
    "mousetrap/mousetrap.js",
  // Retired with issue #5667 (no Modernizr consumers remain in classic UI;
  // the old key pointed at a non-existent jslib path / node CLI entry).
  "jslib/profiles/3x/libraries/animate.css/animate.css":
    "animate.css/animate.css",
  // jQuery plugin cluster from npm (issue #5663). The vendored
  // cm/jslib copies were deleted; classic pages keep loading the stable
  // jslib URLs, served from these npm dist files via the generated-webui
  // overlay (STANDALONE_NPM_COPIES) and bundle resolution below.
  "jslib/profiles/3x/jquery/plugins/jquery-form/jquery.form.js":
    "jquery-form/dist/jquery.form.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-validation/jquery.validate.js":
    "jquery-validation/dist/jquery.validate.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-validation/additional-methods.js":
    "jquery-validation/dist/additional-methods.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-jeditable/jquery.jeditable.js":
    "jquery-jeditable/dist/jquery.jeditable.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/superfish.js":
    "superfish/dist/js/superfish.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/hoverIntent.js":
    "superfish/dist/js/hoverIntent.js",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish.css":
    "superfish/dist/css/superfish.css",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-vertical.css":
    "superfish/dist/css/superfish-vertical.css",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-navbar.css":
    "superfish/dist/css/superfish-navbar.css",
  "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/megafish.css":
    "superfish/dist/css/megafish.css",
  "jslib/profiles/3x/jquery/plugins/jquery-hoverintent/jquery.hoverIntent.js":
    "hoverintent/dist/hoverintent.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-timeago/jquery.timeago.js":
    "timeago/jquery.timeago.js",
  "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.js":
    "jquery-ui-multiselect-widget/src/jquery.multiselect.js",
  "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.filter.js":
    "jquery-ui-multiselect-widget/src/jquery.multiselect.filter.js",
  // Tree widgets from npm (issue #5662). The vendored
  // cm/jslib copies (FancyTree 2.38.3 + the dead legacy tree plugin 1.1.0,
  // predecessor of FancyTree, retired outright) were deleted; classic finder
  // pages keep loading the stable jslib URLs, served from these
  // Dependabot-tracked npm dist files via the generated-webui overlay
  // (STANDALONE_NPM_COPIES) and bundle resolution below. The retired plugin
  // has no mapping or standalone entry: no app code invoked it.
  "jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js":
    "jquery.fancytree/dist/jquery.fancytree-all.min.js",
  "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.css":
    "jquery.fancytree/dist/skin-win8/ui.fancytree.css",
  "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.min.css":
    "jquery.fancytree/dist/skin-win8/ui.fancytree.min.css",
  // DataTables core swap (issue #6002). The vendored DataTables 1.12.1 core
  // (js/jquery.dataTables.js + css/jquery.dataTables.css) is deleted; the
  // legacy fn* instance API it provided is gone in the npm datatables.net
  // 3.x line, so every classic call site was rewritten to the 1.10+ API
  // (row()/cell()/draw()/destroy(), footerCallback/render). Classic pages
  // keep loading the stable jslib URLs, served from these Dependabot-tracked
  // npm dist files via the generated-webui overlay (STANDALONE_NPM_COPIES)
  // and bundle resolution below. DT3 core ships no CSS, so the stable CSS
  // URL resolves to the datatables.net-dt default styling (self-contained,
  // no image assets). Hungarian init options (bPaginate, sType, aoColumns,
  // oLanguage, fnRender excluded — rewritten) still auto-convert via
  // hungarianToCamel in the DT3 dist.
  "jslib/profiles/3x/jquery/plugins/jquery-datatables/js/jquery.dataTables.js":
    "datatables.net/js/dataTables.js",
  "jslib/profiles/3x/jquery/plugins/jquery-datatables/css/jquery.dataTables.css":
    "datatables.net-dt/css/dataTables.dataTables.css",
  // Claviska dropdown from npm (issue #7176, parent audit #5627). The npm
  // `jquery-dropdown` name is taken by an unrelated techhysahil package, but
  // the author's own scoped package `@claviska/jquery-dropdown` 2.0.3 is the
  // same upstream lineage (same `jqDropdown` API + `data-jq-dropdown`
  // delegation + `.jq-dropdown-*` classes, MIT). The vendored 2013 copies
  // were deleted; classic pages keep loading the stable jslib URLs, served
  // from these Dependabot-tracked npm dist files via the generated-webui
  // overlay (STANDALONE_NPM_COPIES) and bundle resolution below. Delta vs the
  // deleted copy (unobservable: zero in-repo callers): upstream lacks the
  // locally added cancelable `hide` event (`hideEvent.isDefaultPrevented()`)
  // and the `text-indent: 0` CSS rule.
  "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.js":
    "@claviska/jquery-dropdown/jquery.dropdown.js",
  "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.css":
    "@claviska/jquery-dropdown/jquery.dropdown.css",
  // blockUI + cookie from npm (issue #7177, parent audit #5627). The
  // vendored malsup blockUI 2.70 (locally reformatted: spaces/LF, typeof
  // setExpression check, trailing commas) is functionally identical to the
  // upstream `block-ui` 2.70.1 dist (same `$.blockUI/$.unblockUI/$.growlUI`
  // + `$.fn.block/$.fn.unblock` surface, MIT/GPL); the bannerless 1KB
  // `$.cookie` rewrite is a modern-syntax reimplementation of the Klaus
  // Hartl `jquery.cookie` 1.4.1 write path (expires-days/path/domain/secure)
  // with null-on-missing reads. Both vendored copies are deleted; classic
  // pages keep loading the stable jslib URLs, served from these
  // Dependabot-tracked npm dist files via the generated-webui overlay
  // (STANDALONE_NPM_COPIES) and bundle resolution below. Recorded deltas
  // (both unobservable at every in-repo call site): upstream blockUI keeps
  // the CRLF/tabs formatting, the `$.isFunction(setExpression)` check, and
  // no trailing commas; upstream cookie returns `undefined` (not `null`)
  // for a missing key — the two `JSON.parse($.cookie(...))` readers in
  // PercTemplateDesignView now default to `"null"` (same-as-before result,
  // plus it also hardens the pre-existing `JSON.parse("")` throw).
  "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.blockUI.js":
    "block-ui/jquery.blockUI.js",
  "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.cookie.js":
    "jquery.cookie/jquery.cookie.js",
  // Site-summary print dialog from npm (issue #7178, parent audit #5627).
  // The vendored copy carried no license banner anywhere in the file
  // (UNSTATED provenance); it is the jasonday printThis v1.x lineage
  // (`$.fn.printThis.defaults` with debug/importCSS/printContainer/loadCSS/
  // pageTitle/removeInline, hidden-iframe + contentWindow.print flow). The
  // same-lineage Dependabot-tracked npm `print-this` 2.0.0 (MIT) serves the
  // stable jslib URL via the generated-webui overlay (STANDALONE_NPM_COPIES)
  // and bundle resolution below. The only in-repo call,
  // PercSiteSummaryDialog `$content.printThis()` with no options, rides the
  // v1-compatible default path (hidden iframe, importCSS, printContainer,
  // contentWindow.print, iframe teardown); `$.isFunction` checks added in
  // v2 run under the jquery-migrate script the classic pages load first
  // (same risk class as the #7177 blockUI swap).
  "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.print-this.js":
    "print-this/printThis.js",
};

// List of bundle config files to process
const BUNDLE_CONFIGS = [
  "common-bundles.json",
  "common-minuet-bundles.json",
  "static-bundles.json",
  "common-ui-bundle.json",
];

/**
 * Content transforms applied to individual bundle sources during
 * concatenation (keyed by the bundle-config-relative path).
 *
 * CodeQL js/incomplete-sanitization #1467: moment's unescapeFormat strips
 * backslashes with a first-only string replace (`.replace('\\', '')`),
 * which only touches the first occurrence. The global-regex fix (`/\\/g`)
 * was previously hand-applied to the checked-in perc_common_ui.js twin
 * (issue #1366); with that twin deleted (issue #6017) the shipped bytes
 * come straight from the npm dist, so the builder applies the same fix at
 * concatenation time, everywhere the moment source is embedded
 * (perc_common_ui.js and the shared-common-minuet intermediate).
 * Each entry logs when applied and warns (without failing) when its search
 * snippet no longer matches — e.g. a moment upgrade that fixes upstream —
 * so the entry can retire instead of silently doing nothing.
 */
const CONTENT_TRANSFORMS = [
  {
    file: "jslib/profiles/3x/libraries/momentjs/moment-with-locales.js",
    search: ".replace('\\\\', '')",
    replace: ".replace(/\\\\/g, '')",
    issue: "#1467",
  },
];

/**
 * Apply CONTENT_TRANSFORMS entries for one bundle source file.
 * Operates on the already-read content; returns it unchanged when no entry
 * matches the file or the snippet is already gone.
 */
function applyContentTransforms(file, content) {
  let out = content;
  for (const t of CONTENT_TRANSFORMS) {
    if (file !== t.file) {
      continue;
    }
    const hits = out.split(t.search).length - 1;
    if (hits === 0) {
      console.warn(
        `  ⚠️  transform ${t.issue} did not match ${file}; upstream may have fixed it — retire the entry`,
      );
      continue;
    }
    out = out.split(t.search).join(t.replace);
    console.log(
      `  ✓ applied transform ${t.issue} to ${file} (${hits} occurrence(s))`,
    );
  }
  return out;
}

/**
 * Resolve a file path, checking node_modules first for npm packages, then
 * the cm app root (and the delivery common-ui module for legacy relative paths).
 */
function resolvePath(filePath, baseDir = WAR_DIR) {
  // Handle references to intermediate builds (these will be pre-built)
  if (filePath.includes("target/minify-common")) {
    // For intermediate bundles, look for previously built bundles in outputDR
    const filename = path.basename(filePath);
    return path.join(OUTPUT_DIR, filename);
  }

  // Check if this file is npm-managed
  if (NPM_LIBRARY_MAPPINGS[filePath]) {
    const npmPath = path.join(NODE_MODULES_DIR, NPM_LIBRARY_MAPPINGS[filePath]);
    if (fs.existsSync(npmPath)) {
      return npmPath;
    }
    // Fall back to jslib/ if npm module not found (shouldn't happen if npm install worked)
    console.warn(
      `  ⚠️  npm module not found for ${filePath}, falling back to jslib/`,
    );
  }

  // Legacy relative path from the old WebUI/war layout:
  //   ../../delivery/common/js/<rest>
  // now lives in modules/perc-common-ui-bundle/src/main/js/<rest>
  const deliveryPrefix = "../../delivery/common/js/";
  if (filePath.startsWith(deliveryPrefix)) {
    return path.join(
      DELIVERY_COMMON_JS_DIR,
      filePath.slice(deliveryPrefix.length),
    );
  }

  // Otherwise, resolve from the cm app root
  return path.join(baseDir, filePath);
}

/**
 * Read a file. Returns { content, missing, error } so callers can fail hard
 * when intermediate bundles would otherwise be silently empty, and distinguish
 * "not found" from I/O errors (permissions, etc.).
 */
function readFile(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      console.warn(`  ⚠️  Missing file: ${filePath}`);
      return { content: "", missing: true, error: false };
    }
    return {
      content: fs.readFileSync(filePath, "utf8"),
      missing: false,
      error: false,
    };
  } catch (err) {
    console.error(`  ❌ Error reading ${filePath}:`, err.message);
    return { content: "", missing: false, error: true };
  }
}

/**
 * Build bundles from a single config file.
 * @param {string} configFile
 * @param {number} processingPhase
 * @param {{ failOnMissing?: boolean }} options - When true (phase-1 intermediates),
 *   missing source files abort the build instead of writing empty concatenations.
 * @returns {{ missingCount: number }}
 */
function buildBundlesFromConfig(configFile, processingPhase = 1, options = {}) {
  const { failOnMissing = false } = options;
  const configPath = path.join(BUNDLE_CONFIG_DIR, configFile);
  let missingCount = 0;
  let errorCount = 0;

  if (!fs.existsSync(configPath)) {
    console.warn(`⚠️  Config file not found: ${configPath}`);
    return { missingCount: 1, errorCount: 0 };
  }

  console.log(`\n📦 Processing ${configFile} (Phase ${processingPhase})...`);

  const config = JSON.parse(fs.readFileSync(configPath, "utf8"));

  config.bundles.forEach((bundle) => {
    // Determine the output path with appropriate suffix
    let outputPath = path.join(OUTPUT_DIR, bundle.name);

    // Add .min suffix for final page bundles (not for intermediate bundles or common-ui)
    if (bundle.name.includes("jslibMin/") || bundle.name.includes("cssMin/")) {
      // Insert .min before the file extension for page bundles
      const dir = path.dirname(outputPath);
      const file = path.basename(outputPath);
      const ext = path.extname(file);
      const nameWithoutExt = path.basename(file, ext);
      outputPath = path.join(dir, `${nameWithoutExt}.min${ext}`);
    }

    const outputDirPath = path.dirname(outputPath);

    // Create output directory if it doesn't exist
    if (!fs.existsSync(outputDirPath)) {
      fs.mkdirSync(outputDirPath, { recursive: true });
    }

    console.log(`  📄 Building ${bundle.name}...`);

    // Concatenate all files for this bundle
    const parts = [];
    for (const file of bundle.files) {
      const fullPath = resolvePath(file);
      const { content, missing, error } = readFile(fullPath);
      if (missing) {
        missingCount += 1;
      }
      if (error) {
        errorCount += 1;
      }
      parts.push(applyContentTransforms(file, content));
    }
    const content = parts.join("\n");

    // Write the bundle
    fs.writeFileSync(outputPath, content, "utf8");
    const sizeKb = (content.length / 1024).toFixed(2);
    const outputName = path.relative(OUTPUT_DIR, outputPath);
    console.log(`    ✓ ${outputName} (${sizeKb}KB)`);
  });

  if (failOnMissing && (missingCount > 0 || errorCount > 0)) {
    const parts = [];
    if (missingCount > 0) {
      parts.push(`${missingCount} source file(s) missing`);
    }
    if (errorCount > 0) {
      parts.push(`${errorCount} source file(s) unreadable (I/O error)`);
    }
    throw new Error(
      `${configFile}: ${parts.join(
        ", ",
      )} while building intermediate bundles (source root: ${WAR_DIR})`,
    );
  }

  return { missingCount, errorCount };
}

/**
 * Standalone npm library files copied into the generated overlay for direct
 * <script> loading (outside of bundles). Dest paths are relative to OUTPUT_DIR
 * (target/generated-webui/cm/), never src/main/webapp/cm/ — writing into the
 * source tree breaks ai-build-integrity-maven-plugin seals (issue #1510).
 * maven-war-plugin overlays target/generated-webui onto the WAR at package time.
 *
 * Classic-UI trio (issue #5660): jQuery core + Migrate + UI are served ONLY
 * from these npm dist files. The vendored cm/jslib copies were deleted, so a
 * missing `required` entry must fail the build instead of shipping pages with
 * a 404 where jQuery used to load.
 *
 * Loader/misc infra (issue #5667): popper.js + bowser es5.js likewise come
 * ONLY from npm (Dependabot-tracked in frontend/package.json); their vendored
 * cm/jslib copies were deleted and the <script> tags keep stable URLs.
 */
const STANDALONE_NPM_COPIES = [
  {
    src: "jquery/dist/jquery.min.js",
    dest: "jslib/profiles/3x/jquery/jquery.min.js",
    required: true,
  },
  {
    src: "jquery-migrate/dist/jquery-migrate.min.js",
    dest: "jslib/profiles/3x/jquery/jquery-migrate.min.js",
    required: true,
  },
  {
    src: "jquery-ui/dist/jquery-ui.min.js",
    dest: "jslib/profiles/3x/jquery/libraries/jquery-ui/jquery-ui.min.js",
    required: true,
  },
  // jQuery-UI smoothness theme from npm (issue #7381, parent audit #5627).
  // The deleted cm/themes/smoothness/jquery-ui-1.8.9.custom.css was the
  // stock 1.12.1 smoothness bundle (filename drift, not a custom cut), so
  // the four legacy JSPs (+ pages twins, PercPageModel.js) load the
  // Dependabot-tracked jquery-ui 1.14 dist theme at the corrected stable
  // URL themes/smoothness/jquery-ui.css. The css url(images/...) refs
  // resolve against the sibling npm image copies below (image-path parity:
  // every images/*.png the npm css references is copied; the two legacy
  // ui-bg_flat_* files the npm theme dropped stay in src for the
  // PercDatetimePicker/PercMultiDropDown rules that still reference them).
  {
    src: "jquery-ui/dist/themes/smoothness/jquery-ui.css",
    dest: "themes/smoothness/jquery-ui.css",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_glass_55_fbf9ee_1x400.png",
    dest: "themes/smoothness/images/ui-bg_glass_55_fbf9ee_1x400.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_glass_65_ffffff_1x400.png",
    dest: "themes/smoothness/images/ui-bg_glass_65_ffffff_1x400.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_glass_75_dadada_1x400.png",
    dest: "themes/smoothness/images/ui-bg_glass_75_dadada_1x400.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_glass_75_e6e6e6_1x400.png",
    dest: "themes/smoothness/images/ui-bg_glass_75_e6e6e6_1x400.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_glass_95_fef1ec_1x400.png",
    dest: "themes/smoothness/images/ui-bg_glass_95_fef1ec_1x400.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-bg_highlight-soft_75_cccccc_1x100.png",
    dest: "themes/smoothness/images/ui-bg_highlight-soft_75_cccccc_1x100.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-icons_222222_256x240.png",
    dest: "themes/smoothness/images/ui-icons_222222_256x240.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-icons_2e83ff_256x240.png",
    dest: "themes/smoothness/images/ui-icons_2e83ff_256x240.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-icons_454545_256x240.png",
    dest: "themes/smoothness/images/ui-icons_454545_256x240.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-icons_888888_256x240.png",
    dest: "themes/smoothness/images/ui-icons_888888_256x240.png",
    required: true,
  },
  {
    src: "jquery-ui/dist/themes/smoothness/images/ui-icons_cd0a0a_256x240.png",
    dest: "themes/smoothness/images/ui-icons_cd0a0a_256x240.png",
    required: true,
  },
  {
    src: "@popperjs/core/dist/umd/popper.js",
    dest: "jslib/profiles/3x/libraries/popper/popper.js",
    required: true,
  },
  {
    src: "bowser/es5.js",
    dest: "jslib/profiles/3x/libraries/bowser/es5.js",
    required: true,
  },
  {
    // Classic-UI QUnit test harness (issue #6068): the only consumer is the
    // manual cm/testing + cm/pages/testing runner pages, which load the
    // stable jslib URL and cm/css/qunit.css directly. The vendored 2.6.2
    // copies (jslib, vendor mirror, war snapshot, plus the stale 1.x-era
    // cm/css copy and the unreferenced cm/app/css/legacy copy) were deleted.
    // Served from the npm 2.6.2 dist (Dependabot-tracked devDep): the npm
    // bytes are the same QUnit 2.6.2 release as the deleted vendored copy
    // (identical version/date stamp; only prettier reformatting differs),
    // so the runner pages behave exactly as before.
    src: "qunit/qunit/qunit.js",
    dest: "jslib/profiles/3x/libraries/qunit/qunit.js",
    required: true,
  },
  {
    src: "qunit/qunit/qunit.css",
    dest: "jslib/profiles/3x/libraries/qunit/qunit.css",
    required: true,
  },
  {
    src: "qunit/qunit/qunit.css",
    dest: "css/qunit.css",
    required: true,
  },
  {
    // Classic-UI Handlebars (issue #5666): the vulnerable vendored
    // handlebars-v4.0.12.js and the duplicate v4.7.8 copies were deleted.
    // Classic pages keep loading the stable versioned URL, now served from
    // the npm 4.7.10 dist (Dependabot-tracked) via the generated overlay.
    src: "handlebars/dist/handlebars.js",
    dest: "jslib/profiles/3x/libraries/handlebars/handlebars-v4.7.8.js",
    required: true,
  },
  // jQuery plugin cluster from npm (issue #5663). Dest paths are the stable
  // classic-UI jslib URLs (common_js.jsp / common_css.jsp / bundle configs
  // keep referencing them unchanged); sources are the Dependabot-tracked npm
  // dist files. The vendored copies were deleted, so every entry is required.
  {
    src: "jquery-form/dist/jquery.form.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-form/jquery.form.js",
    required: true,
  },
  {
    src: "jquery-validation/dist/jquery.validate.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-validation/jquery.validate.js",
    required: true,
  },
  {
    src: "jquery-validation/dist/additional-methods.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-validation/additional-methods.js",
    required: true,
  },
  {
    src: "jquery-jeditable/dist/jquery.jeditable.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-jeditable/jquery.jeditable.js",
    required: true,
  },
  {
    src: "superfish/dist/js/superfish.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/superfish.js",
    required: true,
  },
  {
    src: "superfish/dist/js/hoverIntent.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/hoverIntent.js",
    required: true,
  },
  {
    src: "superfish/dist/css/superfish.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish.css",
    required: true,
  },
  {
    src: "superfish/dist/css/superfish-vertical.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-vertical.css",
    required: true,
  },
  {
    src: "superfish/dist/css/superfish-navbar.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-navbar.css",
    required: true,
  },
  {
    src: "superfish/dist/css/megafish.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/megafish.css",
    required: true,
  },
  {
    src: "hoverintent/dist/hoverintent.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-hoverintent/jquery.hoverIntent.js",
    required: true,
  },
  {
    src: "timeago/jquery.timeago.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-timeago/jquery.timeago.js",
    required: true,
  },
  {
    src: "jquery-ui-multiselect-widget/src/jquery.multiselect.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.js",
    required: true,
  },
  {
    src: "jquery-ui-multiselect-widget/src/jquery.multiselect.filter.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.filter.js",
    required: true,
  },
  // Tree widgets from npm (issue #5662). Dest paths are the stable
  // classic-UI jslib URLs (finder_js.jsp direct loads + shared-finder
  // bundle keep referencing them unchanged); sources are the
  // Dependabot-tracked npm dist files, including the win8 skin images the
  // css resolves relatively. The vendored copies were deleted, so every
  // entry is required.
  {
    src: "jquery.fancytree/dist/jquery.fancytree-all.min.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/ui.fancytree.min.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.min.css",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/icons.gif",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/icons.gif",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/icons-rtl.gif",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/icons-rtl.gif",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/loading.gif",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/loading.gif",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/vline.gif",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/vline.gif",
    required: true,
  },
  {
    src: "jquery.fancytree/dist/skin-win8/vline-rtl.gif",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/vline-rtl.gif",
    required: true,
  },
  // Bootstrap 5 from npm (issue #5661): classic pages load bootstrap from
  // these stable jslib URLs (common_js.jsp, dashboard.jsp, test/logs.jsp).
  // The vendored 4.6.2 copies were deleted, so every entry is required.
  {
    src: "bootstrap/dist/js/bootstrap.bundle.js",
    dest: "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.js",
    required: true,
  },
  {
    src: "bootstrap/dist/js/bootstrap.bundle.min.js",
    dest: "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.min.js",
    required: true,
  },
  {
    src: "bootstrap/dist/css/bootstrap.min.css",
    dest: "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.min.css",
    required: true,
  },
  // FontAwesome 5.15.4 from npm (issue #6321). Classic pages
  // (dashboard/editTemplate/importTemplate/pageNotFound/users/webmgt.jsp
  // plus PercMobilePreview.js) load all.css from this stable jslib URL,
  // whose `../webfonts/` relative refs resolve against the sibling
  // webfont copies below. The vendored 5.6.1/5.3.1 trees were deleted,
  // so every entry is required.
  {
    src: "@fortawesome/fontawesome-free/css/all.css",
    dest: "jslib/profiles/3x/libraries/fontawesome/css/all.css",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-brands-400.eot",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-brands-400.eot",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-brands-400.svg",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-brands-400.svg",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-brands-400.ttf",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-brands-400.ttf",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-brands-400.woff",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-brands-400.woff",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-brands-400.woff2",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-brands-400.woff2",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-regular-400.eot",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-regular-400.eot",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-regular-400.svg",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-regular-400.svg",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-regular-400.ttf",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-regular-400.ttf",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-regular-400.woff",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-regular-400.woff",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-regular-400.woff2",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-regular-400.woff2",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-solid-900.eot",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-solid-900.eot",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-solid-900.svg",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-solid-900.svg",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-solid-900.ttf",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-solid-900.ttf",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-solid-900.woff",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-solid-900.woff",
    required: true,
  },
  {
    src: "@fortawesome/fontawesome-free/webfonts/fa-solid-900.woff2",
    dest: "jslib/profiles/3x/libraries/fontawesome/webfonts/fa-solid-900.woff2",
    required: true,
  },
  // DataTables 3.x core + default styling from npm (issue #6002). The
  // vendored 1.12.1 copies were deleted, so both entries are required:
  // without them classic pages 404 where the DT grid used to load.
  {
    src: "datatables.net/js/dataTables.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-datatables/js/jquery.dataTables.js",
    required: true,
  },
  {
    src: "datatables.net-dt/css/dataTables.dataTables.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-datatables/css/jquery.dataTables.css",
    required: true,
  },
  // Claviska dropdown from npm (issue #7176). Dest paths are the stable
  // classic-UI jslib URLs (both common_js.jsp / common_css.jsp twins keep
  // referencing them unchanged); sources are the Dependabot-tracked
  // `@claviska/jquery-dropdown` 2.0.3 dist files. The vendored 2013 copies
  // were deleted, so both entries are required.
  {
    src: "@claviska/jquery-dropdown/jquery.dropdown.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.js",
    required: true,
  },
  {
    src: "@claviska/jquery-dropdown/jquery.dropdown.css",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.css",
    required: true,
  },
  // blockUI + cookie from npm (issue #7177). Dest paths are the stable
  // classic-UI jslib URLs (both common_js.jsp twins keep referencing them
  // unchanged); sources are the Dependabot-tracked `block-ui` 2.70.1
  // (malsup lineage) and `jquery.cookie` 1.4.1 (Klaus Hartl lineage) dist
  // files. The vendored copies were deleted, so both entries are required.
  {
    src: "block-ui/jquery.blockUI.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.blockUI.js",
    required: true,
  },
  {
    src: "jquery.cookie/jquery.cookie.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.cookie.js",
    required: true,
  },
  // printThis from npm (issue #7178). Dest path is the stable classic-UI
  // jslib URL (perc_admin.packed.js keeps bundling it unchanged); source
  // is the Dependabot-tracked `print-this` 2.0.0 (jasonday lineage, MIT)
  // dist file. The vendored copy was deleted, so the entry is required.
  {
    src: "print-this/printThis.js",
    dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.print-this.js",
    required: true,
  },
];

/**
 * Copy standalone npm library files into target/generated-webui/cm/ so they can
 * be loaded individually via <script> tags (e.g. sys_aaPageHeader.html).
 * Does not write under src/main/webapp (source tree stays sealed).
 * Throws when a `required` npm source is missing (fail-fast for the #5660 trio).
 */
function syncStandaloneNpmLibraries() {
  console.log(
    "📋 Phase 0: Syncing standalone npm libraries to target/generated-webui/cm/...",
  );

  STANDALONE_NPM_COPIES.forEach(({ src, dest, required }) => {
    const srcPath = path.join(NODE_MODULES_DIR, src);
    const destPath = path.join(OUTPUT_DIR, dest);
    const destDir = path.dirname(destPath);

    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }

    if (!fs.existsSync(srcPath)) {
      const message = `npm file not found: ${srcPath}`;
      if (required) {
        throw new Error(`syncStandaloneNpmLibraries: ${message}`);
      }
      console.warn(`  ⚠️  ${message}`);
      return;
    }

    fs.copyFileSync(srcPath, destPath);
    const sizeKb = (fs.statSync(destPath).size / 1024).toFixed(2);
    console.log(`  ✓ ${dest} (${sizeKb}KB from npm → generated-webui)`);
  });
}

/**
 * Assert intermediate shared-* bundles exist and are non-trivial so Maven
 * packaging never ships empty placeholders when sources fail to resolve.
 */
function assertRequiredIntermediates() {
  const minBytes = 1024;
  for (const name of REQUIRED_INTERMEDIATE_BUNDLES) {
    const out = path.join(OUTPUT_DIR, name);
    if (!fs.existsSync(out)) {
      throw new Error(`Required intermediate bundle missing: ${out}`);
    }
    const size = fs.statSync(out).size;
    if (size < minBytes) {
      throw new Error(
        `Required intermediate bundle too small (${size} bytes): ${out}`,
      );
    }
  }
}

/**
 * Main build process
 */
function main() {
  console.log("🔨 Building legacy JavaScript and CSS bundles...\n");
  console.log(`   Source root:   ${WAR_DIR}`);
  console.log(`   Output:        ${OUTPUT_DIR}`);
  console.log(`   Configs:       ${BUNDLE_CONFIG_DIR}\n`);

  try {
    // Phase 0: Copy standalone npm libraries into generated-webui only (not src/)
    syncStandaloneNpmLibraries();

    // Phase 1: Build intermediate common bundles (shared-common.js, shared-finder.js, etc.)
    // Fail hard on missing sources — these are the only packaging inputs for
    // shared-common* / shared-finder (no longer checked into git).
    buildBundlesFromConfig("common-bundles.json", 1, { failOnMissing: true });
    buildBundlesFromConfig("common-minuet-bundles.json", 1, {
      failOnMissing: true,
    });
    assertRequiredIntermediates();

    // Phase 2: Build final page-specific bundles (which reference the intermediate ones)
    buildBundlesFromConfig("static-bundles.json", 2);
    buildBundlesFromConfig("common-ui-bundle.json", 2);

    // Phase 3: Create compatibility aliases for non-.min versions (classic
    // hosts requested non-min names; PercProcessMonitor.jsp retired in #8344)
    console.log("\n🔗 Creating compatibility aliases...");
    const jslibMinDir = path.join(OUTPUT_DIR, "jslibMin");
    const cssMinDir = path.join(OUTPUT_DIR, "cssMin");

    if (fs.existsSync(jslibMinDir)) {
      fs.readdirSync(jslibMinDir).forEach((file) => {
        if (file.endsWith(".min.js")) {
          const minFile = file;
          const nonMinFile = file.replace(".min.js", ".js");
          const src = path.join(jslibMinDir, minFile);
          const dest = path.join(jslibMinDir, nonMinFile);
          try {
            fs.copyFileSync(src, dest);
            console.log(`  ✓ ${nonMinFile} (alias for ${minFile})`);
          } catch (err) {
            console.error(
              `  ❌ Error creating alias ${nonMinFile}: ${err.message}`,
            );
          }
        }
      });
    }

    if (fs.existsSync(cssMinDir)) {
      fs.readdirSync(cssMinDir).forEach((file) => {
        if (file.endsWith(".min.css")) {
          const minFile = file;
          const nonMinFile = file.replace(".min.css", ".css");
          const src = path.join(cssMinDir, minFile);
          const dest = path.join(cssMinDir, nonMinFile);
          try {
            fs.copyFileSync(src, dest);
            console.log(`  ✓ ${nonMinFile} (alias for ${minFile})`);
          } catch (err) {
            console.error(
              `  ❌ Error creating alias ${nonMinFile}: ${err.message}`,
            );
          }
        }
      });
    }

    console.log("\n✅ Legacy bundles built successfully!");
  } catch (err) {
    console.error("\n❌ Error building bundles:", err.message || err);
    process.exit(1);
  }
}

if (require.main === module) {
  main();
}

module.exports = {
  WEBUI_DIR,
  WAR_DIR,
  OUTPUT_DIR,
  BUNDLE_CONFIG_DIR,
  REQUIRED_INTERMEDIATE_BUNDLES,
  NPM_LIBRARY_MAPPINGS,
  STANDALONE_NPM_COPIES,
  CONTENT_TRANSFORMS,
  resolvePath,
  applyContentTransforms,
  buildBundlesFromConfig,
  assertRequiredIntermediates,
  syncStandaloneNpmLibraries,
  main,
};
