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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  asConfigurationCatalogAuditEntry,
  asConfigurationCatalogAuditPage,
  asConfigurationCatalogAuditStats,
  asConfigurationCatalogBackupCompare,
  asConfigurationCatalogBackupCompareRow,
  asConfigurationCatalogBackupExport,
  asConfigurationCatalogBulkResetResult,
  asConfigurationCatalogEntry,
  asConfigurationCatalogExport,
  asConfigurationCatalogFacets,
  asConfigurationCatalogHistoryEntry,
  asConfigurationCatalogHistoryList,
  asConfigurationCatalogImportResult,
  asConfigurationCatalogList,
  asConfigurationCatalogPendingRestartClearResult,
  asConfigurationCatalogPendingRestartEntry,
  asConfigurationCatalogPendingRestartList,
  asConfigurationCatalogRollbackDiff,
  asConfigurationCatalogRollbackDiffRow,
  buildConfigurationCatalogExportJson,
  bulkResetConfigurationCatalog,
  clearConfigurationCatalogPendingRestarts,
  clearConfigurationCatalogSecret,
  configurationCatalogBackupExportFilename,
  CONFIG_CATALOG_AUDIT_ACTION_CLEAR,
  CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
  CONFIG_CATALOG_AUDIT_ACTION_RESET,
  CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
  CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
  CONFIG_CATALOG_EXPORT_FILENAME,
  CONFIG_CATALOG_EXPORT_FILENAME_CSV,
  CONFIG_CATALOG_EXPORT_FILENAME_PROPERTIES,
  CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
  CONFIG_CATALOG_IMPORT_STATUS_CHANGED,
  CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET,
  CONFIG_CATALOG_MASKED_VALUE,
  CONFIG_CATALOG_CSV_MAX_LENGTH,
  CONFIG_CATALOG_PROPERTIES_MAX_LENGTH,
  ConfigurationCatalogConflictError,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogNotFoundError,
  ConfigurationCatalogValidationError,
  countConfigurationCatalogAuditExportEntries,
  countConfigurationCatalogExportEntries,
  detectConfigurationCatalogImportFormat,
  exportConfigurationCatalogAudit,
  exportConfigurationCatalogBackup,
  exportRedactedConfigurationCatalog,
  getConfigurationCatalogBackupCompare,
  getConfigurationCatalogEntry,
  getConfigurationCatalogFacets,
  getConfigurationCatalogAuditStats,
  getConfigurationCatalogRollbackDiff,
  importConfigurationCatalog,
  importConfigurationCatalogCsv,
  importConfigurationCatalogProperties,
  listConfigurationCatalog,
  listConfigurationCatalogAudit,
  listConfigurationCatalogHistory,
  listConfigurationCatalogPendingRestarts,
  parseConfigurationCatalogAuditExportFilename,
  parseConfigurationCatalogBackupExportFilename,
  parseConfigurationCatalogExportFilename,
  parseConfigurationCatalogImportJson,
  resetConfigurationCatalogEntry,
  rollbackConfigurationCatalogEntry,
  updateConfigurationCatalogEntry,
} from "../../../main/ts/api/configcatalog";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const PORT_ENTRY = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "9992",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
};

