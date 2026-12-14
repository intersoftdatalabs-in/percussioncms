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

import { afterEach, describe, expect, it, vi } from "vitest";
import {
  asServerConsoleResult,
  executeServerConsoleCommand,
  ServerConsoleCommandError,
  ServerConsoleForbiddenError,
  unwrapResultRoot,
  wrapServerConsoleCommandForWire,
} from "../../../main/ts/api/adminconsole";

afterEach(() => {
  vi.restoreAllMocks();
});

function jsonResponse(payload: unknown, status: number): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("adminconsole", () => {
  it("wrapServerConsoleCommandForWire uses the ServerConsoleRequest root", () => {
    expect(wrapServerConsoleCommandForWire("show version")).toEqual({
      ServerConsoleRequest: { command: "show version" },
    });
  });

  it("unwrapResultRoot unwraps ServerConsoleResult and passes bare payloads through", () => {
    const wrapped = {
      ServerConsoleResult: { command: "show version", resultCode: "0" },
    };
    expect(unwrapResultRoot(wrapped)).toEqual(wrapped.ServerConsoleResult);
    const bare = { command: "show version" };
    expect(unwrapResultRoot(bare)).toBe(bare);
    expect(unwrapResultRoot(null)).toBeNull();
  });

  it("asServerConsoleResult coerces wrapped payloads and never throws on junk", () => {
    expect(
      asServerConsoleResult({
        ServerConsoleResult: {
          command: "show version",
          resultCode: "0",
          resultText: "Version 8.2.0",
        },
      }),
    ).toEqual({
      command: "show version",
      resultCode: "0",
      resultText: "Version 8.2.0",
      success: true,
    });
    expect(asServerConsoleResult(null)).toEqual({});
    expect(asServerConsoleResult([{ command: "x" }])).toEqual({});
    // Non-zero resultCode is not success.
    expect(
      asServerConsoleResult({ resultCode: "1", resultText: "nope" }).success,
    ).toBe(false);
  });

  it("executeServerConsoleCommand POSTs the wrapped envelope", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse(
        {
          ServerConsoleResult: {
            command: "show version",
            resultCode: "0",
            resultText: "Version 8.2.0",
          },
        },
        200,
      ),
    );
    const result = await executeServerConsoleCommand("show version");
    expect(result.resultText).toBe("Version 8.2.0");
    expect(result.success).toBe(true);
    const init = global.fetch.mock.calls[0]?.[1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "admin/console/execute",
    );
    expect(JSON.parse(String(init.body ?? "{}"))).toEqual({
      ServerConsoleRequest: { command: "show version" },
    });
  });

  it("executeServerConsoleCommand rejects blank commands without fetching", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    await expect(executeServerConsoleCommand("   ")).rejects.toBeInstanceOf(
      ServerConsoleCommandError,
    );
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("executeServerConsoleCommand maps 400 to ServerConsoleCommandError", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ message: "command is required" }, 400),
    );
    await expect(executeServerConsoleCommand("show version")).rejects.toBeInstanceOf(
      ServerConsoleCommandError,
    );
  });

  it("executeServerConsoleCommand maps 403 to ServerConsoleForbiddenError", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ message: "Admin required" }, 403),
    );
    await expect(executeServerConsoleCommand("show version")).rejects.toBeInstanceOf(
      ServerConsoleForbiddenError,
    );
  });
});
