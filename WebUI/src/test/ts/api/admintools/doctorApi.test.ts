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
  DOCTOR_COMMAND_REQUEST_ROOT,
  DOCTOR_FIX_REQUEST_ROOT,
  DoctorForbiddenError,
  executeFixes,
  listDoctorCommands,
  listFixes,
  previewFixes,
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
      ArrayList: [{ name: "diagnose", description: "d", mutating: false }],
    });
    const out = await listDoctorCommands();
    expect(client.get).toHaveBeenCalledWith(PATHS.DOCTOR_COMMANDS);
    expect(out[0]?.name).toBe("diagnose");
    expect(out[0]?.mutating).toBe(false);
  });

  it("listFixes hits the unified fixes endpoint", async () => {
    vi.mocked(client.get).mockResolvedValue([{ fixName: "Fix A" }]);
    const out = await listFixes();
    expect(client.get).toHaveBeenCalledWith(PATHS.DOCTOR_FIXES);
    expect(out[0]?.fixName).toBe("Fix A");
  });

  it("previewFixes posts the wrapped fix body to the unified endpoint", async () => {
    vi.mocked(client.post).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "PREVIEW" }] },
    ]);
    const out = await previewFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_PREVIEW, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
    expect(out[0]?.fixName).toBe("Fix A");
  });

  it("executeFixes posts to the unified execute endpoint", async () => {
    vi.mocked(client.post).mockResolvedValue([]);
    await executeFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.DOCTOR_EXECUTE, {
      [DOCTOR_FIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
  });

  it("runDoctorCommand defaults to dryRun and unwraps the report", async () => {
    vi.mocked(client.post).mockResolvedValue({
      DoctorCommandReport: {
        command: "diagnose",
        dryRun: true,
        candidateCount: 2,
        failedCount: 0,
        entries: [],
      },
    });
    const out = await runDoctorCommand("diagnose");
    expect(client.post).toHaveBeenCalledWith(
      `${PATHS.DOCTOR_COMMANDS}/diagnose`,
      { [DOCTOR_COMMAND_REQUEST_ROOT]: { dryRun: true } },
    );
    expect(out?.command).toBe("diagnose");
    expect(out?.dryRun).toBe(true);
  });

  it("runDoctorCommand passes explicit apply options", async () => {
    vi.mocked(client.post).mockResolvedValue({ DoctorCommandReport: {} });
    await runDoctorCommand("clean-logs", {
      dryRun: false,
      olderThan: "7d",
      keepCurrent: false,
    });
    expect(client.post).toHaveBeenCalledWith(
      `${PATHS.DOCTOR_COMMANDS}/clean-logs`,
      {
        [DOCTOR_COMMAND_REQUEST_ROOT]: {
          dryRun: false,
          olderThan: "7d",
          keepCurrent: false,
        },
      },
    );
  });

  it("maps 403 to DoctorForbiddenError", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, statusText: "Forbidden", body: "" });
    await expect(listFixes()).rejects.toBeInstanceOf(DoctorForbiddenError);
    vi.mocked(client.post).mockRejectedValue({ status: 403, statusText: "Forbidden", body: "" });
    await expect(runDoctorCommand("diagnose")).rejects.toBeInstanceOf(
      DoctorForbiddenError,
    );
  });

  it("returns null for an empty command report body", async () => {
    vi.mocked(client.post).mockResolvedValue(null);
    await expect(runDoctorCommand("diagnose")).resolves.toBeNull();
  });
});
