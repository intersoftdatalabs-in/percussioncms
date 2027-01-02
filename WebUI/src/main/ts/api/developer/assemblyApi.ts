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

import { del, get, post, put } from "../client";
import {
  COMMUNITY_TYPE,
  normalizeDesignObjectGuid,
  objectGuidString,
  resolveCommunityObjectGuid,
  resolveTemplateObjectGuid,
} from "../displayFormatGuid";
import { PATHS } from "../paths";
import {
  unwrapObjectLockSummary,
  type ContentTypeLockSummary,
} from "./contentTypesApi";
import {
  asJacksonArray,
  normalizeSlotAssociations,
  normalizeSlotDesignGaps,
  normalizeSlotStringMap,
  type SlotUpdateBody,
} from "./slotLists";
import type {
  CommunityDetail,
  CommunityNewSearchDefaults,
  CommunityNewSearchRef,
  CommunityRoleSummary,
  CommunitySummary,
  CommunityVisibility,
  CommunityVisibleObject,
  NamedObjectRef,
  RestGuid,
  SlotDetail,
  SlotSummary,
  TemplateBindingSummary,
  TemplateDetail,
  TemplateSlotSummary,
  TemplateSummary,
} from "./types";

export {
  buildSlotUpdateBody,
  slotAssociationWriteRequested,
  slotAssociationsEqual,
  slotFinderWriteRequested,
  type SlotUpdateBody,
} from "./slotLists";

export {
  asJacksonArray,
  normalizeSlotAssociations,
  normalizeSlotDesignGaps,
  normalizeSlotStringMap,
} from "./slotLists";

/**
 * Jackson {@code @JsonRootName} / WRAP_ROOT_VALUE root for {@code TemplateDetail}.
 * REST {@code JacksonContextResolver} wraps single-object responses and requires
 * the same envelope on PUT (UNWRAP_ROOT_VALUE). Without client unwrap, the SPA
 * reads {@code d.templateSource} on the outer object and the Source editor is
 * always empty (#3039).
 */
export const TEMPLATE_DETAIL_ROOT = "TemplateDetail";

