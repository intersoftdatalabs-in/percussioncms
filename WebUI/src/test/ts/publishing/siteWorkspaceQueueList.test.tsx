/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DirtyFormProvider } from "@/publishing/dirtyFormContext";
import { SiteWorkspace } from "@/publishing/sections/SiteWorkspace";
import { QUEUE_PRESET_PREFERENCE_KEY } from "@/publishing/incrementalQueue";

vi.mock("@/api/publishing/publishApi", () => ({
  publishSite: vi.fn(),
  incrementalPublishSite: vi.fn(),
  publishIncrementalWithApproval: vi.fn(),
  getIncrementalItems: vi.fn().mockResolvedValue({ items: [], totalCount: 0 }),
  getIncrementalRelatedItems: vi.fn().mockResolvedValue({ items: [], totalCount: 0 }),
  removeIncrementalQueueItem: vi.fn().mockResolvedValue(undefined),
  clearIncrementalQueue: vi.fn().mockResolvedValue(undefined),
  approveIncrementalQueueItem: vi.fn().mockResolvedValue(undefined),
  unapproveIncrementalQueueItem: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/api/publishing/serversApi", () => ({
  listServers: vi.fn().mockResolvedValue([
    {
      serverId: 7,
      serverName: "FTP-Prod",
      name: "FTP-Prod",
      siteId: 42,
      serverType: "PRODUCTION",
    },
  ]),
  createServer: vi.fn(),
  deleteServer: vi.fn(),
  getServer: vi.fn(),
  updateServer: vi.fn(),
  isEC2Instance: vi.fn().mockResolvedValue(false),
  fetchAvailableRegions: vi.fn().mockResolvedValue([]),
  stopPublishing: vi.fn(),
}));

vi.mock("@/api/publishing/statusApi", () => ({
  fetchCurrentJobsForSite: vi.fn().mockResolvedValue([]),
  fetchPublishingLogs: vi.fn().mockResolvedValue([]),
}));

vi.mock("@/api/user/userCurrentApi", () => ({
  getCurrentUserBasic: vi.fn().mockResolvedValue({ name: "Admin", email: "" }),
}));

const publishApi = await import("@/api/publishing/publishApi");

function renderWorkspace(): void {
  render(
    <DirtyFormProvider>
      <SiteWorkspace
        site={{ name: "MySite", siteId: 42 }}
        initialServerId="7"
        onBack={vi.fn()}
      />
    </DirtyFormProvider>,
  );
}

