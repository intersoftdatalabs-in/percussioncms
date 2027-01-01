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
 * Server-authoritative asset-widget drop criteria client (#9844, parent
 * #8960).
 *
 * <p>Wraps {@code GET /assetmanagement/asset/assetWidgetDropCriteria/
 * {id}/{isPage}} ({@code PSAssetRestService#getAssetWidgetDropCriteria}):
 * for one page ({@code isPage=true}) or template ({@code false}) the
 * server enumerates every widget instance on the owner with the asset
 * content types its widget definition accepts
 * ({@code PSWidgetAssetRelationshipService#getWidgetAssetCriteriaForPage}
 * / {@code ...ForTemplate} → {@code PSAssetDropCriteria}). The Assembly
 * editor consults this list before placing a dragged/picked shared
 * asset, so placement is authorized by the server-side widget
 * definitions instead of the client's alphanumeric token heuristic
 * alone; callers fail closed when the lookup cannot complete.</p>
 *
 * <p>Wire types mirror {@code PSAssetDropCriteria}: Jackson emits
 * camel-case keys under an {@code AssetDropCriteria} root, and the CXF
 * stack may also return a bare JSON array or capitalized variants, so
 * the unwrapper tolerates all three shapes (peer:
 * {@code pagesApi.unwrapPageLayoutStyleOverrides}, and the legacy AA
 * {@code PercTemplateService.getAssetDropCriteria} parser).</p>
 */

import { get } from "./client";
import { PATHS } from "./paths";

/** One widget instance's server drop criteria ({@code PSAssetDropCriteria} wire). */
export interface AssetDropCriteriaWire {
  /** Owning page/template id the criteria were computed for. */
  ownerId?: string;
  /** Widget instance id on the owner. */
  widgetId?: string;
  /** Widget instance name, when the instance carries one. */
  widgetName?: string;
  /** Asset content types the widget definition accepts (e.g. {@code percImageAsset}). */
  supportedCtypes?: string[];
  appendSupport?: boolean;
  multiItemSupport?: boolean;
  /** True when the widget already carries a linked asset. */
  existingAsset?: boolean;
  /** True when the linked asset is shared (vs. local to the owner). */
  assetShared?: boolean;
  relationshipId?: number;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function optionalText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 ? value : undefined;
}

function optionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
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

/** Non-blank string list from an unknown wire value; anything else reads as empty. */
function stringList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const rows: string[] = [];
  for (const entry of value) {
    if (typeof entry === "string" && entry.trim()) {
      rows.push(entry.trim());
    }
  }
  return rows;
}

/** Unwrap one {@code AssetDropCriteria} row (wrapper/case tolerant). */
export function unwrapAssetDropCriteria(payload: unknown): AssetDropCriteriaWire {
  const inner = asRecord(payload) ?? {};
  const supportedCtypes = stringList(
    inner.supportedCtypes ?? inner.SupportedCtypes ?? inner.supportedContentTypes,
  );
  return {
    ownerId: optionalText(inner.ownerId ?? inner.OwnerId),
    widgetId: optionalText(inner.widgetId ?? inner.WidgetId),
    widgetName: optionalText(inner.widgetName ?? inner.WidgetName),
    ...(supportedCtypes.length > 0 ? { supportedCtypes } : {}),
    appendSupport: optionalBoolean(inner.appendSupport ?? inner.AppendSupport),
    multiItemSupport: optionalBoolean(
      inner.multiItemSupport ?? inner.MultiItemSupport,
    ),
    existingAsset: optionalBoolean(inner.existingAsset ?? inner.ExistingAsset),
    assetShared: optionalBoolean(inner.assetShared ?? inner.AssetShared),
    relationshipId: optionalNumber(
      inner.relationshipId ?? inner.RelationshipId,
    ),
  };
}

/**
 * Unwrap a drop-criteria list payload: a bare JSON array, an
 * {@code AssetDropCriteria}-rooted object (the
 * {@code PSAssetDropCriteriaList} Jackson root name, camel or Pascal),
 * or anything else (reads as an empty list — a successful-but-empty
 * server answer authorizes no placement; transport failures surface as
 * a rejected fetch instead, which callers treat as lookup-failed).
 */
export function unwrapAssetDropCriteriaList(
  payload: unknown,
): AssetDropCriteriaWire[] {
  let rows: unknown[] = [];
  if (Array.isArray(payload)) {
    rows = payload;
  } else {
    const root = asRecord(payload);
    if (root != null) {
      const inner =
        root.AssetDropCriteria ??
        root.assetDropCriteria ??
        root.AssetWidgetDropCriteria ??
        root.assetWidgetDropCriteria;
      if (Array.isArray(inner)) {
        rows = inner;
      }
    }
  }
  return rows.map((row) => unwrapAssetDropCriteria(row));
}

/**
 * GET the server drop criteria for one page/template owner (#9844).
 * Rejects on transport/HTTP failure so the caller can fail closed;
 * a resolved empty list means the server authorizes no asset type.
 */
export async function fetchAssetWidgetDropCriteria(
  ownerId: number | string,
  isPage: boolean,
): Promise<AssetDropCriteriaWire[]> {
  const res = await get<unknown>(
    `${PATHS.ASSET_WIDGET_DROP_CRITERIA}/${encodeURIComponent(String(ownerId))}/${isPage ? "true" : "false"}`,
  );
  return unwrapAssetDropCriteriaList(res);
}
