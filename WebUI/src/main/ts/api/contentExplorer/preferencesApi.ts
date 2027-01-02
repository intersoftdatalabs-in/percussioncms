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
 * Thin typed client for Content Explorer per-user view preferences (column
 * visibility, column widths, and row density) over the public
 * {@code PreferenceResource} ({@code /services/preferences}; #9920 /
 * parent #4530).
 *
 * <p>This is not a parallel preference store: it wraps the shared
 * {@link ../preferences/preferencesApi} PreferenceResource client so the
 * Explorer detail grid survives a fresh browser (server-backed) while
 * {@code localStorage} stays the fast initial cache / offline fallback.</p>
 *
 * <p>Backend key/value limits verified against
 * {@code PSX_PERSISTEDPROPERTYVALUES} ({@code cmsTableDef.xml}):
 * {@code CATEGORY VARCHAR(25)}, {@code CONTEXT VARCHAR(25)},
 * {@code PROPERTYNAME VARCHAR(50)}, {@code USERNAME VARCHAR(100)}, and
 * {@code PROPERTYVALUE CLOB} (no fixed value length). The Explorer
 * preference names/category below are pinned under those limits by
 * {@code WebUI/src/test/ts/api/contentExplorerPreferencesApi.test.ts}.</p>
 */

import { del, type ApiError } from "../client";
import { PATHS } from "../paths";
import {
  getAllUserPreferences,
  saveUserPreference,
  wrapUserPreferenceForWire,
} from "../preferences/preferencesApi";

/** Preference category grouping Content Explorer view settings. */
export const EXPLORER_VIEW_PREF_CATEGORY = "content_explorer";

/** Private context — per-user preference, never shared across users. */
export const EXPLORER_VIEW_PREF_CONTEXT = "private";

/**
 * Preference names. They intentionally mirror the legacy localStorage keys in
 * {@code contentExplorer/DetailList.tsx} so a user's existing browser cache
 * maps 1:1 to the server record (pinned by the DetailList preference tests).
 */
export const EXPLORER_HIDDEN_COLUMNS_PREF =
  "perc.explorer.detailColumns.hidden.v1";
export const EXPLORER_DENSITY_PREF = "perc.explorer.detailDensity.v1";
export const EXPLORER_COLUMN_WIDTHS_PREF =
  "perc.explorer.detailColumnWidths.v1";

/** Every preference name owned by the Content Explorer detail grid. */
export const EXPLORER_VIEW_PREF_NAMES = [
  EXPLORER_HIDDEN_COLUMNS_PREF,
  EXPLORER_DENSITY_PREF,
  EXPLORER_COLUMN_WIDTHS_PREF,
] as const;

export type ExplorerViewPreferenceName =
  (typeof EXPLORER_VIEW_PREF_NAMES)[number];

/** Raw string values keyed by preference name. */
export type ExplorerViewPreferenceValues = Partial<
  Record<ExplorerViewPreferenceName, string>
>;

/**
 * Column limits from {@code PSX_PERSISTEDPROPERTYVALUES}
 * ({@code modules/perc-distribution-tree/.../cmsTableDef.xml}).
 */
export const EXPLORER_PREF_MAX_NAME_LENGTH = 50;
export const EXPLORER_PREF_MAX_CATEGORY_LENGTH = 25;
export const EXPLORER_PREF_MAX_CONTEXT_LENGTH = 25;
export const EXPLORER_PREF_MAX_USERNAME_LENGTH = 100;

function isNotFound(err: unknown): boolean {
  const api = err as ApiError;
  return !!api && typeof api.status === "number" && api.status === 404;
}

/** True when {@code name} is one of the Explorer view preference names. */
export function isExplorerViewPreferenceName(
  name: string,
): name is ExplorerViewPreferenceName {
  return (EXPLORER_VIEW_PREF_NAMES as readonly string[]).includes(name);
}

/**
 * Load every stored Content Explorer view preference for the signed-in user.
 *
 * <p>Uses one {@code GET /services/preferences/} list call and returns only
 * the three Explorer keys (non-blank values). Missing keys stay absent so the
 * caller keeps its {@code localStorage} cache; an empty object means the
 * server has nothing stored (or the response carried no matching prefs).</p>
 */
export async function loadExplorerViewPreferences(): Promise<ExplorerViewPreferenceValues> {
  const all = await getAllUserPreferences();
  const values: ExplorerViewPreferenceValues = {};
  for (const pref of all) {
    const name = typeof pref.name === "string" ? pref.name.trim() : "";
    if (!isExplorerViewPreferenceName(name)) {
      continue;
    }
    const category =
      typeof pref.category === "string" ? pref.category.trim() : "";
    if (category !== "" && category !== EXPLORER_VIEW_PREF_CATEGORY) {
      continue;
    }
    const context = typeof pref.context === "string" ? pref.context.trim() : "";
    if (context !== "" && context !== EXPLORER_VIEW_PREF_CONTEXT) {
      continue;
    }
    const value = pref.value == null ? "" : String(pref.value);
    if (value.trim() === "") {
      continue;
    }
    values[name] = value;
  }
  return values;
}

/**
 * Persist one Content Explorer view preference for {@code userName}.
 *
 * <p>Wire body is root-wrapped by {@link saveUserPreference}. The
 * {@code userName} is the authenticated SPA bootstrap user and must be set
 * for the server row.</p>
 */
export async function saveExplorerViewPreference(
  name: ExplorerViewPreferenceName,
  value: string,
  userName: string,
): Promise<void> {
  await saveUserPreference({
    name,
    value: value ?? "",
    category: EXPLORER_VIEW_PREF_CATEGORY,
    context: EXPLORER_VIEW_PREF_CONTEXT,
    userName: (userName ?? "").trim(),
  });
}

/**
 * Persist a batch of Content Explorer view preferences sequentially so the
 * three writes never race each other on the same preference row client.
 */
export async function saveExplorerViewPreferences(
  values: ExplorerViewPreferenceValues,
  userName: string,
): Promise<void> {
  for (const name of EXPLORER_VIEW_PREF_NAMES) {
    const value = values[name];
    if (value === undefined) {
      continue;
    }
    await saveExplorerViewPreference(name, value, userName);
  }
}

/**
 * Delete one Content Explorer view preference for the signed-in user
 * ({@code DELETE /services/preferences/}, root-wrapped {@code UserPreference}).
 * A 404 means the key was already absent and is treated as success.
 */
export async function deleteExplorerViewPreference(
  name: ExplorerViewPreferenceName,
  userName: string,
): Promise<void> {
  const wire = wrapUserPreferenceForWire({
    name,
    value: "",
    category: EXPLORER_VIEW_PREF_CATEGORY,
    context: EXPLORER_VIEW_PREF_CONTEXT,
    userName: (userName ?? "").trim(),
  });
  try {
    await del(PATHS.PREFERENCES, undefined, wire);
  } catch (err: unknown) {
    if (isNotFound(err)) {
      return;
    }
    throw err;
  }
}

/**
 * Clear every Content Explorer view preference on the server ("Reset view
 * defaults"). Each key is attempted even when an earlier delete fails, so an
 * offline/unreachable server never blocks clearing the remaining keys or the
 * caller's local reset. Returns the number of delete requests that failed
 * (non-404); callers may ignore it because local state is already reset.
 */
export async function clearExplorerViewPreferences(
  userName: string,
): Promise<{ failed: number }> {
  const results = await Promise.allSettled(
    EXPLORER_VIEW_PREF_NAMES.map((name) =>
      deleteExplorerViewPreference(name, userName),
    ),
  );
  return {
    failed: results.filter((result) => result.status === "rejected").length,
  };
}
