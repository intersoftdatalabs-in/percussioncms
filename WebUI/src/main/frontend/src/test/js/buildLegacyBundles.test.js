/**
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
 * Regression tests for the legacy intermediate bundle builder.
 *
 * shared-common.js / shared-common-minuet.js (and CSS siblings) are
 * generated into target/generated-webui/cm/ and must not be
 * checked into src/main/webapp/cm/. These tests pin:
 *
 *   1. The source root is webapp/cm (so plugins/, jslib/, services/ resolve).
 *   2. Every phase-1 intermediate source file exists under that root.
 *   3. A real build writes non-trivial intermediate bundles under
 *      target/generated-webui/cm/.
 *
 * Without (1)/(2), the builder used to silently write near-empty
 * concatenations while committed megabyte blobs still shipped in the WAR —
 * the drift that drove CodeQL false positives on the checked-in copies.
 */

import { describe, expect, it, vi } from "vitest";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// src/test/js -> frontend root scripts/ (CommonJS builder stays .cjs under
// package `"type": "module"` so createRequire can load its exports).
const builder = require(
  path.resolve(__dirname, "../../../scripts/build-legacy-bundles.cjs"),
);

const {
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
} = builder;

/** Minimum expected size for a real shared-common.js (npm jquery alone is ~300KB). */
const MIN_SHARED_COMMON_BYTES = 100 * 1024;

describe("legacy intermediate bundle builder", () => {
  it("uses src/main/webapp/cm as the source root (portable Path segments)", () => {
    const normalized = WAR_DIR.split(path.sep).join("/");
    expect(normalized.endsWith("src/main/webapp/cm")).toBe(true);
    expect(fs.existsSync(path.join(WAR_DIR, "plugins", "perc_utils.js"))).toBe(
      true,
    );
  });

  it("writes intermediates only under target/generated-webui/cm", () => {
    const normalized = OUTPUT_DIR.split(path.sep).join("/");
    expect(normalized.includes("target/generated-webui/cm")).toBe(true);
  });

  it("resolves every common-bundles.json source under the cm tree", () => {
    const configPath = path.join(BUNDLE_CONFIG_DIR, "common-bundles.json");
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const missing = [];
    for (const bundle of config.bundles) {
      for (const file of bundle.files) {
        if (file.includes("target/minify-common")) {
          continue;
        }
        const full = resolvePath(file);
        if (!fs.existsSync(full)) {
          missing.push(`${bundle.name}: ${file} -> ${full}`);
        }
      }
    }
    expect(missing, missing.join("\n")).toEqual([]);
  });

  it("resolves every common-minuet-bundles.json source under the cm tree", () => {
    const configPath = path.join(
      BUNDLE_CONFIG_DIR,
      "common-minuet-bundles.json",
    );
    const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
    const missing = [];
    for (const bundle of config.bundles) {
      for (const file of bundle.files) {
        if (file.includes("target/minify-common")) {
          continue;
        }
        const full = resolvePath(file);
        if (!fs.existsSync(full)) {
          missing.push(`${bundle.name}: ${file} -> ${full}`);
        }
      }
    }
    expect(missing, missing.join("\n")).toEqual([]);
  });

  it("builds non-trivial shared-common* intermediates", () => {
    // Integration-style: exercises real resolvePath + concatenation. Writes under
    // target/generated-webui/cm (OUTPUT_DIR), which is gitignored. Requires npm
    // packages for jquery/etc. when WAR_DIR maps to npm; skips if node_modules absent.
    const jquery = path.join(
      path.dirname(path.dirname(path.dirname(__dirname))),
      "node_modules",
      "jquery",
      "dist",
      "jquery.js",
    );
    if (!fs.existsSync(jquery)) {
      // Hermetic CI without frontend node_modules still gets resolution tests above.
      return;
    }

    buildBundlesFromConfig("common-bundles.json", 1, { failOnMissing: true });
    buildBundlesFromConfig("common-minuet-bundles.json", 1, {
      failOnMissing: true,
    });
    assertRequiredIntermediates();

    for (const name of REQUIRED_INTERMEDIATE_BUNDLES) {
      const out = path.join(OUTPUT_DIR, name);
      expect(fs.existsSync(out), out).toBe(true);
      const size = fs.statSync(out).size;
      expect(size, `${name} size ${size}`).toBeGreaterThan(1024);
    }

    const sharedCommon = path.join(OUTPUT_DIR, "shared-common.js");
    expect(fs.statSync(sharedCommon).size).toBeGreaterThan(
      MIN_SHARED_COMMON_BYTES,
    );

    // Perc-written source must appear in the concatenation (not only npm libs).
    const content = fs.readFileSync(sharedCommon, "utf8");
    expect(content).toMatch(/perc_utils|htmlEntities/);
  });

  it("does not require intermediate bundles under the committed webapp tree", () => {
    // Documents the gitignore contract: packaging uses generated-webui only.
    const webappCm = path.join(WAR_DIR);
    for (const name of REQUIRED_INTERMEDIATE_BUNDLES) {
      // If a local leftover exists it is fine; git must not track it.
      // This test only asserts the packaging source of truth is OUTPUT_DIR.
      expect(path.join(OUTPUT_DIR, name)).not.toBe(path.join(webappCm, name));
    }
  });

  it("does not keep standalone npm mins under the committed webapp tree", () => {
    // Regenerable vendor mins live only under target/generated-webui (issue #1510).
    for (const { dest } of STANDALONE_NPM_COPIES) {
      const sourcePath = path.join(WAR_DIR, dest);
      expect(
        fs.existsSync(sourcePath),
        `source must not contain regenerable ${dest}: ${sourcePath}`,
      ).toBe(false);
    }
  });

  it("syncs standalone npm libraries only under target/generated-webui (issue #1510)", () => {
    // Writing into src/main/webapp/cm breaks ai-build-integrity-maven-plugin seals:
    // generate-hashes (validate) then npm-build-legacy rewrites sealed .js files.
    expect(Array.isArray(STANDALONE_NPM_COPIES)).toBe(true);
    expect(STANDALONE_NPM_COPIES.length).toBeGreaterThan(0);

    const nodeModulesRoot = path.join(
      path.dirname(path.dirname(path.dirname(__dirname))),
      "node_modules",
    );
    const jqueryMin = path.join(
      nodeModulesRoot,
      "jquery",
      "dist",
      "jquery.min.js",
    );
    if (!fs.existsSync(jqueryMin)) {
      return;
    }

    // Ensure source tree stays clean before and after sync.
    for (const { dest } of STANDALONE_NPM_COPIES) {
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }

    syncStandaloneNpmLibraries();

    for (const { dest } of STANDALONE_NPM_COPIES) {
      const generated = path.join(OUTPUT_DIR, dest);
      expect(fs.existsSync(generated), generated).toBe(true);
      // Non-empty (not a fixed KB floor): skin gifs synced for #5662 are
      // legitimately sub-KB (vline.gif is 852 bytes), as are the small
      // plugin CSS assets (issue #5663, e.g. superfish-vertical ~1KB).
      expect(fs.statSync(generated).size).toBeGreaterThan(0);
      const generatedNorm = generated.split(path.sep).join("/");
      expect(generatedNorm.includes("target/generated-webui/cm")).toBe(true);
      expect(generatedNorm.includes("src/main/webapp")).toBe(false);
      // Source tree must still be free of regenerable mins after the build.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
  });
});

/**
 * Classic-UI jQuery trio from npm (issue #5660).
 *
 * The vendored cm/jslib copies (jquery-3.6.0.js, jquery-migrate-3.3.2.js,
 * libraries/jquery-ui/*) and the unbuilt `@VERSION` root jquery-ui.js copies
 * were deleted. Classic pages now load the versionless npm-backed mins, synced
 * into target/generated-webui/cm by syncStandaloneNpmLibraries and overlaid
 * onto the WAR at package time. These tests pin:
 *
 *   1. The trio is present in STANDALONE_NPM_COPIES and marked required.
 *   2. Synced bytes are byte-identical to the node_modules dist files
 *      (npm-tracked, Dependabot-visible via frontend package.json).
 *   3. The synced trio carries the expected npm versions
 *      (jQuery 4.x + Migrate 4.x + UI 1.14.x).
 *   4. Bundle-config jslib paths for the trio resolve into node_modules
 *      (NPM_LIBRARY_MAPPINGS), never into deleted vendored files.
 *   5. A missing required npm source fails the build instead of shipping
 *      pages with a 404 where jQuery used to load.
 */
describe("classic-UI jQuery trio from npm (issue #5660)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");

  const TRIO = [
    {
      src: "jquery/dist/jquery.min.js",
      dest: "jslib/profiles/3x/jquery/jquery.min.js",
      versionRe: /jQuery v4\./,
    },
    {
      src: "jquery-migrate/dist/jquery-migrate.min.js",
      dest: "jslib/profiles/3x/jquery/jquery-migrate.min.js",
      versionRe: /jQuery Migrate v4\./,
    },
    {
      src: "jquery-ui/dist/jquery-ui.min.js",
      dest: "jslib/profiles/3x/jquery/libraries/jquery-ui/jquery-ui.min.js",
      versionRe: /jQuery UI - v1\.14\./,
    },
  ];

  it("pins the required trio in STANDALONE_NPM_COPIES", () => {
    for (const { src, dest } of TRIO) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs trio bytes identical to the npm dist files", () => {
    const missing = TRIO.map(({ src }) => path.join(NODE_MODULES, src)).filter(
      (p) => !fs.existsSync(p),
    );
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest, versionRe } of TRIO) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      // The deleted vendored version must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
  });

  it("resolves trio bundle paths into node_modules, not vendored files", () => {
    for (const { dest } of TRIO) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBeDefined();
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
    // Deleted vendored names must not resolve back into the source tree.
    expect(
      NPM_LIBRARY_MAPPINGS["jslib/profiles/3x/jquery/jquery-3.6.0.js"],
    ).toBeUndefined();
    expect(
      NPM_LIBRARY_MAPPINGS[
        "jslib/profiles/3x/jquery/libraries/jquery-ui/jquery-ui.js"
      ],
    ).toBeUndefined();
  });

  it("fails fast when a required npm source is missing", () => {
    const jquerySrc = path.join(NODE_MODULES, "jquery/dist/jquery.min.js");
    const realExists = fs.existsSync;
    const spy = vi.spyOn(fs, "existsSync").mockImplementation((p) => {
      if (String(p) === jquerySrc) {
        return false;
      }
      return realExists(p);
    });
    try {
      expect(() => syncStandaloneNpmLibraries()).toThrow(
        /syncStandaloneNpmLibraries: npm file not found/,
      );
    } finally {
      spy.mockRestore();
    }
  });
});

/**
/**
 * Classic-UI loader/misc infra from npm (issue #5667).
 *
 * popper.js + bowser es5.js are still loaded directly by classic pages
 * (common_js.jsp x2, contentEdit.xsl) at stable jslib URLs, but the bytes
 * are now the Dependabot-tracked npm dist files
 * (@popperjs/core 2.11.8 + bowser 2.15.0 from frontend/package.json), synced
 * into target/generated-webui/cm by syncStandaloneNpmLibraries. json2.js is
 * dropped outright (native JSON on every baseline browser) and the dead
 * vendored-only trees (mousetrap/, requirejs/, modernizr-custom.js,
 * vendored animate.css) are deleted. These tests pin:
 *
 *   1. The pair is present in STANDALONE_NPM_COPIES and marked required.
 *   2. Synced bytes are byte-identical to the node_modules dist files and
 *      carry the expected npm version markers.
 *   3. Bundle-config jslib paths for the pair resolve into node_modules.
 *   4. json2.js is gone from both bundle configs and has no npm mapping
 *      (dropped, not migrated).
 *   5. Every deleted vendored file resolves to a path that no longer exists
 *      (no silent fallback back into the source tree).
 */
describe("classic-UI loader/misc infra from npm (issue #5667)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");

  const PAIR = [
    {
      src: "@popperjs/core/dist/umd/popper.js",
      dest: "jslib/profiles/3x/libraries/popper/popper.js",
      versionRe: /@popperjs\/core v2\.11\./,
    },
    {
      src: "bowser/es5.js",
      dest: "jslib/profiles/3x/libraries/bowser/es5.js",
      versionRe: /lancedikson\/bowser/,
    },
  ];

  // NOTE: popper.js + bowser es5.js are intentionally absent here — they are
  // npm-served (covered by the pair tests above) and resolve into
  // node_modules by design.
  const DELETED_VENDORED = [
    "jslib/profiles/3x/libraries/mousetrap/mousetrap.js",
    "jslib/profiles/3x/libraries/animate.css/animate.css",
    "jslib/profiles/3x/libraries/perc-retiredjs/json2.js",
    "jslib/profiles/3x/libraries/requirejs/require.js",
    "jslib/profiles/3x/libraries/requirejs/init.js",
    "jslib/modernizer/modernizr-custom.js",
  ];

  // Drop set with no npm mapping at all: nothing may resolve them.
  const UNMAPPED_DELETED = [
    "jslib/profiles/3x/libraries/perc-retiredjs/json2.js",
    "jslib/profiles/3x/libraries/requirejs/require.js",
    "jslib/profiles/3x/libraries/requirejs/init.js",
    "jslib/modernizer/modernizr-custom.js",
  ];

  it("pins the required pair in STANDALONE_NPM_COPIES", () => {
    for (const { src, dest } of PAIR) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs pair bytes identical to the npm dist files", () => {
    const missing = PAIR.map(({ src }) => path.join(NODE_MODULES, src)).filter(
      (p) => !fs.existsSync(p),
    );
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest, versionRe } of PAIR) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      // The deleted vendored copy must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
    // Bowser ships the npm-tracked 2.15.x line (was vendored es5 build).
    const bowserPkg = JSON.parse(
      fs.readFileSync(path.join(NODE_MODULES, "bowser", "package.json"), "utf8"),
    );
    expect(bowserPkg.version).toMatch(/^2\.15\./);
  });

  it("resolves pair bundle paths into node_modules, not vendored files", () => {
    for (const { dest } of PAIR) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBeDefined();
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
    // The retired modernizr key (nonexistent jslib path / node CLI target)
    // must stay out of the mappings.
    expect(
      NPM_LIBRARY_MAPPINGS["jslib/profiles/3x/libraries/modernizer/modernizr.custom.js"],
    ).toBeUndefined();
  });

  it("drops json2.js from bundles instead of migrating it", () => {
    for (const configFile of ["common-bundles.json", "common-minuet-bundles.json"]) {
      const configPath = path.join(BUNDLE_CONFIG_DIR, configFile);
      const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
      const hits = [];
      for (const bundle of config.bundles) {
        for (const file of bundle.files) {
          if (file.includes("json2")) {
            hits.push(`${bundle.name}: ${file}`);
          }
        }
      }
      expect(hits, `${configFile} still bundles json2:\n${hits.join("\n")}`).toEqual(
        [],
      );
    }
    expect(
      NPM_LIBRARY_MAPPINGS["jslib/profiles/3x/libraries/perc-retiredjs/json2.js"],
    ).toBeUndefined();
  });

  it("deleted vendored files are gone from the source tree", () => {
    for (const dest of DELETED_VENDORED) {
      expect(
        fs.existsSync(path.join(WAR_DIR, dest)),
        `deleted vendored file still in source tree: ${dest}`,
      ).toBe(false);
    }
    // The unmapped drop set must resolve nowhere on disk (no silent
    // fallback back into the source tree).
    for (const dest of UNMAPPED_DELETED) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `unexpected npm mapping for dropped ${dest}`,
      ).toBeUndefined();
      const resolved = resolvePath(dest);
      expect(
        fs.existsSync(resolved),
        `deleted vendored file still resolves: ${dest} -> ${resolved}`,
      ).toBe(false);
    }
  });
});

