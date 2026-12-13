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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as api from "../../../main/ts/api/developer/problemsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { ProblemsPanel } from "../../../main/ts/developer/ProblemsPanel";

vi.mock("../../../main/ts/api/developer/problemsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/problemsApi")>();
  return {
    ...actual,
    listDesignProblems: vi.fn(),
  };
});

const listDesignProblems = api.listDesignProblems as ReturnType<typeof vi.fn>;

describe("ProblemsPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listDesignProblems.mockReset();
  });

  it("lists live problems with severity/domain filters and navigates to source", async () => {
    const onNavigate = vi.fn();
    listDesignProblems.mockResolvedValue([
      {
        id: "tmpl-missing-label-x",
        severity: "ERROR",
        code: "MISSING_LABEL",
        message: "Template 'x' is missing a display label.",
        objectType: "templates",
        objectName: "x",
        location: "label",
        navigateSection: "templates",
      },
    ]);
    render(<ProblemsPanel onNavigateToSource={onNavigate} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-table")).toBeTruthy();
    });
    expect(listDesignProblems).toHaveBeenCalledWith({ severity: null, domain: null });
    expect(screen.getByTestId("developer-prob-severity-filter")).toBeTruthy();
    expect(screen.getByTestId("developer-prob-domain-filter")).toBeTruthy();
    expect(screen.getByTestId("developer-prob-refresh")).toBeTruthy();
    expect(screen.getByTestId("developer-prob-message").textContent).toContain(
      "missing a display label",
    );
    fireEvent.click(screen.getByTestId("developer-prob-navigate"));
    expect(onNavigate).toHaveBeenCalledWith("templates");
  });

  it("re-scans with the selected filters on Refresh", async () => {
    listDesignProblems.mockResolvedValue([]);
    render(<ProblemsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-empty")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-prob-severity-filter"), {
      target: { value: "WARNING" },
    });
    fireEvent.change(screen.getByTestId("developer-prob-domain-filter"), {
      target: { value: "slots" },
    });
    fireEvent.click(screen.getByTestId("developer-prob-refresh"));
    await waitFor(() => {
      expect(listDesignProblems).toHaveBeenCalledWith({
        severity: "WARNING",
        domain: "slots",
      });
    });
  });

  it("navigates to the offending object when an object handler is provided", async () => {
    const onObject = vi.fn();
    listDesignProblems.mockResolvedValue([
      {
        id: "slot-missing-finder-s",
        severity: "WARNING",
        message: "Slot 's' has no content finder.",
        objectType: "slots",
        objectId: "slot-guid-1",
        objectName: "s",
        navigateSection: "slots",
      },
    ]);
    render(<ProblemsPanel onNavigateToObject={onObject} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-navigate")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-prob-navigate"));
    expect(onObject).toHaveBeenCalledWith("slots", "slot-guid-1");
  });

  it("shows empty state when the live scan finds no problems", async () => {
    listDesignProblems.mockResolvedValue([]);
    render(<ProblemsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-prob-empty").textContent).toBe(DEV_MSG.PROB_EMPTY);
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listDesignProblems.mockRejectedValue(new SessionRedirectError());
    render(<ProblemsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-prob-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
  });

  it("keeps filters and Re-scan mounted on error for in-panel recovery", async () => {
    listDesignProblems.mockRejectedValueOnce(new Error("boom"));
    render(<ProblemsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-error")).toBeTruthy();
    });
    // Filters + Re-scan stay mounted (no early-return unmount) so Admin can retry.
    expect(screen.getByTestId("developer-prob-filters")).toBeTruthy();
    expect(screen.getByTestId("developer-prob-severity-filter")).toBeTruthy();
    expect(screen.getByTestId("developer-prob-domain-filter")).toBeTruthy();
    const refresh = screen.getByTestId("developer-prob-refresh");
    expect(refresh).toBeTruthy();
    listDesignProblems.mockResolvedValue([]);
    fireEvent.click(refresh);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-prob-error")).toBeNull();
  });

  it("offers every Developer section domain accepted by the server allowlist", async () => {
    listDesignProblems.mockResolvedValue([]);
    render(<ProblemsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-domain-filter")).toBeTruthy();
    });
    const options = Array.from(
      screen
        .getByTestId("developer-prob-domain-filter")
        .querySelectorAll("option"),
    ).map((o) => (o as HTMLOptionElement).value);
    for (const domain of ["templates", "slots", "object-sorter", "api-keys", "pipelines"]) {
      expect(options).toContain(domain);
    }
  });
});
