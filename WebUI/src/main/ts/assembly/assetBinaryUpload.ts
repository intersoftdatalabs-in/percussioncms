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
 * Inline widget-asset binary/image upload helpers for the visual canvas
 * (spec 998 FR-010, follow-up #9197).
 *
 * <p>Layout mode lists page widgets whose wire {@code asset} may be a local or
 * shared CMS asset item. Binary/image assets expose their stored file through
 * the existing item editor binary API ({@code editor/itemBinaryApi.ts}, whose
 * field-name/type validation and 50 MiB limit live server-side in
 * {@code PSItemEditorBinarySupport}). These helpers resolve the binary upload
 * target fail-closed from the widget wire, validate the picked file with the
 * same client gates as the Content Editor ({@code editorBinary.isImageFile},
 * NUL filename refusal, 50 MiB limit), and map failures to the shipped editor
 * / assembly messages. No server call is made here.</p>
 */

import type { PageWidgetWire } from "../api/pages/pagesApi";
import { editorBinaryErrorReason, isImageFile } from "../editor/editorBinary";
import { pickedFileNameContainsNul } from "../editor/fileField";
import { EDITOR_MSG } from "../editor/messages";
import { message } from "../i18n/message";
import { ASSEMBLY_MSG } from "./messages";

/** Server binary field name for image assets ({@code percImageAsset}). */
export const ASSET_BINARY_IMAGE_FIELD = "img";
/** Server binary field name for file assets ({@code percFileAsset}). */
export const ASSET_BINARY_FILE_FIELD = "item_file_attachment";
/** Mirrors {@code PSItemEditorBinarySupport.MAX_EDITOR_BINARY_BYTES} (50 MiB). */
export const ASSET_BINARY_MAX_BYTES = 50 * 1024 * 1024;

export type AssetBinaryKind = "image" | "file";

export interface AssetBinaryTarget {
  /** CMS content id (numeric or legacy form) accepted by the binary endpoint. */
  assetId: string;
  /** Binary field name on the asset item. */
  field: string;
  kind: AssetBinaryKind;
}

/** Client-side refusal reasons before any binary PUT is attempted. */
export type AssetBinaryValidation =
  | "empty"
  | "file_name_nul"
  | "too_large"
  | "image_required";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function readText(
  record: Record<string, unknown>,
  ...keys: string[]
): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === "string" && value.trim()) {
      return value.trim();
    }
    if (typeof value === "number" && Number.isFinite(value)) {
      return String(value);
    }
  }
  return "";
}

function assetFieldNames(asset: Record<string, unknown>): Set<string> {
  const names = new Set<string>();
  const fields = asset.fields;
  if (Array.isArray(fields)) {
    for (const row of fields) {
      const record = asRecord(row);
      if (record == null) {
        continue;
      }
      const name = readText(record, "name", "Name").toLowerCase();
      if (name) {
        names.add(name);
      }
    }
  } else {
    const record = asRecord(fields);
    if (record != null) {
      for (const key of Object.keys(record)) {
        const name = key.trim().toLowerCase();
        if (name) {
          names.add(name);
        }
      }
    }
  }
  return names;
}

function hasImageBinaryField(names: ReadonlySet<string>): boolean {
  for (const name of names) {
    if (name === ASSET_BINARY_IMAGE_FIELD || name.startsWith("img_")) {
      return true;
    }
  }
  return false;
}