/**
 * Classic-UI QUnit test harness from npm (issue #6068).
 *
 * The only consumers are the manual cm/testing + cm/pages/testing runner
 * pages, which load `../jslib/profiles/3x/libraries/qunit/qunit.js` and
 * `../css/qunit.css` directly (no minify bundle config references qunit).
 * The vendored 2.6.2 copies (cm/jslib, the cm/vendor/js/legacy mirror, and
 * the war/ mirror, plus the stale 1.x-era cm/css copy and the unreferenced
 * cm/app/css/legacy copy) were deleted. The stable WAR URLs are now served
 * from the npm qunit dist (exact-pinned devDep in frontend/package.json) via
 * syncStandaloneNpmLibraries; the bundle-config
 * jslib path resolves through NPM_LIBRARY_MAPPINGS. At migration time the
 * npm bytes were the same QUnit release as the deleted vendored copy
 * (identical version/date stamp; only prettier reformatting differs), so the
 * runner pages behave exactly as before. The pinned devDep version is the
 * single source of truth for the shipped harness version (issue #6288) —
 * never a hardcoded literal in this file. These tests pin:
 *
 *   1. The trio is present in STANDALONE_NPM_COPIES and marked required.
 *   2. Synced bytes are byte-identical to the node_modules dist files and
 *      the shipped qunit.js carries the pinned version marker.
 *   3. The bundle-config jslib qunit.js path resolves into node_modules.
 *   4. Every deleted vendored copy is gone from all three trees (webapp cm,
 *      vendor mirror, war mirror) including both css locations.
 *   5. The runner pages still reference the same stable URLs (refs
 *      unwired — pages unaffected).
 */
describe("classic-UI QUnit test harness from npm (issue #6068)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;
  const WEBUI_DIR = path.dirname(
    path.dirname(path.dirname(FRONTEND_ROOT)),
  );

  // Declared qunit devDep pin — the single source of truth for the shipped
  // harness version (issue #6288: a tip commit bumped the pin 2.6.2 -> 2.26.0
  // while this file still hardcoded 2.6.2). A leading range prefix is
  // stripped so "^x.y.z"-style pins still match the QUnit banner stamp.
  function expectedQunitVersion() {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8"),
    );
    const declared =
      pkg.devDependencies?.qunit ?? pkg.dependencies?.qunit;
    if (!declared) {
      throw new Error(
        "qunit must be pinned in frontend package.json (issue #6288)",
      );
    }
    return {
      declared: String(declared),
      numeric: String(declared).replace(/^[~^>=< ]+/, ""),
    };
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const QUNIT_VERSION_RE = new RegExp(
    `QUnit ${escapeRegExp(expectedQunitVersion().numeric)}`,
  );

  const TRIO = [
    {
      src: "qunit/qunit/qunit.js",
      dest: "jslib/profiles/3x/libraries/qunit/qunit.js",
      versionRe: QUNIT_VERSION_RE,
    },
    {
      src: "qunit/qunit/qunit.css",
      dest: "jslib/profiles/3x/libraries/qunit/qunit.css",
      versionRe: /#qunit-tests/,
    },
    {
      src: "qunit/qunit/qunit.css",
      dest: "css/qunit.css",
      versionRe: /#qunit-tests/,
    },
  ];

  const DELETED_VENDORED = [
    [WEBAPP_CM, "jslib/profiles/3x/libraries/qunit/qunit.js"],
    [WEBAPP_CM, "jslib/profiles/3x/libraries/qunit/qunit.css"],
    [WEBAPP_CM, "css/qunit.css"],
    [WEBAPP_CM, "app/css/legacy/qunit.css"],
    [
      path.join(WEBAPP_CM, "vendor/js/legacy"),
      "profiles/3x/libraries/qunit/qunit.js",
    ],
    [
      path.join(WEBAPP_CM, "vendor/js/legacy"),
      "profiles/3x/libraries/qunit/qunit.css",
    ],
  ];
  const DELETED_WAR_MIRROR = [
    "jslib/profiles/3x/libraries/qunit/qunit.js",
    "jslib/profiles/3x/libraries/qunit/qunit.css",
    "css/qunit.css",
  ];

  it("pins the required trio in STANDALONE_NPM_COPIES", () => {
    for (const { src, dest } of TRIO) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("escapes every regex metacharacter in the version pin", () => {
    expect(escapeRegExp("2.26.0+build")).toBe("2\\.26\\.0\\+build");
    // The constructed banner pattern matches the literal pin only — a "+"
    // in the pin must not become a one-or-more quantifier.
    const re = new RegExp(`QUnit ${escapeRegExp("2.26.0+build")}`);
    expect("QUnit 2.26.0+build").toMatch(re);
    expect("QUnit 2.26.00build").not.toMatch(re);
    expect(QUNIT_VERSION_RE.source).toContain(
      escapeRegExp(expectedQunitVersion().numeric),
    );
  });

  it("syncs trio bytes identical to the npm dist files", () => {
    const missing = TRIO.map(({ src }) => path.join(NODE_MODULES, src)).filter(
      (p) => !fs.existsSync(p),
    );
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest, versionRe } of TRIO) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      // The deleted vendored copy must not leak back into the source tree.
      expect(fs.existsSync(path.join(WEBAPP_CM, dest))).toBe(false);
    }
    // Installed dist must be the declared pin, so runner pages are
    // unaffected by the sourcing change. Exact pins compare equal; ranged
    // pins must at least share the declared major.minor line.
    const qunitPkg = JSON.parse(
      fs.readFileSync(path.join(NODE_MODULES, "qunit", "package.json"), "utf8"),
    );
    const { declared, numeric } = expectedQunitVersion();
    if (/^[~^>=<]/.test(declared.trim())) {
      const line = numeric.split(".").slice(0, 2).join(".");
      expect(
        qunitPkg.version.startsWith(`${line}.`),
        `installed qunit ${qunitPkg.version} is off the declared ${declared} line`,
      ).toBe(true);
    } else {
      expect(qunitPkg.version).toBe(numeric);
    }
  });

  it("resolves the jslib qunit.js bundle path into node_modules", () => {
    const dest = "jslib/profiles/3x/libraries/qunit/qunit.js";
    expect(NPM_LIBRARY_MAPPINGS[dest], `no npm mapping for ${dest}`).toBe(
      "qunit/qunit/qunit.js",
    );
    const resolved = resolvePath(dest);
    const normalized = resolved.split(path.sep).join("/");
    expect(normalized).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
  });

  it("deleted vendored copies are gone from every tree", () => {
    for (const [root, rel] of DELETED_VENDORED) {
      const candidate = path.join(root, rel);
      expect(
        fs.existsSync(candidate),
        `vendored copy must be gone: ${candidate}`,
      ).toBe(false);
    }
    for (const rel of DELETED_WAR_MIRROR) {
      const candidate = path.join(WEBUI_DIR, "war", rel);
      expect(
        fs.existsSync(candidate),
        `vendored war-mirror copy must be gone: ${candidate}`,
      ).toBe(false);
    }
  });

  it("runner pages keep referencing the stable qunit URLs", () => {
    // The migration rewires sourcing, not refs: both page trees must still
    // load the same WAR-relative qunit.js + qunit.css.
    for (const page of [
      "testing/test_PercMetadataService.html",
      "pages/testing/test_PercMetadataService.html",
    ]) {
      const html = fs.readFileSync(path.join(WEBAPP_CM, page), "utf8");
      expect(html).toContain("jslib/profiles/3x/libraries/qunit/qunit.js");
      expect(html).toContain("../css/qunit.css");
    }
  });
});

/**
 * Classic-UI Handlebars from npm (issue #5666).
 *
 * The vendored classic-UI copies (handlebars-v4.0.12.js — affected by known
 * template-escape CVEs such as CVE-2021-20922, fixed in >= 4.7.7 — and the
 * duplicate handlebars-v4.7.8.js, under cm/jslib, cm/vendor/js/legacy, and
 * the war/ mirror) were deleted. Classic pages now load the stable versioned
 * URL `jslib/profiles/3x/libraries/handlebars/handlebars-v4.7.8.js`, synced
 * from the npm 4.7.10 dist (Dependabot-tracked in frontend package.json)
 * into target/generated-webui/cm by syncStandaloneNpmLibraries and overlaid
 * onto the WAR at package time; the minify bundle configs resolve the same
 * path through NPM_LIBRARY_MAPPINGS. These tests pin:
 *
 *   1. The entry is present in STANDALONE_NPM_COPIES and marked required.
 *   2. Synced bytes are byte-identical to the node_modules dist file.
 *   3. The shipped version is >= 4.7.7 (CVE floor) and matches package.json.
 *   4. The bundle-config jslib path resolves into node_modules, never into
 *      deleted vendored files.
 *   5. No common_js.jsp (webapp or war mirror) still references v4.0.12.
 *   6. Template-rendering parity on the exact dist classic UI ships:
 *      interpolation, #if/#unless, subexpression helpers, and HTML escaping
 *      of double-stash output (the CVE class) vs raw triple-stash.
 */
describe("classic-UI Handlebars from npm (issue #5666)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;

  const SRC = "handlebars/dist/handlebars.js";
  const DEST = "jslib/profiles/3x/libraries/handlebars/handlebars-v4.7.8.js";
  const VULNERABLE_DEST =
    "jslib/profiles/3x/libraries/handlebars/handlebars-v4.0.12.js";

  function loadShippedHandlebars() {
    const distPath = path.join(NODE_MODULES, SRC);
    if (!fs.existsSync(distPath)) {
      return null;
    }
    return require(distPath);
  }

  function atLeastMinimumVersion(version, minimum) {
    const parts = String(version).split(".").map(Number);
    const floor = String(minimum).split(".").map(Number);
    for (let i = 0; i < floor.length; i += 1) {
      if (parts[i] !== floor[i]) {
        return parts[i] > floor[i];
      }
    }
    return true;
  }

  it("pins the required standalone copy for the versioned URL", () => {
    const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === DEST);
    expect(entry, `missing standalone copy for ${DEST}`).toBeDefined();
    expect(entry.src).toBe(SRC);
    expect(entry.required).toBe(true);
  });

  it("syncs handlebars bytes identical to the npm dist file", () => {
    const distPath = path.join(NODE_MODULES, SRC);
    if (!fs.existsSync(distPath)) {
      // Hermetic CI without frontend node_modules: presence pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    const generated = fs.readFileSync(path.join(OUTPUT_DIR, DEST));
    const npmDist = fs.readFileSync(distPath);
    expect(generated.equals(npmDist), `${DEST} differs from npm ${SRC}`).toBe(
      true,
    );
    // The deleted vendored copies must not leak back into the source tree.
    expect(fs.existsSync(path.join(WEBAPP_CM, DEST))).toBe(false);
    expect(fs.existsSync(path.join(WEBAPP_CM, VULNERABLE_DEST))).toBe(false);
    expect(
      fs.existsSync(
        path.join(WEBAPP_CM, "vendor/js/legacy", VULNERABLE_DEST),
      ),
    ).toBe(false);
  });

  it("ships Handlebars >= 4.7.7 matching the npm package version", () => {
    const Handlebars = loadShippedHandlebars();
    if (Handlebars === null) {
      return;
    }
    const pkg = JSON.parse(
      fs.readFileSync(path.join(NODE_MODULES, "handlebars/package.json"), "utf8"),
    );
    expect(Handlebars.VERSION).toBe(pkg.version);
    expect(
      atLeastMinimumVersion(Handlebars.VERSION, "4.7.7"),
      `shipped Handlebars ${Handlebars.VERSION} is below the CVE floor 4.7.7`,
    ).toBe(true);
  });

  it("resolves the bundle-config handlebars path into node_modules", () => {
    expect(NPM_LIBRARY_MAPPINGS[DEST]).toBe(SRC);
    const resolved = resolvePath(DEST);
    const normalized = resolved.split(path.sep).join("/");
    expect(normalized).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
    // The deleted vulnerable name must have no npm mapping of its own.
    expect(NPM_LIBRARY_MAPPINGS[VULNERABLE_DEST]).toBeUndefined();
  });

  it("points every common_js.jsp at v4.7.8, never v4.0.12", () => {
    const jsps = [
      path.join(WEBAPP_CM, "app/includes/common_js.jsp"),
      path.join(WEBAPP_CM, "pages/app/includes/common_js.jsp"),
      path.join(WEBUI_DIR, "war/app/includes/common_js.jsp"),
    ];
    for (const jsp of jsps) {
      const content = fs.readFileSync(jsp, "utf8");
      expect(content, `${jsp} still loads vulnerable v4.0.12`).not.toContain(
        "handlebars-v4.0.12",
      );
      expect(content, `${jsp} must load npm-backed v4.7.8`).toContain(
        "handlebars/handlebars-v4.7.8.js",
      );
    }
  });

  it("renders classic alert-style templates identically (parity)", () => {
    const Handlebars = loadShippedHandlebars();
    if (Handlebars === null) {
      return;
    }
    // Mirrors templateResponseFooterAlert in minuetCommonTemplates:
    // unless-branch, nested path, and escaped interpolation.
    const footer = Handlebars.compile(
      '<div class="alert alert-{{#unless result.warning}}success{{else}}warning{{/unless}}">{{source}}:{{#unless result.warning}}{{result.status}}{{else}}{{result.warning}}{{/unless}}</div>',
    );
    expect(
      footer({ source: "Publish", result: { status: "ok" } }),
    ).toBe('<div class="alert alert-success">Publish:ok</div>');
    expect(
      footer({ source: "Publish", result: { warning: "staged" } }),
    ).toBe('<div class="alert alert-warning">Publish:staged</div>');
    // Mirrors templateFullScreenDialog: {{#if}} block plus a subexpression
    // helper in the classic (validatePropertyValue name 'warning') shape.
    Handlebars.registerHelper("validatePropertyValue", (value, expected) => value === expected);
    const dialog = Handlebars.compile(
      '<div class="{{#if (validatePropertyValue type \'warning\')}}inverse{{else}}branded{{/if}}">{{#if title}}<span>{{title}}</span>{{/if}}</div>',
    );
    expect(dialog({ type: "warning", title: "Hi" })).toBe(
      '<div class="inverse"><span>Hi</span></div>',
    );
    expect(dialog({ type: "info" })).toBe('<div class="branded"></div>');
    Handlebars.unregisterHelper("validatePropertyValue");
  });

  it("escapes double-stash output and passes triple-stash raw (CVE class)", () => {
    const Handlebars = loadShippedHandlebars();
    if (Handlebars === null) {
      return;
    }
    const evil = '<script>alert("x")</script>';
    // {{...}} must HTML-escape attacker markup (the template-escape CVE class
    // fixed in >= 4.7.7); {{{...}}} stays raw for intentional markup.
    expect(Handlebars.compile("{{source}}")({ source: evil })).toBe(
      "&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;",
    );
    expect(Handlebars.compile("{{{source}}}")({ source: "<b>ok</b>" })).toBe(
      "<b>ok</b>",
    );
  });
});

/**
 * Classic-UI Moment.js from npm (issue #5665).
 *
 * The vendored Moment 2.29.4 copies (`moment-with-locales.js` under cm/jslib,
 * cm/vendor/js/legacy, and the war/ mirror) and the vendored
 * `moment-jdateformatparser.js` copies in the same trees were deleted.
 * Classic bundles (common-ui-bundle.json, common-minuet-bundles.json) keep
 * loading the stable jslib paths, now resolved from the npm graph
 * (Dependabot-tracked in frontend package.json: moment ^2.31.0,
 * moment-jdateformatparser ^1.2.1) via NPM_LIBRARY_MAPPINGS. These tests pin:
 *
 *   1. The moment + plugin jslib paths resolve into node_modules, never into
 *      deleted vendored files — and the mapping points at the with-locales
 *      dist (delivery views call moment.locale(); the old bare
 *      moment/moment.js mapping carried no locale data).
 *   2. The shipped moment version matches the npm package version.
 *   3. Date formatting/parity on the exact dist classic UI ships: the
 *      `moment(dateString).format("L LTS")` shape from PercCommonMinuetView,
 *      duration humanize, German locale output, and the Java-format
 *      translation helpers (toMomentFormatString/formatWithJDF/toJDFString).
 *   4. No vendored moment/plugin copies remain in any of the three trees,
 *      while the single pinned simpledateformat.js copy is retained (Tim
 *      Down's file is not published on npm — same "not on npm, kept as
 *      committed source" rule as modules/perc-common-ui-bundle; four
 *      byte-identical twins collapsed by #7502).
 */