/** Jackson root for {@code SlotDetail} (same WRAP/UNWRAP contract as templates). */
export const SLOT_DETAIL_ROOT = "SlotDetail";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Normalize a templates GET/PUT response to a flat {@link TemplateDetail}.
 *
 * <p>Prefers {@code { "TemplateDetail": { … } }}; also accepts a flat body
 * (unit tests / proxies that already unwrapped). Single-element collections
 * ({@code slots}, {@code bindings}, …) may arrive as a bare object instead of
 * an array (observed #6477: a one-slot template rendered "Slots 0"); they are
 * normalized to arrays here so every consumer sees the same shape.
 */
function normalizeTemplateDetail(body: TemplateDetail): TemplateDetail {
  const catalog = resolveTemplateObjectGuid(body);
  const normalized = normalizeDesignObjectGuid(body, catalog);
  return {
    ...normalized,
    bindings: asJacksonArray<TemplateBindingSummary>(
      normalized.bindings,
      [],
      (o) => "variable" in o || "expression" in o || "executionOrder" in o,
    ),
    slots: asJacksonArray<TemplateSlotSummary>(
      normalized.slots,
      [],
      (o) => "name" in o || "label" in o || "guid" in o,
    ),
    associatedContentTypes: asJacksonArray<NamedObjectRef>(
      normalized.associatedContentTypes,
      [],
      (o) => "name" in o || "guid" in o || "id" in o,
    ),
    // Template-level design gaps: array, single object, or single legacy
    // string — coerced to structured DesignGap at this wire boundary (#9073).
    designGaps: normalizeSlotDesignGaps(normalized.designGaps),
  };
}

export function unwrapTemplateDetail(payload: unknown): TemplateDetail {
  const root = asRecord(payload);
  if (!root) {
    return {};
  }
  const nested = asRecord(root[TEMPLATE_DETAIL_ROOT] ?? root.templateDetail);
  if (nested) {
    return normalizeTemplateDetail(nested as TemplateDetail);
  }
  // Flat body: only treat as detail when it looks like one (has template identity
  // or source/bindings fields). Bare error envelopes stay empty.
  if (
    "name" in root ||
    "templateId" in root ||
    "templateSource" in root ||
    "label" in root ||
    "bindings" in root ||
    "guid" in root ||
    "guidString" in root
  ) {
    return normalizeTemplateDetail(root as TemplateDetail);
  }
  return {};
}

/**
 * Build the wire JSON body for TemplatesResource PUT under
 * {@link TEMPLATE_DETAIL_ROOT}. A flat body fails server UNWRAP_ROOT_VALUE
 * (same class as UserPreference #2708).
 */
export function wrapTemplateDetailForWire(
  body: TemplateUpdateBody,
): Record<string, typeof body> {
  return { [TEMPLATE_DETAIL_ROOT]: body };
}

/** Writable template property fields shared by create and update wire bodies. */
export type TemplatePropertyFields = Partial<
  Pick<
    TemplateDetail,
    | "assembler"
    | "assemblyUrl"
    | "styleSheet"
    | "mimeType"
    | "charset"
    | "locationPrefix"
    | "locationSuffix"
    | "outputFormat"
    | "aaType"
    | "publishWhen"
    | "templateType"
    | "globalTemplateUsage"
    | "globalTemplate"
  >
>;

/** Writable fields accepted on PUT /services/templates/{idOrName}. */
export type TemplateUpdateBody = Partial<
  Pick<
    TemplateDetail,
    | "name"
    | "label"
    | "description"
    | "templateSource"
    | "bindings"
    | "slots"
    | "associatedContentTypes"
    | "associatedSites"
  >
> &
  TemplatePropertyFields;

function normalizeSlotDetail(detail: SlotDetail): SlotDetail {
  return {
    ...detail,
    associations: normalizeSlotAssociations(detail.associations),
    designGaps: normalizeSlotDesignGaps(detail.designGaps),
    finderArguments: normalizeSlotStringMap(detail.finderArguments),
    // GET returns JAXB entry envelopes ({entry:{key,value:{@xsi.type,$}}});
    // flatten to plain maps so every slot editor reads the same shape (#9922).
    slotLayout: normalizeSlotStringMap(detail.slotLayout),
    slotStyles: normalizeSlotStringMap(detail.slotStyles),
  };
}

/**
 * Normalize a slots GET/PUT response to a flat {@link SlotDetail}.
 */
export function unwrapSlotDetail(payload: unknown): SlotDetail {
  const root = asRecord(payload);
  if (!root) {
    return {};
  }
  const nested = asRecord(root[SLOT_DETAIL_ROOT] ?? root.slotDetail);
  if (nested) {
    return normalizeSlotDetail(nested as SlotDetail);
  }
  if ("name" in root || "label" in root || "associations" in root || "slotLayout" in root) {
    return normalizeSlotDetail(root as SlotDetail);
  }
  return {};
}

/**
 * JAXB/Jackson map envelope used by slot GET/PUT for {@code finderArguments}.
 * A flat JSON object often fails to bind on UNWRAP_ROOT_VALUE + JAXB Map.
 */
export function finderArgumentsForWire(
  map: Record<string, string>,
): { entry: { key: string; value: string }[] } {
  return {
    entry: Object.entries(map).map(([key, value]) => ({ key, value })),
  };
}

/**
 * Same entry envelope for ADR-003 {@code slotLayout} / {@code slotStyles} (#9922).
 * A flat JSON object binds only {@code schemaVersion} on the JAXB Map provider —
 * proven live against the H2 cell (string fields dropped) — while the enveloped
 * form persists every entry.
 */
export function slotMapForWire(
  map: Record<string, unknown>,
): { entry: { key: string; value: unknown }[] } {
  return {
    entry: Object.entries(map).map(([key, value]) => ({ key, value })),
  };
}

/**
 * Wire JSON body for SlotsResource POST/PUT under {@link SLOT_DETAIL_ROOT}.
 */
export function wrapSlotDetailForWire(
  body: Partial<
    Pick<
      SlotDetail,
      | "name"
      | "label"
      | "description"
      | "slotType"
      | "associations"
      | "slotLayout"
      | "slotStyles"
      | "finderName"
      | "relationshipName"
      | "finderArguments"
    >
  >,
): Record<string, unknown> {
  const wire: Record<string, unknown> = { ...body };
  if (body.finderArguments != null) {
    wire.finderArguments = finderArgumentsForWire(
      normalizeSlotStringMap(body.finderArguments),
    );
  }
  if (body.slotLayout != null) {
    wire.slotLayout = slotMapForWire(body.slotLayout);
  }
  if (body.slotStyles != null) {
    wire.slotStyles = slotMapForWire(body.slotStyles);
  }
  return { [SLOT_DETAIL_ROOT]: wire };
}

/** Allowed {@code slotType} values on POST /services/slots (case-insensitive). */
export const SLOT_TYPES = ["REGULAR", "INLINE"] as const;
export type SlotTypeName = (typeof SLOT_TYPES)[number];

/**
 * Slot names must be non-blank, must not contain whitespace, and must not
 * contain wildcards ({@code *}) — same rules as REST create.
 */
export function isValidSlotName(name: string): boolean {
  const n = name.trim();
  return n.length > 0 && !/\s/.test(n) && !n.includes("*");
}

/** Empty slotType is valid (server defaults to REGULAR); otherwise REGULAR|INLINE. */
export function isValidSlotType(slotType: string): boolean {
  const t = slotType.trim();
  if (!t) return true;
  const upper = t.toUpperCase();
  return upper === "REGULAR" || upper === "INLINE";
}

/** Create save is enabled when the name (and optional slotType) are valid. */
export function isSlotCreateReady(opts: { name: string; slotType: string }): boolean {
  return isValidSlotName(opts.name) && isValidSlotType(opts.slotType);
}

function asArray<T>(payload: unknown, keys: string[]): T[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as T[];
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const k of keys) {
      const raw = obj[k];
      if (raw == null) continue;
      return Array.isArray(raw) ? (raw as T[]) : [raw as T];
    }
  }
  return [];
}

