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
 * Catalog-backed suggestion lists for the Explorer Search panel structured
 * filters (#9917, parent #4530).
 *
 * <p>Content-type suggestions come from the design content-type catalog
 * ({@code GET /services/contenttypes}) using the label the index stores in
 * {@code sys_contenttypename}; workflow-state suggestions union each
 * workflow's state choices ({@code GET /services/workflowmanagement/workflows/
 * {name}/states/choices}) because {@code sys_statename} indexes state names.
 * Both loaders fail open to an empty list — the filter inputs keep working as
 * free-text fields when a catalog cannot be loaded.</p>
 */

import { get } from "../api/client";
import { listContentTypes } from "../api/developer/contentTypesApi";
import { listWorkflows } from "../api/developer/workflowsApi";
import { PATHS } from "../api/paths";

/** Minimal content-type shape needed for filter suggestions. */
export interface ContentTypeOptionSource {
  name?: string;
  label?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function sortUnique(values: Iterable<string>): string[] {
  const seen = new Set<string>();
  for (const value of values) {
    const trimmed = value.trim();
    if (trimmed) {
      seen.add(trimmed);
    }
  }
  return [...seen].sort((a, b) =>
    a.localeCompare(b, undefined, { sensitivity: "base" }),
  );
}

/**
 * Sorted, de-duplicated content-type labels (`label` preferred, internal
 * `name` fallback) for the content-type filter datalist.
 */
export function contentTypeOptionLabels(
  types: ReadonlyArray<ContentTypeOptionSource> | null | undefined,
): string[] {
  const labels: string[] = [];
  for (const type of types ?? []) {
    const label = (type?.label ?? "").trim() || (type?.name ?? "").trim();
    if (label) {
      labels.push(label);
    }
  }
  return sortUnique(labels);
}

/**
 * Parse a {@code PSEnumVals} payload (wrapped as {@code {EnumVals:{entries}}}
 * or flat {@code {entries}}) into sorted state names. Each
 * {@code EnumVal.value} is the state name.
 */
export function parseWorkflowStateChoices(payload: unknown): string[] {
  const root = asRecord(payload);
  if (!root) {
    return [];
  }
  const body =
    asRecord(root.EnumVals) ?? asRecord(root.enumVals) ?? root;
  const entries = body?.entries ?? body?.Entries;
  if (!Array.isArray(entries)) {
    return [];
  }
  const names: string[] = [];
  for (const entry of entries) {
    const row = asRecord(entry);
    if (!row) {
      continue;
    }
    const value = typeof row.value === "string" ? row.value.trim() : "";
    if (value) {
      names.push(value);
    }
  }
  return sortUnique(names);
}

/** Default content-type filter suggestions (fail-open). */
export async function loadContentTypeFilterOptions(): Promise<string[]> {
  try {
    return contentTypeOptionLabels(await listContentTypes());
  } catch {
    return [];
  }
}

/**
 * Default workflow-state filter suggestions (fail-open): union the state
 * choices of every workflow in the workflow catalog. A single workflow's
 * failure keeps the other workflows' states.
 */
export async function loadWorkflowStateFilterOptions(): Promise<string[]> {
  try {
    const workflows = await listWorkflows();
    const workflowNames = sortUnique(
      workflows.map((workflow) => workflow?.workflowName ?? ""),
    );
    const states: string[] = [];
    for (const workflowName of workflowNames) {
      try {
        const payload = await get<unknown>(
          `${PATHS.WORKFLOWS}${encodeURIComponent(workflowName)}/states/choices`,
        );
        states.push(...parseWorkflowStateChoices(payload));
      } catch {
        // Keep the union of workflows that answered.
      }
    }
    return sortUnique(states);
  } catch {
    return [];
  }
}
