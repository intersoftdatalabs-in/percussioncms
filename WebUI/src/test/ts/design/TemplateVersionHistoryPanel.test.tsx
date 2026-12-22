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
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "../../../main/ts/api/client";
import * as templateVersionsApi from "../../../main/ts/api/developer/templateVersionsApi";
import * as assemblyApi from "../../../main/ts/api/developer/assemblyApi";
import {
  formatVersionSummary,
  type RestoreResult,
  TemplateVersionHistoryPanel,
} from "../../../main/ts/design/TemplateVersionHistoryPanel";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

vi.mock("../../../main/ts/api/developer/templateVersionsApi", () => ({
  listTemplateVersions: vi.fn(),
  getTemplateVersion: vi.fn(),
  compareTemplateVersions: vi.fn(),
  restoreTemplateVersion: vi.fn(),
}));

vi.mock("../../../main/ts/api/developer/assemblyApi", () => ({
  lockTemplate: vi.fn(),
  unlockTemplate: vi.fn(),
}));

const listTemplateVersions =
  templateVersionsApi.listTemplateVersions as ReturnType<typeof vi.fn>;
const compareTemplateVersions =
  templateVersionsApi.compareTemplateVersions as ReturnType<typeof vi.fn>;
const restoreTemplateVersion =
  templateVersionsApi.restoreTemplateVersion as ReturnType<typeof vi.fn>;
const lockTemplate = assemblyApi.lockTemplate as ReturnType<typeof vi.fn>;
const unlockTemplate = assemblyApi.unlockTemplate as ReturnType<typeof vi.fn>;

function apiError(status: number, body = ""): ApiError {
  return { status, statusText: `status-${status}`, body, name: "ApiError" };
}

function renderPanel(props?: {
  hasUnsavedChanges?: boolean;
  onRestored?: (r: RestoreResult) => void;
}): void {
  render(
    <TemplateVersionHistoryPanel
      templateId={7}
      templateKey="tpl-Seven"
      hasUnsavedChanges={props?.hasUnsavedChanges ?? false}
      onRestored={props?.onRestored}
    />,
  );
}

describe("formatVersionSummary", () => {
  it("joins label, assembler, format, and counts", () => {
    expect(
      formatVersionSummary({
        templateId: 7,
        versionNumber: 2,
        label: "Seven",
        assembler: "html",
        outputFormat: "html",
        bindingCount: 1,
        slotCount: 2,
      }),
    ).toBe(
      "Seven · html · html — " +
        DESIGN_MSG.HIST_SUMMARY_BINDINGS.split("{0}").join("1") +
        ", " +
        DESIGN_MSG.HIST_SUMMARY_SLOTS.split("{0}").join("2"),
    );
  });

  it("falls back when nothing is known", () => {
    expect(
      formatVersionSummary({ templateId: 7, versionNumber: 1 }),
    ).toBe(DESIGN_MSG.HIST_SUMMARY_UNKNOWN);
  });
});

