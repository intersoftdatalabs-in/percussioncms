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

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerConsolePanel } from "../../../main/ts/admin/tools/ServerConsolePanel";
import * as consoleApi from "../../../main/ts/api/adminconsole";
import { ServerConsoleForbiddenError } from "../../../main/ts/api/adminconsole";

vi.mock("../../../main/ts/api/adminconsole", async () => {
  const actual = await vi.importActual<
    typeof import("../../../main/ts/api/adminconsole")
  >("../../../main/ts/api/adminconsole");
  return {
    ...actual,
    executeServerConsoleCommand: vi.fn(),
  };
});

const mockedExecute = vi.mocked(consoleApi.executeServerConsoleCommand);

describe("ServerConsolePanel", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders command input, run control, and append toggle", () => {
    render(<ServerConsolePanel />);
    expect(screen.getByTestId("server-console-command")).toBeDefined();
    expect(screen.getByTestId("server-console-run")).toBeDefined();
    expect(screen.getByTestId("server-console-append")).toBeDefined();
    expect(screen.getByTestId("server-console-output")).toBeDefined();
  });

  it("runs on Enter and appends output entries", async () => {
    mockedExecute
      .mockResolvedValueOnce({
        command: "show version",
        resultCode: "0",
        resultText: "Version 8.2.0",
        success: true,
      })
      .mockResolvedValueOnce({
        command: "show status server",
        resultCode: "0",
        resultText: "Server running",
        success: true,
      });
    render(<ServerConsolePanel />);
    const input = screen.getByTestId("server-console-command");

    fireEvent.change(input, { target: { value: "show version" } });
    fireEvent.keyDown(input, { key: "Enter", shiftKey: false });
    await waitFor(() =>
      expect(screen.getByTestId("server-console-entry-1")).toBeDefined(),
    );
    expect(screen.getByTestId("server-console-output").textContent).toContain(
      "Version 8.2.0",
    );

    fireEvent.change(screen.getByTestId("server-console-command"), {
      target: { value: "show status server" },
    });
    fireEvent.click(screen.getByTestId("server-console-run"));
    await waitFor(() =>
      expect(screen.getByTestId("server-console-entry-2")).toBeDefined(),
    );
    // Append toggle on: both entries visible.
    expect(screen.getByTestId("server-console-entry-1")).toBeDefined();
    expect(screen.getByTestId("server-console-history-count").textContent).toContain(
      "2",
    );
  });

  it("replaces output when append is off", async () => {
    mockedExecute
      .mockResolvedValueOnce({
        command: "show version",
        resultCode: "0",
        resultText: "Version 8.2.0",
        success: true,
      })
      .mockResolvedValueOnce({
        command: "show version",
        resultCode: "0",
        resultText: "Version 8.2.0 (again)",
        success: true,
      });
    render(<ServerConsolePanel />);
    fireEvent.click(screen.getByTestId("server-console-append"));
    const input = screen.getByTestId("server-console-command");
    fireEvent.change(input, { target: { value: "show version" } });
    fireEvent.click(screen.getByTestId("server-console-run"));
    await waitFor(() =>
      expect(screen.getByTestId("server-console-entry-1")).toBeDefined(),
    );
    fireEvent.change(screen.getByTestId("server-console-command"), {
      target: { value: "show version" },
    });
    fireEvent.click(screen.getByTestId("server-console-run"));
    await waitFor(() =>
      expect(screen.getByTestId("server-console-entry-2")).toBeDefined(),
    );
    expect(screen.queryByTestId("server-console-entry-1")).toBeNull();
  });

  it("surfaces 403 as an inline error", async () => {
    mockedExecute.mockRejectedValueOnce(
      new ServerConsoleForbiddenError("Admin required"),
    );
    render(<ServerConsolePanel />);
    const input = screen.getByTestId("server-console-command");
    fireEvent.change(input, { target: { value: "stop server" } });
    fireEvent.click(screen.getByTestId("server-console-run"));
    await waitFor(() =>
      expect(screen.getByTestId("server-console-error")).toBeDefined(),
    );
    expect(screen.getByTestId("server-console-error").textContent).toContain(
      "Admin required",
    );
  });

  it("clear empties history", async () => {
    mockedExecute.mockResolvedValueOnce({
      command: "show version",
      resultCode: "0",
      resultText: "Version 8.2.0",
      success: true,
    });
    render(<ServerConsolePanel />);
    const input = screen.getByTestId("server-console-command");
    fireEvent.change(input, { target: { value: "show version" } });
    fireEvent.click(screen.getByTestId("server-console-run"));
    await waitFor(() =>
      expect(screen.getByTestId("server-console-entry-1")).toBeDefined(),
    );
    fireEvent.click(screen.getByTestId("server-console-clear"));
    expect(screen.queryByTestId("server-console-entry-1")).toBeNull();
  });
});
