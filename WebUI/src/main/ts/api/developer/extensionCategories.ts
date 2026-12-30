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

import type { ExtensionDef } from "./types";

/**
 * Extension registration category helpers (SY-01, parent #1690).
 *
 * <p>The REST {@code Extension.category} is an optional informational grouping token set at
 * registration (see {@code ExtensionAdaptor.resolveRegistrationCategory}). Blank means
 * uncategorized. The catalog filter uses the sentinel below for uncategorized rows; it cannot
 * collide with a valid category token because parentheses are rejected by the pattern.</p>
 */

/** Max category token length accepted by REST registration (ExtensionAdaptor.MAX_CATEGORY_LENGTH). */
export const EXTENSION_CATEGORY_MAX_LENGTH = 100;

/** Registration category token: letters, digits, underscore, or hyphen; blank allowed. */
export const EXTENSION_CATEGORY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,99}$/;

/** Catalog filter sentinel selecting uncategorized extensions (blank category). */
export const UNCATEGORIZED_EXTENSION_FILTER = "(uncategorized)";

/** Trim an extension category for display/write; null/undefined becomes "". */
export function normalizeExtensionCategory(raw: string | undefined | null): string {
  return raw == null ? "" : String(raw).trim();
}

/**
 * True when the category is accepted for registration: blank (uncategorized) or a single token
 * up to {@link EXTENSION_CATEGORY_MAX_LENGTH} characters.
 */
export function isValidExtensionCategory(raw: string | undefined | null): boolean {
  const value = normalizeExtensionCategory(raw);
  if (!value) {
    return true;
  }
  return value.length <= EXTENSION_CATEGORY_MAX_LENGTH && EXTENSION_CATEGORY_PATTERN.test(value);
}

/** Distinct non-blank categories from a catalog list, sorted case-insensitively. */
export function extensionCategorySuggestions(
  items: readonly ExtensionDef[] | null | undefined,
): string[] {
  const byKey = new Map<string, string>();
  for (const ext of items || []) {
    const category = normalizeExtensionCategory(ext.category);
    if (category) {
      const key = category.toLowerCase();
      if (!byKey.has(key)) {
        byKey.set(key, category);
      }
    }
  }
  return Array.from(byKey.values()).sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

/** True when at least one catalog row has a blank category (uncategorized). */
export function hasUncategorizedExtensions(
  items: readonly ExtensionDef[] | null | undefined,
): boolean {
  return (items || []).some((ext) => normalizeExtensionCategory(ext.category).length === 0);
}

/**
 * Catalog category filter predicate. {@code filter} is {@code ""} (all), a category token
 * (case-insensitive match), or {@link UNCATEGORIZED_EXTENSION_FILTER} (blank category).
 */
export function extensionMatchesCategory(
  ext: Pick<ExtensionDef, "category">,
  filter: string | undefined | null,
): boolean {
  const raw = normalizeExtensionCategory(filter);
  const category = normalizeExtensionCategory(ext.category);
  if (!raw) {
    return true;
  }
  if (raw === UNCATEGORIZED_EXTENSION_FILTER) {
    return category.length === 0;
  }
  return category.toLowerCase() === raw.toLowerCase();
}
