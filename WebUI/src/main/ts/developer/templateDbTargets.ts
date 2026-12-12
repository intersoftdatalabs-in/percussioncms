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
 * Editable Database publishing targets for the template detail panel (AS-05, #8068).
 *
 * <p>Classic DB publishing stores its connection and target-table configuration in
 * {@code $db.*} bindings ({@code $db.database}, {@code $db.drivertype},
 * {@code $db.resource}, {@code $db.origin}, {@code $db.action}, {@code $db.parent},
 * and {@code $db.child[n]}), consumed by {@code PSDatabaseAssembler}.
 */
import type { TemplateBindingSummary } from "../api/developer/types";

/** Binding-variable prefix that marks a DB publishing target row. */
export const DB_BINDING_PREFIX = "$db.";

/** Core connection/table binding variables for DB publishing. */
export const DB_STANDARD_VARIABLES = [
  "$db.database",
  "$db.drivertype",
  "$db.resource",
  "$db.origin",
  "$db.action",
  "$db.parent",
] as const;

/**
 * True when a binding variable names a DB publishing target: a string whose
 * trimmed value starts with {@code $db.} (case-insensitive).
 */
export function isDbBindingVariable(variable: unknown): boolean {
  if (typeof variable !== "string") {
    return false;
  }
  return variable.trim().toLowerCase().startsWith(DB_BINDING_PREFIX);
}

/**
 * The DB publishing target rows of a bindings list, in server order.
 * Non-array, null, and missing inputs yield an empty list.
 */
export function selectDbTargetBindings(
  bindings: readonly TemplateBindingSummary[] | null | undefined,
): TemplateBindingSummary[] {
  if (!Array.isArray(bindings)) {
    return [];
  }
  return bindings.filter((b) => b != null && isDbBindingVariable(b.variable));
}

/**
 * Looks up the expression for a given {@code $db.*} variable (case-insensitive).
 */
export function getDbBindingExpression(
  bindings: readonly TemplateBindingSummary[] | null | undefined,
  variable: string,
): string {
  const target = variable.trim().toLowerCase();
  if (!Array.isArray(bindings)) return "";
  const match = bindings.find(
    (b) => b != null && typeof b.variable === "string" && b.variable.trim().toLowerCase() === target,
  );
  return match?.expression ?? "";
}

/**
 * Computes the next available {@code $db.child[N]} variable name.
 */
export function nextDbChildVariable(
  bindings: readonly TemplateBindingSummary[] | null | undefined,
): string {
  let maxIndex = -1;
  if (Array.isArray(bindings)) {
    for (const b of bindings) {
      if (!b || typeof b.variable !== "string") continue;
      const m = /^\$db\.child\[(\d+)\]$/i.exec(b.variable.trim());
      if (m) {
        const idx = Number(m[1]);
        if (idx > maxIndex) maxIndex = idx;
      }
    }
  }
  return `$db.child[${maxIndex + 1}]`;
}

/**
 * Updates an existing {@code $db.*} binding (case-insensitive) or appends a new
 * binding at the next execution order. Preserves {@code rowId} when present on
 * generic binding rows.
 */
export function upsertDbTargetBinding<T extends TemplateBindingSummary>(
  bindings: readonly T[],
  variable: string,
  expression: string,
  createRow: (order: number, variable: string, expression: string) => T,
): T[] {
  const norm = variable.trim().toLowerCase();
  const idx = bindings.findIndex(
    (b) => b != null && typeof b.variable === "string" && b.variable.trim().toLowerCase() === norm,
  );
  if (idx >= 0) {
    return bindings.map((b, i) => (i === idx ? { ...b, expression } : b));
  }
  const maxOrder = bindings.reduce(
    (max, b, i) => Math.max(max, b.executionOrder ?? i + 1),
    0,
  );
  return [...bindings, createRow(maxOrder + 1, variable.trim(), expression)];
}

/**
 * Removes the matching {@code $db.*} binding (case-insensitive) from the list.
 * When a {@code $db.child[n]} binding is removed, remaining {@code $db.child[n]}
 * bindings are renumbered contiguously from {@code 0} so {@code PSDatabaseAssembler}
 * never stops early on a sparse index gap.
 */
export function removeDbTargetBinding<T extends TemplateBindingSummary>(
  bindings: readonly T[],
  variable: string,
): T[] {
  const norm = variable.trim().toLowerCase();
  const filtered = bindings.filter(
    (b) => !b || typeof b.variable !== "string" || b.variable.trim().toLowerCase() !== norm,
  );
  if (!/^\$db\.child\[\d+\]$/.test(norm)) {
    return filtered;
  }
  let childIdx = 0;
  return filtered.map((b) => {
    if (!b || typeof b.variable !== "string") return b;
    if (/^\$db\.child\[\d+\]$/i.test(b.variable.trim())) {
      return { ...b, variable: `$db.child[${childIdx++}]` };
    }
    return b;
  });
}
