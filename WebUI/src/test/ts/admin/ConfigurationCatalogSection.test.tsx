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

import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationCatalogSection } from "../../../main/ts/admin/configuration/ConfigurationCatalogSection";
import * as configApi from "../../../main/ts/api/configcatalog";
import {
  ConfigurationCatalogConflictError,
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogNotFoundError,
  ConfigurationCatalogValidationError,
} from "../../../main/ts/api/configcatalog";
import type { ConfigurationCatalogFacets } from "../../../main/ts/api/configcatalog";

vi.mock("../../../main/ts/api/configcatalog", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/configcatalog")
  >("../../../main/ts/api/configcatalog");
  return {
    ...actual,
    listConfigurationCatalog: vi.fn(),
    getConfigurationCatalogFacets: vi.fn(),
    getConfigurationCatalogEntry: vi.fn(),
    updateConfigurationCatalogEntry: vi.fn(),
    rollbackConfigurationCatalogEntry: vi.fn(),
    getConfigurationCatalogRollbackDiff: vi.fn(),
    getConfigurationCatalogBackupCompare: vi.fn(),
    exportConfigurationCatalogBackup: vi.fn(),
    resetConfigurationCatalogEntry: vi.fn(),
    bulkResetConfigurationCatalog: vi.fn(),
    listConfigurationCatalogHistory: vi.fn(),
    listConfigurationCatalogAudit: vi.fn(),
    getConfigurationCatalogAuditStats: vi.fn(),
    exportConfigurationCatalogAudit: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
    importConfigurationCatalog: vi.fn(),
    importConfigurationCatalogCsv: vi.fn(),
    importConfigurationCatalogProperties: vi.fn(),
    listConfigurationCatalogPendingRestarts: vi.fn(),
    clearConfigurationCatalogPendingRestarts: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedFacets = vi.mocked(configApi.getConfigurationCatalogFacets);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);
const mockedUpdate = vi.mocked(configApi.updateConfigurationCatalogEntry);
const mockedRollback = vi.mocked(configApi.rollbackConfigurationCatalogEntry);
const mockedRollbackDiff = vi.mocked(configApi.getConfigurationCatalogRollbackDiff);
const mockedBackupCompare = vi.mocked(configApi.getConfigurationCatalogBackupCompare);
const mockedBackupExport = vi.mocked(configApi.exportConfigurationCatalogBackup);

/** Resolved snapshot id the default preview mock reports (#9702). */
const ROLLBACK_DIFF_BACKUP_ID = "server.properties.bak.20260101000000000";

/**
 * Click Save and confirm the pre-save confirmation dialog when the edit is high-impact
 * (#9821: restart-required, secret rotation, or paired-constraint change). Low-impact
 * live-reload edits save in one click with no dialog, so the confirm click is conditional.
 */
async function confirmSaveDialogIfPresent(): Promise<void> {
  // Classification may await a filter-excluded paired-sibling fetch (#9821); let the
  // async continuation settle before checking for the confirmation dialog.
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
  const confirmOk = screen.queryByTestId("config-save-confirm-ok");
  if (confirmOk) {
    fireEvent.click(confirmOk);
  }
}

async function clickSaveAndConfirm(): Promise<void> {
  fireEvent.click(screen.getByTestId("config-save-button"));
  await confirmSaveDialogIfPresent();
}

/**
 * Click Overwrite in the 409 conflict banner and confirm the pre-save dialog when the
 * retried draft is high-impact (#9821). Low-impact overwrite retries run immediately.
 */
async function clickOverwriteAndConfirm(): Promise<void> {
  fireEvent.click(screen.getByTestId("config-conflict-overwrite"));
  await confirmSaveDialogIfPresent();
}

/** Default file-wide rollback preview (#9702): echoes the requested backupId (latest when blank). */
function rollbackDiffFor(key: string, backupId?: string) {
  return {
    key,
    sourceFile: "server.properties",
    backupId: backupId?.trim() ? backupId.trim() : ROLLBACK_DIFF_BACKUP_ID,
    timestamp: "2026-01-01T00:00:00Z",
    changedCount: 1,
    siblingChangedCount: 0,
    rows: [
      {
        key,
        sourceFile: "server.properties",
        currentValue: "8080",
        backupValue: "9992",
        secret: false,
        restartRequired: true,
      },
    ],
  };
}

/** Confirm the #9702 rollback dialog that a rollback click opens (preview is async). */
async function confirmRollbackDialog() {
  fireEvent.click(await screen.findByTestId("config-rollback-confirm-ok"));
}
const mockedReset = vi.mocked(configApi.resetConfigurationCatalogEntry);
const mockedBulkReset = vi.mocked(configApi.bulkResetConfigurationCatalog);
const mockedHistory = vi.mocked(configApi.listConfigurationCatalogHistory);
const mockedAudit = vi.mocked(configApi.listConfigurationCatalogAudit);
const mockedAuditExport = vi.mocked(configApi.exportConfigurationCatalogAudit);
const mockedAuditStats = vi.mocked(configApi.getConfigurationCatalogAuditStats);
const mockedExport = vi.mocked(configApi.exportRedactedConfigurationCatalog);
const mockedImport = vi.mocked(configApi.importConfigurationCatalog);
const mockedImportProperties = vi.mocked(configApi.importConfigurationCatalogProperties);
const mockedImportCsv = vi.mocked(configApi.importConfigurationCatalogCsv);
const mockedPendingRestarts = vi.mocked(configApi.listConfigurationCatalogPendingRestarts);
const mockedClearPendingRestarts = vi.mocked(
  configApi.clearConfigurationCatalogPendingRestarts,
);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const PORT = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "8080",
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

const CONSOLE_COLUMNS = {
  key: "consoleColumns",
  displayName: "Console columns",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "110",
  currentValue: "110",
  secret: false,
  restartRequired: false,
  visibility: "DEVELOPER",
  modifiedFromDefault: false,
};

const MAIL_SECRET = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  description: "SMTP password",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
};

/**
 * Server-driven facets fixture (#9482): the full catalog facet set the server returns for an
 * Admin. Tests override this to prove new backend categories/sources surface with no TS edits.
 */
const DEFAULT_FACETS = {
  categories: [
    "Server",
    "Threading",
    "Logging",
    "Security",
    "Publishing",
    "Assembly",
    "Import",
    "Licensing",
    "Session",
    "Search",
    "Cache",
    "Diagnostics",
    "Datasources",
    "HTTP/TLS",
    "JVM",
    "Shutdown",
    "Outbound",
    "Audit",
    "ObjectStore",
    "Auth",
    "Tomcat",
    "Messaging",
  ],
  sourceFiles: [
    "server.properties",
    "config.xml",
    "log4j2.xml",
    "perc-datasources.properties",
    "perc-datasources.xml",
    "perc-ds.properties",
    "perc-ds.xml",
    "installation.properties",
    "perc-ssl.xml",
    "jvm.ini",
    "perc.ini",
    "shutdown.ini",
    "allowedUrls.properties",
    "blockedUrls.properties",
    "proxy-config.xml",
    "delivery-servers.xml",
    "audit-log.properties",
    "perc-auditlog.conf",
    "rxlogger.properties",
    "objectstore.properties",
    "authtypes.properties",
    "perc-catalina.properties",
    "perc-security.properties",
    "caching-log4j2.xml",
    "comments-log4j2.xml",
    "feeds-log4j2.xml",
    "forms-log4j2.xml",
    "membership-log4j2.xml",
    "metadata-log4j2.xml",
    "polls-log4j2.xml",
    "catalina.properties",
    "context.xml",
    "server.xml",
    "log4j2-tomcat.xml",
    "rxrepository.properties",
    "startupProcessManager.properties",
    "tika-config.xml",
    "featureset.xml",
    "stylesheetCleanupFilter.xml",
    "sys_createTranslations.properties",
    "contentconnector.xml",
    "broker.xml",
    "perc-mq.xml",
    "jetty-rewrite.xml",
    "login.conf",
    "perc-logging.ini",
    "dts-realm.properties",
    "dts-realm.xml",
    "tomcat-users.xml",
    "addThumbnailURL.properties",
    "RequestHandlers.xml",
    "activeassembly.xml",
    "agentmanager.xml",
    "compare.xml",
    "globaltemplates.xml",
    "jobhandler.xml",
    "storedActions.xml",
    "webservices.xml",
    "mimemap.properties",
    "sys_PackageConfiguration.xml",
    "sys_DependencyMap.xml",
    "sys_library_loader.xml",
    "csmaps.xml",
    "rw_processes.xml",
    "sys_processes.xml",
    "perc-context.properties",
    "perc-form-processor.properties",
    "perc-email.properties",
    "perc-membership-services.properties",
    "cacheManage.properties",
    "perc-metadata-services.properties",
    "perc-polls-services.properties",
    "perc-encryption.properties",
    "perc-secured-sections.properties",
  ],
  total: 3,
  modifiedCount: 1,
  pendingRestartCount: 0,
  readOnlyCount: 1,
  writableCount: 2,
  inMemoryDriftCount: 0,
  secretCount: 0,
  restartRequiredCount: 0,
  types: [],
  canEdit: true,
};