describe("configcatalog api", () => {
  it("list sends q/category/sourceFile params and coerces a bare array", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([PORT_ENTRY], 200));
    vi.stubGlobal("fetch", fetchMock);
    const entries = await listConfigurationCatalog({
      query: " bind ",
      category: "Server",
      sourceFile: "server.properties",
    });
    expect(entries).toHaveLength(1);
    expect(entries[0].key).toBe("bindPort");
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog?");
    expect(url).toContain("q=bind");
    expect(url).toContain("category=Server");
    expect(url).toContain("sourceFile=server.properties");
  });

  it("list with no filters omits the query string and unwraps ArrayList roots", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ArrayList: [PORT_ENTRY] }, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entries = await listConfigurationCatalog();
    expect(entries).toHaveLength(1);
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.endsWith("/configcatalog")).toBe(true);
  });

  it("readOnly is coerced from the wire for read-only domain entries (#9122)", () => {
    const entry = asConfigurationCatalogEntry({
      key: "log4j2.appender.FILE.fileName",
      category: "Logging",
      sourceFile: "log4j2.xml",
      currentValue: "${logdir}/server.log",
      secret: false,
      readOnly: true,
    });
    expect(entry?.readOnly).toBe(true);
    // Promoted CMS logger levels (#9836) arrive writable with the level enum vocabulary.
    const logger = asConfigurationCatalogEntry({
      key: "log4j2.logger.com.percussion.level",
      category: "Logging",
      sourceFile: "log4j2.xml",
      currentValue: "INFO",
      secret: false,
      readOnly: false,
      allowedValues: ["ALL", "DEBUG", "ERROR", "FATAL", "INFO", "OFF", "TRACE", "WARN"],
      allowEmpty: false,
    });
    expect(logger?.readOnly).toBe(false);
    expect(logger?.allowedValues).toEqual([
      "ALL",
      "DEBUG",
      "ERROR",
      "FATAL",
      "INFO",
      "OFF",
      "TRACE",
      "WARN",
    ]);
    expect(logger?.allowEmpty).toBe(false);
    // Writable-domain entries carry readOnly=false (or absent on older payloads).
    expect(asConfigurationCatalogEntry({ key: "bindPort", readOnly: false })?.readOnly).toBe(false);
    expect(asConfigurationCatalogEntry({ key: "bindPort" })?.readOnly).toBeUndefined();
  });

  it("pending-restart metadata is coerced from the wire (#9189)", () => {
    const entry = asConfigurationCatalogEntry({
      ...PORT_ENTRY,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      restartRequiredSince: "2026-01-01T10:00:00Z",
    });
    expect(entry?.pendingRestart).toBe(true);
    expect(entry?.changedBy).toBe("adminUser");
    expect(entry?.changedAt).toBe("2026-01-01T10:00:00Z");
    expect(entry?.restartRequiredSince).toBe("2026-01-01T10:00:00Z");
    // Older payloads without the metadata coerce to undefined, never junk.
    const legacy = asConfigurationCatalogEntry({ key: "bindPort", pendingRestart: true });
    expect(legacy?.changedBy).toBeUndefined();
    expect(legacy?.changedAt).toBeUndefined();
    expect(legacy?.restartRequiredSince).toBeUndefined();
  });

  it("constraint metadata is coerced from the wire and junk is ignored (#9397)", () => {
    const enumEntry = asConfigurationCatalogEntry({
      key: "proxyProtocol",
      dataType: "string",
      allowedValues: ["http", "https"],
      allowEmpty: true,
    });
    expect(enumEntry?.allowedValues).toEqual(["http", "https"]);
    expect(enumEntry?.allowEmpty).toBe(true);

    const numericEntry = asConfigurationCatalogEntry({
      key: "bindPort",
      dataType: "integer",
      allowEmpty: false,
      minValue: 1,
      maxValue: 65535,
    });
    expect(numericEntry?.minValue).toBe(1);
    expect(numericEntry?.maxValue).toBe(65535);
    expect(numericEntry?.allowEmpty).toBe(false);
    expect(numericEntry?.allowedValues).toBeUndefined();

    // Older payloads omit the fields; malformed values coerce to undefined.
    const legacy = asConfigurationCatalogEntry({ key: "bindPort" });
    expect(legacy?.allowedValues).toBeUndefined();
    expect(legacy?.allowEmpty).toBeUndefined();
    expect(legacy?.minValue).toBeUndefined();
    expect(legacy?.maxValue).toBeUndefined();

    const junk = asConfigurationCatalogEntry({
      key: "bindPort",
      allowedValues: "not-an-array",
      allowEmpty: "yes",
      minValue: "not-a-number",
      maxValue: null,
    });
    expect(junk?.allowedValues).toBeUndefined();
    expect(junk?.allowEmpty).toBeUndefined();
    expect(junk?.minValue).toBeUndefined();
    expect(junk?.maxValue).toBeUndefined();
    // Mixed junk arrays keep only string entries; numeric strings are tolerated by numberField.
    const mixed = asConfigurationCatalogEntry({
      key: "bindPort",
      allowedValues: ["1", 2, null],
      minValue: "1",
    });
    expect(mixed?.allowedValues).toEqual(["1"]);
    expect(mixed?.minValue).toBe(1);
  });

  it("secret values are re-masked client-side even if the wire carried a raw value", () => {
    const entry = asConfigurationCatalogEntry({
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: "raw-secret-that-must-never-render",
      defaultValue: "",
    });
    expect(entry?.currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(entry)).not.toContain("raw-secret-that-must-never-render");
  });

  it("asConfigurationCatalogList never throws on junk payloads", () => {
    expect(asConfigurationCatalogList(null)).toEqual([]);
    expect(asConfigurationCatalogList("junk")).toEqual([]);
    expect(asConfigurationCatalogList({ nope: 1 })).toEqual([]);
    expect(asConfigurationCatalogList(undefined)).toEqual([]);
  });

  it("detail encodes dotted keys and unwraps the entry root", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogEntry: {
            key: "auth.mail.password",
            secret: true,
            secretConfigured: true,
            currentValue: CONFIG_CATALOG_MASKED_VALUE,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const entry = await getConfigurationCatalogEntry("auth.mail.password");
    expect(entry.key).toBe("auth.mail.password");
    expect(entry.currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/auth.mail.password");
  });

  it("403 maps to ConfigurationCatalogForbiddenError (list and detail)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer required" }, 403)),
    );
    await expect(listConfigurationCatalog()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    await expect(getConfigurationCatalogEntry("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("update PUTs {value} to the encoded key URL and coerces pendingRestart", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ...PORT_ENTRY,
          currentValue: "8080",
          pendingRestart: true,
          changedBy: "adminUser",
          changedAt: "2026-01-01T10:00:00Z",
          restartRequiredSince: "2026-01-01T10:00:00Z",
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const entry = await updateConfigurationCatalogEntry("bindPort", "8080");
    expect(entry.currentValue).toBe("8080");
    expect(entry.pendingRestart).toBe(true);
    expect(entry.changedBy).toBe("adminUser");
    expect(entry.changedAt).toBe("2026-01-01T10:00:00Z");
    expect(entry.restartRequiredSince).toBe("2026-01-01T10:00:00Z");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort");
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationValueUpdate: { value: "8080" },
    });
  });

  it("update 400 maps to ConfigurationCatalogValidationError with the server message", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse({ message: "Invalid value for 'bindPort': must be a port number" }, 400),
      ),
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "70000")).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "70000")).rejects.toMatchObject({
      message: expect.stringContaining("bindPort"),
    });
  });

  it("update sends expectedCurrentValue only when supplied (#9794)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ ...PORT_ENTRY, currentValue: "8080", concurrencyToken: "v1.next" }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);
    const entry = await updateConfigurationCatalogEntry("bindPort", "8080", "v1.read-token");
    expect(entry.concurrencyToken).toBe("v1.next");
    const [, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationValueUpdate: { value: "8080", expectedCurrentValue: "v1.read-token" },
    });
  });

  it("update 409 maps to ConfigurationCatalogConflictError with the masked server message (#9794)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          {
            message:
              "Configuration value for 'bindPort' changed since it was read (current: 9992).",
          },
          409,
        ),
      ),
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "8080", "v1.stale")).rejects.toBeInstanceOf(
      ConfigurationCatalogConflictError,
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "8080")).rejects.toMatchObject({
      status: 409,
      message: expect.stringContaining("9992"),
    });
  });

  it("entry coercion carries the opaque concurrencyToken (#9794)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ ...PORT_ENTRY, concurrencyToken: "v1.abc" }, 200)),
    );
    const entry = await getConfigurationCatalogEntry("bindPort");
    expect(entry.concurrencyToken).toBe("v1.abc");
  });

  it("update 403 maps to ConfigurationCatalogForbiddenError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(updateConfigurationCatalogEntry("bindPort", "8080")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("rollback POSTs to /{key}/rollback and 404 maps to NotFound", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(PORT_ENTRY, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entry = await rollbackConfigurationCatalogEntry("bindPort");
    expect(entry.key).toBe("bindPort");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort/rollback");
    expect(init.method).toBe("POST");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "No backup available" }, 404)),
    );
    await expect(rollbackConfigurationCatalogEntry("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });

  it("reset POSTs to /{key}/reset and maps 404/400 (#9481)", async () => {
    expect(CONFIG_CATALOG_AUDIT_ACTION_RESET).toBe("RESET");
    const fetchMock = vi.fn(async () => jsonResponse(PORT_ENTRY, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entry = await resetConfigurationCatalogEntry("bindPort");
    expect(entry.key).toBe("bindPort");
    expect(entry.currentValue).toBe("9992");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort/reset");
    expect(init.method).toBe("POST");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Configuration key not found" }, 404)),
    );
    await expect(resetConfigurationCatalogEntry("no.such.key")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Invalid value for 'allowedOrigins'" }, 400)),
    );
    await expect(resetConfigurationCatalogEntry("allowedOrigins")).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
  });

  it("targeted rollback sends the backupId query param and maps 400 (#9121)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({ ...PORT_ENTRY, currentValue: "9992" }, 200));
    vi.stubGlobal("fetch", fetchMock);
    const entry = await rollbackConfigurationCatalogEntry(
      "bindPort",
      "server.properties.bak.20260101000000000",
    );
    expect(entry.currentValue).toBe("9992");
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/bindPort/rollback");
    expect(url).toContain("backupId=server.properties.bak.20260101000000000");
    expect(init.method).toBe("POST");

    // Blank backupId keeps the latest-backup URL shape (no query string).
    await rollbackConfigurationCatalogEntry("bindPort", "  ");
    const blankUrl = String(fetchMock.mock.calls[1][0]);
    expect(blankUrl).toContain("/configcatalog/bindPort/rollback");
    expect(blankUrl).not.toContain("backupId=");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Invalid backupId '../x'" }, 400)),
    );
    await expect(
      rollbackConfigurationCatalogEntry("bindPort", "../server.properties.bak.1"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("history GETs /{key}/history, coerces diffs, and re-masks secret snapshots (#9121)", async () => {
    const snapshot = {
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: "server.properties.bak.20260101000000000",
      timestamp: "2026-01-01T00:00:00Z",
      currentValue: "8080",
      backupValue: "9992",
      changed: true,
      secret: false,
      restartRequired: true,
    };
    const fetchMock = vi.fn(async () => jsonResponse([snapshot], 200));
    vi.stubGlobal("fetch", fetchMock);
    const history = await listConfigurationCatalogHistory("bindPort");
    expect(history).toHaveLength(1);
    expect(history[0].backupId).toBe("server.properties.bak.20260101000000000");
    expect(history[0].timestamp).toBe("2026-01-01T00:00:00Z");
    expect(history[0].currentValue).toBe("8080");
    expect(history[0].backupValue).toBe("9992");
    expect(history[0].changed).toBe(true);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/bindPort/history");

    // Wrapped roots and junk tolerate like the other list coercions.
    expect(asConfigurationCatalogHistoryList({ ArrayList: [snapshot] })).toHaveLength(1);
    expect(asConfigurationCatalogHistoryList(null)).toEqual([]);
    expect(asConfigurationCatalogHistoryList({ nope: 1 })).toEqual([]);

    // Secret snapshots are re-masked client-side even if the wire carried raw values.
    const secretSnapshot = asConfigurationCatalogHistoryEntry({
      ...snapshot,
      key: "auth.mail.password",
      secret: true,
      currentValue: "raw-current-secret-9121",
      backupValue: "raw-backup-secret-9121",
    });
    expect(secretSnapshot?.currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(secretSnapshot?.backupValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(secretSnapshot)).not.toContain("raw-current-secret-9121");
    expect(JSON.stringify(secretSnapshot)).not.toContain("raw-backup-secret-9121");
  });

  it("history maps 403/404 and rejects a blank key (#9121)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(listConfigurationCatalogHistory("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Configuration key not found" }, 404)),
    );
    await expect(listConfigurationCatalogHistory("no.such.key")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
    await expect(listConfigurationCatalogHistory("  ")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });

  it("rollback diff GETs /{key}/history/diff, coerces rows, and re-masks secret rows (#9702)", async () => {
    const payload = {
      ConfigurationCatalogRollbackDiff: {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: "server.properties.bak.20260101000000000",
        timestamp: "2026-01-01T00:00:00Z",
        changedCount: 2,
        siblingChangedCount: 1,
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "8080",
            backupValue: "9992",
            secret: false,
            restartRequired: true,
          },
          {
            key: "auth.mail.password",
            sourceFile: "server.properties",
            currentValue: "raw-current-secret-9702",
            backupValue: "raw-backup-secret-9702",
            secret: true,
            restartRequired: true,
          },
        ],
      },
    };
    const fetchMock = vi.fn(async () => jsonResponse(payload, 200));
    vi.stubGlobal("fetch", fetchMock);
    const diff = await getConfigurationCatalogRollbackDiff(
      "bindPort",
      "server.properties.bak.20260101000000000",
    );
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/bindPort/history/diff");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "backupId=server.properties.bak.20260101000000000",
    );
    expect(diff.key).toBe("bindPort");
    expect(diff.sourceFile).toBe("server.properties");
    expect(diff.backupId).toBe("server.properties.bak.20260101000000000");
    expect(diff.changedCount).toBe(2);
    expect(diff.siblingChangedCount).toBe(1);
    expect(diff.rows).toHaveLength(2);
    expect(diff.rows[0].currentValue).toBe("8080");
    // Secret rows are re-masked client-side even if the wire carried raw values.
    expect(diff.rows[1].currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(diff.rows[1].backupValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(diff)).not.toContain("raw-current-secret-9702");
    expect(JSON.stringify(diff)).not.toContain("raw-backup-secret-9702");

    // Blank backupId keeps the latest-preview URL shape (no query string).
    await getConfigurationCatalogRollbackDiff("bindPort", "  ");
    const blankUrl = String(fetchMock.mock.calls[1][0]);
    expect(blankUrl).toContain("/configcatalog/bindPort/history/diff");
    expect(blankUrl).not.toContain("backupId=");

    // Junk and count-less payloads degrade to derived counts, never throw.
    expect(asConfigurationCatalogRollbackDiff(null)).toEqual({
      key: undefined,
      sourceFile: undefined,
      backupId: undefined,
      timestamp: undefined,
      changedCount: 0,
      siblingChangedCount: 0,
      rows: [],
    });
    const derived = asConfigurationCatalogRollbackDiff({
      key: "bindPort",
      rows: [{ key: "requireHTTPS", currentValue: "true", backupValue: "false" }],
    });
    expect(derived.changedCount).toBe(1);
    expect(derived.siblingChangedCount).toBe(1);
    expect(asConfigurationCatalogRollbackDiffRow("junk")).toBeUndefined();
  });

  it("rollback diff maps 403/404/400, propagates 405, and rejects a blank key (#9702)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(getConfigurationCatalogRollbackDiff("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "No backup available" }, 404)),
    );
    await expect(getConfigurationCatalogRollbackDiff("bindPort")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Invalid backupId '../x'" }, 400)),
    );
    await expect(
      getConfigurationCatalogRollbackDiff("bindPort", "../server.properties.bak.1"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
    // 405 (read-only domain) is not remapped by rethrowMapped: it propagates as the API error.
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "is read-only" }, 405)),
    );
    await expect(getConfigurationCatalogRollbackDiff("bindPort")).rejects.toMatchObject({
      status: 405,
    });
    await expect(getConfigurationCatalogRollbackDiff("  ")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });

  it("backup compare GETs /{key}/history/compare with both ids, coerces rows, and re-masks secrets (#9796)", async () => {
    const payload = {
      ConfigurationCatalogBackupCompare: {
        key: "bindPort",
        sourceFile: "server.properties",
        fromBackupId: "server.properties.bak.20260101000000000",
        toBackupId: "server.properties.bak.20260102000000000",
        fromTimestamp: "2026-01-01T00:00:00Z",
        toTimestamp: "2026-01-02T00:00:00Z",
        changedCount: 2,
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            fromValue: "9992",
            toValue: "8080",
            secret: false,
            restartRequired: true,
          },
          {
            key: "auth.mail.password",
            sourceFile: "server.properties",
            fromValue: "raw-from-secret-9796",
            toValue: "raw-to-secret-9796",
            secret: true,
            restartRequired: true,
          },
        ],
      },
    };
    const fetchMock = vi.fn(async () => jsonResponse(payload, 200));
    vi.stubGlobal("fetch", fetchMock);
    const compare = await getConfigurationCatalogBackupCompare(
      "bindPort",
      "server.properties.bak.20260101000000000",
      "server.properties.bak.20260102000000000",
    );
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog/bindPort/history/compare?");
    expect(url).toContain("fromBackupId=server.properties.bak.20260101000000000");
    expect(url).toContain("toBackupId=server.properties.bak.20260102000000000");
    expect(compare.key).toBe("bindPort");
    expect(compare.fromBackupId).toBe("server.properties.bak.20260101000000000");
    expect(compare.toBackupId).toBe("server.properties.bak.20260102000000000");
    expect(compare.fromTimestamp).toBe("2026-01-01T00:00:00Z");
    expect(compare.changedCount).toBe(2);
    expect(compare.rows[0].fromValue).toBe("9992");
    expect(compare.rows[0].toValue).toBe("8080");
    // Secret rows are re-masked client-side even if the wire carried raw values.
    expect(compare.rows[1].fromValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(compare.rows[1].toValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(compare)).not.toContain("raw-from-secret-9796");
    expect(JSON.stringify(compare)).not.toContain("raw-to-secret-9796");

    // Junk and count-less payloads degrade to derived counts, never throw.
    expect(asConfigurationCatalogBackupCompare(null)).toEqual({
      key: undefined,
      sourceFile: undefined,
      fromBackupId: undefined,
      toBackupId: undefined,
      fromTimestamp: undefined,
      toTimestamp: undefined,
      changedCount: 0,
      rows: [],
    });
    const derived = asConfigurationCatalogBackupCompare({
      key: "bindPort",
      rows: [{ key: "requireHTTPS", fromValue: "false", toValue: "true" }],
    });
    expect(derived.changedCount).toBe(1);
    expect(asConfigurationCatalogBackupCompareRow("junk")).toBeUndefined();
    expect(asConfigurationCatalogBackupExport(null)).toEqual({ entries: [] });
  });

  it("backup compare requires both ids locally and maps 403/404/400 (#9796)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse({}, 200));
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      getConfigurationCatalogBackupCompare("bindPort", "  ", "server.properties.bak.2"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
    await expect(
      getConfigurationCatalogBackupCompare("bindPort", "server.properties.bak.1", ""),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
    await expect(
      getConfigurationCatalogBackupCompare("  ", "server.properties.bak.1", "server.properties.bak.2"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogNotFoundError);
    // Blank ids never reach the network (validation is local, before any request).
    expect(fetchMock).not.toHaveBeenCalled();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      getConfigurationCatalogBackupCompare("bindPort", "server.properties.bak.1", "server.properties.bak.2"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "No backup available" }, 404)),
    );
    await expect(
      getConfigurationCatalogBackupCompare("bindPort", "server.properties.bak.1", "server.properties.bak.2"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogNotFoundError);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Invalid backupId '../x'" }, 400)),
    );
    await expect(
      getConfigurationCatalogBackupCompare("bindPort", "../server.properties.bak.1", "server.properties.bak.2"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("backup export JSON downloads the re-masked snapshot envelope with a backup-derived filename (#9796)", async () => {
    const rawSecret = "raw-backup-secret-9796-must-never-export";
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogBackupExport: {
            schemaVersion: CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
            exportedAt: "2026-01-03T00:00:00Z",
            key: "bindPort",
            sourceFile: "server.properties",
            backupId: "server.properties.bak.20260101000000000",
            timestamp: "2026-01-01T00:00:00Z",
            entries: [
              PORT_ENTRY,
              {
                key: "auth.mail.password",
                secret: true,
                secretConfigured: true,
                currentValue: rawSecret,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:backup-export");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportConfigurationCatalogBackup(
        "bindPort",
        "server.properties.bak.20260101000000000",
        "json",
      );
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain(
        "/configcatalog/bindPort/history/server.properties.bak.20260101000000000/export?format=json",
      );
      expect(downloaded.filename).toBe(
        "configuration-catalog-backup-server.properties.bak.20260101000000000.json",
      );
      expect(downloaded.entryCount).toBe(2);
      expect(downloaded.payload.backupId).toBe("server.properties.bak.20260101000000000");
      expect(downloaded.payload.timestamp).toBe("2026-01-01T00:00:00Z");
      expect(downloaded.payload.entries[1].currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
      expect(downloaded.json).not.toContain(rawSecret);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("application/json");
      expect(await blobArg.text()).toBe(downloaded.json);
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("backup export .properties downloads the server text verbatim and maps failures (#9796)", async () => {
    const propsBody =
      "# Redacted configuration catalog export\nbindPort=9992\nauth.mail.password=********\n";
    const fetchMock = vi.fn(async () =>
      new Response(propsBody, {
        status: 200,
        headers: {
          "Content-Type": "text/plain",
          "Content-Disposition":
            'attachment; filename="configuration-catalog-backup-server.properties.bak.20260101000000000.properties"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", { createObjectURL: vi.fn(() => "blob:backup-props"), revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportConfigurationCatalogBackup(
        "bindPort",
        "server.properties.bak.20260101000000000",
        "properties",
      );
      expect(String(fetchMock.mock.calls[0][0])).toContain("format=properties");
      expect(downloaded.filename).toBe(
        "configuration-catalog-backup-server.properties.bak.20260101000000000.properties",
      );
      expect(downloaded.entryCount).toBe(2);
      expect(downloaded.text).toBe(propsBody);
      expect(downloaded.json).toBe("");
    } finally {
      clickSpy.mockRestore();
    }
    // Filename helpers: header wins, otherwise the backup-derived fallback (sanitized).
    expect(configurationCatalogBackupExportFilename("a/b.bak.1", "csv")).toBe(
      "configuration-catalog-backup-a-b.bak.1.csv",
    );
    expect(parseConfigurationCatalogBackupExportFilename(null, "server.properties.bak.1", "json")).toBe(
      "configuration-catalog-backup-server.properties.bak.1.json",
    );
    expect(
      parseConfigurationCatalogBackupExportFilename('attachment; filename="x.properties"', "b.bak.1", "properties"),
    ).toBe("x.properties");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      exportConfigurationCatalogBackup("bindPort", "server.properties.bak.1", "properties"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);
    await expect(
      exportConfigurationCatalogBackup("bindPort", "  ", "json"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("export GETs /export with server + browse filters, unwraps the envelope, re-masks secrets, and downloads JSON (#9068/#9558)", async () => {
    const rawSecret = "raw-secret-that-must-never-export";
    const secretEntry = {
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: rawSecret,
      defaultValue: "",
    };
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogExport: {
            schemaVersion: CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
            exportedAt: "2026-01-02T03:04:05Z",
            entries: [PORT_ENTRY, secretEntry],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:config-export");
    const revokeObjectURL = vi.fn();
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL });
    let clicked: HTMLAnchorElement | null = null;
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked = this;
      });
    try {
      const downloaded = await exportRedactedConfigurationCatalog(
        {
          query: " bind ",
          category: "Server",
          sourceFile: "server.properties",
          modifiedOnly: true,
          pendingRestart: false,
          readOnly: true,
          visibility: "ADMIN",
        },
        "json",
      );
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("/configcatalog/export?");
      expect(url).toContain("q=bind");
      expect(url).toContain("category=Server");
      expect(url).toContain("sourceFile=server.properties");
      // #9558 AC1/AC4: every active browse filter reaches the export URL, plus format=json.
      expect(url).toContain("modifiedOnly=true");
      expect(url).toContain("pendingRestart=false");
      expect(url).toContain("readOnly=true");
      expect(url).toContain("visibility=ADMIN");
      expect(url).toContain("format=json");
      expect(downloaded.format).toBe("json");
      expect(downloaded.entryCount).toBe(2);

      expect(downloaded.filename).toBe(CONFIG_CATALOG_EXPORT_FILENAME);
      expect(downloaded.payload.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
      expect(downloaded.payload.exportedAt).toBe("2026-01-02T03:04:05Z");
      expect(downloaded.payload.entries).toHaveLength(2);
      expect(downloaded.payload.entries[1].currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
      expect(downloaded.json).not.toContain(rawSecret);

      const parsed = JSON.parse(downloaded.json) as {
        schemaVersion: string;
        exportedAt: string;
        entries: Array<{ key?: string }>;
      };
      expect(parsed.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
      expect(parsed.entries.map((e) => e.key)).toEqual(["bindPort", "auth.mail.password"]);

      expect(createObjectURL).toHaveBeenCalledTimes(1);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("application/json");
      expect(await blobArg.text()).toBe(downloaded.json);
      const anchor = clicked as unknown as HTMLAnchorElement;
      expect(anchor).not.toBeNull();
      expect(anchor.getAttribute("href")).toBe("blob:config-export");
      expect(anchor.getAttribute("download")).toBe(CONFIG_CATALOG_EXPORT_FILENAME);
      expect(anchor.isConnected).toBe(false);
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("export with no filters sends only format=json and builds JSON with the default schema version (#9558)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ schemaVersion: undefined, entries: [PORT_ENTRY] }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:config-export"),
      revokeObjectURL: vi.fn(),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportRedactedConfigurationCatalog();
      expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/export?format=json");
      const parsed = JSON.parse(downloaded.json) as { schemaVersion: string };
      expect(parsed.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
    } finally {
      clickSpy.mockRestore();
    }
    expect(
      JSON.parse(buildConfigurationCatalogExportJson({ entries: [] })).schemaVersion,
    ).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
  });

  it("asConfigurationCatalogExport never throws on junk payloads", () => {
    expect(asConfigurationCatalogExport(null)).toEqual({ entries: [] });
    expect(asConfigurationCatalogExport("junk").entries).toEqual([]);
    expect(asConfigurationCatalogExport({ nope: 1 }).entries).toEqual([]);
  });

  it("export 403 maps to ConfigurationCatalogForbiddenError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer required" }, 403)),
    );
    await expect(exportRedactedConfigurationCatalog()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("export CSV sends browse filters + format=csv, downloads the server body verbatim, and counts rows (#9558)", async () => {
    const csvBody =
      "key,displayName,description,category,sourceFile,dataType,currentValue,defaultValue,secret,secretConfigured,restartRequired,visibility,modifiedFromDefault,pendingRestart,readOnly\r\n" +
      "bindPort,Bind port,,Server,server.properties,integer,9992,9992,false,false,true,ADMIN,false,false,false\r\n" +
      "auth.mail.password,Auth mail password,,Security,server.properties,string,********,,true,true,true,ADMIN,true,false,false\r\n";
    const fetchMock = vi.fn(async () =>
      new Response(csvBody, {
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition": 'attachment; filename="configuration-catalog-export.csv"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:config-export-csv");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportRedactedConfigurationCatalog(
        { modifiedOnly: true, visibility: "ADMIN" },
        "csv",
      );
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("/configcatalog/export?");
      expect(url).toContain("modifiedOnly=true");
      expect(url).toContain("visibility=ADMIN");
      expect(url).toContain("format=csv");
      expect(downloaded.filename).toBe(CONFIG_CATALOG_EXPORT_FILENAME_CSV);
      expect(downloaded.format).toBe("csv");
      expect(downloaded.entryCount).toBe(2);
      expect(downloaded.text).toBe(csvBody);
      expect(downloaded.json).toBe("");
      expect(downloaded.payload.entries).toEqual([]);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("text/csv");
      expect(await blobArg.text()).toBe(csvBody);
    } finally {
      clickSpy.mockRestore();
    }
    expect(parseConfigurationCatalogExportFilename(null, "csv")).toBe(
      CONFIG_CATALOG_EXPORT_FILENAME_CSV,
    );
    expect(
      parseConfigurationCatalogExportFilename('attachment; filename="x.csv"', "properties"),
    ).toBe("x.csv");
  });

  it("export .properties downloads text/plain, falls back to the default filename, and counts entries (#9558)", async () => {
    const propsBody =
      "# Redacted configuration catalog export\n# exportedAt: 2026-01-02T03:04:05Z\n# sourceFile: server.properties\nbindPort=9992\nauth.mail.password=********\n";
    const fetchMock = vi.fn(async () =>
      new Response(propsBody, {
        status: 200,
        headers: { "Content-Type": "text/plain" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:config-export-properties");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportRedactedConfigurationCatalog({}, "properties");
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("format=properties");
      expect(downloaded.filename).toBe(CONFIG_CATALOG_EXPORT_FILENAME_PROPERTIES);
      expect(downloaded.format).toBe("properties");
      expect(downloaded.entryCount).toBe(2);
      expect(downloaded.text).toBe(propsBody);
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("text/plain");
      expect(await blobArg.text()).toBe(propsBody);
    } finally {
      clickSpy.mockRestore();
    }
    // Counting helpers: comment/blank lines are not entries; junk never throws.
    expect(countConfigurationCatalogExportEntries(propsBody, "properties")).toBe(2);
    expect(countConfigurationCatalogExportEntries("", "properties")).toBe(0);
    expect(countConfigurationCatalogExportEntries("not json", "json")).toBe(0);
    expect(countConfigurationCatalogExportEntries('{"entries":[{},{}]}', "json")).toBe(2);
    expect(countConfigurationCatalogExportEntries("[{},{}]", "json")).toBe(2);
    expect(countConfigurationCatalogExportEntries("h\r\na\r\nb\r\n", "csv")).toBe(2);
  });

  it("export CSV 403 maps to ConfigurationCatalogForbiddenError and 400 maps to validation (#9558)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer required" }, 403)),
    );
    await expect(exportRedactedConfigurationCatalog({}, "csv")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "format must be json, csv, or properties" }, 400)),
    );
    await expect(
      exportRedactedConfigurationCatalog({}, "properties"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("404 on detail maps to ConfigurationCatalogNotFoundError", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Configuration key not found" }, 404)),
    );
    await expect(getConfigurationCatalogEntry("no.such.key")).rejects.toBeInstanceOf(
      ConfigurationCatalogNotFoundError,
    );
  });

  it("parseConfigurationCatalogImportJson accepts an export envelope and re-masks secret raw values (#9120)", () => {
    const rawSecret = "raw-secret-in-pasted-export";
    const payload = parseConfigurationCatalogImportJson(
      JSON.stringify({
        schemaVersion: CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
        exportedAt: "2026-01-02T03:04:05Z",
        entries: [
          { key: "bindPort", currentValue: "8080" },
          {
            key: "auth.mail.password",
            secret: true,
            currentValue: rawSecret,
          },
        ],
      }),
    );
    expect(payload.schemaVersion).toBe(CONFIG_CATALOG_EXPORT_SCHEMA_VERSION);
    expect(payload.exportedAt).toBe("2026-01-02T03:04:05Z");
    expect(payload.entries.map((e) => e.key)).toEqual(["bindPort", "auth.mail.password"]);
    expect(payload.entries[1].currentValue).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(JSON.stringify(payload)).not.toContain(rawSecret);
  });

  it("parseConfigurationCatalogImportJson unwraps a CXF-wrapped export and rejects malformed payloads", () => {
    const payload = parseConfigurationCatalogImportJson(
      JSON.stringify({
        ConfigurationCatalogExport: {
          schemaVersion: "1",
          entries: [{ key: "bindPort", currentValue: "8080" }],
        },
      }),
    );
    expect(payload.entries).toHaveLength(1);

    expect(() => parseConfigurationCatalogImportJson("not-json")).toThrow(
      ConfigurationCatalogValidationError,
    );
    expect(() => parseConfigurationCatalogImportJson("[]")).toThrow(
      ConfigurationCatalogValidationError,
    );
    expect(() => parseConfigurationCatalogImportJson("{}")).toThrow(
      ConfigurationCatalogValidationError,
    );
    expect(() =>
      parseConfigurationCatalogImportJson(JSON.stringify({ entries: [{ currentValue: "x" }] })),
    ).toThrow(ConfigurationCatalogValidationError);
  });

  it("importConfigurationCatalog POSTs the root-wrapped request with dryRun and parses the result (#9120)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogImportResult: {
            dryRun: true,
            schemaVersion: "1",
            applied: false,
            changedCount: 1,
            unchangedCount: 0,
            invalidCount: 0,
            skippedCount: 1,
            appliedCount: 0,
            restartRequiredKeys: ["bindPort"],
            backupFileNames: [],
            rows: [
              {
                key: "bindPort",
                sourceFile: "server.properties",
                currentValue: "9992",
                proposedValue: "8080",
                status: CONFIG_CATALOG_IMPORT_STATUS_CHANGED,
                restartRequired: true,
              },
              {
                key: "auth.mail.password",
                sourceFile: "server.properties",
                currentValue: CONFIG_CATALOG_MASKED_VALUE,
                proposedValue: CONFIG_CATALOG_MASKED_VALUE,
                status: CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET,
                restartRequired: true,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await importConfigurationCatalog(
      {
        schemaVersion: "1",
        exportedAt: "2026-01-02T03:04:05Z",
        entries: [
          { key: "bindPort", currentValue: "8080" },
          { key: "auth.mail.password", currentValue: CONFIG_CATALOG_MASKED_VALUE },
        ],
      },
      true,
    );
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toContain("/configcatalog/import");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationCatalogImportRequest: {
        schemaVersion: "1",
        exportedAt: "2026-01-02T03:04:05Z",
        dryRun: true,
        entries: [
          { key: "bindPort", currentValue: "8080" },
          { key: "auth.mail.password", currentValue: CONFIG_CATALOG_MASKED_VALUE },
        ],
      },
    });
    expect(result.dryRun).toBe(true);
    expect(result.applied).toBe(false);
    expect(result.changedCount).toBe(1);
    expect(result.skippedCount).toBe(1);
    expect(result.restartRequiredKeys).toEqual(["bindPort"]);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].status).toBe(CONFIG_CATALOG_IMPORT_STATUS_CHANGED);
    expect(result.rows[1].status).toBe(CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET);
  });

  it("importConfigurationCatalog defaults the schema version and maps 400/403 (#9120)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ dryRun: false, applied: true, appliedCount: 1, rows: [] }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);
    const result = await importConfigurationCatalog(
      { entries: [{ key: "bindPort", currentValue: "8080" }] },
      false,
    );
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(body.ConfigurationCatalogImportRequest.schemaVersion).toBe(
      CONFIG_CATALOG_EXPORT_SCHEMA_VERSION,
    );
    expect(body.ConfigurationCatalogImportRequest.dryRun).toBe(false);
    expect(result.applied).toBe(true);
    expect(result.appliedCount).toBe(1);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Import rejected: invalid entries" }, 400)),
    );
    await expect(
      importConfigurationCatalog({ entries: [{ key: "bindPort", currentValue: "70000" }] }, false),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      importConfigurationCatalog({ entries: [{ key: "bindPort", currentValue: "8080" }] }, true),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);
  });

  it("detectConfigurationCatalogImportFormat distinguishes JSON, .properties, and junk (#9561)", () => {
    expect(detectConfigurationCatalogImportFormat('{"schemaVersion":"1","entries":[]}')).toBe(
      "json",
    );
    expect(detectConfigurationCatalogImportFormat('  \n {"entries":[]}')).toBe("json");
    expect(
      detectConfigurationCatalogImportFormat(
        "# Redacted configuration catalog export\n# exportedAt: 2026-12-30T00:00:00Z\nbindPort=8080\n",
      ),
    ).toBe("properties");
    expect(detectConfigurationCatalogImportFormat("bindPort:8080\n")).toBe("properties");
    expect(detectConfigurationCatalogImportFormat("! comment\n\nresponseCloseDelay=25\n")).toBe(
      "properties",
    );
    // Whitespace-surrounded and whitespace-only separators are valid properties forms the
    // server parser accepts (#9561 review): "key = value" and "key value" both detect.
    expect(detectConfigurationCatalogImportFormat("bindPort = 8080\n")).toBe("properties");
    expect(detectConfigurationCatalogImportFormat("responseCloseDelay 25\n")).toBe("properties");
    expect(detectConfigurationCatalogImportFormat("not json")).toBe("properties");
    // An escaped separator alone does not make a line a properties entry, and a bare key with
    // no separator/value falls back to json.
    expect(detectConfigurationCatalogImportFormat("key\\=still-key")).toBe("json");
    expect(detectConfigurationCatalogImportFormat("bindPort")).toBe("json");
    expect(detectConfigurationCatalogImportFormat("\uFEFFbindPort=8080\n")).toBe("properties");
  });

  it("detectConfigurationCatalogImportFormat recognizes the CSV export header (#9907)", () => {
    // Full export header row (the round-trip shape) and the minimal two-column form.
    const fullHeader =
      "key,displayName,description,category,sourceFile,dataType,currentValue,defaultValue,secret," +
      "secretConfigured,restartRequired,visibility,modifiedFromDefault,pendingRestart,readOnly\n" +
      "bindPort,Bind port,Port,Server,server.properties,integer,8080,9992,false,false,true,ADMIN," +
      "false,false,false\n";
    expect(detectConfigurationCatalogImportFormat(fullHeader)).toBe("csv");
    expect(detectConfigurationCatalogImportFormat("key,currentValue\nbindPort,8080\n")).toBe("csv");
    // Header matching is case-insensitive, trims cells, and tolerates quoted header names and a
    // leading BOM / blank lines (spreadsheet-saved exports).
    expect(detectConfigurationCatalogImportFormat("KEY,CurrentValue\nbindPort,8080\n")).toBe("csv");
    expect(detectConfigurationCatalogImportFormat('"key","currentValue"\nbindPort,8080\n')).toBe(
      "csv",
    );
    expect(detectConfigurationCatalogImportFormat("\uFEFFkey, currentValue\nbindPort,8080\n")).toBe(
      "csv",
    );
    expect(detectConfigurationCatalogImportFormat("\n\nkey,currentValue\n")).toBe("csv");
    // A data row whose VALUE mentions the header words is not a header: detection reads only the
    // first non-blank line, so this stays properties (its first line carries an = separator).
    expect(detectConfigurationCatalogImportFormat("note=key,currentValue\nbindPort=8080\n")).toBe(
      "properties",
    );
    // A header-shaped first line missing currentValue is not CSV: falls through to properties
    // detection (comma is not a properties separator, so it lands on the json fallback) — either
    // way it must never be misposted as CSV.
    expect(detectConfigurationCatalogImportFormat("key,value\nbindPort,8080\n")).not.toBe("csv");
  });

  it("importConfigurationCatalogCsv POSTs the JSON-body envelope with selectedKeys/expectedTokens and parses the result (#9907, #9905 follow-up)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogImportResult: {
            dryRun: false,
            schemaVersion: "1",
            applied: true,
            changedCount: 1,
            unchangedCount: 0,
            invalidCount: 0,
            skippedCount: 1,
            appliedCount: 1,
            restartRequiredKeys: ["bindPort"],
            backupFileNames: ["server.properties.bak.20261225101530000"],
            rows: [
              {
                key: "bindPort",
                sourceFile: "server.properties",
                currentValue: "9992",
                proposedValue: "8080",
                status: CONFIG_CATALOG_IMPORT_STATUS_CHANGED,
                restartRequired: true,
              },
              {
                key: "auth.mail.password",
                sourceFile: "server.properties",
                currentValue: CONFIG_CATALOG_MASKED_VALUE,
                proposedValue: CONFIG_CATALOG_MASKED_VALUE,
                status: CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET,
                restartRequired: true,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const text = "key,currentValue\nbindPort,8080\nauth.mail.password,********\n";
    const result = await importConfigurationCatalogCsv(text, false, ["bindPort"], {
      bindPort: "tok-9992",
    });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    // JSON-body contract (mirrors /import-properties, #9905 follow-up): tokens ride in the body.
    expect(url).toContain("/configcatalog/import-csv");
    expect(url).not.toContain("?");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationCatalogCsvImportRequest: {
        csvText: text,
        dryRun: false,
        selectedKeys: ["bindPort"],
        expectedTokens: { bindPort: "tok-9992" },
      },
    });
    expect((init.headers as Headers).get("Content-Type")).toContain("application/json");
    expect(result.applied).toBe(true);
    expect(result.rows.map((r) => r.key)).toEqual(["bindPort", "auth.mail.password"]);
  });

  it("explicit empty selectedKeys encodes presence, undefined omits it (CSV/.properties/JSON, #9941)", async () => {
    // #9941: selectedKeys=[] must NOT collapse into the absent case. All three import fns ride
    // JSON bodies now (/import-csv, /import-properties, /import): an explicit empty list is
    // carried as [] (the server's explicit selection of nothing), while absent (undefined)
    // omits the field entirely (server legacy all-keys apply). The raw query-string endpoints
    // keep the blank-token sentinel decode server-side for legacy clients (#9941).
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          dryRun: true,
          applied: false,
          changedCount: 0,
          unchangedCount: 0,
          invalidCount: 0,
          skippedCount: 0,
          excludedCount: 0,
          selectedCount: 0,
          appliedCount: 0,
          restartRequiredKeys: [],
          backupFileNames: [],
          rows: [],
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const bodyOf = (call: number) =>
      JSON.parse(String((fetchMock.mock.calls[call] as unknown as [string, RequestInit])[1].body));
    const urlOf = (call: number) => String((fetchMock.mock.calls[call] as unknown as [string, RequestInit])[0]);
    const csvText = "key,currentValue\nbindPort,8080\n";
    const propsText = "bindPort=8080\n";

    await importConfigurationCatalogCsv(csvText, true, []);
    expect(urlOf(0)).toContain("/configcatalog/import-csv");
    expect(urlOf(0)).not.toContain("?");
    expect(bodyOf(0).ConfigurationCatalogCsvImportRequest.selectedKeys).toEqual([]);

    await importConfigurationCatalogCsv(csvText, true);
    expect(bodyOf(1).ConfigurationCatalogCsvImportRequest.selectedKeys).toBeUndefined();

    await importConfigurationCatalogCsv(csvText, true, ["bindPort"]);
    expect(bodyOf(2).ConfigurationCatalogCsvImportRequest.selectedKeys).toEqual(["bindPort"]);

    await importConfigurationCatalogProperties(propsText, false, []);
    expect(urlOf(3)).toContain("/configcatalog/import-properties");
    expect(urlOf(3)).not.toContain("?");
    expect(bodyOf(3).ConfigurationCatalogPropertiesImportRequest.selectedKeys).toEqual([]);
    expect(bodyOf(3).ConfigurationCatalogPropertiesImportRequest.dryRun).toBe(false);

    await importConfigurationCatalogProperties(propsText, false);
    expect(bodyOf(4).ConfigurationCatalogPropertiesImportRequest.selectedKeys).toBeUndefined();

    await importConfigurationCatalog(
      { entries: [{ key: "bindPort", currentValue: "8080" }] },
      true,
      [],
    );
    expect(bodyOf(5).ConfigurationCatalogImportRequest.selectedKeys).toEqual([]);
  });

  it("importConfigurationCatalogCsv maps 400/403 and rejects blank/NUL/oversized locally (#9907)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Duplicate configuration key" }, 400)),
    );
    await expect(
      importConfigurationCatalogCsv("key,currentValue\nbindPort,8080\nbindPort,9092\n", true),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      importConfigurationCatalogCsv("key,currentValue\nbindPort,8080\n", true),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);

    const fetchMock = vi.fn(async () => jsonResponse({}, 200));
    vi.stubGlobal("fetch", fetchMock);
    await expect(importConfigurationCatalogCsv("  \n", true)).rejects.toThrow(
      /CSV import payload is required/,
    );
    await expect(
      importConfigurationCatalogCsv("key,currentValue\nbindPort=1\u0000\n", true),
    ).rejects.toThrow(/NUL/);
    await expect(
      importConfigurationCatalogCsv("x".repeat(CONFIG_CATALOG_CSV_MAX_LENGTH + 1), true),
    ).rejects.toThrow(/maximum size/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("importConfigurationCatalogProperties POSTs the JSON-body envelope and parses the result (#9561, #9905 follow-up)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogImportResult: {
            dryRun: false,
            schemaVersion: "1",
            applied: true,
            changedCount: 1,
            unchangedCount: 0,
            invalidCount: 0,
            skippedCount: 1,
            appliedCount: 1,
            restartRequiredKeys: ["bindPort"],
            backupFileNames: ["server.properties.bak.20261225101530000"],
            rows: [
              {
                key: "bindPort",
                sourceFile: "server.properties",
                currentValue: "9992",
                proposedValue: "8080",
                status: CONFIG_CATALOG_IMPORT_STATUS_CHANGED,
                restartRequired: true,
              },
              {
                key: "auth.mail.password",
                sourceFile: "server.properties",
                currentValue: CONFIG_CATALOG_MASKED_VALUE,
                proposedValue: CONFIG_CATALOG_MASKED_VALUE,
                status: CONFIG_CATALOG_IMPORT_STATUS_SKIPPED_SECRET,
                restartRequired: true,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const text = "# sourceFile: server.properties\nbindPort=8080\nauth.mail.password=********\n";
    const result = await importConfigurationCatalogProperties(text, false);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    // JSON-body contract (#9905 follow-up): no query string at all on the URL.
    expect(url).toContain("/configcatalog/import-properties");
    expect(url).not.toContain("?");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationCatalogPropertiesImportRequest: {
        propertiesText: text,
        dryRun: false,
      },
    });
    expect((init.headers as Headers).get("Content-Type")).toContain("application/json");
    expect(result.applied).toBe(true);
    expect(result.appliedCount).toBe(1);
    expect(result.rows.map((r) => r.key)).toEqual(["bindPort", "auth.mail.password"]);
  });

  it("selective import sends selectedKeys in JSON bodies and parses selected flags (#9703)", async () => {
    const selectiveResult = {
      dryRun: false,
      applied: true,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 1,
      skippedCount: 0,
      excludedCount: 1,
      selectedCount: 1,
      appliedCount: 1,
      restartRequiredKeys: [],
      backupFileNames: [],
      rows: [
        { key: "bindPort", status: "CHANGED", selected: true },
        { key: "requireHTTPS", status: "INVALID", selected: false },
      ],
    };
    const fetchMock = vi.fn(async () => jsonResponse(selectiveResult, 200));
    vi.stubGlobal("fetch", fetchMock);

    const jsonResult = await importConfigurationCatalog(
      { entries: [{ key: "bindPort", currentValue: "8080" }] },
      false,
      ["bindPort"],
    );
    const jsonBody = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(jsonBody.ConfigurationCatalogImportRequest.selectedKeys).toEqual(["bindPort"]);
    expect(jsonResult.excludedCount).toBe(1);
    expect(jsonResult.selectedCount).toBe(1);
    expect(jsonResult.rows[0].selected).toBe(true);
    expect(jsonResult.rows[1].selected).toBe(false);

    await importConfigurationCatalogProperties("bindPort=8080\n", false, ["bindPort"]);
    const propertiesUrl = String(
      (fetchMock.mock.calls[1] as unknown as [string, RequestInit])[0],
    );
    expect(propertiesUrl).toContain("/configcatalog/import-properties");
    expect(propertiesUrl).not.toContain("selectedKeys");
    const propertiesBody = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    );
    expect(propertiesBody.ConfigurationCatalogPropertiesImportRequest.selectedKeys).toEqual([
      "bindPort",
    ]);
    expect(propertiesBody.ConfigurationCatalogPropertiesImportRequest.dryRun).toBe(false);

    // Legacy calls keep the established shapes: no selectedKeys field in either JSON body.
    await importConfigurationCatalog({ entries: [] }, true);
    const legacyBody = JSON.parse(
      String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body),
    );
    expect(legacyBody.ConfigurationCatalogImportRequest.selectedKeys).toBeUndefined();
    await importConfigurationCatalogProperties("bindPort=8080\n", true);
    const legacyPropertiesBody = JSON.parse(
      String((fetchMock.mock.calls[3] as unknown as [string, RequestInit])[1].body),
    );
    expect(
      legacyPropertiesBody.ConfigurationCatalogPropertiesImportRequest.selectedKeys,
    ).toBeUndefined();
  });

  it("importConfigurationCatalogProperties maps 400/403 and rejects blank/NUL/oversized locally (#9561)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Duplicate configuration key" }, 400)),
    );
    await expect(
      importConfigurationCatalogProperties("bindPort=8080\nbindPort=9092\n", true),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      importConfigurationCatalogProperties("bindPort=8080\n", true),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);

    const fetchMock = vi.fn(async () => jsonResponse({}, 200));
    vi.stubGlobal("fetch", fetchMock);
    await expect(importConfigurationCatalogProperties("  \n", true)).rejects.toThrow(
      /payload is required/,
    );
    await expect(importConfigurationCatalogProperties("bindPort=1\u0000\n", true)).rejects.toThrow(
      /NUL/,
    );
    await expect(
      importConfigurationCatalogProperties("x".repeat(CONFIG_CATALOG_PROPERTIES_MAX_LENGTH + 1), true),
    ).rejects.toThrow(/maximum size/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asConfigurationCatalogImportResult tolerates junk and derives counts from rows", () => {
    expect(asConfigurationCatalogImportResult(null)).toEqual({
      dryRun: false,
      schemaVersion: undefined,
      applied: false,
      changedCount: 0,
      unchangedCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      excludedCount: 0,
      selectedCount: 0,
      appliedCount: 0,
      restartRequiredKeys: [],
      backupFileNames: [],
      rows: [],
    });
    const derived = asConfigurationCatalogImportResult({
      dryRun: true,
      rows: [
        { key: "bindPort", status: "CHANGED" },
        { key: "auth.mail.password", status: "SKIPPED_SECRET" },
        { key: "requireHTTPS", status: "INVALID", validationError: "must be true, false, yes, or no" },
      ],
    });
    expect(derived.changedCount).toBe(1);
    expect(derived.skippedCount).toBe(1);
    expect(derived.invalidCount).toBe(1);
    expect(derived.rows[2].validationError).toContain("must be true");

    // CXF can unwrap single-element lists to scalars; coerce both shapes.
    const scalar = asConfigurationCatalogImportResult({
      dryRun: false,
      applied: true,
      appliedCount: 1,
      backupFileNames: "server.properties.bak.20261225101530000",
      restartRequiredKeys: "bindPort",
      rows: { key: "bindPort", status: "CHANGED", restartRequired: true },
    });
    expect(scalar.backupFileNames).toEqual(["server.properties.bak.20261225101530000"]);
    expect(scalar.restartRequiredKeys).toEqual(["bindPort"]);
    expect(scalar.rows).toHaveLength(1);
    expect(scalar.rows[0].key).toBe("bindPort");
  });

  it("audit history sends filters and pagination and unwraps a root-wrapped page (#9190)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogAuditPage: {
            entries: [
              {
                key: "bindPort",
                action: CONFIG_CATALOG_AUDIT_ACTION_UPDATE,
                actor: "adminUser",
                timestamp: "2026-02-01T00:00:00Z",
                sourceFile: "server.properties",
                oldValueMasked: "9992",
                newValueMasked: "8080",
                restartRequired: true,
                backupFileName: "server.properties.bak.20260201000000000",
              },
              {
                key: "auth.mail.password",
                action: CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK,
                actor: "adminUser",
                timestamp: "2026-02-01T00:00:05Z",
                sourceFile: "server.properties",
                oldValueMasked: CONFIG_CATALOG_MASKED_VALUE,
                newValueMasked: CONFIG_CATALOG_MASKED_VALUE,
                restartRequired: true,
              },
            ],
            total: 30,
            offset: 25,
            limit: 25,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const page = await listConfigurationCatalogAudit({
      key: " bindPort ",
      actor: "adminUser",
      sourceFile: "server.properties",
      action: " UPDATE ",
      since: "2026-02-01T00:00:00Z",
      until: "2026-02-02T00:00:00Z",
      offset: 25,
      limit: 25,
    });

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog/audit?");
    expect(url).toContain("key=bindPort");
    expect(url).toContain("actor=adminUser");
    expect(url).toContain("sourceFile=server.properties");
    expect(url).toContain("action=UPDATE");
    expect(url).toContain("since=2026-02-01T00%3A00%3A00Z");
    expect(url).toContain("until=2026-02-02T00%3A00%3A00Z");
    expect(url).toContain("offset=25");
    expect(url).toContain("limit=25");
    expect(page.total).toBe(30);
    expect(page.offset).toBe(25);
    expect(page.limit).toBe(25);
    expect(page.entries).toHaveLength(2);
    expect(page.entries[0].key).toBe("bindPort");
    expect(page.entries[0].action).toBe(CONFIG_CATALOG_AUDIT_ACTION_UPDATE);
    expect(page.entries[0].oldValueMasked).toBe("9992");
    expect(page.entries[0].newValueMasked).toBe("8080");
    expect(page.entries[1].action).toBe(CONFIG_CATALOG_AUDIT_ACTION_ROLLBACK);
    expect(page.entries[1].oldValueMasked).toBe(CONFIG_CATALOG_MASKED_VALUE);
    expect(page.entries[1].newValueMasked).toBe(CONFIG_CATALOG_MASKED_VALUE);
  });

  it("audit history omits blank filters and tolerates bare arrays and junk (#9190)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        [
          {
            key: "requireHTTPS",
            action: CONFIG_CATALOG_AUDIT_ACTION_IMPORT,
            actor: "adminUser",
            timestamp: "2026-02-01T00:00:00Z",
            sourceFile: "server.properties",
            oldValueMasked: "<unset>",
            newValueMasked: "true",
          },
        ],
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const page = await listConfigurationCatalogAudit({ key: "  ", actor: "" });
    expect(String(fetchMock.mock.calls[0][0])).toMatch(/\/configcatalog\/audit$/);
    expect(page.entries).toHaveLength(1);
    expect(page.total).toBe(1);
    expect(page.offset).toBe(0);
    expect(page.limit).toBe(1);
    expect(page.entries[0].action).toBe(CONFIG_CATALOG_AUDIT_ACTION_IMPORT);

    expect(asConfigurationCatalogAuditEntry({ unrelated: true })).toBeUndefined();
    expect(asConfigurationCatalogAuditEntry(null)).toBeUndefined();
    expect(asConfigurationCatalogAuditPage(null)).toEqual({
      entries: [],
      total: 0,
      offset: 0,
      limit: 0,
    });
    expect(asConfigurationCatalogAuditPage({ junk: [] }).entries).toEqual([]);
  });

  it("audit stats coercion unwraps the CXF root and degrades junk to zeros (#9839)", () => {
    const stats = asConfigurationCatalogAuditStats({
      ConfigurationCatalogAuditStats: {
        retainedCount: 2,
        maxEntries: 2000,
        maxAgeDays: 30,
        rotatedMaxEntries: 2000,
        rotatedCount: 3,
        prunedCount: 5,
        pruningOccurred: true,
        oldestTimestamp: "2026-02-01T00:00:03Z",
        newestTimestamp: "2026-02-01T00:00:04Z",
      },
    });
    expect(stats).toEqual({
      retainedCount: 2,
      maxEntries: 2000,
      maxAgeDays: 30,
      rotatedMaxEntries: 2000,
      rotatedCount: 3,
      prunedCount: 5,
      pruningOccurred: true,
      oldestTimestamp: "2026-02-01T00:00:03Z",
      newestTimestamp: "2026-02-01T00:00:04Z",
    });
    const empty = asConfigurationCatalogAuditStats(null);
    expect(empty.retainedCount).toBe(0);
    expect(empty.prunedCount).toBe(0);
    expect(empty.pruningOccurred).toBe(false);
    expect(empty.oldestTimestamp).toBeUndefined();
  });

  it("audit stats fetch hits /audit/stats and maps 403 to forbidden (#9839)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogAuditStats: {
            retainedCount: 1,
            maxEntries: 2000,
            maxAgeDays: 0,
            rotatedMaxEntries: 2000,
            rotatedCount: 0,
            prunedCount: 0,
            pruningOccurred: false,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const stats = await getConfigurationCatalogAuditStats();
    expect(stats.retainedCount).toBe(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/audit/stats");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(getConfigurationCatalogAuditStats()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("audit history maps 403 to forbidden and 400 malformed bounds to validation errors (#9190)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(listConfigurationCatalogAudit()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { message: "Invalid since timestamp 'nope': expected an ISO-8601 instant" },
          400,
        ),
      ),
    );
    await expect(listConfigurationCatalogAudit({ since: "nope" })).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
    await expect(
      listConfigurationCatalogAudit({ action: "DELETE" }),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("audit export CSV sends active filters (no paging), downloads, and counts rows (#9269)", async () => {
    const csvBody =
      "timestamp,key,action,actor,sourceFile,oldValueMasked,newValueMasked,restartRequired,backupFileName\r\n" +
      "2026-02-01T00:00:00Z,bindPort,UPDATE,adminUser,server.properties,9992,8080,true,server.properties.bak.1\r\n" +
      "2026-02-01T00:00:05Z,auth.mail.password,UPDATE,adminUser,server.properties,********,********,true,server.properties.bak.2\r\n";
    const fetchMock = vi.fn(async () =>
      new Response(csvBody, {
        status: 200,
        headers: {
          "Content-Type": "text/csv",
          "Content-Disposition":
            'attachment; filename="configuration-catalog-audit-export.csv"',
        },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const createObjectURL = vi.fn(() => "blob:audit-export");
    vi.stubGlobal("URL", { createObjectURL, revokeObjectURL: vi.fn() });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportConfigurationCatalogAudit(
        {
          key: " bindPort ",
          actor: "adminUser",
          sourceFile: "server.properties",
          action: "UPDATE",
          since: "",
          offset: 25,
          limit: 25,
        },
        "csv",
      );
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("/configcatalog/audit/export?");
      expect(url).toContain("key=bindPort");
      expect(url).toContain("action=UPDATE");
      expect(url).toContain("format=csv");
      expect(url).not.toContain("offset=");
      expect(url).not.toContain("limit=");
      expect(downloaded.filename).toBe("configuration-catalog-audit-export.csv");
      expect(downloaded.format).toBe("csv");
      expect(downloaded.entryCount).toBe(2);
      expect(downloaded.text).toBe(csvBody);
      expect(downloaded.text).toContain("********");
      const blobArg = createObjectURL.mock.calls[0]?.[0] as unknown as Blob;
      expect(blobArg.type).toContain("text/csv");
      expect(await blobArg.text()).toBe(csvBody);
    } finally {
      clickSpy.mockRestore();
    }
  });

  it("audit export JSON parses the array body and falls back to the default filename (#9269)", async () => {
    const rows = [
      { key: "bindPort", action: "ROLLBACK", actor: "adminUser" },
      { key: "auth.mail.password", action: "UPDATE", oldValueMasked: "********" },
    ];
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify(rows), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);
    vi.stubGlobal("URL", {
      createObjectURL: vi.fn(() => "blob:audit-export"),
      revokeObjectURL: vi.fn(),
    });
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);
    try {
      const downloaded = await exportConfigurationCatalogAudit({}, "json");
      const url = String(fetchMock.mock.calls[0][0]);
      expect(url).toContain("/configcatalog/audit/export?");
      expect(url).toContain("format=json");
      expect(downloaded.filename).toBe("configuration-catalog-audit-export.json");
      expect(downloaded.entryCount).toBe(2);
      expect(JSON.parse(downloaded.text)).toEqual(rows);
    } finally {
      clickSpy.mockRestore();
    }
    expect(parseConfigurationCatalogAuditExportFilename(null, "csv")).toBe(
      "configuration-catalog-audit-export.csv",
    );
    expect(
      parseConfigurationCatalogAuditExportFilename('attachment; filename="x-audit.csv"', "csv"),
    ).toBe("x-audit.csv");
    expect(countConfigurationCatalogAuditExportEntries("not json", "json")).toBe(0);
    expect(countConfigurationCatalogAuditExportEntries("h1,h2\r\n", "csv")).toBe(0);
    // Quote-aware counting (#9269 review): a quoted multiline field is ONE record even though
    // it spans physical lines, and doubled quotes inside it must not end the quoted field.
    const multilineCsv =
      'timestamp,key,oldValueMasked\r\n"2026-01-01T00:00:00Z","bindPort","line1\nline2 ""q"""\r\n2026-01-02T00:00:00Z,requireHTTPS,true\r\n';
    expect(countConfigurationCatalogAuditExportEntries(multilineCsv, "csv")).toBe(2);
    expect(
      countConfigurationCatalogAuditExportEntries('h1,h2\r\n"a\nb",x', "csv"),
    ).toBe(1);
  });

  it("audit export CSV record counting handles CR/CRLF, escaped quotes, and truncated fields (#9309)", () => {
    // Empty body has no header row to subtract.
    expect(countConfigurationCatalogAuditExportEntries("", "csv")).toBe(0);
    // Lone CR and CRLF both terminate a record; a CRLF pair counts once.
    expect(countConfigurationCatalogAuditExportEntries("h1\rh2\r", "csv")).toBe(1);
    expect(countConfigurationCatalogAuditExportEntries("h1\r\n\r\n", "csv")).toBe(1);
    // A doubled quote inside a quoted field is escaped and does not end the field.
    expect(countConfigurationCatalogAuditExportEntries('h1\n"a""b"\n', "csv")).toBe(1);
    // Final data row without a trailing terminator is still a record.
    expect(countConfigurationCatalogAuditExportEntries("h1\na,b", "csv")).toBe(1);
    // An unterminated quoted field is counted as a partial record; only the header (if any) counts.
    expect(countConfigurationCatalogAuditExportEntries('h1\n"a', "csv")).toBe(1);
    expect(countConfigurationCatalogAuditExportEntries('"unterminated', "csv")).toBe(0);
  });

  it("audit export maps 403 to forbidden and 400 invalid action/format bounds to validation (#9269)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(exportConfigurationCatalogAudit({}, "csv")).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Invalid action 'DELETE'" }, 400)),
    );
    await expect(
      exportConfigurationCatalogAudit({ action: "DELETE" }, "json"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("list sends server-side browse filter params (#9482)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([PORT_ENTRY], 200));
    vi.stubGlobal("fetch", fetchMock);
    await listConfigurationCatalog({
      modifiedOnly: true,
      pendingRestart: true,
      readOnly: false,
      visibility: "ADMIN",
    });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("modifiedOnly=true");
    expect(url).toContain("pendingRestart=true");
    expect(url).toContain("readOnly=false");
    expect(url).toContain("visibility=ADMIN");
  });

  it("list sends driftedOnly=true only when the drift filter is active (#9838)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([], 200));
    vi.stubGlobal("fetch", fetchMock);
    await listConfigurationCatalog({ driftedOnly: true });
    expect(String(fetchMock.mock.calls[0][0])).toContain("driftedOnly=true");
    const off = vi.fn(async () => jsonResponse([], 200));
    vi.stubGlobal("fetch", off);
    await listConfigurationCatalog({ driftedOnly: false });
    expect(String(off.mock.calls[0][0])).not.toContain("driftedOnly");
  });

  it("list sends facet filters secret/restartRequired/type with short values (#9908)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([], 200));
    vi.stubGlobal("fetch", fetchMock);
    await listConfigurationCatalog({ secret: true, restartRequired: false, type: "integer" });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("secret=true");
    expect(url).toContain("restartRequired=false");
    expect(url).toContain("type=integer");
    // Facet values are tiny tokens — the request URL stays well within safe header/URL sizes.
    expect(url.length).toBeLessThan(300);
    const off = vi.fn(async () => jsonResponse([], 200));
    vi.stubGlobal("fetch", off);
    await listConfigurationCatalog({ type: "  " });
    const offUrl = String(off.mock.calls[0][0]);
    expect(offUrl).not.toContain("secret=");
    expect(offUrl).not.toContain("restartRequired=");
    expect(offUrl).not.toContain("type=");
  });

  it("list omits inactive browse filters from the query string (#9482)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse([], 200));
    vi.stubGlobal("fetch", fetchMock);
    await listConfigurationCatalog({ modifiedOnly: false });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url.endsWith("/configcatalog")).toBe(true);
  });

  it("fetch facets unwraps the root and coerces lists/counts (#9482)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogFacets: {
            categories: ["Logging", "Server"],
            sourceFiles: "log4j2.xml",
            total: 3,
            modifiedCount: 1,
            pendingRestartCount: 0,
            readOnlyCount: "1",
            writableCount: 2,
            inMemoryDriftCount: 3,
            canEdit: false,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);
    const facets = await getConfigurationCatalogFacets();
    expect(String(fetchMock.mock.calls[0][0])).toContain("/configcatalog/facets");
    expect(facets.categories).toEqual(["Logging", "Server"]);
    expect(facets.sourceFiles).toEqual(["log4j2.xml"]);
    expect(facets.total).toBe(3);
    expect(facets.modifiedCount).toBe(1);
    expect(facets.pendingRestartCount).toBe(0);
    expect(facets.readOnlyCount).toBe(1);
    expect(facets.writableCount).toBe(2);
    expect(facets.inMemoryDriftCount).toBe(3);
    // #9908: legacy payload above carries no facet-filter fields — they degrade to 0/[].
    expect(facets.secretCount).toBe(0);
    expect(facets.restartRequiredCount).toBe(0);
    expect(facets.types).toEqual([]);
    // #9653: caller write capability is coerced from the facets payload.
    expect(facets.canEdit).toBe(false);
  });

  it("facets coercion degrades junk payloads to empty lists and zero counts (#9482)", () => {
    const junk = asConfigurationCatalogFacets({ categories: 5, sourceFiles: [1, "x"], total: -2 });
    expect(junk.categories).toEqual([]);
    expect(junk.sourceFiles).toEqual(["x"]);
    expect(junk.total).toBe(0);
    expect(asConfigurationCatalogFacets(null).categories).toEqual([]);
  });

  it("facets canEdit coercion preserves true/false and leaves absent undefined (#9653)", () => {
    expect(asConfigurationCatalogFacets({ canEdit: true }).canEdit).toBe(true);
    expect(asConfigurationCatalogFacets({ canEdit: false }).canEdit).toBe(false);
    // Non-boolean / absent values degrade to undefined (legacy payload => treated editable).
    expect(asConfigurationCatalogFacets({ canEdit: "false" }).canEdit).toBeUndefined();
    expect(asConfigurationCatalogFacets({ total: 1 }).canEdit).toBeUndefined();
    expect(asConfigurationCatalogFacets(null).canEdit).toBeUndefined();
    // Root-wrapped CXF payload shape.
    expect(
      asConfigurationCatalogFacets({ ConfigurationCatalogFacets: { canEdit: false } }).canEdit,
    ).toBe(false);
  });

  it("parses secretCount/restartRequiredCount/types facet fields and defaults junk (#9908)", () => {
    const facets = asConfigurationCatalogFacets({
      secretCount: 4,
      restartRequiredCount: "7",
      types: ["integer", "string", 5, "", "boolean"],
    });
    expect(facets.secretCount).toBe(4);
    expect(facets.restartRequiredCount).toBe(7);
    expect(facets.types).toEqual(["integer", "string", "boolean"]);
    const junk = asConfigurationCatalogFacets({ secretCount: -1, types: 42 });
    expect(junk.secretCount).toBe(0);
    expect(junk.restartRequiredCount).toBe(0);
    expect(junk.types).toEqual([]);
  });

  it("facets maps 403 to forbidden (#9482)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin or Designer role required" }, 403)),
    );
    await expect(getConfigurationCatalogFacets()).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
  });

  it("bulk reset preview posts the root-wrapped key list with dryRun and coerces rows (#9655)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogBulkResetResult: {
            dryRun: true,
            applied: false,
            requestedCount: 2,
            changedCount: 1,
            unchangedCount: 1,
            invalidCount: 0,
            appliedCount: 0,
            restartRequiredKeys: ["bindPort"],
            backupFileNames: [],
            rows: [
              {
                key: "bindPort",
                sourceFile: "server.properties",
                currentValue: "8080",
                defaultValue: "9992",
                status: "CHANGED",
                restartRequired: true,
              },
              {
                key: "consoleColumns",
                sourceFile: "server.properties",
                currentValue: "110",
                defaultValue: "110",
                status: "UNCHANGED",
                restartRequired: false,
              },
            ],
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await bulkResetConfigurationCatalog([" bindPort ", "consoleColumns"], true);

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog/reset-bulk");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationCatalogBulkResetRequest: {
        keys: ["bindPort", "consoleColumns"],
        dryRun: true,
      },
    });
    expect(result.dryRun).toBe(true);
    expect(result.applied).toBe(false);
    expect(result.changedCount).toBe(1);
    expect(result.unchangedCount).toBe(1);
    expect(result.rows[0].currentValue).toBe("8080");
    expect(result.rows[0].defaultValue).toBe("9992");
    expect(result.restartRequiredKeys).toEqual(["bindPort"]);
  });

  it("bulk reset coercion derives counts and tolerates junk rows (#9655)", () => {
    const derived = asConfigurationCatalogBulkResetResult({
      rows: [
        { key: "bindPort", status: "CHANGED" },
        { key: "no.such.key", status: "UNKNOWN_KEY", validationError: "Unknown" },
      ],
    });
    expect(derived.requestedCount).toBe(2);
    expect(derived.changedCount).toBe(1);
    expect(derived.invalidCount).toBe(1);
    expect(asConfigurationCatalogBulkResetResult(null).rows).toEqual([]);
  });

  it("bulk reset apply rejects blank keys locally and maps 400/403 responses (#9655)", async () => {
    await expect(bulkResetConfigurationCatalog([], false)).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(bulkResetConfigurationCatalog(["bindPort"], false)).rejects.toBeInstanceOf(
      ConfigurationCatalogForbiddenError,
    );
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Bulk reset rejected: invalid" }, 400)),
    );
    await expect(bulkResetConfigurationCatalog(["bindPort"], false)).rejects.toBeInstanceOf(
      ConfigurationCatalogValidationError,
    );
  });

  it("lists pending-restart cluster records and tolerates wrapped or junk payloads (#9704)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        [
          {
            key: "bindPort",
            nodeId: "node-a",
            changedBy: "adminUser",
            changedAt: "2026-01-01T10:00:00Z",
          },
          { nodeId: "orphan-no-key" },
        ],
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const list = await listConfigurationCatalogPendingRestarts();
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/configcatalog/pending-restart",
    );
    expect(list).toEqual([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);

    expect(asConfigurationCatalogPendingRestartEntry(null)).toBeUndefined();
    expect(asConfigurationCatalogPendingRestartList({ junk: true })).toEqual([]);
    expect(
      asConfigurationCatalogPendingRestartList({
        ArrayList: [
          {
            ConfigurationCatalogPendingRestartEntry: {
              key: "auth.mail.password",
              nodeId: "node-b",
            },
          },
        ],
      }),
    ).toEqual([{ key: "auth.mail.password", nodeId: "node-b", changedBy: undefined, changedAt: undefined }]);
  });

  it("clears pending-restart records with a root-wrapped body and coerces the result (#9704)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse(
        {
          ConfigurationCatalogPendingRestartClearResult: {
            clearedKeys: ["bindPort"],
            clearedEntries: [
              {
                key: "bindPort",
                nodeId: "node-a",
                changedBy: "adminUser",
                changedAt: "2026-01-01T10:00:00Z",
              },
            ],
            clearedCount: 1,
            remainingCount: 2,
          },
        },
        200,
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const result = await clearConfigurationCatalogPendingRestarts({ keys: ["bindPort"] });
    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog/pending-restart/clear");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ConfigurationCatalogPendingRestartClearRequest: { keys: ["bindPort"] },
    });
    expect(result.clearedCount).toBe(1);
    expect(result.remainingCount).toBe(2);
    expect(result.clearedKeys).toEqual(["bindPort"]);
    expect(result.clearedEntries[0].nodeId).toBe("node-a");

    const derived = asConfigurationCatalogPendingRestartClearResult({
      clearedEntries: [
        { key: "bindPort", nodeId: "node-a" },
        { key: "responseCloseDelay", nodeId: "node-a" },
      ],
    });
    expect(derived.clearedCount).toBe(2);
    expect(derived.clearedKeys).toEqual(["bindPort", "responseCloseDelay"]);

    // CXF/Jackson unwraps single-element lists to scalar values (live wire shape #9704).
    const single = asConfigurationCatalogPendingRestartClearResult({
      ConfigurationCatalogPendingRestartClearResult: {
        clearedKeys: "bindPort",
        clearedEntries: {
          key: "bindPort",
          nodeId: "node-a",
          changedBy: "adminUser",
          changedAt: "2026-01-01T10:00:00Z",
        },
        clearedCount: 1,
        remainingCount: 0,
      },
    });
    expect(single.clearedKeys).toEqual(["bindPort"]);
    expect(single.clearedEntries).toEqual([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);
    expect(single.clearedCount).toBe(1);
    expect(asConfigurationCatalogPendingRestartClearResult(null)).toEqual({
      clearedKeys: [],
      clearedEntries: [],
      clearedCount: 0,
      remainingCount: 0,
    });
    expect(CONFIG_CATALOG_AUDIT_ACTION_CLEAR).toBe("CLEAR");
  });

  it("clear pending-restart maps 400/403 responses (#9704)", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Admin role required" }, 403)),
    );
    await expect(
      clearConfigurationCatalogPendingRestarts({ nodeId: "node-a" }),
    ).rejects.toBeInstanceOf(ConfigurationCatalogForbiddenError);
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "Provide keys or nodeId to clear" }, 400)),
    );
    await expect(
      clearConfigurationCatalogPendingRestarts({ keys: [] }),
    ).rejects.toBeInstanceOf(ConfigurationCatalogValidationError);
  });

  it("dry-run rows carry concurrencyToken through coercion (#9905)", () => {
    const importResult = asConfigurationCatalogImportResult({
      dryRun: true,
      rows: [
        { key: "bindPort", status: "CHANGED", concurrencyToken: "v1.import" },
        { key: "no.such.key", status: "UNKNOWN_KEY" },
      ],
    });
    expect(importResult.rows[0].concurrencyToken).toBe("v1.import");
    expect(importResult.rows[1].concurrencyToken).toBeUndefined();

    const bulkResult = asConfigurationCatalogBulkResetResult({
      dryRun: true,
      rows: [{ key: "bindPort", status: "CHANGED", concurrencyToken: "v1.reset" }],
    });
    expect(bulkResult.rows[0].concurrencyToken).toBe("v1.reset");
  });

  it("import/bulk reset apply send expectedTokens and map 409 to ConfigurationCatalogConflictError (#9905)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ dryRun: false, applied: true, appliedCount: 1, rows: [] }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);

    await importConfigurationCatalog(
      { entries: [{ key: "bindPort", currentValue: "8080" }] },
      false,
      ["bindPort"],
      { bindPort: "v1.read-token" },
    );
    const importBody = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    expect(importBody.ConfigurationCatalogImportRequest.expectedTokens).toEqual({
      bindPort: "v1.read-token",
    });
    // Legacy calls omit the field entirely.
    await importConfigurationCatalog({ entries: [] }, true);
    const legacyBody = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    );
    expect(legacyBody.ConfigurationCatalogImportRequest.expectedTokens).toBeUndefined();

    await bulkResetConfigurationCatalog(["bindPort"], false, {
      bindPort: "v1.reset-token",
    });
    const bulkBody = JSON.parse(
      String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body),
    );
    expect(bulkBody.ConfigurationCatalogBulkResetRequest.expectedTokens).toEqual({
      bindPort: "v1.reset-token",
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        jsonResponse(
          { message: "Configuration changed since the preview for: bindPort (current: 8081)." },
          409,
        ),
      ),
    );
    await expect(
      importConfigurationCatalog(
        { entries: [{ key: "bindPort", currentValue: "8080" }] },
        false,
        ["bindPort"],
        { bindPort: "v1.stale" },
      ),
    ).rejects.toBeInstanceOf(ConfigurationCatalogConflictError);
    await expect(
      bulkResetConfigurationCatalog(["bindPort"], false, { bindPort: "v1.stale" }),
    ).rejects.toBeInstanceOf(ConfigurationCatalogConflictError);
  });

  it("properties import sends expectedTokens in the JSON body (never the URL) and maps 409 (#9905 follow-up)", async () => {
    const fetchMock = vi.fn(async () =>
      jsonResponse({ dryRun: false, applied: true, appliedCount: 1, rows: [] }, 200),
    );
    vi.stubGlobal("fetch", fetchMock);

    // 60 keys + a colon-containing logger key: in the old query form this URL was ~8.2KB
    // (Jetty 431) and the colon key misparsed at the first ':'. Both must ride the JSON body.
    const manyTokens: Record<string, string> = {};
    const manyLines: string[] = [];
    for (let i = 0; i < 60; i++) {
      manyTokens[`bulk.key.${i}`] = `v1.token-${i}-0123456789abcdef0123456789abcdef`;
      manyLines.push(`bulk.key.${i}=v${i}`);
    }
    manyTokens["log4j2.logger.com.example:extra.level"] = "v1.colon-token";
    manyLines.push("log4j2.logger.com.example\\:extra.level=DEBUG");
    await importConfigurationCatalogProperties(
      manyLines.join("\n") + "\n",
      false,
      Object.keys(manyTokens),
      manyTokens,
    );

    const url = String(fetchMock.mock.calls[0][0]);
    expect(url).toContain("/configcatalog/import-properties");
    expect(url).not.toContain("expectedTokens");
    expect(url).not.toContain("?");
    expect(url.length).toBeLessThan(200);
    const body = JSON.parse(
      String((fetchMock.mock.calls[0] as unknown as [string, RequestInit])[1].body),
    );
    const wire = body.ConfigurationCatalogPropertiesImportRequest;
    expect(wire.dryRun).toBe(false);
    expect(wire.selectedKeys).toEqual(Object.keys(manyTokens));
    expect(wire.expectedTokens).toEqual(manyTokens);
    expect(wire.expectedTokens["log4j2.logger.com.example:extra.level"]).toBe("v1.colon-token");
    expect(wire.propertiesText).toContain("bulk.key.59=v59");

    // Legacy callers omit the field entirely; empty-string tokens are dropped, never sent.
    await importConfigurationCatalogProperties("bindPort=8080\n", true);
    const legacyBody = JSON.parse(
      String((fetchMock.mock.calls[1] as unknown as [string, RequestInit])[1].body),
    );
    expect(legacyBody.ConfigurationCatalogPropertiesImportRequest.expectedTokens).toBeUndefined();
    await importConfigurationCatalogProperties("bindPort=8080\n", false, ["bindPort"], {
      bindPort: "",
    });
    const emptyTokenBody = JSON.parse(
      String((fetchMock.mock.calls[2] as unknown as [string, RequestInit])[1].body),
    );
    expect(
      emptyTokenBody.ConfigurationCatalogPropertiesImportRequest.expectedTokens,
    ).toBeUndefined();

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "stale preview" }, 409)),
    );
    await expect(
      importConfigurationCatalogProperties("bindPort=8080\n", false, ["bindPort"], {
        bindPort: "v1.stale",
      }),
    ).rejects.toBeInstanceOf(ConfigurationCatalogConflictError);
  });

  it("reset / rollback / clear-secret send expectedCurrentValue query param and map 409 (#9905)", async () => {
    const fetchMock = vi.fn(async () => jsonResponse(PORT_ENTRY, 200));
    vi.stubGlobal("fetch", fetchMock);

    await resetConfigurationCatalogEntry("bindPort", "v1.reset-token");
    expect(String(fetchMock.mock.calls[0][0])).toContain(
      "/configcatalog/bindPort/reset?expectedCurrentValue=v1.reset-token",
    );

    await rollbackConfigurationCatalogEntry(
      "bindPort",
      "server.properties.bak.20260101000000000",
      "v1.rollback-token",
    );
    const rollbackUrl = String(fetchMock.mock.calls[1][0]);
    expect(rollbackUrl).toContain("/configcatalog/bindPort/rollback?");
    expect(rollbackUrl).toContain("backupId=server.properties.bak.20260101000000000");
    expect(rollbackUrl).toContain("expectedCurrentValue=v1.rollback-token");

    await clearConfigurationCatalogSecret("auth.mail.password", "v1.secret-token");
    expect(String(fetchMock.mock.calls[2][0])).toContain(
      "/configcatalog/auth.mail.password/clear-secret?expectedCurrentValue=v1.secret-token",
    );

    // Legacy calls omit the query param entirely.
    await resetConfigurationCatalogEntry("bindPort");
    expect(String(fetchMock.mock.calls[3][0])).toBe(
      String(fetchMock.mock.calls[0][0]).split("?")[0],
    );
    await rollbackConfigurationCatalogEntry("bindPort");
    expect(String(fetchMock.mock.calls[4][0])).not.toContain("?");
    await clearConfigurationCatalogSecret("auth.mail.password");
    expect(String(fetchMock.mock.calls[5][0])).not.toContain("?");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ message: "stale value" }, 409)),
    );
    await expect(resetConfigurationCatalogEntry("bindPort", "v1.stale")).rejects.toBeInstanceOf(
      ConfigurationCatalogConflictError,
    );
    await expect(
      rollbackConfigurationCatalogEntry("bindPort", undefined, "v1.stale"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogConflictError);
    await expect(
      clearConfigurationCatalogSecret("auth.mail.password", "v1.stale"),
    ).rejects.toBeInstanceOf(ConfigurationCatalogConflictError);
  });
});
