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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationCatalogSection } from "../../../main/ts/admin/configuration/ConfigurationCatalogSection";
import * as configApi from "../../../main/ts/api/configcatalog";
import { ConfigurationCatalogConflictError } from "../../../main/ts/api/configcatalog";
import type {
  ConfigurationCatalogEntry,
  ConfigurationCatalogFacets,
} from "../../../main/ts/api/configcatalog";
import { AUDIT_ACTION_OPTIONS } from "../../../main/ts/admin/configuration/configurationCatalogShared";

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
    resetConfigurationCatalogEntry: vi.fn(),
    clearConfigurationCatalogSecret: vi.fn(),
    bulkResetConfigurationCatalog: vi.fn(),
    listConfigurationCatalogHistory: vi.fn(),
    listConfigurationCatalogAudit: vi.fn(),
    getConfigurationCatalogAuditStats: vi.fn(),
    exportConfigurationCatalogAudit: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
    importConfigurationCatalog: vi.fn(),
    importConfigurationCatalogProperties: vi.fn(),
    listConfigurationCatalogPendingRestarts: vi.fn(),
    clearConfigurationCatalogPendingRestarts: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedFacets = vi.mocked(configApi.getConfigurationCatalogFacets);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);
const mockedClearSecret = vi.mocked(configApi.clearConfigurationCatalogSecret);
const mockedPendingRestarts = vi.mocked(configApi.listConfigurationCatalogPendingRestarts);

const FACETS: ConfigurationCatalogFacets = {
  categories: ["Security", "Server"],
  sourceFiles: ["server.properties"],
  total: 1,
  modifiedCount: 1,
  pendingRestartCount: 0,
  readOnlyCount: 0,
  writableCount: 1,
  inMemoryDriftCount: 0,
  secretCount: 0,
  restartRequiredCount: 0,
  types: [],
  canEdit: true,
};

/** Ten days ago (dynamic so the rotation-age assertion never goes stale). */
function tenDaysAgo(): string {
  return new Date(Date.now() - 10 * 86_400_000).toISOString();
}

const MAIL_SECRET: ConfigurationCatalogEntry = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  allowEmpty: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
  pendingRestart: false,
  lastModifiedAt: tenDaysAgo(),
  lastModifiedBy: "adminUser",
};

const CLEARED_SECRET: ConfigurationCatalogEntry = {
  ...MAIL_SECRET,
  currentValue: undefined,
  secretConfigured: false,
  modifiedFromDefault: false,
  lastModifiedAt: new Date().toISOString(),
  lastModifiedBy: "adminUser",
};

async function openDetail(entry: ConfigurationCatalogEntry): Promise<void> {
  mockedList.mockResolvedValue([entry]);
  mockedGet.mockResolvedValue(entry);
  render(<ConfigurationCatalogSection />);
  fireEvent.click(await screen.findByTestId(`config-inspect-${entry.key}`));
  await screen.findByTestId("config-detail");
}

