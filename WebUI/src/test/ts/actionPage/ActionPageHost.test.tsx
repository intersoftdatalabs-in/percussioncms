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

import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { ActionPageHost } from "@/actionPage/ActionPageHost";

const mocks = vi.hoisted(() => ({
  fetchInfo: vi.fn(),
  findTemplates: vi.fn(),
  mapMenus: vi.fn(),
  getTransitions: vi.fn(),
  transition: vi.fn(),
  fetchPreview: vi.fn(),
}));

vi.mock("@/actionPage/actionPageApi", () => ({
  fetchActionPageInfo: (...args: unknown[]) => mocks.fetchInfo(...args),
}));
vi.mock("@/api/contentExplorer/actionMenuApi", () => ({
  findAllowedTemplateMenus: (...args: unknown[]) => mocks.findTemplates(...args),
  mapActionMenusToMenuActions: (...args: unknown[]) => mocks.mapMenus(...args),
}));
vi.mock("@/api/contentExplorer/itemWorkflowApi", () => ({
  getItemWorkflowTransitions: (...args: unknown[]) => mocks.getTransitions(...args),
  transitionItem: (...args: unknown[]) => mocks.transition(...args),
}));
vi.mock("@/api/contentExplorer/assemblyApi", () => ({
  fetchPreviewLocation: (...args: unknown[]) => mocks.fetchPreview(...args),
}));

function renderAt(search: string) {
  return render(
    <MemoryRouter initialEntries={[`/cm/app/actionpage${search}`]}>
      <ActionPageHost />
    </MemoryRouter>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.fetchInfo.mockResolvedValue({
    contentId: 42,
    title: "Item",
    accessible: true,
    defaultTemplateId: 7,
    placements: [],
  });
  mocks.findTemplates.mockResolvedValue([]);
  mocks.mapMenus.mockReturnValue([]);
  mocks.getTransitions.mockResolvedValue({ transitionTriggers: [] });
});

