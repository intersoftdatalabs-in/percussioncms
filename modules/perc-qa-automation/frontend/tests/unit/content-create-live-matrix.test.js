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
 * Unit tests for the US1 live-detail matrix helpers (#7419 / parent #6238):
 * live detail normalization, per-type field cross-checks, and row
 * build/validate. No live CMS required: {@code npm run test:unit}.
 */

"use strict";

const assert = require("node:assert");
const path = require("node:path");
const { describe, it } = require("node:test");

const {
  LIVE_MATRIX_SUITE,
  LIVE_MATRIX_SPEC,
  LIVE_RESULTS_FILE,
  LIVE_CASE,
  LIVE_CASE_NAMES,
  RESULT_STATUSES,
  LIVE_CELL,
  LIVE_DETAIL_PATH,
  LIVE_EDIT_BOX_CONTROL,
  BUILT_IN_TYPES,
  normalizeDetailField,
  detailFieldsOf,
  detailNameOf,
  detailFieldProblems,
  buildLiveResultRow,
  validateLiveResultRow,
  liveSchemaPathFor,
} = require("../helpers/content-create-live-matrix");

const MODULE_DIR = path.join(__dirname, "..", "..", "..");

function goodRow() {
  return buildLiveResultRow(
    BUILT_IN_TYPES[0],
    "pass",
    { spec: LIVE_MATRIX_SPEC, updated: "2026-11-30" },
  );
}

function liveDetailBody(entry, overrides = {}) {
  return {
    ContentTypeDetail: {
      name: entry.name,
      fields: [
        { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
        { name: entry.roundTripField, label: "Round trip", control: "sys_EditBox", required: true },
        { name: entry.negativeField, label: "Negative", control: "sys_EditBox", required: true },
        ...(overrides.extraFields || []),
      ],
      ...(overrides.detail || {}),
    },
  };
}

describe("content-create-live-matrix helpers (#7419)", () => {
  it("pins suite/spec/file/case/cell constants", () => {
    assert.equal(LIVE_MATRIX_SUITE, "content-create-live-matrix");
    assert.equal(LIVE_MATRIX_SPEC, "tests/content-create-live-matrix.spec.js");
    assert.equal(LIVE_RESULTS_FILE, "content-create-live-matrix.json");
    assert.deepEqual([...LIVE_CASE_NAMES], [LIVE_CASE]);
    assert.equal(LIVE_CASE, "liveDetail");
    assert.deepEqual([...RESULT_STATUSES], ["pass", "fail", "skip"]);
    assert.equal(LIVE_CELL, "cms-only");
    assert.equal(LIVE_DETAIL_PATH, "/Rhythmyx/services/contenttypes");
    assert.equal(LIVE_EDIT_BOX_CONTROL, "sys_EditBox");
  });

  it("reuses the closed 54-type inventory without re-pinning it", () => {
    assert.equal(BUILT_IN_TYPES.length, 54);
    const names = BUILT_IN_TYPES.map((entry) => entry.name);
    assert.equal(new Set(names).size, names.length);
  });

  it("normalizes detail fields across casings and missing flags", () => {
    assert.deepEqual(normalizeDetailField({ name: "a", control: "sys_EditBox", required: true }), {
      name: "a",
      control: "sys_EditBox",
      required: true,
    });
    assert.deepEqual(normalizeDetailField({ Name: "b", Control: "x", Required: false }), {
      name: "b",
      control: "x",
      required: false,
    });
    assert.deepEqual(normalizeDetailField({ name: "c" }), {
      name: "c",
      control: "",
      required: false,
    });
    assert.deepEqual(normalizeDetailField(null), { name: "", control: "", required: false });
  });

  it("reads fields and the name echo from both wrapper casings", () => {
    const entry = BUILT_IN_TYPES[0];
    const body = liveDetailBody(entry);
    assert.equal(detailNameOf(body), entry.name);
    const names = detailFieldsOf(body).map((field) => field.name);
    assert.ok(names.includes(entry.roundTripField), "round-trip field listed");
    assert.ok(names.includes(entry.negativeField), "negative field listed");
    assert.equal(detailNameOf({ contentTypeDetail: { name: "x", fields: [] } }), "x");
    assert.deepEqual(detailFieldsOf({}), []);
    assert.deepEqual(detailFieldsOf(null), []);
  });

  it("reports no problems when the live detail matches the pins", () => {
    for (const entry of BUILT_IN_TYPES) {
      assert.deepEqual(detailFieldProblems(entry, liveDetailBody(entry)), [], entry.name);
    }
  });

  it("names the exact drift: echo mismatch, missing field, control, required", () => {
    const entry = BUILT_IN_TYPES[0];
    const wrongEcho = liveDetailBody(entry, { detail: { name: "other" } });
    assert.match(
      detailFieldProblems(entry, wrongEcho).join(" | "),
      /detail name echo/u,
    );
    const missing = {
      ContentTypeDetail: { name: entry.name, fields: [{ name: "sys_title", control: "sys_EditBox", required: true }] },
    };
    if (entry.roundTripField !== "sys_title" || entry.negativeField !== "sys_title") {
      assert.match(
        detailFieldProblems(entry, missing).join(" | "),
        /has no field/u,
      );
    }
    const wrongControl = liveDetailBody(entry, {
      extraFields: [],
    });
    wrongControl.ContentTypeDetail.fields = wrongControl.ContentTypeDetail.fields.map((field) =>
      field.name === entry.roundTripField
        ? { ...field, control: "sys_TextArea" }
        : field,
    );
    assert.match(
      detailFieldProblems(entry, wrongControl).join(" | "),
      /control/u,
    );
    const optional = liveDetailBody(entry);
    optional.ContentTypeDetail.fields = optional.ContentTypeDetail.fields.map((field) =>
      field.name === entry.negativeField ? { ...field, required: false } : field,
    );
    assert.match(
      detailFieldProblems(entry, optional).join(" | "),
      /not marked required/u,
    );
  });

  it("builds schema-valid rows and rejects bad rows", () => {
    assert.deepEqual(validateLiveResultRow(goodRow()), []);
    const badSuite = { ...goodRow(), suite: "content-create-matrix" };
    assert.ok(validateLiveResultRow(badSuite).some((e) => e.includes("suite")));
    const badCase = goodRow();
    badCase.cases = { createRoundTrip: "pass" };
    assert.ok(validateLiveResultRow(badCase).some((e) => e.includes("unexpected case")));
    const badStatus = { ...goodRow(), status: "green" };
    assert.ok(validateLiveResultRow(badStatus).some((e) => e.includes("status")));
    const badDate = { ...goodRow(), updated: "30-11-2026" };
    assert.ok(validateLiveResultRow(badDate).some((e) => e.includes("updated")));
    const extra = { ...goodRow(), extra: 1 };
    assert.ok(validateLiveResultRow(extra).some((e) => e.includes("unexpected property")));
    assert.deepEqual(validateLiveResultRow(null), ["row must be an object"]);
  });

  it("resolves the schema path under the module contracts dir", () => {
    assert.equal(
      liveSchemaPathFor(MODULE_DIR),
      path.join(MODULE_DIR, "contracts", "results-matrix.schema.json"),
    );
  });
});
