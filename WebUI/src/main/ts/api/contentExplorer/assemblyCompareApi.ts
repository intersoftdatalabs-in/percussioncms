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
 * Assembly revision compare client.
 *
 * <p>Server: {@code GET /services/assembly/revision-compare}
 * ({@code rest AssemblyResource}). Distinct from
 * {@code /itemmanagement/item/compare} — this one is assembly-aware and
 * includes slot contents plus the assembler render URL for each side.</p>
 */

import { get } from "../client";
import { PATHS } from "../paths";

export interface AssemblyCompareField {
  name: string;
  label: string;
  leftValue: string;
  rightValue: string;
  changed: boolean;
}

export interface AssemblyCompareItem {
  contentId: number;
  name: string;
  templateId: number;
  sortRank: number;
}

export interface AssemblyCompareSlot {
  slotId: number;
  name: string;
  label: string;
  changed: boolean;
  leftItems: AssemblyCompareItem[];
  rightItems: AssemblyCompareItem[];
  added: number[];
  removed: number[];
  moved: number[];
  /** Same position, different snippet template. */
  retemplated: number[];
}

export interface AssemblyRevisionCompare {
  contentId: number;
  templateId: number;
  rev1: number;
  rev2: number;
  leftPreviewUrl: string;
  rightPreviewUrl: string;
  fields: AssemblyCompareField[];
  slots: AssemblyCompareSlot[];
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string {
  return value == null ? "" : String(value);
}

function asNumber(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function asNumberList(value: unknown): number[] {
  const out: number[] = [];
  for (const raw of asArray(value)) {
    const n = asNumber(raw);
    if (n > 0) {
      out.push(n);
    }
  }
  return out;
}

function unwrapRoot(payload: unknown): Record<string, unknown> | null {
  const obj = asRecord(payload);
  if (obj == null) {
    return null;
  }
  const inner = obj.AssemblyRevisionCompare;
  if (inner && typeof inner === "object" && !Array.isArray(inner)) {
    return inner as Record<string, unknown>;
  }
  return obj;
}

function parseField(raw: unknown): AssemblyCompareField | null {
  const o = asRecord(raw);
  if (o == null) {
    return null;
  }
  const name = asString(o.name ?? o.Name).trim();
  if (!name) {
    return null;
  }
  return {
    name,
    label: asString(o.label ?? o.Label).trim() || name,
    leftValue: asString(o.leftValue ?? o.LeftValue),
    rightValue: asString(o.rightValue ?? o.RightValue),
    changed: asBoolean(o.changed ?? o.Changed),
  };
}

function parseItem(raw: unknown): AssemblyCompareItem | null {
  const o = asRecord(raw);
  if (o == null) {
    return null;
  }
  const contentId = asNumber(o.contentId ?? o.ContentId);
  if (contentId <= 0) {
    return null;
  }
  return {
    contentId,
    name: asString(o.name ?? o.Name).trim(),
    templateId: asNumber(o.templateId ?? o.TemplateId),
    sortRank: asNumber(o.sortRank ?? o.SortRank),
  };
}

function parseItems(value: unknown): AssemblyCompareItem[] {
  const out: AssemblyCompareItem[] = [];
  for (const raw of asArray(value)) {
    const item = parseItem(raw);
    if (item != null) {
      out.push(item);
    }
  }
  return out;
}

function parseSlot(raw: unknown): AssemblyCompareSlot | null {
  const o = asRecord(raw);
  if (o == null) {
    return null;
  }
  const slotId = asNumber(o.slotId ?? o.SlotId);
  if (slotId <= 0) {
    return null;
  }
  const name = asString(o.name ?? o.Name).trim() || String(slotId);
  return {
    slotId,
    name,
    label: asString(o.label ?? o.Label).trim() || name,
    changed: asBoolean(o.changed ?? o.Changed),
    leftItems: parseItems(o.leftItems ?? o.LeftItems),
    rightItems: parseItems(o.rightItems ?? o.RightItems),
    added: asNumberList(o.added ?? o.Added),
    removed: asNumberList(o.removed ?? o.Removed),
    moved: asNumberList(o.moved ?? o.Moved),
    retemplated: asNumberList(o.retemplated ?? o.Retemplated),
  };
}

/** Parse the wire payload; throws when the required compare body is missing. */
export function parseAssemblyRevisionCompare(
  payload: unknown,
): AssemblyRevisionCompare {
  const o = unwrapRoot(payload);
  if (o == null) {
    throw new Error("Assembly compare was empty");
  }
  const fields: AssemblyCompareField[] = [];
  for (const raw of asArray(o.fields ?? o.Fields)) {
    const row = parseField(raw);
    if (row != null) {
      fields.push(row);
    }
  }
  const slots: AssemblyCompareSlot[] = [];
  for (const raw of asArray(o.slots ?? o.Slots)) {
    const slot = parseSlot(raw);
    if (slot != null) {
      slots.push(slot);
    }
  }
  return {
    contentId: asNumber(o.contentId ?? o.ContentId),
    templateId: asNumber(o.templateId ?? o.TemplateId),
    rev1: asNumber(o.rev1 ?? o.Rev1),
    rev2: asNumber(o.rev2 ?? o.Rev2),
    leftPreviewUrl: asString(o.leftPreviewUrl ?? o.LeftPreviewUrl),
    rightPreviewUrl: asString(o.rightPreviewUrl ?? o.RightPreviewUrl),
    fields,
    slots,
  };
}

export async function fetchAssemblyRevisionCompare(
  contentId: number,
  templateId: number,
  rev1: number,
  rev2: number,
): Promise<AssemblyRevisionCompare> {
  const q = new URLSearchParams();
  q.set("contentId", String(contentId));
  q.set("templateId", String(templateId));
  q.set("rev1", String(rev1));
  q.set("rev2", String(rev2));
  return parseAssemblyRevisionCompare(
    await get<unknown>(`${PATHS.ASSEMBLY_REVISION_COMPARE}?${q.toString()}`),
  );
}
