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
 * Live leg of the US1 creation matrix (#7419 / parent #6238): binds every
 * pinned built-in type to the LIVE server on the CMS-only cell.
 *
 * <p>The stubbed {@code content-create-matrix} spec proves the New-item +
 * editor UI flow against stubbed REST; the inventory spec proves the live
 * catalog holds no unaccounted type. This module closes the remaining gap:
 * for every {@code BUILT_IN_TYPES} entry pinned by
 * {@code tests/helpers/content-create-matrix.js} (single source of truth
 * for "every built-in type" — this module never re-pins the inventory), the
 * spec reads the REAL {@code GET /Rhythmyx/services/contenttypes/{name}}
 * detail on the cell and asserts the fields the stubbed matrix drives
 * ({@code roundTripField} / {@code negativeField}) are present, rendered
 * by the generic-editor control the matrix fills, and marked required. A
 * server-side field rename or flipped required flag fails here by name
 * instead of passing silently behind stubs.</p>
 *
 * <p>Creation itself stays stubbed in the UI matrix on purpose: bare
 * server-side creates are payload-gated per type (pages need a template,
 * binary assets need an attachment), so a live create-all spec cannot stay
 * green without per-type payload research (out of scope for this slice;
 * tracked by parent #6238). This leg asserts everything a bare create does
 * not need: catalog detail fidelity.</p>
 *
 * <p>One results-matrix row per type is written to
 * {@code test-results/content-create-live-matrix.json} and validated against
 * {@code contracts/results-matrix.schema.json} ({@code liveDetail} case).</p>
 *
 * <p>Logical CMS URL paths use {@code /} (not OS file separators). File paths
 * below are joined with {@code node:path} so the suite stays portable.</p>
 */

"use strict";

const path = require("node:path");

const {
  BUILT_IN_TYPES,
  cmsLivenessUrl,
  skipNoCmsCell,
} = require("./content-create-matrix");

const LIVE_MATRIX_SUITE = "content-create-live-matrix";
const LIVE_MATRIX_SPEC = "tests/content-create-live-matrix.spec.js";
const LIVE_RESULTS_FILE = "content-create-live-matrix.json";
const LIVE_SCHEMA_FILE = "results-matrix.schema.json";

const LIVE_CASE = "liveDetail";
const LIVE_CASE_NAMES = Object.freeze([LIVE_CASE]);

const RESULT_STATUSES = Object.freeze(["pass", "fail", "skip"]);
const LIVE_CELL = "cms-only";

const CONTENT_TYPE_PATTERN = /^(perc|rff)[A-Za-z0-9]+$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** Live content-type detail endpoint (sitemanage, Basic-auth reachable). */
const LIVE_DETAIL_PATH = "/Rhythmyx/services/contenttypes";

/** Generic-editor control the stubbed matrix fills for every driven field. */
const LIVE_EDIT_BOX_CONTROL = "sys_EditBox";

/**
 * Normalizes one detail field to {name, control, required}. Tolerates
 * Jackson/JAXB casings and missing flags (absent required means optional).
 *
 * @param {unknown} field raw field object
 * @returns {{ name: string, control: string, required: boolean }}
 */
function normalizeDetailField(field) {
  const rec =
    field != null && typeof field === "object" && !Array.isArray(field)
      ? field
      : {};
  return {
    name: String(rec.name ?? rec.Name ?? ""),
    control: String(rec.control ?? rec.Control ?? ""),
    required: (rec.required ?? rec.Required ?? false) === true,
  };
}

/**
 * Every field row of a live detail body.
 *
 * @param {unknown} body parsed detail JSON
 * @returns {{ name: string, control: string, required: boolean }[]}
 */
function detailFieldsOf(body) {
  const root =
    body != null && typeof body === "object" && !Array.isArray(body)
      ? body
      : {};
  const detail =
    (root.ContentTypeDetail != null && typeof root.ContentTypeDetail === "object"
      ? root.ContentTypeDetail
      : null) ||
    (root.contentTypeDetail != null && typeof root.contentTypeDetail === "object"
      ? root.contentTypeDetail
      : null) ||
    root;
  const raw = detail.fields ?? detail.Fields ?? [];
  return (Array.isArray(raw) ? raw : []).map(normalizeDetailField);
}

/**
 * Live detail name echo of a detail body.
 *
 * @param {unknown} body parsed detail JSON
 * @returns {string}
 */
function detailNameOf(body) {
  const root =
    body != null && typeof body === "object" && !Array.isArray(body)
      ? body
      : {};
  const detail =
    (root.ContentTypeDetail != null && typeof root.ContentTypeDetail === "object"
      ? root.ContentTypeDetail
      : null) ||
    (root.contentTypeDetail != null && typeof root.contentTypeDetail === "object"
      ? root.contentTypeDetail
      : null) ||
    root;
  return String(detail.name ?? detail.Name ?? "");
}

/**
 * Problems when the live detail does not support what the stubbed matrix
 * drives for one pinned entry. Empty means the live server agrees with the
 * pins (field present, EditBox control, required).
 *
 * @param {{ name: string, roundTripField: string, negativeField: string }} entry
 * @param {unknown} body parsed live detail JSON
 * @returns {string[]}
 */
function detailFieldProblems(entry, body) {
  const problems = [];
  const echoed = detailNameOf(body);
  if (echoed !== entry.name) {
    problems.push(`detail name echo is '${echoed}', want '${entry.name}'`);
  }
  const fields = detailFieldsOf(body);
  const byName = new Map(fields.map((field) => [field.name, field]));
  for (const key of ["roundTripField", "negativeField"]) {
    const fieldName = entry[key];
    const field = byName.get(fieldName);
    if (!field) {
      problems.push(`live detail has no field '${fieldName}' (${key})`);
      continue;
    }
    if (field.control !== LIVE_EDIT_BOX_CONTROL) {
      problems.push(
        `field '${fieldName}' control is '${field.control}', want '${LIVE_EDIT_BOX_CONTROL}'`,
      );
    }
    if (field.required !== true) {
      problems.push(`field '${fieldName}' is not marked required live`);
    }
  }
  return problems;
}

/**
 * Builds one live-detail results-matrix row. The row shape mirrors
 * {@code contracts/results-matrix.schema.json}; see
 * {@link validateLiveResultRow}.
 *
 * @param {{ name: string, label: string }} entry pinned inventory entry
 * @param {string} outcome one of pass/fail/skip
 * @param {{ spec?: string, updated?: string }} [options]
 * @returns {object}
 */
function buildLiveResultRow(entry, outcome, options = {}) {
  return {
    suite: LIVE_MATRIX_SUITE,
    spec: options.spec || LIVE_MATRIX_SPEC,
    contentType: entry.name,
    label: entry.label,
    cell: LIVE_CELL,
    cases: {
      [LIVE_CASE]: outcome,
    },
    status: outcome,
    updated: options.updated || new Date().toISOString().slice(0, 10),
  };
}

/**
 * Validates the scalar header of one live-detail results-matrix row.
 *
 * @param {object} row
 * @returns {string[]} validation errors
 */
function validateLiveRowHeader(row) {
  const errors = [];
  const allowed = ["suite", "spec", "contentType", "label", "cell", "cases", "status", "updated"];
  for (const key of Object.keys(row)) {
    if (!allowed.includes(key)) {
      errors.push(`unexpected property '${key}'`);
    }
  }
  if (row.suite !== LIVE_MATRIX_SUITE) {
    errors.push(`suite must be '${LIVE_MATRIX_SUITE}'`);
  }
  if (typeof row.spec !== "string" || row.spec.length === 0) {
    errors.push("spec must be a non-empty string");
  }
  if (typeof row.contentType !== "string" || !CONTENT_TYPE_PATTERN.test(row.contentType)) {
    errors.push("contentType must match ^(perc|rff)[A-Za-z0-9]+$");
  }
  if (typeof row.label !== "string" || row.label.length === 0) {
    errors.push("label must be a non-empty string");
  }
  if (row.cell !== LIVE_CELL) {
    errors.push(`cell must be '${LIVE_CELL}'`);
  }
  return errors;
}

/**
 * Validates the per-case block of one live-detail results-matrix row.
 *
 * @param {unknown} cases
 * @returns {string[]} validation errors
 */
function validateLiveRowCases(cases) {
  if (cases == null || typeof cases !== "object" || Array.isArray(cases)) {
    return ["cases must be an object"];
  }
  const errors = [];
  for (const key of Object.keys(cases)) {
    if (!LIVE_CASE_NAMES.includes(key)) {
      errors.push(`unexpected case '${key}'`);
    }
  }
  for (const key of LIVE_CASE_NAMES) {
    if (!RESULT_STATUSES.includes(cases[key])) {
      errors.push(`cases.${key} must be one of ${RESULT_STATUSES.join(", ")}`);
    }
  }
  return errors;
}

/**
 * Validates one live-detail results-matrix row against the contract.
 * Dependency-free so both Playwright specs and plain
 * {@code node --test} unit tests can use it.
 *
 * @param {unknown} row
 * @returns {string[]} validation errors, empty when the row is valid
 */
function validateLiveResultRow(row) {
  if (row == null || typeof row !== "object" || Array.isArray(row)) {
    return ["row must be an object"];
  }
  const errors = [...validateLiveRowHeader(row), ...validateLiveRowCases(row.cases)];
  if (!RESULT_STATUSES.includes(row.status)) {
    errors.push(`status must be one of ${RESULT_STATUSES.join(", ")}`);
  }
  if (typeof row.updated !== "string" || !DATE_PATTERN.test(row.updated)) {
    errors.push("updated must be a YYYY-MM-DD date");
  }
  return errors;
}

/**
 * @param {string} moduleDir module root (has {@code contracts/} and {@code frontend/})
 * @returns {string} absolute path of the results-matrix JSON schema
 */
function liveSchemaPathFor(moduleDir) {
  return path.join(String(moduleDir), "contracts", LIVE_SCHEMA_FILE);
}

module.exports = {
  LIVE_MATRIX_SUITE,
  LIVE_MATRIX_SPEC,
  LIVE_RESULTS_FILE,
  LIVE_SCHEMA_FILE,
  LIVE_CASE,
  LIVE_CASE_NAMES,
  RESULT_STATUSES,
  LIVE_CELL,
  LIVE_DETAIL_PATH,
  LIVE_EDIT_BOX_CONTROL,
  BUILT_IN_TYPES,
  cmsLivenessUrl,
  skipNoCmsCell,
  normalizeDetailField,
  detailFieldsOf,
  detailNameOf,
  detailFieldProblems,
  buildLiveResultRow,
  validateLiveResultRow,
  liveSchemaPathFor,
};
