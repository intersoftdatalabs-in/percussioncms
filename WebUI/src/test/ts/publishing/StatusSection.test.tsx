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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as itemHistoryApi from "@/api/publishing/itemHistoryApi";
import * as itemScheduleDatesApi from "@/api/publishing/itemScheduleDatesApi";
import * as publishApi from "@/api/publishing/publishApi";
import * as serversApi from "@/api/publishing/serversApi";
import * as statusApi from "@/api/publishing/statusApi";
import { MSG, message } from "@/i18n/message";
import { StatusSection } from "@/publishing/sections/StatusSection";
import type { PublishingJob } from "@/publishing/types";

vi.mock("@/api/publishing/statusApi", () => ({
  fetchCurrentJobs: vi.fn(),
  fetchLogDetails: vi.fn(),
}));

vi.mock("@/api/publishing/publishApi", () => ({
  publishSite: vi.fn(),
  incrementalPublishSite: vi.fn(),
}));

vi.mock("@/api/publishing/serversApi", () => ({
  stopPublishing: vi.fn(),
}));

vi.mock("@/api/publishing/itemHistoryApi", () => ({
  fetchItemPublishingHistory: vi.fn(),
}));

vi.mock("@/api/publishing/itemScheduleDatesApi", () => ({
  fetchItemScheduleDates: vi.fn(),
  saveItemScheduleDates: vi.fn(),
}));

const JOBS: PublishingJob[] = [
  {
    jobId: 4615,
    siteName: "FastForward",
    serverName: "Production",
    editionName: "Full",
    status: "Running",
    completedItems: 1,
    totalItems: 10,
  },
  {
    jobId: 4900,
    siteName: "FastForward",
    serverName: "Production",
    editionName: "Incremental",
    publishKind: "incremental",
    status: "Failed",
    errorMessage: "disk full",
    completedItems: 2,
    totalItems: 4,
  },
  {
    jobId: 4902,
    siteName: "OtherSite",
    serverName: "Production",
    editionName: "Full",
    status: "Failed",
    errorMessage: "bad host",
    completedItems: 0,
    totalItems: 2,
  },
  {
    jobId: 4901,
    siteName: "OtherSite",
    editionName: "Full",
    status: "Completed",
    completedItems: 3,
    totalItems: 3,
  },
];

