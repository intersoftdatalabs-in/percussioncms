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

import { del, get, post, put } from "../client";
import { PATHS } from "../paths";
import { normalizeMethods } from "./extensionMethods";
import { runtimeParamsToRows } from "./extensionRuntimeParams";
import type { DesignGap } from "./designGaps";
import type { ExtensionDef, ExtensionMethodDef } from "./types";

/** Jackson/JAXB root for Extension wire payloads. */
export const EXTENSION_ROOT = "Extension";

/**
 * Registered extension refs (catalog {@code fqn}) whose supported interfaces include
 * {@code ifaceFragment} (#8402). Used by slot finder and item-filter rule datalist pickers;
 * manual/custom entry stays allowed (datalist, never a closed select).
 */
export function extensionRefsForInterface(
  catalog: ExtensionDef[] | null | undefined,
  ifaceFragment: string,
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const ext of catalog || []) {
    const ifaces = ext?.supportedInterfaces || [];
    if (!ifaces.some((i) => i.includes(ifaceFragment))) {
      continue;
    }
    const ref = (ext?.fqn || "").trim() || (ext?.extensionName || "").trim();
    if (ref && !seen.has(ref)) {
      seen.add(ref);
      out.push(ref);
    }
  }
  return out;
}

/** Default handler for Admin registration (matches REST ExtensionAdaptor). */
export const DEFAULT_EXTENSION_HANDLER = "Java";

/** Forced registration context for user extensions. */
export const USER_EXTENSION_CONTEXT = "user/";

/** IPSExtensionDef.INIT_PARAM_CLASSNAME — required for Java handlers. */
export const EXTENSION_CLASSNAME_PARAM = "className";

/** IPSExtensionDef.INIT_PARAM_SCRIPT_BODY — required for JavaScript handlers. */
export const EXTENSION_SCRIPTBODY_PARAM = "scriptBody";

/** Handler name for JavaScript extensions (scriptBody init param). */
export const JAVASCRIPT_EXTENSION_HANDLER = "JavaScript";

/** Handler name for handler-owned (immutable) extensions. */
export const EXTENSION_HANDLER_NAME = "ExtensionHandler";

/**
 * Closed: SY-01 SPA write, method-map edit (#4543), runtime params (#4607).
 *
 * <p>Deliberately empty and kept (audit #8902): {@code ExtensionDetailPanel} falls back to this
 * constant and the extensions Vitest regressions pin the empty state so retired install /
 * method-map / parameter-dialog gaps cannot resurrect. Remove only together with those
 * callers.</p>
 */
export const EXTENSION_DESIGN_GAPS: DesignGap[] = [];

/**
 * Supported-interface name that makes an extension a JEXL extension (#9806).
 * The server derives `jexlExtension` from this entry alone
 * (`PSExtensionDef.isJexlExtension()` exact-matches it), so the flag is
 * read-only on the wire DTO and deliberately absent from
 * {@link ExtensionWriteBody} — change `supportedInterfaces` instead.
 */
export const JEXL_EXTENSION_INTERFACE = "com.percussion.extension.IPSJexlExpression";

/**
 * True when {@code interfaces} lists the JEXL extension interface (#9806).
 * Mirrors the server derivation (exact, case-sensitive match after trim),
 * so the detail panel can preview the read-only flag live while editing.
 */
export function hasJexlExtensionInterface(
  interfaces: string[] | string | undefined | null,
): boolean {
  return normalizeSupportedInterfaces(interfaces).includes(JEXL_EXTENSION_INTERFACE);
}

export type ExtensionWriteBody = {
  extensionName: string;
  handlerName?: string;
  context?: string;
  category?: string;
  supportedInterfaces: string[];
  initParameters?: Record<string, string | null>;
  runtimeParameters?: ExtensionDef["runtimeParameters"];
  methods?: Record<string, ExtensionMethodDef> | ExtensionMethodDef[];
  deprecated?: boolean;
  restoreRequestParamsOnError?: boolean;
  version?: number;
  /** Resource addresses loaded by the extension (#9408). */
  resourceLocations?: string[];
  /** Resources this extension supplies to other extensions (#9408). */
  suppliedResources?: string[];
  /** Extension references this extension depends on (#9408). */
  requiredApplications?: string[];
};

function asArray<T>(payload: unknown): T[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as T[];
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const raw = obj.Extension ?? obj.extension ?? obj.ExtensionList;
    if (raw == null) return [];
    return Array.isArray(raw) ? (raw as T[]) : [raw as T];
  }
  return [];
}

