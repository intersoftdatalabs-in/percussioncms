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
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ConfigurationCatalogSection } from "../../../main/ts/admin/configuration/ConfigurationCatalogSection";
import * as configApi from "../../../main/ts/api/configcatalog";
import {
  ConfigurationCatalogForbiddenError,
  ConfigurationCatalogValidationError,
} from "../../../main/ts/api/configcatalog";

vi.mock("../../../main/ts/api/configcatalog", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/configcatalog")
  >("../../../main/ts/api/configcatalog");
  return {
    ...actual,
    listConfigurationCatalog: vi.fn(),
    getConfigurationCatalogEntry: vi.fn(),
    updateConfigurationCatalogEntry: vi.fn(),
    rollbackConfigurationCatalogEntry: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);
const mockedUpdate = vi.mocked(configApi.updateConfigurationCatalogEntry);
const mockedRollback = vi.mocked(configApi.rollbackConfigurationCatalogEntry);
const mockedExport = vi.mocked(configApi.exportRedactedConfigurationCatalog);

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

describe("ConfigurationCatalogSection (#9029 Slice 1)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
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
    fireEvent.click(screen.getByTestId("config-save-button"));

    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9090"),
    );
    expect(mockedUpdate).toHaveBeenCalledWith("bindPort", "9090");
    expect(screen.getByTestId("config-pending-restart-banner").textContent).toContain("bindPort");
    expect(screen.getByTestId("config-pending-bindPort").textContent).toMatch(/Pending restart/);
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/saved/);
    expect(screen.getByTestId("config-current-bindPort").textContent).toContain("9090");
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
    fireEvent.click(screen.getByTestId("config-save-button"));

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

    fireEvent.click(screen.getByTestId("config-save-button"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("********"),
    );
    expect(mockedUpdate).toHaveBeenCalledWith("auth.mail.password", "");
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
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("9992"),
    );
    expect(mockedRollback).toHaveBeenCalledWith("bindPort");
    expect(screen.getByTestId("config-edit-success").textContent).toMatch(/Rolled back/);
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
    expect(mockedExport).toHaveBeenCalledWith({
      query: "bind",
      category: "Server",
      sourceFile: "server.properties",
    });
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

  it("403 shows the forbidden message and no table", async () => {
    mockedList.mockRejectedValue(new ConfigurationCatalogForbiddenError());
    render(<ConfigurationCatalogSection />);
    expect(await screen.findByTestId("config-catalog-forbidden")).toBeDefined();
    expect(screen.queryByTestId("config-catalog-table")).toBeNull();
  });
});
