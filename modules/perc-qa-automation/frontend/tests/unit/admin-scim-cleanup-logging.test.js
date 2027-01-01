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
 * Regression guard for the #9829 residual (Erlang patterns.hard_gate,
 * tests.empty-catch): the best-effort afterEach cleanup in
 * admin-scim-provisioning.spec.js must log a failed token-status wait
 * instead of swallowing it via an empty catch handler, and the remaining
 * cleanup steps must stay best-effort (a cleanup failure must never mask
 * the real test result). No live CMS required.
 *
 * Run: npm run test:unit  (from frontend/)
 *   or: node --test tests/unit/admin-scim-cleanup-logging.test.js
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const SPEC_PATH = path.join(
  __dirname,
  "..",
  "admin-scim-provisioning.spec.js",
);

function specSource() {
  return fs.readFileSync(SPEC_PATH, "utf8");
}

describe("admin-scim-provisioning afterEach cleanup logging (#9829)", () => {
  it("has no empty catch block swallowing failures", () => {
    assert.doesNotMatch(
      specSource(),
      /\.catch\(\s*\(\s*\)\s*=>\s*\{\s*\}\s*\)/,
    );
  });

  it("logs the token-status visibility wait failure before continuing cleanup", () => {
    const source = specSource();
    assert.match(source, /getByTestId\("scim-token-status"\)/);
    assert.match(
      source,
      /scim cleanup token-status wait failed: \$\{err\.message\}/,
    );
  });

  it("keeps the remaining afterEach cleanup steps best-effort", () => {
    const source = specSource();
    assert.match(source, /scim cleanup navigation failed:/);
    assert.match(source, /scim user cleanup failed:/);
    assert.match(source, /scim cleanup revoke failed:/);
    assert.match(source, /scim deactivated cleanup failed:/);
    assert.match(source, /scim cleanup disable failed:/);
  });
});
