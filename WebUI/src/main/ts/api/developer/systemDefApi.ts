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
import { PATHS } from "../paths";
import { parseChoiceCatalog } from "./contentTypeChoiceCatalog";
import {
  normalizeContentTypeControlProperties,
  normalizeContentTypeDesignGaps,
} from "./contentTypeLists";
import type {
  ContentTypeControlProperty,
  SystemDefApplicationFlow,
  SystemDefCommandHandlerRedirect,
  SystemDefCommandHandlerStylesheet,
  SystemDefCondition,
  SystemDefConditionalRedirect,
  SystemDefConditionalStylesheet,
  SystemDefControlProperties,
  SystemDefDetail,
  SystemDefFieldSummary,
  SystemDefStylesheets,
} from "./types";

/**
 * REST field-name rule (SystemDefAdaptor.validateFieldName): letter, then
 * letters/digits/underscore, max 50 characters, no spaces.
 */
export const SYSTEM_DEF_FIELD_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;

/** Jackson / JAXB root for SystemDefDetail (UNWRAP_ROOT_VALUE on PUT). */
export const SYSTEM_DEF_DETAIL_ROOT = "SystemDefDetail";

/**
 * JAXB / Jackson WRAP_ROOT_VALUE for POST /systemdef/fields. Live CMS expects
 * {@code @XmlRootElement(name = "SystemDefField")}, not the Java class name.
 */
export const SYSTEM_DEF_FIELD_ROOT = "SystemDefField";

/** Writable field properties on PUT /services/systemdef. */
export type SystemDefFieldPatch = Pick<
  SystemDefFieldSummary,
  | "name"
  | "searchable"
  | "required"
  | "occurrence"
  | "label"
  | "control"
  | "storageSize"
  | "defaultValue"
  | "mimeTypeMode"
  | "mimeTypeValue"
  | "mnemonic"
  | "errorLabel"
  | "showInPreview"
  | "showClearBinary"
  | "includeInMultiFieldQuery"
  | "visibleToGlobalQuery"
  | "enableTransformation"
  | "tokenizeSearchContent"
>;

/** Writable add-field body on POST /services/systemdef/fields. */
export type SystemDefFieldWriteBody = Pick<
  SystemDefFieldSummary,
  | "name"
  | "dataType"
  | "searchable"
  | "required"
  | "occurrence"
  | "label"
  | "control"
  | "storageSize"
  | "defaultValue"
  | "mimeTypeMode"
  | "mimeTypeValue"
  | "mnemonic"
  | "errorLabel"
  | "showInPreview"
  | "showClearBinary"
  | "includeInMultiFieldQuery"
  | "visibleToGlobalQuery"
  | "enableTransformation"
  | "tokenizeSearchContent"
>;

/** PUT body — only existing field patches; empty fields leaves the catalog unchanged. */
export type SystemDefWriteBody = {
  fields?: SystemDefFieldPatch[];
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asFieldArray(value: unknown): SystemDefFieldSummary[] {
  if (value == null) return [];
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && typeof item === "object") as SystemDefFieldSummary[];
  }
  const obj = asRecord(value);
  if (!obj) return [];
  const raw =
    obj.SystemDefFieldSummary ??
    obj.systemDefFieldSummary ??
    obj.SystemDefField ??
    obj.systemDefField ??
    obj.fields;
  if (raw == null) return [];
  if (Array.isArray(raw)) {
    return raw.filter((item) => item != null && typeof item === "object") as SystemDefFieldSummary[];
  }
  if (typeof raw === "object") {
    return [raw as SystemDefFieldSummary];
  }
  return [];
}

function asStringArray(value: unknown): string[] {
  if (value == null) return [];
  if (typeof value === "string") {
    const t = value.trim();
    return t ? [t] : [];
  }
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === "string");
  }
  return [];
}

