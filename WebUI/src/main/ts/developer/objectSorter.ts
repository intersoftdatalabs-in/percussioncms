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
 * Developer Object Sorter — multi-catalog list organization (#8124 / #4344).
 *
 * <p>Pure sorting/parsing helpers. Per-catalog sort mode and custom order are
 * persisted as CMS user preferences by {@code objectSorterPreferences.ts}
 * ({@code developer.objectSorter.<catalog>}); this module never touches
 * storage so it stays trivially testable.</p>
 */

/** Catalogs the Object Sorter panel can organize (issue #8124). */
export const OBJECT_SORTER_CATALOGS = [
  "contentTypes",
  "templates",
  "slots",
  "keywords",
  "workflows",
] as const;

export type ObjectSorterCatalog = (typeof OBJECT_SORTER_CATALOGS)[number];

export const DEFAULT_OBJECT_SORTER_CATALOG: ObjectSorterCatalog = "contentTypes";

/** Preference-name prefix — one persisted preference per catalog. */
export const OBJECT_SORTER_PREF_PREFIX = "developer.objectSorter";

export const OBJECT_SORTER_PREF_VERSION = 1 as const;

export const OBJECT_SORTER_MODES = [
  "label-asc",
  "label-desc",
  "name-asc",
  "name-desc",
  "custom",
] as const;

export type ObjectSorterMode = (typeof OBJECT_SORTER_MODES)[number];

export const DEFAULT_OBJECT_SORTER_MODE: ObjectSorterMode = "label-asc";

export type ObjectSorterRow = {
  id: string;
  name: string;
  label: string;
};

export type ObjectSorterPreference = {
  version: typeof OBJECT_SORTER_PREF_VERSION;
  mode: ObjectSorterMode;
  customOrder: string[];
};

/** Stable CMS user-preference name for one catalog, e.g. developer.objectSorter.templates. */
export function objectSorterPreferenceName(catalog: ObjectSorterCatalog): string {
  return `${OBJECT_SORTER_PREF_PREFIX}.${catalog}`;
}

export function isObjectSorterCatalog(value: unknown): value is ObjectSorterCatalog {
  return (
    typeof value === "string" &&
    (OBJECT_SORTER_CATALOGS as readonly string[]).includes(value)
  );
}

export function defaultObjectSorterPreference(): ObjectSorterPreference {
  return {
    version: OBJECT_SORTER_PREF_VERSION,
    mode: DEFAULT_OBJECT_SORTER_MODE,
    customOrder: [],
  };
}

export function isObjectSorterMode(value: unknown): value is ObjectSorterMode {
  return (
    typeof value === "string" &&
    (OBJECT_SORTER_MODES as readonly string[]).includes(value)
  );
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asIdList(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") {
      continue;
    }
    const id = item.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push(id);
  }
  return out;
}

export function parseObjectSorterPreference(raw: unknown): ObjectSorterPreference {
  const rec = asRecord(raw);
  if (!rec) {
    return defaultObjectSorterPreference();
  }
  const mode = isObjectSorterMode(rec.mode) ? rec.mode : DEFAULT_OBJECT_SORTER_MODE;
  return {
    version: OBJECT_SORTER_PREF_VERSION,
    mode,
    customOrder: asIdList(rec.customOrder),
  };
}

/**
 * Parse a persisted preference value. Accepts the raw JSON string stored in
 * the preference row, an already-parsed object, or a blank/unset value.
 */
export function parseObjectSorterPreferenceValue(
  raw: unknown,
): ObjectSorterPreference {
  if (raw == null || raw === "") {
    return defaultObjectSorterPreference();
  }
  if (typeof raw === "string") {
    try {
      return parseObjectSorterPreference(JSON.parse(raw) as unknown);
    } catch {
      return defaultObjectSorterPreference();
    }
  }
  return parseObjectSorterPreference(raw);
}

/** Serialize a preference into the JSON string persisted in the preference row. */
export function serializeObjectSorterPreference(
  pref: ObjectSorterPreference,
): string {
  const body: ObjectSorterPreference = {
    version: OBJECT_SORTER_PREF_VERSION,
    mode: isObjectSorterMode(pref.mode) ? pref.mode : DEFAULT_OBJECT_SORTER_MODE,
    customOrder: asIdList(pref.customOrder),
  };
  return JSON.stringify(body);
}

function localeCmp(a: string, b: string): number {
  return a.localeCompare(b, undefined, { sensitivity: "base" });
}

function sortKey(row: ObjectSorterRow, field: "name" | "label"): string {
  if (field === "name") {
    return row.name || row.label;
  }
  return row.label || row.name;
}

export function compareObjectSorterRows(
  a: ObjectSorterRow,
  b: ObjectSorterRow,
  mode: ObjectSorterMode,
): number {
  switch (mode) {
    case "name-asc":
      return localeCmp(sortKey(a, "name"), sortKey(b, "name"));
    case "name-desc":
      return localeCmp(sortKey(b, "name"), sortKey(a, "name"));
    case "label-desc":
      return localeCmp(sortKey(b, "label"), sortKey(a, "label"));
    case "label-asc":
    case "custom":
    default:
      return localeCmp(sortKey(a, "label"), sortKey(b, "label"));
  }
}

export function applyObjectSorter<T>(
  items: readonly T[],
  toRow: (item: T) => ObjectSorterRow,
  pref: ObjectSorterPreference,
): T[] {
  const copy = [...items];
  if (pref.mode === "custom" && pref.customOrder.length > 0) {
    const index = new Map(pref.customOrder.map((id, i) => [id, i]));
    copy.sort((left, right) => {
      const a = toRow(left);
      const b = toRow(right);
      const ia = index.has(a.id) ? (index.get(a.id) as number) : Number.MAX_SAFE_INTEGER;
      const ib = index.has(b.id) ? (index.get(b.id) as number) : Number.MAX_SAFE_INTEGER;
      if (ia !== ib) {
        return ia - ib;
      }
      return localeCmp(sortKey(a, "label"), sortKey(b, "label"));
    });
    return copy;
  }
  const mode = pref.mode === "custom" ? DEFAULT_OBJECT_SORTER_MODE : pref.mode;
  copy.sort((left, right) => compareObjectSorterRows(toRow(left), toRow(right), mode));
  return copy;
}

export function moveObjectSorterId(
  order: readonly string[],
  id: string,
  direction: "up" | "down",
): string[] {
  const next = [...order];
  const i = next.indexOf(id);
  if (i < 0) {
    return next;
  }
  const j = direction === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= next.length) {
    return next;
  }
  const swap = next[i];
  next[i] = next[j];
  next[j] = swap;
  return next;
}

export function customOrderFromRows(rows: readonly ObjectSorterRow[]): string[] {
  return rows.map((row) => row.id).filter((id) => id.length > 0);
}
