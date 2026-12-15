/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  copyActionMenu,
  createActionMenu,
  deleteActionMenu,
  getActionMenuDetail,
  listActionMenus,
  saveActionMenu,
} from "../../../main/ts/api/developer/actionMenusApi";
import { ActionMenusPanel } from "../../../main/ts/developer/ActionMenusPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/actionMenusApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/actionMenusApi")
  >();
  return {
    ...actual,
    listActionMenus: vi.fn(),
    getActionMenuDetail: vi.fn(),
    createActionMenu: vi.fn(),
    copyActionMenu: vi.fn(),
    saveActionMenu: vi.fn(),
    deleteActionMenu: vi.fn(),
  };
});

vi.mock("../../../main/ts/developer/ObjectAclSection", () => ({
  ObjectAclSection: (props: {
    objectGuid?: string | null;
    objectKind?: string | null;
    testIdPrefix?: string;
  }) => (
    <div
      data-testid={`${props.testIdPrefix ?? "developer-acl"}-stub`}
      data-object-guid={props.objectGuid ?? ""}
      data-object-kind={props.objectKind ?? ""}
    />
  ),
}));

const listMock = vi.mocked(listActionMenus);
const detailMock = vi.mocked(getActionMenuDetail);
const createMock = vi.mocked(createActionMenu);
const copyMock = vi.mocked(copyActionMenu);
const deleteMock = vi.mocked(deleteActionMenu);
const saveMock = vi.mocked(saveActionMenu);

const sampleMenu = {
  id: 1,
  name: "Edit",
  label: "Edit Item",
  menuType: "MENUITEM",
  handler: "CLIENT",
  parameters: [{ name: "sys_contentid", value: "0" }],
  properties: [],
};

const sampleDetail = {
  id: 1,
  name: "Edit",
  label: "Edit",
  menuType: "MENUITEM",
  parameters: [{ name: "sys_contentid", value: "0" }],
  properties: [{ name: "AcceleratorKey", value: "E" }],
};

