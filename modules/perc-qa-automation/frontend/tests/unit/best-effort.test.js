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

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { bestEffort, retryOnce } = require("../helpers/best-effort");

describe("best-effort helpers (#9046)", () => {
  it("bestEffort returns the action value without reporting on success", async () => {
    const reports = [];
    const result = await bestEffort("row click", async () => "clicked", {
      onFailure: (label, err) => reports.push([label, err]),
    });
    assert.deepEqual(result, { ok: true, value: "clicked", error: null });
    assert.deepEqual(reports, []);
  });

  it("bestEffort reports the caught failure instead of swallowing it", async () => {
    const reports = [];
    const boom = new Error("row detached mid-click");
    const result = await bestEffort(
      "row click",
      async () => {
        throw boom;
      },
      { onFailure: (label, err) => reports.push([label, err]) },
    );
    assert.equal(result.ok, false);
    assert.equal(result.error, boom);
    assert.equal(reports.length, 1);
    assert.equal(reports[0][0], "row click");
    assert.equal(reports[0][1], boom);
  });

  it("bestEffort default reporter logs the caught condition via console.warn", async () => {
    const originalWarn = console.warn;
    const warnings = [];
    console.warn = (...args) => warnings.push(args.join(" "));
    try {
      await bestEffort("networkidle settle", async () => {
        throw new Error("Timeout 30000ms exceeded");
      });
    } finally {
      console.warn = originalWarn;
    }
    assert.equal(warnings.length, 1);
    assert.match(warnings[0], /\[best-effort\] networkidle settle:/);
    assert.match(warnings[0], /Timeout 30000ms exceeded/);
  });

  it("retryOnce returns the first result without retrying on success", async () => {
    const reports = [];
    let calls = 0;
    const value = await retryOnce(
      "click row",
      async () => {
        calls += 1;
        return "ok-first";
      },
      { onFailure: (label, err) => reports.push([label, err]) },
    );
    assert.equal(value, "ok-first");
    assert.equal(calls, 1);
    assert.deepEqual(reports, []);
  });

  it("retryOnce reports attempt 1 and succeeds on the fallback retry", async () => {
    const reports = [];
    let calls = 0;
    const value = await retryOnce(
      "click row",
      async () => {
        calls += 1;
        if (calls === 1) {
          throw new Error("element detached");
        }
        return "ok-retry";
      },
      { onFailure: (label, err) => reports.push([label, err.message]) },
    );
    assert.equal(value, "ok-retry");
    assert.equal(calls, 2);
    assert.deepEqual(reports, [["click row (attempt 1)", "element detached"]]);
  });

  it("retryOnce surfaces both failures when the retry also fails", async () => {
    const reports = [];
    let calls = 0;
    await assert.rejects(
      () =>
        retryOnce(
          "click row",
          async () => {
            calls += 1;
            throw new Error(`failure ${calls}`);
          },
          { onFailure: (label, err) => reports.push([label, err.message]) },
        ),
      (err) => {
        assert.match(err.message, /click row failed twice/);
        assert.match(err.message, /attempt 1: failure 1/);
        assert.match(err.message, /retry: failure 2/);
        return true;
      },
    );
    assert.equal(calls, 2);
    assert.deepEqual(reports, [["click row (attempt 1)", "failure 1"]]);
  });
});
