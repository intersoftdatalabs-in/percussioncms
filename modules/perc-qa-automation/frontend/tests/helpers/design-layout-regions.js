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
 * Region-tree row helpers for the CM1 page-template layout editor spec
 * (#9616, hardening from the #9585 review).
 *
 * A newly added region is located by diffing the rendered region ids before
 * and after the insertion instead of assuming it is the last flattened row
 * (`regionCount - 1`) or that it lands at the previous count index. The
 * helpers stay pure so `npm run test:unit` pins the selector contract without
 * a live CMS.
 */

"use strict";

/** Region id label test id: prefix followed by the flattened row index. */
const REGION_ID_TESTID_RE = /^design-layout-region-id-(\d+)$/;

/**
 * Parse the flattened row index out of a region-id label test id.
 *
 * @param {string} testId
 * @returns {number} row index, or -1 when the test id is not a region-id label
 */
function parseRegionIndexFromTestId(testId) {
  const match = REGION_ID_TESTID_RE.exec(String(testId || "").trim());
  return match ? Number(match[1]) : -1;
}

/**
 * Normalize raw DOM row snapshots (`{ testId, id }`) into
 * `{ testId, index, id }`, dropping anything that is not a region-id label.
 *
 * @param {Array<{ testId?: string, id?: string }>} rows
 * @returns {Array<{ testId: string, index: number, id: string }>}
 */
function normalizeRegionRows(rows) {
  return (Array.isArray(rows) ? rows : [])
    .map((row) => ({
      testId: String((row && row.testId) || "").trim(),
      id: String((row && row.id) || "").trim(),
    }))
    .map((row) => ({
      ...row,
      index: parseRegionIndexFromTestId(row.testId),
    }))
    .filter((row) => row.index >= 0);
}

/**
 * Return the single region row whose id appears in `afterRows` but not in
 * `beforeRows`, or `null` when there is not exactly one newly appeared id.
 * The row keeps the test id / flattened index rendered in `afterRows`, so an
 * insertion anywhere in the tree resolves to the right selector.
 *
 * @param {Array<{ testId?: string, id?: string }>} beforeRows
 * @param {Array<{ testId?: string, id?: string }>} afterRows
 * @returns {{ testId: string, index: number, id: string } | null}
 */
function findAddedRegionRow(beforeRows, afterRows) {
  const beforeIds = new Set(
    normalizeRegionRows(beforeRows).map((row) => row.id),
  );
  const added = normalizeRegionRows(afterRows).filter(
    (row) => row.id && !beforeIds.has(row.id),
  );
  return added.length === 1 ? added[0] : null;
}

module.exports = {
  parseRegionIndexFromTestId,
  normalizeRegionRows,
  findAddedRegionRow,
};
