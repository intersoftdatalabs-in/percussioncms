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
 * Content Explorer URL deep-link contract (#9849, parent #4530).
 *
 * <p>Pure parser / serializer for the Explorer state that lives in the
 * address bar so refresh, shared links, and browser Back / Forward restore
 * the open folder, running view, search query, and open side panels.</p>
 *
 * <ul>
 *   <li>{@code ?path=} — open folder (validated by {@link normalizeExplorerPath};
 *       the root {@code "/"} is omitted from canonical URLs).</li>
 *   <li>{@code ?view=} — Views catalog key (name / guid) of the running view.</li>
 *   <li>{@code ?search=} — free-text Search panel query (trimmed, bounded,
 *       NUL-free). A non-empty query implies the search panel is open.</li>
 *   <li>{@code ?panel=} — comma-separated allowlisted open panel ids in
 *       canonical {@link EXPLORER_PANELS} order.</li>
 * </ul>
 *
 * <p>Invalid or unknown values are dropped, never echoed, so a hostile link
 * cannot inject arbitrary view keys, panel ids, or paths. Both directions use
 * the same normalization, so {@code serialize(parse(q))} is idempotent.</p>
 */

import { normalizeExplorerPath } from "../app/deepLinks/allowlists";

/** Side panels that can be restored from / written to {@code ?panel=}. */
export const EXPLORER_PANELS = [
  "search",
  "clipboard",
  "favorites",
  "recent",
  "security",
  "properties",
  "translations",
  "relationships",
  "dependencies",
  "revisions",
  "lifecycle",
] as const;

export type ExplorerPanelId = (typeof EXPLORER_PANELS)[number];

/** Longest free-text search query kept in the URL. */
export const EXPLORER_SEARCH_MAX_LENGTH = 512;

/**
 * Debounce before a search-query-only change replaces the URL entry (#9849):
 * typing updates {@code ?search=} without adding history entries or firing a
 * router update per keystroke.
 */
export const EXPLORER_URL_SEARCH_DEBOUNCE_MS = 250;

/** View keys (design search internal names / guids) allowed in {@code ?view=}. */
const VIEW_KEY_RE = /^[A-Za-z0-9_. -]{1,128}$/;

const PANEL_SET: ReadonlySet<string> = new Set(EXPLORER_PANELS);

export interface ExplorerUrlState {
  /** Open folder; omitted for the product root. */
  path?: string;
  /** Running Views catalog key (name / guid). */
  view?: string;
  /** Free-text Search panel query. */
  search?: string;
  /** Open side panels (canonical order, deduplicated). */
  panels: ExplorerPanelId[];
}

export type ExplorerUrlSyncMode = "push" | "replace";

/**
 * Host seam used by {@code ExplorerRoute} to sync the shell with the router.
 * Absent when the shell renders standalone (tests, embeds).
 */
export interface ExplorerUrlSync {
  /** State parsed from the current location search. */
  state: ExplorerUrlState;
  /** Write the next state; {@code push} adds history, {@code replace} avoids typing spam. */
  onChange: (state: ExplorerUrlState, mode: ExplorerUrlSyncMode) => void;
}

function toParams(search: string | null | undefined): URLSearchParams {
  const raw = search ?? "";
  const q = raw.startsWith("?") ? raw.slice(1) : raw;
  return new URLSearchParams(q);
}

/** Validate a Views catalog key for {@code ?view=}. Returns undefined when unsafe. */
export function normalizeExplorerViewKey(
  raw: string | null | undefined,
): string | undefined {
  if (raw == null) {
    return undefined;
  }
  const t = raw.trim();
  if (t === "" || t === "." || t === "..") {
    return undefined;
  }
  return VIEW_KEY_RE.test(t) ? t : undefined;
}

/** Normalize the free-text search query. Blank, NUL, or oversized → undefined. */
export function normalizeExplorerSearchQuery(
  raw: string | null | undefined,
): string | undefined {
  if (raw == null) {
    return undefined;
  }
  if (raw.includes("\u0000") || raw.length > EXPLORER_SEARCH_MAX_LENGTH) {
    return undefined;
  }
  const t = raw.trim();
  return t === "" ? undefined : t;
}

/**
 * Normalize panel ids from a comma-separated string or list. Unknown ids are
 * dropped, duplicates collapsed, and output follows {@link EXPLORER_PANELS}.
 * When {@code options.ensureSearch} is set (non-empty search query) the search
 * panel is always included so a deep link with just {@code ?search=} opens it.
 */
export function normalizeExplorerPanels(
  raw: string | readonly string[] | null | undefined,
  options?: { ensureSearch?: boolean },
): ExplorerPanelId[] {
  const found = new Set<string>();
  const add = (value: string) => {
    const id = value.trim().toLowerCase();
    if (PANEL_SET.has(id)) {
      found.add(id);
    }
  };
  if (typeof raw === "string") {
    raw.split(",").forEach(add);
  } else if (Array.isArray(raw)) {
    for (const entry of raw) {
      if (typeof entry === "string") {
        entry.split(",").forEach(add);
      }
    }
  }
  if (options?.ensureSearch) {
    found.add("search");
  }
  return EXPLORER_PANELS.filter((id) => found.has(id));
}

/** Parse a location search string into validated Explorer URL state. */
export function parseExplorerUrlState(
  search: string | null | undefined,
): ExplorerUrlState {
  const params = toParams(search);
  const path = normalizeExplorerPath(params.get("path"));
  const view = normalizeExplorerViewKey(params.get("view"));
  const query = normalizeExplorerSearchQuery(params.get("search"));
  const panels = normalizeExplorerPanels(params.get("panel"), {
    ensureSearch: query != null,
  });
  const state: ExplorerUrlState = { panels };
  if (path) {
    state.path = path;
  }
  if (view) {
    state.view = view;
  }
  if (query) {
    state.search = query;
  }
  return state;
}

/**
 * Serialize Explorer URL state into a canonical query string without the
 * leading {@code ?}. Parameter order is fixed (path, view, search, panel) and
 * the root path is omitted.
 */
export function serializeExplorerUrlState(
  state: ExplorerUrlState | null | undefined,
): string {
  const params = new URLSearchParams();
  const path = normalizeExplorerPath(state?.path);
  if (path && path !== "/") {
    params.set("path", path);
  }
  const view = normalizeExplorerViewKey(state?.view);
  if (view) {
    params.set("view", view);
  }
  const query = normalizeExplorerSearchQuery(state?.search);
  if (query) {
    params.set("search", query);
  }
  const panels = normalizeExplorerPanels(state?.panels, {
    ensureSearch: query != null,
  });
  if (panels.length > 0) {
    params.set("panel", panels.join(","));
  }
  return params.toString();
}

/** Canonical form of {@code state}: every field validated and ordered. */
export function normalizeExplorerUrlState(
  state: ExplorerUrlState | null | undefined,
): ExplorerUrlState {
  return parseExplorerUrlState(serializeExplorerUrlState(state));
}

/**
 * True when two canonical query keys differ only in their {@code search}
 * value — the signal to {@code replace} history instead of pushing, so typing
 * in the Search box does not spam Back entries.
 */
export function isSearchOnlyExplorerUrlChange(
  prevKey: string,
  nextKey: string,
): boolean {
  const prev = toParams(prevKey);
  const next = toParams(nextKey);
  if (prev.get("search") === next.get("search")) {
    return false;
  }
  prev.delete("search");
  next.delete("search");
  return prev.toString() === next.toString();
}
