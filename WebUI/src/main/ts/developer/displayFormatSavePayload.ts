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
 * Pure payload helpers for {@code DisplayFormatDetailPanel} save/update paths
 * (residual #8380). Extracted from {@code persistDisplayFormatChanges} so the
 * panel handler stays under the cognitive/cyclomatic complexity budget while
 * the write-body rules remain directly unit-tested.
 */
import type {
  DisplayFormatWriteBody,
} from "../api/developer/displayFormatsApi";
import { normalizeDisplayFormatName } from "../api/developer/displayFormatsApi";
import type {
  DisplayFormat,
  DisplayFormatColumn,
  DisplayFormatProperty,
} from "../api/developer/types";
import {
  columnSourceKey,
  defaultSortSource,
  isColumnAscendingSort,
  reindexColumns,
} from "./displayFormatColumns";
import { toDisplayFormatPropertiesWrite } from "./displayFormatProperties";

/** Column fields sent on POST/PUT when the column list is included. */
export interface DisplayFormatColumnsWritePayload {
  columns: DisplayFormatColumn[];
  sortedColumnNames?: string;
  ascendingSort: boolean;
  descendingSort: boolean;
}

export interface DisplayFormatColumnsWriteResult {
  /** Reindexed columns in their persisted order. */
  payload: DisplayFormatColumnsWritePayload;
  /** Resolved default sort column source (empty when there are no columns). */
  defaultSource: string;
}

/**
 * Prepare the column-list portion of a display-format write body: reindex the
 * draft columns, resolve the default sort source from {@code sortSource} (or
 * the first column), and derive ascending/descending flags from the matching
 * column (defaulting to ascending when none matches).
 */
export function prepareDisplayFormatColumnsWrite(
  columns: DisplayFormatColumn[],
  sortSource: string,
): DisplayFormatColumnsWriteResult {
  const persistedColumns = reindexColumns(columns);
  const defaultSource = defaultSortSource(persistedColumns, sortSource);
  const sortCol = persistedColumns.find(
    (c) => columnSourceKey(c.source) === columnSourceKey(defaultSource),
  );
  const ascending = sortCol != null ? isColumnAscendingSort(sortCol) : true;
  return {
    defaultSource,
    payload: {
      columns: persistedColumns,
      sortedColumnNames: defaultSource || undefined,
      ascendingSort: ascending,
      descendingSort: !ascending,
    },
  };
}

/**
 * Prepare the format-level key/value {@code properties} portion of a display-format write body
 * (#9409): names trimmed, managed (structured-field) rows dropped, untouched multi-valued rows
 * kept multi-valued. Callers include the result only when the properties editor is dirty (or on
 * create with rows present) so unrelated saves omit {@code properties} and the server preserves
 * the stored set.
 */
export function prepareDisplayFormatPropertiesWrite(
  rows: DisplayFormatProperty[],
): { properties: DisplayFormatProperty[] } {
  return { properties: toDisplayFormatPropertiesWrite(rows) };
}

/**
 * Resolve the REST key for a follow-up PUT: the existing write key first, then
 * the name returned by the primary save, then the normalized form name.
 */
export function displayFormatPersistTargetKey(
  writeKey: string,
  saved: DisplayFormat | null,
  name: string,
): string {
  return (
    writeKey ||
    saved?.name ||
    saved?.internalName ||
    normalizeDisplayFormatName(name)
  );
}

/**
 * Build the identity/meta fields shared by every display-format PUT so partial
 * column/community saves preserve the current label, description, and name.
 */
export function displayFormatWriteBaseMeta(
  current: DisplayFormat | null | undefined,
  targetKey: string,
): DisplayFormatWriteBody {
  return {
    name: current?.name || current?.internalName || targetKey,
    label: current?.label || current?.displayName,
    displayName: current?.displayName || current?.label,
    description: current?.description,
  };
}