/** GET /services/templates */
export async function listTemplates(): Promise<TemplateSummary[]> {
  const payload = await get<unknown>(PATHS.TEMPLATES);
  return asArray<TemplateSummary>(payload, [
    "TemplateSummaryList",
    "TemplateSummary",
    "templateSummaryList",
  ]);
}

/**
 * GET /services/templates/variants (AS-10, #7494).
 *
 * Lists legacy-variant template summaries only. Every row carries
 * {@code variant: true}; edits ride the normal template save path.
 */
export async function listVariantTemplates(): Promise<TemplateSummary[]> {
  const payload = await get<unknown>(PATHS.TEMPLATES_VARIANTS);
  return asArray<TemplateSummary>(payload, [
    "TemplateSummaryList",
    "TemplateSummary",
    "templateSummaryList",
  ]);
}

/**
 * GET /services/templates/{idOrName}
 *
 * <p>Throws {@link ApiError} / {@link SessionRedirectError} on non-2xx (including 404).
 * Unwraps Jackson {@link TEMPLATE_DETAIL_ROOT} so callers bind {@code templateSource}
 * and meta fields from a flat object (#3039).
 */
export async function getTemplateDetail(
  idOrName: string,
): Promise<TemplateDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.TEMPLATES}/${key}`);
  return unwrapTemplateDetail(payload);
}

/**
 * PUT /services/templates/{idOrName} — label, description, source, optional bindings/slots/
 * associatedContentTypes/associatedSites. Admin. Requires a held design-session lock ({@link lockTemplate});
 * HTTP 409 when unlocked or stolen. Omitted fields are left unchanged server-side;
 * {@code bindings}/{@code slots}/{@code associatedContentTypes}/{@code associatedSites} when present fully replace
 * the collection (including empty list). Request body is root-wrapped for server
 * UNWRAP_ROOT_VALUE; response is unwrapped the same way as GET.
 */
export async function updateTemplateDetail(
  idOrName: string,
  body: TemplateUpdateBody,
): Promise<TemplateDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.TEMPLATES}/${key}`,
    wrapTemplateDetailForWire(body),
  );
  return unwrapTemplateDetail(payload);
}

