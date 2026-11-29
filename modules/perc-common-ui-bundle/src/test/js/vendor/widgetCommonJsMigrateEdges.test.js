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
 * Published resource-graph guard for the timeago npm migration
 * (issue #7379, parent audit #5627; Codex P1 on the first cut of this PR).
 *
 * The npm timeago 1.6.7 dist calls the jQuery-4-removed
 * `$.isFunction`/`$.trim` APIs (the deleted vendored 1.6.3 never did —
 * see the negative control in timeagoNpmParity.test.js), so every
 * published page that loads the full `perc_common_ui.js` bundle must load
 * the installer-shipped jquery-migrate first. The bundle is declared
 * per-widget (not as a shared percSystem resource), so this test walks all
 * widget `sys__UserDependency` resource descriptors and fails loudly when
 * any `common_js` → `perc_common_ui.js` entry lacks the
 * `percSystem.jquery-migrate` edge — the same pattern #7177 established
 * for jquery-cookie in percSystem.xml.
 */

import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, it, expect } from "vitest";

const __dirname = dirname(fileURLToPath(import.meta.url));
const MODULE_ROOT = resolve(__dirname, "../../../..");
const PACKAGES_ROOT = resolve(
  MODULE_ROOT,
  "..",
  "..",
  "modules",
  "perc-packages",
  "src",
  "main",
  "resources",
  "Packages",
);

function collectResourceXmls(dir, out = []) {
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) {
      collectResourceXmls(full, out);
    } else if (
      full.endsWith(".xml") &&
      full.includes("sys__UserDependency")
    ) {
      out.push(full);
    }
  }
  return out;
}

function commonJsBlocksWithoutMigrate(xml) {
  const src = readFileSync(xml, "utf8");
  const missing = [];
  for (const block of src.match(/<file\b[^>]*>.*?<\/file>/gs) ?? []) {
    if (
      block.includes("/web_resources/cm/common/js/perc_common_ui.js") &&
      !block.includes('refid="percSystem.jquery-migrate"')
    ) {
      const id = block.match(/id="([^"]*)"/)?.[1] ?? "<no id>";
      missing.push(id);
    }
  }
  return missing;
}

describe("published common_js entries load jquery-migrate (issue #7379)", () => {
  it("wires the migrate edge on every perc_common_ui.js consumer", () => {
    const xmls = collectResourceXmls(PACKAGES_ROOT);
    expect(
      xmls.length,
      "no widget resource descriptors found — scan root moved?",
    ).toBeGreaterThan(0);
    const offenders = [];
    for (const xml of xmls) {
      for (const id of commonJsBlocksWithoutMigrate(xml)) {
        offenders.push(
          `${xml.replace(`${PACKAGES_ROOT}/`, "")} <file id="${id}">`,
        );
      }
    }
    expect(
      offenders,
      "common_js entries loading perc_common_ui.js without the jquery-migrate edge (timeago 1.6.7 throws on jQuery 4 without it)",
    ).toEqual([]);
  });

  it("sees a consumer population (guard against silent scan drift)", () => {
    // The audit counted 25 widget descriptors; pin a floor so a
    // repackaging that moves the XMLs fails this guard instead of
    // silently passing with zero consumers checked.
    let consumers = 0;
    for (const xml of collectResourceXmls(PACKAGES_ROOT)) {
      const src = readFileSync(xml, "utf8");
      if (src.includes("/web_resources/cm/common/js/perc_common_ui.js")) {
        consumers += 1;
      }
    }
    expect(consumers).toBeGreaterThanOrEqual(25);
  });
});
