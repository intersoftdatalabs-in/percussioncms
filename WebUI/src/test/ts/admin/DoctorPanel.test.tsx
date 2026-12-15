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

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DoctorPanel } from "../../../main/ts/admin/tools/DoctorPanel";
import * as api from "../../../main/ts/api/admintools";
import { SessionRedirectError } from "../../../main/ts/api/client";
import type { DoctorCommandReport } from "../../../main/ts/api/admintools";

vi.mock("../../../main/ts/api/admintools", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/admintools")>(
    "../../../main/ts/api/admintools",
  );
  return {
    ...actual,
    listDoctorCommands: vi.fn(),
    listDoctorFixes: vi.fn(),
    runDoctorCommand: vi.fn(),
    previewDoctorFixes: vi.fn(),
    executeDoctorFixes: vi.fn(),
  };
});

function report(overrides: Partial<DoctorCommandReport> = {}): DoctorCommandReport {
  return {
    command: "diagnose",
    installRoot: "/opt/Percussion",
    dryRun: true,
    healthy: true,
    phase: "",
    checkCount: 1,
    passCount: 1,
    warnCount: 0,
    failCount: 0,
    skipCount: 0,
    infoCount: 0,
    candidateCount: 0,
    changedCount: 0,
    wouldChangeCount: 0,
    failedCount: 0,
    totalBytes: 0,
    entries: [
      {
        status: "PASS",
        id: "layout",
        message: "ok",
        path: "/opt/Percussion",
        detail: "",
        sizeBytes: 0,
      },
    ],
    ...overrides,
  };
}

