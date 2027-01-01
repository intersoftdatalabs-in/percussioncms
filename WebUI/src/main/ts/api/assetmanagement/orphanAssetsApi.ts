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
 * Unused/orphan assets client (#9843, parent #8960).
 *
 * <p>Backed by the existing assetmanagement service endpoints that the legacy
 * page editor's unused-assets tray used and the modern UI never called:
 * {@code GET /services/assetmanagement/asset/unusedAssets/{pageId}} (orphan
 * asset-widget relationships left behind by widget removal or page-template
 * switches) and {@code POST .../clearOrphanAssetsWidgetRelationship}. The
 * clear call now returns structured per-item results
 * ({@code PSClearOrphanAssetsResult}) instead of silently swallowing
 * failures server-side. Wire unwrapping is wrapper/case tolerant like
 * {@code pagesApi} (the CXF/Jackson stack emits root-wrapped, capitalized
 * variants in places, and single-item lists collapse to bare objects).</p>
 *
 * <p>Clearing a relationship never deletes the asset itself. The request
 * mapping mirrors the legacy tray: {@code ownerId} is the page, {@code
 * widgetId} is the orphan summary's slot id, {@code widgetName} is the
 * asset's widget definition type, and {@code assetOrder} is {@code 0} (the
 * clear path matches on owner + asset + widget, not order). Assets whose
 * slot id is missing or non-numeric cannot be addressed by the clear
 * contract; they are reported back as {@code skipped} instead of being sent.</p>
 */

import { get, post } from "../client";
import { PATHS } from "../paths";

/** One unused/orphan asset row ({@code PSUnusedAssetSummary} wire, #9843). */
export interface UnusedAssetWire {
  id: string;
  /** Tray title built server-side (widget name or "Untitled …" label). */
  title: string;
  name?: string;
  /** Content-type label (server fallback: the raw type when unlabeled). */
  label?: string;
  /** Asset content type / widget definition type. */
  type?: string;
  icon?: string;
  /** Slot id of the orphaned widget relationship (clear-contract widgetId source). */
  widgetId?: string;
  relationshipId?: number;
  folderPaths: string[];
}

/** Per-item structured outcome of one orphan clear ({@code PSClearOrphanAssetResult}). */
export interface ClearOrphanAssetResultWire {
  assetId?: string;
  ownerId?: string;
  widgetId?: number;
  relationshipId?: number;
  success: boolean;
  error?: string;
}

/** Structured clear outcome ({@code PSClearOrphanAssetsResult}, #9843). */
export interface ClearOrphanAssetsResultWire {
  clearedCount: number;
  failedCount: number;
  results: ClearOrphanAssetResultWire[];
}

/** One {@code PSAssetWidgetRelationship} request row for the clear call. */
export interface ClearOrphanRelationshipRequest {
  ownerId: string;
  widgetId: number;
  widgetName: string;
  assetId: string;
  assetOrder: number;
  relationshipId: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function textValue(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(value);
  }
  return undefined;
}

function optionalNumber(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) {
    return Number(value);
  }
  return undefined;
}

function stringList(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.filter((row): row is string => typeof row === "string" && row.length > 0);
  }
  return typeof value === "string" && value.length > 0 ? [value] : [];
}

/** Display title for one unused asset: tray title, else name, else id. */
export function unusedAssetTitle(asset: UnusedAssetWire): string {
  return asset.title?.trim() || asset.name?.trim() || asset.id;
}

function unwrapUnusedAssetRow(row: unknown): UnusedAssetWire | null {
  const inner = asRecord(row);
  if (inner == null) {
    return null;
  }
  const id = textValue(inner.id ?? inner.Id);
  if (!id) {
    return null;
  }
  const relationshipId = optionalNumber(inner.relationshipId ?? inner.RelationshipId);
  return {
    id,
    title: textValue(inner.title ?? inner.Title) ?? "",
    name: textValue(inner.name ?? inner.Name),
    label: textValue(inner.label ?? inner.Label),
    type: textValue(inner.type ?? inner.Type),
    icon: textValue(inner.icon ?? inner.Icon),
    widgetId: textValue(inner.widgetId ?? inner.WidgetId),
    relationshipId,
    folderPaths: stringList(inner.folderPaths ?? inner.FolderPaths),
  };
}

/**
 * Unwrap a {@code GET unusedAssets/{pageId}} payload: root-wrapped
 * {@code UnusedAssetSummary} list (single item may collapse to a bare
 * object), a bare list, or a single summary row. Rows without an id are
 * dropped (they cannot be addressed by the clear contract).
 */
export function unwrapUnusedAssets(payload: unknown): UnusedAssetWire[] {
  const root = asRecord(payload);
  const wrapped = root?.UnusedAssetSummary ?? root?.unusedAssetSummary;
  const rows: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray(wrapped)
      ? wrapped
      : wrapped != null
        ? [wrapped]
        : root != null
          ? [root]
          : [];
  return rows
    .map(unwrapUnusedAssetRow)
    .filter((row): row is UnusedAssetWire => row != null);
}

