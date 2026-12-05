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
 * Assembly preview-location client for Explorer template preview.
 *
 * <p>Server: {@code GET /services/assembly/preview-location} ({@code rest}
 * {@code AssemblyResource}). Replaces Data Flow {@code previewslotvariant}
 * HTML redirects.</p>
 */

import { get, isApiError, post } from "../client";
import { PATHS } from "../paths";
import { message } from "../../i18n/message";
import { EXPLORER_MSG } from "../../contentExplorer/messages";
import { isFolder } from "../../contentExplorer/selection";
import type { PSPathItem } from "./types";

export interface PreviewLocation {
  previewUrl: string;
  contentId: number;
  templateId: number;
  revision: number;
}

function unwrapPreviewLocation(payload: unknown): PreviewLocation | null {
  if (payload == null || typeof payload !== "object") {
    return null;
  }
  const obj = payload as Record<string, unknown>;
  const inner =
    obj.PreviewLocation && typeof obj.PreviewLocation === "object"
      ? (obj.PreviewLocation as Record<string, unknown>)
      : obj;
  const previewUrl = inner.previewUrl ?? inner.PreviewUrl;
  const contentId = inner.contentId ?? inner.ContentId;
  const templateId = inner.templateId ?? inner.TemplateId;
  const revision = inner.revision ?? inner.Revision;
  if (typeof previewUrl !== "string" || !previewUrl.trim()) {
    return null;
  }
  return {
    previewUrl: previewUrl.trim(),
    contentId: Number(contentId) || 0,
    templateId: Number(templateId) || 0,
    revision: Number(revision) || 0,
  };
}

export async function fetchPreviewLocation(
  contentId: number,
  templateId: number,
  revision?: number,
): Promise<PreviewLocation> {
  const q = new URLSearchParams();
  q.set("contentId", String(contentId));
  q.set("templateId", String(templateId));
  if (revision != null && revision > 0) {
    q.set("revision", String(revision));
  }
  const res = await get<unknown>(`${PATHS.ASSEMBLY_PREVIEW_LOCATION}?${q.toString()}`);
  const loc = unwrapPreviewLocation(res);
  if (loc == null) {
    throw new Error("Preview location was empty");
  }
  return loc;
}

export interface AssemblyOperationResult {
  ok: boolean;
  message: string;
}

function unwrapOperationResult(payload: unknown): AssemblyOperationResult {
  if (payload == null || typeof payload !== "object") {
    return { ok: true, message: "" };
  }
  const obj = payload as Record<string, unknown>;
  const inner =
    obj.AssemblyOperationResult && typeof obj.AssemblyOperationResult === "object"
      ? (obj.AssemblyOperationResult as Record<string, unknown>)
      : obj;
  return {
    ok: inner.ok !== false && inner.Ok !== false,
    message: String(inner.message ?? inner.Message ?? ""),
  };
}

export async function flushAssemblerCache(): Promise<AssemblyOperationResult> {
  const res = await post<unknown>(PATHS.ASSEMBLY_FLUSH_CACHE);
  return unwrapOperationResult(res);
}

export async function resetNavigation(): Promise<AssemblyOperationResult> {
  const res = await post<unknown>(PATHS.ASSEMBLY_NAV_RESET);
  return unwrapOperationResult(res);
}

/**
 * Multi-select flush-assembler-cache parity (#7703, parent #4530). Mirrors
 * the incremental-approve batch shape: folders are skipped and named,
 * duplicates post once, one item failure never erases the rest of the
 * selection. The flush endpoint is global (no per-item keys), so each
 * eligible row triggers one POST and the report attributes that POST to
 * the row being flushed at the time.
 */

export interface FlushCacheItemFailure {
  id: string;
  name: string;
  status?: number;
  message: string;
}

export interface FlushCacheBatchResult {
  flushedIds: string[];
  flushedNames: string[];
  skippedFolders: string[];
  failures: FlushCacheItemFailure[];
}

