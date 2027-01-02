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
 * Multi-file upload queue model for Content Explorer (#9918, parent #4530).
 *
 * <p>Pure state helpers plus a sequential runner shared by
 * {@code UploadAssetsDialog}. Each queued file tracks its own status
 * ({@code queued} / {@code uploading} / {@code done} / {@code skipped} /
 * {@code conflict} / {@code failed} / {@code canceled}) and byte progress so
 * the dialog can show a live progress bar per file, abort in-flight uploads,
 * retry failed/conflicting rows and clearly report duplicate-name conflicts.
 * No server call happens here — the dialog injects the upload transport.</p>
 */

import type {
  BulkUploadResult,
  UploadConflictMode,
} from "../api/dashboard/shellGadgetsApi";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export type UploadQueueStatus =
  | "queued"
  | "uploading"
  | "done"
  | "skipped"
  | "conflict"
  | "failed"
  | "canceled";

export interface UploadQueueEntry {
  id: string;
  file: File;
  fileName: string;
  status: UploadQueueStatus;
  loaded: number;
  total: number;
  assetName?: string;
  error?: string;
}

/**
 * Normalize the target folder to the slash-terminated form the upload
 * servlet expects (a post without the trailing slash failed server-side on
 * live H2, see {@code explorerDragDrop.runExplorerDropUpload}).
 */
export function normalizeUploadFolder(path: string | null | undefined): string {
  const raw = String(path ?? "").trim() || "/";
  return raw === "/" ? raw : `${raw.replace(/\/+$/, "")}/`;
}

/** Create queue entries for newly picked files ({@code idOffset} keeps ids unique). */
export function createUploadQueue(
  files: ReadonlyArray<File>,
  idOffset = 0,
): UploadQueueEntry[] {
  return files.map((file, index) => ({
    id: `upload-${idOffset + index}-${file.name}`,
    file,
    fileName: file.name,
    status: "queued" as const,
    loaded: 0,
    total: Math.max(0, Number(file.size) || 0),
  }));
}

/** Append picked files to an existing queue without reusing entry ids. */
export function appendUploadQueue(
  current: ReadonlyArray<UploadQueueEntry>,
  files: ReadonlyArray<File>,
): UploadQueueEntry[] {
  if (files.length === 0) {
    return [...current];
  }
  return [...current, ...createUploadQueue(files, current.length)];
}

/** Whole-number progress percent (0–100) for an entry. */
export function uploadEntryPercent(entry: UploadQueueEntry): number {
  if (entry.status === "done" || entry.status === "skipped") {
    return 100;
  }
  if (!entry.total || entry.total <= 0) {
    return entry.status === "uploading" ? 0 : 100;
  }
  const pct = Math.round((entry.loaded / entry.total) * 100);
  return Math.min(100, Math.max(0, pct));
}

/** Failed, conflicting, or canceled entries may be retried. */
export function isUploadRetryable(entry: UploadQueueEntry): boolean {
  return (
    entry.status === "failed" ||
    entry.status === "conflict" ||
    entry.status === "canceled"
  );
}

export interface UploadQueueSummary {
  total: number;
  done: number;
  skipped: number;
  conflict: number;
  failed: number;
  canceled: number;
  pending: number;
}

export function summarizeUploadQueue(
  entries: ReadonlyArray<UploadQueueEntry>,
): UploadQueueSummary {
  const summary: UploadQueueSummary = {
    total: entries.length,
    done: 0,
    skipped: 0,
    conflict: 0,
    failed: 0,
    canceled: 0,
    pending: 0,
  };
  for (const entry of entries) {
    switch (entry.status) {
      case "done":
        summary.done += 1;
        break;
      case "skipped":
        summary.skipped += 1;
        break;
      case "conflict":
        summary.conflict += 1;
        break;
      case "failed":
        summary.failed += 1;
        break;
      case "canceled":
        summary.canceled += 1;
        break;
      default:
        summary.pending += 1;
        break;
    }
  }
  return summary;
}

function conflictName(entry: UploadQueueEntry): string {
  return (entry.assetName || entry.fileName || "").trim();
}

/** Human status text for one queue row (localized through EXPLORER_MSG). */
export function uploadEntryStatusText(entry: UploadQueueEntry): string {
  switch (entry.status) {
    case "queued":
      return message(EXPLORER_MSG.UPLOAD_QUEUED);
    case "uploading":
      return message(EXPLORER_MSG.UPLOAD_UPLOADING);
    case "done":
      return message(EXPLORER_MSG.UPLOAD_UPLOADED);
    case "skipped":
    case "conflict":
      return message(EXPLORER_MSG.UPLOAD_CONFLICT_NAME).replace(
        "{name}",
        conflictName(entry) || entry.fileName,
      );
    case "canceled":
      return message(EXPLORER_MSG.UPLOAD_CANCELED);
    case "failed":
    default: {
      const base = message(EXPLORER_MSG.UPLOAD_FAILED);
      const detail = (entry.error ?? "").trim();
      return detail ? `${base}: ${detail}` : base;
    }
  }
}

function failureDetails(entries: ReadonlyArray<UploadQueueEntry>): string {
  return entries
    .filter(
      (e) =>
        e.status === "failed" ||
        e.status === "conflict" ||
        e.status === "skipped",
    )
    .map((e) => `${e.fileName}: ${uploadEntryStatusText(e)}`)
    .join("; ");
}

export interface UploadQueueSummaryText {
  text: string;
  outcome: "success" | "partial" | "none";
  uploaded: number;
}

/**
 * Batch summary text reusing the existing drop-upload wording
 * ({@code DROP_UPLOAD_SUCCESS} / {@code PARTIAL} / {@code NONE} /
 * {@code FAILURES}). Partial batches never read as full success.
 */
export function formatUploadQueueSummary(
  entries: ReadonlyArray<UploadQueueEntry>,
  folder: string,
): UploadQueueSummaryText {
  const summary = summarizeUploadQueue(entries);
  const target = normalizeUploadFolder(folder);
  const details = failureDetails(entries);
  const failedOrSkipped =
    summary.failed + summary.conflict + summary.skipped;
  if (
    summary.done > 0 &&
    failedOrSkipped === 0 &&
    summary.canceled === 0
  ) {
    return {
      text: message(EXPLORER_MSG.DROP_UPLOAD_SUCCESS)
        .replace("{count}", String(summary.done))
        .replace("{path}", target),
      outcome: "success",
      uploaded: summary.done,
    };
  }
  if (summary.done > 0) {
    const lines = [
      message(EXPLORER_MSG.DROP_UPLOAD_PARTIAL)
        .replace("{count}", String(summary.done))
        .replace("{path}", target),
    ];
    if (details) {
      lines.push(
        message(EXPLORER_MSG.DROP_UPLOAD_FAILURES).replace("{details}", details),
      );
    }
    return { text: lines.join(" "), outcome: "partial", uploaded: summary.done };
  }
  if (failedOrSkipped > 0) {
    return {
      text: [
        message(EXPLORER_MSG.DROP_UPLOAD_NONE),
        message(EXPLORER_MSG.DROP_UPLOAD_FAILURES).replace("{details}", details),
      ].join(" "),
      outcome: "none",
      uploaded: 0,
    };
  }
  return {
    text: message(EXPLORER_MSG.DROP_UPLOAD_NONE),
    outcome: "none",
    uploaded: 0,
  };
}

function isAbortError(err: unknown): boolean {
  if (!err || typeof err !== "object") {
    return false;
  }
  return (err as { name?: unknown }).name === "AbortError";
}

export interface UploadTransportOptions {
  onProgress: (loaded: number, total: number) => void;
  signal: AbortSignal;
  conflictMode: UploadConflictMode;
}

export type UploadOne = (
  file: File,
  folder: string,
  options: UploadTransportOptions,
) => Promise<BulkUploadResult>;

export interface RunUploadQueueOptions {
  folder: string;
  conflictMode: UploadConflictMode;
  signal: AbortSignal;
  uploadOne: UploadOne;
  onEntry: (id: string, patch: Partial<UploadQueueEntry>) => void;
  /** Retry only failed/conflict/canceled rows (existing done rows skipped). */
  onlyRetryable?: boolean;
}

/**
 * Upload queue entries sequentially. Progress lands on each entry, aborts
 * mark the in-flight and remaining selected entries canceled, duplicate-name
 * conflicts are mapped to the {@code conflict} status, and the runner never
 * throws for per-file failures (each row reports its own outcome).
 */
export async function runUploadQueue(
  entries: ReadonlyArray<UploadQueueEntry>,
  options: RunUploadQueueOptions,
): Promise<void> {
  const folder = normalizeUploadFolder(options.folder);
  const selected = entries.filter((entry) =>
    options.onlyRetryable ? isUploadRetryable(entry) : entry.status === "queued",
  );
  for (const entry of selected) {
    if (options.signal.aborted) {
      options.onEntry(entry.id, { status: "canceled", error: undefined });
      continue;
    }
    options.onEntry(entry.id, {
      status: "uploading",
      loaded: 0,
      error: undefined,
    });
    try {
      const result = await options.uploadOne(entry.file, folder, {
        onProgress: (loaded, total) => {
          const effectiveTotal = total > 0 ? total : entry.total;
          options.onEntry(entry.id, { loaded, total: effectiveTotal });
        },
        signal: options.signal,
        conflictMode: options.conflictMode,
      });
      if (result.ok) {
        if (result.skipped) {
          options.onEntry(entry.id, {
            status: "skipped",
            loaded: entry.total,
            assetName: result.assetName,
            error: undefined,
          });
        } else {
          options.onEntry(entry.id, {
            status: "done",
            loaded: entry.total,
            assetName: result.assetName,
            error: undefined,
          });
        }
      } else if (result.conflict) {
        options.onEntry(entry.id, {
          status: "conflict",
          error: result.error,
          assetName: result.existingName ?? result.assetName,
        });
      } else {
        options.onEntry(entry.id, { status: "failed", error: result.error });
      }
    } catch (err: unknown) {
      if (isAbortError(err) || options.signal.aborted) {
        options.onEntry(entry.id, { status: "canceled", error: undefined });
      } else {
        options.onEntry(entry.id, {
          status: "failed",
          error: err instanceof Error ? err.message : String(err ?? ""),
        });
      }
    }
  }
}
