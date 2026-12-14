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

vi.mock("../../../main/ts/api/admintools", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/admintools")>(
    "../../../main/ts/api/admintools",
  );
  return {
    ...actual,
    listFixes: vi.fn(),
    previewFixes: vi.fn(),
    executeFixes: vi.fn(),
    listDoctorCommands: vi.fn(),
    runDoctorCommand: vi.fn(),
  };
});

describe("DoctorPanel (#8197)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listFixes).mockResolvedValue([
      { fixName: "Fix A" },
      { fixName: "Fix B" },
    ]);
    vi.mocked(api.listDoctorCommands).mockResolvedValue([
      { name: "diagnose", description: "d", mutating: false, dryRunSupported: false, via: "commands" },
      { name: "fix-repository", description: "r", mutating: true, dryRunSupported: true, via: "repository-fixes" },
    ]);
  });

  it("renders fixes and keeps Preview disabled until a fix is selected", async () => {
    render(<DoctorPanel />);
    expect(screen.getByTestId("perc-doctor-panel")).toBeDefined();
    await waitFor(() => expect(screen.getByTestId("doctor-fix-list")).toBeDefined());
    const preview = screen.getByTestId("doctor-preview-btn") as HTMLButtonElement;
    expect(preview.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("doctor-fix-checkbox-0"));
    expect((screen.getByTestId("doctor-preview-btn") as HTMLButtonElement).disabled).toBe(false);
  });

  it("excludes repository-fixes catalog entries from the command selector", async () => {
    render(<DoctorPanel />);
    const select = await screen.findByTestId("doctor-command-select");
    const options = Array.from(select.querySelectorAll("option")).map((o) => o.value);
    expect(options).toContain("diagnose");
    expect(options).not.toContain("fix-repository");
    // fix-repository runs through the fixes section endpoints, never the
    // commands endpoint (which would 404).
    expect(api.runDoctorCommand).not.toHaveBeenCalled();
  });

  it("previews selected fixes then confirms and runs them", async () => {
    vi.mocked(api.previewFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "PREVIEW", itemId: "1", message: "would fix" }] },
    ]);
    vi.mocked(api.executeFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "SUCCESS", itemId: "1", message: "fixed" }] },
    ]);

    render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-fix-checkbox-0")).toBeDefined());
    fireEvent.click(screen.getByTestId("doctor-fix-checkbox-0"));
    fireEvent.click(screen.getByTestId("doctor-preview-btn"));

    await waitFor(() => expect(screen.getByTestId("doctor-results")).toBeDefined());
    expect(api.previewFixes).toHaveBeenCalledWith(["Fix A"]);

    fireEvent.click(screen.getByTestId("doctor-execute-btn"));
    await waitFor(() => expect(api.executeFixes).toHaveBeenCalledWith(["Fix A"]));
  });

  it("runs a diagnostics command with dry-run preview by default", async () => {
    vi.mocked(api.runDoctorCommand).mockResolvedValue({
      command: "diagnose",
      dryRun: true,
      candidateCount: 1,
      deletedCount: 0,
      failedCount: 0,
      entries: [{ path: "", sizeBytes: 0, status: "PASS", detail: "ok" }],
    });

    render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-command-select")).toBeDefined());
    fireEvent.click(screen.getByTestId("doctor-run-btn"));

    await waitFor(() =>
      expect(api.runDoctorCommand).toHaveBeenCalledWith("diagnose", { dryRun: true }),
    );
    await waitFor(() =>
      expect(screen.getByTestId("doctor-command-results")).toBeDefined(),
    );
  });

  it("surfaces plain ApiError messages and ignores session redirects", async () => {
    vi.mocked(api.listFixes).mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Unknown fix: Bad" },
    });
    const first = render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-error")).toBeDefined());
    expect(screen.getByTestId("doctor-error").textContent).toContain("Unknown fix: Bad");
    first.unmount();

    vi.mocked(api.listFixes).mockRejectedValueOnce(
      new SessionRedirectError(),
    );
    vi.mocked(api.listDoctorCommands).mockRejectedValueOnce(
      new SessionRedirectError(),
    );
    render(<DoctorPanel />);
    await waitFor(() =>
      expect(screen.queryByTestId("doctor-loading")).toBeNull(),
    );
    await waitFor(() =>
      expect(screen.queryByTestId("doctor-commands-loading")).toBeNull(),
    );
    expect(screen.queryByTestId("doctor-error")).toBeNull();
  });

  it("shows the forbidden state on 403 without a list or empty state", async () => {
    vi.mocked(api.listFixes).mockRejectedValue(new api.DoctorForbiddenError());
    render(<DoctorPanel />);
    await waitFor(() => expect(screen.getByTestId("doctor-error")).toBeDefined());
    expect(screen.queryByTestId("doctor-fix-list")).toBeNull();
    expect(screen.queryByTestId("doctor-empty")).toBeNull();
  });
});
