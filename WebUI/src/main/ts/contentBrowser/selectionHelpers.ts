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
 * Pure selection helpers for ContentBrowser (992 US2 + #2793 search host).
 * Extracted so search-result selection mapping is unit-testable without
 * mounting the full ExplorerTree/DetailList shell.
 */

import type {
  PSItemProperties,
  PSPathItem,
  SelectionItem,
} from "../api/contentExplorer/types";

/** Map a CMS path item row into a ContentBrowser {@link SelectionItem}. */
export function toSelectionItem(item: PSPathItem): SelectionItem {
  return {
    id: item.id ?? item.path,
    path: item.path,
    name: item.name ?? item.path,
    type: item.type,
    category: item.category,
    contentTypeIds: undefined,
  };
}

/**
 * Map a SearchPanel result row into a ContentBrowser {@link SelectionItem}.
 *
 * <p>Search rows expose {@code folderPath} (parent) rather than the item's own
 * path; when a name is present we append it so confirm payloads stay path-shaped
 * for hosts that key off {@code path}. Id falls back to folderPath/name when
 * the search hit has no id (folder-only / partial rows).</p>
 */
export function selectionItemFromSearchResult(
  result: PSItemProperties,
): SelectionItem {
  const name = (result.name ?? result.title ?? "").trim();
  const folder = (result.folderPath ?? "").trim();
  let path = folder;
  if (name && folder) {
    const base = folder.replace(/\/+$/, "");
    path = `${base}/${name}`;
  } else if (name && !folder) {
    path = name;
  }
  const id =
    result.id != null && String(result.id).trim().length > 0
      ? String(result.id)
      : path || name || "unknown";
  return {
    id,
    path: path || id,
    name: name || path || id,
    type: result.type,
    category: result.type,
  };
}
