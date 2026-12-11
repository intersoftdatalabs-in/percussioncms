/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import { CommunitiesPanel } from "../../../main/ts/developer/CommunitiesPanel";
import { DEV_MSG } from "../../../main/ts/developer/messages";

vi.mock("../../../main/ts/api/developer/assemblyApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/assemblyApi")
  >();
  return {
    ...actual,
    listCommunities: vi.fn(),
    getCommunityDetail: vi.fn(),
    listAvailableRoles: vi.fn().mockResolvedValue([]),
    getCommunityVisibility: vi.fn().mockResolvedValue([]),
    updateCommunityRoles: vi.fn(),
    createCommunity: vi.fn(),
    deleteCommunity: vi.fn(),
    renameCommunity: vi.fn(),
    updateCommunityDescription: vi.fn(),
    getCommunityNewSearchDefaults: vi.fn().mockResolvedValue({ searches: [] }),
    replaceCommunityNewSearchDefaults: vi.fn().mockResolvedValue({ searches: [] }),
  };
});

const listCommunities = assemblyApi.listCommunities as ReturnType<typeof vi.fn>;
const createCommunity = assemblyApi.createCommunity as ReturnType<typeof vi.fn>;
const deleteCommunity = assemblyApi.deleteCommunity as ReturnType<typeof vi.fn>;
const getCommunityDetail = assemblyApi.getCommunityDetail as ReturnType<typeof vi.fn>;
const renameCommunity = assemblyApi.renameCommunity as ReturnType<typeof vi.fn>;
const updateCommunityDescription = assemblyApi.updateCommunityDescription as ReturnType<
  typeof vi.fn
>;

