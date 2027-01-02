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

import { extractRestErrorMessage, get, getBinary, isApiError, post, put } from "./client";
import { PATHS } from "./paths";

/** Wire DTO for one configuration catalog entry (#9029 Slice 1). Secret values are masked. */
export type ConfigurationCatalogEntry = {
  key?: string;
  displayName?: string;
  description?: string;
  category?: string;
  sourceFile?: string;
  dataType?: string;
  /**
   * Accepted values when the key is constrained to a closed vocabulary (#9397): enum keys and
   * vocabulary-restricted booleans. Absent for free-form keys and generic booleans.
   */
  allowedValues?: string[];
  /**
   * True when server validation accepts an empty (unset) value for this key (#9397); absent or
   * false when empty is rejected. Mirrors the authoritative server validation rules.
   */
  allowEmpty?: boolean;
  /** Inclusive lower bound for bounded integer/long keys (#9397); absent when unbounded. */
  minValue?: number;
  /** Inclusive upper bound for bounded integer/long keys (#9397); absent when unbounded. */
  maxValue?: number;
  defaultValue?: string;
  currentValue?: string;
  secret?: boolean;
  secretConfigured?: boolean;
  restartRequired?: boolean;
  visibility?: string;
  modifiedFromDefault?: boolean;
  /** True when edited and a restart is still needed to take effect (#9062, durable #9189). */
  pendingRestart?: boolean;
  /**
   * Actor who made the pending restart-required edit (#9189); set only while
   * {@code pendingRestart} is true. A user name only — never a secret/config value.
   */
  changedBy?: string;
  /** ISO-8601 instant the pending restart-required edit was made (#9189). */
  changedAt?: string;
  /** ISO-8601 instant a restart has been required since (#9189; mirrors {@code changedAt}). */
  restartRequiredSince?: string;
  /**
   * ISO-8601 instant of the most recent catalog change to this key (#9797), from durable audit
   * history — set even when {@code pendingRestart} is false (for secrets, the last rotation).
   * Absent when no audit record exists for the key.
   */
  lastModifiedAt?: string;
  /** Actor who made the most recent catalog change to this key (#9797); absent with no audit record. */
  lastModifiedBy?: string;
  /**
   * True for discovered read-only domain entries (#9122: log4j2.xml appender paths,
   * perc-datasources): inspectable/exportable, but writes and rollbacks are rejected (405).
   * CMS log4j2 logger levels are the promoted exception (#9836): {@code readOnly=false} with
   * the level vocabulary in {@code allowedValues}.
   */
  readOnly?: boolean;
  /**
   * Opaque optimistic-concurrency token for the live value (#9794): echo it as
   * {@code expectedCurrentValue} on a single-key PUT; a stale token is HTTP 409 with nothing
   * written. Keyed server-side, so it never exposes a secret. Absent on legacy payloads.
   */
  concurrencyToken?: string;
  /**
   * True when this `server.properties` entry's live in-memory value (what the running server is
   * using) differs from the value currently written on disk (#9838) — a hand-edit or another
   * cluster node's write that this JVM has not loaded. Absent for config.xml / read-only
   * discovery surfaces and when the file cannot be read (never a false positive).
   */
  inMemoryDrift?: boolean;
  /**
   * The value currently stored in `server.properties` on disk (#9838), masked exactly like
   * `currentValue` (secrets are always `********`, never raw). Absent when the key is not on
   * disk, the file is unreadable, or the entry is not a server.properties entry.
   */
  onDiskValue?: string;
};

/** The only value a secret entry may ever carry across the wire. */
export const CONFIG_CATALOG_MASKED_VALUE = "********";

/** Envelope schema version emitted by {@code GET /configcatalog/export} (#9068). */
export const CONFIG_CATALOG_EXPORT_SCHEMA_VERSION = "1";

/** Suggested download filename for the redacted catalog export (#9068). */
export const CONFIG_CATALOG_EXPORT_FILENAME = "configuration-catalog-export.json";

/** Download format for {@code GET /services/configcatalog/export} (#9558). */
export type ConfigurationCatalogExportFormat = "json" | "csv" | "properties";

/** Suggested download filename for the CSV catalog export (#9558). */
export const CONFIG_CATALOG_EXPORT_FILENAME_CSV = "configuration-catalog-export.csv";

/** Suggested download filename for the {@code .properties} catalog export (#9558). */
export const CONFIG_CATALOG_EXPORT_FILENAME_PROPERTIES =
  "configuration-catalog-export.properties";

/** Redacted export envelope ({@code {schemaVersion, exportedAt, entries}}, #9068). */
export type ConfigurationCatalogExport = {
  schemaVersion?: string;
  exportedAt?: string;
  entries: ConfigurationCatalogEntry[];
};

/** Import row status values emitted by {@code POST /configcatalog/import} (#9120). */
export const CONFIG_CATALOG_IMPORT_STATUS_CHANGED = "CHANGED";
export const CONFIG_CATALOG_IMPORT_STATUS_UNCHANGED = "UNCHANGED";
export const CONFIG_CATALOG_IMPORT_STATUS_INVALID = "INVALID";
export const CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET = "SKIPPED_SECRET";
export const CONFIG_CATALOG_IMPORT_STATUS_UNKNOWN_KEY = "UNKNOWN_KEY";

/** One per-key diff/validation row from {@code POST /configcatalog/import} (#9120). */
export type ConfigurationCatalogImportRow = {
  key?: string;
  sourceFile?: string;
  currentValue?: string;
  proposedValue?: string;
  status?: string;
  restartRequired?: boolean;
  validationError?: string;
  /**
   * Selective-import membership (#9703): true when the row's key was in the request's
   * {@code selectedKeys}; absent in legacy all-or-nothing results.
   */
  selected?: boolean;
  /**
   * Opaque optimistic-concurrency token for the key's live value at preview time (#9905). Echo
   * the previewed tokens in the apply request's {@code expectedTokens} map so a concurrent change
   * since the preview is rejected with HTTP 409 instead of silently overwritten. Safe to expose
   * (keyed server-side, never a raw secret). Absent for unknown keys and legacy payloads.
   */
  concurrencyToken?: string;
};

/** Bulk reset row statuses emitted by {@code POST /configcatalog/reset-bulk} (#9655). */
export const CONFIG_CATALOG_BULK_RESET_STATUS_CHANGED = "CHANGED";
export const CONFIG_CATALOG_BULK_RESET_STATUS_UNCHANGED = "UNCHANGED";
export const CONFIG_CATALOG_BULK_RESET_STATUS_UNKNOWN_KEY = "UNKNOWN_KEY";
export const CONFIG_CATALOG_BULK_RESET_STATUS_READ_ONLY = "READ_ONLY";
export const CONFIG_CATALOG_BULK_RESET_STATUS_INVALID = "INVALID";

/** One per-key current-to-default diff/outcome row from {@code POST /configcatalog/reset-bulk} (#9655). */
export type ConfigurationCatalogBulkResetRow = {
  key?: string;
  sourceFile?: string;
  currentValue?: string;
  defaultValue?: string;
  status?: string;
  restartRequired?: boolean;
  validationError?: string;
  /**
   * Opaque optimistic-concurrency token for the key's live value at preview time (#9905). Echo
   * the previewed tokens in the apply request's {@code expectedTokens} map so a concurrent change
   * since the preview is rejected with HTTP 409 instead of silently overwritten. Safe to expose
   * (keyed server-side, never a raw secret). Absent for unknown keys and legacy payloads.
   */
  concurrencyToken?: string;
};

/** Preview/apply result of {@code POST /configcatalog/reset-bulk} (#9655). */
export type ConfigurationCatalogBulkResetResult = {
  dryRun: boolean;
  applied: boolean;
  requestedCount: number;
  changedCount: number;
  unchangedCount: number;
  invalidCount: number;
  appliedCount: number;
  restartRequiredKeys: string[];
  backupFileNames: string[];
  rows: ConfigurationCatalogBulkResetRow[];
};

/** Diff/apply result of {@code POST /configcatalog/import} (#9120). */
export type ConfigurationCatalogImportResult = {
  dryRun: boolean;
  schemaVersion?: string;
  applied: boolean;
  changedCount: number;
  unchangedCount: number;
  invalidCount: number;
  skippedCount: number;
  /** Rows excluded by a selective {@code selectedKeys} filter (#9703); 0/absent in legacy mode. */
  excludedCount?: number;
  /** Rows named by a selective {@code selectedKeys} filter (#9703); all rows in legacy mode. */
  selectedCount?: number;
  appliedCount: number;
  restartRequiredKeys: string[];
  backupFileNames: string[];
  rows: ConfigurationCatalogImportRow[];
};

/**
 * One timestamped backup snapshot in a key's history (#9121). The diff is relative to a rollback
 * to this snapshot: {@code currentValue} is the live value before the rollback and {@code
 * backupValue} is the value stored in the backup. Secret values are always masked (client-side
 * defense-in-depth re-masking in the coercion below).
 */
export type ConfigurationCatalogHistoryEntry = {
  key?: string;
  sourceFile?: string;
  /** Managed backup file name accepted by the targeted rollback (#9121). */
  backupId?: string;
  /** ISO-8601 instant the backup was taken. */
  timestamp?: string;
  currentValue?: string;
  backupValue?: string;
  changed?: boolean;
  secret?: boolean;
  restartRequired?: boolean;
};

/**
 * One affected-key row of a file-wide rollback preview (#9702): a catalog key sharing the
 * requested key's source file whose live value differs from the rollback snapshot. Secret rows
 * are always masked server-side (client-side defense-in-depth re-masking in the coercion below).
 */
export type ConfigurationCatalogRollbackDiffRow = {
  key?: string;
  sourceFile?: string;
  currentValue?: string;
  backupValue?: string;
  secret?: boolean;
  restartRequired?: boolean;
};

/**
 * File-wide rollback preview (#9702) from {@code GET /services/configcatalog/{key}/history/diff}:
 * every catalog key in the source file a restore would change, plus the resolved {@code backupId}
 * a confirming rollback accepts. {@code siblingChangedCount} counts rows other than the
 * requested key.
 */
export type ConfigurationCatalogRollbackDiff = {
  key?: string;
  sourceFile?: string;
  backupId?: string;
  timestamp?: string;
  changedCount: number;
  siblingChangedCount: number;
  rows: ConfigurationCatalogRollbackDiffRow[];
};

/**
 * One changed-key row of a backup-versus-backup comparison (#9796): a catalog key sharing the
 * requested key's source file whose value differs between the {@code from} and {@code to}
 * snapshots. Secret rows are always masked server-side (client-side defense-in-depth
 * re-masking in the coercion below).
 */
export type ConfigurationCatalogBackupCompareRow = {
  key?: string;
  sourceFile?: string;
  fromValue?: string;
  toValue?: string;
  secret?: boolean;
  restartRequired?: boolean;
};

/**
 * Backup-versus-backup comparison (#9796) from
 * {@code GET /services/configcatalog/{key}/history/compare?fromBackupId=&toBackupId=}: every
 * catalog key in the source file whose value differs between the two snapshots — neither side
 * is the live value.
 */
export type ConfigurationCatalogBackupCompare = {
  key?: string;
  sourceFile?: string;
  fromBackupId?: string;
  toBackupId?: string;
  fromTimestamp?: string;
  toTimestamp?: string;
  changedCount: number;
  rows: ConfigurationCatalogBackupCompareRow[];
};

