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

import { asJacksonArray } from "./slotLists";
import type {
  ContentTypeChoiceCatalog,
  ContentTypeChoiceDefaultSelected,
  ContentTypeChoiceEntry,
  ContentTypeChoiceFilter,
  ContentTypeChoiceFilterField,
  ContentTypeChoiceLookupParam,
  ContentTypeChoiceNullEntry,
  ContentTypeChoiceTable,
} from "./types";

export const CHOICE_CATALOG_TYPES = [
  "none",
  "local",
  "global",
  "lookup",
  "internalLookup",
  "tableinfo",
] as const;

export type ChoiceCatalogType = (typeof CHOICE_CATALOG_TYPES)[number];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asTrimmed(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const t = value.trim();
  return t.length > 0 ? t : undefined;
}

function asInt(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const n = Number(value);
    if (Number.isFinite(n)) {
      return n;
    }
  }
  return undefined;
}

function parseEntries(raw: unknown): ContentTypeChoiceEntry[] {
  return asJacksonArray<ContentTypeChoiceEntry>(
    raw,
    ["ContentTypeChoiceEntry", "contentTypeChoiceEntry", "entries"],
    (o) => "value" in o || "label" in o,
  ).map((e) => ({
    value: typeof e.value === "string" ? e.value : e.value == null ? "" : String(e.value),
    label: typeof e.label === "string" ? e.label : e.label == null ? "" : String(e.label),
  }));
}

function parseFilterFields(raw: unknown): ContentTypeChoiceFilterField[] {
  return asJacksonArray<ContentTypeChoiceFilterField>(
    raw,
    ["ContentTypeChoiceFilterField", "contentTypeChoiceFilterField", "dependentFields"],
    (o) => "fieldRef" in o || "dependencyType" in o,
  ).map((f) => ({
    fieldRef: typeof f.fieldRef === "string" ? f.fieldRef : "",
    dependencyType: typeof f.dependencyType === "string" ? f.dependencyType : "",
  }));
}

function parseDefaultSelected(raw: unknown): ContentTypeChoiceDefaultSelected[] {
  return asJacksonArray<ContentTypeChoiceDefaultSelected>(
    raw,
    ["ContentTypeChoiceDefaultSelected", "contentTypeChoiceDefaultSelected", "defaultSelected"],
    (o) => "type" in o || "text" in o || "sequence" in o,
  ).map((d) => {
    const out: ContentTypeChoiceDefaultSelected = {};
    if (typeof d.type === "string") {
      out.type = d.type;
    }
    const seq = asInt(d.sequence);
    if (seq != null) {
      out.sequence = seq;
    }
    if (typeof d.text === "string") {
      out.text = d.text;
    }
    return out;
  });
}