function hasFileBinaryField(names: ReadonlySet<string>): boolean {
  for (const name of names) {
    if (
      name === ASSET_BINARY_FILE_FIELD ||
      name.startsWith(`${ASSET_BINARY_FILE_FIELD}_`)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Binary kind of a widget's asset, or {@code null} when the asset carries no
 * supported binary field. The wire asset type wins ({@code percImageAsset} /
 * {@code percFileAsset}); without a type, the asset fields decide, and an
 * unknown non-binary asset fails closed.
 */
export function assetBinaryKind(widget: PageWidgetWire): AssetBinaryKind | null {
  const asset = asRecord(widget.asset);
  if (asset == null) {
    return null;
  }
  const type = readText(asset, "type", "Type").toLowerCase();
  if (type.includes("image")) {
    return "image";
  }
  if (type.includes("file")) {
    return "file";
  }
  const names = assetFieldNames(asset);
  if (hasImageBinaryField(names)) {
    return "image";
  }
  if (hasFileBinaryField(names)) {
    return "file";
  }
  return null;
}

/**
 * Upload target for one widget asset, or {@code null} when the widget carries
 * no addressable binary asset. An asset without a content id cannot be sent
 * to the item binary endpoint, so it fails closed (no upload control).
 */
export function assetBinaryUploadTarget(
  widget: PageWidgetWire,
): AssetBinaryTarget | null {
  const asset = asRecord(widget.asset);
  if (asset == null) {
    return null;
  }
  const assetId = readText(asset, "id", "Id", "assetId", "AssetId");
  if (!assetId) {
    return null;
  }
  const kind = assetBinaryKind(widget);
  if (kind == null) {
    return null;
  }
  return {
    assetId,
    field:
      kind === "image" ? ASSET_BINARY_IMAGE_FIELD : ASSET_BINARY_FILE_FIELD,
    kind,
  };
}

/**
 * Client gate on the picked file, mirroring the server/Content Editor rules:
 * image assets accept image files only, no file may exceed the server 50 MiB
 * limit, and a file name containing a NUL cannot be saved.
 */
export function validateAssetBinaryFile(
  target: AssetBinaryTarget,
  file: File | null | undefined,
): AssetBinaryValidation | null {
  if (file == null) {
    return "empty";
  }
  if (pickedFileNameContainsNul(file)) {
    return "file_name_nul";
  }
  const size = typeof file.size === "number" ? file.size : 0;
  if (size > ASSET_BINARY_MAX_BYTES) {
    return "too_large";
  }
  if (target.kind === "image" && !isImageFile(file)) {
    return "image_required";
  }
  return null;
}

/** Localized inline message for a client-side validation refusal. */
export function assetBinaryValidationMessage(
  violation: AssetBinaryValidation,
  kind: AssetBinaryKind,
): string {
  switch (violation) {
    case "too_large":
      return message(ASSEMBLY_MSG.ASSET_BINARY_TOO_LARGE);
    case "image_required":
      return message(ASSEMBLY_MSG.ASSET_BINARY_INVALID_IMAGE);
    case "file_name_nul":
      return message(kind === "image" ? EDITOR_MSG.IMAGE_NUL : EDITOR_MSG.FILE_NUL);
    case "empty":
    default:
      return message(ASSEMBLY_MSG.ASSET_BINARY_EMPTY);
  }
}

/**
 * Localized inline message for a failed binary PUT, using the same
 * status-to-reason mapping as the Content Editor ({@code editorBinaryErrorReason}).
 */
export function assetBinaryUploadErrorMessage(
  err: unknown,
  kind: AssetBinaryKind,
): string {
  const reason = editorBinaryErrorReason(err);
  if (kind === "image") {
    if (reason === "forbidden") {
      return message(EDITOR_MSG.IMAGE_FORBIDDEN);
    }
    if (reason === "tooLarge") {
      return message(EDITOR_MSG.IMAGE_TOO_LARGE);
    }
    if (reason === "badRequest") {
      return message(EDITOR_MSG.IMAGE_BAD_REQUEST);
    }
    if (reason === "conflict") {
      return message(EDITOR_MSG.IMAGE_CONFLICT);
    }
    return message(ASSEMBLY_MSG.ASSET_BINARY_FAILED);
  }
  if (reason === "forbidden") {
    return message(EDITOR_MSG.FILE_FORBIDDEN);
  }
  if (reason === "tooLarge") {
    return message(EDITOR_MSG.FILE_TOO_LARGE);
  }
  if (reason === "badRequest") {
    return message(EDITOR_MSG.FILE_BAD_REQUEST);
  }
  if (reason === "conflict") {
    return message(EDITOR_MSG.FILE_CONFLICT);
  }
  return message(ASSEMBLY_MSG.ASSET_BINARY_FAILED);
}

/**
 * True when the page is checked out to another user, so inline asset
 * uploads are disabled. A blank checkout user means nobody holds the lock
 * (the binary endpoint still enforces its own 403 lock gate server-side).
 * When a checkout is held and we cannot prove it is the session user (for
 * example the checkout POST failed with 409 because another user holds it),
 * fail closed and treat the page as locked.
 */
export function assetBinaryUploadLocked(
  checkoutUser: string | null | undefined,
  checkedOutToSelf: boolean,
): boolean {
  return String(checkoutUser ?? "").trim().length > 0 && !checkedOutToSelf;
}