describe("ActionPageHost", () => {
  it("reports a missing content id", () => {
    renderAt("");

    expect(screen.getByTestId("action-page-missing-item")).toBeDefined();
    expect(mocks.fetchInfo).not.toHaveBeenCalled();
  });

  it("renders the no-access state from the servlet marker", async () => {
    renderAt("?contentId=42&noAccess=true");

    await waitFor(() => expect(screen.getByTestId("action-page-no-access")).toBeDefined());
  });

  it("renders the no-access state when the item community is inaccessible", async () => {
    mocks.fetchInfo.mockResolvedValue({
      contentId: 42,
      title: "Item",
      accessible: false,
      placements: [],
    });

    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getByTestId("action-page-no-access")).toBeDefined());
  });

  it("renders placement choices for the chooser", async () => {
    mocks.fetchInfo.mockResolvedValue({
      contentId: 42,
      title: "Item",
      accessible: true,
      placements: [
        { siteName: "Site A", siteId: 7, folderPath: "/Sites/SiteA/folder", folderId: 10 },
        { siteName: "*", siteId: null, folderPath: "/Assets/loose", folderId: 11 },
      ],
    });

    renderAt("?contentId=42&choose=true");

    await waitFor(() => expect(screen.getByTestId("action-page-chooser")).toBeDefined());
    const links = screen.getAllByTestId("action-page-placement");
    expect(links).toHaveLength(2);
    expect(links[0].getAttribute("href")).toContain("folderId=10");
    expect(links[0].getAttribute("href")).toContain("siteId=7");
    expect(links[1].textContent).toContain("No site");
  });

  it("renders item actions with the default AA template", async () => {
    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getByTestId("action-page-panel")).toBeDefined());
    expect(screen.getByTestId("action-page-item-title").textContent).toBe("Item");
    const aa = screen.getByTestId("action-page-active-assembly") as HTMLButtonElement;
    expect(aa.disabled).toBe(false);
    expect(screen.getByTestId("action-page-open-editor")).toBeDefined();
    expect(screen.getByTestId("action-page-preview")).toBeDefined();
  });

  it("Active Assembly opens the assembly host with the default template", async () => {
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getByTestId("action-page-panel")).toBeDefined());
    fireEvent.click(screen.getByTestId("action-page-active-assembly"));

    expect(openSpy).toHaveBeenCalled();
    const url = String(openSpy.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("entry=assembly");
    expect(url).toContain("contentId=42");
    expect(url).toContain("templateId=7");
    openSpy.mockRestore();
  });

  it("links the chooser back into the panel with choose=true", async () => {
    mocks.fetchInfo.mockResolvedValue({
      contentId: 42,
      title: "Item",
      accessible: true,
      defaultTemplateId: 7,
      placements: [
        { siteName: "Site A", siteId: 7, folderPath: "/Sites/SiteA/folder", folderId: 10 },
        { siteName: "Site A", siteId: 7, folderPath: "/Sites/SiteA/other", folderId: 12 },
      ],
    });

    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getByTestId("action-page-panel")).toBeDefined());
    const link = screen.getByTestId("action-page-change-location");
    expect(link.getAttribute("href")).toContain("choose=true");
  });

  it("renders workflow transitions", async () => {
    mocks.getTransitions.mockResolvedValue({
      transitionTriggers: ["Approve", "Reject"],
    });

    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getAllByTestId("action-page-transition")).toHaveLength(2));
  });

  it("shows the error state when the item cannot be loaded", async () => {
    mocks.fetchInfo.mockRejectedValue(new Error("boom"));

    renderAt("?contentId=42");

    await waitFor(() => expect(screen.getByTestId("action-page-error")).toBeDefined());
    expect(screen.getByRole("alert")).toBeDefined();
  });

  it("Preview opens the assembler preview for the default template", async () => {
    mocks.fetchPreview.mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    renderAt("?contentId=42");
    await waitFor(() => expect(screen.getByTestId("action-page-panel")).toBeDefined());
    fireEvent.click(screen.getByTestId("action-page-preview"));

    await waitFor(() => expect(mocks.fetchPreview).toHaveBeenCalledWith(42, 7));
    const url = String(openSpy.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("/assembler/render");
    openSpy.mockRestore();
  });

  it("Preview reports when no template is available", async () => {
    mocks.fetchInfo.mockResolvedValue({
      contentId: 42,
      title: "Item",
      accessible: true,
      defaultTemplateId: null,
      placements: [],
    });

    renderAt("?contentId=42");
    await waitFor(() => expect(screen.getByTestId("action-page-panel")).toBeDefined());
    fireEvent.click(screen.getByTestId("action-page-preview"));

    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toContain(
        "No Active Assembly templates",
      ),
    );
    expect(mocks.fetchPreview).not.toHaveBeenCalled();
  });

  it("runs a workflow transition and reloads item state", async () => {
    mocks.getTransitions.mockResolvedValue({ transitionTriggers: ["Approve"] });
    mocks.transition.mockResolvedValue({ itemId: "42" });

    renderAt("?contentId=42");
    await waitFor(() => expect(screen.getByTestId("action-page-transition")).toBeDefined());
    fireEvent.click(screen.getByTestId("action-page-transition"));

    await waitFor(() => expect(mocks.transition).toHaveBeenCalledWith("42", "Approve"));
    expect(mocks.fetchInfo.mock.calls.length).toBeGreaterThanOrEqual(2);
  });

  it("lists allowed AA templates and opens the chosen one", async () => {
    mocks.fetchInfo.mockResolvedValue({
      contentId: 42,
      title: "Item",
      accessible: true,
      defaultTemplateId: null,
      placements: [],
    });
    mocks.findTemplates.mockResolvedValue([{ name: "tpl" }]);
    mocks.mapMenus.mockReturnValue([
      {
        name: "tpl",
        label: "Template 1",
        sortRank: 0,
        menuType: "MENUITEM",
        url: "/assembler/render?sys_template=9",
      },
    ]);
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);

    renderAt("?contentId=42");
    const templateButton = await screen.findByTestId("action-page-aa-template");
    fireEvent.click(templateButton);

    const url = String(openSpy.mock.calls[0]?.[0] ?? "");
    expect(url).toContain("templateId=9");
    openSpy.mockRestore();
  });
});