describe("classic-UI Moment.js from npm (issue #5665)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;

  const MOMENT_DEST =
    "jslib/profiles/3x/libraries/momentjs/moment-with-locales.js";
  const MOMENT_SRC = "moment/min/moment-with-locales.js";
  const PLUGIN_DEST =
    "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/moment-jdateformatparser.js";
  const PLUGIN_SRC = "moment-jdateformatparser/moment-jdateformatparser.js";

  function loadShippedMoment() {
    const distPath = path.join(NODE_MODULES, MOMENT_SRC);
    if (!fs.existsSync(distPath)) {
      return null;
    }
    const shipped = require(distPath);
    // Load the npm plugin the way the concatenated classic bundle does: as a
    // plain script against the global moment instance (no bundler, no AMD).
    const pluginSource = fs.readFileSync(
      path.join(NODE_MODULES, PLUGIN_SRC),
      "utf8",
    );
    const sandbox = {
      moment: shipped,
      module: { exports: {} },
      console,
    };
    require("node:vm").createContext(sandbox);
    require("node:vm").runInContext(pluginSource, sandbox);
    return shipped;
  }

  it("resolves the moment + plugin bundle paths into node_modules", () => {
    expect(NPM_LIBRARY_MAPPINGS[MOMENT_DEST]).toBe(MOMENT_SRC);
    expect(NPM_LIBRARY_MAPPINGS[PLUGIN_DEST]).toBe(PLUGIN_SRC);
    for (const dest of [MOMENT_DEST, PLUGIN_DEST]) {
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("ships moment with locales matching the npm package version", () => {
    const moment = loadShippedMoment();
    if (moment === null) {
      return;
    }
    const pkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "moment/package.json"),
        "utf8",
      ),
    );
    expect(moment.version).toBe(pkg.version);
    // The with-locales dist (not bare moment/moment.js) must carry locale
    // data: delivery views call moment.locale(locale).
    expect(moment.locales()).toContain("de");
    expect(moment.locales().length).toBeGreaterThan(100);
    const pluginPkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "moment-jdateformatparser/package.json"),
        "utf8",
      ),
    );
    expect(pluginPkg.version).toBe("1.2.1");
  });

  it("formats classic L LTS dates identically (parity)", () => {
    const moment = loadShippedMoment();
    if (moment === null) {
      return;
    }
    // Mirrors the stringToDate helper in PercCommonMinuetView.
    expect(moment("2026-03-04T15:30:00").format("L LTS")).toBe(
      "03/04/2026 3:30:00 PM",
    );
    // Mirrors the duration helper in the same view.
    expect(moment.duration(90, "seconds").humanize()).toBe("2 minutes");
    // Locale data must actually switch output (de short date).
    expect(moment("2026-03-04").locale("de").format("L")).toBe("04.03.2026");
  });

  it("translates Java date formats via the npm plugin (parity)", () => {
    const moment = loadShippedMoment();
    if (moment === null) {
      return;
    }
    expect(
      moment("2026-03-04").toMomentFormatString("yyyy-MM-dd HH:mm:ss"),
    ).toBe("YYYY-MM-DD HH:mm:ss");
    expect(
      moment("2026-03-04T15:30:00").formatWithJDF("yyyy-MM-dd HH:mm:ss"),
    ).toBe("2026-03-04 15:30:00");
    expect(moment("2026-03-04").toJDFString("YYYY-MM-DD")).toBe("yyyy-MM-dd");
  });

  it("keeps no vendored moment copies while pinning the single simpledateformat.js (#7502, mirrors retired #7500)", () => {
    // Per-tree relative paths: the vendor mirror hung directly under
    // profiles/ (no jslib/ prefix); the war mirror roots its own jslib/.
    // Slice-3 dedupe (#7502) deleted the vendor-mirror simpledateformat
    // copies with the other twins; the #7500 mirror consolidation retired
    // both mirrors outright (zero live loads, war/ never packaged), so the
    // WebUI/war twins are pinned absent here too. The single pinned copy
    // lives at the stable jslib URL.
    const deletedByTree = [
      [WEBAPP_CM, MOMENT_DEST],
      [WEBAPP_CM, PLUGIN_DEST],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/momentjs/moment-with-locales.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/moment-jdateformatparser.js",
      ],
      [path.join(WEBUI_DIR, "war"), MOMENT_DEST],
      [path.join(WEBUI_DIR, "war"), PLUGIN_DEST],
      // #7502 deduped twins (were byte-identical to the pinned copy).
      [
        WEBAPP_CM,
        "jslib/profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
      ],
      // #7500 retired war twins (never packaged, zero loads).
      [
        path.join(WEBUI_DIR, "war"),
        "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
      ],
      [
        path.join(WEBUI_DIR, "war"),
        "jslib/profiles/3x/libraries/perc-retiredjs/simpledateformat.js",
      ],
    ];
    for (const [root, rel] of deletedByTree) {
      const candidate = path.join(root, rel);
      expect(
        fs.existsSync(candidate),
        `vendored copy must be gone: ${candidate}`,
      ).toBe(false);
    }
    // simpledateformat.js is not on npm: the single pinned copy is
    // retained at the stable jslib URL (see jslibVendoredAudit.test.js
    // for the provenance pins; the #7500-retired war twin is absent above).
    const retainedByTree = [
      [
        WEBAPP_CM,
        "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
      ],
    ];
    for (const [root, rel] of retainedByTree) {
      const candidate = path.join(root, rel);
      expect(
        fs.existsSync(candidate),
        `simpledateformat.js must be retained: ${candidate}`,
      ).toBe(true);
    }
  });

  it("resolves every minify-config moment entry to an existing file", () => {
    const entries = [
      "jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
      MOMENT_DEST,
      PLUGIN_DEST,
    ];
    for (const entry of entries) {
      const resolved = resolvePath(entry);
      expect(fs.existsSync(resolved), `${entry} -> ${resolved}`).toBe(true);
    }
  });
});

/**
 * Served perc_common_ui.js comes from the generated overlay, not a
 * checked-in twin (issue #6017).
 *
 * The WAR used to serve a stale checked-in
 * `src/main/webapp/cm/perc_common_ui.js` twin (moment 2.29.4 bytes) that
 * shadowed the npm-moment 2.31.0 bundle the builder writes to
 * `target/generated-webui/cm/` (maven-war-plugin duplicate-path handling
 * kept the first-listed `src/main/webapp` copy). A second stale twin lived
 * in the tracked `WebUI/war/` mirror. Both twins are deleted; the war
 * plugin overlay is now the only source of `/cm/perc_common_ui.js`.
 *
 * Deleting the twins removes the hand-applied CodeQL #1467 fix they
 * carried (global `/\\/g` in moment's unescapeFormat, issue #1366) — the
 * pristine npm dist uses a first-only `.replace('\\', '')`. The builder
 * therefore applies the same fix at concatenation time via
 * CONTENT_TRANSFORMS. These tests pin:
 *
 *   1. No perc_common_ui*.js twin exists under src/main/webapp/cm or
 *      WebUI/war (any file there would shadow the generated bundle).
 *   2. The transform entry targets the npm moment source and rewrites the
 *      exact upstream snippet (unit-level, no node_modules needed).
 *   3. A real common-ui-bundle.json build ships npm moment 2.31.0 +
 *      formatWithJDF with the global-regex fix and no first-only strip.
 */
describe("generated perc_common_ui.js, no checked-in twin (issue #6017)", () => {
  const MOMENT_DEST =
    "jslib/profiles/3x/libraries/momentjs/moment-with-locales.js";
  const FIRST_ONLY = ".replace('\\\\', '')";
  const GLOBAL_FIX = ".replace(/\\\\/g, '')";

  it("keeps no perc_common_ui twin in any committed tree", () => {
    for (const root of [WAR_DIR, path.join(WEBUI_DIR, "war")]) {
      for (const name of ["perc_common_ui.js", "perc_common_ui_slim.js"]) {
        const candidate = path.join(root, name);
        expect(
          fs.existsSync(candidate),
          `stale twin would shadow the generated bundle: ${candidate}`,
        ).toBe(false);
      }
    }
  });

  it("pins the #1467 transform on the npm moment source", () => {
    expect(Array.isArray(CONTENT_TRANSFORMS)).toBe(true);
    const entry = CONTENT_TRANSFORMS.find((t) => t.file === MOMENT_DEST);
    expect(entry, "missing transform for the npm moment source").toBeDefined();
    expect(entry.issue).toBe("#1467");
  });

  it("rewrites the first-only strip to the global fix (unit)", () => {
    const input = `function unescapeFormat(s) {\n  return s\n    ${FIRST_ONLY}\n}`;
    const out = applyContentTransforms(MOMENT_DEST, input);
    expect(out).toContain(GLOBAL_FIX);
    expect(out).not.toContain(FIRST_ONLY);
  });

  it("leaves other bundle sources untouched (unit)", () => {
    const input = `var x = 1;\n${FIRST_ONLY}\n`;
    expect(applyContentTransforms("plugins/perc_utils.js", input)).toBe(
      input,
    );
  });

  it("warns instead of failing when upstream no longer matches (unit)", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      const input = "var alreadyFixed = s.replace(/\\\\/g, '');";
      expect(applyContentTransforms(MOMENT_DEST, input)).toBe(input);
      expect(warn).toHaveBeenCalled();
    } finally {
      warn.mockRestore();
    }
  });

  it("builds perc_common_ui.js with npm moment + the global fix", () => {
    // Integration-style: exercises real resolvePath + concatenation +
    // transforms. Writes under target/generated-webui/cm (OUTPUT_DIR),
    // which is gitignored. Skips if node_modules absent (hermetic CI).
    const momentDist = path.join(
      path.dirname(path.dirname(path.dirname(__dirname))),
      "node_modules",
      "moment",
      "min",
      "moment-with-locales.js",
    );
    if (!fs.existsSync(momentDist)) {
      return;
    }

    buildBundlesFromConfig("common-ui-bundle.json", 2);

    for (const name of ["perc_common_ui.js", "perc_common_ui_slim.js"]) {
      const out = path.join(OUTPUT_DIR, name);
      expect(fs.existsSync(out), out).toBe(true);
      expect(fs.statSync(out).size, `${name} size`).toBeGreaterThan(1024);
    }

    const content = fs.readFileSync(
      path.join(OUTPUT_DIR, "perc_common_ui.js"),
      "utf8",
    );
    // npm moment bytes the Playwright spec asserts on the served bundle.
    expect(content).toContain("2.31.0");
    expect(content).toContain("formatWithJDF");
    // CodeQL #1467 stays fixed in the shipped bytes.
    const fnStart = content.indexOf("function unescapeFormat");
    expect(fnStart).toBeGreaterThan(-1);
    const fnBody = content.slice(fnStart, fnStart + 400);
    expect(fnBody).toMatch(/\.replace\s*\(\s*\/\\\\\/g\s*,\s*["']{2}\s*\)/);
    expect(content).not.toContain(FIRST_ONLY);
  });
});

/**
 * Classic-UI Backbone/Underscore from npm, Backgrid retired (issue #5664).
 *
 * The vendored Backbone 1.4.0 (`backbone.js`) and Underscore 1.13.1
 * (`underscore.js` + min + map) copies under cm/jslib, cm/vendor/js/legacy,
 * and the war/ mirror were deleted, as were every vendored Backgrid (~0.3.x)
 * copy (top-level `backgridjs/` trees plus the
 * `profiles/3x/jquery/libraries/backgridjs/` twins in the same three roots).
 * The stale `war/api/lib/{backbone-min,underscore-min}.js` copies went too:
 * that Swagger-UI 2.x viewer was already retired to a redirect (#5672), so
 * the war/api mirror is dead weight, never packaged (the WAR builds from
 * src/main/webapp).
 *
 * Disposition, mirroring the issue acceptance:
 *   1. Backbone/Underscore stay npm-tracked (Dependabot-visible in frontend
 *      package.json: backbone ^1.6.0, underscore ^1.13.7) and the stable
 *      jslib paths keep resolving from the npm graph via
 *      NPM_LIBRARY_MAPPINGS (a repo-wide grep proves no JSP/JS/bundle
 *      references those URLs anymore, so nothing loads them at runtime —
 *      the mappings are resolution continuity, not live loads).
 *   2. Backgrid is retired with rationale, not replaced in place: upstream
 *      EOL ~2017, zero in-repo consumers (only the vendored files
 *      themselves referenced `backgrid`), so there is nothing to migrate.
 *      DataTables (`datatables.net`, already npm-tracked) is the grid going
 *      forward for any future grid work.
 *
 * These tests pin:
 *   1. The backbone + underscore jslib paths resolve into node_modules and
 *      the shipped dists report the npm package versions.
 *   2. Functional parity on the exact dists classic bundles would ship:
 *      underscore `map`/`template`, Backbone Model defaults/set/toJSON and
 *      Collection add/length.
 *   3. No vendored backbone/underscore/backgrid copy remains in any tree.
 *   4. No minify bundle config references the removed paths, and Backgrid
 *      has no npm mapping to resurrect it.
 */
describe("classic-UI Backbone/Underscore from npm, Backgrid retired (issue #5664)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;

  const UNDERSCORE_DEST =
    "jslib/profiles/3x/libraries/underscore/underscore.js";
  const UNDERSCORE_SRC = "underscore/underscore.js";
  const BACKBONE_DEST = "jslib/profiles/3x/libraries/backbone/backbone.js";
  const BACKBONE_SRC = "backbone/backbone.js";

  function loadShippedStack() {
    const underscorePath = path.join(NODE_MODULES, UNDERSCORE_SRC);
    const backbonePath = path.join(NODE_MODULES, BACKBONE_SRC);
    if (!fs.existsSync(underscorePath) || !fs.existsSync(backbonePath)) {
      return null;
    }
    const underscore = require(underscorePath);
    const Backbone = require(backbonePath);
    return { underscore, Backbone };
  }

  it("resolves the backbone + underscore bundle paths into node_modules", () => {
    expect(NPM_LIBRARY_MAPPINGS[UNDERSCORE_DEST]).toBe(UNDERSCORE_SRC);
    expect(NPM_LIBRARY_MAPPINGS[BACKBONE_DEST]).toBe(BACKBONE_SRC);
    for (const dest of [UNDERSCORE_DEST, BACKBONE_DEST]) {
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("ships backbone/underscore versions matching the npm packages", () => {
    const stack = loadShippedStack();
    if (stack === null) {
      return;
    }
    const underscorePkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "underscore/package.json"),
        "utf8",
      ),
    );
    const backbonePkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "backbone/package.json"),
        "utf8",
      ),
    );
    expect(stack.underscore.VERSION).toBe(underscorePkg.version);
    expect(stack.Backbone.VERSION).toBe(backbonePkg.version);
  });

  it("keeps underscore collection/template parity on the shipped dist", () => {
    const stack = loadShippedStack();
    if (stack === null) {
      return;
    }
    const { underscore: _ } = stack;
    expect(_.map([1, 2, 3], (x) => x * 2)).toEqual([2, 4, 6]);
    expect(_.template("Hello <%= name %>")({ name: "CM1" })).toBe(
      "Hello CM1",
    );
    expect(_.groupBy([1.3, 2.1, 2.4], (n) => Math.floor(n))).toEqual({
      1: [1.3],
      2: [2.1, 2.4],
    });
  });

  it("keeps Backbone Model/Collection parity on the shipped dist", () => {
    const stack = loadShippedStack();
    if (stack === null) {
      return;
    }
    const { Backbone } = stack;
    const Widget = Backbone.Model.extend({ defaults: { kind: "grid" } });
    const widget = new Widget();
    expect(widget.get("kind")).toBe("grid");
    widget.set("rows", 3);
    expect(widget.get("rows")).toBe(3);
    expect(widget.toJSON()).toEqual({ kind: "grid", rows: 3 });
    const Widgets = Backbone.Collection.extend({ model: Widget });
    const widgets = new Widgets([{ kind: "a" }, { kind: "b" }]);
    expect(widgets.length).toBe(2);
    expect(widgets.at(0).get("kind")).toBe("a");
  });

  it("keeps no vendored backbone/underscore/backgrid copies", () => {
    // Per-tree relative paths: the vendor mirror hangs directly under
    // profiles/ (no jslib/ prefix); the war mirror roots its own jslib/.
    const deletedFiles = [
      [WEBAPP_CM, BACKBONE_DEST],
      [WEBAPP_CM, UNDERSCORE_DEST],
      [
        WEBAPP_CM,
        "jslib/profiles/3x/libraries/underscore/underscore-min.js",
      ],
      [
        WEBAPP_CM,
        "jslib/profiles/3x/libraries/underscore/underscore-min.js.map",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/backbone/backbone.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/underscore/underscore.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/underscore/underscore-min.js",
      ],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/libraries/underscore/underscore-min.js.map",
      ],
      [path.join(WEBUI_DIR, "war"), BACKBONE_DEST],
      [path.join(WEBUI_DIR, "war"), UNDERSCORE_DEST],
      [
        path.join(WEBUI_DIR, "war"),
        "jslib/profiles/3x/libraries/underscore/underscore-min.js",
      ],
      [
        path.join(WEBUI_DIR, "war"),
        "jslib/profiles/3x/libraries/underscore/underscore-min.js.map",
      ],
      // Stale war/api Swagger-UI 2.x mirror (#5672 retired the viewer):
      // the vendored backbone/underscore copies go with this migration.
      [path.join(WEBUI_DIR, "war"), "api/lib/backbone-min.js"],
      [path.join(WEBUI_DIR, "war"), "api/lib/underscore-min.js"],
    ];
    for (const [root, rel] of deletedFiles) {
      const candidate = path.join(root, rel);
      expect(
        fs.existsSync(candidate),
        `vendored copy must be gone: ${candidate}`,
      ).toBe(false);
    }
    // Backgrid went as whole directories: top-level trees plus the
    // profiles/3x/jquery/libraries twins, in all three roots.
    const deletedDirs = [
      [WEBAPP_CM, "jslib/backgridjs"],
      [WEBAPP_CM, "jslib/profiles/3x/jquery/libraries/backgridjs"],
      [path.join(WEBAPP_CM, "vendor/js/legacy"), "backgridjs"],
      [
        path.join(WEBAPP_CM, "vendor/js/legacy"),
        "profiles/3x/jquery/libraries/backgridjs",
      ],
      [path.join(WEBUI_DIR, "war"), "jslib/backgridjs"],
      [
        path.join(WEBUI_DIR, "war"),
        "jslib/profiles/3x/jquery/libraries/backgridjs",
      ],
    ];
    for (const [root, rel] of deletedDirs) {
      const candidate = path.join(root, rel);
      expect(
        fs.existsSync(candidate),
        `vendored backgrid tree must be gone: ${candidate}`,
      ).toBe(false);
    }
  });

  it("references no removed path from any minify bundle config", () => {
    const configs = [
      "common-bundles.json",
      "common-minuet-bundles.json",
      "static-bundles.json",
      "common-ui-bundle.json",
    ];
    const removedRe = /backbone|underscore|backgrid/i;
    for (const name of configs) {
      const configPath = path.join(BUNDLE_CONFIG_DIR, name);
      const config = JSON.parse(fs.readFileSync(configPath, "utf8"));
      const hits = [];
      for (const bundle of config.bundles) {
        for (const file of bundle.files) {
          if (removedRe.test(file)) {
            hits.push(`${bundle.name}: ${file}`);
          }
        }
      }
      expect(hits, `${name} still references removed libs:\n${hits.join("\n")}`).toEqual(
        [],
      );
    }
    // Backgrid is retired, not npm-mapped: nothing may resurrect it.
    expect(
      Object.keys(NPM_LIBRARY_MAPPINGS).filter((k) => /backgrid/i.test(k)),
      "backgrid must have no npm mapping",
    ).toEqual([]);
  });
});

