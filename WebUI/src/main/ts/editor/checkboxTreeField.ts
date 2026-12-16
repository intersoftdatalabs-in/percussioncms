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
 * Value codec for the taxonomy checkbox tree (#8341). The legacy
 * {@code PSCheckboxTreeApplet} stored selected node ids as a semicolon
 * delimited string and accepted comma or semicolon on input
 * ({@code getTokens}), so existing stored values keep round-tripping.
 */

import type { CategoryNode } from "../workflowAdmin/category/CategoriesSection";

/** Split a stored value into node ids (comma or semicolon, trimmed). */
export function parseCheckboxTreeValue(
  value: string | undefined | null,
): string[] {
  return String(value ?? "")
    .split(/[;,]/)
    .map((token) => token.trim())
    .filter((token) => token !== "");
}

/** Serialize node ids in the legacy semicolon-delimited form. */
export function formatCheckboxTreeValue(ids: readonly string[]): string {
  return ids.join(";");
}

/**
 * Serialize a selection in tree order (the applet walked the tree front to
 * back), keeping any selected id the loaded tree no longer carries so an
 * edit never silently drops a stored value for a hidden/deleted node.
 */
export function orderedCheckboxTreeValue(
  nodes: readonly CategoryNode[],
  selected: ReadonlySet<string>,
): string {
  const ordered: string[] = [];
  const seen = new Set<string>();
  const walk = (list: readonly CategoryNode[]): void => {
    for (const node of list) {
      if (node.selectable && selected.has(node.id) && !seen.has(node.id)) {
        ordered.push(node.id);
        seen.add(node.id);
      }
      walk(node.childNodes);
    }
  };
  walk(nodes);
  for (const id of selected) {
    if (!seen.has(id)) {
      ordered.push(id);
      seen.add(id);
    }
  }
  return formatCheckboxTreeValue(ordered);
}