/** POST /services/templates/{idOrName}/lock — Admin self-only design-session lock. */
export async function lockTemplate(idOrName: string): Promise<ContentTypeLockSummary> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.TEMPLATES}/${key}/lock`);
  return unwrapObjectLockSummary(payload);
}

/** POST /services/templates/{idOrName}/unlock — release a lock owned by this session. */
export async function unlockTemplate(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await post(`${PATHS.TEMPLATES}/${key}/unlock`);
}

/** Fields accepted on POST /services/templates (modern create — no Widget XML). */
export type TemplateCreateBody = Partial<
  Pick<TemplateDetail, "name" | "label" | "description" | "templateSource" | "bindings" | "slots" | "associatedContentTypes">
> &
  TemplatePropertyFields & {
    name: string;
  };

/**
 * POST /services/templates — create a modern assembly template.
 * Request is root-wrapped; response is unwrapped like GET/PUT.
 */
export async function createTemplate(
  body: TemplateCreateBody,
): Promise<TemplateDetail> {
  const payload = await post<unknown>(
    PATHS.TEMPLATES,
    wrapTemplateDetailForWire(body),
  );
  return unwrapTemplateDetail(payload);
}

/** Jackson root for {@code TemplateCopyRequest} (POST /services/templates/{idOrName}/copy). */
export const TEMPLATE_COPY_ROOT = "TemplateCopy";

/** Wire JSON for template copy — a flat body fails server UNWRAP_ROOT_VALUE. */
export function wrapTemplateCopyForWire(body: {
  name: string;
}): Record<string, { name: string }> {
  return { [TEMPLATE_COPY_ROOT]: { name: body.name.trim() } };
}

/**
 * POST /services/templates/{idOrName}/copy — Admin. Copies design fields (including legacy
 * variant assemblyUrl / styleSheet), source, bindings, slots, and content-type associations
 * to the new unique name. Does not lock or modify the source. Duplicate name is 409; invalid
 * name is 400; missing source is 404.
 */
export async function copyTemplate(
  idOrName: string,
  newName: string,
): Promise<TemplateDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(
    `${PATHS.TEMPLATES}/${key}/copy`,
    wrapTemplateCopyForWire({ name: newName }),
  );
  return unwrapTemplateDetail(payload);
}

/**
 * DELETE /services/templates/{idOrName} — remove a modern assembly template.
 * Does not write Widget definition XML. 204 has no body.
 */
export async function deleteTemplate(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await del<void>(`${PATHS.TEMPLATES}/${key}`);
}

/** GET /services/slots */
export async function listSlots(): Promise<SlotSummary[]> {
  const payload = await get<unknown>(PATHS.SLOTS);
  return asArray<SlotSummary>(payload, ["Slot", "slot", "SlotList"]);
}

/** GET /services/slots/{idOrName} — unwraps {@link SLOT_DETAIL_ROOT}. */
export async function getSlotDetail(idOrName: string): Promise<SlotDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.SLOTS}/${key}`);
  return unwrapSlotDetail(payload);
}

/**
 * PUT /services/slots/{idOrName} — label, description, optional associations replace.
 * Non-null finderName / relationshipName / finderArguments are Admin writes that
 * require a held design lock (409 unlocked). Root-wraps request; unwraps response.
 */
export async function updateSlotDetail(
  idOrName: string,
  body: SlotUpdateBody,
): Promise<SlotDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.SLOTS}/${key}`,
    wrapSlotDetailForWire(body),
  );
  return unwrapSlotDetail(payload);
}

/** POST /services/slots/{idOrName}/lock — Admin self-only design-session lock. */
export async function lockSlot(idOrName: string): Promise<ContentTypeLockSummary> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.SLOTS}/${key}/lock`);
  return unwrapObjectLockSummary(payload);
}

/** POST /services/slots/{idOrName}/unlock — release a lock owned by this session. */
export async function unlockSlot(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await post(`${PATHS.SLOTS}/${key}/unlock`);
}

/** Fields accepted on POST /services/slots (AS-01). Finder/relationship not written. */
export type SlotCreateBody = {
  name: string;
  label?: string;
  description?: string;
  slotType?: string;
};

/**
 * POST /services/slots — Admin. Unique name, no whitespace. Optional label,
 * description, and slotType (REGULAR|INLINE). Duplicate is 409. Non-Admin is 403.
 * Invalid name/slotType is 400. Request is root-wrapped; response unwrapped like GET.
 */
export async function createSlot(body: SlotCreateBody): Promise<SlotDetail> {
  const payload = await post<unknown>(PATHS.SLOTS, wrapSlotDetailForWire(body));
  return unwrapSlotDetail(payload);
}

/** Jackson root for {@code SlotCopyRequest} (POST /services/slots/{idOrName}/copy, #8402). */
export const SLOT_COPY_ROOT = "SlotCopy";

/** Wire JSON for slot copy — a flat body fails server UNWRAP_ROOT_VALUE. */
export function wrapSlotCopyForWire(body: { name: string }): Record<string, { name: string }> {
  return { [SLOT_COPY_ROOT]: { name: body.name.trim() } };
}

/**
 * POST /services/slots/{idOrName}/copy — Admin. Copies label, description, slotType, finder,
 * relationship, finder arguments, layout/styles, and associations to the new name. Duplicate
 * is 409. Invalid name is 400. Missing source is 404.
 */