describe("SiteWorkspace incremental queue list (#4787)", () => {
  beforeEach(() => {
    window.localStorage.removeItem(QUEUE_PRESET_PREFERENCE_KEY);
  });

  afterEach(() => {
    window.localStorage.removeItem(QUEUE_PRESET_PREFERENCE_KEY);
    vi.restoreAllMocks();
    vi.mocked(publishApi.getIncrementalItems).mockReset();
    vi.mocked(publishApi.getIncrementalRelatedItems).mockReset();
    vi.mocked(publishApi.removeIncrementalQueueItem).mockReset();
    vi.mocked(publishApi.clearIncrementalQueue).mockReset();
    vi.mocked(publishApi.approveIncrementalQueueItem).mockReset();
    vi.mocked(publishApi.approveIncrementalQueueItem).mockResolvedValue(undefined);
    vi.mocked(publishApi.unapproveIncrementalQueueItem).mockReset();
    vi.mocked(publishApi.unapproveIncrementalQueueItem).mockResolvedValue(undefined);
    vi.mocked(publishApi.getIncrementalRelatedItems).mockResolvedValue({
      items: [],
      totalCount: 0,
    });
    vi.mocked(publishApi.removeIncrementalQueueItem).mockResolvedValue(undefined);
    vi.mocked(publishApi.clearIncrementalQueue).mockResolvedValue(undefined);
  });

  it("renders queued items as id and label rows", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      PagedItemList: {
        childrenInPage: [
          { id: "301", name: "Home Page" },
          { contentid: 88, title: "About" },
        ],
      },
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-list")).toBeTruthy();
    });
    const rows = screen.getAllByTestId("publish-incremental-queue-row");
    expect(rows).toHaveLength(2);
    expect(rows[0].textContent).toContain("301");
    expect(rows[0].textContent).toContain("Home Page");
    expect(rows[1].textContent).toContain("88");
    expect(rows[1].textContent).toContain("About");
    expect(screen.queryByTestId("publish-incremental-queue-empty")).toBeNull();
  });

  it("shows an empty state and no fake rows when the queue is empty", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [],
      totalCount: 0,
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-empty")).toBeTruthy();
    });
    expect(screen.queryAllByTestId("publish-incremental-queue-row")).toHaveLength(0);
  });

  it("shows a visible error when the queue list fails to load", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockRejectedValue({
      status: 500,
      statusText: "Server Error",
      body: "queue list failed",
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-error").textContent,
      ).toMatch(/queue list failed/i);
    });
    expect(screen.queryByTestId("publish-incremental-queue-list")).toBeNull();
    expect(screen.queryAllByTestId("publish-incremental-queue-row")).toHaveLength(0);
  });

  it("confirm removes that content id from the queue", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [
        { id: "301", name: "Home" },
        { id: "88", title: "About" },
      ],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    });
    const removes = screen.getAllByTestId("publish-incremental-queue-remove");
    fireEvent.click(removes[0]);
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.removeIncrementalQueueItem).toHaveBeenCalledWith(
        "MySite",
        "FTP-Prod",
        "301",
      );
    });
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    });
    expect(screen.getByTestId("publish-incremental-queue-row").textContent).toContain(
      "88",
    );
  });

  it("cancel leaves the queue unchanged", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-remove")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-remove"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-cancel"));
    expect(publishApi.removeIncrementalQueueItem).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
  });

  it("shows 403 and 404 without removing the row", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    vi.mocked(publishApi.removeIncrementalQueueItem).mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: "no",
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-remove")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-remove"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-remove-error").textContent,
      ).toMatch(/not allowed/i);
    });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);

    vi.mocked(publishApi.removeIncrementalQueueItem).mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: "missing",
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-remove"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-remove-error").textContent,
      ).toMatch(/not on the incremental queue/i);
    });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
  });

  it("confirm approves one queued item and reloads it as approved", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [
        { id: "301", name: "Home" },
        { id: "88", title: "About" },
      ],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByTestId("publish-incremental-queue-approve")[0]);
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.approveIncrementalQueueItem).toHaveBeenCalledWith(
        "MySite",
        "FTP-Prod",
        "301",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-approved").textContent).toMatch(
        /Approved/i,
      );
    });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    expect(screen.getAllByTestId("publish-incremental-queue-row")[0].textContent).toContain(
      "301",
    );
  });

  it("cancel approve does not write", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-approve")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-approve"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-cancel"));
    expect(publishApi.approveIncrementalQueueItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("publish-incremental-queue-approved")).toBeNull();
  });

  it("confirm unapproves one queued item and reloads it without the badge", async () => {
    vi.mocked(publishApi.getIncrementalItems)
      .mockResolvedValueOnce({
        items: [
          { id: "301", name: "Home", status: "Approved" },
          { id: "88", title: "About", status: "Approved" },
        ],
      })
      .mockResolvedValueOnce({
        items: [
          { id: "301", name: "Home" },
          { id: "88", title: "About", status: "Approved" },
        ],
      });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-unapprove")).toHaveLength(2);
    });
    fireEvent.click(screen.getAllByTestId("publish-incremental-queue-unapprove")[0]);
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.unapproveIncrementalQueueItem).toHaveBeenCalledWith(
        "MySite",
        "FTP-Prod",
        "301",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("publish-action-message").textContent).toMatch(
        /Approval removed/i,
      );
    });
    expect(screen.getAllByTestId("publish-incremental-queue-approved")).toHaveLength(1);
    expect(screen.getAllByTestId("publish-incremental-queue-row")[0].textContent).toContain(
      "301",
    );
    expect(screen.getAllByTestId("publish-incremental-queue-row")[1].textContent).toMatch(
      /Approved/i,
    );
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
  });

  it("cancel unapprove does not write", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home", status: "Approved" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-unapprove")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-unapprove"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-cancel"));
    expect(publishApi.unapproveIncrementalQueueItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("publish-incremental-queue-approved")).toBeTruthy();
  });

  it("shows 400, 403, and 404 without clearing approval", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home", status: "Approved" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-unapprove")).toBeTruthy();
    });

    for (const [status, pattern] of [
      [400, /could not be unapproved/i],
      [403, /not allowed/i],
      [404, /not on the incremental queue/i],
    ] as const) {
      vi.mocked(publishApi.unapproveIncrementalQueueItem).mockRejectedValueOnce({
        status,
        statusText: "err",
        body: "no",
      });
      fireEvent.click(screen.getByTestId("publish-incremental-queue-unapprove"));
      fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
      await waitFor(() => {
        expect(
          screen.getByTestId("publish-incremental-queue-unapprove-error").textContent,
        ).toMatch(pattern);
      });
      expect(screen.getByTestId("publish-incremental-queue-approved")).toBeTruthy();
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    }
  });

  it("shows 400, 403, and 404 without claiming the item is approved", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-approve")).toBeTruthy();
    });

    for (const [status, pattern] of [
      [400, /could not be approved/i],
      [403, /not allowed/i],
      [404, /not on the incremental queue/i],
    ] as const) {
      vi.mocked(publishApi.approveIncrementalQueueItem).mockRejectedValueOnce({
        status,
        statusText: "err",
        body: "no",
      });
      fireEvent.click(screen.getByTestId("publish-incremental-queue-approve"));
      fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
      await waitFor(() => {
        expect(
          screen.getByTestId("publish-incremental-queue-approve-error").textContent,
        ).toMatch(pattern);
      });
      expect(screen.queryByTestId("publish-incremental-queue-approved")).toBeNull();
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    }
  });

  it("confirm clears the queue and reloads an empty list", async () => {
    vi.mocked(publishApi.getIncrementalItems)
      .mockResolvedValueOnce({
        items: [
          { id: "301", name: "Home" },
          { id: "88", title: "About" },
        ],
      })
      .mockResolvedValueOnce({ items: [] });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-clear")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-clear"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.clearIncrementalQueue).toHaveBeenCalledWith(
        "MySite",
        "FTP-Prod",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("publish-incremental-queue-row")).toBeNull();
    expect(screen.getByTestId("publish-action-message").textContent).toMatch(
      /cleared/i,
    );
  });

  it("cancel does not clear the queue", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-clear")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-clear"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-cancel"));
    expect(publishApi.clearIncrementalQueue).not.toHaveBeenCalled();
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
  });

  it("keeps remaining rows and a message when the server still has items", async () => {
    vi.mocked(publishApi.getIncrementalItems)
      .mockResolvedValueOnce({ items: [{ id: "301", name: "Home" }] })
      .mockResolvedValueOnce({ items: [{ id: "301", name: "Home" }] });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-clear")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-clear"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-action-message").textContent).toMatch(
        /still on the incremental queue/i,
      );
    });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
  });

  it("shows clear-queue 403 without treating it as success", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    vi.mocked(publishApi.clearIncrementalQueue).mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: "no",
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-incremental-queue-clear")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-queue-clear"));
    fireEvent.click(await screen.findByTestId("publish-site-confirm-ok"));
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-remove-error").textContent,
      ).toMatch(/not allowed to clear/i);
    });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
  });

  it("filters queue rows by approval status facet without new requests (#6259)", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [
        { id: "301", name: "Home", status: "Approved" },
        { id: "88", title: "About" },
      ],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    });
    expect(
      screen.getByTestId("publish-incremental-queue-status-filter"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("publish-incremental-queue-status-approved").textContent,
    ).toMatch(/Approved/i);
    expect(
      screen.getByTestId("publish-incremental-queue-status-pending").textContent,
    ).toMatch(/Pending/i);

    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-status-filter"),
      { target: { value: "approved" } },
    );
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    expect(
      screen.getByTestId("publish-incremental-queue-row").textContent,
    ).toContain("301");

    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-status-filter"),
      { target: { value: "pending" } },
    );
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    expect(
      screen.getByTestId("publish-incremental-queue-row").textContent,
    ).toContain("88");

    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-status-filter"),
      { target: { value: "all" } },
    );
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    expect(publishApi.getIncrementalItems).toHaveBeenCalledTimes(1);
  });

  it("shows an empty-filter message when the facet matches nothing (#6259)", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "88", title: "About" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    });
    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-status-filter"),
      { target: { value: "approved" } },
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-empty-filter"),
      ).toBeTruthy();
    });
    expect(screen.queryByTestId("publish-incremental-queue-list")).toBeNull();
    expect(publishApi.getIncrementalItems).toHaveBeenCalledTimes(1);
  });

  it("narrows rows by mine failed scheduled presets with a result count (#6471)", async () => {
    const userCurrentApi = await import("@/api/user/userCurrentApi");
    vi.mocked(userCurrentApi.getCurrentUserBasic).mockResolvedValue({
      name: "Admin",
      email: "",
    });
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [
        { id: "301", name: "Home", owner: "Admin", status: "Approved" },
        { id: "88", title: "About", createdBy: "editor1", status: "Failed" },
        {
          id: "89",
          title: "Contact",
          owner: "Admin",
          scheduledDate: "2026-11-20",
        },
      ],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(3);
    });
    const preset = screen.getByTestId("publish-incremental-queue-preset-filter");
    expect(preset.textContent).toMatch(/My items/i);
    expect(
      screen.getByTestId("publish-incremental-queue-preset-count").textContent,
    ).toMatch(/3 of 3/);

    fireEvent.change(preset, { target: { value: "failed" } });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    expect(
      screen.getByTestId("publish-incremental-queue-row").textContent,
    ).toContain("88");
    expect(
      screen.getByTestId("publish-incremental-queue-preset-count").textContent,
    ).toMatch(/1 of 3/);

    fireEvent.change(preset, { target: { value: "scheduled" } });
    expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    expect(
      screen.getByTestId("publish-incremental-queue-row").textContent,
    ).toContain("89");

    fireEvent.change(preset, { target: { value: "mine" } });
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(2);
    });
    expect(publishApi.getIncrementalItems).toHaveBeenCalledTimes(1);
  });

  it("persists the preset choice and restores it on mount (#6471)", async () => {
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home" }],
    });
    const { unmount } = render(
      <DirtyFormProvider>
        <SiteWorkspace
          site={{ name: "MySite", siteId: 42 }}
          initialServerId="7"
          onBack={vi.fn()}
        />
      </DirtyFormProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    });
    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-preset-filter"),
      { target: { value: "failed" } },
    );
    expect(window.localStorage.getItem(QUEUE_PRESET_PREFERENCE_KEY)).toBe(
      "failed",
    );
    unmount();
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    // The restored "failed" preset is already active: the plain row is
    // filtered out and the select still offers the persisted value.
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-empty-filter"),
      ).toBeTruthy();
    });
    expect(
      (screen.getByTestId(
        "publish-incremental-queue-preset-filter",
      ) as HTMLSelectElement).value,
    ).toBe("failed");
    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-preset-filter"),
      { target: { value: "all" } },
    );
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    });
  });

  it("explains an empty mine preset when the sign-in name is unknown (#6471)", async () => {
    const userCurrentApi = await import("@/api/user/userCurrentApi");
    vi.mocked(userCurrentApi.getCurrentUserBasic).mockRejectedValue(
      new Error("denied"),
    );
    vi.mocked(publishApi.getIncrementalItems).mockResolvedValue({
      items: [{ id: "301", name: "Home", owner: "Admin" }],
    });
    renderWorkspace();
    await waitFor(() => {
      expect(screen.getByText("FTP-Prod")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("publish-incremental-preview-btn"));
    await waitFor(() => {
      expect(screen.getAllByTestId("publish-incremental-queue-row")).toHaveLength(1);
    });
    fireEvent.change(
      screen.getByTestId("publish-incremental-queue-preset-filter"),
      { target: { value: "mine" } },
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("publish-incremental-queue-preset-mine-unknown"),
      ).toBeTruthy();
    });
    expect(screen.queryAllByTestId("publish-incremental-queue-row")).toHaveLength(0);
  });
});
