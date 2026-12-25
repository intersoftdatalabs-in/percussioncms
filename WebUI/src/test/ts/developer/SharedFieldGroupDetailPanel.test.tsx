/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as sharedFieldsApi from "../../../main/ts/api/developer/sharedFieldsApi";
import * as fieldRulesApi from "../../../main/ts/api/developer/contentTypeFieldRules";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SharedFieldGroupDetailPanel } from "../../../main/ts/developer/SharedFieldGroupDetailPanel";

vi.mock("../../../main/ts/api/developer/sharedFieldsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/sharedFieldsApi")
  >();
  return {
    ...actual,
    listSharedFieldGroups: vi.fn(),
    getSharedFieldGroupDetail: vi.fn(),
    createSharedFieldGroup: vi.fn(),
    updateSharedFieldGroup: vi.fn(),
    deleteSharedFieldGroup: vi.fn(),
    addSharedField: vi.fn(),
    deleteSharedField: vi.fn(),
    getSharedFieldControlProperties: vi.fn(),
    replaceSharedFieldControlProperties: vi.fn(),
    getSharedFieldUsage: vi.fn(),
  };
});

const getSharedFieldGroupDetail = sharedFieldsApi.getSharedFieldGroupDetail as ReturnType<
  typeof vi.fn
>;
const createSharedFieldGroup = sharedFieldsApi.createSharedFieldGroup as ReturnType<
  typeof vi.fn
>;
const updateSharedFieldGroup = sharedFieldsApi.updateSharedFieldGroup as ReturnType<
  typeof vi.fn
>;
const deleteSharedFieldGroup = sharedFieldsApi.deleteSharedFieldGroup as ReturnType<
  typeof vi.fn
>;
const addSharedField = sharedFieldsApi.addSharedField as ReturnType<typeof vi.fn>;
const deleteSharedField = sharedFieldsApi.deleteSharedField as ReturnType<typeof vi.fn>;
const getSharedFieldControlProperties =
  sharedFieldsApi.getSharedFieldControlProperties as ReturnType<typeof vi.fn>;
const replaceSharedFieldControlProperties =
  sharedFieldsApi.replaceSharedFieldControlProperties as ReturnType<typeof vi.fn>;
const getSharedFieldUsage = sharedFieldsApi.getSharedFieldUsage as ReturnType<
  typeof vi.fn
>;

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getSharedFieldRuleExpressions: vi.fn(),
    replaceSharedFieldRuleExpressions: vi.fn(),
  };
});

const getSharedFieldRuleExpressions =
  fieldRulesApi.getSharedFieldRuleExpressions as ReturnType<typeof vi.fn>;
const replaceSharedFieldRuleExpressions =
  fieldRulesApi.replaceSharedFieldRuleExpressions as ReturnType<typeof vi.fn>;

const sampleRuleExpressions = {
  fieldName: "rx_title",
  validation: [
    { type: "conditional", conditionals: [{ variable: "rx_title", operator: "<>", value: "orig" }] },
  ],
  visibility: [],
  inputTranslation: [],
  outputTranslation: [],
  applyWhen: [],
  applyWhenIfFieldEmpty: false,
  readOnlyRules: [],
};

const sampleDetail = {
  name: "shared",
  filename: "shared.xml",
  fields: [
    {
      name: "rx_title",
      dataType: "text",
      required: true,
      searchable: true,
      readOnly: false,
      occurrence: "required",
    },
  ],
  designGaps: [
    {
      code: "SF_SYSTEM_DEF_SEPARATE",
      message: "System def (global fields) is a separate catalog (Developer System Def)",
    },
  ],
};

