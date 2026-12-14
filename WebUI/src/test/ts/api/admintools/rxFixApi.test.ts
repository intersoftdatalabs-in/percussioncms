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

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  executeFixes,
  listFixes,
  previewFixes,
  RXFIX_REQUEST_ROOT,
  RxFixForbiddenError,
} from "../../../../main/ts/api/admintools/rxFixApi";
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

describe("rxFixApi (#8176)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("listFixes unwraps the ArrayList envelope", async () => {
    vi.mocked(client.get).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A" }, { fixName: "Fix B" }],
    });
    const out = await listFixes();
    expect(client.get).toHaveBeenCalledWith(PATHS.RXFIX_FIXES);
    expect(out.map((f) => f.fixName)).toEqual(["Fix A", "Fix B"]);
  });

  it("previewFixes posts the wrapped RxFixRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A", results: [{ status: "PREVIEW", message: "ok" }] }],
    });
    const out = await previewFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.RXFIX_PREVIEW, {
      [RXFIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.results[0]?.status).toBe("PREVIEW");
  });

  it("executeFixes posts the wrapped RxFixRequest body", async () => {
    vi.mocked(client.post).mockResolvedValue({
      ArrayList: [{ fixName: "Fix A", results: null }],
    });
    const out = await executeFixes(["Fix A"]);
    expect(client.post).toHaveBeenCalledWith(PATHS.RXFIX_EXECUTE, {
      [RXFIX_REQUEST_ROOT]: { fixes: ["Fix A"] },
    });
    expect(out[0]?.results).toEqual([]);
  });

  it("maps 403 to RxFixForbiddenError", async () => {
    vi.mocked(client.get).mockRejectedValue({ status: 403, statusText: "Forbidden", body: "" });
    await expect(listFixes()).rejects.toBeInstanceOf(RxFixForbiddenError);
  });
});
