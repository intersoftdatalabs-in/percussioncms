/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeveloperShell } from "../../../main/ts/developer/DeveloperShell";

vi.mock("../../../main/ts/api/developer/contentTypesApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/contentTypesApi")>();
  return {
    ...actual,
    listContentTypes: vi.fn().mockResolvedValue([]),
  };
});

vi.mock("../../../main/ts/api/developer/problemsApi", () => ({
  listDesignProblems: vi.fn().mockResolvedValue([
    {
      id: "invalid-session",
      severity: "ERROR",
      message: "Open editor is missing a required name.",
      objectName: "Invalid open editor (fixture)",
      navigateSection: "content-types",
    },
  ]),
}));

afterEach(() => {
  vi.clearAllMocks();
});

describe("DeveloperShell IA (3-pane, #7498)", () => {
  it("renders tree, catalog pane, and detail rail", async () => {
    render(<DeveloperShell embedded />);
    expect(screen.getByTestId("perc-developer-shell-panes")).toBeTruthy();
    expect(screen.getByTestId("developer-domain-tree")).toBeTruthy();
    expect(screen.getByTestId("perc-developer-catalog-pane")).toBeTruthy();
    expect(screen.getByTestId("perc-developer-detail-rail")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("panel-developer-content-types")).toBeTruthy();
    });
  });

  it("navigates sections through the domain tree", async () => {
    render(<DeveloperShell embedded />);
    fireEvent.click(screen.getByTestId("tab-developer-templates"));
    await waitFor(() => {
      expect(screen.getByTestId("panel-developer-templates")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-detail-breadcrumb").textContent,
    ).toContain("Assembly");
  });

  it("switches density tokens via the toolbar select", async () => {
    render(<DeveloperShell embedded />);
    const shell = screen.getByTestId("perc-developer-shell");
    expect(shell.getAttribute("data-density")).toBe("comfortable");
    fireEvent.change(screen.getByTestId("developer-density-select"), {
      target: { value: "compact" },
    });
    expect(shell.getAttribute("data-density")).toBe("compact");
    // Density reaches the catalog through CSS vars, not only the attribute.
    const pane = screen.getByTestId("perc-developer-catalog-pane");
    expect(pane.style.getPropertyValue("--perc-catalog-cell-padding")).toBe(
      "4px 8px",
    );
  });

  it("labels the section panel with the always-visible toolbar title", async () => {
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("panel-developer-content-types")).toBeTruthy();
    });
    expect(
      screen
        .getByTestId("panel-developer-content-types")
        .getAttribute("aria-labelledby"),
    ).toBe("developer-shell-section-title");
  });

  it("renders navigator sections in the center pane with the rail hint", async () => {
    render(<DeveloperShell embedded initialSection="problems" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-prob-table")).toBeTruthy();
    });
    // No dashed rail slots: database-explorer / problems / object-sorter all
    // render real panels in the center pane (issue #8069 cleanup).
    expect(screen.queryByTestId("developer-navigator-slot-problems")).toBeNull();
    expect(screen.getByTestId("perc-developer-detail-rail")).toBeTruthy();
  });

  it("shows the rail hint for catalog-owned sections", async () => {
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("panel-developer-content-types")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-navigator-slot-content-types")).toBeNull();
  });

  it("toggles the context rail via developer-rail-toggle", async () => {
    render(<DeveloperShell embedded />);
    await waitFor(() => {
      expect(screen.getByTestId("perc-developer-detail-rail")).toBeTruthy();
    });
    const toggle = screen.getByTestId("developer-rail-toggle");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId("perc-developer-detail-rail")).toBeNull();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByTestId("perc-developer-detail-rail")).toBeTruthy();
  });
});
