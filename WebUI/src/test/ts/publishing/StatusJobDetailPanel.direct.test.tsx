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
import { StatusJobDetailPanel } from "@/publishing/components/StatusJobDetailPanel";
import type { PublishingJob } from "@/publishing/types";

const JOB_A: PublishingJob = {
  jobId: 100,
  siteName: "Site A",
  editionName: "Full",
  status: "Failed",
  errorMessage: "first failure",
};
const JOB_B: PublishingJob = {
  jobId: 200,
  siteName: "Site B",
  editionName: "Delta",
  status: "Failed",
  errorMessage: "second failure",
};

/**
 * Direct lifecycle branches of StatusJobDetailPanel (#9199) beyond
 * StatusJobDetailPanel.component.test.tsx: job-change reload, stale
 * response suppression, and the successful-open path.
 */
describe("StatusJobDetailPanel lifecycle (#9199)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("reloads items and job fields when the job changes", async () => {
    const loadItems = vi.fn(async (jobId: string) => ({
      SitePublishItem: [
        jobId === "100"
          ? { contentid: 1, title: "Alpha" }
          : { contentid: 2, title: "Beta" },
      ],
    }));
    const { rerender } = render(
      <StatusJobDetailPanel
        job={JOB_A}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    expect(await screen.findByTestId("publish-status-item-name-1")).toHaveTextContent(
      "Alpha",
    );

    rerender(
      <StatusJobDetailPanel
        job={JOB_B}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    expect(
      screen.getByTestId("publish-status-detail-job-id").textContent,
    ).toBe("200");
    expect(screen.getByTestId("publish-status-detail-error").textContent).toBe(
      "second failure",
    );
    expect(await screen.findByTestId("publish-status-item-name-2")).toHaveTextContent(
      "Beta",
    );
    expect(screen.queryByTestId("publish-status-item-name-1")).toBeNull();
    expect(loadItems).toHaveBeenCalledWith("200");
  });

  it("ignores a stale load that resolves after the job changed", async () => {
    let resolveStale: (value: unknown) => void = () => undefined;
    const loadItems = vi.fn((jobId: string) =>
      jobId === "100"
        ? new Promise<unknown>((resolve) => {
            resolveStale = resolve;
          })
        : Promise.resolve({
            SitePublishItem: [{ contentid: 2, title: "Beta" }],
          }),
    );
    const { rerender } = render(
      <StatusJobDetailPanel
        job={JOB_A}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    rerender(
      <StatusJobDetailPanel
        job={JOB_B}
        onClose={() => undefined}
        loadItems={loadItems}
      />,
    );
    expect(await screen.findByTestId("publish-status-item-name-2")).toHaveTextContent(
      "Beta",
    );

    resolveStale({ SitePublishItem: [{ contentid: 1, title: "Stale Alpha" }] });
    // Give the stale continuation a chance to (incorrectly) render.
    await waitFor(() =>
      expect(screen.getByTestId("publish-status-item-name-2")).toBeTruthy(),
    );
    expect(screen.queryByTestId("publish-status-item-name-1")).toBeNull();
    expect(screen.queryByText("Stale Alpha")).toBeNull();
  });

  it("keeps the panel error-free and re-enables Open after a successful open", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    const openItem = vi.fn().mockResolvedValue({ ok: true });
    render(
      <StatusJobDetailPanel
        job={JOB_A}
        onClose={() => undefined}
        loadItems={vi.fn().mockResolvedValue({
          SitePublishItem: [{ contentid: 42, title: "Home" }],
        })}
        openItem={openItem}
      />,
    );
    fireEvent.click(await screen.findByTestId("publish-status-open-item-42"));
    await waitFor(() => expect(openItem).toHaveBeenCalledWith(42, null));
    await waitFor(() =>
      expect(screen.getByTestId("publish-status-open-item-42")).not.toBeDisabled(),
    );
    expect(screen.queryByTestId("publish-status-item-open-error")).toBeNull();
    openSpy.mockRestore();
  });

  it("shows an em dash for a row with an id but no title", async () => {
    render(
      <StatusJobDetailPanel
        job={JOB_A}
        onClose={() => undefined}
        loadItems={vi.fn().mockResolvedValue({
          SitePublishItem: [{ contentid: 9 }],
        })}
      />,
    );
    expect(await screen.findByTestId("publish-status-item-name-9")).toHaveTextContent(
      "—",
    );
    expect(screen.getByTestId("publish-status-item-id-9")).toHaveTextContent("9");
  });
});