/** True when the name matches REST create rules (letter, then word chars, max 50). */
export function isValidSystemDefFieldName(name: string | undefined | null): boolean {
  if (name == null) return false;
  // REST SystemDefAdaptor.validateFieldName trims, then matches this pattern.
  // Reject untrimmed input so the chrome does not send a name the operator
  // did not mean to persist (leading/trailing space is stripped server-side).
  if (name !== name.trim()) return false;
  return SYSTEM_DEF_FIELD_NAME_PATTERN.test(name);
}

/** Add is enabled when the new field name is valid. */
export function isSystemDefFieldAddReady(name: string): boolean {
  return isValidSystemDefFieldName(name);
}

/** Wire JSON for PUT — a flat body fails JAXB root unwrap. */
export function wrapSystemDefDetailForWire(
  body: SystemDefWriteBody,
): Record<string, SystemDefWriteBody> {
  return { [SYSTEM_DEF_DETAIL_ROOT]: body };
}

/** Wire JSON for POST /fields — a flat body fails JAXB root unwrap. */
export function wrapSystemDefFieldForWire(
  body: SystemDefFieldWriteBody,
): Record<string, SystemDefFieldWriteBody> {
  return { [SYSTEM_DEF_FIELD_ROOT]: body };
}

/** Unwrap GET/PUT/POST payload that may be wrapped as { SystemDefDetail: {...} }. */
export function unwrapSystemDefDetail(payload: unknown): SystemDefDetail {
  const obj = asRecord(payload);
  if (!obj) {
    return { fields: [] };
  }
  const nested = obj.SystemDefDetail ?? obj.systemDefDetail;
  const raw = asRecord(nested) ?? obj;
  const fieldCount = raw.fieldCount;
  const cacheTimeoutMinutes = raw.cacheTimeoutMinutes;
  return {
    fieldCount: typeof fieldCount === "number" ? fieldCount : undefined,
    cacheTimeoutMinutes:
      typeof cacheTimeoutMinutes === "number" ? cacheTimeoutMinutes : undefined,
    fields: asFieldArray(raw.fields),
    designGaps: asStringArray(raw.designGaps),
  };
}

/** GET /services/systemdef */
export async function getSystemDef(): Promise<SystemDefDetail> {
  const payload = await get<unknown>(PATHS.SYSTEM_DEF);
  return unwrapSystemDefDetail(payload);
}

/**
 * PUT /services/systemdef — Admin. Patch existing field properties. Request lock
 * is acquired and released on save. Empty fields leaves the catalog unchanged.
 */
export async function updateSystemDef(body: SystemDefWriteBody): Promise<SystemDefDetail> {
  const payload = await put<unknown>(PATHS.SYSTEM_DEF, wrapSystemDefDetailForWire(body));
  return unwrapSystemDefDetail(payload);
}

/**
 * POST /services/systemdef/fields — Admin. Add a persistable system field.
 * Duplicate name is 409; invalid name is 400; lock held by another user is 409.
 */
export async function addSystemDefField(
  body: SystemDefFieldWriteBody,
): Promise<SystemDefDetail> {
  const payload = await post<unknown>(
    `${PATHS.SYSTEM_DEF}/fields`,
    wrapSystemDefFieldForWire(body),
  );
  return unwrapSystemDefDetail(payload);
}

/**
 * DELETE /services/systemdef/fields/{fieldName} — Admin. 204 on success.
 * Unknown / system-mandatory / system-internal is 400; lock is 409.
 */
export async function deleteSystemDefField(fieldName: string): Promise<void> {
  await del(`${PATHS.SYSTEM_DEF}/fields/${encodeURIComponent(fieldName)}`);
}

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code SystemDefControlProperties}. */
export const SYSTEM_DEF_CONTROL_PROPERTIES_ROOT = "SystemDefControlProperties";

export type SystemDefControlPropertiesBody = {
  properties: ContentTypeControlProperty[];
  /** When omitted, PUT leaves the catalog unchanged. */
  choices?: SystemDefControlProperties["choices"];
};

