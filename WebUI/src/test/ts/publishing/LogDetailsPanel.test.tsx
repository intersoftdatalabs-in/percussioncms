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
import { MSG, message } from "@/i18n/message";
import { LogDetailsPanel } from "@/publishing/components/LogDetailsPanel";

const DETAILS = {
  SitePublishItem: [
    {
      contentid: 44,
      revisionid: 2,
      templateid: 9,
      fileName: "index.html",
      fileLocation: "/sites/ff/index.html",
      status: "Success",
      operation: "publish",
      elapsedTime: 12,
    },
    {
      contentid: "not-a-number",
      fileName: "",
      fileLocation: "",
      status: "Failed",
      operation: "publish",
    },
    {
      contentid: 46,
      fileName: "about.html",
      fileLocation: "/sites/ff/about.html",
      status: "Success",
      operation: "publish",
    },
  ],
};

describe("LogDetailsPanel (OPS-23)", () => {
  let openSpy: ReturnType<typeof vi.spyOn>;

  beforeEach(() => {
    openSpy = vi.spyOn(window, "open").mockReturnValue(null);
  });

  afterEach(() => {
    openSpy.mockRestore();
    cleanup();
  });

  it("renders the header, job summary fields, and closes from Back", () => {
    const onClose = vi.fn();
    render(
      <LogDetailsPanel
        details={DETAILS}
        jobSummary={{
          jobId: 44,
          siteName: "FastForward",
          serverName: "Production",
          status: "Failed",
          errorMessage: "disk full",
        }}
        onClose={onClose}
      />,
    );
    expect(screen.getByTestId("publish-log-details").textContent).toContain("44");
    expect(screen.getByTestId("publish-log-details").textContent).toContain(
      "FastForward",
    );
    expect(screen.getByTestId("publish-log-details").textContent).toContain(
      "Production",
    );
    expect(screen.getByTestId("publish-log-detail-error").textContent).toBe(
      "disk full",
    );
    expect(
      screen.getByTestId("publish-log-details").textContent,
    ).toContain("3 publish item(s) attempted");
    fireEvent.click(screen.getAllByRole("button", { name: message(MSG.PUBLISH_BACK) })[0]!);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("omits the failure reason row for blank error text and shows the empty state", () => {
    render(
      <LogDetailsPanel
        details={null}
        jobSummary={{ jobId: 9, errorMessage: "   " }}
        onClose={() => undefined}
      />,
    );
    expect(screen.queryByTestId("publish-log-detail-error")).toBeNull();
    expect(screen.queryByTestId("publish-log-details-table")).toBeNull();
    expect(screen.queryByTestId("publish-log-item-filter")).toBeNull();
    expect(screen.getByTestId("publish-log-details").textContent).toContain(
      message(MSG.PUBLISH_EMPTY_LOGS),
    );
  });

  it("filters the item table by status, operation, or location text", () => {
    render(<LogDetailsPanel details={DETAILS} onClose={() => undefined} />);
    const table = screen.getByTestId("publish-log-details-table");
    expect(table.textContent).toContain("index.html");
    expect(table.textContent).toContain("about.html");

    fireEvent.change(screen.getByTestId("publish-log-item-filter"), {
      target: { value: "failed" },
    });
    expect(screen.getByTestId("publish-log-details-table").textContent).not.toContain(
      "index.html",
    );
    expect(
      screen.getByTestId("publish-log-details-table").textContent,
    ).toContain("Failed");

    fireEvent.change(screen.getByTestId("publish-log-item-filter"), {
      target: { value: "about" },
    });
    expect(screen.getByTestId("publish-log-details-table").textContent).toContain(
      "about.html",
    );
    expect(screen.getByTestId("publish-log-details-table").textContent).not.toContain(
      "Failed",
    );
  });

  it("opens the selected item detail with all fields and returns to the list", () => {
    render(<LogDetailsPanel details={DETAILS} onClose={() => undefined} />);
    const viewButtons = screen.getAllByRole("button", { name: /item details/i });
    fireEvent.click(viewButtons[0]!);
    const detail = screen.getByTestId("publish-log-item-detail");
    expect(detail.textContent).toContain("Content ID:");
    expect(detail.textContent).toContain("44");
    expect(detail.textContent).toContain("Revision:");
    expect(detail.textContent).toContain("Filename:");
    expect(detail.textContent).toContain("index.html");
    expect(detail.textContent).toContain("/sites/ff/index.html");
    expect(detail.textContent).toContain("publish");
    expect(detail.textContent).toContain("Success");

    // Back inside the detail closes the detail only (not the whole panel).
    const backButtons = screen.getAllByRole("button", {
      name: message(MSG.PUBLISH_BACK),
    });
    fireEvent.click(backButtons[backButtons.length - 1]!);
    expect(screen.queryByTestId("publish-log-item-detail")).toBeNull();
    expect(screen.getByTestId("publish-log-details-table")).toBeTruthy();
  });

  it("opens a selectable item in the editor and reports forbidden/not-found failures", async () => {
    const openItem = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, reason: "forbidden" })
      .mockResolvedValueOnce({ ok: false, reason: "not_found" })
      .mockResolvedValueOnce({ ok: false, reason: "missing_id" })
      .mockResolvedValueOnce({ ok: false, reason: "failed" })
      .mockResolvedValueOnce({ ok: true, reason: "opened" });
    render(
      <LogDetailsPanel
        details={DETAILS}
        onClose={() => undefined}
        openItem={openItem}
      />,
    );
    fireEvent.click(screen.getAllByRole("button", { name: /item details/i })[0]!);
    const open = screen.getByTestId("publish-log-open-editor");

    const expected = [
      MSG.PUBLISH_LOG_ITEM_FORBIDDEN,
      MSG.PUBLISH_LOG_ITEM_NOT_FOUND,
      MSG.PUBLISH_LOG_ITEM_NO_ID,
      MSG.PUBLISH_LOG_ITEM_OPEN_FAILED,
    ];
    for (const key of expected) {
      fireEvent.click(screen.getByTestId("publish-log-open-editor"));
      await waitFor(() => {
        expect(screen.getByTestId("publish-log-item-open-error").textContent).toBe(
          message(key),
        );
      });
    }

    fireEvent.click(screen.getByTestId("publish-log-open-editor"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-log-open-editor")).not.toBeDisabled();
    });
    expect(screen.queryByTestId("publish-log-item-open-error")).toBeNull();
    expect(openItem).toHaveBeenCalledWith(44, null);
    expect(open).toBeTruthy();
  });

  it("maps a rejected open to the generic open failure and hides Open for rows without a content id", async () => {
    const openItem = vi.fn().mockRejectedValue(new Error("popup blocked"));
    render(
      <LogDetailsPanel
        details={DETAILS}
        onClose={() => undefined}
        openItem={openItem}
      />,
    );
    // Row without a usable content id (second row) offers no Open button.
    fireEvent.click(screen.getAllByRole("button", { name: /item details/i })[1]!);
    expect(screen.queryByTestId("publish-log-open-editor")).toBeNull();

    fireEvent.click(screen.getAllByRole("button", { name: /item details/i })[0]!);
    fireEvent.click(screen.getByTestId("publish-log-open-editor"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-log-item-open-error").textContent).toBe(
        message(MSG.PUBLISH_LOG_ITEM_OPEN_FAILED),
      );
    });
  });

  it("copies the location and reports copied, missing, clipboard, and dismiss outcomes", async () => {
    const writeLocation = vi.fn(async (text: string) => text.length > 0);
    render(
      <LogDetailsPanel
        details={DETAILS}
        onClose={() => undefined}
        writeLocation={writeLocation}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-log-copy-location-0"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-log-copy-status").textContent).toContain(
        message(MSG.PUBLISH_LOCATION_COPIED),
      );
    });
    expect(writeLocation).toHaveBeenCalledWith("/sites/ff/index.html");

    fireEvent.click(screen.getByTestId("publish-log-copy-dismiss"));
    expect(screen.queryByTestId("publish-log-copy-status")).toBeNull();

    // Blank location + blank filename -> missing, no clipboard write attempted.
    fireEvent.click(screen.getByTestId("publish-log-copy-location-1"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-log-copy-status").textContent).toContain(
        message(MSG.PUBLISH_LOCATION_MISSING),
      );
    });
    expect(writeLocation).toHaveBeenCalledTimes(1);
  });

  it("reports a clipboard write failure from the writeLocation seam", async () => {
    render(
      <LogDetailsPanel
        details={DETAILS}
        onClose={() => undefined}
        writeLocation={async () => false}
      />,
    );
    fireEvent.click(screen.getByTestId("publish-log-copy-location-0"));
    await waitFor(() => {
      expect(screen.getByTestId("publish-log-copy-status").textContent).toContain(
        message(MSG.PUBLISH_LOCATION_CLIPBOARD_FAILED),
      );
    });
  });
});
