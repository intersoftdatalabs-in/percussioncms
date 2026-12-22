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
import * as homeApi from "@/api/home/homeApi";
import * as runtimeApi from "@/api/publishing/runtimeApi";
import * as serversApi from "@/api/publishing/serversApi";
import { MSG, message } from "@/i18n/message";
import { RuntimeSection } from "@/publishing/sections/RuntimeSection";

vi.mock("@/api/home/homeApi", () => ({
  fetchSites: vi.fn(),
}));

vi.mock("@/api/publishing/serversApi", () => ({
  listServers: vi.fn(),
}));

vi.mock("@/api/publishing/runtimeApi", () => ({
  listRuntimeEditions: vi.fn(),
  startEditionJob: vi.fn(),
  stopRuntimeJob: vi.fn(),
  demandPublish: vi.fn(),
  clearSiteItems: vi.fn(),
  purgeRuntimeJobLog: vi.fn(),
}));

const RT = MSG.PUBLISH.SECTIONS.RUNTIME;

const EDITIONS = [
  { editionId: "10", name: "Full", runningJobId: 0, pubServerId: "7" },
  {
    editionId: "11",
    name: "Demand",
    runningJobId: 99,
    jobStatus: "Running",
    pubServerId: "7",
  },
];

async function waitForRuntimeLoaded() {
  render(<RuntimeSection />);
  await waitFor(() => {
    expect(screen.getByTestId("runtime-start-10")).toBeTruthy();
    expect(screen.getByTestId("runtime-start-11")).toBeTruthy();
  });
}

