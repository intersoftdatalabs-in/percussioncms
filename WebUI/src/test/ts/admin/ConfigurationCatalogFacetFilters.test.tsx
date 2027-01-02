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
const mockedPendingRestarts = vi.mocked(configApi.listConfigurationCatalogPendingRestarts);
const mockedExport = vi.mocked(configApi.exportRedactedConfigurationCatalog);

const FACETS: ConfigurationCatalogFacets = {
  categories: ["Security", "Server"],
  sourceFiles: ["server.properties"],
  total: 3,
  modifiedCount: 0,
  pendingRestartCount: 0,
  readOnlyCount: 0,
  writableCount: 3,
  inMemoryDriftCount: 0,
  secretCount: 1,
  restartRequiredCount: 2,
  types: ["integer", "string"],
  canEdit: true,
};

const BIND_PORT: ConfigurationCatalogEntry = {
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
  pendingRestart: false,
};

const MAIL_SECRET: ConfigurationCatalogEntry = {
  key: "auth.mail.password",
  displayName: "Auth mail password",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  currentValue: "********",
  secret: true,
  secretConfigured: true,
  restartRequired: true,
  visibility: "ADMIN",
  modifiedFromDefault: false,
  pendingRestart: false,
};

const MAIL_HOST: ConfigurationCatalogEntry = {
  key: "auth.mail.host",
  displayName: "Auth mail host",
  category: "Security",
  sourceFile: "server.properties",
  dataType: "string",
  defaultValue: "",
  currentValue: "smtp.example.com",
  secret: false,
  restartRequired: false,
  visibility: "ADMIN",
  modifiedFromDefault: true,
  pendingRestart: false,
};

const ALL_ENTRIES = [BIND_PORT, MAIL_SECRET, MAIL_HOST];

describe("Configuration catalog facet filters (#9908)", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
    mockedPendingRestarts.mockResolvedValue([]);
    mockedList.mockResolvedValue(ALL_ENTRIES);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("Secret only is a server-side filter with the facets count, URL deep link, and export parity", async () => {
    mockedExport.mockResolvedValue({
      filename: "configuration-catalog-export.json",
      json: "{}",
      payload: {
        schemaVersion: "1",
        exportedAt: "2026-01-02T03:04:05Z",
        entries: [MAIL_SECRET],
      },
      entryCount: 1,
    } as Awaited<ReturnType<typeof configApi.exportRedactedConfigurationCatalog>>);
    render(<ConfigurationCatalogSection />);
    const toggle = (await screen.findByTestId("config-secret-only")) as HTMLInputElement;
    expect(toggle.checked).toBe(false);
    expect(screen.getByTestId("config-secret-only").parentElement?.textContent).toContain("(1)");

    fireEvent.click(toggle);

    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(expect.objectContaining({ secret: true })),
    );
    expect(toggle.checked).toBe(true);
    expect(screen.getByTestId("config-row-auth.mail.password")).toBeTruthy();
    expect(screen.queryByTestId("config-row-bindPort")).toBeNull();
    expect(screen.queryByTestId("config-row-auth.mail.host")).toBeNull();
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get("secret")).toBe("1"),
    );

    // Export carries the same active facet filter (list/export parity, #9908).
    fireEvent.click(screen.getByTestId("config-export-button"));
    await waitFor(() => expect(mockedExport).toHaveBeenCalled());
    expect(mockedExport.mock.calls.at(-1)?.[0]).toEqual(
      expect.objectContaining({ secret: true }),
    );
  });

  it("Restart required only filters restart-required entries (distinct from pending restart)", async () => {
    render(<ConfigurationCatalogSection />);
    const toggle = (await screen.findByTestId(
      "config-restart-required-only",
    )) as HTMLInputElement;
    expect(screen.getByTestId("config-restart-required-only").parentElement?.textContent).toContain(
      "(2)",
    );

    fireEvent.click(toggle);

    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ restartRequired: true }),
      ),
    );
    expect(screen.getByTestId("config-row-bindPort")).toBeTruthy();
    expect(screen.getByTestId("config-row-auth.mail.password")).toBeTruthy();
    expect(screen.queryByTestId("config-row-auth.mail.host")).toBeNull();
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get("restartRequired")).toBe("1"),
    );
  });

  it("Data type dropdown filters by type, lists facet types, and Clear filters resets all three", async () => {
    render(<ConfigurationCatalogSection />);
    const select = (await screen.findByTestId("config-type-filter")) as HTMLSelectElement;
    const options = Array.from(select.options).map((o) => o.value);
    expect(options).toEqual(["", "integer", "string"]);
    expect(select.value).toBe("");

    fireEvent.change(select, { target: { value: "integer" } });

    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(expect.objectContaining({ type: "integer" })),
    );
    expect(screen.getByTestId("config-row-bindPort")).toBeTruthy();
    expect(screen.queryByTestId("config-row-auth.mail.password")).toBeNull();
    await waitFor(() =>
      expect(new URLSearchParams(window.location.search).get("type")).toBe("integer"),
    );

    fireEvent.click(screen.getByTestId("config-clear-filters"));
    await waitFor(() => expect(select.value).toBe(""));
    expect((screen.getByTestId("config-secret-only") as HTMLInputElement).checked).toBe(false);
    expect(
      (screen.getByTestId("config-restart-required-only") as HTMLInputElement).checked,
    ).toBe(false);
    expect(screen.getByTestId("config-row-auth.mail.host")).toBeTruthy();
    const params = new URLSearchParams(window.location.search);
    expect(params.get("type")).toBeNull();
    expect(params.get("secret")).toBeNull();
    expect(params.get("restartRequired")).toBeNull();
  });

  it("hydrates secret/restartRequired/type from a deep-link URL on reload", async () => {
    window.history.replaceState(null, "", "/?secret=1&restartRequired=1&type=string");
    render(<ConfigurationCatalogSection />);

    await waitFor(() =>
      expect(mockedList).toHaveBeenCalledWith(
        expect.objectContaining({ secret: true, restartRequired: true, type: "string" }),
      ),
    );
    expect((await screen.findByTestId("config-secret-only") as HTMLInputElement).checked).toBe(
      true,
    );
    expect(
      (screen.getByTestId("config-restart-required-only") as HTMLInputElement).checked,
    ).toBe(true);
    expect((screen.getByTestId("config-type-filter") as HTMLSelectElement).value).toBe("string");
    // Only the secret string restart-required entry survives all three facets.
    await waitFor(() => expect(screen.getByTestId("config-row-auth.mail.password")).toBeTruthy());
    expect(screen.queryByTestId("config-row-bindPort")).toBeNull();
    expect(screen.queryByTestId("config-row-auth.mail.host")).toBeNull();
    // The URL stays canonical (short facet params only).
    const params = new URLSearchParams(window.location.search);
    expect(params.get("secret")).toBe("1");
    expect(params.get("restartRequired")).toBe("1");
    expect(params.get("type")).toBe("string");
    expect(window.location.search.length).toBeLessThan(300);
  });
});
