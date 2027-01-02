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
    getConfigurationCatalogRollbackDiff: vi.fn(),
    resetConfigurationCatalogEntry: vi.fn(),
    listConfigurationCatalogHistory: vi.fn(),
    listConfigurationCatalogAudit: vi.fn(),
    getConfigurationCatalogAuditStats: vi.fn(),
    exportConfigurationCatalogAudit: vi.fn(),
    exportRedactedConfigurationCatalog: vi.fn(),
    importConfigurationCatalog: vi.fn(),
    listConfigurationCatalogPendingRestarts: vi.fn(),
    clearConfigurationCatalogPendingRestarts: vi.fn(),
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

const CONSOLE = {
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

const FACETS = {
  categories: ["Server"],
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
    // #9795: the section mirrors browse state into the address bar; reset the
    // jsdom URL so a previous test's ?key= cannot auto-open a detail panel.
    window.history.replaceState(null, "", "/");
    vi.resetAllMocks();
    mockedFacets.mockResolvedValue(FACETS);
  });

  it("closes the detail panel on Escape and returns focus to the invoking row button", async () => {
    const inspect = await openDetail();

    fireEvent.keyDown(document, { key: "Escape" });

    await waitFor(() => expect(screen.queryByTestId("config-detail")).toBeNull());
    expect(document.activeElement).toBe(inspect);
  });

  it("guards unsaved detail edits on Escape with the in-app confirm: cancel keeps edits, OK discards (#9656)", async () => {
    const inspect = await openDetail();
    const editInput = screen.getByTestId("config-edit-input");
    editInput.focus();
    fireEvent.change(editInput, { target: { value: "9090" } });
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      fireEvent.keyDown(document, { key: "Escape" });

      // #9656: the shared Admin in-app dialog opens, never a native confirm.
      const dialog = await screen.findByTestId("config-unsaved-confirm");
      expect(dialog.getAttribute("role")).toBe("dialog");
      expect(screen.getByTestId("config-unsaved-confirm-body").textContent).toContain(
        "Unsaved Changes",
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      const cancelButton = screen.getByTestId("config-unsaved-confirm-cancel");
      expect(document.activeElement).toBe(cancelButton);

      // Cancel preserves the panel and the unsaved edit; focus returns to
      // the editor that held it when Escape was pressed.
      fireEvent.click(cancelButton);
      await waitFor(() => expect(screen.queryByTestId("config-unsaved-confirm")).toBeNull());
      expect(screen.getByTestId("config-detail")).toBeDefined();
      expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9090");
      expect(document.activeElement).toBe(editInput);
      expect(nativeConfirmSpy).not.toHaveBeenCalled();

      // Escape again, then OK discards the edit and closes the panel,
      // returning focus to the invoking row button.
      fireEvent.keyDown(document, { key: "Escape" });
      await screen.findByTestId("config-unsaved-confirm");
      fireEvent.click(screen.getByTestId("config-unsaved-confirm-ok"));
      await waitFor(() => expect(screen.queryByTestId("config-detail")).toBeNull());
      expect(document.activeElement).toBe(inspect);
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("Escape from the focused Cancel button cancels only the unsaved dialog, dirty detail stays (#9656)", async () => {
    await openDetail();
    const editInput = screen.getByTestId("config-edit-input");
    editInput.focus();
    fireEvent.change(editInput, { target: { value: "9090" } });
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      fireEvent.keyDown(document, { key: "Escape" });
      await screen.findByTestId("config-unsaved-confirm");
      const cancelButton = screen.getByTestId("config-unsaved-confirm-cancel");
      expect(document.activeElement).toBe(cancelButton);

      // A real Escape originates at the focused Cancel button and bubbles
      // document (suspended panel handler) -> window (dialog handler); it
      // must cancel only the dialog, never discard the edits behind it.
      fireEvent.keyDown(cancelButton, { key: "Escape" });

      await waitFor(() => expect(screen.queryByTestId("config-unsaved-confirm")).toBeNull());
      expect(screen.getByTestId("config-detail")).toBeDefined();
      expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("9090");
      expect(document.activeElement).toBe(editInput);
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("a discard confirmed after inspecting another key does not close the new detail (#9656)", async () => {
    mockedList.mockResolvedValue([PORT, CONSOLE]);
    mockedGet.mockImplementation((key) =>
      Promise.resolve(key === "consoleColumns" ? CONSOLE : PORT),
    );
    render(<ConfigurationCatalogSection />);
    fireEvent.click(await screen.findByTestId("config-inspect-bindPort"));
    await screen.findByTestId("config-detail");
    fireEvent.change(screen.getByTestId("config-edit-input"), { target: { value: "9090" } });

    fireEvent.keyDown(document, { key: "Escape" });
    await screen.findByTestId("config-unsaved-confirm");

    // The inspection is replaced while the confirm is still open (capture
    // gen before awaiting): the stale discard answer must not close the
    // now-current detail panel.
    fireEvent.click(screen.getByTestId("config-inspect-consoleColumns"));
    await waitFor(() =>
      expect(screen.getByTestId("config-detail-current").textContent).toContain("110"),
    );

    fireEvent.click(screen.getByTestId("config-unsaved-confirm-ok"));
    await waitFor(() => expect(screen.queryByTestId("config-unsaved-confirm")).toBeNull());
    expect(screen.getByTestId("config-detail")).toBeDefined();
    expect(screen.getByTestId("config-detail-current").textContent).toContain("110");
    expect((screen.getByTestId("config-edit-input") as HTMLInputElement).value).toBe("110");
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

  it("confirms before discarding pasted import content on Escape via the in-app dialog (#9656)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    const importButton = screen.getByTestId("config-import-button");

    fireEvent.click(importButton);
    const textarea = screen.getByTestId("config-import-textarea");
    textarea.focus();
    fireEvent.change(textarea, {
      target: { value: '{"schemaVersion":"1","entries":[]}' },
    });
    const nativeConfirmSpy = vi.spyOn(window, "confirm");
    try {
      fireEvent.keyDown(document, { key: "Escape" });

      // #9656: in-app Admin dialog, never a native confirm.
      await screen.findByTestId("config-unsaved-confirm");
      expect(screen.getByTestId("config-unsaved-confirm-body").textContent).toContain(
        "Unsaved Changes",
      );
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
      const cancelButton = screen.getByTestId("config-unsaved-confirm-cancel");
      expect(document.activeElement).toBe(cancelButton);

      // Cancel preserves the panel and the pasted content; focus returns
      // to the textarea.
      fireEvent.click(cancelButton);
      await waitFor(() => expect(screen.queryByTestId("config-unsaved-confirm")).toBeNull());
      expect(screen.getByTestId("config-import-panel")).toBeDefined();
      expect((screen.getByTestId("config-import-textarea") as HTMLTextAreaElement).value).toBe(
        '{"schemaVersion":"1","entries":[]}',
      );
      expect(document.activeElement).toBe(textarea);
      expect(nativeConfirmSpy).not.toHaveBeenCalled();

      // OK discards the content, closes the panel, and returns focus to
      // the Import toolbar button.
      fireEvent.keyDown(document, { key: "Escape" });
      await screen.findByTestId("config-unsaved-confirm");
      fireEvent.click(screen.getByTestId("config-unsaved-confirm-ok"));
      await waitFor(() => expect(screen.queryByTestId("config-import-panel")).toBeNull());
      expect(document.activeElement).toBe(importButton);
      expect(nativeConfirmSpy).not.toHaveBeenCalled();
    } finally {
      nativeConfirmSpy.mockRestore();
    }
  });

  it("a discard confirmed after the import text changed does not discard the new text (#9656)", async () => {
    mockedList.mockResolvedValue([PORT]);
    render(<ConfigurationCatalogSection />);
    await screen.findByTestId("config-row-bindPort");
    fireEvent.click(screen.getByTestId("config-import-button"));
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: '{"schemaVersion":"1","entries":[]}' },
    });

    fireEvent.keyDown(document, { key: "Escape" });
    await screen.findByTestId("config-unsaved-confirm");

    // The text is replaced while the confirm is open: the stale discard
    // answer was given for the old text and must not discard the new one.
    fireEvent.change(screen.getByTestId("config-import-textarea"), {
      target: { value: "bindPort=9993" },
    });
    fireEvent.click(screen.getByTestId("config-unsaved-confirm-ok"));

    await waitFor(() => expect(screen.queryByTestId("config-unsaved-confirm")).toBeNull());
    expect(screen.getByTestId("config-import-panel")).toBeDefined();
    expect((screen.getByTestId("config-import-textarea") as HTMLTextAreaElement).value).toBe(
      "bindPort=9993",
    );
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