describe("ActionMenusPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listMock.mockReset();
    detailMock.mockReset();
    createMock.mockReset();
    copyMock.mockReset();
    deleteMock.mockReset();
    saveMock.mockReset();
  });

  it("lists action menus and opens detail", async () => {
    listMock.mockResolvedValue([sampleMenu]);
    detailMock.mockResolvedValue(sampleDetail);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-table").textContent).toContain("Edit");
    expect(screen.getByTestId("developer-am-new")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-am-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-command"));
    // Tab-panel content mounts after the tab state commits; under full-suite
    // load the single-shot getBy raced the render (#7338).
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-params-table")).toBeTruthy();
      expect(screen.getByTestId("developer-am-lock-save")).toBeTruthy();
      expect(screen.getByTestId("developer-am-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-table")).toBeTruthy();
    });
  });

  it("opens create chrome from New action menu", async () => {
    listMock.mockResolvedValue([]);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-new"));
    expect(screen.getByTestId("developer-am-detail")).toBeTruthy();
    // Create is a two-step wizard: identity first, details + save last.
    expect(screen.getByTestId("developer-am-create-wizard-steps")).toBeTruthy();
    expect(screen.queryByTestId("developer-am-save")).toBeNull();
    expect(
      (screen.getByTestId("developer-am-create-wizard-next") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByTestId("developer-am-tabs")).toBeNull();
    expect(detailMock).not.toHaveBeenCalled();
  });

  it("lists the created user menu after save and back", async () => {
    const created = {
      name: "MyMenu",
      label: "My Menu",
      menuType: "MENUITEM",
    };
    listMock.mockResolvedValueOnce([]).mockResolvedValue([created]);
    createMock.mockResolvedValue(created);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-new"));
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "My Menu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-editor-notice")).toBeTruthy();
    });
    expect(createMock).toHaveBeenCalledWith(
      expect.objectContaining({ name: "MyMenu", label: "My Menu" }),
    );
    await waitFor(() => {
      expect(listMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    fireEvent.click(screen.getByTestId("developer-am-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-table").textContent).toContain("MyMenu");
    expect(screen.getByTestId("developer-am-open").getAttribute("data-am-name")).toBe("MyMenu");
  });

  it("shows empty state when API returns no action menus", async () => {
    listMock.mockResolvedValue([]);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-new")).toBeTruthy();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listMock.mockRejectedValue(new SessionRedirectError());
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-am-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-error").textContent).toBe(`${DEV_MSG.AM_ERROR} (500)`);
  });

  it("shows Error.message via panelErrMsg", async () => {
    listMock.mockRejectedValue(new Error("network down"));
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-error").textContent).toBe(
      `${DEV_MSG.AM_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-am-table")).toBeNull();
  });

  it("shows deleted notice on the catalog after delete", async () => {
    listMock.mockResolvedValueOnce([sampleMenu]).mockResolvedValue([]);
    detailMock.mockResolvedValue(sampleDetail);
    deleteMock.mockResolvedValue(undefined);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-list-notice")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-list-notice").textContent).toBe(DEV_MSG.AM_DELETED);
    expect(screen.getByTestId("developer-am-panel")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-am-open")).toBeNull();
  });

  it("opens the created user copy and refreshes the catalog after Copy to User", async () => {
    const copiedDetail = {
      ...sampleDetail,
      id: 2,
      name: "EditCopy",
      label: "Edit Copy",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
    };
    listMock
      .mockResolvedValueOnce([sampleMenu])
      .mockResolvedValue([sampleMenu, { ...sampleMenu, id: 2, name: "EditCopy" }]);
    detailMock.mockResolvedValueOnce(sampleDetail).mockResolvedValueOnce(copiedDetail);
    copyMock.mockResolvedValue(copiedDetail);
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-to-user"));
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: "EditCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-confirm"));
    await waitFor(() => {
      expect(detailMock).toHaveBeenCalledWith("EditCopy");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-name")).toHaveValue("EditCopy");
    });
    expect(copyMock).toHaveBeenCalledWith("Edit", "EditCopy");
    await waitFor(() => {
      expect(listMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
  });

  it("copies a just-created menu, opens the copy, and targets the copy after create", async () => {
    const created = {
      ...sampleDetail,
      id: 88,
      name: "MyMenu",
      label: "My Menu",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
    };
    const copiedDetail = {
      ...created,
      id: 89,
      name: "MyMenuCopy",
      label: "My Menu Copy",
      guid: { stringValue: "0-107-89" },
    };
    listMock
      .mockResolvedValueOnce([])
      .mockResolvedValue([{ ...sampleMenu, id: 88, name: "MyMenu" }]);
    createMock.mockResolvedValue(created);
    copyMock.mockResolvedValue(copiedDetail);
    detailMock.mockResolvedValue(copiedDetail);
    saveMock.mockResolvedValue({ ...copiedDetail, label: "Saved Copy" });
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-new"));
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-to-user"));
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: "MyMenuCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-confirm"));
    await waitFor(() => {
      expect(detailMock).toHaveBeenCalledWith("MyMenuCopy");
    });
    expect(copyMock).toHaveBeenCalledWith("88", "MyMenuCopy");
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-name")).toHaveValue("MyMenuCopy");
    });
    await waitFor(() => {
      expect(listMock.mock.calls.length).toBeGreaterThanOrEqual(3);
    });
    // createdKey must be cleared on the switch to the copy; save targets the copy.
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "Saved Copy" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(saveMock).toHaveBeenCalled();
    });
    expect(saveMock.mock.calls[0][0]).toBe("MyMenuCopy");
  });

  it("shows fallback when rejection has no message", async () => {
    listMock.mockRejectedValue("boom");
    render(<ActionMenusPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-error").textContent).toBe(DEV_MSG.AM_ERROR);
  });
});
