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

import { getContentTypeDetail } from "../api/developer/contentTypesApi";
import type { NamedObjectRef } from "../api/developer/types";
import { fetchTemplatesForSite } from "../api/home/homeApi";

export interface PageTemplateChoice {
  id: string;
  name: string;
}

export function isExplorerPageType(name: string | undefined | null): boolean {
  const n = (name ?? "").replace(/[\s_-]/g, "").toLowerCase();
  return n === "percpage" || n === "page";
}

export function siteNameFromFolderPath(folderPath: string | undefined | null): string | null {
  if (folderPath == null || !folderPath.trim()) {
    return null;
  }
  const parts = folderPath.replace(/\\/g, "/").split("/");
  for (let i = 0; i < parts.length; i++) {
    if (parts[i].toLowerCase() === "sites" && i + 1 < parts.length) {
      const site = parts[i + 1].trim();
      return site || null;
    }
  }
  return null;
}

/**
 * Match a folder-derived site segment to the site's DB name (#9827).
 * Folder segments use the display form with spaces ("Corporate
 * Investments") while the site natural id (the form DAO site lookups
 * and the legacy create-from-page write contract expect) uses
 * underscores ("Corporate_Investments"). Exact name/id matches win;
 * otherwise a name matching with spaces/underscores folded wins.
 * Unmatched candidates return unchanged.
 *
 * The folded pass also compares the squished form (separators removed,
 * case-folded): seeded site folders use the squished form
 * ("//Sites/CorporateInvestments", #9973), so a spaced/underscored-only
 * fold left the candidate unmatched and the create-from-page write
 * carried the squished segment to a DAO site lookup that missed.
 */
export function matchSiteDbName(
  candidate: string,
  sites: readonly { id: string; name: string }[],
): string {
  const wanted = candidate.trim();
  if (!wanted) {
    return wanted;
  }
  const underscored = wanted.replace(/\s+/g, "_");
  const squished = (value: string): string =>
    value.toLowerCase().replace(/[\s_]+/g, "");
  // Pass 1: exact DB name or site id. Pass 2: spaces/underscores folded
  // (including the squished no-separator form).
  for (const pass of ["exact", "folded"] as const) {
    for (const site of sites ?? []) {
      const name = site.name?.trim() ?? "";
      if (!name) {
        continue;
      }
      const hit =
        pass === "exact"
          ? name === wanted || site.id?.trim() === wanted
          : name === underscored ||
            name.replace(/_/g, " ") === wanted ||
            squished(name) === squished(wanted);
      if (hit) {
        return name;
      }
    }
  }
  return wanted;
}

function refId(ref: NamedObjectRef): string {
  return (
    ref.guid?.stringValue ||
    (ref.guid?.uuid != null ? String(ref.guid.uuid) : "") ||
    ref.name ||
    ""
  ).trim();
}

export function templatesFromContentType(
  allowed: NamedObjectRef[] | undefined,
): PageTemplateChoice[] {
  const out: PageTemplateChoice[] = [];
  const seen = new Set<string>();
  for (const ref of allowed ?? []) {
    const id = refId(ref);
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push({ id, name: ref.label || ref.name || id });
  }
  return out;
}

export async function loadPageTemplates(
  folderPath: string,
  contentType: string,
): Promise<PageTemplateChoice[]> {
  try {
    const detail = await getContentTypeDetail(contentType);
    const fromType = templatesFromContentType(detail.allowedTemplates);
    if (fromType.length > 0) {
      return fromType;
    }
  } catch (err) {
    console.warn(
      "[pageTemplates] content-type templates unavailable; using site templates",
      contentType,
      err,
    );
  }
  const site = siteNameFromFolderPath(folderPath);
  if (!site) {
    return [];
  }
  const siteTemplates = await fetchTemplatesForSite(site);
  return siteTemplates
    .filter((t) => t.id)
    .map((t) => ({ id: t.id, name: t.name || t.id }));
}