describe("ConfigurationCatalogSection (#9029 Slice 1)", () => {
  beforeEach(() => {
    // #9795: the section mirrors browse state into the address bar; reset the
    // jsdom URL so no test inherits a previous test's deep-link params.
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(DEFAULT_FACETS);
    // #9702: rollback clicks preview first; default to a one-key diff echoing the request.
    mockedRollbackDiff.mockImplementation(async (key, backupId) =>
      rollbackDiffFor(key, backupId),
    );
    // #9796: default snapshot comparison echoes the requested ids with one changed row.
    mockedBackupCompare.mockImplementation(async (key, fromBackupId, toBackupId) => ({
      key,
      sourceFile: "server.properties",
      fromBackupId,
      toBackupId,
      fromTimestamp: "2026-01-01T00:00:00Z",
      toTimestamp: "2026-01-02T00:00:00Z",
      changedCount: 1,
      rows: [
        {
          key,
          sourceFile: "server.properties",
          fromValue: "9992",
          toValue: "8080",
          secret: false,
          restartRequired: true,
        },
      ],
    }));
    mockedBackupExport.mockResolvedValue({
      filename: "configuration-catalog-backup-server.properties.bak.20260101000000000.json",
      format: "json",
      json: "{}",
      text: "{}",
      payload: { entries: [PORT] },
      entryCount: 1,
    });
  });

  it("renders rows with restart indicator and masked secret (never raw)", async () => {
    mockedList.mockResolvedValue([PORT, MAIL_SECRET]);
    render(<ConfigurationCatalogSection />);

    expect(await screen.findByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("8080");
    expect(screen.getByTestId("config-restart-bindPort").textContent).toMatch(/Restart required/);
    // Secret cell is exactly the mask — a raw value could never render here.
    expect(screen.getByTestId("config-current-auth.mail.password").textContent?.trim()).toBe(
      "********",
    );
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "s3cr3t",
    );
  });

  it("inspect loads the detail endpoint and shows restart + secret state", async () => {
    mockedList.mockResolvedValue([MAIL_SECRET]);
    mockedGet.mockResolvedValue(MAIL_SECRET);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.mail.password"));

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("********"),
    );
    expect(mockedGet).toHaveBeenCalledWith("auth.mail.password");
    expect(screen.getByTestId("config-detail-secret").textContent).toMatch(/Configured \(masked\)/);
    expect(screen.getByTestId("config-detail").textContent).toMatch(/Restart required/);
  });

  it("refresh applies search/category/source filters to the server query", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Server" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "server.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "bind",
        category: "Server",
        sourceFile: "server.properties",
      }),
    );
  });

  it("offers the CMS Jetty runtime source files and Messaging category filters (#9398)", async () => {
    mockedList.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-source-filter");

    for (const source of [
      "broker.xml",
      "perc-mq.xml",
      "jetty-rewrite.xml",
      "login.conf",
      "perc-logging.ini",
    ]) {
      expect(
        screen
          .getByTestId("config-source-filter")
          .querySelector(`option[value="${source}"]`),
      ).not.toBeNull();
    }
    expect(
      screen
        .getByTestId("config-category-filter")
        .querySelector('option[value="Messaging"]'),
    ).not.toBeNull();

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Messaging" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "broker.xml" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: "Messaging",
        sourceFile: "broker.xml",
      }),
    );
  });

  it("offers the DTS realm and system-config routing source files (#9399)", async () => {
    mockedList.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-source-filter");

    for (const source of [
      "dts-realm.properties",
      "dts-realm.xml",
      "tomcat-users.xml",
      "addThumbnailURL.properties",
      "RequestHandlers.xml",
      "activeassembly.xml",
      "agentmanager.xml",
      "compare.xml",
      "globaltemplates.xml",
      "jobhandler.xml",
      "storedActions.xml",
      "webservices.xml",
      "mimemap.properties",
      "sys_PackageConfiguration.xml",
      "sys_DependencyMap.xml",
      "sys_library_loader.xml",
      "csmaps.xml",
      "rw_processes.xml",
      "sys_processes.xml",
    ]) {
      expect(
        screen
          .getByTestId("config-source-filter")
          .querySelector(`option[value="${source}"]`),
      ).not.toBeNull();
    }

    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "tomcat-users.xml" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: undefined,
        sourceFile: "tomcat-users.xml",
      }),
    );
  });

  it("offers the DTS/secure webapp source files (#9480)", async () => {
    mockedList.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-source-filter");

    for (const source of [
      "perc-context.properties",
      "perc-form-processor.properties",
      "perc-email.properties",
      "perc-membership-services.properties",
      "cacheManage.properties",
      "perc-metadata-services.properties",
      "perc-polls-services.properties",
      "perc-encryption.properties",
      "perc-secured-sections.properties",
    ]) {
      expect(
        screen
          .getByTestId("config-source-filter")
          .querySelector(`option[value="${source}"]`),
      ).not.toBeNull();
    }

    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "perc-secured-sections.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));

    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: undefined,
        sourceFile: "perc-secured-sections.properties",
      }),
    );
  });

  it("modified-from-default filter narrows visible rows client-side", async () => {
    mockedList.mockResolvedValue([
      PORT,
      { ...PORT, key: "requestTimeMax", currentValue: "60", modifiedFromDefault: false },
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-requestTimeMax");

    fireEvent.click(screen.getByTestId("config-modified-only"));
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.queryByTestId("config-row-requestTimeMax")).toBeNull();
  });

  it("empty result shows the empty state, not an error", async () => {
    mockedList.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-catalog-empty")).toBeDefined();
    expect(screen.queryByTestId("config-catalog-error")).toBeNull();
  });

  it("Show access pills narrow rows to read-only or writable entries (#9358)", async () => {
    const readonlyProbe = { ...PORT, key: "readonlyProbe", readOnly: true };
    const pendingProbe = { ...PORT, key: "pendingProbe", pendingRestart: true };
    mockedList.mockResolvedValue([PORT, readonlyProbe, pendingProbe]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-readonlyProbe");

    // All is the default pressed pill and every row shows.
    expect(screen.getByTestId("config-access-all").getAttribute("aria-pressed")).toBe("true");
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();

    fireEvent.click(screen.getByTestId("config-access-readonly"));
    expect(screen.getByTestId("config-access-readonly").getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(screen.getByTestId("config-access-all").getAttribute("aria-pressed")).toBe("false");
    expect(screen.getByTestId("config-row-readonlyProbe")).toBeDefined();
    expect(screen.queryByTestId("config-row-bindPort")).toBeNull();
    expect(screen.queryByTestId("config-row-pendingProbe")).toBeNull();

    // Writable keeps editable rows (absent readOnly counts as writable).
    fireEvent.click(screen.getByTestId("config-access-writable"));
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.getByTestId("config-row-pendingProbe")).toBeDefined();
    expect(screen.queryByTestId("config-row-readonlyProbe")).toBeNull();

    fireEvent.click(screen.getByTestId("config-access-all"));
    expect(screen.getByTestId("config-row-readonlyProbe")).toBeDefined();
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
  });

  it("pending-restart-only toggle narrows rows to pending-restart entries (#9358)", async () => {
    const pendingProbe = { ...PORT, key: "pendingProbe", pendingRestart: true };
    mockedList.mockResolvedValue([PORT, pendingProbe]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-pendingProbe");

    fireEvent.click(screen.getByTestId("config-pending-restart-only"));
    expect(screen.getByTestId("config-row-pendingProbe")).toBeDefined();
    expect(screen.queryByTestId("config-row-bindPort")).toBeNull();

    fireEvent.click(screen.getByTestId("config-pending-restart-only"));
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
  });

  it("clear filters from the empty state resets every filter and reloads (#9358)", async () => {
    const readonlyProbe = { ...PORT, key: "readonlyProbe", readOnly: true };
    mockedList.mockResolvedValue([PORT, readonlyProbe]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-readonlyProbe");

    // Read-only pill + pending-restart-only leaves no rows: empty state offers clear.
    fireEvent.click(screen.getByTestId("config-access-readonly"));
    fireEvent.click(screen.getByTestId("config-pending-restart-only"));
    expect(await screen.findByTestId("config-catalog-empty")).toBeDefined();
    expect(screen.queryByTestId("config-row-readonlyProbe")).toBeNull();

    fireEvent.click(screen.getByTestId("config-empty-clear-filters"));
    await waitFor(() => expect(screen.getByTestId("config-row-bindPort")).toBeDefined());
    expect(screen.getByTestId("config-row-readonlyProbe")).toBeDefined();
    expect(screen.getByTestId("config-access-all").getAttribute("aria-pressed")).toBe("true");
    expect(
      (screen.getByTestId("config-pending-restart-only") as HTMLInputElement).checked,
    ).toBe(false);
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: undefined,
        sourceFile: undefined,
      }),
    );
  });

  it("toolbar clear filters resets draft server filters and client filters (#9358)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Server" },
    });
    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "ADMIN" },
    });
    fireEvent.click(screen.getByTestId("config-modified-only"));
    fireEvent.click(screen.getByTestId("config-access-writable"));
    fireEvent.click(screen.getByTestId("config-pending-restart-only"));

    fireEvent.click(screen.getByTestId("config-clear-filters"));

    await waitFor(() =>
      expect((screen.getByTestId("config-search-input") as HTMLInputElement).value).toBe(""),
    );
    expect((screen.getByTestId("config-category-filter") as HTMLSelectElement).value).toBe("");
    expect((screen.getByTestId("config-visibility-filter") as HTMLSelectElement).value).toBe("");
    expect((screen.getByTestId("config-modified-only") as HTMLInputElement).checked).toBe(false);
    expect(
      (screen.getByTestId("config-pending-restart-only") as HTMLInputElement).checked,
    ).toBe(false);
    expect(screen.getByTestId("config-access-all").getAttribute("aria-pressed")).toBe("true");
    await waitFor(() => expect(screen.getByTestId("config-row-bindPort")).toBeDefined());
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: undefined,
        sourceFile: undefined,
      }),
    );
  });

  it("saving a typed edit updates the detail and raises the pending-restart banner (#9062)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedUpdate.mockResolvedValue({
      ...PORT,
      currentValue: "9090",
      pendingRestart: true,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    await clickSaveAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9090"),
    );
    expect(mockedUpdate).toHaveBeenCalledWith("bindPort", "9090", undefined);
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort");
    expect(screen.getByTestId("config-pending-bindPort").textContent).toMatch(/Pending restart/);
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/saved/);
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9090");
  });

  it("a 409 save shows the conflict banner, keeps the draft, and Reload discards it for the latest value (#9794)", async () => {
    const stalePort = { ...PORT, concurrencyToken: "v1.read-token" };
    const latestPort = {
      ...PORT,
      currentValue: "8081",
      concurrencyToken: "v1.fresh-token",
    };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet
      .mockResolvedValueOnce(stalePort)
      .mockResolvedValue(latestPort);
    mockedUpdate.mockRejectedValue(
      new ConfigurationCatalogConflictError(
        "Configuration value for 'bindPort' changed since it was read (current: 8081).",
      ),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    await clickSaveAndConfirm();

    const banner = await screen.findByTestId("config-edit-conflict");
    expect(banner.textContent).toContain("8081");
    // The save carried the token captured at inspect time, and the draft survived the 409.
    expect(mockedUpdate).toHaveBeenCalledWith("bindPort", "9090", "v1.read-token");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9090");
    expect(screen.queryByTestId("config-edit-error")).toBeNull();

    // Reload: fetch the latest entry, discard the draft, banner clears.
    fireEvent.click(screen.getByTestId("config-conflict-reload"));
    await waitFor(() =>
      expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("8081"),
    );
    expect(screen.queryByTestId("config-edit-conflict")).toBeNull();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8081");
    // Reload must not write anything.
    expect(mockedUpdate).toHaveBeenCalledTimes(1);
  });

  it("conflict Overwrite retries the preserved draft with the fresh token (#9794)", async () => {
    const stalePort = { ...PORT, concurrencyToken: "v1.read-token" };
    const latestPort = {
      ...PORT,
      currentValue: "8081",
      concurrencyToken: "v1.fresh-token",
    };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValueOnce(stalePort).mockResolvedValue(latestPort);
    mockedUpdate
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration value for 'bindPort' changed since it was read (current: 8081).",
        ),
      )
      .mockResolvedValue({ ...latestPort, currentValue: "9090", concurrencyToken: "v1.next" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    await clickSaveAndConfirm();
    await screen.findByTestId("config-edit-conflict");

    await clickOverwriteAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9090"),
    );
    // Overwrite re-read the entry for its fresh token, then retried the SAME draft with it.
    expect(mockedUpdate).toHaveBeenLastCalledWith("bindPort", "9090", "v1.fresh-token");
    expect(mockedUpdate).toHaveBeenCalledTimes(2);
    expect(screen.queryByTestId("config-edit-conflict")).toBeNull();
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/saved/);
  });

  it("conflict Overwrite folds a pending chip draft instead of discarding it (#9794 Codex P2)", async () => {
    const origins = {
      key: "allowedOrigins",
      displayName: "Allowed CORS origins",
      category: "Security",
      sourceFile: "server.properties",
      dataType: "list",
      defaultValue: "*",
      currentValue: "https://example.com",
      secret: false,
      restartRequired: true,
      visibility: "ADMIN",
      modifiedFromDefault: true,
      concurrencyToken: "v1.read-token",
    };
    const latest = {
      ...origins,
      currentValue: "https://example.com,https://other.example.com",
      concurrencyToken: "v1.fresh-token",
    };
    mockedList.mockResolvedValue([origins]);
    mockedGet.mockResolvedValueOnce(origins).mockResolvedValue(latest);
    mockedUpdate
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration value for 'allowedOrigins' changed since it was read (current: https://example.com,https://other.example.com).",
        ),
      )
      .mockResolvedValue({
        ...latest,
        currentValue: "https://example.com,https://new.example.com",
        concurrencyToken: "v1.next",
      });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-allowedOrigins"));
    await screen.findByTestId("config-detail");

    await clickSaveAndConfirm();
    await screen.findByTestId("config-edit-conflict");
    expect(mockedUpdate).toHaveBeenCalledWith(
      "allowedOrigins",
      "https://example.com",
      "v1.read-token",
    );

    // Type a chip entry but do not Add it: Overwrite must fold it in like Save does.
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "https://new.example.com" } });
    await clickOverwriteAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-edit-success").textContent).toMatch(/saved/),
    );
    expect(mockedUpdate).toHaveBeenLastCalledWith(
      "allowedOrigins",
      "https://example.com,https://new.example.com",
      "v1.fresh-token",
    );
    expect(screen.queryByTestId("config-edit-conflict")).toBeNull();
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe("");
  });

  it("a successful reset after a 409 clears the stale conflict banner (#9794 Codex P2)", async () => {
    const stalePort = { ...PORT, concurrencyToken: "v1.read-token" };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValue(stalePort);
    mockedUpdate.mockRejectedValue(
      new ConfigurationCatalogConflictError(
        "Configuration value for 'bindPort' changed since it was read (current: 8081).",
      ),
    );
    mockedReset.mockResolvedValue({
      ...PORT,
      currentValue: "9992",
      modifiedFromDefault: false,
      concurrencyToken: "v1.after-reset",
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    await clickSaveAndConfirm();
    await screen.findByTestId("config-edit-conflict");

    // Reset succeeds against the server's latest state and installs the reset entry:
    // the banner (and its now-replaced draft) must not linger.
    fireEvent.click(screen.getByTestId("config-reset-button"));
    await screen.findByTestId("config-reset-confirm");
    fireEvent.click(screen.getByTestId("config-reset-confirm-ok"));

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    expect(screen.queryByTestId("config-edit-conflict")).toBeNull();
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9992");
  });

  it("durable pending-restart actor and timestamp render in banner, row, and detail (#9189)", async () => {
    const pendingPort = {
      ...PORT,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      restartRequiredSince: "2026-01-01T10:00:00Z",
    };
    mockedList.mockResolvedValue([pendingPort]);
    mockedGet.mockResolvedValue(pendingPort);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    // Banner carries the key plus the durable detail line (actor + timestamp, no value echo).
    const banner = screen.getByTestId("config-pending-restart-banner");
    expect(banner.textContent).toContain("bindPort");
    expect(screen.getByTestId("config-pending-restart-detail-bindPort").textContent).toContain(
      "adminUser",
    );
    expect(screen.getByTestId("config-pending-restart-detail-bindPort").textContent).toContain(
      "2026-01-01T10:00:00Z",
    );
    // Row pending cell carries the same detail.
    expect(screen.getByTestId("config-pending-detail-bindPort").textContent).toContain(
      "adminUser",
    );
    expect(screen.getByTestId("config-pending-detail-bindPort").textContent).toContain(
      "2026-01-01T10:00:00Z",
    );
    expect(screen.getByTestId("config-pending-bindPort").textContent).toMatch(/Pending restart/);

    // Detail panel carries it too.
    fireEvent.click(screen.getByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail-pending-detail").textContent).toContain("adminUser");
    expect(screen.getByTestId("config-detail-pending-detail").textContent).toContain(
      "2026-01-01T10:00:00Z",
    );
  });

  it("saving a restart-required edit shows the server-returned pending detail (#9189)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedUpdate.mockResolvedValue({
      ...PORT,
      currentValue: "9090",
      pendingRestart: true,
      changedBy: "makerAdmin",
      changedAt: "2026-01-02T08:30:00Z",
      restartRequiredSince: "2026-01-02T08:30:00Z",
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });
    await clickSaveAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9090"),
    );
    expect(screen.getByTestId("config-detail-pending-detail").textContent).toContain("makerAdmin");
    expect(screen.getByTestId("config-detail-pending-detail").textContent).toContain(
      "2026-01-02T08:30:00Z",
    );
    expect(screen.getByTestId("config-pending-detail-bindPort").textContent).toContain(
      "makerAdmin",
    );
  });

  it("pending-restart banner expands cluster details with node id, actor, and timestamp (#9704)", async () => {
    const pendingPort = {
      ...PORT,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
      restartRequiredSince: "2026-01-01T10:00:00Z",
    };
    mockedList.mockResolvedValue([pendingPort]);
    mockedPendingRestarts.mockResolvedValue([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-pending-restart-banner");
    const toggle = screen.getByTestId("config-pending-restart-cluster-toggle");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByTestId("config-pending-restart-cluster")).toBeNull();

    fireEvent.click(toggle);
    const row = await screen.findByTestId("config-pending-restart-cluster-row-bindPort");
    expect(mockedPendingRestarts).toHaveBeenCalledTimes(1);
    expect(row.textContent).toContain("node-a");
    expect(row.textContent).toContain("adminUser");
    expect(row.textContent).toContain("2026-01-01T10:00:00Z");
    expect(toggle.getAttribute("aria-expanded")).toBe("true");

    fireEvent.click(toggle);
    expect(screen.queryByTestId("config-pending-restart-cluster")).toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("Admin clears a stale pending-restart entry only after in-app confirmation (#9704)", async () => {
    const pendingPort = {
      ...PORT,
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
    };
    mockedList.mockResolvedValueOnce([pendingPort]).mockResolvedValue([]);
    mockedPendingRestarts.mockResolvedValue([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);
    mockedClearPendingRestarts.mockResolvedValue({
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
      remainingCount: 0,
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-pending-restart-banner");
    fireEvent.click(screen.getByTestId("config-pending-restart-cluster-toggle"));
    fireEvent.click(await screen.findByTestId("config-pending-restart-clear-bindPort"));

    const dialog = await screen.findByTestId("config-pending-clear-confirm");
    expect(dialog.textContent).toContain("bindPort");
    expect(dialog.textContent).toContain("node-a");
    expect(document.activeElement).toBe(
      screen.getByTestId("config-pending-clear-confirm-cancel"),
    );
    fireEvent.click(screen.getByTestId("config-pending-clear-confirm-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("config-pending-clear-confirm")).toBeNull(),
    );
    expect(mockedClearPendingRestarts).not.toHaveBeenCalled();
    expect(screen.getByTestId("config-pending-restart-banner")).toBeDefined();

    fireEvent.click(screen.getByTestId("config-pending-restart-clear-bindPort"));
    await screen.findByTestId("config-pending-clear-confirm");
    fireEvent.click(screen.getByTestId("config-pending-clear-confirm-ok"));
    await waitFor(() =>
      expect(mockedClearPendingRestarts).toHaveBeenCalledWith({ keys: ["bindPort"] }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("config-pending-restart-banner")).toBeNull(),
    );
  });

  it("Designer read-only mode shows cluster details but no clear action (#9704)", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    const pendingPort = {
      ...PORT,
      visibility: "DEVELOPER",
      pendingRestart: true,
      changedBy: "adminUser",
      changedAt: "2026-01-01T10:00:00Z",
    };
    mockedList.mockResolvedValue([pendingPort]);
    mockedPendingRestarts.mockResolvedValue([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-pending-restart-banner");
    fireEvent.click(screen.getByTestId("config-pending-restart-cluster-toggle"));
    const row = await screen.findByTestId("config-pending-restart-cluster-row-bindPort");
    expect(row.textContent).toContain("node-a");
    expect(screen.queryByTestId("config-pending-restart-clear-bindPort")).toBeNull();
  });

  it("server validation error (400) surfaces inline and the detail value is unchanged", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedUpdate.mockRejectedValue(
      new ConfigurationCatalogValidationError(
        "Invalid value for 'bindPort': must be a port number between 1 and 65535",
      ),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "70000" } });
    await clickSaveAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-edit-error").textContent).toMatch(/Invalid value/),
    );
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
    expect(screen.queryByTestId("config-pending-restart-banner")).toBeNull();
  });

  it("secret editor starts blank with the keep-stored hint and saves blank as keep", async () => {
    mockedList.mockResolvedValue([MAIL_SECRET]);
    mockedGet.mockResolvedValue(MAIL_SECRET);
    mockedUpdate.mockResolvedValue(MAIL_SECRET);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.mail.password"));
    await screen.findByTestId("config-detail");

    const input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    expect(input.value).toBe("");
    expect(input.type).toBe("password");
    expect(screen.getByTestId("config-secret-keep-hint").textContent).toMatch(/keep/i);

    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("********"),
    );
    expect(mockedUpdate).toHaveBeenCalledWith("auth.mail.password", "", undefined);
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain("s3cr3t");
  });

  it("rollback restores the detail value from the backup", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedRollback.mockResolvedValue({ ...PORT, currentValue: "9992", pendingRestart: true });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    // #9702: confirming rolls back to the exact snapshot the preview resolved.
    expect(mockedRollback).toHaveBeenCalledWith(
      "bindPort",
      ROLLBACK_DIFF_BACKUP_ID,
      undefined,
    );
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Rolled back/);
  });

  it("rollback previews the masked affected-keys table and Cancel makes zero writes (#9702)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedRollback.mockResolvedValue({ ...PORT, currentValue: "9992", pendingRestart: true });
    mockedRollbackDiff.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: ROLLBACK_DIFF_BACKUP_ID,
      timestamp: "2026-01-01T00:00:00Z",
      changedCount: 3,
      siblingChangedCount: 2,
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
          key: "requireHTTPS",
          sourceFile: "server.properties",
          currentValue: "true",
          backupValue: "false",
          secret: false,
          restartRequired: true,
        },
        {
          key: "auth.mail.password",
          sourceFile: "server.properties",
          currentValue: "********",
          backupValue: "********",
          secret: true,
          restartRequired: true,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-rollback-button"));

    // The dialog previews every key the file restore would revert, secrets masked, and warns
    // that sibling keys revert too — before any rollback API write runs.
    const dialog = await screen.findByTestId("config-rollback-confirm");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(screen.getByTestId("config-rollback-confirm-body").textContent).toMatch(/server\.properties/);
    expect(screen.getByTestId("config-rollback-confirm-siblings").textContent).toMatch(/2 sibling/);
    const table = screen.getByTestId("config-rollback-diff-table");
    expect(table.textContent).toContain("bindPort");
    expect(table.textContent).toContain("requireHTTPS");
    expect(table.textContent).toContain("8080");
    expect(table.textContent).toContain("9992");
    expect(screen.getByTestId("config-rollback-diff-row-auth.mail.password").textContent).toContain(
      "********",
    );
    expect(mockedRollback).not.toHaveBeenCalled();
    // Focus lands on Cancel so an accidental Enter cannot roll back.
    expect(document.activeElement).toBe(screen.getByTestId("config-rollback-confirm-cancel"));

    // Cancel: zero writes, dialog gone, detail and value untouched.
    fireEvent.click(screen.getByTestId("config-rollback-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("config-rollback-confirm")).toBeNull());
    expect(mockedRollback).not.toHaveBeenCalled();
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");

    // Re-open and confirm: exactly the previewed snapshot is rolled back.
    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await screen.findByTestId("config-rollback-confirm");
    fireEvent.click(screen.getByTestId("config-rollback-confirm-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    expect(mockedRollback).toHaveBeenCalledTimes(1);
    expect(mockedRollback).toHaveBeenCalledWith(
      "bindPort",
      ROLLBACK_DIFF_BACKUP_ID,
      undefined,
    );
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Rolled back/);
  });

  it("file-wide rollback refreshes sibling catalog rows without a manual reload (#9702)", async () => {
    const siblingStale = { ...CONSOLE_COLUMNS, currentValue: "115", modifiedFromDefault: true };
    const siblingRestored = { ...CONSOLE_COLUMNS, currentValue: "110", modifiedFromDefault: false };
    const portRestored = { ...PORT, currentValue: "9992", modifiedFromDefault: true };
    // Initial browse shows the pre-rollback sibling value; the post-rollback
    // reload must surface the restored sibling row on its own.
    mockedList
      .mockResolvedValueOnce([PORT, siblingStale])
      .mockResolvedValue([portRestored, siblingRestored]);
    mockedGet.mockResolvedValue(PORT);
    mockedRollback.mockResolvedValue({ ...portRestored, pendingRestart: true });
    mockedRollbackDiff.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: ROLLBACK_DIFF_BACKUP_ID,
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
          key: "consoleColumns",
          sourceFile: "server.properties",
          currentValue: "115",
          backupValue: "110",
          secret: false,
          restartRequired: false,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-row-consoleColumns")).toBeDefined();
    expect(screen.getByTestId("config-current-consoleColumns").textContent?.trim()).toBe("115");

    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await confirmRollbackDialog();

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    // Sibling row reflects the restored value immediately (no Refresh click).
    await waitFor(() =>
      expect(screen.getByTestId("config-current-consoleColumns").textContent?.trim()).toBe("110"),
    );
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9992");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9992");
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Rolled back/);
  });

  it("rollback refreshes a stale sibling editor opened during the rollback (#9702)", async () => {
    const siblingStale = { ...CONSOLE_COLUMNS, currentValue: "115", modifiedFromDefault: true };
    const siblingRestored = { ...CONSOLE_COLUMNS, currentValue: "110", modifiedFromDefault: false };
    const portRestored = { ...PORT, currentValue: "9992", modifiedFromDefault: true };
    const pendingRollback = deferred<
      Awaited<ReturnType<typeof configApi.rollbackConfigurationCatalogEntry>>
    >();
    mockedList
      .mockResolvedValueOnce([PORT, siblingStale])
      .mockResolvedValue([portRestored, siblingRestored]);
    // bindPort inspect, then the sibling inspect during the rollback flight
    // (pre-rollback snapshot), then the post-rollback refetch (restored).
    mockedGet
      .mockResolvedValueOnce(PORT)
      .mockResolvedValueOnce(siblingStale)
      .mockResolvedValue(siblingRestored);
    mockedRollback.mockImplementation(() => pendingRollback.promise);
    mockedUpdate.mockResolvedValue(siblingRestored);
    mockedRollbackDiff.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: ROLLBACK_DIFF_BACKUP_ID,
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
          key: "consoleColumns",
          sourceFile: "server.properties",
          currentValue: "115",
          backupValue: "110",
          secret: false,
          restartRequired: false,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled,
      ).toBe(true),
    );

    // Inspect the sibling while the rollback is still in flight: its editor
    // holds the pre-rollback snapshot, and a stale edit is typed into it.
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("115"),
    );
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "120" } });

    await act(async () => {
      pendingRollback.resolve({ ...portRestored, pendingRestart: true });
    });

    // The open sibling editor is reconciled to the restored value; the stale
    // typed value cannot survive into a Save.
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    await waitFor(() =>
      expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("110"),
    );
    expect(screen.getByTestId("config-detail-current").textContent).not.toContain("115");
    expect(screen.getByTestId("config-current-consoleColumns").textContent?.trim()).toBe("110");
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9992");
    await waitFor(() =>
      expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(
        false,
      ),
    );
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalled());
    expect(mockedUpdate).toHaveBeenCalledWith("consoleColumns", "110", undefined);
    expect(mockedUpdate).not.toHaveBeenCalledWith("consoleColumns", "120");
  });

  it("Escape cancels the rollback confirmation with zero writes and keeps the detail (#9702)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    const rollbackButton = screen.getByTestId("config-rollback-button") as HTMLButtonElement;
    rollbackButton.focus();
    fireEvent.click(rollbackButton);
    await screen.findByTestId("config-rollback-confirm");

    fireEvent.keyDown(window, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("config-rollback-confirm")).toBeNull());
    expect(mockedRollback).not.toHaveBeenCalled();
    // The panel Escape handler stayed suspended behind the modal: the detail survives.
    expect(screen.getByTestId("config-detail")).toBeDefined();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
  });

  it("disables writes while the rollback preview loads, then re-enables on Cancel (#9702)", async () => {
    const pendingDiff = deferred<ReturnType<typeof rollbackDiffFor>>();
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedRollbackDiff.mockImplementationOnce(() => pendingDiff.promise);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-rollback-button"));
    const saveButton = screen.getByTestId("config-save-button") as HTMLButtonElement;
    const rollbackButton = screen.getByTestId("config-rollback-button") as HTMLButtonElement;
    await waitFor(() => expect(saveButton.disabled).toBe(true));
    expect(rollbackButton.disabled).toBe(true);
    expect(screen.queryByTestId("config-rollback-confirm")).toBeNull();
    expect(mockedRollback).not.toHaveBeenCalled();

    await act(async () => {
      pendingDiff.resolve(rollbackDiffFor("bindPort"));
    });
    await screen.findByTestId("config-rollback-confirm");
    fireEvent.click(screen.getByTestId("config-rollback-confirm-cancel"));
    await waitFor(() => expect(screen.queryByTestId("config-rollback-confirm")).toBeNull());
    await waitFor(() => expect(saveButton.disabled).toBe(false));
    expect(mockedRollback).not.toHaveBeenCalled();
  });

  it("sets scope=col on the select-all header (#9702)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    expect(screen.getByTestId("config-select-all-header").getAttribute("scope")).toBe("col");
  });

  it("reset to default confirms in-app first, then restores the shipped default (#9481, #9560)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedReset.mockResolvedValue({
      ...PORT,
      currentValue: "9992",
      modifiedFromDefault: false,
      pendingRestart: true,
    });
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      // PORT is modified from default (8080 vs 9992), so reset is enabled.
      const resetButton = screen.getByTestId("config-reset-button") as HTMLButtonElement;
      expect(resetButton.disabled).toBe(false);
      fireEvent.click(resetButton);

      // #9560: the shared Admin in-app dialog opens (no native window.confirm).
      const dialog = await screen.findByTestId("config-reset-confirm");
      expect(dialog.getAttribute("role")).toBe("dialog");
      expect(screen.getByTestId("config-reset-confirm-body").textContent).toContain("bindPort");
      expect(mockedReset).not.toHaveBeenCalled();
      // Focus lands on Cancel so an accidental Enter cannot confirm; focus
      // restoration to the opener is owned by ExplorerConfirmDialog.
      expect(document.activeElement).toBe(screen.getByTestId("config-reset-confirm-cancel"));

      fireEvent.click(screen.getByTestId("config-reset-confirm-ok"));

      await waitFor(() =>
        expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      expect(screen.queryByTestId("config-reset-confirm")).toBeNull();
      expect(mockedReset).toHaveBeenCalledWith("bindPort", undefined);
      expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Reset to the shipped/);
      // After the reset the entry is back at its default, so the button disables again.
      expect((screen.getByTestId("config-reset-button") as HTMLButtonElement).disabled).toBe(true);
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("declining the reset confirmation sends no request (#9481, #9560)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      fireEvent.click(screen.getByTestId("config-reset-button"));
      await screen.findByTestId("config-reset-confirm");
      fireEvent.click(screen.getByTestId("config-reset-confirm-cancel"));

      await waitFor(() =>
        expect(screen.queryByTestId("config-reset-confirm")).toBeNull(),
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      expect(mockedReset).not.toHaveBeenCalled();
      expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("Escape aborts the reset confirmation without calling the reset API (#9560)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      // Real clicks focus the opener first (jsdom fireEvent.click does not), so
      // focus it explicitly to exercise the dialog's focus-restoration path.
      const resetButton = screen.getByTestId("config-reset-button") as HTMLButtonElement;
      resetButton.focus();
      fireEvent.click(resetButton);
      await screen.findByTestId("config-reset-confirm");

      fireEvent.keyDown(window, { key: "Escape" });

      await waitFor(() =>
        expect(screen.queryByTestId("config-reset-confirm")).toBeNull(),
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      expect(mockedReset).not.toHaveBeenCalled();
      expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
      // Focus restored to the reset opener after Escape-cancel.
      expect(document.activeElement).toBe(screen.getByTestId("config-reset-button"));
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("Escape from the focused Cancel button cancels only the reset dialog, detail panel stays (#9560)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    const nativeConfirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      const resetButton = screen.getByTestId("config-reset-button") as HTMLButtonElement;
      resetButton.focus();
      fireEvent.click(resetButton);
      await screen.findByTestId("config-reset-confirm");
      const cancelButton = screen.getByTestId("config-reset-confirm-cancel");
      expect(document.activeElement).toBe(cancelButton);

      // Regression (#9560 round 2): a real Escape keydown originates at the
      // focused Cancel button and bubbles through document (panel handler)
      // to window (dialog handler). Dispatching only on window masks the
      // double-dismiss, so dispatch from the button itself.
      fireEvent.keyDown(cancelButton, { key: "Escape" });

      await waitFor(() =>
        expect(screen.queryByTestId("config-reset-confirm")).toBeNull(),
      );
      expect(mockedReset).not.toHaveBeenCalled();
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      // The detail panel underneath must remain open.
      expect(screen.getByTestId("config-detail")).toBeDefined();
      expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
      expect(document.activeElement).toBe(screen.getByTestId("config-reset-button"));
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("Escape from the focused Cancel button with dirty edits opens no native discard confirm, panel stays (#9560)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    const nativeConfirmSpy = vi.spyOn(window, "confirm").mockReturnValue(true);
    try {
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      // Dirty the detail editor so an ungated panel Escape handler would
      // fire the native unsaved-changes confirm behind the modal.
      fireEvent.change(screen.getByTestId("config-edit-input"), {
        target: { value: "9090" },
      });

      const resetButton = screen.getByTestId("config-reset-button") as HTMLButtonElement;
      resetButton.focus();
      fireEvent.click(resetButton);
      await screen.findByTestId("config-reset-confirm");
      const cancelButton = screen.getByTestId("config-reset-confirm-cancel");
      expect(document.activeElement).toBe(cancelButton);

      fireEvent.keyDown(cancelButton, { key: "Escape" });

      await waitFor(() =>
        expect(screen.queryByTestId("config-reset-confirm")).toBeNull(),
      );
      expect(mockedReset).not.toHaveBeenCalled();
      expect(nativeConfirmSpy).not.toHaveBeenCalledWith(
        expect.stringContaining("Unsaved Changes Question"),
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      // Detail panel and the unsaved edit both survive cancelling the reset.
      expect(screen.getByTestId("config-detail")).toBeDefined();
      expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe(
        "9090",
      );
      expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("a reset confirmed after inspecting another key does not overwrite the new detail (#9560 round 3)", async () => {
    const pendingConsole = deferred<
      Awaited<ReturnType<typeof configApi.getConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation((key) =>
      key === "consoleColumns" ? pendingConsole.promise : Promise.resolve(PORT),
    );
    mockedReset.mockResolvedValue({
      ...PORT,
      currentValue: "9992",
      modifiedFromDefault: false,
      pendingRestart: true,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");

    // Start inspecting B and leave its load pending: A's detail is still
    // shown and its Reset button still enabled (resetEdit captures the
    // inspection generation before awaiting the confirm).
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    fireEvent.click(screen.getByTestId("config-reset-button"));
    await screen.findByTestId("config-reset-confirm");

    // B arrives while A's reset confirm is still open.
    await act(async () => {
      pendingConsole.resolve(CONSOLE_COLUMNS);
    });
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    expect(screen.getByTestId("config-reset-confirm")).toBeDefined();

    fireEvent.click(screen.getByTestId("config-reset-confirm-ok"));

    // A's reset still runs and updates the catalog row, but must not
    // overwrite B's detail/editor or surface A's success in B's panel.
    await waitFor(() => expect(mockedReset).toHaveBeenCalledWith("bindPort", undefined));
    await waitFor(() =>
      expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9992"),
    );
    expect(screen.queryByTestId("config-reset-confirm")).toBeNull();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("110");
    expect(screen.getByTestId("config-detail-current").textContent).not.toContain("9992");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("110");
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
  });

  it("reset is disabled for unmodified and read-only entries (#9481)", async () => {
    const readonlyModified = { ...PORT, key: "readonlyResetProbe", readOnly: true };
    mockedList.mockResolvedValue([CONSOLE_COLUMNS, readonlyModified]);
    mockedGet.mockResolvedValue(CONSOLE_COLUMNS);
    render(<ConfigurationCatalogSection />);

    // Unmodified entry (already at its default): reset disabled.
    fireEvent.click(await screen.findByTestId("config-inspect-consoleColumns"));
    await screen.findByTestId("config-detail");
    expect((screen.getByTestId("config-reset-button") as HTMLButtonElement).disabled).toBe(true);

    // Read-only entry (even though modified-from-default): reset disabled.
    mockedGet.mockResolvedValue(readonlyModified);
    fireEvent.click(screen.getByTestId("config-detail-close"));
    fireEvent.click(await screen.findByTestId("config-inspect-readonlyResetProbe"));
    await screen.findByTestId("config-detail");
    expect((screen.getByTestId("config-reset-button") as HTMLButtonElement).disabled).toBe(true);
    expect(mockedReset).not.toHaveBeenCalled();
  });

  it("bulk reset selection allows only modified writable rows and select-all-visible (#9655)", async () => {
    const secondModified = {
      ...PORT,
      key: "proxyPort",
      displayName: "Proxy port",
      currentValue: "8081",
    };
    const readonlyModified = {
      ...PORT,
      key: "readonlyBulkProbe",
      readOnly: true,
    };
    mockedList.mockResolvedValue([
      PORT,
      secondModified,
      CONSOLE_COLUMNS,
      readonlyModified,
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    const bulkButton = screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement;
    expect(bulkButton.disabled).toBe(true);
    expect(bulkButton.textContent).toContain("Reset selected (0)");
    expect(
      (screen.getByTestId("config-select-consoleColumns") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-select-readonlyBulkProbe") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-select-bindPort") as HTMLInputElement).disabled,
    ).toBe(false);

    const selectAll = screen.getByTestId("config-select-all") as HTMLInputElement;
    fireEvent.click(selectAll);
    expect((screen.getByTestId("config-select-bindPort") as HTMLInputElement).checked).toBe(
      true,
    );
    expect(
      (screen.getByTestId("config-select-proxyPort") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-select-consoleColumns") as HTMLInputElement).checked,
    ).toBe(false);
    expect((screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement).disabled).toBe(
      false,
    );
    expect(screen.getByTestId("config-bulk-reset-button").textContent).toContain(
      "Reset selected (2)",
    );

    // Toggling select-all off clears the selected keys again.
    fireEvent.click(selectAll);
    expect((screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    expect(screen.getByTestId("config-bulk-reset-button").textContent).toContain(
      "Reset selected (1)",
    );
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    expect((screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("bulk reset previews current-to-default diffs, confirms in-app, and applies (#9655)", async () => {
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedBulkReset
      .mockResolvedValueOnce({
        dryRun: true,
        applied: false,
        requestedCount: 1,
        changedCount: 1,
        unchangedCount: 0,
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
        ],
      })
      .mockResolvedValueOnce({
        dryRun: false,
        applied: true,
        requestedCount: 1,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        appliedCount: 1,
        restartRequiredKeys: ["bindPort"],
        backupFileNames: ["server.properties.bak.20260101000000000"],
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "8080",
            defaultValue: "9992",
            status: "CHANGED",
            restartRequired: true,
          },
        ],
      });
    try {
      render(<ConfigurationCatalogSection />);
      await screen.findByTestId("config-row-bindPort");
      fireEvent.click(screen.getByTestId("config-select-bindPort"));
      fireEvent.click(screen.getByTestId("config-bulk-reset-button"));

      expect(await screen.findByTestId("config-bulk-reset-panel")).toBeDefined();
      await waitFor(() =>
        expect(mockedBulkReset).toHaveBeenCalledWith(["bindPort"], true),
      );
      expect(screen.getByTestId("config-bulk-reset-summary").textContent).toContain(
        "1 to reset",
      );
      expect(screen.getByTestId("config-bulk-reset-current-bindPort").textContent).toContain(
        "8080",
      );
      expect(screen.getByTestId("config-bulk-reset-default-bindPort").textContent).toContain(
        "9992",
      );
      expect(screen.getByTestId("config-bulk-reset-status-bindPort").textContent).toContain(
        "CHANGED",
      );
      const applyButton = screen.getByTestId(
        "config-bulk-reset-apply-button",
      ) as HTMLButtonElement;
      expect(applyButton.disabled).toBe(false);

      // Apply asks in-app (no native browser confirm); cancelling sends nothing.
      fireEvent.click(applyButton);
      const confirmDialog = await screen.findByTestId("config-bulk-reset-confirm");
      expect(confirmDialog.getAttribute("role")).toBe("dialog");
      expect(screen.getByTestId("config-bulk-reset-confirm-body").textContent).toContain(
        "1 selected keys",
      );
      expect(mockedBulkReset).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByTestId("config-bulk-reset-confirm-cancel"));
      await waitFor(() =>
        expect(screen.queryByTestId("config-bulk-reset-confirm")).toBeNull(),
      );
      expect(mockedBulkReset).toHaveBeenCalledTimes(1);

      // Confirming applies dryRun=false and refreshes catalog, facets, and pending banner.
      const listCallsBefore = mockedList.mock.calls.length;
      const facetCallsBefore = mockedFacets.mock.calls.length;
      fireEvent.click(screen.getByTestId("config-bulk-reset-apply-button"));
      await screen.findByTestId("config-bulk-reset-confirm");
      fireEvent.click(screen.getByTestId("config-bulk-reset-confirm-ok"));

      await waitFor(() =>
        expect(mockedBulkReset).toHaveBeenCalledWith(["bindPort"], false, undefined),
      );
      expect(await screen.findByTestId("config-bulk-reset-success")).toBeDefined();
      expect(screen.getByTestId("config-bulk-reset-success").textContent).toContain(
        "1 keys reset",
      );
      await waitFor(() => expect(mockedList.mock.calls.length).toBeGreaterThan(listCallsBefore));
      await waitFor(() => expect(mockedFacets.mock.calls.length).toBeGreaterThan(facetCallsBefore));
      expect(await screen.findByTestId("config-pending-restart-banner")).toBeDefined();
      expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
        "bindPort",
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      // Selection cleared after apply.
      expect(
        (screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement).disabled,
      ).toBe(true);
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("bulk reset apply disabled while a competing detail write holds the write lock (#9655)", async () => {
    const pendingSave = deferred<Awaited<ReturnType<typeof configApi.updateConfigurationCatalogEntry>>>();
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedUpdate.mockReturnValueOnce(pendingSave.promise);
    mockedBulkReset.mockResolvedValue({
      dryRun: true,
      applied: false,
      requestedCount: 1,
      changedCount: 1,
      unchangedCount: 0,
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
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    await screen.findByTestId("config-bulk-reset-panel");
    await waitFor(() =>
      expect(mockedBulkReset).toHaveBeenCalledWith(["bindPort"], true),
    );
    const applyButton = screen.getByTestId("config-bulk-reset-apply-button") as HTMLButtonElement;
    expect(applyButton.disabled).toBe(false);

    // Start a detail save (in flight) while the bulk preview panel stays open.
    fireEvent.click(screen.getByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.change(screen.getByTestId("config-edit-input"), {
      target: { value: "9090" },
    });
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalled());
    await waitFor(() => expect(applyButton.disabled).toBe(true));

    // Clicking the disabled Apply button must not call the bulk reset API.
    fireEvent.click(applyButton);
    expect(mockedBulkReset).toHaveBeenCalledTimes(1);

    pendingSave.resolve({ ...PORT, currentValue: "9090" });
    await waitFor(() => expect(applyButton.disabled).toBe(false));
    expect(screen.queryByTestId("config-bulk-reset-confirm")).toBeNull();
  });

  it("import apply and bulk reset share the write lock in both directions (#9655)", async () => {
    const importPreviewResult = {
      dryRun: true,
      applied: false,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      appliedCount: 0,
      restartRequiredKeys: [],
      backupFileNames: [],
      // #9703: the selective Apply selected (N) gate derives from selectable CHANGED rows,
      // so the preview fixture carries the bindPort row the counts summarize.
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "9992",
          proposedValue: "8080",
          status: "CHANGED",
          restartRequired: true,
        },
      ],
    };
    const previewResult = {
      ...importPreviewResult,
      dryRun: false,
      applied: true,
      appliedCount: 1,
    };
    const bulkPreview = {
      dryRun: true,
      applied: false,
      requestedCount: 1,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 0,
      appliedCount: 0,
      restartRequiredKeys: [],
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
      ],
    };
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);

    // Direction 1: an in-flight import apply disables the bulk-reset Apply action.
    const pendingImport = deferred<
      Awaited<ReturnType<typeof configApi.importConfigurationCatalog>>
    >();
    mockedBulkReset.mockResolvedValueOnce(bulkPreview);
    mockedImport
      .mockResolvedValueOnce(importPreviewResult)
      .mockReturnValueOnce(pendingImport.promise);
    const first = render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    await screen.findByTestId("config-bulk-reset-panel");
    await screen.findByTestId("config-bulk-reset-row-bindPort");

    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: '{"entries":[{"key":"bindPort","currentValue":"8080"}]}' },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await waitFor(() => expect(mockedImport).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByTestId("config-import-apply-button"));
    fireEvent.click(await screen.findByTestId("config-import-confirm-button"));
    await waitFor(() => expect(mockedImport).toHaveBeenCalledTimes(2));

    const bulkApply = screen.getByTestId("config-bulk-reset-apply-button") as HTMLButtonElement;
    await waitFor(() => expect(bulkApply.disabled).toBe(true));
    fireEvent.click(bulkApply);
    expect(mockedBulkReset).toHaveBeenCalledTimes(1);
    pendingImport.resolve(previewResult);
    await waitFor(() => expect(bulkApply.disabled).toBe(false));
    first.unmount();

    // Direction 2: an in-flight bulk reset disables the import confirmation/apply.
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(DEFAULT_FACETS);
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    const pendingBulk = deferred<
      Awaited<ReturnType<typeof configApi.bulkResetConfigurationCatalog>>
    >();
    mockedBulkReset.mockResolvedValueOnce(bulkPreview).mockReturnValueOnce(pendingBulk.promise);
    mockedImport.mockResolvedValueOnce(importPreviewResult);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    await screen.findByTestId("config-bulk-reset-row-bindPort");

    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: '{"entries":[{"key":"bindPort","currentValue":"8080"}]}' },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await waitFor(() => expect(mockedImport).toHaveBeenCalledTimes(1));
    fireEvent.click(await screen.findByTestId("config-import-apply-button"));
    const importConfirm = await screen.findByTestId("config-import-confirm-button");
    expect((importConfirm as HTMLButtonElement).disabled).toBe(false);

    fireEvent.click(screen.getByTestId("config-bulk-reset-apply-button"));
    await screen.findByTestId("config-bulk-reset-confirm");
    fireEvent.click(screen.getByTestId("config-bulk-reset-confirm-ok"));
    await waitFor(() => expect(mockedBulkReset).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect((screen.getByTestId("config-import-confirm-button") as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    // Inspection is blocked while the bulk apply is in flight so no stale detail can open.
    await waitFor(() =>
      expect((screen.getByTestId("config-inspect-bindPort") as HTMLButtonElement).disabled).toBe(
        true,
      ),
    );
    pendingBulk.resolve({
      ...bulkPreview,
      dryRun: false,
      applied: true,
      appliedCount: 1,
    });
    await screen.findByTestId("config-bulk-reset-success");
  });

  it("bulk reset refreshes an open detail and editor when its key was reset (#9655)", async () => {
    const refreshed = {
      ...PORT,
      currentValue: "9992",
      modifiedFromDefault: false,
      pendingRestart: true,
    };
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValueOnce(PORT).mockResolvedValueOnce(refreshed);
    mockedBulkReset
      .mockResolvedValueOnce({
        dryRun: true,
        applied: false,
        requestedCount: 1,
        changedCount: 1,
        unchangedCount: 0,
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
        ],
      })
      .mockResolvedValueOnce({
        dryRun: false,
        applied: true,
        requestedCount: 1,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        appliedCount: 1,
        restartRequiredKeys: ["bindPort"],
        backupFileNames: ["server.properties.bak.20260101000000000"],
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "8080",
            defaultValue: "9992",
            status: "CHANGED",
            restartRequired: true,
          },
        ],
      });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    // Open the bulk preview first, then inspect the affected key while the panel is open.
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    await screen.findByTestId("config-bulk-reset-panel");
    await screen.findByTestId("config-bulk-reset-row-bindPort");
    fireEvent.click(screen.getByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("8080");

    fireEvent.click(screen.getByTestId("config-bulk-reset-apply-button"));
    await screen.findByTestId("config-bulk-reset-confirm");
    fireEvent.click(screen.getByTestId("config-bulk-reset-confirm-ok"));

    await waitFor(() =>
      expect(mockedBulkReset).toHaveBeenCalledWith(["bindPort"], false, undefined),
    );
    await waitFor(() => expect(mockedGet).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9992");
    expect(screen.getByTestId("config-detail-current").textContent).not.toContain("8080");
  });

  it("bulk reset blocks apply when the preview contains invalid or unknown rows (#9655)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedBulkReset.mockResolvedValue({
      dryRun: true,
      applied: false,
      requestedCount: 2,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 1,
      appliedCount: 0,
      restartRequiredKeys: [],
      backupFileNames: [],
      rows: [
        {
          key: "bindPort",
          status: "CHANGED",
          currentValue: "8080",
          defaultValue: "9992",
        },
        {
          key: "no.such.key",
          status: "UNKNOWN_KEY",
          validationError: "Unknown configuration key 'no.such.key'",
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));

    await screen.findByTestId("config-bulk-reset-panel");
    expect(await screen.findByTestId("config-bulk-reset-blocked")).toBeDefined();
    expect(screen.getByTestId("config-bulk-reset-validation-no.such.key").textContent).toContain(
      "Unknown",
    );
    expect(
      (screen.getByTestId("config-bulk-reset-apply-button") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.getByTestId("config-bulk-reset-summary").textContent).toContain("1 invalid");
  });

  it("bulk reset panel closes without applying and surfaces validation errors (#9655)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedBulkReset.mockRejectedValueOnce(
      new ConfigurationCatalogValidationError("At least one configuration key is required"),
    );
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    expect(await screen.findByTestId("config-bulk-reset-error")).toBeDefined();
    fireEvent.click(screen.getByTestId("config-bulk-reset-close"));
    expect(screen.queryByTestId("config-bulk-reset-panel")).toBeNull();
    // Selection is retained on close so the operator can adjust keys and retry.
    expect(
      (screen.getByTestId("config-bulk-reset-button") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("audit action filter offers RESET so resets are filterable (#9481)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValue({ entries: [], total: 0, offset: 0, limit: 25 });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));
    await screen.findByTestId("config-audit-panel");

    const actionSelect = screen.getByTestId("config-audit-filter-action") as HTMLSelectElement;
    const values = Array.from(actionSelect.options).map((o) => o.value);
    expect(values).toEqual(["", "UPDATE", "IMPORT", "ROLLBACK", "RESET", "CLEAR", "CLEAR_SECRET"]);
  });

  it("history panel shows masked before/after diffs and rolls back to the selected snapshot (#9121)", async () => {
    const newestId = "server.properties.bak.20260102000000000";
    const oldestId = "server.properties.bak.20260101000000000";
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: newestId,
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: oldestId,
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedRollback.mockResolvedValue({ ...PORT, currentValue: "9090", pendingRestart: true });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-history-button"));

    const historyTable = await screen.findByTestId("config-history-table");
    expect(historyTable.getAttribute("aria-labelledby")).toBe(
      "config-history-heading",
    );
    expect(
      historyTable.querySelectorAll('th[scope="col"]').length,
    ).toBeGreaterThanOrEqual(6);
    expect(mockedHistory).toHaveBeenCalledWith("bindPort");
    expect(screen.getByTestId(`config-history-row-${newestId}`).textContent).toContain(
      "20260102000000000",
    );
    expect(screen.getByTestId(`config-history-current-${newestId}`).textContent).toContain(
      "8080",
    );
    expect(screen.getByTestId(`config-history-backup-${newestId}`).textContent).toContain("9090");
    expect(screen.getByTestId(`config-history-backup-${oldestId}`).textContent).toContain("9992");

    fireEvent.click(screen.getByTestId(`config-history-rollback-${newestId}`));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9090"),
    );
    expect(mockedRollback).toHaveBeenCalledWith("bindPort", newestId, undefined);
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(
      /Rolled back to the selected backup/,
    );
  });

  it("history diffs for secret entries render masked only, never raw values (#9121)", async () => {
    mockedList.mockResolvedValue([MAIL_SECRET]);
    mockedGet.mockResolvedValue(MAIL_SECRET);
    mockedHistory.mockResolvedValue([
      {
        key: "auth.mail.password",
        sourceFile: "server.properties",
        backupId: "server.properties.bak.20260101000000000",
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "raw-current-secret-9121",
        backupValue: "raw-backup-secret-9121",
        changed: true,
        secret: true,
        restartRequired: true,
      },
    ]);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.mail.password"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-history-button"));

    await screen.findByTestId("config-history-table");
    expect(
      screen.getByTestId("config-history-current-server.properties.bak.20260101000000000")
        .textContent,
    ).toContain("********");
    expect(
      screen.getByTestId("config-history-backup-server.properties.bak.20260101000000000")
        .textContent,
    ).toContain("********");
    const section = screen.getByTestId("perc-configuration-section").textContent ?? "";
    expect(section).not.toContain("raw-current-secret-9121");
    expect(section).not.toContain("raw-backup-secret-9121");
  });

  it("history compare diffs two snapshots masked and downloads a redacted snapshot (#9796)", async () => {
    const newestId = "server.properties.bak.20260102000000000";
    const oldestId = "server.properties.bak.20260101000000000";
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: newestId,
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: oldestId,
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedBackupCompare.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      fromBackupId: newestId,
      toBackupId: oldestId,
      fromTimestamp: "2026-01-02T00:00:00Z",
      toTimestamp: "2026-01-01T00:00:00Z",
      changedCount: 2,
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          fromValue: "9090",
          toValue: "9992",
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
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    // Defaults are the two newest snapshots, newest first.
    expect(
      (screen.getByTestId("config-history-compare-from") as HTMLSelectElement).value,
    ).toBe(newestId);
    expect((screen.getByTestId("config-history-compare-to") as HTMLSelectElement).value).toBe(
      oldestId,
    );
    fireEvent.click(screen.getByTestId("config-history-compare-button"));

    const compareTable = await screen.findByTestId("config-history-compare-table");
    expect(mockedBackupCompare).toHaveBeenCalledWith("bindPort", newestId, oldestId);
    expect(compareTable.textContent).toContain("9090");
    expect(compareTable.textContent).toContain("9992");
    // The secret sibling row renders masked only, never the raw mock values.
    expect(
      screen.getByTestId("config-history-compare-from-auth.mail.password").textContent,
    ).toContain("********");
    expect(
      screen.getByTestId("config-history-compare-to-auth.mail.password").textContent,
    ).toContain("********");
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "raw-from-secret-9796",
    );
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "raw-to-secret-9796",
    );

    // Per-row redacted download for the oldest snapshot.
    fireEvent.click(screen.getByTestId(`config-history-download-${oldestId}`));
    await screen.findByTestId("config-history-download-ok");
    expect(mockedBackupExport).toHaveBeenCalledWith("bindPort", oldestId, "json");
    expect(screen.getByTestId("config-history-download-ok").textContent).toMatch(
      /Downloaded redacted backup snapshot/,
    );
  });

  it("backup download format picker offers json/csv/properties and downloads in the picked format (#9907)", async () => {
    const backupId = "server.properties.bak.20260101000000000";
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedBackupExport.mockResolvedValue({
      filename: "configuration-catalog-backup-x.csv",
      format: "csv",
      json: "",
      text: "key,currentValue\nbindPort,9992\n",
      payload: { entries: [] },
      entryCount: 1,
    } as never);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    const picker = screen.getByTestId("config-history-download-format") as HTMLSelectElement;
    expect([...picker.options].map((o) => o.value)).toEqual(["json", "csv", "properties"]);
    // Default stays json (#9796 behavior).
    expect(picker.value).toBe("json");

    fireEvent.change(picker, { target: { value: "csv" } });
    expect(picker.value).toBe("csv");
    fireEvent.click(screen.getByTestId(`config-history-download-${backupId}`));
    await screen.findByTestId("config-history-download-ok");
    expect(mockedBackupExport).toHaveBeenCalledWith("bindPort", backupId, "csv");

    // Switching the picker to .properties re-points the same per-row download action.
    fireEvent.change(picker, { target: { value: "properties" } });
    fireEvent.click(screen.getByTestId(`config-history-download-${backupId}`));
    await waitFor(() =>
      expect(mockedBackupExport).toHaveBeenLastCalledWith("bindPort", backupId, "properties"),
    );
  });

  it("history compare and download failures surface inline without blanking the detail (#9796)", async () => {
    const backupId = "server.properties.bak.20260101000000000";
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedBackupCompare.mockRejectedValue(new Error("compare exploded"));
    mockedBackupExport.mockRejectedValue(new Error("download exploded"));
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    fireEvent.click(screen.getByTestId("config-history-compare-button"));
    await screen.findByTestId("config-history-compare-error");
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");

    fireEvent.click(screen.getByTestId(`config-history-download-${backupId}`));
    await screen.findByTestId("config-history-download-error");
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
  });

  it("ignores a stale compare response for a previously selected key (#9796)", async () => {
    const bindPortHistory = [
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: "server.properties.bak.20260102000000000",
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId: "server.properties.bak.20260101000000000",
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ];
    mockedList.mockResolvedValue([PORT, MAIL_SECRET]);
    mockedGet.mockImplementation(async (key: string) => (key === "bindPort" ? PORT : MAIL_SECRET));
    mockedHistory.mockImplementation(async (key: string) =>
      key === "bindPort"
        ? bindPortHistory
        : [
            {
              key: "auth.mail.password",
              sourceFile: "server.properties",
              backupId: "server.properties.bak.20260101000000000",
              timestamp: "2026-01-01T00:00:00Z",
              currentValue: "********",
              backupValue: "********",
              changed: true,
              secret: true,
              restartRequired: true,
            },
          ],
    );
    const pendingCompare = deferred<
      Awaited<ReturnType<typeof configApi.getConfigurationCatalogBackupCompare>>
    >();
    mockedBackupCompare.mockImplementationOnce(() => pendingCompare.promise);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    // Start a bindPort compare and leave it pending, then switch keys.
    fireEvent.click(screen.getByTestId("config-history-compare-button"));
    expect(await screen.findByTestId("config-history-compare-loading")).toBeDefined();
    fireEvent.click(screen.getByTestId("config-inspect-auth.mail.password"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("********"),
    );
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    // The stale bindPort compare resolves late and must not populate the mail panel.
    await act(async () => {
      pendingCompare.resolve({
        key: "bindPort",
        sourceFile: "server.properties",
        fromBackupId: "server.properties.bak.20260102000000000",
        toBackupId: "server.properties.bak.20260101000000000",
        changedCount: 1,
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            fromValue: "9090",
            toValue: "9992",
            secret: false,
            restartRequired: true,
          },
        ],
      });
    });
    expect(screen.queryByTestId("config-history-compare-table")).toBeNull();
    expect(screen.queryByTestId("config-history-compare-row-bindPort")).toBeNull();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("********");
  });

  it("reopening history during a pending compare re-enables the compare controls (#9796 codex)", async () => {
    const backupId = "server.properties.bak.20260101000000000";
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-01T00:00:00Z",
        currentValue: "8080",
        backupValue: "9992",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    const pendingCompare = deferred<
      Awaited<ReturnType<typeof configApi.getConfigurationCatalogBackupCompare>>
    >();
    mockedBackupCompare.mockImplementationOnce(() => pendingCompare.promise);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    // Start a compare, then close and reopen Backup history while it is still pending: the
    // reopen invalidates the request generation, so its late completion must not leave the
    // selectors/compare button stuck disabled (codex P2 regression).
    fireEvent.click(screen.getByTestId("config-history-compare-button"));
    expect(await screen.findByTestId("config-history-compare-loading")).toBeDefined();
    fireEvent.click(screen.getByTestId("config-history-button")); // close
    fireEvent.click(screen.getByTestId("config-history-button")); // reopen -> reload
    await screen.findByTestId("config-history-table");
    await act(async () => {
      pendingCompare.resolve({
        key: "bindPort",
        sourceFile: "server.properties",
        fromBackupId: backupId,
        toBackupId: backupId,
        changedCount: 1,
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            fromValue: "9992",
            toValue: "8080",
            secret: false,
            restartRequired: true,
          },
        ],
      });
    });

    expect(screen.queryByTestId("config-history-compare-table")).toBeNull();
    expect(
      (screen.getByTestId("config-history-compare-button") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("config-history-compare-from") as HTMLSelectElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("config-history-compare-to") as HTMLSelectElement).disabled,
    ).toBe(false);
    expect(screen.queryByTestId("config-history-compare-loading")).toBeNull();
  });

  it("history panel shows the empty state and surfaces load failures inline (#9121)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([]);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-history-button"));
    expect(await screen.findByTestId("config-history-empty")).toBeDefined();
    expect(screen.queryByTestId("config-history-table")).toBeNull();

    mockedHistory.mockRejectedValue(new Error("history exploded"));
    fireEvent.click(screen.getByTestId("config-history-button")); // close
    fireEvent.click(screen.getByTestId("config-history-button")); // reopen -> reload fails
    await screen.findByTestId("config-history-error");
    // The detail panel/catalog stays mounted on a history failure.
    expect(screen.getByTestId("config-detail-current").textContent).toContain("8080");
  });

  it("ignores a stale history response for a previously selected key (#9121)", async () => {
    const staleBindPort = deferred<
      Awaited<ReturnType<typeof configApi.listConfigurationCatalogHistory>>
    >();
    const freshConsole = deferred<
      Awaited<ReturnType<typeof configApi.listConfigurationCatalogHistory>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation(async (key) =>
      key === "consoleColumns" ? CONSOLE_COLUMNS : PORT,
    );
    mockedHistory.mockImplementation((key) =>
      key === "bindPort" ? staleBindPort.promise : freshConsole.promise,
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    // Open bindPort history and leave its request pending...
    fireEvent.click(screen.getByTestId("config-history-button"));
    expect(await screen.findByTestId("config-history-loading")).toBeDefined();

    // ...then switch to another key and open its history before A returns.
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    fireEvent.click(screen.getByTestId("config-history-button"));
    expect(await screen.findByTestId("config-history-loading")).toBeDefined();

    // A's late response arrives while B is still loading: it must be discarded
    // entirely — no entries, and B's loading state must not be cleared.
    await act(async () => {
      staleBindPort.resolve([
        {
          key: "bindPort",
          sourceFile: "server.properties",
          backupId: "server.properties.bak.20260101000000000",
          timestamp: "2026-01-01T00:00:00Z",
          currentValue: "8080",
          backupValue: "stale-bindPort-value",
          changed: true,
          secret: false,
          restartRequired: true,
        },
      ]);
    });
    expect(screen.queryByTestId("config-history-table")).toBeNull();
    expect(screen.getByTestId("config-history-loading")).toBeDefined();
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "stale-bindPort-value",
    );

    // B's own response then populates B's panel — B's values only.
    await act(async () => {
      freshConsole.resolve([
        {
          key: "consoleColumns",
          sourceFile: "server.properties",
          backupId: "server.properties.bak.20260102000000000",
          timestamp: "2026-01-02T00:00:00Z",
          currentValue: "110",
          backupValue: "fresh-console-value",
          changed: true,
          secret: false,
          restartRequired: false,
        },
      ]);
    });
    await screen.findByTestId("config-history-table");
    expect(screen.getByTestId("perc-configuration-section").textContent).toContain(
      "fresh-console-value",
    );
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "stale-bindPort-value",
    );
    expect(screen.queryByTestId("config-history-loading")).toBeNull();
    expect(
      (screen.getByTestId("config-history-button") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("disables Save and roll-back-last while a targeted rollback is pending (#9121)", async () => {
    const backupId = "server.properties.bak.20260102000000000";
    const pendingRollback = deferred<
      Awaited<ReturnType<typeof configApi.rollbackConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedRollback.mockImplementation((_key, targetedId) =>
      targetedId ? pendingRollback.promise : Promise.resolve(PORT),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    const saveButton = screen.getByTestId("config-save-button") as HTMLButtonElement;
    const rollbackButton = screen.getByTestId(
      "config-rollback-button",
    ) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);
    expect(rollbackButton.disabled).toBe(false);

    fireEvent.click(screen.getByTestId(`config-history-rollback-${backupId}`));
    await confirmRollbackDialog();

    // While the targeted rollback is in flight, no competing write may start.
    await waitFor(() => expect(saveButton.disabled).toBe(true));
    expect(rollbackButton.disabled).toBe(true);
    fireEvent.click(saveButton);
    fireEvent.click(rollbackButton);
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedRollback).toHaveBeenCalledTimes(1);

    await act(async () => {
      pendingRollback.resolve({ ...PORT, currentValue: "9090" });
    });
    await waitFor(() => expect(saveButton.disabled).toBe(false));
    expect(rollbackButton.disabled).toBe(false);
    expect(screen.getByTestId("config-detail-current").textContent).toContain("9090");

    // Symmetric guard: while a Save is pending, targeted rollback is disabled.
    const pendingSave = deferred<
      Awaited<ReturnType<typeof configApi.updateConfigurationCatalogEntry>>
    >();
    mockedUpdate.mockImplementationOnce(() => pendingSave.promise);
    await screen.findByTestId("config-history-table");
    fireEvent.click(saveButton);
    await waitFor(() =>
      expect(
        (
          screen.getByTestId(
            `config-history-rollback-${backupId}`,
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(true),
    );
    await act(async () => {
      pendingSave.resolve({ ...PORT, currentValue: "7070" });
    });
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("7070"),
    );
  });

  it("keeps the write lock when history resets during a pending targeted rollback (#9121)", async () => {
    const backupId = "server.properties.bak.20260102000000000";
    const pendingRollback = deferred<
      Awaited<ReturnType<typeof configApi.rollbackConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation(async (key) =>
      key === "consoleColumns" ? CONSOLE_COLUMNS : PORT,
    );
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedRollback.mockImplementation((_key, targetedId) =>
      targetedId ? pendingRollback.promise : Promise.resolve(PORT),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");

    fireEvent.click(screen.getByTestId(`config-history-rollback-${backupId}`));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
      ).toBe(true),
    );

    // Closing the detail (resetHistory) and inspecting another key must NOT
    // drop the pending rollback's write lock.
    fireEvent.click(screen.getByTestId("config-detail-close"));
    expect(screen.queryByTestId("config-detail")).toBeNull();
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    expect(screen.queryByTestId("config-history-table")).toBeNull();
    const saveButton = screen.getByTestId("config-save-button") as HTMLButtonElement;
    const rollbackButton = screen.getByTestId("config-rollback-button") as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    expect(rollbackButton.disabled).toBe(true);
    fireEvent.click(saveButton);
    fireEvent.click(rollbackButton);
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedRollback).toHaveBeenCalledTimes(1);

    // Unsaved editor state for B typed while A's rollback is still pending.
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "115" } });
    const historyCallsBeforeResolve = mockedHistory.mock.calls.length;

    // The lock is released only when the rollback itself settles.
    await act(async () => {
      pendingRollback.resolve({ ...PORT, currentValue: "9090" });
    });
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(
      (screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled,
    ).toBe(false);

    // #9172: A's late completion must not flip selection back to A or discard
    // B's editor state — B's detail, unsaved edit value, and closed history
    // panel all survive; A's success message is not shown in B's panel.
    expect(screen.getByTestId("config-detail-current").textContent).toContain("110");
    expect(
      (screen.getByTestId("config-edit-input") as HTMLInputElement).value,
    ).toBe("115");
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
    expect(screen.queryByTestId("config-history-table")).toBeNull();
    expect(mockedHistory.mock.calls.length).toBe(historyCallsBeforeResolve);
    // The catalog row for A still reflects the completed rollback.
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9090");
  });

  it("does not reopen a closed detail when a targeted rollback completes (#9172)", async () => {
    const backupId = "server.properties.bak.20260102000000000";
    const pendingRollback = deferred<
      Awaited<ReturnType<typeof configApi.rollbackConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedHistory.mockResolvedValue([
      {
        key: "bindPort",
        sourceFile: "server.properties",
        backupId,
        timestamp: "2026-01-02T00:00:00Z",
        currentValue: "8080",
        backupValue: "9090",
        changed: true,
        secret: false,
        restartRequired: true,
      },
    ]);
    mockedRollback.mockImplementation((_key, targetedId) =>
      targetedId ? pendingRollback.promise : Promise.resolve(PORT),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");
    fireEvent.click(screen.getByTestId(`config-history-rollback-${backupId}`));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
      ).toBe(true),
    );

    // Close the detail while the targeted rollback is pending.
    fireEvent.click(screen.getByTestId("config-detail-close"));
    expect(screen.queryByTestId("config-detail")).toBeNull();
    const historyCallsBeforeResolve = mockedHistory.mock.calls.length;

    await act(async () => {
      pendingRollback.resolve({ ...PORT, currentValue: "9090", pendingRestart: true });
    });

    // The closed detail stays closed and no history reload is started, but
    // the catalog row and pending-restart banner settle from the result.
    await waitFor(() =>
      expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9090"),
    );
    expect(screen.queryByTestId("config-detail")).toBeNull();
    expect(screen.queryByTestId("config-history-table")).toBeNull();
    expect(mockedHistory.mock.calls.length).toBe(historyCallsBeforeResolve);
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort");
  });

  it("does not flip selection back when a save completes after inspecting another key (#9172)", async () => {
    const pendingSave = deferred<
      Awaited<ReturnType<typeof configApi.updateConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation(async (key) =>
      key === "consoleColumns" ? CONSOLE_COLUMNS : PORT,
    );
    mockedUpdate.mockImplementation(() => pendingSave.promise);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "7070" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
      ).toBe(true),
    );

    // Inspect B while A's save is pending, and type unsaved B editor state.
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "115" } });

    await act(async () => {
      pendingSave.resolve({ ...PORT, currentValue: "7070" });
    });

    // B survives A's late save completion; A's catalog row still updates and
    // the write lock clears.
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(screen.getByTestId("config-detail-current").textContent).toContain("110");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("115");
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("7070");
  });

  it("does not flip selection back when roll-back-last completes after inspecting another key (#9172)", async () => {
    const pendingRollback = deferred<
      Awaited<ReturnType<typeof configApi.rollbackConfigurationCatalogEntry>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation(async (key) =>
      key === "consoleColumns" ? CONSOLE_COLUMNS : PORT,
    );
    mockedRollback.mockImplementation(() => pendingRollback.promise);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await confirmRollbackDialog();
    await waitFor(() =>
      expect(
        (screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled,
      ).toBe(true),
    );

    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "115" } });

    await act(async () => {
      pendingRollback.resolve({ ...PORT, currentValue: "9992" });
    });

    await waitFor(() =>
      expect(
        (screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled,
      ).toBe(false),
    );
    expect(screen.getByTestId("config-detail-current").textContent).toContain("110");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("115");
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9992");
  });

  it("does not start the previous key's history while the next detail is loading (#9121)", async () => {
    const pendingDetail = deferred<
      Awaited<ReturnType<typeof configApi.getConfigurationCatalogEntry>>
    >();
    const staleHistory = deferred<
      Awaited<ReturnType<typeof configApi.listConfigurationCatalogHistory>>
    >();
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockImplementation((key) =>
      key === "consoleColumns" ? pendingDetail.promise : Promise.resolve(PORT),
    );
    mockedHistory.mockImplementation((key) =>
      key === "bindPort"
        ? staleHistory.promise
        : Promise.resolve([
            {
              key: "consoleColumns",
              sourceFile: "server.properties",
              backupId: "server.properties.bak.20260102000000000",
              timestamp: "2026-01-02T00:00:00Z",
              currentValue: "110",
              backupValue: "fresh-console-value",
              changed: true,
              secret: false,
              restartRequired: false,
            },
          ]),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    // Inspect B and leave its detail load pending: the panel still shows A, but
    // A's history toggle must be disabled (and guarded) during detailLoading.
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    const historyButton = screen.getByTestId("config-history-button") as HTMLButtonElement;
    await waitFor(() => expect(historyButton.disabled).toBe(true));
    fireEvent.click(historyButton);
    expect(mockedHistory).not.toHaveBeenCalled();
    expect(screen.queryByTestId("config-history-panel")).toBeNull();

    // B arrives; a late A history response must never populate B's panel.
    await act(async () => {
      pendingDetail.resolve(CONSOLE_COLUMNS);
    });
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );
    await act(async () => {
      staleHistory.resolve([
        {
          key: "bindPort",
          sourceFile: "server.properties",
          backupId: "server.properties.bak.20260101000000000",
          timestamp: "2026-01-01T00:00:00Z",
          currentValue: "8080",
          backupValue: "stale-bindPort-value",
          changed: true,
          secret: false,
          restartRequired: true,
        },
      ]);
    });
    expect(screen.queryByTestId("config-history-panel")).toBeNull();
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "stale-bindPort-value",
    );

    // Opening history now loads B's entries only.
    expect(
      (screen.getByTestId("config-history-button") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("config-history-button"));
    await screen.findByTestId("config-history-table");
    expect(mockedHistory).toHaveBeenCalledTimes(1);
    expect(mockedHistory).toHaveBeenCalledWith("consoleColumns");
    expect(screen.getByTestId("perc-configuration-section").textContent).toContain(
      "fresh-console-value",
    );
    expect(screen.getByTestId("perc-configuration-section").textContent).not.toContain(
      "stale-bindPort-value",
    );
  });

  it("live-reload keys are distinguished from restart-required keys in the detail", async () => {
    const delay = {
      ...PORT,
      key: "responseCloseDelay",
      displayName: "Response close delay (ms)",
      restartRequired: false,
      currentValue: "10",
    };
    mockedList.mockResolvedValue([delay]);
    mockedGet.mockResolvedValue(delay);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-responseCloseDelay"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail").textContent).toMatch(/No restart required/);
    expect(screen.getByTestId("config-detail").textContent).toMatch(/Live-reload/);
    expect(screen.queryByTestId("config-pending-restart-banner")).toBeNull();
  });

  it("rows show Admin vs Developer visibility badges and detail labels them (#9067)", async () => {
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockResolvedValue(CONSOLE_COLUMNS);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-consoleColumns");
    expect(screen.getByTestId("config-visibility-bindPort").textContent).toMatch(/Admin/);
    expect(screen.getByTestId("config-visibility-consoleColumns").textContent).toMatch(
      /Developer/,
    );

    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-visibility").textContent).toMatch(/Developer/),
    );
  });

  it("auth/security keys render with Admin badges and per-key restart semantics (#9119)", async () => {
    const MFA_MODE = {
      key: "auth.mfa.mode",
      displayName: "MFA mode",
      category: "Security",
      sourceFile: "server.properties",
      dataType: "string",
      defaultValue: "optional",
      currentValue: "optional",
      secret: false,
      restartRequired: false,
      visibility: "ADMIN",
      modifiedFromDefault: false,
    };
    const XFRAME = {
      key: "requireXFrameOptions",
      displayName: "Require X-Frame-Options header",
      category: "Security",
      sourceFile: "server.properties",
      dataType: "boolean",
      defaultValue: "false",
      currentValue: "false",
      secret: false,
      restartRequired: true,
      visibility: "ADMIN",
      modifiedFromDefault: false,
    };
    mockedList.mockResolvedValue([MFA_MODE, XFRAME]);
    mockedGet.mockResolvedValue(MFA_MODE);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-auth.mfa.mode");
    expect(screen.getByTestId("config-visibility-auth.mfa.mode").textContent).toMatch(/Admin/);
    expect(screen.getByTestId("config-current-auth.mfa.mode").textContent).toContain("optional");
    expect(screen.getByTestId("config-visibility-requireXFrameOptions").textContent).toMatch(
      /Admin/,
    );
    expect(screen.getByTestId("config-restart-requireXFrameOptions").textContent).toMatch(
      /Restart required/,
    );
    expect(screen.queryByTestId("config-restart-auth.mfa.mode")?.textContent ?? "").not.toMatch(
      /Restart required/,
    );

    fireEvent.click(screen.getByTestId("config-inspect-auth.mfa.mode"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail").textContent).toMatch(/Live-reload/);
  });

  it("visibility filter narrows visible rows client-side to the chosen visibility (#9067)", async () => {
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "DEVELOPER" },
    });
    expect(screen.queryByTestId("config-row-bindPort")).toBeNull();
    expect(screen.getByTestId("config-row-consoleColumns")).toBeDefined();

    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "ADMIN" },
    });
    expect(screen.getByTestId("config-row-bindPort")).toBeDefined();
    expect(screen.queryByTestId("config-row-consoleColumns")).toBeNull();

    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "" },
    });
    expect(screen.getByTestId("config-row-consoleColumns")).toBeDefined();
  });

  it("export button downloads with the current server filters and shows the entry count (#9068)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedExport.mockResolvedValue({
      filename: "configuration-catalog-export.json",
      json: "{}",
      payload: {
        schemaVersion: "1",
        exportedAt: "2026-01-02T03:04:05Z",
        entries: [PORT, MAIL_SECRET],
      },
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Server" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "server.properties" },
    });
    fireEvent.click(screen.getByTestId("config-export-button"));

    await waitFor(() =>
      expect(screen.getByTestId("config-export-success").textContent).toMatch(/2 entries/),
    );
    expect(mockedExport).toHaveBeenCalledWith(
      {
        query: "bind",
        category: "Server",
        sourceFile: "server.properties",
      },
      "json",
    );
    expect(screen.queryByTestId("config-export-error")).toBeNull();
    expect(
      (screen.getByTestId("config-export-button") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("export failure surfaces inline, triggers no success state, and re-enables the button (#9068)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedExport.mockRejectedValue(new Error("Export exploded"));
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.click(screen.getByTestId("config-export-button"));

    await waitFor(() =>
      expect(screen.getByTestId("config-export-error").textContent).toMatch(/Export exploded/),
    );
    expect(screen.queryByTestId("config-export-success")).toBeNull();
    expect(
      (screen.getByTestId("config-export-button") as HTMLButtonElement).disabled,
    ).toBe(false);
    // The browsable catalog stays mounted — an export failure must not blank the section.
    expect(screen.getByTestId("config-catalog-table")).toBeDefined();
  });

  it("export passes every active browse filter and the selected CSV format, showing the entry count (#9558)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedExport.mockResolvedValue({
      filename: "configuration-catalog-export.csv",
      format: "csv",
      json: "",
      text: "key,currentValue\r\nbindPort,9992\r\n",
      payload: { schemaVersion: "1", exportedAt: "2026-01-02T03:04:05Z", entries: [] },
      entryCount: 1,
      contentType: "text/csv",
      contentDisposition: 'attachment; filename="configuration-catalog-export.csv"',
    } as Awaited<ReturnType<typeof configApi.exportRedactedConfigurationCatalog>>);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "ADMIN" },
    });
    await waitFor(() => expect(mockedList).toHaveBeenCalled());
    fireEvent.click(screen.getByTestId("config-modified-only"));
    fireEvent.click(screen.getByTestId("config-access-writable"));
    fireEvent.click(screen.getByTestId("config-pending-restart-only"));
    fireEvent.change(screen.getByTestId("config-export-format"), {
      target: { value: "csv" },
    });
    expect((screen.getByTestId("config-export-format") as HTMLSelectElement).value).toBe(
      "csv",
    );
    fireEvent.click(screen.getByTestId("config-export-button"));

    await waitFor(() =>
      expect(screen.getByTestId("config-export-success").textContent).toMatch(/1 entries/),
    );
    expect(mockedExport).toHaveBeenCalledWith(
      expect.objectContaining({
        modifiedOnly: true,
        pendingRestart: true,
        readOnly: false,
        visibility: "ADMIN",
      }),
      "csv",
    );
    expect(screen.queryByTestId("config-export-error")).toBeNull();
  });

  it("export .properties selection reaches the API client and re-enables the button (#9558)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedExport.mockResolvedValue({
      filename: "configuration-catalog-export.properties",
      format: "properties",
      json: "",
      text: "# Redacted configuration catalog export\nbindPort=9992\n",
      payload: { schemaVersion: "1", exportedAt: "2026-01-02T03:04:05Z", entries: [] },
      entryCount: 1,
      contentType: "text/plain",
      contentDisposition: 'attachment; filename="configuration-catalog-export.properties"',
    } as Awaited<ReturnType<typeof configApi.exportRedactedConfigurationCatalog>>);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-export-format"), {
      target: { value: "properties" },
    });
    fireEvent.click(screen.getByTestId("config-export-button"));

    await waitFor(() =>
      expect(screen.getByTestId("config-export-success").textContent).toMatch(/1 entries/),
    );
    expect(mockedExport).toHaveBeenCalledWith(expect.anything(), "properties");
    expect(
      (screen.getByTestId("config-export-button") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  const IMPORT_JSON = JSON.stringify({
    schemaVersion: "1",
    exportedAt: "2026-01-02T03:04:05Z",
    entries: [
      { key: "bindPort", currentValue: "8080" },
      { key: "auth.mail.password", secret: true, currentValue: "********" },
      { key: "requireHTTPS", currentValue: "maybe" },
    ],
  });

  it("import preview calls the dry-run API, renders diff rows, and selects valid rows for apply despite invalid rows (#9120, #9703)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedImport.mockResolvedValue({
      dryRun: true,
      schemaVersion: "1",
      applied: false,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 1,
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
          status: "CHANGED",
          restartRequired: true,
        },
        {
          key: "auth.mail.password",
          sourceFile: "server.properties",
          currentValue: "********",
          proposedValue: "********",
          status: "SKIPPED_SECRET",
          restartRequired: true,
        },
        {
          key: "requireHTTPS",
          sourceFile: "server.properties",
          currentValue: "false",
          proposedValue: "maybe",
          status: "INVALID",
          restartRequired: true,
          validationError: "Invalid value for 'requireHTTPS': must be true, false, yes, or no",
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    expect(screen.queryByTestId("config-import-panel")).toBeNull();
    fireEvent.click(screen.getByTestId("config-import-button"));
    expect(screen.getByTestId("config-import-panel")).toBeDefined();
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: IMPORT_JSON },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));

    await screen.findByTestId("config-import-diff-table");
    // #9127: the import diff renders through SimpleCatalogTable with accessible headers.
    expect(screen.getByTestId("config-import-diff-table").tagName).toBe("TABLE");
    expect(
      screen
        .getByTestId("config-import-diff-table")
        .querySelectorAll("th"),
    ).toHaveLength(8);
    expect(mockedImport).toHaveBeenCalledWith(
      {
        schemaVersion: "1",
        exportedAt: "2026-01-02T03:04:05Z",
        entries: [
          { key: "bindPort", currentValue: "8080" },
          { key: "auth.mail.password", currentValue: "********" },
          { key: "requireHTTPS", currentValue: "maybe" },
        ],
      },
      true,
    );
    expect(screen.getByTestId("config-import-status-bindPort").textContent).toBe("CHANGED");
    expect(screen.getByTestId("config-import-status-auth.mail.password").textContent).toBe(
      "SKIPPED_SECRET",
    );
    expect(screen.getByTestId("config-import-proposed-auth.mail.password").textContent).toBe(
      "********",
    );
    expect(screen.getByTestId("config-import-status-requireHTTPS").textContent).toBe("INVALID");
    expect(screen.getByTestId("config-import-validation-requireHTTPS").textContent).toContain(
      "requireHTTPS",
    );
    expect(screen.getByTestId("config-import-summary").textContent).toMatch(
      /1 changed, 0 unchanged, 1 invalid, 1 skipped secret/,
    );
    // #9703: the unselected INVALID row no longer hides apply — the default selection is the
    // CHANGED bindPort row, the INVALID row is individually selectable (server re-validates a
    // selected-only subset), and SKIPPED_SECRET rows are not selectable.
    const applyButton = await screen.findByTestId("config-import-apply-button");
    expect(applyButton.textContent).toMatch(/Apply selected \(1\)/);
    expect(
      (screen.getByTestId("config-import-select-bindPort") as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-import-select-requireHTTPS") as HTMLInputElement).checked,
    ).toBe(false);
    expect(
      (screen.getByTestId("config-import-select-auth.mail.password") as HTMLInputElement)
        .disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("config-import-select-requireHTTPS"));
    expect(screen.getByTestId("config-import-apply-button").textContent).toMatch(
      /Apply selected \(2\)/,
    );
    fireEvent.click(screen.getByTestId("config-import-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-import-select-requireHTTPS"));
    expect(screen.queryByTestId("config-import-apply-button")).toBeNull();
  });

  it("import apply requires explicit confirmation and updates the pending-restart banner (#9120)", async () => {
    const applyJson = JSON.stringify({
      schemaVersion: "1",
      entries: [{ key: "bindPort", currentValue: "8080" }],
    });
    mockedList.mockResolvedValue([PORT]);
    mockedImport
      .mockResolvedValueOnce({
        dryRun: true,
        schemaVersion: "1",
        applied: false,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        skippedCount: 0,
        appliedCount: 0,
        restartRequiredKeys: ["bindPort"],
        backupFileNames: [],
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "9992",
            proposedValue: "8080",
            status: "CHANGED",
            restartRequired: true,
          },
        ],
      })
      .mockResolvedValueOnce({
        dryRun: false,
        schemaVersion: "1",
        applied: true,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        skippedCount: 0,
        appliedCount: 1,
        restartRequiredKeys: ["bindPort"],
        backupFileNames: ["server.properties.bak.20261225101530000"],
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "9992",
            proposedValue: "8080",
            status: "CHANGED",
            restartRequired: true,
          },
        ],
      });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: applyJson },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await screen.findByTestId("config-import-apply-button");

    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    expect(screen.getByTestId("config-import-confirm-button")).toBeDefined();
    expect(screen.getByTestId("config-import-confirm-hint").textContent).toMatch(/atomically/);
    expect(mockedImport).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("config-pending-restart-banner")).toBeNull();

    fireEvent.click(screen.getByTestId("config-import-confirm-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-success").textContent).toMatch(/1 keys changed/),
    );
    expect(mockedImport).toHaveBeenNthCalledWith(
      2,
      {
        schemaVersion: "1",
        entries: [{ key: "bindPort", currentValue: "8080" }],
      },
      false,
      ["bindPort"],
      undefined,
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort"),
    );
    expect(screen.getByTestId("config-import-backups").textContent).toContain(
      "server.properties.bak.",
    );
    expect(screen.queryByTestId("config-import-error")).toBeNull();
  });

  it("import surfaces malformed JSON locally and server failures inline while keeping the catalog mounted (#9120)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedImport.mockRejectedValueOnce(
      new ConfigurationCatalogValidationError("Import rejected: invalid entries for requireHTTPS"),
    );
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));

    // Text opening with "{" detects as JSON (#9561 format detection), so malformed JSON still
    // surfaces the established local error without any API call.
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: "{not json" },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-error").textContent).toMatch(/not valid JSON/),
    );
    expect(mockedImport).not.toHaveBeenCalled();
    expect(mockedImportProperties).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: IMPORT_JSON },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-error").textContent).toMatch(/Import rejected/),
    );
    expect(screen.queryByTestId("config-import-diff-table")).toBeNull();
    expect(screen.getByTestId("config-catalog-table")).toBeDefined();
  });

  it("import of pasted .properties text routes to the properties API for preview and apply (#9561)", async () => {
    const propertiesText =
      "# Redacted configuration catalog export\n" +
      "# sourceFile: server.properties\n" +
      "bindPort=8080\n" +
      "auth.mail.password=********\n";
    mockedList.mockResolvedValue([PORT]);
    mockedImportProperties
      .mockResolvedValueOnce({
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
            status: "CHANGED",
            restartRequired: true,
          },
          {
            key: "auth.mail.password",
            sourceFile: "server.properties",
            currentValue: "********",
            proposedValue: "********",
            status: "SKIPPED_SECRET",
            restartRequired: true,
          },
        ],
      })
      .mockResolvedValueOnce({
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
            status: "CHANGED",
            restartRequired: true,
          },
          {
            key: "auth.mail.password",
            sourceFile: "server.properties",
            currentValue: "********",
            proposedValue: "********",
            status: "SKIPPED_SECRET",
            restartRequired: true,
          },
        ],
      });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    expect(screen.getByTestId("config-import-file").getAttribute("accept")).toContain(
      ".properties",
    );
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: propertiesText },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));

    await screen.findByTestId("config-import-diff-table");
    expect(mockedImportProperties).toHaveBeenCalledWith(propertiesText, true);
    expect(mockedImport).not.toHaveBeenCalled();
    expect(screen.getByTestId("config-import-status-bindPort").textContent).toBe("CHANGED");
    expect(screen.getByTestId("config-import-status-auth.mail.password").textContent).toBe(
      "SKIPPED_SECRET",
    );

    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    fireEvent.click(screen.getByTestId("config-import-confirm-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-success").textContent).toMatch(/1 keys changed/),
    );
    expect(mockedImportProperties).toHaveBeenNthCalledWith(
      2,
      propertiesText,
      false,
      ["bindPort"],
      undefined,
    );
    expect(mockedImport).not.toHaveBeenCalled();
    expect(screen.queryByTestId("config-import-error")).toBeNull();
  });

  it("detects pasted CSV by its header row and previews/applies via the CSV JSON body (#9907)", async () => {
    // (LF line endings: a textarea normalizes CRLF to LF, and the server parser accepts both.)
    const csvText =
      "key,currentValue\nbindPort,8080\nresponseCloseDelay,25\nauth.mail.password,********\n";
    mockedList.mockResolvedValue([PORT]);
    mockedImportCsv.mockResolvedValueOnce({
      dryRun: true,
      schemaVersion: "1",
      applied: false,
      changedCount: 2,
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
          status: "CHANGED",
          restartRequired: true,
          concurrencyToken: "v1.dGVzdA",
        },
        {
          key: "responseCloseDelay",
          sourceFile: "server.properties",
          currentValue: "10",
          proposedValue: "25",
          status: "CHANGED",
          restartRequired: false,
          concurrencyToken: "v1.dGVzdA",
        },
        {
          key: "auth.mail.password",
          sourceFile: "server.properties",
          currentValue: "********",
          proposedValue: "********",
          status: "SKIPPED_SECRET",
          restartRequired: true,
        },
      ],
    });
    mockedImportCsv.mockResolvedValueOnce({
      dryRun: false,
      schemaVersion: "1",
      applied: true,
      changedCount: 2,
      unchangedCount: 0,
      invalidCount: 0,
      skippedCount: 1,
      appliedCount: 2,
      restartRequiredKeys: ["bindPort"],
      backupFileNames: ["server.properties.bak.20261225101530000"],
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "9992",
          proposedValue: "8080",
          status: "CHANGED",
          restartRequired: true,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    expect(screen.getByTestId("config-import-file").getAttribute("accept")).toContain(".csv");
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: csvText },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));

    await screen.findByTestId("config-import-diff-table");
    expect(mockedImportCsv).toHaveBeenCalledWith(csvText, true);
    expect(mockedImportProperties).not.toHaveBeenCalled();
    expect(mockedImport).not.toHaveBeenCalled();
    expect(screen.getByTestId("config-import-status-bindPort").textContent).toBe("CHANGED");
    expect(screen.getByTestId("config-import-status-auth.mail.password").textContent).toBe(
      "SKIPPED_SECRET",
    );

    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    fireEvent.click(screen.getByTestId("config-import-confirm-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-success").textContent).toMatch(/2 keys changed/),
    );
    // Apply echoes the preview concurrency tokens (#9905) so a stale CSV apply is 409.
    expect(mockedImportCsv).toHaveBeenNthCalledWith(
      2,
      csvText,
      false,
      ["bindPort", "responseCloseDelay"],
      { bindPort: "v1.dGVzdA", responseCloseDelay: "v1.dGVzdA" },
    );
    expect(mockedImportProperties).not.toHaveBeenCalled();
    expect(mockedImport).not.toHaveBeenCalled();
    expect(screen.queryByTestId("config-import-error")).toBeNull();
  });

  it("import preview never commits a diff table without the default-selected apply action (#9878)", async () => {
    const propertiesText = "bindPort=8080\n";
    mockedList.mockResolvedValue([PORT]);
    mockedImportProperties.mockResolvedValue({
      dryRun: true,
      schemaVersion: "1",
      applied: false,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      appliedCount: 0,
      restartRequiredKeys: ["bindPort"],
      backupFileNames: [],
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "9992",
          proposedValue: "8080",
          status: "CHANGED",
          restartRequired: true,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: propertiesText },
    });

    const frames: string[] = [];
    const check = () => {
      const table = document.querySelector('[data-testid="config-import-diff-table"]');
      const apply = document.querySelector('[data-testid="config-import-apply-button"]');
      if (table && !apply) {
        frames.push("diff-table-without-apply");
      }
    };
    const observer = new MutationObserver(check);
    observer.observe(document.body, { childList: true, subtree: true });
    try {
      fireEvent.click(screen.getByTestId("config-import-preview-button"));
      await screen.findByTestId("config-import-apply-button");
      check();
    } finally {
      observer.disconnect();
    }
    expect(frames).toEqual([]);
  });

  it("import changed-only filter, select-all-visible, and partial apply send only selected keys (#9703)", async () => {
    const payloadJson = JSON.stringify({
      schemaVersion: "1",
      entries: [
        { key: "bindPort", currentValue: "8080" },
        { key: "responseCloseDelay", currentValue: "25" },
        { key: "auth.mail.password", currentValue: "********" },
        { key: "requireHTTPS", currentValue: "maybe" },
      ],
    });
    const rows = [
      {
        key: "bindPort",
        sourceFile: "server.properties",
        currentValue: "9992",
        proposedValue: "8080",
        status: "CHANGED",
        restartRequired: true,
      },
      {
        key: "responseCloseDelay",
        sourceFile: "server.properties",
        currentValue: "10",
        proposedValue: "25",
        status: "CHANGED",
        restartRequired: false,
      },
      {
        key: "auth.mail.password",
        sourceFile: "server.properties",
        currentValue: "********",
        proposedValue: "********",
        status: "SKIPPED_SECRET",
        restartRequired: true,
      },
      {
        key: "requireHTTPS",
        sourceFile: "server.properties",
        currentValue: "false",
        proposedValue: "maybe",
        status: "INVALID",
        restartRequired: true,
        validationError: "Invalid value for 'requireHTTPS'",
      },
    ];
    mockedList.mockResolvedValue([PORT]);
    mockedImport
      .mockResolvedValueOnce({
        dryRun: true,
        schemaVersion: "1",
        applied: false,
        changedCount: 2,
        unchangedCount: 0,
        invalidCount: 1,
        skippedCount: 1,
        appliedCount: 0,
        restartRequiredKeys: ["bindPort"],
        backupFileNames: [],
        rows,
      })
      .mockResolvedValueOnce({
        dryRun: false,
        schemaVersion: "1",
        applied: true,
        changedCount: 2,
        unchangedCount: 0,
        invalidCount: 1,
        skippedCount: 1,
        appliedCount: 1,
        restartRequiredKeys: [],
        backupFileNames: ["server.properties.bak.20261225101530000"],
        rows,
      });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: payloadJson },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await screen.findByTestId("config-import-diff-table");
    await waitFor(() =>
      expect(screen.getByTestId("config-import-apply-button").textContent).toMatch(
        /Apply selected \(2\)/,
      ),
    );

    // Changed/issues-only hides the SKIPPED_SECRET row but keeps CHANGED + INVALID rows.
    fireEvent.click(screen.getByTestId("config-import-changed-only"));
    expect(screen.queryByTestId("config-import-row-auth.mail.password")).toBeNull();
    expect(screen.getByTestId("config-import-row-bindPort")).toBeDefined();
    expect(screen.getByTestId("config-import-row-requireHTTPS")).toBeDefined();
    fireEvent.click(screen.getByTestId("config-import-changed-only"));
    expect(screen.getByTestId("config-import-row-auth.mail.password")).toBeDefined();

    // Select-all-visible toggles only the visible CHANGED rows (never the INVALID row).
    fireEvent.click(screen.getByTestId("config-import-select-all"));
    expect(screen.queryByTestId("config-import-apply-button")).toBeNull();
    expect(
      (screen.getByTestId("config-import-select-requireHTTPS") as HTMLInputElement).checked,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("config-import-select-all"));
    expect(screen.getByTestId("config-import-apply-button").textContent).toMatch(
      /Apply selected \(2\)/,
    );

    // Partial apply: unchecking bindPort sends exactly the remaining selected key.
    fireEvent.click(screen.getByTestId("config-import-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    fireEvent.click(screen.getByTestId("config-import-confirm-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-import-success").textContent).toMatch(/1 keys changed/),
    );
    expect(mockedImport).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ schemaVersion: "1" }),
      false,
      ["responseCloseDelay"],
      undefined,
    );
  });

  it("403 shows the forbidden message and no table", async () => {
    mockedList.mockRejectedValue(new ConfigurationCatalogForbiddenError());
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-catalog-forbidden")).toBeDefined();
    expect(screen.queryByTestId("config-catalog-table")).toBeNull();
  });

  // Logging domain: CMS log4j2 logger levels are promoted writable typed-enum entries
  // (#9836); perc-datasources metadata below stays read-only (#9122).
  const LOGGER_ENTRY = {
    key: "log4j2.logger.com.percussion.level",
    displayName: "Logger level: com.percussion",
    category: "Logging",
    sourceFile: "log4j2.xml",
    dataType: "string",
    currentValue: "INFO",
    secret: false,
    restartRequired: true,
    visibility: "DEVELOPER",
    modifiedFromDefault: false,
    readOnly: false,
    allowedValues: ["ALL", "DEBUG", "ERROR", "FATAL", "INFO", "OFF", "TRACE", "WARN"],
    allowEmpty: false,
  };

  // Appender paths in the same log4j2.xml stay read-only (#9122/#9836).
  const APPENDER_ENTRY = {
    key: "log4j2.appender.FILE.fileName",
    displayName: "Appender fileName: FILE",
    category: "Logging",
    sourceFile: "log4j2.xml",
    dataType: "string",
    currentValue: "${logdir}/server.log",
    secret: false,
    restartRequired: true,
    visibility: "DEVELOPER",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const DS_PASSWORD_ENTRY = {
    key: "datasources.password",
    displayName: "Datasource password",
    category: "Datasources",
    sourceFile: "perc-datasources.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  // Read-only CMS Jetty domains (#9236): perc-ds datasource, TLS/HTTP, JVM and shutdown entries.
  const PERC_DS_PWD_ENTRY = {
    key: "perc.ds.1.pwd",
    displayName: "Datasource 1 password",
    category: "Datasources",
    sourceFile: "perc-ds.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const TLS_SECRET_ENTRY = {
    key: "jetty.sslContext.keyStorePassword",
    displayName: "TLS keystore password",
    category: "HTTP/TLS",
    sourceFile: "installation.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const JVM_ENTRY = {
    key: "jvm.xmx",
    displayName: "JVM maximum heap (-Xmx)",
    category: "JVM",
    sourceFile: "jvm.ini",
    dataType: "string",
    currentValue: "4096m",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const SHUTDOWN_KEY_ENTRY = {
    key: "jetty.shutdown.key",
    displayName: "Jetty shutdown key",
    category: "Shutdown",
    sourceFile: "shutdown.ini",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  it("renders a Read-only badge on read-only domain rows only (#9122)", async () => {
    mockedList.mockResolvedValue([PORT, LOGGER_ENTRY, APPENDER_ENTRY, DS_PASSWORD_ENTRY]);
    render(<ConfigurationCatalogSection />);

    expect(
      await screen.findByTestId("config-readonly-log4j2.appender.FILE.fileName"),
    ).toBeDefined();
    // Promoted logger levels (#9836) are writable for Admins: no Read-only badge.
    expect(screen.queryByTestId("config-readonly-log4j2.logger.com.percussion.level")).toBeNull();
    expect(screen.getByTestId("config-readonly-datasources.password")).toBeDefined();
    expect(screen.queryByTestId("config-readonly-bindPort")).toBeNull();
    // The datasource secret cell still renders only the mask.
    expect(screen.getByTestId("config-current-datasources.password").textContent?.trim()).toBe(
      "********",
    );
  });

  it("offers the Cache category and preserves y/n boolean vocabulary for config.xml legacy flags (#9235)", async () => {
    const SANDBOX = {
      key: "disableSandboxSecurity",
      displayName: "Disable extension sandbox",
      description: "DisableSandboxSecurity element in config.xml",
      category: "Security",
      sourceFile: "config.xml",
      dataType: "boolean",
      defaultValue: "y",
      currentValue: "y",
      secret: false,
      restartRequired: true,
      visibility: "ADMIN",
      modifiedFromDefault: false,
    };
    const CACHE = {
      key: "psxServerCacheSettings.maxMemory",
      displayName: "Max cache memory (bytes)",
      category: "Cache",
      sourceFile: "config.xml",
      dataType: "long",
      defaultValue: "104857600",
      currentValue: "104857600",
      secret: false,
      restartRequired: true,
      visibility: "DEVELOPER",
      modifiedFromDefault: false,
    };
    mockedList.mockResolvedValue([SANDBOX, CACHE]);
    mockedGet.mockResolvedValue(SANDBOX);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-disableSandboxSecurity");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Cache");
    expect(screen.getByTestId("config-visibility-disableSandboxSecurity").textContent).toContain(
      "Admin",
    );
    expect(screen.getByTestId("config-restart-disableSandboxSecurity").textContent).toMatch(
      /Restart required/,
    );

    fireEvent.click(screen.getByTestId("config-inspect-disableSandboxSecurity"));
    await screen.findByTestId("config-detail");
    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.tagName).toBe("SELECT");
    expect(Array.from(editor.options).map((o) => o.value)).toEqual(["y", "n"]);
    expect(editor.value).toBe("y");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Cache" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ category: "Cache" }),
      ),
    );
  });

  it("offers Logging/Datasources categories and read-only source files in the filters (#9122)", async () => {
    mockedList.mockResolvedValue([LOGGER_ENTRY]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-inspect-log4j2.logger.com.percussion.level");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Logging");
    expect(categoryOptions).toContain("Datasources");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("log4j2.xml");
    expect(sourceOptions).toContain("perc-datasources.properties");
    expect(sourceOptions).toContain("perc-datasources.xml");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Logging" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "log4j2.xml" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ category: "Logging", sourceFile: "log4j2.xml" }),
      ),
    );
  });

  it("disables edit/save/rollback for read-only entries with an explanation (#9122)", async () => {
    mockedList.mockResolvedValue([APPENDER_ENTRY, DS_PASSWORD_ENTRY]);
    mockedGet.mockResolvedValue(APPENDER_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(
      await screen.findByTestId("config-inspect-log4j2.appender.FILE.fileName"),
    );
    await waitFor(() => expect(screen.getByTestId("config-detail-readonly")).toBeDefined());
    expect(screen.getByTestId("config-detail-readonly").textContent).toMatch(/Yes/);
    expect(screen.getByTestId("config-readonly-hint").textContent).toContain("log4j2.xml");
    expect(
      (screen.getByTestId("config-edit-input") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-history-button") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("renders promoted log4j2 logger levels as an editable enum select for Admins (#9836)", async () => {
    mockedList.mockResolvedValue([LOGGER_ENTRY]);
    mockedGet.mockResolvedValue(LOGGER_ENTRY);
    mockedUpdate.mockResolvedValue({ ...LOGGER_ENTRY, currentValue: "DEBUG" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(
      await screen.findByTestId("config-inspect-log4j2.logger.com.percussion.level"),
    );
    await screen.findByTestId("config-detail");

    // Writable typed enum (#9836): full level vocabulary, current value selected, not read-only.
    expect(screen.queryByTestId("config-readonly-hint")).toBeNull();
    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.tagName).toBe("SELECT");
    expect(editor.disabled).toBe(false);
    expect(Array.from(editor.options).map((o) => o.value)).toEqual([
      "ALL",
      "DEBUG",
      "ERROR",
      "FATAL",
      "INFO",
      "OFF",
      "TRACE",
      "WARN",
    ]);
    expect(editor.value).toBe("INFO");

    fireEvent.change(editor, { target: { value: "DEBUG" } });
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(false);
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith(
        "log4j2.logger.com.percussion.level",
        "DEBUG",
        undefined,
      ),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("DEBUG"),
    );
  });

  it("keeps promoted log4j2 logger levels read-only for Designers (facets canEdit=false) (#9836)", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    mockedList.mockResolvedValue([LOGGER_ENTRY]);
    mockedGet.mockResolvedValue(LOGGER_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(
      await screen.findByTestId("config-inspect-log4j2.logger.com.percussion.level"),
    );
    await screen.findByTestId("config-detail");

    // The entry itself is writable server-side, but Designer mode disables every write control.
    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.change(editor, { target: { value: "DEBUG" } });
    await clickSaveAndConfirm();
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("renders promoted startup knobs as editable typed editors (#9906)", async () => {
    mockedList.mockResolvedValue([STARTUP_PROCESS_ENTRY, STARTUP_DISABLED_LIST_ENTRY]);
    mockedGet.mockImplementation(async (key: string) =>
      key === "startupProcessManager.DISABLED"
        ? STARTUP_DISABLED_LIST_ENTRY
        : STARTUP_PROCESS_ENTRY,
    );
    mockedUpdate.mockImplementation(async (key: string, value: string) =>
      key === "startupProcessManager.DISABLED"
        ? { ...STARTUP_DISABLED_LIST_ENTRY, currentValue: value, modifiedFromDefault: true }
        : { ...STARTUP_PROCESS_ENTRY, currentValue: value, modifiedFromDefault: true },
    );
    render(<ConfigurationCatalogSection />);

    // Boolean toggle/select for startupProcessManager.PSTouchFiles: server vocabulary.
    fireEvent.click(await screen.findByTestId("config-inspect-startupProcessManager.PSTouchFiles"));
    await screen.findByTestId("config-detail");
    expect(screen.queryByTestId("config-readonly-hint")).toBeNull();
    const boolEditor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(boolEditor.tagName).toBe("SELECT");
    expect(Array.from(boolEditor.options).map((o) => o.value)).toEqual(["true", "false"]);
    expect(boolEditor.value).toBe("false");
    fireEvent.change(boolEditor, { target: { value: "true" } });
    fireEvent.click(screen.getByTestId("config-save-button"));
    // #9821: restart-required edits confirm in the masked-diff dialog first.
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith(
        "startupProcessManager.PSTouchFiles",
        "true",
        undefined,
      ),
    );

    // List chip editor for startupProcessManager.DISABLED.
    fireEvent.click(await screen.findByTestId("config-inspect-startupProcessManager.DISABLED"));
    await screen.findByTestId("config-detail");
    expect(screen.getByTestId("config-detail").textContent).toContain(
      "startupProcessManager.properties",
    );
    expect(screen.getByTestId("config-list-editor")).toBeDefined();
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "PSFixZerosInRelationshipProperties",
    );
    expect(screen.getByTestId("config-list-token-1").textContent).toContain(
      "PSFixOrphanedManagedLinks",
    );
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "PSFixStaleDataForContentTypes" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-token-2").textContent).toContain(
      "PSFixStaleDataForContentTypes",
    );
    fireEvent.click(screen.getByTestId("config-save-button"));
    // #9821: restart-required edits confirm in the masked-diff dialog first.
    await screen.findByTestId("config-save-confirm");
    fireEvent.click(screen.getByTestId("config-save-confirm-ok"));
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith(
        "startupProcessManager.DISABLED",
        "PSFixZerosInRelationshipProperties,PSFixOrphanedManagedLinks,PSFixStaleDataForContentTypes",
        undefined,
      ),
    );
  });

  it("keeps promoted startup knobs read-only for Designers (facets canEdit=false) (#9906)", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    mockedList.mockResolvedValue([STARTUP_PROCESS_ENTRY]);
    mockedGet.mockResolvedValue(STARTUP_PROCESS_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-startupProcessManager.PSTouchFiles"));
    await screen.findByTestId("config-detail");

    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(editor, { target: { value: "true" } });
    fireEvent.click(screen.getByTestId("config-save-button"));
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("renders CMS Jetty read-only domain rows masked and offers their categories/sources (#9236)", async () => {
    mockedList.mockResolvedValue([
      PERC_DS_PWD_ENTRY,
      TLS_SECRET_ENTRY,
      JVM_ENTRY,
      SHUTDOWN_KEY_ENTRY,
    ]);
    render(<ConfigurationCatalogSection />);

    for (const entry of [PERC_DS_PWD_ENTRY, TLS_SECRET_ENTRY, JVM_ENTRY, SHUTDOWN_KEY_ENTRY]) {
      expect(await screen.findByTestId(`config-readonly-${entry.key}`)).toBeDefined();
      expect(screen.getByTestId(`config-visibility-${entry.key}`).textContent).toContain("Admin");
    }
    expect(
      screen.getByTestId("config-current-jetty.sslContext.keyStorePassword").textContent?.trim(),
    ).toBe("********");
    expect(screen.getByTestId("config-current-jetty.shutdown.key").textContent?.trim()).toBe(
      "********",
    );
    expect(screen.getByTestId("config-current-jvm.xmx").textContent?.trim()).toBe("4096m");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("HTTP/TLS");
    expect(categoryOptions).toContain("JVM");
    expect(categoryOptions).toContain("Shutdown");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("perc-ds.properties");
    expect(sourceOptions).toContain("perc-ds.xml");
    expect(sourceOptions).toContain("installation.properties");
    expect(sourceOptions).toContain("perc-ssl.xml");
    expect(sourceOptions).toContain("jvm.ini");
    expect(sourceOptions).toContain("perc.ini");
    expect(sourceOptions).toContain("shutdown.ini");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "HTTP/TLS" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "installation.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "HTTP/TLS",
          sourceFile: "installation.properties",
        }),
      ),
    );
  });

  it("offers the Assembly, Import, and Licensing categories so all static keys are reachable (#9268)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    // Every static catalog category (#9268) plus the read-only domain categories are offered.
    for (const category of [
      "Assembly",
      "Import",
      "Licensing",
      "Server",
      "Threading",
      "Logging",
      "Security",
      "Publishing",
      "Session",
      "Search",
      "Cache",
      "Diagnostics",
      "Datasources",
      "HTTP/TLS",
      "JVM",
      "Shutdown",
    ]) {
      expect(categoryOptions).toContain(category);
    }

    for (const category of ["Assembly", "Import", "Licensing"]) {
      fireEvent.change(screen.getByTestId("config-category-filter"), {
        target: { value: category },
      });
      fireEvent.click(screen.getByTestId("config-refresh"));
      await waitFor(() =>
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ category }),
        ),
      );
    }
  });

  it("externalizes the audit ISO-8601 placeholder examples through ADMIN_MSG (#9268)", async () => {
    const translations: Record<string, string> = {
      "perc.ui.admin.configcatalog@2026-01-01T00:00:00Z": "2027-02-01T00:00:00Z",
      "perc.ui.admin.configcatalog@2026-12-31T23:59:59Z": "2027-12-31T23:59:59Z",
    };
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => translations[key] ?? key.slice(key.indexOf("@") + 1),
    };
    try {
      mockedList.mockResolvedValue([PORT]);
      mockedAudit.mockResolvedValue({ entries: [], total: 0, offset: 0, limit: 25 });
      render(<ConfigurationCatalogSection />);
      await screen.findByTestId("config-row-bindPort");

      fireEvent.click(screen.getByTestId("config-audit-button"));
      await screen.findByTestId("config-audit-panel");

      // A localized TMX segment renders in the placeholder: the TSX literal was externalized.
      expect(
        (screen.getByTestId("config-audit-filter-since") as HTMLInputElement).placeholder,
      ).toBe("2027-02-01T00:00:00Z");
      expect(
        (screen.getByTestId("config-audit-filter-until") as HTMLInputElement).placeholder,
      ).toBe("2027-12-31T23:59:59Z");
    } finally {
      delete (window as unknown as { I18N?: unknown }).I18N;
    }
  });

  it("disables edit controls for a CMS Jetty TLS secret entry (#9236)", async () => {
    mockedList.mockResolvedValue([TLS_SECRET_ENTRY]);
    mockedGet.mockResolvedValue(TLS_SECRET_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(
      await screen.findByTestId("config-inspect-jetty.sslContext.keyStorePassword"),
    );
    await waitFor(() => expect(screen.getByTestId("config-detail-readonly")).toBeDefined());
    expect(screen.getByTestId("config-detail-readonly").textContent).toMatch(/Yes/);
    expect(screen.getByTestId("config-readonly-hint").textContent).toContain(
      "installation.properties",
    );
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled).toBe(true);
  });

  // Outbound security & publishing domains (#9237): SSRF URL globs, proxy, delivery servers.
  const BLOCKED_URL_ENTRY = {
    key: "outbound.blockedUrls.pattern.0",
    displayName: "Blocked outbound URL pattern 1",
    category: "Outbound",
    sourceFile: "blockedUrls.properties",
    dataType: "string",
    currentValue: "http://169.254.169.254/*",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const PROXY_PASSWORD_ENTRY = {
    key: "proxy.config.0.password",
    displayName: "Proxy configuration 1 password",
    category: "Outbound",
    sourceFile: "proxy-config.xml",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const DELIVERY_URL_ENTRY = {
    key: "delivery.server.0.connectionUrl",
    displayName: "Delivery server (production) connection URL",
    category: "Publishing",
    sourceFile: "delivery-servers.xml",
    dataType: "string",
    currentValue: "http://dts.internal.example.com:9980",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  // Read-only system/config operational domains (#9270): audit logging, logger, object store,
  // auth types, and the remaining config.xml sections.
  // Read-only: audit-log.properties has no runtime consumer, so its knobs stay read-only (#9906).
  const AUDIT_LOG_ENTRY = {
    key: "auditLog.generateLog",
    displayName: "Generate audit log",
    category: "Audit",
    sourceFile: "audit-log.properties",
    dataType: "boolean",
    currentValue: "true",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const OBJECTSTORE_SECRET_ENTRY = {
    key: "objectStore.loginPw",
    displayName: "Object store login password",
    category: "ObjectStore",
    sourceFile: "objectstore.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const RXLOGGER_ENTRY = {
    key: "rxlogger.log4j.rootLogger",
    displayName: "Root logger configuration",
    category: "Logging",
    sourceFile: "rxlogger.properties",
    dataType: "string",
    currentValue: "INFO, console, file",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const AUTHTYPES_ENTRY = {
    key: "authTypes.authtype.0",
    displayName: "Auth type 0 implementation resource",
    category: "Auth",
    sourceFile: "authtypes.properties",
    dataType: "string",
    currentValue: "sys_casSupport/casSupport_0",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  // Read-only repository/startup/BrowserUISettings domains (#9314).
  const RXREPOSITORY_SECRET_ENTRY = {
    key: "rxrepository.PWD",
    displayName: "Repository password",
    category: "Datasources",
    sourceFile: "rxrepository.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const RXREPOSITORY_SERVER_ENTRY = {
    key: "rxrepository.DB_SERVER",
    displayName: "Repository database server",
    category: "Datasources",
    sourceFile: "rxrepository.properties",
    dataType: "string",
    currentValue: "jdbc:mysql://dbhost.example:3306/CMDB",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  // Promoted writable since #9906: typed true/false select, shipped default retained.
  const STARTUP_PROCESS_ENTRY = {
    key: "startupProcessManager.PSTouchFiles",
    displayName: "Touch web resources at startup",
    category: "Diagnostics",
    sourceFile: "startupProcessManager.properties",
    dataType: "boolean",
    currentValue: "false",
    defaultValue: "false",
    allowedValues: ["true", "false"],
    allowEmpty: false,
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: false,
  };

  const STARTUP_DISABLED_LIST_ENTRY = {
    key: "startupProcessManager.DISABLED",
    displayName: "Disabled startup processes",
    category: "Diagnostics",
    sourceFile: "startupProcessManager.properties",
    dataType: "list",
    // Space after the comma mirrors the shipped file; chips trim each token.
    currentValue: "PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks",
    defaultValue:
      "PSFixZerosInRelationshipProperties, PSFixOrphanedManagedLinks," +
      " PSFixStaleDataForContentTypes",
    allowEmpty: true,
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: true,
    readOnly: false,
  };

  const BROWSER_UI_ENTRY = {
    key: "browserUiSettings.ContentActions.uiType",
    displayName: "Browser UI setting ContentActions uiType",
    category: "Server",
    sourceFile: "config.xml",
    dataType: "string",
    currentValue: "actionMenu",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const CONFIG_XML_JDBC_ENTRY = {
    key: "jdbcDrivers.h2.className",
    displayName: "JDBC driver h2 className",
    category: "Datasources",
    sourceFile: "config.xml",
    dataType: "string",
    currentValue: "org.h2.Driver",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  it("offers Outbound category and outbound source files; outbound secrets render masked (#9237)", async () => {
    mockedList.mockResolvedValue([BLOCKED_URL_ENTRY, PROXY_PASSWORD_ENTRY, DELIVERY_URL_ENTRY]);
    mockedGet.mockResolvedValue(PROXY_PASSWORD_ENTRY);
    render(<ConfigurationCatalogSection />);

    expect(
      await screen.findByTestId("config-readonly-outbound.blockedUrls.pattern.0"),
    ).toBeDefined();
    expect(screen.getByTestId("config-readonly-delivery.server.0.connectionUrl")).toBeDefined();
    // The proxy secret cell renders only the mask.
    expect(screen.getByTestId("config-current-proxy.config.0.password").textContent?.trim()).toBe(
      "********",
    );

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Outbound");
    expect(categoryOptions).toContain("Publishing");
    expect(categoryOptions).toContain("Audit");
    expect(categoryOptions).toContain("ObjectStore");
    expect(categoryOptions).toContain("Auth");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("allowedUrls.properties");
    expect(sourceOptions).toContain("blockedUrls.properties");
    expect(sourceOptions).toContain("proxy-config.xml");
    expect(sourceOptions).toContain("delivery-servers.xml");
    expect(sourceOptions).toContain("audit-log.properties");
    expect(sourceOptions).toContain("rxlogger.properties");
    expect(sourceOptions).toContain("objectstore.properties");
    expect(sourceOptions).toContain("authtypes.properties");
    expect(sourceOptions).toContain("rxrepository.properties");
    expect(sourceOptions).toContain("startupProcessManager.properties");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Outbound" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "proxy-config.xml" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ category: "Outbound", sourceFile: "proxy-config.xml" }),
      ),
    );
  });

  it("disables edit/save for outbound read-only entries with the source-file hint (#9237)", async () => {
    mockedList.mockResolvedValue([DELIVERY_URL_ENTRY]);
    mockedGet.mockResolvedValue(DELIVERY_URL_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(
      await screen.findByTestId("config-inspect-delivery.server.0.connectionUrl"),
    );
    await waitFor(() => expect(screen.getByTestId("config-detail-readonly")).toBeDefined());
    expect(screen.getByTestId("config-readonly-hint").textContent).toContain(
      "delivery-servers.xml",
    );
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
  });

  // Read-only DTS security, Catalina, logging, and Tomcat 11 domains (#9271).
  const DTS_KEYSTORE_PASS_ENTRY = {
    key: "dts.catalina.https.keystorePass",
    displayName: "DTS Tomcat keystore password",
    category: "HTTP/TLS",
    sourceFile: "perc-catalina.properties",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const DTS_TOMCAT_SHUTDOWN_ENTRY = {
    key: "dts.tomcat.server.shutdown",
    displayName: "Tomcat server shutdown",
    category: "Tomcat",
    sourceFile: "server.xml",
    dataType: "string",
    currentValue: "********",
    secret: true,
    secretConfigured: true,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const DTS_SERVICE_LOG_ENTRY = {
    key: "dts.log4j2.caching.logger.root.level",
    displayName: "Root logger level",
    category: "Logging",
    sourceFile: "caching-log4j2.xml",
    dataType: "string",
    currentValue: "error",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  const DTS_SECURITY_ENTRY = {
    key: "dts.security.xframeOptionsPolicy",
    displayName: "DTS X-Frame-Options policy",
    category: "Security",
    sourceFile: "perc-security.properties",
    dataType: "string",
    currentValue: "SAMEORIGIN",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    readOnly: true,
  };

  it("renders DTS read-only domain rows masked and offers their categories/sources (#9271)", async () => {
    mockedList.mockResolvedValue([
      DTS_KEYSTORE_PASS_ENTRY,
      DTS_TOMCAT_SHUTDOWN_ENTRY,
      DTS_SERVICE_LOG_ENTRY,
      DTS_SECURITY_ENTRY,
    ]);
    render(<ConfigurationCatalogSection />);

    for (const entry of [
      DTS_KEYSTORE_PASS_ENTRY,
      DTS_TOMCAT_SHUTDOWN_ENTRY,
      DTS_SERVICE_LOG_ENTRY,
      DTS_SECURITY_ENTRY,
    ]) {
      expect(await screen.findByTestId(`config-readonly-${entry.key}`)).toBeDefined();
      expect(screen.getByTestId(`config-visibility-${entry.key}`).textContent).toContain("Admin");
    }
    expect(
      screen.getByTestId("config-current-dts.catalina.https.keystorePass").textContent?.trim(),
    ).toBe("********");
    expect(
      screen.getByTestId("config-current-dts.tomcat.server.shutdown").textContent?.trim(),
    ).toBe("********");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Tomcat");
    expect(categoryOptions).toContain("HTTP/TLS");
    expect(categoryOptions).toContain("Security");
    expect(categoryOptions).toContain("Logging");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("perc-catalina.properties");
    expect(sourceOptions).toContain("perc-security.properties");
    expect(sourceOptions).toContain("caching-log4j2.xml");
    expect(sourceOptions).toContain("comments-log4j2.xml");
    expect(sourceOptions).toContain("feeds-log4j2.xml");
    expect(sourceOptions).toContain("forms-log4j2.xml");
    expect(sourceOptions).toContain("membership-log4j2.xml");
    expect(sourceOptions).toContain("metadata-log4j2.xml");
    expect(sourceOptions).toContain("polls-log4j2.xml");
    expect(sourceOptions).toContain("catalina.properties");
    expect(sourceOptions).toContain("context.xml");
    expect(sourceOptions).toContain("server.xml");
    expect(sourceOptions).toContain("log4j2-tomcat.xml");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Tomcat" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "server.xml" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ category: "Tomcat", sourceFile: "server.xml" }),
      ),
    );
  });

  it("renders system/config read-only domain rows masked and offers their categories/sources (#9270)", async () => {
    mockedList.mockResolvedValue([
      AUDIT_LOG_ENTRY,
      OBJECTSTORE_SECRET_ENTRY,
      RXLOGGER_ENTRY,
      AUTHTYPES_ENTRY,
      CONFIG_XML_JDBC_ENTRY,
    ]);
    render(<ConfigurationCatalogSection />);

    for (const entry of [
      AUDIT_LOG_ENTRY,
      OBJECTSTORE_SECRET_ENTRY,
      RXLOGGER_ENTRY,
      AUTHTYPES_ENTRY,
      CONFIG_XML_JDBC_ENTRY,
    ]) {
      expect(await screen.findByTestId(`config-readonly-${entry.key}`)).toBeDefined();
      expect(screen.getByTestId(`config-visibility-${entry.key}`).textContent).toContain("Admin");
    }
    expect(
      screen.getByTestId("config-current-objectStore.loginPw").textContent?.trim(),
    ).toBe("********");
    expect(screen.getByTestId("config-current-auditLog.generateLog").textContent?.trim()).toBe(
      "true",
    );
    expect(
      screen.getByTestId("config-current-rxlogger.log4j.rootLogger").textContent?.trim(),
    ).toBe("INFO, console, file");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Audit");
    expect(categoryOptions).toContain("ObjectStore");
    expect(categoryOptions).toContain("Auth");
    expect(categoryOptions).toContain("Logging");
    expect(categoryOptions).toContain("Datasources");
    expect(categoryOptions).toContain("Outbound");
    expect(categoryOptions).toContain("Publishing");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("audit-log.properties");
    expect(sourceOptions).toContain("perc-auditlog.conf");
    expect(sourceOptions).toContain("rxlogger.properties");
    expect(sourceOptions).toContain("objectstore.properties");
    expect(sourceOptions).toContain("authtypes.properties");
    expect(sourceOptions).toContain("rxrepository.properties");
    expect(sourceOptions).toContain("startupProcessManager.properties");
    expect(sourceOptions).toContain("allowedUrls.properties");
    expect(sourceOptions).toContain("proxy-config.xml");
    expect(sourceOptions).toContain("delivery-servers.xml");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "ObjectStore" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "objectstore.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "ObjectStore",
          sourceFile: "objectstore.properties",
        }),
      ),
    );
  });

  it("renders repository, startup, and BrowserUISettings rows masked with filters (#9314, promoted startup flags #9906)", async () => {
    mockedList.mockResolvedValue([
      RXREPOSITORY_SECRET_ENTRY,
      RXREPOSITORY_SERVER_ENTRY,
      STARTUP_PROCESS_ENTRY,
      BROWSER_UI_ENTRY,
    ]);
    render(<ConfigurationCatalogSection />);

    for (const entry of [
      RXREPOSITORY_SECRET_ENTRY,
      RXREPOSITORY_SERVER_ENTRY,
      BROWSER_UI_ENTRY,
    ]) {
      expect(await screen.findByTestId(`config-readonly-${entry.key}`)).toBeDefined();
      expect(screen.getByTestId(`config-visibility-${entry.key}`).textContent).toContain("Admin");
    }
    // Promoted since #9906: the startup flag carries no Read-only badge (#9314 fixture flip).
    expect(screen.queryByTestId("config-readonly-startupProcessManager.PSTouchFiles")).toBeNull();
    expect(screen.getByTestId("config-current-rxrepository.PWD").textContent?.trim()).toBe(
      "********",
    );
    expect(
      screen.getByTestId("config-current-rxrepository.DB_SERVER").textContent?.trim(),
    ).toBe("jdbc:mysql://dbhost.example:3306/CMDB");
    expect(
      screen.getByTestId("config-current-startupProcessManager.PSTouchFiles").textContent?.trim(),
    ).toBe("false");
    expect(
      screen.getByTestId("config-current-browserUiSettings.ContentActions.uiType").textContent?.trim(),
    ).toBe("actionMenu");

    const categoryOptions = Array.from(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(categoryOptions).toContain("Diagnostics");
    expect(categoryOptions).toContain("Datasources");

    const sourceOptions = Array.from(
      (screen.getByTestId("config-source-filter") as HTMLSelectElement).options,
    ).map((o) => o.value);
    expect(sourceOptions).toContain("rxrepository.properties");
    expect(sourceOptions).toContain("startupProcessManager.properties");

    fireEvent.change(screen.getByTestId("config-category-filter"), {
      target: { value: "Diagnostics" },
    });
    fireEvent.change(screen.getByTestId("config-source-filter"), {
      target: { value: "startupProcessManager.properties" },
    });
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({
          category: "Diagnostics",
          sourceFile: "startupProcessManager.properties",
        }),
      ),
    );
  });

  it("disables edit controls for a system/config object store secret entry (#9270)", async () => {
    mockedList.mockResolvedValue([OBJECTSTORE_SECRET_ENTRY]);
    mockedGet.mockResolvedValue(OBJECTSTORE_SECRET_ENTRY);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-objectStore.loginPw"));
    await waitFor(() => expect(screen.getByTestId("config-detail-readonly")).toBeDefined());
    expect(screen.getByTestId("config-detail-readonly").textContent).toMatch(/Yes/);
    expect(screen.getByTestId("config-readonly-hint").textContent).toContain(
      "objectstore.properties",
    );
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("writable entries keep enabled edit controls and no read-only hint (#9122)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await waitFor(() => expect(screen.getByTestId("config-detail-readonly")).toBeDefined());
    expect(screen.getByTestId("config-detail-readonly").textContent).toMatch(/No/);
    expect(screen.queryByTestId("config-readonly-hint")).toBeNull();
    expect(
      (screen.getByTestId("config-edit-input") as HTMLInputElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("config-save-button") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("renders the catalog through SimpleCatalogTable with accessible headers and a keyboard-operable inspect button (#9127)", async () => {
    mockedList.mockResolvedValue([PORT, CONSOLE_COLUMNS]);
    mockedGet.mockResolvedValue(PORT);
    render(<ConfigurationCatalogSection />);

    const table = await screen.findByTestId("config-catalog-table");
    expect(table.tagName).toBe("TABLE");
    expect(screen.getByTestId("config-row-bindPort").tagName).toBe("TR");
    // Sortable headers append an aria-hidden direction glyph (#9654); Current value does not sort.
    expect(
      screen.getAllByRole("columnheader").map((h) => h.textContent),
    ).toEqual([
      // Bulk reset selection column (#9655): header cell holds the select-all checkbox.
      "",
      "Key ↕",
      "Current value",
      "Category ↕",
      "Source ↕",
      "Type ↕",
      "Visibility ↕",
      "Restart ↕",
      "Modified ↕",
    ]);
    expect(screen.getByTestId("config-select-all")).toBeDefined();
    // Badges and masked values survive the shared-table migration.
    expect(screen.getByTestId("config-visibility-bindPort").textContent).toMatch(/Admin/);
    expect(screen.getByTestId("config-visibility-consoleColumns").textContent).toMatch(
      /Developer/,
    );

    // Keyboard row selection is the native inspect button: it takes focus and
    // activates the detail load like any other button.
    const inspect = screen.getByTestId("config-inspect-bindPort") as HTMLButtonElement;
    inspect.focus();
    expect(document.activeElement).toBe(inspect);
    fireEvent.click(inspect);
    await waitFor(() => expect(screen.getByTestId("config-detail")).toBeDefined());
    expect(mockedGet).toHaveBeenCalledWith("bindPort");
  });

  it("audit panel lists masked change history via SimpleCatalogTable, filters server-side, and paginates (#9190)", async () => {
    mockedList.mockResolvedValue([PORT]);
    const bindUpdate = {
      key: "bindPort",
      action: "UPDATE",
      actor: "adminUser",
      timestamp: "2026-02-01T00:00:00Z",
      sourceFile: "server.properties",
      oldValueMasked: "9992",
      newValueMasked: "8080",
      restartRequired: true,
      backupFileName: "server.properties.bak.20260201000000000",
    };
    const secretUpdate = {
      key: "auth.mail.password",
      action: "UPDATE",
      actor: "adminUser",
      timestamp: "2026-02-01T00:00:05Z",
      sourceFile: "server.properties",
      oldValueMasked: "********",
      newValueMasked: "********",
      restartRequired: true,
    };
    mockedAudit.mockResolvedValueOnce({
      entries: [bindUpdate, secretUpdate],
      total: 30,
      offset: 0,
      limit: 25,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));

    await screen.findByTestId("config-audit-table");
    expect(mockedAudit).toHaveBeenCalledWith({
      key: "",
      actor: "",
      sourceFile: "",
      action: "",
      since: "",
      until: "",
      offset: 0,
      limit: 25,
    });
    expect(screen.getByTestId("config-audit-table").tagName).toBe("TABLE");
    expect(screen.getByTestId("config-audit-row-bindPort-0").textContent).toContain(
      "2026-02-01T00:00:00Z",
    );
    expect(screen.getByTestId("config-audit-before-bindPort-0").textContent).toContain("9992");
    expect(screen.getByTestId("config-audit-after-bindPort-0").textContent).toContain("8080");
    expect(screen.getByTestId("config-audit-before-auth.mail.password-1").textContent).toContain(
      "********",
    );
    expect(screen.getByTestId("config-audit-after-auth.mail.password-1").textContent).toContain(
      "********",
    );
    expect(screen.getByTestId("config-audit-summary").textContent).toContain("1-2");
    expect(screen.getByTestId("config-audit-summary").textContent).toContain("30");
    expect((screen.getByTestId("config-audit-prev") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-audit-next") as HTMLButtonElement).disabled).toBe(false);

    mockedAudit.mockResolvedValueOnce({
      entries: [{ ...bindUpdate, timestamp: "2026-01-31T00:00:00Z" }],
      total: 30,
      offset: 25,
      limit: 25,
    });
    fireEvent.click(screen.getByTestId("config-audit-next"));
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-summary").textContent).toContain("26-26"),
    );
    expect(mockedAudit).toHaveBeenLastCalledWith({
      key: "",
      actor: "",
      sourceFile: "",
      action: "",
      since: "",
      until: "",
      offset: 25,
      limit: 25,
    });

    fireEvent.change(screen.getByTestId("config-audit-filter-key"), {
      target: { value: "auth.mail.password" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-actor"), {
      target: { value: "adminUser" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-source"), {
      target: { value: "config.xml" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-action"), {
      target: { value: "UPDATE" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-since"), {
      target: { value: "2026-02-01T00:00:00Z" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-until"), {
      target: { value: "2026-02-02T00:00:00Z" },
    });
    mockedAudit.mockResolvedValueOnce({
      entries: [secretUpdate],
      total: 1,
      offset: 0,
      limit: 25,
    });
    fireEvent.click(screen.getByTestId("config-audit-apply"));
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith({
        key: "auth.mail.password",
        actor: "adminUser",
        sourceFile: "config.xml",
        action: "UPDATE",
        since: "2026-02-01T00:00:00Z",
        until: "2026-02-02T00:00:00Z",
        offset: 0,
        limit: 25,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-summary").textContent).toContain("1-1 of 1"),
    );
    expect((screen.getByTestId("config-audit-next") as HTMLButtonElement).disabled).toBe(true);

    fireEvent.click(screen.getByTestId("config-audit-close"));
    expect(screen.queryByTestId("config-audit-panel")).toBeNull();
  });

  it("audit panel shows retention health and pruned warning from stats (#9839)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValue({
      entries: [],
      total: 0,
      offset: 0,
      limit: 25,
    });
    mockedAuditStats.mockResolvedValue({
      retainedCount: 2,
      maxEntries: 2000,
      maxAgeDays: 0,
      rotatedMaxEntries: 2000,
      rotatedCount: 3,
      prunedCount: 5,
      pruningOccurred: true,
      oldestTimestamp: "2026-02-01T00:00:03Z",
      newestTimestamp: "2026-02-01T00:00:04Z",
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));

    const retention = await screen.findByTestId("config-audit-retention");
    expect(retention.textContent).toContain("2 of 2000");
    expect(retention.textContent).toContain("2026-02-01T00:00:03Z");
    expect(retention.textContent).toContain("2026-02-01T00:00:04Z");
    const pruned = await screen.findByTestId("config-audit-retention-pruned");
    expect(pruned.textContent).toContain("5");
    expect(pruned.textContent).toContain("3");
  });

  it("audit Clear filters resets drafts and applied snapshot and reloads unfiltered (#9839)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValue({
      entries: [],
      total: 0,
      offset: 0,
      limit: 25,
    });
    mockedAuditStats.mockResolvedValue({
      retainedCount: 0,
      maxEntries: 2000,
      maxAgeDays: 0,
      rotatedMaxEntries: 2000,
      rotatedCount: 0,
      prunedCount: 0,
      pruningOccurred: false,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));
    await screen.findByTestId("config-audit-panel");

    fireEvent.change(screen.getByTestId("config-audit-filter-key"), {
      target: { value: "bindPort" },
    });
    fireEvent.change(screen.getByTestId("config-audit-filter-actor"), {
      target: { value: "adminUser" },
    });
    fireEvent.click(screen.getByTestId("config-audit-apply"));
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith(
        expect.objectContaining({ key: "bindPort", actor: "adminUser", offset: 0 }),
      ),
    );

    fireEvent.click(screen.getByTestId("config-audit-clear-filters"));
    expect(
      (screen.getByTestId("config-audit-filter-key") as HTMLInputElement).value,
    ).toBe("");
    expect(
      (screen.getByTestId("config-audit-filter-actor") as HTMLInputElement).value,
    ).toBe("");
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith(
        expect.objectContaining({
          key: "",
          actor: "",
          sourceFile: "",
          action: "",
          since: "",
          until: "",
          offset: 0,
        }),
      ),
    );
  });

  it("audit pagination uses applied filters after an unapplied draft edit, and Apply restarts at offset 0 (#9190, #9215)", async () => {
    mockedList.mockResolvedValue([PORT]);
    const bindUpdate = {
      key: "bindPort",
      action: "UPDATE",
      actor: "adminUser",
      timestamp: "2026-02-01T00:00:00Z",
      sourceFile: "server.properties",
      oldValueMasked: "9992",
      newValueMasked: "8080",
      restartRequired: true,
      backupFileName: "server.properties.bak.20260201000000000",
    };
    mockedAudit.mockResolvedValueOnce({
      entries: [bindUpdate],
      total: 30,
      offset: 0,
      limit: 25,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));
    await screen.findByTestId("config-audit-table");

    // Edit the draft key filter but do NOT click Apply: the displayed page is
    // still the applied ("") filter set, so Next must paginate that set at
    // offset 25 — never the draft value with the previous offset (#9215).
    fireEvent.change(screen.getByTestId("config-audit-filter-key"), {
      target: { value: "auth.mail.password" },
    });
    mockedAudit.mockResolvedValueOnce({
      entries: [{ ...bindUpdate, timestamp: "2026-01-31T00:00:00Z" }],
      total: 30,
      offset: 25,
      limit: 25,
    });
    fireEvent.click(screen.getByTestId("config-audit-next"));
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith({
        key: "",
        actor: "",
        sourceFile: "",
        action: "",
        since: "",
        until: "",
        offset: 25,
        limit: 25,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-summary").textContent).toContain("26-26"),
    );
    // The unapplied draft edit is left intact in the input for Apply.
    expect(
      (screen.getByTestId("config-audit-filter-key") as HTMLInputElement).value,
    ).toBe("auth.mail.password");

    // Prev likewise replays the applied filters, not the draft.
    mockedAudit.mockResolvedValueOnce({
      entries: [bindUpdate],
      total: 30,
      offset: 0,
      limit: 25,
    });
    fireEvent.click(screen.getByTestId("config-audit-prev"));
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith({
        key: "",
        actor: "",
        sourceFile: "",
        action: "",
        since: "",
        until: "",
        offset: 0,
        limit: 25,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-summary").textContent).toContain("1-1 of 30"),
    );

    // Apply promotes the draft to the applied snapshot and restarts at offset 0.
    mockedAudit.mockResolvedValueOnce({
      entries: [{ ...bindUpdate, key: "auth.mail.password" }],
      total: 1,
      offset: 0,
      limit: 25,
    });
    fireEvent.click(screen.getByTestId("config-audit-apply"));
    await waitFor(() =>
      expect(mockedAudit).toHaveBeenLastCalledWith({
        key: "auth.mail.password",
        actor: "",
        sourceFile: "",
        action: "",
        since: "",
        until: "",
        offset: 0,
        limit: 25,
      }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-summary").textContent).toContain("1-1 of 1"),
    );
  });

  it("audit panel shows the empty state and surfaces forbidden/validation errors inline (#9190)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValueOnce({ entries: [], total: 0, offset: 0, limit: 25 });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));

    await screen.findByTestId("config-audit-empty");
    expect(screen.getByTestId("config-audit-summary").textContent).toContain("0-0 of 0");
    expect((screen.getByTestId("config-audit-prev") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-audit-next") as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByTestId("config-audit-table")).toBeNull();

    fireEvent.click(screen.getByTestId("config-audit-close"));
    expect(screen.queryByTestId("config-audit-panel")).toBeNull();

    mockedAudit.mockRejectedValueOnce(new ConfigurationCatalogForbiddenError());
    fireEvent.click(screen.getByTestId("config-audit-button"));
    const forbidden = await screen.findByTestId("config-audit-error");
    expect(forbidden.textContent).toMatch(/Admin role is required/);
    expect(screen.queryByTestId("config-audit-table")).toBeNull();

    fireEvent.click(screen.getByTestId("config-audit-close"));
    mockedAudit.mockRejectedValueOnce(
      new ConfigurationCatalogValidationError("Invalid since timestamp 'nope'"),
    );
    fireEvent.click(screen.getByTestId("config-audit-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-audit-error").textContent).toContain(
        "Invalid since timestamp",
      ),
    );
    // Audit failures never blank the browsable catalog.
    expect(screen.getByTestId("config-catalog-table")).toBeDefined();
  });

  it("audit export buttons download the applied-filter export and surface inline errors (#9269)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValue({
      entries: [
        {
          key: "bindPort",
          action: "UPDATE",
          actor: "adminUser",
          timestamp: "2026-02-01T00:00:00Z",
          sourceFile: "server.properties",
          oldValueMasked: "9992",
          newValueMasked: "8080",
          restartRequired: true,
        },
      ],
      total: 1,
      offset: 0,
      limit: 25,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-audit-button"));
    await screen.findByTestId("config-audit-table");

    // Draft action edit that is NOT applied: export must use the applied snapshot (action ""),
    // exactly like pagination (#9215 semantics, #9269).
    fireEvent.change(screen.getByTestId("config-audit-filter-action"), {
      target: { value: "ROLLBACK" },
    });
    mockedAuditExport.mockResolvedValueOnce({
      filename: "configuration-catalog-audit-export.csv",
      format: "csv",
      text: "timestamp,key,action\r\n2026-02-01T00:00:00Z,bindPort,UPDATE\r\n",
      entryCount: 1,
      contentType: "text/csv",
      contentDisposition: 'attachment; filename="configuration-catalog-audit-export.csv"',
    } as Awaited<ReturnType<typeof configApi.exportConfigurationCatalogAudit>>);
    fireEvent.click(screen.getByTestId("config-audit-export-csv"));
    await waitFor(() =>
      expect(
        screen.getByTestId("config-audit-export-success").textContent,
      ).toContain("1 entries"),
    );
    expect(mockedAuditExport).toHaveBeenLastCalledWith(
      { key: "", actor: "", sourceFile: "", action: "", since: "", until: "" },
      "csv",
    );
    expect((screen.getByTestId("config-audit-export-csv") as HTMLButtonElement).disabled).toBe(
      false,
    );

    // A failed export surfaces inline, clears the success line, and keeps the panel/catalog.
    mockedAuditExport.mockRejectedValueOnce(new ConfigurationCatalogForbiddenError());
    fireEvent.click(screen.getByTestId("config-audit-export-json"));
    const exportError = await screen.findByTestId("config-audit-export-error");
    expect(exportError.textContent).toMatch(/Admin role is required/);
    expect(screen.queryByTestId("config-audit-export-success")).toBeNull();
    expect(mockedAuditExport).toHaveBeenLastCalledWith(
      { key: "", actor: "", sourceFile: "", action: "", since: "", until: "" },
      "json",
    );
    expect(screen.getByTestId("config-catalog-table")).toBeDefined();
  });

  // #9397: schema-driven editor controls + constraint metadata from the server.
  const LOG_TO = {
    key: "logTo",
    displayName: "Log destination",
    category: "Server",
    sourceFile: "server.properties",
    dataType: "string",
    defaultValue: "FILE",
    currentValue: "FILE",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    allowedValues: ["DBMS", "FILE"],
    allowEmpty: false,
  };

  const PROXY_PROTOCOL = {
    key: "proxyProtocol",
    displayName: "Proxy protocol",
    category: "Server",
    sourceFile: "server.properties",
    dataType: "string",
    defaultValue: "",
    currentValue: "HTTP",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: true,
    allowedValues: ["http", "https"],
    allowEmpty: true,
  };

  const BOUNDED_PORT = {
    ...PORT,
    allowedValues: undefined,
    allowEmpty: false,
    minValue: 1,
    maxValue: 65535,
  };

  const MIN_ONLY_DELAY = {
    key: "responseCloseDelay",
    displayName: "Response close delay (ms)",
    category: "Threading",
    sourceFile: "server.properties",
    dataType: "integer",
    defaultValue: "10",
    currentValue: "25",
    secret: false,
    restartRequired: false,
    visibility: "ADMIN",
    modifiedFromDefault: true,
    allowEmpty: false,
    minValue: 10,
  };

  const MAX_ONLY_NUMERIC = {
    key: "maxOnlyExample",
    displayName: "Max only example",
    category: "Server",
    sourceFile: "server.properties",
    dataType: "integer",
    defaultValue: "5",
    currentValue: "5",
    secret: false,
    restartRequired: false,
    visibility: "ADMIN",
    modifiedFromDefault: false,
    allowEmpty: false,
    maxValue: 5,
  };

  it("renders enum keys as a schema-driven select from allowedValues and saves the chosen value (#9397)", async () => {
    mockedList.mockResolvedValue([LOG_TO]);
    mockedGet.mockResolvedValue(LOG_TO);
    mockedUpdate.mockResolvedValue({ ...LOG_TO, currentValue: "DBMS" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-logTo"));
    await screen.findByTestId("config-detail");

    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.tagName).toBe("SELECT");
    expect(Array.from(editor.options).map((o) => o.value)).toEqual(["DBMS", "FILE"]);
    expect(editor.value).toBe("FILE");

    fireEvent.change(editor, { target: { value: "DBMS" } });
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith("logTo", "DBMS", undefined));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("DBMS"),
    );
  });

  it("adds a localized empty option to an enum select when allowEmpty is true and normalizes case (#9397)", async () => {
    mockedList.mockResolvedValue([PROXY_PROTOCOL]);
    mockedGet.mockResolvedValue(PROXY_PROTOCOL);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-proxyProtocol"));
    await screen.findByTestId("config-detail");

    const editor = screen.getByTestId("config-edit-input") as HTMLSelectElement;
    expect(editor.tagName).toBe("SELECT");
    expect(Array.from(editor.options).map((o) => o.value)).toEqual(["", "http", "https"]);
    // "HTTP" normalizes to the matching allowed value so the select shows the real option.
    expect(editor.value).toBe("http");
    expect(Array.from(editor.options).map((o) => o.textContent)).toContain("Not set");

    // Saving the explicit unset option sends the empty value.
    mockedUpdate.mockResolvedValue({ ...PROXY_PROTOCOL, currentValue: "" });
    fireEvent.change(editor, { target: { value: "" } });
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith("proxyProtocol", "", undefined));
  });

  it("renders bounded numeric keys as number inputs with min/max attributes and localized constraint hints (#9397)", async () => {
    mockedList.mockResolvedValue([BOUNDED_PORT, MIN_ONLY_DELAY, MAX_ONLY_NUMERIC]);
    mockedGet.mockImplementation(async (key: string) => {
      if (key === "bindPort") return BOUNDED_PORT;
      if (key === "responseCloseDelay") return MIN_ONLY_DELAY;
      return MAX_ONLY_NUMERIC;
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.click(screen.getByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    let input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.type).toBe("number");
    expect(input.getAttribute("min")).toBe("1");
    expect(input.getAttribute("max")).toBe("65535");
    expect(input.value).toBe("8080");
    expect(screen.getByTestId("config-constraint-hint").textContent).toContain(
      "Allowed range: 1 to 65535",
    );

    fireEvent.click(screen.getByTestId("config-detail-close"));
    fireEvent.click(screen.getByTestId("config-inspect-responseCloseDelay"));
    await screen.findByTestId("config-detail");
    input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    expect(input.type).toBe("number");
    expect(input.getAttribute("min")).toBe("10");
    expect(input.getAttribute("max")).toBeNull();
    expect(screen.getByTestId("config-constraint-hint").textContent).toContain("Minimum: 10");

    fireEvent.click(screen.getByTestId("config-detail-close"));
    fireEvent.click(screen.getByTestId("config-inspect-maxOnlyExample"));
    await screen.findByTestId("config-detail");
    input = screen.getByTestId("config-edit-input") as HTMLInputElement;
    expect(input.type).toBe("number");
    expect(input.getAttribute("min")).toBeNull();
    expect(input.getAttribute("max")).toBe("5");
    expect(screen.getByTestId("config-constraint-hint").textContent).toContain("Maximum: 5");
  });

  it("blocks out-of-range, non-integer, and blank numeric edits client-side with inline errors (#9397)", async () => {
    mockedList.mockResolvedValue([BOUNDED_PORT]);
    mockedGet.mockResolvedValue(BOUNDED_PORT);
    mockedUpdate.mockResolvedValue({ ...BOUNDED_PORT, currentValue: "65535" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    const input = screen.getByTestId("config-edit-input") as HTMLInputElement;

    fireEvent.change(input, { target: { value: "70000" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-error").textContent).toContain("at most 65535"),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "0" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-error").textContent).toContain("at least 1"),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "2.5" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-error").textContent).toMatch(/whole number/),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-error").textContent).toMatch(/whole number/),
    );
    expect(mockedUpdate).not.toHaveBeenCalled();

    // A value at the advertised upper bound passes client validation and saves.
    fireEvent.change(input, { target: { value: "65535" } });
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith("bindPort", "65535", undefined));
  });

  it("populates category/source filters and pill counts from server facets (#9482)", async () => {
    mockedFacets.mockResolvedValue({
      categories: ["AlphaDomain", "Server"],
      sourceFiles: ["alpha.properties", "server.properties"],
      total: 7,
      modifiedCount: 2,
      pendingRestartCount: 3,
      readOnlyCount: 4,
      writableCount: 3,
      inMemoryDriftCount: 0,
      secretCount: 0,
      restartRequiredCount: 0,
      types: [],
    });
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    await waitFor(() =>
      expect(
        screen
          .getByTestId("config-category-filter")
          .querySelector('option[value="AlphaDomain"]'),
      ).not.toBeNull(),
    );
    expect(
      screen
        .getByTestId("config-source-filter")
        .querySelector('option[value="alpha.properties"]'),
    ).not.toBeNull();
    expect(screen.getByTestId("config-access-all").textContent).toContain("(7)");
    expect(screen.getByTestId("config-access-writable").textContent).toContain("(3)");
    expect(screen.getByTestId("config-access-readonly").textContent).toContain("(4)");
    expect(screen.getByTestId("config-modified-only").parentElement?.textContent).toContain(
      "(2)",
    );
    expect(
      screen.getByTestId("config-pending-restart-only").parentElement?.textContent,
    ).toContain("(3)");
  });

  it("sends browse filter toggles to GET /configcatalog as server-side params (#9482)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ modifiedOnly: true }),
      ),
    );

    fireEvent.click(screen.getByTestId("config-pending-restart-only"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ modifiedOnly: true, pendingRestart: true }),
      ),
    );

    fireEvent.click(screen.getByTestId("config-access-readonly"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({
          modifiedOnly: true,
          pendingRestart: true,
          readOnly: true,
        }),
      ),
    );

    fireEvent.click(screen.getByTestId("config-access-writable"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ readOnly: false }),
      ),
    );

    fireEvent.change(screen.getByTestId("config-visibility-filter"), {
      target: { value: "DEVELOPER" },
    });
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ visibility: "DEVELOPER", readOnly: false }),
      ),
    );

    fireEvent.click(screen.getByTestId("config-clear-filters"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith({
        query: "",
        category: undefined,
        sourceFile: undefined,
      }),
    );
  });

  it("falls back to entry-derived filter options when facets are unavailable (#9482)", async () => {
    mockedFacets.mockRejectedValue(new Error("facets unavailable"));
    const custom = {
      ...PORT,
      key: "customKey",
      category: "CustomDomain",
      sourceFile: "custom.properties",
    };
    mockedList.mockResolvedValue([custom]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-customKey");

    expect(
      screen
        .getByTestId("config-category-filter")
        .querySelector('option[value="CustomDomain"]'),
    ).not.toBeNull();
    expect(
      screen
        .getByTestId("config-source-filter")
        .querySelector('option[value="custom.properties"]'),
    ).not.toBeNull();
    // No facets counts when the facets request failed.
    expect(screen.getByTestId("config-access-all").textContent).not.toContain("(");
  });

  it("renders read-only Designer mode from facets canEdit=false (#9653)", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    const designerRow = { ...CONSOLE_COLUMNS, modifiedFromDefault: true };
    mockedList.mockResolvedValue([designerRow]);
    mockedGet.mockResolvedValue(designerRow);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-consoleColumns");

    // Clear read-only notice for Designer callers.
    expect(screen.getByTestId("config-readonly-banner").textContent).toMatch(/Read-only mode/);
    // Admin-only toolbar actions are hidden.
    expect(screen.queryByTestId("config-import-button")).toBeNull();
    expect(screen.queryByTestId("config-audit-button")).toBeNull();
    // No ADMIN option in the Visibility filter; DEVELOPER stays selectable.
    const visibilitySelect = screen.getByTestId("config-visibility-filter");
    expect(visibilitySelect.querySelector('option[value="ADMIN"]')).toBeNull();
    expect(visibilitySelect.querySelector('option[value="DEVELOPER"]')).not.toBeNull();
    // Export remains available (Admin-or-Designer read capability).
    expect(screen.getByTestId("config-export-button")).toBeTruthy();

    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await screen.findByTestId("config-detail");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-rollback-button") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("config-reset-button") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("config-history-button") as HTMLButtonElement).disabled).toBe(true);

    // Programmatic submit cannot bypass the read-only guard.
    fireEvent.submit(screen.getByTestId("config-save-button").closest("form") as HTMLElement);
    expect(mockedUpdate).not.toHaveBeenCalled();
    expect(mockedHistory).not.toHaveBeenCalled();
  });

  it("keeps Admin edit controls and ADMIN visibility option when facets canEdit is true (#9653)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    expect(screen.queryByTestId("config-readonly-banner")).toBeNull();
    expect(screen.getByTestId("config-import-button")).toBeTruthy();
    expect(screen.getByTestId("config-audit-button")).toBeTruthy();
    expect(
      screen.getByTestId("config-visibility-filter").querySelector('option[value="ADMIN"]'),
    ).not.toBeNull();
  });

  it("treats absent facets canEdit as editable for legacy payloads (#9653)", async () => {
    const legacyFacets: Partial<ConfigurationCatalogFacets> = { ...DEFAULT_FACETS };
    delete legacyFacets.canEdit;
    mockedFacets.mockResolvedValue(legacyFacets as ConfigurationCatalogFacets);
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    expect(screen.queryByTestId("config-readonly-banner")).toBeNull();
    expect(screen.getByTestId("config-import-button")).toBeTruthy();
    expect(
      screen.getByTestId("config-visibility-filter").querySelector('option[value="ADMIN"]'),
    ).not.toBeNull();
  });

  it("closes Admin-only panels opened before read-only facets resolve (#9653)", async () => {
    const facets = deferred<ConfigurationCatalogFacets>();
    mockedFacets.mockReturnValueOnce(facets.promise);
    mockedAudit.mockResolvedValue({ entries: [], total: 0, offset: 0, limit: 25 });
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    // Before facets resolve the screen still looks editable, so a caller can open
    // the Admin-only Import and Audit panels.
    fireEvent.click(screen.getByTestId("config-import-button"));
    expect(screen.getByTestId("config-import-panel")).toBeTruthy();
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: '{"entries":[{"key":"bindPort","currentValue":"9090"}]}' },
    });
    fireEvent.click(screen.getByTestId("config-audit-button"));
    expect(screen.getByTestId("config-audit-panel")).toBeTruthy();

    await act(async () => {
      facets.resolve({ ...DEFAULT_FACETS, canEdit: false });
    });
    await screen.findByTestId("config-readonly-banner");

    // Read-only capability closes both open panels and hides their triggers, so no
    // Admin-only import/audit request remains reachable.
    expect(screen.queryByTestId("config-import-panel")).toBeNull();
    expect(screen.queryByTestId("config-audit-panel")).toBeNull();
    expect(screen.queryByTestId("config-import-button")).toBeNull();
    expect(screen.queryByTestId("config-audit-button")).toBeNull();
    expect(mockedImport).not.toHaveBeenCalled();
    expect(mockedImportProperties).not.toHaveBeenCalled();
  });

  it("hides bulk reset and disables selection for read-only Designer callers (#9653/#9655)", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    // Designer callers browse read-only: no bulk-reset affordance is usable even on a
    // modified writable row, and selection checkboxes (row + select-all) are disabled.
    expect(screen.queryByTestId("config-bulk-reset-button")).toBeNull();
    expect(
      (screen.getByTestId("config-select-bindPort") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-select-bindPort") as HTMLInputElement).checked,
    ).toBe(false);
    expect((screen.getByTestId("config-select-all") as HTMLInputElement).disabled).toBe(true);
    expect(mockedBulkReset).not.toHaveBeenCalled();
  });

  it("closes an open bulk-reset preview when read-only facets resolve (#9653/#9655)", async () => {
    const facets = deferred<ConfigurationCatalogFacets>();
    mockedFacets.mockReturnValueOnce(facets.promise);
    mockedList.mockResolvedValue([PORT]);
    mockedBulkReset.mockResolvedValue({
      dryRun: true,
      applied: false,
      requestedCount: 1,
      changedCount: 1,
      unchangedCount: 0,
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
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    // Before facets resolve the screen looks editable: select the row and open the
    // dry-run preview (the only bulk-reset request made in this test).
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    expect(await screen.findByTestId("config-bulk-reset-panel")).toBeDefined();
    expect(mockedBulkReset).toHaveBeenCalledWith(["bindPort"], true);

    await act(async () => {
      facets.resolve({ ...DEFAULT_FACETS, canEdit: false });
    });
    await screen.findByTestId("config-readonly-banner");

    // Read-only capability closes the preview, hides the trigger, and clears the
    // selection so no apply remains reachable; the preview request stays the only call.
    expect(screen.queryByTestId("config-bulk-reset-panel")).toBeNull();
    expect(screen.queryByTestId("config-bulk-reset-button")).toBeNull();
    expect(
      (screen.getByTestId("config-select-bindPort") as HTMLInputElement).checked,
    ).toBe(false);
    expect(mockedBulkReset).toHaveBeenCalledTimes(1);
  });

  it("reconciles a filtered-out row when a save makes it match the active filter (#9482)", async () => {
    const unmodified = {
      ...PORT,
      key: "responseCloseDelay",
      displayName: "Response close delay",
      category: "Threading",
      defaultValue: "10",
      currentValue: "10",
      modifiedFromDefault: false,
    };
    mockedList.mockResolvedValueOnce([unmodified]).mockResolvedValueOnce([]);
    mockedGet.mockResolvedValue(unmodified);
    mockedUpdate.mockResolvedValue({
      ...unmodified,
      currentValue: "25",
      modifiedFromDefault: true,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-responseCloseDelay"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() =>
      expect(screen.queryByTestId("config-row-responseCloseDelay")).toBeNull(),
    );

    fireEvent.change(screen.getByTestId("config-edit-input"), {
      target: { value: "25" },
    });
    await clickSaveAndConfirm();

    expect(await screen.findByTestId("config-row-responseCloseDelay")).toBeDefined();
    expect(
      screen.getByTestId("config-current-responseCloseDelay").textContent,
    ).toContain("25");
  });

  it("ignores stale facet responses that resolve after a newer one (#9482)", async () => {
    const first = deferred<typeof DEFAULT_FACETS>();
    const second = deferred<typeof DEFAULT_FACETS>();
    mockedFacets.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-refresh"));
    await waitFor(() => expect(mockedFacets).toHaveBeenCalledTimes(2));

    await act(async () => {
      second.resolve({ ...DEFAULT_FACETS, total: 12, modifiedCount: 5 });
    });
    await waitFor(() =>
      expect(screen.getByTestId("config-access-all").textContent).toContain("(12)"),
    );

    await act(async () => {
      first.resolve({ ...DEFAULT_FACETS, total: 3, modifiedCount: 1 });
    });
    expect(screen.getByTestId("config-access-all").textContent).toContain("(12)");
  });

  it("reconciles writes against applied filters, not unsubmitted search drafts (#9482)", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedUpdate.mockResolvedValue({ ...PORT, currentValue: "9090" });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    // Typing a search draft does not reload the table; a save must not drop the row.
    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "consoleColumns" },
    });
    fireEvent.change(screen.getByTestId("config-edit-input"), {
      target: { value: "9090" },
    });
    await clickSaveAndConfirm();

    await waitFor(() =>
      expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9090"),
    );
  });

  it("keeps a reset row in the All view when Modified-only was disabled mid-write (#9482)", async () => {
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    const resetDeferred = deferred<typeof PORT>();
    try {
      mockedList.mockResolvedValue([PORT]);
      mockedGet.mockResolvedValue(PORT);
      mockedReset.mockReturnValue(resetDeferred.promise);
      render(<ConfigurationCatalogSection />);
      fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
      await screen.findByTestId("config-detail");

      fireEvent.click(screen.getByTestId("config-modified-only"));
      await waitFor(() =>
        expect(mockedList).toHaveBeenLastCalledWith(
          expect.objectContaining({ modifiedOnly: true }),
        ),
      );

      fireEvent.click(screen.getByTestId("config-reset-button"));
      fireEvent.click(await screen.findByTestId("config-reset-confirm-ok"));
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      await waitFor(() => expect(mockedReset).toHaveBeenCalled());

      // Disable Modified-only while the reset request is still in flight.
      fireEvent.click(screen.getByTestId("config-modified-only"));
      await waitFor(() =>
        expect(screen.getByTestId("config-modified-only") as HTMLInputElement).toHaveProperty(
          "checked",
          false,
        ),
      );

      await act(async () => {
        resetDeferred.resolve({
          ...PORT,
          currentValue: "9992",
          modifiedFromDefault: false,
          pendingRestart: false,
        });
      });

      await waitFor(() =>
        expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9992"),
      );
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("keeps a completed write when a pending filter response returns a pre-write snapshot (#9482)", async () => {
    const unmodified = {
      ...PORT,
      key: "responseCloseDelay",
      displayName: "Response close delay",
      category: "Threading",
      defaultValue: "10",
      currentValue: "10",
      modifiedFromDefault: false,
    };
    const pendingFilter = deferred<typeof PORT[]>();
    mockedList.mockResolvedValueOnce([unmodified]).mockReturnValueOnce(pendingFilter.promise);
    mockedGet.mockResolvedValue(unmodified);
    mockedUpdate.mockResolvedValue({
      ...unmodified,
      currentValue: "25",
      modifiedFromDefault: true,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-responseCloseDelay"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() => expect(mockedList).toHaveBeenCalledTimes(2));

    fireEvent.change(screen.getByTestId("config-edit-input"), {
      target: { value: "25" },
    });
    await clickSaveAndConfirm();
    expect(await screen.findByTestId("config-row-responseCloseDelay")).toBeDefined();

    // The earlier filter request resolves late with the pre-save empty list.
    await act(async () => {
      pendingFilter.resolve([]);
    });
    expect(screen.getByTestId("config-row-responseCloseDelay")).toBeDefined();
    expect(
      screen.getByTestId("config-current-responseCloseDelay").textContent,
    ).toContain("25");
  });

  it("reloads after import with the latest applied filters, not the captured ones (#9482)", async () => {
    const applyJson = JSON.stringify({
      schemaVersion: "1",
      entries: [{ key: "bindPort", currentValue: "8080" }],
    });
    const applyDeferred = deferred<Awaited<ReturnType<typeof configApi.importConfigurationCatalog>>>();
    mockedList.mockResolvedValue([PORT]);
    mockedImport
      .mockResolvedValueOnce({
        dryRun: true,
        schemaVersion: "1",
        applied: false,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        skippedCount: 0,
        appliedCount: 0,
        restartRequiredKeys: [],
        backupFileNames: [],
        rows: [
          {
            key: "bindPort",
            sourceFile: "server.properties",
            currentValue: "9992",
            proposedValue: "8080",
            status: "CHANGED",
            restartRequired: true,
          },
        ],
      })
      .mockReturnValueOnce(applyDeferred.promise);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.click(screen.getByTestId("config-modified-only"));
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: applyJson },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await screen.findByTestId("config-import-apply-button");
    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    fireEvent.click(screen.getByTestId("config-import-confirm-button"));
    await waitFor(() => expect(mockedImport).toHaveBeenCalledTimes(2));

    // User disables Modified-only while the apply is still pending.
    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() =>
      expect(
        mockedList.mock.calls[mockedList.mock.calls.length - 1][0]?.modifiedOnly,
      ).toBeUndefined(),
    );

    await act(async () => {
      applyDeferred.resolve({
        dryRun: false,
        schemaVersion: "1",
        applied: true,
        changedCount: 1,
        unchangedCount: 0,
        invalidCount: 0,
        skippedCount: 0,
        appliedCount: 1,
        restartRequiredKeys: [],
        backupFileNames: [],
        rows: [],
      });
    });
    await screen.findByTestId("config-import-success");

    const lastFilters = mockedList.mock.calls[mockedList.mock.calls.length - 1][0];
    expect(lastFilters?.modifiedOnly).toBeUndefined();
    expect(lastFilters?.query).toBe("");
  });

  it("keeps the pending-restart banner when a server-side browse filter excludes the pending key (#9482)", async () => {
    const pendingPort = { ...PORT, pendingRestart: true, changedBy: "adminUser" };
    const readonlyProbe = {
      ...PORT,
      key: "readonlyProbe",
      readOnly: true,
      restartRequired: false,
      pendingRestart: false,
    };
    mockedList
      .mockResolvedValueOnce([pendingPort, readonlyProbe])
      .mockResolvedValueOnce([readonlyProbe]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "bindPort",
    );

    fireEvent.click(screen.getByTestId("config-access-readonly"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(
        expect.objectContaining({ readOnly: true }),
      ),
    );
    await waitFor(() => expect(screen.queryByTestId("config-row-bindPort")).toBeNull());
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "bindPort",
    );
  });

  it("prunes cleared pending keys present in a filtered reload but keeps filtered-out keys (#9733)", async () => {
    const pendingPort = { ...PORT, pendingRestart: true };
    const pendingSibling = { ...CONSOLE_COLUMNS, pendingRestart: true };
    const pendingOther = { ...PORT, key: "requestTimeMax", pendingRestart: true };
    const clearedSibling = { ...CONSOLE_COLUMNS, pendingRestart: false };
    mockedList
      .mockResolvedValueOnce([pendingPort, pendingSibling, pendingOther])
      .mockResolvedValueOnce([pendingPort, clearedSibling]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "consoleColumns",
    );
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "requestTimeMax",
    );

    // Filtered (Modified-only) reload: the sibling row is present and its authoritative
    // pendingRestart flag has cleared, so it leaves the banner; requestTimeMax is
    // filtered out of the response entirely, so its banner entry is retained (#9482).
    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(expect.objectContaining({ modifiedOnly: true })),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-pending-restart-banner").textContent).not.toContain(
        "consoleColumns",
      ),
    );
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort");
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "requestTimeMax",
    );
  });

  it("file-wide rollback under an active filter reconciles filtered-out sibling banner keys (#9733)", async () => {
    const siblingPending = {
      ...CONSOLE_COLUMNS,
      currentValue: "115",
      modifiedFromDefault: true,
      pendingRestart: true,
    };
    const portPending = { ...PORT, pendingRestart: true };
    const portRestored = { ...PORT, currentValue: "9992", pendingRestart: true };
    mockedList
      .mockResolvedValueOnce([portPending, siblingPending])
      .mockResolvedValueOnce([portPending, siblingPending])
      .mockResolvedValue([portRestored]);
    mockedGet.mockResolvedValue(portPending);
    mockedRollback.mockResolvedValue(portRestored);
    // The restored sibling is no longer durable-pending.
    mockedPendingRestarts.mockResolvedValue([]);
    mockedRollbackDiff.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: ROLLBACK_DIFF_BACKUP_ID,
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
          key: "consoleColumns",
          sourceFile: "server.properties",
          currentValue: "115",
          backupValue: "110",
          secret: false,
          restartRequired: false,
        },
      ],
    });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-consoleColumns");
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain(
      "consoleColumns",
    );

    // Activate Modified-only so the post-rollback reload runs filtered.
    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() =>
      expect(mockedList).toHaveBeenLastCalledWith(expect.objectContaining({ modifiedOnly: true })),
    );

    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await confirmRollbackDialog();

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    // The sibling is absent from the filtered reload, so its banner key is settled
    // against the durable pending-restart list and pruned; bindPort stays pending.
    expect(mockedPendingRestarts).toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByTestId("config-pending-restart-banner").textContent).not.toContain(
        "consoleColumns",
      ),
    );
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort");
    expect(mockedList).toHaveBeenLastCalledWith(expect.objectContaining({ modifiedOnly: true }));
  });

  // #9483: schema-driven multi-token / chip editor for list keys.
  const ALLOWED_ORIGINS_LIST = {
    key: "allowedOrigins",
    displayName: "Allowed CORS origins",
    category: "Security",
    sourceFile: "server.properties",
    dataType: "list",
    defaultValue: "*",
    // Space after the comma proves entries are trimmed into chips.
    currentValue: "https://example.com, https://app.example.com",
    secret: false,
    restartRequired: true,
    visibility: "ADMIN",
    modifiedFromDefault: true,
  };

  const AAGUID_LIST = {
    key: "auth.webauthn.allowedAaguids",
    displayName: "WebAuthn allowed authenticator AAGUIDs",
    category: "Security",
    sourceFile: "server.properties",
    dataType: "list",
    defaultValue: "",
    currentValue: "",
    secret: false,
    restartRequired: false,
    visibility: "ADMIN",
    modifiedFromDefault: false,
  };

  const WEBAUTHN_ORIGINS_LIST = {
    key: "auth.webauthn.allowedOrigins",
    displayName: "WebAuthn allowed origins",
    category: "Security",
    sourceFile: "server.properties",
    dataType: "list",
    defaultValue: "",
    currentValue: "https://example.com",
    secret: false,
    restartRequired: false,
    visibility: "ADMIN",
    modifiedFromDefault: true,
  };

  const NO_CACHE_TEMPLATES_LIST = {
    key: "noCacheTemplates",
    displayName: "No-cache templates",
    category: "Cache",
    sourceFile: "server.properties",
    dataType: "list",
    defaultValue: "",
    currentValue: "article",
    secret: false,
    restartRequired: false,
    visibility: "DEVELOPER",
    modifiedFromDefault: true,
  };

  const AAGUID_UUID = "123e4567-e89b-12d3-a456-426614174000";

  it("renders list keys as chips with add/remove, blank+duplicate guards, and a clean save round-trip (#9483)", async () => {
    mockedList.mockResolvedValue([ALLOWED_ORIGINS_LIST]);
    mockedGet.mockResolvedValue(ALLOWED_ORIGINS_LIST);
    mockedUpdate.mockResolvedValue({
      ...ALLOWED_ORIGINS_LIST,
      currentValue: "https://app.example.com",
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-allowedOrigins"));
    await screen.findByTestId("config-detail");

    // Chip editor replaces the raw comma-delimited text input.
    expect(screen.getByTestId("config-list-editor")).toBeDefined();
    expect(screen.queryByTestId("config-edit-input")).toBeNull();
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "https://example.com",
    );
    expect(screen.getByTestId("config-list-token-1").textContent).toContain(
      "https://app.example.com",
    );
    expect(screen.getByTestId("config-list-hint").textContent).toContain("origin URL");
    const removeFirst = screen.getByTestId("config-list-remove-0");
    expect(removeFirst.getAttribute("aria-label")).toContain("Remove https://example.com");

    // Add via Enter trims whitespace and clears the draft without saving.
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "  https://new.example.com  " } });
    fireEvent.keyDown(draft, { key: "Enter" });
    expect(screen.getByTestId("config-list-token-2").textContent).toContain(
      "https://new.example.com",
    );
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe("");
    expect(mockedUpdate).not.toHaveBeenCalled();

    // Duplicate (case-insensitive) entries are rejected inline; nothing is added.
    fireEvent.change(draft, { target: { value: "HTTPS://EXAMPLE.COM" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-error").textContent).toContain("Duplicate entry");
    expect(screen.queryByTestId("config-list-token-3")).toBeNull();

    // Blank entries are rejected inline; nothing is added.
    fireEvent.change(draft, { target: { value: "   " } });
    fireEvent.keyDown(draft, { key: "Enter" });
    expect(screen.getByTestId("config-list-error").textContent).toContain("must not be blank");
    expect(screen.queryByTestId("config-list-token-3")).toBeNull();

    // Remove is a native button (keyboard-focusable/activatable); removing the first chip
    // re-serializes the pending value cleanly.
    removeFirst.focus();
    expect(document.activeElement).toBe(removeFirst);
    fireEvent.click(removeFirst);
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "https://app.example.com",
    );
    expect(screen.getByTestId("config-list-token-1").textContent).toContain(
      "https://new.example.com",
    );

    // Backspace on an empty draft removes the last chip.
    fireEvent.change(draft, { target: { value: "" } });
    fireEvent.keyDown(draft, { key: "Backspace" });
    expect(screen.queryByTestId("config-list-token-1")).toBeNull();

    // Save sends exactly the remaining chips, comma-separated, and reloads them as chips.
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("allowedOrigins", "https://app.example.com", undefined),
    );
    await screen.findByTestId("config-edit-success");
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "https://app.example.com",
    );
    expect(screen.queryByTestId("config-list-token-1")).toBeNull();
  });

  it("ignores Enter while an IME composition is in progress (#9483 Erlang re-review)", async () => {
    mockedList.mockResolvedValue([ALLOWED_ORIGINS_LIST]);
    mockedGet.mockResolvedValue(ALLOWED_ORIGINS_LIST);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-allowedOrigins"));
    await screen.findByTestId("config-detail");

    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "https://ime.example.com" } });

    // Enter during IME composition only confirms the composition — the unfinished
    // draft must not be added as a chip (nor cleared).
    fireEvent.keyDown(draft, { key: "Enter", isComposing: true });
    expect(screen.queryByTestId("config-list-token-2")).toBeNull();
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe(
      "https://ime.example.com",
    );
    expect(screen.queryByTestId("config-list-error")).toBeNull();

    // Legacy IME-processing marker (keyCode 229) gets the same skip.
    fireEvent.keyDown(draft, { key: "Enter", keyCode: 229 });
    expect(screen.queryByTestId("config-list-token-2")).toBeNull();
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe(
      "https://ime.example.com",
    );

    // A plain Enter (composition finished) still adds the chip.
    fireEvent.keyDown(draft, { key: "Enter" });
    expect(screen.getByTestId("config-list-token-2").textContent).toContain(
      "https://ime.example.com",
    );
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe("");
    expect(mockedUpdate).not.toHaveBeenCalled();
  });

  it("shows the AAGUID format hint and folds a pending draft into the save with duplicate guard (#9483)", async () => {
    mockedList.mockResolvedValue([AAGUID_LIST]);
    mockedGet.mockResolvedValue(AAGUID_LIST);
    mockedUpdate.mockResolvedValue({ ...AAGUID_LIST, currentValue: AAGUID_UUID });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.webauthn.allowedAaguids"));
    await screen.findByTestId("config-detail");

    expect(screen.getByTestId("config-list-hint").textContent).toContain("AAGUID UUID");
    expect(screen.queryByTestId("config-list-token-0")).toBeNull();

    // Saving with an un-added draft folds it into the saved comma-separated value.
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: ` ${AAGUID_UUID} ` } });
    await clickSaveAndConfirm();
    await waitFor(() => expect(mockedUpdate).toHaveBeenCalledWith("auth.webauthn.allowedAaguids", AAGUID_UUID, undefined));
    await screen.findByTestId("config-edit-success");
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(AAGUID_UUID);
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).value).toBe("");

    // A duplicate draft blocks the next save inline and sends nothing.
    fireEvent.change(draft, { target: { value: AAGUID_UUID.toUpperCase() } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(screen.getByTestId("config-list-error").textContent).toContain("Duplicate entry"),
    );
    expect(mockedUpdate).toHaveBeenCalledTimes(1);
  });

  it("shows a wildcard-free hint for WebAuthn origins and keeps case-insensitive duplicates (#9483 Erlang fix)", async () => {
    mockedList.mockResolvedValue([WEBAUTHN_ORIGINS_LIST]);
    mockedGet.mockResolvedValue(WEBAUTHN_ORIGINS_LIST);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-auth.webauthn.allowedOrigins"));
    await screen.findByTestId("config-detail");

    // '*' would make PSWebAuthnConfigResolver.parseOriginsCsv throw (no scheme/host),
    // so the WebAuthn hint must not repeat the CORS "allow any origin" advice.
    const hint = screen.getByTestId("config-list-hint").textContent ?? "";
    expect(hint).toContain("origin URL");
    expect(hint).toContain("not allowed");
    expect(hint).not.toContain("allow any origin");

    // Origin comparison stays case-insensitive (the server lower-cases scheme/host).
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "HTTPS://EXAMPLE.COM" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-error").textContent).toContain("Duplicate entry");
    expect(screen.queryByTestId("config-list-token-1")).toBeNull();
  });

  it("allows case-distinct noCacheTemplates entries but rejects exact duplicates (#9483 Erlang fix)", async () => {
    mockedList.mockResolvedValue([NO_CACHE_TEMPLATES_LIST]);
    mockedGet.mockResolvedValue(NO_CACHE_TEMPLATES_LIST);
    mockedUpdate.mockResolvedValue({
      ...NO_CACHE_TEMPLATES_LIST,
      currentValue: "article,Article,ARTICLE",
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-noCacheTemplates"));
    await screen.findByTestId("config-detail");

    // PSVelocityAssembler matches template names with case-sensitive List.contains,
    // so 'Article' is a distinct valid entry next to 'article'.
    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, { target: { value: "Article" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.queryByTestId("config-list-error")).toBeNull();
    expect(screen.getByTestId("config-list-token-1").textContent).toContain("Article");

    // An exact-case duplicate is still rejected inline; nothing is added.
    fireEvent.change(draft, { target: { value: "article" } });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-error").textContent).toContain("Duplicate entry");
    expect(screen.queryByTestId("config-list-token-2")).toBeNull();

    // The save-folded draft gets the same case-sensitive guard ('ARTICLE' is distinct).
    fireEvent.change(draft, { target: { value: "ARTICLE" } });
    await clickSaveAndConfirm();
    await waitFor(() =>
      expect(mockedUpdate).toHaveBeenCalledWith("noCacheTemplates", "article,Article,ARTICLE", undefined),
    );
    await screen.findByTestId("config-edit-success");
  });

  it("disables chip add/remove controls for read-only list keys (#9483)", async () => {
    const readonlyList = { ...ALLOWED_ORIGINS_LIST, readOnly: true };
    mockedList.mockResolvedValue([readonlyList]);
    mockedGet.mockResolvedValue(readonlyList);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-allowedOrigins"));
    await screen.findByTestId("config-detail");

    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "https://example.com",
    );
    expect((screen.getByTestId("config-list-input") as HTMLInputElement).disabled).toBe(true);
    expect(
      (screen.getByTestId("config-list-add-button") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("config-list-remove-0") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect((screen.getByTestId("config-save-button") as HTMLButtonElement).disabled).toBe(true);
  });

  it("adds a comma-pasted batch atomically and rejects the whole batch on a blank segment (#9483)", async () => {
    const emptyOrigins = { ...ALLOWED_ORIGINS_LIST, currentValue: "", modifiedFromDefault: false };
    mockedList.mockResolvedValue([emptyOrigins]);
    mockedGet.mockResolvedValue(emptyOrigins);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-allowedOrigins"));
    await screen.findByTestId("config-detail");

    const draft = screen.getByTestId("config-list-input") as HTMLInputElement;
    fireEvent.change(draft, {
      target: { value: "https://a.example.com, https://b.example.com" },
    });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-token-0").textContent).toContain(
      "https://a.example.com",
    );
    expect(screen.getByTestId("config-list-token-1").textContent).toContain(
      "https://b.example.com",
    );

    fireEvent.change(draft, {
      target: { value: "https://c.example.com,,https://d.example.com" },
    });
    fireEvent.click(screen.getByTestId("config-list-add-button"));
    expect(screen.getByTestId("config-list-error").textContent).toContain("must not be blank");
    expect(screen.queryByTestId("config-list-token-2")).toBeNull();
  });

  it("pages the catalog, sorts from the section header, and resets to page 1 on search change (#9654)", async () => {
    const many = Array.from({ length: 30 }, (_, i) => ({
      ...PORT,
      key: `paged-${String(i + 1).padStart(2, "0")}`,
      displayName: `Paged ${i + 1}`,
      modifiedFromDefault: false,
    }));
    mockedList.mockResolvedValue(many);
    render(<ConfigurationCatalogSection />);

    expect(await screen.findByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );

    fireEvent.click(screen.getByTestId("config-page-next"));
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 26–30 of 30 entries",
    );

    // Typing a new search term is a filter change: pagination restarts at page 1.
    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "paged" },
    });
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );

    // Header sort is wired through the section table with aria-sort state.
    fireEvent.click(screen.getByTestId("config-sort-key"));
    expect(screen.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "ascending");
    expect(screen.getByTestId("config-row-paged-01")).not.toBeNull();
  });
});

