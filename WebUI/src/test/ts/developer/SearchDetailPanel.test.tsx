/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as searchesApi from "../../../main/ts/api/developer/searchesApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { SearchDetailPanel } from "../../../main/ts/developer/SearchDetailPanel";

vi.mock("../../../main/ts/api/developer/searchesApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/searchesApi")
  >();
  return {
    ...actual,
    listSearches: vi.fn(),
    getSearchDetail: vi.fn(),
    createSearch: vi.fn(),
    saveSearch: vi.fn(),
    deleteSearch: vi.fn(),
    renameSearch: vi.fn(),
    copySearch: vi.fn(),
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

const getSearchDetail = searchesApi.getSearchDetail as ReturnType<typeof vi.fn>;
const createSearch = searchesApi.createSearch as ReturnType<typeof vi.fn>;
const saveSearch = searchesApi.saveSearch as ReturnType<typeof vi.fn>;
const deleteSearch = searchesApi.deleteSearch as ReturnType<typeof vi.fn>;
const renameSearch = searchesApi.renameSearch as ReturnType<typeof vi.fn>;
const copySearch = searchesApi.copySearch as ReturnType<typeof vi.fn>;

const sampleDetail = {
  name: "All Content",
  label: "All Content",
  description: "System search",
  type: "StandardSearch",
  displayFormatId: "Default",
  maximumResultSize: 100,
  caseSensitive: false,
  guid: { stringValue: "0-26-7" },
  fields: [{ fieldName: "sys_title", operator: "=", fieldValue: "*", fieldType: "text" }],
  designGaps: [{ code: "SR_VIEWS_SEPARATE_CATALOG", message: "gap-a" }],
};

describe("SearchDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getSearchDetail.mockReset();
    createSearch.mockReset();
    saveSearch.mockReset();
    deleteSearch.mockReset();
    renameSearch.mockReset();
    copySearch.mockReset();
  });

  it("loads detail on success and supports back", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<SearchDetailPanel idOrName="All Content" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-title").textContent).toContain("All Content");
    const srFieldsTable = screen.getByTestId("developer-sr-fields-table");
    expect(srFieldsTable.tagName).toBe("TABLE");
    expect(srFieldsTable.querySelectorAll("thead th")).toHaveLength(5);
    expect(
      screen
        .getByTestId("developer-sr-field-row-0")
        .getAttribute("data-sr-field-name"),
    ).toBe("sys_title");
    const srGaps = screen.getByTestId("developer-sr-gaps");
    expect(srGaps.textContent).toContain("gap-a");
    expect(
      srGaps.querySelector('li[data-gap-code="SR_VIEWS_SEPARATE_CATALOG"]'),
    ).toBeTruthy();
    expect(getSearchDetail).toHaveBeenCalledWith("All Content");
    const acl = screen.getByTestId("developer-sr-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("search");
    expect(acl.getAttribute("data-object-guid")).toBe("0-26-7");
    fireEvent.click(screen.getByTestId("developer-sr-back"));
    expect(onBack).toHaveBeenCalled();
  });

  it("falls back to SEARCH_DESIGN_GAPS when detail omits gaps (#8905)", async () => {
    getSearchDetail.mockResolvedValue({ ...sampleDetail, designGaps: [] });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-gaps")).toBeTruthy();
    });
    const srGaps = screen.getByTestId("developer-sr-gaps");
    expect(srGaps.textContent).toContain("Views are a separate catalog");
    expect(
      srGaps.querySelector('li[data-gap-code="SR_VIEWS_SEPARATE_CATALOG"]'),
    ).toBeTruthy();
  });

  it("shows empty fields section when detail has none", async () => {
    getSearchDetail.mockResolvedValue({ ...sampleDetail, fields: [] });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-fields-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-sr-fields-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getSearchDetail.mockRejectedValue(new SessionRedirectError());
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-sr-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-sr-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getSearchDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toBe(
      `${DEV_MSG.SR_DETAIL_ERROR} (500)`,
    );
  });

  it("shows 404 missing search via panelErrMsg", async () => {
    getSearchDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Search not found" },
    });
    render(<SearchDetailPanel idOrName="missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_DETAIL_ERROR,
    );
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      "Search not found",
    );
    expect(screen.queryByTestId("developer-sr-save")).toBeNull();
  });

  it("shows Error.message via panelErrMsg", async () => {
    getSearchDetail.mockRejectedValue(new Error("network down"));
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toBe(
      `${DEV_MSG.SR_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-sr-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getSearchDetail.mockRejectedValue("boom");
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toBe(
      DEV_MSG.SR_DETAIL_ERROR,
    );
  });

  it("gates Continue on a valid name and shows save only on the details step", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    // Save lives on the details step — the identity step offers Continue.
    expect(screen.queryByTestId("developer-sr-save")).toBeNull();
    const next = screen.getByTestId(
      "developer-sr-create-wizard-next",
    ) as HTMLButtonElement;
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "has space" },
    });
    expect(next.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    expect(next.disabled).toBe(false);
    fireEvent.click(next);
    expect(screen.getByTestId("developer-sr-create-wizard-step-1")).toBeTruthy();
    expect(screen.queryByTestId("developer-sr-create-wizard-next")).toBeNull();
    expect((screen.getByTestId("developer-sr-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("walks the wizard: identity then details then back", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.getByTestId("developer-sr-create-wizard-step-0")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    expect(screen.getByTestId("developer-sr-create-wizard-step-1")).toBeTruthy();
    expect(screen.getByTestId("developer-sr-description")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-prev"));
    expect(screen.getByTestId("developer-sr-create-wizard-step-0")).toBeTruthy();
    expect(screen.getByTestId("developer-sr-name")).toBeTruthy();
  });

  it("keeps name read-only on edit", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-name")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sr-name") as HTMLInputElement).disabled).toBe(true);
  });

  it("surfaces 400 invalid name on create", async () => {
    createSearch.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "name cannot contain whitespace" },
    });
    const onSaved = vi.fn();
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_INVALID_NAME,
    );
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      "name cannot contain whitespace",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 409 duplicate name on create", async () => {
    createSearch.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Search already exists: MySearch" },
    });
    const onSaved = vi.fn();
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(createSearch).toHaveBeenCalled();
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_DUPLICATE,
    );
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      "already exists",
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("surfaces 403 non-Admin on create", async () => {
    createSearch.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "Admin role required" },
    });
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_FORBIDDEN,
    );
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      "Admin role required",
    );
  });

  it("does not POST create twice when save is clicked twice", async () => {
    let resolveCreate: (value: typeof sampleDetail) => void = () => undefined;
    createSearch.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    expect(createSearch).toHaveBeenCalledTimes(1);
    resolveCreate({
      name: "MySearch",
      label: "My Search",
      description: "",
      type: "StandardSearch",
      fields: [],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-editor-notice")).toBeTruthy();
    });
  });

  it("creates a standard search when the name is valid", async () => {
    createSearch.mockResolvedValue({
      name: "MySearch",
      label: "My Search",
      description: "Created via SPA",
      type: "StandardSearch",
      displayFormatId: "1",
      fields: [],
    });
    const onSaved = vi.fn();
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "My Search" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-sr-description"), {
      target: { value: "Created via SPA" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-display-format"), {
      target: { value: "1" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "MySearch",
        label: "My Search",
        description: "Created via SPA",
        type: "StandardSearch",
        displayFormatId: "1",
      }),
    );
    expect(createSearch.mock.calls[0][0]).not.toHaveProperty("customSearch");
    expect(createSearch.mock.calls[0][0]).not.toHaveProperty("url");
    expect(screen.getByTestId("developer-sr-editor-notice").textContent).toBe(DEV_MSG.SR_SAVED);
  });

  it("saves label changes on an existing search", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    saveSearch.mockResolvedValue({
      ...sampleDetail,
      label: "Updated label",
    });
    const onSaved = vi.fn();
    render(
      <SearchDetailPanel idOrName="All Content" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-label")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "Updated label" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveSearch).toHaveBeenCalledWith(
      "All Content",
      expect.objectContaining({
        name: "All Content",
        label: "Updated label",
        description: "System search",
        type: "StandardSearch",
        displayFormatId: "Default",
      }),
    );
  });

  it("lock-gates FTS & folder-scope controls and persists them on save (#8346)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    saveSearch.mockResolvedValue(sampleDetail);
    const onSaved = vi.fn();
    render(
      <SearchDetailPanel idOrName="All Content" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-fts")).toBeTruthy();
    });
    // Locked until Edit.
    expect((screen.getByTestId("developer-sr-engine") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-sr-folder-path") as HTMLInputElement).disabled).toBe(
      true,
    );

    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    expect((screen.getByTestId("developer-sr-engine") as HTMLSelectElement).disabled).toBe(false);

    fireEvent.change(screen.getByTestId("developer-sr-engine"), {
      target: { value: "external" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-mode"), { target: { value: "simple" } });
    fireEvent.change(screen.getByTestId("developer-sr-fulltext"), {
      target: { value: "foo bar" },
    });
    // Click before setting the folder path: with a folder path set the box
    // renders checked (runtime defaults recurse=true), so a later click would
    // toggle it off instead of persisting an explicit true.
    fireEvent.click(screen.getByTestId("developer-sr-include-subfolders"));
    fireEvent.change(screen.getByTestId("developer-sr-folder-path"), {
      target: { value: "//Sites/Default" },
    });

    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalled();
    });
    expect(saveSearch).toHaveBeenCalledWith(
      "All Content",
      expect.objectContaining({
        searchEngineType: "external",
        searchMode: "simple",
        fullTextQuery: "foo bar",
        folderPath: "//Sites/Default",
        includeSubFolders: true,
      }),
    );
  });

  it("coerces a numeric displayFormatId from the wire before save (#8346)", async () => {
    // The REST catalog can return displayFormatId as a JSON number; save must
    // not throw "trim is not a function" and should send the string form.
    getSearchDetail.mockResolvedValue({
      ...sampleDetail,
      displayFormatId: 1 as unknown as string,
    });
    saveSearch.mockResolvedValue({ ...sampleDetail, displayFormatId: "1" });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "Numeric df" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalled();
    });
    expect(saveSearch).toHaveBeenCalledWith(
      "All Content",
      expect.objectContaining({ displayFormatId: "1" }),
    );
    expect(screen.queryByTestId("developer-sr-detail-error")).toBeNull();
  });

  it("keeps numeric wire values for FTS options without crashing (#8346)", async () => {
    // JAXB/Jettison can emit numeric-looking strings as JSON numbers: a
    // folder-id folderPath and expansionLevel "0" must survive load.
    getSearchDetail.mockResolvedValue({
      ...sampleDetail,
      folderPath: 301 as unknown as string,
      expansionLevel: 0 as unknown as string,
      queryType: 32 as unknown as string,
    });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-folder-path")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sr-folder-path") as HTMLInputElement).value).toBe(
      "301",
    );
    expect(
      (screen.getByTestId("developer-sr-expansion-level") as HTMLInputElement).value,
    ).toBe("0");
    expect((screen.getByTestId("developer-sr-query-type") as HTMLInputElement).value).toBe(
      "32",
    );
    expect(screen.queryByTestId("developer-sr-detail-error")).toBeNull();
  });

  it("shows include sub-folders checked for a legacy row with folderPath and no stored flag (#8346)", async () => {
    // Runtime execution defaults an absent recurse flag to true when a folder
    // scope is set; the checkbox must not claim otherwise.
    getSearchDetail.mockResolvedValue({
      ...sampleDetail,
      folderPath: "//Sites/Default",
      includeSubFolders: undefined,
    });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-include-subfolders")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("developer-sr-include-subfolders") as HTMLInputElement).checked,
    ).toBe(true);
  });

  it("deletes after confirm and omits delete chrome in create mode", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    deleteSearch.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <SearchDetailPanel
        idOrName="All Content"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalled();
    });
    expect(deleteSearch).toHaveBeenCalledWith("All Content");
  });

  it("surfaces 404 missing search on delete", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    deleteSearch.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Search not found" },
    });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_NOT_FOUND,
    );
  });

  it("does not show delete on create", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    expect(screen.queryByTestId("developer-sr-delete")).toBeNull();
  });

  it("cancel on in-app confirm does not delete", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <SearchDetailPanel
        idOrName="All Content"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-delete"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog").getAttribute("role")).toBe(
      "dialog",
    );
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(deleteSearch).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("saves PUT body fields on a user search", async () => {
    const userDetail = {
      ...sampleDetail,
      name: "qa4110srch",
      label: "User search",
      fields: [{ fieldName: "sys_title", operator: "like", fieldValue: "", fieldType: "Text" }],
    };
    getSearchDetail.mockResolvedValue(userDetail);
    saveSearch.mockResolvedValue({
      ...userDetail,
      fields: [
        userDetail.fields[0],
        { fieldName: "sys_contentid", operator: "like", fieldValue: "", fieldType: "Text" },
      ],
    });
    render(<SearchDetailPanel idOrName="qa4110srch" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-field-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-field-add"));
    fireEvent.click(screen.getByTestId("developer-sr-fields-save"));
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalled();
    });
    const [, body] = saveSearch.mock.calls[0];
    expect(body.fields.map((f: { fieldName?: string }) => f.fieldName)).toEqual([
      "sys_title",
      "sys_contentid",
    ]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-editor-notice").textContent).toBe(
        DEV_MSG.SR_FIELDS_SAVED,
      );
    });
  });

  it("surfaces 400 invalid source from PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4110srch" };
    getSearchDetail.mockResolvedValue(userDetail);
    saveSearch.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: "unknown field: has space",
    });
    render(<SearchDetailPanel idOrName="qa4110srch" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-field-source"), {
      target: { value: "sys_contentid" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-field-add"));
    fireEvent.click(screen.getByTestId("developer-sr-fields-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_FIELDS_INVALID_SOURCE,
    );
  });

  it("surfaces 403 non-Admin from PUT", async () => {
    const userDetail = { ...sampleDetail, name: "qa4110srch" };
    getSearchDetail.mockResolvedValue(userDetail);
    saveSearch.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Admin role required",
    });
    render(<SearchDetailPanel idOrName="qa4110srch" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-field-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-field-source"), {
      target: { value: "sys_workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-field-add"));
    fireEvent.click(screen.getByTestId("developer-sr-fields-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_FIELDS_FORBIDDEN,
    );
  });

  it("does not mutate a packaged/system search", async () => {
    getSearchDetail.mockResolvedValue({
      ...sampleDetail,
      name: "Default_Search",
      label: "Default CX New Search",
    });
    render(<SearchDetailPanel idOrName="Default_Search" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-fields-readonly")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-sr-field-editor")).toBeNull();
    expect(screen.queryByTestId("developer-sr-fields-save")).toBeNull();
    expect((screen.getByTestId("developer-sr-label") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-sr-type") as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-sr-lock-edit") as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByTestId("developer-sr-lock-save") as HTMLButtonElement).disabled).toBe(true);
    expect(saveSearch).not.toHaveBeenCalled();
  });

  it("requires a URL before saving a CustomSearch", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MyCustom" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-sr-type"), {
      target: { value: "CustomSearch" },
    });
    expect(screen.getByTestId("developer-sr-url")).toBeTruthy();
    expect((screen.getByTestId("developer-sr-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "   " },
    });
    expect((screen.getByTestId("developer-sr-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "app/has space.xml" },
    });
    expect((screen.getByTestId("developer-sr-save") as HTMLButtonElement).disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "/Rhythmyx/sys_cxSupport/custom.xml" },
    });
    expect((screen.getByTestId("developer-sr-save") as HTMLButtonElement).disabled).toBe(false);
  });

  it("creates a custom URL search with url and customSearch", async () => {
    createSearch.mockResolvedValue({
      name: "MyCustom",
      label: "My Custom",
      description: "Created via SPA",
      type: "CustomSearch",
      customSearch: true,
      url: "/Rhythmyx/sys_cxSupport/custom.xml",
      fields: [],
    });
    const onSaved = vi.fn();
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MyCustom" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "My Custom" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-sr-type"), {
      target: { value: "CustomSearch" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "/Rhythmyx/sys_cxSupport/custom.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(createSearch).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "MyCustom",
        label: "My Custom",
        type: "CustomSearch",
        customSearch: true,
        url: "/Rhythmyx/sys_cxSupport/custom.xml",
      }),
    );
    expect(onSaved.mock.calls[0][0]).toEqual(
      expect.objectContaining({
        url: "/Rhythmyx/sys_cxSupport/custom.xml",
        customSearch: true,
      }),
    );
    expect(screen.queryByTestId("developer-sr-field-editor")).toBeNull();
    expect(screen.getByTestId("developer-sr-fields-custom-url")).toBeTruthy();
  });

  it("surfaces 400 missing URL on custom create", async () => {
    createSearch.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "url is required for CustomSearch" },
    });
    const onSaved = vi.fn();
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} onSaved={onSaved} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MyCustom" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    fireEvent.change(screen.getByTestId("developer-sr-type"), {
      target: { value: "CustomSearch" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "/Rhythmyx/app/custom.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-detail-error").textContent).toContain(
      DEV_MSG.SR_INVALID_URL,
    );
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("saves URL changes on an existing custom search", async () => {
    const customDetail = {
      name: "qa4222custom",
      label: "Custom URL search",
      description: "URL search",
      type: "CustomSearch",
      customSearch: true,
      url: "/Rhythmyx/old.xml",
      displayFormatId: "Default",
      guid: { stringValue: "0-26-99" },
      fields: [],
    };
    getSearchDetail.mockResolvedValue(customDetail);
    saveSearch.mockResolvedValue({
      ...customDetail,
      url: "/Rhythmyx/new.xml",
    });
    const onSaved = vi.fn();
    render(
      <SearchDetailPanel idOrName="qa4222custom" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-url")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sr-url") as HTMLInputElement).value).toBe(
      "/Rhythmyx/old.xml",
    );
    expect(screen.queryByTestId("developer-sr-field-editor")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-url"), {
      target: { value: "/Rhythmyx/new.xml" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    expect(saveSearch).toHaveBeenCalledWith(
      "qa4222custom",
      expect.objectContaining({
        name: "qa4222custom",
        type: "CustomSearch",
        customSearch: true,
        url: "/Rhythmyx/new.xml",
      }),
    );
  });

  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-label")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    expect(screen.getByTestId("developer-sr-label")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sr-lock-icon"));
    expect(screen.getByTestId("developer-sr-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "Temporary Label" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-cancel"));
    expect(screen.getByTestId("developer-sr-label")).toHaveValue("All Content");
    expect(screen.getByTestId("developer-sr-label")).toBeDisabled();
  });

  it("handles 409 lock conflict on Save and allows Retry (#8045)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    saveSearch
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ ...sampleDetail, label: "After Retry" });

    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "After Retry" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-sr-lock-retry"));
    expect(screen.getByTestId("developer-sr-label")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-sr-label")).toBeDisabled();
  });

  it("renames after confirm and reports the renamed detail (#8125)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    renameSearch.mockResolvedValue({ ...sampleDetail, name: "RenamedSearch" });
    const onRenamed = vi.fn();
    const { rerender } = render(
      <SearchDetailPanel
        idOrName="All Content"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-name")).toBeTruthy();
    });
    // Let the rename section's deferred mount effects settle before editing:
    // under full-suite load its draft-sync passive effect could otherwise
    // flush after the change event and reset the draft, leaving confirm
    // disabled (#8595).
    await act(async () => {});
    const input = screen.getByTestId(
      "developer-sr-rename-name",
    ) as HTMLInputElement;
    expect(input.value).toBe("All Content");
    expect(screen.getByTestId("developer-sr-rename-save")).toBeDisabled();
    fireEvent.change(input, { target: { value: "RenamedSearch" } });
    // Wait for the confirm control to reflect the edited draft before
    // clicking: under full-suite load a click on a still-disabled button is
    // a silent no-op and turns the API waitFor into a timeout (#8595).
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-save")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-sr-rename-save"));
    await waitFor(() => {
      expect(renameSearch).toHaveBeenCalledWith("All Content", {
        name: "RenamedSearch",
      });
    });
    await waitFor(() => {
      expect(onRenamed).toHaveBeenCalledWith(
        "All Content",
        expect.objectContaining({ name: "RenamedSearch" }),
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-notice")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-sr-name") as HTMLInputElement).value,
      ).toBe("RenamedSearch");
    });
    // Label is unchanged by rename, so the title keeps it; the detail name updates.
    expect(screen.getByTestId("developer-sr-detail-title").textContent).toContain(
      "All Content",
    );

    // Parent reselect under the renamed key (real onRenamed wiring) must not
    // refetch or wipe the success notice (#8125).
    rerender(
      <SearchDetailPanel
        idOrName="RenamedSearch"
        onBack={() => undefined}
        onRenamed={onRenamed}
      />,
    );
    expect(screen.getByTestId("developer-sr-rename-notice")).toBeTruthy();
    expect(renameSearch).toHaveBeenCalledTimes(1);
    expect(getSearchDetail).toHaveBeenCalledTimes(1);
  });

  it("cancels rename without a network call (#8125)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-name")).toBeTruthy();
    });
    const input = screen.getByTestId(
      "developer-sr-rename-name",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "DraftName" } });
    expect(screen.getByTestId("developer-sr-detail-title").textContent).toContain(
      "All Content",
    );
    fireEvent.click(screen.getByTestId("developer-sr-rename-cancel"));
    expect((screen.getByTestId("developer-sr-rename-name") as HTMLInputElement).value).toBe(
      "All Content",
    );
    expect(renameSearch).not.toHaveBeenCalled();
  });

  it("withholds rename chrome for packaged searches (#8125)", async () => {
    getSearchDetail.mockResolvedValue({ ...sampleDetail, name: "Default_Search" });
    render(<SearchDetailPanel idOrName="Default_Search" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-rename-unavailable")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-sr-rename-name")).toBeNull();
    expect(renameSearch).not.toHaveBeenCalled();
  });

  it("copies a search after confirm and allows copying packaged searches (#8548)", async () => {
    getSearchDetail.mockResolvedValue({ ...sampleDetail, name: "Default_Search" });
    copySearch.mockResolvedValue({
      ...sampleDetail,
      name: "Default_Search_Copy",
      label: "Default CX New Search",
    });
    const onCopied = vi.fn();
    render(
      <SearchDetailPanel
        idOrName="Default_Search"
        onBack={() => undefined}
        onCopied={onCopied}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-copy-action")).toBeTruthy();
    });
    // Packaged rename is withheld, but copy into an editable user search is offered.
    expect(screen.getByTestId("developer-sr-rename-unavailable")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-sr-copy-action"));
    expect(screen.getByTestId("developer-sr-copy-dialog")).toBeTruthy();
    const confirm = screen.getByTestId(
      "developer-sr-copy-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-copy-name"), {
      target: { value: "Default_Search" },
    });
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-copy-name"), {
      target: { value: "Default_Search_Copy" },
    });
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    await waitFor(() => {
      expect(copySearch).toHaveBeenCalledWith("Default_Search", "Default_Search_Copy");
    });
    await waitFor(() => {
      expect(onCopied).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Default_Search_Copy" }),
      );
    });
    expect(screen.queryByTestId("developer-sr-copy-dialog")).toBeNull();
  });

  it("keeps search copy cancel and 409 error inside the dialog (#8548)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-copy-action"));
    fireEvent.change(screen.getByTestId("developer-sr-copy-name"), {
      target: { value: "NeverCopied" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-copy-cancel"));
    expect(screen.queryByTestId("developer-sr-copy-dialog")).toBeNull();
    expect(copySearch).not.toHaveBeenCalled();

    copySearch.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: { message: "Search already exists: Taken" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-copy-action"));
    fireEvent.change(screen.getByTestId("developer-sr-copy-name"), {
      target: { value: "Taken" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-copy-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-copy-error").textContent).toContain(
      DEV_MSG.SR_DUPLICATE,
    );
    expect(screen.getByTestId("developer-sr-copy-dialog")).toBeTruthy();
  });

  it("lock-gates and persists parentCategory, maximumResultSize, caseSensitive, userCustomizable, and useExternalSearch (#9359)", async () => {
    const settingsDetail = {
      ...sampleDetail,
      parentCategory: 1,
      maximumResultSize: 100,
      caseSensitive: false,
      userCustomizable: false,
      useExternalSearch: false,
    };
    getSearchDetail.mockResolvedValue(settingsDetail);
    saveSearch.mockResolvedValue({
      ...settingsDetail,
      parentCategory: 3,
      maximumResultSize: 250,
      caseSensitive: true,
      userCustomizable: true,
      useExternalSearch: true,
      searchEngineType: "external",
    });
    const onSaved = vi.fn();
    render(
      <SearchDetailPanel idOrName="All Content" onBack={() => undefined} onSaved={onSaved} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-parent-category")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sr-parent-category") as HTMLSelectElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-sr-max-results") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect((screen.getByTestId("developer-sr-case-sensitive") as HTMLInputElement).disabled).toBe(
      true,
    );
    expect(
      (screen.getByTestId("developer-sr-user-customizable") as HTMLInputElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("developer-sr-use-external-search") as HTMLInputElement).disabled,
    ).toBe(true);
    expect((screen.getByTestId("developer-sr-parent-category") as HTMLSelectElement).value).toBe(
      "1",
    );
    expect((screen.getByTestId("developer-sr-max-results") as HTMLInputElement).value).toBe(
      "100",
    );

    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    expect((screen.getByTestId("developer-sr-parent-category") as HTMLSelectElement).disabled).toBe(
      false,
    );
    fireEvent.change(screen.getByTestId("developer-sr-parent-category"), {
      target: { value: "3" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-max-results"), {
      target: { value: "250" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-case-sensitive"));
    fireEvent.click(screen.getByTestId("developer-sr-user-customizable"));
    fireEvent.click(screen.getByTestId("developer-sr-use-external-search"));
    expect((screen.getByTestId("developer-sr-engine") as HTMLSelectElement).value).toBe(
      "external",
    );

    fireEvent.click(screen.getByTestId("developer-sr-lock-save"));
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalled();
    });
    expect(saveSearch).toHaveBeenCalledWith(
      "All Content",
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

  it("discards unsaved execution/placement settings on cancel (#9359)", async () => {
    const settingsDetail = {
      ...sampleDetail,
      parentCategory: 2,
      maximumResultSize: 77,
      caseSensitive: true,
      userCustomizable: false,
      useExternalSearch: false,
    };
    getSearchDetail.mockResolvedValue(settingsDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-parent-category")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-parent-category"), {
      target: { value: "4" },
    });
    fireEvent.change(screen.getByTestId("developer-sr-max-results"), {
      target: { value: "999" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-case-sensitive"));
    fireEvent.click(screen.getByTestId("developer-sr-lock-cancel"));

    expect((screen.getByTestId("developer-sr-parent-category") as HTMLSelectElement).value).toBe(
      "2",
    );
    expect((screen.getByTestId("developer-sr-max-results") as HTMLInputElement).value).toBe(
      "77",
    );
    expect((screen.getByTestId("developer-sr-case-sensitive") as HTMLInputElement).checked).toBe(
      true,
    );
    expect(saveSearch).not.toHaveBeenCalled();
  });

  it("rejects invalid max results client-side before save (#9359)", () => {
    createSearch.mockResolvedValue({
      name: "MySearch",
      label: "",
      description: "",
      type: "StandardSearch",
      maximumResultSize: -1,
      fields: [],
    });
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    const save = screen.getByTestId("developer-sr-save") as HTMLButtonElement;
    const maxInput = screen.getByTestId("developer-sr-max-results") as HTMLInputElement;
    expect(save.disabled).toBe(false);

    fireEvent.change(maxInput, { target: { value: "0" } });
    expect(save.disabled).toBe(true);
    expect(screen.getByTestId("developer-sr-max-results-hint").textContent).toContain(
      DEV_MSG.SR_MAX_RESULTS_INVALID,
    );

    fireEvent.change(maxInput, { target: { value: "1.5" } });
    expect(save.disabled).toBe(true);

    fireEvent.change(maxInput, { target: { value: "-1" } });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    expect(createSearch).toHaveBeenCalledWith(
      expect.objectContaining({ maximumResultSize: -1 }),
    );
  });

  it("treats a stored zero maximumResultSize as omitted so unrelated edits save (#9359)", async () => {
    getSearchDetail.mockResolvedValue({
      ...sampleDetail,
      maximumResultSize: 0,
    });
    saveSearch.mockResolvedValue({ ...sampleDetail, label: "Renamed", maximumResultSize: 0 });
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-max-results")).toBeTruthy();
    });
    expect((screen.getByTestId("developer-sr-max-results") as HTMLInputElement).value).toBe("");

    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-sr-label"), {
      target: { value: "Renamed" },
    });
    const save = screen.getByTestId("developer-sr-lock-save") as HTMLButtonElement;
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(saveSearch).toHaveBeenCalled();
    });
    const [, body] = saveSearch.mock.calls[0];
    expect(body.label).toBe("Renamed");
    expect(body).not.toHaveProperty("maximumResultSize");
  });

  it("clears the external engine when switching to CustomSearch (#9359)", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    const engine = screen.getByTestId("developer-sr-engine") as HTMLSelectElement;
    const external = screen.getByTestId(
      "developer-sr-use-external-search",
    ) as HTMLInputElement;
    fireEvent.change(engine, { target: { value: "external" } });
    expect(external.checked).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-type"), {
      target: { value: "CustomSearch" },
    });
    expect(external.checked).toBe(false);
    expect(engine.value).toBe("");
    expect(external.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-sr-type"), {
      target: { value: "StandardSearch" },
    });
    expect(external.checked).toBe(false);
    expect(engine.value).toBe("");
  });

  it("keeps use external search in sync with the FTS engine select (#9359)", () => {
    render(<SearchDetailPanel idOrName={null} onBack={() => undefined} />);
    fireEvent.change(screen.getByTestId("developer-sr-name"), {
      target: { value: "MySearch" },
    });
    fireEvent.click(screen.getByTestId("developer-sr-create-wizard-next"));
    const engine = screen.getByTestId("developer-sr-engine") as HTMLSelectElement;
    const external = screen.getByTestId(
      "developer-sr-use-external-search",
    ) as HTMLInputElement;
    expect(external.checked).toBe(false);
    fireEvent.change(engine, { target: { value: "external" } });
    expect(external.checked).toBe(true);
    fireEvent.change(engine, { target: { value: "internal" } });
    expect(external.checked).toBe(false);
    fireEvent.click(external);
    expect(engine.value).toBe("external");
  });

  it("pins client-only localEditMode: /services/searches has no lock endpoint (#9072)", async () => {
    getSearchDetail.mockResolvedValue(sampleDetail);
    render(<SearchDetailPanel idOrName="All Content" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-sr-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-sr-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-sr-lock-edit"));
    expect(screen.getByTestId("developer-sr-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-sr-lock-icon"));
    expect(screen.getByTestId("developer-sr-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
