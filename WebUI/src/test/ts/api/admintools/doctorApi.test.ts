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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  DoctorForbiddenError,
  DOCTOR_COMMAND_REQUEST_ROOT,
  DOCTOR_FIX_REQUEST_ROOT,
  executeDoctorFixes,
  listDoctorCommands,
  listDoctorFixes,
  previewDoctorFixes,
  runDoctorCommand,
} from "../../../../main/ts/api/admintools/doctorApi";
import { PATHS } from "../../../../main/ts/api/paths";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
  };
});

describe("doctorApi (#8197)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("listDoctorCommands unwraps the ArrayList envelope", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ArrayList: [
        { name: "diagnose", description: "Read-only", mutating: false },
        { name: "clean-temp", description: "Clean", mutating: true },
      ],
    });
    const out = await listDoctorCommands();
    expect(client.get).toHaveBeenCalledWith(PATHS.DOCTOR_COMMANDS);
    expect(out).toEqual([
      { name: "diagnose", description: "Read-only", mutating: false },
      { name: "clean-temp", description: "Clean", mutating: true },
    ]);
  });

  it("runDoctorCommand posts the wrapped DoctorCommandRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      DoctorCommandReport: {
        command: "diagnose",
        installRoot: "/opt/Percussion",
        dryRun: true,
        healthy: true,
        checkCount: 2,
        passCount: 2,
        entries: [
          { status: "PASS", id: "layout", message: "ok", path: "/opt", detail: "", sizeBytes: 0 },
        ],
      },
    });
    const out = await runDoctorCommand("diagnose", { dryRun: true });
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_COMMAND("diagnose"), {
      [DOCTOR_COMMAND_REQUEST_ROOT]: { dryRun: true },
    });
    expect(out.command).toBe("diagnose");
    expect(out.healthy).toBe(true);
    expect(out.checkCount).toBe(2);
    expect(out.entries).toHaveLength(1);
    expect(out.entries[0]?.id).toBe("layout");
  });

  it("runDoctorCommand forwards clean-logs options", async () => {
    vi.mocked(client.post).mockResolvedValue({ command: "clean-logs", dryRun: true });
    await runDoctorCommand("clean-logs", {
      dryRun: true,
      olderThan: "7d",
      keepCurrent: false,
    });
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_COMMAND("clean-logs"), {
      [DOCTOR_COMMAND_REQUEST_ROOT]: {
        dryRun: true,
        olderThan: "7d",
        keepCurrent: false,
      },
    });
  });

  it("listDoctorFixes unwraps fixes", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A" }, { fixName: "Fix B" }],
    });
    const out = await listDoctorFixes();
    expect(client.get).toHaveBeenCalledWith(PATHS.DOCTOR_FIXES);
    expect(out.map((f) => f.fixName)).toEqual(["Fix A", "Fix B"]);
  });

  it("previewDoctorFixes posts the wrapped DoctorFixRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A", results: [{ status: "PREVIEW", message: "ok" }] }],
    });
    const out = await previewDoctorFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_FIXES_PREVIEW, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.results[0]?.status).toBe("PREVIEW");
  });

  it("executeDoctorFixes posts the wrapped DoctorFixRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A", results: null }],
    });
    const out = await executeDoctorFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_FIXES_EXECUTE, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
    expect(out[0]?.results).toEqual([]);
  });

  it("maps 403 to DoctorForbiddenError", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, statusText: "Forbidden", body: "" });
    await expect(listDoctorCommands()).rejects.toBeInstanceOf(DoctorForbiddenError);
    vi.mocked(client.post).mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "denied",
    });
    await expect(
      previewDoctorFixes(["Fix A"]),
    ).rejects.toBeInstanceOf(DoctorForbiddenError);
  });
});