describe("DoctorPanel (#8197)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listDoctorCommands).mockResolvedValue([
      { name: "diagnose", description: "Read-only checklist", mutating: false },
      { name: "clean-temp", description: "Remove temp files", mutating: true },
    ]);
    vi.mocked(api.listDoctorFixes).mockResolvedValue([
      { fixName: "Fix A" },
      { fixName: "Fix B" },
    ]);
  });

  it("lists check-consistency as a mutating diagnostic with preview then apply (#8207)", async () => {
    vi.mocked(api.listDoctorCommands).mockResolvedValue([
      {
        name: "check-consistency",
        description: "CMS-integrity diagnostics",
        mutating: true,
      },
    ]);
    const preview = {
      command: "check-consistency",
      installRoot: "/opt/cms",
      dryRun: true,
      healthy: false,
      phase: "",
      checkCount: 2,
      passCount: 1,
      warnCount: 0,
      failCount: 1,
      skipCount: 0,
      infoCount: 1,
      candidateCount: 0,
      changedCount: 0,
      wouldChangeCount: 0,
      failedCount: 0,
      totalBytes: 0,
      entries: [
        {
          status: "PREVIEW",
          id: "consistency-1",
          message: "[Fix orphaned folders] orphaned folder",
          path: "42",
          detail: "fixable=true fix=Fix orphaned folders",
          sizeBytes: 0,
        },
      ],
    };
    vi.mocked(api.runDoctorCommand).mockResolvedValue(preview);
    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-select")).toBeDefined(),
    );
    expect(
      (screen.getByTestId("doctor-command-select") as HTMLSelectElement).value,
    ).toBe("check-consistency");
    fireEvent.click(screen.getByTestId("doctor-run-command-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-report")).toBeDefined(),
    );
    expect(screen.getByTestId("doctor-report-summary").textContent).toContain(
      "command=check-consistency",
    );
    expect(screen.getByTestId("doctor-apply-command-btn")).toBeDefined();
  });

  it("renders commands and fixes; fix preview gated on selection", async () => {
    render(<DoctorPanel />);
    expect(screen.getByTestId("perc-doctor-panel")).toBeDefined();
    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-select")).toBeDefined(),
    );
    await waitFor(() => expect(screen.getByTestId("doctor-fix-list")).toBeDefined());
    expect(
      (screen.getByTestId("doctor-command-select") as HTMLSelectElement).value,
    ).toBe("diagnose");
    const preview = screen.getByTestId("doctor-fix-preview-btn") as HTMLButtonElement;
    expect(preview.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("doctor-fix-checkbox-0"));
    expect(
      (screen.getByTestId("doctor-fix-preview-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("runs a read-only diagnostic command and renders the report", async () => {
    vi.mocked(api.runDoctorCommand).mockResolvedValue(report());
    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("doctor-run-command-btn")).toBeDefined(),
    );
    fireEvent.click(screen.getByTestId("doctor-run-command-btn"));

    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-report")).toBeDefined(),
    );
    expect(api.runDoctorCommand).toHaveBeenCalledWith("diagnose", {
      dryRun: true,
    });
    expect(screen.getByTestId("doctor-report-summary").textContent).toContain(
      "command=diagnose",
    );
    expect(screen.getByTestId("doctor-report-row-0").textContent).toContain(
      "layout",
    );
    expect(screen.queryByTestId("doctor-apply-command-btn")).toBeNull();
  });

  it("previews a mutating command then confirms and applies", async () => {
    vi.mocked(api.runDoctorCommand)
      .mockResolvedValueOnce(
        report({
          command: "clean-temp",
          candidateCount: 2,
          wouldChangeCount: 2,
        }),
      )
      .mockResolvedValueOnce(
        report({
          command: "clean-temp",
          dryRun: false,
          candidateCount: 2,
          changedCount: 2,
          wouldChangeCount: 0,
        }),
      );

    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-select")).toBeDefined(),
    );
    fireEvent.change(screen.getByTestId("doctor-command-select"), {
      target: { value: "clean-temp" },
    });
    fireEvent.click(screen.getByTestId("doctor-run-command-btn"));

    await waitFor(() =>
      expect(screen.getByTestId("doctor-apply-command-btn")).toBeDefined(),
    );
    expect(api.runDoctorCommand).toHaveBeenCalledWith("clean-temp", {
      dryRun: true,
    });
    fireEvent.click(screen.getByTestId("doctor-apply-command-btn"));

    await waitFor(() =>
      expect(api.runDoctorCommand).toHaveBeenCalledWith("clean-temp", {
        dryRun: false,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("doctor-apply-command-btn")).toBeNull(),
    );
    expect(screen.getByTestId("doctor-report-summary").textContent).toContain(
      "dryRun=false",
    );
  });

  it("previews selected fixes then confirms and runs them", async () => {
    vi.mocked(api.previewDoctorFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "PREVIEW", itemId: "1", message: "would fix" }] },
    ]);
    vi.mocked(api.executeDoctorFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "SUCCESS", itemId: "1", message: "fixed" }] },
    ]);

    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("doctor-fix-checkbox-0")).toBeDefined(),
    );
    fireEvent.click(screen.getByTestId("doctor-fix-checkbox-0"));
    fireEvent.click(screen.getByTestId("doctor-fix-preview-btn"));

    await waitFor(() =>
      expect(screen.getByTestId("doctor-fix-results")).toBeDefined(),
    );
    expect(api.previewDoctorFixes).toHaveBeenCalledWith(["Fix A"]);

    fireEvent.click(screen.getByTestId("doctor-fix-execute-btn"));
    await waitFor(() =>
      expect(api.executeDoctorFixes).toHaveBeenCalledWith(["Fix A"]),
    );
  });

  it("disables Reset while an execute request is in flight", async () => {
    let release: ((value: unknown) => void) | undefined;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    vi.mocked(api.previewDoctorFixes).mockResolvedValue([
      { fixName: "Fix A", results: [] },
    ]);
    vi.mocked(api.executeDoctorFixes).mockReturnValue(pending as never);

    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("doctor-fix-checkbox-0")).toBeDefined(),
    );
    fireEvent.click(screen.getByTestId("doctor-fix-checkbox-0"));
    fireEvent.click(screen.getByTestId("doctor-fix-preview-btn"));
    await waitFor(() =>
      expect(screen.getByTestId("doctor-fix-execute-btn")).toBeDefined(),
    );

    fireEvent.click(screen.getByTestId("doctor-fix-execute-btn"));
    await waitFor(() =>
      expect(
        (screen.getByTestId("doctor-fix-reset-btn") as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    release!([{ fixName: "Fix A", results: [] }]);
    await waitFor(() =>
      expect(api.executeDoctorFixes).toHaveBeenCalledWith(["Fix A"]),
    );
  });

  it("does not render lists or empty states while loading", async () => {
    vi.mocked(api.listDoctorCommands).mockReturnValue(new Promise(() => undefined));
    vi.mocked(api.listDoctorFixes).mockReturnValue(new Promise(() => undefined));
    render(<DoctorPanel />);
    expect(screen.getByTestId("doctor-commands-loading")).toBeDefined();
    expect(screen.getByTestId("doctor-fixes-loading")).toBeDefined();
    expect(screen.queryByTestId("doctor-command-select")).toBeNull();
    expect(screen.queryByTestId("doctor-fix-list")).toBeNull();
    expect(screen.queryByTestId("doctor-fixes-empty")).toBeNull();
  });

  it("surfaces plain ApiError messages and ignores session redirects", async () => {
    vi.mocked(api.listDoctorFixes).mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Unknown RxFix: Bad" },
    });
    const first = render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-error")).toBeDefined());
    expect(screen.getByTestId("doctor-error").textContent).toContain(
      "Unknown RxFix: Bad",
    );
    first.unmount();

    vi.resetAllMocks();
    vi.mocked(api.listDoctorCommands).mockResolvedValue([
      { name: "diagnose", description: "Read-only", mutating: false },
    ]);
    vi.mocked(api.listDoctorFixes).mockRejectedValueOnce(new SessionRedirectError());
    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.queryByTestId("doctor-fixes-loading")).toBeNull(),
    );
    expect(screen.queryByTestId("doctor-error")).toBeNull();
  });

  it("shows the forbidden state on 403 without lists or empty states", async () => {
    vi.mocked(api.listDoctorCommands).mockRejectedValue(
      new api.DoctorForbiddenError(),
    );
    vi.mocked(api.listDoctorFixes).mockRejectedValue(
      new api.DoctorForbiddenError(),
    );
    render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-error")).toBeDefined());
    expect(screen.queryByTestId("doctor-command-select")).toBeNull();
    expect(screen.queryByTestId("doctor-fix-list")).toBeNull();
    expect(screen.queryByTestId("doctor-fixes-empty")).toBeNull();
  });
});