/** Unwrap a single Extension from a Jackson root envelope. */
export function unwrapExtension(payload: unknown): ExtensionDef {
  if (payload == null) return {};
  if (typeof payload !== "object" || Array.isArray(payload)) return {};
  const obj = payload as Record<string, unknown>;
  const nested = obj.Extension ?? obj.extension;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as ExtensionDef;
  }
  return payload as ExtensionDef;
}

/** True when context is system (`global/percussion/…`) or handler-owned. */
export function isImmutableExtensionContext(context: string | undefined | null): boolean {
  if (context == null || !context.trim()) return false;
  let c = context.trim().toLowerCase();
  if (!c.endsWith("/")) c = `${c}/`;
  return c.startsWith("global/percussion/") || c.startsWith("handlers/");
}

/**
 * True when the extension cannot be mutated via Admin REST (system or
 * handler-owned). Matches ExtensionAdaptor.isImmutableExtension.
 */
export function isImmutableExtension(
  ext: Pick<ExtensionDef, "context" | "handlerName"> | null | undefined,
): boolean {
  if (ext == null) return false;
  const handler = (ext.handlerName || "").trim();
  // Fail closed: blank handler on a catalog row — treat as immutable (matches ExtensionAdaptor).
  if (!handler) return true;
  if (handler.toLowerCase() === EXTENSION_HANDLER_NAME.toLowerCase()) {
    return true;
  }
  return isImmutableExtensionContext(ext.context);
}

/** Trim an extension name for write. Empty / null becomes "". */
export function normalizeExtensionName(name: string | undefined | null): string {
  return name == null ? "" : name.trim();
}

/**
 * True when the name matches PSExtensionRef.isValidExtensionName
 * (Character.isJavaIdentifierStart / Part). Uses Unicode property escapes so
 * non-ASCII letters are accepted client-side the same way the server accepts them.
 */
export function isValidExtensionName(name: string | undefined | null): boolean {
  const key = normalizeExtensionName(name);
  if (!key) return false;
  // ID_Start + $_ for start; ID_Continue + $ for continuation (Java also allows $).
  return /^[\p{ID_Start}_$][\p{ID_Continue}$]*$/u.test(key);
}

/** Parse interfaces from a textarea (one per line; blank lines skipped). */
export function parseExtensionInterfaces(text: string | undefined | null): string[] {
  if (text == null || !text.trim()) return [];
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

/**
 * Coerce wire supportedInterfaces to string[]. Jackson/JAXB often emits a bare
 * string when the list has a single element — that used to throw in
 * {@link formatExtensionInterfaces} and abort Extension detail load (#4241).
 */
export function normalizeSupportedInterfaces(
  raw: string[] | string | undefined | null | unknown,
): string[] {
  if (raw == null) return [];
  if (typeof raw === "string") {
    const t = raw.trim();
    return t ? [t] : [];
  }
  if (!Array.isArray(raw)) {
    // Unexpected object wrapper — do not invent entries; callers treat [] as empty.
    return [];
  }
  return raw
    .map((s) => (s == null ? "" : String(s).trim()))
    .filter((s) => s.length > 0);
}

/**
 * Coerce a wire string-list field (array, bare string when JAXB unwraps a single
 * element, or null) to editor rows: trimmed, blank entries dropped.
 */
export function normalizeExtensionStringList(
  raw: string[] | string | undefined | null | unknown,
): string[] {
  if (raw == null) return [];
  if (typeof raw === "string") {
    const t = raw.trim();
    return t ? [t] : [];
  }
  if (!Array.isArray(raw)) {
    return [];
  }
  const out: string[] = [];
  for (const item of raw) {
    if (item == null) continue;
    const value = String(item).trim();
    if (value) out.push(value);
  }
  return out;
}

/** Stable comparison key for editor string lists (blank rows ignored). */
export function extensionStringListFingerprint(
  raw: string[] | string | undefined | null | unknown,
): string {
  return JSON.stringify(normalizeExtensionStringList(raw));
}

/**
 * Absolute resource address accepted by ExtensionAdaptor.toUrls: the server
 * parses it as a URI and requires a registered URL protocol (#9408).
 */
export function isValidExtensionResourceUrl(raw: string): boolean {
  const value = (raw ?? "").trim();
  if (!value || /\s/.test(value)) return false;
  try {
    const parsed = new URL(value);
    return Boolean(parsed.protocol);
  } catch {
    return false;
  }
}

/** Context segment: identifier start, then identifier parts or '-'. */
function isValidExtensionContextName(segment: string): boolean {
  if (!segment) return false;
  const chars = Array.from(segment);
  if (!/^[\p{ID_Start}_$]$/u.test(chars[0])) return false;
  for (let i = 1; i < chars.length; i++) {
    if (!/^[\p{ID_Continue}$\-]$/u.test(chars[i])) return false;
  }
  return true;
}

/**
 * Extension reference in handler/context/name form as accepted by
 * PSExtensionRef(fullName) on the server (#9408).
 */
export function isValidExtensionReference(raw: string): boolean {
  const value = (raw ?? "").trim();
  if (!value) return false;
  const first = value.indexOf("/");
  const last = value.lastIndexOf("/");
  if (first <= 0 || last <= first || last === value.length - 1) return false;
  const handler = value.slice(0, first);
  const context = value.slice(first + 1, last);
  const name = value.slice(last + 1);
  if (!isValidExtensionName(handler) || !isValidExtensionName(name)) return false;
  return context.split("/").every(isValidExtensionContextName);
}

/** Join interfaces for the editor textarea. */
export function formatExtensionInterfaces(
  ifaces: string[] | string | undefined | null,
): string {
  const list = normalizeSupportedInterfaces(ifaces);
  return list.length === 0 ? "" : list.join("\n");
}

/**
 * Flatten Jackson map wire `{ entry: [{ key, value }, ...] }` (or a plain
 * object) into a string record for initParameters.
 */
export function normalizeInitParameters(
  raw: unknown,
): Record<string, string> | undefined {
  if (raw == null || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  if (Array.isArray(obj.entry)) {
    const out: Record<string, string> = {};
    for (const row of obj.entry) {
      if (row == null || typeof row !== "object") continue;
      const e = row as Record<string, unknown>;
      if (e.key == null) continue;
      out[String(e.key)] = e.value == null ? "" : String(e.value);
    }
    return out;
  }
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj)) {
    if (v != null && typeof v === "object") continue;
    out[k] = v == null ? "" : String(v);
  }
  return out;
}

