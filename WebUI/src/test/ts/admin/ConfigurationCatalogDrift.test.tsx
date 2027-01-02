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
import type {
  ConfigurationCatalogEntry,
  ConfigurationCatalogFacets,
} from "../../../main/ts/api/configcatalog";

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
const mockedPendingRestarts = vi.mocked(configApi.listConfigurationCatalogPendingRestarts);

const FACETS: ConfigurationCatalogFacets = {
  categories: ["Server"],
  sourceFiles: ["server.properties"],
  total: 1,
  modifiedCount: 0,
  pendingRestartCount: 0,
  readOnlyCount: 0,
  writableCount: 1,
  inMemoryDriftCount: 1,
  secretCount: 0,
  restartRequiredCount: 0,
  types: [],
  canEdit: true,
};

const DRIFTED_PORT: ConfigurationCatalogEntry = {
  key: "bindPort",
  displayName: "Bind port",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "integer",
  defaultValue: "9992",
  currentValue: "9992",
  onDiskValue: "9999",
  inMemoryDrift: true,
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  pendingRestart: false,
};

const SYNCED_HOST: ConfigurationCatalogEntry = {
  key: "auth.mail.host",
  displayName: "Auth mail host",
  category: "Server",
  sourceFile: "server.properties",
  dataType: "string",
  defaultValue: "",
  currentValue: "smtp.example.com",
  onDiskValue: "smtp.example.com",
  inMemoryDrift: false,
  secret: false,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: true,
  pendingRestart: false,
};

async function openDetail(entry: ConfigurationCatalogEntry): Promise<void> {
  mockedList.mockResolvedValue([entry]);
  mockedGet.mockResolvedValue(entry);
  render(<ConfigurationCatalogSection />);
  fireEvent.click(await screen.findByTestId(`config-inspect-${entry.key}`));
  await screen.findByTestId("config-detail");
}

describe("Configuration catalog live in-memory vs on-disk drift (#9838)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
    mockedPendingRestarts.mockResolvedValue([]);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows the drift badge in the table and the masked live-vs-disk comparison in the detail panel", async () => {
    await openDetail(DRIFTED_PORT);

    expect(screen.getByTestId("config-drift-badge-bindPort").textContent).toContain("Drifted");
    expect(screen.getByTestId("config-detail-current").textContent).toBe("9992");
    expect(screen.getByTestId("config-detail-on-disk").textContent).toBe("9999");
    expect(screen.getByTestId("config-detail-drift").textContent).toContain("Drifted");
    expect(screen.getByTestId("config-detail-drift-compare").textContent).toBe("9992 → 9999");
  });

  it("reports in-sync entries without a badge or a drift comparison arrow", async () => {
    await openDetail(SYNCED_HOST);

    expect(screen.queryByTestId("config-drift-badge-auth.mail.host")).toBeNull();
    expect(screen.getByTestId("config-detail-on-disk").textContent).toBe("smtp.example.com");
    expect(screen.getByTestId("config-detail-drift").textContent).toContain("In sync");
    expect(screen.queryByTestId("config-detail-drift-compare")).toBeNull();
  });

  it("masks both sides of a drifted secret (never renders a raw value)", async () => {
    const secret: ConfigurationCatalogEntry = {
      key: "auth.mail.password",
      displayName: "Auth mail password",
      category: "Security",
      sourceFile: "server.properties",
      dataType: "string",
      currentValue: "********",
      onDiskValue: "********",
      inMemoryDrift: true,
      secret: true,
      secretConfigured: true,
      restartRequired: true,
      visibility: "ADMIN",
      modifiedFromDefault: true,
      pendingRestart: false,
    };
    await openDetail(secret);

    expect(screen.getByTestId("config-detail-on-disk").textContent).toBe("********");
    expect(screen.getByTestId("config-detail-drift-compare").textContent).toBe("******** → ********");
    expect(screen.getByTestId("config-detail").textContent).not.toContain("old-secret");
    expect(screen.getByTestId("config-detail").textContent).not.toContain("new-secret");
  });

  it("omits the drift rows for entries without drift detection (config.xml)", async () => {
    const configXml: ConfigurationCatalogEntry = {
      key: "requestRoot",
      displayName: "Request root",
      category: "Server",
      sourceFile: "config.xml",
      dataType: "string",
      defaultValue: "Rhythmyx",
      currentValue: "Rhythmyx",
      secret: false,
      restartRequired: true,
      visibility: "DEVELOPER",
      modifiedFromDefault: false,
      pendingRestart: false,
    };
    await openDetail(configXml);

    expect(screen.queryByTestId("config-drift-badge-requestRoot")).toBeNull();
    expect(screen.queryByTestId("config-detail-drift")).toBeNull();
    expect(screen.queryByTestId("config-detail-on-disk")).toBeNull();
  });

  it("Drifted only is a server-side browse filter with a facets count and URL deep link", async () => {
    mockedList.mockResolvedValue([DRIFTED_PORT, SYNCED_HOST]);
    render(<ConfigurationCatalogSection />);
    const toggle = (await screen.findByTestId("config-drifted-only")) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByTestId("config-drifted-only").parentElement?.textContent).toContain("(1)");

    fireEvent.click(toggle);

    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ driftedOnly: true }),
      ),
    );
    expect(toggle.checked).toBe(true);
    // Only the drifted row survives the filter (client-side guard mirrors the server filter).
    expect(screen.getByTestId("config-row-bindPort")).toBeTruthy();
    expect(screen.queryByTestId("config-row-auth.mail.host")).toBeNull();
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get("driftedOnly")).toBe("1"),
    );

    // Clear filters resets the drift toggle and reloads without the server filter.
    fireEvent.click(screen.getByTestId("config-clear-filters"));
    await waitFor(() => expect(toggle.checked).toBe(false));
    expect(screen.getByTestId("config-row-auth.mail.host")).toBeTruthy();
    expect(new URLSearchParams(window.location.search).get("driftedOnly")).toBeNull();
  });

  it("maps drift wire fields and masks a raw secret onDiskValue client-side", () => {
    const entry = configApi.asConfigurationCatalogEntry({
      key: "auth.mail.password",
      secret: true,
      secretConfigured: true,
      currentValue: "********",
      onDiskValue: "raw-disk-secret",
      inMemoryDrift: true,
    });
    expect(entry?.inMemoryDrift).toBe(true);
    expect(entry?.onDiskValue).toBe("********");

    const plain = configApi.asConfigurationCatalogEntry({
      key: "bindPort",
      secret: false,
      currentValue: "9992",
      onDiskValue: "9999",
      inMemoryDrift: true,
    });
    expect(plain?.onDiskValue).toBe("9999");
  });

  it("parses the inMemoryDriftCount facet field and defaults it to 0 on legacy payloads", () => {
    expect(configApi.asConfigurationCatalogFacets({ total: 1 }).inMemoryDriftCount).toBe(0);
    const drifted = configApi.asConfigurationCatalogFacets({ inMemoryDriftCount: 2 });
    expect(drifted.inMemoryDriftCount).toBe(2);
  });
});