describe("RuntimeSection (#4838)", () => {
  beforeEach(() => {
    vi.mocked(homeApi.fetchSites).mockReset().mockResolvedValue([
      { name: "SiteA", siteId: "1" } as never,
    ]);
    vi.mocked(serversApi.listServers).mockReset().mockResolvedValue([
      { serverId: "7", serverName: "LocalFS" } as never,
    ]);
    vi.mocked(runtimeApi.listRuntimeEditions)
      .mockReset()
      .mockResolvedValue(EDITIONS as never);
    vi.mocked(runtimeApi.startEditionJob)
      .mockReset()
      .mockResolvedValue({ jobId: 88, status: "started" } as never);
    vi.mocked(runtimeApi.stopRuntimeJob)
      .mockReset()
      .mockResolvedValue({ jobId: 99, status: "cancelled" } as never);
    vi.mocked(runtimeApi.demandPublish)
      .mockReset()
      .mockResolvedValue({
        requestId: 5,
        delivered: 2,
        status: "queued",
      } as never);
    vi.mocked(runtimeApi.clearSiteItems).mockReset().mockResolvedValue(undefined as never);
    vi.mocked(runtimeApi.purgeRuntimeJobLog)
      .mockReset()
      .mockResolvedValue(undefined as never);
  });

  afterEach(() => {
    cleanup();
  });

  it("loads sites, servers, and editions; shows idle/running state and actions", async () => {
    await waitForRuntimeLoaded();
    expect(homeApi.fetchSites).toHaveBeenCalled();
    await waitFor(() => {
      expect(serversApi.listServers).toHaveBeenCalledWith("1");
    });
    // The second reload runs once the publish-server picker defaults to the
    // first server returned for the selected site.
    await waitFor(() => {
      expect(runtimeApi.listRuntimeEditions).toHaveBeenCalledWith("1", "7");
    });
    expect(screen.getByTestId("publish-section-runtime")).toBeTruthy();
    expect(screen.queryByTestId("runtime-editions-empty")).toBeNull();
    expect(screen.getByTestId("runtime-start-10")).toBeTruthy();
    expect(screen.getByTestId("runtime-start-11")).toBeTruthy();
    // Stop and Open job are offered for the running edition only.
    expect(screen.queryByTestId("runtime-stop-10")).toBeNull();
    expect(screen.getByTestId("runtime-stop-11")).toBeTruthy();
    expect(screen.queryByTestId("runtime-open-job-10")).toBeNull();
    expect(screen.getByTestId("runtime-open-job-11")).toBeDisabled();
  });

  it("shows the site and publish-server picker options", async () => {
    await waitForRuntimeLoaded();
    expect(screen.getByLabelText(message(RT.SITE_PICKER_ARIA))).toHaveValue("1");
    await waitFor(() => {
      expect(screen.getByTestId("runtime-pub-server")).toHaveValue("7");
    });
  });

  it("filters editions by name and shows the no-match state", async () => {
    await waitForRuntimeLoaded();
    fireEvent.change(screen.getByTestId("runtime-edition-filter"), {
      target: { value: "dem" },
    });
    expect(screen.queryByTestId("runtime-start-10")).toBeNull();
    expect(screen.getByTestId("runtime-start-11")).toBeTruthy();
    expect(screen.queryByTestId("runtime-editions-filter-empty")).toBeNull();

    fireEvent.change(screen.getByTestId("runtime-edition-filter"), {
      target: { value: "zzz" },
    });
    expect(screen.getByTestId("runtime-editions-filter-empty").textContent).toBe(
      message(MSG.PUBLISH_EMPTY_RUNTIME_NAME_FILTER),
    );

    fireEvent.change(screen.getByTestId("runtime-edition-filter"), {
      target: { value: "" },
    });
    expect(screen.getByTestId("runtime-start-10")).toBeTruthy();
  });

  it("selects an edition and updates the demand help text", async () => {
    await waitForRuntimeLoaded();
    expect(screen.getByText(/Selected edition: 10/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Demand" }));
    await waitFor(() => {
      expect(screen.getByText(/Selected edition: 11/)).toBeTruthy();
    });
  });

  it("starts an edition, shows the last result, and reloads the list", async () => {
    await waitForRuntimeLoaded();
    const before = vi.mocked(runtimeApi.listRuntimeEditions).mock.calls.length;
    fireEvent.click(screen.getByTestId("runtime-start-10"));
    await waitFor(() => {
      expect(runtimeApi.startEditionJob).toHaveBeenCalledWith("10");
    });
    await waitFor(() => {
      expect(screen.getByTestId("runtime-job-status").textContent).toContain(
        "started",
      );
    });
    await waitFor(() => {
      expect(
        vi.mocked(runtimeApi.listRuntimeEditions).mock.calls.length,
      ).toBeGreaterThan(before);
    });
  });

  it("maps a running-edition conflict to the busy message", async () => {
    vi.mocked(runtimeApi.startEditionJob).mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: {
        Errors: {
          globalError: {
            code: "java.lang.IllegalStateException",
            defaultMessage:
              "Cannot start edition that is currently running: 99",
          },
        },
      },
    });
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByTestId("runtime-start-10"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(MSG.PUBLISH_EDITION_BUSY),
      );
    });
  });

  it("shows a generic start failure message", async () => {
    vi.mocked(runtimeApi.startEditionJob).mockRejectedValueOnce(new Error("kaboom"));
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByTestId("runtime-start-10"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("kaboom");
    });
  });

  it("stops a running job and reports failure", async () => {
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByTestId("runtime-stop-11"));
    await waitFor(() => {
      expect(runtimeApi.stopRuntimeJob).toHaveBeenCalledWith(99);
    });
    await waitFor(() => {
      expect(screen.getByTestId("runtime-job-status").textContent).toContain(
        "cancelled",
      );
    });

    vi.mocked(runtimeApi.stopRuntimeJob).mockRejectedValueOnce(
      new Error("stop failed"),
    );
    fireEvent.click(screen.getByTestId("runtime-stop-11"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("stop failed");
    });
  });

  it("opens a running job through the onOpenRunningJob callback", async () => {
    const onOpenRunningJob = vi.fn();
    render(<RuntimeSection onOpenRunningJob={onOpenRunningJob} />);
    await waitFor(() => {
      expect(screen.getByTestId("runtime-open-job-11")).toBeTruthy();
    });
    const open = screen.getByTestId("runtime-open-job-11");
    expect(open).not.toBeDisabled();
    fireEvent.click(open);
    expect(onOpenRunningJob).toHaveBeenCalledWith("99");
  });

  it("requires content ids before queuing demand, then queues parsed ids", async () => {
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByTestId("runtime-demand-submit"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(RT.DEMAND_NEED_IDS),
      );
    });
    expect(runtimeApi.demandPublish).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("runtime-demand-ids"), {
      target: { value: "5, 6;7  8" },
    });
    fireEvent.click(screen.getByTestId("runtime-demand-submit"));
    await waitFor(() => {
      expect(runtimeApi.demandPublish).toHaveBeenCalledWith("10", {
        contentIds: ["5", "6", "7", "8"],
      });
    });
    await waitFor(() => {
      const status = screen.getByTestId("runtime-job-status").textContent ?? "";
      expect(status).toContain("queued");
      expect(status).toContain("request 5");
      expect(status).toContain("delivered 2");
    });
  });

  it("reports a demand failure", async () => {
    vi.mocked(runtimeApi.demandPublish).mockRejectedValueOnce(new Error("no demand"));
    await waitForRuntimeLoaded();
    fireEvent.change(screen.getByTestId("runtime-demand-ids"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByTestId("runtime-demand-submit"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("no demand");
    });
  });

  it("clears the site only after confirm; cancel keeps the site", async () => {
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByRole("button", { name: message(RT.CLEAR_SITE) }));
    expect(await screen.findByTestId("publish-runtime-confirm-body")).toHaveTextContent(
      message(RT.CONFIRM_CLEAR),
    );
    fireEvent.click(screen.getByTestId("publish-runtime-confirm-cancel"));
    expect(runtimeApi.clearSiteItems).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: message(RT.CLEAR_SITE) }));
    fireEvent.click(await screen.findByTestId("publish-runtime-confirm-ok"));
    await waitFor(() => {
      expect(runtimeApi.clearSiteItems).toHaveBeenCalledWith("1");
    });
    await waitFor(() => {
      expect(screen.getByTestId("runtime-job-status").textContent).toContain(
        "site cleared",
      );
    });
  });

  it("requires a job id to purge, then confirms with the id in the body", async () => {
    await waitForRuntimeLoaded();
    fireEvent.click(screen.getByRole("button", { name: message(RT.PURGE_LOG) }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(RT.NEED_JOB_ID),
      );
    });
    expect(runtimeApi.purgeRuntimeJobLog).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(message(RT.PURGE_JOB_LOG)), {
      target: { value: " 77 " },
    });
    fireEvent.click(screen.getByRole("button", { name: message(RT.PURGE_LOG) }));
    expect(await screen.findByTestId("publish-runtime-confirm-body")).toHaveTextContent(
      /Purge log for job\s*77\s*\?/,
    );
    fireEvent.click(screen.getByTestId("publish-runtime-confirm-ok"));
    await waitFor(() => {
      expect(runtimeApi.purgeRuntimeJobLog).toHaveBeenCalledWith("77");
    });
    await waitFor(() => {
      const status = screen.getByTestId("runtime-job-status").textContent ?? "";
      expect(status).toContain("log purged");
      expect(status).toContain("job 77");
    });
  });

  it("surfaces site, edition-load, and clear-site failures", async () => {
    vi.mocked(homeApi.fetchSites).mockRejectedValueOnce(new Error("no sites"));
    render(<RuntimeSection />);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(MSG.PUBLISH_ERROR),
      );
    });
    cleanup();

    vi.mocked(runtimeApi.listRuntimeEditions).mockRejectedValueOnce(
      new Error("no editions"),
    );
    render(<RuntimeSection />);
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe(
        message(MSG.PUBLISH_ERROR),
      );
    });
    cleanup();

    vi.mocked(runtimeApi.clearSiteItems).mockRejectedValueOnce(new Error("clear denied"));
    render(<RuntimeSection />);
    await waitFor(() => {
      expect(screen.getByTestId("runtime-start-10")).toBeTruthy();
    });
    fireEvent.click(screen.getByRole("button", { name: message(RT.CLEAR_SITE) }));
    fireEvent.click(await screen.findByTestId("publish-runtime-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toBe("clear denied");
    });
  });
});
