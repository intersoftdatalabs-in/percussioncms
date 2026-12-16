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
 * FTS / folder-scope option values edited by the Developer Searches and Views
 * detail panels (UI-06 / UI-07, #8346).
 */
export interface FtsOptionValues {
  searchEngineType: string;
  searchMode: string;
  fullTextQuery: string;
  queryType: string;
  expansionLevel: string;
  bodyFilter: string;
  folderPath: string;
  includeSubFolders: boolean | null;
}

/**
 * Coerce a wire scalar to text.
 *
 * <p>The REST catalog is string-typed but its JSON provider can emit
 * numeric-looking values as JSON numbers (e.g. a folder-id {@code folderPath}
 * {@code "301"} arrives as {@code 301}, an {@code expansionLevel} {@code "0"}
 * as {@code 0}). Use this at every wire boundary so {@code 0} is kept (not
 * treated as empty by {@code || ""}) and downstream {@code .trim()} never
 * throws.
 */
export function ftsText(value: unknown): string {
  return value == null ? "" : String(value);
}

/**
 * Copy FTS / folder-scope options onto a write body.
 *
 * <p>When {@code dirty} every value is written (an empty string clears the
 * stored property server-side). When not dirty only non-empty values are
 * carried, so create keeps them without clearing untouched properties on PUT.
 * {@code null} (includeSubFolders unset) is always omitted.
 */
export function applyFtsOptions<T extends object>(
  body: T,
  dirty: boolean,
  values: FtsOptionValues,
): void {
  const target = body as Record<string, unknown>;
  const put = (key: string, value: string | boolean | null): void => {
    if (value === null) return;
    if (!dirty && value === "") return;
    target[key] = value;
  };
  put("searchEngineType", values.searchEngineType);
  put("searchMode", values.searchMode);
  put("fullTextQuery", values.fullTextQuery);
  put("queryType", values.queryType);
  put("expansionLevel", values.expansionLevel);
  put("bodyFilter", values.bodyFilter);
  put("folderPath", values.folderPath);
  put("includeSubFolders", values.includeSubFolders);
}
