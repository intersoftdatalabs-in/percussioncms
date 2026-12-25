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
  saveActionMenu,
  saveActionMenuChildren,
  listActionMenus,
} from "../../../main/ts/api/developer/actionMenusApi";
import { ActionMenuDetailPanel } from "../../../main/ts/developer/ActionMenuDetailPanel";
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
    saveActionMenuChildren: vi.fn(),
  };
});

// ObjectAclSection loads ACL via separate API; stub to isolate detail load + assert wiring.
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

const getActionMenuDetailMock = vi.mocked(getActionMenuDetail);
const createActionMenuMock = vi.mocked(createActionMenu);
const copyActionMenuMock = vi.mocked(copyActionMenu);
const saveActionMenuMock = vi.mocked(saveActionMenu);
const deleteActionMenuMock = vi.mocked(deleteActionMenu);
const saveActionMenuChildrenMock = vi.mocked(saveActionMenuChildren);
const listActionMenusMock = vi.mocked(listActionMenus);

const sampleDetail = {
  id: 1,
  name: "Edit",
  label: "Edit Item",
  description: "Edit content item",
  menuType: "MENUITEM",
  handler: "CLIENT",
  url: "/Rhythmyx/edit",
  sortRank: 10,
  guid: { stringValue: "0-11-42" },
  parameters: [{ name: "sys_contentid", value: "0" }],
  properties: [{ name: "AcceleratorKey", value: "E" }],
  designGaps: [{ code: "AM_TEST_GAP", message: "Action menu gap" }],
};

