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
 * US1 live-detail matrix (#7419 / parent #6238): binds every pinned built-in
 * content type to the LIVE server on the CMS-only cell — no route stubs.
 *
 * <p>The stubbed {@code content-create-matrix.spec.js} proves the New-item +
 * editor UI flow; the inventory spec proves the live catalog holds no
 * unaccounted type. This spec closes the remaining gap: for every pinned
 * type it reads the REAL {@code GET /Rhythmyx/services/contenttypes/{name}}
 * detail and asserts the fields the stubbed matrix drives
 * ({@code roundTripField} / {@code negativeField}) are present, use the
 * generic-editor control the matrix fills, and are marked required. A
 * server-side field rename or flipped required flag fails here by name
 * instead of passing silently behind stubs.</p>
 *
 * <p>Tags: {@code @content-create} {@code @content-create-live} plus one
 * {@code @content-create-&lt;type&gt;} tag per type (shared with the stubbed
 * matrix). {@code afterAll} assembles one results-matrix row per case,
 * validates every row against
 * {@code contracts/results-matrix.schema.json}, and writes the matrix to
 * {@code test-results/content-create-live-matrix.json}.</p>
 *
 * <p>Run (QA mode after {@code perc-devctl qa-up}):
 * {@code npm run test:surface -- --path tests/content-create-live-matrix.spec.js}
 * from {@code modules/perc-qa-automation/frontend}. Single type:
 * {@code npm run test:surface -- --path tests/content-create-live-matrix.spec.js --grep percPage}.</p>
 *
 * <p>Provisioning-aware skip contract (mirrors the stubbed matrix): the run
 * probes {@code GET <BASE_URL>/Rhythmyx/login} once per worker before any
 * detail read. An unprovisioned or unreachable cell skips every case by name
 * (provisioning tracked by parent #6238) instead of failing 54 reads; a
 * cell-less run still exits 0 with a schema-valid all-skip matrix. Failure
 * assertions name the received values (HTTP status, echoed type, field
 * problems) so a red case is self-diagnosing without re-running.</p>
 */

const fs = require("node:fs");
const path = require("node:path");
const { test, expect } = require("@playwright/test");
const { adminBasicAuthHeaders, BASE_URL, BASE_URL_SOURCE } = require("./helpers/auth");
const {
  BUILT_IN_TYPES,
  LIVE_MATRIX_SPEC,
  LIVE_RESULTS_FILE,
  LIVE_DETAIL_PATH,
  buildLiveResultRow,
  cmsLivenessUrl,
  detailFieldProblems,
  skipNoCmsCell,
  validateLiveResultRow,
} = require("./helpers/content-create-live-matrix");
const { tagForType } = require("./helpers/content-create-matrix");

const caseOutcomes = new Map();

// Cell liveness is probed once per worker and cached: the first case pays
// one cheap GET, the remaining 53 reuse the verdict. qa-health (not this
// probe) is the readiness gate for a warming cell — a probe that lands
// mid-startup skips that worker's cases by name instead of hanging them.
let cmsLiveness = null;

/**
 * Skips the calling case with the named provisioning reason when the
 * CMS-only cell cannot serve the matrix; otherwise returns silently.
 *
 * @param {import("@playwright/test").APIRequestContext} request
 */
async function ensureCmsCell(request) {
  if (!cmsLiveness) {
    cmsLiveness = (async () => {
      try {
        const probe = await request.get(cmsLivenessUrl(BASE_URL), {
          timeout: 15_000,
        });
        if (!probe.ok()) {
          return { ok: false, detail: `liveness answered HTTP ${probe.status()}` };
        }
        return { ok: true, detail: "" };
      } catch (error) {
        return {
          ok: false,
          detail: `probe unreachable (${String((error && error.message) || error).slice(0, 120)})`,
        };
      }
    })();
  }
  const result = await cmsLiveness;
  test.skip(!result.ok, skipNoCmsCell(BASE_URL, BASE_URL_SOURCE, result.detail));
}

test.describe("content creation live detail matrix", () => {
  test.beforeEach(async ({ request }) => {
    test.setTimeout(90_000);
    await ensureCmsCell(request);
  });

  test.afterAll(async () => {
    // One row per pinned type. A case that never ran (grep-filtered run) or
    // never recorded (its test failed) is reported as skipped; a red run is
    // still red because the failing test itself fails.
    const rows = BUILT_IN_TYPES.map((entry) =>
      buildLiveResultRow(entry, caseOutcomes.get(entry.name) || "skip", {
        spec: LIVE_MATRIX_SPEC,
      }),
    );
    const problems = [];
    for (const row of rows) {
      for (const error of validateLiveResultRow(row)) {
        problems.push(`${row.contentType}: ${error}`);
      }
    }
    if (problems.length > 0) {
      throw new Error(`live rows fail schema validation: ${problems.join(" | ")}`);
    }
    const dir = path.join(__dirname, "..", "test-results");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(
      path.join(dir, LIVE_RESULTS_FILE),
      `${JSON.stringify(rows, null, 2)}\n`,
      "utf8",
    );
  });

  BUILT_IN_TYPES.forEach((entry) => {
    test(
      `${entry.name}: live detail carries the matrix fields as required EditBox`,
      { tag: ["@content-create", "@content-create-live", tagForType(entry.name)] },
      async ({ request }) => {
        const res = await request.get(
          `${String(BASE_URL).replace(/\/+$/, "")}${LIVE_DETAIL_PATH}/${encodeURIComponent(entry.name)}`,
          { headers: adminBasicAuthHeaders() },
        );
        const text = await res.text().catch(() => "");
        expect(
          res.ok(),
          `${entry.name}: live detail must be HTTP 2xx (got ${res.status()}: ${text.slice(0, 200)})`,
        ).toBe(true);
        let body = {};
        try {
          body = JSON.parse(text || "{}");
        } catch {
          body = {};
        }
        const problems = detailFieldProblems(entry, body);
        expect(
          problems,
          `${entry.name}: live detail must support the matrix fields (${problems.join(" | ")})`,
        ).toEqual([]);
        caseOutcomes.set(entry.name, "pass");
      },
    );
  });
});
