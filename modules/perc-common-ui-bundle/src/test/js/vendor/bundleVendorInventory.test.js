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
 * Slice-5A vendored inventory for the delivery-tier widget bundle
 * (issue #7375, parent audit #5627; migrated by #7379).
 *
 * `build-scripts/bundle.mjs` concatenates one committed vendor source plus
 * npm-dist vendor files into `perc_common_ui.js` (shipped to published
 * pages). History: the bundle used to carry a committed timeago 1.6.3 copy
 * beside Tim Down's simpledateformat.js, bypassing the npm graph — the exact
 * class of asset the #5627 audit exists to find:
 *
 * | path | version | license | consumer | npm | disposition |
 * |------|---------|---------|----------|-----|-------------|
 * | src/main/js/vendor/jquery.timeago.js | 1.6.3 (Ryan McGeary) | MIT | published delivery-tier pages via perc_common_ui.js | timeago@1.6.7 ALREADY npm-tracked in WebUI frontend | MIGRATED #7379 (npm dep, vendored 1.6.3 deleted, parity test) |
 * | src/main/js/vendor/simpledateformat.js | 2007 (Tim Down) | Apache-2.0 | same | none (canonical file is timdown.co.uk-hosted) | RETAIN (#5665 precedent, same as the jslib twin) |
 *
 * The bundle.mjs "not on npm" comment above the vendor entries was STALE
 * for timeago (only simpledateformat earns it) and was corrected by #7379.
 * These pins fail loudly on banner, license, or concat-order drift.
 */

import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODULE_ROOT = resolve(__dirname, "../../../..");

function readHead(rel, bytes = 2048) {
  return readFileSync(join(MODULE_ROOT, rel), "utf8").slice(0, bytes);
}

describe("delivery-tier bundle vendored inventory (issue #7375, migrated #7379)", () => {
  it("serves timeago from the npm graph (1.6.7 line), not a vendored copy", () => {
    // The #7379 migration closed the npm gap: timeago is now a declared
    // dependency, and the committed 1.6.3 source is gone for good.
    const pkg = JSON.parse(
      readFileSync(join(MODULE_ROOT, "package.json"), "utf8"),
    );
    const declared = pkg.dependencies?.timeago ?? pkg.devDependencies?.timeago;
    expect(
      declared,
      "timeago must stay a declared package.json dependency (Dependabot-visible)",
    ).toMatch(/^[\^~]?1\.6\.7/);
    expect(
      existsSync(join(MODULE_ROOT, "src/main/js/vendor/jquery.timeago.js")),
      "vendored timeago 1.6.3 must stay deleted — the bundle reads the npm dist",
    ).toBe(false);
  });

  it("bundles the npm timeago dist with the same header lineage", () => {
    const head = readHead("node_modules/timeago/jquery.timeago.js");
    expect(head, "npm timeago dist lost its version banner").toMatch(
      /@version 1\.6\.7/,
    );
    expect(head, "npm timeago dist lost its MIT marker").toMatch(
      /MIT License/,
    );
    expect(head, "npm timeago dist lost its author line").toMatch(
      /Ryan McGeary/,
    );
  });

  it("retains the Tim Down simpledateformat under the #5665 precedent", () => {
    const rel = "src/main/js/vendor/simpledateformat.js";
    const head = readHead(rel);
    expect(head, `${rel} lost its Tim Down header`).toMatch(
      /Copyright 2007 Tim Down/,
    );
    expect(head, `${rel} lost its Apache grant`).toMatch(/Apache License/);
  });

  it("concatenates the retained vendor source before the npm dists in bundle.mjs production order", () => {
    const script = readFileSync(
      join(MODULE_ROOT, "build-scripts/bundle.mjs"),
      "utf8",
    );
    const simpleIdx = script.indexOf(
      '"src/main/js/vendor/simpledateformat.js"',
    );
    const timeagoIdx = script.indexOf(
      '"node_modules/timeago/jquery.timeago.js"',
    );
    expect(
      simpleIdx,
      "bundle.mjs lost the simpledateformat entry",
    ).toBeGreaterThanOrEqual(0);
    expect(
      timeagoIdx,
      "bundle.mjs lost the npm timeago entry",
    ).toBeGreaterThanOrEqual(0);
    expect(
      simpleIdx < timeagoIdx,
      "bundle.mjs vendor order flipped (simpledateformat must precede timeago)",
    ).toBe(true);
    expect(
      script,
      "bundle.mjs still references the deleted vendored timeago copy",
    ).not.toContain("src/main/js/vendor/jquery.timeago.js");
  });
});