function flushCacheItemLabel(item: PSPathItem): string {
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

function partitionFlushCacheSelection(
  items: readonly PSPathItem[],
): { eligible: PSPathItem[]; skippedFolders: string[] } {
  const eligible: PSPathItem[] = [];
  const skippedFolders: string[] = [];
  const seen = new Set<string>();
  for (const item of items) {
    const id = (item.id ?? "").trim();
    const key = id || `name:${flushCacheItemLabel(item)}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    if (isFolder(item)) {
      skippedFolders.push(flushCacheItemLabel(item));
      continue;
    }
    eligible.push(item);
  }
  return { eligible, skippedFolders };
}

function failureFromFlushCache(
  item: PSPathItem,
  err: unknown,
  fallbackKey: string,
): FlushCacheItemFailure {
  if (isApiError(err)) {
    return {
      id: (item.id ?? "").trim(),
      name: flushCacheItemLabel(item),
      status: err.status,
      message: `HTTP ${err.status}`,
    };
  }
  const text = err instanceof Error ? err.message : message(fallbackKey);
  return {
    id: (item.id ?? "").trim(),
    name: flushCacheItemLabel(item),
    message: text || message(fallbackKey),
  };
}

/**
 * Flush the assembler cache once per checked page or asset.
 * {@code runOne} may resolve to an {@code AssemblyOperationResult} (an
 * {@code ok: false} payload is that row's failure) or to void (the shell
 * stub, which throws on failure instead). Folders never post.
 */
export async function flushAssemblerCacheForCheckedItems(
  items: readonly PSPathItem[],
  runOne: () => Promise<AssemblyOperationResult | void> = () =>
    flushAssemblerCache(),
): Promise<FlushCacheBatchResult> {
  const plan = partitionFlushCacheSelection(items);
  const flushedIds: string[] = [];
  const flushedNames: string[] = [];
  const failures: FlushCacheItemFailure[] = [];
  for (const item of plan.eligible) {
    const id = (item.id ?? "").trim();
    if (!id) {
      failures.push({
        id,
        name: flushCacheItemLabel(item),
        message: message(EXPLORER_MSG.ACTION_FLUSH_FAILED),
      });
      continue;
    }
    try {
      const outcome = await runOne();
      if (
        outcome != null &&
        typeof outcome === "object" &&
        (outcome as AssemblyOperationResult).ok === false
      ) {
        const detail = String(
          (outcome as AssemblyOperationResult).message ?? "",
        ).trim();
        failures.push({
          id,
          name: flushCacheItemLabel(item),
          message: detail || message(EXPLORER_MSG.ACTION_FLUSH_FAILED),
        });
        continue;
      }
      flushedIds.push(id);
      flushedNames.push(flushCacheItemLabel(item));
    } catch (err: unknown) {
      failures.push(
        failureFromFlushCache(item, err, EXPLORER_MSG.ACTION_FLUSH_FAILED),
      );
    }
  }
  return { flushedIds, flushedNames, skippedFolders: plan.skippedFolders, failures };
}

/** Operator-visible per-row report with summary counts. A failure or a skipped folder is not a full-selection success. */
export function describeFlushCacheBatch(
  result: FlushCacheBatchResult,
): string | undefined {
  const parts: string[] = [];
  if (result.skippedFolders.length > 0) {
    parts.push(
      message(EXPLORER_MSG.FLUSH_CACHE_SKIPPED_FOLDERS)
        .split("{names}")
        .join(result.skippedFolders.join(", ")),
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
    parts.push(
      message(EXPLORER_MSG.FLUSH_CACHE_BATCH_INCOMPLETE)
        .split("{detail}")
        .join(detail),
    );
  }
  if (parts.length === 0) {
    return undefined;
  }
  const summary = message(EXPLORER_MSG.FLUSH_CACHE_BATCH_SUMMARY)
    .split("{flushed}")
    .join(String(result.flushedIds.length))
    .split("{skipped}")
    .join(String(result.skippedFolders.length))
    .split("{failed}")
    .join(String(result.failures.length));
  return [summary, ...parts].join(" ");
}
