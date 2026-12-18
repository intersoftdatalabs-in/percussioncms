/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as itemFiltersApi from "../../../main/ts/api/developer/itemFiltersApi";
import { ItemFilterDetailPanel } from "../../../main/ts/developer/ItemFilterDetailPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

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

vi.mock("../../../main/ts/api/developer/itemFiltersApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/itemFiltersApi")
  >();
  return {
    ...actual,
    listItemFilters: vi.fn(),
    getItemFilterDetail: vi.fn(),
    createItemFilter: vi.fn(),
    updateItemFilter: vi.fn(),
    deleteItemFilter: vi.fn(),
    copyItemFilter: vi.fn(),
    renameItemFilter: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/extensionsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/extensionsApi")
  >();
  return {
    ...actual,
    listExtensions: vi.fn(),
  };
});

import * as extensionsApi from "../../../main/ts/api/developer/extensionsApi";

const getItemFilterDetail = itemFiltersApi.getItemFilterDetail as ReturnType<typeof vi.fn>;
const createItemFilter = itemFiltersApi.createItemFilter as ReturnType<typeof vi.fn>;
const updateItemFilter = itemFiltersApi.updateItemFilter as ReturnType<typeof vi.fn>;
const deleteItemFilter = itemFiltersApi.deleteItemFilter as ReturnType<typeof vi.fn>;
const copyItemFilter = itemFiltersApi.copyItemFilter as ReturnType<typeof vi.fn>;
const renameItemFilter = itemFiltersApi.renameItemFilter as ReturnType<typeof vi.fn>;
const listExtensions = extensionsApi.listExtensions as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "publicItems",
  description: "Public content filter",
  filterId: { stringValue: "0-1-50" },
  legacyAuthtype: 1,
  parentFilter: { name: "allItems" },
  rules: [
    {
      name: "sys_filterByPublishable",
      ruleId: { stringValue: "0-1-51" },
      params: [{ name: "state", value: "public" }],
    },
  ],
};