export async function copySlot(idOrName: string, newName: string): Promise<SlotDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(
    `${PATHS.SLOTS}/${key}/copy`,
    wrapSlotCopyForWire({ name: newName }),
  );
  return unwrapSlotDetail(payload);
}

/**
 * DELETE /services/slots/{idOrName} — Admin. 204 on success. System slot is 409.
 * Non-Admin is 403. Missing is 404.
 */
export async function deleteSlot(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await del<void>(`${PATHS.SLOTS}/${key}`);
}

/** GET /services/communities/find?name=* */
export async function listCommunities(): Promise<CommunitySummary[]> {
  const payload = await get<unknown>(
    `${PATHS.COMMUNITIES}/find?name=${encodeURIComponent("*")}`,
  );
  return unwrapCommunityList(payload);
}

/** JAXB / swagger root for POST /services/communities/bulk `List<String>` names. */
export const COMMUNITY_NAME_LIST_ROOT = "List";

/** Jackson WRAP/UNWRAP root for {@code CommunityList}. */
export const COMMUNITY_LIST_ROOT = "CommunityList";

/** Jackson WRAP/UNWRAP root for {@code GuidList} bulk delete. */
export const GUID_LIST_ROOT = "GuidList";

/** Trim a community name for create. Empty / null becomes "". */
export function normalizeCommunityName(name: string | undefined | null): string {
  return name == null ? "" : name.trim();
}

/**
 * True when the (trimmed) name is accepted by REST create
 * ({@code PSSecurityDesignWs.createCommunities} — non-blank).
 * Spaces are allowed (unlike slots). Uniqueness is case-insensitive on the server.
 */
export function isValidCommunityName(name: string | undefined | null): boolean {
  return normalizeCommunityName(name).length > 0;
}

/** {@code NAME} column length on the community table. */
export const COMMUNITY_NAME_MAX_LENGTH = 50;

/** {@code DESCRITPION} column length on the community table (historical spelling). */
export const COMMUNITY_DESCRIPTION_MAX_LENGTH = 255;

/**
 * Rename name: non-blank and at most {@link COMMUNITY_NAME_MAX_LENGTH} characters.
 * Spaces are allowed. Uniqueness is enforced by the server (409).
 */
export function isValidCommunityRenameName(name: string | undefined | null): boolean {
  const trimmed = normalizeCommunityName(name);
  return trimmed.length > 0 && trimmed.length <= COMMUNITY_NAME_MAX_LENGTH;
}

/** Create is enabled when the community name is non-blank after trim. */
export function isCommunityWriteReady(opts: { name: string }): boolean {
  return isValidCommunityName(opts.name);
}

/**
 * Rename save is enabled when the draft is a valid new name that differs from
 * the current name (after trim). Case-only changes are allowed.
 */
export function isCommunityRenameReady(
  currentName: string | undefined | null,
  draft: string | undefined | null,
): boolean {
  if (!isValidCommunityRenameName(draft)) {
    return false;
  }
  return normalizeCommunityName(draft) !== normalizeCommunityName(currentName);
}

/** Trim a community description. Null becomes "". Whitespace-only becomes "". */
export function normalizeCommunityDescription(
  description: string | undefined | null,
): string {
  return description == null ? "" : description.trim();
}

/**
 * Description save is enabled when the trimmed draft differs from the stored
 * description and is at most {@link COMMUNITY_DESCRIPTION_MAX_LENGTH} characters.
 * Empty is a clear. The same text after trim does not save.
 */
export function isCommunityDescriptionReady(
  currentDescription: string | undefined | null,
  draft: string | undefined | null,
): boolean {
  const next = normalizeCommunityDescription(draft);
  if (next.length > COMMUNITY_DESCRIPTION_MAX_LENGTH) {
    return false;
  }
  return next !== normalizeCommunityDescription(currentDescription);
}

/** Wire JSON for POST /services/communities/bulk name list. */
export function wrapCommunityNameListForWire(
  names: string[],
): Record<string, string[]> {
  return { [COMMUNITY_NAME_LIST_ROOT]: names };
}

/**
 * Wire JSON for PUT /services/communities/bulk.
 * Envelope is parsed by rest {@code CommunityListJsonReader} (String body).
 */