/** Read className from initParameters (Java handlers). */
export function extensionClassName(
  initParameters: Record<string, string> | unknown | undefined | null,
): string {
  const map = normalizeInitParameters(initParameters) ?? {};
  const raw = map[EXTENSION_CLASSNAME_PARAM];
  return raw == null ? "" : String(raw).trim();
}

/** True when the handler name selects the JavaScript extension handler. */
export function isJavaScriptExtensionHandler(
  handlerName: string | undefined | null,
): boolean {
  return (
    (handlerName || "").trim().toLowerCase() ===
    JAVASCRIPT_EXTENSION_HANDLER.toLowerCase()
  );
}

/** Read scriptBody from initParameters (JavaScript handlers). */
export function extensionScriptBody(
  initParameters: Record<string, string> | unknown | undefined | null,
): string {
  const map = normalizeInitParameters(initParameters) ?? {};
  const raw = map[EXTENSION_SCRIPTBODY_PARAM];
  return raw == null ? "" : String(raw);
}

/**
 * Save is enabled when create fields are valid, or when editing a loaded
 * mutable extension with at least one interface. Handler-aware (#8181):
 * Java requires className, JavaScript requires scriptBody, custom handlers
 * keep the historical no-init-param requirement.
 */
export function isExtensionWriteReady(opts: {
  isNew: boolean;
  name: string;
  interfaces: string[];
  className: string;
  scriptBody?: string;
  handlerName?: string;
  immutable?: boolean;
}): boolean {
  if (opts.immutable) return false;
  if (opts.interfaces.length === 0) return false;
  const handler = (opts.handlerName || DEFAULT_EXTENSION_HANDLER).trim() || DEFAULT_EXTENSION_HANDLER;
  if (isJavaScriptExtensionHandler(handler)) {
    if (!(opts.scriptBody || "").trim()) return false;
  } else if (handler.toLowerCase() === "java" && !opts.className.trim()) {
    return false;
  }
  if (opts.isNew) return isValidExtensionName(opts.name);
  return Boolean(normalizeExtensionName(opts.name));
}

/**
 * Jackson/JAXB Map&lt;String,String&gt; wire shape used by Extension.initParameters
 * on this stack (flat `{ className: "…" }` does not bind; entry list does).
 */
export type JacksonMapEntry = { key: string; value: string | null };
export type JacksonStringMapWire = { entry: JacksonMapEntry[] };

