/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import * as displayFormatsApi from "../../../main/ts/api/developer/displayFormatsApi";
import { DisplayFormatDetailPanel } from "../../../main/ts/developer/DisplayFormatDetailPanel";
import { DF_DESC_MSG } from "../../../main/ts/developer/displayFormatDescriptionMessages";
import { DF_LABEL_MSG } from "../../../main/ts/developer/displayFormatLabelMessages";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/displayFormatsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/displayFormatsApi")
  >();
  return {
    ...actual,
    listDisplayFormats: vi.fn(),
    getDisplayFormatDetail: vi.fn(),
    createDisplayFormat: vi.fn(),
    saveDisplayFormat: vi.fn(),
    updateDisplayFormat: vi.fn(),
    deleteDisplayFormat: vi.fn(),
    copyDisplayFormat: vi.fn(),
    renameDisplayFormat: vi.fn(),
    normalizeColumns: (c: unknown) => (Array.isArray(c) ? c : []),
  };
});

// ObjectAclSection loads ACL via separate API; stub to isolate detail load + assert wiring.
vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/assemblyApi")
  >();
  return {
    ...actual,
    listCommunities: vi.fn(),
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

const getDisplayFormatDetail = displayFormatsApi.getDisplayFormatDetail as ReturnType<
  typeof vi.fn
>;
const createDisplayFormat = displayFormatsApi.createDisplayFormat as ReturnType<typeof vi.fn>;
const saveDisplayFormat = displayFormatsApi.saveDisplayFormat as ReturnType<typeof vi.fn>;
const updateDisplayFormat = displayFormatsApi.updateDisplayFormat as ReturnType<typeof vi.fn>;
const deleteDisplayFormat = displayFormatsApi.deleteDisplayFormat as ReturnType<typeof vi.fn>;
const copyDisplayFormat = displayFormatsApi.copyDisplayFormat as ReturnType<typeof vi.fn>;
const renameDisplayFormat = displayFormatsApi.renameDisplayFormat as ReturnType<typeof vi.fn>;
const listCommunities = assemblyApi.listCommunities as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "Default",
  label: "Default View",
  description: "System default",
  guid: { stringValue: "0-1-100" },
  validForFolder: true,
  validForViewsAndSearches: true,
  validForRelatedContent: false,
  columns: [
    { source: "sys_title", displayName: "Title", position: 0, renderType: "text", width: 200 },
  ],
};