describe("SharedFieldGroupDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getSharedFieldGroupDetail.mockReset();
    createSharedFieldGroup.mockReset();
    updateSharedFieldGroup.mockReset();
    deleteSharedFieldGroup.mockReset();
    addSharedField.mockReset();
    deleteSharedField.mockReset();
    getSharedFieldControlProperties.mockReset();
    replaceSharedFieldControlProperties.mockReset();
    getSharedFieldUsage.mockReset();
    getSharedFieldUsage.mockResolvedValue({ usedBy: [] });
    getSharedFieldRuleExpressions.mockReset();
    getSharedFieldRuleExpressions.mockResolvedValue(sampleRuleExpressions);
    replaceSharedFieldRuleExpressions.mockReset();
    replaceSharedFieldRuleExpressions.mockResolvedValue(sampleRuleExpressions);
    getSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
    });
    replaceSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "240" }],
    });
  });

  it("loads detail on success and supports back", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<SharedFieldGroupDetailPanel name="shared" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-title").textContent).toBe("shared");
    expect(screen.getByTestId("developer-sf-fields-table")).toBeTruthy();
    expect(screen.getByTestId("developer-sf-fields-table").querySelector('[data-sf-field="rx_title"]')).toBeTruthy();
    expect(screen.getByTestId("developer-sf-gaps")).toBeTruthy();
    expect(getSharedFieldGroupDetail).toHaveBeenCalledWith("shared");
    fireEvent.click(screen.getByTestId("developer-sf-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("lists the structured system-def gap without a stale SPA-editor claim", async () => {
    getSharedFieldGroupDetail.mockResolvedValue({
      ...sampleDetail,
      designGaps: [
        {
          code: "SF_SYSTEM_DEF_SEPARATE",
          message:
            "System def (global fields) is a separate catalog (Developer System Def)",
        },
      ],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-gaps")).toBeTruthy();
    });
    const gapsSection = screen.getByTestId("developer-sf-gaps");
    const gaps = gapsSection.textContent || "";
    expect(gaps).toContain("System def");
    expect(gaps).not.toContain("SPA shared-field editor");
    expect(gapsSection.querySelector('[data-gap-code="SF_SYSTEM_DEF_SEPARATE"]')).toBeTruthy();
    expect(screen.queryByTestId("developer-sf-fields-table")).toBeTruthy();
  });

  it("hides the gaps section when the detail carries no gaps", async () => {
    getSharedFieldGroupDetail.mockResolvedValue({ ...sampleDetail, designGaps: [] });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-fields-table")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-sf-gaps")).toBeNull();
  });

  it("shows empty fields section when detail has none", async () => {
    getSharedFieldGroupDetail.mockResolvedValue({
      ...sampleDetail,
      fields: [],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-fields-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-fields-empty").textContent).toBe(DEV_MSG.SF_NONE);
    expect(screen.queryByTestId("developer-sf-fields-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getSharedFieldGroupDetail.mockRejectedValue(new SessionRedirectError());
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-sf-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-sf-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getSharedFieldGroupDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      `${DEV_MSG.SF_DETAIL_ERROR} (500)`,
    );
  });

  it("shows 404 missing group via panelErrMsg", async () => {
    getSharedFieldGroupDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Shared field group not found" },
    });
    render(<SharedFieldGroupDetailPanel name="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toContain(
      DEV_MSG.SF_DETAIL_ERROR,
    );
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toContain(
      "Shared field group not found",
    );
    expect(screen.queryByTestId("developer-sf-save")).toBeNull();
  });

  it("shows 404 status when missing group has no body message", async () => {
    getSharedFieldGroupDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<SharedFieldGroupDetailPanel name="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      `${DEV_MSG.SF_DETAIL_ERROR} (404)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getSharedFieldGroupDetail.mockRejectedValue(new Error("network down"));
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      `${DEV_MSG.SF_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-sf-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getSharedFieldGroupDetail.mockRejectedValue("boom");
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      DEV_MSG.SF_DETAIL_ERROR,
    );
  });

  it("gates Continue on a valid name and shows save only on the file step", () => {
    render(<SharedFieldGroupDetailPanel name={null} onBack={() => undefined} />);
    // Save lives on the file step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-sf-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-sf-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "customShared" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-sf-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-sf-create-wizard-next")).toBeNull();
    expect((screen.getByTestId("developer-sf-save") as HTMLButtonElement).disabled).toBe(false);
    expect(createSharedFieldGroup).not.toHaveBeenCalled();
  });

  it("walks the wizard: name then file then back", () => {
    render(<SharedFieldGroupDetailPanel name={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-sf-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "customShared" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-create-wizard-next"));
    expect(screen.getByTestId("developer-sf-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-sf-filename")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-sf-create-wizard-prev"));
    expect(screen.getByTestId("developer-sf-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-sf-name")).toBeTruthy();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createSharedFieldGroup.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Shared field group already exists: shared" },
    });
    const onSaved = vi.fn();
    render(
      <SharedFieldGroupDetailPanel name={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "shared" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sf-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(createSharedFieldGroup).toHaveBeenCalled();
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toContain(
      DEV_MSG.SF_DUPLICATE,
    );
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toContain(
      "already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createSharedFieldGroup.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<SharedFieldGroupDetailPanel name={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "customShared" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sf-save"));
    fireEvent.click(screen.getByTestId("developer-sf-save"));
    expect(createSharedFieldGroup).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "customShared",
      filename: "customShared.xml",
      fields: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-editor-notice")).toBeTruthy();
    });
  });

  it("creates a group when the name is valid", async () => {
    createSharedFieldGroup.mockResolvedValue({
      name: "customShared",
      filename: "customShared.xml",
      fields: [],
    });
    const onSaved = vi.fn();
    render(
      <SharedFieldGroupDetailPanel name={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "customShared" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sf-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createSharedFieldGroup).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "customShared",
      }),
    );
    expect(screen.getByTestId("developer-sf-editor-notice").textContent).toBe(
      DEV_MSG.SF_SAVED,
    );
  });

  it("disables save in edit mode until a field changes", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect((screen.getByTestId("developer-sf-lock-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sf-filename"), {
      target: { value: "shared-renamed.xml" },
    });
    expect((screen.getByTestId("developer-sf-lock-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("saves filename changes on an existing group", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    updateSharedFieldGroup.mockResolvedValue({
      ...sampleDetail,
      filename: "shared-renamed.xml",
    });
    const onSaved = vi.fn();
    render(
      <SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-filename")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-filename"), {
      target: { value: "shared-renamed.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateSharedFieldGroup).toHaveBeenCalledWith(
      "shared",
      expect.objectContaining({ name: "shared", filename: "shared-renamed.xml" }),
    );
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    deleteSharedFieldGroup.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <SharedFieldGroupDetailPanel
        name="shared"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-sf-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteSharedFieldGroup).toHaveBeenCalledWith("shared");
  });

  it("does not show delete on create", () => {
    render(<SharedFieldGroupDetailPanel name={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-sf-delete")).toBeNull();
  });

  it("disables add until the nested field name is valid", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-add-btn")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    const add = screen.getByTestId("developer-sf-add-btn") as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sf-new-name"), {
      target: { value: "1bad" },
    });
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sf-new-name"), {
      target: { value: "rx_note" },
    });
    expect(add.disabled).toBe(false);
  });

  it("adds a nested field and lists it", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    addSharedField.mockResolvedValue({
      ...sampleDetail,
      fields: [
        ...sampleDetail.fields,
        { name: "rx_note", dataType: "text", occurrence: "optional" },
      ],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-new-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-new-name"), {
      target: { value: "rx_note" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-add-btn"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-sf-fields-table").querySelector('[data-sf-field="rx_note"]'),
      ).toBeTruthy();
    });
    expect(addSharedField).toHaveBeenCalledWith("shared", {
      name: "rx_note",
      dataType: "text",
      occurrence: "optional",
    });
    expect(screen.getByTestId("developer-sf-editor-notice").textContent).toBe(DEV_MSG.SF_ADDED);
  });

  it("surfaces 409 duplicate nested field name", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    addSharedField.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Shared field already exists: rx_title" },
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-new-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-new-name"), {
      target: { value: "rx_title" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-add-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toContain(
      DEV_MSG.SF_FIELD_DUPLICATE,
    );
  });

  it("deletes a nested field after confirm", async () => {
    getSharedFieldGroupDetail
      .mockResolvedValueOnce(sampleDetail)
      .mockResolvedValueOnce({ ...sampleDetail, fields: [] });
    deleteSharedField.mockResolvedValue(undefined);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-field-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-sf-field-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-fields-empty")).toBeTruthy();
    });
    expect(deleteSharedField).toHaveBeenCalledWith("shared", "rx_title");
    expect(screen.getByTestId("developer-sf-editor-notice").textContent).toBe(
      DEV_MSG.SF_FIELD_DELETED,
    );
  });

  it("drops the field from the table when re-fetch fails after delete", async () => {
    getSharedFieldGroupDetail
      .mockResolvedValueOnce(sampleDetail)
      .mockRejectedValueOnce({
        status: 500,
        statusText: "Server Error",
        body: { message: "reload failed" },
      });
    deleteSharedField.mockResolvedValue(undefined);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-field-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-sf-field-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(deleteSharedField).toHaveBeenCalledWith("shared", "rx_title");
    expect(screen.getByTestId("developer-sf-fields-empty")).toBeTruthy();
    expect(screen.queryByTestId("developer-sf-fields-table")).toBeNull();
  });

  it("loads and saves a control property without sending choices", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-cp-value-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(getSharedFieldControlProperties).toHaveBeenCalledWith("shared", "rx_title");
    fireEvent.change(screen.getByTestId("developer-sf-cp-value-0"), {
      target: { value: "240" },
    });
    const save = screen.getByTestId("developer-sf-cp-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-editor-notice")).toBeTruthy();
    });
    expect(replaceSharedFieldControlProperties).toHaveBeenCalledWith("shared", "rx_title", {
      properties: [{ name: "height", value: "240" }],
    });
    expect(screen.getByTestId("developer-sf-editor-notice").textContent).toBe(
      DEV_MSG.SF_CONTROL_PROPS_SAVED,
    );
  });

  it("sends choices type none when the catalog is cleared", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
      choices: { type: "local", entries: [{ value: "a", label: "A" }] },
    });
    replaceSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    // Wait until the catalog is loaded and unlocked so canSaveControl sees choicesDirty after clearing.
    await waitFor(() => {
      const typeSelect = screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement;
      expect(typeSelect.disabled).toBe(false);
      expect(typeSelect.value).toBe("local");
      expect(screen.getByTestId("developer-ct-ch-entry-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), {
      target: { value: "none" },
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-sf-cp-save") as HTMLButtonElement).disabled).toBe(
        false,
      );
    });
    fireEvent.click(screen.getByTestId("developer-sf-cp-save"));
    await waitFor(() => {
      expect(replaceSharedFieldControlProperties).toHaveBeenCalled();
    });
    expect(replaceSharedFieldControlProperties).toHaveBeenCalledWith("shared", "rx_title", {
      properties: [{ name: "height", value: "200" }],
      choices: { type: "none" },
    });
  });

  it("blocks group save when the choice catalog payload is invalid", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
      choices: { type: "global", globalId: 7 },
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    await waitFor(() => {
      const typeSelect = screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement;
      expect(typeSelect.disabled).toBe(false);
      expect(typeSelect.value).toBe("global");
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), {
      target: { value: "local" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      DEV_MSG.CT_CHOICES_INVALID_LOCAL,
    );
    expect(updateSharedFieldGroup).not.toHaveBeenCalled();
    expect(replaceSharedFieldControlProperties).not.toHaveBeenCalled();
  });

  it("blocks control-properties save when the choice catalog payload is invalid", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldControlProperties.mockResolvedValue({
      fieldName: "rx_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
      choices: { type: "global", globalId: 7 },
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    await waitFor(() => {
      const typeSelect = screen.getByTestId("developer-ct-ch-type") as HTMLSelectElement;
      expect(typeSelect.disabled).toBe(false);
      expect(typeSelect.value).toBe("global");
    });
    fireEvent.change(screen.getByTestId("developer-ct-ch-type"), {
      target: { value: "local" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-cp-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-detail-error").textContent).toBe(
      DEV_MSG.CT_CHOICES_INVALID_LOCAL,
    );
    expect(replaceSharedFieldControlProperties).not.toHaveBeenCalled();
  });

  it("lists content types using the selected field", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldUsage.mockResolvedValue({
      groupName: "shared",
      fieldName: "rx_title",
      usedBy: [{ contentTypeName: "percPage", contentTypeId: 311 }],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-usage-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(getSharedFieldUsage).toHaveBeenCalledWith("shared", "rx_title");
    expect(screen.getByTestId("developer-sf-usage-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-sf-usage-row-0").textContent).toContain("percPage");
  });

  it("shows the empty where-used state when no content type includes the field", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldUsage.mockResolvedValue({
      groupName: "shared",
      fieldName: "rx_title",
      usedBy: [],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-usage-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(screen.getByTestId("developer-sf-usage-empty").textContent).toBe(
      DEV_MSG.SF_USAGE_EMPTY,
    );
  });

  it("shows the where-used error without hiding the fields table", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    getSharedFieldUsage.mockRejectedValue(new Error("store down"));
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-usage-error")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(screen.getByTestId("developer-sf-fields-table")).toBeTruthy();
  });
  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-name")).toBeDisabled();
    expect(screen.getByTestId("developer-sf-filename")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(screen.getByTestId("developer-sf-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-sf-filename")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sf-lock-icon"));
    expect(screen.getByTestId("developer-sf-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-sf-filename"), {
      target: { value: "temp-shared.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-cancel"));
    expect(screen.getByTestId("developer-sf-filename")).toHaveValue("shared.xml");
    expect(screen.getByTestId("developer-sf-name")).toBeDisabled();
    expect(screen.getByTestId("developer-sf-filename")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    updateSharedFieldGroup
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleDetail, filename: "rx_shared_v2.xml" });

    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-filename"), {
      target: { value: "rx_shared_v2.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sf-lock-retry"));
    expect(screen.getByTestId("developer-sf-filename")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));
    await waitFor(() => {
      expect(updateSharedFieldGroup).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-sf-filename")).toBeDisabled();
  });

  it("gates field rule expressions behind Edit and saves them with the lock Save", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-fr-validation")).toBeTruthy();
    });
    await waitFor(() => {
      expect((screen.getByTestId("developer-sf-fr-validation") as HTMLTextAreaElement).value).toBe(
        "rx_title <> orig",
      );
    });
    const validation = screen.getByTestId("developer-sf-fr-validation") as HTMLTextAreaElement;
    expect(validation.disabled).toBe(true);
    expect(getSharedFieldRuleExpressions).toHaveBeenCalledWith("shared", "rx_title");

    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(validation.disabled).toBe(false);
    fireEvent.change(validation, { target: { value: 'rx_title <> "changed"' } });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-sf-lock-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));
    await waitFor(() => {
      expect(replaceSharedFieldRuleExpressions).toHaveBeenCalledWith(
        "shared",
        "rx_title",
        expect.objectContaining({
          validation: [
            {
              type: "conditional",
              conditionals: [{ variable: "rx_title", operator: "<>", value: "changed" }],
            },
          ],
        }),
      );
    });
    expect(updateSharedFieldGroup).not.toHaveBeenCalled();
  });

  it("resets field rule expression drafts on Cancel", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-sf-fr-validation") as HTMLTextAreaElement).value).toBe(
        "rx_title <> orig",
      );
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    const validation = screen.getByTestId("developer-sf-fr-validation") as HTMLTextAreaElement;
    fireEvent.change(validation, { target: { value: 'rx_title <> "temp"' } });
    fireEvent.click(screen.getByTestId("developer-sf-lock-cancel"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-sf-fr-validation") as HTMLTextAreaElement).value).toBe(
        "rx_title <> orig",
      );
    });
    expect(replaceSharedFieldRuleExpressions).not.toHaveBeenCalled();
  });

  it("uses updated group name for control properties save after rename (#8056)", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    updateSharedFieldGroup.mockResolvedValue({ ...sampleDetail, name: "shared_renamed" });

    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-cp-value-0")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-name"), {
      target: { value: "shared_renamed" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-cp-value-0"), {
      target: { value: "240" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-save"));

    await waitFor(() => {
      expect(replaceSharedFieldControlProperties).toHaveBeenCalledWith(
        "shared_renamed",
        "rx_title",
        {
          properties: [{ name: "height", value: "240" }],
        },
      );
    });
    expect(updateSharedFieldGroup).toHaveBeenCalledWith(
      "shared",
      expect.objectContaining({ name: "shared_renamed" }),
    );
  });

  it("edits and saves shared field properties with the lock Save and reloads", async () => {
    const initialDetail = {
      ...sampleDetail,
      fields: [
        {
          ...sampleDetail.fields[0],
          label: "rx_title:",
          control: "sys_EditBox",
          storageSize: "50",
          mimeTypeMode: "default",
        },
      ],
    };
    const savedDetail = {
      ...sampleDetail,
      fields: [
        {
          ...sampleDetail.fields[0],
          label: "QA Label:",
          control: "sys_TextArea",
          storageSize: "50",
          defaultValue: "hello",
          mimeTypeMode: "fromSelection",
          mimeTypeValue: "text/html",
          mnemonic: "N",
          errorLabel: "QA Error",
          showInPreview: true,
          showClearBinary: true,
          includeInMultiFieldQuery: true,
          visibleToGlobalQuery: true,
          enableTransformation: true,
          tokenizeSearchContent: true,
        },
      ],
    };
    getSharedFieldGroupDetail
      .mockResolvedValueOnce(initialDetail)
      .mockResolvedValueOnce(savedDetail);
    updateSharedFieldGroup.mockResolvedValue(savedDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-fp-label")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sf-fp-label") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-sf-fp-storage-size") as HTMLInputElement).value).toBe(
      "50",
    );

    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect((screen.getByTestId("developer-sf-fp-label") as HTMLInputElement).disabled).toBe(false);
    fireEvent.change(screen.getByTestId("developer-sf-fp-label"), {
      target: { value: "QA Label" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-control"), {
      target: { value: "sys_TextArea" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-default-value"), {
      target: { value: "hello" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-mime-mode"), {
      target: { value: "fromSelection" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-mime-value"), {
      target: { value: "text/html" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-mnemonic"), {
      target: { value: "N" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-fp-error-label"), {
      target: { value: "QA Error" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-fp-show-preview"));
    fireEvent.click(screen.getByTestId("developer-sf-fp-show-clear-binary"));
    fireEvent.click(screen.getByTestId("developer-sf-fp-multi-field-query"));
    fireEvent.click(screen.getByTestId("developer-sf-fp-enable-transformation"));
    fireEvent.click(screen.getByTestId("developer-sf-fp-tokenize-search"));
    const save = screen.getByTestId("developer-sf-lock-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(updateSharedFieldGroup).toHaveBeenCalledWith(
        "shared",
        expect.objectContaining({
          name: "shared",
          filename: "shared.xml",
          fields: [
            {
              name: "rx_title",
              label: "QA Label",
              control: "sys_TextArea",
              defaultValue: "hello",
              mimeTypeMode: "fromSelection",
              mimeTypeValue: "text/html",
              mnemonic: "N",
              errorLabel: "QA Error",
              showInPreview: true,
              showClearBinary: true,
              includeInMultiFieldQuery: true,
              visibleToGlobalQuery: true,
              enableTransformation: true,
              tokenizeSearchContent: true,
            },
          ],
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-editor-notice").textContent).toBe(
        DEV_MSG.LOCK_SAVED_LOCAL,
      );
    });
  });

  it("sends supplied label, control, and storage size when adding a shared field", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    addSharedField.mockResolvedValue({
      ...sampleDetail,
      fields: [
        ...sampleDetail.fields,
        {
          name: "rx_note",
          dataType: "text",
          occurrence: "optional",
          label: "Note:",
          control: "sys_TextArea",
          storageSize: "255",
        },
      ],
    });
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-new-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sf-new-name"), {
      target: { value: "rx_note" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-new-label"), {
      target: { value: "Note" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-new-control"), {
      target: { value: "sys_TextArea" },
    });
    fireEvent.change(screen.getByTestId("developer-sf-new-storage-size"), {
      target: { value: "255" },
    });
    fireEvent.click(screen.getByTestId("developer-sf-add-btn"));
    await waitFor(() => {
      expect(addSharedField).toHaveBeenCalledWith("shared", {
        name: "rx_note",
        dataType: "text",
        occurrence: "optional",
        label: "Note",
        control: "sys_TextArea",
        storageSize: "255",
      });
    });
  });

  it("pins client-only localEditMode: /services/sharedfields has no lock endpoint (#9072)", async () => {
    getSharedFieldGroupDetail.mockResolvedValue(sampleDetail);
    render(<SharedFieldGroupDetailPanel name="shared" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sf-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sf-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-sf-lock-edit"));
    expect(screen.getByTestId("developer-sf-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-sf-lock-icon"));
    expect(screen.getByTestId("developer-sf-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
