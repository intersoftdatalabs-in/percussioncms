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
 * Snippet-template choices for managed inline-template insertion (#9846,
 * extracted from the Content Editor TipTap plugin bar so the Active Assembly
 * inline toolbar resolves the same variant ids). The variant id becomes
 * {@code sys_dependentvariantid}, which {@code PSInlineLinkField} requires
 * on every {@code inlinetype="rxvariant"} anchor.
 */

import type { MenuAction } from "../../api/contentExplorer/types";

/** Snippet-template choice offered after a managed inline-template pick. */
export interface TemplateChoice {
  id: string;
  label: string;
}

/**
 * Read the snippet-template id out of a mapped template menu action —
 * same parameter/query contract the Explorer Active Assembly preview uses
 * ({@code sys_template} / {@code templateId} / {@code sys_variantid}).
 */
export function templateIdFromMenuAction(action: MenuAction): number | null {
  for (const p of action.parameters ?? []) {
    const key = (p.name ?? "").toLowerCase();
    if (key === "sys_template" || key === "templateid" || key === "sys_variantid") {
      const id = Number(p.value);
      if (Number.isFinite(id) && id > 0) {
        return id;
      }
    }
  }
  try {
    const params = new URL(action.url ?? "", "http://localhost/").searchParams;
    let raw: string | null = null;
    params.forEach((value, key) => {
      if (raw != null) {
        return;
      }
      const normalized = key.toLowerCase();
      if (
        normalized === "sys_template" ||
        normalized === "templateid" ||
        normalized === "sys_variantid"
      ) {
        raw = value;
      }
    });
    const id = raw == null ? NaN : Number(raw);
    if (Number.isFinite(id) && id > 0) {
      return id;
    }
  } catch {
    /* relative or absent action URL: no template id */
  }
  return null;
}

/** Depth-first snippet-template choices from mapped template menus. */
export function collectTemplateChoices(
  actions: readonly MenuAction[],
): TemplateChoice[] {
  const out: TemplateChoice[] = [];
  const seen = new Set<string>();
  const visit = (list: readonly MenuAction[]): void => {
    for (const action of list) {
      const id = templateIdFromMenuAction(action);
      if (id != null) {
        const key = String(id);
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ id: key, label: action.label || action.name });
        }
      }
      if (action.children && action.children.length > 0) {
        visit(action.children);
      }
    }
  };
  visit(actions);
  return out;
}