/**
 * Redacted export of one backup snapshot (#9796) from
 * {@code GET /services/configcatalog/{key}/history/{backupId}/export}: every writable key of
 * the snapshot's source file valued as stored in that snapshot, secret-masked. The envelope
 * reuses the catalog-export shape and adds the snapshot identity.
 */
export type ConfigurationCatalogBackupExport = {
  schemaVersion?: string;
  exportedAt?: string;
  key?: string;
  sourceFile?: string;
  backupId?: string;
  timestamp?: string;
  entries: ConfigurationCatalogEntry[];
};

/** Result of a redacted backup-snapshot export download (#9796). */
export type ConfigurationCatalogBackupExportDownload = {
  filename: string;
  format: ConfigurationCatalogExportFormat;
  /** Serialized JSON body; only for {@code format=json} (empty otherwise). */
  json: string;
  /** Decoded export body exactly as downloaded (JSON text for {@code format=json}). */
  text: string;
  /** Coerced envelope payload; only populated for {@code format=json} ({@code {entries:[]}} otherwise). */
  payload: ConfigurationCatalogBackupExport;
  /** Number of entries in the export body, for the inline success message. */
  entryCount: number;
  contentType?: string;
  contentDisposition?: string;
};

/** Action values carried by configuration change audit records (#9190). */
export const CONFIG_CATALOG_AUDIT_ACTION_UPDATE = "UPDATE";
export const CONFIG_CATALOG_AUDIT_ACTION_IMPORT = "IMPORT";
export const CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK = "ROLLBACK";
export const CONFIG_CATALOG_AUDIT_ACTION_RESET = "RESET";
/** Action recorded when a pending-restart record is cleared (#9704; metadata only). */
export const CONFIG_CATALOG_AUDIT_ACTION_CLEAR = "CLEAR";
/** Action recorded when a stored secret is explicitly cleared (#9797; masked ******** → <unset>). */
export const CONFIG_CATALOG_AUDIT_ACTION_CLEAR_SECRET = "CLEAR_SECRET";

/**
 * One durable pending-restart record with cluster ownership metadata (#9704), returned by
 * {@code GET /services/configcatalog/pending-restart}. Metadata only — key, owning {@code
 * nodeId}, {@code changedBy} actor, and ISO-8601 {@code changedAt} — never a configuration or
 * secret value.
 */
export type ConfigurationCatalogPendingRestartEntry = {
  key?: string;
  /** Node id that recorded the pending-restart edit; absent/blank when unknown. */
  nodeId?: string;
  changedBy?: string;
  changedAt?: string;
};

/** Request body for {@code POST /services/configcatalog/pending-restart/clear} (#9704). */
export type ConfigurationCatalogPendingRestartClearRequest = {
  keys?: string[];
  nodeId?: string;
};

/** Result of {@code POST /services/configcatalog/pending-restart/clear} (#9704). */
export type ConfigurationCatalogPendingRestartClearResult = {
  clearedKeys: string[];
  clearedEntries: ConfigurationCatalogPendingRestartEntry[];
  clearedCount: number;
  remainingCount: number;
};

/**
 * One durable configuration change audit record (#9190), returned by
 * {@code GET /services/configcatalog/audit}. {@code oldValueMasked} / {@code newValueMasked}
 * are ALWAYS secret-masked server-side — a secret key's audit values are the mask
 * {@code ********} (or {@code <unset>}), never raw.
 */
export type ConfigurationCatalogAuditEntry = {
  key?: string;
  action?: string;
  actor?: string;
  timestamp?: string;
  sourceFile?: string;
  oldValueMasked?: string;
  newValueMasked?: string;
  restartRequired?: boolean;
  backupFileName?: string;
};

/** Paged audit history result from {@code GET /services/configcatalog/audit} (#9190). */
export type ConfigurationCatalogAuditPage = {
  entries: ConfigurationCatalogAuditEntry[];
  total: number;
  offset: number;
  limit: number;
};

/** Filters/pagination accepted by the audit history endpoint (#9190, action #9269). */
export type ConfigurationCatalogAuditFilters = {
  key?: string;
  actor?: string;
  sourceFile?: string;
  /**
   * Action filter: {@code UPDATE}, {@code IMPORT}, {@code ROLLBACK}, {@code RESET}, or {@code
   * CLEAR} (#9269/#9481/#9704).
   */
  action?: string;
  since?: string;
  until?: string;
  offset?: number;
  limit?: number;
};

/**
 * Retention health snapshot from {@code GET /services/configcatalog/audit/stats} (#9839):
 * retained count, effective limits, oldest/newest retained timestamps, rotated-archive count,
 * and the lifetime pruned count. Counts and timestamps only — never record values.
 */
export type ConfigurationCatalogAuditStats = {
  retainedCount: number;
  maxEntries: number;
  maxAgeDays: number;
  rotatedMaxEntries: number;
  rotatedCount: number;
  prunedCount: number;
  pruningOccurred: boolean;
  oldestTimestamp?: string;
  newestTimestamp?: string;
};

/** Export-shaped import payload: entries carry the proposed value in {@code currentValue}. */
export type ConfigurationCatalogImportPayload = {
  schemaVersion?: string;
  exportedAt?: string;
  entries: Array<Pick<ConfigurationCatalogEntry, "key" | "currentValue">>;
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
  /**
   * Server-side browse filters (#9482): true keeps only entries modified from the shipped
   * default; undefined/false adds no restriction.
   */
  modifiedOnly?: boolean;
  /**
   * Tri-state pending-restart filter (#9482): true = only pending restart, false = only entries
   * not pending restart, undefined = all.
   */
  pendingRestart?: boolean;
  /**
   * Tri-state read-only filter (#9482): true = only read-only discovery entries, false = only
   * writable entries, undefined = all.
   */
  readOnly?: boolean;
  /** Primary visibility filter ({@code ADMIN} or {@code DEVELOPER}); blank/undefined = all. */
  visibility?: string;
  /**
   * Server-side browse filter (#9838): true keeps only server.properties entries whose live
   * in-memory value differs from the value on disk; undefined/false adds no restriction.
   */
  driftedOnly?: boolean;
  /**
   * Facet filters (#9908): tri-state secret filter — true = only secret entries, false = only
   * non-secret entries, undefined = all.
   */
  secret?: boolean;
  /**
   * Facet filter (#9908): tri-state restart-required filter — true = only entries requiring a
   * restart, false = only entries that do not, undefined = all.
   */
  restartRequired?: boolean;
  /** Facet filter (#9908): exact data type (case-insensitive); blank/undefined = all. */
  type?: string;
};

/** Server-driven browse facets returned by {@code GET /configcatalog/facets} (#9482). */
export type ConfigurationCatalogFacets = {
  categories: string[];
  sourceFiles: string[];
  total: number;
  modifiedCount: number;
  pendingRestartCount: number;
  readOnlyCount: number;
  writableCount: number;
  /**
   * Visible server.properties entries whose live in-memory value differs from the value on disk
   * (#9838); shown next to the Drifted only toggle.
   */
  inMemoryDriftCount: number;
  /** Visible secret entries (#9908); shown next to the Secret only toggle. */
  secretCount: number;
  /** Visible restart-required entries (#9908); shown next to the Restart required only toggle. */
  restartRequiredCount: number;
  /** Distinct data types in the visible catalog, sorted (#9908); options for the type filter. */
  types: string[];
  /**
   * True when the calling role may edit catalog values (Admin); false for read-only Designer
   * callers (#9653). Absent on legacy payloads — callers treat absent as editable.
   */
  canEdit?: boolean;
};

/** Thrown when a typed write value fails server validation (HTTP 400; nothing was written). */
export class ConfigurationCatalogValidationError extends Error {
  readonly status = 400;
  constructor(message = "Invalid configuration value") {
    super(message);
    this.name = "ConfigurationCatalogValidationError";
  }
}

/**
 * Thrown when a single-key PUT carries a stale optimistic-concurrency expectation (#9794;
 * HTTP 409 — the value changed since it was read, and nothing was written or audit-logged).
 * The message carries the masked current server state from the server; callers offer reload
 * (discard the draft, fetch the latest entry) or an explicit overwrite retry with a fresh
 * token while keeping the draft.
 */
