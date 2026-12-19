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

import type {
  AssetTypeSummary,
  TemplateSummary,
} from "../../api/home/types";
import { normalizeCmsPath } from "./filenameUtils";

/** Wizard option scope (#8543): recent choices only, or all choices. */
export type CreateScope = "recent" | "all";

function lower(value: unknown): string {
  return value == null ? "" : String(value).trim().toLowerCase();
}

/**
 * Narrow templates to the server-tracked recent templates for the site
 * ({@code PSRecentRestService#findRecentTemplate}). Falls back to the
 * full list when no recent template matches a choice, so create is
 * never blocked by an empty recent list.
 */
export function filterTemplatesByRecent(
  templates: readonly TemplateSummary[],
  recentTemplates: readonly TemplateSummary[],
  scope: CreateScope,
): TemplateSummary[] {
  if (scope === "all" || templates.length === 0) {
    return [...templates];
  }
  const recentIds = new Set(recentTemplates.map((t) => lower(t.id)));
  const hits = templates.filter((t) => recentIds.has(lower(t.id)));
  return hits.length > 0 ? hits : [...templates];
}

/**
 * Narrow asset types to the server-tracked recent asset types
 * ({@code PSRecentRestService#findRecentAssetType}). Falls back to all
 * types when no recent type matches a choice.
 */
export function filterAssetTypesByRecent(
  types: readonly AssetTypeSummary[],
  recentTypes: readonly AssetTypeSummary[],
  scope: CreateScope,
): AssetTypeSummary[] {
  if (scope === "all" || types.length === 0) {
    return [...types];
  }
  const recentIds = new Set<string>();
  for (const t of recentTypes) {
    for (const token of [t.id, t.contentTypeId, t.contentTypeName]) {
      const v = lower(token);
      if (v) {
        recentIds.add(v);
      }
    }
  }
  const hits = types.filter(
    (t) =>
      recentIds.has(lower(t.id)) ||
      recentIds.has(lower(t.contentTypeId)) ||
      recentIds.has(lower(t.contentTypeName)),
  );
  return hits.length > 0 ? hits : [...types];
}

/**
 * Narrow folders to the root plus the server-tracked recent folders
 * (site folders / asset folders). Falls back to all folders when no
 * recent folder matches a choice.
 */
export function filterFoldersByRecent(
  folders: readonly string[],
  recentFolderPaths: readonly string[],
  scope: CreateScope,
): string[] {
  if (scope === "all" || folders.length === 0) {
    return [...folders];
  }
  const recentPaths = new Set(
    recentFolderPaths.map((p) => lower(normalizeCmsPath(p))),
  );
  const root = folders[0];
  const matched = folders.filter(
    (f) => f !== root && recentPaths.has(lower(normalizeCmsPath(f))),
  );
  return matched.length > 0 ? [root, ...matched] : [...folders];
}