describe("DisplayFormatDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getDisplayFormatDetail.mockReset();
    createDisplayFormat.mockReset();
    saveDisplayFormat.mockReset();
    updateDisplayFormat.mockReset();
    deleteDisplayFormat.mockReset();
    copyDisplayFormat.mockReset();
    renameDisplayFormat.mockReset();
    listCommunities.mockReset();
    listCommunities.mockResolvedValue([
      { id: 10, name: "Default", label: "Default", guid: { stringValue: "0-10-10", uuid: 10 } },
    ]);
  });

  it("loads detail on success and supports back", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-title").textContent).toContain("Default View");
    const dfColumnsTable = screen.getByTestId("developer-df-columns-table");
    expect(dfColumnsTable.tagName).toBe("TABLE");
    expect(dfColumnsTable.querySelectorAll("thead th")).toHaveLength(9);
    expect(dfColumnsTable.querySelector('tbody tr[data-df-column-source="sys_title"]')).toBeTruthy();
    expect(dfColumnsTable.querySelector('tbody tr[data-testid="developer-df-column-row-0"]')).toBeTruthy();
    expect(screen.queryByTestId("developer-df-gaps")).toBeNull();
    expect(screen.getByTestId("developer-df-column-sort-readonly-0")).toBeTruthy();
    expect(getDisplayFormatDetail).toHaveBeenCalledWith("Default");
    fireEvent.click(screen.getByTestId("developer-df-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("mounts ObjectAclSection with display-format kind and object guid", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-acl-stub")).toBeTruthy();
    });
    const acl = screen.getByTestId("developer-df-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("display-format");
    expect(acl.getAttribute("data-object-guid")).toBe("0-1-100");
    expect(screen.getByTestId("developer-df-detail-guid").textContent).toBe("0-1-100");
  });

  it("uses catalogGuid fallback when detail guid has no stringValue (#2951)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
    });
    render(
      <DisplayFormatDetailPanel
        idOrName="By_Author"
        catalogGuid="0-11-5"
        onBack={() => undefined}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-guid").textContent).toBe("0-11-5");
    expect(screen.getByTestId("developer-df-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-11-5",
    );
  });

  it("uses guidString when nested guid is absent (#3200)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: "0-31-9",
    });
    render(<DisplayFormatDetailPanel idOrName="By_Author" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-guid").textContent).toBe("0-31-9");
    expect(screen.getByTestId("developer-df-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-31-9",
    );
  });

  it("synthesizes GUID from displayId when guid is omitted (#3200)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      guid: undefined,
      guidString: undefined,
      displayId: 12,
    });
    render(<DisplayFormatDetailPanel idOrName="By_Author" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-guid").textContent).toBe("0-31-12");
    expect(screen.getByTestId("developer-df-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-31-12",
    );
  });

  it("synthesizes object guid from host/type/uuid parts on detail (#2951)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      guid: { hostId: 0, type: 11, uuid: 301 },
    });
    render(<DisplayFormatDetailPanel idOrName="By_Author" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-acl-stub")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-guid").textContent).toBe("0-11-301");
    expect(screen.getByTestId("developer-df-acl-stub").getAttribute("data-object-guid")).toBe(
      "0-11-301",
    );
  });

  it("shows empty columns section when detail has none", async () => {
    getDisplayFormatDetail.mockResolvedValue({ ...sampleDetail, columns: [] });
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-columns-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-df-columns-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getDisplayFormatDetail.mockRejectedValue(new SessionRedirectError());
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-df-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-df-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getDisplayFormatDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toBe(
      `${DEV_MSG.DF_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getDisplayFormatDetail.mockRejectedValue(new Error("network down"));
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toBe(
      `${DEV_MSG.DF_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-df-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getDisplayFormatDetail.mockRejectedValue("boom");
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toBe(
      DEV_MSG.DF_DETAIL_ERROR,
    );
  });

  it("cancel does not create", () => {
    const onBack = vi.fn();
    render(<DisplayFormatDetailPanel idOrName={null} onBack={onBack} />);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "GhostFmt" },
    });
    // Cancel lives on the columns step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-df-cancel")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-cancel"));
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(createDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-df-editor-notice")).toBeNull();
  });

  it("posts an added column with the create", async () => {
    createDisplayFormat.mockResolvedValue({
      name: "MyFmt",
      label: "MyFmt",
      columns: [
        { source: "sys_title", displayName: "Content Title", position: 0 },
        { source: "sys_workflow", displayName: "Workflow", position: 1 },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    // Columns live on step 1; the identity step hosts name/label/description.
    expect(screen.queryByTestId("developer-df-columns-table")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    expect(screen.getByTestId("developer-df-columns-table").textContent).toContain("sys_title");
    expect(screen.queryByTestId("developer-df-columns-save")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(createDisplayFormat).toHaveBeenCalled();
    });
    const body = createDisplayFormat.mock.calls[0][0] as { columns: { source: string }[] };
    expect(body.columns.map((c) => c.source)).toEqual(["sys_title", "sys_workflow"]);
    expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(DEV_MSG.DF_SAVED);
  });

  it("gates Continue on a valid name and shows save only on the columns step", () => {
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the columns step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-df-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-df-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-df-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-df-create-wizard-next")).toBeNull();
    // The seeded sys_title column satisfies the create-column requirement.
    expect((screen.getByTestId("developer-df-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("walks the wizard: identity then columns then back", () => {
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-df-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    expect(screen.getByTestId("developer-df-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-df-columns")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-prev"));
    expect(screen.getByTestId("developer-df-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-df-name")).toBeTruthy();
  });

  it("keeps name read-only on edit", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-df-name") as HTMLInputElement).disabled).toBe(true);
  });

  it("surfaces 400 invalid name on create", async () => {
    createDisplayFormat.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      "name cannot contain whitespace",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createDisplayFormat.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Display format already exists: MyFmt" },
    });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(createDisplayFormat).toHaveBeenCalled();
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_DUPLICATE,
    );
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      "already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin on create", async () => {
    createDisplayFormat.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      "Admin role required",
    );
    expect(screen.queryByTestId("developer-df-editor-notice")).toBeNull();
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createDisplayFormat.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    expect(createDisplayFormat).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "MyFmt",
      label: "My Format",
      description: "",
      columns: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice")).toBeTruthy();
    });
  });

  it("creates a display format when the name is valid", async () => {
    createDisplayFormat.mockResolvedValue({
      name: "MyFmt",
      label: "My Format",
      description: "Created via SPA",
      columns: [],
    });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmt" },
    });
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "My Format" },
    });
    fireEvent.change(screen.getByTestId("developer-df-description"), {
      target: { value: "Created via SPA" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createDisplayFormat).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "MyFmt",
        label: "My Format",
        description: "Created via SPA",
        columns: [expect.objectContaining({ source: "sys_title" })],
      }),
    );
    expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(DEV_MSG.DF_SAVED);
  });

  it("saves label changes on an existing display format", async () => {
    const userFormat = { ...sampleDetail, name: "User_Format", internalName: "User_Format" };
    getDisplayFormatDetail.mockResolvedValue(userFormat);
    saveDisplayFormat.mockResolvedValue({
      ...userFormat,
      label: "Updated label",
    });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="User_Format"
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "Updated label" },
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveDisplayFormat).toHaveBeenCalledWith(
      "User_Format",
      expect.objectContaining({
        name: "User_Format",
        label: "Updated label",
        description: "System default",
      }),
    );
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    deleteDisplayFormat.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="Default"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteDisplayFormat).toHaveBeenCalledWith("Default");
  });

  it("surfaces 404 missing display format on delete", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    deleteDisplayFormat.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Display format not found" },
    });
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_NOT_FOUND,
    );
  });

  it("does not show delete on create", () => {
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-df-delete")).toBeNull();
  });

  it("saves PUT body columns on a user format", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa4097fmt",
      label: "User format",
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      columns: [
        userDetail.columns[0],
        { source: "sys_contentid", displayName: "Content id", position: 1 },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="qa4097fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.columns.map((c: { source?: string }) => c.source)).toEqual([
      "sys_title",
      "sys_contentid",
    ]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_COLUMNS_SAVED,
      );
    });
  });

  it("surfaces 400 invalid source from PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4097fmt" };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "column source is required",
    });
    render(<DisplayFormatDetailPanel idOrName="qa4097fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_COLUMNS_INVALID_SOURCE,
    );
  });

  it("surfaces 403 non-Admin from PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4097fmt" };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    render(<DisplayFormatDetailPanel idOrName="qa4097fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_COLUMNS_FORBIDDEN,
    );
  });

  it("surfaces 409 conflict from PUT and does not refresh the catalog", async () => {
    const userDetail = { ...sampleDetail, name: "qa6063fmt" };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: "display format changed by another session",
    });
    const onColumnsSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="qa6063fmt"
        onBack={() => undefined}
        onColumnsSaved={onColumnsSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_COLUMNS_CONFLICT,
    );
    expect(screen.queryByTestId("developer-df-editor-notice")).toBeNull();
    expect(onColumnsSaved).not.toHaveBeenCalled();
  });

  it("removes a column and PUTs the reduced reindexed list", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6063fmt",
      label: "User format",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0, renderType: "text", width: 200 },
        {
          source: "sys_contentid",
          displayName: "Content id",
          position: 1,
          renderType: "text",
          width: 80,
        },
      ],
    };
    const savedDetail = {
      ...userDetail,
      columns: [
        { source: "sys_title", displayName: "Title", position: 0, renderType: "text", width: 200 },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue(savedDetail);
    const onColumnsSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="qa6063fmt"
        onBack={() => undefined}
        onColumnsSaved={onColumnsSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-remove-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-column-remove-1"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.columns.map((c: { source?: string }) => c.source)).toEqual(["sys_title"]);
    expect(body.columns.map((c: { position?: number }) => c.position)).toEqual([0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_COLUMNS_SAVED,
      );
    });
    expect(onColumnsSaved).toHaveBeenCalledWith(savedDetail);
  });

  it("reorders columns and PUTs the swapped reindexed list", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6063fmt",
      label: "User format",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0, renderType: "text", width: 200 },
        {
          source: "sys_contentid",
          displayName: "Content id",
          position: 1,
          renderType: "text",
          width: 80,
        },
      ],
    };
    const savedDetail = {
      ...userDetail,
      columns: [
        {
          source: "sys_contentid",
          displayName: "Content id",
          position: 0,
          renderType: "text",
          width: 80,
        },
        { source: "sys_title", displayName: "Title", position: 1, renderType: "text", width: 200 },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue(savedDetail);
    const onColumnsSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="qa6063fmt"
        onBack={() => undefined}
        onColumnsSaved={onColumnsSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-down-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-column-down-0"));
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.columns.map((c: { source?: string }) => c.source)).toEqual([
      "sys_contentid",
      "sys_title",
    ]);
    expect(body.columns.map((c: { position?: number }) => c.position)).toEqual([0, 1]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_COLUMNS_SAVED,
      );
    });
    expect(onColumnsSaved).toHaveBeenCalledWith(savedDetail);
  });

  it("does not mutate a packaged/system format", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-columns-readonly")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-df-column-editor")).toBeNull();
    expect(screen.queryByTestId("developer-df-columns-save")).toBeNull();
    expect(screen.queryByTestId("developer-df-column-sort-0")).toBeNull();
    expect(screen.queryByTestId("developer-df-column-sort-dir-0")).toBeNull();
    expect(screen.getByTestId("developer-df-communities-readonly")).toBeTruthy();
    expect(screen.queryByTestId("developer-df-community-editor")).toBeNull();
    expect(updateDisplayFormat).not.toHaveBeenCalled();
  });

  it("PUTs default sort column and descending direction on a user format", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa4221fmt",
      label: "User format",
      sortedColumnNames: "sys_title",
      columns: [
        {
          source: "sys_title",
          displayName: "Title",
          position: 0,
          renderType: "text",
          width: 200,
          ascendingSort: true,
        },
        {
          source: "sys_contentid",
          displayName: "Content id",
          position: 1,
          renderType: "text",
          width: 80,
          ascendingSort: true,
        },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      sortedColumnNames: "sys_contentid",
      ascendingSort: false,
      descendingSort: true,
      columns: [
        userDetail.columns[0],
        { ...userDetail.columns[1], ascendingSort: false, descendingSort: true, sortOrder: false },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="qa4221fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-sort-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-column-sort-1"));
    fireEvent.change(screen.getByTestId("developer-df-column-sort-dir-1"), {
      target: { value: "desc" },
    });
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.sortedColumnNames).toBe("sys_contentid");
    expect(body.ascendingSort).toBe(false);
    expect(body.descendingSort).toBe(true);
    expect(body.columns.map((c: { source?: string; ascendingSort?: boolean }) => c.source)).toEqual(
      ["sys_title", "sys_contentid"],
    );
    expect(body.columns[1].ascendingSort).toBe(false);
    expect(body.columns[1].descendingSort).toBe(true);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_COLUMNS_SAVED,
      );
    });
  });

  it("PUTs allowedCommunities for a user display format", async () => {
    const userDetail = { ...sampleDetail, name: "qa4098fmt", allowedCommunities: {} };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      allowedCommunities: { "0-10-10": "Default" },
    });
    render(<DisplayFormatDetailPanel idOrName="qa4098fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-community-Default")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-communities-all"));
    fireEvent.click(screen.getByTestId("developer-df-community-Default"));
    fireEvent.click(screen.getByTestId("developer-df-communities-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.allowedCommunities).toEqual([{ guid: "0-10-10", name: "Default" }]);
    expect(body.columns).toBeUndefined();
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_COMMUNITIES_SAVED,
      );
    });
  });

  it("surfaces 400 unknown community from PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4098fmt", allowedCommunities: {} };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "unknown community: missing",
    });
    render(<DisplayFormatDetailPanel idOrName="qa4098fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-community-Default")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-communities-all"));
    fireEvent.click(screen.getByTestId("developer-df-community-Default"));
    fireEvent.click(screen.getByTestId("developer-df-communities-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_COMMUNITIES_UNKNOWN,
    );
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      "unknown community",
    );
  });

  it("surfaces 403 non-Admin from community PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4098fmt", allowedCommunities: {} };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    render(<DisplayFormatDetailPanel idOrName="qa4098fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-community-Default")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-communities-all"));
    fireEvent.click(screen.getByTestId("developer-df-community-Default"));
    fireEvent.click(screen.getByTestId("developer-df-communities-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
      DEV_MSG.DF_COMMUNITIES_FORBIDDEN,
    );
  });

  it("does not offer set-description chrome before a display format exists", () => {
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-df-set-description")).toBeNull();
    expect(screen.queryByTestId("developer-df-set-label")).toBeNull();
  });

  it("sets the description only after success and leaves name, columns, and communities", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5381fmt",
      label: "QA format",
      description: "Folder list",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0 },
        { source: "sys_contentcreatedby", displayName: "Created by", position: 1 },
      ],
      allowedCommunities: [{ guid: "0-13-10", name: "Default" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, description: "note" });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel idOrName="qa5381fmt" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
        "Folder list",
      );
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-df-set-description-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: " note " },
    });
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "Folder list",
    );
    fireEvent.click(screen.getByTestId("developer-df-set-description-cancel"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "Folder list",
    );

    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa5381fmt", { description: "note" });
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "note",
    );
    expect(screen.getByTestId("developer-df-set-description-notice").textContent).toBe(
      DF_DESC_MSG.SAVED,
    );
    expect((screen.getByTestId("developer-df-name") as HTMLInputElement).value).toBe("qa5381fmt");
    expect(screen.getByTestId("developer-df-column-row-1").getAttribute("data-df-column-source")).toBe(
      "sys_contentcreatedby",
    );
  });

  it("clears a blank description and keeps the previous description on 400, 403, and 409", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5381fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
      allowedCommunities: [{ guid: "0-13-10", name: "Default" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, description: "" });
    render(<DisplayFormatDetailPanel idOrName="qa5381fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-notice").textContent).toBe(
        DF_DESC_MSG.CLEARED,
      );
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa5381fmt", { description: "" });
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "",
    );

    for (const status of [400, 403, 409]) {
      updateDisplayFormat.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
      fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-df-set-description-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
        "",
      );
      expect((screen.getByTestId("developer-df-description") as HTMLInputElement).value).toBe("");
      fireEvent.click(screen.getByTestId("developer-df-set-description-cancel"));
    }
  });

  it("does not show a description when the update drops columns", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5381fmt",
      label: "QA format",
      description: "Folder list",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0 },
        { source: "sys_contentcreatedby", displayName: "Created by", position: 1 },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      description: "note",
      columns: [],
    });
    render(<DisplayFormatDetailPanel idOrName="qa5381fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-error").textContent).toContain(
        DF_DESC_MSG.ERROR,
      );
    });
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "Folder list",
    );
  });

  it("sets the label only after success and leaves name, description, and columns", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5432fmt",
      label: "QA format",
      description: "Folder list",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0 },
        { source: "sys_contentcreatedby", displayName: "Created by", position: 1 },
      ],
      allowedCommunities: [{ guid: "0-13-10", name: "Default" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, label: "note", displayName: "note" });
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel idOrName="qa5432fmt" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
        "QA format",
      );
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-df-set-label-editor")).toBeNull();

    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: " note " },
    });
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "QA format",
    );
    fireEvent.click(screen.getByTestId("developer-df-set-label-cancel"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "QA format",
    );

    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa5432fmt", { label: "note" });
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "note",
    );
    expect(screen.getByTestId("developer-df-set-label-notice").textContent).toBe(DF_LABEL_MSG.SAVED);
    expect((screen.getByTestId("developer-df-name") as HTMLInputElement).value).toBe("qa5432fmt");
    expect((screen.getByTestId("developer-df-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
    expect(screen.getByTestId("developer-df-column-row-1").getAttribute("data-df-column-source")).toBe(
      "sys_contentcreatedby",
    );
  });

  it("keeps the name when a blank label echoes it, and 400, 403, and 409 are not success", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5432fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
      allowedCommunities: [{ guid: "0-13-10", name: "Default" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, label: "qa5432fmt", displayName: "qa5432fmt" });
    render(<DisplayFormatDetailPanel idOrName="qa5432fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-notice").textContent).toBe(
        DF_LABEL_MSG.CLEARED,
      );
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa5432fmt", { label: "" });
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "qa5432fmt",
    );
    expect((screen.getByTestId("developer-df-name") as HTMLInputElement).value).toBe("qa5432fmt");
    expect((screen.getByTestId("developer-df-label") as HTMLInputElement).value).toBe("qa5432fmt");
    expect((screen.getByTestId("developer-df-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );

    for (const status of [400, 403, 409]) {
      updateDisplayFormat.mockRejectedValueOnce({
        status,
        statusText: "no",
        body: { message: `forced ${status}` },
      });
      fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
      fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
        target: { value: "later" },
      });
      fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-df-set-label-error").textContent).toContain(
          `forced ${status}`,
        );
      });
      expect(screen.queryByTestId("developer-df-set-label-notice")).toBeNull();
      expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
        "qa5432fmt",
      );
      expect((screen.getByTestId("developer-df-name") as HTMLInputElement).value).toBe("qa5432fmt");
      fireEvent.click(screen.getByTestId("developer-df-set-label-cancel"));
    }
  });

  it("does not show a label when the update changes the description or drops columns", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5432fmt",
      label: "QA format",
      description: "Folder list",
      columns: [
        { source: "sys_title", displayName: "Title", position: 0 },
        { source: "sys_contentcreatedby", displayName: "Created by", position: 1 },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      label: "note",
      description: "changed",
      columns: [],
    });
    render(<DisplayFormatDetailPanel idOrName="qa5432fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: "note" },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-error").textContent).toContain(
        DF_LABEL_MSG.ERROR,
      );
    });
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "QA format",
    );
    expect((screen.getByTestId("developer-df-description") as HTMLInputElement).value).toBe(
      "Folder list",
    );
  });

  it("focuses the description input when the editor opens", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5381fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa5381fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    expect(screen.getByTestId("developer-df-set-description-input")).toHaveFocus();
  });

  it("Escape cancels the description edit without calling save", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa5381fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa5381fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-df-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-df-set-description-editor")).toBeNull();
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-df-set-description-text").getAttribute("data-df-description")).toBe(
      "Folder list",
    );
  });

  it("focuses the label input when the editor opens", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    expect(screen.getByTestId("developer-df-set-label-input")).toHaveFocus();
  });

  it("Escape cancels the label edit without calling save", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-df-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-df-set-label-editor")).toBeNull();
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-df-set-label-text").getAttribute("data-df-label")).toBe(
      "QA format",
    );
  });

  it("returns focus to the label edit button after Escape (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-df-set-label-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-df-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-df-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after Cancel (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-label-cancel"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-df-set-label-editor")).toBeNull();
    expect(screen.getByTestId("developer-df-set-label-edit")).toHaveFocus();
  });

  it("returns focus to the label edit button after save (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, label: "note", displayName: "note" });
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-label-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-label-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-df-set-label-editor")).toBeNull();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa6630fmt", { label: "note" });
    expect(screen.getByTestId("developer-df-set-label-edit")).toHaveFocus();
    expect(screen.getByTestId("developer-df-set-label-notice")).toHaveAttribute("role", "status");
  });

  it("returns focus to the description edit button after Escape (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-df-set-description-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("developer-df-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-df-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after Cancel (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: "not-saved" },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-description-cancel"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-df-set-description-editor")).toBeNull();
    expect(screen.getByTestId("developer-df-set-description-edit")).toHaveFocus();
  });

  it("returns focus to the description edit button after save (#6733)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa6630fmt",
      label: "QA format",
      description: "Folder list",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({ ...userDetail, description: "note" });
    render(<DisplayFormatDetailPanel idOrName="qa6630fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-description-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.change(screen.getByTestId("developer-df-set-description-input"), {
      target: { value: " note " },
    });
    fireEvent.click(screen.getByTestId("developer-df-set-description-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-df-set-description-editor")).toBeNull();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith("qa6630fmt", { description: "note" });
    expect(screen.getByTestId("developer-df-set-description-edit")).toHaveFocus();
    expect(screen.getByTestId("developer-df-set-description-notice")).toHaveAttribute(
      "role",
      "status",
    );
  });

  it("preserves updated label and description when saving metadata and columns together", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "User_Format",
      internalName: "User_Format",
      label: "Old label",
      description: "Old desc",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    const afterMeta = {
      ...userDetail,
      label: "New label",
      displayName: "New label",
      description: "New desc",
    };
    const afterCols = {
      ...afterMeta,
      columns: [
        { source: "sys_title", displayName: "Title", position: 0 },
        { source: "sys_contentid", displayName: "ID", position: 1 },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue(afterMeta);
    updateDisplayFormat.mockResolvedValue(afterCols);

    render(<DisplayFormatDetailPanel idOrName="User_Format" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "New label" },
    });
    fireEvent.change(screen.getByTestId("developer-df-description"), {
      target: { value: "New desc" },
    });
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));

    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith(
      "User_Format",
      expect.objectContaining({
        label: "New label",
        displayName: "New label",
        description: "New desc",
      }),
    );
  });

  it("blocks toolbar Save when All communities is unchecked with zero selected", async () => {
    const userDetail = {
      name: "User_Format",
      label: "User Format",
      description: "Desc",
      packaged: false,
      columns: [],
      allowedCommunities: {},
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="User_Format" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-tab-communities"));
    fireEvent.click(screen.getByTestId("developer-df-communities-all"));
    expect((screen.getByTestId("developer-df-communities-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-df-lock-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    expect(updateDisplayFormat).not.toHaveBeenCalled();
  });

  it("preserves partial meta save when subsequent columns write fails", async () => {
    const userDetail = {
      name: "User_Format",
      label: "User Format",
      description: "Old desc",
      packaged: false,
      columns: [],
    };
    const afterMeta = {
      ...userDetail,
      label: "New label",
      displayName: "New label",
      description: "New desc",
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue(afterMeta);
    updateDisplayFormat.mockRejectedValueOnce(new Error("columns failed"));

    render(<DisplayFormatDetailPanel idOrName="User_Format" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "New label" },
    });
    fireEvent.change(screen.getByTestId("developer-df-description"), {
      target: { value: "New desc" },
    });
    fireEvent.change(screen.getByTestId("developer-df-column-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-df-column-add"));
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error")).toBeTruthy();
    });
    expect(saveDisplayFormat).toHaveBeenCalledTimes(1);
    expect(updateDisplayFormat).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("developer-df-detail-title").textContent).toContain("New label");
    // Columns dirty edit was not wiped out by the meta save and can be retried.
    expect((screen.getByTestId("developer-df-lock-save") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("edits column displayName, renderType, width, and categorized under lock and PUTs them", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa8347fmt",
      label: "User format",
      columns: [
        {
          source: "sys_title",
          displayName: "Title",
          position: 0,
          renderType: "Text",
          width: 200,
          categorized: false,
        },
      ],
    };
    const savedDetail = {
      ...userDetail,
      columns: [
        {
          source: "sys_title",
          displayName: "Headline",
          position: 0,
          renderType: "Number",
          width: 275,
          categorized: true,
        },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue(savedDetail);
    const onColumnsSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="qa8347fmt"
        onBack={() => undefined}
        onColumnsSaved={onColumnsSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-column-label-0")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-df-column-label-0") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-df-column-render-0") as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-df-column-width-0") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-df-column-categorized-0") as HTMLSelectElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-column-label-0"), {
      target: { value: "Headline" },
    });
    fireEvent.change(screen.getByTestId("developer-df-column-render-0"), {
      target: { value: "Number" },
    });
    fireEvent.change(screen.getByTestId("developer-df-column-width-0"), {
      target: { value: "275" },
    });
    fireEvent.change(screen.getByTestId("developer-df-column-categorized-0"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-df-columns-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = updateDisplayFormat.mock.calls[0];
    expect(body.columns[0]).toMatchObject({
      source: "sys_title",
      displayName: "Headline",
      renderType: "Number",
      width: 275,
      categorized: true,
      groupingType: 1,
      textType: false,
      numberType: true,
      dateType: false,
      imageType: false,
    });
    await waitFor(() => {
      expect(onColumnsSaved).toHaveBeenCalledWith(savedDetail);
    });
  });

  it("shows packaged column properties read-only without inputs", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      columns: [
        {
          source: "sys_title",
          displayName: "Title",
          position: 0,
          renderType: "Text",
          width: 200,
          categorized: true,
        },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-columns-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-df-column-label-0")).toBeNull();
    expect(screen.queryByTestId("developer-df-column-render-0")).toBeNull();
    expect(screen.queryByTestId("developer-df-column-width-0")).toBeNull();
    expect(screen.queryByTestId("developer-df-column-categorized-0")).toBeNull();
    const row = screen.getByTestId("developer-df-column-row-0");
    expect(row.textContent).toContain("Title");
    expect(row.textContent).toContain("Text");
    expect(row.textContent).toContain("200");
    expect(row.textContent).toContain(DEV_MSG.DF_GROUP_CATEGORIZED);
    expect(screen.getByTestId("developer-df-column-datatype-0").textContent).toContain(
      DEV_MSG.DF_RENDER_TEXT,
    );
  });

  it("shows data-type badge and groupingType from server flags (#9410)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qa9410fmt",
      label: "Typed format",
      columns: [
        {
          source: "sys_title",
          displayName: "Title",
          position: 0,
          renderType: "Date",
          width: 120,
          dateType: true,
          groupingType: 1,
        },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="qa9410fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-columns-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-column-datatype-0").textContent).toContain(
      DEV_MSG.DF_RENDER_DATE,
    );
    expect(
      (screen.getByTestId("developer-df-column-categorized-0") as HTMLSelectElement).value,
    ).toBe("1");
  });

  it("edits usage flags under lock, PUTs them, and ignores them on label-only save", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa8347usage",
      label: "Usage format",
      validForFolder: true,
      validForViewsAndSearches: true,
      validForRelatedContent: false,
    };
    const savedUsage = {
      ...userDetail,
      validForFolder: false,
      validForViewsAndSearches: false,
      validForRelatedContent: true,
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue(savedUsage);
    const onSaved = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="qa8347usage"
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-usage-folder")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-df-usage-folder") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-df-usage-related") as HTMLInputElement).checked,
    ).toBe(false);

    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-usage-folder"));
    fireEvent.click(screen.getByTestId("developer-df-usage-views"));
    fireEvent.click(screen.getByTestId("developer-df-usage-related"));
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    await waitFor(() => {
      expect(saveDisplayFormat).toHaveBeenCalled();
    });
    expect(saveDisplayFormat).toHaveBeenCalledWith(
      "qa8347usage",
      expect.objectContaining({
        validForFolder: false,
        validForViewsAndSearches: false,
        validForRelatedContent: true,
      }),
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-df-usage-related") as HTMLInputElement).checked,
      ).toBe(true);
    });
  });

  it("does not send usage flags on a label-only save", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa8347label",
      label: "Old label",
      validForFolder: true,
      validForViewsAndSearches: true,
      validForRelatedContent: false,
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue({ ...userDetail, label: "New label" });
    render(<DisplayFormatDetailPanel idOrName="qa8347label" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "New label" },
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    await waitFor(() => {
      expect(saveDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = saveDisplayFormat.mock.calls[0];
    expect(body.label).toBe("New label");
    expect("validForFolder" in body).toBe(false);
    expect("validForViewsAndSearches" in body).toBe(false);
    expect("validForRelatedContent" in body).toBe(false);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-df-lock-edit") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("warns about invalid folder fields and saves custom properties (#9409)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa9409fmt",
      label: "Props Format",
      invalidFolderFieldNames: "sys_folderid, sys_siteid",
      properties: [
        { propertyName: "customKey", propertyValue: "customValue" },
        { propertyName: "sys_community", propertyValues: ["-1"] },
        { propertyName: "sortColumn", propertyValue: "sys_title" },
      ],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    updateDisplayFormat.mockResolvedValue({
      ...userDetail,
      properties: [
        { propertyName: "customKey", propertyValue: "changed" },
        { propertyName: "addedKey", propertyValue: "addedValue" },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="qa9409fmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });

    // Invalid-folder warning lists the server field names for a folder-valid format.
    expect(screen.getByTestId("developer-df-invalid-folder-warning").textContent).toContain(
      "sys_folderid",
    );
    expect(screen.getByTestId("developer-df-invalid-folder-names").textContent).toBe(
      "sys_folderid, sys_siteid",
    );

    // Only the custom property is editable; managed rows are not shown as editor rows,
    // and inputs stay lock-gated until Edit.
    expect(
      (screen.getByTestId("developer-df-property-name-0") as HTMLInputElement).value,
    ).toBe("customKey");
    expect(
      (screen.getByTestId("developer-df-property-value-0") as HTMLInputElement).value,
    ).toBe("customValue");
    expect(screen.queryByTestId("developer-df-property-row-1")).toBeNull();
    expect(
      (screen.getByTestId("developer-df-property-name-0") as HTMLInputElement).disabled,
    ).toBe(true);

    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));

    // Toggling Folders off previews the warning disappearing.
    fireEvent.click(screen.getByTestId("developer-df-usage-folder"));
    expect(screen.queryByTestId("developer-df-invalid-folder-warning")).toBeNull();

    fireEvent.change(screen.getByTestId("developer-df-property-value-0"), {
      target: { value: "changed" },
    });
    fireEvent.click(screen.getByTestId("developer-df-property-add"));
    fireEvent.change(screen.getByTestId("developer-df-property-name-1"), {
      target: { value: "addedKey" },
    });
    fireEvent.change(screen.getByTestId("developer-df-property-value-1"), {
      target: { value: "addedValue" },
    });
    fireEvent.click(screen.getByTestId("developer-df-properties-save"));
    await waitFor(() => {
      expect(updateDisplayFormat).toHaveBeenCalled();
    });
    expect(updateDisplayFormat).toHaveBeenCalledWith(
      "qa9409fmt",
      expect.objectContaining({
        properties: [
          { propertyName: "customKey", propertyValue: "changed" },
          { propertyName: "addedKey", propertyValue: "addedValue" },
        ],
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(
        DEV_MSG.DF_PROPS_SAVED,
      );
    });
  });

  it("blocks properties save on duplicate or blank rows (#9409)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa9409invalid",
      label: "Props Invalid",
      properties: [{ propertyName: "customKey", propertyValue: "customValue" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    render(<DisplayFormatDetailPanel idOrName="qa9409invalid" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-df-property-add"));
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-df-properties-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.change(screen.getByTestId("developer-df-property-name-1"), {
      target: { value: "CUSTOMKEY" },
    });
    fireEvent.change(screen.getByTestId("developer-df-property-value-1"), {
      target: { value: "dup" },
    });
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-df-properties-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(updateDisplayFormat).not.toHaveBeenCalled();
  });

  it("omits properties on a label-only save so stored properties are preserved (#9409)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa9409label",
      label: "Old label",
      properties: [{ propertyName: "customKey", propertyValue: "customValue" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue({ ...userDetail, label: "New label" });
    render(<DisplayFormatDetailPanel idOrName="qa9409label" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "New label" },
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    await waitFor(() => {
      expect(saveDisplayFormat).toHaveBeenCalled();
    });
    const [, body] = saveDisplayFormat.mock.calls[0];
    expect(body.label).toBe("New label");
    expect("properties" in body).toBe(false);
  });

  it("blocks create progression on invalid property rows and sends valid rows on create (#9458)", async () => {
    createDisplayFormat.mockResolvedValue({
      name: "MyFmtProps",
      label: "MyFmtProps",
      columns: [{ source: "sys_title", displayName: "Content Title", position: 0 }],
      properties: [{ propertyName: "customKey", propertyValue: "customValue" }],
    });
    render(<DisplayFormatDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "MyFmtProps" },
    });
    const next = screen.getByTestId(
      "developer-df-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(false);

    // A blank row is invalid: Continue is blocked before any create call, so
    // the row can neither be silently discarded nor rejected by the server.
    fireEvent.click(screen.getByTestId("developer-df-property-add"));
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    expect(next.disabled).toBe(true);

    // A named row with a blank value is still invalid.
    fireEvent.change(screen.getByTestId("developer-df-property-name-0"), {
      target: { value: "customKey" },
    });
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    expect(next.disabled).toBe(true);

    // Naming and valuing the row makes it valid.
    fireEvent.change(screen.getByTestId("developer-df-property-value-0"), {
      target: { value: "customValue" },
    });
    expect(screen.queryByTestId("developer-df-properties-invalid")).toBeNull();
    expect(next.disabled).toBe(false);

    // A duplicate name (case-insensitive) blocks again.
    fireEvent.click(screen.getByTestId("developer-df-property-add"));
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-property-name-1"), {
      target: { value: "CUSTOMKEY" },
    });
    fireEvent.change(screen.getByTestId("developer-df-property-value-1"), {
      target: { value: "dup" },
    });
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    expect(next.disabled).toBe(true);
    expect(createDisplayFormat).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("developer-df-property-remove-1"));
    expect(screen.queryByTestId("developer-df-properties-invalid")).toBeNull();
    expect(next.disabled).toBe(false);

    // The valid row is carried into the create body, not discarded.
    fireEvent.click(next);
    expect(screen.getByTestId("developer-df-create-wizard-step-1")).toBeTruthy();
    expect((screen.getByTestId("developer-df-save") as HTMLButtonElement).disabled).toBe(
      false,
    );
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(createDisplayFormat).toHaveBeenCalledTimes(1);
    });
    const body = createDisplayFormat.mock.calls[0][0] as {
      properties?: { propertyName: string; propertyValue: string }[];
    };
    expect(body.properties).toEqual([
      { propertyName: "customKey", propertyValue: "customValue" },
    ]);
  });

  it("allows an unrelated label save with a legacy empty-valued property untouched (#9458)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa9458legacy",
      label: "Old label",
      properties: [{ propertyName: "legacyKey", propertyValue: "" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue({ ...userDetail, label: "New label" });
    render(<DisplayFormatDetailPanel idOrName="qa9458legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    // The legacy empty value is flagged in the properties section, but the
    // property draft is untouched, so the toolbar save must not be blocked.
    expect(screen.getByTestId("developer-df-properties-invalid")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "New label" },
    });
    const lockSave = screen.getByTestId("developer-df-lock-save") as HTMLButtonElement;
    expect(lockSave.disabled).toBe(false);
    fireEvent.click(lockSave);
    await waitFor(() => {
      expect(saveDisplayFormat).toHaveBeenCalledTimes(1);
    });
    const [, body] = saveDisplayFormat.mock.calls[0];
    expect(body.label).toBe("New label");
    // Unrelated writes omit `properties`; the server preserves the stored set.
    expect("properties" in body).toBe(false);
  });

  it("blocks the toolbar save only while dirty properties are invalid, then sends them when fixed (#9458)", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa9458dirty",
      label: "Dirty Props",
      properties: [{ propertyName: "customKey", propertyValue: "customValue" }],
    };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    saveDisplayFormat.mockResolvedValue({
      ...userDetail,
      label: "Renamed label",
      properties: [
        { propertyName: "customKey", propertyValue: "customValue" },
        { propertyName: "addedKey", propertyValue: "addedValue" },
      ],
    });
    render(<DisplayFormatDetailPanel idOrName="qa9458dirty" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    const lockSave = screen.getByTestId("developer-df-lock-save") as HTMLButtonElement;

    // Dirty + blank new row: the property-bearing toolbar save is blocked
    // before any mutate call.
    fireEvent.click(screen.getByTestId("developer-df-property-add"));
    expect(lockSave.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-property-name-1"), {
      target: { value: "addedKey" },
    });
    expect(lockSave.disabled).toBe(true);
    expect(saveDisplayFormat).not.toHaveBeenCalled();

    // Completing the row unblocks the toolbar, and the save carries the rows.
    fireEvent.change(screen.getByTestId("developer-df-property-value-1"), {
      target: { value: "addedValue" },
    });
    expect(lockSave.disabled).toBe(false);
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "Renamed label" },
    });
    fireEvent.click(lockSave);
    await waitFor(() => {
      expect(saveDisplayFormat).toHaveBeenCalledTimes(1);
    });
    const [, body] = saveDisplayFormat.mock.calls[0];
    expect(body.properties).toEqual([
      { propertyName: "customKey", propertyValue: "customValue" },
      { propertyName: "addedKey", propertyValue: "addedValue" },
    ]);
  });

  it("releases lock and offers Retry on 409 conflict", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      name: "User_Format",
      label: "User Format",
      description: "Old desc",
      packaged: false,
      columns: [],
    });
    saveDisplayFormat.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "editor2" } });
    render(<DisplayFormatDetailPanel idOrName="User_Format" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-df-description"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-lock-retry")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-df-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-df-lock-retry"));
    expect(screen.queryByTestId("developer-df-lock-retry")).toBeNull();
  });

  it("withholds rename for packaged display formats and copies after confirm (#8548)", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    const onCopied = vi.fn();
    render(
      <DisplayFormatDetailPanel
        idOrName="Default"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-unavailable")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-df-rename-name")).toBeNull();
    expect(screen.getByTestId("developer-df-rename-unavailable").textContent).toBe(
      DEV_MSG.DF_RENAME_PACKAGED,
    );

    copyDisplayFormat.mockResolvedValue({
      ...sampleDetail,
      name: "DefaultCopy",
      label: "Default Copy",
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-action"));
    expect(screen.getByTestId("developer-df-copy-dialog")).toBeTruthy();
    const confirm = screen.getByTestId(
      "developer-df-copy-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "Default" },
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "DefaultCopy" },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(copyDisplayFormat).toHaveBeenCalledWith("Default", "DefaultCopy");
    });
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalledWith(
        expect.objectContaining({ name: "DefaultCopy" }),
      );
    });
    expect(screen.queryByTestId("developer-df-copy-dialog")).toBeNull();
  });

  it("renames a user display format and keeps the notice on reselect (#8548)", async () => {
    const userDetail = { ...sampleDetail, name: "MyFmt", label: "My Format" };
    getDisplayFormatDetail.mockResolvedValue(userDetail);
    renameDisplayFormat.mockResolvedValue({ ...userDetail, name: "RenamedFmt" });
    const onRenamed = vi.fn();
    const { rerender } = render(
      <DisplayFormatDetailPanel
        idOrName="MyFmt"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    });
    // Let the rename section's deferred mount effects settle before editing:
    // under full-suite load its draft-sync passive effect could otherwise
    // flush after the change event and reset the draft, leaving confirm
    // disabled (#8595).
    await act(async () => {});
    const input = screen.getByTestId(
      "developer-df-rename-name",
    ) as HTMLInputElement;
    expect(input.value).toBe("MyFmt");
    expect(
      (screen.getByTestId("developer-df-rename-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(input, { target: { value: "has space" } });
    expect(
      (screen.getByTestId("developer-df-rename-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.change(input, { target: { value: "RenamedFmt" } });
    // Wait for the confirm control to reflect the edited draft before
    // clicking: under full-suite load a click on a still-disabled button is
    // a silent no-op and turns the API waitFor into a timeout (#8595).
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-df-rename-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(renameDisplayFormat).toHaveBeenCalledWith("MyFmt", "RenamedFmt");
    });
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith(
        "MyFmt",
        expect.objectContaining({ name: "RenamedFmt" }),
      );
    });
    expect(
      (screen.getByTestId("developer-df-name") as HTMLInputElement).value,
    ).toBe("RenamedFmt");

    rerender(
      <DisplayFormatDetailPanel
        idOrName="RenamedFmt"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    expect(renameDisplayFormat).toHaveBeenCalledTimes(1);
    expect(getDisplayFormatDetail).toHaveBeenCalledTimes(1);
  });

  it("keeps copy cancel and 409 error inside the display format copy dialog (#8548)", async () => {
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    render(<DisplayFormatDetailPanel idOrName="Default" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-action"));
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "NeverCopied" },
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-cancel"));
    expect(screen.queryByTestId("developer-df-copy-dialog")).toBeNull();
    expect(copyDisplayFormat).not.toHaveBeenCalled();

    copyDisplayFormat.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Display format already exists: Taken" },
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-action"));
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "Taken" },
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-copy-error").textContent).toContain(
      DEV_MSG.DF_DUPLICATE,
    );
    expect(screen.getByTestId("developer-df-copy-dialog")).toBeTruthy();
  });

  it("hides rename during an active edit lock so drafts are not discarded (#8548)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      name: "MyFmt",
      label: "My Format",
      columns: [],
    });
    render(<DisplayFormatDetailPanel idOrName="MyFmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    expect(screen.queryByTestId("developer-df-rename")).toBeNull();
    expect(screen.getByTestId("developer-df-label")).not.toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-df-label"), {
      target: { value: "Unsaved Label" },
    });
    fireEvent.click(screen.getByTestId("developer-df-lock-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-df-label") as HTMLInputElement).value).toBe(
      "My Format",
    );
    expect(renameDisplayFormat).not.toHaveBeenCalled();
  });

  it("hides rename during edit lock and while inline label/description editors are open (#8548)", async () => {
    getDisplayFormatDetail.mockResolvedValue({
      ...sampleDetail,
      name: "MyFmt",
      label: "My Format",
      columns: [],
    });
    render(<DisplayFormatDetailPanel idOrName="MyFmt" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-set-label-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-df-lock-edit"));
    expect(screen.queryByTestId("developer-df-rename")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-set-label-edit"));
    expect(screen.queryByTestId("developer-df-rename")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-set-label-cancel"));
    expect(screen.queryByTestId("developer-df-rename")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-set-description-edit"));
    fireEvent.click(screen.getByTestId("developer-df-set-description-cancel"));
    fireEvent.click(screen.getByTestId("developer-df-lock-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    });
    expect(renameDisplayFormat).not.toHaveBeenCalled();
  });
});