function controlPropertiesUrl(fieldName: string): string {
  return `${PATHS.SYSTEM_DEF}/fields/${encodeURIComponent(fieldName)}/controlProperties`;
}

/**
 * Flatten GET/PUT {@code .../fields/{field}/controlProperties} JSON.
 *
 * <p>Handles WRAP_ROOT {@code SystemDefControlProperties}, a flat body,
 * JAXB property envelopes, and empty-collection beans.
 */
export function unwrapSystemDefControlProperties(
  payload: unknown,
): SystemDefControlProperties {
  const root = asRecord(payload);
  if (!root) {
    return { properties: [] };
  }
  const nested = asRecord(
    root[SYSTEM_DEF_CONTROL_PROPERTIES_ROOT] ?? root.systemDefControlProperties,
  );
  const body = nested ?? root;
  const out: SystemDefControlProperties = {
    properties: normalizeContentTypeControlProperties(body.properties),
  };
  if (typeof body.fieldName === "string") {
    out.fieldName = body.fieldName;
  }
  if (typeof body.control === "string") {
    out.control = body.control;
  }
  if (body.choices != null) {
    const choices = parseChoiceCatalog(body.choices);
    if (choices) {
      out.choices = choices;
    }
  }
  if (body.designGaps != null) {
    out.designGaps = normalizeContentTypeDesignGaps(body.designGaps);
  }
  return out;
}

/**
 * Build the wire JSON body for {@code PUT .../controlProperties} under
 * {@link SYSTEM_DEF_CONTROL_PROPERTIES_ROOT}. A flat body fails server
 * UNWRAP_ROOT_VALUE. Omit {@code choices} to leave the catalog unchanged.
 */
export function wrapSystemDefControlPropertiesForWire(
  body: SystemDefControlPropertiesBody,
): Record<string, SystemDefControlPropertiesBody> {
  const wrapped: SystemDefControlPropertiesBody = {
    properties: body.properties,
  };
  if (body.choices !== undefined) {
    wrapped.choices = body.choices;
  }
  return { [SYSTEM_DEF_CONTROL_PROPERTIES_ROOT]: wrapped };
}

/**
 * GET /services/systemdef/fields/{fieldName}/controlProperties — Admin. No lock.
 * Empty properties means none.
 */
export async function getSystemDefFieldControlProperties(
  fieldName: string,
): Promise<SystemDefControlProperties> {
  const payload = await get<unknown>(controlPropertiesUrl(fieldName));
  return unwrapSystemDefControlProperties(payload);
}

/**
 * PUT /services/systemdef/fields/{fieldName}/controlProperties — Admin. Request
 * lock is acquired and released on save. Empty properties clears.
 */
export async function replaceSystemDefFieldControlProperties(
  fieldName: string,
  body: SystemDefControlPropertiesBody,
): Promise<SystemDefControlProperties> {
  const payload = await put<unknown>(
    controlPropertiesUrl(fieldName),
    wrapSystemDefControlPropertiesForWire(body),
  );
  return unwrapSystemDefControlProperties(payload);
}

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code SystemDefStylesheets}. */
export const SYSTEM_DEF_STYLESHEETS_ROOT = "SystemDefStylesheets";

/** REST command-handler name: letter, then letters/digits/underscore, max 50. */
export const SYSTEM_DEF_COMMAND_HANDLER_PATTERN = /^[A-Za-z][A-Za-z0-9_]{0,49}$/;

/**
 * Workbench default hrefs: {@code file:../sys_resources|rx_resources/stylesheets/*.xsl}.
 */
export const SYSTEM_DEF_STYLESHEET_HREF_PATTERN =
  /^file:\.\.\/(sys_resources|rx_resources)\/stylesheets\/[A-Za-z0-9][A-Za-z0-9._-]{0,120}\.xsl$/;

export type SystemDefStylesheetsBody = {
  handlers: SystemDefCommandHandlerStylesheet[];
};

function stylesheetsUrl(): string {
  return `${PATHS.SYSTEM_DEF}/stylesheets`;
}

