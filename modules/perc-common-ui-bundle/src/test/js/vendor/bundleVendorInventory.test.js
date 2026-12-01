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
 * | src/main/js/vendor/simpledateformat.js | 2007 (Tim Down) | Apache-2.0 | same | none (canonical file is timdown.co.uk-hosted) | DEDUPED #7502 (vendored copy deleted; bundle.mjs concats the single pinned WebUI jslib copy) |
 *
 * Slice 3 dedupe (issue #7502, parent audit #5627): the four byte-identical
 * twins collapsed to one provenance-bannered copy at
 * `WebUI/src/main/webapp/cm/jslib/profiles/3x/libraries/momentjs/plugins/
 * moment-jdateformatparser/simpledateformat.js` (the stable CMS URL the
 * minify common-ui-bundle.json entry already pointed at). This module no
 * longer carries its own copy: `build-scripts/bundle.mjs` reads the
 * survivor via a repo-relative path (mirroring WebUI's
 * build-legacy-bundles.cjs reading this module's sources), so the CMS and
 * delivery-tier `perc_common_ui.js` bundles still ship identical content.
 * The WebUI/war stale-mirror twin is owned by the mirror-consolidation
 * filing, not this one. These pins fail loudly on banner, concat-order,
 * or resurrection drift (the bundle.mjs "not on npm" comment above the
 * vendor entries was STALE for timeago — only simpledateformat earns it —
 * and was corrected by #7379).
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

  it("deduped the Tim Down simpledateformat to the single pinned WebUI copy (#7502)", () => {
    // Slice-3 dedupe: this module's vendored copy is deleted; the bundle
    // concats the provenance-bannered survivor in the WebUI tree.
    const deleted = "src/main/js/vendor/simpledateformat.js";
    expect(
      existsSync(join(MODULE_ROOT, deleted)),
      `${deleted} must stay deleted — the bundle reads the pinned WebUI copy`,
    ).toBe(false);
    const survivor = resolve(
      MODULE_ROOT,
      "../../WebUI/src/main/webapp/cm/jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js",
    );
    expect(existsSync(survivor), "pinned WebUI copy missing").toBe(true);
    const head = readFileSync(survivor, "utf8").slice(0, 8192);
    expect(head, "pinned copy lost its Tim Down header").toMatch(
      /Copyright 2007 Tim Down/,
    );
    expect(head, "pinned copy lost its Apache grant").toMatch(/Apache License/);
    for (const [label, re] of [
      ["lineage marker", /timdown\.co\.uk\/code\/simpledateformat/],
      ["retain issue", /#7502/],
      ["stay-pinned guard", /stay-pinned/i],
      ["SPDX license", /SPDX:\s*Apache-2\.0/],
    ]) {
      expect(head, `pinned copy lost its ${label}`).toMatch(re);
    }
  });

  it("concatenates the pinned WebUI copy before the npm dists in bundle.mjs production order", () => {
    const script = readFileSync(
      join(MODULE_ROOT, "build-scripts/bundle.mjs"),
      "utf8",
    );
    const simpleIdx = script.indexOf(
      '"../../WebUI/src/main/webapp/cm/jslib/profiles/3x/libraries/momentjs/plugins/moment-jdateformatparser/simpledateformat.js"',
    );
    const timeagoIdx = script.indexOf(
      '"node_modules/timeago/jquery.timeago.js"',
    );
    expect(
      simpleIdx,
      "bundle.mjs lost the pinned simpledateformat entry",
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
      "bundle.mjs still references the deleted vendored copy",
    ).not.toContain("src/main/js/vendor/simpledateformat.js");
  });
});
