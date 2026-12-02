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
 * Bulk attach of existing related items from the editor host (#7525).
 * Multi-pick dialog posts one slot-relationship insert per picked item and
 * reports attached / skipped / failed counts. HTTP 400, 403, 404, and 409
 * stay failures, never success. Duplicate picks are deduped with a named
 * skip, and cancelling calls nothing.
 */

import type { SlotRelationship } from "../api/contentExplorer/slotRelationshipApi";
import { relatedQuickAddAttachReason } from "./editorRelatedQuickAdd";
import type { RelatedInsertErrorReason } from "./editorRelatedContent";

/** Per-item attach failure. 409 maps to conflict, like single quick-add. */
export type RelatedBulkAttachFailureReason =
  | RelatedInsertErrorReason
  | "conflict";

export interface RelatedBulkAttachSkipped {
  dependentId: number;
  reason: "duplicate";
}

export interface RelatedBulkAttachFailed {
  dependentId: number;
  reason: RelatedBulkAttachFailureReason;
}

export interface RelatedBulkAttachReport {
  attached: number[];
  skipped: RelatedBulkAttachSkipped[];
  failed: RelatedBulkAttachFailed[];
}

export interface RelatedBulkAttachPlan {
  /** Unique positive ids in first-pick order. */
  unique: number[];
  duplicateCount: number;
  invalidCount: number;
}

/**
 * Dedupe raw picks into unique positive content ids. Non-numeric,
 * non-integer, and non-positive picks are invalid; repeats after the first
 * occurrence are duplicates with a named skip.
 */
export function planRelatedBulkAttach(
  picks: readonly unknown[] | null | undefined,
): RelatedBulkAttachPlan {
  const unique: number[] = [];
  const seen = new Set<number>();
  let duplicateCount = 0;
  let invalidCount = 0;
  for (const pick of picks ?? []) {
    const id = Number(pick);
    if (!Number.isInteger(id) || id <= 0) {
      invalidCount += 1;
      continue;
    }
    if (seen.has(id)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(id);
    unique.push(id);
  }
  return { unique, duplicateCount, invalidCount };
}

export type RelatedBulkAttachResult =
  | {
      ok: boolean;
      posted: boolean;
      report: RelatedBulkAttachReport;
    }
  | {
      ok: false;
      posted: false;
      reason: "incomplete";
      report: RelatedBulkAttachReport;
    };

function emptyReport(): RelatedBulkAttachReport {
  return { attached: [], skipped: [], failed: [] };
}

/**
 * Attach every unique picked item to the slot, one insert per item, and
 * report attached / skipped / failed. A failed insert does not stop the
 * remaining picks. Invalid owner, slot, or template ids post nothing.
 */
export async function saveRelatedBulkAttach(input: {
  ownerId: number;
  slotId: number;
  templateId: number;
  dependentIds: readonly unknown[] | null | undefined;
  insert: (request: {
    ownerId: number;
    dependentId: number;
    slotId: number;
    templateId: number;
  }) => Promise<SlotRelationship>;
}): Promise<RelatedBulkAttachResult> {
  if (
    !Number.isFinite(input.ownerId) ||
    input.ownerId <= 0 ||
    !Number.isFinite(input.slotId) ||
    input.slotId <= 0 ||
    !Number.isFinite(input.templateId) ||
    input.templateId <= 0
  ) {
    return { ok: false, posted: false, reason: "incomplete", report: emptyReport() };
  }
  const plan = planRelatedBulkAttach(input.dependentIds);
  const report: RelatedBulkAttachReport = {
    attached: [],
    skipped: [],
    failed: [],
  };
  // Duplicate picks are a named skip, not a failure and not a POST.
  const seenForSkip = new Set<number>();
  for (const pick of input.dependentIds ?? []) {
    const id = Number(pick);
    if (!Number.isInteger(id) || id <= 0) {
      continue;
    }
    if (seenForSkip.has(id)) {
      report.skipped.push({ dependentId: id, reason: "duplicate" });
      continue;
    }
    seenForSkip.add(id);
  }
  let posted = false;
  for (const dependentId of plan.unique) {
    posted = true;
    try {
      await input.insert({
        ownerId: input.ownerId,
        dependentId,
        slotId: input.slotId,
        templateId: input.templateId,
      });
      report.attached.push(dependentId);
    } catch (err) {
      report.failed.push({
        dependentId,
        reason: relatedQuickAddAttachReason(err),
      });
    }
  }
  return { ok: report.failed.length === 0, posted, report };
}