function asHandlerArray(value: unknown): SystemDefCommandHandlerStylesheet[] {
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && typeof item === "object") as SystemDefCommandHandlerStylesheet[];
  }
  if (value == null || typeof value !== "object") {
    return [];
  }
  const obj = value as Record<string, unknown>;
  const raw =
    obj.SystemDefCommandHandlerStylesheet ??
    obj.systemDefCommandHandlerStylesheet ??
    obj.handler;
  if (Array.isArray(raw)) {
    return raw.filter((item) => item != null && typeof item === "object") as SystemDefCommandHandlerStylesheet[];
  }
  if (raw != null && typeof raw === "object") {
    return [raw as SystemDefCommandHandlerStylesheet];
  }
  if ("commandHandler" in obj || "CommandHandler" in obj) {
    return [value as SystemDefCommandHandlerStylesheet];
  }
  return [];
}

function asConditionalArray(value: unknown): SystemDefConditionalStylesheet[] {
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && typeof item === "object") as SystemDefConditionalStylesheet[];
  }
  if (value == null || typeof value !== "object") {
    return [];
  }
  const obj = value as Record<string, unknown>;
  const raw =
    obj.SystemDefConditionalStylesheet ?? obj.systemDefConditionalStylesheet;
  if (Array.isArray(raw)) {
    return raw.filter((item) => item != null && typeof item === "object") as SystemDefConditionalStylesheet[];
  }
  if (raw != null && typeof raw === "object") {
    return [raw as SystemDefConditionalStylesheet];
  }
  if (
    "href" in obj ||
    "Href" in obj ||
    "conditions" in obj ||
    "Conditions" in obj
  ) {
    return [value as SystemDefConditionalStylesheet];
  }
  return [];
}

function collectConditionClauses(items: SystemDefCondition[], raw: unknown): void {
  if (Array.isArray(raw)) {
    for (const item of raw) {
      if (item != null && typeof item === "object") {
        items.push(item as SystemDefCondition);
      }
    }
    return;
  }
  if (raw == null || typeof raw !== "object") {
    return;
  }
  const rec = raw as Record<string, unknown>;
  const nested = rec.SystemDefCondition ?? rec.systemDefCondition ?? rec.condition;
  if (nested !== undefined && nested !== raw) {
    collectConditionClauses(items, nested);
  } else if ("variable" in rec || "operator" in rec) {
    items.push(rec as SystemDefCondition);
  }
}

function asConditionClauseArray(value: unknown): SystemDefCondition[] {
  const items: SystemDefCondition[] = [];
  collectConditionClauses(items, value);
  return items;
}

function normalizeConditionClauses(value: unknown): SystemDefCondition[] {
  const out: SystemDefCondition[] = [];
  for (const rec of asConditionClauseArray(value)) {
    const raw = rec as Record<string, unknown>;
    out.push({
      variable: typeof rec.variable === "string" ? rec.variable : undefined,
      operator: typeof rec.operator === "string" ? rec.operator : undefined,
      value:
        typeof rec.value === "string"
          ? rec.value
          : typeof raw.Value === "string"
            ? (raw.Value as string)
            : undefined,
      booleanOperator:
        typeof rec.booleanOperator === "string"
          ? rec.booleanOperator
          : typeof raw.boolean === "string"
            ? (raw.boolean as string)
            : undefined,
    });
  }
  return out;
}

function normalizeConditionalEntry<T extends { href?: string; conditions?: SystemDefCondition[] }>(
  value: unknown,
): T {
  const rec = (value && typeof value === "object" ? value : {}) as Record<string, unknown>;
  const href =
    typeof rec.href === "string"
      ? rec.href
      : typeof rec.Href === "string"
        ? (rec.Href as string)
        : undefined;
  const conditions = normalizeConditionClauses(
    rec.conditions !== undefined ? rec.conditions : rec.Conditions,
  );
  const entry: { href?: string; conditions?: SystemDefCondition[] } = { href };
  if (conditions.length > 0) {
    entry.conditions = conditions;
  }
  return entry as T;
}

