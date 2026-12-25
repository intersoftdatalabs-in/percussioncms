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

import { extractRestErrorMessage, get, isApiError, post, put } from "./client";
import { PATHS } from "./paths";

/** Wire DTO for one configuration catalog entry (#9029 Slice 1). Secret values are masked. */
export type ConfigurationCatalogEntry = {
  key?: string;
  displayName?: string;
  description?: string;
  category?: string;
  sourceFile?: string;
  dataType?: string;
  defaultValue?: string;
  currentValue?: string;
  secret?: boolean;
  secretConfigured?: boolean;
  restartRequired?: boolean;
  visibility?: string;
  modifiedFromDefault?: boolean;
  /** True when edited this server run and a restart is needed to take effect (#9062). */
  pendingRestart?: boolean;
};

/** The only value a secret entry may ever carry across the wire. */
export const CONFIG_CATALOG_MASKED_VALUE = "********";

/** Envelope schema version emitted by {@code GET /configcatalog/export} (#9068). */
export const CONFIG_CATALOG_EXPORT_SCHEMA_VERSION = "1";

/** Suggested download filename for the redacted catalog export (#9068). */
export const CONFIG_CATALOG_EXPORT_FILENAME = "configuration-catalog-export.json";

/** Redacted export envelope ({@code {schemaVersion, exportedAt, entries}}, #9068). */
export type ConfigurationCatalogExport = {
  schemaVersion?: string;
  exportedAt?: string;
  entries: ConfigurationCatalogEntry[];
};

/** Thrown when the caller lacks Admin/Designer read access (HTTP 403). */
export class ConfigurationCatalogForbiddenError extends Error {
  readonly status = 403;
  constructor(
    message = "Admin or Developer (Designer) role is required to view the configuration catalog",
  ) {
    super(message);
    this.name = "ConfigurationCatalogForbiddenError";
  }
}

/** Thrown when a key is not in the Server/JVM catalog (HTTP 404). */
export class ConfigurationCatalogNotFoundError extends Error {
  readonly status = 404;
  constructor(message = "Configuration key not found") {
    super(message);
    this.name = "ConfigurationCatalogNotFoundError";
  }
}

export type ConfigurationCatalogFilters = {
  query?: string;
  category?: string;
  sourceFile?: string;
};

/** Thrown when a typed write value fails server validation (HTTP 400; nothing was written). */
export class ConfigurationCatalogValidationError extends Error {
  readonly status = 400;
  constructor(message = "Invalid configuration value") {
    super(message);
    this.name = "ConfigurationCatalogValidationError";
  }
}

function rethrowMapped(err: unknown): never {
  if (isApiError(err) && err.status === 400) {
    throw new ConfigurationCatalogValidationError(
      extractRestErrorMessage(err.body) ?? "Invalid configuration value",
    );
  }
  if (isApiError(err) && err.status === 403) {
    throw new ConfigurationCatalogForbiddenError(
      extractRestErrorMessage(err.body) ??
        "Admin or Developer (Designer) role is required to view the configuration catalog",
    );
  }
  if (isApiError(err) && err.status === 404) {
    throw new ConfigurationCatalogNotFoundError(
      extractRestErrorMessage(err.body) ?? "Configuration key not found",
    );
  }
  throw err;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value != null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function textField(value: unknown): string | undefined {
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}

function boolField(value: unknown): boolean | undefined {
  return typeof value === "boolean" ? value : undefined;
}

/**
 * Defense-in-depth client masking: a secret entry must never render a raw value, even if a
 * server bug or stale proxy returned one. Any present secret value becomes the mask.
 */
function maskIfSecret(value: string | undefined, secret: boolean | undefined): string | undefined {
  if (!secret || value == null || value === "") {
    return value;
  }
  return CONFIG_CATALOG_MASKED_VALUE;
}

/** Coerce one wire payload to a catalog entry (never throws on junk). */
export function asConfigurationCatalogEntry(
  value: unknown,
): ConfigurationCatalogEntry | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogEntry) ?? asRecord(rec.configurationCatalogEntry);
  const body = inner ?? rec;
  const secret = boolField(body.secret);
  return {
    key: textField(body.key),
    displayName: textField(body.displayName),
    description: textField(body.description),
    category: textField(body.category),
    sourceFile: textField(body.sourceFile),
    dataType: textField(body.dataType),
    defaultValue: maskIfSecret(textField(body.defaultValue), secret),
    currentValue: maskIfSecret(textField(body.currentValue), secret),
    secret,
    secretConfigured: boolField(body.secretConfigured),
    restartRequired: boolField(body.restartRequired),
    visibility: textField(body.visibility),
    modifiedFromDefault: boolField(body.modifiedFromDefault),
    pendingRestart: boolField(body.pendingRestart),
  };
}

