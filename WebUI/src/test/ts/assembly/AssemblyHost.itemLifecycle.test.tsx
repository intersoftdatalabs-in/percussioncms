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

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import {
  MemoryRouter,
  Route,
  Routes,
  useLocation,
  useNavigate,
} from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
    { name: "page_title", value: "Home page" },
    { name: "page_description", value: "Welcome home" },
    { name: "page_noindex", value: "no" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
  { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
  {
    name: "page_title",
    label: "Browser title",
    control: "sys_EditBox",
    required: true,
  },
  {
    name: "page_description",
    label: "Description",
    control: "sys_TextArea",
  },
  {
    name: "page_noindex",
    label: "No index",
    control: "sys_SingleCheckBox",
    dataType: "boolean",
  },
];

const templates: MenuAction[] = [
  {
    name: "rffPgGeneric",
    label: "Generic Page",
    url: "../assembler/render?sys_template=7",
    sortRank: 0,
    menuType: "MENUITEM",
  },
];

function baseProps(
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue(templates),
    checkout: vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
    }),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    saveFields: vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    ),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(null),
    getPreviewDocument: () => null,
    ...overrides,
  };
}

function LocationProbe(): React.ReactElement {
  const location = useLocation();
  return (
    <div data-testid="location-probe">
      {location.pathname + location.search}
    </div>
  );
}

function NavProbe({ to }: { to: string }): React.ReactElement {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid="nav-probe"
      onClick={() => navigate(to)}
    >
      Switch item
    </button>
  );
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
  navTo = "/assembly?contentId=99&templateId=7",
): ReturnType<typeof render> {
  return render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route
          path="/assembly"
          element={
            <>
              <AssemblyHost {...props} />
              <LocationProbe />
              <NavProbe to={navTo} />
            </>
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitTitleField(): Promise<void> {
  await waitFor(() => {
    expect(
      screen.getByTestId("assembly-overlay-field-displaytitle"),
    ).toBeTruthy();
  });
}

async function awaitLifecycleReady(): Promise<void> {
  await awaitTitleField();
  await waitFor(() => {
    expect(
      (screen.getByTestId("editor-move") as HTMLButtonElement).disabled,
    ).toBe(false);
  });
}

async function dirtyMetadataTitle(value: string): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
  fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
  fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
    target: { value },
  });
  await waitFor(() => {
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });
}

function rejected(status: number): Promise<never> {
  return Promise.reject({ status, statusText: String(status), body: {} });
}