export function isValidSystemDefCommandHandler(
  name: string | undefined | null,
): boolean {
  if (!name) return false;
  return SYSTEM_DEF_COMMAND_HANDLER_PATTERN.test(name);
}

export function isValidSystemDefStylesheetHref(
  href: string | undefined | null,
): boolean {
  if (!href) return false;
  return SYSTEM_DEF_STYLESHEET_HREF_PATTERN.test(href.trim());
}

export function unwrapSystemDefStylesheets(payload: unknown): SystemDefStylesheets {
  const root = asRecord(payload);
  if (!root) {
    return { handlers: [] };
  }
  const nested = asRecord(
    root[SYSTEM_DEF_STYLESHEETS_ROOT] ?? root.systemDefStylesheets,
  );
  const body = nested ?? root;
  const handlers = asHandlerArray(body.handlers).map((h) => {
    const rec = asRecord(h) || {};
    const commandHandler =
      typeof rec.commandHandler === "string"
        ? rec.commandHandler
        : typeof rec.CommandHandler === "string"
          ? rec.CommandHandler
          : undefined;
    const href =
      typeof rec.href === "string"
        ? rec.href
        : typeof rec.Href === "string"
          ? rec.Href
          : undefined;
    const row: SystemDefCommandHandlerStylesheet = { commandHandler, href };
    const conds = asConditionalArray(h.conditionals);
    if (conds.length > 0) {
      row.conditionals = conds.map((c) =>
        normalizeConditionalEntry<SystemDefConditionalStylesheet>(c),
      );
    }
    return row;
  });
  const out: SystemDefStylesheets = { handlers };
  if (body.designGaps != null) {
    out.designGaps = normalizeContentTypeDesignGaps(body.designGaps);
  }
  return out;
}

export function wrapSystemDefStylesheetsForWire(
  body: SystemDefStylesheetsBody,
): Record<string, SystemDefStylesheetsBody> {
  return { [SYSTEM_DEF_STYLESHEETS_ROOT]: { handlers: body.handlers } };
}

export async function getSystemDefStylesheets(): Promise<SystemDefStylesheets> {
  const payload = await get<unknown>(stylesheetsUrl());
  return unwrapSystemDefStylesheets(payload);
}

export async function replaceSystemDefStylesheets(
  body: SystemDefStylesheetsBody,
): Promise<SystemDefStylesheets> {
  const payload = await put<unknown>(
    stylesheetsUrl(),
    wrapSystemDefStylesheetsForWire(body),
  );
  return unwrapSystemDefStylesheets(payload);
}

/** Jackson {@code WRAP_ROOT_VALUE} root for {@code SystemDefApplicationFlow}. */
export const SYSTEM_DEF_APPLICATION_FLOW_ROOT = "SystemDefApplicationFlow";

/**
 * Workbench application-flow hrefs: relative {@code ../sys_*|rx_* /….html|xml|jsp}.
 * Empty string is valid (empty MakeAbsLink path).
 */
export const SYSTEM_DEF_APP_FLOW_HREF_PATTERN =
  /^\.\.\/(sys_|rx_)[A-Za-z0-9]+(\/[A-Za-z0-9][A-Za-z0-9._-]*)+\.(html|xml|jsp)$/;

export type SystemDefApplicationFlowBody = {
  handlers: SystemDefCommandHandlerRedirect[];
};

function applicationFlowUrl(): string {
  return `${PATHS.SYSTEM_DEF}/applicationFlow`;
}