export class ConfigurationCatalogConflictError extends Error {
  readonly status = 409;
  constructor(message = "Configuration value changed since it was read") {
    super(message);
    this.name = "ConfigurationCatalogConflictError";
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
  if (isApiError(err) && err.status === 409) {
    throw new ConfigurationCatalogConflictError(
      extractRestErrorMessage(err.body) ?? "Configuration value changed since it was read",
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

/** Closed-vocabulary values (#9397); ignores non-string junk and drops empty lists. */
function allowedValuesField(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) {
    return undefined;
  }
  const values = value.filter((item): item is string => typeof item === "string");
  return values.length > 0 ? values : undefined;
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
    allowedValues: allowedValuesField(body.allowedValues),
    allowEmpty: boolField(body.allowEmpty),
    minValue: numberField(body.minValue),
    maxValue: numberField(body.maxValue),
    defaultValue: maskIfSecret(textField(body.defaultValue), secret),
    currentValue: maskIfSecret(textField(body.currentValue), secret),
    secret,
    secretConfigured: boolField(body.secretConfigured),
    restartRequired: boolField(body.restartRequired),
    visibility: textField(body.visibility),
    modifiedFromDefault: boolField(body.modifiedFromDefault),
    pendingRestart: boolField(body.pendingRestart),
    changedBy: textField(body.changedBy),
    changedAt: textField(body.changedAt),
    restartRequiredSince: textField(body.restartRequiredSince),
    lastModifiedAt: textField(body.lastModifiedAt),
    lastModifiedBy: textField(body.lastModifiedBy),
    readOnly: boolField(body.readOnly),
    concurrencyToken: textField(body.concurrencyToken),
    inMemoryDrift: boolField(body.inMemoryDrift),
    // Defense-in-depth client masking (#9838): the on-disk value is masked exactly like
    // currentValue, so a secret entry can never render a raw value even from a buggy server.
    onDiskValue: maskIfSecret(textField(body.onDiskValue), secret),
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
  // Server-side browse filters (#9482). modifiedOnly is a "only" flag so only `true` is sent;
  // pendingRestart/readOnly are tri-state and sent whenever explicitly set.
  if (filters.modifiedOnly === true) {
    params.set("modifiedOnly", "true");
  }
  if (filters.pendingRestart !== undefined) {
    params.set("pendingRestart", String(filters.pendingRestart));
  }
  if (filters.readOnly !== undefined) {
    params.set("readOnly", String(filters.readOnly));
  }
  const visibility = filters.visibility?.trim();
  if (visibility) {
    params.set("visibility", visibility);
  }
  // Live-vs-on-disk drift filter (#9838): an "only" flag, so only `true` is sent.
  if (filters.driftedOnly === true) {
    params.set("driftedOnly", "true");
  }
  // Facet filters (#9908): secret/restartRequired are tri-state booleans (sent whenever
  // explicitly set, each value is at most 5 chars so the query string stays short); type is a
  // short data-type token sent verbatim when non-blank.
  if (filters.secret !== undefined) {
    params.set("secret", String(filters.secret));
  }
  if (filters.restartRequired !== undefined) {
    params.set("restartRequired", String(filters.restartRequired));
  }
  const type = filters.type?.trim();
  if (type) {
    params.set("type", type);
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

function countField(value: unknown): number {
  const parsed = numberField(value);
  return parsed !== undefined && parsed >= 0 ? Math.floor(parsed) : 0;
}

/**
 * Coerce a facets wire payload (#9482, never throws on junk). Tolerates the CXF/Jackson root wrap
 * ({@code ConfigurationCatalogFacets}) and single-string list unwrapping; unknown/junk fields
 * degrade to empty lists and zero counts.
 */
export function asConfigurationCatalogFacets(value: unknown): ConfigurationCatalogFacets {
  const rec = asRecord(value);
  if (!rec) {
    return {
      categories: [],
      sourceFiles: [],
      total: 0,
      modifiedCount: 0,
      pendingRestartCount: 0,
      readOnlyCount: 0,
      writableCount: 0,
      inMemoryDriftCount: 0,
      secretCount: 0,
      restartRequiredCount: 0,
      types: [],
    };
  }
  const inner =
    asRecord(rec.ConfigurationCatalogFacets) ?? asRecord(rec.configurationCatalogFacets);
  const body = inner ?? rec;
  const categories = stringList(body.categories).filter((c) => c.trim() !== "");
  const sourceFiles = stringList(body.sourceFiles).filter((s) => s.trim() !== "");
  return {
    categories,
    sourceFiles,
    total: countField(body.total),
    modifiedCount: countField(body.modifiedCount),
    pendingRestartCount: countField(body.pendingRestartCount),
    readOnlyCount: countField(body.readOnlyCount),
    writableCount: countField(body.writableCount),
    inMemoryDriftCount: countField(body.inMemoryDriftCount),
    secretCount: countField(body.secretCount),
    restartRequiredCount: countField(body.restartRequiredCount),
    // Distinct visible data types (#9908); junk/non-string entries degrade away.
    types: stringList(body.types).filter((t) => t.trim() !== ""),
    canEdit: boolField(body.canEdit),
  };
}

/**
 * Fetch the server-driven browse facets (#9482): distinct visible categories/source files and
 * summary counts for the configuration catalog's filter controls and pill counts.
 * {@code GET /services/configcatalog/facets}. RBAC is enforced server-side (403 →
 * {@link ConfigurationCatalogForbiddenError}).
 */
export async function getConfigurationCatalogFacets(): Promise<ConfigurationCatalogFacets> {
  try {
    const payload = await get<unknown>(`${PATHS.CONFIG_CATALOG}/facets`);
    return asConfigurationCatalogFacets(payload);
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
  downloadConfigurationCatalogExportText(json, "json", filename);
}

/**
 * Trigger a browser download of a catalog export text body (#9558) through an object URL (same
 * deferred-revocation pattern as {@link downloadConfigurationCatalogExportJson}). Throws when
 * the download APIs are unavailable so callers surface a clean error instead of a silent no-op.
 */
export function downloadConfigurationCatalogExportText(
  text: string,
  format: ConfigurationCatalogExportFormat,
  filename: string,
): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Blob !== "function"
  ) {
    throw new Error("Configuration catalog download is unavailable");
  }
  const type =
    format === "csv"
      ? "text/csv;charset=utf-8"
      : format === "properties"
        ? "text/plain;charset=utf-8"
        : "application/json;charset=utf-8";
  const blob = new Blob([text], { type });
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

/** Suggested catalog export filename for a format, before any server header is consulted. */
export function configurationCatalogExportFilename(
  format: ConfigurationCatalogExportFormat,
): string {
  return format === "csv"
    ? CONFIG_CATALOG_EXPORT_FILENAME_CSV
    : format === "properties"
      ? CONFIG_CATALOG_EXPORT_FILENAME_PROPERTIES
      : CONFIG_CATALOG_EXPORT_FILENAME;
}

/** Filename from a {@code Content-Disposition} header, falling back to the format default. */
export function parseConfigurationCatalogExportFilename(
  header: string | null | undefined,
  format: ConfigurationCatalogExportFormat,
): string {
  const fallback = configurationCatalogExportFilename(format);
  const raw = header == null ? "" : String(header);
  if (!raw.trim()) {
    return fallback;
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(raw);
  if (quoted?.[1]?.trim()) {
    return quoted[1].trim();
  }
  const unquoted = /filename\s*=\s*([^;]+)/i.exec(raw);
  const candidate = unquoted?.[1]?.trim().replace(/^"+|"+$/g, "");
  return candidate ? candidate : fallback;
}

/**
 * Count entries in a decoded catalog export body (#9558; never throws on junk). JSON accepts
 * both the envelope shape ({@code {entries:[...]}}) and a bare array; CSV counts data rows with
 * the quote-aware {@link countCsvRecords} scan (a quoted value may contain a newline); properties
 * counts non-blank, non-comment lines.
 */
export function countConfigurationCatalogExportEntries(
  text: string,
  format: ConfigurationCatalogExportFormat,
): number {
  if (format === "csv") {
    return Math.max(0, countCsvRecords(text) - 1);
  }
  if (format === "properties") {
    return text
      .split(/\r\n|\r|\n/)
      .filter((line) => {
        const trimmed = line.trim();
        return trimmed !== "" && !trimmed.startsWith("#") && !trimmed.startsWith("!");
      }).length;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (Array.isArray(parsed)) {
      return parsed.length;
    }
    return asConfigurationCatalogExport(parsed).entries.length;
  } catch {
    return 0;
  }
}

export type ConfigurationCatalogExportDownload = {
  filename: string;
  /** Chosen export format (#9558); absent on legacy mocked results. */
  format?: ConfigurationCatalogExportFormat;
  /** Serialized JSON body; only for {@code format=json} (empty otherwise). Kept for #9068 callers. */
  json: string;
  /** Decoded export body exactly as downloaded (JSON text for {@code format=json}). */
  text?: string;
  /** Coerced envelope payload; only populated for {@code format=json} ({@code {entries:[]}} otherwise). */
  payload: ConfigurationCatalogExport;
  /** Number of entries in the export body, for the inline success message. */
  entryCount?: number;
  contentType?: string;
  contentDisposition?: string;
};

/**
 * Fetch the redacted export for the given server filters and trigger a download (#9068, #9558):
 * {@code GET /services/configcatalog/export?q=&category=&sourceFile=&modifiedOnly=&
 * pendingRestart=&readOnly=&visibility=&format=json|csv|properties}. Honors every browse filter
 * (via {@link ConfigurationCatalogFilters}); RBAC/visibility/masking are enforced server-side
 * (403 → {@link ConfigurationCatalogForbiddenError}, 400 → {@link
 * ConfigurationCatalogValidationError}). The JSON path keeps the #9068 behavior (coerced envelope
 * re-serialized pretty, secrets re-masked client-side); CSV/properties download the server body
 * verbatim (already formula-neutralized / properties-escaped and secret-masked server-side).
 * Returns the serialized body and, for JSON, the coerced payload so callers/tests can assert the
 * download without a browser event.
 */
export async function exportRedactedConfigurationCatalog(
  filters: ConfigurationCatalogFilters = {},
  format: ConfigurationCatalogExportFormat = "json",
): Promise<ConfigurationCatalogExportDownload> {
  const suffix = filterSuffix(filters);
  const params = new URLSearchParams(suffix);
  params.set("format", format);
  const url = `${PATHS.CONFIG_CATALOG}/export?${params.toString()}`;
  if (format === "json") {
    let payload: ConfigurationCatalogExport;
    try {
      const wire = await get<unknown>(url);
      payload = asConfigurationCatalogExport(wire);
    } catch (err) {
      rethrowMapped(err);
    }
    const json = buildConfigurationCatalogExportJson(payload);
    downloadConfigurationCatalogExportJson(json);
    return {
      filename: CONFIG_CATALOG_EXPORT_FILENAME,
      format,
      json,
      text: json,
      payload,
      entryCount: payload.entries.length,
    };
  }
  let result: Awaited<ReturnType<typeof getBinary>>;
  try {
    result = await getBinary(url);
  } catch (err) {
    rethrowMapped(err);
  }
  const text = new TextDecoder().decode(result.bytes);
  const filename = parseConfigurationCatalogExportFilename(result.contentDisposition, format);
  downloadConfigurationCatalogExportText(text, format, filename);
  return {
    filename,
    format,
    json: "",
    text,
    payload: { entries: [] },
    entryCount: countConfigurationCatalogExportEntries(text, format),
    contentType: result.contentType,
    contentDisposition: result.contentDisposition,
  };
}

/** Coerce one wire row of the bulk reset result (never throws on junk). */
function asConfigurationCatalogBulkResetRow(
  value: unknown,
): ConfigurationCatalogBulkResetRow | undefined {
  const body = asRecord(value);
  if (!body) {
    return undefined;
  }
  return {
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    currentValue: textField(body.currentValue),
    defaultValue: textField(body.defaultValue),
    status: textField(body.status),
    restartRequired: boolField(body.restartRequired),
    validationError: textField(body.validationError),
    concurrencyToken: textField(body.concurrencyToken),
  };
}

/**
 * Coerce a wire payload to the bulk reset result (never throws on junk). Tolerates the
 * CXF/Jackson root wrap ({@code ConfigurationCatalogBulkResetResult}) and derives omitted counts
 * from the rows so older/stub payloads still render a coherent preview.
 */
export function asConfigurationCatalogBulkResetResult(
  value: unknown,
): ConfigurationCatalogBulkResetResult {
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogBulkResetResult) ??
        asRecord(rec.configurationCatalogBulkResetResult))) ??
    rec;
  const rawRowsValue = inner?.rows;
  const rawRows = Array.isArray(rawRowsValue)
    ? rawRowsValue
    : rawRowsValue != null && typeof rawRowsValue === "object"
      ? [rawRowsValue]
      : [];
  const rows = rawRows
    .map(asConfigurationCatalogBulkResetRow)
    .filter((r): r is ConfigurationCatalogBulkResetRow => r != null);
  const countStatus = (status: string) =>
    rows.filter((r) => r.status === status).length;
  const dryRun = inner ? boolField(inner.dryRun) ?? false : false;
  const changedCount =
    (inner && numberField(inner.changedCount)) ??
    countStatus(CONFIG_CATALOG_BULK_RESET_STATUS_CHANGED);
  const unchangedCount =
    (inner && numberField(inner.unchangedCount)) ??
    countStatus(CONFIG_CATALOG_BULK_RESET_STATUS_UNCHANGED);
  const invalidCount =
    (inner && numberField(inner.invalidCount)) ??
    rows.length - changedCount - unchangedCount;
  return {
    dryRun,
    applied: (inner && boolField(inner.applied)) ?? false,
    requestedCount: (inner && numberField(inner.requestedCount)) ?? rows.length,
    changedCount,
    unchangedCount,
    invalidCount,
    appliedCount: (inner && numberField(inner.appliedCount)) ?? 0,
    restartRequiredKeys: inner ? stringList(inner.restartRequiredKeys) : [],
    backupFileNames: inner ? stringList(inner.backupFileNames) : [],
    rows,
  };
}

/**
 * Bulk reset-to-default with dry-run preview and explicit apply (#9655):
 * {@code POST /services/configcatalog/reset-bulk} with the explicit key list and a
 * {@code dryRun} flag. Admin required server-side (403 → {@link
 * ConfigurationCatalogForbiddenError}). With {@code dryRun=true} the server returns one
 * current-to-default diff row per key and never modifies files; with {@code dryRun=false} it
 * rejects any blocked batch with 400 (→ {@link ConfigurationCatalogValidationError}) and writes
 * nothing, otherwise backs up each touched source file, writes the resets atomically, audits each
 * key with action {@code RESET}, and marks restart-required keys pending restart.
 */
export async function bulkResetConfigurationCatalog(
  keys: string[],
  dryRun: boolean,
  expectedTokens?: Record<string, string>,
): Promise<ConfigurationCatalogBulkResetResult> {
  const normalizedKeys = (keys ?? []).map((key) => (key ?? "").trim());
  if (normalizedKeys.length === 0 || normalizedKeys.some((key) => key === "")) {
    throw new ConfigurationCatalogValidationError(
      "At least one configuration key is required",
    );
  }
  const hasTokens = expectedTokens != null && Object.keys(expectedTokens).length > 0;
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the @XmlRootElement name.
    const wire = await post<unknown>(`${PATHS.CONFIG_CATALOG}/reset-bulk`, {
      ConfigurationCatalogBulkResetRequest: {
        keys: normalizedKeys,
        dryRun,
        ...(hasTokens ? { expectedTokens } : {}),
      },
    });
    return asConfigurationCatalogBulkResetResult(wire);
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Coerce one wire row of the import result (never throws on junk). */
function asConfigurationCatalogImportRow(
  value: unknown,
): ConfigurationCatalogImportRow | undefined {
  const body = asRecord(value);
  if (!body) {
    return undefined;
  }
  return {
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    currentValue: textField(body.currentValue),
    proposedValue: textField(body.proposedValue),
    status: textField(body.status),
    restartRequired: boolField(body.restartRequired),
    validationError: textField(body.validationError),
    selected: boolField(body.selected),
    concurrencyToken: textField(body.concurrencyToken),
  };
}

function numberField(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return undefined;
}

function stringList(value: unknown): string[] {
  // CXF/Jackson can unwrap a single-element list to a scalar string; tolerate both shapes.
  if (typeof value === "string") {
    const trimmed = value.trim();
    return trimmed ? [trimmed] : [];
  }
  return Array.isArray(value)
    ? value.filter((v): v is string => typeof v === "string")
    : [];
}

/**
 * Coerce a wire payload to the import result (never throws on junk). Tolerates the CXF/Jackson
 * root wrap ({@code ConfigurationCatalogImportResult}); summary counts fall back to derived row
 * counts when omitted.
 */
export function asConfigurationCatalogImportResult(
  value: unknown,
): ConfigurationCatalogImportResult {
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogImportResult) ??
        asRecord(rec.configurationCatalogImportResult))) ??
    rec;
  const rawRowsValue = inner?.rows;
  const rawRows = Array.isArray(rawRowsValue)
    ? rawRowsValue
    : rawRowsValue != null && typeof rawRowsValue === "object"
      ? [rawRowsValue]
      : [];
  const rows = rawRows
    .map(asConfigurationCatalogImportRow)
    .filter((r): r is ConfigurationCatalogImportRow => r != null);
  const countStatus = (status: string) =>
    rows.filter((r) => r.status === status).length;
  const dryRun = inner ? boolField(inner.dryRun) ?? false : false;
  const changedCount =
    (inner && numberField(inner.changedCount)) ??
    countStatus(CONFIG_CATALOG_IMPORT_STATUS_CHANGED);
  const invalidCount =
    (inner && numberField(inner.invalidCount)) ??
    countStatus(CONFIG_CATALOG_IMPORT_STATUS_INVALID) +
      countStatus(CONFIG_CATALOG_IMPORT_STATUS_UNKNOWN_KEY);
  return {
    dryRun,
    schemaVersion: inner ? textField(inner.schemaVersion) : undefined,
    applied: (inner && boolField(inner.applied)) ?? false,
    changedCount,
    unchangedCount:
      (inner && numberField(inner.unchangedCount)) ??
      countStatus(CONFIG_CATALOG_IMPORT_STATUS_UNCHANGED),
    invalidCount,
    skippedCount:
      (inner && numberField(inner.skippedCount)) ??
      countStatus(CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET),
    // Selective counts (#9703): server-reported when present; derived from row selected flags
    // otherwise (legacy payloads without flags derive 0 excluded / all rows selected).
    excludedCount:
      (inner && numberField(inner.excludedCount)) ??
      rows.filter((r) => r.selected === false).length,
    selectedCount:
      (inner && numberField(inner.selectedCount)) ??
      (rows.some((r) => r.selected !== undefined)
        ? rows.filter((r) => r.selected === true).length
        : rows.length),
    appliedCount: (inner && numberField(inner.appliedCount)) ?? 0,
    restartRequiredKeys: inner ? stringList(inner.restartRequiredKeys) : [],
    backupFileNames: inner ? stringList(inner.backupFileNames) : [],
    rows,
  };
}

/**
 * Parse pasted/uploaded export JSON into the import payload (#9120). Accepts the redacted export
 * envelope shape (bare or CXF root-wrapped); rejects malformed JSON, non-object payloads, payloads
 * without an {@code entries} array, and entries missing a key with a validation error. Entries are
 * coerced through {@link asConfigurationCatalogEntry} so a secret raw value is re-masked
 * defense-in-depth before it can be proposed back to the server.
 */
export function parseConfigurationCatalogImportJson(
  text: string,
): ConfigurationCatalogImportPayload {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ConfigurationCatalogValidationError("Import payload is not valid JSON");
  }
  const rec = asRecord(parsed);
  if (!rec) {
    throw new ConfigurationCatalogValidationError("Import payload must be a JSON object");
  }
  const inner =
    asRecord(rec.ConfigurationCatalogExport) ??
    asRecord(rec.configurationCatalogExport) ??
    rec;
  if (!Array.isArray(inner.entries)) {
    throw new ConfigurationCatalogValidationError(
      "Import payload must include an entries array",
    );
  }
  const entries: Array<Pick<ConfigurationCatalogEntry, "key" | "currentValue">> = [];
  for (const raw of inner.entries) {
    const entry = asConfigurationCatalogEntry(raw);
    if (!entry?.key) {
      throw new ConfigurationCatalogValidationError(
        "Import payload contains an entry without a key",
      );
    }
    entries.push({ key: entry.key, currentValue: entry.currentValue });
  }
  return {
    schemaVersion: textField(inner.schemaVersion),
    exportedAt: textField(inner.exportedAt),
    entries,
  };
}

