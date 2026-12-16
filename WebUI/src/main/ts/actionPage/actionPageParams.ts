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
 * Query contract for the React Action Page (#8206). The legacy {@code
 * /ui/actionpage/panel} dispatcher redirects here with the item id plus the
 * resolved site/folder context, a chooser marker, or a no-access marker.
 */
import { withCmsContextPrefix } from "../api/paths";

export interface ActionPageParams {
  contentId: number | null;
  folderId: number | null;
  siteId: number | null;
  choose: boolean;
  noAccess: boolean;
  title?: string;
  returnUrl?: string;
}

function parsePositiveId(raw: string | null | undefined): number | null {
  if (raw == null || !String(raw).trim()) {
    return null;
  }
  const n = Number(String(raw).trim());
  return Number.isFinite(n) && n > 0 ? Math.trunc(n) : null;
}

function trimmed(raw: string | null | undefined): string | undefined {
  const value = raw == null ? "" : String(raw).trim();
  return value ? value : undefined;
}

/** Parse and validate the Action Page query string. */
export function parseActionPageParams(params: URLSearchParams): ActionPageParams {
  return {
    contentId: parsePositiveId(params.get("contentId")),
    folderId: parsePositiveId(params.get("folderId")),
    siteId: parsePositiveId(params.get("siteId")),
    choose: params.get("choose") === "true",
    noAccess: params.get("noAccess") === "true",
    title: trimmed(params.get("title")),
    returnUrl: trimmed(params.get("returnUrl")),
  };
}

/** Client route path for the Action Page (React Router {@code <Link>}). */
export function buildActionPagePath(
  contentId: number,
  folderId?: number | null,
  siteId?: number | null,
  markers: { choose?: boolean; noAccess?: boolean } = {},
): string {
  const q = new URLSearchParams();
  q.set("contentId", String(contentId));
  if (folderId != null && folderId > 0) {
    q.set("folderId", String(folderId));
  }
  if (siteId != null && siteId > 0) {
    q.set("siteId", String(siteId));
  }
  if (markers.choose) {
    q.set("choose", "true");
  }
  if (markers.noAccess) {
    q.set("noAccess", "true");
  }
  return `/actionpage?${q.toString()}`;
}

/** Server query-contract URL for the Action Page (full document load). */
export function buildActionPageUrl(
  contentId: number,
  folderId?: number | null,
  siteId?: number | null,
): string {
  const q = new URLSearchParams();
  q.set("entry", "actionpage");
  q.set("contentId", String(contentId));
  if (folderId != null && folderId > 0) {
    q.set("folderId", String(folderId));
  }
  if (siteId != null && siteId > 0) {
    q.set("siteId", String(siteId));
  }
  return withCmsContextPrefix(`/cm/app/spa.jsp?${q.toString()}`);
}
