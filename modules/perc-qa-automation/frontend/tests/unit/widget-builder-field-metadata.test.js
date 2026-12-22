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
 * Unit pins for the Widget Builder field-metadata Playwright spec (#8791).
 * No live CMS required: {@code npm run test:unit}.
 *
 * Fresh-cell contract under pin: GET /deployed is the real on-disk package
 * check (a never-deployed definition answers false), so the spec must
 * supply widget HTML, assert "Not deployed", Deploy via the row action,
 * and only then assert "Deployed". It must not assume a stub answers true
 * for a definition saved without HTML (that definition can never deploy).
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const path = require("path");

const specPath = path.join(
  __dirname,
  "..",
  "widget-builder-field-metadata.spec.js",
);

function readSpec() {
  return fs.readFileSync(specPath, "utf8");
}

describe("widget-builder-field-metadata spec (#8791)", () => {
  it("supplies widget HTML before Save so the definition is deployable", () => {
    const src = readSpec();
    const htmlFill = src.indexOf('page.locator("#wb-html").fill(');
    const saveClick = src.indexOf(
      'getByRole("button", { name: "Save", exact: true })',
    );
    assert.ok(htmlFill >= 0, "spec fills #wb-html");
    assert.ok(saveClick >= 0, "spec clicks Save");
    assert.ok(htmlFill < saveClick, "HTML is filled before Save");
  });

  it("asserts Not deployed before Deploy and Deployed after it", () => {
    const src = readSpec();
    const notDeployed = src.indexOf('"wb-not-deployed-badge"');
    const deployClick = src.indexOf(
      'getByRole("button", { name: "Deploy", exact: true })',
    );
    const deployed = src.indexOf('"wb-deployed-badge"');
    assert.ok(notDeployed >= 0, "spec asserts the not-deployed badge");
    assert.match(src, /toHaveText\(\s*"Not deployed"/);
    assert.ok(deployClick > notDeployed, "Deploy is clicked after the fresh-row assert");
    assert.ok(deployed > deployClick, "Deployed badge is asserted after Deploy");
    assert.match(src, /toHaveText\("Deployed"/);
    // C5 live-proof screenshot is captured at the passing assertion point.
    const shot = src.indexOf("live-proof-8791-widgetbuilder-deployed.png");
    assert.ok(shot > deployed, "live-proof screenshot follows the Deployed assert");
  });

  it("does not assume a /deployed stub answers true", () => {
    const src = readSpec();
    assert.doesNotMatch(src, /stub answers true/);
  });
});