/** Maximum accepted {@code .properties} import payload length (chars); mirrors the server guard (#9561). */
export const CONFIG_CATALOG_PROPERTIES_MAX_LENGTH = 1_048_576;

/** Maximum accepted CSV import payload length (chars); mirrors the server guard (#9907). */
export const CONFIG_CATALOG_CSV_MAX_LENGTH = 1_048_576;

/** Import payload formats the Import panel accepts (#9120 JSON, #9561 .properties, #9907 CSV). */
export type ConfigurationCatalogImportFormat = "json" | "properties" | "csv";

/**
 * Detect the format of pasted/uploaded import text (#9561, #9907 CSV). JSON when the first
 * non-whitespace character is {@code {} or {@code [}; otherwise {@code csv} when the first
 * non-blank line is a CSV header row carrying both {@code key} and {@code currentValue} columns
 * (the signature of a redacted {@code format=csv} export, matched case-insensitively and
 * quote-aware so only the header shape — never a data value — decides); otherwise {@code
 * properties} when any non-comment, non-blank line carries a separator after a non-blank key —
 * unescaped {@code =} or {@code :} (optionally whitespace-surrounded) or a whitespace separator
 * with a value (the shapes a redacted {@code .properties} export and hand-written properties
 * files emit). Anything else (a bare key with no value) falls back to {@code json} so the JSON
 * parser produces its established local error for junk text.
 */
export function detectConfigurationCatalogImportFormat(
  text: string,
): ConfigurationCatalogImportFormat {
  const trimmed = (text ?? "").replace(/^\uFEFF/, "").trimStart();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    return "json";
  }
  if (looksLikeConfigurationCatalogCsvHeader(trimmed)) {
    return "csv";
  }
  for (const rawLine of trimmed.split(/\r\n|\r|\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#") || line.startsWith("!")) {
      continue;
    }
    if (lineHasPropertiesSeparator(line)) {
      return "properties";
    }
  }
  return "json";
}

/**
 * Whether the first non-blank line of {@code text} is a CSV header row carrying both the {@code
 * key} and {@code currentValue} column names (#9907). Cells are split quote-aware (a quoted
 * header name may itself contain a comma in theory) and compared trimmed/lowercased; the check
 * runs on the header line only, so a properties value containing the words "key,currentValue"
 * later in the file can never misclassify the payload.
 */
function looksLikeConfigurationCatalogCsvHeader(text: string): boolean {
  for (const rawLine of text.split(/\r\n|\r|\n/)) {
    if (!rawLine.trim()) {
      continue;
    }
    const cells = splitConfigurationCatalogCsvLine(rawLine).map((cell) =>
      cell.trim().toLowerCase(),
    );
    return cells.includes("key") && cells.includes("currentvalue");
  }
  return false;
}

/**
 * Split one physical CSV line into fields, honoring RFC 4180 quoted fields ({@code ""} is an
 * escaped quote). Detection only — the authoritative record parser is server-side; an
 * unterminated quote simply yields the fields gathered so far, which cannot match the header
 * signature unless the required names were already complete.
 */
function splitConfigurationCatalogCsvLine(line: string): string[] {
  const cells: string[] = [];
  let current = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (inQuotes) {
      if (ch === '"') {
        if (line.charAt(i + 1) === '"') {
          current += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        current += ch;
      }
      continue;
    }
    if (ch === '"' && current.trim() === "") {
      // Opening quote of a quoted field (leading spaces before it are not field content).
      inQuotes = true;
      current = "";
      continue;
    }
    if (ch === ",") {
      cells.push(current);
      current = "";
      continue;
    }
    current += ch;
  }
  cells.push(current);
  return cells;
}

/**
 * Whether one non-comment line carries a separator — an unescaped {@code =} or {@code :}
 * (possibly surrounded by whitespace, e.g. {@code bindPort = 8080}) or a whitespace separator
 * followed by a value (e.g. {@code responseCloseDelay 25}) — the entry shapes of a {@code
 * .properties} payload that the server parser accepts (#9561).
 */
function lineHasPropertiesSeparator(line: string): boolean {
  let escaped = false;
  let sawWhitespace = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line.charAt(i);
    if (escaped) {
      escaped = false;
      if (sawWhitespace) {
        return true;
      }
      continue;
    }
    if (ch === "\\") {
      escaped = true;
      continue;
    }
    if (ch === "=" || ch === ":") {
      return true;
    }
    if (ch === " " || ch === "\t") {
      sawWhitespace = true;
      continue;
    }
    if (sawWhitespace) {
      return true;
    }
  }
  return false;
}

