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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { RevisionRestoreConfirmDialog } from "../../../main/ts/contentExplorer/RevisionRestoreConfirmDialog";
import type { RestoreVerify } from "../../../main/ts/contentExplorer/RevisionRestoreConfirmDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  revId?: number;
  currentRevId?: number;
  verify?: RestoreVerify;
  onConfirm?: () => void;
  onCancel?: () => void;
} = {}) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <RevisionRestoreConfirmDialog
      revId={overrides.revId ?? 3}
      currentRevId={overrides.currentRevId ?? 7}
      verify={overrides.verify ?? { status: "loading" }}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { ...view, onConfirm, onCancel };
}

describe("RevisionRestoreConfirmDialog (#8828, parent #4530)", () => {
  it("names the revision, shows the loading verify state, and is read-only", async () => {
    const { container } = renderDialog();
    const dialog = screen.getByTestId("revisions-restore-confirm");
    expect(dialog).toHaveAttribute("data-rev-id", "3");
    expect(screen.getByTestId("revisions-restore-confirm-rev")).toHaveTextContent("3");
    expect(screen.getByTestId("revisions-restore-verify-loading")).toHaveTextContent(
      /Loading what will change/,
    );
    expect(screen.queryByTestId("revisions-restore-verify-table")).not.toBeInTheDocument();
    // Verify is read-only: no editable fields, Confirm / Cancel only.
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("shows a custom verify error in an alert", () => {
    renderDialog({ verify: { status: "error", error: "Compare blew up" } });
    expect(screen.getByTestId("revisions-restore-verify-error")).toHaveTextContent(
      "Compare blew up",
    );
    expect(screen.getByTestId("revisions-restore-verify-error")).toHaveAttribute("role", "alert");
  });

  it("falls back to the default verify error copy when no error text is supplied", () => {
    renderDialog({ verify: { status: "error", error: null } });
    expect(screen.getByTestId("revisions-restore-verify-error")).toHaveTextContent(
      /Could not load what will change/,
    );
  });

  it("ready with no fields shows the empty verify state", async () => {
    const { container } = renderDialog({
      verify: { status: "ready", compare: { itemId: "42", rev1: 7, rev2: 3, fields: [] } },
    });
    expect(screen.getByTestId("revisions-restore-verify-empty")).toHaveTextContent(
      /No field differences/,
    );
    expect(screen.queryByTestId("revisions-restore-verify-table")).not.toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("ready with fields lists changed and same rows against current and revision columns", async () => {
    const { container } = renderDialog({
      verify: {
        status: "ready",
        compare: {
          itemId: "42",
          rev1: 7,
          rev2: 3,
          fields: [
            { name: "title", leftValue: "New", rightValue: "Old", changed: true },
            { name: "summary", leftValue: "Same", rightValue: "Same", changed: false },
          ],
        },
      },
    });
    const table = screen.getByTestId("revisions-restore-verify-table");
    expect(table).toHaveTextContent(/Current \(rev 7\)/);
    expect(table).toHaveTextContent(/This revision \(rev 3\)/);
    const titleRow = screen.getByTestId("revisions-restore-verify-row-title");
    expect(titleRow).toHaveAttribute("data-testid-changed", "true");
    expect(titleRow).toHaveTextContent(/New/);
    expect(titleRow).toHaveTextContent(/Old/);
    expect(titleRow).toHaveTextContent(/Changed/);
    const summaryRow = screen.getByTestId("revisions-restore-verify-row-summary");
    expect(summaryRow).toHaveAttribute("data-testid-changed", "false");
    expect(summaryRow).toHaveTextContent(/Same/);
    await renderA11yGate(container);
  });

  it("ready with a null compare falls back to the empty state", () => {
    renderDialog({ verify: { status: "ready", compare: null } });
    expect(screen.getByTestId("revisions-restore-verify-empty")).toBeInTheDocument();
  });

  it("confirm restores without cancelling, even while verify is loading", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("revisions-restore-ok"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancel and Escape decline without confirming", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("revisions-restore-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
