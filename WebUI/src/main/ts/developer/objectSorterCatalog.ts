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
 * Developer Object Sorter catalog loaders (#8124 / parent #1690).
 *
 * <p>Maps the existing Developer catalog REST endpoints onto the uniform
 * {@link ObjectSorterRow} shape (id / name / label) used by the multi-catalog
 * Object Sorter panel. Read-only: this module never mutates a catalog.</p>
 */

import {
  asContentTypeText,
  contentTypeSelectionKey,
  listContentTypes,
} from "../api/developer/contentTypesApi";
import { listSlots, listTemplates } from "../api/developer/assemblyApi";
import { listKeywords } from "../api/developer/keywordsApi";
import { listWorkflows } from "../api/developer/workflowsApi";
import type {
  ContentTypeSummary,
  KeywordSummary,
  SlotSummary,
  TemplateSummary,
  WorkflowDef,
} from "../api/developer/types";
import { DEV_MSG } from "./messages";
import type { ObjectSorterCatalog, ObjectSorterRow } from "./objectSorter";

function firstNonBlank(...values: unknown[]): string {
  for (const value of values) {
    const text = asContentTypeText(value).trim();
    if (text) {
      return text;
    }
  }
  return "";
}

export function contentTypeSorterRow(ct: ContentTypeSummary): ObjectSorterRow {
  const name = firstNonBlank(ct.name);
  const label = firstNonBlank(ct.label, ct.name);
  return { id: contentTypeSelectionKey(ct) || name, name, label };
}

export function templateSorterRow(template: TemplateSummary): ObjectSorterRow {
  const name = firstNonBlank(template.templateName);
  const label = firstNonBlank(template.templateLabel, template.templateName);
  const id = firstNonBlank(
    template.templateName,
    template.guidString,
    template.templateId,
  );
  return { id, name, label };
}

export function slotSorterRow(slot: SlotSummary): ObjectSorterRow {
  const name = firstNonBlank(slot.name);
  const label = firstNonBlank(slot.label, slot.name);
  const id = firstNonBlank(slot.name, slot.guid?.stringValue, slot.guid?.untypedString);
  return { id, name, label };
}

export function keywordSorterRow(keyword: KeywordSummary): ObjectSorterRow {
  const name = firstNonBlank(keyword.value, keyword.label);
  const label = firstNonBlank(keyword.label, keyword.value);
  const id = firstNonBlank(
    keyword.value,
    keyword.label,
    keyword.guid?.stringValue,
    keyword.guid?.untypedString,
  );
  return { id, name, label };
}

export function workflowSorterRow(workflow: WorkflowDef): ObjectSorterRow {
  const name = firstNonBlank(workflow.workflowName);
  const label = firstNonBlank(workflow.workflowName);
  return { id: name, name, label };
}

/** Drop rows without a stable id so custom order cannot collide on "". */
function usableRows(rows: readonly ObjectSorterRow[]): ObjectSorterRow[] {
  const seen = new Set<string>();
  const out: ObjectSorterRow[] = [];
  for (const row of rows) {
    const id = row.id.trim();
    if (!id || seen.has(id)) {
      continue;
    }
    seen.add(id);
    out.push({ ...row, id });
  }
  return out;
}

/** Read one Developer catalog as sortable rows via its existing REST peer. */
export async function loadObjectSorterCatalog(
  catalog: ObjectSorterCatalog,
): Promise<ObjectSorterRow[]> {
  switch (catalog) {
    case "templates": {
      const list = await listTemplates();
      return usableRows(list.map(templateSorterRow));
    }
    case "slots": {
      const list = await listSlots();
      return usableRows(list.map(slotSorterRow));
    }
    case "keywords": {
      const list = await listKeywords(false);
      return usableRows(list.map(keywordSorterRow));
    }
    case "workflows": {
      const list = await listWorkflows();
      return usableRows(list.map(workflowSorterRow));
    }
    case "contentTypes":
    default: {
      const list = await listContentTypes();
      return usableRows(list.map(contentTypeSorterRow));
    }
  }
}

/** i18n label key for a catalog selector option. */
export function objectSorterCatalogLabel(catalog: ObjectSorterCatalog): string {
  switch (catalog) {
    case "templates":
      return DEV_MSG.OS_CATALOG_TEMPLATES;
    case "slots":
      return DEV_MSG.OS_CATALOG_SLOTS;
    case "keywords":
      return DEV_MSG.OS_CATALOG_KEYWORDS;
    case "workflows":
      return DEV_MSG.OS_CATALOG_WORKFLOWS;
    case "contentTypes":
    default:
      return DEV_MSG.OS_CATALOG_CONTENT_TYPES;
  }
}
