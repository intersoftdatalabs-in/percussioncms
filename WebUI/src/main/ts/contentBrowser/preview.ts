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
 * Inline preview resolution for the embeddable ContentBrowser (#8340).
 *
 * <p>Uses the existing product preview surfaces (no new REST): the
 * assembly preview-location service for pages (respecting an explicit
 * {@code previewTemplate}, otherwise the item's first allowed template)
 * and the existing page/asset preview target builders as a fallback.</p>
 */

import { get } from "../api/client";
import {
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import { fetchPreviewLocation } from "../api/contentExplorer/assemblyApi";
import { parseExplorerContentId } from "../api/contentExplorer/pathItemId";
import type {
  MenuAction,
  PSPathItem,
  PreviewInfo,
} from "../api/contentExplorer/types";
import { withCmsContextPrefix } from "../api/paths";
import {
  resolvePreviewKind,
  resolvePreviewTarget,
} from "../contentExplorer/previewItem";
import { isFolder } from "../contentExplorer/selection";
import { toSelectionItem } from "./selectionHelpers";

export interface PreviewResolveDeps {
  /** Fetch helper for asset view URLs (default API {@code get}). */
  fetchText?: (url: string) => Promise<string>;
  /** Preview-location resolver (default assembly preview-location client). */
  fetchLocation?: typeof fetchPreviewLocation;
  /** Template catalog resolver (default action catalog find/templates). */
  resolveTemplate?: (contentId: number) => Promise<number | null>;
}

/** Parse a positive numeric template id from the host previewTemplate prop. */
export function parsePreviewTemplateId(
  raw: string | null | undefined,
): number | null {
  const text = String(raw ?? "").trim();
  if (!/^[1-9]\d*$/.test(text)) {
    return null;
  }
  const id = Number(text);
  return Number.isFinite(id) && id > 0 ? id : null;
}

/** Normalize a supplied template selector for PreviewInfo. */
export function normalizePreviewTemplate(
  raw: string | null | undefined,
): string | null {
  const text = String(raw ?? "").trim();
  return text ? text : null;
}

function templateIdFromParameter(p: {
  name?: string;
  value?: string;
}): number | null {
  const name = (p.name ?? "").toLowerCase();
  if (
    name !== "sys_template" &&
    name !== "templateid" &&
    name !== "sys_variantid"
  ) {
    return null;
  }
  const id = Number(p.value);
  return Number.isFinite(id) && id > 0 ? id : null;
}

function templateIdFromUrl(url: string | undefined): number | null {
  if (!url) {
    return null;
  }
  try {
    const q = new URL(url, "http://localhost/").searchParams;
    const raw =
      q.get("sys_template") ?? q.get("templateId") ?? q.get("sys_variantid");
    const id = raw != null ? Number(raw) : NaN;
    return Number.isFinite(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

/** First positive template id in a mapped menu tree (depth-first). */
export function firstTemplateIdFromMenuActions(
  actions: readonly MenuAction[],
): number | null {
  for (const action of actions) {
    for (const p of action.parameters ?? []) {
      const id = templateIdFromParameter(p);
      if (id != null) {
        return id;
      }
    }
    const fromUrl = templateIdFromUrl(action.url);
    if (fromUrl != null) {
      return fromUrl;
    }
    if (action.children && action.children.length > 0) {
      const nested = firstTemplateIdFromMenuActions(action.children);
      if (nested != null) {
        return nested;
      }
    }
  }
  return null;
}

async function defaultPreviewTemplateId(
  contentId: number,
): Promise<number | null> {
  try {
    const menus = mapActionMenusToMenuActions(
      await findAllowedTemplateMenus(contentId, false),
    );
    return firstTemplateIdFromMenuActions(menus);
  } catch {
    return null;
  }
}

/**
 * Resolve a preview URL for an inline iframe. Only http(s) URLs and
 * same-origin root-relative paths are accepted; protocol-relative URLs and
 * script/data schemes are rejected so a preview can never become an XSS
 * sink.
 */
export function resolveContentBrowserPreviewUrl(
  raw: string,
  options?: { contextPrefix?: boolean },
): string {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed) {
    return "";
  }
  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }
  if (/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
    return "";
  }
  if (!trimmed.startsWith("/") || /^\/[/\\]/.test(trimmed)) {
    return "";
  }
  if (options?.contextPrefix === false) {
    return trimmed;
  }
  return withCmsContextPrefix(trimmed);
}

async function resolveTemplatePreview(
  selection: PreviewInfo["item"],
  contentId: number,
  templateSetting: string | null,
  deps: PreviewResolveDeps,
): Promise<PreviewInfo | null> {
  let templateId = parsePreviewTemplateId(templateSetting);
  if (templateId == null) {
    const resolve = deps.resolveTemplate ?? defaultPreviewTemplateId;
    templateId = await resolve(contentId);
  }
  if (templateId == null) {
    return null;
  }
  const fetchLocation = deps.fetchLocation ?? fetchPreviewLocation;
  try {
    const location = await fetchLocation(contentId, templateId);
    const url = resolveContentBrowserPreviewUrl(location.previewUrl);
    if (!url) {
      return null;
    }
    return {
      item: selection,
      templateId: templateSetting ?? String(templateId),
      url,
    };
  } catch {
    return null;
  }
}

async function resolveAssetPreview(
  selection: PreviewInfo["item"],
  requestUrl: string,
  templateSetting: string | null,
  deps: PreviewResolveDeps,
): Promise<PreviewInfo | null> {
  const fetchText =
    deps.fetchText ??
    (async (url: string) => {
      const body = await get<string>(url);
      return typeof body === "string" ? body : String(body ?? "");
    });
  try {
    const viewUrl = (await fetchText(requestUrl)).trim();
    if (!viewUrl) {
      return null;
    }
    const url = resolveContentBrowserPreviewUrl(viewUrl, {
      contextPrefix: false,
    });
    return url
      ? { item: selection, templateId: templateSetting ?? "", url }
      : null;
  } catch {
    return null;
  }
}

/**
 * Resolve preview information for a focused item. Returns {@code null} for
 * folders, non-previewable rows, or when every preview surface fails.
 */
export async function resolveContentBrowserPreview(
  item: PSPathItem,
  previewTemplate?: string | null,
  deps: PreviewResolveDeps = {},
): Promise<PreviewInfo | null> {
  if (!item || isFolder(item)) {
    return null;
  }
  const kind = resolvePreviewKind(item);
  if (kind === "none") {
    return null;
  }
  const selection = toSelectionItem(item);
  const templateSetting = normalizePreviewTemplate(previewTemplate);
  const contentId = parseExplorerContentId(item.id);
  if (kind === "page" && contentId != null) {
    const templated = await resolveTemplatePreview(
      selection,
      contentId,
      templateSetting,
      deps,
    );
    if (templated) {
      return templated;
    }
  }
  const target = resolvePreviewTarget(item);
  if (target.kind === "none" || !target.url) {
    return null;
  }
  if (target.kind === "asset" && target.needsFetch) {
    return resolveAssetPreview(selection, target.url, templateSetting, deps);
  }
  const url = resolveContentBrowserPreviewUrl(target.url);
  if (!url) {
    return null;
  }
  return {
    item: selection,
    templateId: templateSetting ?? "",
    url,
  };
}
