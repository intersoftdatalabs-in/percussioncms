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
 * Embedded quick-preview drawer model (#9804, parent #4530).
 *
 * <p>Resolves the desktop and mobile preview URLs for an Explorer selection
 * without opening a popup window. The drawer renders the URL inside a
 * sandboxed iframe and reports {@code available: false} when no preview URL
 * can be resolved (for example an asset whose {@code assetViewUrl} is empty
 * or fails), so the drawer can show a graceful fallback message instead of a
 * broken frame.</p>
 */

import { get } from "../api/client";
import type { PSPathItem } from "../api/contentExplorer/types";
import { PATHS, SERVICES_ROOT, withCmsContextPrefix } from "../api/paths";
import { resolveMobilePreviewUrl } from "./mobilePreview";
import {
  resolvePreviewKind,
  resolvePreviewTarget,
  type PreviewKind,
  type PreviewOpenDeps,
} from "./previewItem";

/** Viewport modes offered by the quick-preview drawer. */
export type PreviewViewport = "desktop" | "mobile";

/** Drawer model kind — Explorer preview kinds plus assembled snippets. */
export type PreviewDrawerKind = PreviewKind | "snippet";

/** Resolved URLs and availability for the embedded preview drawer. */
export interface PreviewDrawerModel {
  kind: PreviewDrawerKind;
  name: string;
  desktopUrl: string;
  mobileUrl: string;
  available: boolean;
}

function displayName(item: PSPathItem): string {
  const name = (item.name ?? "").trim();
  if (name.length > 0) {
    return name;
  }
  const path = (item.path ?? "").trim();
  if (path.length > 0) {
    return path;
  }
  return (item.id ?? "").trim();
}

function unavailable(name: string, kind: PreviewDrawerKind): PreviewDrawerModel {
  return { kind, name, desktopUrl: "", mobileUrl: "", available: false };
}

/**
 * Build a drawer model around an already-resolved URL (assembled snippet
 * preview or other server-supplied preview destination).
 */
export function buildUrlPreviewDrawerModel(
  url: string,
  name: string,
  options?: { mobileUrl?: string; kind?: PreviewDrawerKind },
): PreviewDrawerModel {
  const desktopUrl = (url ?? "").trim();
  const mobileUrl = (options?.mobileUrl ?? desktopUrl).trim();
  return {
    kind: options?.kind ?? "snippet",
    name: (name ?? "").trim(),
    desktopUrl,
    mobileUrl: mobileUrl || desktopUrl,
    available: desktopUrl.length > 0,
  };
}

function defaultFetchText(): (url: string) => Promise<string> {
  return async (url: string) => {
    const body = await get<string>(url);
    return typeof body === "string" ? body : String(body ?? "");
  };
}

function resolvePageDrawerModel(
  item: PSPathItem,
  servicesRoot: string,
  name: string,
): PreviewDrawerModel {
  const target = resolvePreviewTarget(item, servicesRoot);
  if (target.kind === "none" || !target.url) {
    return unavailable(name, "page");
  }
  const desktopUrl = withCmsContextPrefix(target.url);
  const mobileLogical = resolveMobilePreviewUrl(item, servicesRoot);
  const mobileUrl = mobileLogical
    ? withCmsContextPrefix(mobileLogical)
    : desktopUrl;
  return { kind: "page", name, desktopUrl, mobileUrl, available: true };
}

async function resolveAssetDrawerModel(
  item: PSPathItem,
  servicesRoot: string,
  name: string,
  fetchText: (url: string) => Promise<string>,
): Promise<PreviewDrawerModel> {
  const target = resolvePreviewTarget(item, servicesRoot);
  const requestUrl =
    target.url ||
    `${PATHS.ASSET_VIEW_URL}/${encodeURIComponent(String(item.id).trim())}`;
  try {
    const viewUrl = (await fetchText(requestUrl)).trim();
    if (!viewUrl) {
      return unavailable(name, "asset");
    }
    // Server-supplied asset view URL is already context-rooted or absolute;
    // unlike page render / site-path, do not wrap with withCmsContextPrefix.
    return {
      kind: "asset",
      name,
      desktopUrl: viewUrl,
      mobileUrl: viewUrl,
      available: true,
    };
  } catch {
    return unavailable(name, "asset");
  }
}

/**
 * Resolve the quick-preview drawer model for one Explorer item.
 *
 * <p>Pages resolve a desktop render/site-path URL plus a mobile render
 * URL ({@code percmobilepreview=true}). Assets resolve the {@code
 * assetViewUrl} service body and fall back to an unavailable model when the
 * request fails or returns an empty URL.</p>
 */
export async function loadPreviewDrawerModel(
  item: PSPathItem,
  deps: PreviewOpenDeps = {},
): Promise<PreviewDrawerModel> {
  const kind = resolvePreviewKind(item);
  const name = displayName(item);
  if (kind === "none") {
    return unavailable(name, "none");
  }
  const servicesRoot = deps.servicesRoot ?? SERVICES_ROOT;
  if (kind === "asset") {
    const fetchText = deps.fetchText ?? defaultFetchText();
    return resolveAssetDrawerModel(item, servicesRoot, name, fetchText);
  }
  return resolvePageDrawerModel(item, servicesRoot, name);
}