export function wrapCommunityListForWire(
  communities: CommunitySummary[],
): Record<string, CommunitySummary[]> {
  return { [COMMUNITY_LIST_ROOT]: communities };
}

/**
 * Wire JSON for DELETE /services/communities/bulk GuidList.
 * Envelope is parsed by rest {@code GuidListJsonReader} (String body).
 */
export function wrapGuidListForWire(ids: RestGuid[]): Record<string, RestGuid[]> {
  return { [GUID_LIST_ROOT]: ids };
}

/**
 * Flatten nested Jackson Guid wraps so {@code guid.stringValue} is usable
 * for delete / visibility (same WRAP_ROOT_VALUE as templates).
 */
export function normalizeCommunitySummary<T extends CommunitySummary>(
  item: T,
  catalogGuid?: string | null,
): T {
  const gs = resolveCommunityObjectGuid(item, catalogGuid);
  return normalizeDesignObjectGuid(item, gs);
}

/** Unwrap CommunityList array or envelope (find / create response). */
export function unwrapCommunityList(payload: unknown): CommunitySummary[] {
  return asArray<CommunitySummary>(payload, [
    COMMUNITY_LIST_ROOT,
    "Community",
    "communityList",
  ]).map((row) => normalizeCommunitySummary(row));
}

/**
 * POST /services/communities/bulk — Admin. Creates communities from names
 * ({@code ICommunityAdaptor.createCommunities}). Blank name is 400. Duplicate
 * is 409. Non-Admin is 403. Server persists (create+save); do not PUT the DTO.
 */
export async function createCommunities(
  names: string[],
): Promise<CommunitySummary[]> {
  const payload = await post<unknown>(
    `${PATHS.COMMUNITIES}/bulk`,
    wrapCommunityNameListForWire(names),
  );
  return unwrapCommunityList(payload);
}

/**
 * PUT /services/communities/bulk — Admin. Persist created/edited communities.
 * {@code release=true} releases design locks (Workbench Finish).
 */
export async function saveCommunities(
  communities: CommunitySummary[],
  release = true,
): Promise<void> {
  await put(
    `${PATHS.COMMUNITIES}/bulk`,
    wrapCommunityListForWire(communities),
    { release: String(release) },
  );
}

/**
 * Create one community by name. Server POST /bulk persists (create+save)
 * like Workbench Finish; do not PUT the DTO back (loadCommunities NPE).
 */
export async function createCommunity(name: string): Promise<CommunitySummary> {
  const trimmed = normalizeCommunityName(name);
  const created = await createCommunities([trimmed]);
  const first = created[0];
  if (first) {
    return first;
  }
  return { name: trimmed };
}

/**
 * DELETE /services/communities/bulk — Admin. GuidList of communities to remove.
 * Default {@code ignoredependencies=false}: in-use is 409 and the community remains
 * (does not steal). Missing is 404. Non-Admin is 403.
 */
export async function deleteCommunities(
  ids: RestGuid[],
  ignoreDependencies = false,
): Promise<void> {
  await del(
    `${PATHS.COMMUNITIES}/bulk`,
    { ignoredependencies: String(ignoreDependencies) },
    wrapGuidListForWire(ids),
  );
}

/** Delete one community by GUID. Never sends ignoredependencies unless asked. */
export async function deleteCommunity(
  guid: RestGuid,
  ignoreDependencies = false,
): Promise<void> {
  await deleteCommunities([guid], ignoreDependencies);
}

/** New name for {@code POST /services/communities/{idOrName}/rename}. */
export type CommunityRenameBody = {
  name: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code CommunityRename}. */
export const COMMUNITY_RENAME_ROOT = "CommunityRename";

/**
 * Wire JSON for community rename. A flat body fails server UNWRAP_ROOT_VALUE.
 */
export function wrapCommunityRenameForWire(
  body: CommunityRenameBody,
): Record<string, CommunityRenameBody> {
  return { [COMMUNITY_RENAME_ROOT]: body };
}

/**
 * POST /services/communities/{idOrName}/rename — Admin. Blank or overlong
 * (max 50) is 400. Duplicate name is 409. Non-Admin is 403. The caller must
 * keep the previous name until this resolves.
 */
export async function renameCommunity(
  idOrName: string,
  body: CommunityRenameBody,
): Promise<CommunityDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(
    `${PATHS.COMMUNITIES}/${key}/rename`,
    wrapCommunityRenameForWire(body),
  );
  return unwrapCommunityDetail(payload);
}