describe("Configuration catalog last-modified + clear-secret (#9797)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
    mockedPendingRestarts.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows last modified by/at and secret rotation age even when not pending restart", async () => {
    await openDetail(MAIL_SECRET);

    const lastModified = screen.getByTestId("config-detail-last-modified");
    expect(lastModified.textContent).toContain(MAIL_SECRET.lastModifiedAt);
    expect(lastModified.textContent).toContain("adminUser");
    expect(screen.getByTestId("config-detail-secret-age").textContent).toContain("10 days ago");
    expect(screen.getByTestId("config-clear-secret-button")).toBeTruthy();
  });

  it("confirming clears the secret through the API and reports success", async () => {
    mockedClearSecret.mockResolvedValue(CLEARED_SECRET);
    await openDetail(MAIL_SECRET);

    fireEvent.click(screen.getByTestId("config-clear-secret-button"));

    const dialog = await screen.findByTestId("config-clear-secret-confirm");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(screen.getByTestId("config-clear-secret-confirm-body").textContent).toContain(
      "auth.mail.password",
    );
    expect(mockedClearSecret).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("config-clear-secret-confirm-ok"));

    await waitFor(() =>
      expect(mockedClearSecret).toHaveBeenCalledWith("auth.mail.password", undefined),
    );
    await waitFor(() =>
      expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Secret cleared/),
    );
    expect(screen.getByTestId("config-detail-secret").textContent).toContain("Not configured");
    expect(screen.queryByTestId("config-clear-secret-button")).toBeNull();
  });

  it("cancelling the confirmation sends no clear request", async () => {
    await openDetail(MAIL_SECRET);

    fireEvent.click(screen.getByTestId("config-clear-secret-button"));
    await screen.findByTestId("config-clear-secret-confirm");
    fireEvent.click(screen.getByTestId("config-clear-secret-confirm-cancel"));

    await waitFor(() =>
      expect(screen.queryByTestId("config-clear-secret-confirm")).toBeNull(),
    );
    expect(mockedClearSecret).not.toHaveBeenCalled();
    expect(screen.getByTestId("config-clear-secret-button")).toBeTruthy();
  });

  it("hides clear-secret for required (allowEmpty=false) and unconfigured secrets", async () => {
    await openDetail({ ...MAIL_SECRET, allowEmpty: false });
    expect(screen.queryByTestId("config-clear-secret-button")).toBeNull();
  });

  it("hides clear-secret when no secret is configured", async () => {
    await openDetail({ ...MAIL_SECRET, secretConfigured: false, currentValue: undefined });
    expect(screen.queryByTestId("config-clear-secret-button")).toBeNull();
  });

  it("shows last modified for a non-secret live-reload entry without a rotation age", async () => {
    const port: ConfigurationCatalogEntry = {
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
      pendingRestart: false,
      lastModifiedAt: "2025-12-01T08:30:00Z",
      lastModifiedBy: "alice",
    };
    await openDetail(port);

    const lastModified = screen.getByTestId("config-detail-last-modified");
    expect(lastModified.textContent).toContain("2025-12-01T08:30:00Z");
    expect(lastModified.textContent).toContain("alice");
    expect(screen.queryByTestId("config-detail-secret-age")).toBeNull();
    expect(screen.queryByTestId("config-clear-secret-button")).toBeNull();
  });

  it("offers CLEAR_SECRET in the audit action filter options (#9797)", () => {
    expect(AUDIT_ACTION_OPTIONS).toContain("CLEAR_SECRET");
    expect(configApi.CONFIG_CATALOG_AUDIT_ACTION_CLEAR_SECRET).toBe("CLEAR_SECRET");
  });

  it("maps lastModified wire fields onto the entry (never a secret value)", () => {
    const entry = configApi.asConfigurationCatalogEntry({
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: "********",
      lastModifiedAt: "2026-01-01T10:00:00Z",
      lastModifiedBy: "adminUser",
    });
    expect(entry?.lastModifiedAt).toBe("2026-01-01T10:00:00Z");
    expect(entry?.lastModifiedBy).toBe("adminUser");
    expect(entry?.currentValue).toBe("********");
  });

  it("clear-secret echoes the entry token and a 409 shows the action conflict banner (#9905)", async () => {
    const staleSecret = { ...MAIL_SECRET, concurrencyToken: "v1.secret-token" };
    const latestSecret = {
      ...MAIL_SECRET,
      currentValue: undefined,
      secretConfigured: false,
      concurrencyToken: "v1.fresh-token",
    };
    mockedClearSecret.mockRejectedValue(
      new ConfigurationCatalogConflictError(
        "Configuration value for 'auth.mail.password' changed since it was read (current: ********).",
      ),
    );
    await openDetail(staleSecret);
    mockedGet.mockResolvedValue(latestSecret);

    fireEvent.click(screen.getByTestId("config-clear-secret-button"));
    await screen.findByTestId("config-clear-secret-confirm");
    fireEvent.click(screen.getByTestId("config-clear-secret-confirm-ok"));

    const banner = await screen.findByTestId("config-action-conflict");
    expect(banner.textContent).toContain("********");
    expect(mockedClearSecret).toHaveBeenCalledWith("auth.mail.password", "v1.secret-token");
    expect(screen.queryByTestId("config-edit-error")).toBeNull();
    expect(mockedClearSecret).toHaveBeenCalledTimes(1);

    // Reload re-inspects the key; the clear is never retried automatically.
    fireEvent.click(screen.getByTestId("config-action-conflict-reload"));
    await waitFor(() => expect(screen.queryByTestId("config-action-conflict")).toBeNull());
    expect(screen.getByTestId("config-detail-secret").textContent).toContain("Not configured");
    expect(mockedClearSecret).toHaveBeenCalledTimes(1);
  });
});
