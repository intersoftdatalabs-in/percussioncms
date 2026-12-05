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
 * Explorer approve of one page or asset onto the incremental queue (#5056).
 * HTTP errors propagate; callers must not treat them as success.
 */

import { isApiError, post } from "../client";
import { SERVICES_ROOT } from "../paths";
import { message } from "../../i18n/message";
import { EXPLORER_MSG } from "../../contentExplorer/messages";
import { isFolder } from "../../contentExplorer/selection";
import type { PSPathItem } from "./types";

export function explorerIncrementalApproveUrl(contentId: string): string {
  const id = String(contentId ?? "").trim();
  return `${SERVICES_ROOT}/sitemanage/publish/incremental/explorer/${encodeURIComponent(id)}/approve`;
}

export async function approveSelectedItemToIncrementalQueue(
  contentId: string,
): Promise<void> {
  const id = String(contentId ?? "").trim();
  if (!id) {
    throw new Error("approveSelectedItemToIncrementalQueue requires contentId");
  }
  await post(explorerIncrementalApproveUrl(id));
}

/** Explorer unapprove of one queued page or asset (#5057). */
export function explorerIncrementalUnapproveUrl(contentId: string): string {
  const id = String(contentId ?? "").trim();
  return `${SERVICES_ROOT}/sitemanage/publish/incremental/explorer/${encodeURIComponent(id)}/unapprove`;
}

export async function unapproveSelectedItemOnIncrementalQueue(
  contentId: string,
): Promise<void> {
  const id = String(contentId ?? "").trim();
  if (!id) {
    throw new Error("unapproveSelectedItemOnIncrementalQueue requires contentId");
  }
  await post(explorerIncrementalUnapproveUrl(id));
}

/** Explorer remove of one queued page or asset (#5058). */
export function explorerIncrementalRemoveUrl(contentId: string): string {
  const id = String(contentId ?? "").trim();
  return `${SERVICES_ROOT}/sitemanage/publish/incremental/explorer/${encodeURIComponent(id)}/remove`;
}

export async function removeSelectedItemFromIncrementalQueue(
  contentId: string,
): Promise<void> {
  const id = String(contentId ?? "").trim();
  if (!id) {
    throw new Error("removeSelectedItemFromIncrementalQueue requires contentId");
  }
  await post(explorerIncrementalRemoveUrl(id));
}

/**
 * Multi-select approve/unapprove parity (#7701, parent #4530). Mirrors the
 * stage batch shape: folders are skipped and named, duplicates run once,
 * one item failure never erases the rest of the selection.
 */

export interface IncrementalItemFailure {
  id: string;
  name: string;
  status?: number;
  message: string;
}

export interface IncrementalBatchResult {
  okIds: string[];
  skippedFolders: string[];
  failures: IncrementalItemFailure[];
}

function incrementalItemLabel(item: PSPathItem): string {
  const name = (item.name ?? "").trim();
  if (name) {
    return name;
  }
  const path = (item.path ?? "").trim();
  if (path) {
    return path;
  }
  return (item.id ?? "").trim() || message(EXPLORER_MSG.MULTI_UNNAMED_ITEM);
}

function fillTemplate(key: string, token: string, value: string): string {
  return message(key).split(token).join(value);
}

function partitionIncrementalSelection(
  items: readonly PSPathItem[],
): { eligible: PSPathItem[]; skippedFolders: string[] } {
  const eligible: PSPathItem[] = [];
  const skippedFolders: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = (item.id ?? "").trim();
    const key = id || `name:${incrementalItemLabel(item)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (isFolder(item)) {
      skippedFolders.push(incrementalItemLabel(item));
      continue;
    }
    eligible.push(item);
  }
  return { eligible, skippedFolders };
}

function failureFromIncremental(
  item: PSPathItem,
  err: unknown,
  fallbackKey: string,
): IncrementalItemFailure {
  if (isApiError(err)) {
    return {
      id: (item.id ?? "").trim(),
      name: incrementalItemLabel(item),
      status: err.status,
      message: `HTTP ${err.status}`,
    };
  }
  const text =
    err instanceof Error ? err.message : message(fallbackKey);
  return {
    id: (item.id ?? "").trim(),
    name: incrementalItemLabel(item),
    message: text || message(fallbackKey),
  };
}

async function runIncrementalBatch(
  items: readonly PSPathItem[],
  runOne: (id: string) => Promise<void>,
  fallbackKey: string,
): Promise<IncrementalBatchResult> {
  const plan = partitionIncrementalSelection(items);
  const okIds: string[] = [];
  const failures: IncrementalItemFailure[] = [];
  for (const item of plan.eligible) {
    const id = (item.id ?? "").trim();
    if (!id) {
      failures.push({
        id,
        name: incrementalItemLabel(item),
        message: message(fallbackKey),
      });
      continue;
    }
    try {
      await runOne(id);
      okIds.push(id);
    } catch (err: unknown) {
      failures.push(failureFromIncremental(item, err, fallbackKey));
    }
  }
  return { okIds, skippedFolders: plan.skippedFolders, failures };
}

/** Approve every checked page or asset; folders are skipped and named. */
export async function approveSelectedItemsToIncrementalQueue(
  items: readonly PSPathItem[],
  runOne: (id: string) => Promise<void> = approveSelectedItemToIncrementalQueue,
): Promise<IncrementalBatchResult> {
  return runIncrementalBatch(
    items,
    runOne,
    EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_REJECTED,
  );
}

/** Unapprove every checked page or asset; folders are skipped and named. */
export async function unapproveSelectedItemsOnIncrementalQueue(
  items: readonly PSPathItem[],
  runOne: (id: string) => Promise<void> = unapproveSelectedItemOnIncrementalQueue,
): Promise<IncrementalBatchResult> {
  return runIncrementalBatch(
    items,
    runOne,
    EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_REJECTED,
  );
}

function describeIncrementalBatch(
  result: IncrementalBatchResult,
  skippedKey: string,
  incompleteKey: string,
): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      fillTemplate(skippedKey, "{names}", result.skippedFolders.join(", ")),
    );
  }
  if (result.failures.length > 0) {
    const detail = result.failures
      .map((failure) =>
        failure.status != null
          ? `${failure.name} (HTTP ${failure.status})`
          : `${failure.name} (${failure.message})`,
      )
      .join("; ");
    parts.push(fillTemplate(incompleteKey, "{detail}", detail));
  }
  if (parts.length === 0) {
    return undefined;
  }
  return parts.join(" ");
}

/** Operator-visible reason when multi-approve was not fully approved. */
export function describeApproveBatch(
  result: IncrementalBatchResult,
): string | undefined {
  return describeIncrementalBatch(
    result,
    EXPLORER_MSG.APPROVE_INCREMENTAL_SKIPPED_FOLDERS,
    EXPLORER_MSG.APPROVE_INCREMENTAL_BATCH_INCOMPLETE,
  );
}

/** Operator-visible reason when multi-unapprove was not fully unapproved. */
export function describeUnapproveBatch(
  result: IncrementalBatchResult,
): string | undefined {
  return describeIncrementalBatch(
    result,
    EXPLORER_MSG.UNAPPROVE_INCREMENTAL_SKIPPED_FOLDERS,
    EXPLORER_MSG.UNAPPROVE_INCREMENTAL_BATCH_INCOMPLETE,
  );
}
