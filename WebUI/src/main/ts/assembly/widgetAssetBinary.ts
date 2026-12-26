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
 * Widget-asset inline binary/image upload helpers for the Visual Canvas
 * (spec 998 FR-010, #9197).
 *
 * <p>The visual Layout mode reuses the public itemmanagement editor binary
 * contract ({@code PUT /services/itemmanagement/item/binary/{id}/{field}},
 * {@code itemBinaryApi.uploadItemEditorBinary}) and the existing content-type
 * catalog ({@code classifyEditorControl}) to discover which asset fields can
 * take an image or file upload. This module keeps the pure decisions —
 * binary-field discovery, asset-wire unwrapping, checkout locking, and the
 * client-side NUL / size / image-type validation that mirrors
 * {@code PSItemEditorBinarySupport} — testable without React or network.</p>
 */

import type { ContentTypeFieldSummary } from "../api/developer/types";
import type { PageWidgetWire } from "../api/pages/pagesApi";
import { classifyEditorControl } from "../editor/controlKinds";
import { isImageFile } from "../editor/editorBinary";
import { pickedFileNameContainsNul } from "../editor/fileField";

/** Mirror of {@code PSItemEditorBinarySupport.MAX_EDITOR_BINARY_BYTES} (50 MiB). */
export const MAX_WIDGET_ASSET_BINARY_BYTES = 50 * 1024 * 1024;

export type WidgetAssetBinaryKind = "image" | "file";

/** One asset field that accepts an inline binary/image upload. */
export interface WidgetAssetBinaryField {
  name: string;
  label: string;
  kind: WidgetAssetBinaryKind;
}

/** Resolved widget asset binary target loaded when the author opens upload. */
export interface ResolvedWidgetAssetBinary {
  assetId: string;
  checkoutUser: string;
  binaryFields: WidgetAssetBinaryField[];
}

/** Client-side pre-upload validation outcome ({@code null} = valid). */
export type WidgetAssetBinaryValidation =
  | "nul"
  | "tooLarge"
  | "notImage"
  | null;

const SIBLING_BINARY_FIELD =
  /_(?:filename|ext|type|mime|size|width|height|alt)$/i;

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function textField(
  record: Record<string, unknown> | null,
  ...keys: string[]
): string {
  if (record == null) {
    return "";
  }
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim() !== "") {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

/** The raw widget asset record, or {@code null} when the widget carries none. */
export function widgetAssetRecord(
  widget: PageWidgetWire,
): Record<string, unknown> | null {
  const asset = widget?.asset;
  if (asset == null || typeof asset !== "object" || Array.isArray(asset)) {
    return null;
  }
  return asRecord(asset);
}

/** Asset item id from the widget wire ({@code asset.id}), or "" when omitted. */
export function widgetAssetIdOf(widget: PageWidgetWire): string {
  return textField(widgetAssetRecord(widget), "id", "Id", "assetId", "AssetId");
}

/** Asset content-type name from the widget wire ({@code asset.type}), or "". */
export function widgetAssetTypeOf(widget: PageWidgetWire): string {
  return textField(widgetAssetRecord(widget), "type", "Type");
}

/**
 * Checkout owner named on the asset wire's workflow block, or "". Shared
 * assets carry {@code asset.workflow}; local assets may omit it until the
 * editor fields read supplies {@code checkoutUser}.
 */
export function widgetAssetCheckoutUser(widget: PageWidgetWire): string {
  const asset = widgetAssetRecord(widget);
  const workflow = asRecord(asset?.workflow ?? asset?.Workflow);
  return textField(
    workflow,
    "checkedOutUser",
    "CheckedOutUser",
    "checkoutUser",
    "CheckoutUser",
  );
}

/**
 * True when a named checkout owner differs from the signed-in session user.
 * Unknown session (blank) never pre-blocks: the server still enforces the
 * lock on upload (HTTP 403).
 */
export function widgetAssetLockedByOther(
  checkoutUser: string | undefined | null,
  currentUser: string | undefined | null,
): boolean {
  const lock = String(checkoutUser ?? "").trim();
  const session = String(currentUser ?? "").trim();
  if (!lock || !session) {
    return false;
  }
  return lock.toLowerCase() !== session.toLowerCase();
}

/**
 * Image/file fields on an asset content type that accept an inline binary
 * upload, in catalog order. Read-only rows, system-hidden rows, and sibling
 * helper fields ({@code *_filename}, {@code *_size}, ...) are excluded.
 */
export function widgetAssetBinaryFields(
  schemaFields: readonly ContentTypeFieldSummary[] | undefined | null,
): WidgetAssetBinaryField[] {
  if (!Array.isArray(schemaFields)) {
    return [];
  }
  const out: WidgetAssetBinaryField[] = [];
  const seen = new Set<string>();
  for (const schema of schemaFields) {
    const name = String(schema?.name ?? "").trim();
    if (!name || seen.has(name) || schema?.readOnly === true) {
      continue;
    }
    if (SIBLING_BINARY_FIELD.test(name)) {
      continue;
    }
    const kind = classifyEditorControl(schema, name);
    if (kind !== "image" && kind !== "file") {
      continue;
    }
    seen.add(name);
    out.push({
      name,
      label: String(schema?.label ?? "").trim() || name,
      kind,
    });
  }
  return out;
}

/** File input {@code accept} token for a binary image or file field. */
export function widgetAssetBinaryAccept(
  kind: WidgetAssetBinaryKind,
): string | undefined {
  return kind === "image" ? "image/*" : undefined;
}

/**
 * Client-side validation before the binary PUT: refuses a NUL filename, a
 * payload over the server's 50 MiB limit, and a non-image pick for an image
 * field. Mirrors {@code PSItemEditorBinarySupport.requireImagePayload}.
 */
export function validateWidgetAssetBinaryFile(
  file: File | null | undefined,
  kind: WidgetAssetBinaryKind,
): WidgetAssetBinaryValidation {
  if (!file) {
    return null;
  }
  if (pickedFileNameContainsNul(file)) {
    return "nul";
  }
  const size = typeof file.size === "number" ? file.size : 0;
  if (size > MAX_WIDGET_ASSET_BINARY_BYTES) {
    return "tooLarge";
  }
  if (kind === "image" && !isImageFile(file)) {
    return "notImage";
  }
  return null;
}
