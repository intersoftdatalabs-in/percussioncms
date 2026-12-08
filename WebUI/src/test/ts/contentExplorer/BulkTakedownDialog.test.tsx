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
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { BulkTakedownDialog } from "../../../main/ts/contentExplorer/BulkTakedownDialog";
import type { BulkStageReportInput } from "../../../main/ts/contentExplorer/itemPublish";
import { renderA11yGate } from "./a11y";

afterEach(() => {
  vi.restoreAllMocks();
});

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

const page = (id: string, name: string): PSPathItem =>
  item({ id, name, path: `/Sites/Demo/${name}` });
const folder = (id: string, name: string): PSPathItem =>
  item({
    id,
    name,
    path: `/Sites/Demo/${name}`,
    type: "folder",
    leaf: false,
  });

/**
 * Single wall-clock budget for every polling gate in this file (same
 * rationale as {@code BULK_STAGE_ROUND_TRIP_TIMEOUT} in
 * BulkStageDialog.test.tsx, #7147). Each round trip here is purely
 * microtask-driven (mocked {@code runBatch} promises → setState →
 * render) with no real timers involved.
 */
const BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (same load-contention rationale as
 * {@code BULK_STAGE_TEST_TIMEOUT} in BulkStageDialog.test.tsx, #7147).
 */
const BULK_TAKEDOWN_TEST_TIMEOUT = 30_000;

describe("BulkTakedownDialog (#7741)", () => {
  it("confirm lists eligible items, names skipped folders, cancel runs nothing", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn();
    const onDone = vi.fn();
    const { container } = render(
      <BulkTakedownDialog
        items={[
          page("42", "Home"),
          page("43", "About"),
          folder("7", "News"),
        ]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    expect(screen.getByTestId("explorer-bulk-takedown-dialog")).toHaveAttribute(
      "data-mode",
      "takedown",
    );
    expect(screen.getByTestId("explorer-bulk-takedown-items")).toHaveTextContent(
      /Home/,
    );
    expect(screen.getByTestId("explorer-bulk-takedown-items")).toHaveTextContent(
      /About/,
    );
    expect(
      screen.getByTestId("explorer-bulk-takedown-items"),
    ).not.toHaveTextContent(/News/);
    expect(screen.getByTestId("explorer-bulk-takedown-skipped")).toHaveTextContent(
      /News/,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-cancel"));
    expect(runBatch).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
    await renderA11yGate(container);
  });

  it("confirm runs the batch and reports each row with summary counts", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    // The stub only saw the eligible rows; the dialog merges the
    // partition plan skips so the folder is still reported.
    const report: BulkStageReportInput = {
      okIds: ["42"],
      skippedFolders: [],
      failures: [
        { id: "43", name: "About", status: 409, message: "HTTP 409" },
      ],
    };
    const runBatch = vi.fn().mockResolvedValue(report);
    const onDone = vi.fn();
    const { container } = render(
      <BulkTakedownDialog
        items={[
          page("42", "Home"),
          page("43", "About"),
          folder("7", "News"),
        ]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-confirm"));
    const summary = await screen.findByTestId("explorer-bulk-takedown-summary", undefined, {
      timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT,
    });
    expect(summary).toHaveTextContent(/1 taken down, 1 skipped, 1 failed/);
    const rows = screen.getAllByTestId("explorer-bulk-takedown-report-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveAttribute("data-outcome", "ok");
    expect(rows[0]).toHaveTextContent(/Home/);
    expect(rows[0]).toHaveTextContent(/Taken down/);
    expect(rows[1]).toHaveAttribute("data-outcome", "failed");
    expect(rows[1]).toHaveTextContent(/About/);
    expect(rows[1]).toHaveTextContent(/HTTP 409/);
    expect(rows[2]).toHaveAttribute("data-outcome", "skipped-folder");
    expect(rows[2]).toHaveTextContent(/News/);
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
    await renderA11yGate(container);
  });

  it("Escape on the report keeps the completed outcome, not a cancel", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockResolvedValue({
      okIds: ["42"],
      skippedFolders: [],
      failures: [],
    });
    const onDone = vi.fn();
    const { container } = render(
      <BulkTakedownDialog
        items={[page("42", "Home")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-confirm"));
    await screen.findByTestId("explorer-bulk-takedown-summary", {}, {
      timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT,
    });
    expect(runBatch).toHaveBeenCalledTimes(1);
    // Same stale-listener race note as BulkStageDialog (#7717): poll the
    // Escape until the report listener owns the key.
    await waitFor(
      () => {
        fireEvent.keyDown(window, { key: "Escape" });
        expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
      },
      { timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("report with no successes closes without refresh", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockResolvedValue({
      okIds: [],
      skippedFolders: [],
      failures: [
        { id: "42", name: "Home", status: 403, message: "HTTP 403" },
      ],
    });
    const onDone = vi.fn();
    render(
      <BulkTakedownDialog
        items={[page("42", "Home")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-confirm"));
    await screen.findByTestId("explorer-bulk-takedown-summary", undefined, {
      timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: false });
  });

  it("folders-only selection shows nothing-eligible and closes cleanly", async () => {
    const runBatch = vi.fn();
    const onDone = vi.fn();
    const { container } = render(
      <BulkTakedownDialog
        items={[folder("7", "News")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    expect(screen.getByTestId("explorer-bulk-takedown-dialog")).toHaveAttribute(
      "data-mode",
      "takedown",
    );
    expect(screen.queryByTestId("explorer-bulk-takedown-confirm")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-close"));
    expect(runBatch).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
    await renderA11yGate(container);
  });

  it("Escape cancels without running the batch", async () => {
    const runBatch = vi.fn();
    const onDone = vi.fn();
    const { container } = render(
      <BulkTakedownDialog
        items={[page("42", "Home")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(runBatch).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
    await renderA11yGate(container);
  });

  it("Tab cycles focus inside the dialog and Escape is a no-op while running", () => {
    const runBatch = vi.fn().mockImplementation(() => new Promise(() => {}));
    const onDone = vi.fn();
    render(
      <BulkTakedownDialog
        items={[page("42", "Home")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    const cancel = screen.getByTestId("explorer-bulk-takedown-cancel");
    const confirm = screen.getByTestId("explorer-bulk-takedown-confirm");
    // Destructive confirms focus Cancel so an accidental Enter cannot
    // confirm (#7741, same safeguard as TakedownConfirmDialog).
    expect(cancel).toHaveFocus();
    // Shift+Tab from the first focusable wraps to the last.
    fireEvent.keyDown(screen.getByTestId("explorer-bulk-takedown-dialog"), {
      key: "Tab",
      shiftKey: true,
    });
    expect(confirm).toHaveFocus();
    // Tab from the last focusable wraps to the first.
    confirm.focus();
    fireEvent.keyDown(screen.getByTestId("explorer-bulk-takedown-dialog"), {
      key: "Tab",
    });
    expect(cancel).toHaveFocus();
    fireEvent.click(confirm);
    expect(screen.getByTestId("explorer-bulk-takedown-running")).toBeInTheDocument();
    // Escape while the batch runs neither cancels nor resolves.
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onDone).not.toHaveBeenCalled();
  });

  it("batch throw reports the catalog request-failed copy", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockRejectedValue(new Error("boom"));
    const onDone = vi.fn();
    render(
      <BulkTakedownDialog
        items={[page("42", "Home")]}
        runBatch={runBatch}
        onDone={onDone}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-confirm"));
    const summary = await screen.findByTestId("explorer-bulk-takedown-summary", undefined, {
      timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT,
    });
    expect(summary).toHaveTextContent(/0 taken down, 0 skipped, 1 failed/);
    const rows = screen.getAllByTestId("explorer-bulk-takedown-report-row");
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent(/Home.*Failed.*Request failed/);
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: false });
  });

  it("default batch names a locked row and still takes down the rest (#7903)", { timeout: BULK_TAKEDOWN_TEST_TIMEOUT }, async () => {
    // No runBatch stub: the dialog runs production takedownSelectedItems
    // with the injected lock lookup, so the guard itself is under test.
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("findLinkedItems")) {
        return new Response(JSON.stringify({ ArrayList: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const lookupLock = (id: string) =>
      Promise.resolve({
        itemName: id,
        checkOutUser: id === "43" ? "Editor2" : "",
        currentUser: "Admin",
      });
    const onDone = vi.fn();
    render(
      <BulkTakedownDialog
        items={[page("42", "Home"), page("43", "About")]}
        lookupLock={lookupLock}
        onDone={onDone}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-confirm"));
    const summary = await screen.findByTestId("explorer-bulk-takedown-summary", undefined, {
      timeout: BULK_TAKEDOWN_ROUND_TRIP_TIMEOUT,
    });
    expect(summary).toHaveTextContent(/1 taken down, 0 skipped, 1 failed/);
    const rows = screen.getAllByTestId("explorer-bulk-takedown-report-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("data-outcome", "ok");
    expect(rows[0]).toHaveTextContent(/Home.*Taken down/);
    expect(rows[1]).toHaveAttribute("data-outcome", "failed");
    expect(rows[1]).toHaveTextContent(/About.*Checked out to.*Editor2/);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("takedown/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("takedown/page/43"))).toBe(false);
    fireEvent.click(screen.getByTestId("explorer-bulk-takedown-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
  });
});
