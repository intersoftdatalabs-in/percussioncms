/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as displayFormatsApi from "../../../main/ts/api/developer/displayFormatsApi";
import { DisplayFormatsPanel } from "../../../main/ts/developer/DisplayFormatsPanel";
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

const listDisplayFormats = displayFormatsApi.listDisplayFormats as ReturnType<typeof vi.fn>;
const getDisplayFormatDetail = displayFormatsApi.getDisplayFormatDetail as ReturnType<
  typeof vi.fn
>;
const createDisplayFormat = displayFormatsApi.createDisplayFormat as ReturnType<typeof vi.fn>;

const sampleFormat = {
  name: "Default",
  label: "Default View",
  description: "System default",
  validForFolder: true,
  validForViewsAndSearches: true,
  columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
};

const sampleDetail = {
  name: "Default",
  label: "Default View",
  columns: [{ source: "sys_title", displayName: "Title", position: 0, renderType: "text" }],
};

describe("DisplayFormatsPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listDisplayFormats.mockReset();
    getDisplayFormatDetail.mockReset();
    createDisplayFormat.mockReset();
    (displayFormatsApi.copyDisplayFormat as ReturnType<typeof vi.fn>).mockReset();
    (displayFormatsApi.renameDisplayFormat as ReturnType<typeof vi.fn>).mockReset();
  });

  it("lists display formats and opens detail", async () => {
    listDisplayFormats.mockResolvedValue([sampleFormat]);
    getDisplayFormatDetail.mockResolvedValue(sampleDetail);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    expect(screen.getByText("Default")).toBeTruthy();
    expect(screen.getByTestId("developer-df-new")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-df-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-columns-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
  });

  it("exposes unique data-df-name so By_Author is one row (#3269)", async () => {
    listDisplayFormats.mockResolvedValue([
      { name: "By_Author", label: "By Author" },
      { name: "By_Author_And_Date", label: "By Author and Date" },
      { name: "Default", label: "Default View" },
    ]);
    getDisplayFormatDetail.mockResolvedValue({
      name: "By_Author",
      label: "By Author",
      columns: [],
    });
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    const openExact = document.querySelectorAll(
      '[data-testid="developer-df-open"][data-df-name="By_Author"]',
    );
    expect(openExact).toHaveLength(1);
    const rowExact = document.querySelectorAll('tr[data-df-name="By_Author"]');
    expect(rowExact).toHaveLength(1);
    expect(rowExact[0].getAttribute("data-testid")).toMatch(/^developer-df-row-\d+$/);
    expect(
      document.querySelectorAll('[data-testid="developer-df-open"][data-df-name="By_Author_And_Date"]'),
    ).toHaveLength(1);
    // Substring text match is ambiguous (the #3269 Playwright failure mode).
    expect(screen.getAllByText(/By_Author/).length).toBeGreaterThan(1);
    fireEvent.click(openExact[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail")).toBeTruthy();
    });
  });

  it("shows empty state when API returns no display formats", async () => {
    listDisplayFormats.mockResolvedValue([]);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-new")).toBeTruthy();
  });

  it("opens create chrome from New display format", async () => {
    listDisplayFormats.mockResolvedValue([]);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-new"));
    expect(screen.getByTestId("developer-df-detail")).toBeTruthy();
    // Create is a two-step wizard: identity first, columns + save last.
    expect(screen.getByTestId("developer-df-create-wizard-steps")).toBeTruthy();
    expect(screen.queryByTestId("developer-df-save")).toBeNull();
    expect(
      (screen.getByTestId("developer-df-create-wizard-next") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(screen.queryByTestId("developer-df-columns-table")).toBeNull();
    expect(getDisplayFormatDetail).not.toHaveBeenCalled();
  });

  it("cancel does not create and does not add a catalog row", async () => {
    listDisplayFormats.mockResolvedValue([]);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-new"));
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "GhostFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-empty")).toBeTruthy();
    });
    expect(createDisplayFormat).not.toHaveBeenCalled();
    expect(screen.queryByText("GhostFmt")).toBeNull();
    expect(listDisplayFormats).toHaveBeenCalledTimes(1);
  });

  it("shows the new display format in the catalog only after create succeeds", async () => {
    listDisplayFormats
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ name: "QAFmt", label: "QA Format", columns: [] }]);
    createDisplayFormat.mockResolvedValue({
      name: "QAFmt",
      label: "QA Format",
      columns: [{ source: "sys_title", displayName: "Content Title", position: 0 }],
    });
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-new"));
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "QAFmt" },
    });
    expect(screen.queryByTestId("developer-df-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-editor-notice").textContent).toBe(DEV_MSG.DF_SAVED);
    });
    expect(screen.queryByTestId("developer-df-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table").textContent).toContain("QAFmt");
    });
    expect(createDisplayFormat).toHaveBeenCalledTimes(1);
    expect(listDisplayFormats).toHaveBeenCalledTimes(2);
  });

  it("does not list a display format when create returns 409", async () => {
    listDisplayFormats.mockResolvedValue([]);
    createDisplayFormat.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Display format already exists: QAFmt" },
    });
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-new"));
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "QAFmt" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-error").textContent).toContain(
        DEV_MSG.DF_DUPLICATE,
      );
    });
    expect(screen.queryByTestId("developer-df-editor-notice")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-df-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-empty")).toBeTruthy();
    });
    expect(screen.queryByText("QAFmt")).toBeNull();
    expect(listDisplayFormats).toHaveBeenCalledTimes(1);
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listDisplayFormats.mockRejectedValue(new SessionRedirectError());
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-df-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listDisplayFormats.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-error").textContent).toBe(`${DEV_MSG.DF_ERROR} (500)`);
  });

  it("shows Error.message via panelErrMsg", async () => {
    listDisplayFormats.mockRejectedValue(new Error("network down"));
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-error").textContent).toBe(
      `${DEV_MSG.DF_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-df-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    listDisplayFormats.mockRejectedValue("boom");
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-error").textContent).toBe(DEV_MSG.DF_ERROR);
  });

  it("filters catalog rows by query with a named empty state and no refetch", async () => {
    listDisplayFormats.mockResolvedValue([
      sampleFormat,
      {
        name: "NoirSummary",
        label: "Noir Summary",
        description: "Second format",
        validForFolder: true,
        validForViewsAndSearches: false,
        columns: [],
      },
    ]);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-search")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-df-search"), {
      target: { value: "noir" },
    });
    await waitFor(() => {
      expect(screen.queryByText("Default")).toBeNull();
    });
    expect(screen.getByTestId("developer-df-table").textContent).toContain("NoirSummary");
    fireEvent.change(screen.getByTestId("developer-df-search"), {
      target: { value: "zzz-no-such-format" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-search-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-df-search-empty").textContent).toBe(
      DEV_MSG.DF_SEARCH_EMPTY,
    );
    expect(screen.queryByTestId("developer-df-table")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-df-search"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    expect(listDisplayFormats).toHaveBeenCalledTimes(1);
  });

  it("opens the copied display format after copy succeeds (#8548)", async () => {
    const copyMock = displayFormatsApi.copyDisplayFormat as ReturnType<typeof vi.fn>;
    const sourceRow = { name: "QaFmt", label: "Source Label", columns: [] };
    const sourceDetail = {
      name: "QaFmt",
      label: "Source Label",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    const copiedDetail = {
      ...sourceDetail,
      name: "QaCopy",
      label: "Copied Label",
    };
    listDisplayFormats.mockResolvedValue([sourceRow]);
    getDisplayFormatDetail.mockImplementation((key: string) =>
      Promise.resolve(key === "QaCopy" ? copiedDetail : sourceDetail),
    );
    copyMock.mockResolvedValue(copiedDetail);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-action"));
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "QaCopy" },
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-confirm"));
    await waitFor(() => {
      expect(copyMock).toHaveBeenCalledWith("QaFmt", "QaCopy");
    });
    await waitFor(() => {
      expect(getDisplayFormatDetail).toHaveBeenCalledWith("QaCopy");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-detail-title").textContent).toContain(
        "Copied Label",
      );
    });
  });

  it("reselects a renamed display format and refreshes the catalog (#8548)", async () => {
    const renameMock = displayFormatsApi.renameDisplayFormat as ReturnType<typeof vi.fn>;
    const sourceRow = { name: "QaFmt", label: "Source Label", columns: [] };
    const sourceDetail = {
      name: "QaFmt",
      label: "Source Label",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    const renamedDetail = { ...sourceDetail, name: "QaRenamed" };
    listDisplayFormats
      .mockResolvedValueOnce([sourceRow])
      .mockResolvedValue([{ name: "QaRenamed", label: "Source Label", columns: [] }]);
    getDisplayFormatDetail.mockResolvedValue(sourceDetail);
    renameMock.mockResolvedValue(renamedDetail);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-name")).toBeTruthy();
    });
    // Let the rename section's deferred mount effects settle before editing:
    // under full-suite load its draft-sync passive effect could otherwise
    // flush after the change event and reset the draft, leaving confirm
    // disabled (#8595).
    await act(async () => {});
    fireEvent.change(screen.getByTestId("developer-df-rename-name"), {
      target: { value: "QaRenamed" },
    });
    // Wait for the confirm control to reflect the edited draft before
    // clicking: under full-suite load a click on a still-disabled button is
    // a silent no-op and turns the API waitFor into a timeout (#8595).
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-save")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(renameMock).toHaveBeenCalledWith("QaFmt", "QaRenamed");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-df-name") as HTMLInputElement).value,
      ).toBe("QaRenamed");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-table")).toBeTruthy();
    });
    expect(
      document.querySelectorAll('[data-testid="developer-df-open"][data-df-name="QaRenamed"]'),
    ).toHaveLength(1);
  });

  it("wires copy and rename after create so the panel reselects (#8548)", async () => {
    const copyMock = displayFormatsApi.copyDisplayFormat as ReturnType<typeof vi.fn>;
    const renameMock = displayFormatsApi.renameDisplayFormat as ReturnType<typeof vi.fn>;
    const createdDetail = {
      name: "QaCreated",
      label: "Qa Created",
      columns: [{ source: "sys_title", displayName: "Title", position: 0 }],
    };
    const renamedDetail = { ...createdDetail, name: "QaRenamed" };
    const copiedDetail = { ...createdDetail, name: "QaCopied", label: "Qa Copied" };
    listDisplayFormats.mockResolvedValue([]);
    (displayFormatsApi.createDisplayFormat as ReturnType<typeof vi.fn>).mockResolvedValue(
      createdDetail,
    );
    getDisplayFormatDetail.mockImplementation((key: string) =>
      Promise.resolve(
        key === "QaRenamed"
          ? renamedDetail
          : key === "QaCopied"
            ? copiedDetail
            : createdDetail,
      ),
    );
    renameMock.mockResolvedValue(renamedDetail);
    copyMock.mockResolvedValue(copiedDetail);
    render(<DisplayFormatsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-new"));
    fireEvent.change(screen.getByTestId("developer-df-name"), {
      target: { value: "QaCreated" },
    });
    fireEvent.click(screen.getByTestId("developer-df-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-df-save"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-df-name") as HTMLInputElement).value,
      ).toBe("QaCreated");
    });
    // Rename while still in the create-selected branch must notify the panel.
    // Let the rename section's deferred mount effects settle before editing
    // (#8595).
    await act(async () => {});
    fireEvent.change(screen.getByTestId("developer-df-rename-name"), {
      target: { value: "QaRenamed" },
    });
    // Wait for the confirm control to reflect the edited draft before
    // clicking: under full-suite load a click on a still-disabled button is
    // a silent no-op and turns the API waitFor into a timeout (#8595).
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-save")).not.toBeDisabled();
    });
    fireEvent.click(screen.getByTestId("developer-df-rename-save"));
    await waitFor(() => {
      expect(renameMock).toHaveBeenCalledWith("QaCreated", "QaRenamed");
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-df-name") as HTMLInputElement).value,
      ).toBe("QaRenamed");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-rename-notice")).toBeTruthy();
    });
    // Copy from the re-keyed panel branch opens the copy too.
    await waitFor(() => {
      expect(screen.getByTestId("developer-df-copy-action")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-action"));
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "QaCopied" },
    });
    fireEvent.click(screen.getByTestId("developer-df-copy-confirm"));
    await waitFor(() => {
      expect(copyMock).toHaveBeenCalledWith("QaRenamed", "QaCopied");
    });
    await waitFor(() => {
      expect(getDisplayFormatDetail).toHaveBeenCalledWith("QaCopied");
    });
  });
});