function parseTable(raw: unknown): ContentTypeChoiceTable | undefined {
  const rec = asRecord(raw);
  if (!rec) {
    return undefined;
  }
  const out: ContentTypeChoiceTable = {};
  const dataSource = asTrimmed(rec.dataSource);
  const tableName = asTrimmed(rec.tableName);
  const labelColumn = asTrimmed(rec.labelColumn);
  const valueColumn = asTrimmed(rec.valueColumn);
  if (dataSource) {
    out.dataSource = dataSource;
  }
  if (tableName) {
    out.tableName = tableName;
  }
  if (labelColumn) {
    out.labelColumn = labelColumn;
  }
  if (valueColumn) {
    out.valueColumn = valueColumn;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function parseNullEntry(raw: unknown): ContentTypeChoiceNullEntry | undefined {
  const rec = asRecord(raw);
  if (!rec) {
    return undefined;
  }
  const out: ContentTypeChoiceNullEntry = {};
  if (typeof rec.value === "string") {
    out.value = rec.value;
  } else if (rec.value != null) {
    out.value = String(rec.value);
  }
  const label = asTrimmed(rec.label);
  if (label) {
    out.label = label;
  }
  const includeWhen = asTrimmed(rec.includeWhen);
  if (includeWhen) {
    out.includeWhen = includeWhen;
  }
  const sortOrder = asTrimmed(rec.sortOrder);
  if (sortOrder) {
    out.sortOrder = sortOrder;
  }
  return out;
}

function parseLookupParams(raw: unknown): ContentTypeChoiceLookupParam[] {
  return asJacksonArray<ContentTypeChoiceLookupParam>(
    raw,
    ["ContentTypeChoiceLookupParam", "contentTypeChoiceLookupParam", "lookupParams"],
    (o) => "name" in o || "value" in o,
  ).map((p) => ({
    name: typeof p.name === "string" ? p.name : "",
    value: typeof p.value === "string" ? p.value : p.value == null ? "" : String(p.value),
  }));
}

function parseFilter(raw: unknown): ContentTypeChoiceFilter | undefined {
  const rec = asRecord(raw);
  if (!rec) {
    return undefined;
  }
  const out: ContentTypeChoiceFilter = {};
  const dependentFields = parseFilterFields(rec.dependentFields);
  if (dependentFields.length > 0) {
    out.dependentFields = dependentFields;
  }
  const lookupHref = asTrimmed(rec.lookupHref);
  if (lookupHref) {
    out.lookupHref = lookupHref;
  }
  const lookupName = asTrimmed(rec.lookupName);
  if (lookupName) {
    out.lookupName = lookupName;
  }
  const lookupParams = parseLookupParams(rec.lookupParams);
  if (lookupParams.length > 0) {
    out.lookupParams = lookupParams;
  }
  return out.dependentFields || out.lookupHref || out.lookupName || out.lookupParams
    ? out
    : undefined;
}

/** Flatten GET/PUT {@code choices} JSON, including JAXB envelopes. */
export function parseChoiceCatalog(raw: unknown): ContentTypeChoiceCatalog | null {
  const rec = asRecord(raw);
  if (!rec) {
    return null;
  }
  const out: ContentTypeChoiceCatalog = {};
  const type = asTrimmed(rec.type);
  if (type) {
    out.type = type;
  }
  const globalId = asInt(rec.globalId);
  if (globalId != null) {
    out.globalId = globalId;
  }
  const sortOrder = asTrimmed(rec.sortOrder);
  if (sortOrder) {
    out.sortOrder = sortOrder;
  }
  const lookupHref = asTrimmed(rec.lookupHref);
  if (lookupHref) {
    out.lookupHref = lookupHref;
  }
  const lookupName = asTrimmed(rec.lookupName);
  if (lookupName) {
    out.lookupName = lookupName;
  }
  const lookupParams = parseLookupParams(rec.lookupParams);
  if (lookupParams.length > 0) {
    out.lookupParams = lookupParams;
  }
  const entries = parseEntries(rec.entries);
  if (entries.length > 0) {
    out.entries = entries;
  }
  const table = parseTable(rec.table);
  if (table) {
    out.table = table;
  }
  const filter = parseFilter(rec.filter);
  if (filter) {
    out.filter = filter;
  }
  const nullEntry = parseNullEntry(rec.nullEntry);
  if (nullEntry) {
    out.nullEntry = nullEntry;
  }
  const defaultSelected = parseDefaultSelected(rec.defaultSelected);
  if (defaultSelected.length > 0) {
    out.defaultSelected = defaultSelected;
  }
  return Object.keys(out).length > 0 ? out : null;
}

export function cloneChoiceCatalog(
  catalog: ContentTypeChoiceCatalog | null | undefined,
): ContentTypeChoiceCatalog | null {
  if (catalog == null) {
    return null;
  }
  return parseChoiceCatalog(JSON.parse(JSON.stringify(catalog)));
}

export function isChoiceCatalogNone(
  catalog: ContentTypeChoiceCatalog | null | undefined,
): boolean {
  const type = catalog?.type?.trim().toLowerCase();
  return catalog == null || !type || type === "none";
}

function payloadEntries(catalog: ContentTypeChoiceCatalog): ContentTypeChoiceEntry[] {
  return (catalog.entries || [])
    .map((e) => ({
      value: (e.value || "").trim(),
      label: (e.label || "").trim(),
    }))
    .filter((e) => e.value.length > 0)
    .map((e) => ({
      value: e.value,
      label: e.label || e.value,
    }));
}

function payloadLookupParams(
  rows: ContentTypeChoiceLookupParam[] | undefined,
): ContentTypeChoiceLookupParam[] | undefined {
  const out = (rows || [])
    .map((p) => ({
      name: (p.name || "").trim(),
      value: p.value == null ? "" : String(p.value),
    }))
    .filter((p) => p.name.length > 0);
  return out.length > 0 ? out : undefined;
}

function payloadFilter(catalog: ContentTypeChoiceCatalog): ContentTypeChoiceFilter | undefined {
  const filter = catalog.filter;
  if (!filter) {
    return undefined;
  }
  const lookupHref = (filter.lookupHref || "").trim();
  const dependentFields = (filter.dependentFields || [])
    .map((f) => ({
      fieldRef: (f.fieldRef || "").trim(),
      dependencyType: (f.dependencyType || "").trim() || "optional",
    }))
    .filter((f) => f.fieldRef.length > 0);
  if (!lookupHref || dependentFields.length === 0) {
    return undefined;
  }
  const out: ContentTypeChoiceFilter = { lookupHref, dependentFields };
  const lookupName = (filter.lookupName || "").trim();
  if (lookupName) {
    out.lookupName = lookupName;
  }
  const lookupParams = payloadLookupParams(filter.lookupParams);
  if (lookupParams) {
    out.lookupParams = lookupParams;
  }
  return out;
}

function payloadNullEntry(
  catalog: ContentTypeChoiceCatalog,
): ContentTypeChoiceNullEntry | undefined {
  const n = catalog.nullEntry;
  if (!n) {
    return undefined;
  }
  const out: ContentTypeChoiceNullEntry = {
    value: n.value == null ? "" : String(n.value),
  };
  const label = (n.label || "").trim();
  if (label) {
    out.label = label;
  }
  const includeWhen = (n.includeWhen || "").trim();
  if (includeWhen) {
    out.includeWhen = includeWhen;
  }
  const sortOrder = (n.sortOrder || "").trim();
  if (sortOrder) {
    out.sortOrder = sortOrder;
  }
  return out;
}

function payloadDefaultSelected(
  catalog: ContentTypeChoiceCatalog,
): ContentTypeChoiceDefaultSelected[] | undefined {
  const rows = (catalog.defaultSelected || [])
    .map((d) => {
      const type = (d.type || "").trim();
      if (!type) {
        return null;
      }
      const out: ContentTypeChoiceDefaultSelected = { type };
      if (type === "sequence" && d.sequence != null && Number.isFinite(d.sequence)) {
        out.sequence = d.sequence;
      }
      if (type === "text") {
        const text = (d.text || "").trim();
        if (!text) {
          return null;
        }
        out.text = text;
      }
      return out;
    })
    .filter((d): d is ContentTypeChoiceDefaultSelected => d != null);
  return rows.length > 0 ? rows : undefined;
}

function payloadLookupFields(
  src: ContentTypeChoiceCatalog,
): Pick<ContentTypeChoiceCatalog, "lookupHref" | "lookupName" | "lookupParams"> {
  const out: Pick<ContentTypeChoiceCatalog, "lookupHref" | "lookupName" | "lookupParams"> = {};
  const href = (src.lookupHref || "").trim();
  if (href) {
    out.lookupHref = href;
  }
  const lookupName = (src.lookupName || "").trim();
  if (lookupName) {
    out.lookupName = lookupName;
  }
  const lookupParams = payloadLookupParams(src.lookupParams);
  if (lookupParams) {
    out.lookupParams = lookupParams;
  }
  return out;
}

function payloadTable(
  table: ContentTypeChoiceTable | undefined,
): ContentTypeChoiceTable | undefined {
  if (!table) {
    return undefined;
  }
  const out: ContentTypeChoiceTable = {};
  const dataSource = (table.dataSource || "").trim();
  const tableName = (table.tableName || "").trim();
  const labelColumn = (table.labelColumn || "").trim();
  const valueColumn = (table.valueColumn || "").trim();
  if (dataSource) {
    out.dataSource = dataSource;
  }
  if (tableName) {
    out.tableName = tableName;
  }
  if (labelColumn) {
    out.labelColumn = labelColumn;
  }
  if (valueColumn) {
    out.valueColumn = valueColumn;
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function payloadCommonFields(
  src: ContentTypeChoiceCatalog,
): Pick<ContentTypeChoiceCatalog, "nullEntry" | "defaultSelected" | "filter"> {
  const out: Pick<ContentTypeChoiceCatalog, "nullEntry" | "defaultSelected" | "filter"> = {};
  const nullEntry = payloadNullEntry(src);
  if (nullEntry) {
    out.nullEntry = nullEntry;
  }
  const defaultSelected = payloadDefaultSelected(src);
  if (defaultSelected) {
    out.defaultSelected = defaultSelected;
  }
  const filter = payloadFilter(src);
  if (filter) {
    out.filter = filter;
  }
  return out;
}

/**
 * Wire {@code choices} for PUT .../controlProperties. {@code type: none} clears.
 * Callers omit this object entirely when the catalog is unchanged.
 */
export function toChoiceCatalogPayload(
  catalog: ContentTypeChoiceCatalog | null | undefined,
): ContentTypeChoiceCatalog {
  if (isChoiceCatalogNone(catalog)) {
    return { type: "none" };
  }
  const src = catalog as ContentTypeChoiceCatalog;
  const type = (src.type || "").trim();
  const kind = type.toLowerCase();
  const out: ContentTypeChoiceCatalog = {
    type,
    sortOrder: (src.sortOrder || "").trim() || "ascending",
  };
  if (kind === "global" && src.globalId != null) {
    out.globalId = src.globalId;
  }
  if (kind === "local") {
    out.entries = payloadEntries(src);
  }
  if (kind === "lookup" || kind === "internallookup") {
    Object.assign(out, payloadLookupFields(src));
  }
  if (kind === "tableinfo") {
    const table = payloadTable(src.table);
    if (table) {
      out.table = table;
    }
  }
  Object.assign(out, payloadCommonFields(src));
  return out;
}

/**
 * Move one local choice entry from {@code fromIndex} to {@code toIndex}
 * (slice 5706 reorder). Out-of-range {@code fromIndex} leaves entries
 * unchanged; {@code toIndex} is clamped into range. Never mutates the input.
 */
export function moveChoiceEntry(
  catalog: ContentTypeChoiceCatalog | null | undefined,
  fromIndex: number,
  toIndex: number,
): ContentTypeChoiceCatalog | null {
  if (catalog == null) {
    return null;
  }
  const entries = [...(catalog.entries || [])];
  if (fromIndex < 0 || fromIndex >= entries.length) {
    return { ...catalog, entries };
  }
  const clamped = Math.max(0, Math.min(entries.length - 1, toIndex));
  if (clamped === fromIndex) {
    return { ...catalog, entries };
  }
  const [moved] = entries.splice(fromIndex, 1);
  entries.splice(clamped, 0, moved);
  return { ...catalog, entries };
}

export function choiceCatalogsEqual(  a: ContentTypeChoiceCatalog | null | undefined,
  b: ContentTypeChoiceCatalog | null | undefined,
): boolean {
  if (isChoiceCatalogNone(a) && isChoiceCatalogNone(b)) {
    return true;
  }
  if (isChoiceCatalogNone(a) || isChoiceCatalogNone(b)) {
    return false;
  }
  return JSON.stringify(toChoiceCatalogPayload(a)) === JSON.stringify(toChoiceCatalogPayload(b));
}

function tablePayloadError(table: ContentTypeChoiceTable | undefined): string | null {
  if (
    !table ||
    !(table.tableName || "").trim() ||
    !(table.labelColumn || "").trim() ||
    !(table.valueColumn || "").trim()
  ) {
    return "table";
  }
  return null;
}

/** Client-side check before PUT so 400s from empty local/global catalogs stay in the SPA. */
export function choiceCatalogPayloadError(
  catalog: ContentTypeChoiceCatalog | null | undefined,
): string | null {
  if (isChoiceCatalogNone(catalog)) {
    return null;
  }
  const type = (catalog?.type || "").trim().toLowerCase();
  if (type === "local" && payloadEntries(catalog as ContentTypeChoiceCatalog).length === 0) {
    return "local-entries";
  }
  if (type === "global") {
    const id = catalog?.globalId;
    if (id == null || !Number.isFinite(id) || id < 0) {
      return "global-id";
    }
  }
  if (
    (type === "lookup" || type === "internallookup") &&
    !(catalog?.lookupHref || "").trim()
  ) {
    return "lookup-href";
  }
  if (type === "tableinfo") {
    return tablePayloadError(catalog?.table);
  }
  return null;
}