/** Convert a flat string map to the Jackson/JAXB entry-list map wire form. */
export function toJacksonStringMapWire(
  map: Record<string, string | null> | undefined | null,
): JacksonStringMapWire | undefined {
  if (map == null) return undefined;
  const entry: JacksonMapEntry[] = Object.entries(map).map(([key, value]) => ({
    key,
    // Null values delete keys on PUT (ExtensionAdaptor.mergeInitParams).
    value: value == null ? null : String(value),
  }));
  return { entry };
}

/** Wire JSON for POST/PUT — Extension root + entry-list initParameters. */
export function wrapExtensionForWire(
  body: ExtensionWriteBody,
): Record<string, unknown> {
  const { initParameters, methods, runtimeParameters, ...rest } = body;
  const wire: Record<string, unknown> = { ...rest };
  // #9806: jexlExtension is server-derived and read-only; never send a
  // caller-supplied copy (ExtensionWriteBody no longer declares it, but
  // untyped runtime objects may still carry the dead field).
  delete wire.jexlExtension;
  const mapped = toJacksonStringMapWire(initParameters);
  if (mapped) {
    wire.initParameters = mapped;
  }
  if (methods !== undefined) {
    const list = Array.isArray(methods) ? methods : Object.values(methods);
    // JAXB drops empty arrays; a blank-name row is skipped server-side and clears.
    wire.methods = list.length > 0 ? list : [{ name: "" }];
  }
  if (runtimeParameters !== undefined) {
    const list = Array.isArray(runtimeParameters)
      ? runtimeParameters
      : Object.values(runtimeParameters);
    // Same JAXB empty-array drop as methods: blank-name rows clear server-side.
    wire.runtimeParameters = list.length > 0 ? list : [{ name: "" }];
  }
  for (const key of [
    "resourceLocations",
    "suppliedResources",
    "requiredApplications",
  ] as const) {
    const value = wire[key];
    if (value === undefined) continue;
    const list = Array.isArray(value) ? value : [];
    // Same JAXB empty-array drop: blank entry is skipped server-side and clears the list.
    wire[key] = list.length > 0 ? list : [""];
  }
  return { [EXTENSION_ROOT]: wire };
}

function withGaps(ext: ExtensionDef): ExtensionDef {
  const fromServer = ext.designGaps ?? [];
  const initParameters = normalizeInitParameters(ext.initParameters);
  const methods = normalizeMethods(ext.methods);
  return {
    ...ext,
    supportedInterfaces: normalizeSupportedInterfaces(
      ext.supportedInterfaces as string[] | string | undefined | null,
    ),
    resourceLocations: normalizeExtensionStringList(ext.resourceLocations),
    suppliedResources: normalizeExtensionStringList(ext.suppliedResources),
    requiredApplications: normalizeExtensionStringList(ext.requiredApplications),
    ...(initParameters ? { initParameters } : {}),
    methods,
    runtimeParameters: runtimeParamsToRows(ext.runtimeParameters),
    designGaps: fromServer.length > 0 ? fromServer : [...EXTENSION_DESIGN_GAPS],
  };
}

/** GET /services/extensions/catalog */
export async function listExtensions(): Promise<ExtensionDef[]> {
  const payload = await get<unknown>(PATHS.EXTENSIONS);
  return asArray<ExtensionDef>(payload).map(withGaps);
}

/** GET /services/extensions/catalog/item?key= */
export async function getExtensionDetail(idOrName: string): Promise<ExtensionDef> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.EXTENSIONS}/item?key=${key}`);
  return withGaps(unwrapExtension(payload));
}

/** POST /services/extensions — Admin. Registers a user extension under user/. */
export async function createExtension(body: ExtensionWriteBody): Promise<ExtensionDef> {
  const payload = await post<unknown>(PATHS.EXTENSIONS_ROOT, wrapExtensionForWire(body));
  return withGaps(unwrapExtension(payload));
}

/** PUT /services/extensions/catalog/item?key= — Admin. Identity is not renamed. */
export async function saveExtension(
  idOrName: string,
  body: ExtensionWriteBody,
): Promise<ExtensionDef> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.EXTENSIONS}/item?key=${key}`,
    wrapExtensionForWire(body),
  );
  return withGaps(unwrapExtension(payload));
}

/** DELETE /services/extensions/catalog/item?key= — Admin. 204 on success. */
export async function deleteExtension(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await del(`${PATHS.EXTENSIONS}/item?key=${key}`);
}
