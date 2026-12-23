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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LogsSection } from "@/publishing/sections/LogsSection";
import { MSG } from "@/i18n/message";

const fetchPublishingLogs = vi.fn();
const purgePublishingLogs = vi.fn();

vi.mock("@/api/home/homeApi", () => ({
  fetchSites: vi.fn().mockResolvedValue([{ name: "FastForward", id: "1" }]),
}));

vi.mock("@/api/publishing/statusApi", () => ({
  fetchPublishingLogs: (...args: unknown[]) => fetchPublishingLogs(...args),
  fetchLogDetails: vi.fn(),
  purgePublishingLogs: (...args: unknown[]) => purgePublishingLogs(...args),
}));

vi.mock("@/api/publishing/itemHistoryApi", () => ({
  fetchItemPublishingHistory: vi.fn().mockResolvedValue([]),
}));

const LOGS = [
  { jobId: 10, siteName: "FastForward", serverName: "prod", status: "Completed" },
  { jobId: 11, siteName: "Marketing", serverName: "stage", status: "Failed" },
];

async function selectRowAndOpenPurgeDialog(jobId: number): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId(`publish-log-row-${jobId}`)).toBeTruthy();
  });
  const checkbox = screen
    .getByTestId(`publish-log-row-${jobId}`)
    .querySelector<HTMLInputElement>("input[type='checkbox']");
  expect(checkbox).not.toBeNull();
  fireEvent.click(checkbox as HTMLInputElement);
  fireEvent.click(screen.getByTestId("publish-logs-purge"));
  expect(screen.getByTestId("publish-logs-purge-confirm")).toBeTruthy();
  expect(screen.getByTestId("publish-logs-purge-cancel")).toBeTruthy();
}

describe("LogsSection purge dialog i18n (#8921)", () => {
  beforeEach(() => {
    fetchPublishingLogs.mockReset();
    fetchPublishingLogs.mockResolvedValue(LOGS);
    purgePublishingLogs.mockReset();
    purgePublishingLogs.mockResolvedValue(undefined);
  });

  afterEach(() => {
    delete window.I18N;
  });

  it("pins the catalogued MSG keys for prompt, Confirm, and Cancel", () => {
    expect(MSG.PUBLISH.SECTIONS.LOGS.PURGE_CONFIRM_PROMPT).toBe(
      "perc.ui.publish.sections.logs@Confirm purge of {0} log(s)?",
    );
    expect(MSG.PUBLISH.SECTIONS.LOGS.PURGE_CONFIRM).toBe(
      "perc.ui.publish.modern@Confirm",
    );
    expect(MSG.PUBLISH.SECTIONS.LOGS.PURGE_CANCEL).toBe(
      "perc.ui.publish.modern@Cancel",
    );
  });

  it("renders the English fallback prompt and button labels, and Cancel posts nothing", async () => {
    render(<LogsSection />);
    await selectRowAndOpenPurgeDialog(10);

    expect(screen.getByRole("dialog").textContent).toContain(
      "Confirm purge of 1 log(s)?",
    );
    expect(
      screen.getByTestId("publish-logs-purge-confirm").textContent,
    ).toBe("Confirm");
    expect(screen.getByTestId("publish-logs-purge-cancel").textContent).toBe(
      "Cancel",
    );

    fireEvent.click(screen.getByTestId("publish-logs-purge-cancel"));
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(purgePublishingLogs).not.toHaveBeenCalled();
  });

  it("routes prompt and button labels through the TMX catalog", async () => {
    window.I18N = {
      message: (key: string, args?: unknown[]) => {
        if (key === MSG.PUBLISH.SECTIONS.LOGS.PURGE_CONFIRM_PROMPT) {
          return `CATALOG_PURGE_PROMPT:${args?.[0] ?? ""}`;
        }
        if (key === MSG.PUBLISH.SECTIONS.LOGS.PURGE_CONFIRM) {
          return "CATALOG_CONFIRM";
        }
        if (key === MSG.PUBLISH.SECTIONS.LOGS.PURGE_CANCEL) {
          return "CATALOG_CANCEL";
        }
        return key.slice(key.lastIndexOf("@") + 1);
      },
    };
    render(<LogsSection />);
    await selectRowAndOpenPurgeDialog(10);

    expect(screen.getByRole("dialog").textContent).toContain(
      "CATALOG_PURGE_PROMPT:1",
    );
    expect(
      screen.getByTestId("publish-logs-purge-confirm").textContent,
    ).toBe("CATALOG_CONFIRM");
    expect(screen.getByTestId("publish-logs-purge-cancel").textContent).toBe(
      "CATALOG_CANCEL",
    );
  });

  it("Confirm posts the selection once", async () => {
    render(<LogsSection />);
    await selectRowAndOpenPurgeDialog(10);

    fireEvent.click(screen.getByTestId("publish-logs-purge-confirm"));
    await waitFor(() => {
      expect(purgePublishingLogs).toHaveBeenCalledTimes(1);
    });
    expect(purgePublishingLogs).toHaveBeenCalledWith(["10"]);
  });
});
