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

import { get } from "../client";
import { PATHS } from "../paths";

/**
 * One page that uses a CM1 page template, normalized from the sitemanage
 * {@code PSPathItem} rows returned by {@code pagesByTemplate}.
 */
export interface PageTemplateUsagePage {
  /** GUID string of the page item (for example {@code 101-1-12345}). */
  id: string;
  name: string;
  path: string;
  /** Template content-migration version carried in {@code typeProperties}. */
  contentMigrationVersion?: string;
  /** {@code "yes"} when the page template migration left empty widgets. */
  migrationEmptyWidgetFlag?: string;
}

/** Normalized paged result of a {@code pagesByTemplate} lookup. */
export interface PageTemplateUsageResult {
  pages: PageTemplateUsagePage[];
  /** Total pages using the template ({@code childrenCount}), not this page size. */
  totalCount: number;
  /** 1-based index of the first row of this page ({@code startIndex}). */
  startIndex: number;
}

export interface ListPagesByTemplateParams {
  /** 1-based first row. Defaults to 1; values below 1 clamp to 1. */
  startIndex?: number;
  /** Maximum rows to return. Defaults to 20; values below 1 clamp to 1. */
  maxResults?: number;
  sortColumn?: string;
  sortOrder?: string;
  /** Exclude/restart paging at this page id (server paging cursor). */
  pageId?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function nonBlank(value: unknown): string {
  return value == null ? "" : String(value).trim();
}

function typePropertyText(rec: Record<string, unknown>, key: string): string {
  // PSPathItem.typeProperties is a PSMapWrapper serialized as
  // {entries: {key: value}}; tolerate a bare map shape too.
  const wrapper = rec.typeProperties ?? rec.TypeProperties;
  const wrapperRec = asRecord(wrapper);
  if (!wrapperRec) return "";
  const entries = asRecord(wrapperRec.entries ?? wrapperRec.Entries) ?? wrapperRec;
  return nonBlank(entries[key]);
}

/** Normalize one {@code PSPathItem} row; {@code null} when it carries neither id nor name. */
function usagePageFromRecord(
  rec: Record<string, unknown> | null,
): PageTemplateUsagePage | null {
  if (!rec) return null;
  const id = nonBlank(rec.id);
  const name = nonBlank(rec.name) || id;
  if (!name && !id) return null;
  const migrationVersion = typePropertyText(rec, "contentMigrationVersion");
  const emptyFlag = typePropertyText(rec, "migrationEmptyWidgetFlag");
  return {
    id,
    name,
    path: nonBlank(rec.path),
    ...(migrationVersion ? { contentMigrationVersion: migrationVersion } : {}),
    ...(emptyFlag ? { migrationEmptyWidgetFlag: emptyFlag } : {}),
  };
}

/**
 * Normalize a {@code pagesByTemplate} payload into pages + total. Accepts the
 * root-wrapped {@code {PagedItemList: {childrenInPage, childrenCount,
 * startIndex}}} envelope the server sends, an unwrapped paged object, and a
 * bare row array.
 */
export function normalizePagesByTemplatePayload(
  payload: unknown,
  requestedStartIndex: number,
): PageTemplateUsageResult {
  let envelope: Record<string, unknown> | null = asRecord(payload);
  if (envelope != null) {
    for (const key of ["PagedItemList", "PagedList", "pagedItemList"]) {
      const inner = asRecord(envelope[key]);
      if (inner != null) {
        envelope = inner;
        break;
      }
    }
  }
  const rawRows: unknown[] = Array.isArray(payload)
    ? payload
    : Array.isArray(envelope?.childrenInPage)
      ? (envelope.childrenInPage as unknown[])
      : [];
  const pages: PageTemplateUsagePage[] = [];
  for (const row of rawRows) {
    const page = usagePageFromRecord(asRecord(row));
    if (page) pages.push(page);
  }
  const rawCount = envelope?.childrenCount;
  const totalCount =
    typeof rawCount === "number" && Number.isFinite(rawCount)
      ? Math.max(0, Math.trunc(rawCount))
      : pages.length;
  const rawStart = envelope?.startIndex;
  const startIndex =
    typeof rawStart === "number" && Number.isFinite(rawStart) && rawStart >= 1
      ? Math.trunc(rawStart)
      : Math.max(1, Math.trunc(requestedStartIndex) || 1);
  return { pages, totalCount, startIndex };
}

/**
 * List the pages that use a CM1 page template (issue #9709):
 * {@code GET /pagemanagement/page/pagesByTemplate/{templateId}} with
 * {@code startIndex}/{@code maxResults} pagination, name-sorted ascending by
 * default (the legacy {@code PercPageService} contract).
 */
export async function listPagesByTemplate(
  templateId: string,
  params: ListPagesByTemplateParams = {},
): Promise<PageTemplateUsageResult> {
  const cleanId = (templateId ?? "").trim();
  if (!cleanId) {
    throw new Error("Page template id is required");
  }
  const startIndex = Math.max(1, Math.trunc(params.startIndex ?? 1) || 1);
  const maxResults = Math.max(1, Math.trunc(params.maxResults ?? 20) || 1);
  const q = new URLSearchParams();
  q.set("startIndex", String(startIndex));
  q.set("maxResults", String(maxResults));
  q.set("sortColumn", (params.sortColumn ?? "").trim() || "name");
  q.set("sortOrder", (params.sortOrder ?? "").trim() || "asc");
  const pageId = (params.pageId ?? "").trim();
  if (pageId) {
    q.set("pageId", pageId);
  }
  const payload = await get<unknown>(
    `${PATHS.PAGE_TEMPLATE_PAGES_BY_TEMPLATE}/${encodeURIComponent(cleanId)}?${q.toString()}`,
  );
  return normalizePagesByTemplatePayload(payload, startIndex);
}