describe("ItemFilterDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getItemFilterDetail.mockReset();
    createItemFilter.mockReset();
    updateItemFilter.mockReset();
    deleteItemFilter.mockReset();
    copyItemFilter.mockReset();
    renameItemFilter.mockReset();
    listExtensions.mockReset();
    listExtensions.mockResolvedValue([]);
  });

  it("loads detail on success and supports back", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-title").textContent).toContain("publicItems");
    expect(screen.getByTestId("developer-if-rules-table")).toBeTruthy();
    expect(screen.getByTestId("developer-if-rule-add")).toBeTruthy();
    expect(screen.queryByTestId("developer-if-gaps")).toBeNull();
    expect(getItemFilterDetail).toHaveBeenCalledWith("publicItems");
    fireEvent.click(screen.getByTestId("developer-if-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("shows empty rules section when detail has none", async () => {
    getItemFilterDetail.mockResolvedValue({ ...sampleDetail, rules: [] });
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-rules-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-if-rules-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getItemFilterDetail.mockRejectedValue(new SessionRedirectError());
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-if-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-if-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getItemFilterDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toBe(
      `${DEV_MSG.IF_DETAIL_ERROR} (500)`,
    );
  });

  it("shows 404 missing filter via panelErrMsg", async () => {
    getItemFilterDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Item filter not found" },
    });
    render(<ItemFilterDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      DEV_MSG.IF_DETAIL_ERROR,
    );
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      "Item filter not found",
    );
    expect(screen.queryByTestId("developer-if-save")).toBeNull();
  });

  it("shows 404 status when missing filter has no body message", async () => {
    getItemFilterDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<ItemFilterDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toBe(
      `${DEV_MSG.IF_DETAIL_ERROR} (404)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getItemFilterDetail.mockRejectedValue(new Error("network down"));
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toBe(
      `${DEV_MSG.IF_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-if-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getItemFilterDetail.mockRejectedValue("boom");
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toBe(
      DEV_MSG.IF_DETAIL_ERROR,
    );
  });

  it("gates Continue on a valid name and shows save only on the rules step", () => {
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the rules step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-if-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-if-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-if-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-if-create-wizard-next")).toBeNull();
    expect((screen.getByTestId("developer-if-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("walks the wizard: identity then rules then back", () => {
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-if-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    expect(screen.getByTestId("developer-if-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-if-rules")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-prev"));
    expect(screen.getByTestId("developer-if-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-if-name")).toBeTruthy();
  });

  it("keeps name read-only on edit", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-if-name") as HTMLInputElement).disabled).toBe(true);
  });

  it("surfaces 400 invalid name on create", async () => {
    createItemFilter.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onSaved = vi.fn();
    render(
      <ItemFilterDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      DEV_MSG.IF_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      "name cannot contain whitespace",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createItemFilter.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Item filter already exists: preview" },
    });
    const onSaved = vi.fn();
    render(
      <ItemFilterDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "preview" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(createItemFilter).toHaveBeenCalled();
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      DEV_MSG.IF_DUPLICATE,
    );
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      "already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin on create", async () => {
    createItemFilter.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      DEV_MSG.IF_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-if-detail-error").textContent).toContain(
      "Admin role required",
    );
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createItemFilter.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    expect(createItemFilter).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "previewPublic",
      description: "",
      rules: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-editor-notice")).toBeTruthy();
    });
  });

  it("creates a filter when the name is valid", async () => {
    createItemFilter.mockResolvedValue({
      name: "previewPublic",
      description: "Preview public",
      rules: [],
    });
    const onSaved = vi.fn();
    render(
      <ItemFilterDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />,
    );
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.change(screen.getByTestId("developer-if-description"), {
      target: { value: "Preview public" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-if-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createItemFilter).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "previewPublic",
        description: "Preview public",
      }),
    );
    expect(screen.getByTestId("developer-if-editor-notice").textContent).toBe(DEV_MSG.IF_SAVED);
  });

  it("saves description changes on an existing filter and round-trips rules", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    updateItemFilter.mockResolvedValue({
      ...sampleDetail,
      description: "Updated public",
    });
    const onSaved = vi.fn();
    render(
      <ItemFilterDetailPanel
        idOrName="publicItems"
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-edit")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-if-description") as HTMLInputElement).disabled).toBe(true);
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    expect((screen.getByTestId("developer-if-description") as HTMLInputElement).disabled).toBe(false);
    fireEvent.change(screen.getByTestId("developer-if-description"), {
      target: { value: "Updated public" },
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateItemFilter).toHaveBeenCalledWith(
      "publicItems",
      expect.objectContaining({
        name: "publicItems",
        description: "Updated public",
        rules: [
          {
            name: "sys_filterByPublishable",
            params: [{ name: "state", value: "public" }],
          },
        ],
        parentFilter: { name: "allItems" },
        legacyAuthtype: 1,
      }),
    );
  });

  it("adds, edits, and clears rule rows on save", async () => {
    getItemFilterDetail.mockResolvedValue({ ...sampleDetail, rules: [] });
    updateItemFilter.mockResolvedValue({
      ...sampleDetail,
      rules: [
        {
          name: "Java/global/percussion/itemfilter/sys_filterByPublishableFlag",
          params: [{ name: "sys_flagValues", value: "y" }],
        },
      ],
    });
    const onSaved = vi.fn();
    render(
      <ItemFilterDetailPanel
        idOrName="publicItems"
        onBack={() => undefined}
        onSaved={onSaved}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-if-rule-add"));
    expect(screen.getByTestId("developer-if-rule-row-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-if-rule-name-0"), {
      target: {
        value: "Java/global/percussion/itemfilter/sys_filterByPublishableFlag",
      },
    });
    fireEvent.click(screen.getByTestId("developer-if-rule-param-add-0"));
    fireEvent.change(screen.getByTestId("developer-if-rule-param-name-0-0"), {
      target: { value: "sys_flagValues" },
    });
    fireEvent.change(screen.getByTestId("developer-if-rule-param-value-0-0"), {
      target: { value: "y" },
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateItemFilter).toHaveBeenCalledWith(
      "publicItems",
      expect.objectContaining({
        rules: [
          {
            name: "Java/global/percussion/itemfilter/sys_filterByPublishableFlag",
            params: [{ name: "sys_flagValues", value: "y" }],
          },
        ],
      }),
    );

    onSaved.mockClear();
    updateItemFilter.mockResolvedValue({ ...sampleDetail, rules: [] });
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-if-rules-clear"));
    expect(screen.getByTestId("developer-if-rules-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(updateItemFilter).toHaveBeenLastCalledWith(
      "publicItems",
      expect.objectContaining({ rules: [], clearRules: true }),
    );
  });

  it("removes a single rule row before save", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    updateItemFilter.mockResolvedValue({ ...sampleDetail, rules: [] });
    render(
      <ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-if-rule-remove-0"));
    expect(screen.getByTestId("developer-if-rules-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(updateItemFilter).toHaveBeenCalledWith(
        "publicItems",
        expect.objectContaining({ rules: [], clearRules: true }),
      );
    });
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    deleteItemFilter.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <ItemFilterDetailPanel
        idOrName="publicItems"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteItemFilter).toHaveBeenCalledWith("publicItems");
  });

  it("does not show delete on create", () => {
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-if-delete")).toBeNull();
  });

  it("discards unsaved description and rule edits on Cancel and shows lock toast", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-if-lock-icon"));
    expect(screen.getByTestId("developer-if-lock-toast")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-if-description"), {
      target: { value: "Unsaved desc" },
    });
    fireEvent.click(screen.getByTestId("developer-if-rules-clear"));
    expect(screen.getByTestId("developer-if-rules-empty")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-if-lock-cancel"));
    expect((screen.getByTestId("developer-if-description") as HTMLInputElement).value).toBe(
      "Public content filter",
    );
    expect((screen.getByTestId("developer-if-description") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(screen.getByTestId("developer-if-rule-row-0")).toBeTruthy();
    expect(screen.getByTestId("developer-if-editor-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED,
    );
  });

  it("releases lock and offers Retry on 409 conflict", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    updateItemFilter.mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "editor2" } });
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-if-description"), {
      target: { value: "Updated desc" },
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-lock-retry")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-if-lock-edit") as HTMLButtonElement).disabled).toBe(
      true,
    );
    fireEvent.click(screen.getByTestId("developer-if-lock-retry"));
    expect(screen.queryByTestId("developer-if-lock-retry")).toBeNull();
    expect((screen.getByTestId("developer-if-lock-cancel") as HTMLButtonElement).disabled).toBe(
      false,
    );
  });

  it("mounts ObjectAclSection with item-filter kind and filter guid", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-acl-stub")).toBeTruthy();
    });
    const acl = screen.getByTestId("developer-if-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("item-filter");
    expect(acl.getAttribute("data-object-guid")).toBe("0-1-50");
  });

  it("renders registered rule extension datalist options (#8402)", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    listExtensions.mockResolvedValue([
      {
        fqn: "Java/global/percussion/itemfilter/sys_filterByPublishable",
        supportedInterfaces: ["com.percussion.services.filter.IPSItemFilterRule"],
      },
      {
        fqn: "Java/global/percussion/slotcontentfinder/sys_RelationshipContentFinder",
        supportedInterfaces: ["com.percussion.services.assembly.IPSSlotContentFinder"],
      },
    ]);
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-if-rule-options")
          .querySelector(
            'option[value="Java/global/percussion/itemfilter/sys_filterByPublishable"]',
          ),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-if-rule-name-0") as HTMLInputElement).getAttribute("list"),
    ).toBe("developer-if-rule-options");
    // Custom (non-catalog) rule names stay typed as free text.
    expect((screen.getByTestId("developer-if-rule-name-0") as HTMLInputElement).value).toBe(
      "sys_filterByPublishable",
    );
  });

  it("renders rule extension datalist options in the create wizard (#8493 non-blocking)", async () => {
    listExtensions.mockResolvedValue([
      {
        fqn: "Java/global/percussion/itemfilter/sys_filterByPublishable",
        supportedInterfaces: ["com.percussion.services.filter.IPSItemFilterRule"],
      },
    ]);
    render(<ItemFilterDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-if-name"), {
      target: { value: "previewPublic" },
    });
    fireEvent.click(screen.getByTestId("developer-if-create-wizard-next"));
    expect(screen.getByTestId("developer-if-create-wizard-step-1")).toBeTruthy();
    await waitFor(() => {
      expect(
        screen
          .getByTestId("developer-if-rule-options")
          .querySelector(
            'option[value="Java/global/percussion/itemfilter/sys_filterByPublishable"]',
          ),
      ).toBeTruthy();
    });
  });

  it("disables copy/rename while editing (held lock) (#8402 review)", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-copy-edit")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-if-copy-edit") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    expect(
      (screen.getByTestId("developer-if-copy-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-if-rename-edit") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("copy flow calls copyItemFilter and shows the copied filter (#8402)", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    copyItemFilter.mockResolvedValue({ ...sampleDetail, name: "publicItemsCopy" });
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-copy-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-copy-edit"));
    fireEvent.change(screen.getByTestId("developer-if-copy-name"), {
      target: { value: "publicItemsCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-if-copy-save"));
    await waitFor(() => {
      expect(copyItemFilter).toHaveBeenCalledWith("publicItems", "publicItemsCopy");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-if-editor-notice") as HTMLElement).textContent,
      ).toBe(DEV_MSG.IF_COPIED);
    });
    expect(screen.getByTestId("developer-if-detail-title").textContent).toContain(
      "publicItemsCopy",
    );
  });

  it("rename flow calls renameItemFilter and later saves use the new name (#8402)", async () => {
    getItemFilterDetail.mockResolvedValue(sampleDetail);
    renameItemFilter.mockResolvedValue({ ...sampleDetail, name: "publicRenamed" });
    updateItemFilter.mockResolvedValue({ ...sampleDetail, name: "publicRenamed", description: "Changed" });
    render(<ItemFilterDetailPanel idOrName="publicItems" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-if-rename-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-if-rename-edit"));
    fireEvent.change(screen.getByTestId("developer-if-rename-name"), {
      target: { value: "publicRenamed" },
    });
    fireEvent.click(screen.getByTestId("developer-if-rename-save"));
    await waitFor(() => {
      expect(renameItemFilter).toHaveBeenCalledWith("publicItems", "publicRenamed");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-if-editor-notice") as HTMLElement).textContent,
      ).toBe(DEV_MSG.IF_RENAMED);
    });
    // Edit + save after rename targets the committed (new) name, not the route prop.
    fireEvent.click(screen.getByTestId("developer-if-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-if-description"), {
      target: { value: "Changed" },
    });
    fireEvent.click(screen.getByTestId("developer-if-lock-save"));
    await waitFor(() => {
      expect(updateItemFilter).toHaveBeenCalled();
    });
    expect(updateItemFilter.mock.calls[0][0]).toBe("publicRenamed");
  });
});
