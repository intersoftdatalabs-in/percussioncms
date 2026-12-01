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
 * Bulk workflow-transition batch helpers (#7526, parent #4530).
 *
 * <p>Multi-select workflow transitions run one trigger with one comment
 * across every eligible page or asset. Folders and non-workflowed rows are
 * named as skipped and never run. Each invoked row gets exactly one
 * reported outcome; sibling successes stand when a row fails (HTTP
 * 400/403/409 name the failed row — no whole-selection success claim on
 * partial failure). Pure — no React, no window.</p>
 */

import { isApiError } from "../api/client";
import type { PSPathItem } from "../api/contentExplorer/types";
import { isFolder } from "./selection";
import { isWorkflowEligibleItem } from "./workflowEligibility";

/** Display label for a workflow batch row (name, path, then id). */
export function bulkWorkflowItemLabel(item: PSPathItem): string {
  const name = (item.name ?? "").trim();
  if (name) return name;
  const path = (item.path ?? "").trim();
  if (path) return path;
  return (item.id ?? "").trim() || "item";
}

/** Partition a multi-select into eligible vs skipped workflow targets. Pure. */
export function partitionWorkflowSelection(items: readonly PSPathItem[]): {
  eligible: PSPathItem[];
  skippedFolders: string[];
  skippedOther: string[];
} {
  const eligible: PSPathItem[] = [];
  const skippedFolders: string[] = [];
  const skippedOther: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = (item.id ?? "").trim();
    const key = id || `name:${bulkWorkflowItemLabel(item)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    if (isFolder(item)) {
      skippedFolders.push(bulkWorkflowItemLabel(item));
      continue;
    }
    if (!isWorkflowEligibleItem(item)) {
      skippedOther.push(bulkWorkflowItemLabel(item));
      continue;
    }
    eligible.push(item);
  }
  return { eligible, skippedFolders, skippedOther };
}

/** One named row failure inside a bulk workflow-transition batch. */
export interface BulkWorkflowFailure {
  id?: string;
  name: string;
  status?: number;
  message: string;
}

/**
 * Batch shape the per-item report consumes. The runner only sees the
 * eligible rows; the plan's folder/other skips join the same report so no
 * selected row goes unmentioned.
 */
export interface BulkWorkflowReportInput {
  okIds: string[];
  skippedFolders: string[];
  skippedOther: string[];
  failures: BulkWorkflowFailure[];
}

/** One row of the bulk workflow-transition per-item report. */
export type BulkWorkflowRowOutcome =
  | "ok"
  | "failed"
  | "skipped-folder"
  | "skipped-other";

export interface BulkWorkflowRow {
  name: string;
  outcome: BulkWorkflowRowOutcome;
  detail?: string;
}

/**
 * Build the per-item report rows for a bulk workflow-transition run.
 * Rows follow the selection order; failures that name no selected row are
 * appended so no outcome is dropped silently.
 */
export function buildBulkWorkflowRows(
  items: readonly PSPathItem[],
  result: BulkWorkflowReportInput,
): BulkWorkflowRow[] {
  const ok = new Set(
    result.okIds.map((id) => (id ?? "").trim()).filter((id) => id !== ""),
  );
  const failures = indexBulkWorkflowFailures(result.failures);
  const folders = new Set(result.skippedFolders);
  const other = new Set(result.skippedOther);
  const rows: BulkWorkflowRow[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = (item.id ?? "").trim();
    const key = id || `name:${bulkWorkflowItemLabel(item)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const row = bulkWorkflowRowForSelection(item, ok, failures, folders, other);
    if (row) {
      rows.push(row);
    }
  }
  appendUnselectedFailures(items, result.failures, failures, rows);
  return rows;
}

/**
 * First failure wins per id so duplicate reports do not double-count.
 * Rows without an id are keyed by their label so an id-less failure
 * still finds its row instead of dropping silently.
 */
function indexBulkWorkflowFailures(
  failures: readonly BulkWorkflowFailure[],
): Map<string, BulkWorkflowFailure> {
  const byId = new Map<string, BulkWorkflowFailure>();
  for (const failure of failures) {
    const id = (failure.id ?? "").trim();
    const key = id || `name:${(failure.name ?? "").trim() || "item"}`;
    if (!byId.has(key)) {
      byId.set(key, failure);
    }
  }
  return byId;
}

function failedBulkWorkflowRow(
  failure: BulkWorkflowFailure,
  fallback: string,
): BulkWorkflowRow {
  return {
    name: failure.name || fallback,
    outcome: "failed",
    detail:
      failure.status != null
        ? `HTTP ${failure.status}`
        : failure.message || "transition failed",
  };
}

/** Null when the row was neither transitioned nor named anywhere. */
function bulkWorkflowRowForSelection(
  item: PSPathItem,
  ok: ReadonlySet<string>,
  failures: ReadonlyMap<string, BulkWorkflowFailure>,
  folders: ReadonlySet<string>,
  other: ReadonlySet<string>,
): BulkWorkflowRow | null {
  const id = (item.id ?? "").trim();
  const label = bulkWorkflowItemLabel(item);
  const failure = failures.get(id || `name:${label}`);
  if (failure) {
    return failedBulkWorkflowRow(failure, label);
  }
  if (id && ok.has(id)) {
    return { name: label, outcome: "ok" };
  }
  if (folders.has(label)) {
    return { name: label, outcome: "skipped-folder" };
  }
  if (other.has(label)) {
    return { name: label, outcome: "skipped-other" };
  }
  return null;
}

function appendUnselectedFailures(
  items: readonly PSPathItem[],
  failures: readonly BulkWorkflowFailure[],
  indexed: ReadonlyMap<string, BulkWorkflowFailure>,
  rows: BulkWorkflowRow[],
): void {
  for (const failure of failures) {
    const id = (failure.id ?? "").trim();
    const key = id || `name:${(failure.name ?? "").trim() || "item"}`;
    if (indexed.get(key) !== failure) {
      continue;
    }
    const known = items.some((item) => {
      const rowId = (item.id ?? "").trim();
      const rowKey = rowId || `name:${bulkWorkflowItemLabel(item)}`;
      return rowKey === key;
    });
    if (!known) {
      rows.push(failedBulkWorkflowRow(failure, id || failure.name || "item"));
    }
  }
}

/**
 * Fill the `{ok}` / `{skipped}` / `{failed}` summary template.
 */
export function formatBulkWorkflowSummary(
  template: string,
  ok: number,
  skipped: number,
  failed: number,
): string {
  return String(template ?? "")
    .split("{ok}")
    .join(String(ok))
    .split("{skipped}")
    .join(String(skipped))
    .split("{failed}")
    .join(String(failed));
}

/** Runner seam: one transition attempt for one item id. */
export type BulkWorkflowRunner = (
  itemId: string,
  trigger: string,
  comment?: string,
) => Promise<void>;

/**
 * Run one trigger with one comment across the eligible rows, collecting
 * per-item outcomes. HTTP 400/403/409 stay on the row (status + detail);
 * every other throw keeps the row failed with its message.
 */
export async function runBulkWorkflowBatch(
  eligible: readonly PSPathItem[],
  trigger: string,
  run: BulkWorkflowRunner,
  comment?: string,
): Promise<BulkWorkflowReportInput> {
  const okIds: string[] = [];
  const failures: BulkWorkflowFailure[] = [];
  for (const row of eligible) {
    const id = (row.id ?? "").trim();
    try {
      await run(id, trigger, comment);
      okIds.push(id);
    } catch (err: unknown) {
      const status = isApiError(err) ? err.status : undefined;
      const text =
        err instanceof Error
          ? err.message
          : status != null
            ? `HTTP ${status}`
            : "transition failed";
      failures.push({
        id,
        name: bulkWorkflowItemLabel(row),
        status,
        message: text || "transition failed",
      });
    }
  }
  return { okIds, skippedFolders: [], skippedOther: [], failures };
}
