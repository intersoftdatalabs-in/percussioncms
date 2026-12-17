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
 * Unit tests for QA cell container resolution (#7665).
 * No live CMS, no Docker required (pure env -> name mapping).
 *
 * Run: npm run test:unit (from frontend/)
 *   or: node --test tests/unit/qa-cell-container.test.js
 */

"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const {
  QA_CMS_DEFAULT_CONTAINER,
  QA_CELL_SUFFIX_ENV,
  MAX_CELL_SUFFIX_LEN,
  sanitizeCellSuffix,
  resolveQaCmsContainer,
  isExplicitQaCmsContainer,
  portFromCmsUrl,
  qaCmsContainerForCmsUrl,
} = require("../helpers/resolve-cms-env");

describe("sanitizeCellSuffix", () => {
  it("maps empty input to the legacy default (no suffix)", () => {
    assert.equal(sanitizeCellSuffix(null), "");
    assert.equal(sanitizeCellSuffix(undefined), "");
    assert.equal(sanitizeCellSuffix(""), "");
    assert.equal(sanitizeCellSuffix("   "), "");
  });

  it("lowercases and keeps docker-safe characters", () => {
    assert.equal(sanitizeCellSuffix("cvTip"), "cvtip");
    assert.equal(sanitizeCellSuffix("lane-b"), "lane-b");
  });

  it("drops unsafe characters and edge dashes (mirrors perc_host_ports.py)", () => {
    assert.equal(sanitizeCellSuffix(" Qa B "), "qab");
    assert.equal(sanitizeCellSuffix("--cvtip--"), "cvtip");
  });

  it("truncates to the python-side max length", () => {
    const long = "a".repeat(MAX_CELL_SUFFIX_LEN + 10);
    assert.equal(sanitizeCellSuffix(long).length, MAX_CELL_SUFFIX_LEN);
  });

  it("strips a dash landing on the truncation boundary (python parity)", () => {
    // Python re-sanitizes after truncation in suffixed_cell_container_name,
    // so 'a'*23 + '-b' must not resolve a trailing-dash container (#7665).
    assert.equal(
      sanitizeCellSuffix(`${"a".repeat(23)}-b`),
      "a".repeat(23),
    );
    assert.equal(
      resolveQaCmsContainer({ [QA_CELL_SUFFIX_ENV]: `${"a".repeat(23)}-b` })
        .container,
      `${QA_CMS_DEFAULT_CONTAINER}-${"a".repeat(23)}`,
    );
  });
});