/** Coerce a list payload (bare array or CXF/Jackson wrapped roots) to catalog entries. */
export function asConfigurationCatalogList(value: unknown): ConfigurationCatalogEntry[] {
  if (Array.isArray(value)) {
    return value
      .map(asConfigurationCatalogEntry)
      .filter((e): e is ConfigurationCatalogEntry => e != null);
  }
  const rec = asRecord(value);
  if (!rec) {
    return [];
  }
  for (const key of [
    "ArrayList",
    "ConfigurationCatalogEntry",
    "configurationCatalogEntry",
    "entries",
    "items",
  ]) {
    const wrapped = rec[key];
    if (Array.isArray(wrapped)) {
      return asConfigurationCatalogList(wrapped);
    }
  }
  const single = asConfigurationCatalogEntry(value);
  // A lone entry must actually look like one (have a key); junk objects yield [].
  return single?.key ? [single] : [];
}

/**
 * Search the Server/JVM configuration catalog (read-only, #9029 Slice 1).
 * {@code GET /services/configcatalog?q=&category=&sourceFile=}
 */
function filterSuffix(filters: ConfigurationCatalogFilters): string {
  const params = new URLSearchParams();
  const query = filters.query?.trim();
  if (query) {
    params.set("q", query);
  }
  const category = filters.category?.trim();
  if (category) {
    params.set("category", category);
  }
  const sourceFile = filters.sourceFile?.trim();
  if (sourceFile) {
    params.set("sourceFile", sourceFile);
  }
  return params.toString();
}