describe("AssemblyHost item lifecycle actions (#9368)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renames the open item, refreshes fields, and updates the active path", async () => {
    const renamedFields: ItemEditorFields = {
      ...pageFields,
      name: "Home Renamed",
      revision: 4,
      fields: pageFields.fields.map((field) =>
        field.name === "sys_title" ? { ...field, value: "Home Renamed" } : field,
      ),
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue(renamedFields);
    const renameItem = vi.fn().mockResolvedValue(undefined);
    const loadItemLocation = vi
      .fn()
      .mockResolvedValue({ path: "//Sites/Demo/Home" });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, renameItem, loadItemLocation }),
    );
    await awaitLifecycleReady();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-rename-name") as HTMLInputElement).value,
      ).toBe("Home");
    });

    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Home Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith(
        "//Sites/Demo/Home",
        "Home Renamed",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("editor-rename-name") as HTMLInputElement).value,
    ).toBe("Home Renamed");
    expect(
      screen.getByTestId("assembly-host").getAttribute("data-item-path"),
    ).toBe("//Sites/Demo/Home Renamed");
    expect(loadFields).toHaveBeenLastCalledWith("42");
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
  });

  it("refuses a NUL rename listing name before any lookup or POST", async () => {
    const renameItem = vi.fn();
    const loadItemLocation = vi.fn();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ renameItem, loadItemLocation }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Bad\u0000Name" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-error").textContent).toMatch(
        /cannot be saved/i,
      );
    });
    expect(loadItemLocation).not.toHaveBeenCalled();
    expect(renameItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-renamed")).toBeNull();
  });

  it.each([
    [403, /not allowed to rename/i],
    [404, /not found/i],
    [400, /does not contain a slash/i],
  ])("surfaces rename HTTP %s as a failure, not success", async (status, pattern) => {
    const renameItem = vi.fn().mockImplementation(() => rejected(status));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-error").textContent).toMatch(
        pattern,
      );
    });
    expect(screen.queryByTestId("editor-renamed")).toBeNull();
    expect(
      (screen.getByTestId("editor-rename-name") as HTMLInputElement).value,
    ).toBe("Renamed");
  });

  it("guards rename behind the unsaved-changes confirm and preserves drafts on cancel", async () => {
    const renameItem = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        name: "Renamed",
        fields: pageFields.fields.map((field) =>
          field.name === "sys_title" ? { ...field, value: "Renamed" } : field,
        ),
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        loadFields,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    await dirtyMetadataTitle("Changed browser title");
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-lifecycle-confirm")).toBeNull();
    });
    expect(renameItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();

    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith("//Sites/Demo/Home", "Renamed");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    expect(screen.queryByTestId("assembly-session-dirty")).toBeNull();
  });

  it("moves the open item through the destination picker and updates the active path", async () => {
    const moveItem = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        moveItem,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-move"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-move-dest-picker")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("explorer-move-dest-input") as HTMLInputElement)
        .value,
    ).toBe("//Sites/Demo");
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "//Sites/Other" },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => {
      expect(moveItem).toHaveBeenCalledWith("//Sites/Demo/Home", "//Sites/Other");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-move-done")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assembly-host").getAttribute("data-item-path"),
    ).toBe("//Sites/Other/Home");
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
  });

  it("refuses moving to the same folder without posting", async () => {
    const moveItem = vi.fn();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        moveItem,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    expect(
      (screen.getByTestId("editor-move") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("editor-move"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-move-dest-ok")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-move-error").textContent).toMatch(
        /already there/i,
      );
    });
    expect(moveItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-move-done")).toBeNull();
  });

  it.each([
    [403, /not allowed to move/i],
    [404, /not found/i],
    [409, /already has an item|not a folder/i],
  ])("surfaces move HTTP %s as a failure, not success", async (status, pattern) => {
    const moveItem = vi.fn().mockImplementation(() => rejected(status));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        moveItem,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-move"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-move-dest-input")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "//Sites/Other" },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-move-error").textContent).toMatch(
        pattern,
      );
    });
    expect(screen.queryByTestId("editor-move-done")).toBeNull();
  });

  it("copies into a chosen folder, stays on the original item, and keeps 403/409 in the picker", async () => {
    const copyItemToFolder = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockImplementationOnce(() => rejected(409));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        copyItemToFolder,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-copy-dest-picker")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("explorer-copy-dest-input") as HTMLInputElement)
        .value,
    ).toBe("//Sites/Demo");
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "//Sites/Archive" },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    await waitFor(() => {
      expect(copyItemToFolder).toHaveBeenCalledWith(
        "//Sites/Demo/Home",
        "//Sites/Archive",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-to-folder-done").textContent).toMatch(
        /Sites\/Archive/,
      );
    });
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );

    fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-copy-dest-input")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "//Sites/Dup" },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-copy-dest-server-error").textContent,
      ).toMatch(/already holds an item/i);
    });
    expect(
      screen.getByTestId("explorer-copy-dest-server-error").textContent,
    ).toMatch(/Sites\/Dup/);
    expect(screen.getByTestId("explorer-copy-dest-picker")).toBeTruthy();
  });

  it("creates a new copy after in-app confirm and lands on a clean new item id", async () => {
    const copyItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "//Sites/Demo",
      promotable: false,
    });
    const copyPromotable = vi.fn();
    const loadFields = vi.fn((id: string) =>
      Promise.resolve({
        ...pageFields,
        contentId: id,
        name: id === "42" ? "Home" : "Home Copy",
        fields: pageFields.fields.map((field) =>
          field.name === "sys_title"
            ? { ...field, value: id === "42" ? "Home" : "Home Copy" }
            : field,
        ),
      }),
    );
    const checkInPage = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7&mode=layout&warningMessage=old",
      baseProps({ copyItem, copyPromotable, loadFields, checkInPage }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(copyItem).toHaveBeenCalledWith("42");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "99",
      );
    });
    expect(copyPromotable).not.toHaveBeenCalled();
    const probe = screen.getByTestId("location-probe").textContent ?? "";
    expect(probe).toContain("contentId=99");
    expect(probe).toContain("mode=layout");
    expect(probe).not.toContain("warningMessage");
    // The new copy starts clean: bar fields are not misclassified as edits
    // (stale baseline, Codex P2) and Check In is not blocked.
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-clean")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-checkin"));
    await waitFor(() => {
      expect(checkInPage).toHaveBeenCalledWith("99");
    });
  });

  it("creates a promotable version and lands on its numeric id", async () => {
    const copyPromotable = vi.fn().mockResolvedValue({
      itemId: "1-101-77",
      folderPath: "//Sites/Demo",
      promotable: true,
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ copyPromotable }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-promotable-version"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(copyPromotable).toHaveBeenCalledWith("42");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "77",
      );
    });
  });

  it("does not copy when the confirm is cancelled", async () => {
    const copyItem = vi.fn();
    renderHost("?contentId=42&templateId=7", baseProps({ copyItem }));
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-lifecycle-confirm")).toBeNull();
    });
    expect(copyItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
  });

  it.each([
    [403, /not allowed to copy/i],
    [404, /not found/i],
    [409, /already holds an item/i],
  ])("surfaces new-copy HTTP %s as a failure, not success", async (status, pattern) => {
    const copyItem = vi.fn().mockImplementation(() => rejected(status));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ copyItem }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-error").textContent).toMatch(
        pattern,
      );
    });
    expect(screen.getByTestId("assembly-content-id").textContent).toContain(
      "42",
    );
  });

  it("recycles after confirm, names the folder in the explorer exit, and shows the recycled notice", async () => {
    const openExplorer = vi.fn();
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    const resolveRecycleTarget = vi.fn().mockResolvedValue({
      path: "//Sites/Demo/Home",
      type: "percPage",
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ openExplorer, recycleItem, resolveRecycleTarget }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(recycleItem).toHaveBeenCalledWith("//Sites/Demo/Home");
    });
    expect(openExplorer).toHaveBeenCalledWith("/explorer?path=%2FSites%2FDemo");
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-done")).toBeTruthy();
    });
  });

  it("refuses recycling a folder and cancel sends nothing", async () => {
    const recycleItem = vi.fn();
    const resolveRecycleTarget = vi
      .fn()
      .mockResolvedValueOnce({ path: "//Sites/Demo/", type: "Folder" })
      .mockResolvedValueOnce({ path: "//Sites/Demo/Home", type: "percPage" });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ recycleItem, resolveRecycleTarget }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-error").textContent).toMatch(
        /folders cannot be recycled/i,
      );
    });
    expect(recycleItem).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-lifecycle-confirm")).toBeNull();
    });
    expect(resolveRecycleTarget).toHaveBeenCalledTimes(1);
    expect(recycleItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-recycle-done")).toBeNull();
  });

  it.each([
    [403, /not allowed to recycle/i],
    [404, /not found/i],
    [409, /cannot be recycled/i],
  ])("surfaces recycle HTTP %s with the named item and focuses the error", async (status, pattern) => {
    const openExplorer = vi.fn();
    const recycleItem = vi.fn().mockImplementation(() => rejected(status));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        openExplorer,
        recycleItem,
        resolveRecycleTarget: vi.fn().mockResolvedValue({
          path: "//Sites/Demo/Home",
          type: "percPage",
        }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-error").textContent).toMatch(
        pattern,
      );
    });
    expect(screen.getByTestId("editor-recycle-error").textContent).toContain(
      "(Home)",
    );
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-recycle-error"),
      );
    });
    expect(openExplorer).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-recycle-done")).toBeNull();
  });

  it("hides lifecycle controls in Preview only (read-only session)", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitLifecycleReady();
    expect(screen.getByTestId("editor-move")).toBeTruthy();
    expect(screen.getByTestId("editor-rename")).toBeTruthy();
    expect(screen.getByTestId("editor-copy-to-folder")).toBeTruthy();
    expect(screen.getByTestId("editor-new-copy")).toBeTruthy();
    expect(screen.getByTestId("editor-promotable-version")).toBeTruthy();
    expect(screen.getByTestId("editor-recycle")).toBeTruthy();

    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    expect(screen.queryByTestId("editor-move")).toBeNull();
    expect(screen.queryByTestId("editor-rename")).toBeNull();
    expect(screen.queryByTestId("editor-copy-to-folder")).toBeNull();
    expect(screen.queryByTestId("editor-new-copy")).toBeNull();
    expect(screen.queryByTestId("editor-promotable-version")).toBeNull();
    expect(screen.queryByTestId("editor-recycle")).toBeNull();
  });

  it("preserves edits made while rename is in flight (#9368 Codex P2)", async () => {
    let resolveRename: (() => void) | undefined;
    const renameItem = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRename = resolve;
        }),
    );
    const refreshed: ItemEditorFields = {
      ...pageFields,
      name: "Renamed",
      revision: 4,
      fields: pageFields.fields.map((field) =>
        field.name === "sys_title" ? { ...field, value: "Renamed" } : field,
      ),
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue(refreshed);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        loadFields,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith("//Sites/Demo/Home", "Renamed");
    });
    // Author edits metadata while the rename POST is still pending.
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    fireEvent.change(screen.getByTestId("assembly-metadata-field-page_title"), {
      target: { value: "Mid-flight title" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    });
    act(() => {
      resolveRename?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("assembly-metadata-field-page_title") as HTMLInputElement)
        .value,
    ).toBe("Mid-flight title");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-host").getAttribute("data-item-path"),
    ).toBe("//Sites/Demo/Renamed");
  });

  it("serializes field saves behind in-flight lifecycle writes (#9368 Codex P2)", async () => {
    let resolveRename: (() => void) | undefined;
    const renameItem = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRename = resolve;
        }),
    );
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 4 }),
    );
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        name: "Renamed",
        fields: pageFields.fields.map((field) =>
          field.name === "sys_title" ? { ...field, value: "Renamed" } : field,
        ),
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        loadFields,
        saveFields,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith("//Sites/Demo/Home", "Renamed");
    });
    const saveButton = screen.getByTestId(
      "assembly-field-save",
    ) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(true);
    fireEvent.click(saveButton);
    expect(saveFields).not.toHaveBeenCalled();
    act(() => {
      resolveRename?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    await waitFor(() => {
      expect(saveButton.disabled).toBe(false);
    });
  });

  it.each(["copy", "recycle"] as const)(
    "cancels a pending %s confirmation when the item changes (#9368 Codex P2)",
    async (action) => {
      const copyItem = vi.fn().mockResolvedValue({
        itemId: "99",
        folderPath: "//Sites/Demo",
        promotable: false,
      });
      const recycleItem = vi.fn().mockResolvedValue(undefined);
      const resolveRecycleTarget = vi.fn().mockResolvedValue({
        path: "//Sites/Demo/Home",
        type: "percPage",
      });
      const loadFields = vi
        .fn()
        .mockResolvedValueOnce(pageFields)
        .mockResolvedValue({
          ...pageFields,
          contentId: "99",
          name: "Other",
          fields: pageFields.fields.map((field) =>
            field.name === "sys_title" ? { ...field, value: "Other" } : field,
          ),
        });
      renderHost(
        "?contentId=42&templateId=7",
        baseProps({
          copyItem,
          recycleItem,
          resolveRecycleTarget,
          loadFields,
        }),
      );
      await awaitLifecycleReady();
      fireEvent.click(
        screen.getByTestId(
          action === "copy" ? "editor-new-copy" : "editor-recycle",
        ),
      );
      await waitFor(() => {
        expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
      });
      // Navigate to another item while the confirm is open.
      fireEvent.click(screen.getByTestId("nav-probe"));
      await waitFor(() => {
        expect(screen.getByTestId("assembly-content-id").textContent).toContain(
          "99",
        );
      });
      await waitFor(() => {
        expect(screen.queryByTestId("assembly-lifecycle-confirm")).toBeNull();
      });
      expect(copyItem).not.toHaveBeenCalled();
      expect(resolveRecycleTarget).not.toHaveBeenCalled();
      expect(recycleItem).not.toHaveBeenCalled();
    },
  );

  it("invalidates a pending recycle request when the host unmounts (#9368 Codex P2)", async () => {
    let resolveTarget:
      | ((value: { path: string; type: string }) => void)
      | undefined;
    const resolveRecycleTarget = vi.fn(
      () =>
        new Promise<{ path: string; type: string }>((resolve) => {
          resolveTarget = resolve;
        }),
    );
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    const openExplorer = vi.fn();
    const { unmount } = renderHost(
      "?contentId=42&templateId=7",
      baseProps({ recycleItem, resolveRecycleTarget, openExplorer }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(resolveRecycleTarget).toHaveBeenCalledWith("42");
    });
    unmount();
    act(() => {
      resolveTarget?.({ path: "//Sites/Demo/Home", type: "percPage" });
    });
    await act(async () => {});
    expect(recycleItem).not.toHaveBeenCalled();
    expect(openExplorer).not.toHaveBeenCalled();
  });

  it("locks editing while recycle is pending and rechecks drafts before deleting (#9368 Codex P2)", async () => {
    let resolveTarget:
      | ((value: { path: string; type: string }) => void)
      | undefined;
    const resolveRecycleTarget = vi.fn(
      () =>
        new Promise<{ path: string; type: string }>((resolve) => {
          resolveTarget = resolve;
        }),
    );
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    const openExplorer = vi.fn();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ recycleItem, resolveRecycleTarget, openExplorer }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-ok"));
    await waitFor(() => {
      expect(resolveRecycleTarget).toHaveBeenCalledWith("42");
    });
    fireEvent.click(screen.getByTestId("assembly-metadata-toggle"));
    fireEvent.click(screen.getByTestId("editor-metadata-group-toggle-seo"));
    const titleInput = screen.getByTestId(
      "assembly-metadata-field-page_title",
    ) as HTMLInputElement;
    expect(titleInput.disabled).toBe(true);
    fireEvent.change(titleInput, {
      target: { value: "Edited during recycle" },
    });
    const becameDirty = screen.queryByTestId("assembly-session-dirty") != null;
    act(() => {
      resolveTarget?.({ path: "//Sites/Demo/Home", type: "percPage" });
    });
    if (becameDirty) {
      await waitFor(() => {
        expect(screen.getByTestId("assembly-lifecycle-confirm")).toBeTruthy();
      });
      expect(recycleItem).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId("assembly-lifecycle-confirm-cancel"));
      await waitFor(() => {
        expect(screen.queryByTestId("assembly-lifecycle-confirm")).toBeNull();
      });
      // Cancel keeps the draft and aborts before the DELETE.
      expect(recycleItem).not.toHaveBeenCalled();
      expect(openExplorer).not.toHaveBeenCalled();
      expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
    } else {
      await waitFor(() => {
        expect(recycleItem).toHaveBeenCalledWith("//Sites/Demo/Home");
      });
      expect(openExplorer).toHaveBeenCalledWith("/explorer?path=%2FSites%2FDemo");
    }
  });

  it("drops a late rename response after the host switches items", async () => {
    let resolveRename: (() => void) | undefined;
    const renameItem = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRename = resolve;
        }),
    );
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        contentId: "99",
        name: "Other",
        fields: pageFields.fields.map((field) =>
          field.name === "sys_title" ? { ...field, value: "Other" } : field,
        ),
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        loadFields,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalled();
    });
    // Switch items while the rename POST is still in flight.
    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "99",
      );
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-rename-name") as HTMLInputElement).value,
      ).toBe("Other");
    });
    resolveRename?.();
    await act(async () => {});
    expect(screen.queryByTestId("editor-renamed")).toBeNull();
    expect(
      (screen.getByTestId("editor-rename-name") as HTMLInputElement).value,
    ).toBe("Other");
  });

  // Union with #9380 (#9367 publish actions merged first): the publish
  // cross-action lock and the lifecycle busy serialization must coexist,
  // so neither action group can start a write while the other is in flight.
  it("locks item lifecycle actions while a publish action is pending (union with #9367)", async () => {
    let resolveStage: ((value: boolean) => void) | undefined;
    const stageItem = vi.fn(
      () =>
        new Promise<boolean>((resolve) => {
          resolveStage = resolve;
        }),
    );
    const renameItem = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        stageItem,
        confirmStage: () => true,
        renameItem,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.click(screen.getByTestId("assembly-stage-item"));
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    const renameButton = screen.getByTestId(
      "editor-rename",
    ) as HTMLButtonElement;
    const recycleButton = screen.getByTestId(
      "editor-recycle",
    ) as HTMLButtonElement;
    expect(renameButton.disabled).toBe(true);
    expect(recycleButton.disabled).toBe(true);
    fireEvent.click(renameButton);
    expect(renameItem).not.toHaveBeenCalled();
    act(() => {
      resolveStage?.(true);
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-stage-done").textContent).toMatch(
        /staged/i,
      );
    });
    await waitFor(() => {
      expect(renameButton.disabled).toBe(false);
    });
  });

  it("locks publish actions while an item lifecycle write is in flight (union with #9367)", async () => {
    let resolveRename: (() => void) | undefined;
    const renameItem = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRename = resolve;
        }),
    );
    const stageItem = vi.fn().mockResolvedValue(true);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValue({
        ...pageFields,
        name: "Renamed",
        fields: pageFields.fields.map((field) =>
          field.name === "sys_title" ? { ...field, value: "Renamed" } : field,
        ),
      });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        stageItem,
        confirmStage: () => true,
        loadFields,
        loadItemLocation: vi.fn().mockResolvedValue({ path: "//Sites/Demo/Home" }),
      }),
    );
    await awaitLifecycleReady();
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith("//Sites/Demo/Home", "Renamed");
    });
    const stageButton = screen.getByTestId(
      "assembly-stage-item",
    ) as HTMLButtonElement;
    expect(stageButton.disabled).toBe(true);
    fireEvent.click(stageButton);
    expect(stageItem).not.toHaveBeenCalled();
    act(() => {
      resolveRename?.();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    await waitFor(() => {
      expect(stageButton.disabled).toBe(false);
    });
  });
});