/**
 * Import a raw {@code .properties} configuration snapshot (#9561):
 * {@code POST /services/configcatalog/import-properties} with a root-wrapped JSON body
 * ({@code {ConfigurationCatalogPropertiesImportRequest: {propertiesText, dryRun, selectedKeys?,
 * expectedTokens?}}}). The server parses the text (rejecting NUL/control injection, duplicate
 * keys, malformed escapes, and oversized payloads with 400 before any write) and runs the
 * identical diff/apply pipeline as the JSON import — masked secret sentinels are skipped
 * server-side and unknown/read-only keys surface as typed rows. Blank, NUL-bearing, and oversized
 * texts are rejected locally with the same messages the server produces, before any request is
 * sent. {@code selectedKeys} (#9703) restricts a {@code dryRun=false} apply to exactly those
 * payload keys.
 *
 * <p>Optimistic concurrency (#9905): {@code expectedTokens} rides in the JSON BODY, never the URL
 * query string. In the URL, ~60 keys need roughly 8.2&nbsp;KB of {@code key:token} text and trip
 * Jetty's 8192-byte header limit (HTTP 431 before the request reaches the resource), and a key
 * containing {@code :} (a dynamic logger key) cannot survive the {@code key:token} split. The
 * legacy raw {@code text/plain} endpoint ({@code POST /import?dryRun=}) still exists server-side
 * for unconditional applies but no longer accepts expectations.
 */