export async function listConfigurationCatalog(
  filters: ConfigurationCatalogFilters = {},
): Promise<ConfigurationCatalogEntry[]> {
  const suffix = filterSuffix(filters);
  const url = suffix ? `${PATHS.CONFIG_CATALOG}?${suffix}` : PATHS.CONFIG_CATALOG;
  try {
    const payload = await get<unknown>(url);
    return asConfigurationCatalogList(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Coerce a wire payload to the redacted export envelope (never throws on junk). Tolerates the
 * CXF/Jackson root wrap ({@code ConfigurationCatalogExport}) and re-masks secret entries
 * defense-in-depth via {@link asConfigurationCatalogList}, exactly like the list endpoint.
 */
export function asConfigurationCatalogExport(
  value: unknown,
): ConfigurationCatalogExport {
  const rec = asRecord(value);
  if (!rec) {
    return { entries: [] };
  }
  const inner =
    asRecord(rec.ConfigurationCatalogExport) ?? asRecord(rec.configurationCatalogExport);
  const body = inner ?? rec;
  return {
    schemaVersion: textField(body.schemaVersion),
    exportedAt: textField(body.exportedAt),
    entries: asConfigurationCatalogList(body.entries),
  };
}

/** Serialize the export envelope as pretty JSON (stable field order as constructed). */
export function buildConfigurationCatalogExportJson(
  payload: ConfigurationCatalogExport,
): string {
  return `${JSON.stringify(
    {
      schemaVersion: payload.schemaVersion ?? CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
      exportedAt: payload.exportedAt ?? "",
      entries: payload.entries ?? [],
    },
    null,
    2,
  )}\n`;
}

/**
 * Trigger a browser download of {@code json} through an object URL. Revocation is deferred so
 * Firefox can start the download (peer pattern: Explorer CSV export). Throws when the browser
 * download APIs are unavailable so callers can surface a clean error instead of a silent no-op.
 */
export function downloadConfigurationCatalogExportJson(
  json: string,
  filename: string = CONFIG_CATALOG_EXPORT_FILENAME,
): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Blob !== "function"
  ) {
    throw new Error("Configuration catalog download is unavailable");
  }
  const blob = new Blob([json], { type: "application/json;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = objectUrl;
    anchor.download = filename;
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    if (objectUrl && typeof URL.revokeObjectURL === "function") {
      const toRevoke = objectUrl;
      globalThis.setTimeout(() => {
        URL.revokeObjectURL(toRevoke);
      }, 1000);
    }
  }
}

export type ConfigurationCatalogExportDownload = {
  filename: string;
  json: string;
  payload: ConfigurationCatalogExport;
};

/**
 * Fetch the redacted export for the given server filters and trigger a JSON download (#9068):
 * {@code GET /services/configcatalog/export?q=&category=&sourceFile=}. Honors the current
 * {@code q}/{@code category}/{@code sourceFile} filters; RBAC/visibility/masking are enforced
 * server-side (403 → {@link ConfigurationCatalogForbiddenError}). Returns the serialized JSON and
 * coerced payload so callers/tests can assert the download without a browser event.
 */
export async function exportRedactedConfigurationCatalog(
  filters: ConfigurationCatalogFilters = {},
): Promise<ConfigurationCatalogExportDownload> {
  const suffix = filterSuffix(filters);
  const url = suffix ? `${PATHS.CONFIG_CATALOG}/export?${suffix}` : `${PATHS.CONFIG_CATALOG}/export`;
  let payload: ConfigurationCatalogExport;
  try {
    const wire = await get<unknown>(url);
    payload = asConfigurationCatalogExport(wire);
  } catch (err) {
    rethrowMapped(err);
  }
  const json = buildConfigurationCatalogExportJson(payload);
  downloadConfigurationCatalogExportJson(json);
  return { filename: CONFIG_CATALOG_EXPORT_FILENAME, json, payload };
}

/** Inspect one catalog entry by exact key (e.g. {@code bindPort}, {@code auth.mail.password}). */
export async function getConfigurationCatalogEntry(
  key: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  try {
    const payload = await get<unknown>(
      `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}`,
    );
    const entry = asConfigurationCatalogEntry(payload);
    if (!entry?.key) {
      throw new ConfigurationCatalogNotFoundError();
    }
    return entry;
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Typed write (#9062): {@code PUT /services/configcatalog/{key}} with {@code {value}}.
 * Admin required server-side (403 → {@link ConfigurationCatalogForbiddenError}); invalid typed
 * values are 400 and nothing was written ({@link ConfigurationCatalogValidationError}). For secret
 * entries the caller passes blank to keep the stored secret — the mask is never a real value.
 */
export async function updateConfigurationCatalogEntry(
  key: string,
  value: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the
    // @XmlRootElement name around the payload (peer pattern: ServerConfig PUT).
    const payload = await put<unknown>(`${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}`, {
      ConfigurationValueUpdate: { value },
    });
    const entry = asConfigurationCatalogEntry(payload);
    if (!entry?.key) {
      throw new ConfigurationCatalogNotFoundError();
    }
    return entry;
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Roll back the latest backup for a key's source file (#9062):
 * {@code POST /services/configcatalog/{key}/rollback}. Admin required; 404 when no backup exists.
 */
export async function rollbackConfigurationCatalogEntry(
  key: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  try {
    const payload = await post<unknown>(
      `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/rollback`,
    );
    const entry = asConfigurationCatalogEntry(payload);
    if (!entry?.key) {
      throw new ConfigurationCatalogNotFoundError();
    }
    return entry;
  } catch (err) {
    rethrowMapped(err);
  }
}
