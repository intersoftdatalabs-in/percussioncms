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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Unit tests for the coverage-matrix index (#6238 aggregate, SC-004). No
 * live CMS and no QA cell required:
 * {@code node --test tests/unit/coverage-matrix-index.test.js} (wired into
 * {@code npm run test:unit}).
 */

"use strict";

const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const { describe, it } = require("node:test");

const {
  MATRIX_SUITE,
  MATRIX_SPEC,
  DOC_PAGE,
  DOC_ID,
  REMAINING_SUITE,
  REMAINING_SPEC,
  SERVICE_MATRICES,
  matrixInventories,
  remainingInventory,
  uncoveredRemainingWidgets,
  findDuplicates,
  uncoveredDynamicWidgets,
  serviceCoverage,
  unaccountedServices,
  repoRootFromHelper,
  docPagePath,
  indexSummary,
} = require("../helpers/coverage-matrix-index");
const createMatrix = require("../helpers/content-create-matrix");
const widgetMatrix = require("../helpers/published-widget-matrix");
const dtsMatrix = require("../helpers/dts-interaction-matrix");
const remainingMatrix = require("../helpers/dts-remaining-interactions");

const FRONTEND_DIR = path.join(__dirname, "..");
const HELPERS_DIR = path.join(FRONTEND_DIR, "helpers");

describe("coverage-matrix-index helper", () => {
  it("pins the three epic matrices in order with non-empty counts", () => {
    const inventories = matrixInventories();
    assert.deepStrictEqual(
      inventories.map((entry) => entry.suite),
      [
        "content-create-matrix",
        "published-widget-matrix",
        "dts-interaction-matrix",
      ],
    );
    for (const entry of inventories) {
      assert.ok(entry.count > 0, `${entry.suite}: expected a non-empty inventory`);
      assert.ok(
        entry.spec.startsWith("tests/") && entry.spec.endsWith(".spec.js"),
        `${entry.suite}: expected a module-relative spec path`,
      );
    }
  });

  it("reports duplicates across a combined inventory", () => {
    assert.deepStrictEqual(findDuplicates(["a", "b", "a", "c", "b"]), ["a", "b"]);
    assert.deepStrictEqual(findDuplicates([]), []);
  });

  it("has no dynamic widget without an interaction service", () => {
    assert.deepStrictEqual(uncoveredDynamicWidgets(), []);
  });

  it("covers every DTS service with a proving artifact", () => {
    assert.deepStrictEqual(unaccountedServices(), []);
    const rows = serviceCoverage();
    assert.strictEqual(rows.length, 6);
    for (const row of rows) {
      assert.strictEqual(row.covered, true, `${row.service}: expected coverage`);
    }
    const byService = new Map(rows.map((row) => [row.service, row]));
    assert.strictEqual(byService.get("membership").surface, false);
    assert.ok(
      byService.get("membership").widgets.length > 0,
      "membership: expected widget evidence",
    );
    assert.ok(
      byService.get("forms").note.includes("deep matrix"),
      "forms: expected the deep-matrix evidence note",
    );
    assert.ok(
      !/#\d+/.test(byService.get("forms").note),
      "forms: evidence note is a plain evidence description",
    );
    for (const [service, spec] of Object.entries(SERVICE_MATRICES)) {
      assert.ok(byService.has(service), `registry names unknown service ${service}`);
      assert.ok(
        spec.startsWith("tests/") && spec.endsWith(".spec.js"),
        `expected a module-relative spec path for ${service}`,
      );
    }
  });

  it("pins every deep-matrix registry path to a spec file on disk", () => {
    // SC-004 drift guard (#7415): renaming or moving a deep spec must fail
    // the unit suite by name. Paths resolve with path.resolve (never string
    // concatenation) and the helper itself never imports the specs.
    // Registry paths are frontend-relative ("tests/..."), so resolve from
    // the frontend dir (two levels above this tests/unit file — the local
    // FRONTEND_DIR constant points at tests/, not frontend/).
    const frontendDir = path.resolve(__dirname, "..", "..");
    const entries = Object.entries(SERVICE_MATRICES);
    assert.strictEqual(entries.length, 6, "expected one registry path per DTS service");
    for (const [service, spec] of entries) {
      assert.ok(
        spec.endsWith(".spec.js"),
        `${service}: expected a spec path, got ${spec}`,
      );
      const absolute = path.resolve(frontendDir, spec);
      assert.ok(
        fs.existsSync(absolute),
        `${service}: registry path ${spec} does not exist on disk`,
      );
      assert.ok(
        fs.statSync(absolute).isFile(),
        `${service}: registry path ${spec} is not a file`,
      );
    }
  });

  it("matches every shipped type and widget to a matrix-registry entry (#7556)", () => {
    // SC-004 zero-unexplained-gaps, cell-free half of the contract: every
    // registry entry must resolve to something the repo actually ships, and
    // every intentional gap is named in the skips ledger below. Generalizes
    // the #7415 registry-path existence pin to the type/widget registries.
    // The reverse direction for content types (shipped catalog -> registry)
    // stays the live inventory spec's job — it needs the CMS catalog; the
    // widget side already closes both directions in
    // published-widget-matrix.test.js.
    const repoRoot = repoRootFromHelper(HELPERS_DIR);
    const frontendDir = path.resolve(__dirname, "..", "..");
    const packagesDir = path.join(
      repoRoot,
      "modules",
      "perc-packages",
      "src",
      "main",
      "resources",
      "Packages",
    );

    // Every pinned perc* content type has a shipped itemDef on disk; rff*
    // pins are legacy FastForward types with no itemDef, bound instead by
    // the live catalog legs (inventory + live-detail specs).
    const itemDefs = new Set();
    for (const pkg of fs.readdirSync(packagesDir, { withFileTypes: true })) {
      if (!pkg.isDirectory()) {
        continue;
      }
      for (const file of fs.readdirSync(path.join(packagesDir, pkg.name))) {
        const match = /^(.*)\.itemDef\.contentType$/.exec(file);
        if (match) {
          itemDefs.add(match[1]);
        }
      }
    }
    assert.ok(itemDefs.size > 0, "shipped itemDef scan finds content types");
    const pinnedTypeNames = new Set(
      createMatrix.BUILT_IN_TYPES.map((entry) => entry.name),
    );
    for (const entry of createMatrix.BUILT_IN_TYPES) {
      if (/^perc/.test(entry.name)) {
        assert.ok(
          itemDefs.has(entry.name),
          `${entry.name}: pinned type has no shipped *.itemDef.contentType`,
        );
      } else {
        assert.match(
          entry.name,
          /^rff/,
          `${entry.name}: non-perc pins are legacy rff types only`,
        );
      }
    }

    // Reverse direction (cell-free half of "none unaccounted", #7650): every
    // shipped content-type itemDef is either pinned with creation cases or
    // carries a named SYSTEM_EXCLUSIONS reason (uninstalled/hidden package
    // types such as percRedirect/percSimpleAutoList included). The live
    // inventory spec proves the same closure against the live catalog; this
    // pin proves it against the shipped registry without a cell.
    {
      const accounted = new Set([
        ...createMatrix.BUILT_IN_TYPES.map((entry) => entry.name),
        ...createMatrix.SYSTEM_EXCLUSIONS.map((entry) => entry.name),
      ]);
      const unaccounted = [...itemDefs]
        .filter((name) => !accounted.has(name))
        .sort();
      assert.deepEqual(
        unaccounted,
        [],
        `shipped types with no matrix case and no exclusion reason: ${unaccounted.join(", ")}`,
      );
    }

    // Every DTS service has a deep-matrix registry entry (service -> registry).
    for (const entry of dtsMatrix.DTS_SERVICES) {
      assert.ok(
        Object.prototype.hasOwnProperty.call(SERVICE_MATRICES, entry.name),
        `${entry.name}: DTS service has no SERVICE_MATRICES registry entry`,
      );
    }

    // Every proving widget named by a DTS service resolves to the widget
    // registry (service evidence -> widget entry).
    const pinnedWidgetNames = new Set(
      widgetMatrix.WIDGETS.map((entry) => entry.name),
    );
    for (const entry of dtsMatrix.DTS_SERVICES) {
      if (entry.widget === null) {
        continue;
      }
      assert.ok(
        pinnedWidgetNames.has(entry.widget),
        `${entry.name}: proving widget ${entry.widget} has no published-widget-matrix entry`,
      );
    }

    // Every dynamic widget resolves through the registry to an on-disk deep
    // spec (widget -> registry -> disk).
    for (const entry of widgetMatrix.WIDGETS) {
      if (entry.dts === null) {
        continue;
      }
      const spec = SERVICE_MATRICES[entry.dts];
      assert.ok(
        typeof spec === "string" && spec.endsWith(".spec.js"),
        `${entry.name}: dynamic widget service ${entry.dts} has no registry spec path`,
      );
      const absolute = path.resolve(frontendDir, spec);
      assert.ok(
        fs.existsSync(absolute) && fs.statSync(absolute).isFile(),
        `${entry.name}: registry spec ${spec} does not exist on disk`,
      );
    }

    // Intentional skips, named in one place: the only gaps the family allows.
    // A new gap (or a stale skip) fails here by name instead of drifting
    // silently behind the matrices.
    const skips = [
      ...createMatrix.SYSTEM_EXCLUSIONS.map((entry) => ({
        registry: "content-create-matrix",
        name: entry.name,
        reason: entry.reason,
      })),
      ...widgetMatrix.WIDGET_EXCLUSIONS.map((entry) => ({
        registry: "published-widget-matrix",
        name: entry.name,
        reason: entry.reason,
      })),
      {
        registry: "dts-interaction-matrix",
        name: "metadata/dedicated-widget",
        reason:
          "metadata has no dedicated dynamic widget; evidence is the " +
          "metadata published-surface row plus the metadata-index deep matrix",
      },
    ];
    assert.strictEqual(
      skips.length,
      9,
      `expected 5 type + 3 widget + 1 service skips, got ${skips.length}`,
    );
    assert.ok(
      !widgetMatrix.WIDGETS.some((entry) => entry.dts === "metadata"),
      "metadata skip is stale: a metadata widget is now pinned",
    );
    for (const skip of skips) {
      assert.ok(skip.reason.length > 0, `${skip.name}: skip needs a reason`);
      if (skip.registry === "content-create-matrix") {
        assert.ok(
          !pinnedTypeNames.has(skip.name),
          `${skip.name}: skipped and pinned at once`,
        );
      } else if (skip.registry === "published-widget-matrix") {
        assert.ok(
          !pinnedWidgetNames.has(skip.name),
          `${skip.name}: skipped and pinned at once`,
        );
      }
    }
    // No stale skips: every exclusion the helpers declare is in the ledger.
    for (const entry of createMatrix.SYSTEM_EXCLUSIONS) {
      assert.ok(
        skips.some(
          (skip) =>
            skip.registry === "content-create-matrix" &&
            skip.name === entry.name,
        ),
        `${entry.name}: exclusion missing from the skips ledger`,
      );
    }
    for (const entry of widgetMatrix.WIDGET_EXCLUSIONS) {
      assert.ok(
        skips.some(
          (skip) =>
            skip.registry === "published-widget-matrix" &&
            skip.name === entry.name,
        ),
        `${entry.name}: exclusion missing from the skips ledger`,
      );
    }
  });

  it("closes the shipped widget-kind inventory at tip (#7828)", () => {
    // Drift-next extension (#7828, parent #6238): the #7556 guard proves
    // registry -> shipped for the three epic matrices; this block closes
    // the widget-kind taxonomy itself plus the shipped gadget-catalog
    // boundary, so any widget kind observed after the guard shipped either
    // joins the matrix registry or carries a named out-of-scope reason.
    // Tip scan at authoring time (2026-12-07): 47 shipped template dirs =
    // 44 pinned + 3 excluded (closure lives in
    // published-widget-matrix.test.js); kinds static 31 / dynamic 8 /
    // head 5; 21 shipped gadget kinds, all dashboard-surface (see below).
    const repoRoot = repoRootFromHelper(HELPERS_DIR);
    const pinnedNames = new Set(
      widgetMatrix.WIDGETS.map((entry) => entry.name),
    );

    // Closed kind taxonomy: the only widget kinds the static matrix knows
    // are static (visible body output), dynamic (DTS-backed shell), and
    // head (published output lives in <head>). A widget pinned under any
    // other kind fails here by name instead of drifting silently.
    const kinds = new Set(widgetMatrix.WIDGETS.map((entry) => entry.kind));
    assert.deepStrictEqual(
      [...kinds].sort(),
      ["dynamic", "head", "static"],
      `widget kind with no matrix disposition: ${[...kinds].sort().join(", ")}`,
    );
    const perKind = new Map();
    for (const entry of widgetMatrix.WIDGETS) {
      perKind.set(entry.kind, (perKind.get(entry.kind) || 0) + 1);
    }
    assert.deepStrictEqual(
      Object.fromEntries([...perKind.entries()].sort()),
      { dynamic: 8, head: 5, static: 31 },
      "widget-kind membership moved without a ledger update",
    );
    // Kind rules ride the taxonomy: dynamic widgets name a DTS service the
    // deep-matrix family proves (DYNAMIC_SERVICES parity with the #7556
    // dynamic -> on-disk-spec chain above); other kinds link no service.
    for (const entry of widgetMatrix.WIDGETS) {
      if (entry.kind === "dynamic") {
        assert.ok(
          widgetMatrix.DYNAMIC_SERVICES.includes(entry.dts),
          `${entry.name}: dynamic kind names no proven DTS service`,
        );
      } else {
        assert.strictEqual(
          entry.dts,
          null,
          `${entry.name}: non-dynamic kind links a DTS service`,
        );
      }
    }

    // Shipped gadget-catalog boundary: dashboard gadgets ship in the
    // product gadget catalog but never render on a published site, so they
    // are out of the static-render matrix by named reason (not by silence).
    // Owned in-scope by #2626 (golden parity per kind in
    // PSGadgetRegistryCompilerTest). A 22nd shipped gadget kind fails here
    // by name until it is dispositioned.
    const catalogPath = path.join(
      repoRoot,
      "modules",
      "perc-packages",
      "src",
      "main",
      "resources",
      "catalogs",
      "gadgets",
      "gadget-catalog.json",
    );
    assert.ok(
      fs.existsSync(catalogPath) && fs.statSync(catalogPath).isFile(),
      `shipped gadget catalog missing: ${catalogPath}`,
    );
    const catalog = JSON.parse(fs.readFileSync(catalogPath, "utf8"));
    assert.ok(
      Array.isArray(catalog.gadgets),
      "shipped gadget catalog has no gadgets array",
    );
    const shippedGadgetKinds = catalog.gadgets.map((gadget) => {
      assert.ok(
        gadget && typeof gadget.id === "string" && gadget.id.length > 0,
        "shipped gadget catalog entry has no string id",
      );
      return gadget.id;
    });
    assert.ok(
      shippedGadgetKinds.length > 0,
      "shipped gadget catalog names no kinds",
    );
    const GADGET_OUT_OF_SCOPE_REASON =
      "dashboard gadget (CMS dashboard surface, never published output); " +
      "owned by #2626 golden parity, out of the static-render matrix scope";
    assert.ok(
      GADGET_OUT_OF_SCOPE_REASON.length > 0,
      "gadget boundary needs a reason",
    );
    const gadgetLedger = Object.freeze([
      "PercAssetStatusGadget",
      "PercBlogsGadget",
      "PercFormTrackerGadget",
      "PercGlobalVariablesGadget",
      "PercProcessorMonitorGadget",
      "PercSiteFrameworkGadget",
      "PercWidgetConfigGadget",
      "cm1_welcome_gadget",
      "perc_activity_gadget",
      "perc_bulk_file_upload_gadget",
      "perc_comments_gadget",
      "perc_cookie_consent_gadget",
      "perc_effectiveness_gadget",
      "perc_google_setup_gadget",
      "perc_iframe_gadget",
      "perc_membership_gadget",
      "perc_reports_gadget",
      "perc_seo_gadget",
      "perc_site_improve_gadget",
      "perc_traffic_gadget",
      "perc_workflow_status_gadget",
    ]);
    assert.strictEqual(
      gadgetLedger.length,
      21,
      `expected 21 out-of-scope gadget kinds, got ${gadgetLedger.length}`,
    );
    assert.deepStrictEqual(
      [...shippedGadgetKinds].sort(),
      [...gadgetLedger].sort(),
      "shipped gadget catalog drifted past the boundary ledger",
    );
    // No stale rows and no surface overlap: every ledger row is still
    // shipped, and no gadget kind is also a pinned published widget.
    for (const name of gadgetLedger) {
      assert.ok(
        shippedGadgetKinds.includes(name),
        `${name}: ledger row is stale, no longer shipped`,
      );
      assert.ok(
        !pinnedNames.has(name),
        `${name}: gadget kind is also a pinned widget, boundary is wrong`,
      );
    }
  });

  it("resolves the operator docs page under the repo root", () => {
    const repoRoot = repoRootFromHelper(HELPERS_DIR);
    assert.ok(
      fs.existsSync(path.join(repoRoot, "product-docs", "_config.yaml")),
      `expected the product-docs tree under ${repoRoot}`,
    );
    assert.strictEqual(
      docPagePath(repoRoot),
      path.join(repoRoot, DOC_PAGE),
    );
  });

  it("summarizes the family for full-run evidence", () => {
    const summary = indexSummary();
    assert.strictEqual(summary.suite, MATRIX_SUITE);
    assert.strictEqual(summary.spec, MATRIX_SPEC);
    assert.strictEqual(summary.matrices.length, 3);
    assert.strictEqual(summary.services.length, 6);
    assert.deepStrictEqual(summary.remaining, {
      suite: REMAINING_SUITE,
      spec: REMAINING_SPEC,
      count: remainingMatrix.REMAINING_OPERATIONS.length,
    });
    assert.match(summary.updated, /^\d{4}-\d{2}-\d{2}$/);
  });

  it("pins the remaining-operations ledger under the index (#7738)", () => {
    // Ledger consolidation (#7738): the #7737 remaining-operations matrix
    // keeps its own closed inventory, and the index cites it — same
    // docs-and-code parity as the three epic matrices.
    assert.strictEqual(REMAINING_SUITE, "dts-remaining-interactions");
    assert.strictEqual(REMAINING_SPEC, "tests/dts-remaining-interactions.spec.js");
    const ledger = remainingInventory();
    assert.strictEqual(ledger.suite, REMAINING_SUITE);
    assert.strictEqual(ledger.spec, REMAINING_SPEC);
    assert.strictEqual(ledger.count, 7);
    assert.strictEqual(
      ledger.count,
      remainingMatrix.REMAINING_OPERATIONS.length,
      "index ledger count must track the remaining inventory",
    );
    assert.deepStrictEqual(uncoveredRemainingWidgets(), []);
    // Registry spec resolves on disk (frontend-relative, same convention
    // as the SERVICE_MATRICES drift guard above).
    const frontendDir = path.resolve(__dirname, "..", "..");
    const absolute = path.resolve(frontendDir, REMAINING_SPEC);
    assert.ok(
      fs.existsSync(absolute) && fs.statSync(absolute).isFile(),
      `remaining registry spec ${REMAINING_SPEC} does not exist on disk`,
    );
    // Every remaining operation's proving widget is a pinned
    // published-widget-matrix entry — the ledger cannot cite a widget the
    // static matrix does not prove.
    const pinnedWidgetNames = new Set(
      widgetMatrix.WIDGETS.map((entry) => entry.name),
    );
    for (const entry of remainingMatrix.REMAINING_OPERATIONS) {
      assert.ok(
        pinnedWidgetNames.has(entry.widget),
        `${entry.name}: proving widget ${entry.widget} has no published-widget-matrix entry`,
      );
    }
  });

  it("pins the operator docs page and id contract", () => {
    assert.strictEqual(DOC_PAGE, "product-docs/8.2/admin/qa-coverage-matrices.md");
    assert.strictEqual(DOC_ID, "admin-qa-coverage-matrices");
  });
});
