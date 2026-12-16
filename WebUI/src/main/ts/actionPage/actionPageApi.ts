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
 * Typed client for the React Action Page item state.
 *
 * <p>Server: {@code GET /services/actionpage/item/{contentId}}
 * ({@code rest} {@code ActionPageResource}, adaptor in sitemanage). Returns
 * the item title, community access, every site/folder placement, and the
 * default Active Assembly template when site+folder context is supplied.</p>
 */

import { get } from "../api/client";
import { PATHS } from "../api/paths";

export interface ActionPagePlacement {
  siteName?: string;
  siteId?: number | null;
  folderPath?: string;
  folderId?: number | null;
}

export interface ActionPageInfo {
  contentId: number;
  title?: string;
  accessible: boolean;
  defaultTemplateId?: number | null;
  placements: ActionPagePlacement[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function asNumber(value: unknown): number | null {
  if (value == null || value === "") {
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asString(value: unknown): string | undefined {
  const s = value == null ? "" : String(value).trim();
  return s ? s : undefined;
}

function unwrapPlacement(raw: unknown): ActionPagePlacement | null {
  const obj = asRecord(raw);
  if (!obj) {
    return null;
  }
  const inner = asRecord(obj.ActionPagePlacement) ?? obj;
  return {
    siteName: asString(inner.siteName ?? inner.SiteName),
    siteId: asNumber(inner.siteId ?? inner.SiteId),
    folderPath: asString(inner.folderPath ?? inner.FolderPath),
    folderId: asNumber(inner.folderId ?? inner.FolderId),
  };
}

/** Normalize the Jackson/JAXB envelope ({@code {ActionPageInfo: {...}}}). */
export function unwrapActionPageInfo(payload: unknown): ActionPageInfo | null {
  const obj = asRecord(payload);
  if (!obj) {
    return null;
  }
  const inner = asRecord(obj.ActionPageInfo) ?? obj;
  const contentId = asNumber(inner.contentId ?? inner.ContentId);
  if (contentId == null) {
    return null;
  }
  const rawPlacements = inner.placements ?? inner.Placements;
  const placements = Array.isArray(rawPlacements)
    ? rawPlacements
        .map(unwrapPlacement)
        .filter((p): p is ActionPagePlacement => p != null)
    : [];
  return {
    contentId,
    title: asString(inner.title ?? inner.Title),
    accessible: Boolean(inner.accessible ?? inner.Accessible),
    defaultTemplateId: asNumber(inner.defaultTemplateId ?? inner.DefaultTemplateId),
    placements,
  };
}

export async function fetchActionPageInfo(
  contentId: number,
  siteId?: number | null,
  folderId?: number | null,
): Promise<ActionPageInfo> {
  const q = new URLSearchParams();
  if (siteId != null && siteId > 0) {
    q.set("siteId", String(siteId));
  }
  if (folderId != null && folderId > 0) {
    q.set("folderId", String(folderId));
  }
  const suffix = q.toString() ? `?${q.toString()}` : "";
  const res = await get<unknown>(
    `${PATHS.ACTION_PAGE_ITEM}/${encodeURIComponent(String(contentId))}${suffix}`,
  );
  const info = unwrapActionPageInfo(res);
  if (!info) {
    throw new Error("Action page info was empty");
  }
  return info;
}