describe("ActionMenuDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getActionMenuDetailMock.mockReset();
    createActionMenuMock.mockReset();
    copyActionMenuMock.mockReset();
    saveActionMenuMock.mockReset();
    deleteActionMenuMock.mockReset();
    saveActionMenuChildrenMock.mockReset();
    listActionMenusMock.mockReset();
    listActionMenusMock.mockResolvedValue([]);
  });

  it("loads detail on success and supports back", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-title").textContent).toContain("Edit Item");
    expect(screen.getByTestId("developer-am-tabs")).toBeTruthy();
    expect(screen.getByTestId("developer-am-tab-usage").getAttribute("aria-selected")).toBe("true");
    fireEvent.click(screen.getByTestId("developer-am-tab-command"));
    const paramsTable = screen.getByTestId("developer-am-params-table");
    expect(paramsTable.tagName).toBe("TABLE");
    expect(paramsTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(paramsTable.querySelector('tbody tr[data-testid="developer-am-param-row-0"]')).toBeTruthy();
    expect(screen.getByTestId("developer-am-props-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-am-tab-usage"));
    expect((screen.getByTestId("developer-am-accel") as HTMLInputElement).value).toBe("E");
    const acl = screen.getByTestId("developer-am-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("action-menu");
    expect(acl.getAttribute("data-object-guid")).toBe("0-11-42");
    const amGaps = screen.getByTestId("developer-am-gaps");
    expect(amGaps).toBeTruthy();
    expect(amGaps.querySelector('li[data-gap-code="AM_TEST_GAP"]')?.textContent).toBe(
      "Action menu gap",
    );
    expect(getActionMenuDetailMock).toHaveBeenCalledWith("Edit");
    expect(screen.getByTestId("developer-am-detail-guid").textContent).toBe("0-11-42");
    const back = screen.getByTestId("developer-am-back");
    expect(back.getAttribute("aria-label")).toBe("Back to list");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it("uses catalogGuid fallback when detail guid has no stringValue (#3380)", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      id: undefined,
    });
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        catalogGuid="0-107-5"
        onBack={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-guid").textContent).toBe("0-107-5");
    expect(screen.getByTestId("developer-am-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-107-5",
    );
  });

  it("uses guidString when nested guid is absent (#3380)", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: "0-107-9",
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-guid").textContent).toBe("0-107-9");
    expect(screen.getByTestId("developer-am-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-107-9",
    );
  });

  it("synthesizes GUID from action id when guid is omitted (#3380)", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: undefined,
      id: 12,
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-guid").textContent).toBe("0-107-12");
    expect(screen.getByTestId("developer-am-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-107-12",
    );
  });

  it("passes empty guid so Object ACL can show no-GUID message (#3380)", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      name: "Edit",
      label: "Edit",
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-guid").textContent).toBe("—");
    expect(screen.getByTestId("developer-am-acl-stub").getAttribute("data-object-guid")).toBe("");
  });

  it("shows empty params and props sections when detail has none", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      parameters: [],
      properties: [],
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-tab-command")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-command"));
    expect(screen.getByTestId("developer-am-params-empty")).toBeTruthy();
    expect(screen.getByTestId("developer-am-props-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-am-params-table")).toBeNull();
    expect(screen.queryByTestId("developer-am-props-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getActionMenuDetailMock.mockRejectedValue(new SessionRedirectError());
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-am-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-am-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getActionMenuDetailMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toBe(
      `${DEV_MSG.AM_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getActionMenuDetailMock.mockRejectedValue(new Error("network down"));
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toBe(
      `${DEV_MSG.AM_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-am-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getActionMenuDetailMock.mockRejectedValue("boom");
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toBe(
      DEV_MSG.AM_DETAIL_ERROR,
    );
  });

  it("gates Continue on a valid name and shows save only on the details step", () => {
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-am-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-am-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-am-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-am-create-wizard-next")).toBeNull();
    expect((screen.getByTestId("developer-am-save") as HTMLButtonElement).disabled).toBe(false);
    expect(createActionMenuMock).not.toHaveBeenCalled();
  });

  it("walks the wizard: identity then details then back", () => {
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-am-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    expect(screen.getByTestId("developer-am-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-am-tabs")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-prev"));
    expect(screen.getByTestId("developer-am-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-am-name")).toBeTruthy();
  });

  it("keeps name read-only on edit", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-am-name") as HTMLInputElement).disabled).toBe(true);
  });

  it("surfaces 400 invalid name on create", async () => {
    createActionMenuMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onSaved = vi.fn();
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      DEV_MSG.AM_INVALID_NAME,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createActionMenuMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Action menu already exists: MyMenu" },
    });
    const onSaved = vi.fn();
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(createActionMenuMock).toHaveBeenCalled();
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      "Action menu already exists: MyMenu",
    );
    expect(screen.getByTestId("developer-am-detail-error").textContent).not.toContain(
      DEV_MSG.AM_SYSTEM,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 lock body on create instead of duplicate chrome", async () => {
    createActionMenuMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Action menu is locked by another designer" },
    });
    const onSaved = vi.fn();
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      "Action menu is locked by another designer",
    );
    expect(screen.getByTestId("developer-am-detail-error").textContent).not.toContain(
      DEV_MSG.AM_DUPLICATE,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin on create", async () => {
    createActionMenuMock.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      DEV_MSG.AM_FORBIDDEN,
    );
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createActionMenuMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    expect(createActionMenuMock).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "MyMenu",
      label: "My Menu",
      description: "",
      menuType: "MENUITEM",
      parameters: [],
      properties: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-editor-notice")).toBeTruthy();
    });
  });

  it("uses the persisted GUID as the write key after create", async () => {
    createActionMenuMock.mockResolvedValue({
      name: "MyMenu",
      label: "My Menu",
      description: "",
      menuType: "MENUITEM",
      guid: { stringValue: "0-107-88" },
      id: 88,
      parameters: [],
      properties: [],
    });
    saveActionMenuMock.mockResolvedValue({
      name: "MyMenu",
      label: "Updated",
      description: "",
      menuType: "MENUITEM",
      guid: { stringValue: "0-107-88" },
      id: 88,
      handler: "SERVER",
      parameters: [],
      properties: [],
    });
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-editor-notice")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-handler"), {
      target: { value: "SERVER" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(saveActionMenuMock).toHaveBeenCalled();
    });
    expect(saveActionMenuMock.mock.calls[0][0]).toBe("88");
  });

  it("rolls back create when the follow-up PUT fails", async () => {
    createActionMenuMock.mockResolvedValue({
      name: "MyMenu",
      label: "My Menu",
      description: "",
      menuType: "MENUITEM",
      guid: { stringValue: "0-107-88" },
      id: 88,
      parameters: [],
      properties: [],
    });
    saveActionMenuMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Invalid handler" },
    });
    deleteActionMenuMock.mockResolvedValue(undefined);
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-am-handler"), {
      target: { value: "SERVER" },
    });
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(deleteActionMenuMock).toHaveBeenCalledWith("88");
    });
    expect(createActionMenuMock).toHaveBeenCalled();
    expect(saveActionMenuMock).toHaveBeenCalled();
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain("Invalid handler");
  });

  it("surfaces a notice when create follow-up rollback DELETE fails", async () => {
    createActionMenuMock.mockResolvedValue({
      name: "MyMenu",
      label: "My Menu",
      description: "",
      menuType: "MENUITEM",
      guid: { stringValue: "0-107-88" },
      id: 88,
      parameters: [],
      properties: [],
    });
    saveActionMenuMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Invalid handler" },
    });
    deleteActionMenuMock.mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: { message: "delete failed" },
    });
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-am-handler"), {
      target: { value: "SERVER" },
    });
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(deleteActionMenuMock).toHaveBeenCalledWith("88");
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain("Invalid handler");
    expect(screen.getByTestId("developer-am-editor-notice").textContent).toBe(
      DEV_MSG.AM_CREATE_ROLLBACK_FAILED,
    );
  });

  it("creates a user action menu when the name is valid", async () => {
    createActionMenuMock.mockResolvedValue({
      name: "MyMenu",
      label: "My Menu",
      description: "Created via SPA",
      menuType: "MENUITEM",
      parameters: [],
      properties: [],
    });
    const onSaved = vi.fn();
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "My Menu" },
    });
    fireEvent.change(screen.getByTestId("developer-am-description"), {
      target: { value: "Created via SPA" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createActionMenuMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "MyMenu",
        label: "My Menu",
        description: "Created via SPA",
        menuType: "MENUITEM",
      }),
    );
    expect(screen.getByTestId("developer-am-editor-notice").textContent).toBe(DEV_MSG.AM_SAVED);
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    deleteActionMenuMock.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteActionMenuMock).toHaveBeenCalledWith("Edit");
  });

  it("surfaces 404 missing action menu on delete", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    deleteActionMenuMock.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Action menu not found" },
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      DEV_MSG.AM_NOT_FOUND,
    );
  });

  it("surfaces 409 and does not steal lock when deleting a system menu", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    deleteActionMenuMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "System action menus cannot be updated or deleted via this API" },
    });
    const onDeleted = vi.fn();
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(DEV_MSG.AM_SYSTEM);
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("surfaces 400 body on edit instead of invalid-name chrome", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    saveActionMenuMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "label is required" },
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-label")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "Changed label" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain("label is required");
    expect(screen.getByTestId("developer-am-detail-error").textContent).not.toContain(
      DEV_MSG.AM_INVALID_NAME,
    );
  });

  it("fails loudly when create omits the persisted name", async () => {
    createActionMenuMock.mockResolvedValue({
      name: "",
      label: "My Menu",
      description: "",
      menuType: "MENUITEM",
      parameters: [],
      properties: [],
    });
    const onSaved = vi.fn();
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-am-name"), {
      target: { value: "MyMenu" },
    });
    fireEvent.click(screen.getByTestId("developer-am-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-am-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      DEV_MSG.AM_MISSING_PERSISTED_NAME,
    );
    expect(screen.queryByTestId("developer-am-editor-notice")).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("does not show delete on create", () => {
    render(<ActionMenuDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-am-delete")).toBeNull();
  });

  it("maps GET numeric visibility context id to the alias picker", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      name: "UserMenu",
      visibilityContexts: [{ name: "2", value: "1001" }],
    });
    render(<ActionMenuDetailPanel idOrName="UserMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-visibility"));
    const visTable = screen.getByTestId("developer-am-vis-table");
    expect(visTable.tagName).toBe("TABLE");
    expect(visTable.querySelectorAll("thead th")).toHaveLength(3);
    expect(screen.getByTestId("developer-am-vis-row-0")).toBeTruthy();
    expect((screen.getByTestId("developer-am-vis-name-0") as HTMLSelectElement).value).toBe(
      "community",
    );
    expect((screen.getByTestId("developer-am-vis-value-0") as HTMLInputElement).value).toBe("1001");
  });

  it("saves usage, command, and visibility then reloads PUT fields", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      name: "UserMenu",
      parameters: [],
      properties: [],
      visibilityContexts: [],
    });
    saveActionMenuMock.mockResolvedValue({
      name: "UserMenu",
      label: "Edit Item",
      description: "Edit content item",
      menuType: "MENUITEM",
      handler: "SERVER",
      url: "/Rhythmyx/edit",
      parameters: [{ name: "sys_test", value: "1" }],
      properties: [{ name: "AcceleratorKey", value: "Z" }],
      visibilityContexts: [{ name: "community", value: "1001" }],
    });
    render(<ActionMenuDetailPanel idOrName="UserMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-handler")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-handler"), {
      target: { value: "SERVER" },
    });
    fireEvent.change(screen.getByTestId("developer-am-accel"), {
      target: { value: "Z" },
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-command"));
    fireEvent.click(screen.getByTestId("developer-am-param-add"));
    fireEvent.change(screen.getByTestId("developer-am-param-name-0"), {
      target: { value: "sys_test" },
    });
    fireEvent.change(screen.getByTestId("developer-am-param-value-0"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-visibility"));
    fireEvent.click(screen.getByTestId("developer-am-vis-add"));
    fireEvent.change(screen.getByTestId("developer-am-vis-name-0"), {
      target: { value: "community" },
    });
    fireEvent.change(screen.getByTestId("developer-am-vis-value-0"), {
      target: { value: "1001" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(saveActionMenuMock).toHaveBeenCalled();
    });
    expect(saveActionMenuMock).toHaveBeenCalledWith(
      "UserMenu",
      expect.objectContaining({
        handler: "SERVER",
        parameters: [expect.objectContaining({ name: "sys_test", value: "1" })],
        visibilityContexts: [expect.objectContaining({ name: "community", value: "1001" })],
      }),
    );
    const putBody = saveActionMenuMock.mock.calls[0][1] as {
      properties?: { name?: string; value?: string }[];
    };
    expect(putBody.properties?.some((p) => p.name === "AcceleratorKey" && p.value === "Z")).toBe(
      true,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
    fireEvent.click(screen.getByTestId("developer-am-tab-usage"));
    expect((screen.getByTestId("developer-am-handler") as HTMLSelectElement).value).toBe("SERVER");
    expect((screen.getByTestId("developer-am-accel") as HTMLInputElement).value).toBe("Z");
  });

  it("omits empty visibility on save when GET partialOverlay is true", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      name: "UserMenu",
      parameters: [],
      properties: [],
      visibilityContexts: [],
      uiContexts: [],
      partialOverlay: true,
    });
    saveActionMenuMock.mockResolvedValue({
      ...sampleDetail,
      name: "UserMenu",
      partialOverlay: true,
    });
    render(<ActionMenuDetailPanel idOrName="UserMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "Updated label" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(saveActionMenuMock).toHaveBeenCalled();
    });
    const putBody = saveActionMenuMock.mock.calls[0][1] as {
      visibilityContexts?: unknown;
      uiContexts?: unknown;
      parameters?: unknown;
    };
    expect(putBody.visibilityContexts).toBeUndefined();
    expect(putBody.uiContexts).toBeUndefined();
    expect(putBody.parameters).toBeUndefined();
  });

  it("surfaces 400 on usage/command save", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    saveActionMenuMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Invalid handler: NOPE" },
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-handler")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-accel"), {
      target: { value: "Q" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain("Invalid handler");
    expect(screen.getByTestId("developer-am-detail-error").textContent).not.toContain(
      DEV_MSG.AM_INVALID_NAME,
    );
  });

  it("surfaces 403 on usage save for non-Admin", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    saveActionMenuMock.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-handler")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-handler"), {
      target: { value: "SERVER" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      DEV_MSG.AM_FORBIDDEN,
    );
  });

  it("surfaces 409 on visibility save for a system menu", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    saveActionMenuMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "System action menus cannot be updated or deleted via this API" },
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-tab-visibility")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-am-tab-visibility"));
    fireEvent.click(screen.getByTestId("developer-am-vis-add"));
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      "System action menus cannot be updated or deleted via this API",
    );
    expect(screen.getByTestId("developer-am-detail-error").textContent).not.toContain(
      DEV_MSG.AM_INVALID_NAME,
    );
  });

  it("enables children composer on a user cascading MENU without sys_restUserMenu", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      name: "ParentMenu",
      menuType: "MENU",
      url: "",
      properties: [],
      children: [],
    });
    listActionMenusMock.mockResolvedValue([
      { name: "ParentMenu", menuType: "MENU" },
      { name: "ChildA" },
    ]);
    render(<ActionMenuDetailPanel idOrName="ParentMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-children-editor")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-am-children-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
  });

  it("keeps children save disabled on a system MENUITEM parent", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      menuType: "MENU",
      url: "",
      properties: [],
      children: [{ name: "Open" }],
    });
    render(<ActionMenuDetailPanel idOrName="Edit" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-children")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-am-children-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect(screen.getByTestId("developer-am-children-readonly")).toBeTruthy();
    expect(screen.queryByTestId("developer-am-children-editor")).toBeNull();
    expect(screen.getByTestId("developer-am-child-row-0").getAttribute("data-am-child-name")).toBe(
      "Open",
    );
    const childrenTable = screen.getByTestId("developer-am-children-table");
    expect(childrenTable.tagName).toBe("TABLE");
    // Read-only child table keeps the two data columns (no actions header).
    expect(childrenTable.querySelectorAll("thead th")).toHaveLength(2);
    expect(childrenTable.querySelectorAll("tbody tr")).toHaveLength(1);
  });

  it("adds, reorders, removes, and saves children on a user cascading MENU", async () => {
    const userMenu = {
      name: "ParentMenu",
      label: "Parent",
      menuType: "MENU",
      url: "",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
      children: [] as { name: string }[],
    };
    getActionMenuDetailMock.mockResolvedValue(userMenu);
    listActionMenusMock.mockResolvedValue([
      userMenu,
      { name: "ChildA", label: "A" },
      { name: "ChildB", label: "B" },
    ]);
    saveActionMenuChildrenMock.mockResolvedValue({
      ...userMenu,
      children: [{ name: "ChildB" }, { name: "ChildA" }],
    });
    const onSaved = vi.fn();
    render(
      <ActionMenuDetailPanel idOrName="ParentMenu" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-children-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-child-source"), {
      target: { value: "ChildA" },
    });
    fireEvent.click(screen.getByTestId("developer-am-child-add"));
    fireEvent.change(screen.getByTestId("developer-am-child-source"), {
      target: { value: "ChildB" },
    });
    fireEvent.click(screen.getByTestId("developer-am-child-add"));
    expect(screen.getByTestId("developer-am-child-row-0").getAttribute("data-am-child-name")).toBe(
      "ChildA",
    );
    fireEvent.click(screen.getByTestId("developer-am-child-down-0"));
    expect(screen.getByTestId("developer-am-child-row-0").getAttribute("data-am-child-name")).toBe(
      "ChildB",
    );
    fireEvent.click(screen.getByTestId("developer-am-children-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveActionMenuChildrenMock).toHaveBeenCalledWith("ParentMenu", [
      { name: "ChildB" },
      { name: "ChildA" },
    ]);
    expect(screen.getByTestId("developer-am-editor-notice").textContent).toBe(
      DEV_MSG.AM_CHILDREN_SAVED,
    );
  });

  it("surfaces 409 system parent on children save", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      name: "ParentMenu",
      menuType: "MENU",
      url: "",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
      children: [],
    });
    listActionMenusMock.mockResolvedValue([
      { name: "ParentMenu", menuType: "MENU" },
      { name: "ChildA" },
    ]);
    saveActionMenuChildrenMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "System action menus cannot be updated or deleted via this API" },
    });
    render(<ActionMenuDetailPanel idOrName="ParentMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-children-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-child-source"), {
      target: { value: "ChildA" },
    });
    fireEvent.click(screen.getByTestId("developer-am-child-add"));
    fireEvent.click(screen.getByTestId("developer-am-children-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(DEV_MSG.AM_SYSTEM);
  });

  it("surfaces 400 illegal children graph from the server", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      name: "ParentMenu",
      menuType: "MENU",
      url: "",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
      children: [],
    });
    listActionMenusMock.mockResolvedValue([
      { name: "ParentMenu", menuType: "MENU" },
      { name: "ChildA" },
    ]);
    saveActionMenuChildrenMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Child association would create a cycle" },
    });
    render(<ActionMenuDetailPanel idOrName="ParentMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-children-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-child-source"), {
      target: { value: "ChildA" },
    });
    fireEvent.click(screen.getByTestId("developer-am-child-add"));
    fireEvent.click(screen.getByTestId("developer-am-children-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
      "Child association would create a cycle",
    );
  });
  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    listActionMenusMock.mockResolvedValue([sampleDetail]);
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    render(<ActionMenuDetailPanel idOrName="MyMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-label")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    expect(screen.getByTestId("developer-am-label")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-am-lock-icon"));
    expect(screen.getByTestId("developer-am-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "Temporary Label" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-cancel"));
    expect(screen.getByTestId("developer-am-label")).toHaveValue("Edit Item");
    expect(screen.getByTestId("developer-am-label")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    listActionMenusMock.mockResolvedValue([sampleDetail]);
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    saveActionMenuMock
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleDetail, label: "After Retry" });

    render(<ActionMenuDetailPanel idOrName="MyMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "After Retry" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-am-lock-retry"));
    expect(screen.getByTestId("developer-am-label")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(saveActionMenuMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-am-label")).toBeDisabled();
  });

  it("applies persisted properties when properties save succeeds and children save fails", async () => {
    const parentMenu = {
      name: "ParentMenu",
      label: "Old Label",
      menuType: "MENU",
      url: "",
      properties: [],
      children: [],
    };
    listActionMenusMock.mockResolvedValue([parentMenu, { name: "ChildA", label: "Child A" }]);
    getActionMenuDetailMock.mockResolvedValue(parentMenu);
    saveActionMenuMock.mockResolvedValueOnce({ ...parentMenu, label: "New Label" });
    saveActionMenuChildrenMock.mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: { message: "Children write failed" },
    });
    const onSaved = vi.fn();

    render(
      <ActionMenuDetailPanel idOrName="ParentMenu" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "New Label" },
    });
    fireEvent.change(screen.getByTestId("developer-am-child-source"), {
      target: { value: "ChildA" },
    });
    fireEvent.click(screen.getByTestId("developer-am-child-add"));
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-am-detail-error").textContent).toContain(
        "Children write failed",
      );
    });
    expect(screen.getByText(DEV_MSG.AM_PARTIAL_PROPS_SAVED)).toBeTruthy();
    expect(onSaved).toHaveBeenCalledWith(expect.objectContaining({ label: "New Label" }));

    fireEvent.click(screen.getByTestId("developer-am-lock-cancel"));
    expect(screen.getByTestId("developer-am-label")).toHaveValue("New Label");
  });

  it("resets lock, edit, and conflict state when idOrName changes (#8056)", async () => {
    const otherMenu = {
      ...sampleDetail,
      name: "OtherMenu",
      label: "Other Item",
    };
    listActionMenusMock.mockResolvedValue([sampleDetail, otherMenu]);
    getActionMenuDetailMock
      .mockResolvedValueOnce(sampleDetail)
      .mockResolvedValueOnce(otherMenu);
    saveActionMenuMock.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { locker: "bob" },
    });

    const { rerender } = render(
      <ActionMenuDetailPanel idOrName="MyMenu" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-am-label"), {
      target: { value: "Dirty Label" },
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-retry")).toBeTruthy();
    });

    rerender(<ActionMenuDetailPanel idOrName="OtherMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-label")).toHaveValue("Other Item");
    });
    expect(screen.getByTestId("developer-am-label")).toBeDisabled();
    expect(screen.queryByTestId("developer-am-lock-retry")).toBeNull();
    expect(screen.getByTestId("developer-am-lock-edit")).not.toBeDisabled();
  });

  it("copy to user cancel leaves the source detail and catalog unchanged", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    const onCopied = vi.fn();
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-to-user"));
    expect(screen.getByTestId("developer-am-copy-dialog")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: "EditCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-cancel"));
    expect(screen.queryByTestId("developer-am-copy-dialog")).toBeNull();
    expect(copyActionMenuMock).not.toHaveBeenCalled();
    expect(onCopied).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-am-detail-title").textContent).toContain("Edit Item");
  });

  it("copy to user posts target name and opens the new editable copy", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    const copiedDetail = {
      ...sampleDetail,
      id: 77,
      name: "EditCopy",
      label: "Edit Item Copy",
      guid: { stringValue: "0-107-77" },
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
    };
    copyActionMenuMock.mockResolvedValue(copiedDetail);
    const onCopied = vi.fn();
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-to-user"));
    const confirm = screen.getByTestId("developer-am-copy-confirm") as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: "has space" },
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: " EditCopy " },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalledWith(copiedDetail);
    });
    expect(copyActionMenuMock).toHaveBeenCalledWith("Edit", "EditCopy");
    expect(screen.queryByTestId("developer-am-copy-dialog")).toBeNull();
  });

  it("copy to user error keeps the dialog open and does not call onCopied", async () => {
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    copyActionMenuMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Action menu already exists: EditCopy" },
    });
    const onCopied = vi.fn();
    render(
      <ActionMenuDetailPanel
        idOrName="Edit"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-to-user"));
    fireEvent.change(screen.getByTestId("developer-am-copy-name"), {
      target: { value: "EditCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-am-copy-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-copy-error").textContent).toContain(
      "Action menu already exists: EditCopy",
    );
    expect(screen.getByTestId("developer-am-copy-dialog")).toBeTruthy();
    expect(onCopied).not.toHaveBeenCalled();
  });

  it("copy to user is offered on a user menu too", async () => {
    getActionMenuDetailMock.mockResolvedValue({
      ...sampleDetail,
      name: "UserMenu",
      properties: [{ name: "sys_restUserMenu", value: "yes" }],
    });
    render(<ActionMenuDetailPanel idOrName="UserMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-copy-to-user")).toBeTruthy();
    });
  });

  it("restores empty collections unconditionally on Cancel when partialOverlay is true (#8045)", async () => {
    const partialMenu = {
      ...sampleDetail,
      name: "PartialMenu",
      partialOverlay: true,
      parameters: [],
      visibilityContexts: [],
      uiContexts: [],
    };
    listActionMenusMock.mockResolvedValue([partialMenu]);
    getActionMenuDetailMock.mockResolvedValue(partialMenu);

    render(<ActionMenuDetailPanel idOrName="PartialMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-am-tab-command"));
    fireEvent.click(screen.getByTestId("developer-am-param-add"));
    expect(screen.getByTestId("developer-am-param-name-0")).toBeTruthy();

    fireEvent.click(screen.getByTestId("developer-am-lock-cancel"));
    expect(screen.queryByTestId("developer-am-param-name-0")).toBeNull();
    expect(screen.getByTestId("developer-am-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL,
    );
  });

  it("pins client-only localEditMode: /services/actions has no lock endpoint (#9072)", async () => {
    listActionMenusMock.mockResolvedValue([sampleDetail]);
    getActionMenuDetailMock.mockResolvedValue(sampleDetail);
    render(<ActionMenuDetailPanel idOrName="MyMenu" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-am-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-am-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-am-lock-edit"));
    expect(screen.getByTestId("developer-am-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-am-lock-icon"));
    expect(screen.getByTestId("developer-am-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