describe("TemplateVersionHistoryPanel (#7570)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listTemplateVersions.mockReset();
    compareTemplateVersions.mockReset();
    restoreTemplateVersion.mockReset();
    lockTemplate.mockReset();
    unlockTemplate.mockReset();
    lockTemplate.mockResolvedValue({ locker: "Admin" });
    unlockTemplate.mockResolvedValue();
  });

  it("lists revisions with actor, timestamp, and summary", async () => {
    listTemplateVersions.mockResolvedValue([
      {
        templateId: 7,
        versionNumber: 1,
        actor: "Admin",
        capturedAt: "2026-12-01T10:00:00Z",
        label: "Seven",
        assembler: "html",
        bindingCount: 0,
        slotCount: 1,
      },
      {
        templateId: 7,
        versionNumber: 2,
        actor: "editor",
        capturedAt: "2026-12-02T10:00:00Z",
        label: "Seven v2",
        assembler: "html",
        bindingCount: 1,
        slotCount: 1,
      },
    ]);
    renderPanel();

    expect(screen.getByTestId("design-tpl-history-loading")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-table")).toBeTruthy();
    });
    const rows = screen.getAllByTestId("design-tpl-history-row");
    expect(rows).toHaveLength(2);
    // SimpleCatalogTable conversion (#8770) preserves the legacy shared
    // row test id plus the per-row data-revision identity.
    expect(rows[0]?.getAttribute("data-revision")).toBe("1");
    expect(rows[1]?.getAttribute("data-revision")).toBe("2");
    expect(rows[0]?.textContent).toContain("Admin");
    expect(rows[1]?.textContent).toContain("editor");
    expect(rows[1]?.textContent).toContain("Seven v2");
    expect(
      screen.getByTestId("design-tpl-history-restore-1"),
    ).toBeTruthy();
  });

  it("shows the empty state when no revisions are recorded", async () => {
    listTemplateVersions.mockResolvedValue([]);
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-empty")).toBeTruthy();
    });
  });

  it("reloads the list when refreshKey changes", async () => {
    listTemplateVersions.mockResolvedValueOnce([
      { templateId: 7, versionNumber: 1 },
    ]);
    const { rerender } = render(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={0}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-table")).toBeTruthy();
    });
    expect(listTemplateVersions).toHaveBeenCalledTimes(1);
    listTemplateVersions.mockResolvedValueOnce([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
    ]);
    rerender(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={1}
      />,
    );
    await waitFor(() => {
      expect(screen.getAllByTestId("design-tpl-history-row")).toHaveLength(2);
    });
    expect(listTemplateVersions).toHaveBeenCalledTimes(2);
  });

  it("defaults compare to the newest pair when a second revision arrives", async () => {
    listTemplateVersions.mockResolvedValueOnce([
      { templateId: 7, versionNumber: 1 },
    ]);
    const { rerender } = render(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={0}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-table")).toBeTruthy();
    });
    listTemplateVersions.mockResolvedValueOnce([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
    ]);
    rerender(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={1}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-compare")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-history-compare-from"),
    ).toHaveValue("1");
    expect(screen.getByTestId("design-tpl-history-compare-to")).toHaveValue("2");
  });

  it("keeps explicit compare picks across refreshes", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
      { templateId: 7, versionNumber: 3 },
    ]);
    const { rerender } = render(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={0}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-compare")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("design-tpl-history-compare-from"), {
      target: { value: "1" },
    });
    fireEvent.change(screen.getByTestId("design-tpl-history-compare-to"), {
      target: { value: "2" },
    });
    rerender(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        refreshKey={1}
      />,
    );
    await waitFor(() => {
      expect(listTemplateVersions).toHaveBeenCalledTimes(2);
    });
    expect(
      screen.getByTestId("design-tpl-history-compare-from"),
    ).toHaveValue("1");
    expect(screen.getByTestId("design-tpl-history-compare-to")).toHaveValue("2");
  });

  it("disables restore and compare while the editor save is in flight", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
    ]);
    render(
      <TemplateVersionHistoryPanel
        templateId={7}
        templateKey="tpl-Seven"
        hasUnsavedChanges={false}
        actionsDisabled
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-restore-1")).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-history-restore-1"),
    ).toBeDisabled();
    expect(
      screen.getByTestId("design-tpl-history-compare-run"),
    ).toBeDisabled();
  });

  it("maps 403 to the forbidden message", async () => {
    listTemplateVersions.mockRejectedValue(apiError(403));
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-error")).toBeTruthy();
    });
    expect(screen.getByTestId("design-tpl-history-error").textContent).toBe(
      DESIGN_MSG.HIST_FORBIDDEN,
    );
  });

  it("compares two revisions and shows field notes", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1, actor: "Admin" },
      { templateId: 7, versionNumber: 2, actor: "Admin" },
    ]);
    compareTemplateVersions.mockResolvedValue({
      templateId: 7,
      fromRevision: 1,
      toRevision: 2,
      notes: ["label: 'A' -> 'B'"],
    });
    renderPanel();

    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-compare")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-history-compare-run"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-history-compare-notes"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-history-compare-notes").textContent,
    ).toContain("label: 'A' -> 'B'");
    expect(compareTemplateVersions).toHaveBeenCalledWith(7, 1, 2);
  });

  it("shows the empty-notes state when revisions are identical", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
    ]);
    compareTemplateVersions.mockResolvedValue({
      templateId: 7,
      fromRevision: 1,
      toRevision: 1,
      notes: [],
    });
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-compare")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-history-compare-run"));
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-history-compare-notes").textContent,
      ).toContain(DESIGN_MSG.HIST_COMPARE_EMPTY);
    });
  });

  it("restores with confirm, lock/unlock, and onRestored", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1, actor: "Admin" },
      { templateId: 7, versionNumber: 2, actor: "Admin" },
    ]);
    restoreTemplateVersion.mockResolvedValue({
      templateId: 7,
      versionNumber: 3,
    });
    const onRestored = vi.fn();
    renderPanel({ onRestored });

    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-restore-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-history-restore-1"));
    expect(
      screen.getByTestId("design-tpl-history-restore-confirm"),
    ).toBeTruthy();

    fireEvent.click(
      screen.getByTestId("design-tpl-history-restore-confirm-yes"),
    );
    await waitFor(() => {
      expect(restoreTemplateVersion).toHaveBeenCalledWith(7, 1);
    });
    expect(lockTemplate).toHaveBeenCalledWith("tpl-Seven");
    expect(unlockTemplate).toHaveBeenCalledWith("tpl-Seven");
    expect(onRestored).toHaveBeenCalledWith({
      fromRevision: 1,
      snapshot: { templateId: 7, versionNumber: 3 },
    });
  });

  it("warns about unsaved edits in the restore confirm", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1 },
      { templateId: 7, versionNumber: 2 },
    ]);
    renderPanel({ hasUnsavedChanges: true });
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-restore-2")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-history-restore-2"));
    expect(
      screen.getByTestId("design-tpl-history-restore-unsaved"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("design-tpl-history-restore-confirm-yes").textContent,
    ).toBe(DESIGN_MSG.HIST_RESTORE_DISCARD);
  });

  it("maps a stolen lock (409) to the locked message and still unlocks", async () => {
    listTemplateVersions.mockResolvedValue([
      { templateId: 7, versionNumber: 1 },
    ]);
    restoreTemplateVersion.mockRejectedValue(apiError(409));
    renderPanel();
    await waitFor(() => {
      expect(screen.getByTestId("design-tpl-history-restore-1")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("design-tpl-history-restore-1"));
    fireEvent.click(
      screen.getByTestId("design-tpl-history-restore-confirm-yes"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("design-tpl-history-restore-error"),
      ).toBeTruthy();
    });
    expect(
      screen.getByTestId("design-tpl-history-restore-error").textContent,
    ).toBe(DESIGN_MSG.HIST_RESTORE_LOCKED);
    expect(unlockTemplate).toHaveBeenCalledWith("tpl-Seven");
  });
});