function asRedirectArray(value: unknown): SystemDefCommandHandlerRedirect[] {
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && typeof item === "object") as SystemDefCommandHandlerRedirect[];
  }
  if (value == null || typeof value !== "object") {
    return [];
  }
  const obj = value as Record<string, unknown>;
  const raw =
    obj.SystemDefCommandHandlerRedirect ??
    obj.systemDefCommandHandlerRedirect ??
    obj.handler;
  if (Array.isArray(raw)) {
    return raw.filter((item) => item != null && typeof item === "object") as SystemDefCommandHandlerRedirect[];
  }
  if (raw != null && typeof raw === "object") {
    return [raw as SystemDefCommandHandlerRedirect];
  }
  if ("commandHandler" in obj || "CommandHandler" in obj) {
    return [value as SystemDefCommandHandlerRedirect];
  }
  return [];
}

function asFlowConditionalArray(value: unknown): SystemDefConditionalRedirect[] {
  if (Array.isArray(value)) {
    return value.filter((item) => item != null && typeof item === "object") as SystemDefConditionalRedirect[];
  }
  if (value == null || typeof value !== "object") {
    return [];
  }
  const obj = value as Record<string, unknown>;
  const raw =
    obj.SystemDefConditionalRedirect ?? obj.systemDefConditionalRedirect;
  if (Array.isArray(raw)) {
    return raw.filter((item) => item != null && typeof item === "object") as SystemDefConditionalRedirect[];
  }
  if (raw != null && typeof raw === "object") {
    return [raw as SystemDefConditionalRedirect];
  }
  if (
    "href" in obj ||
    "Href" in obj ||
    "conditions" in obj ||
    "Conditions" in obj
  ) {
    return [value as SystemDefConditionalRedirect];
  }
  return [];
}

export function isValidSystemDefApplicationFlowHref(
  href: string | undefined | null,
): boolean {
  if (href == null) return true;
  const trimmed = href.trim();
  if (!trimmed) return true;
  return SYSTEM_DEF_APP_FLOW_HREF_PATTERN.test(trimmed);
}

export function unwrapSystemDefApplicationFlow(payload: unknown): SystemDefApplicationFlow {
  const root = asRecord(payload);
  if (!root) {
    return { handlers: [] };
  }
  const nested = asRecord(
    root[SYSTEM_DEF_APPLICATION_FLOW_ROOT] ?? root.systemDefApplicationFlow,
  );
  const body = nested ?? root;
  const handlers = asRedirectArray(body.handlers).map((h) => {
    const rec = asRecord(h) || {};
    const commandHandler =
      typeof rec.commandHandler === "string"
        ? rec.commandHandler
        : typeof rec.CommandHandler === "string"
          ? rec.CommandHandler
          : undefined;
    const href =
      typeof rec.href === "string"
        ? rec.href
        : typeof rec.Href === "string"
          ? rec.Href
          : undefined;
    const row: SystemDefCommandHandlerRedirect = { commandHandler, href };
    const conds = asFlowConditionalArray(h.conditionals);
    if (conds.length > 0) {
      row.conditionals = conds.map((c) =>
        normalizeConditionalEntry<SystemDefConditionalRedirect>(c),
      );
    }
    return row;
  });
  const out: SystemDefApplicationFlow = { handlers };
  if (body.designGaps != null) {
    out.designGaps = normalizeContentTypeDesignGaps(body.designGaps);
  }
  return out;
}

export function wrapSystemDefApplicationFlowForWire(
  body: SystemDefApplicationFlowBody,
): Record<string, SystemDefApplicationFlowBody> {
  return { [SYSTEM_DEF_APPLICATION_FLOW_ROOT]: { handlers: body.handlers } };
}

export async function getSystemDefApplicationFlow(): Promise<SystemDefApplicationFlow> {
  const payload = await get<unknown>(applicationFlowUrl());
  return unwrapSystemDefApplicationFlow(payload);
}

export async function replaceSystemDefApplicationFlow(
  body: SystemDefApplicationFlowBody,
): Promise<SystemDefApplicationFlow> {
  const payload = await put<unknown>(
    applicationFlowUrl(),
    wrapSystemDefApplicationFlowForWire(body),
  );
  return unwrapSystemDefApplicationFlow(payload);
}
