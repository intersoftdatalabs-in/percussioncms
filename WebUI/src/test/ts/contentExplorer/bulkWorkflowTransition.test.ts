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
 * Bulk workflow-transition batch helpers (#7526, parent #4530): one trigger
 * + one comment across the checked multi-selection, with per-item reporting
 * (transitioned / skipped / failed) and summary counts. HTTP 400/403/409
 * name the failed rows; no whole-selection success claim on partial
 * failure. Cancel runs nothing and claims nothing (dialog-owned).
 */
import { describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import {
  buildBulkWorkflowRows,
  formatBulkWorkflowSummary,
  partitionWorkflowSelection,
  runBulkWorkflowBatch,
} from "../../../main/ts/contentExplorer/bulkWorkflowTransition";

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    id: "42",
    name: "page1",
    type: "percPage",
    path: "/Sites/site1/page1",
    ...overrides,
  } as PSPathItem;
}

const page = (id: string, name: string): PSPathItem =>
  item({ id, name, path: `/Sites/site1/${name}` });
const folder = (id: string, name: string): PSPathItem =>
  item({
    id,
    name,
    path: `/Sites/site1/${name}/`,
    type: "folder",
    leaf: false,
  });

describe("partitionWorkflowSelection (#7526)", () => {
  it("splits eligible pages from skipped folders and non-workflow rows", () => {
    const plan = partitionWorkflowSelection([
      page("1", "ok1"),
      folder("2", "News"),
      item({ id: "3", name: "nowf", workflowId: -1 } as Partial<PSPathItem>),
      page("1", "ok1-dup"),
    ]);
    expect(plan.eligible.map((i) => i.id)).toEqual(["1"]);
    expect(plan.skippedFolders).toEqual(["News"]);
    expect(plan.skippedOther).toEqual(["nowf"]);
  });
});

describe("buildBulkWorkflowRows (#7526)", () => {
  it("reports ok, HTTP failures, and both skip kinds in selection order", () => {
    const rows = buildBulkWorkflowRows(
      [page("1", "Home"), page("2", "About"), folder("7", "News")],
      {
        okIds: ["1"],
        skippedFolders: ["News"],
        skippedOther: [],
        failures: [{ id: "2", name: "About", status: 409, message: "conflict" }],
      },
    );
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({ name: "Home", outcome: "ok" });
    expect(rows[1]).toEqual({
      name: "About",
      outcome: "failed",
      detail: "HTTP 409",
    });
    expect(rows[2]).toEqual({ name: "News", outcome: "skipped-folder" });
  });

  it("names non-workflow rows as skipped-other and appends unknown failures", () => {
    const rows = buildBulkWorkflowRows([page("1", "Home")], {
      okIds: [],
      skippedFolders: [],
      skippedOther: ["Home"],
      failures: [{ id: "9", name: "Ghost", status: 403, message: "denied" }],
    });
    expect(rows).toEqual([
      { name: "Home", outcome: "skipped-other" },
      { name: "Ghost", outcome: "failed", detail: "HTTP 403" },
    ]);
  });

  it("falls back to the message when a failure carries no HTTP status", () => {
    const rows = buildBulkWorkflowRows([page("1", "Home")], {
      okIds: [],
      skippedFolders: [],
      skippedOther: [],
      failures: [{ id: "1", name: "Home", message: "boom" }],
    });
    expect(rows).toEqual([
      { name: "Home", outcome: "failed", detail: "boom" },
    ]);
  });
});

describe("formatBulkWorkflowSummary (#7526)", () => {
  it("fills the {ok} / {skipped} / {failed} template", () => {
    expect(
      formatBulkWorkflowSummary(
        "{ok} transitioned, {skipped} skipped, {failed} failed.",
        1,
        2,
        3,
      ),
    ).toBe("1 transitioned, 2 skipped, 3 failed.");
  });
});

describe("runBulkWorkflowBatch (#7526)", () => {
  it("runs every eligible row with one trigger + one comment; HTTP failures stay on the row", async () => {
    const run = vi.fn(async (id: string) => {
      if (id === "2") {
        throw { status: 403, statusText: "Forbidden", body: "denied" };
      }
    });
    const batch = await runBulkWorkflowBatch(
      [page("1", "Home"), page("2", "About")],
      "Approve",
      run,
      "bulk comment",
    );
    expect(run).toHaveBeenCalledTimes(2);
    expect(run).toHaveBeenCalledWith("1", "Approve", "bulk comment");
    expect(run).toHaveBeenCalledWith("2", "Approve", "bulk comment");
    expect(batch.okIds).toEqual(["1"]);
    expect(batch.failures).toHaveLength(1);
    expect(batch.failures[0]).toMatchObject({
      id: "2",
      name: "About",
      status: 403,
    });
  });

  it("keeps non-HTTP throws as row failures with their message", async () => {
    const run = vi.fn(async () => {
      throw new Error("network down");
    });
    const batch = await runBulkWorkflowBatch(
      [page("1", "Home")],
      "Approve",
      run,
    );
    expect(batch.okIds).toEqual([]);
    expect(batch.failures[0]).toMatchObject({
      id: "1",
      name: "Home",
      message: "network down",
    });
  });
});