/**
 * Map selected unused assets onto clear-contract relationships for {@code pageId}.
 * Assets with a blank id or a missing/non-numeric slot id are returned as
 * {@code skipped} (the server matches on a numeric widgetId, so sending them
 * could only fail); everything else is sent in one batched call.
 */
export function buildClearOrphanRelationships(
  pageId: string,
  assets: readonly UnusedAssetWire[],
): { relationships: ClearOrphanRelationshipRequest[]; skipped: UnusedAssetWire[] } {
  const relationships: ClearOrphanRelationshipRequest[] = [];
  const skipped: UnusedAssetWire[] = [];
  for (const asset of assets) {
    const widgetId = optionalNumber(asset.widgetId);
    if (!asset.id?.trim() || widgetId === undefined) {
      skipped.push(asset);
      continue;
    }
    relationships.push({
      ownerId: pageId,
      widgetId,
      widgetName: asset.type ?? "",
      assetId: asset.id,
      assetOrder: 0,
      relationshipId: asset.relationshipId ?? -1,
    });
  }
  return { relationships, skipped };
}

function unwrapClearOrphanResultRow(row: unknown): ClearOrphanAssetResultWire | null {
  const inner = asRecord(row);
  if (inner == null) {
    return null;
  }
  const successValue = inner.success ?? inner.Success ?? inner.isSuccess;
  return {
    assetId: textValue(inner.assetId ?? inner.AssetId),
    ownerId: textValue(inner.ownerId ?? inner.OwnerId),
    widgetId: optionalNumber(inner.widgetId ?? inner.WidgetId),
    relationshipId: optionalNumber(inner.relationshipId ?? inner.RelationshipId),
    success: successValue === true,
    error: textValue(inner.error ?? inner.Error),
  };
}

/** Unwrap a {@code PSClearOrphanAssetsResult} payload (wrapper/case tolerant). */
export function unwrapClearOrphanAssetsResult(payload: unknown): ClearOrphanAssetsResultWire {
  const root = asRecord(payload);
  const inner =
    asRecord(root?.ClearOrphanAssetsResult ?? root?.clearOrphanAssetsResult) ?? root ?? {};
  const rawResults = inner.results ?? inner.Results;
  // CXF/Jackson collapses a single-item list to a bare object (live-cell proven, #9843).
  const resultRows = Array.isArray(rawResults)
    ? rawResults
    : rawResults != null
      ? [rawResults]
      : [];
  const results = resultRows
    .map(unwrapClearOrphanResultRow)
    .filter((row): row is ClearOrphanAssetResultWire => row != null);
  // Trust the item rows over the counters when both are present: the server
  // derives its counts from the same rows, so any drift is wire noise.
  const clearedCount = optionalNumber(inner.clearedCount ?? inner.ClearedCount);
  const failedCount = optionalNumber(inner.failedCount ?? inner.FailedCount);
  return {
    clearedCount: clearedCount ?? results.filter((row) => row.success).length,
    failedCount: failedCount ?? results.filter((row) => !row.success).length,
    results,
  };
}

/** GET unused/orphan assets for one page (#9843). */
export async function fetchUnusedAssets(pageId: string): Promise<UnusedAssetWire[]> {
  const cleanId = (pageId ?? "").trim();
  if (!cleanId) {
    throw new Error("Page id is required");
  }
  const res = await get<unknown>(
    `${PATHS.ASSET_UNUSED}/${encodeURIComponent(cleanId)}`,
  );
  return unwrapUnusedAssets(res);
}

/**
 * Clear the orphan relationships for the selected assets (#9843). Returns the
 * structured per-item server result plus any assets that were skipped locally
 * because their slot id cannot be addressed by the clear contract. When every
 * selected asset is skipped no request is sent.
 */
export async function clearOrphanAssetRelationships(
  pageId: string,
  assets: readonly UnusedAssetWire[],
): Promise<{ result: ClearOrphanAssetsResultWire; skipped: UnusedAssetWire[] }> {
  const cleanId = (pageId ?? "").trim();
  if (!cleanId) {
    throw new Error("Page id is required");
  }
  const { relationships, skipped } = buildClearOrphanRelationships(cleanId, assets);
  if (relationships.length === 0) {
    return {
      result: { clearedCount: 0, failedCount: 0, results: [] },
      skipped,
    };
  }
  const res = await post<unknown>(PATHS.ASSET_CLEAR_ORPHAN_RELATIONSHIPS, {
    OrphanAssetsSummary: { assetWidgetRelationship: relationships },
  });
  return { result: unwrapClearOrphanAssetsResult(res), skipped };
}
