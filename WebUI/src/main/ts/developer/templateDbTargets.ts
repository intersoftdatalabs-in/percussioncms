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
 * Derived read-only Database publishing targets for the template detail
 * panel (AS-05, #7572; parent #7494, design #7541).
 *
 * <p>Classic DB publishing has no target-table entity to surface — the
 * template's DB publishing targets ARE its {@code $db.*} bindings
 * ({@code $db.database}, {@code $db.drivertype}, {@code $db.resource},
 * {@code $db.origin}, {@code $db.parent} plus child-table expressions),
 * consumed by {@code PSDatabaseAssembler}. The REST
 * {@code TemplateDetail.bindings} payload already carries every binding row
 * read-only, so this selector derives the section rows client-side with no
 * REST wire change. Templates without {@code $db.*} bindings are not
 * DB-published and render no section.
 */
import type { TemplateBindingSummary } from "../api/developer/types";

/** Binding-variable prefix that marks a DB publishing target row. */
export const DB_BINDING_PREFIX = "$db.";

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
 * Non-array, null, and missing inputs yield an empty list (no section).
 */
export function selectDbTargetBindings(
  bindings: readonly TemplateBindingSummary[] | null | undefined,
): TemplateBindingSummary[] {
  if (!Array.isArray(bindings)) {
    return [];
  }
  return bindings.filter((b) => b != null && isDbBindingVariable(b.variable));
}
