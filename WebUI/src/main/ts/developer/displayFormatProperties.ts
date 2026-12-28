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
 * Pure helpers for the format-level key/value {@code properties} editor and the
 * {@code invalidFolderFieldNames} warning (#9409, parent #1690).
 *
 * The wire {@code properties} list also carries managed rows that structured fields own
 * (allowed communities, default sort, usage flags). Those rows are read-only here: the editor
 * shows only the custom subset, and the adaptor ignores managed rows on write (see
 * {@code DisplayFormatAdaptor.applyDisplayFormatProperties}).
 */
import type {
  DisplayFormat,
  DisplayFormatProperty,
} from "../api/developer/types";

/**
 * Lowercase native property names managed through structured REST fields: communities
 * ({@code sys_community}), default sort ({@code sortColumn} / {@code sortDirection}), and usage
 * flags ({@code folders}, {@code ViewsAndSearches}, {@code RelatedContent}).
 */
export const MANAGED_DISPLAY_FORMAT_PROPERTY_NAMES: ReadonlySet<string> = new Set([
  "sys_community",
  "sortcolumn",
  "sortdirection",
  "folders",
  "viewsandsearches",
  "relatedcontent",
]);

export function isManagedDisplayFormatPropertyName(
  name: string | null | undefined,
): boolean {
  if (name == null) {
    return false;
  }
  return MANAGED_DISPLAY_FORMAT_PROPERTY_NAMES.has(name.trim().toLowerCase());
}

/**
 * Normalize the wire {@code properties} shapes (plain array, single object, or JAXB-wrapped
 * {@code {DisplayFormatProperty: …}}) into a flat list, dropping rows without a usable name.
 */
export function normalizeDisplayFormatProperties(
  properties: DisplayFormat["properties"],
): DisplayFormatProperty[] {
  if (properties == null) {
    return [];
  }
  if (Array.isArray(properties)) {
    return properties.filter(
      (row): row is DisplayFormatProperty =>
        row != null && typeof row === "object" && Boolean(row.propertyName?.trim()),
    );
  }
  if (typeof properties !== "object") {
    return [];
  }
  const record = properties as Record<string, unknown>;
  const wrapped = record.DisplayFormatProperty;
  if (wrapped != null) {
    return normalizeDisplayFormatProperties(
      wrapped as DisplayFormatProperty | DisplayFormatProperty[],
    );
  }
  if ("propertyName" in record || "propertyValue" in record) {
    const row = properties as DisplayFormatProperty;
    return row.propertyName?.trim() ? [row] : [];
  }
  return [];
}

/** Custom (non-managed) properties the key/value editor may add, edit, and remove. */
export function editableDisplayFormatProperties(
  properties: DisplayFormat["properties"],
): DisplayFormatProperty[] {
  return normalizeDisplayFormatProperties(properties).filter(
    (row) => !isManagedDisplayFormatPropertyName(row.propertyName),
  );
}

/**
 * Display text for one property row: the single {@code propertyValue}, or the multi-valued
 * {@code propertyValues} joined for display. Editing the text of a multi-valued row converts it
 * to a single value (the panel clears {@code propertyValues} on edit); leaving it untouched
 * keeps {@code propertyValues} intact on save.
 */
export function displayFormatPropertyValueText(
  row: DisplayFormatProperty | undefined | null,
): string {
  if (row == null) {
    return "";
  }
  if (row.propertyValue != null) {
    return row.propertyValue;
  }
  return (row.propertyValues ?? []).join(", ");
}

function propertySignature(row: DisplayFormatProperty): string {
  const name = (row.propertyName ?? "").trim().toLowerCase();
  const values =
    row.propertyValues != null && row.propertyValues.length > 0
      ? row.propertyValues.join("\u0001")
      : (row.propertyValue ?? "");
  return `${name}\u0000${values}`;
}

/** Order-insensitive equality over editable property rows, for dirty detection. */
export function displayFormatPropertiesEqual(
  a: DisplayFormatProperty[],
  b: DisplayFormatProperty[],
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  const left = a.map(propertySignature).sort();
  const right = b.map(propertySignature).sort();
  return left.every((signature, i) => signature === right[i]);
}

/**
 * Editor rows are valid when every row has a non-blank, non-managed name and a non-blank value,
 * with no duplicate names (case-insensitive) — mirroring the server 400 rules.
 */
export function isValidDisplayFormatProperties(
  rows: DisplayFormatProperty[],
): boolean {
  const seen = new Set<string>();
  for (const row of rows) {
    const name = (row.propertyName ?? "").trim();
    if (!name || isManagedDisplayFormatPropertyName(name)) {
      return false;
    }
    if (!displayFormatPropertyValueText(row).trim()) {
      return false;
    }
    const key = name.toLowerCase();
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
  }
  return true;
}

/**
 * Build the wire rows for a {@code properties} write: names trimmed, managed rows dropped
 * defensively, multi-valued rows kept multi-valued while their text is untouched. Callers gate
 * on {@link isValidDisplayFormatProperties} before sending.
 */
export function toDisplayFormatPropertiesWrite(
  rows: DisplayFormatProperty[],
): DisplayFormatProperty[] {
  const write: DisplayFormatProperty[] = [];
  for (const row of rows) {
    const name = (row.propertyName ?? "").trim();
    if (!name || isManagedDisplayFormatPropertyName(name)) {
      continue;
    }
    const entry: DisplayFormatProperty = { propertyName: name };
    if (row.propertyValues != null && row.propertyValues.length > 0 && row.propertyValue == null) {
      entry.propertyValues = [...row.propertyValues];
    } else {
      entry.propertyValue = displayFormatPropertyValueText(row);
    }
    if (row.description) {
      entry.description = row.description;
    }
    write.push(entry);
  }
  return write;
}

/** Parse the server comma-separated {@code invalidFolderFieldNames} string into field names. */
export function parseInvalidFolderFieldNames(
  raw: string | null | undefined,
): string[] {
  if (raw == null) {
    return [];
  }
  return raw
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name.length > 0);
}

/**
 * The invalid-folder warning shows when the format is valid for folders and the server reported
 * invalid folder field names. {@code validForFolder} is the panel draft flag (initialized from
 * the loaded format), so toggling Folders on previews the warning before save.
 */
export function shouldShowInvalidFolderWarning(
  validForFolder: boolean,
  rawInvalidFolderFieldNames: string | null | undefined,
): boolean {
  return validForFolder && parseInvalidFolderFieldNames(rawInvalidFolderFieldNames).length > 0;
}