describe("ConfigurationCatalogSection URL deep links (#9795)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(DEFAULT_FACETS);
  });

  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  function urlParams(): URLSearchParams {
    return new URLSearchParams(window.location.search);
  }

  it("restores filters and the selected key from the URL on mount", async () => {
    const pendingPort = { ...PORT, pendingRestart: true };
    window.history.replaceState(
      null,
      "",
      "/cm/app/admin/configuration?q=bind&category=Server&sourceFile=server.properties" +
        "&visibility=ADMIN&access=writable&modifiedOnly=1&pendingRestart=1&key=bindPort",
    );
    mockedList.mockResolvedValue([pendingPort]);
    mockedGet.mockResolvedValue(pendingPort);
    render(<ConfigurationCatalogSection />);

    expect(await screen.findByTestId("config-detail")).toBeDefined();
    expect(mockedGet).toHaveBeenCalledWith("bindPort");
    expect(mockedList).toHaveBeenCalledWith(
      expect.objectContaining({
        query: "bind",
        category: "Server",
        sourceFile: "server.properties",
        visibility: "ADMIN",
        modifiedOnly: true,
        pendingRestart: true,
        readOnly: false,
      }),
    );
    expect((screen.getByTestId("config-search-input") as HTMLInputElement).value).toBe(
      "bind",
    );
    expect(
      (screen.getByTestId("config-category-filter") as HTMLSelectElement).value,
    ).toBe("Server");
    expect(
      (screen.getByTestId("config-visibility-filter") as HTMLSelectElement).value,
    ).toBe("ADMIN");
    expect(screen.getByTestId("config-access-writable")).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect((screen.getByTestId("config-modified-only") as HTMLInputElement).checked).toBe(
      true,
    );
    // The settled view keeps the shareable URL intact.
    expect(urlParams().get("key")).toBe("bindPort");
    expect(urlParams().get("q")).toBe("bind");
  });

  it("mirrors search, toggles, inspect, and close into the URL", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    await waitFor(() => expect(urlParams().get("q")).toBe("bind"));

    fireEvent.click(screen.getByTestId("config-modified-only"));
    await waitFor(() => expect(urlParams().get("modifiedOnly")).toBe("1"));

    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    await waitFor(() => expect(urlParams().get("key")).toBe("bindPort"));

    fireEvent.click(screen.getByTestId("config-detail-close"));
    await waitFor(() => expect(urlParams().get("key")).toBeNull());
    expect(urlParams().get("q")).toBe("bind");
  });

  // #9832 review: reaching the catalog via the AdminShell tab button leaves
  // the address bar on the previous tab's pathname (/admin/tasks, /admin);
  // the mount sync must canonicalize it to the configuration route so the
  // bookmarked/reloaded URL reopens Configuration, not Tasks.
  it("canonicalizes a Tasks-tab mount pathname when syncing catalog state (#9832)", async () => {
    window.history.replaceState(null, "", "/cm/app/admin/tasks");
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");

    await waitFor(() =>
      expect(window.location.pathname).toBe("/cm/app/admin/configuration"),
    );

    fireEvent.change(screen.getByTestId("config-search-input"), {
      target: { value: "bind" },
    });
    await waitFor(() => expect(urlParams().get("q")).toBe("bind"));
    expect(window.location.pathname).toBe("/cm/app/admin/configuration");
  });

  it("degrades gracefully when a Designer opens an Admin-only ?key= link", async () => {
    window.history.replaceState(null, "", "/cm/app/admin/configuration?key=bindPort");
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    mockedList.mockResolvedValue([CONSOLE_COLUMNS]);
    // #9067: the server answers a Designer ADMIN-key lookup with 404, exactly
    // like an unknown key — no ADMIN entry data ever reaches the client.
    mockedGet.mockRejectedValue(new ConfigurationCatalogNotFoundError());
    render(<ConfigurationCatalogSection />);

    expect(await screen.findByTestId("config-row-consoleColumns")).toBeDefined();
    await waitFor(() => expect(mockedGet).toHaveBeenCalledWith("bindPort"));
    await waitFor(() => expect(urlParams().get("key")).toBeNull());
    expect(screen.queryByTestId("config-detail")).toBeNull();
    expect(screen.queryByTestId("config-detail-error")).toBeNull();
    expect(screen.queryByTestId("config-catalog-forbidden")).toBeNull();
    expect(screen.getByTestId("config-catalog-table")).toBeDefined();
  });

  it("View audit history opens the audit panel pre-filtered to the selected key", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedGet.mockResolvedValue(PORT);
    mockedAudit.mockResolvedValue({
      entries: [
        {
          key: "bindPort",
          action: "UPDATE",
          actor: "adminUser",
          sourceFile: "server.properties",
          timestamp: "2026-01-01T00:00:00Z",
          oldValueMasked: "9992",
          newValueMasked: "8080",
        },
      ],
      total: 1,
      offset: 0,
      limit: 25,
    });
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");

    fireEvent.click(screen.getByTestId("config-detail-audit-button"));

    expect(await screen.findByTestId("config-audit-panel")).toBeDefined();
    expect(
      (screen.getByTestId("config-audit-filter-key") as HTMLInputElement).value,
    ).toBe("bindPort");
    expect(mockedAudit).toHaveBeenCalledWith(
      expect.objectContaining({ key: "bindPort", offset: 0, actor: "", sourceFile: "" }),
    );
    expect(
      screen.getByTestId("config-audit-row-bindPort-0").textContent,
    ).toContain("bindPort");
  });

  it("read-only (Designer) callers do not see the audit shortcut", async () => {
    mockedFacets.mockResolvedValue({ ...DEFAULT_FACETS, canEdit: false });
    mockedList.mockResolvedValue([CONSOLE_COLUMNS]);
    mockedGet.mockResolvedValue(CONSOLE_COLUMNS);
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-consoleColumns"));
    await screen.findByTestId("config-detail");
    expect(screen.queryByTestId("config-detail-audit-button")).toBeNull();
  });

  it("pending-restart cluster table carries a localized accessible name", async () => {
    const pendingPort = { ...PORT, pendingRestart: true };
    mockedList.mockResolvedValue([pendingPort]);
    mockedPendingRestarts.mockResolvedValue([
      {
        key: "bindPort",
        nodeId: "node-a",
        changedBy: "adminUser",
        changedAt: "2026-01-01T10:00:00Z",
      },
    ]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-pending-restart-banner");
    fireEvent.click(screen.getByTestId("config-pending-restart-cluster-toggle"));
    await screen.findByTestId("config-pending-restart-cluster-row-bindPort");

    expect(
      screen
        .getByTestId("config-pending-restart-cluster-table")
        .getAttribute("aria-label"),
    ).toBe("Pending-restart cluster details");
  });

  // --- Optimistic concurrency on import / bulk reset / actions (#9905) ---

  it("import apply echoes preview concurrency tokens and a 409 shows a re-preview conflict banner (#9905)", async () => {
    const applyJson = JSON.stringify({
      schemaVersion: "1",
      entries: [{ key: "bindPort", currentValue: "8080" }],
    });
    const preview = {
      dryRun: true,
      schemaVersion: "1",
      applied: false,
      changedCount: 1,
      unchangedCount: 0,
      invalidCount: 0,
      skippedCount: 0,
      appliedCount: 0,
      restartRequiredKeys: ["bindPort"],
      backupFileNames: [],
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "9992",
          proposedValue: "8080",
          status: "CHANGED",
          restartRequired: true,
          concurrencyToken: "v1.read-token",
        },
      ],
    };
    const refreshed = {
      ...preview,
      rows: [
        {
          ...preview.rows[0],
          currentValue: "8081",
          concurrencyToken: "v1.fresh-token",
        },
      ],
    };
    mockedList.mockResolvedValue([PORT]);
    mockedImport
      .mockResolvedValueOnce(preview)
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration changed since the preview for: bindPort (current: 8081).",
        ),
      )
      .mockResolvedValueOnce(refreshed);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: applyJson },
    });
    fireEvent.click(screen.getByTestId("config-import-preview-button"));
    await screen.findByTestId("config-import-apply-button");
    fireEvent.click(screen.getByTestId("config-import-apply-button"));
    fireEvent.click(screen.getByTestId("config-import-confirm-button"));

    const banner = await screen.findByTestId("config-import-conflict");
    expect(banner.textContent).toContain("8081");
    // The apply echoed the preview row's token so the server rejected the stale preview.
    expect(mockedImport).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({ schemaVersion: "1" }),
      false,
      ["bindPort"],
      { bindPort: "v1.read-token" },
    );
    // The preview stays visible; Re-preview re-runs the dry run and clears the banner.
    expect(screen.getByTestId("config-import-diff-table")).toBeDefined();
    expect(screen.queryByTestId("config-import-success")).toBeNull();
    fireEvent.click(screen.getByTestId("config-import-conflict-repreview"));
    await waitFor(() => expect(screen.queryByTestId("config-import-conflict")).toBeNull());
    await waitFor(() =>
      expect(screen.getByTestId("config-import-current-bindPort").textContent).toContain(
        "8081",
      ),
    );
    expect(mockedImport).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({ schemaVersion: "1" }),
      true,
    );
  });

  it("bulk reset apply echoes preview concurrency tokens and a 409 shows a re-preview conflict banner (#9905)", async () => {
    const preview = {
      dryRun: true,
      applied: false,
      requestedCount: 1,
      changedCount: 1,
      unchangedCount: 0,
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
          concurrencyToken: "v1.read-token",
        },
      ],
    };
    const refreshed = {
      ...preview,
      rows: [
        {
          ...preview.rows[0],
          currentValue: "8181",
          concurrencyToken: "v1.fresh-token",
        },
      ],
    };
    mockedList.mockResolvedValue([PORT]);
    mockedBulkReset
      .mockResolvedValueOnce(preview)
      .mockRejectedValueOnce(
        new ConfigurationCatalogConflictError(
          "Configuration changed since the preview for: bindPort (current: 8181).",
        ),
      )
      .mockResolvedValueOnce(refreshed);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-select-bindPort"));
    fireEvent.click(screen.getByTestId("config-bulk-reset-button"));
    await screen.findByTestId("config-bulk-reset-row-bindPort");
    fireEvent.click(screen.getByTestId("config-bulk-reset-apply-button"));
    await screen.findByTestId("config-bulk-reset-confirm");
    fireEvent.click(screen.getByTestId("config-bulk-reset-confirm-ok"));

    const banner = await screen.findByTestId("config-bulk-reset-conflict");
    expect(banner.textContent).toContain("8181");
    expect(mockedBulkReset).toHaveBeenNthCalledWith(2, ["bindPort"], false, {
      bindPort: "v1.read-token",
    });
    // The preview stays visible; Re-preview re-runs the dry run and clears the banner.
    expect(screen.getByTestId("config-bulk-reset-table")).toBeDefined();
    expect(screen.queryByTestId("config-bulk-reset-success")).toBeNull();
    fireEvent.click(screen.getByTestId("config-bulk-reset-conflict-repreview"));
    await waitFor(() =>
      expect(screen.queryByTestId("config-bulk-reset-conflict")).toBeNull(),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-bulk-reset-current-bindPort").textContent).toContain(
        "8181",
      ),
    );
    expect(mockedBulkReset).toHaveBeenNthCalledWith(3, ["bindPort"], true);
  });

  it("reset stale-token 409 shows the action conflict banner and Reload re-inspects the key (#9905)", async () => {
    const stalePort = { ...PORT, concurrencyToken: "v1.read-token" };
    const latestPort = {
      ...PORT,
      currentValue: "8081",
      concurrencyToken: "v1.fresh-token",
    };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValueOnce(stalePort).mockResolvedValue(latestPort);
    mockedReset.mockRejectedValue(
      new ConfigurationCatalogConflictError(
        "Configuration value for 'bindPort' changed since it was read (current: 8081).",
      ),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-reset-button"));
    await screen.findByTestId("config-reset-confirm");
    fireEvent.click(screen.getByTestId("config-reset-confirm-ok"));

    const banner = await screen.findByTestId("config-action-conflict");
    expect(banner.textContent).toContain("8081");
    expect(mockedReset).toHaveBeenCalledWith("bindPort", "v1.read-token");
    expect(screen.queryByTestId("config-edit-error")).toBeNull();
    // Reload re-inspects the key for its fresh value/token; the action is never retried.
    fireEvent.click(screen.getByTestId("config-action-conflict-reload"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("8081"),
    );
    expect(screen.queryByTestId("config-action-conflict")).toBeNull();
    expect(mockedReset).toHaveBeenCalledTimes(1);
  });

  it("rollback stale-token 409 shows the action conflict banner and restores nothing (#9905)", async () => {
    const stalePort = { ...PORT, concurrencyToken: "v1.read-token" };
    mockedList.mockResolvedValue([stalePort]);
    mockedGet.mockResolvedValue(stalePort);
    mockedRollbackDiff.mockResolvedValue({
      key: "bindPort",
      sourceFile: "server.properties",
      backupId: ROLLBACK_DIFF_BACKUP_ID,
      timestamp: "2026-01-01T00:00:00Z",
      changedCount: 1,
      siblingChangedCount: 0,
      rows: [
        {
          key: "bindPort",
          sourceFile: "server.properties",
          currentValue: "8080",
          backupValue: "9992",
          secret: false,
          restartRequired: true,
        },
      ],
    });
    mockedRollback.mockRejectedValue(
      new ConfigurationCatalogConflictError(
        "Configuration value for 'bindPort' changed since it was read (current: 8080).",
      ),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.click(screen.getByTestId("config-rollback-button"));
    await screen.findByTestId("config-rollback-confirm");
    fireEvent.click(screen.getByTestId("config-rollback-confirm-ok"));

    const banner = await screen.findByTestId("config-action-conflict");
    expect(banner.textContent).toContain("8080");
    expect(mockedRollback).toHaveBeenCalledWith(
      "bindPort",
      ROLLBACK_DIFF_BACKUP_ID,
      "v1.read-token",
    );
    expect(screen.queryByTestId("config-edit-error")).toBeNull();
    expect(screen.queryByTestId("config-edit-success")).toBeNull();
  });
});