describe("CommunitiesPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listCommunities.mockReset();
    createCommunity.mockReset();
    deleteCommunity.mockReset();
    getCommunityDetail.mockReset();
    renameCommunity.mockReset();
    updateCommunityDescription.mockReset();
  });

  it("lists communities on success", async () => {
    listCommunities.mockResolvedValue([
      {
        id: 7,
        name: "DefaultComm",
        label: "Default Community",
        description: "System community",
        guid: { stringValue: "0-1-7", longValue: 7 },
      },
    ]);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    // Distinct label vs name (peer ContentTypesPanel: "Page" / "percPage")
    expect(screen.getByTestId("developer-comm-table").textContent).toContain(
      "Default Community",
    );
    expect(screen.getByTestId("developer-comm-table").textContent).toContain("DefaultComm");
    expect(screen.getByTestId("developer-comm-new")).toBeTruthy();
  });

  it("shows empty state when API returns no communities", async () => {
    listCommunities.mockResolvedValue([]);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-new")).toBeTruthy();
  });

  it("opens create chrome from New community", async () => {
    listCommunities.mockResolvedValue([]);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-new"));
    expect(screen.getByTestId("developer-comm-detail")).toBeTruthy();
    expect(screen.getByTestId("developer-comm-name")).toBeTruthy();
    // Create lives on the review step; the name step offers Continue.
    expect(screen.queryByTestId("developer-comm-create")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-comm-name"), {
      target: { value: "QA Community" },
    });
    fireEvent.click(screen.getByTestId("developer-comm-create-wizard-next"));
    expect(screen.getByTestId("developer-comm-create")).toBeTruthy();
  });

  it("cancel does not create and does not add a catalog row", async () => {
    listCommunities.mockResolvedValue([]);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-new"));
    fireEvent.change(screen.getByTestId("developer-comm-name"), {
      target: { value: "Ghost Community" },
    });
    fireEvent.click(screen.getByTestId("developer-comm-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-comm-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-empty")).toBeTruthy();
    });
    expect(createCommunity).not.toHaveBeenCalled();
    expect(screen.queryByText("Ghost Community")).toBeNull();
    expect(listCommunities).toHaveBeenCalledTimes(1);
  });

  it("shows the new community in the catalog only after create succeeds", async () => {
    listCommunities
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: 9,
          name: "QA Community",
          label: "QA Community",
          description: "",
          guid: { stringValue: "0-13-9", longValue: 9 },
        },
      ]);
    createCommunity.mockResolvedValue({
      name: "QA Community",
      id: 9,
      guid: { stringValue: "0-13-9", longValue: 9 },
    });
    getCommunityDetail.mockResolvedValue({
      name: "QA Community",
      id: 9,
      guid: { stringValue: "0-13-9", longValue: 9 },
      roleList: [],
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-new")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-new"));
    fireEvent.change(screen.getByTestId("developer-comm-name"), {
      target: { value: "QA Community" },
    });
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-comm-create-wizard-next"));
    fireEvent.click(screen.getByTestId("developer-comm-create"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-detail-notice").textContent).toContain(
        DEV_MSG.COMM_CREATED,
      );
    });
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("QA Community");
    });
    expect(createCommunity).toHaveBeenCalledWith("QA Community");
    expect(listCommunities).toHaveBeenCalledTimes(2);
  });

  it("shows the new community name in the catalog only after rename succeeds (#5177)", async () => {
    const original = {
      id: 7,
      name: "DefaultComm",
      label: "Default Community",
      description: "System community",
      guid: { stringValue: "0-13-7", longValue: 7 },
    };
    const renamed = {
      ...original,
      name: "Enterprise",
      label: "Enterprise",
    };
    listCommunities.mockResolvedValueOnce([original]).mockResolvedValue([renamed]);
    getCommunityDetail.mockImplementation(async (key: string) => ({
      ...original,
      name: key === "Enterprise" ? "Enterprise" : "DefaultComm",
      label: key === "Enterprise" ? "Enterprise" : "Default Community",
      roleList: [],
    }));
    renameCommunity.mockResolvedValue({
      name: "Enterprise",
      label: "Enterprise",
      id: 7,
      guid: original.guid,
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("DefaultComm");
    });
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-comm-rename-edit"));
    fireEvent.change(screen.getByTestId("developer-comm-rename-name"), {
      target: { value: "Enterprise" },
    });
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-comm-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-detail-title").textContent).toContain(
        "Enterprise",
      );
    });
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("Enterprise");
    });
    expect(screen.getByTestId("developer-comm-table").textContent).not.toContain("DefaultComm");
  });

  it("shows the stored description in the catalog only after save (#5178)", async () => {
    const original = {
      id: 7,
      name: "DefaultComm",
      label: "Default Community",
      description: "System community",
      guid: { stringValue: "0-13-7", longValue: 7 },
    };
    listCommunities
      .mockResolvedValueOnce([original])
      .mockResolvedValue([{ ...original, description: "Updated notes" }]);
    getCommunityDetail.mockResolvedValue({
      ...original,
      roleList: [],
    });
    updateCommunityDescription.mockResolvedValue({
      name: "DefaultComm",
      label: "Default Community",
      description: "Updated notes",
      id: 7,
      guid: original.guid,
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("System community");
    });
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-description").textContent).toContain(
        "System community",
      );
    });
    fireEvent.click(screen.getByTestId("developer-comm-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-comm-description-edit"));
    fireEvent.change(screen.getByTestId("developer-comm-description-input"), {
      target: { value: "Updated notes" },
    });
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    expect(screen.getByTestId("developer-comm-description").textContent).not.toContain(
      "Updated notes",
    );
    fireEvent.click(screen.getByTestId("developer-comm-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-description").textContent).toContain(
        "Updated notes",
      );
    });
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("Updated notes");
    });
    expect(screen.getByTestId("developer-comm-table").textContent).not.toContain(
      "System community",
    );
  });

  it("drops the catalog row only after delete succeeds (#6064)", async () => {
    const original = {
      id: 7,
      name: "DoomedComm",
      label: "Doomed Community",
      description: "",
      guid: { stringValue: "0-13-7", longValue: 7 },
    };
    listCommunities.mockResolvedValueOnce([original]).mockResolvedValue([]);
    getCommunityDetail.mockResolvedValue({
      ...original,
      roleList: [],
    });
    deleteCommunity.mockResolvedValue(undefined);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("DoomedComm");
    });
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-delete")).toBeTruthy();
    });
    // Still on detail: the catalog row is not dropped before success.
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    fireEvent.click(screen.getByTestId("developer-comm-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-empty")).toBeTruthy();
    });
    expect(deleteCommunity).toHaveBeenCalledWith(original.guid, false);
    expect(screen.queryByText("DoomedComm")).toBeNull();
    expect(listCommunities).toHaveBeenCalledTimes(2);
  });

  it("delete cancel keeps the row and never calls delete (#6064)", async () => {
    const original = {
      id: 7,
      name: "KeptComm",
      label: "Kept Community",
      description: "",
      guid: { stringValue: "0-13-7", longValue: 7 },
    };
    listCommunities.mockResolvedValue([original]);
    getCommunityDetail.mockResolvedValue({
      ...original,
      roleList: [],
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("KeptComm");
    });
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    });
    expect(deleteCommunity).not.toHaveBeenCalled();
    // Still on detail after cancel; catalog keeps the row after back.
    expect(screen.getByTestId("developer-comm-delete")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("KeptComm");
    });
    expect(listCommunities).toHaveBeenCalledTimes(1);
  });

  it("failed delete keeps the row on 409 in-use (#6064)", async () => {
    const original = {
      id: 7,
      name: "BusyComm",
      label: "Busy Community",
      description: "",
      guid: { stringValue: "0-13-7", longValue: 7 },
    };
    listCommunities.mockResolvedValue([original]);
    getCommunityDetail.mockResolvedValue({
      ...original,
      roleList: [],
    });
    deleteCommunity.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Community has dependencies" },
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("BusyComm");
    });
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-delete")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-comm-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-detail-error").textContent).toContain(
        DEV_MSG.COMM_IN_USE,
      );
    });
    expect(deleteCommunity).toHaveBeenCalledWith(original.guid, false);
    fireEvent.click(screen.getByTestId("developer-comm-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table").textContent).toContain("BusyComm");
    });
    expect(listCommunities).toHaveBeenCalledTimes(1);
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listCommunities.mockRejectedValue(new SessionRedirectError());
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-comm-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listCommunities.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-error").textContent).toBe(
      `${DEV_MSG.COMM_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    listCommunities.mockRejectedValue(new Error("network down"));
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-error").textContent).toBe(
      `${DEV_MSG.COMM_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    listCommunities.mockRejectedValue("boom");
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-error").textContent).toBe(DEV_MSG.COMM_ERROR);
  });

  it("filters catalog rows by query with a named empty state and no refetch", async () => {
    listCommunities.mockResolvedValue([
      {
        id: 7,
        name: "DefaultComm",
        label: "Default Community",
        description: "System community",
        guid: { stringValue: "0-1-7", longValue: 7 },
      },
      {
        id: 8,
        name: "NoirComm",
        label: "Noir Community",
        description: "Second community",
        guid: { stringValue: "0-1-8", longValue: 8 },
      },
    ]);
    render(<CommunitiesPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-search")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-comm-search"), {
      target: { value: "noir" },
    });
    await waitFor(() => {
      expect(screen.queryByText("DefaultComm")).toBeNull();
    });
    expect(screen.getByTestId("developer-comm-table").textContent).toContain("NoirComm");
    fireEvent.change(screen.getByTestId("developer-comm-search"), {
      target: { value: "zzz-no-such-community" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-search-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-search-empty").textContent).toBe(
      DEV_MSG.COMM_SEARCH_EMPTY,
    );
    expect(screen.queryByTestId("developer-comm-table")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-comm-search"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-comm-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-comm-table").textContent).toContain("DefaultComm");
    expect(listCommunities).toHaveBeenCalledTimes(1);
  });
});
