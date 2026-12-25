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
 * Shared-asset drag payload between the Content Browser / Explorer detail
 * list and the visual page editor (spec 998 Phase 4, T020 / #8969, FR-010).
 *
 * <p>Detail-list rows are already draggable for in-explorer move/copy
 * (#8110); a row that represents a shared asset (a non-folder item under
 * the CMS logical {@code Assets/} root) additionally carries this payload
 * under {@link SHARED_ASSET_DRAG_MIME} so an assembly region can accept a
 * drop and place the asset. Paths here are CMS logical repository paths
 * (URL-style {@code /} on every platform), never OS filesystem joins.
 * Parsing fails closed: malformed JSON, a non-assets path, or a blank name
 * yields {@code null} and the drop target refuses the placement.
 */

/** MIME type carrying the JSON shared-asset drag payload. */
export const SHARED_ASSET_DRAG_MIME = "application/x-perc-shared-asset";

/** One shared asset being dragged from the content browser onto a page region. */
export interface SharedAssetDragPayload {
  /** Server item id of the shared asset, when the row carries one. */
  assetId?: string;
  /** CMS logical asset path without a leading slash, e.g. {@code Assets/SiteA/hero.jpg}. */
  assetPath: string;
  /** Display/asset name (last path segment when the row carries none). */
  name: string;
  /** Content type name of the asset (e.g. {@code percImageAsset}), when known. */
  type?: string;
}

/** Minimal structural view of a detail-list row item. */
export interface SharedAssetDragItem {
  id?: string | null;
  path?: string | null;
  name?: string | null;
  type?: string | null;
  category?: string | null;
}

/**
 * True when {@code path} is a CMS logical path under the shared-assets
 * root: an optional leading slash, then {@code Assets/} (case-insensitive)
 * plus at least one further segment. A bare {@code Assets} folder and
 * paths outside the root are not shared assets.
 */
export function isSharedAssetPath(path: string | null | undefined): boolean {
  const normalized = normalizeAssetPath(path);
  if (!normalized) {
    return false;
  }
  const segments = normalized.split("/").filter((segment) => segment.length > 0);
  return segments.length >= 2 && segments[0].toLowerCase() === "assets";
}

/** Normalizes a CMS logical path for payload use: trimmed, no leading slash. */
export function normalizeAssetPath(path: string | null | undefined): string {
  return String(path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/^\/+/, "");
}

function isFolderItem(item: SharedAssetDragItem): boolean {
  const type = String(item.type ?? "").trim().toLowerCase();
  const category = String(item.category ?? "").trim().toLowerCase();
  if (type === "folder" || type === "fsfolder" || category === "folder") {
    return true;
  }
  return String(item.path ?? "").trim().endsWith("/");
}

/**
 * Builds the drag payload for a detail-list row, or {@code null} when the
 * row is not a placeable shared asset (folder, or outside {@code Assets/}).
 */
export function sharedAssetDragPayloadForItem(
  item: SharedAssetDragItem | null | undefined,
): SharedAssetDragPayload | null {
  if (item == null || isFolderItem(item)) {
    return null;
  }
  const assetPath = normalizeAssetPath(item.path);
  if (!isSharedAssetPath(assetPath)) {
    return null;
  }
  const lastSegment = assetPath.split("/").filter(Boolean).pop() ?? "";
  const name = String(item.name ?? "").trim() || lastSegment;
  if (!name) {
    return null;
  }
  const assetId = String(item.id ?? "").trim() || undefined;
  const type = String(item.type ?? "").trim() || undefined;
  return {
    ...(assetId ? { assetId } : {}),
    assetPath,
    name,
    ...(type ? { type } : {}),
  };
}

/** Serializes a payload for {@code DataTransfer.setData}. */
export function serializeSharedAssetDrag(payload: SharedAssetDragPayload): string {
  return JSON.stringify(payload);
}

/**
 * Parses a dropped payload fail-closed. Returns {@code null} for malformed
 * JSON, a non-assets path, or a missing name (falling back to the last
 * path segment), so a foreign drag can never place a bogus asset.
 */
export function parseSharedAssetDrag(text: string | null | undefined): SharedAssetDragPayload | null {
  if (!text || !String(text).trim()) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const assetPath = normalizeAssetPath(
    typeof record.assetPath === "string" ? record.assetPath : null,
  );
  if (!isSharedAssetPath(assetPath)) {
    return null;
  }
  const lastSegment = assetPath.split("/").filter(Boolean).pop() ?? "";
  const name =
    (typeof record.name === "string" ? record.name.trim() : "") || lastSegment;
  if (!name) {
    return null;
  }
  const assetId =
    typeof record.assetId === "string" && record.assetId.trim()
      ? record.assetId.trim()
      : undefined;
  const type =
    typeof record.type === "string" && record.type.trim() ? record.type.trim() : undefined;
  return {
    ...(assetId ? { assetId } : {}),
    assetPath,
    name,
    ...(type ? { type } : {}),
  };
}

/** Folder portion of a payload asset path (CMS logical form, e.g. {@code Assets/SiteA}). */
export function sharedAssetFolderPath(payload: SharedAssetDragPayload): string {
  const segments = payload.assetPath.split("/").filter(Boolean);
  return segments.slice(0, -1).join("/");
}
