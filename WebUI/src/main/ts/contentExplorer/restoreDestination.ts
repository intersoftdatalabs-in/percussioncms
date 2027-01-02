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
 * Derives the original (pre-recycle) parent folder path of a recycled Explorer
 * row for the alternate-destination restore picker (#9919).
 *
 * <p>Recycled rows report their parent under the Recycling tree, in repository
 * form ({@code //Folders/$System$/Recycling/Sites/home}) or finder form
 * ({@code /Recycling/Assets}). Stripping the Recycling prefix yields the live
 * folder the item returns to by default; anything else (no parent path, or a
 * parent that is the Recycling root itself) cannot be derived and returns
 * {@code null} so the caller can flag the original folder as unavailable and
 * require an explicit alternate destination. CMS paths always use {@code /}.
 */

const RECYCLING_REPO_PREFIX = "//Folders/$System$/Recycling";
const RECYCLING_FINDER_PREFIX = "/Recycling";

function firstFolderPathOf(folderPaths: unknown): string {
  if (typeof folderPaths === "string" && folderPaths.trim()) {
    return folderPaths.trim();
  }
  if (Array.isArray(folderPaths)) {
    for (const entry of folderPaths) {
      if (typeof entry === "string" && entry.trim()) {
        return entry.trim();
      }
    }
  }
  return "";
}

/**
 * Original parent folder path for a recycled row, or {@code null} when it
 * cannot be derived from the wire folder paths.
 */
function stripRecyclingPrefix(path: string): string | null {
  if (path.startsWith(RECYCLING_REPO_PREFIX)) {
    return path.slice(RECYCLING_REPO_PREFIX.length);
  }
  if (
    path === RECYCLING_FINDER_PREFIX ||
    path.startsWith(`${RECYCLING_FINDER_PREFIX}/`)
  ) {
    return path.slice(RECYCLING_FINDER_PREFIX.length);
  }
  return null;
}

export function originalParentPathForRecycledItem(item: {
  folderPaths?: string[] | string;
  folderPath?: string;
  path?: string;
}): string | null {
  const raw =
    firstFolderPathOf(item.folderPaths) ||
    String(item.folderPath ?? "").trim();
  if (raw) {
    const remainder = stripRecyclingPrefix(raw.replace(/\\/g, "/"));
    if (remainder === null) {
      return null;
    }
    const trimmed = remainder.replace(/\/+$/, "");
    if (!trimmed) {
      return null;
    }
    return trimmed.startsWith("/") ? trimmed : `/${trimmed}`;
  }
  // Some wire rows carry only the item finder path (including the item name):
  // the original parent is that path minus the Recycling prefix and leaf name.
  const itemPath = String(item.path ?? "")
    .trim()
    .replace(/\\/g, "/")
    .replace(/\/+$/, "");
  if (!itemPath) {
    return null;
  }
  const remainder = stripRecyclingPrefix(itemPath);
  if (remainder === null) {
    return null;
  }
  const segments = remainder.split("/").filter(Boolean);
  if (segments.length < 2) {
    return null;
  }
  return `/${segments.slice(0, -1).join("/")}`;
}
