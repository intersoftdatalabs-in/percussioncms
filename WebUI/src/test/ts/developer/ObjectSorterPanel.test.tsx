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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import { DEFAULT_SPA_BOOTSTRAP } from "../../../main/ts/app/bootstrap/types";
import * as preferencesApi from "../../../main/ts/api/developer/preferencesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import * as catalogModule from "../../../main/ts/developer/objectSorterCatalog";
import { ObjectSorterPanel } from "../../../main/ts/developer/ObjectSorterPanel";

vi.mock("../../../main/ts/developer/objectSorterCatalog", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/developer/objectSorterCatalog")>();
  return {
    ...actual,
    loadObjectSorterCatalog: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/preferencesApi", () => ({
  loadUserPreference: vi.fn(),
  saveUserPreference: vi.fn(),
}));

const loadObjectSorterCatalog = catalogModule.loadObjectSorterCatalog as ReturnType<
  typeof vi.fn
>;
const loadUserPreference = preferencesApi.loadUserPreference as ReturnType<typeof vi.fn>;
const saveUserPreference = preferencesApi.saveUserPreference as ReturnType<typeof vi.fn>;

function renderPanel() {
  const bootstrap = { ...DEFAULT_SPA_BOOTSTRAP, userName: "Admin" };
  return render(
    <BootstrapProvider value={bootstrap}>
      <ObjectSorterPanel />
    </BootstrapProvider>,
  );
}

describe("ObjectSorterPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    sessionStorage.clear();
    loadObjectSorterCatalog.mockReset();
    loadUserPreference.mockReset();
    saveUserPreference.mockReset();
    loadUserPreference.mockResolvedValue(null);
    saveUserPreference.mockResolvedValue({
      name: "developer.objectSorter.contentTypes",
      value: "{}",
      userName: "Admin",
    });
  });

  it("lists the content-type catalog sorted by label", async () => {
    loadObjectSorterCatalog.mockResolvedValue([
      { id: "zetaType", name: "zetaType", label: "Alpha" },
      { id: "alphaType", name: "alphaType", label: "Zulu" },
    ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-table")).toBeTruthy();
    });
    const names = screen.getAllByTestId("developer-os-name").map((n) => n.textContent);
    expect(names).toEqual(["zetaType", "alphaType"]);
    expect(screen.getByTestId("developer-os-persistence-note").textContent).toBe(
      DEV_MSG.OS_PERSISTED_NOTE,
    );
    expect(screen.getByTestId("developer-os-panel").getAttribute("data-os-catalog")).toBe(
      "contentTypes",
    );
    expect(loadObjectSorterCatalog).toHaveBeenCalledWith("contentTypes");
  });

  it("switches catalogs and loads the selected catalog", async () => {
    loadObjectSorterCatalog.mockImplementation((catalog: string) =>
      Promise.resolve(
        catalog === "templates"
          ? [
              { id: "snTitle", name: "snTitle", label: "Title" },
              { id: "snBody", name: "snBody", label: "Body" },
            ]
          : [{ id: "percPage", name: "percPage", label: "Page" }],
      ),
    );
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-table")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-os-catalog"), {
      target: { value: "templates" },
    });
    await waitFor(() => {
      expect(loadObjectSorterCatalog).toHaveBeenCalledWith("templates");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-panel").getAttribute("data-os-catalog")).toBe(
        "templates",
      );
      expect(screen.getAllByTestId("developer-os-name").map((n) => n.textContent)).toEqual(
        ["snBody", "snTitle"],
      );
    });
  });

  it("changes sort to name Z-A and persists it as a user preference", async () => {
    loadObjectSorterCatalog.mockResolvedValue([
      { id: "zetaType", name: "zetaType", label: "Alpha" },
      { id: "alphaType", name: "alphaType", label: "Zulu" },
    ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-mode")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-os-mode"), {
      target: { value: "name-desc" },
    });
    const names = screen.getAllByTestId("developer-os-name").map((n) => n.textContent);
    expect(names).toEqual(["zetaType", "alphaType"]);
    expect(screen.getByTestId("developer-os-panel").getAttribute("data-os-mode")).toBe(
      "name-desc",
    );
    await waitFor(() => {
      expect(saveUserPreference).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "developer.objectSorter.contentTypes",
          userName: "Admin",
          value: expect.stringContaining("name-desc"),
        }),
      );
    });
  });

  it("custom order move-down reorders rows and persists per catalog", async () => {
    loadObjectSorterCatalog.mockResolvedValue([
      { id: "zetaType", name: "zetaType", label: "Alpha" },
      { id: "alphaType", name: "alphaType", label: "Zulu" },
    ]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-mode")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-os-mode"), {
      target: { value: "custom" },
    });
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-os-move-down").length).toBeGreaterThan(0);
    });
    fireEvent.click(screen.getAllByTestId("developer-os-move-down")[0]);
    const names = screen.getAllByTestId("developer-os-name").map((n) => n.textContent);
    expect(names).toEqual(["alphaType", "zetaType"]);
    await waitFor(() => {
      expect(saveUserPreference).toHaveBeenCalledWith(
        expect.objectContaining({
          name: "developer.objectSorter.contentTypes",
          value: expect.stringContaining("custom"),
        }),
      );
    });
  });

  it("shows empty state when the selected catalog is empty", async () => {
    loadObjectSorterCatalog.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-os-empty").textContent).toBe(DEV_MSG.OS_EMPTY);
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    loadObjectSorterCatalog.mockRejectedValue(new SessionRedirectError());
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-os-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
  });

  it("keeps the catalog selector usable after a catalog load error", async () => {
    loadObjectSorterCatalog.mockImplementation((catalog: string) =>
      catalog === "contentTypes"
        ? Promise.reject(new Error("catalog down"))
        : Promise.resolve([{ id: "snTitle", name: "snTitle", label: "Title" }]),
    );
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-error")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-os-catalog"), {
      target: { value: "templates" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-os-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-os-error")).toBeNull();
  });
});
