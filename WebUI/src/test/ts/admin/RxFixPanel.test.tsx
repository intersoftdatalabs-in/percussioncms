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
import { RxFixPanel } from "../../../main/ts/admin/tools/RxFixPanel";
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
  };
});

describe("RxFixPanel (#8176)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listFixes).mockResolvedValue([
      { fixName: "Fix A" },
      { fixName: "Fix B" },
    ]);
  });

  it("renders fixes and keeps Preview disabled until a fix is selected", async () => {
    render(<RxFixPanel />);
    expect(screen.getByTestId("perc-rxfix-panel")).toBeDefined();
    await waitFor(() => expect(screen.getByTestId("rxfix-fix-list")).toBeDefined());
    const preview = screen.getByTestId("rxfix-preview-btn") as HTMLButtonElement;
    expect(preview.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("rxfix-fix-checkbox-0"));
    expect((screen.getByTestId("rxfix-preview-btn") as HTMLButtonElement).disabled).toBe(false);
  });

  it("previews selected fixes then confirms and runs them", async () => {
    vi.mocked(api.previewFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "PREVIEW", itemId: "1", message: "would fix" }] },
    ]);
    vi.mocked(api.executeFixes).mockResolvedValue([
      { fixName: "Fix A", results: [{ status: "SUCCESS", itemId: "1", message: "fixed" }] },
    ]);

    render(<RxFixPanel />);
    await waitFor(() => expect(screen.getByTestId("rxfix-fix-checkbox-0")).toBeDefined());
    fireEvent.click(screen.getByTestId("rxfix-fix-checkbox-0"));
    fireEvent.click(screen.getByTestId("rxfix-preview-btn"));

    await waitFor(() => expect(screen.getByTestId("rxfix-results")).toBeDefined());
    expect(api.previewFixes).toHaveBeenCalledWith(["Fix A"]);

    fireEvent.click(screen.getByTestId("rxfix-execute-btn"));
    await waitFor(() => expect(api.executeFixes).toHaveBeenCalledWith(["Fix A"]));
  });

  it("disables Reset while an execute request is in flight", async () => {
    let release: ((value: unknown) => void) | undefined;
    const pending = new Promise((resolve) => {
      release = resolve;
    });
    vi.mocked(api.previewFixes).mockResolvedValue([
      { fixName: "Fix A", results: [] },
    ]);
    vi.mocked(api.executeFixes).mockReturnValue(pending as never);

    render(<RxFixPanel />);
    await waitFor(() => expect(screen.getByTestId("rxfix-fix-checkbox-0")).toBeDefined());
    fireEvent.click(screen.getByTestId("rxfix-fix-checkbox-0"));
    fireEvent.click(screen.getByTestId("rxfix-preview-btn"));
    await waitFor(() => expect(screen.getByTestId("rxfix-execute-btn")).toBeDefined());

    fireEvent.click(screen.getByTestId("rxfix-execute-btn"));
    await waitFor(() =>
      expect(
        (screen.getByTestId("rxfix-reset-btn") as HTMLButtonElement).disabled,
      ).toBe(true),
    );
    release!([{ fixName: "Fix A", results: [] }]);
    await waitFor(() => expect(api.executeFixes).toHaveBeenCalledWith(["Fix A"]));
  });

  it("does not render the list or empty state while loading", async () => {
    vi.mocked(api.listFixes).mockReturnValue(new Promise(() => undefined));
    render(<RxFixPanel />);
    expect(screen.getByTestId("rxfix-loading")).toBeDefined();
    expect(screen.queryByTestId("rxfix-fix-list")).toBeNull();
    expect(screen.queryByTestId("rxfix-empty")).toBeNull();
  });

  it("surfaces plain ApiError messages and ignores session redirects", async () => {
    vi.mocked(api.listFixes).mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Unknown RxFix: Bad" },
    });
    const first = render(<RxFixPanel />);
    await waitFor(() => expect(screen.getByTestId("rxfix-error")).toBeDefined());
    expect(screen.getByTestId("rxfix-error").textContent).toContain(
      "Unknown RxFix: Bad",
    );
    first.unmount();

    vi.mocked(api.listFixes).mockRejectedValueOnce(new SessionRedirectError());
    render(<RxFixPanel />);
    await waitFor(() =>
      expect(screen.queryByTestId("rxfix-loading")).toBeNull(),
    );
    expect(screen.queryByTestId("rxfix-error")).toBeNull();
  });

  it("shows the forbidden state on 403 without a list or empty state", async () => {
    vi.mocked(api.listFixes).mockRejectedValue(new api.RxFixForbiddenError());
    render(<RxFixPanel />);
    await waitFor(() => expect(screen.getByTestId("rxfix-error")).toBeDefined());
    expect(screen.queryByTestId("rxfix-fix-list")).toBeNull();
    expect(screen.queryByTestId("rxfix-empty")).toBeNull();
  });
});