describe("resolveQaCmsContainer", () => {
  it("defaults to the legacy fixed cell when no shard env is set", () => {
    const r = resolveQaCmsContainer({});
    assert.equal(r.container, QA_CMS_DEFAULT_CONTAINER);
    assert.equal(r.container, "perc-matrix-cms-h2");
    assert.equal(r.source, "default");
    assert.equal(isExplicitQaCmsContainer(r), false);
  });

  it("derives the sharded cell from PERC_QA_CELL_SUFFIX", () => {
    const r = resolveQaCmsContainer({ [QA_CELL_SUFFIX_ENV]: "cvtip" });
    assert.equal(r.container, "perc-matrix-cms-h2-cvtip");
    assert.equal(r.source, QA_CELL_SUFFIX_ENV);
    assert.equal(isExplicitQaCmsContainer(r), true);
  });

  it("sanitizes the suffix before scoping the cell name", () => {
    const r = resolveQaCmsContainer({ [QA_CELL_SUFFIX_ENV]: " Qa B " });
    assert.equal(r.container, "perc-matrix-cms-h2-qab");
  });

  it("treats a blank suffix as unset (legacy default)", () => {
    const r = resolveQaCmsContainer({ [QA_CELL_SUFFIX_ENV]: "   " });
    assert.equal(r.container, QA_CMS_DEFAULT_CONTAINER);
    assert.equal(isExplicitQaCmsContainer(r), false);
  });

  it("prefers QA_CMS_CONTAINER over the cell suffix", () => {
    const r = resolveQaCmsContainer({
      QA_CMS_CONTAINER: "perc-matrix-cms-h2-manual",
      [QA_CELL_SUFFIX_ENV]: "cvtip",
    });
    assert.equal(r.container, "perc-matrix-cms-h2-manual");
    assert.equal(isExplicitQaCmsContainer(r), true);
  });

  it("honors QA_CONTAINER and PERC_QA_CMS_CONTAINER fallbacks", () => {
    assert.equal(
      resolveQaCmsContainer({ QA_CONTAINER: "  custom-a  " }).container,
      "custom-a",
    );
    assert.equal(
      resolveQaCmsContainer({ PERC_QA_CMS_CONTAINER: "custom-b" }).container,
      "custom-b",
    );
  });

  it("prefers QA_CMS_CONTAINER over QA_CONTAINER", () => {
    const r = resolveQaCmsContainer({
      QA_CMS_CONTAINER: "first",
      QA_CONTAINER: "second",
    });
    assert.equal(r.container, "first");
  });

  it("ignores blank container env values", () => {
    const r = resolveQaCmsContainer({
      QA_CMS_CONTAINER: "   ",
      [QA_CELL_SUFFIX_ENV]: "cvtip",
    });
    assert.equal(r.container, "perc-matrix-cms-h2-cvtip");
  });
});

describe("portFromCmsUrl", () => {
  it("returns the explicit URL port", () => {
    assert.equal(portFromCmsUrl("http://127.0.0.1:9993"), "9993");
    assert.equal(portFromCmsUrl("http://localhost:19993/"), "19993");
  });

  it("defaults to 80/443 when the port is omitted", () => {
    assert.equal(portFromCmsUrl("http://127.0.0.1"), "80");
    assert.equal(portFromCmsUrl("https://cms.example.test"), "443");
  });

  it("returns null for blank or unparseable URLs", () => {
    assert.equal(portFromCmsUrl(null), null);
    assert.equal(portFromCmsUrl("   "), null);
    assert.equal(portFromCmsUrl("not a url"), null);
  });
});

describe("qaCmsContainerForCmsUrl", () => {
  const PS_OUTPUT =
    [
      "perc-matrix-dts-h2-cv612\t0.0.0.0:19980->8080/tcp",
      "perc-matrix-cms-h2-cv612\t0.0.0.0:19993->9992/tcp, [::]:19993->9992/tcp",
      "unrelated-container\t0.0.0.0:19993->9992/tcp",
    ].join("\n");

  it("matches the suffixed QA cell publishing the CMS URL port (#8413)", () => {
    assert.equal(
      qaCmsContainerForCmsUrl(PS_OUTPUT, "http://127.0.0.1:19993"),
      "perc-matrix-cms-h2-cv612",
    );
  });

  it("ignores non-CMS and non-QA containers", () => {
    assert.equal(
      qaCmsContainerForCmsUrl(PS_OUTPUT, "http://127.0.0.1:19980"),
      null,
    );
  });

  it("returns null when no container publishes the URL port", () => {
    assert.equal(
      qaCmsContainerForCmsUrl(PS_OUTPUT, "http://127.0.0.1:29993"),
      null,
    );
    assert.equal(qaCmsContainerForCmsUrl("", "http://127.0.0.1:19993"), null);
  });

  it("prefers the legacy default cell when both publish the same port", () => {
    const ps = [
      "perc-matrix-cms-h2-cvtip\t0.0.0.0:19993->9992/tcp",
      "perc-matrix-cms-h2\t0.0.0.0:19993->9992/tcp",
    ].join("\n");
    assert.equal(
      qaCmsContainerForCmsUrl(ps, "http://127.0.0.1:19993"),
      "perc-matrix-cms-h2",
    );
  });
});