/** Description for {@code POST /services/communities/{idOrName}/description}. */
export type CommunityDescriptionBody = {
  description: string;
};

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code CommunityDescription}. */
export const COMMUNITY_DESCRIPTION_ROOT = "CommunityDescription";

/**
 * Wire JSON for a community description update. A flat body fails server UNWRAP_ROOT_VALUE.
 * Empty {@code description} clears.
 */
export function wrapCommunityDescriptionForWire(
  body: CommunityDescriptionBody,
): Record<string, CommunityDescriptionBody> {
  return { [COMMUNITY_DESCRIPTION_ROOT]: body };
}

/**
 * POST /services/communities/{idOrName}/description — Admin. Longer than 255
 * characters is 400. Non-Admin is 403. A design lock is 409. Empty description
 * clears. The caller must keep the previous description until this resolves.
 */
export async function updateCommunityDescription(
  idOrName: string,
  body: CommunityDescriptionBody,
): Promise<CommunityDetail> {
  const key = encodeURIComponent(idOrName);
  const description = normalizeCommunityDescription(body.description);
  const payload = await post<unknown>(
    `${PATHS.COMMUNITIES}/${key}/description`,
    wrapCommunityDescriptionForWire({ description }),
  );
  return unwrapCommunityDetail(payload);
}

/** Unwrap GET `{ Community: {…} }` or a flat Community body. */
export function unwrapCommunityDetail(payload: unknown): CommunityDetail {
  const root = asRecord(payload);
  if (!root) {
    return {};
  }
  const nested = asRecord(root.Community ?? root.community);
  const body = (nested ?? root) as CommunityDetail;
  return normalizeCommunitySummary(body);
}

/**
 * GUID for community delete / visibility. Reads nested Guid wraps and
 * synthesizes {@code 0-13-{id}} when only the numeric id is present.
 */
export function communityGuidForWrite(
  detail: CommunitySummary | null | undefined,
  fallback?: RestGuid | null,
): RestGuid | null {
  const gs = resolveCommunityObjectGuid(detail, objectGuidString(fallback));
  if (!gs) {
    return fallback ?? null;
  }
  const existing =
    detail?.guid != null && typeof detail.guid === "object" && !Array.isArray(detail.guid)
      ? (detail.guid as RestGuid)
      : fallback;
  if (existing && existing.stringValue === gs) {
    return existing;
  }
  return { ...(existing || {}), stringValue: gs, type: existing?.type ?? COMMUNITY_TYPE };
}

/** GET /services/communities/{idOrName} — detail with roles */
export async function getCommunityDetail(
  idOrName: string,
): Promise<CommunityDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.COMMUNITIES}/${key}`);
  return unwrapCommunityDetail(payload);
}

/** GET /services/communities/roles — all roles for membership picker */
export async function listAvailableRoles(): Promise<CommunityRoleSummary[]> {
  const payload = await get<unknown>(`${PATHS.COMMUNITIES}/roles`);
  return asArray<CommunityRoleSummary>(payload, [
    "CommunityRoleList",
    "CommunityRole",
    "roleList",
  ]);
}

/** Jackson / JAXB root for {@code CommunityRoleList} (WRAP/UNWRAP_ROOT_VALUE). */
export const COMMUNITY_ROLE_LIST_ROOT = "CommunityRoleList";

/**
 * Wire envelope for PUT /communities/{id}/roles. Bare {@code []} / {@code [{…}]}
 * fails CXF UNWRAP_ROOT_VALUE (JSONObject must begin with '{') — peer of
 * {@link wrapCommunityNewSearchDefaultsForWire} / auto-translation row wrap.
 */
export function wrapCommunityRoleListForWire(
  roles: CommunityRoleSummary[],
): Record<string, CommunityRoleSummary[]> {
  return { [COMMUNITY_ROLE_LIST_ROOT]: roles };
}

/**
 * PUT /services/communities/{idOrName}/roles — replace memberships (SE-02).
 * Include a role to assign; omit a previously associated role to unassign;
 * empty list clears all. Request body is wrapped as {@link COMMUNITY_ROLE_LIST_ROOT};
 * response is unwrapped like {@link getCommunityDetail} (Jackson WRAP_ROOT
 * {@code Community}).
 */
export async function updateCommunityRoles(
  idOrName: string,
  roles: CommunityRoleSummary[],
): Promise<CommunityDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.COMMUNITIES}/${key}/roles`,
    wrapCommunityRoleListForWire(roles),
  );
  return unwrapCommunityDetail(payload);
}

