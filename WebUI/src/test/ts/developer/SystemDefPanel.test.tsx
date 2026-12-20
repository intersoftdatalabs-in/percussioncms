/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React from "react";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as systemDefApi from "../../../main/ts/api/developer/systemDefApi";
import * as fieldRulesApi from "../../../main/ts/api/developer/contentTypeFieldRules";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SystemDefPanel } from "../../../main/ts/developer/SystemDefPanel";

vi.mock("../../../main/ts/api/developer/systemDefApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/systemDefApi")
  >();
  return {
    ...actual,
    getSystemDef: vi.fn(),
    updateSystemDef: vi.fn(),
    addSystemDefField: vi.fn(),
    deleteSystemDefField: vi.fn(),
    getSystemDefFieldControlProperties: vi.fn(),
    replaceSystemDefFieldControlProperties: vi.fn(),
    getSystemDefStylesheets: vi.fn(),
    replaceSystemDefStylesheets: vi.fn(),
    getSystemDefApplicationFlow: vi.fn(),
    replaceSystemDefApplicationFlow: vi.fn(),
  };
});

const getMock = vi.mocked(systemDefApi.getSystemDef);
const updateMock = vi.mocked(systemDefApi.updateSystemDef);
const addMock = vi.mocked(systemDefApi.addSystemDefField);
const deleteMock = vi.mocked(systemDefApi.deleteSystemDefField);
const getCpMock = vi.mocked(systemDefApi.getSystemDefFieldControlProperties);
const replaceCpMock = vi.mocked(systemDefApi.replaceSystemDefFieldControlProperties);
const getSsMock = vi.mocked(systemDefApi.getSystemDefStylesheets);
const replaceSsMock = vi.mocked(systemDefApi.replaceSystemDefStylesheets);
const getAfMock = vi.mocked(systemDefApi.getSystemDefApplicationFlow);
const replaceAfMock = vi.mocked(systemDefApi.replaceSystemDefApplicationFlow);

vi.mock("../../../main/ts/api/developer/contentTypeFieldRules", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypeFieldRules")>();
  return {
    ...actual,
    getSystemDefFieldRuleExpressions: vi.fn(),
    replaceSystemDefFieldRuleExpressions: vi.fn(),
  };
});

const getFieldRulesMock = vi.mocked(fieldRulesApi.getSystemDefFieldRuleExpressions);
const replaceFieldRulesMock = vi.mocked(fieldRulesApi.replaceSystemDefFieldRuleExpressions);

const sampleFieldRules = {
  fieldName: "sys_title",
  validation: [
    { type: "conditional", conditionals: [{ variable: "sys_title", operator: "<>", value: "orig" }] },
  ],
  visibility: [],
  inputTranslation: [],
  outputTranslation: [],
  applyWhen: [],
  applyWhenIfFieldEmpty: false,
  readOnlyRules: [],
};

const sampleDetail = {
  fieldCount: 1,
  cacheTimeoutMinutes: 15,
  fields: [
    {
      name: "sys_title",
      dataType: "text",
      required: true,
      searchable: true,
      readOnly: false,
      occurrence: "required",
    },
  ],
  designGaps: [
    {
      code: "SYS_SHARED_FIELDS_SEPARATE",
      message: "Shared field groups are a separate catalog (Developer Shared Fields)",
    },
  ],
};

