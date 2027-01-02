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

import {
  layoutDraftFromMap,
  layoutDraftsEqual,
  layoutMapFromDraft,
  stylesDraftFromMap,
  stylesDraftsEqual,
  stylesMapFromDraft,
  type SlotLayoutDraft,
  type SlotStylesDraft,
} from "../../design/slotLayoutStyles";
import { normalizeDesignGapList, type DesignGap } from "./designGaps";
import type { SlotAssociationSummary, SlotDetail } from "./types";

/**
 * Coerce a Jackson list field to a real array.
 *
 * <p>Truthy non-arrays ({@code {empty:false}}, JAXB {@code {SlotAssociation:…}},
 * a single object) must not reach {@code (x || []).map} — that TypeError
 * unmounts Developer (#3554 / #2908).
 */
export function asJacksonArray<T>(
  raw: unknown,
  wrapKeys: string[],
  isItem?: (obj: Record<string, unknown>) => boolean,
): T[] {
  if (raw == null) {
    return [];
  }
  if (Array.isArray(raw)) {
    return raw as T[];
  }
  if (typeof raw !== "object") {
    return [];
  }
  const obj = raw as Record<string, unknown>;
  for (const k of wrapKeys) {
    if (!(k in obj)) {
      continue;
    }
    const inner = obj[k];
    if (inner == null) {
      continue;
    }
    if (Array.isArray(inner)) {
      return inner as T[];
    }
    if (typeof inner === "object") {
      return [inner as T];
    }
  }
  if ("empty" in obj && typeof obj.empty === "boolean") {
    const rest = Object.keys(obj).filter((k) => k !== "empty");
    if (rest.length === 0) {
      return [];
    }
  }
  if (isItem && isItem(obj)) {
    return [raw as T];
  }
  return [];
}

/** Slot {@code associations} — array, JAXB envelope, single object, or empty bean. */
export function normalizeSlotAssociations(raw: unknown): SlotAssociationSummary[] {
  return asJacksonArray<SlotAssociationSummary>(
    raw,
    ["SlotAssociation", "SlotAssociationSummary", "associations", "Association"],
    (o) =>
      "contentTypeGuid" in o ||
      "templateGuid" in o ||
      "contentTypeName" in o ||
      "templateName" in o ||
      "contentTypeId" in o ||
      "templateId" in o,
  );
}

/**
 * Slot {@code designGaps} — array, JAXB envelope, single {@code {code,message}}
 * or legacy string, or empty bean. Structured {@link DesignGap} out; legacy
 * strings are coerced to `{ message }` only here at the wire boundary (#9073).
 */
export function normalizeSlotDesignGaps(raw: unknown): DesignGap[] {
  return normalizeDesignGapList(raw);
}

function stringifyMapValue(val: unknown): string {
  if (val == null) {
    return "";
  }
  if (typeof val === "string" || typeof val === "number" || typeof val === "boolean") {
    return String(val);
  }
  if (typeof val === "object" && val !== null && "$" in val) {
    const inner = (val as { $?: unknown }).$;
    return inner == null ? "" : String(inner);
  }
  return "";
}

function isJaxbMapEntry(value: unknown): value is { key?: unknown; value?: unknown } {
  return value != null && typeof value === "object" && !Array.isArray(value) && "key" in value;
}

/**
 * Coerce {@code finderArguments} (and similar string maps) to {@code Record<string, string>}.
 *
 * <p>JAXB/Jackson often emits {@code { entry: [{key, value}, …] }} or a single
 * {@code { entry: {key, value} }}. Rendering those objects as React children
 * throws and the section boundary replaces Slots (#3554).
 */
export function normalizeSlotStringMap(raw: unknown): Record<string, string> {
  if (raw == null || typeof raw !== "object" || Array.isArray(raw)) {
    return {};
  }
  const obj = raw as Record<string, unknown>;
  if ("entry" in obj) {
    const rawEntries = obj.entry;
    const items = Array.isArray(rawEntries)
      ? rawEntries
      : isJaxbMapEntry(rawEntries)
        ? [rawEntries]
        : [];
    const out: Record<string, string> = {};
    for (const item of items) {
      if (!isJaxbMapEntry(item) || item.key == null) {
        continue;
      }
      out[String(item.key)] = stringifyMapValue(item.value);
    }
    return out;
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v != null && typeof v === "object") {
      continue;
    }
    if (v == null) {
      continue;
    }
    out[k] = String(v);
  }
  return out;
}

/** Fields accepted on PUT /services/slots/{idOrName}. Null/omitted finder fields are left unchanged. */
export type SlotUpdateBody = Partial<
  Pick<
    SlotDetail,
    | "label"
    | "description"
    | "associations"
    | "slotLayout"
    | "slotStyles"
    | "name"
    | "slotType"
    | "finderName"
    | "relationshipName"
    | "finderArguments"
  >
>;

function stringMapsEqual(
  a: Record<string, string>,
  b: Record<string, string>,
): boolean {
  const keys = Object.keys(a);
  if (keys.length !== Object.keys(b).length) {
    return false;
  }
  for (const k of keys) {
    if (a[k] !== b[k]) {
      return false;
    }
  }
  return true;
}

function guidWire(
  g: SlotAssociationSummary["contentTypeGuid"],
): SlotAssociationSummary["contentTypeGuid"] {
  if (!g) return g;
  return g.stringValue ? { stringValue: g.stringValue } : g;
}

