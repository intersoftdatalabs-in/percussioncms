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

import type { AccessFilter } from "./configurationCatalogShared";

/**
 * URL deep-link state for the Configuration Catalog browse view (#9795).
 *
 * <p>The active browse filters and the inspected key round-trip through the
 * address bar so a filtered view (or a specific key) can be bookmarked,
 * reloaded, or shared. Canonical query params (defaults omitted):</p>
 *
 * <ul>
 *   <li>{@code q} — free-text search draft</li>
 *   <li>{@code category}, {@code sourceFile} — dropdown filters</li>
 *   <li>{@code visibility} — {@code ADMIN} | {@code DEVELOPER}</li>
 *   <li>{@code access} — {@code writable} | {@code readonly} (the Show pills;
 *       {@code all} is the default and omitted). The legacy server spelling
 *       {@code readOnly=1/0} is accepted on parse as an alias.</li>
 *   <li>{@code modifiedOnly=1}, {@code pendingRestart=1} — toggles
 *       ({@code pendingRestartOnly} accepted as a parse alias)</li>
 *   <li>{@code key} — the inspected entry key</li>
 * </ul>
 *
 * <p>Parsing is fail-soft: unknown/invalid values fall back to defaults so a
 * hand-edited or stale link degrades to a plain browse view instead of an
 * error. Serialization preserves unrelated params already on the URL
 * ({@code entry}, {@code tab}, {@code tool}, …) — it only owns the keys
 * above.</p>
 */
export interface ConfigurationCatalogUrlState {
  query: string;
  category: string;
  sourceFile: string;
  visibility: string;
  accessFilter: AccessFilter;
  modifiedOnly: boolean;
  pendingRestartOnly: boolean;
  key: string;
}

export const DEFAULT_CONFIGURATION_CATALOG_URL_STATE: ConfigurationCatalogUrlState = {
  query: "",
  category: "",
  sourceFile: "",
  visibility: "",
  accessFilter: "all",
  modifiedOnly: false,
  pendingRestartOnly: false,
  key: "",
};

/** Every query param owned by the catalog deep-link (canonical + accepted aliases). */
export const CONFIGURATION_CATALOG_URL_PARAMS = [
  "q",
  "category",
  "sourceFile",
  "visibility",
  "access",
  "readOnly",
  "modifiedOnly",
  "pendingRestart",
  "pendingRestartOnly",
  "key",
] as const;

function toParams(search: string | URLSearchParams): URLSearchParams {
  if (typeof search !== "string") {
    return new URLSearchParams(search.toString());
  }
  return new URLSearchParams(search.startsWith("?") ? search.slice(1) : search);
}

function parseBooleanFlag(params: URLSearchParams, ...names: string[]): boolean {
  for (const name of names) {
    const raw = params.get(name);
    if (raw != null) {
      const value = raw.trim().toLowerCase();
      return value === "1" || value === "true";
    }
  }
  return false;
}

function parseAccessFilter(params: URLSearchParams): AccessFilter {
  const access = params.get("access")?.trim().toLowerCase();
  if (access === "writable" || access === "readonly" || access === "all") {
    return access;
  }
  // Alias: the server browse-filter spelling readOnly=1/0 (#9482).
  const readOnly = params.get("readOnly");
  if (readOnly != null) {
    const value = readOnly.trim().toLowerCase();
    if (value === "1" || value === "true") {
      return "readonly";
    }
    if (value === "0" || value === "false") {
      return "writable";
    }
  }
  return "all";
}

/**
 * Parse catalog URL state from a query string (leading {@code ?} optional)
 * or an existing {@link URLSearchParams}. Invalid enum/boolean values fall
 * back to defaults; text values are returned verbatim (trimmed).
 */
export function parseConfigurationCatalogUrl(
  search: string | URLSearchParams,
): ConfigurationCatalogUrlState {
  const params = toParams(search);
  const visibility = (params.get("visibility") ?? "").trim().toUpperCase();
  return {
    query: (params.get("q") ?? "").trim(),
    category: (params.get("category") ?? "").trim(),
    sourceFile: (params.get("sourceFile") ?? "").trim(),
    visibility: visibility === "ADMIN" || visibility === "DEVELOPER" ? visibility : "",
    accessFilter: parseAccessFilter(params),
    modifiedOnly: parseBooleanFlag(params, "modifiedOnly"),
    pendingRestartOnly: parseBooleanFlag(params, "pendingRestart", "pendingRestartOnly"),
    key: (params.get("key") ?? "").trim(),
  };
}

/**
 * Serialize catalog URL state onto {@code base} (unrelated params preserved,
 * owned params replaced with their canonical non-default spellings).
 */
export function serializeConfigurationCatalogUrl(
  state: ConfigurationCatalogUrlState,
  base?: string | URLSearchParams,
): URLSearchParams {
  const params = base != null ? toParams(base) : new URLSearchParams();
  for (const name of CONFIGURATION_CATALOG_URL_PARAMS) {
    params.delete(name);
  }
  if (state.query.trim() !== "") {
    params.set("q", state.query);
  }
  if (state.category.trim() !== "") {
    params.set("category", state.category);
  }
  if (state.sourceFile.trim() !== "") {
    params.set("sourceFile", state.sourceFile);
  }
  if (state.visibility.trim() !== "") {
    params.set("visibility", state.visibility.trim().toUpperCase());
  }
  if (state.accessFilter !== "all") {
    params.set("access", state.accessFilter);
  }
  if (state.modifiedOnly) {
    params.set("modifiedOnly", "1");
  }
  if (state.pendingRestartOnly) {
    params.set("pendingRestart", "1");
  }
  if (state.key.trim() !== "") {
    params.set("key", state.key);
  }
  return params;
}

/** Canonical catalog params for a state, with no unrelated params carried over. */
export function configurationCatalogUrlParams(
  state: ConfigurationCatalogUrlState,
): URLSearchParams {
  return serializeConfigurationCatalogUrl(state);
}

/**
 * Replace the current URL query string with the serialized state via
 * {@code history.replaceState} (no navigation, no history entry — the SPA
 * route does not change). Unrelated params and the hash are preserved.
 * No-ops outside a browser-like window or when the URL is already exact.
 */
export function replaceConfigurationCatalogUrl(state: ConfigurationCatalogUrlState): void {
  if (typeof window === "undefined" || !window.history?.replaceState) {
    return;
  }
  try {
    const params = serializeConfigurationCatalogUrl(state, window.location.search);
    const queryString = params.toString();
    const next = `${window.location.pathname}${queryString ? `?${queryString}` : ""}${
      window.location.hash ?? ""
    }`;
    const current = `${window.location.pathname}${window.location.search ?? ""}${
      window.location.hash ?? ""
    }`;
    if (next !== current) {
      window.history.replaceState(null, "", next);
    }
  } catch {
    // A blocked history write (embedded/test frames) must never break browse.
  }
}
