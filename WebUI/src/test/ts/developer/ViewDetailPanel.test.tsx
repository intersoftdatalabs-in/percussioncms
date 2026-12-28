/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as viewsApi from "../../../main/ts/api/developer/viewsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { ViewDetailPanel } from "../../../main/ts/developer/ViewDetailPanel";

vi.mock("../../../main/ts/api/developer/viewsApi", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../../main/ts/api/developer/viewsApi")>();
  return {
    ...actual,
    listViews: vi.fn(),
    getViewDetail: vi.fn(),
    createView: vi.fn(),
    saveView: vi.fn(),
    deleteView: vi.fn(),
    executeView: vi.fn(),
    renameView: vi.fn(),
    copyView: vi.fn(),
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

const getViewDetail = viewsApi.getViewDetail as ReturnType<typeof vi.fn>;
const createView = viewsApi.createView as ReturnType<typeof vi.fn>;
const saveView = viewsApi.saveView as ReturnType<typeof vi.fn>;
const deleteView = viewsApi.deleteView as ReturnType<typeof vi.fn>;
const executeView = viewsApi.executeView as ReturnType<typeof vi.fn>;
const renameView = viewsApi.renameView as ReturnType<typeof vi.fn>;
const copyView = viewsApi.copyView as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "My View",
  label: "My View",
  description: "Custom view",
  type: "View",
  displayFormatId: "Default",
  maximumResultSize: 50,
  caseSensitive: true,
  guid: { stringValue: "0-27-3" },
  fields: [{ fieldName: "sys_contentid", operator: "=", fieldValue: "1", fieldType: "number" }],
  designGaps: [{ code: "VW_PACKAGED_IMMUTABLE", message: "gap-a" }],
};

describe("ViewDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getViewDetail.mockReset();
    createView.mockReset();
    saveView.mockReset();
    deleteView.mockReset();
    executeView.mockReset();
    renameView.mockReset();
    copyView.mockReset();
  });

  it("loads detail on success and supports back", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ViewDetailPanel idOrName="My View" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-title").textContent).toContain("My View");
    const vwFieldsTable = screen.getByTestId("developer-vw-fields-table");
    expect(vwFieldsTable.tagName).toBe("TABLE");
    expect(vwFieldsTable.querySelectorAll("thead th")).toHaveLength(5);
    expect(
      screen.getByTestId("developer-vw-field-row-0").getAttribute("data-vw-field-name"),
    ).toBe("sys_contentid");
    const vwGaps = screen.getByTestId("developer-vw-gaps");
    expect(vwGaps.textContent).toContain("gap-a");
    expect(vwGaps.querySelector('li[data-gap-code="VW_PACKAGED_IMMUTABLE"]')).toBeTruthy();
    expect(getViewDetail).toHaveBeenCalledWith("My View");
    const acl = screen.getByTestId("developer-vw-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("view");
    expect(acl.getAttribute("data-object-guid")).toBe("0-27-3");
    expect(screen.getByTestId("developer-vw-detail-guid").textContent).toBe("0-27-3");
    fireEvent.click(screen.getByTestId("developer-vw-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("falls back to VIEW_DESIGN_GAPS when detail omits gaps (#8905)", async () => {
    getViewDetail.mockResolvedValue({ ...sampleDetail, designGaps: [] });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-gaps")).toBeTruthy();
    });
    const vwGaps = screen.getByTestId("developer-vw-gaps");
    expect(vwGaps.textContent).toContain("Inbox-family");
    expect(vwGaps.querySelector('li[data-gap-code="VW_PACKAGED_IMMUTABLE"]')).toBeTruthy();
    expect(
      vwGaps.querySelector('li[data-gap-code="VW_SEARCHES_SEPARATE_CATALOG"]'),
    ).toBeTruthy();
  });

  it("uses catalogGuid fallback when detail guid has no stringValue (#3380)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      id: undefined,
    });
    render(
      <ViewDetailPanel idOrName="My View" catalogGuid="0-18-5" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-guid").textContent).toBe("0-18-5");
    expect(screen.getByTestId("developer-vw-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-18-5",
    );
  });

  it("uses guidString when nested guid is absent (#3380)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: "0-18-9",
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-guid").textContent).toBe("0-18-9");
    expect(screen.getByTestId("developer-vw-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-18-9",
    );
  });

  it("synthesizes GUID from view id when guid is omitted (#3380)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: undefined,
      id: 12,
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-guid").textContent).toBe("0-18-12");
    expect(screen.getByTestId("developer-vw-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-18-12",
    );
  });

  it("passes empty guid so Object ACL can show no-GUID message (#3380)", async () => {
    getViewDetail.mockResolvedValue({
      name: "My View",
      label: "My View",
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-guid").textContent).toBe("—");
    expect(screen.getByTestId("developer-vw-acl-stub").getAttribute("data-object-guid")).toBe("");
  });

  it("shows empty fields section when detail has none", async () => {
    getViewDetail.mockResolvedValue({ ...sampleDetail, fields: [] });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-fields-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-vw-fields-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getViewDetail.mockRejectedValue(new SessionRedirectError());
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-vw-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-vw-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getViewDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toBe(
      `${DEV_MSG.VW_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getViewDetail.mockRejectedValue(new Error("network down"));
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toBe(
      `${DEV_MSG.VW_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-vw-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getViewDetail.mockRejectedValue("boom");
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toBe(
      DEV_MSG.VW_DETAIL_ERROR,
    );
  });

  it("gates Continue on a valid name and shows save only on the details step", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-vw-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-vw-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-vw-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-vw-create-wizard-next")).toBeNull();
    expect((screen.getByTestId("developer-vw-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("walks the wizard: identity then details then back", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-vw-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    expect(screen.getByTestId("developer-vw-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-vw-description")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-prev"));
    expect(screen.getByTestId("developer-vw-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-vw-name")).toBeTruthy();
  });

  it("creates a user CustomView with URL and hides field criteria", async () => {
    // REST wire type is PSSearch.TYPE_VIEW ("View") with customView=true + url.
    createView.mockResolvedValue({
      name: "MyCustom",
      label: "My Custom",
      type: "View",
      customView: true,
      url: "../sys_cxViews/myapp.xml",
      guid: { stringValue: "0-18-77" },
      fields: [],
    });
    const onSaved = vi.fn();
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyCustom" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-vw-type"), {
      target: { value: "CustomView" },
    });
    expect(screen.getByTestId("developer-vw-url")).toBeTruthy();
    expect((screen.getByTestId("developer-vw-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-url"), {
      target: { value: "../sys_cxViews/myapp.xml" },
    });
    expect((screen.getByTestId("developer-vw-save") as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(createView).toHaveBeenCalled();
    });
    expect(createView.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        name: "MyCustom",
        type: "CustomView",
        customView: true,
        url: "../sys_cxViews/myapp.xml",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-editor-notice").textContent).toBe(DEV_MSG.VW_SAVED);
    });
    expect((screen.getByTestId("developer-vw-type") as HTMLSelectElement).value).toBe("CustomView");
    expect((screen.getByTestId("developer-vw-url") as HTMLInputElement).value).toBe(
      "../sys_cxViews/myapp.xml",
    );
    expect(screen.getByTestId("developer-vw-fields-custom-url")).toBeTruthy();
    expect(screen.queryByTestId("developer-vw-field-editor")).toBeNull();
    expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    expect(onSaved).toHaveBeenCalled();
  });

  it("surfaces missing custom URL as invalid URL (client and 400)", async () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyCustom" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-vw-type"), {
      target: { value: "CustomView" },
    });
    expect((screen.getByTestId("developer-vw-save") as HTMLButtonElement).disabled).toBe(true);

    createView.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Custom url is required" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-url"), {
      target: { value: "../sys_cxViews/myapp.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_INVALID_URL,
    );
  });

  it("updates URL on an existing user CustomView", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      label: "My Custom",
      type: "CustomView",
      customView: true,
      url: "../sys_cxViews/old.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    saveView.mockResolvedValue({
      name: "MyCustom",
      label: "My Custom",
      type: "CustomView",
      customView: true,
      url: "../sys_cxViews/new.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-url")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect(screen.getByTestId("developer-vw-fields-custom-url")).toBeTruthy();
    expect(screen.queryByTestId("developer-vw-field-editor")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-vw-url"), {
      target: { value: "../sys_cxViews/new.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    expect(saveView.mock.calls[0][1]).toEqual(
      expect.objectContaining({
        type: "CustomView",
        customView: true,
        url: "../sys_cxViews/new.xml",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
  });

  it("executes a user custom URL view and shows result rows", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      label: "My Custom",
      type: "CustomView",
      customView: true,
      url: "../myApp/page.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    executeView.mockResolvedValue({
      viewName: "MyCustom",
      startIndex: 1,
      totalCount: 1,
      children: [{ id: "g1", title: "Assignment", type: "Page", folderPath: "//Sites/Demo" }],
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-execute"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("0-18-88", { startIndex: 1, maxResults: 25 });
    });
    await waitFor(() => {
      const results = screen.getByTestId("developer-vw-execute-results");
      expect(results.tagName).toBe("TABLE");
      expect(results.querySelectorAll("thead th")).toHaveLength(3);
    });
    expect(screen.getByTestId("developer-vw-execute-row-0").textContent).toContain("Assignment");
    expect(screen.getByTestId("developer-vw-execute-row-0").textContent).toContain("//Sites/Demo");
  });

  it("surfaces execute 400 as invalid URL", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      customView: true,
      url: "../myApp/page.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    executeView.mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Invalid custom view URL" },
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-execute"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
        DEV_MSG.VW_EXECUTE_INVALID_URL,
      );
    });
  });

  it("surfaces execute 404 as not found", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      customView: true,
      url: "../myApp/page.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    executeView.mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: { message: "View not found" },
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-execute"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
        DEV_MSG.VW_EXECUTE_NOT_FOUND,
      );
    });
  });

  it("surfaces execute 503 as unavailable", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      customView: true,
      url: "../myApp/page.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    executeView.mockRejectedValueOnce({
      status: 503,
      statusText: "Service Unavailable",
      body: { message: "View execute backend unavailable" },
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-execute"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
        DEV_MSG.VW_EXECUTE_UNAVAILABLE,
      );
    });
  });

  it("surfaces execute 403 as forbidden", async () => {
    getViewDetail.mockResolvedValue({
      name: "MyCustom",
      customView: true,
      url: "../myApp/page.xml",
      guid: { stringValue: "0-18-88" },
      fields: [],
    });
    executeView.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ViewDetailPanel idOrName="MyCustom" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-execute")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-execute"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
        DEV_MSG.VW_EXECUTE_FORBIDDEN,
      );
    });
  });

  it("does not show Execute on a standard view", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-vw-execute")).toBeNull();
  });

  it("keeps name read-only on edit", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-vw-name") as HTMLInputElement).disabled).toBe(true);
  });

  it("surfaces 400 invalid name on create", async () => {
    createView.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onSaved = vi.fn();
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      "name cannot contain whitespace",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createView.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "View already exists: MyView" },
    });
    const onSaved = vi.fn();
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(createView).toHaveBeenCalled();
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_DUPLICATE,
    );
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      "already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin on create", async () => {
    createView.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      "Admin role required",
    );
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createView.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    expect(createView).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "MyView",
      label: "My View",
      description: "",
      type: "View",
      fields: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-editor-notice")).toBeTruthy();
    });
  });

  it("creates a standard view when the name is valid", async () => {
    createView.mockResolvedValue({
      name: "MyView",
      label: "My View",
      description: "Created via SPA",
      type: "View",
      displayFormatId: "1",
      fields: [],
    });
    const onSaved = vi.fn();
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-label"), {
      target: { value: "My View" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-vw-description"), {
      target: { value: "Created via SPA" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-display-format"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createView).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "MyView",
        label: "My View",
        description: "Created via SPA",
        type: "View",
        displayFormatId: "1",
      }),
    );
    expect(screen.getByTestId("developer-vw-editor-notice").textContent).toBe(DEV_MSG.VW_SAVED);
  });

  it("lock-gates FTS & folder-scope controls and persists them on save (#8346)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-fts")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-vw-engine") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-vw-folder-path") as HTMLInputElement).disabled).toBe(
      true,
    );

    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect((screen.getByTestId("developer-vw-engine") as HTMLSelectElement).disabled).toBe(false);

    fireEvent.change(screen.getByTestId("developer-vw-engine"), {
      target: { value: "external" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-mode"), { target: { value: "simple" } });
    fireEvent.change(screen.getByTestId("developer-vw-fulltext"), {
      target: { value: "foo bar" },
    });
    // Click before setting the folder path: with a folder path set the box
    // renders checked (runtime defaults recurse=true), so a later click would
    // toggle it off instead of persisting an explicit true.
    fireEvent.click(screen.getByTestId("developer-vw-include-subfolders"));
    fireEvent.change(screen.getByTestId("developer-vw-folder-path"), {
      target: { value: "//Sites/Default" },
    });

    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    expect(saveView).toHaveBeenCalledWith(
      expect.any(String),
      expect.objectContaining({
        searchEngineType: "external",
        searchMode: "simple",
        fullTextQuery: "foo bar",
        folderPath: "//Sites/Default",
        includeSubFolders: true,
      }),
    );
  });

  it("loads, lock-gates, and saves the parent category (UI-07 / §8.6)", async () => {
    getViewDetail.mockResolvedValue({ ...sampleDetail, parentCategory: 2 });
    saveView.mockResolvedValue({ ...sampleDetail, parentCategory: 3 });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-parent-category")).toBeTruthy();
    });
    const select = screen.getByTestId("developer-vw-parent-category") as HTMLSelectElement;
    expect(select.value).toBe("2");
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["1", "2", "3", "4"]);
    expect(select.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect(select.disabled).toBe(false);
    fireEvent.change(select, { target: { value: "3" } });
    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    expect(saveView).toHaveBeenCalledWith(
      "0-27-3",
      expect.objectContaining({ name: "My View", parentCategory: 3 }),
    );
    await waitFor(() => {
      expect((screen.getByTestId("developer-vw-parent-category") as HTMLSelectElement).value).toBe(
        "3",
      );
    });
  });

  it("defaults the create-wizard parent category to My Content and sends the chosen value", async () => {
    createView.mockResolvedValue({
      name: "MyView",
      label: "My View",
      type: "View",
      parentCategory: 3,
      fields: [],
    });
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    const select = screen.getByTestId("developer-vw-parent-category") as HTMLSelectElement;
    expect(select.value).toBe("1");
    expect(select.disabled).toBe(false);
    fireEvent.change(select, { target: { value: "3" } });
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(createView).toHaveBeenCalled();
    });
    expect(createView).toHaveBeenCalledWith(
      expect.objectContaining({ name: "MyView", parentCategory: 3 }),
    );
  });

  it("saves label changes on an existing view", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockResolvedValue({
      ...sampleDetail,
      label: "Updated label",
    });
    const onSaved = vi.fn();
    render(
      <ViewDetailPanel idOrName="My View" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-label")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-label"), {
      target: { value: "Updated label" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveView).toHaveBeenCalledWith(
      "0-27-3",
      expect.objectContaining({
        name: "My View",
        label: "Updated label",
        description: "Custom view",
        type: "View",
        displayFormatId: "Default",
      }),
    );
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    deleteView.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <ViewDetailPanel idOrName="My View" onBack={() => undefined} onDeleted={onDeleted} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteView).toHaveBeenCalledWith("0-27-3");
  });

  it("surfaces 404 missing view on delete", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    deleteView.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "View not found" },
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_NOT_FOUND,
    );
  });

  it("does not show delete on create", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-vw-delete")).toBeNull();
  });

  it("does not mutate Inbox-family packaged views", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      name: "Inbox",
      type: "CustomView",
      customView: true,
      url: "../sys_cxViews/inbox.xml",
    });
    render(<ViewDetailPanel idOrName="Inbox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-protected-hint")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-vw-delete")).toBeNull();
    expect((screen.getByTestId("developer-vw-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-vw-url") as HTMLInputElement).disabled).toBe(true);
    expect(deleteView).not.toHaveBeenCalled();
  });

  it("does not create a view that targets a packaged sys_cxViews URL", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyHijack" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-vw-type"), {
      target: { value: "CustomView" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-url"), {
      target: { value: "../sys_cxViews/inbox.xml" },
    });
    expect(screen.getByTestId("developer-vw-protected-hint")).toBeTruthy();
    expect((screen.getByTestId("developer-vw-save") as HTMLButtonElement).disabled).toBe(true);
    expect(createView).not.toHaveBeenCalled();
  });

  it("after create, retries field PUT by name when GUID is 404", async () => {
    createView.mockResolvedValue({
      name: "MyView",
      label: "My View",
      type: "View",
      guid: { stringValue: "0-18-42" },
      fields: [],
    });
    saveView
      .mockRejectedValueOnce({
        status: 404,
        statusText: "Not Found",
        body: { message: "View not found" },
      })
      .mockResolvedValueOnce({
        name: "MyView",
        label: "My View",
        type: "View",
        guid: { stringValue: "0-18-42" },
        fields: [{ fieldName: "sys_title", operator: "equal", fieldValue: "1" }],
      });
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-vw-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-source"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-field-add-value"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-field-add"));
    fireEvent.click(screen.getByTestId("developer-vw-fields-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalledTimes(2);
    });
    expect(saveView.mock.calls[0][0]).toBe("0-18-42");
    expect(saveView.mock.calls[1][0]).toBe("MyView");
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-editor-notice").textContent).toBe(
        DEV_MSG.VW_FIELDS_SAVED,
      );
    });
  });

  it("saves PUT body fields on a writable view", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockResolvedValue({
      ...sampleDetail,
      fields: [
        sampleDetail.fields[0],
        { fieldName: "sys_title", operator: "like", fieldValue: "News%", fieldType: "Text" },
      ],
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-source"), {
      target: { value: "sys_title" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-field-add-op"), {
      target: { value: "like" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-field-add-value"), {
      target: { value: "News%" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-field-add"));
    fireEvent.click(screen.getByTestId("developer-vw-fields-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    const [, body] = saveView.mock.calls[0];
    expect(body.fields.map((f: { fieldName?: string }) => f.fieldName)).toEqual([
      "sys_contentid",
      "sys_title",
    ]);
    expect(body.fields[1]).toEqual(
      expect.objectContaining({
        fieldName: "sys_title",
        operator: "like",
        fieldValue: "News%",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-editor-notice").textContent).toBe(
        DEV_MSG.VW_FIELDS_SAVED,
      );
    });
  });

  it("does not retry field PUT 404 by name on an existing view", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "View not found" },
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-source"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-field-add"));
    fireEvent.click(screen.getByTestId("developer-vw-fields-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(saveView).toHaveBeenCalledTimes(1);
    expect(saveView.mock.calls[0][0]).toBe("0-27-3");
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_NOT_FOUND,
    );
  });

  it("surfaces 400 invalid field from PUT", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "unknown field: not_a_cx_field",
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-source"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-field-add"));
    fireEvent.click(screen.getByTestId("developer-vw-fields-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_FIELDS_INVALID,
    );
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain("unknown field");
  });

  it("surfaces 403 non-Admin from field PUT", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-source"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-field-add"));
    fireEvent.click(screen.getByTestId("developer-vw-fields-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-detail-error").textContent).toContain(
      DEV_MSG.VW_FIELDS_FORBIDDEN,
    );
  });

  it("does not mutate Inbox-family or system views from the field editor", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      name: "Inbox",
      customView: true,
      url: "../sys_cxViews/inbox.xml",
    });
    render(<ViewDetailPanel idOrName="Inbox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-fields-readonly")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-vw-field-editor")).toBeNull();
    expect(screen.queryByTestId("developer-vw-fields-save")).toBeNull();
    expect(saveView).not.toHaveBeenCalled();
  });
  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="MyView" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-label")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect(screen.getByTestId("developer-vw-label")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-vw-lock-icon"));
    expect(screen.getByTestId("developer-vw-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-vw-label"), {
      target: { value: "Temporary Label" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-cancel"));
    expect(screen.getByTestId("developer-vw-label")).toHaveValue("My View");
    expect(screen.getByTestId("developer-vw-label")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    saveView
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleDetail, label: "After Retry" });

    render(<ViewDetailPanel idOrName="MyView" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-label"), {
      target: { value: "After Retry" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-vw-lock-retry"));
    expect(screen.getByTestId("developer-vw-label")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-vw-label")).toBeDisabled();
  });

  it("renames after confirm and reports the renamed detail (#8125)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    renameView.mockResolvedValue({ ...sampleDetail, name: "RenamedView" });
    const onRenamed = vi.fn();
    const { rerender } = render(
      <ViewDetailPanel idOrName="My View" onBack={() => undefined} onRenamed={onRenamed} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-name")).toBeTruthy();
    });
    const input = screen.getByTestId("developer-vw-rename-name") as HTMLInputElement;
    expect(input.value).toBe("My View");
    expect(screen.getByTestId("developer-vw-rename-save")).toBeDisabled();
    fireEvent.change(input, { target: { value: "RenamedView" } });
    fireEvent.click(screen.getByTestId("developer-vw-rename-save"));
    await waitFor(() => {
      expect(renameView).toHaveBeenCalledWith("My View", { name: "RenamedView" });
    });
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith(
        "My View",
        expect.objectContaining({ name: "RenamedView" }),
      );
    });
    // Label is unchanged by rename, so the title keeps it; the detail name updates.
    expect(screen.getByTestId("developer-vw-detail-title").textContent).toContain(
      "My View",
    );
    expect(
      (screen.getByTestId("developer-vw-name") as HTMLInputElement).value,
    ).toBe("RenamedView");

    // Parent reselect under the renamed key (real onRenamed wiring) must not
    // refetch or wipe the success notice (#8125).
    rerender(
      <ViewDetailPanel
        idOrName="RenamedView"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    expect(screen.getByTestId("developer-vw-rename-notice")).toBeTruthy();
    expect(renameView).toHaveBeenCalledTimes(1);
    expect(getViewDetail).toHaveBeenCalledTimes(1);
  });

  it("withholds rename chrome for packaged views (#8125)", async () => {
    getViewDetail.mockResolvedValue({ ...sampleDetail, name: "Inbox" });
    render(<ViewDetailPanel idOrName="Inbox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-unavailable")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-vw-rename-name")).toBeNull();
    expect(renameView).not.toHaveBeenCalled();
  });

  it("copies a standard view after confirm and reports the copy (#8548)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    copyView.mockResolvedValue({
      ...sampleDetail,
      name: "MyViewCopy",
      label: "Copied View",
    });
    const onCopied = vi.fn();
    render(
      <ViewDetailPanel
        idOrName="My View"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-action"));
    expect(screen.getByTestId("developer-vw-copy-dialog")).toBeTruthy();
    const confirm = screen.getByTestId(
      "developer-vw-copy-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "My View" },
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "MyViewCopy" },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(copyView).toHaveBeenCalledWith("My View", "MyViewCopy");
    });
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalledWith(
        expect.objectContaining({ name: "MyViewCopy" }),
      );
    });
    expect(screen.queryByTestId("developer-vw-copy-dialog")).toBeNull();
  });

  it("allows copying a packaged standard view and keeps protected copy errors in the dialog (#8548)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      name: "View_All",
      label: "All",
    });
    copyView.mockResolvedValueOnce({
      ...sampleDetail,
      name: "View_All_Copy",
      label: "All Copy",
    });
    const onCopied = vi.fn();
    const { unmount } = render(
      <ViewDetailPanel
        idOrName="View_All"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-action"));
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "View_All_Copy" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-confirm"));
    await waitFor(() => {
      expect(copyView).toHaveBeenCalledWith("View_All", "View_All_Copy");
    });
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalled();
    });
    unmount();

    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      name: "Inbox",
      label: "Inbox",
      customView: true,
      url: "../sys_cxViews/inbox.xml",
    });
    copyView.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Packaged/system views cannot be copied" },
    });
    render(<ViewDetailPanel idOrName="Inbox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-rename-unavailable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-action"));
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "MyInboxCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-copy-error").textContent).toContain(
      "Packaged/system views cannot be copied",
    );
    expect(screen.getByTestId("developer-vw-copy-dialog")).toBeTruthy();
  });

  it("cancels view copy without a network call (#8548)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-action"));
    fireEvent.change(screen.getByTestId("developer-vw-copy-name"), {
      target: { value: "NeverCopied" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-copy-cancel"));
    expect(screen.queryByTestId("developer-vw-copy-dialog")).toBeNull();
    expect(copyView).not.toHaveBeenCalled();
  });

  it("pins client-only localEditMode: /services/views has no lock endpoint (#9072)", async () => {
    getViewDetail.mockResolvedValue(sampleDetail);
    render(<ViewDetailPanel idOrName="MyView" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-vw-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect(screen.getByTestId("developer-vw-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-vw-lock-icon"));
    expect(screen.getByTestId("developer-vw-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });

  it("lock-gates and persists maximumResultSize, caseSensitive, userCustomizable, and useExternalSearch (#9360)", async () => {
    const settingsDetail = {
      ...sampleDetail,
      parentCategory: 1,
      maximumResultSize: 100,
      caseSensitive: false,
      userCustomizable: false,
      useExternalSearch: false,
    };
    getViewDetail.mockResolvedValue(settingsDetail);
    saveView.mockResolvedValue({
      ...settingsDetail,
      parentCategory: 3,
      maximumResultSize: 250,
      caseSensitive: true,
      userCustomizable: true,
      useExternalSearch: true,
      searchEngineType: "external",
    });
    const onSaved = vi.fn();
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-max-results")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-vw-parent-category") as HTMLSelectElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-vw-max-results") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-vw-case-sensitive") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByTestId("developer-vw-user-customizable") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-vw-use-external-search") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByTestId("developer-vw-max-results") as HTMLInputElement).value).toBe("100");
    expect(
      (screen.getByTestId("developer-vw-use-external-search") as HTMLInputElement).checked,
    ).toBe(false);

    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    expect((screen.getByTestId("developer-vw-max-results") as HTMLInputElement).disabled).toBe(
      false,
    );
    fireEvent.change(screen.getByTestId("developer-vw-parent-category"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-max-results"), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-case-sensitive"));
    fireEvent.click(screen.getByTestId("developer-vw-user-customizable"));
    fireEvent.click(screen.getByTestId("developer-vw-use-external-search"));
    expect((screen.getByTestId("developer-vw-engine") as HTMLSelectElement).value).toBe(
      "external",
    );

    fireEvent.click(screen.getByTestId("developer-vw-lock-save"));
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    expect(saveView).toHaveBeenCalledWith(
      "0-27-3",
      expect.objectContaining({
        parentCategory: 3,
        maximumResultSize: 250,
        caseSensitive: true,
        userCustomizable: true,
        useExternalSearch: true,
        searchEngineType: "external",
      }),
    );
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
  });

  it("blocks field-criteria save while max results is invalid (#9360)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      maximumResultSize: 50,
    });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-field-value-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-field-value-0"), {
      target: { value: "2" },
    });
    const fieldsSave = screen.getByTestId("developer-vw-fields-save") as HTMLButtonElement;
    const maxInput = screen.getByTestId("developer-vw-max-results") as HTMLInputElement;

    fireEvent.change(maxInput, { target: { value: "1.5" } });
    expect(fieldsSave.disabled).toBe(true);
    fireEvent.click(fieldsSave);
    expect(saveView).not.toHaveBeenCalled();

    fireEvent.change(maxInput, { target: { value: "-1" } });
    expect(fieldsSave.disabled).toBe(false);
  });

  it("discards unsaved execution settings on cancel (#9360)", async () => {
    const settingsDetail = {
      ...sampleDetail,
      parentCategory: 2,
      maximumResultSize: 77,
      caseSensitive: true,
      userCustomizable: false,
      useExternalSearch: false,
    };
    getViewDetail.mockResolvedValue(settingsDetail);
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-max-results")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-parent-category"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByTestId("developer-vw-max-results"), {
      target: { value: "999" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-case-sensitive"));
    fireEvent.click(screen.getByTestId("developer-vw-lock-cancel"));

    expect((screen.getByTestId("developer-vw-parent-category") as HTMLSelectElement).value).toBe(
      "2",
    );
    expect((screen.getByTestId("developer-vw-max-results") as HTMLInputElement).value).toBe("77");
    expect((screen.getByTestId("developer-vw-case-sensitive") as HTMLInputElement).checked).toBe(
      true,
    );
    expect(saveView).not.toHaveBeenCalled();
  });

  it("rejects invalid max results client-side before save (#9360)", () => {
    createView.mockResolvedValue({
      name: "MyView",
      label: "",
      description: "",
      type: "View",
      maximumResultSize: -1,
      fields: [],
    });
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    const save = screen.getByTestId("developer-vw-save") as HTMLButtonElement;
    const maxInput = screen.getByTestId("developer-vw-max-results") as HTMLInputElement;
    expect(save.disabled).toBe(false);

    fireEvent.change(maxInput, { target: { value: "0" } });
    expect(save.disabled).toBe(true);
    expect(screen.getByTestId("developer-vw-max-results-hint").textContent).toContain(
      DEV_MSG.VW_MAX_RESULTS_INVALID,
    );

    fireEvent.change(maxInput, { target: { value: "1.5" } });
    expect(save.disabled).toBe(true);

    fireEvent.change(maxInput, { target: { value: "-1" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(createView).toHaveBeenCalledWith(
      expect.objectContaining({ maximumResultSize: -1 }),
    );
  });

  it("treats a stored zero maximumResultSize as omitted so unrelated edits save (#9360)", async () => {
    getViewDetail.mockResolvedValue({
      ...sampleDetail,
      maximumResultSize: 0,
    });
    saveView.mockResolvedValue({ ...sampleDetail, label: "Renamed", maximumResultSize: 0 });
    render(<ViewDetailPanel idOrName="My View" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-vw-max-results")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-vw-max-results") as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByTestId("developer-vw-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-vw-label"), {
      target: { value: "Renamed" },
    });
    const save = screen.getByTestId("developer-vw-lock-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(saveView).toHaveBeenCalled();
    });
    const [, body] = saveView.mock.calls[0];
    expect(body.label).toBe("Renamed");
    expect(body).not.toHaveProperty("maximumResultSize");
  });

  it("clears the external engine when switching to CustomView (#9360)", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    const engine = screen.getByTestId("developer-vw-engine") as HTMLSelectElement;
    const external = screen.getByTestId(
      "developer-vw-use-external-search",
    ) as HTMLInputElement;
    fireEvent.change(engine, { target: { value: "external" } });
    expect(external.checked).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-type"), {
      target: { value: "CustomView" },
    });
    expect(external.checked).toBe(false);
    expect(engine.value).toBe("");
    expect(external.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-vw-type"), {
      target: { value: "View" },
    });
    expect(external.checked).toBe(false);
    expect(engine.value).toBe("");
  });

  it("keeps use external search in sync with the FTS engine select (#9360)", () => {
    render(<ViewDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-vw-name"), {
      target: { value: "MyView" },
    });
    fireEvent.click(screen.getByTestId("developer-vw-create-wizard-next"));
    const engine = screen.getByTestId("developer-vw-engine") as HTMLSelectElement;
    const external = screen.getByTestId(
      "developer-vw-use-external-search",
    ) as HTMLInputElement;
    expect(external.checked).toBe(false);
    fireEvent.change(engine, { target: { value: "external" } });
    expect(external.checked).toBe(true);
    fireEvent.change(engine, { target: { value: "internal" } });
    expect(external.checked).toBe(false);
    fireEvent.click(external);
    expect(engine.value).toBe("external");
  });
});
