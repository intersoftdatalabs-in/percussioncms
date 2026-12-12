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

import type { UserFolderNode } from "../api/developer/types";

export const FOLDER_FILTER_ALL = "__all__";
export const FOLDER_FILTER_UNFILED = "__unfiled__";

export interface FolderOption {
  guid: string;
  name: string;
  path: string;
  parentGuid: string | null;
}

/**
 * Builds sorted folder options with display paths (e.g. {@code Parent / Child})
 * from raw {@link UserFolderNode} entries.
 */
export function buildFolderOptions(nodes: readonly UserFolderNode[]): FolderOption[] {
  const folders = nodes.filter(
    (n): n is UserFolderNode & { guid: string; name: string } =>
      n != null && n.nodeType === "FOLDER" && Boolean(n.guid) && Boolean(n.name),
  );
  const byGuid = new Map<string, UserFolderNode>();
  for (const f of folders) {
    if (f.guid) byGuid.set(f.guid, f);
  }

  function resolvePath(node: UserFolderNode, seen = new Set<string>()): string {
    const name = node.name || "";
    const pid = node.parentGuid || "";
    if (!pid || !byGuid.has(pid) || seen.has(pid)) {
      return name;
    }
    const nextSeen = new Set(seen);
    if (node.guid) nextSeen.add(node.guid);
    return `${resolvePath(byGuid.get(pid)!, nextSeen)} / ${name}`;
  }

  return folders
    .map((f) => ({
      guid: f.guid,
      name: f.name,
      path: resolvePath(f),
      parentGuid: f.parentGuid || null,
    }))
    .sort((a, b) => a.path.localeCompare(b.path, undefined, { sensitivity: "base" }));
}

/**
 * Maps each assigned item's {@code objectKey} and {@code objectGuid} (lowercased)
 * to its containing folder GUID.
 */
export function buildItemFolderMap(nodes: readonly UserFolderNode[]): Map<string, string> {
  const map = new Map<string, string>();
  for (const n of nodes) {
    if (!n || n.nodeType !== "PLACEHOLDER" || !n.parentGuid) continue;
    if (n.objectKey) {
      map.set(n.objectKey.trim().toLowerCase(), n.parentGuid);
    }
    if (n.objectGuid) {
      map.set(n.objectGuid.trim().toLowerCase(), n.parentGuid);
    }
  }
  return map;
}

/**
 * Looks up the folder GUID for an item by its key or GUID, or {@code ""} if unfiled.
 */
export function findItemFolderGuid(
  itemFolderMap: ReadonlyMap<string, string>,
  objectKey?: string | null,
  objectGuid?: string | null,
): string {
  if (objectKey) {
    const found = itemFolderMap.get(objectKey.trim().toLowerCase());
    if (found) return found;
  }
  if (objectGuid) {
    const found = itemFolderMap.get(objectGuid.trim().toLowerCase());
    if (found) return found;
  }
  return "";
}

/**
 * Collects a folder GUID and all of its descendant folder GUIDs.
 */
export function collectFolderSubtreeGuids(
  nodes: readonly UserFolderNode[],
  rootFolderGuid: string,
): Set<string> {
  const result = new Set<string>([rootFolderGuid]);
  let added = true;
  while (added) {
    added = false;
    for (const n of nodes) {
      if (
        n &&
        n.nodeType === "FOLDER" &&
        n.guid &&
        n.parentGuid &&
        result.has(n.parentGuid) &&
        !result.has(n.guid)
      ) {
        result.add(n.guid);
        added = true;
      }
    }
  }
  return result;
}

/**
 * Returns true if an item matches the active folder filter ({@code __all__},
 * {@code __unfiled__}, or a specific folder GUID including subfolders).
 */
export function matchesFolderFilter(
  filter: string,
  assignedFolderGuid: string,
  nodes: readonly UserFolderNode[],
): boolean {
  if (!filter || filter === FOLDER_FILTER_ALL) {
    return true;
  }
  if (filter === FOLDER_FILTER_UNFILED) {
    return !assignedFolderGuid;
  }
  if (!assignedFolderGuid) {
    return false;
  }
  const subtree = collectFolderSubtreeGuids(nodes, filter);
  return subtree.has(assignedFolderGuid);
}