describe("StatusSection (#4789 / #4887 / #6092)", () => {
  beforeEach(() => {
    vi.mocked(statusApi.fetchCurrentJobs)
      .mockReset()
      .mockResolvedValue(JOBS.map((j) => ({ ...j })) as never);
    vi.mocked(statusApi.fetchLogDetails).mockReset().mockResolvedValue({
      SitePublishItem: [],
    } as never);
    vi.mocked(publishApi.publishSite)
      .mockReset()
      .mockResolvedValue({ status: "Queuing content", jobid: 100 } as never);
    vi.mocked(publishApi.incrementalPublishSite)
      .mockReset()
      .mockResolvedValue({ status: "Queuing content", jobid: 101 } as never);
    vi.mocked(serversApi.stopPublishing).mockReset().mockResolvedValue({} as never);
    vi.mocked(itemHistoryApi.fetchItemPublishingHistory)
      .mockReset()
      .mockResolvedValue([] as never);
    vi.mocked(itemScheduleDatesApi.fetchItemScheduleDates)
      .mockReset()
      .mockResolvedValue({
        itemId: "",
        startDate: "",
        endDate: "",
        comments: "",
      } as never);
  });

  afterEach(() => {
    cleanup();
  });

  async function waitForRows() {
    await waitFor(() => {
      expect(screen.getByTestId("publish-status-job-4615")).toBeTruthy();
    });
  }

  it("renders rows with status error text, stop, and retry affordances", async () => {
    render(<StatusSection />);
    await waitForRows();
    expect(statusApi.fetchCurrentJobs).toHaveBeenCalled();
    // Failed/cancelled rows show the failure reason; running/completed do not.
    expect(screen.getByTestId("publish-status-error-4900").textContent).toBe(
      "disk full",
    );
    expect(screen.getByTestId("publish-status-error-4902").textContent).toBe(
      "bad host",
    );
    expect(screen.queryByTestId("publish-status-error-4615")).toBeNull();
    expect(screen.queryByTestId("publish-status-error-4901")).toBeNull();
    // Stop only for running; retry only for failed rows with site + server.
    expect(screen.getByTestId("publish-stop-job-4615")).toBeTruthy();
    expect(screen.queryByTestId("publish-stop-job-4900")).toBeNull();
    expect(screen.queryByTestId("publish-retry-job-4615")).toBeNull();
    expect(screen.getByTestId("publish-retry-job-4900")).toBeTruthy();
    expect(screen.getByTestId("publish-retry-job-4902")).toBeTruthy();
    expect(screen.queryByTestId("publish-retry-job-4901")).toBeNull();
  });

  it("filters by site and edition and distinguishes the empty-filter messages", async () => {
    render(<StatusSection />);
    await waitForRows();

    fireEvent.change(screen.getByTestId("publish-status-site-filter"), {
      target: { value: "other" },
    });
    expect(screen.queryByTestId("publish-status-job-4615")).toBeNull();
    expect(screen.getByTestId("publish-status-job-4901")).toBeTruthy();

    fireEvent.change(screen.getByTestId("publish-status-site-filter"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("publish-status-edition-filter"), {
      target: { value: "incremental" },
    });
    expect(screen.queryByTestId("publish-status-job-4615")).toBeNull();
    expect(screen.getByTestId("publish-status-job-4900")).toBeTruthy();

    fireEvent.change(screen.getByTestId("publish-status-edition-filter"), {
      target: { value: "zzz" },
    });
    expect(screen.getByTestId("publish-status-empty-filter").textContent).toBe(
      message(MSG.PUBLISH_EMPTY_EDITION_FILTER),
    );

    fireEvent.change(screen.getByTestId("publish-status-edition-filter"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("publish-status-site-filter"), {
      target: { value: "zzz" },
    });
    expect(screen.getByTestId("publish-status-empty-filter").textContent).toMatch(
      /No jobs match this site filter/,
    );
  });

  it("sorts rows by column header clicks", async () => {
    render(<StatusSection />);
    await waitForRows();

    const rowSites = () =>
      screen
        .getAllByTestId(/^publish-status-job-\d+$/)
        .map((el) => el.textContent ?? "");
    // Default: siteName ascending (FastForward before OtherSite).
    expect(rowSites()[0]).toBe("FastForward");
    expect(rowSites()[rowSites().length - 1]).toBe("OtherSite");
    const sortBtn = screen.getByTestId("status-sort-siteName");
    expect(sortBtn).toHaveAttribute(
      "aria-label",
      `Sort by ${message(MSG.PUBLISH_SECTION_SITES)}`,
    );
    fireEvent.click(sortBtn);
    expect(rowSites()[0]).toBe("OtherSite");
    expect(rowSites()[rowSites().length - 1]).toBe("FastForward");
    fireEvent.click(screen.getByTestId("status-sort-siteName"));
    expect(rowSites()[0]).toBe("FastForward");
  });

  it("opens the job detail panel on row click and closes it without stopping", async () => {
    render(<StatusSection />);
    await waitForRows();
    fireEvent.click(screen.getByTestId("publish-status-job-4900"));
    expect(await screen.findByTestId("publish-status-job-detail")).toBeTruthy();
    expect(screen.getByTestId("publish-status-detail-job-id").textContent).toBe(
      "4900",
    );
    expect(screen.getByTestId("publish-status-detail-error").textContent).toBe(
      "disk full",
    );
    await screen.findByTestId("publish-status-items-empty");
    fireEvent.click(screen.getByTestId("publish-status-job-detail-close"));
    expect(screen.queryByTestId("publish-status-job-detail")).toBeNull();
    expect(serversApi.stopPublishing).not.toHaveBeenCalled();
  });

  it("stops a running job only after confirm", async () => {
    render(<StatusSection />);
    await waitForRows();

    fireEvent.click(screen.getByTestId("publish-stop-job-4615"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-cancel"));
    expect(serversApi.stopPublishing).not.toHaveBeenCalled();

    const before = vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length;
    fireEvent.click(screen.getByTestId("publish-stop-job-4615"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-ok"));
    await waitFor(() => {
      expect(serversApi.stopPublishing).toHaveBeenCalledWith(4615);
    });
    await waitFor(() => {
      expect(
        vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length,
      ).toBeGreaterThan(before);
    });
  });

  it("maps a stop failure to the error alert", async () => {
    vi.mocked(serversApi.stopPublishing).mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(<StatusSection />);
    await waitForRows();
    fireEvent.click(screen.getByTestId("publish-stop-job-4615"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        message(MSG.PUBLISH_FORBIDDEN),
      );
    });
  });

  it("retries a failed job only after confirm, using incremental vs full publish", async () => {
    render(<StatusSection />);
    await waitForRows();

    fireEvent.click(screen.getByTestId("publish-retry-job-4900"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-cancel"));
    expect(publishApi.incrementalPublishSite).not.toHaveBeenCalled();

    const before = vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length;
    fireEvent.click(screen.getByTestId("publish-retry-job-4900"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.incrementalPublishSite).toHaveBeenCalledWith(
        "FastForward",
        "Production",
      );
    });
    expect(publishApi.publishSite).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(
        vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length,
      ).toBeGreaterThan(before);
    });

    fireEvent.click(screen.getByTestId("publish-retry-job-4902"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-ok"));
    await waitFor(() => {
      expect(publishApi.publishSite).toHaveBeenCalledWith(
        "OtherSite",
        "Production",
      );
    });
  });

  it("shows a bad-config retry response as an error and does not refresh", async () => {
    vi.mocked(publishApi.publishSite).mockResolvedValueOnce({
      status: "BADCONFIG",
      warningMessage: "missing host",
    } as never);
    render(<StatusSection />);
    await waitForRows();
    const before = vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length;
    fireEvent.click(screen.getByTestId("publish-retry-job-4902"));
    fireEvent.click(await screen.findByTestId("publish-status-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toMatch(/missing host/i);
    });
    expect(vi.mocked(statusApi.fetchCurrentJobs).mock.calls.length).toBe(before);
  });

  it("opens the detail panel for focusJob and clears the focus on close", async () => {
    const onFocusJobClear = vi.fn();
    render(
      <StatusSection
        focusJob={{ id: "4615", token: 1 }}
        onFocusJobClear={onFocusJobClear}
      />,
    );
    expect(await screen.findByTestId("publish-status-detail-job-id")).toHaveTextContent(
      "4615",
    );
    fireEvent.click(screen.getByTestId("publish-status-job-detail-close"));
    expect(screen.queryByTestId("publish-status-job-detail")).toBeNull();
    expect(onFocusJobClear).toHaveBeenCalledTimes(1);
  });

  it("preselects the deep-linked request only when it is in the loaded list", async () => {
    const { unmount } = render(<StatusSection initialRequestId="4900" />);
    expect(await screen.findByTestId("publish-status-detail-job-id")).toHaveTextContent(
      "4900",
    );
    unmount();

    vi.mocked(statusApi.fetchCurrentJobs).mockResolvedValueOnce([] as never);
    render(<StatusSection initialRequestId="9999" />);
    await waitFor(() => {
      expect(screen.getByText(message(MSG.PUBLISH_EMPTY_JOBS))).toBeTruthy();
    });
    expect(screen.queryByTestId("publish-status-job-detail")).toBeNull();
  });

  it("shows the empty list message and the load error alert", async () => {
    vi.mocked(statusApi.fetchCurrentJobs).mockResolvedValueOnce([] as never);
    render(<StatusSection />);
    expect(
      await screen.findByText(message(MSG.PUBLISH_EMPTY_JOBS)),
    ).toBeTruthy();
    expect(screen.queryByTestId("publish-status-table")).toBeNull();
    cleanup();

    vi.mocked(statusApi.fetchCurrentJobs).mockRejectedValueOnce(new Error("down"));
    render(<StatusSection />);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(MSG.PUBLISH_ERROR),
      );
    });
  });
});
