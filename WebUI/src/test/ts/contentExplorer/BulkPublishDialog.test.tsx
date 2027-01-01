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
import { BulkPublishDialog } from "../../../main/ts/contentExplorer/BulkPublishDialog";
import type {
  BulkStageReportInput,
  PublishLockLookup,
} from "../../../main/ts/contentExplorer/itemPublish";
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

function noLocks(): PublishLockLookup {
  return (id: string) =>
    Promise.resolve({ itemName: id, checkOutUser: "", currentUser: "Admin" });
}

function lockLookup(locks: Record<string, string>): PublishLockLookup {
  return (id: string) =>
    Promise.resolve({
      itemName: id,
      checkOutUser: locks[id] ?? "",
      currentUser: "Admin",
    });
}

const BULK_PUBLISH_ROUND_TRIP_TIMEOUT = 15_000;
const BULK_PUBLISH_TEST_TIMEOUT = 30_000;

describe("BulkPublishDialog (#9850)", () => {
  it(
    "confirm lists publishable items, locked rows, and skipped folders before execution",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn();
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[
            page("42", "Home"),
            page("43", "About"),
            folder("7", "News"),
          ]}
          lookupLock={lockLookup({ "43": "Editor2" })}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      expect(
        screen.getByTestId("explorer-bulk-publish-dialog"),
      ).toHaveAttribute("data-mode", "publish");
      await waitFor(
        () => {
          expect(
            screen.getByTestId("explorer-bulk-publish-dialog"),
          ).toHaveAttribute("data-preflight", "done");
        },
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      // Only the unlocked row is in the publishable list; the locked row is
      // named up front so nothing runs unreported.
      const items = screen.getByTestId("explorer-bulk-publish-items");
      expect(items).toHaveTextContent(/Home/);
      expect(items).not.toHaveTextContent(/About/);
      expect(screen.getByTestId("explorer-bulk-publish-locked")).toHaveTextContent(
        /About.*Checked out to.*Editor2/,
      );
      expect(screen.getByTestId("explorer-bulk-publish-skipped")).toHaveTextContent(
        /News/,
      );
      expect(
        screen.getByTestId("explorer-bulk-publish-confirm"),
      ).toHaveTextContent(/Publish 1 items/);
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-cancel"));
      expect(runBatch).not.toHaveBeenCalled();
      expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
      await renderA11yGate(container);
    },
  );

  it(
    "confirm runs only publishable rows and reports each row with summary counts",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const report: BulkStageReportInput = {
        okIds: ["42"],
        skippedFolders: [],
        failures: [
          { id: "99", name: "logo", status: 409, message: "HTTP 409" },
        ],
      };
      const runBatch = vi.fn().mockResolvedValue(report);
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[
            page("42", "Home"),
            page("43", "About"),
            folder("7", "News"),
            item({
              id: "99",
              name: "logo",
              path: "/Assets/logo.png",
              type: "percImageAsset",
            }),
          ]}
          lookupLock={lockLookup({ "43": "Editor2" })}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      const summary = await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(summary).toHaveTextContent(/1 published, 1 skipped, 2 failed/);
      expect(runBatch).toHaveBeenCalledTimes(1);
      expect(runBatch.mock.calls[0]?.[0].map((row: PSPathItem) => row.id)).toEqual([
        "42",
        "99",
      ]);
      const rows = screen.getAllByTestId("explorer-bulk-publish-report-row");
      expect(rows).toHaveLength(4);
      expect(rows[0]).toHaveAttribute("data-outcome", "ok");
      expect(rows[0]).toHaveTextContent(/Home/);
      expect(rows[0]).toHaveTextContent(/Published/);
      expect(rows[1]).toHaveAttribute("data-outcome", "failed");
      expect(rows[1]).toHaveTextContent(/About.*Checked out to.*Editor2/);
      expect(rows[2]).toHaveAttribute("data-outcome", "skipped-folder");
      expect(rows[2]).toHaveTextContent(/News/);
      expect(rows[3]).toHaveAttribute("data-outcome", "failed");
      expect(rows[3]).toHaveTextContent(/logo/);
      expect(rows[3]).toHaveTextContent(/HTTP 409/);
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
      await renderA11yGate(container);
    },
  );

  it(
    "Escape on the report keeps the completed outcome, not a cancel",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn().mockResolvedValue({
        okIds: ["42"],
        skippedFolders: [],
        failures: [],
      });
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={noLocks()}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(runBatch).toHaveBeenCalledTimes(1);
      await waitFor(
        () => {
          fireEvent.keyDown(window, { key: "Escape" });
          expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
        },
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      await renderA11yGate(container);
    },
  );

  it(
    "report with no successes closes without refresh",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn().mockResolvedValue({
        okIds: [],
        skippedFolders: [],
        failures: [
          { id: "42", name: "Home", status: 403, message: "HTTP 403" },
        ],
      });
      const onDone = vi.fn();
      render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={noLocks()}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: false });
    },
  );

  it(
    "folders-only selection shows nothing-eligible and closes cleanly",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn();
      const lookupLock = vi.fn();
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[folder("7", "News")]}
          lookupLock={lookupLock}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      expect(
        screen.getByTestId("explorer-bulk-publish-dialog"),
      ).toHaveAttribute("data-step", "confirm");
      expect(
        screen.queryByTestId("explorer-bulk-publish-confirm"),
      ).toBeNull();
      expect(screen.getByTestId("explorer-bulk-publish-skipped")).toHaveTextContent(
        /News/,
      );
      expect(lookupLock).not.toHaveBeenCalled();
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(runBatch).not.toHaveBeenCalled();
      expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
      await renderA11yGate(container);
    },
  );

  it(
    "all-locked selection shows no publish action and skips the batch",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn();
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={lockLookup({ "42": "Editor2" })}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      await waitFor(
        () => {
          expect(
            screen.getByTestId("explorer-bulk-publish-dialog"),
          ).toHaveAttribute("data-preflight", "done");
        },
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(
        screen.queryByTestId("explorer-bulk-publish-confirm"),
      ).toBeNull();
      expect(screen.getByTestId("explorer-bulk-publish-locked")).toHaveTextContent(
        /Home.*Checked out to.*Editor2/,
      );
      const close = screen.getByTestId("explorer-bulk-publish-close");
      expect(close).toHaveFocus();
      fireEvent.click(close);
      expect(runBatch).not.toHaveBeenCalled();
      expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
      await renderA11yGate(container);
    },
  );

  it(
    "Escape cancels without running the batch",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn();
      const onDone = vi.fn();
      const { container } = render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={noLocks()}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      fireEvent.keyDown(window, { key: "Escape" });
      expect(runBatch).not.toHaveBeenCalled();
      expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
      await renderA11yGate(container);
    },
  );

  it(
    "Tab cycles focus inside the dialog and Escape is a no-op while running",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi
        .fn()
        .mockImplementation(() => new Promise(() => {}));
      const onDone = vi.fn();
      render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={noLocks()}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const cancel = screen.getByTestId("explorer-bulk-publish-cancel");
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      // Confirm focuses Cancel so an accidental Enter cannot publish.
      expect(cancel).toHaveFocus();
      fireEvent.keyDown(screen.getByTestId("explorer-bulk-publish-dialog"), {
        key: "Tab",
        shiftKey: true,
      });
      expect(confirm).toHaveFocus();
      confirm.focus();
      fireEvent.keyDown(screen.getByTestId("explorer-bulk-publish-dialog"), {
        key: "Tab",
      });
      expect(cancel).toHaveFocus();
      fireEvent.click(confirm);
      expect(
        screen.getByTestId("explorer-bulk-publish-running"),
      ).toBeInTheDocument();
      fireEvent.keyDown(window, { key: "Escape" });
      expect(onDone).not.toHaveBeenCalled();
    },
  );

  it(
    "batch throw reports the catalog request-failed copy",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn().mockRejectedValue(new Error("boom"));
      const onDone = vi.fn();
      render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={noLocks()}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      const summary = await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(summary).toHaveTextContent(/0 published, 0 skipped, 1 failed/);
      const rows = screen.getAllByTestId("explorer-bulk-publish-report-row");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toHaveTextContent(/Home.*Failed.*Request failed/);
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: false });
    },
  );

  it(
    "default batch names a locked row and still publishes the rest (#9850)",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      // No runBatch stub: the dialog runs production publishSelectedItems
      // with the injected lock lookup, so the guard itself is under test.
      vi.spyOn(global, "fetch").mockImplementation(async () => {
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });
      const lookupLock: PublishLockLookup = (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        });
      const onDone = vi.fn();
      render(
        <BulkPublishDialog
          items={[page("42", "Home"), page("43", "About")]}
          lookupLock={lookupLock}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      const summary = await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(summary).toHaveTextContent(/1 published, 0 skipped, 1 failed/);
      const rows = screen.getAllByTestId("explorer-bulk-publish-report-row");
      expect(rows).toHaveLength(2);
      expect(rows[0]).toHaveAttribute("data-outcome", "ok");
      expect(rows[0]).toHaveTextContent(/Home.*Published/);
      expect(rows[1]).toHaveAttribute("data-outcome", "failed");
      expect(rows[1]).toHaveTextContent(/About.*Checked out to.*Editor2/);
      const urls = vi.mocked(global.fetch).mock.calls.map((call) =>
        String(call[0]),
      );
      expect(urls.some((url) => url.includes("publish/page/42"))).toBe(true);
      expect(urls.some((url) => url.includes("publish/page/43"))).toBe(false);
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
    },
  );

  it(
    "preflight lookup failures fail open and still publish",
    { timeout: BULK_PUBLISH_TEST_TIMEOUT },
    async () => {
      const runBatch = vi.fn().mockResolvedValue({
        okIds: ["42"],
        skippedFolders: [],
        failures: [],
      });
      const onDone = vi.fn();
      render(
        <BulkPublishDialog
          items={[page("42", "Home")]}
          lookupLock={() => Promise.reject(new Error("lock service down"))}
          runBatch={runBatch}
          onDone={onDone}
        />,
      );
      const confirm = screen.getByTestId("explorer-bulk-publish-confirm");
      await waitFor(() => expect(confirm).not.toBeDisabled(), {
        timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT,
      });
      fireEvent.click(confirm);
      const summary = await screen.findByTestId(
        "explorer-bulk-publish-summary",
        undefined,
        { timeout: BULK_PUBLISH_ROUND_TRIP_TIMEOUT },
      );
      expect(summary).toHaveTextContent(/1 published, 0 skipped, 0 failed/);
      fireEvent.click(screen.getByTestId("explorer-bulk-publish-close"));
      expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
    },
  );
});
