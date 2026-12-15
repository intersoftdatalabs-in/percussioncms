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
  isServerConsoleSuccessCode,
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
    // Unknown non-zero resultCode is not success.
    expect(
      asServerConsoleResult({ resultCode: "1", resultText: "nope" }).success,
    ).toBe(false);
  });

  it("asServerConsoleResult treats RCONSOLE confirmation codes as success (#8195)", () => {
    // Successful commands emit RCONSOLE_* confirmation codes (flush cache 1532,
    // generic success 1545, folder-cache 1554, app restarted 1515, RAW_DUMP 1002).
    for (const resultCode of ["1532", "1545", "1554", "1515", "1002"]) {
      expect(
        asServerConsoleResult({ resultCode, resultText: "ok" }).success,
      ).toBe(true);
      expect(isServerConsoleSuccessCode(resultCode)).toBe(true);
    }
    // Engine failure codes stay failures.
    expect(
      asServerConsoleResult({ resultCode: "1541", resultText: "nope" }).success,
    ).toBe(false);
    expect(isServerConsoleSuccessCode("1541")).toBe(false);
    // Residual nit (#8244): 1549 (FTS disabled) and 1551 (indexed with invalid
    // ctype warnings) stay success-classified — both are non-exception engine
    // paths with explanatory text; failure modes throw instead. Locked here
    // alongside the search-flow neighbours 1548/1550.
    for (const resultCode of ["1548", "1549", "1550", "1551"]) {
      expect(
        asServerConsoleResult({ resultCode, resultText: "informational" })
          .success,
      ).toBe(true);
      expect(isServerConsoleSuccessCode(resultCode)).toBe(true);
    }
    expect(isServerConsoleSuccessCode(undefined)).toBe(false);
    // An explicit server boolean always wins over the code rule.
    expect(
      asServerConsoleResult({ resultCode: "1532", success: false }).success,
    ).toBe(false);
    expect(
      asServerConsoleResult({ resultCode: "1541", success: true }).success,
    ).toBe(true);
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
    const err = await executeServerConsoleCommand("show version").catch((e) => e);
    expect(err).toBeInstanceOf(ServerConsoleCommandError);
    // Residual nit (#8244): structured JSON bodies keep the server message.
    expect((err as Error).message).toBe("command is required");
  });

  it("executeServerConsoleCommand maps wrapped RestError 400 bodies", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ RestError: { message: "Invalid command: frobnicate" } }, 400),
    );
    const err = await executeServerConsoleCommand("frobnicate").catch((e) => e);
    expect(err).toBeInstanceOf(ServerConsoleCommandError);
    expect((err as Error).message).toBe("Invalid command: frobnicate");
  });

  it("executeServerConsoleCommand maps 403 to ServerConsoleForbiddenError", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      jsonResponse({ message: "Admin required" }, 403),
    );
    const err = await executeServerConsoleCommand("show version").catch((e) => e);
    expect(err).toBeInstanceOf(ServerConsoleForbiddenError);
    // Residual nit (#8244): structured JSON bodies keep the server message.
    expect((err as Error).message).toBe("Admin required");
  });

  it("executeServerConsoleCommand maps plain-text 403 bodies", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("Admin role required", {
        status: 403,
        headers: { "Content-Type": "text/plain" },
      }),
    );
    const err = await executeServerConsoleCommand("show version").catch((e) => e);
    expect(err).toBeInstanceOf(ServerConsoleForbiddenError);
    expect((err as Error).message).toBe("Admin role required");
  });
});