/** Preferred filter header for community visibility (server also accepts legacy {@code type}). */
export const COMMUNITY_VISIBILITY_TYPE_HEADER = "X-Object-Type";

/**
 * POST /services/communities/visibility — objects visible to the given community GUID.
 *
 * <p>Body is a GuidList (JSON array of Guid). Optional object-type filter is sent as
 * {@link COMMUNITY_VISIBILITY_TYPE_HEADER} (trimmed non-empty only).
 */
export async function getCommunityVisibility(
  communityGuid: RestGuid,
  objectType?: string,
): Promise<CommunityVisibleObject[]> {
  const trimmedType = objectType?.trim();
  const headers: HeadersInit | undefined =
    trimmedType && trimmedType.length > 0
      ? { [COMMUNITY_VISIBILITY_TYPE_HEADER]: trimmedType }
      : undefined;
  const payload = await post<unknown>(
    `${PATHS.COMMUNITIES}/visibility`,
    [communityGuid],
    headers,
  );
  // Response: CommunityVisibilityList array or envelope
  const list = asArray<CommunityVisibility>(payload, [
    "CommunityVisibilityList",
    "CommunityVisibility",
  ]);
  const first = list[0];
  if (!first?.visibleObjects) return [];
  if (Array.isArray(first.visibleObjects)) return first.visibleObjects;
  const env = first.visibleObjects as { ObjectSummary?: CommunityVisibleObject[] };
  return Array.isArray(env.ObjectSummary) ? env.ObjectSummary : [];
}

/** Jackson / JAXB root for {@link CommunityNewSearchDefaults} (WRAP/UNWRAP_ROOT_VALUE). */
export const COMMUNITY_NEW_SEARCH_DEFAULTS_ROOT = "CommunityNewSearchDefaults";

/** Flatten GET/PUT {@code searches} (array, single item, or JAXB item wrap). */
export function asCommunityNewSearchRefs(searches: unknown): CommunityNewSearchRef[] {
  if (searches == null) {
    return [];
  }
  if (Array.isArray(searches)) {
    return searches as CommunityNewSearchRef[];
  }
  if (typeof searches === "object") {
    return asArray<CommunityNewSearchRef>(searches, [
      "CommunityNewSearchRef",
      "searches",
      "search",
    ]);
  }
  return [];
}

/** Unwrap WRAP_ROOT_VALUE {@code { CommunityNewSearchDefaults: {…} }} or a flat body. */
export function unwrapCommunityNewSearchDefaults(
  payload: unknown,
): CommunityNewSearchDefaults {
  const root = asRecord(payload);
  if (!root) {
    return { searches: [] };
  }
  const nested = asRecord(
    root[COMMUNITY_NEW_SEARCH_DEFAULTS_ROOT] ?? root.communityNewSearchDefaults,
  );
  const body = (nested ?? root) as CommunityNewSearchDefaults;
  return {
    ...body,
    searches: asCommunityNewSearchRefs(body.searches),
  };
}

/** Wire envelope required by UNWRAP_ROOT_VALUE on PUT. */
export function wrapCommunityNewSearchDefaultsForWire(
  searches: CommunityNewSearchRef[],
): Record<string, CommunityNewSearchDefaults> {
  return {
    [COMMUNITY_NEW_SEARCH_DEFAULTS_ROOT]: { searches },
  };
}

/**
 * GET /services/communities/{idOrName}/new-search-defaults — Admin.
 * Empty set is 200 with {@code searches: []}, not 404.
 */
export async function getCommunityNewSearchDefaults(
  idOrName: string,
): Promise<CommunityNewSearchDefaults> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.COMMUNITIES}/${key}/new-search-defaults`);
  return unwrapCommunityNewSearchDefaults(payload);
}

/**
 * PUT /services/communities/{idOrName}/new-search-defaults — Admin. Replace set.
 * Empty {@code searches} clears explicit defaults. Unknown search is 400.
 * Non-Admin is 403. Missing community is 404.
 */
export async function replaceCommunityNewSearchDefaults(
  idOrName: string,
  searches: CommunityNewSearchRef[],
): Promise<CommunityNewSearchDefaults> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.COMMUNITIES}/${key}/new-search-defaults`,
    wrapCommunityNewSearchDefaultsForWire(searches),
  );
  return unwrapCommunityNewSearchDefaults(payload);
}
