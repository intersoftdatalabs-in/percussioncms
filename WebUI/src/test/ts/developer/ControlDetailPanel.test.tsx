/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as controlsApi from "../../../main/ts/api/developer/controlsApi";
import { ControlDetailPanel } from "../../../main/ts/developer/ControlDetailPanel";
import { CTL_PROP_REQUIRED_MSG } from "../../../main/ts/developer/controlPropRequiredMessages";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/controlsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/controlsApi")>();
  return {
    ...actual,
    listControls: vi.fn(),
    getControlDetail: vi.fn(),
    updateControl: vi.fn(),
    deleteControl: vi.fn(),
  };
});

const getControlDetail = controlsApi.getControlDetail as ReturnType<typeof vi.fn>;
const updateControl = controlsApi.updateControl as ReturnType<typeof vi.fn>;
const deleteControl = controlsApi.deleteControl as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "sys_EditBox",
  displayName: "Edit Box",
  scope: "system",
  dimension: "single",
  choiceSet: null,
  description: "Text edit control",
  parameters: [{ name: "maxlength", dataType: "number", required: false, defaultValue: "255" }],
  designGaps: [
    {
      code: "CTL_SYSTEM_READONLY",
      message: "System controls are read-only packaged defaults",
    },
  ],
};

describe("ControlDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getControlDetail.mockReset();
    updateControl.mockReset();
    deleteControl.mockReset();
  });

  it("loads detail on success and supports back", async () => {
    getControlDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ControlDetailPanel name="sys_EditBox" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-title").textContent).toContain("Edit Box");
    expect(screen.getByTestId("developer-ctl-params-table")).toBeTruthy();
    const gaps = screen.getByTestId("developer-ctl-gaps");
    expect(gaps.textContent).toContain("System controls are read-only packaged defaults");
    expect(gaps.querySelector('[data-gap-code="CTL_SYSTEM_READONLY"]')).toBeTruthy();
    expect(getControlDetail).toHaveBeenCalledWith("sys_EditBox");
    fireEvent.click(screen.getByTestId("developer-ctl-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows name as read-only text and system controls as non-editable", async () => {
    getControlDetail.mockResolvedValue(sampleDetail);
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-name")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-name").textContent).toBe("sys_EditBox");
    expect(screen.queryByTestId("developer-ctl-create-name")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-create-save")).toBeNull();
    expect(screen.getByTestId("developer-ctl-system-readonly").textContent).toBe(
      DEV_MSG.CTL_SYSTEM_READONLY,
    );
    expect(screen.queryByTestId("developer-ctl-lock-toolbar")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-lock-save")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-delete")).toBeNull();
  });

  it("does not mark user controls as system-readonly", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-name").textContent).toBe("qaCtl");
    });
    expect(screen.queryByTestId("developer-ctl-system-readonly")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-create-save")).toBeNull();
    expect(screen.getByTestId("developer-ctl-lock-toolbar")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-lock-save")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-delete")).toBeTruthy();
  });

  it("shows empty params section when detail has none", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      parameters: [],
    });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-params")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-params").textContent).toContain(DEV_MSG.CTL_NONE);
    expect(screen.queryByTestId("developer-ctl-params-table")).toBeNull();
  });

  it("renders params via the shared catalog table with indexed rows", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      parameters: [
        { name: "maxlength", dataType: "number", required: false, defaultValue: "255" },
        { name: "rows", paramType: "number", required: true, defaultValue: "" },
      ],
    });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-param-row-0")).toBeTruthy();
    });
    const first = screen.getByTestId("developer-ctl-param-row-0").textContent ?? "";
    expect(first).toContain("maxlength");
    expect(first).toContain("number");
    expect(first).toContain(DEV_MSG.CTL_NO);
    expect(first).toContain("255");
    const second = screen.getByTestId("developer-ctl-param-row-1").textContent ?? "";
    expect(second).toContain("rows");
    expect(second).toContain(DEV_MSG.CTL_YES);
  });

  it("falls back to em-dashes for params with no metadata", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      parameters: [{ name: "", required: false }],
    });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-param-row-0")).toBeTruthy();
    });
    const row = screen.getByTestId("developer-ctl-param-row-0").textContent ?? "";
    expect(row).toContain("—");
    expect(row).toContain(DEV_MSG.CTL_NO);
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getControlDetail.mockRejectedValue(new SessionRedirectError());
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-ctl-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getControlDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
      `${DEV_MSG.CTL_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getControlDetail.mockRejectedValue(new Error("network down"));
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
      `${DEV_MSG.CTL_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-ctl-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getControlDetail.mockRejectedValue("boom");
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
      DEV_MSG.CTL_DETAIL_ERROR,
    );
  });

  it("surfaces GET 404 in the detail error region", async () => {
    getControlDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<ControlDetailPanel name="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
      `${DEV_MSG.CTL_NOT_FOUND} (404)`,
    );
  });

  it("saves user-control metadata and omits blank xslSource", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      xslSource: undefined,
    });
    updateControl.mockResolvedValue({
      name: "qaCtl",
      displayName: "QA updated",
      scope: "user",
      description: "Saved",
      dimension: "array",
      choiceSet: "required",
    });
    const onSaved = vi.fn();
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ctl-edit-display") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    expect((screen.getByTestId("developer-ctl-edit-display") as HTMLInputElement).disabled).toBe(false);
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "QA updated" },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "Saved" },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-dimension"), {
      target: { value: "array" },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-choiceset"), {
      target: { value: "required" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateControl).toHaveBeenCalledWith(
      "qaCtl",
      expect.objectContaining({
        name: "qaCtl",
        displayName: "QA updated",
        description: "Saved",
        dimension: "array",
        choiceSet: "required",
      }),
    );
    expect(updateControl.mock.calls[0][1].xslSource).toBeUndefined();
    const notice = screen.getByTestId("developer-ctl-detail-notice");
    expect(notice.textContent).toBe(DEV_MSG.LOCK_SAVED_RELEASED);
    expect(notice.getAttribute("role")).toBe("status");
    expect(notice.getAttribute("aria-live")).toBe("polite");
  });

  it("sends trimmed display name and server defaults when optional fields are cleared", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      description: "keep me",
      dimension: "array",
      choiceSet: "required",
    });
    updateControl.mockResolvedValue({
      name: "qaCtl",
      displayName: "qaCtl",
      scope: "user",
      description: "",
      dimension: "single",
      choiceSet: "none",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "QA " },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "  " },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-dimension"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-choiceset"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(updateControl).toHaveBeenCalled();
    });
    expect(updateControl).toHaveBeenCalledWith("qaCtl", {
      name: "qaCtl",
      displayName: "QA",
      dimension: "single",
      choiceSet: "none",
    });
    expect(updateControl.mock.calls[0][1].description).toBeUndefined();
  });

  it("blocks save with a named required alert when the display name is blank", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    const onSaved = vi.fn();
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} onSaved={onSaved} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-prop-required-error")).toBeTruthy();
    });
    // #7345: no PUT fires, so the stored display name is kept.
    expect(updateControl).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    const alert = screen.getByTestId("developer-ctl-prop-required-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe(CTL_PROP_REQUIRED_MSG.REQUIRED);
    expect(alert.textContent).toContain("Display name is required");
    expect(screen.queryByTestId("developer-ctl-detail-notice")).toBeNull();
  });

  it("cancels the display-name edit on Escape without writing", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-edit-display")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "oops" },
    });
    expect((screen.getByTestId("developer-ctl-edit-display") as HTMLInputElement).value).toBe(
      "oops",
    );
    fireEvent.keyDown(screen.getByTestId("developer-ctl-edit-display"), { key: "Escape" });
    // #7345: mirrors #6713/#6905 — the stored value is restored, nothing fires.
    expect((screen.getByTestId("developer-ctl-edit-display") as HTMLInputElement).value).toBe(
      "QA",
    );
    expect(updateControl).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-ctl-prop-required-error")).toBeNull();
  });

  it("clears the required alert on Escape after a blocked save", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-prop-required-error")).toBeTruthy();
    });
    fireEvent.keyDown(screen.getByTestId("developer-ctl-edit-display"), { key: "Escape" });
    expect((screen.getByTestId("developer-ctl-edit-display") as HTMLInputElement).value).toBe(
      "QA",
    );
    expect(screen.queryByTestId("developer-ctl-prop-required-error")).toBeNull();
    expect(updateControl).not.toHaveBeenCalled();
  });

  it("cancels the description edit on Escape without writing", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      description: "keep me",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-edit-description")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "changed" },
    });
    fireEvent.keyDown(screen.getByTestId("developer-ctl-edit-description"), { key: "Escape" });
    // #7345: mirrors #6713/#6905 — the stored value is restored, nothing fires.
    expect(
      (screen.getByTestId("developer-ctl-edit-description") as HTMLInputElement).value,
    ).toBe("keep me");
    expect(updateControl).not.toHaveBeenCalled();
  });

  it("clears local xslSource after save when PUT omitted it and the server returned none", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      xslSource: "<xsl:stylesheet/>",
    });
    updateControl.mockResolvedValue({
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      xslSource: undefined,
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    expect((screen.getByTestId("developer-ctl-edit-xsl") as HTMLTextAreaElement).value).toBe(
      "<xsl:stylesheet/>",
    );
    fireEvent.change(screen.getByTestId("developer-ctl-edit-xsl"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(updateControl).toHaveBeenCalled();
    });
    expect(updateControl.mock.calls[0][1].xslSource).toBeUndefined();
    expect((screen.getByTestId("developer-ctl-edit-xsl") as HTMLTextAreaElement).value).toBe("");
  });

  it("saves populated user-control XSL source on PUT", async () => {
    const xsl = "<xsl:stylesheet version=\"1.1\"><psxctl:ControlMeta name=\"qaCtl\"/></xsl:stylesheet>";
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      xslSource: xsl,
    });
    updateControl.mockResolvedValue({
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
      xslSource: xsl,
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    expect((screen.getByTestId("developer-ctl-edit-xsl") as HTMLTextAreaElement).value).toBe(xsl);
    const updatedXsl = `${xsl} `;
    fireEvent.change(screen.getByTestId("developer-ctl-edit-xsl"), {
      target: { value: updatedXsl },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(updateControl).toHaveBeenCalled();
    });
    expect(updateControl.mock.calls[0][1].xslSource).toBe(xsl);
  });

  it("shows read-only XSL for system controls and no save chrome", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      xslSource: "<xsl:stylesheet/>",
    });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-view-xsl")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ctl-view-xsl") as HTMLTextAreaElement).readOnly).toBe(
      true,
    );
    expect(screen.queryByTestId("developer-ctl-edit-xsl")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-lock-save")).toBeNull();
  });

  it("falls back to system-control honesty gap without XSL-editor gap", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      scope: "user",
      designGaps: [],
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-gaps")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-gaps").textContent).toContain(DEV_MSG.CTL_GAP_SYS);
    // #8685: CTL_GAP_XSL was pruned as a dead stale gap key; the retired claim
    // must never resurface on the control detail surface.
    expect(screen.getByTestId("developer-ctl-gaps").textContent).not.toContain(
      "Control XSL source editing not supported via this API",
    );
  });

  it("surfaces PUT 403, 404, 400, and system 409 on save", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    const cases: Array<{ status: number; fallback: string }> = [
      { status: 403, fallback: DEV_MSG.CTL_FORBIDDEN },
      { status: 404, fallback: DEV_MSG.CTL_NOT_FOUND },
      { status: 409, fallback: DEV_MSG.CTL_SYSTEM_CONFLICT },
      { status: 400, fallback: DEV_MSG.CTL_INVALID_XSL },
    ];
    for (const c of cases) {
      updateControl.mockRejectedValueOnce({
        status: c.status,
        statusText: "Error",
        body: null,
      });
      const { unmount } = render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
      await waitFor(() => {
        expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
      fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
        target: { value: "Changed" },
      });
      fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
      await waitFor(() => {
        expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
          `${c.fallback} (${c.status})`,
        );
      });
      unmount();
    }
  });

  it("deletes after CatalogConfirmDialog and does not use window.confirm", async () => {
    const confirmSpy = vi.spyOn(window, "confirm");
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    deleteControl.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} onDeleted={onDeleted} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-delete"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteControl).toHaveBeenCalledWith("qaCtl");
    expect(confirmSpy).not.toHaveBeenCalled();
    confirmSpy.mockRestore();
  });

  it("calls onBack after delete when onDeleted is omitted", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      scope: "user",
    });
    deleteControl.mockResolvedValue(undefined);
    const onBack = vi.fn();
    render(<ControlDetailPanel name="qaCtl" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onBack).toHaveBeenCalled();
    });
    expect(deleteControl).toHaveBeenCalledWith("qaCtl");
    expect(screen.queryByTestId("developer-ctl-detail-notice")).toBeNull();
  });

  it("surfaces DELETE 409 for a system-control conflict", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      scope: "user",
    });
    deleteControl.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: null,
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-error").textContent).toBe(
        `${DEV_MSG.CTL_SYSTEM_CONFLICT} (409)`,
      );
    });
  });

  it("discards unsaved edits on Cancel and shows lock toast with lastSaveTime after Save", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      description: "Original",
      scope: "user",
    });
    updateControl.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      description: "Updated",
      scope: "user",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "Unsaved" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-cancel"));
    expect((screen.getByTestId("developer-ctl-edit-description") as HTMLInputElement).value).toBe(
      "Original",
    );
    expect((screen.getByTestId("developer-ctl-edit-description") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.getByTestId("developer-ctl-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED,
    );

    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ctl-lock-icon"));
    expect(screen.getByTestId("developer-ctl-lock-toast")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-ctl-lock-toast-close"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "Updated" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_RELEASED,
      );
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-ctl-lock-icon"));
    expect(screen.getByTestId("developer-ctl-lock-toast-saved").textContent).not.toBe(
      DEV_MSG.LOCK_TOAST_LAST_SAVE_UNKNOWN,
    );
  });

  it("releases lock and offers Retry on 409 lock conflict", async () => {
    getControlDetail.mockResolvedValue({ ...sampleDetail, scope: "user" });
    updateControl.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "editor2" } });
    render(<ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-description"), {
      target: { value: "Changed" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-retry")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-ctl-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-ctl-lock-retry"));
    expect(screen.queryByTestId("developer-ctl-lock-retry")).toBeNull();
    expect((screen.getByTestId("developer-ctl-lock-cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("renders a deprecated badge and replacement hint for a deprecated control", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "sys_HtmlEditor",
      displayName: "HTML Editor",
      deprecated: true,
      deprecatedReplacement: " sys_eWebEditPro ",
    });
    render(<ControlDetailPanel name="sys_HtmlEditor" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-deprecated-badge")).toBeTruthy();
    });
    const badge = screen.getByTestId("developer-ctl-deprecated-badge");
    expect(badge.textContent).toBe(DEV_MSG.CTL_FLAG_DEPRECATED);
    expect(badge.getAttribute("data-ctl-replacement")).toBe("sys_eWebEditPro");
    const warning = screen.getByTestId("developer-ctl-deprecated-warning");
    expect(warning.textContent).toBe(
      DEV_MSG.CTL_DEPRECATED_REPLACEMENT.replace("{0}", "sys_eWebEditPro"),
    );
    expect(warning.getAttribute("data-ctl-replacement")).toBe("sys_eWebEditPro");
    // Badge/warning are read-only server metadata: no editable deprecated input.
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByTestId("developer-ctl-lock-save")).toBeNull();
  });

  it("renders the no-replacement deprecated warning when replacement metadata is blank", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "sys_Legacy",
      deprecated: true,
      deprecatedReplacement: "   ",
    });
    render(<ControlDetailPanel name="sys_Legacy" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-deprecated-badge")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-ctl-deprecated-warning").textContent).toBe(
      DEV_MSG.CTL_DEPRECATED_NO_REPLACEMENT,
    );
    expect(
      screen.getByTestId("developer-ctl-deprecated-warning").getAttribute("data-ctl-replacement"),
    ).toBe("");
  });

  it("omits the deprecated badge and warning when deprecated is false or absent", async () => {
    getControlDetail.mockResolvedValueOnce(sampleDetail);
    const { unmount } = render(
      <ControlDetailPanel name="sys_EditBox" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ctl-deprecated-badge")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-deprecated-warning")).toBeNull();
    unmount();

    getControlDetail.mockResolvedValueOnce({
      ...sampleDetail,
      name: "sys_NotDeprecated",
      deprecated: false,
      deprecatedReplacement: "sys_EditBox",
    });
    render(<ControlDetailPanel name="sys_NotDeprecated" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-detail-title")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-ctl-deprecated-badge")).toBeNull();
    expect(screen.queryByTestId("developer-ctl-deprecated-warning")).toBeNull();
  });

  it("keeps the deprecation state locked across edit, cancel, and save on a user control", async () => {
    getControlDetail.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA",
      description: "Legacy",
      scope: "user",
      deprecated: true,
      deprecatedReplacement: "sys_EditBox",
    });
    updateControl.mockResolvedValue({
      ...sampleDetail,
      name: "qaCtl",
      displayName: "QA updated",
      description: "Legacy",
      scope: "user",
      deprecated: true,
      deprecatedReplacement: "sys_EditBox",
    });
    render(<ControlDetailPanel name="qaCtl" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-lock-edit")).toBeTruthy();
    });
    const expectedWarning = DEV_MSG.CTL_DEPRECATED_REPLACEMENT.replace(
      "{0}",
      "sys_EditBox",
    );
    expect(screen.getByTestId("developer-ctl-deprecated-warning").textContent).toBe(
      expectedWarning,
    );

    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    expect(screen.getByTestId("developer-ctl-deprecated-badge")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-deprecated-warning").textContent).toBe(
      expectedWarning,
    );
    // The deprecation metadata is not dirty state and keeps sibling validation locked.
    expect(
      (screen.getByTestId("developer-ctl-lock-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);

    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "QA updated" },
    });
    expect(
      (screen.getByTestId("developer-ctl-lock-save") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-ctl-lock-save"));
    await waitFor(() => {
      expect(updateControl).toHaveBeenCalled();
    });
    const body = updateControl.mock.calls[0][1] as Record<string, unknown>;
    expect(body).not.toHaveProperty("deprecated");
    expect(body).not.toHaveProperty("deprecatedReplacement");
    await waitFor(() => {
      expect(screen.getByTestId("developer-ctl-deprecated-warning").textContent).toBe(
        expectedWarning,
      );
    });

    fireEvent.click(screen.getByTestId("developer-ctl-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-ctl-edit-display"), {
      target: { value: "Unsaved" },
    });
    fireEvent.click(screen.getByTestId("developer-ctl-lock-cancel"));
    expect(screen.getByTestId("developer-ctl-deprecated-badge")).toBeTruthy();
    expect(screen.getByTestId("developer-ctl-deprecated-warning").textContent).toBe(
      expectedWarning,
    );
  });
});
