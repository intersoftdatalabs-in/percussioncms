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
 * Pure helpers for the Page Visual Editor chrome (spec 998 Phase 3, T016 /
 * #8968).
 *
 * <p>The Active Assembly host wires the shared {@code EditorPageMetadataPanel}
 * into its chrome for {@code percPage} items. That panel consumes
 * {@code EditorFieldRow} groups ({@code groupPageMetadataRows}), while the
 * assembly host's save pipeline persists {@code OverlayFieldEdit} rows
 * through the same itemmanagement fields PUT. This module keeps the mapping
 * between the two pure and testable: page metadata row selection, dirty/edit
 * derivation, draft restore patching, and the required/NUL refusal gate.</p>
 */

import type { ContentTypeFieldSummary } from "../api/developer/types";
import {
  mergeEditorRows,
  type EditorFieldRow,
} from "../editor/controlKinds";
import {
  PAGE_METADATA_GROUP_DEFS,
  groupPageMetadataRows,
  type PageMetadataSection,
} from "../editor/editorPageMetadata";
import type { ItemEditorFields } from "../editor/itemFieldsApi";
import {
  htmlContainsUnsafeMarkup,
  yesNoText,
  type OverlayFieldEdit,
} from "./overlayFields";

const METADATA_GROUP_FIELD_NAMES: ReadonlySet<string> = new Set(
  PAGE_METADATA_GROUP_DEFS.flatMap((def) =>
    def.fieldNames.map((name) => name.trim().toLowerCase()),
  ),
);

/** True when {@code name} belongs to a classic page-metadata group. */
export function isPageMetadataFieldName(name: string): boolean {
  return METADATA_GROUP_FIELD_NAMES.has(name.trim().toLowerCase());
}

/**
 * Canonical yes-no for the metadata select: {@code yes}/{@code no}/{@code ""}
 * from the shared {@link yesNoText}, with legacy boolean spellings
 * ({@code true}/{@code false}/numeric flags) mapped so the select shows the
 * stored value instead of falling back to its blank option.
 */
function canonicalYesNo(value: string): string {
  const canonical = yesNoText(value);
  if (canonical != null) {
    return canonical;
  }
  const lower = value.trim().toLowerCase();
  if (lower === "true" || lower === "1" || lower === "on") {
    return "yes";
  }
  if (lower === "false" || lower === "0" || lower === "off") {
    return "no";
  }
  return value;
}

export interface PageMetadataPanelModel {
  rows: EditorFieldRow[];
  sections: PageMetadataSection[];
  ungrouped: EditorFieldRow[];
}

/**
 * Page-metadata rows for {@code EditorPageMetadataPanel}: the payload's
 * group-member fields merged with the content-type schema, with yes-no
 * values canonicalized to {@code yes}/{@code no} so the panel select and the
 * dirty comparison agree with the itemmanagement boolean contract.
 */
export function buildPageMetadataPanel(
  payload: ItemEditorFields | null | undefined,
  schemaFields: readonly ContentTypeFieldSummary[],
): PageMetadataPanelModel {
  if (payload == null) {
    return { rows: [], sections: [], ungrouped: [] };
  }
  const rows = mergeEditorRows(payload, [...schemaFields])
    .filter((row) => isPageMetadataFieldName(row.name))
    .map((row) =>
      row.kind === "yesno"
        ? { ...row, value: canonicalYesNo(row.value) }
        : row,
    );
  const grouped = groupPageMetadataRows(rows);
  return { rows, ...grouped };
}

/** Metadata field names whose draft value differs from the loaded value. */
export function metadataDirtyFieldNames(
  rows: readonly EditorFieldRow[],
  draft: Readonly<Record<string, string>>,
): string[] {
  const out: string[] = [];
  for (const row of rows) {
    if (!Object.prototype.hasOwnProperty.call(draft, row.name)) {
      continue;
    }
    if ((draft[row.name] ?? "") !== row.value) {
      out.push(row.name);
    }
  }
  return out;
}

/** Item-field {@code dataType} for a metadata row, matching the overlay edit wire. */
function metadataEditDataType(row: EditorFieldRow): string | undefined {
  switch (row.kind) {
    case "yesno":
      return "boolean";
    case "link":
      return "link";
    case "date":
      return "date";
    case "datetime":
      return "datetime";
    case "keyword":
      return "keyword";
    case "number":
      return row.numericInteger === false ? "float" : "integer";
    default:
      return undefined;
  }
}

/**
 * Item-field edits for the dirty metadata draft rows. Typed kinds carry the
 * same {@code dataType} the overlay edits send ({@code boolean} for yes-no,
 * {@code date}/{@code datetime}, {@code link}, {@code keyword}, integer or
 * float for numbers) so the server stores the typed value.
 */
export function metadataFieldEdits(
  contentId: number | null,
  rows: readonly EditorFieldRow[],
  draft: Readonly<Record<string, string>>,
): OverlayFieldEdit[] {
  if (contentId == null) {
    return [];
  }
  const out: OverlayFieldEdit[] = [];
  for (const row of rows) {
    if (!Object.prototype.hasOwnProperty.call(draft, row.name)) {
      continue;
    }
    const value = draft[row.name] ?? "";
    if (value === row.value) {
      continue;
    }
    const dataType = metadataEditDataType(row);
    out.push({
      contentId: String(contentId),
      name: row.name,
      value,
      ...(dataType != null ? { dataType } : {}),
    });
  }
  return out;
}

export interface MetadataValidationIssue {
  name: string;
  reason: "required" | "nul" | "unsafe";
  kind: EditorFieldRow["kind"];
}

/**
 * Refuse-before-PUT gate for the metadata draft: an edited value carrying a
 * NUL, or a required field edited to blank/whitespace, blocks the save.
 * Untouched rows are not re-validated so an unrelated save cannot be
 * blocked by a pre-existing blank field.
 */
export function validateMetadataDraft(
  rows: readonly EditorFieldRow[],
  draft: Readonly<Record<string, string>>,
): MetadataValidationIssue[] {
  const issues: MetadataValidationIssue[] = [];
  for (const row of rows) {
    if (!Object.prototype.hasOwnProperty.call(draft, row.name)) {
      continue;
    }
    const value = draft[row.name] ?? "";
    if (value === row.value) {
      continue;
    }
    if (value.includes("\u0000")) {
      issues.push({ name: row.name, reason: "nul", kind: row.kind });
    } else if (row.kind === "html" && htmlContainsUnsafeMarkup(value)) {
      issues.push({ name: row.name, reason: "unsafe", kind: row.kind });
    } else if (row.required && value.trim().length === 0) {
      issues.push({ name: row.name, reason: "required", kind: row.kind });
    }
  }
  return issues;
}

/**
 * Metadata values an autosave draft applies to this page: keyed entries
 * must belong to the open item, legacy bare-name entries belong to it by
 * definition. Only metadata group rows are patched so the rest of the
 * draft stays with the overlay DOM apply step.
 */
export function metadataDraftFromApplyPatch(
  contentId: number | null,
  rows: readonly EditorFieldRow[],
  applied: Readonly<Record<string, string>>,
): Record<string, string> {
  const names = new Set(rows.map((row) => row.name));
  const ownerId = contentId == null ? null : String(contentId);
  const patched: Record<string, string> = {};
  for (const [key, value] of Object.entries(applied)) {
    const separator = key.indexOf("\n");
    const name = separator > 0 ? key.slice(separator + 1) : key;
    const keyId = separator > 0 ? key.slice(0, separator) : null;
    if (!names.has(name)) {
      continue;
    }
    if (keyId != null && ownerId != null && keyId !== ownerId) {
      continue;
    }
    patched[name] = value;
  }
  return patched;
}
