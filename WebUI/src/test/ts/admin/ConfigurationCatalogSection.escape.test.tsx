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
    resetConfigurationCatalogEntry: vi.fn(),
    listConfigurationCatalogHistory: vi.fn(),
    listConfigurationCatalogAudit: vi.fn(),
    exportConfigurationCatalogAudit: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
    importConfigurationCatalog: vi.fn(),
  };
});

const mockedList = vi.mocked(configApi.listConfigurationCatalog);
const mockedFacets = vi.mocked(configApi.getConfigurationCatalogFacets);
const mockedGet = vi.mocked(configApi.getConfigurationCatalogEntry);
const mockedAudit = vi.mocked(configApi.listConfigurationCatalogAudit);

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

const FACETS = {
  categories: ["Server"],
  sourceFiles: ["server.properties"],
  total: 1,
  modifiedCount: 1,
  pendingRestartCount: 0,
  readOnlyCount: 0,
  writableCount: 1,
};

async function openDetail() {
  mockedList.mockResolvedValue([PORT]);
  mockedGet.mockResolvedValue(PORT);
  render(<ConfigurationCatalogSection />);
  const inspect = await screen.findByTestId("config-inspect-bindPort");
  fireEvent.click(inspect);
  await screen.findByTestId("config-detail");
  return inspect;
}

describe("ConfigurationCatalogSection panel Escape/focus handling (#9562)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
  });

  it("closes the detail panel on Escape and returns focus to the invoking row button", async () => {
    const inspect = await openDetail();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("config-detail")).toBeNull());
    expect(document.activeElement).toBe(inspect);
  });

  it("guards unsaved detail edits on Escape: declining keeps the panel, accepting closes it", async () => {
    const inspect = await openDetail();
    const editInput = screen.getByTestId("config-edit-input");
    fireEvent.change(editInput, { target: { value: "9090" } });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("config-detail")).toBeDefined();

    confirmSpy.mockReturnValue(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-detail")).toBeNull());
    expect(confirmSpy).toHaveBeenCalledTimes(2);
    expect(document.activeElement).toBe(inspect);
    confirmSpy.mockRestore();
  });

  it("closes the import panel on Escape and returns focus to the Import JSON button", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    const importButton = screen.getByTestId("config-import-button");

    fireEvent.click(importButton);
    expect(screen.getByTestId("config-import-panel")).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-import-panel")).toBeNull());
    expect(document.activeElement).toBe(importButton);
  });

  it("confirms before discarding pasted import content on Escape", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    const importButton = screen.getByTestId("config-import-button");

    fireEvent.click(importButton);
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: '{"schemaVersion":"1","entries":[]}' },
    });
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValue(false);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(confirmSpy).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("config-import-panel")).toBeDefined();

    confirmSpy.mockReturnValue(true);
    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-import-panel")).toBeNull());
    expect(document.activeElement).toBe(importButton);
    confirmSpy.mockRestore();
  });

  it("closes the audit panel on Escape and returns focus to the Audit history button", async () => {
    mockedList.mockResolvedValue([PORT]);
    mockedAudit.mockResolvedValue({ entries: [], total: 0, offset: 0, limit: 25 });
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    const auditButton = screen.getByTestId("config-audit-button");

    fireEvent.click(auditButton);
    await screen.findByTestId("config-audit-panel");
    await waitFor(() => expect(screen.queryByTestId("config-audit-loading")).toBeNull());

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-audit-panel")).toBeNull());
    expect(document.activeElement).toBe(auditButton);
  });

  it("closes stacked panels top-down: import first, then detail", async () => {
    const inspect = await openDetail();
    const importButton = screen.getByTestId("config-import-button");
    fireEvent.click(importButton);
    expect(screen.getByTestId("config-import-panel")).toBeDefined();

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-import-panel")).toBeNull());
    expect(screen.getByTestId("config-detail")).toBeDefined();
    expect(document.activeElement).toBe(importButton);

    fireEvent.keyDown(document, { key: "Escape" });
    await waitFor(() => expect(screen.queryByTestId("config-detail")).toBeNull());
    expect(document.activeElement).toBe(inspect);
  });

  it("ignores Escape while an IME composition is in progress", async () => {
    await openDetail();

    fireEvent.keyDown(document, { key: "Escape", keyCode: 229 });
    expect(screen.getByTestId("config-detail")).toBeDefined();
  });
});
