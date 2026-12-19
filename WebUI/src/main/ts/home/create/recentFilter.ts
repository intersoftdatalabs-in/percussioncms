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
  ContentListItem,
  TemplateSummary,
} from "../../api/home/types";
import { normalizeCmsPath, parentCmsPath } from "./filenameUtils";

/** Wizard option scope (#8543): recent-linked choices only, or all choices. */
export type CreateScope = "recent" | "all";

function lower(value: unknown): string {
  return value == null ? "" : String(value).trim().toLowerCase();
}

function recentTokenSet(items: readonly ContentListItem[]): Set<string> {
  const out = new Set<string>();
  for (const item of items) {
    const rec = item as ContentListItem & Record<string, unknown>;
    for (const key of [
      "templateId",
      "templateName",
      "template",
      "type",
      "contentType",
      "contentTypeName",
      "name",
      "title",
    ]) {
      const v = lower(rec[key] ?? (item as unknown as Record<string, unknown>)[key]);
      if (v) {
        out.add(v);
      }
    }
  }
  return out;
}

/**
 * Narrow templates to those linked to recent items (template id/name or
 * type token). Falls back to the full list when no recent item links to
 * any template, so create is never blocked by an empty Recent list.
 */
export function filterTemplatesByRecent(
  templates: readonly TemplateSummary[],
  recent: readonly ContentListItem[],
  scope: CreateScope,
): TemplateSummary[] {
  if (scope === "all" || templates.length === 0) {
    return [...templates];
  }
  const tokens = recentTokenSet(recent);
  const hits = templates.filter(
    (t) => tokens.has(lower(t.id)) || tokens.has(lower(t.name)),
  );
  return hits.length > 0 ? hits : [...templates];
}

/**
 * Narrow asset types to those linked to recent items (type /
 * content type name / label tokens). Falls back to all types when no
 * recent item links to any type.
 */
export function filterAssetTypesByRecent(
  types: readonly AssetTypeSummary[],
  recent: readonly ContentListItem[],
  scope: CreateScope,
): AssetTypeSummary[] {
  if (scope === "all" || types.length === 0) {
    return [...types];
  }
  const tokens = recentTokenSet(recent);
  const hits = types.filter(
    (t) =>
      tokens.has(lower(t.id)) ||
      tokens.has(lower(t.name)) ||
      tokens.has(lower(t.label)) ||
      tokens.has(lower(t.contentTypeName)),
  );
  return hits.length > 0 ? hits : [...types];
}

/** Parent folders of recent items (normalized CMS paths). */
export function recentFolderPaths(
  recent: readonly ContentListItem[],
): string[] {
  const out: string[] = [];
  for (const item of recent) {
    const p = item.path != null ? String(item.path) : "";
    const parent = p ? parentCmsPath(normalizeCmsPath(p)) : null;
    if (parent && !out.includes(parent)) {
      out.push(parent);
    }
  }
  return out;
}

/**
 * Narrow folders to the root plus folders that contain recent items.
 * Falls back to all folders when no recent parent matches a choice.
 */
export function filterFoldersByRecent(
  folders: readonly string[],
  recent: readonly ContentListItem[],
  scope: CreateScope,
): string[] {
  if (scope === "all" || folders.length === 0) {
    return [...folders];
  }
  const recentParents = new Set(
    recentFolderPaths(recent).map((p) => lower(normalizeCmsPath(p))),
  );
  const root = folders[0];
  const matched = folders.filter(
    (f) => f !== root && recentParents.has(lower(normalizeCmsPath(f))),
  );
  // No recent parent matches a choice -> fall back to all folders.
  return matched.length > 0 ? [root, ...matched] : [...folders];
}