describe("SystemDefPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getMock.mockReset();
    updateMock.mockReset();
    addMock.mockReset();
    deleteMock.mockReset();
    getCpMock.mockReset();
    replaceCpMock.mockReset();
    getSsMock.mockReset();
    replaceSsMock.mockReset();
    getAfMock.mockReset();
    replaceAfMock.mockReset();
    getFieldRulesMock.mockReset();
    getFieldRulesMock.mockResolvedValue(sampleFieldRules);
    replaceFieldRulesMock.mockReset();
    replaceFieldRulesMock.mockResolvedValue(sampleFieldRules);
    getCpMock.mockResolvedValue({
      fieldName: "sys_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "200" }],
    });
    replaceCpMock.mockResolvedValue({
      fieldName: "sys_title",
      control: "sys_EditBox",
      properties: [{ name: "height", value: "240" }],
    });
    getSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
        },
      ],
    });
    replaceSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/contentEdit.xsl",
        },
      ],
    });
    getAfMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_cx/mainpage.html",
        },
      ],
    });
    replaceAfMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_action/checkoutedit.xml",
        },
      ],
    });
  });

  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders system field catalog when load succeeds", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-fields-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-fields-table").querySelector('[data-sys-field="sys_title"]')).toBeTruthy();
    const gaps = screen.getByTestId("developer-sys-gaps");
    expect(gaps.textContent).toContain("Shared field groups are a separate catalog");
    expect(gaps.querySelector('[data-gap-code="SYS_SHARED_FIELDS_SEPARATE"]')).toBeTruthy();
    expect(screen.getByTestId("developer-sys-add")).toBeTruthy();
    expect((screen.getByTestId("developer-sys-save") as HTMLButtonElement).disabled).toBe(true);
  });

  it("shows empty state when no fields", async () => {
    getMock.mockResolvedValue({ fieldCount: 0, fields: [], designGaps: [] });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-empty")).toBeTruthy();
    });
  });

  it("loads and saves per-field rule expressions", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-sys-fr-validation") as HTMLTextAreaElement).value).toBe(
        "sys_title <> orig",
      );
    });
    expect(getFieldRulesMock).toHaveBeenCalledWith("sys_title");
    const save = screen.getByTestId("developer-sys-fr-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("developer-sys-fr-validation"), {
      target: { value: 'sys_title <> "changed"' },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-sys-fr-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("developer-sys-fr-save"));
    await waitFor(() => {
      expect(replaceFieldRulesMock).toHaveBeenCalledWith(
        "sys_title",
        expect.objectContaining({
          validation: [
            {
              type: "conditional",
              conditionals: [{ variable: "sys_title", operator: "<>", value: "changed" }],
            },
          ],
        }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice").textContent).toBe(
        DEV_MSG.SYS_FIELD_RULES_SAVED,
      );
    });
  });

  it("disables field rule editing while busy", async () => {
    let resolveUpdate: (value: typeof sampleDetail) => void = () => undefined;
    updateMock.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveUpdate = resolve;
        }),
    );
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-sys-fr-validation") as HTMLTextAreaElement).value).toBe(
        "sys_title <> orig",
      );
    });
    fireEvent.click(screen.getByTestId("developer-sys-searchable"));
    fireEvent.click(screen.getByTestId("developer-sys-save"));
    await waitFor(() => {
      expect((screen.getByTestId("developer-sys-fr-validation") as HTMLTextAreaElement).disabled).toBe(
        true,
      );
    });
    resolveUpdate({ ...sampleDetail, designGaps: [] });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getMock.mockRejectedValue(new SessionRedirectError());
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-sys-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getMock.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-error").textContent).toBe(
      `${DEV_MSG.SYS_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getMock.mockRejectedValue(new Error("network down"));
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-error").textContent).toBe(
      `${DEV_MSG.SYS_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-sys-fields-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getMock.mockRejectedValue("boom");
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-error").textContent).toBe(DEV_MSG.SYS_ERROR);
  });

  it("disables add until the field name is valid", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-add-btn")).toBeTruthy();
    });
    const add = screen.getByTestId("developer-sys-add-btn") as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "1bad" },
    });
    expect(add.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "qa_note" },
    });
    expect(add.disabled).toBe(false);
  });

  it("surfaces invalid name 400 on add", async () => {
    getMock.mockResolvedValue(sampleDetail);
    addMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name must start with a letter" },
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-add-btn")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "qa_note" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-add-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-write-error")).toBeTruthy();
    });
    expect(addMock).toHaveBeenCalled();
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      DEV_MSG.SYS_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      "name must start with a letter",
    );
  });

  it("surfaces duplicate 409 on add", async () => {
    getMock.mockResolvedValue(sampleDetail);
    addMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "A field with that name already exists" },
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-add-btn")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "sys_title" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-add-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-write-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      DEV_MSG.SYS_DUPLICATE,
    );
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      "already exists",
    );
  });

  it("surfaces lock 409 on save", async () => {
    getMock.mockResolvedValue(sampleDetail);
    updateMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Could not save system definition; locked by Admin" },
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-searchable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-searchable"));
    const save = screen.getByTestId("developer-sys-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-write-error")).toBeTruthy();
    });
    expect(updateMock).toHaveBeenCalled();
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      DEV_MSG.SYS_LOCK,
    );
  });

  it("does not report a non-lock 409 on save as locked by another user", async () => {
    getMock.mockResolvedValue(sampleDetail);
    updateMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Field not found: sys_missing" },
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-searchable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-searchable"));
    fireEvent.click(screen.getByTestId("developer-sys-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-write-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-write-error").textContent).toContain(
      DEV_MSG.SYS_SAVE_ERROR,
    );
    expect(screen.getByTestId("developer-sys-write-error").textContent).not.toContain(
      DEV_MSG.SYS_LOCK,
    );
  });

  it("prefers server required over occurrence when they disagree", async () => {
    getMock.mockResolvedValue({
      fieldCount: 1,
      fields: [
        {
          name: "sys_title",
          dataType: "text",
          required: true,
          searchable: true,
          occurrence: "optional",
        },
      ],
      designGaps: [],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-required")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-required").textContent).toBe(DEV_MSG.YES);
  });

  it("saves dirty searchable patch then shows notice", async () => {
    getMock.mockResolvedValue(sampleDetail);
    updateMock.mockResolvedValue({
      ...sampleDetail,
      fields: [{ ...sampleDetail.fields[0], searchable: false }],
      designGaps: [],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-searchable")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-searchable"));
    fireEvent.click(screen.getByTestId("developer-sys-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice")).toBeTruthy();
    });
    expect(updateMock).toHaveBeenCalledWith({
      fields: [{ name: "sys_title", searchable: false, occurrence: "required" }],
    });
    expect(screen.getByTestId("developer-sys-notice").textContent).toBe(DEV_MSG.SYS_SAVED);
  });

  it("adds a field and lists it in the catalog", async () => {
    getMock.mockResolvedValue(sampleDetail);
    addMock.mockResolvedValue({
      fieldCount: 2,
      fields: [
        ...sampleDetail.fields,
        { name: "qa_note", dataType: "text", searchable: true, required: false },
      ],
      designGaps: [],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-new-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "qa_note" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-add-btn"));
    await waitFor(() => {
      expect(
        screen.getByTestId("developer-sys-fields-table").querySelector('[data-sys-field="qa_note"]'),
      ).toBeTruthy();
    });
    expect(addMock).toHaveBeenCalledWith({
      name: "qa_note",
      dataType: "text",
      searchable: true,
      required: false,
    });
    expect(screen.getByTestId("developer-sys-notice").textContent).toBe(DEV_MSG.SYS_ADDED);
  });

  it("deletes a field after confirm", async () => {
    getMock.mockResolvedValue(sampleDetail);
    deleteMock.mockResolvedValue(undefined);
    getMock.mockResolvedValueOnce(sampleDetail).mockResolvedValueOnce({
      fieldCount: 0,
      fields: [],
      designGaps: [],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-empty")).toBeTruthy();
    });
    expect(deleteMock).toHaveBeenCalledWith("sys_title");
  });

  it("loads and saves a control property value", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-cp-value-0")).toBeTruthy();
    });
    expect(getCpMock).toHaveBeenCalledWith("sys_title");
    fireEvent.change(screen.getByTestId("developer-sys-cp-value-0"), {
      target: { value: "240" },
    });
    const save = screen.getByTestId("developer-sys-cp-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice")).toBeTruthy();
    });
    expect(replaceCpMock).toHaveBeenCalledWith("sys_title", {
      properties: [{ name: "height", value: "240" }],
    });
    expect(screen.getByTestId("developer-sys-notice").textContent).toBe(
      DEV_MSG.SYS_CONTROL_PROPS_SAVED,
    );
  });

  it("loads and saves a stylesheet href", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-href-0")).toBeTruthy();
    });
    expect(getSsMock).toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("developer-sys-ss-href-0"), {
      target: { value: "file:../sys_resources/stylesheets/contentEdit.xsl" },
    });
    const save = screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice")).toBeTruthy();
    });
    expect(replaceSsMock).toHaveBeenCalledWith({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/contentEdit.xsl",
        },
      ],
    });
    expect(screen.getByTestId("developer-sys-notice").textContent).toBe(DEV_MSG.SYS_SS_SAVED);
  });

  it("adds a command handler then enables save", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-add")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-add-name"), {
      target: { value: "qa4452" },
    });
    const add = screen.getByTestId("developer-sys-ss-add") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    const save = screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    expect(screen.getByTestId("developer-sys-ss-href-1")).toBeTruthy();
  });

  it("loads and saves an application-flow href", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-af-href-0")).toBeTruthy();
    });
    expect(getAfMock).toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("developer-sys-af-href-0"), {
      target: { value: "../sys_action/checkoutedit.xml" },
    });
    const save = screen.getByTestId("developer-sys-af-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice")).toBeTruthy();
    });
    expect(replaceAfMock).toHaveBeenCalledWith({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_action/checkoutedit.xml",
        },
      ],
    });
    expect(screen.getByTestId("developer-sys-notice").textContent).toBe(DEV_MSG.SYS_AF_SAVED);
  });

  it("expands and edits conditional stylesheets with add, reorder, remove, and save", async () => {
    getMock.mockResolvedValue(sampleDetail);
    const baseHandlers = [
      {
        commandHandler: "preview",
        href: "file:../sys_resources/stylesheets/activeEdit.xsl",
        conditionals: [
          {
            href: "file:../sys_resources/stylesheets/revisionEdit.xsl",
            conditions: [
              {
                variable: "sys_view",
                operator: "=",
                value: "sys_All",
                booleanOperator: "OR",
              },
              {
                variable: "sys_view",
                operator: "=",
                value: "sys_Content",
                booleanOperator: "AND",
              },
            ],
          },
          {
            href: "file:../sys_resources/stylesheets/auditTrail.xsl",
            conditions: [
              {
                variable: "sys_userview",
                operator: "=",
                value: "sys_Revisions",
                booleanOperator: "AND",
              },
            ],
          },
        ],
      },
    ];
    getSsMock.mockResolvedValue({ handlers: baseHandlers });
    replaceSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
          conditionals: baseHandlers[0].conditionals,
        },
      ],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-cond-toggle-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sys-ss-cond-0").textContent).toBe("2");
    const toggle = screen.getByTestId("developer-sys-ss-cond-toggle-0");
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("developer-sys-ss-cond-table-0")).toBeTruthy();
    expect(
      (screen.getByTestId("developer-sys-ss-cond-href-0-0") as HTMLInputElement).value,
    ).toBe("file:../sys_resources/stylesheets/revisionEdit.xsl");
    expect(
      (screen.getByTestId("developer-sys-ss-cond-var-0-0-0") as HTMLInputElement).value,
    ).toBe("sys_view");
    expect(
      (screen.getByTestId("developer-sys-ss-cond-op-0-0-0") as HTMLInputElement).value,
    ).toBe("=");
    expect(
      (screen.getByTestId("developer-sys-ss-cond-val-0-0-0") as HTMLInputElement).value,
    ).toBe("sys_All");
    expect(
      (screen.getByTestId("developer-sys-ss-cond-bool-0-0-0") as HTMLSelectElement).value,
    ).toBe("OR");

    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-href-0-0"), {
      target: { value: "file:../sys_resources/stylesheets/contentEdit.xsl" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-val-0-0-0"), {
      target: { value: "sys_Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-clause-add-0-0"));
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-var-0-0-2"), {
      target: { value: "sys_userview" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-op-0-0-2"), {
      target: { value: "LIKE" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-val-0-0-2"), {
      target: { value: "sys_Hidden%" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-add-0"));
    expect(screen.getByTestId("developer-sys-ss-cond-row-0-2")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-href-0-2"), {
      target: { value: "file:../rx_resources/stylesheets/qaFirst.xsl" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-var-0-2-0"), {
      target: { value: "sys_view" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-val-0-2-0"), {
      target: { value: "sys_New" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-up-0-2"));
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-remove-0-2"));
    const save = screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice")).toBeTruthy();
    });
    expect(replaceSsMock).toHaveBeenCalledWith({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
          conditionals: [
            {
              href: "file:../sys_resources/stylesheets/contentEdit.xsl",
              conditions: [
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_Edited",
                  booleanOperator: "OR",
                },
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_Content",
                  booleanOperator: "AND",
                },
                {
                  variable: "sys_userview",
                  operator: "LIKE",
                  value: "sys_Hidden%",
                  booleanOperator: "AND",
                },
              ],
            },
            {
              href: "file:../rx_resources/stylesheets/qaFirst.xsl",
              conditions: [
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_New",
                  booleanOperator: "AND",
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it("omits unchanged conditionals on stylesheet href-only save", async () => {
    getMock.mockResolvedValue(sampleDetail);
    getSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
          conditionals: [
            {
              href: "file:../sys_resources/stylesheets/revisionEdit.xsl",
              conditions: [
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_All",
                  booleanOperator: "AND",
                },
              ],
            },
          ],
        },
      ],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-href-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-ss-href-0"), {
      target: { value: "file:../sys_resources/stylesheets/contentEdit.xsl" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-save"));
    await waitFor(() => {
      expect(replaceSsMock).toHaveBeenCalled();
    });
    const payload = replaceSsMock.mock.calls[0][0];
    expect(payload).toEqual({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/contentEdit.xsl",
        },
      ],
    });
    expect("conditionals" in payload.handlers[0]).toBe(false);
  });

  it("compares conditionals by handler name after removing an earlier handler", async () => {
    getMock.mockResolvedValue(sampleDetail);
    getSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "alpha",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
        },
        {
          commandHandler: "beta",
          href: "file:../sys_resources/stylesheets/singleFieldEdit.xsl",
          conditionals: [
            {
              href: "file:../sys_resources/stylesheets/contentEdit.xsl",
              conditions: [
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_All",
                  booleanOperator: "AND",
                },
              ],
            },
          ],
        },
      ],
    });
    replaceSsMock.mockResolvedValue({ handlers: [] });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-remove-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-remove-0"));
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-toggle-0"));
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-remove-0-0"));
    const save = screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(replaceSsMock).toHaveBeenCalled();
    });
    expect(replaceSsMock).toHaveBeenCalledWith({
      handlers: [
        {
          commandHandler: "beta",
          href: "file:../sys_resources/stylesheets/singleFieldEdit.xsl",
          conditionals: [],
        },
      ],
    });
  });

  it("disables stylesheet save when a conditional is invalid", async () => {
    getMock.mockResolvedValue(sampleDetail);
    getSsMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "preview",
          href: "file:../sys_resources/stylesheets/activeEdit.xsl",
        },
      ],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-ss-cond-toggle-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-toggle-0"));
    fireEvent.click(screen.getByTestId("developer-sys-ss-cond-add-0"));
    expect(screen.getByTestId("developer-sys-ss-cond-invalid-0")).toBeTruthy();
    expect((screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.change(screen.getByTestId("developer-sys-ss-cond-var-0-0-0"), {
      target: { value: "sys_view" },
    });
    expect((screen.getByTestId("developer-sys-ss-save") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("expands and edits conditional application-flow redirects", async () => {
    getMock.mockResolvedValue(sampleDetail);
    getAfMock.mockResolvedValue({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_cx/mainpage.html",
          conditionals: [
            {
              href: "../sys_action/checkoutedit.xml",
              conditions: [
                {
                  variable: "sys_relationshiptype",
                  operator: "=",
                  value: "NewCopy",
                  booleanOperator: "OR",
                },
                {
                  variable: "sys_relationshiptype",
                  operator: "=",
                  value: "PromotableVersion",
                  booleanOperator: "AND",
                },
              ],
            },
          ],
        },
      ],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-af-cond-toggle-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sys-af-cond-toggle-0"));
    expect(screen.getByTestId("developer-sys-af-cond-table-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-sys-af-cond-href-0-0"), {
      target: { value: "../sys_action/other.xml" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-af-cond-val-0-0-0"), {
      target: { value: "Translation" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-af-cond-clause-remove-0-0-1"));
    fireEvent.click(screen.getByTestId("developer-sys-af-cond-add-0"));
    fireEvent.change(screen.getByTestId("developer-sys-af-cond-href-0-1"), {
      target: { value: "../sys_action/checkoutedit.xml" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-af-cond-var-0-1-0"), {
      target: { value: "sys_view" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-af-cond-val-0-1-0"), {
      target: { value: "sys_All" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-af-cond-up-0-1"));
    fireEvent.click(screen.getByTestId("developer-sys-af-save"));
    await waitFor(() => {
      expect(replaceAfMock).toHaveBeenCalled();
    });
    expect(replaceAfMock).toHaveBeenCalledWith({
      handlers: [
        {
          commandHandler: "relate",
          href: "../sys_cx/mainpage.html",
          conditionals: [
            {
              href: "../sys_action/checkoutedit.xml",
              conditions: [
                {
                  variable: "sys_view",
                  operator: "=",
                  value: "sys_All",
                  booleanOperator: "AND",
                },
              ],
            },
            {
              href: "../sys_action/other.xml",
              conditions: [
                {
                  variable: "sys_relationshiptype",
                  operator: "=",
                  value: "Translation",
                  booleanOperator: "OR",
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it("adds an application-flow handler then enables save", async () => {
    getMock.mockResolvedValue(sampleDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-af-add")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-af-add-name"), {
      target: { value: "qa4453" },
    });
    const add = screen.getByTestId("developer-sys-af-add") as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    const save = screen.getByTestId("developer-sys-af-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    expect(screen.getByTestId("developer-sys-af-href-1")).toBeTruthy();
  });

  it("edits and saves system field properties with storage size read-only", async () => {
    const initialDetail = {
      fieldCount: 1,
      cacheTimeoutMinutes: 15,
      fields: [
        {
          ...sampleDetail.fields[0],
          label: "sys_title:",
          control: "sys_EditBox",
          storageSize: "50",
          mimeTypeMode: "default",
        },
      ],
      designGaps: [],
    };
    const savedDetail = {
      fieldCount: 1,
      cacheTimeoutMinutes: 15,
      fields: [
        {
          ...initialDetail.fields[0],
          label: "QA Label:",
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
      designGaps: [],
    };
    getMock.mockResolvedValue(initialDetail);
    updateMock.mockResolvedValue(savedDetail);
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-fp-label")).toBeTruthy();
    });
    const storage = screen.getByTestId("developer-sys-fp-storage-size") as HTMLInputElement;
    expect(storage.value).toBe("50");
    expect(storage.disabled).toBe(true);

    fireEvent.change(screen.getByTestId("developer-sys-fp-label"), {
      target: { value: "QA Label" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-control"), {
      target: { value: "sys_TextArea" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-default-value"), {
      target: { value: "hello" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-mime-mode"), {
      target: { value: "fromSelection" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-mime-value"), {
      target: { value: "text/html" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-mnemonic"), {
      target: { value: "N" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-fp-error-label"), {
      target: { value: "QA Error" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-fp-show-preview"));
    fireEvent.click(screen.getByTestId("developer-sys-fp-show-clear-binary"));
    fireEvent.click(screen.getByTestId("developer-sys-fp-multi-field-query"));
    fireEvent.click(screen.getByTestId("developer-sys-fp-enable-transformation"));
    fireEvent.click(screen.getByTestId("developer-sys-fp-tokenize-search"));
    const save = screen.getByTestId("developer-sys-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(updateMock).toHaveBeenCalledWith({
        fields: [
          {
            name: "sys_title",
            searchable: true,
            occurrence: "required",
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
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-notice").textContent).toBe(DEV_MSG.SYS_SAVED);
    });
  });

  it("sends supplied label, control, and storage size when adding a system field", async () => {
    getMock.mockResolvedValue(sampleDetail);
    addMock.mockResolvedValue({
      ...sampleDetail,
      fields: [
        ...sampleDetail.fields,
        {
          name: "qa_note",
          dataType: "text",
          searchable: true,
          required: false,
          label: "Note:",
          control: "sys_TextArea",
          storageSize: "255",
        },
      ],
    });
    render(<SystemDefPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sys-new-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-name"), {
      target: { value: "qa_note" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-label"), {
      target: { value: "Note" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-control"), {
      target: { value: "sys_TextArea" },
    });
    fireEvent.change(screen.getByTestId("developer-sys-new-storage-size"), {
      target: { value: "255" },
    });
    fireEvent.click(screen.getByTestId("developer-sys-add-btn"));
    await waitFor(() => {
      expect(addMock).toHaveBeenCalledWith({
        name: "qa_note",
        dataType: "text",
        searchable: true,
        required: false,
        label: "Note",
        control: "sys_TextArea",
        storageSize: "255",
      });
    });
  });
});
