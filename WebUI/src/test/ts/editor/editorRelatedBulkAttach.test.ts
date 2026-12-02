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

import { describe, expect, it, vi } from "vitest";
import {
  planRelatedBulkAttach,
  saveRelatedBulkAttach,
} from "../../../main/ts/editor/editorRelatedBulkAttach";

const BASE = {
  ownerId: 42,
  slotId: 9,
  templateId: 7,
};

function okInsert() {
  return vi.fn().mockImplementation(async (request: { dependentId: number }) => ({
    relationshipId: request.dependentId,
    ownerId: BASE.ownerId,
    dependentId: request.dependentId,
    slotId: BASE.slotId,
    templateId: BASE.templateId,
    sortRank: 0,
  }));
}

describe("planRelatedBulkAttach", () => {
  it("dedupes repeat picks and keeps first-pick order", () => {
    expect(planRelatedBulkAttach([55, 56, 55, 57, 56])).toEqual({
      unique: [55, 56, 57],
      duplicateCount: 2,
      invalidCount: 0,
    });
  });

  it("counts non-numeric, fractional, and non-positive picks as invalid", () => {
    expect(
      planRelatedBulkAttach(["abc", 0, -3, 2.5, null, undefined, 55]),
    ).toEqual({
      unique: [55],
      duplicateCount: 0,
      invalidCount: 6,
    });
  });

  it("accepts numeric strings and treats empty picks as empty", () => {
    expect(planRelatedBulkAttach(["55", 56])).toEqual({
      unique: [55, 56],
      duplicateCount: 0,
      invalidCount: 0,
    });
    expect(planRelatedBulkAttach([])).toEqual({
      unique: [],
      duplicateCount: 0,
      invalidCount: 0,
    });
    expect(planRelatedBulkAttach(null)).toEqual({
      unique: [],
      duplicateCount: 0,
      invalidCount: 0,
    });
  });
});

describe("saveRelatedBulkAttach", () => {
  it("posts nothing when owner, slot, or template ids are invalid", async () => {
    const insert = okInsert();
    for (const override of [
      { ownerId: 0 },
      { slotId: -1 },
      { templateId: NaN },
    ]) {
      await expect(
        saveRelatedBulkAttach({ ...BASE, ...override, dependentIds: [55], insert }),
      ).resolves.toEqual({
        ok: false,
        posted: false,
        reason: "incomplete",
        report: { attached: [], skipped: [], failed: [] },
      });
    }
    expect(insert).not.toHaveBeenCalled();
  });

  it("attaches every unique pick and reports counts", async () => {
    const insert = okInsert();
    await expect(
      saveRelatedBulkAttach({ ...BASE, dependentIds: [55, 56], insert }),
    ).resolves.toEqual({
      ok: true,
      posted: true,
      report: {
        attached: [55, 56],
        skipped: [],
        failed: [],
      },
    });
    expect(insert).toHaveBeenCalledTimes(2);
    expect(insert).toHaveBeenNthCalledWith(1, {
      ownerId: 42,
      dependentId: 55,
      slotId: 9,
      templateId: 7,
    });
  });

  it("dedupes repeats with a named skip and posts each id once", async () => {
    const insert = okInsert();
    await expect(
      saveRelatedBulkAttach({ ...BASE, dependentIds: [55, 56, 55], insert }),
    ).resolves.toEqual({
      ok: true,
      posted: true,
      report: {
        attached: [55, 56],
        skipped: [{ dependentId: 55, reason: "duplicate" }],
        failed: [],
      },
    });
    expect(insert).toHaveBeenCalledTimes(2);
  });

  it("keeps going after a failure and maps 400/403/404/409 as failures", async () => {
    const insert = vi
      .fn()
      .mockRejectedValueOnce({ status: 409 })
      .mockResolvedValueOnce({
        relationshipId: 2,
        ownerId: 42,
        dependentId: 56,
        slotId: 9,
        templateId: 7,
        sortRank: 0,
      })
      .mockRejectedValueOnce({ status: 400 })
      .mockRejectedValueOnce({ status: 403 })
      .mockRejectedValueOnce({ status: 404 });
    const result = await saveRelatedBulkAttach({
      ...BASE,
      dependentIds: [55, 56, 57, 58, 59],
      insert,
    });
    expect(result).toEqual({
      ok: false,
      posted: true,
      report: {
        attached: [56],
        skipped: [],
        failed: [
          { dependentId: 55, reason: "conflict" },
          { dependentId: 57, reason: "bad_request" },
          { dependentId: 58, reason: "forbidden" },
          { dependentId: 59, reason: "not_found" },
        ],
      },
    });
    expect(insert).toHaveBeenCalledTimes(5);
  });

  it("posts nothing and stays ok when no ids are picked", async () => {
    const insert = okInsert();
    await expect(
      saveRelatedBulkAttach({ ...BASE, dependentIds: [], insert }),
    ).resolves.toEqual({
      ok: true,
      posted: false,
      report: { attached: [], skipped: [], failed: [] },
    });
    expect(insert).not.toHaveBeenCalled();
  });
});