/**
 * Classic-UI jQuery plugin cluster from npm (issue #5663).
 *
 * The vendored plugin copies under cm/jslib (mirrored in cm/vendor/js/legacy
 * and WebUI/war) were deleted. Classic pages keep loading the stable jslib
 * URLs, now served from Dependabot-tracked npm dist files
 * (frontend package.json) via syncStandaloneNpmLibraries (direct <script>
 * loads) and NPM_LIBRARY_MAPPINGS (bundle concatenation). Dead copies with
 * no npm upstream and zero references (DataTables FixedHeader, standalone
 * print-this, collapser, war/api/lib ba-bbq/slideto/wiggle, validation
 * locales, jeditable input-type extras, superfish supersubs) were removed
 * outright. These tests pin:
 *
 *   1. Every migrated jslib path has an npm mapping and a required
 *      standalone copy.
 *   2. Synced bytes are byte-identical to the npm dist files and carry the
 *      expected versions (form 4.3.0, validation 1.22.x, jeditable 2.0.x,
 *      superfish 1.7.10, timeago 1.6.7, multiselect 3.0.x, hoverintent 2.2.x).
 *   3. Removed plugin dirs/files resolve nowhere (no mapping, absent from
 *      all three trees).
 */
describe("classic-UI jQuery plugin cluster from npm (issue #5663)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBUI_DIR = path.dirname(
    path.dirname(path.dirname(FRONTEND_ROOT)),
  );
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");

  const CLUSTER = [
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-form/jquery.form.js",
      src: "jquery-form/dist/jquery.form.min.js",
      versionRe: /version: 4\.3\.0/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-validation/jquery.validate.js",
      src: "jquery-validation/dist/jquery.validate.min.js",
      versionRe: /jQuery Validation Plugin - v1\.22\.1/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-validation/additional-methods.js",
      src: "jquery-validation/dist/additional-methods.min.js",
      versionRe: /jQuery Validation Plugin - v1\.22\.1/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-jeditable/jquery.jeditable.js",
      src: "jquery-jeditable/dist/jquery.jeditable.min.js",
      versionRe: /editableAriaShim/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/superfish.js",
      src: "superfish/dist/js/superfish.min.js",
      versionRe: /Superfish Menu Plugin - v1\.7\.10/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/js/hoverIntent.js",
      src: "superfish/dist/js/hoverIntent.js",
      versionRe: /hoverIntent is similar/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish.css",
      src: "superfish/dist/css/superfish.css",
      versionRe: /\.sf-menu/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-vertical.css",
      src: "superfish/dist/css/superfish-vertical.css",
      versionRe: /\.sf-vertical/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/superfish-navbar.css",
      src: "superfish/dist/css/superfish-navbar.css",
      versionRe: /\.sf-navbar/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-superfish/css/megafish.css",
      src: "superfish/dist/css/megafish.css",
      versionRe: /\.sf-mega/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-hoverintent/jquery.hoverIntent.js",
      src: "hoverintent/dist/hoverintent.min.js",
      versionRe: /hoverintent/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-timeago/jquery.timeago.js",
      src: "timeago/jquery.timeago.js",
      versionRe: /@version 1\.6\.7/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.js",
      src: "jquery-ui-multiselect-widget/src/jquery.multiselect.js",
      versionRe: /MultiSelect Widget 3\.0\.0/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-ui-multiselect-widget/jquery.multiselect.filter.js",
      src: "jquery-ui-multiselect-widget/src/jquery.multiselect.filter.js",
      versionRe: /multiselectfilter/,
    },
  ];

  // Dead copies removed outright: no npm mapping, absent from every tree.
  const REMOVED_PREFIXES = [
    "jslib/profiles/3x/jquery/plugins/jquery-datatables-fixedheader/",
    "jslib/profiles/3x/jquery/plugins/jquery-print-this/",
    "jslib/profiles/3x/jquery/plugins/jquery-collapser/",
    "jslib/profiles/3x/jquery/plugins/jquery-validation/localization/",
  ];
  const REMOVED_WAR_API_LIBS = [
    "api/lib/jquery.ba-bbq.min.js",
    "api/lib/jquery.slideto.min.js",
    "api/lib/jquery.wiggle.min.js",
  ];

  it("pins every migrated plugin in NPM_LIBRARY_MAPPINGS + STANDALONE_NPM_COPIES", () => {
    for (const { dest, src } of CLUSTER) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBe(src);
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs plugin bytes identical to the npm dist files with expected versions", () => {
    const missing = CLUSTER.map(({ src }) => path.join(NODE_MODULES, src)).filter(
      (p) => !fs.existsSync(p),
    );
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { dest, src, versionRe } of CLUSTER) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 8192)).toMatch(versionRe);
      // The deleted vendored version must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
  });

  it("resolves migrated bundle paths into node_modules, not vendored files", () => {
    for (const { dest } of CLUSTER) {
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("leaves no mapping or vendored copy for the removed dead plugins", () => {
    for (const prefix of REMOVED_PREFIXES) {
      const mapped = Object.keys(NPM_LIBRARY_MAPPINGS).filter((k) =>
        k.startsWith(prefix),
      );
      expect(mapped, `unexpected npm mapping under ${prefix}`).toEqual([]);
      const standalone = STANDALONE_NPM_COPIES.filter((e) =>
        e.dest.startsWith(prefix),
      );
      expect(standalone, `unexpected standalone copy under ${prefix}`).toEqual(
        [],
      );
      for (const root of [WAR_DIR, VENDOR_MIRROR, path.join(WAR_MIRROR, "jslib")]) {
        expect(
          fs.existsSync(path.join(root, prefix)),
          `vendored copy still present: ${path.join(root, prefix)}`,
        ).toBe(false);
      }
    }
    for (const rel of REMOVED_WAR_API_LIBS) {
      expect(
        fs.existsSync(path.join(WAR_MIRROR, rel)),
        `dead war api lib still present: ${rel}`,
      ).toBe(false);
    }
  });
});

/**
 * DataTables core swap + dead styling removal + keep-vendored (issue #6002).
 *
 * Follow-on for the #5663 plugin cluster. The unreferenced styling
 * integrations (bootstrap/bootstrap4/bootstrap5/bulma/foundation/semanticui/
 * jqueryui + dataTables.dataTables CSS+JS) and the sort_*.png icons were
 * deleted from all three trees (cm/jslib, cm/vendor/js/legacy, WebUI/war
 * mirror) and have no npm mapping, no standalone copy, and no bundle line.
 *
 * The DataTables 1.12.1 core (js/jquery.dataTables.js +
 * css/jquery.dataTables.css) is deleted from all three trees and served from
 * the Dependabot-tracked npm datatables.net 3.x line at the same stable
 * jslib URLs (STANDALONE_NPM_COPIES + NPM_LIBRARY_MAPPINGS): the core JS
 * from datatables.net (whose dist removed the legacy fn* instance API) and
 * the CSS from datatables.net-dt default styling (DT3 core ships no CSS).
 * Every classic call site was rewritten to the 1.10+ API (DataTable()
 * constructor, row()/cell()/draw()/destroy(), footerCallback/render,
 * this.api().column().nodes() order plug-ins); Hungarian init options still
 * auto-convert via hungarianToCamel in the DT3 dist. These tests pin:
 *
 *   1. Pruned styling: no mapping, no standalone copy, no bundle line, no
 *      vendored file in any tree.
 *   2. Core swap: npm mapping + required standalone entry per stable URL,
 *      bundle/node resolution into node_modules, served bytes identical to
 *      the npm 3.x dist, vendored 1.12.1 copies gone from all trees, and
 *      the stable URLs still referenced from both common_js.jsp /
 *      common_css.jsp twins (app + pages).
 *   3. No legacy fn* instance call (fnGetData/fnUpdate/fnDraw/fnDestroy/
 *      fnAddData/fnGetNodes/fnDeleteRow/fnRender/.dataTable(/oApi._fn) in
 *      any shipped classic call-site source (canonical + legacy twin).
 *   4. Retired-vendored disposition with rationale: jquery-layout (Dalman UI
 *      Layout 1.6.3; npm `jquery-layout` is a different library by scravy
 *      — no upstream) was never instantiated in-product, so issue #7175
 *      deleted the pair from all three trees with the common_js.jsp tags,
 *      bundle entries, and testing-page references dropped (pinned in the
 *      #7175 retired-layout test below) — not keep-vendored.
 *      jquery-dropdown left this list in issue #7176: the author's own
 *      scoped package `@claviska/jquery-dropdown` 2.0.3 is the same
 *      upstream lineage, so the pair is npm-served at the same stable
 *      URLs (pinned in the #7176 block below), not keep-vendored.
 *      NOTE (issue #7181, parent audit #5627): jquery-testrunner
 *      (Resig/Zaefferer 2009) was dropped from this keep-vendored list —
 *      its only references were broken `../jslib//jslib/...` script tags
 *      in four manual testing pages (dead links, already resolving 404),
 *      so the file and its tags were deleted outright instead of kept.
 */
describe("DataTables dead styling removal + keep-vendored (issue #6002)", () => {
  const FRONTEND_ROOT = path.dirname(path.dirname(path.dirname(__dirname)));
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const LEGACY_TWIN_ROOT = path.join(WAR_DIR, "app/js/legacy");
  const WEBUI_DIR = path.dirname(path.dirname(path.dirname(FRONTEND_ROOT)));
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");
  const DT = "jslib/profiles/3x/jquery/plugins/jquery-datatables";

  const PRUNED_STYLING = [
    "css/dataTables.bootstrap.css",
    "css/dataTables.bootstrap4.css",
    "css/dataTables.bootstrap5.css",
    "css/dataTables.bulma.css",
    "css/dataTables.dataTables.css",
    "css/dataTables.foundation.css",
    "css/dataTables.jqueryui.css",
    "css/dataTables.semanticui.css",
    "js/dataTables.bootstrap.js",
    "js/dataTables.bootstrap4.js",
    "js/dataTables.bootstrap5.js",
    "js/dataTables.bulma.js",
    "js/dataTables.dataTables.js",
    "js/dataTables.foundation.js",
    "js/dataTables.jqueryui.js",
    "js/dataTables.semanticui.js",
    "images/sort_asc.png",
    "images/sort_asc_disabled.png",
    "images/sort_both.png",
    "images/sort_desc.png",
    "images/sort_desc_disabled.png",
  ];

  // Vendored-file assertions (pruned styling absent, keep-vendored
  // present) live in the tests below; the npm-served 3.x core is pinned
  // via mapping + overlay in the core-swap test.

  // Keep-vendored (no npm upstream): file must exist + live reference intact.
  // NOTE (issue #7181): jquery-testrunner was removed from KEPT — its four
  // manual-testing-page references were broken `../jslib//jslib/...` tags
  // (dead 404 links); the file and tags were deleted outright.
  // NOTE (issue #7176): jquery-dropdown was removed from KEPT — the
  // author's scoped `@claviska/jquery-dropdown` 2.0.3 is the same upstream
  // lineage, so the pair is npm-served at the same stable URLs (pinned in
  // the #7176 block below), not keep-vendored.
  // NOTE (issue #7175): jquery-layout was removed from KEPT — the last
  // entry. Dalman UI Layout 1.6.3 is dead upstream (npm `jquery-layout`
  // is unrelated) and was never instantiated in-product, so the pair was
  // retired outright (RETIRED_7175 below), not keep-vendored. KEPT is now
  // empty; the retired-layout test pins absence + unreferenced instead.
  const KEPT = [];

  // Issue #7175 retired layout pair (Dalman UI Layout 1.6.3, parent audit
  // #5627): dead upstream, zero in-repo instantiations, layout-default.css
  // unreferenced — deleted from all three trees with the common_js.jsp
  // tags, bundle entries, and testing-page references dropped.
  const RETIRED_7175 = [
    "jslib/profiles/3x/jquery/plugins/jquery-layout/jquery.layout_and_plugins.js",
    "jslib/profiles/3x/jquery/plugins/jquery-layout/jquery.layout_customresizer.js",
  ];

  // The vendor mirror roots at vendor/js/legacy and the war mirror at
  // war/jslib (no jslib/ segment in either), while WAR_DIR roots at the
  // jslib/ segment.
  const WAR_JSLIB_MIRROR = path.join(WAR_MIRROR, "jslib");
  const TREES = [WAR_DIR, VENDOR_MIRROR, WAR_JSLIB_MIRROR];
  const inTree = (root, dest) =>
    root === WAR_DIR
      ? path.join(root, dest)
      : path.join(root, dest.replace(/^jslib\//, ""));

  it("leaves no mapping, standalone copy, bundle line, or vendored file for pruned DT styling", () => {
    const bundleSources = [];
    for (const configFile of [
      "common-bundles.json",
      "common-minuet-bundles.json",
    ]) {
      const config = JSON.parse(
        fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, configFile), "utf8"),
      );
      for (const bundle of config.bundles ?? config) {
        bundleSources.push(...(bundle.sources ?? bundle.files ?? []));
      }
    }
    for (const rel of PRUNED_STYLING) {
      const dest = `${DT}/${rel}`;
      const mapped = Object.keys(NPM_LIBRARY_MAPPINGS).filter(
        (k) => k === dest,
      );
      expect(mapped, `unexpected npm mapping for pruned ${dest}`).toEqual([]);
      const standalone = STANDALONE_NPM_COPIES.filter((e) => e.dest === dest);
      expect(
        standalone,
        `unexpected standalone copy for pruned ${dest}`,
      ).toEqual([]);
      expect(
        bundleSources.filter((s) => s === dest || s.endsWith(`/${rel}`)),
        `bundle still lists pruned ${dest}`,
      ).toEqual([]);
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `pruned file still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
    }
  });

  it("serves the DataTables 3.x core from npm with stable URLs + refs (issue #6002 core swap)", () => {
    const CORE = [
      {
        dest: "jslib/profiles/3x/jquery/plugins/jquery-datatables/js/jquery.dataTables.js",
        src: "datatables.net/js/dataTables.js",
        versionRe: /DataTables 3\.1\./,
      },
      {
        dest: "jslib/profiles/3x/jquery/plugins/jquery-datatables/css/jquery.dataTables.css",
        src: "datatables.net-dt/css/dataTables.dataTables.css",
        versionRe: /--dt_background-selected/,
      },
    ];
    for (const { dest, src, versionRe } of CORE) {
      // Bundle resolution maps the stable jslib URL into node_modules.
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBe(src);
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
      // Direct loads (common_js.jsp / common_css.jsp + widget HTML) are
      // served from the generated overlay, pinned required.
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
      // The vendored 1.12.1 copies are deleted from all three trees.
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `vendored DT core still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
      // Served bytes are the Dependabot-tracked npm dist files.
      if (fs.existsSync(path.join(NODE_MODULES, src))) {
        syncStandaloneNpmLibraries();
        const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
        const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
        expect(
          generated.equals(npmDist),
          `${dest} differs from npm ${src}`,
        ).toBe(true);
        expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      }
    }
    // The stable jslib URLs are still referenced from both common_js.jsp /
    // common_css.jsp twins (app + pages) and both bundle configs.
    for (const includes of [
      "app/includes/common_js.jsp",
      "pages/app/includes/common_js.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, includes), "utf8");
      expect(text).toMatch(
        /jquery-datatables\/js\/jquery\.dataTables\.js/,
      );
    }
    for (const includes of [
      "app/includes/common_css.jsp",
      "pages/app/includes/common_css.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, includes), "utf8");
      expect(text).toMatch(
        /jquery-datatables\/css\/jquery\.dataTables\.css/,
      );
    }
  });

  it("rewrites every legacy fn* DataTables call site to the 1.10+ API (issue #6002 core swap)", () => {
    // The npm datatables.net 3.x line removed the legacy fn* instance API
    // (verified absent in the 3.1.5 dist), so no shipped classic source may
    // still call it. Hungarian init options (bPaginate, sType, aoColumns,
    // oLanguage, drawCallback excepted — renamed) still auto-convert via
    // hungarianToCamel in the DT3 dist and are out of scope here.
    const LEGACY_INSTANCE_RE =
      /\.(fnGetData|fnGetPosition|fnUpdate|fnDraw|fnDestroy|fnAddData|fnGetNodes|fnDeleteRow|fnClearTable|fnRender)\s*\(|\.dataTable\s*\(|oApi\._fn/;
    const CALL_SITES = [
      "widgets/PercInlineEditDataTable.js",
      "widgets/PercDataTable/PercDataTable.js",
      "widgets/PercDataTableWrong/PercDataTable.js",
      "widgets/PercActionDataTable/PercActionDataTable.js",
      "widgets/PercPageDataTable/PercPageDataTable.js",
      "views/PercRegionCSSHandler.js",
      "views/PercEditRegionPropertiesDialog.js",
      "views/PercPubReports.js",
      "views/PercSiteImpactView.js",
      "plugins/PercRevisionDialog.js",
      "plugins/PercPublishingHistoryDialog.js",
    ];
    for (const rel of CALL_SITES) {
      for (const root of [WAR_DIR, LEGACY_TWIN_ROOT]) {
        const file = path.join(root, rel);
        if (!fs.existsSync(file)) {
          continue;
        }
        const text = fs.readFileSync(file, "utf8");
        expect(
          LEGACY_INSTANCE_RE.test(text),
          `legacy DataTables API still used in ${file}`,
        ).toBe(false);
      }
    }
  });

  it("retires vendored layout with references dropped (issue #7175)", () => {
    // No keep-vendored survivors: every former KEPT entry must still exist
    // (vacuous now) and, critically, the #7175 retired pair must have no
    // npm mapping, no standalone copy, no bundle line, no vendored file in
    // any tree, and no tag left in either common_js.jsp twin.
    for (const { dest } of KEPT) {
      const mapped = Object.keys(NPM_LIBRARY_MAPPINGS).filter(
        (k) => k === dest,
      );
      expect(mapped, `unexpected npm mapping for kept ${dest}`).toEqual([]);
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `kept vendored file missing: ${inTree(root, dest)}`,
        ).toBe(true);
      }
    }
    expect(KEPT, "keep-vendored list should be empty after #7175").toEqual(
      [],
    );
    for (const dest of RETIRED_7175) {
      const mapped = Object.keys(NPM_LIBRARY_MAPPINGS).filter(
        (k) => k === dest,
      );
      expect(mapped, `unexpected npm mapping for retired ${dest}`).toEqual([]);
      const standalone = STANDALONE_NPM_COPIES.filter((e) => e.dest === dest);
      expect(
        standalone,
        `unexpected standalone copy for retired ${dest}`,
      ).toEqual([]);
      const bundleSources = [];
      for (const configFile of [
        "common-bundles.json",
        "common-minuet-bundles.json",
      ]) {
        const config = JSON.parse(
          fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, configFile), "utf8"),
        );
        for (const bundle of config.bundles ?? config) {
          bundleSources.push(...(bundle.sources ?? bundle.files ?? []));
        }
      }
      expect(
        bundleSources.filter((s) => s === dest),
        `bundle still lists retired ${dest}`,
      ).toEqual([]);
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `retired file still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
      for (const ref of [
        "app/includes/common_js.jsp",
        "pages/app/includes/common_js.jsp",
      ]) {
        const text = fs.readFileSync(path.join(WAR_DIR, ref), "utf8");
        expect(text, `retired ${dest} still loaded by ${ref}`).not.toMatch(
          /jquery-layout\/jquery\.layout/,
        );
      }
    }
  });

  it("pins the MIT license chain for the npm-served dropdown (issue #7176 supersedes #6751)", () => {
    // Residual of the #6734 vendored-JS sweep (grandparent audit #5627):
    // the claviska jquery-dropdown twins declared `@license: MIT` with a
    // Contribute link but named no copyright holder/year, so issue #6751
    // restored the README-attested "Copyright (c) 2013 Cory LaViska for
    // A Beautiful Site, LLC." banner in both vendored twins.
    //
    // Issue #7176 migrates the pair to the author's scoped npm package
    // `@claviska/jquery-dropdown` 2.0.3 (same upstream lineage, MIT), so
    // the hand-edited banners retired with the vendored copies: the served
    // bytes are byte-canonical upstream. The license chain is preserved —
    // this test pins the MIT grant in the served dist, the MIT license
    // field + author attribution in the npm package metadata, and the
    // Dependabot-tracked dependency pin.
    const pkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "@claviska/jquery-dropdown/package.json"),
        "utf8",
      ),
    );
    expect(pkg.name).toBe("@claviska/jquery-dropdown");
    expect(pkg.version).toBe("2.0.3");
    expect(pkg.license).toBe("MIT");
    expect(pkg.author, "npm package lost upstream author attribution").toMatch(
      /Cory LaViska/,
    );
    const frontendPkg = JSON.parse(
      fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8"),
    );
    expect(
      (frontendPkg.dependencies || {})["@claviska/jquery-dropdown"],
      "dropdown is not Dependabot-tracked in frontend/package.json",
    ).toBe("2.0.3");
    const distJs = fs.readFileSync(
      path.join(NODE_MODULES, "@claviska/jquery-dropdown/jquery.dropdown.js"),
      "utf8",
    );
    expect(distJs, "npm dropdown dist lost its MIT grant").toMatch(
      /@license: MIT license: http:\/\/opensource\.org\/licenses\/MIT/,
    );
  });
});

/**
 * Claviska dropdown from npm (issue #7176, parent audit #5627).
 *
 * The vendored 2013 Cory LaViska jquery-dropdown twins (js + css, plus the
 * stale unreferenced `cm/css/` and `cm/app/css/legacy/` duplicates) are
 * deleted from all three trees. The same stable jslib URLs are now served
 * from the author's scoped npm package `@claviska/jquery-dropdown` 2.0.3
 * (Dependabot-tracked in frontend/package.json) — same `jqDropdown` API,
 * same `data-jq-dropdown` delegation, same `.jq-dropdown-*` classes — via
 * the generated-webui overlay (STANDALONE_NPM_COPIES) and bundle resolution
 * (NPM_LIBRARY_MAPPINGS), so both common_js.jsp / common_css.jsp twins and
 * both minify bundle configs keep referencing them unchanged. (The bare
 * npm name `jquery-dropdown` is an unrelated techhysahil package; the
 * scoped package is the same upstream lineage.)
 *
 * Recorded delta vs the deleted copy (unobservable in-product: the plugin
 * has zero in-repo callers — no `jqDropdown()` invocations, no
 * `data-jq-dropdown` markup, no `.jq-dropdown-*` selectors outside the
 * vendored files themselves): upstream 2.0.3 lacks the locally added
 * cancelable `hide` event (`hideEvent.isDefaultPrevented()`) and the
 * `text-indent: 0` CSS rule. Behavioral parity of the shipped API is
 * pinned in `jqueryDropdownNpm.test.js`.
 *
 * These tests pin:
 *
 *   1. Both stable URLs are npm-mapped + standalone-required.
 *   2. Served bytes are byte-identical to the npm 2.0.3 dist; no vendored
 *      copy (including the stale css duplicates) remains in any tree.
 *   3. Bundle resolution lands in node_modules, not vendored files.
 *   4. The stable URLs are still referenced from both JSP twins and the
 *      minify bundle configs.
 */
describe("classic-UI claviska dropdown from npm (issue #7176)", () => {
  const FRONTEND_ROOT = path.dirname(path.dirname(path.dirname(__dirname)));
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBUI_DIR = path.dirname(path.dirname(path.dirname(FRONTEND_ROOT)));
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");

  const DROPDOWN = [
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.js",
      src: "@claviska/jquery-dropdown/jquery.dropdown.js",
      versionRe: /jQuery Dropdown/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.css",
      src: "@claviska/jquery-dropdown/jquery.dropdown.css",
      versionRe: /jQuery Dropdown/,
    },
  ];

  // The vendor mirror roots at vendor/js/legacy and the war mirror at
  // war/jslib (no jslib/ segment in either), while WAR_DIR roots at the
  // jslib/ segment.
  const WAR_JSLIB_MIRROR = path.join(WAR_MIRROR, "jslib");
  const TREES = [WAR_DIR, VENDOR_MIRROR, WAR_JSLIB_MIRROR];
  const inTree = (root, dest) =>
    root === WAR_DIR
      ? path.join(root, dest)
      : path.join(root, dest.replace(/^jslib\//, ""));

  // Stale unreferenced duplicates of the same 2013 asset outside jslib/.
  const STALE_CSS_DUPES = [
    path.join(WAR_DIR, "css/jquery.dropdown.css"),
    path.join(WAR_DIR, "app/css/legacy/jquery.dropdown.css"),
    path.join(WAR_MIRROR, "css/jquery.dropdown.css"),
  ];

  it("pins the dropdown pair in NPM_LIBRARY_MAPPINGS + STANDALONE_NPM_COPIES", () => {
    for (const { dest, src } of DROPDOWN) {
      expect(NPM_LIBRARY_MAPPINGS[dest], `no npm mapping for ${dest}`).toBe(
        src,
      );
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("serves dropdown bytes identical to the npm 2.0.3 dist, vendored copies gone", () => {
    const missing = DROPDOWN.map(({ src }) =>
      path.join(NODE_MODULES, src),
    ).filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { dest, src, versionRe } of DROPDOWN) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      // The deleted vendored copies must not leak back into any tree.
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `vendored dropdown still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
    }
    for (const dupe of STALE_CSS_DUPES) {
      expect(
        fs.existsSync(dupe),
        `stale dropdown css duplicate still present: ${dupe}`,
      ).toBe(false);
    }
  });

  it("resolves dropdown bundle paths into node_modules, not vendored files", () => {
    for (const { dest } of DROPDOWN) {
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("keeps the stable dropdown URLs referenced from JSP twins + bundle configs", () => {
    for (const includes of [
      "app/includes/common_js.jsp",
      "pages/app/includes/common_js.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, includes), "utf8");
      expect(text).toMatch(/jquery-dropdown\/jquery\.dropdown\.js/);
    }
    for (const includes of [
      "app/includes/common_css.jsp",
      "pages/app/includes/common_css.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, includes), "utf8");
      expect(text).toMatch(/jquery-dropdown\/jquery\.dropdown\.css/);
    }
    for (const configFile of [
      "common-bundles.json",
      "common-minuet-bundles.json",
    ]) {
      const config = JSON.parse(
        fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, configFile), "utf8"),
      );
      const sources = JSON.stringify(config);
      expect(sources).toContain(
        "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.js",
      );
    }
    const common = JSON.parse(
      fs.readFileSync(
        path.join(BUNDLE_CONFIG_DIR, "common-bundles.json"),
        "utf8",
      ),
    );
    expect(JSON.stringify(common)).toContain(
      "jslib/profiles/3x/jquery/plugins/jquery-dropdown/jquery.dropdown.css",
    );
  });
});

/**
 * blockUI + cookie from npm (issue #7177, parent audit #5627).
 *
 * The vendored malsup blockUI 2.70 (locally reformatted) is functionally
 * identical to the upstream `block-ui` 2.70.1 dist, and the bannerless 1KB
 * `$.cookie` rewrite is a modern-syntax reimplementation of the Klaus Hartl
 * `jquery.cookie` 1.4.1 write path — so both pairs are served from the
 * Dependabot-tracked npm dists at the same stable jslib URLs via the
 * generated-webui overlay (STANDALONE_NPM_COPIES) and bundle resolution
 * (NPM_LIBRARY_MAPPINGS). Both common_js.jsp twins and both minify bundle
 * configs keep referencing the stable URLs unchanged (the retired plugin
 * next to them in the retiredjs dir has no mapping: zero callers).
 *
 * Recorded deltas (each unobservable at every in-repo call site — callers
 * use only `$.blockUI()` / `$.unblockUI()` and `$.cookie(name[, value])`
 * with no options object):
 *
 *   * upstream blockUI keeps the CRLF/tabs formatting, the
 *     `$.isFunction(setExpression)` check (restored at runtime by the
 *     jquery-migrate script common_js.jsp loads before the plugins), and
 *     no trailing commas.
 *   * upstream cookie returns `undefined` (not `null`) for a missing key —
 *     the two `JSON.parse($.cookie(...))` readers in PercTemplateDesignView
 *     now default to `"null"`; it also lacks the rewrite's unused
 *     `sameSite` option (zero callers) while adding RFC2068-unquote and
 *     plus-to-space tolerance on reads (superset for our values).
 *
 * Behavioral parity of both shipped APIs is pinned in
 * `blockUiCookieNpm.test.js`.
 *
 * These tests pin:
 *
 *   1. Both stable URLs are npm-mapped + standalone-required.
 *   2. Served bytes are byte-identical to the npm dists; no vendored copy
 *      remains in any tree.
 *   3. Bundle resolution lands in node_modules, not vendored files.
 *   4. The stable URLs are still referenced from both JSP twins and the
 *      minify bundle configs.
 *   5. The MIT/GPL (blockUI) + MIT (cookie) license chain: dist banners,
 *      npm package metadata, and Dependabot pins.
 */
describe("classic-UI blockUI + cookie from npm (issue #7177)", () => {
  const FRONTEND_ROOT = path.dirname(path.dirname(path.dirname(__dirname)));
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBUI_DIR = path.dirname(path.dirname(path.dirname(FRONTEND_ROOT)));
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");

  const PAIR = [
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.blockUI.js",
      src: "block-ui/jquery.blockUI.js",
      versionRe: /Version 2\.70/,
      licenseRe: /Dual licensed under the MIT and GPL licenses/,
    },
    {
      dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.cookie.js",
      src: "jquery.cookie/jquery.cookie.js",
      versionRe: /jQuery Cookie Plugin v1\.4\.1/,
      licenseRe: /Released under the MIT license/,
    },
  ];

  // The vendor mirror roots at vendor/js/legacy and the war mirror at
  // war/jslib (no jslib/ segment in either), while WAR_DIR roots at the
  // jslib/ segment.
  const WAR_JSLIB_MIRROR = path.join(WAR_MIRROR, "jslib");
  const TREES = [WAR_DIR, VENDOR_MIRROR, WAR_JSLIB_MIRROR];
  const inTree = (root, dest) =>
    root === WAR_DIR
      ? path.join(root, dest)
      : path.join(root, dest.replace(/^jslib\//, ""));

  it("pins the blockUI + cookie pair in NPM_LIBRARY_MAPPINGS + STANDALONE_NPM_COPIES", () => {
    for (const { dest, src } of PAIR) {
      expect(NPM_LIBRARY_MAPPINGS[dest], `no npm mapping for ${dest}`).toBe(
        src,
      );
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("serves blockUI + cookie bytes identical to the npm dists, vendored copies gone", () => {
    const missing = PAIR.map(({ src }) =>
      path.join(NODE_MODULES, src),
    ).filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { dest, src, versionRe, licenseRe } of PAIR) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      expect(generated.toString("utf8", 0, 4096)).toMatch(licenseRe);
      // The deleted vendored copies must not leak back into any tree.
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `vendored pair file still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
    }
  });

  it("resolves blockUI + cookie bundle paths into node_modules, not vendored files", () => {
    for (const { dest } of PAIR) {
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("keeps the stable blockUI + cookie URLs referenced from JSP twins + bundle configs", () => {
    for (const includes of [
      "app/includes/common_js.jsp",
      "pages/app/includes/common_js.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, includes), "utf8");
      expect(text).toMatch(
        /jquery-perc-retiredjs\/jquery\.blockUI\.js/,
      );
      expect(text).toMatch(/jquery-perc-retiredjs\/jquery\.cookie\.js/);
    }
    for (const configFile of [
      "common-bundles.json",
      "common-minuet-bundles.json",
    ]) {
      const config = JSON.parse(
        fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, configFile), "utf8"),
      );
      const sources = JSON.stringify(config);
      expect(sources).toContain(
        "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.blockUI.js",
      );
      expect(sources).toContain(
        "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.cookie.js",
      );
    }
  });

  it("pins the MIT/GPL + MIT license chain for the npm-served pair (issue #7177)", () => {
    // The deleted blockUI copy carried the malsup dual-license banner; the
    // deleted cookie copy was a bannerless rewrite of UNKNOWN provenance
    // (the audit's weakest row). The npm migration restores a pinned chain:
    // the served dist banners, the npm package metadata (author + license),
    // and the Dependabot-tracked dependency pins.
    const blockUiPkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "block-ui/package.json"),
        "utf8",
      ),
    );
    expect(blockUiPkg.name).toBe("block-ui");
    expect(blockUiPkg.version).toBe("2.70.1");
    expect(
      JSON.stringify(blockUiPkg.licenses || blockUiPkg.license),
      "block-ui npm package lost the MIT grant",
    ).toMatch(/MIT/);
    expect(
      JSON.stringify(blockUiPkg.licenses || blockUiPkg.license),
      "block-ui npm package lost the GPL grant",
    ).toMatch(/GPL/);
    expect(
      `${blockUiPkg.author}`,
      "block-ui npm package lost upstream attribution",
    ).toMatch(/Alsup/);
    const cookiePkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "jquery.cookie/package.json"),
        "utf8",
      ),
    );
    expect(cookiePkg.name).toBe("jquery.cookie");
    expect(cookiePkg.version).toBe("1.4.1");
    expect(cookiePkg.license).toBe("MIT");
    expect(
      `${cookiePkg.author}`,
      "cookie npm package lost upstream attribution",
    ).toMatch(/Klaus Hartl/);
    const frontendPkg = JSON.parse(
      fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8"),
    );
    expect(
      (frontendPkg.dependencies || {})["block-ui"],
      "block-ui is not Dependabot-tracked in frontend/package.json",
    ).toBe("2.70.1");
    expect(
      (frontendPkg.dependencies || {})["jquery.cookie"],
      "jquery.cookie is not Dependabot-tracked in frontend/package.json",
    ).toBe("1.4.1");
  });
});

/**
 * Bassistance-era form plugins: print-this from npm, four retired outright
 * (issue #7178, parent audit #5627).
 *
 * The vendored tooltip/autocomplete/metadata/text-overflow/caret/printThis
 * copies are deleted from all three trees. print-this 2.0.0 (jasonday
 * lineage, MIT — the deleted copy carried no license banner) is served from
 * the Dependabot-tracked npm dist at the same stable jslib URL
 * (STANDALONE_NPM_COPIES + NPM_LIBRARY_MAPPINGS). The perc_admin page pack
 * that bundled it retired in #8394; the PercSiteSummaryDialog zero-options
 * `$content.printThis()` call rides the stable URL. Tooltips/autocompletes move to the
 * already-npm-tracked jQuery UI 1.14 dist (call sites ported to the widget
 * API — pinned behaviorally in bassistanceRetirement.test.js); metadata's
 * last live call was a no-op temp-object write, text-overflow folded into
 * native CSS ellipsis, caret ported to selectionStart/setSelectionRange.
 * These tests pin:
 *
 *   1. The print-this npm mapping + required standalone copy.
 *   2. Served bytes identical to the npm 2.0.0 dist with the jasonday MIT
 *      banner; vendored copies gone from all three trees.
 *   3. The retired perc_admin pack no longer references print-this (#8394);
 *      the tag-list editor declares jquery-ui.min.js while the per-URL
 *      autocomplete descriptors are gone (404 by design).
 *   4. The retired paths (tooltip/metadata/text-overflow/caret plus the
 *      autocomplete pair) have no mapping, no standalone copy, no bundle
 *      line, and no vendored file in any tree.
 *   5. The MIT license chain for the npm-served print-this dist.
 */
describe("classic-UI print-this from npm, bassistance retirement (issue #7178)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const PACKAGES_DIR = path.join(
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
  const PRINT_THIS = {
    dest: "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.print-this.js",
    src: "print-this/printThis.js",
    versionRe: /printThis v2\.0\.0/,
    licenseRe: /MIT licence/,
  };
  const RETIRED_7178 = [
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.tooltip.js",
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.tooltip.css",
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.metadata.js",
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.text-overflow.js",
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.caret.js",
    // Autocomplete joins the retired list: the widget ships inside the
    // already-loaded jQuery UI bundle, so the stable per-URL files are
    // deleted with no npm mapping (the tag-list editor loads
    // jquery-ui.min.js instead).
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.autocomplete.js",
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.autocomplete.css",
  ];
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const WAR_JSLIB_MIRROR = path.join(WAR_MIRROR, "jslib");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");
  const TREES = [WAR_DIR, VENDOR_MIRROR, WAR_JSLIB_MIRROR];
  const inTree = (root, dest) =>
    root === WAR_DIR
      ? path.join(root, dest)
      : path.join(root, dest.replace(/^jslib\//, ""));

  it("pins print-this in NPM_LIBRARY_MAPPINGS + STANDALONE_NPM_COPIES", () => {
    expect(
      NPM_LIBRARY_MAPPINGS[PRINT_THIS.dest],
      `no npm mapping for ${PRINT_THIS.dest}`,
    ).toBe(PRINT_THIS.src);
    const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === PRINT_THIS.dest);
    expect(entry, `missing standalone copy for ${PRINT_THIS.dest}`).toBeDefined();
    expect(entry.src).toBe(PRINT_THIS.src);
    expect(entry.required).toBe(true);
  });

  it("serves print-this bytes identical to the npm dist, vendored copies gone", () => {
    if (!fs.existsSync(path.join(NODE_MODULES, PRINT_THIS.src))) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    const generated = fs.readFileSync(path.join(OUTPUT_DIR, PRINT_THIS.dest));
    const npmDist = fs.readFileSync(path.join(NODE_MODULES, PRINT_THIS.src));
    expect(generated.equals(npmDist), `${PRINT_THIS.dest} differs from npm`).toBe(true);
    expect(generated.toString("utf8", 0, 4096)).toMatch(PRINT_THIS.versionRe);
    expect(generated.toString("utf8", 0, 4096)).toMatch(PRINT_THIS.licenseRe);
    for (const root of TREES) {
      expect(
        fs.existsSync(inTree(root, PRINT_THIS.dest)),
        `vendored print-this still present: ${inTree(root, PRINT_THIS.dest)}`,
      ).toBe(false);
    }
  });

  it("resolves the print-this bundle path into node_modules, not vendored files", () => {
    const resolved = resolvePath(PRINT_THIS.dest);
    const normalized = resolved.split(path.sep).join("/");
    expect(normalized).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
  });

  it("drops retired pack print-this references and keeps jQUI on the tag control (#8394)", () => {
    const config = JSON.parse(
      fs.readFileSync(
        path.join(BUNDLE_CONFIG_DIR, "static-bundles.json"),
        "utf8",
      ),
    );
    expect(JSON.stringify(config)).not.toContain("perc_admin.packed");
    expect(JSON.stringify(config)).not.toContain("print-this");
    // print-this stays served from the stable jslib URL via the standalone
    // npm copy + mapping pinned above.
    expect(
      STANDALONE_NPM_COPIES.some(
        (e) =>
          e.dest ===
          "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.print-this.js",
      ),
    ).toBe(true);
    // The tag-list editor runs its autocomplete from the jQuery UI bundle:
    // no per-URL autocomplete descriptors remain, jquery-ui.min.js is
    // declared instead.
    const tagListXsl = fs.readFileSync(
      path.join(
        PACKAGES_DIR,
        "perc.Baseline/SupportFile-rx_resources/stylesheets/controls/percTagListControl.xsl",
      ),
      "utf8",
    );
    expect(tagListXsl).not.toContain("jquery-perc-retiredjs/jquery.autocomplete");
    expect(tagListXsl).toContain(
      "jquery/libraries/jquery-ui/jquery-ui.min.js",
    );
  });

  it("leaves no mapping, standalone copy, bundle line, or vendored file for the retired set", () => {
    const bundleConfigs = ["common-bundles.json", "common-minuet-bundles.json"].map(
      (f) => fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, f), "utf8"),
    );
    for (const dest of RETIRED_7178) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `unexpected npm mapping for retired ${dest}`,
      ).toBeUndefined();
      expect(
        STANDALONE_NPM_COPIES.filter((e) => e.dest === dest),
        `unexpected standalone copy for retired ${dest}`,
      ).toEqual([]);
      for (const config of bundleConfigs) {
        expect(config, `bundle still lists retired ${dest}`).not.toContain(dest);
      }
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dest)),
          `vendored file still present: ${inTree(root, dest)}`,
        ).toBe(false);
      }
    }
  });

  it("pins the MIT license chain for the npm-served print-this dist (issue #7178)", () => {
    // The deleted copy carried no license banner anywhere (UNSTATED
    // provenance — the audit's weakest row with the cookie rewrite now
    // migrated). The npm migration restores a pinned chain: the served
    // dist banner, the npm package metadata (jasonday lineage), and the
    // Dependabot-tracked dependency pin.
    if (!fs.existsSync(path.join(NODE_MODULES, "print-this/package.json"))) {
      // Hermetic CI without frontend node_modules: mapping pinned above.
      return;
    }
    const printThisPkg = JSON.parse(
      fs.readFileSync(
        path.join(NODE_MODULES, "print-this/package.json"),
        "utf8",
      ),
    );
    expect(printThisPkg.name).toBe("print-this");
    expect(printThisPkg.version).toBe("2.0.0");
    expect(printThisPkg.license).toBe("MIT");
    expect(`${printThisPkg.author}`, "print-this lost upstream attribution").toMatch(
      /Jason Day/,
    );
    const frontendPkg = JSON.parse(
      fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8"),
    );
    expect(
      (frontendPkg.dependencies || {})["print-this"],
      "print-this is not Dependabot-tracked in frontend/package.json",
    ).toBe("2.0.0");
  });
});

/**
 * Packed intermediates carry jquery-migrate ahead of $.isFunction callers
 * (issue #7293).
 *
 * The npm `block-ui` 2.70.1 dist executes `$.isFunction(...)` at IIFE load
 * time and `jquery.cookie` 1.4.1 calls it on every read/write; jQuery 4
 * removed `$.isFunction`, so both depend on jquery-migrate. The debug
 * classic pages load migrate as a separate tag (common_js.jsp line 4), but
 * the packed bundles (shared-common.js / shared-common-minuet.js, shipped
 * inside every `*packed.min.js` page bundle such as the dashboard) had no
 * migrate entry — the first packed build after the #7177 npm swap threw
 * `TypeError: $.isFunction is not a function` at the blockUI position and
 * every later concatenation (jeditable, jquery-validation, cookie, ...)
 * never executed, so the dashboard lost `$.fn.validate` with zero failed
 * requests and zero spec-visible JS errors. These tests pin:
 *
 *   1. Both shared intermediates list jquery-migrate.min.js immediately
 *      after jquery.min.js and before the blockUI/cookie/validation rows.
 *   2. The migrate bundle path resolves into node_modules (npm-served, not
 *      a vendored file).
 *   3. The production-order concatenation carries the migrate bytes before
 *      the blockUI `$.isFunction` load-time call.
 */
describe("packed bundles carry jquery-migrate ahead of $.isFunction callers (issue #7293)", () => {
  const MIGRATE = "jslib/profiles/3x/jquery/jquery-migrate.min.js";
  const JQUERY = "jslib/profiles/3x/jquery/jquery.min.js";
  const BLOCK_UI =
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.blockUI.js";
  const COOKIE =
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.cookie.js";
  const VALIDATE =
    "jslib/profiles/3x/jquery/plugins/jquery-validation/jquery.validate.js";
  const INTERMEDIATES = [
    { configFile: "common-bundles.json", bundle: "shared-common.js" },
    {
      configFile: "common-minuet-bundles.json",
      bundle: "shared-common-minuet.js",
    },
  ];

  const readBundleFiles = (configFile, bundle) => {
    const config = JSON.parse(
      fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, configFile), "utf8"),
    );
    const found = (config.bundles || []).find((b) => b.name === bundle);
    expect(found, `${bundle} missing from ${configFile}`).toBeDefined();
    return found.files || found.sources || [];
  };

  it("lists jquery-migrate right after jquery and before blockUI/cookie/validation", () => {
    for (const { configFile, bundle } of INTERMEDIATES) {
      const files = readBundleFiles(configFile, bundle);
      for (const entry of [JQUERY, MIGRATE, BLOCK_UI, COOKIE, VALIDATE]) {
        expect(
          files.includes(entry),
          `${bundle} (${configFile}) is missing ${entry}`,
        ).toBe(true);
      }
      const pos = (entry) => files.indexOf(entry);
      expect(
        pos(MIGRATE),
        `${bundle}: migrate must follow jquery at once`,
      ).toBe(pos(JQUERY) + 1);
      for (const later of [BLOCK_UI, COOKIE, VALIDATE]) {
        expect(
          pos(MIGRATE) < pos(later),
          `${bundle}: migrate must precede ${later}`,
        ).toBe(true);
      }
    }
  });

  it("resolves the migrate bundle path into node_modules", () => {
    const resolved = resolvePath(MIGRATE);
    expect(resolved.split(path.sep).join("/")).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
  });

  it("concatenates migrate bytes before the blockUI $.isFunction load-time call", () => {
    const FRONTEND_ROOT = path.dirname(path.dirname(path.dirname(__dirname)));
    const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
    if (!fs.existsSync(path.join(NODE_MODULES, "block-ui/jquery.blockUI.js"))) {
      // Hermetic CI without frontend node_modules: order is pinned above.
      return;
    }
    for (const { configFile, bundle } of INTERMEDIATES) {
      const files = readBundleFiles(configFile, bundle);
      // Mirror the production concatenation (parts.join("\n")) for the
      // jquery -> migrate -> blockUI prefix only; the full bundle is
      // megabytes and the order pin is decided by this prefix.
      const prefix = files.slice(0, files.indexOf(BLOCK_UI) + 1);
      const chunks = prefix.map((file) => {
        const fullPath = resolvePath(file);
        expect(fs.existsSync(fullPath), fullPath).toBe(true);
        return fs.readFileSync(fullPath, "utf8");
      });
      const concatenated = chunks.join("\n");
      const migrateMarker = concatenated.indexOf("jQuery.migrate");
      expect(
        migrateMarker,
        `${bundle}: concatenated prefix carries no jquery-migrate bytes`,
      ).toBeGreaterThan(-1);
      const isFunctionCall = concatenated.indexOf("$.isFunction(");
      expect(
        isFunctionCall,
        `${bundle}: concatenated prefix carries no blockUI $.isFunction call`,
      ).toBeGreaterThan(-1);
      expect(
        migrateMarker < isFunctionCall,
        `${bundle}: migrate bytes must precede the blockUI $.isFunction call`,
      ).toBe(true);
    }
  });
});

/**
 * jQuery BBQ 1.1 retirement (issue #5663).
 *
 * The dead-upstream `jquery.bbq.js` copy (2010, no npm package) is gone from
 * all three trees. Its only live consumers — `$.deparam.querystring()`
 * reads in navigation/template/editor flows and
 * `$.param.querystring(base, params)` URL building in
 * PercNavigationManager — are served by the first-party
 * `jquery.deparam.js` shim, which keeps the stable jslib URL wired through
 * the common_js.jsp twins + minify bundle configs. These tests pin:
 *
 *   1. No BBQ file in any of the three trees; the shim present in the
 *      single live tree (mirrors retired #7500).
 *   2. Bundle configs + JSP includes reference the shim, never BBQ.
 *   3. No `$.bbq.*` / fragment / `$.fn` helper callers exist to regress
 *      (BBQ surface beyond deparam/param-querystring had zero callers).
 */
describe("jQuery BBQ retirement, first-party deparam shim (issue #5663)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const WEBUI_DIR = path.dirname(
    path.dirname(path.dirname(FRONTEND_ROOT)),
  );
  const WAR_MIRROR = path.join(WEBUI_DIR, "war");
  const VENDOR_MIRROR = path.join(WAR_DIR, "vendor/js/legacy");
  const BBQ =
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.bbq.js";
  const SHIM =
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.deparam.js";

  // The vendor mirror roots at vendor/js/legacy and the war mirror at
  // war/jslib (no jslib/ segment in either), while WAR_DIR roots at the
  // jslib/ segment.
  const WAR_JSLIB_MIRROR = path.join(WAR_MIRROR, "jslib");
  const TREES = [WAR_DIR, VENDOR_MIRROR, WAR_JSLIB_MIRROR];
  const inTree = (root, dest) =>
    root === WAR_DIR
      ? path.join(root, dest)
      : path.join(root, dest.replace(/^jslib\//, ""));

  // Mathias Bank getUrlParam 2.1 (2006-2007, dead upstream, zero
  // references — not even loaded): removed outright with BBQ.
  const REMOVED_DEAD = [
    "jslib/profiles/3x/jquery/plugins/jquery-perc-retiredjs/jquery.getUrlParam.js",
  ];

  it("removes the vendored BBQ copy and ships the shim from the single live tree (#7500)", () => {
    for (const root of TREES) {
      expect(
        fs.existsSync(inTree(root, BBQ)),
        `vendored BBQ copy still present: ${inTree(root, BBQ)}`,
      ).toBe(false);
    }
    // The #7500 mirror consolidation retired the cm/vendor/js/legacy and
    // WebUI/war mirrors outright (zero live loads, war/ never packaged):
    // the first-party deparam shim ships only from cm/jslib, and neither
    // mirror copy may reappear.
    expect(
      fs.existsSync(inTree(WAR_DIR, SHIM)),
      `deparam shim missing: ${inTree(WAR_DIR, SHIM)}`,
    ).toBe(true);
    for (const root of [VENDOR_MIRROR, WAR_JSLIB_MIRROR]) {
      expect(
        fs.existsSync(inTree(root, SHIM)),
        `retired deparam mirror resurrected: ${inTree(root, SHIM)}`,
      ).toBe(false);
    }
    for (const dead of REMOVED_DEAD) {
      for (const root of TREES) {
        expect(
          fs.existsSync(inTree(root, dead)),
          `dead retiredjs file still present: ${inTree(root, dead)}`,
        ).toBe(false);
      }
    }
  });

  it("references the shim, never BBQ, from bundle configs and JSP includes", () => {
    for (const name of [
      "common-bundles.json",
      "common-minuet-bundles.json",
      "static-bundles.json",
      "common-ui-bundle.json",
    ]) {
      const configPath = path.join(BUNDLE_CONFIG_DIR, name);
      const text = fs.readFileSync(configPath, "utf8");
      expect(text, `${name} still references BBQ`).not.toContain("jquery.bbq");
      if (name !== "static-bundles.json") {
        expect(text, `${name} missing deparam shim`).toContain(
          "jquery.deparam.js",
        );
      }
    }
    for (const ref of [
      "app/includes/common_js.jsp",
      "pages/app/includes/common_js.jsp",
    ]) {
      const text = fs.readFileSync(path.join(WAR_DIR, ref), "utf8");
      expect(text, `${ref} still loads BBQ`).not.toContain("jquery.bbq");
      expect(text, `${ref} missing deparam shim`).toMatch(
        /jquery-perc-retiredjs\/jquery\.deparam\.js/,
      );
    }
  });

  it("leaves no BBQ-only or getUrlParam API callers behind", () => {
    const hits = [];
    const banned =
      /\$\.bbq\.|jQuery\.bbq|deparam\.fragment|param\.fragment|fn\.querystring|elemUrlAttr|getUrlParam/;
    const walk = (dir) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name !== "vendor") walk(full);
        } else if (/\.(js|jsp)$/.test(entry.name)) {
          const text = fs.readFileSync(full, "utf8");
          if (banned.test(text)) hits.push(full);
        }
      }
    };
    walk(path.join(WAR_DIR, "app"));
    walk(path.join(WAR_DIR, "plugins"));
    walk(path.join(WAR_DIR, "widgets"));
    walk(path.join(WAR_DIR, "controllers"));
    walk(path.join(WAR_DIR, "models"));
    walk(path.join(WAR_DIR, "views"));
    expect(hits, `dead plugin API callers remain:\n${hits.join("\n")}`).toEqual(
      [],
    );
  });
});

/**
 * Classic-UI tree widgets from npm (issue #5662).
 *
 * The vendored cm/jslib copies (FancyTree 2.38.3 + dead DynaTree 1.1.0) were
 * deleted. Classic pages keep loading the stable jslib URLs (the
 * shared-finder bundle retired in #8394), served from the
 * Dependabot-tracked npm jquery.fancytree dist files via
 * syncStandaloneNpmLibraries and NPM_LIBRARY_MAPPINGS. DynaTree is retired
 * outright: no app code invoked it (only dead CSS selectors and the script
 * include, both removed), so it has no mapping and no standalone entry.
 * These tests pin:
 *
 *   1. The FancyTree min.js + win8 skin css are npm-mapped for bundle
 *      resolution and present in STANDALONE_NPM_COPIES marked required.
 *   2. Synced bytes are byte-identical to the node_modules dist files
 *      (Fancytree 2.38.x, MIT), including the relatively-resolved skin gifs.
 *   3. The deleted vendored trees (jslib + vendor/ + war/ mirrors, dynatree
 *      skins) no longer exist in the source tree.
 *   4. DynaTree has no mapping, no standalone entry, and no bundle line.
 */
describe("classic-UI tree widgets from npm (issue #5662)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBUI_DIR = path.dirname(FRONTEND_ROOT);

  const FANCYTREE = [
    {
      src: "jquery.fancytree/dist/jquery.fancytree-all.min.js",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js",
      versionRe: /jQuery Fancytree Plugin - 2\.38\./,
    },
    {
      src: "jquery.fancytree/dist/skin-win8/ui.fancytree.min.css",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.min.css",
    },
    {
      src: "jquery.fancytree/dist/skin-win8/icons.gif",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/icons.gif",
    },
    {
      src: "jquery.fancytree/dist/skin-win8/icons-rtl.gif",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/icons-rtl.gif",
    },
    {
      src: "jquery.fancytree/dist/skin-win8/loading.gif",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/loading.gif",
    },
    {
      src: "jquery.fancytree/dist/skin-win8/vline.gif",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/vline.gif",
    },
    {
      src: "jquery.fancytree/dist/skin-win8/vline-rtl.gif",
      dest: "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/vline-rtl.gif",
    },
  ];

  const DELETED_VENDORED = [
    "jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js",
    "jslib/profiles/3x/jquery/plugins/jquery-dynatree/jquery.dynatree.js",
    "vendor/js/legacy/profiles/3x/jquery/plugins/jquery-dynatree/jquery.dynatree.js",
    "vendor/js/legacy/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js",
    "vendor/css/legacy/skin-win8/ui.fancytree.css",
    "css/dynatree/skin/ui.dynatree.css",
    "app/css/legacy/dynatree/skin/ui.dynatree.css",
    "skin-win8/ui.fancytree.css",
  ];

  it("pins the FancyTree files in STANDALONE_NPM_COPIES as required", () => {
    for (const { src, dest } of FANCYTREE) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs FancyTree bytes identical to the npm dist files", () => {
    const missing = FANCYTREE.map(({ src }) =>
      path.join(NODE_MODULES, src),
    ).filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest, versionRe } of FANCYTREE) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      if (versionRe) {
        expect(generated.toString("utf8", 0, 4096)).toMatch(versionRe);
      }
      // The deleted vendored copy must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
  });

  it("resolves FancyTree bundle paths into node_modules, not vendored files", () => {
    for (const dest of [
      "jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js",
      "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.css",
      "jslib/profiles/3x/jquery/plugins/jquery-fancytree/skin-win8/ui.fancytree.min.css",
    ]) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBeDefined();
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("leaves DynaTree with no mapping and no standalone entry", () => {
    expect(
      Object.keys(NPM_LIBRARY_MAPPINGS).some((k) =>
        k.toLowerCase().includes("dynatree"),
      ),
      "dynatree must have no npm mapping",
    ).toBe(false);
    expect(
      STANDALONE_NPM_COPIES.some((e) =>
        e.dest.toLowerCase().includes("dynatree"),
      ),
      "dynatree must have no standalone copy",
    ).toBe(false);
    const bundleJson = JSON.parse(
      fs.readFileSync(
        path.join(BUNDLE_CONFIG_DIR, "common-bundles.json"),
        "utf8",
      ),
    );
    const bundled = JSON.stringify(bundleJson);
    expect(bundled.toLowerCase()).not.toContain("dynatree");
  });

  it("deleted vendored tree copies are gone from the source tree", () => {
    for (const rel of DELETED_VENDORED) {
      expect(
        fs.existsSync(path.join(WAR_DIR, rel)),
        `deleted vendored file still present: ${rel}`,
      ).toBe(false);
    }
    // war/ overlay mirrors are deleted too (tracked legacy duplicate tree).
    const warFile = (rel) => path.join(WEBUI_DIR, "war", rel);
    expect(fs.existsSync(warFile("jslib/profiles/3x/jquery/plugins/jquery-dynatree/jquery.dynatree.js"))).toBe(
      false,
    );
    expect(fs.existsSync(warFile("jslib/profiles/3x/jquery/plugins/jquery-fancytree/jquery.fancytree-all.min.js"))).toBe(
      false,
    );
    expect(fs.existsSync(warFile("css/dynatree/skin/ui.dynatree.css"))).toBe(
      false,
    );
    expect(fs.existsSync(warFile("skin-win8/ui.fancytree.css"))).toBe(false);
  });
});

/**
 * Classic-UI Bootstrap 5 from npm (issue #5661).
 *
 * The vendored Bootstrap 4.6.2 tree (EOL January 2023, no security fixes)
 * under cm/jslib, cm/vendor/js/legacy, and war/jslib was deleted. Classic
 * pages keep loading the same stable versionless jslib URLs, now served
 * from npm bootstrap 5 (the same major the React SPA already tracks as
 * ^5.3.8, Dependabot-visible in frontend package.json) via
 * syncStandaloneNpmLibraries + the generated-webui overlay. These tests pin:
 *
 *   1. Every bundled bootstrap jslib path resolves into node_modules
 *      (NPM_LIBRARY_MAPPINGS), covering both the full bundle and the
 *      non-bundle bootstrap.js used by shared-common-minuet.js.
 *   2. Directly loaded jslib URLs are present in STANDALONE_NPM_COPIES and
 *      marked required (common_js.jsp, importTemplate.jsp, test/logs.jsp).
 *   3. Synced bytes are byte-identical to the npm dist files and carry the
 *      Bootstrap 5 banner (not the deleted 4.6.2).
 *   4. The deleted 4.6.2 vendored files resolve nowhere (no mapping, no
 *      source-tree file).
 */
describe("classic-UI Bootstrap 5 from npm (issue #5661)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");

  const MAPPED = [
    "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.js",
    "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.min.js",
    "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.js",
    "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.min.js",
    "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.css",
    "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.min.css",
  ];

  const STANDALONE = [
    {
      src: "bootstrap/dist/js/bootstrap.bundle.js",
      dest: "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.js",
    },
    {
      src: "bootstrap/dist/js/bootstrap.bundle.min.js",
      dest: "jslib/profiles/3x/libraries/bootstrap/js/bootstrap.bundle.min.js",
    },
    {
      src: "bootstrap/dist/css/bootstrap.min.css",
      dest: "jslib/profiles/3x/libraries/bootstrap/css/bootstrap.min.css",
    },
  ];

  it("resolves every bundled bootstrap jslib path into node_modules", () => {
    for (const dest of MAPPED) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `no npm mapping for ${dest}`,
      ).toBeDefined();
      const resolved = resolvePath(dest);
      const normalized = resolved.split(path.sep).join("/");
      expect(normalized).toContain("node_modules/");
      expect(fs.existsSync(resolved), resolved).toBe(true);
    }
  });

  it("pins the required standalone copies for directly loaded URLs", () => {
    for (const { src, dest } of STANDALONE) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs Bootstrap 5 bytes identical to the npm dist files", () => {
    const missing = STANDALONE.map(({ src }) =>
      path.join(NODE_MODULES, src),
    ).filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest } of STANDALONE) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      // Bootstrap 5 banner, not the deleted 4.6.2 ("Bootstrap v4.6.2").
      // Note: bootstrap.min.css ships "Bootstrap  v5…" (two spaces).
      expect(generated.toString("utf8", 0, 4096)).toMatch(/Bootstrap\s+v5\./);
      expect(generated.toString("utf8", 0, 4096)).not.toMatch(
        /Bootstrap v4\./,
      );
      // The deleted vendored copy must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
  });
});

/**
 * Classic-UI FontAwesome from npm (issue #6321, audit #5627).
 *
 * The vendored trees (cm/jslib, the cm/vendor/js/legacy mirror, and the
 * war/ mirror) carried a CSS/JS VERSION MISMATCH — all.css 5.6.1 versus
 * fontawesome-all.js + v4-shims.js 5.3.1 — so icons could silently miss,
 * and the CC-BY-4.0 webfonts shipped with no explicit redistribution nod.
 * The single npm 5.15.4 (5.x-final, exact-pinned in frontend package.json:
 * 6.x renames the `Font Awesome 5` font families the delivery widget CSS
 * references) is now the only FontAwesome source. Remaining classic pages
 * (importTemplate/pageNotFound.jsp in both cm/app and cm/pages/app — #8074
 * retired dashboard/editTemplate/users/webmgt.jsp — plus PercMobilePreview.js)
 * load only all.css at the stable versionless jslib URL and use FA5-native
 * `fas fa-*` classes, so the `.css` + `../webfonts/` sibling layout is
 * preserved by the generated-webui overlay. The vendored JS pair had zero
 * in-repo consumers (no bundle config or page loads it) and the npm 5.15.4
 * dist no longer ships a `fontawesome-all.js` bundle, so it is retired
 * outright with no mapping (Backgrid precedent, issue #5664). These tests
 * pin:
 *
 *   1. The exact npm pin is the single source of truth for the shipped
 *      version (read from package.json, never hardcoded here).
 *   2. The consumed all.css jslib path resolves into node_modules
 *      (NPM_LIBRARY_MAPPINGS).
 *   3. all.css + all 15 webfonts are present in STANDALONE_NPM_COPIES and
 *      marked required.
 *   4. Synced bytes are byte-identical to the npm dist files and carry
 *      the single 5.15.4 banner (neither the deleted 5.6.1 CSS nor the
 *      deleted 5.3.1 JS banner may leak back in).
 *   5. The retired JS pair has no mapping and no standalone entry.
 *   6. Every deleted vendored copy is gone from all three source trees.
 *   7. The JSP consumers still reference the same stable URL (refs
 *      unwired — pages unaffected).
 */
describe("classic-UI FontAwesome from npm (issue #6321)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;
  const WEBUI_DIR = path.dirname(
    path.dirname(path.dirname(FRONTEND_ROOT)),
  );
  const REPO_ROOT = path.dirname(WEBUI_DIR);

  // Declared npm pin — the single source of truth for the shipped
  // FontAwesome version (same discipline as the QUnit pin, issue #6288).
  // Exact-pinned (no ^/~): 5.x is final and 6.x renames font families.
  function expectedFontAwesomeVersion() {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(FRONTEND_ROOT, "package.json"), "utf8"),
    );
    const declared =
      pkg.dependencies?.["@fortawesome/fontawesome-free"] ??
      pkg.devDependencies?.["@fortawesome/fontawesome-free"];
    if (!declared) {
      throw new Error(
        "@fortawesome/fontawesome-free must be pinned in frontend package.json (issue #6321)",
      );
    }
    return {
      declared: String(declared),
      numeric: String(declared).replace(/^[~^>=< ]+/, ""),
    };
  }

  function escapeRegExp(s) {
    return String(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  }

  const FA_VERSION = expectedFontAwesomeVersion().numeric;
  const FA_BANNER_RE = new RegExp(
    `Font Awesome Free ${escapeRegExp(FA_VERSION)}`,
  );
  const STALE_BANNERS = [/Font Awesome Free 5\.6\.1/, /Font Awesome Free 5\.3\.1/];

  const FA_CSS = {
    src: "@fortawesome/fontawesome-free/css/all.css",
    dest: "jslib/profiles/3x/libraries/fontawesome/css/all.css",
  };

  const WEBFONT_FAMILIES = ["fa-brands-400", "fa-regular-400", "fa-solid-900"];
  const WEBFONT_EXTS = ["eot", "svg", "ttf", "woff", "woff2"];
  const FA_WEBFONTS = WEBFONT_FAMILIES.flatMap((family) =>
    WEBFONT_EXTS.map((ext) => ({
      src: `@fortawesome/fontawesome-free/webfonts/${family}.${ext}`,
      dest: `jslib/profiles/3x/libraries/fontawesome/webfonts/${family}.${ext}`,
    })),
  );

  const FA_STANDALONE = [FA_CSS, ...FA_WEBFONTS];

  // The retired 5.3.1 JS pair: zero in-repo consumers, no npm 5.15.4
  // `fontawesome-all.js` counterpart — must stay unmapped.
  const RETIRED_JS = [
    "jslib/profiles/3x/libraries/fontawesome/js/fontawesome-all.js",
    "jslib/profiles/3x/libraries/fontawesome/js/v4-shims.js",
  ];

  const DELETED_VENDORED = [
    "jslib/profiles/3x/libraries/fontawesome/css/all.css",
    "jslib/profiles/3x/libraries/fontawesome/js/fontawesome-all.js",
    "jslib/profiles/3x/libraries/fontawesome/js/v4-shims.js",
    ...FA_WEBFONTS.map((w) => w.dest),
  ];

  // #8074: dashboard/editTemplate/users/webmgt retired — remaining classic
  // hosts keep loading the stable versionless all.css URL.
  const FA_JSP_CONSUMERS = [
    "app/importTemplate.jsp",
    "app/pageNotFound.jsp",
    "pages/app/importTemplate.jsp",
    "pages/app/pageNotFound.jsp",
  ];
  const FA_STABLE_URL =
    "/cm/jslib/profiles/3x/libraries/fontawesome/css/all.css";

  it("declares a single exact-pinned FontAwesome 5.x version", () => {
    const { declared, numeric } = expectedFontAwesomeVersion();
    expect(declared, "FontAwesome pin must be exact (6.x renames font families)").toBe(numeric);
    // 5.x-final: 6.x renames the `Font Awesome 5` font families the
    // delivery widget CSS references, so the major line is pinned here
    // (the full version still comes only from package.json above).
    expect(numeric.split(".")[0]).toBe("5");
  });

  it("resolves the consumed all.css jslib path into node_modules", () => {
    expect(
      NPM_LIBRARY_MAPPINGS[FA_CSS.dest],
      `no npm mapping for ${FA_CSS.dest}`,
    ).toBe(FA_CSS.src);
    const resolved = resolvePath(FA_CSS.dest);
    const normalized = resolved.split(path.sep).join("/");
    expect(normalized).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
  });

  it("pins all.css plus all 15 webfonts in STANDALONE_NPM_COPIES as required", () => {
    expect(FA_WEBFONTS).toHaveLength(15);
    for (const { src, dest } of FA_STANDALONE) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs FontAwesome bytes identical to the npm dist files, single version", () => {
    const missing = FA_STANDALONE.map(({ src }) =>
      path.join(NODE_MODULES, src),
    ).filter((p) => !fs.existsSync(p));
    if (missing.length > 0) {
      // Hermetic CI without frontend node_modules: presence is pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest } of FA_STANDALONE) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
      // The deleted vendored copy must not leak back into the source tree.
      expect(fs.existsSync(path.join(WAR_DIR, dest))).toBe(false);
    }
    // Version-mismatch gone: one banner only — neither deleted banner.
    const css = fs.readFileSync(path.join(OUTPUT_DIR, FA_CSS.dest), "utf8");
    expect(css.slice(0, 4096)).toMatch(FA_BANNER_RE);
    for (const stale of STALE_BANNERS) {
      expect(css, `stale vendored banner leaked back: ${stale}`).not.toMatch(
        stale,
      );
    }
  });

  it("leaves the retired JS pair with no mapping and no standalone entry", () => {
    for (const dest of RETIRED_JS) {
      expect(
        NPM_LIBRARY_MAPPINGS[dest],
        `${dest} must have no npm mapping`,
      ).toBeUndefined();
      expect(
        STANDALONE_NPM_COPIES.some((e) => e.dest === dest),
        `${dest} must have no standalone copy`,
      ).toBe(false);
    }
    const bundled = ["common-bundles.json", "common-minuet-bundles.json", "static-bundles.json"]
      .map((f) => fs.readFileSync(path.join(BUNDLE_CONFIG_DIR, f), "utf8"))
      .join("\n");
    expect(bundled).not.toMatch(/fontawesome-all|v4-shims/);
  });

  it("deleted vendored FontAwesome copies are gone from every source tree", () => {
    for (const rel of DELETED_VENDORED) {
      expect(
        fs.existsSync(path.join(WEBAPP_CM, rel)),
        `deleted vendored file still present: ${rel}`,
      ).toBe(false);
      expect(
        fs.existsSync(
          path.join(WEBAPP_CM, "vendor/js/legacy", rel.replace(/^jslib\//, "")),
        ),
        `deleted vendor-mirror file still present: ${rel}`,
      ).toBe(false);
    }
    expect(
      fs.existsSync(path.join(WEBAPP_CM, "vendor/js/legacy/profiles/3x/libraries/fontawesome")),
      "deleted vendor-mirror fontawesome tree still present",
    ).toBe(false);
    // war/ overlay mirror deleted too (tracked legacy duplicate tree).
    expect(
      fs.existsSync(
        path.join(WEBUI_DIR, "war/jslib/profiles/3x/libraries/fontawesome"),
      ),
      "deleted war-mirror fontawesome tree still present",
    ).toBe(false);
  });

  it("JSP consumers keep loading the stable versionless all.css URL", () => {
    for (const rel of FA_JSP_CONSUMERS) {
      const file = path.join(WEBAPP_CM, rel);
      expect(fs.existsSync(file), `consumer JSP missing: ${rel}`).toBe(true);
      const html = fs.readFileSync(file, "utf8");
      expect(
        html.includes(FA_STABLE_URL),
        `${rel} no longer loads the stable npm-served all.css`,
      ).toBe(true);
      expect(
        html,
        `${rel} references the retired vendored JS pair`,
      ).not.toMatch(/fontawesome-all|v4-shims/);
    }
    // PercMobilePreview.js builds the preview-iframe document with the
    // same stable URL (concatenated onto safeBase) and renders FA5-native
    // `fas` icons inside it — refs unwired, preview unaffected.
    const previewJs = path.join(
      REPO_ROOT,
      "system/cms/content/applications/sys_resources/ApplicationFiles/mobilepreview/js/PercMobilePreview.js",
    );
    expect(
      fs.existsSync(previewJs),
      "mobile preview consumer missing",
    ).toBe(true);
    const preview = fs.readFileSync(previewJs, "utf8");
    expect(
      preview.includes("libraries/fontawesome/css/all.css"),
      "PercMobilePreview.js no longer loads the stable npm-served all.css",
    ).toBe(true);
    expect(
      preview,
      "PercMobilePreview.js references the retired vendored JS pair",
    ).not.toMatch(/fontawesome-all|v4-shims/);
  });
});

describe("classic-UI jQuery-UI smoothness theme from npm (issue #7381)", () => {
  const FRONTEND_ROOT = path.dirname(
    path.dirname(path.dirname(__dirname)),
  );
  const NODE_MODULES = path.join(FRONTEND_ROOT, "node_modules");
  const WEBAPP_CM = WAR_DIR;
  const WEBUI_DIR = path.dirname(
    path.dirname(path.dirname(FRONTEND_ROOT)),
  );

  const THEME_SRC = "jquery-ui/dist/themes/smoothness/jquery-ui.css";
  const THEME_DEST = "themes/smoothness/jquery-ui.css";
  const THEME_IMAGE_NAMES = [
    "ui-bg_glass_55_fbf9ee_1x400.png",
    "ui-bg_glass_65_ffffff_1x400.png",
    "ui-bg_glass_75_dadada_1x400.png",
    "ui-bg_glass_75_e6e6e6_1x400.png",
    "ui-bg_glass_95_fef1ec_1x400.png",
    "ui-bg_highlight-soft_75_cccccc_1x100.png",
    "ui-icons_222222_256x240.png",
    "ui-icons_2e83ff_256x240.png",
    "ui-icons_454545_256x240.png",
    "ui-icons_888888_256x240.png",
    "ui-icons_cd0a0a_256x240.png",
  ];
  const THEME_STANDALONE = [
    { src: THEME_SRC, dest: THEME_DEST },
    ...THEME_IMAGE_NAMES.map((name) => ({
      src: `jquery-ui/dist/themes/smoothness/images/${name}`,
      dest: `themes/smoothness/images/${name}`,
    })),
  ];

  // #8074: the four legacy theme JSPs (editTemplate/users/webmgt/dashboard
  // + pages twins) are retired. No shipped JSP consumes the npm theme link;
  // the PercPageModel.js twins that inject the theme <link> into preview
  // documents remain covered below.
  const THEME_CONSUMERS = [];
  const THEME_JS_CONSUMERS = [
    "models/PercPageModel.js",
    "app/js/legacy/models/PercPageModel.js",
  ];
  const RETIRED_URL = "themes/smoothness/jquery-ui-1.8.9.custom.css";

  it("pins the npm mapping for the corrected theme URL", () => {
    expect(NPM_LIBRARY_MAPPINGS[THEME_DEST]).toBe(THEME_SRC);
    const resolved = resolvePath(THEME_DEST);
    const normalized = resolved.split(path.sep).join("/");
    expect(normalized).toContain("node_modules/");
    expect(fs.existsSync(resolved), resolved).toBe(true);
    // The lie filename must have no mapping of its own.
    expect(NPM_LIBRARY_MAPPINGS[RETIRED_URL]).toBeUndefined();
  });

  it("pins the required standalone copies (css + sibling images)", () => {
    for (const { src, dest } of THEME_STANDALONE) {
      const entry = STANDALONE_NPM_COPIES.find((e) => e.dest === dest);
      expect(entry, `missing standalone copy for ${dest}`).toBeDefined();
      expect(entry.src).toBe(src);
      expect(entry.required).toBe(true);
    }
  });

  it("syncs theme css + images byte-identical to the npm dist", () => {
    const distPath = path.join(NODE_MODULES, THEME_SRC);
    if (!fs.existsSync(distPath)) {
      // Hermetic CI without frontend node_modules: presence pinned above.
      return;
    }
    syncStandaloneNpmLibraries();
    for (const { src, dest } of THEME_STANDALONE) {
      const generated = fs.readFileSync(path.join(OUTPUT_DIR, dest));
      const npmDist = fs.readFileSync(path.join(NODE_MODULES, src));
      expect(generated.equals(npmDist), `${dest} differs from npm ${src}`).toBe(
        true,
      );
    }
    // The deleted vendored lie file must not leak back into the source tree.
    expect(fs.existsSync(path.join(WEBAPP_CM, RETIRED_URL))).toBe(false);
  });

  it("ships the npm banner version, never the 1.12.1 drift", () => {
    const distPath = path.join(NODE_MODULES, THEME_SRC);
    if (!fs.existsSync(distPath)) {
      return;
    }
    const pkg = JSON.parse(
      fs.readFileSync(path.join(NODE_MODULES, "jquery-ui/package.json"), "utf8"),
    );
    const head = fs.readFileSync(distPath, "utf8").slice(0, 1024);
    expect(head, "npm theme lost its version banner").toContain(
      `jQuery UI - v${pkg.version}`,
    );
    expect(head, "npm theme regressed to the 1.12.1 banner").not.toContain(
      "v1.12.1",
    );
  });

  it("points every legacy consumer at the corrected URL, never the lie", () => {
    for (const rel of THEME_CONSUMERS) {
      const content = fs.readFileSync(path.join(WEBAPP_CM, rel), "utf8");
      expect(content, `${rel} lost npm theme load`).toContain(THEME_DEST);
      expect(content, `${rel} still loads the lie filename`).not.toContain(
        RETIRED_URL,
      );
    }
    for (const rel of THEME_JS_CONSUMERS) {
      const content = fs.readFileSync(path.join(WEBAPP_CM, rel), "utf8");
      expect(content, `${rel} lost npm theme load`).toContain(
        `/cm/${THEME_DEST}`,
      );
      expect(content, `${rel} still loads the lie filename`).not.toContain(
        RETIRED_URL,
      );
    }
  });

  it("covers every images/ url() in the npm css with an overlay copy", () => {
    const distPath = path.join(NODE_MODULES, THEME_SRC);
    if (!fs.existsSync(distPath)) {
      return;
    }
    const css = fs.readFileSync(distPath, "utf8");
    const refs = new Set(
      [...css.matchAll(/url\("?images\/([^")]+)"?\)/g)].map((m) => m[1]),
    );
    expect(refs.size, "npm theme references no images").toBeGreaterThan(0);
    const covered = new Set(
      THEME_STANDALONE.filter((e) => e.dest.startsWith("themes/smoothness/images/")).map(
        (e) => e.dest.split("/").pop(),
      ),
    );
    for (const img of refs) {
      expect(covered, `no overlay copy covers npm theme image ${img}`).toContain(
        img,
      );
    }
  });

  it("deleted vendored tree copies are gone from the source tree", () => {
    // The live lie-filename css plus the 11 npm-covered images are deleted
    // from cm/themes and the vendor/css/legacy mirror; the war/ snapshot
    // mirror is deleted too (tracked legacy duplicate tree). The two legacy
    // ui-bg_flat_* images the npm theme dropped stay: the
    // PercDatetimePicker/PercMultiDropDown rules still reference them.
    const deleted = [
      RETIRED_URL,
      ...THEME_IMAGE_NAMES.map((name) => `themes/smoothness/images/${name}`),
    ];
    for (const rel of deleted) {
      expect(
        fs.existsSync(path.join(WEBAPP_CM, rel)),
        `deleted vendored file still present: ${rel}`,
      ).toBe(false);
    }
    const vendorRel = (rel) => rel.replace(/^themes\//, "vendor/css/legacy/themes/");
    for (const rel of deleted) {
      expect(
        fs.existsSync(path.join(WEBAPP_CM, vendorRel(rel))),
        `deleted vendor-mirror file still present: ${rel}`,
      ).toBe(false);
    }
    const warFile = (rel) => path.join(WEBUI_DIR, "war", rel);
    for (const rel of deleted) {
      expect(
        fs.existsSync(warFile(rel)),
        `deleted war-mirror file still present: ${rel}`,
      ).toBe(false);
    }
  });
});