export async function importConfigurationCatalogProperties(
  text: string,
  dryRun: boolean,
  selectedKeys?: string[],
  expectedTokens?: Record<string, string>,
): Promise<ConfigurationCatalogImportResult> {
  if (!text || !text.trim()) {
    throw new ConfigurationCatalogValidationError("Properties import payload is required");
  }
  if (text.length > CONFIG_CATALOG_PROPERTIES_MAX_LENGTH) {
    throw new ConfigurationCatalogValidationError(
      "Properties import payload exceeds the maximum size of " +
        CONFIG_CATALOG_PROPERTIES_MAX_LENGTH +
        " characters",
    );
  }
  if (text.includes("\0")) {
    throw new ConfigurationCatalogValidationError("Properties import payload must not contain NUL");
  }
  const tokenEntries = Object.entries(expectedTokens ?? {}).filter(
    (entry): entry is [string, string] => entry[1] != null && entry[1] !== "",
  );
  const hasTokens = tokenEntries.length > 0;
  // Body JSON field (#9905 follow-up): tokens (and dryRun/selectedKeys) travel in the POST body
  // so a bulk apply never builds a multi-KB request URL; absent selectedKeys keeps the legacy
  // all-or-nothing apply, absent/empty tokens keep the legacy unconditional apply.
  const request = {
    propertiesText: text,
    dryRun,
    ...(selectedKeys !== undefined ? { selectedKeys } : {}),
    ...(hasTokens ? { expectedTokens: Object.fromEntries(tokenEntries) } : {}),
  };
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the @XmlRootElement name.
    const wire = await post<unknown>(`${PATHS.CONFIG_CATALOG}/import-properties`, {
      ConfigurationCatalogPropertiesImportRequest: request,
    });
    return asConfigurationCatalogImportResult(wire);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Import a raw RFC 4180 CSV configuration snapshot (#9907):
 * {@code POST /services/configcatalog/import-csv} with a root-wrapped JSON body
 * ({@code {ConfigurationCatalogCsvImportRequest: {csvText, dryRun, selectedKeys?,
 * expectedTokens?}}}). The server parses the table (header row carrying {@code key}/
 * {@code currentValue}, rejecting NUL/control injection, duplicate keys, malformed quoting,
 * wrong field counts, and oversized payloads with 400 before any write) and runs the identical
 * diff/apply pipeline as the JSON import — masked secret sentinels are skipped server-side and
 * unknown/read-only keys surface as typed rows; spreadsheet formula-neutralization markers
 * emitted by a {@code format=csv} export are reversed server-side so exported values
 * round-trip. Blank, NUL-bearing, and oversized texts are rejected locally with the same
 * messages the server produces, before any request is sent. {@code selectedKeys} (#9703)
 * restricts a {@code dryRun=false} apply to exactly those payload keys; an explicit empty list
 * rides in the JSON body as {@code []}, which the server decodes as an explicit selection of
 * nothing (the raw query-string form needed a blank-token sentinel for the same distinction,
 * #9941 — the resource still decodes it for legacy raw clients).
 *
 * <p>Optimistic concurrency (#9905 follow-up, mirroring {@code /import-properties}):
 * {@code expectedTokens} rides in the JSON BODY, never the URL query string. In the URL, ~60
 * keys need roughly 8.2&nbsp;KB of {@code key:token} text and trip Jetty's 8192-byte header
 * limit (HTTP 431 before the request reaches the resource), and a key containing {@code :}
 * (a dynamic logger key) cannot survive the {@code key:token} split. The legacy raw
 * {@code text/csv} endpoint ({@code POST /import?dryRun=}) still exists server-side for
 * unconditional applies but no longer accepts expectations.
 */
export async function importConfigurationCatalogCsv(
  text: string,
  dryRun: boolean,
  selectedKeys?: string[],
  expectedTokens?: Record<string, string>,
): Promise<ConfigurationCatalogImportResult> {
  if (!text || !text.trim()) {
    throw new ConfigurationCatalogValidationError("CSV import payload is required");
  }
  if (text.length > CONFIG_CATALOG_CSV_MAX_LENGTH) {
    throw new ConfigurationCatalogValidationError(
      "CSV import payload exceeds the maximum size of " +
        CONFIG_CATALOG_CSV_MAX_LENGTH +
        " characters",
    );
  }
  if (text.includes("\0")) {
    throw new ConfigurationCatalogValidationError("CSV import payload must not contain NUL");
  }
  const tokenEntries = Object.entries(expectedTokens ?? {}).filter(
    (entry): entry is [string, string] => entry[1] != null && entry[1] !== "",
  );
  const hasTokens = tokenEntries.length > 0;
  // Body JSON field (#9905 follow-up): tokens (and dryRun/selectedKeys) travel in the POST body
  // so a bulk apply never builds a multi-KB request URL; absent selectedKeys keeps the legacy
  // all-or-nothing apply, absent/empty tokens keep the legacy unconditional apply.
  const request = {
    csvText: text,
    dryRun,
    ...(selectedKeys !== undefined ? { selectedKeys } : {}),
    ...(hasTokens ? { expectedTokens: Object.fromEntries(tokenEntries) } : {}),
  };
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the @XmlRootElement name.
    const wire = await post<unknown>(`${PATHS.CONFIG_CATALOG}/import-csv`, {
      ConfigurationCatalogCsvImportRequest: request,
    });
    return asConfigurationCatalogImportResult(wire);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Import a redacted configuration snapshot (#9120):
 * {@code POST /services/configcatalog/import} with the export-shaped entries and a {@code dryRun}
 * flag. Admin required server-side (403 → {@link ConfigurationCatalogForbiddenError}). With
 * {@code dryRun=true} the server returns typed per-key diff/validation rows and never modifies
 * files; with {@code dryRun=false} it applies valid changes atomically (invalid payloads are 400 →
 * {@link ConfigurationCatalogValidationError}). Masked secret sentinels are skipped server-side.
 * {@code selectedKeys} (#9703), when provided, restricts a {@code dryRun=false} apply to exactly
 * those keys: unselected invalid/unknown rows no longer block it, and the server validates
 * cross-key rules against the combined post-import state. Absent keeps the legacy
 * all-or-nothing apply.
 */
export async function importConfigurationCatalog(
  payload: ConfigurationCatalogImportPayload,
  dryRun: boolean,
  selectedKeys?: string[],
  expectedTokens?: Record<string, string>,
): Promise<ConfigurationCatalogImportResult> {
  const hasTokens = expectedTokens != null && Object.keys(expectedTokens).length > 0;
  const request = {
    schemaVersion: payload.schemaVersion ?? CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
    ...(payload.exportedAt ? { exportedAt: payload.exportedAt } : {}),
    dryRun,
    ...(selectedKeys !== undefined ? { selectedKeys } : {}),
    ...(hasTokens ? { expectedTokens } : {}),
    entries: (payload.entries ?? []).map((e) => ({
      key: e.key,
      currentValue: e.currentValue ?? null,
    })),
  };
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the @XmlRootElement name.
    const wire = await post<unknown>(`${PATHS.CONFIG_CATALOG}/import`, {
      ConfigurationCatalogImportRequest: request,
    });
    return asConfigurationCatalogImportResult(wire);
  } catch (err) {
    rethrowMapped(err);
  }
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
 *
 * <p>Optimistic concurrency (#9794): when {@code expectedCurrentValue} is supplied (the entry's
 * opaque {@code concurrencyToken} from the read being edited), it rides along as {@code
 * expectedCurrentValue} and a stale expectation surfaces as {@link
 * ConfigurationCatalogConflictError} (409, nothing written). Omitted/undefined keeps the legacy
 * unconditional update — the field is not sent at all.
 */
export async function updateConfigurationCatalogEntry(
  key: string,
  value: string,
  expectedCurrentValue?: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the
    // @XmlRootElement name around the payload (peer pattern: ServerConfig PUT).
    const payload = await put<unknown>(`${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}`, {
      ConfigurationValueUpdate: {
        value,
        ...(expectedCurrentValue !== undefined ? { expectedCurrentValue } : {}),
      },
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

/** Coerce one wire audit record (never throws on junk; tolerates CXF root wrapping). */
export function asConfigurationCatalogAuditEntry(
  value: unknown,
): ConfigurationCatalogAuditEntry | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogAuditEntry) ??
    asRecord(rec.configurationCatalogAuditEntry);
  const body = inner ?? rec;
  const entry: ConfigurationCatalogAuditEntry = {
    key: textField(body.key),
    action: textField(body.action),
    actor: textField(body.actor),
    timestamp: textField(body.timestamp),
    sourceFile: textField(body.sourceFile),
    oldValueMasked: textField(body.oldValueMasked),
    newValueMasked: textField(body.newValueMasked),
    restartRequired: boolField(body.restartRequired),
    backupFileName: textField(body.backupFileName),
  };
  // A lone unrelated object must not become a phantom audit row.
  return entry.key || entry.action || entry.timestamp ? entry : undefined;
}

/**
 * Coerce an audit history wire payload to a page (never throws on junk). Tolerates the CXF/Jackson
 * root wrap ({@code ConfigurationCatalogAuditPage}), a bare entries array, and missing pagination
 * metadata.
 */
export function asConfigurationCatalogAuditPage(
  value: unknown,
): ConfigurationCatalogAuditPage {
  if (Array.isArray(value)) {
    const entries = value
      .map(asConfigurationCatalogAuditEntry)
      .filter((e): e is ConfigurationCatalogAuditEntry => e != null);
    return { entries, total: entries.length, offset: 0, limit: entries.length };
  }
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogAuditPage) ??
        asRecord(rec.configurationCatalogAuditPage))) ??
    rec;
  let rawEntries: unknown[] = [];
  if (inner) {
    const entriesValue = inner.entries ?? inner.items ?? inner.audit;
    if (Array.isArray(entriesValue)) {
      rawEntries = entriesValue;
    } else if (entriesValue != null && typeof entriesValue === "object") {
      rawEntries = [entriesValue];
    }
  }
  const entries = rawEntries
    .map(asConfigurationCatalogAuditEntry)
    .filter((e): e is ConfigurationCatalogAuditEntry => e != null);
  const page = inner && !Array.isArray(inner) ? inner : undefined;
  const total = (page && numberField(page.total)) ?? entries.length;
  const offset = (page && numberField(page.offset)) ?? 0;
  const limit = (page && numberField(page.limit)) ?? entries.length;
  return { entries, total, offset, limit };
}

/**
 * Durable configuration change audit history (#9190):
 * {@code GET /services/configcatalog/audit?key=&actor=&sourceFile=&action=&since=&until=&offset=&limit=}.
 * Admin required server-side (403 → {@link ConfigurationCatalogForbiddenError}); malformed
 * since/until instants and unknown action values are 400 (→
 * {@link ConfigurationCatalogValidationError}). Entries are newest first with masked old/new
 * values; the page carries total/offset/limit for pagination.
 */
export async function listConfigurationCatalogAudit(
  filters: ConfigurationCatalogAuditFilters = {},
): Promise<ConfigurationCatalogAuditPage> {
  const params = new URLSearchParams();
  const key = filters.key?.trim();
  if (key) {
    params.set("key", key);
  }
  const actor = filters.actor?.trim();
  if (actor) {
    params.set("actor", actor);
  }
  const sourceFile = filters.sourceFile?.trim();
  if (sourceFile) {
    params.set("sourceFile", sourceFile);
  }
  const action = filters.action?.trim();
  if (action) {
    params.set("action", action);
  }
  const since = filters.since?.trim();
  if (since) {
    params.set("since", since);
  }
  const until = filters.until?.trim();
  if (until) {
    params.set("until", until);
  }
  if (filters.offset != null && Number.isFinite(filters.offset)) {
    params.set("offset", String(Math.max(0, Math.trunc(filters.offset))));
  }
  if (filters.limit != null && Number.isFinite(filters.limit)) {
    params.set("limit", String(Math.max(1, Math.trunc(filters.limit))));
  }
  const suffix = params.toString();
  const url = `${PATHS.CONFIG_CATALOG}/audit${suffix ? `?${suffix}` : ""}`;
  try {
    const payload = await get<unknown>(url);
    return asConfigurationCatalogAuditPage(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Coerce an audit stats wire payload to the retention snapshot (never throws on junk; tolerates
 * the CXF root wrap {@code ConfigurationCatalogAuditStats}). Missing numbers degrade to 0/false
 * so the panel simply hides detail it cannot prove.
 */
export function asConfigurationCatalogAuditStats(
  value: unknown,
): ConfigurationCatalogAuditStats {
  const rec = asRecord(value);
  const body =
    (rec &&
      (asRecord(rec.ConfigurationCatalogAuditStats) ??
        asRecord(rec.configurationCatalogAuditStats))) ??
    rec ??
    {};
  return {
    retainedCount: numberField(body.retainedCount) ?? 0,
    maxEntries: numberField(body.maxEntries) ?? 0,
    maxAgeDays: numberField(body.maxAgeDays) ?? 0,
    rotatedMaxEntries: numberField(body.rotatedMaxEntries) ?? 0,
    rotatedCount: numberField(body.rotatedCount) ?? 0,
    prunedCount: numberField(body.prunedCount) ?? 0,
    pruningOccurred: boolField(body.pruningOccurred) ?? false,
    oldestTimestamp: textField(body.oldestTimestamp),
    newestTimestamp: textField(body.newestTimestamp),
  };
}

/**
 * Audit retention health snapshot (#9839):
 * {@code GET /services/configcatalog/audit/stats}. Admin required server-side
 * (403 → {@link ConfigurationCatalogForbiddenError}). Counts and timestamps only.
 */
export async function getConfigurationCatalogAuditStats(): Promise<ConfigurationCatalogAuditStats> {
  try {
    const payload = await get<unknown>(`${PATHS.CONFIG_CATALOG}/audit/stats`);
    return asConfigurationCatalogAuditStats(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Download format for {@code GET /services/configcatalog/audit/export} (#9269). */
export type ConfigurationCatalogAuditExportFormat = "csv" | "json";

/** Suggested download filename for the CSV audit-history export (#9269). */
export const CONFIG_CATALOG_AUDIT_EXPORT_FILENAME_CSV = "configuration-catalog-audit-export.csv";

/** Suggested download filename for the JSON audit-history export (#9269). */
export const CONFIG_CATALOG_AUDIT_EXPORT_FILENAME_JSON = "configuration-catalog-audit-export.json";

/** Result of an audit-history export download (#9269): decoded text plus its entry count. */
export type ConfigurationCatalogAuditExportDownload = {
  filename: string;
  format: ConfigurationCatalogAuditExportFormat;
  /** Decoded export body (CSV text or JSON array text) exactly as downloaded. */
  text: string;
  /** Number of audit records in the export body (JSON array length / CSV data rows). */
  entryCount: number;
  contentType: string;
  contentDisposition: string;
};

/** Count records in a decoded audit export body (never throws on junk). */
export function countConfigurationCatalogAuditExportEntries(
  text: string,
  format: ConfigurationCatalogAuditExportFormat,
): number {
  if (format === "json") {
    try {
      const parsed: unknown = JSON.parse(text);
      return Array.isArray(parsed) ? parsed.length : 0;
    } catch {
      return 0;
    }
  }
  // Quote-aware record counting (#9269 review): first record is the header row.
  return Math.max(0, countCsvRecords(text) - 1);
}

/** Running state for {@link countCsvRecords} while scanning a CSV body character by character. */
type CsvRecordScanState = {
  records: number;
  hasPartialRecord: boolean;
  inQuotes: boolean;
};

/** True when {@code i} starts an escaped quote pair ({@code ""}) inside a quoted CSV field. */
function isEscapedCsvQuoteAt(text: string, i: number): boolean {
  return text.charAt(i) === '"' && text.charAt(i + 1) === '"';
}

/** True when {@code i} is a record boundary: LF, or a CR that is not the first half of CRLF. */
function isCsvRecordTerminatorAt(text: string, i: number): boolean {
  const ch = text.charAt(i);
  return ch === "\n" || (ch === "\r" && text.charAt(i + 1) !== "\n");
}

/**
 * Consume one character inside a quoted field, returning the index of the last character consumed
 * (the closing index of an escaped {@code ""} pair, otherwise {@code i}).
 */
function scanQuotedCsvChar(text: string, i: number, state: CsvRecordScanState): number {
  if (isEscapedCsvQuoteAt(text, i)) {
    return i + 1;
  }
  if (text.charAt(i) === '"') {
    state.inQuotes = false;
  }
  return i;
}

/** Consume one character outside quoted fields, updating quote state and record boundaries. */
function scanUnquotedCsvChar(text: string, i: number, state: CsvRecordScanState): void {
  const ch = text.charAt(i);
  if (ch === '"') {
    state.inQuotes = true;
    state.hasPartialRecord = true;
    return;
  }
  if (isCsvRecordTerminatorAt(text, i)) {
    state.records += 1;
    state.hasPartialRecord = false;
    return;
  }
  if (ch !== "\r") {
    state.hasPartialRecord = true;
  }
}

/**
 * Count RFC 4180 records in a CSV body (#9269 review): an audited value can legitimately
 * contain a newline (e.g. a multiline config.xml value restored by rollback), which the server
 * emits as a quoted multiline field — physical lines would overcount. Tracks quoting
 * ({@code ""} is an escaped quote inside a quoted field) and counts separators outside quotes.
 */
function countCsvRecords(text: string): number {
  const state: CsvRecordScanState = { records: 0, hasPartialRecord: false, inQuotes: false };
  for (let i = 0; i < text.length; i += 1) {
    if (state.inQuotes) {
      i = scanQuotedCsvChar(text, i, state);
    } else {
      scanUnquotedCsvChar(text, i, state);
    }
  }
  return state.hasPartialRecord ? state.records + 1 : state.records;
}

/** Filename from a {@code Content-Disposition} header, falling back to the format default. */
export function parseConfigurationCatalogAuditExportFilename(
  header: string | null | undefined,
  format: ConfigurationCatalogAuditExportFormat,
): string {
  const fallback =
    format === "csv"
      ? CONFIG_CATALOG_AUDIT_EXPORT_FILENAME_CSV
      : CONFIG_CATALOG_AUDIT_EXPORT_FILENAME_JSON;
  const raw = header == null ? "" : String(header);
  if (!raw.trim()) {
    return fallback;
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(raw);
  if (quoted?.[1]?.trim()) {
    return quoted[1].trim();
  }
  const unquoted = /filename\s*=\s*([^;]+)/i.exec(raw);
  const candidate = unquoted?.[1]?.trim().replace(/^"+|"+$/g, "");
  return candidate ? candidate : fallback;
}

/**
 * Trigger a browser download of an audit export text body through an object URL (peer pattern:
 * {@link downloadConfigurationCatalogExportJson}). Throws when the download APIs are unavailable
 * so callers surface a clean error instead of a silent no-op.
 */
export function downloadConfigurationCatalogAuditExport(
  text: string,
  format: ConfigurationCatalogAuditExportFormat,
  filename: string,
): void {
  if (
    typeof document === "undefined" ||
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof Blob !== "function"
  ) {
    throw new Error("Configuration audit history download is unavailable");
  }
  const blob = new Blob([text], {
    type: format === "csv" ? "text/csv;charset=utf-8" : "application/json;charset=utf-8",
  });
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

/**
 * Fetch the redacted audit-history export for the given active filters and trigger a download
 * (#9269): {@code GET /services/configcatalog/audit/export?key=&actor=&sourceFile=&action=&
 * since=&until=&format=csv|json}. Paging is intentionally excluded — the server exports the full
 * filtered set. Admin required server-side (403 →
 * {@link ConfigurationCatalogForbiddenError}); unknown actions/formats and malformed instants are
 * 400 (→ {@link ConfigurationCatalogValidationError}). Old/new values are secret-masked
 * server-side; returned CSV is formula-injection neutralized by the server.
 */
export async function exportConfigurationCatalogAudit(
  filters: ConfigurationCatalogAuditFilters = {},
  format: ConfigurationCatalogAuditExportFormat = "json",
): Promise<ConfigurationCatalogAuditExportDownload> {
  const params = new URLSearchParams();
  const put = (name: string, value: string | undefined): void => {
    const trimmed = value?.trim();
    if (trimmed) {
      params.set(name, trimmed);
    }
  };
  put("key", filters.key);
  put("actor", filters.actor);
  put("sourceFile", filters.sourceFile);
  put("action", filters.action);
  put("since", filters.since);
  put("until", filters.until);
  params.set("format", format);
  let result: Awaited<ReturnType<typeof getBinary>>;
  try {
    result = await getBinary(`${PATHS.CONFIG_CATALOG}/audit/export?${params.toString()}`);
  } catch (err) {
    rethrowMapped(err);
  }
  const text = new TextDecoder().decode(result.bytes);
  const filename = parseConfigurationCatalogAuditExportFilename(
    result.contentDisposition,
    format,
  );
  downloadConfigurationCatalogAuditExport(text, format, filename);
  return {
    filename,
    format,
    text,
    entryCount: countConfigurationCatalogAuditExportEntries(text, format),
    contentType: result.contentType,
    contentDisposition: result.contentDisposition,
  };
}

/** Coerce one wire history snapshot (never throws on junk; secrets re-masked defense-in-depth). */
export function asConfigurationCatalogHistoryEntry(
  value: unknown,
): ConfigurationCatalogHistoryEntry | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogHistoryEntry) ??
    asRecord(rec.configurationCatalogHistoryEntry);
  const body = inner ?? rec;
  const secret = boolField(body.secret);
  return {
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    backupId: textField(body.backupId),
    timestamp: textField(body.timestamp),
    currentValue: maskIfSecret(textField(body.currentValue), secret),
    backupValue: maskIfSecret(textField(body.backupValue), secret),
    changed: boolField(body.changed),
    secret,
    restartRequired: boolField(body.restartRequired),
  };
}

/** Coerce a history payload (bare array or CXF/Jackson wrapped roots) to snapshots. */
export function asConfigurationCatalogHistoryList(
  value: unknown,
): ConfigurationCatalogHistoryEntry[] {
  if (Array.isArray(value)) {
    return value
      .map(asConfigurationCatalogHistoryEntry)
      .filter((e): e is ConfigurationCatalogHistoryEntry => e != null);
  }
  const rec = asRecord(value);
  if (!rec) {
    return [];
  }
  for (const key of [
    "ArrayList",
    "ConfigurationCatalogHistoryEntry",
    "configurationCatalogHistoryEntry",
    "entries",
    "items",
    "history",
  ]) {
    const wrapped = rec[key];
    if (Array.isArray(wrapped)) {
      return asConfigurationCatalogHistoryList(wrapped);
    }
  }
  const single = asConfigurationCatalogHistoryEntry(value);
  return single?.backupId || single?.key ? [single] : [];
}

/**
 * Timestamped backup history with masked key-level diffs (#9121):
 * {@code GET /services/configcatalog/{key}/history}. Admin required server-side (403 → {@link
 * ConfigurationCatalogForbiddenError}); unknown keys are 404. Entries are newest-first; each
 * carries the {@code backupId} a targeted rollback accepts.
 */
export async function listConfigurationCatalogHistory(
  key: string,
): Promise<ConfigurationCatalogHistoryEntry[]> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  try {
    const payload = await get<unknown>(
      `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/history`,
    );
    return asConfigurationCatalogHistoryList(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Coerce one wire rollback-diff row (never throws on junk; secrets re-masked defense-in-depth). */
export function asConfigurationCatalogRollbackDiffRow(
  value: unknown,
): ConfigurationCatalogRollbackDiffRow | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogRollbackDiffRow) ??
    asRecord(rec.configurationCatalogRollbackDiffRow);
  const body = inner ?? rec;
  const secret = boolField(body.secret);
  return {
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    currentValue: maskIfSecret(textField(body.currentValue), secret),
    backupValue: maskIfSecret(textField(body.backupValue), secret),
    secret,
    restartRequired: boolField(body.restartRequired),
  };
}

/**
 * Coerce a wire rollback-diff payload to the preview envelope (never throws on junk). Tolerates
 * the CXF/Jackson root wrap ({@code ConfigurationCatalogRollbackDiff}); counts derive from the
 * rows when the server omits them so older/stub payloads still render a coherent preview.
 */
export function asConfigurationCatalogRollbackDiff(
  value: unknown,
): ConfigurationCatalogRollbackDiff {
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogRollbackDiff) ??
        asRecord(rec.configurationCatalogRollbackDiff))) ??
    rec;
  const rawRows = Array.isArray(inner?.rows)
    ? inner.rows
    : inner?.rows != null && typeof inner.rows === "object"
      ? [inner.rows]
      : [];
  const rows = rawRows
    .map(asConfigurationCatalogRollbackDiffRow)
    .filter((r): r is ConfigurationCatalogRollbackDiffRow => r != null);
  const key = inner ? textField(inner.key) : undefined;
  const siblingChangedCount =
    (inner && numberField(inner.siblingChangedCount)) ??
    rows.filter((r) => r.key !== key).length;
  return {
    key,
    sourceFile: inner ? textField(inner.sourceFile) : undefined,
    backupId: inner ? textField(inner.backupId) : undefined,
    timestamp: inner ? textField(inner.timestamp) : undefined,
    changedCount: (inner && numberField(inner.changedCount)) ?? rows.length,
    siblingChangedCount,
    rows,
  };
}

/**
 * Preview the file-wide affected-keys diff of a rollback (#9702):
 * {@code GET /services/configcatalog/{key}/history/diff?backupId=<id>}. Admin required
 * server-side (403 → {@link ConfigurationCatalogForbiddenError}); unknown keys are 404
 * (→ {@link ConfigurationCatalogNotFoundError}), malformed backupIds 400, unknown backupIds 404,
 * and read-only domain keys 405. Computing the preview performs no write; the confirming
 * rollback itself is {@link rollbackConfigurationCatalogEntry}.
 */
export async function getConfigurationCatalogRollbackDiff(
  key: string,
  backupId?: string,
): Promise<ConfigurationCatalogRollbackDiff> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  const trimmedBackupId = backupId?.trim();
  const url =
    `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/history/diff` +
    (trimmedBackupId ? `?backupId=${encodeURIComponent(trimmedBackupId)}` : "");
  try {
    const payload = await get<unknown>(url);
    return asConfigurationCatalogRollbackDiff(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Coerce one wire backup-compare row (never throws on junk; secrets re-masked defense-in-depth). */
export function asConfigurationCatalogBackupCompareRow(
  value: unknown,
): ConfigurationCatalogBackupCompareRow | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogBackupCompareRow) ??
    asRecord(rec.configurationCatalogBackupCompareRow);
  const body = inner ?? rec;
  const secret = boolField(body.secret);
  return {
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    fromValue: maskIfSecret(textField(body.fromValue), secret),
    toValue: maskIfSecret(textField(body.toValue), secret),
    secret,
    restartRequired: boolField(body.restartRequired),
  };
}

/**
 * Coerce a wire backup-compare payload to the comparison envelope (never throws on junk).
 * Tolerates the CXF/Jackson root wrap ({@code ConfigurationCatalogBackupCompare}); counts
 * derive from the rows when the server omits them.
 */
export function asConfigurationCatalogBackupCompare(
  value: unknown,
): ConfigurationCatalogBackupCompare {
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogBackupCompare) ??
        asRecord(rec.configurationCatalogBackupCompare))) ??
    rec;
  const rawRows = Array.isArray(inner?.rows)
    ? inner.rows
    : inner?.rows != null && typeof inner.rows === "object"
      ? [inner.rows]
      : [];
  const rows = rawRows
    .map(asConfigurationCatalogBackupCompareRow)
    .filter((r): r is ConfigurationCatalogBackupCompareRow => r != null);
  return {
    key: inner ? textField(inner.key) : undefined,
    sourceFile: inner ? textField(inner.sourceFile) : undefined,
    fromBackupId: inner ? textField(inner.fromBackupId) : undefined,
    toBackupId: inner ? textField(inner.toBackupId) : undefined,
    fromTimestamp: inner ? textField(inner.fromTimestamp) : undefined,
    toTimestamp: inner ? textField(inner.toTimestamp) : undefined,
    changedCount: (inner && numberField(inner.changedCount)) ?? rows.length,
    rows,
  };
}

/**
 * Compare two backup snapshots of a key's source file (#9796):
 * {@code GET /services/configcatalog/{key}/history/compare?fromBackupId=<id>&toBackupId=<id>}.
 * Both ids are required — blank values are a local validation error (400 →
 * {@link ConfigurationCatalogValidationError}) before any request is sent. Admin required
 * server-side (403 → {@link ConfigurationCatalogForbiddenError}); unknown keys are 404
 * (→ {@link ConfigurationCatalogNotFoundError}), malformed backupIds 400, and unknown backupIds
 * 404. Computing the comparison performs no write.
 */
export async function getConfigurationCatalogBackupCompare(
  key: string,
  fromBackupId: string,
  toBackupId: string,
): Promise<ConfigurationCatalogBackupCompare> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  const fromId = (fromBackupId ?? "").trim();
  const toId = (toBackupId ?? "").trim();
  if (!fromId || !toId) {
    throw new ConfigurationCatalogValidationError("fromBackupId and toBackupId are required");
  }
  const params = new URLSearchParams();
  params.set("fromBackupId", fromId);
  params.set("toBackupId", toId);
  const url =
    `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/history/compare?${params.toString()}`;
  try {
    const payload = await get<unknown>(url);
    return asConfigurationCatalogBackupCompare(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Coerce a wire backup-export payload to the snapshot envelope (never throws on junk). Tolerates
 * the CXF/Jackson root wrap ({@code ConfigurationCatalogBackupExport}) and re-masks secret
 * entries defense-in-depth via {@link asConfigurationCatalogList}, exactly like the catalog export.
 */
export function asConfigurationCatalogBackupExport(
  value: unknown,
): ConfigurationCatalogBackupExport {
  const rec = asRecord(value);
  if (!rec) {
    return { entries: [] };
  }
  const inner =
    asRecord(rec.ConfigurationCatalogBackupExport) ??
    asRecord(rec.configurationCatalogBackupExport);
  const body = inner ?? rec;
  return {
    schemaVersion: textField(body.schemaVersion),
    exportedAt: textField(body.exportedAt),
    key: textField(body.key),
    sourceFile: textField(body.sourceFile),
    backupId: textField(body.backupId),
    timestamp: textField(body.timestamp),
    entries: asConfigurationCatalogList(body.entries),
  };
}

/** Serialize the backup-export envelope as pretty JSON (stable field order as constructed). */
export function buildConfigurationCatalogBackupExportJson(
  payload: ConfigurationCatalogBackupExport,
): string {
  return `${JSON.stringify(
    {
      schemaVersion: payload.schemaVersion ?? CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
      exportedAt: payload.exportedAt ?? "",
      key: payload.key ?? "",
      sourceFile: payload.sourceFile ?? "",
      backupId: payload.backupId ?? "",
      timestamp: payload.timestamp ?? "",
      entries: payload.entries ?? [],
    },
    null,
    2,
  )}\n`;
}

/** Suggested backup-snapshot export filename for a format, derived from the backupId (#9796). */
export function configurationCatalogBackupExportFilename(
  backupId: string,
  format: ConfigurationCatalogExportFormat,
): string {
  const stem = (backupId ?? "").trim().replace(/[^A-Za-z0-9._-]/g, "-") || "snapshot";
  const extension = format === "csv" ? "csv" : format === "properties" ? "properties" : "json";
  return `configuration-catalog-backup-${stem}.${extension}`;
}

/** Filename from a {@code Content-Disposition} header, falling back to the backup-derived name. */
export function parseConfigurationCatalogBackupExportFilename(
  header: string | null | undefined,
  backupId: string,
  format: ConfigurationCatalogExportFormat,
): string {
  const fallback = configurationCatalogBackupExportFilename(backupId, format);
  const raw = header == null ? "" : String(header);
  if (!raw.trim()) {
    return fallback;
  }
  const quoted = /filename\s*=\s*"([^"]+)"/i.exec(raw);
  if (quoted?.[1]?.trim()) {
    return quoted[1].trim();
  }
  const unquoted = /filename\s*=\s*([^;]+)/i.exec(raw);
  const candidate = unquoted?.[1]?.trim().replace(/^"+|"+$/g, "");
  return candidate ? candidate : fallback;
}

/**
 * Fetch one redacted backup snapshot and trigger a download (#9796):
 * {@code GET /services/configcatalog/{key}/history/{backupId}/export?format=json|csv|properties}.
 * Admin required server-side (403 → {@link ConfigurationCatalogForbiddenError}); malformed
 * backupIds are 400 (→ {@link ConfigurationCatalogValidationError}) and unknown backupIds 404.
 * The JSON path coerces the envelope (secrets re-masked client-side) and re-serializes it pretty,
 * exactly like the live catalog export; CSV/properties download the server body verbatim (already
 * formula-neutralized / properties-escaped and secret-masked server-side). Returns the body and,
 * for JSON, the coerced payload so callers/tests can assert the download without a browser event.
 */
export async function exportConfigurationCatalogBackup(
  key: string,
  backupId: string,
  format: ConfigurationCatalogExportFormat = "json",
): Promise<ConfigurationCatalogBackupExportDownload> {
  const trimmedKey = (key ?? "").trim();
  if (!trimmedKey) {
    throw new ConfigurationCatalogNotFoundError();
  }
  const trimmedBackupId = (backupId ?? "").trim();
  if (!trimmedBackupId) {
    throw new ConfigurationCatalogValidationError("backupId is required");
  }
  const url =
    `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmedKey)}/history/` +
    `${encodeURIComponent(trimmedBackupId)}/export?format=${format}`;
  if (format === "json") {
    let payload: ConfigurationCatalogBackupExport;
    try {
      const wire = await get<unknown>(url);
      payload = asConfigurationCatalogBackupExport(wire);
    } catch (err) {
      rethrowMapped(err);
    }
    const filename = configurationCatalogBackupExportFilename(
      payload.backupId ?? trimmedBackupId,
      format,
    );
    const json = buildConfigurationCatalogBackupExportJson(payload);
    downloadConfigurationCatalogExportJson(json, filename);
    return {
      filename,
      format,
      json,
      text: json,
      payload,
      entryCount: payload.entries.length,
    };
  }
  let result: Awaited<ReturnType<typeof getBinary>>;
  try {
    result = await getBinary(url);
  } catch (err) {
    rethrowMapped(err);
  }
  const text = new TextDecoder().decode(result.bytes);
  const filename = parseConfigurationCatalogBackupExportFilename(
    result.contentDisposition,
    trimmedBackupId,
    format,
  );
  downloadConfigurationCatalogExportText(text, format, filename);
  return {
    filename,
    format,
    json: "",
    text,
    payload: { entries: [] },
    entryCount: countConfigurationCatalogExportEntries(text, format),
    contentType: result.contentType,
    contentDisposition: result.contentDisposition,
  };
}

/**
 * Roll back a key's source file to a backup snapshot (#9062 latest by default; #9121 targeted
 * when {@code backupId} is given): {@code POST
 * /services/configcatalog/{key}/rollback?backupId=<id>}. Admin required server-side; malformed
 * backupIds are 400 (→ {@link ConfigurationCatalogValidationError}) and unknown backupIds 404.
 * The pre-rollback file is backed up first server-side, so a rollback can be undone.
 */
export async function rollbackConfigurationCatalogEntry(
  key: string,
  backupId?: string,
  expectedCurrentValue?: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  const trimmedBackupId = backupId?.trim();
  const params = new URLSearchParams();
  if (trimmedBackupId) {
    params.set("backupId", trimmedBackupId);
  }
  // Optimistic concurrency (#9905): stale expectation is HTTP 409 with nothing restored.
  if (expectedCurrentValue !== undefined) {
    params.set("expectedCurrentValue", expectedCurrentValue);
  }
  const suffix = params.toString();
  const url =
    `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/rollback` +
    (suffix ? `?${suffix}` : "");
  try {
    const payload = await post<unknown>(url);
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
 * Reset a key to its shipped catalog default (#9481): {@code POST
 * /services/configcatalog/{key}/reset}. Admin required server-side; read-only keys are 405
 * and a reset that would violate a cross-key rule is 400 (→
 * {@link ConfigurationCatalogValidationError}). The prior file is backed up first server-side, so a reset
 * can be undone by rolling back; secret values stay masked in the returned entry.
 */
export async function resetConfigurationCatalogEntry(
  key: string,
  expectedCurrentValue?: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  // Optimistic concurrency (#9905): stale expectation is HTTP 409 with nothing written.
  const suffix =
    expectedCurrentValue !== undefined
      ? `?${new URLSearchParams({ expectedCurrentValue }).toString()}`
      : "";
  const url = `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/reset${suffix}`;
  try {
    const payload = await post<unknown>(url);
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
 * Explicitly clear (unset) a stored secret (#9797): {@code POST
 * /services/configcatalog/{key}/clear-secret}. Admin required server-side; non-secret keys and
 * required (non-nullable) secrets are 400 (→ {@link ConfigurationCatalogValidationError}) and
 * read-only keys are 405. This is the only path that removes a secret — blank/masked typed
 * writes keep the stored secret. The prior file is backed up first server-side, so a clear can
 * be undone by rolling back; the returned entry reports the secret as not configured.
 */
export async function clearConfigurationCatalogSecret(
  key: string,
  expectedCurrentValue?: string,
): Promise<ConfigurationCatalogEntry> {
  const trimmed = (key ?? "").trim();
  if (!trimmed) {
    throw new ConfigurationCatalogNotFoundError();
  }
  // Optimistic concurrency (#9905): stale expectation is HTTP 409 with nothing cleared.
  const suffix =
    expectedCurrentValue !== undefined
      ? `?${new URLSearchParams({ expectedCurrentValue }).toString()}`
      : "";
  const url = `${PATHS.CONFIG_CATALOG}/${encodeURIComponent(trimmed)}/clear-secret${suffix}`;
  try {
    const payload = await post<unknown>(url);
    const entry = asConfigurationCatalogEntry(payload);
    if (!entry?.key) {
      throw new ConfigurationCatalogNotFoundError();
    }
    return entry;
  } catch (err) {
    rethrowMapped(err);
  }
}

/** Coerce one wire pending-restart record (never throws on junk). */
export function asConfigurationCatalogPendingRestartEntry(
  value: unknown,
): ConfigurationCatalogPendingRestartEntry | undefined {
  const rec = asRecord(value);
  if (!rec) {
    return undefined;
  }
  const inner =
    asRecord(rec.ConfigurationCatalogPendingRestartEntry) ??
    asRecord(rec.configurationCatalogPendingRestartEntry);
  const body = inner ?? rec;
  const key = textField(body.key);
  if (!key) {
    return undefined;
  }
  return {
    key,
    nodeId: textField(body.nodeId),
    changedBy: textField(body.changedBy),
    changedAt: textField(body.changedAt),
  };
}

/** Coerce a pending-restart list payload (bare array or wrapped roots) to records (#9704). */
export function asConfigurationCatalogPendingRestartList(
  value: unknown,
): ConfigurationCatalogPendingRestartEntry[] {
  if (Array.isArray(value)) {
    return value
      .map(asConfigurationCatalogPendingRestartEntry)
      .filter((e): e is ConfigurationCatalogPendingRestartEntry => e != null);
  }
  const rec = asRecord(value);
  if (!rec) {
    return [];
  }
  for (const key of [
    "ArrayList",
    "ConfigurationCatalogPendingRestartEntry",
    "configurationCatalogPendingRestartEntry",
    "entries",
    "items",
  ]) {
    const wrapped = rec[key];
    if (Array.isArray(wrapped)) {
      return asConfigurationCatalogPendingRestartList(wrapped);
    }
    if (wrapped != null && typeof wrapped === "object") {
      // CXF/Jackson unwraps a single-element list into a bare object.
      return asConfigurationCatalogPendingRestartList(wrapped);
    }
  }
  const single = asConfigurationCatalogPendingRestartEntry(value);
  return single ? [single] : [];
}

/** Coerce a clear result payload (never throws on junk) (#9704). */
export function asConfigurationCatalogPendingRestartClearResult(
  value: unknown,
): ConfigurationCatalogPendingRestartClearResult {
  const rec = asRecord(value);
  const inner =
    (rec &&
      (asRecord(rec.ConfigurationCatalogPendingRestartClearResult) ??
        asRecord(rec.configurationCatalogPendingRestartClearResult))) ??
    rec;
  const clearedEntries = inner
    ? asConfigurationCatalogPendingRestartList(inner.clearedEntries)
    : [];
  const rawKeys = inner ? stringList(inner.clearedKeys).filter((k) => k.trim() !== "") : [];
  const clearedKeys =
    rawKeys.length > 0
      ? rawKeys
      : clearedEntries
          .map((e) => e.key)
          .filter((k): k is string => typeof k === "string" && k !== "");
  const clearedCount = (inner && numberField(inner.clearedCount)) ?? clearedKeys.length;
  const remainingCount = (inner && numberField(inner.remainingCount)) ?? 0;
  return {
    clearedKeys,
    clearedEntries,
    clearedCount: clearedCount >= 0 ? Math.floor(clearedCount) : clearedKeys.length,
    remainingCount: remainingCount >= 0 ? Math.floor(remainingCount) : 0,
  };
}

/**
 * List durable pending-restart records with cluster ownership metadata (#9704):
 * {@code GET /services/configcatalog/pending-restart}. Read requires Admin or Designer role
 * server-side (403 → {@link ConfigurationCatalogForbiddenError}); the server applies visibility
 * filtering so a Designer never receives records for ADMIN-visibility keys. Metadata only —
 * never a configuration or secret value.
 */
export async function listConfigurationCatalogPendingRestarts(): Promise<
  ConfigurationCatalogPendingRestartEntry[]
> {
  try {
    const payload = await get<unknown>(`${PATHS.CONFIG_CATALOG}/pending-restart`);
    return asConfigurationCatalogPendingRestartList(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}

/**
 * Clear durable pending-restart records by explicit keys or owning nodeId (#9704):
 * {@code POST /services/configcatalog/pending-restart/clear}. Admin required server-side (403 →
 * {@link ConfigurationCatalogForbiddenError}); supplying both keys and nodeId (or neither), or a
 * blank/invalid key, is 400 (→ {@link ConfigurationCatalogValidationError}). Metadata only — no
 * configuration file or value is modified, and each actually cleared record is audit-logged with
 * action {@code CLEAR}.
 */
export async function clearConfigurationCatalogPendingRestarts(
  request: ConfigurationCatalogPendingRestartClearRequest,
): Promise<ConfigurationCatalogPendingRestartClearResult> {
  try {
    // Root-wrapped body: CXF/Jackson UNWRAP_ROOT_VALUE binding expects the @XmlRootElement name.
    const payload = await post<unknown>(
      `${PATHS.CONFIG_CATALOG}/pending-restart/clear`,
      {
        ConfigurationCatalogPendingRestartClearRequest: {
          keys: request?.keys,
          nodeId: request?.nodeId,
        },
      },
    );
    return asConfigurationCatalogPendingRestartClearResult(payload);
  } catch (err) {
    rethrowMapped(err);
  }
}
