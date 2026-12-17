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
import { describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { BulkWorkflowTransitionDialog } from "../../../main/ts/contentExplorer/BulkWorkflowTransitionDialog";
import type { BulkWorkflowReportInput } from "../../../main/ts/contentExplorer/bulkWorkflowTransition";
import { renderA11yGate } from "./a11y";

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  } as PSPathItem;
}

const page = (id: string, name: string): PSPathItem =>
  item({ id, name, path: `/Sites/Demo/${name}` });
const folder = (id: string, name: string): PSPathItem =>
  item({
    id,
    name,
    path: `/Sites/Demo/${name}/`,
    type: "folder",
    leaf: false,
  });

/**
 * Single wall-clock budget for every polling gate in this file. Each round
 * trip here is purely microtask-driven (mocked {@code runBatch} promises →
 * setState → render) with no real timers involved, so the gates are
 * deterministic in outcome; the budget is strictly a backstop for
 * loaded-worker scheduling lag.
 */
const BULK_WORKFLOW_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (same load-contention rationale as the bulk
 * stage dialog suite). The primary gates stay progress-based (single
 * bounded backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const BULK_WORKFLOW_TEST_TIMEOUT = 30_000;

function dialogProps(
  overrides: Partial<React.ComponentProps<typeof BulkWorkflowTransitionDialog>> = {},
) {
  return {
    trigger: "Approve",
    items: [page("42", "Home"), page("43", "About"), folder("7", "News")],
    commentRequired: false,
    runBatch: vi.fn(),
    onDone: vi.fn(),
    ...overrides,
  };
}

describe("BulkWorkflowTransitionDialog (#7526)", () => {
  it("confirm lists eligible items, names skipped folders, cancel runs nothing", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn();
    const onDone = vi.fn();
    const { container } = render(
      <BulkWorkflowTransitionDialog {...dialogProps({ runBatch, onDone })} />,
    );
    expect(screen.getByTestId("explorer-bulk-workflow-dialog")).toHaveAttribute(
      "data-trigger",
      "Approve",
    );
    expect(screen.getByTestId("explorer-bulk-workflow-items")).toHaveTextContent(
      /Home/,
    );
    expect(screen.getByTestId("explorer-bulk-workflow-items")).toHaveTextContent(
      /About/,
    );
    expect(
      screen.getByTestId("explorer-bulk-workflow-items"),
    ).not.toHaveTextContent(/News/);
    expect(screen.getByTestId("explorer-bulk-workflow-skipped")).toHaveTextContent(
      /News/,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-cancel"));
    expect(runBatch).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
    await renderA11yGate(container);
  });

  it("comment-required trigger blocks a blank comment and sends the trimmed comment", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const report: BulkWorkflowReportInput = {
      okIds: ["42", "43"],
      skippedFolders: [],
      skippedOther: [],
      failures: [],
    };
    const runBatch = vi.fn().mockResolvedValue(report);
    const onDone = vi.fn();
    const { container } = render(
      <BulkWorkflowTransitionDialog
        {...dialogProps({ runBatch, onDone, commentRequired: true })}
      />,
    );
    // Blank comment: no run, inline error, focus stays for correction.
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    expect(runBatch).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("explorer-bulk-workflow-comment-error"),
    ).toBeVisible();
    fireEvent.change(screen.getByTestId("explorer-bulk-workflow-comment"), {
      target: { value: "  ship it  " },
    });
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    expect(runBatch).toHaveBeenCalledTimes(1);
    const [eligible, sentComment] = runBatch.mock.calls[0];
    expect(eligible.map((row: PSPathItem) => row.id)).toEqual(["42", "43"]);
    expect(sentComment).toBe("ship it");
    const summary = await screen.findByTestId("explorer-bulk-workflow-summary", {}, {
      timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT,
    });
    expect(summary).toHaveTextContent(/2 transitioned, 1 skipped, 0 failed/);
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
    await renderA11yGate(container);
  });

  it("optional comment sends undefined when the box stays empty", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockResolvedValue({
      okIds: ["42"],
      skippedFolders: [],
      skippedOther: [],
      failures: [],
    });
    const onDone = vi.fn();
    render(
      <BulkWorkflowTransitionDialog
        {...dialogProps({
          runBatch,
          onDone,
          items: [page("42", "Home")],
        })}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    expect(runBatch).toHaveBeenCalledTimes(1);
    expect(runBatch.mock.calls[0][1]).toBeUndefined();
    await screen.findByTestId("explorer-bulk-workflow-summary", {}, {
      timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
  });

  it("confirm runs the batch and reports each row with summary counts; HTTP names the failed row", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const report: BulkWorkflowReportInput = {
      okIds: ["42"],
      skippedFolders: [],
      skippedOther: [],
      failures: [
        { id: "43", name: "About", status: 403, message: "HTTP 403" },
      ],
    };
    const runBatch = vi.fn().mockResolvedValue(report);
    const onDone = vi.fn();
    const { container } = render(
      <BulkWorkflowTransitionDialog {...dialogProps({ runBatch, onDone })} />,
    );
    fireEvent.change(screen.getByTestId("explorer-bulk-workflow-comment"), {
      target: { value: "bulk approve" },
    });
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    const summary = await screen.findByTestId("explorer-bulk-workflow-summary", {}, {
      timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT,
    });
    expect(summary).toHaveTextContent(/1 transitioned, 1 skipped, 1 failed/);
    const rows = screen.getAllByTestId("explorer-bulk-workflow-report-row");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveAttribute("data-outcome", "ok");
    expect(rows[0]).toHaveTextContent(/Home/);
    expect(rows[0]).toHaveTextContent(/Transitioned/);
    expect(rows[1]).toHaveAttribute("data-outcome", "failed");
    expect(rows[1]).toHaveTextContent(/About/);
    expect(rows[1]).toHaveTextContent(/HTTP 403/);
    expect(rows[2]).toHaveAttribute("data-outcome", "skipped-folder");
    expect(rows[2]).toHaveTextContent(/News/);
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
    await renderA11yGate(container);
  });

  it("Escape on the report keeps the completed outcome, not a cancel", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockResolvedValue({
      okIds: ["42"],
      skippedFolders: [],
      skippedOther: [],
      failures: [],
    });
    const onDone = vi.fn();
    const { container } = render(
      <BulkWorkflowTransitionDialog
        {...dialogProps({ runBatch, onDone, items: [page("42", "Home")] })}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    await screen.findByTestId("explorer-bulk-workflow-summary", {}, {
      timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(runBatch).toHaveBeenCalledTimes(1);
    // Poll the outcome instead of asserting synchronously (#8420): the
    // Escape handler must not depend on effect-flush timing after the
    // report step commits. Polling the assertion (without re-firing
    // Escape) still fails if the keypress is swallowed.
    await waitFor(
      () => {
        expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: true });
      },
      { timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("report with no successes closes without refresh", { timeout: BULK_WORKFLOW_TEST_TIMEOUT }, async () => {
    const runBatch = vi.fn().mockResolvedValue({
      okIds: [],
      skippedFolders: [],
      skippedOther: [],
      failures: [
        { id: "42", name: "Home", status: 400, message: "HTTP 400" },
      ],
    });
    const onDone = vi.fn();
    render(
      <BulkWorkflowTransitionDialog
        {...dialogProps({ runBatch, onDone, items: [page("42", "Home")] })}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-confirm"));
    await screen.findByTestId("explorer-bulk-workflow-summary", {}, {
      timeout: BULK_WORKFLOW_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-close"));
    expect(onDone).toHaveBeenCalledWith({ ran: true, refresh: false });
  });

  it("folders-only selection shows nothing-eligible and closes cleanly", async () => {
    const runBatch = vi.fn();
    const onDone = vi.fn();
    const { container } = render(
      <BulkWorkflowTransitionDialog
        {...dialogProps({ runBatch, onDone, items: [folder("7", "News")] })}
      />,
    );
    expect(screen.getByTestId("explorer-bulk-workflow-dialog")).toHaveAttribute(
      "data-step",
      "confirm",
    );
    expect(screen.queryByTestId("explorer-bulk-workflow-confirm")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-bulk-workflow-close"));
    expect(runBatch).not.toHaveBeenCalled();
    expect(onDone).toHaveBeenCalledWith({ ran: false, refresh: false });
    await renderA11yGate(container);
  });
});