function mapAssociationsForWire(
  associations: SlotAssociationSummary[] | undefined,
): SlotAssociationSummary[] | undefined {
  if (!associations) {
    return associations;
  }
  return associations.map((a) => {
    const row: SlotAssociationSummary = {};
    if (a.contentTypeName) row.contentTypeName = a.contentTypeName;
    if (a.templateName) row.templateName = a.templateName;
    const ctGuid = guidWire(a.contentTypeGuid);
    const tplGuid = guidWire(a.templateGuid);
    if (ctGuid) row.contentTypeGuid = ctGuid;
    if (tplGuid) row.templateGuid = tplGuid;
    return row;
  });
}

function guidPart(g: SlotAssociationSummary["contentTypeGuid"] | undefined): string {
  if (g?.stringValue) return g.stringValue;
  if (g?.uuid != null) return String(g.uuid);
  return "";
}

function assocSideKey(name: string | undefined, guid: SlotAssociationSummary["contentTypeGuid"]): string {
  const n = (name || "").trim().toLowerCase();
  if (n) return `n:${n}`;
  const g = guidPart(guid);
  return g ? `g:${g}` : "";
}

/** True when association rows match for omit-on-PUT (name or guid identity, order-sensitive). */
export function slotAssociationsEqual(
  a: SlotAssociationSummary[],
  b: SlotAssociationSummary[],
): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const left = a[i];
    const right = b[i];
    if (!left || !right) return false;
    if (
      assocSideKey(left.contentTypeName, left.contentTypeGuid) !==
        assocSideKey(right.contentTypeName, right.contentTypeGuid) ||
      assocSideKey(left.templateName, left.templateGuid) !==
        assocSideKey(right.templateName, right.templateGuid)
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Build a slot PUT body. Finder / relationship / arguments / associations are
 * included only when they differ from the loaded catalog values so a
 * properties-only save does not wipe them. Empty {@code relationshipName}
 * clears; empty {@code finderArguments} clears; empty {@code associations}
 * clears.
 */
export function buildSlotUpdateBody(opts: {
  label: string;
  description: string;
  /** When set and different from the loaded name, the PUT renames the slot. */
  name?: string;
  /** When set and different from the loaded type, the PUT changes slotType (#8402). */
  slotType?: string;
  associations: SlotAssociationSummary[];
  finderName: string;
  relationshipName: string;
  finderArguments: Record<string, string>;
  /**
   * ADR-003 layout/styles drafts (#9922). Each map is sent only when its draft
   * differs from the draft derived from the loaded detail, so leaving the
   * Layout & Styles tab untouched preserves existing values (including keys
   * the editor does not know). A cleared draft sends the schema-only map,
   * which the server treats as reset-to-defaults.
   */
  slotLayoutDraft?: SlotLayoutDraft;
  slotStylesDraft?: SlotStylesDraft;
  initial: SlotDetail;
}): SlotUpdateBody {
  const body: SlotUpdateBody = {
    label: opts.label.trim(),
    description: opts.description.trim(),
  };
  if (opts.name != null) {
    const nextName = opts.name.trim();
    const initialName = (opts.initial.name || "").trim();
    if (nextName !== initialName) {
      body.name = nextName;
    }
  }
  if (opts.slotType != null) {
    const nextType = opts.slotType.trim().toUpperCase();
    const initialType = (opts.initial.slotType || "").trim().toUpperCase();
    if (nextType && nextType !== initialType) {
      body.slotType = nextType;
    }
  }
  const initialAssocs = normalizeSlotAssociations(opts.initial.associations);
  if (!slotAssociationsEqual(opts.associations, initialAssocs)) {
    body.associations = mapAssociationsForWire(opts.associations) ?? [];
  }
  const initFinder = opts.initial.finderName || "";
  const initRel = opts.initial.relationshipName || "";
  const initArgs = normalizeSlotStringMap(opts.initial.finderArguments);
  const nextFinder = opts.finderName.trim();
  const nextRel = opts.relationshipName.trim();
  const nextArgs = normalizeSlotStringMap(opts.finderArguments);
  if (nextFinder !== initFinder) {
    body.finderName = nextFinder;
  }
  if (nextRel !== initRel) {
    body.relationshipName = nextRel;
  }
  if (!stringMapsEqual(nextArgs, initArgs)) {
    body.finderArguments = nextArgs;
  }
  if (opts.slotLayoutDraft != null) {
    const initialLayout = layoutDraftFromMap(
      normalizeSlotStringMap(opts.initial.slotLayout),
    );
    if (!layoutDraftsEqual(opts.slotLayoutDraft, initialLayout)) {
      body.slotLayout = layoutMapFromDraft(opts.slotLayoutDraft);
    }
  }
  if (opts.slotStylesDraft != null) {
    const initialStyles = stylesDraftFromMap(
      normalizeSlotStringMap(opts.initial.slotStyles),
    );
    if (!stylesDraftsEqual(opts.slotStylesDraft, initialStyles)) {
      body.slotStyles = stylesMapFromDraft(opts.slotStylesDraft);
    }
  }
  return body;
}

/** True when the PUT would write finder / relationship / arguments (needs a held lock). */
export function slotFinderWriteRequested(body: SlotUpdateBody): boolean {
  return (
    body.finderName != null ||
    body.relationshipName != null ||
    body.finderArguments != null
  );
}

/** True when the PUT would replace associations (needs a held lock). */
export function slotAssociationWriteRequested(body: SlotUpdateBody): boolean {
  return body.associations != null;
}

/** True when the PUT would write slotLayout and/or slotStyles (#9922, needs a held lock). */
export function slotLayoutStylesWriteRequested(body: SlotUpdateBody): boolean {
  return body.slotLayout != null || body.slotStyles != null;
}
