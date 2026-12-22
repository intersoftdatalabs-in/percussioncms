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
import { afterEach, describe, expect, it, vi } from "vitest";
import { MSG, message } from "@/i18n/message";
import { StatusJobDetailPanel } from "@/publishing/components/StatusJobDetailPanel";
import type { PublishingJob } from "@/publishing/types";

const JOB: PublishingJob = {
  jobId: 4886,
  siteName: "FastForward",
  editionName: "Full",
  status: "Failed",
  errorMessage: "disk full",
};

describe("StatusJobDetailPanel (#4886)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the job fields and loads its content items", async () => {
    const loadItems = vi.fn().mockResolvedValue({
      SitePublishItem: [
        { contentid: 42, title: "Home" },
        { contentid: 0, name: "draft" },
      ],
    });
    render(
      <StatusJobDetailPanel
        job={JOB}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    expect(screen.getByTestId("publish-status-detail-job-id").textContent).toBe(
      "4886",
    );
    expect(screen.getByTestId("publish-status-detail-site").textContent).toBe(
      "FastForward",
    );
    expect(screen.getByTestId("publish-status-detail-edition").textContent).toBe(
      "Full",
    );
    expect(screen.getByTestId("publish-status-detail-status").textContent).toBe(
      "Failed",
    );
    expect(screen.getByTestId("publish-status-detail-error").textContent).toBe(
      "disk full",
    );

    await waitFor(() => {
      expect(screen.getByTestId("publish-status-items")).toBeTruthy();
    });
    expect(loadItems).toHaveBeenCalledWith("4886");
    expect(screen.getByTestId("publish-status-item-id-42").textContent).toBe("42");
    expect(screen.getByTestId("publish-status-item-name-42").textContent).toBe(
      "Home",
    );
    // Row with no usable content id shows em-dash values and no Open button.
    expect(screen.getByTestId("publish-status-item-id-row-1").textContent).toBe("—");
    expect(screen.getByTestId("publish-status-item-name-row-1").textContent).toBe(
      "draft",
    );
    expect(screen.queryByTestId("publish-status-open-item-0")).toBeNull();
  });

  it("shows a loading row, then the empty state for a job with no items", async () => {
    let resolveItems: (value: unknown) => void = () => undefined;
    const loadItems = vi.fn(
      () =>
        new Promise<unknown>((resolve) => {
          resolveItems = resolve;
        }),
    );
    render(
      <StatusJobDetailPanel
        job={JOB}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    expect(screen.getByTestId("publish-status-items-loading").textContent).toBe(
      message(MSG.PUBLISH_LOADING),
    );
    resolveItems({ SitePublishItem: [] });
    expect(await screen.findByTestId("publish-status-items-empty")).toHaveTextContent(
      message(MSG.PUBLISH.STATUS_DETAIL.ITEMS_EMPTY),
    );
  });

  it.each([
    [{ status: 403, statusText: "Forbidden", body: {} }, MSG.PUBLISH.STATUS_DETAIL.ITEMS_FORBIDDEN],
    [{ status: 404, statusText: "Not Found", body: {} }, MSG.PUBLISH.STATUS_DETAIL.ITEMS_NOT_FOUND],
    [new Error("down"), MSG.PUBLISH.STATUS_DETAIL.ITEMS_FAILED],
  ])("maps an item-list failure to its named message", async (err, key) => {
    render(
      <StatusJobDetailPanel
        job={JOB}
        onClose={() => undefined}
        loadItems={vi.fn().mockRejectedValue(err)}
      />,
    );
    const alert = await screen.findByTestId("publish-status-items-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.textContent).toBe(message(key));
  });

  it("hides the error row for a non-failed status and skips loading when the job has no id", () => {
    const loadItems = vi.fn();
    const onViewLogs = vi.fn();
    render(
      <StatusJobDetailPanel
        job={{ status: "Running", errorMessage: "should not show" }}
        onClose={() => undefined}
        onViewLogs={onViewLogs}
        loadItems={loadItems}
      />,
    );
    expect(loadItems).not.toHaveBeenCalled();
    expect(screen.queryByTestId("publish-status-detail-error")).toBeNull();
    expect(screen.queryByTestId("publish-status-open-logs")).toBeNull();
    expect(screen.getByTestId("publish-status-items-empty")).toBeTruthy();
  });

  it("offers View logs when provided and closes without stopping the job", async () => {
    const onClose = vi.fn();
    const onViewLogs = vi.fn();
    render(
      <StatusJobDetailPanel
        job={JOB}
        onClose={onClose}
        onViewLogs={onViewLogs}
        loadItems={vi.fn().mockResolvedValue({ SitePublishItem: [] })}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-status-open-logs"));
    expect(onViewLogs).toHaveBeenCalledWith("4886");
    fireEvent.click(screen.getByTestId("publish-status-job-detail-close"));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onViewLogs).toHaveBeenCalledTimes(1);
  });

  const OPEN_FAILURES: Array<{
    result: { ok: false; reason: "forbidden" | "not_found" | "missing_id" | "failed" };
    key: string;
  }> = [
    { result: { ok: false, reason: "forbidden" }, key: MSG.PUBLISH_LOG_ITEM_FORBIDDEN },
    { result: { ok: false, reason: "not_found" }, key: MSG.PUBLISH_LOG_ITEM_NOT_FOUND },
    { result: { ok: false, reason: "missing_id" }, key: MSG.PUBLISH_LOG_ITEM_NO_ID },
    { result: { ok: false, reason: "failed" }, key: MSG.PUBLISH_LOG_ITEM_OPEN_FAILED },
  ];

  it.each(OPEN_FAILURES)(
    "reports item open failure ($result.reason)",
    async ({ result, key }) => {
      const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
      const openItem = vi.fn().mockResolvedValue(result);
      render(
        <StatusJobDetailPanel
          job={JOB}
          onClose={() => undefined}
          loadItems={vi.fn().mockResolvedValue({
            SitePublishItem: [{ contentid: 42, title: "Home" }],
          })}
          openItem={openItem}
        />,
      );
      const open = await screen.findByTestId("publish-status-open-item-42");
      fireEvent.click(open);
      await waitFor(() => {
        expect(screen.getByTestId("publish-status-item-open-error").textContent).toBe(
          message(key),
        );
      });
      expect(openItem).toHaveBeenCalledWith(42, null);
      openSpy.mockRestore();
    },
  );

  it("maps a rejected open to the generic failure and disables buttons while opening", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    let rejectOpen: (err: unknown) => void = () => undefined;
    const openItem = vi.fn(
      () =>
        new Promise<never>((_resolve, reject) => {
          rejectOpen = reject;
        }),
    );
    render(
      <StatusJobDetailPanel
        job={JOB}
        onClose={() => undefined}
        loadItems={vi.fn().mockResolvedValue({
          SitePublishItem: [
            { contentid: 42, title: "Home" },
            { contentid: 43, title: "About" },
          ],
        })}
        openItem={openItem}
      />,
    );
    fireEvent.click(await screen.findByTestId("publish-status-open-item-42"));
    expect(screen.getByTestId("publish-status-open-item-42")).toBeDisabled();
    expect(screen.getByTestId("publish-status-open-item-43")).toBeDisabled();

    rejectOpen(new Error("popup blocked"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-status-item-open-error").textContent).toBe(
        message(MSG.PUBLISH_LOG_ITEM_OPEN_FAILED),
      );
    });
    expect(screen.getByTestId("publish-status-open-item-42")).not.toBeDisabled();
    openSpy.mockRestore();
  });
});
