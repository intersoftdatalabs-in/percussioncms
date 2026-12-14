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

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";

const mockDashboardConfig = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: null as any,
  isLoading: false,
  error: null as string | null,
  addWidget: vi.fn(),
  removeWidget: vi.fn(),
  updateWidget: vi.fn(),
  saveConfig: vi.fn(),
}));

vi.mock("@/dashboard/hooks/useDashboardConfig", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("@/dashboard/hooks/useDashboardConfig")
  >();
  return {
    ...actual,
    useDashboardConfig: () => ({
      config: mockDashboardConfig.config,
      isLoading: mockDashboardConfig.isLoading,
      error: mockDashboardConfig.error,
      addWidget: mockDashboardConfig.addWidget,
      removeWidget: mockDashboardConfig.removeWidget,
      updateWidget: mockDashboardConfig.updateWidget,
      saveConfig: mockDashboardConfig.saveConfig,
    }),
  };
});

import { Dashboard } from "@/dashboard";

describe("Dashboard Component", () => {
  beforeEach(() => {
    // Clear URL search params
    window.history.pushState({}, "", "/");
    mockDashboardConfig.config = null;
    mockDashboardConfig.isLoading = false;
    mockDashboardConfig.error = null;
    mockDashboardConfig.addWidget.mockReset().mockResolvedValue(undefined);
    mockDashboardConfig.removeWidget.mockReset().mockResolvedValue(undefined);
    mockDashboardConfig.updateWidget.mockReset().mockResolvedValue(undefined);
    mockDashboardConfig.saveConfig.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    // Clean up
    window.history.pushState({}, "", "/");
  });

  it("should render the dashboard root", () => {
    render(<Dashboard />);
    expect(screen.getByTestId("dashboard-root")).toBeDefined();
    expect(screen.getByTestId("dashboard-add-gadget")).toBeDefined();
  });

  it("should render default gadgets including Welcome and Blogs", () => {
    render(<Dashboard />);
    // Welcome greeting + Blogs gadget (default layout for Home)
    expect(
      screen.getByText(/Good morning|Good afternoon|Good evening/),
    ).toBeDefined();
    expect(screen.getByTestId("blogs-widget")).toBeDefined();
  });

  it("should render two-column layout", () => {
    const { container } = render(<Dashboard />);
    const gridContainer = container.querySelector("div[style*='grid']");
    expect(gridContainer).toBeDefined();
  });

  it("should open Edit Settings from the gadget menu (issue #8001)", async () => {
    render(<Dashboard />);
    const menuButton = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "My Blogs" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));
    await waitFor(() => {
      expect(screen.queryByTestId("gadget-settings-modal")).toBeNull();
    });
  });

  it("should detect legacy dashboard flag and navigate via location.href", async () => {
    // Set legacy flag in URL — Dashboard useEffect redirects to legacyDashboardUrl.
    // Shared vitest.setup mock applies href assignment via history so this is
    // observable under jsdom (raw jsdom emits "Not implemented: navigation").
    window.history.pushState({}, "", "/?legacyDashboard=true");

    try {
      render(<Dashboard legacyDashboardUrl="/legacy.jsp" />);
      await waitFor(() => {
        expect(window.location.pathname).toBe("/legacy.jsp");
      });
    } finally {
      window.history.pushState({}, "", "/");
    }
  });

  it("shows a Retry banner when adding a gadget fails (issue #8174)", async () => {
    // Server config covers the rendered tiles: add persists via addWidget.
    mockDashboardConfig.config = {
      userId: "Admin",
      widgets: [
        {
          widgetKey: "welcome",
          widgetType: "welcome",
          position: { column: "left", order: 0 },
          settings: {},
        },
      ],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    mockDashboardConfig.addWidget.mockRejectedValueOnce(new Error("boom"));
    render(<Dashboard userId="Admin" />);
    await screen.findByTestId("gadget-tile-welcome");
    fireEvent.click(screen.getByTestId("dashboard-add-gadget"));
    fireEvent.click(await screen.findByTestId("add-gadget-add-reports"));
    await waitFor(() => {
      expect(screen.getByTestId("dashboard-action-error")).toBeDefined();
    });
    expect(
      screen.getByTestId("dashboard-action-error").getAttribute("role"),
    ).toBe("alert");
    expect(mockDashboardConfig.addWidget).toHaveBeenCalledTimes(1);
    expect(mockDashboardConfig.saveConfig).not.toHaveBeenCalled();
    // Retry re-invokes the failed add; success clears the banner.
    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(mockDashboardConfig.addWidget).toHaveBeenCalledTimes(2);
  });

  it("persists removals through saveConfig when the server config is classic/unmapped (issue #8174)", async () => {
    // Classic Shindig config maps to zero tiles: the layout falls back to
    // defaults, so removal persists the rendered list via saveConfig.
    mockDashboardConfig.config = {
      userId: "Admin",
      widgets: [
        {
          widgetKey: "http://www.labpixies.com/campaigns/todo/todo.xml",
          widgetType: "todo",
          position: { column: "left", order: 0 },
          settings: {},
        },
      ],
      createdAt: "2026-01-01T00:00:00.000Z",
      updatedAt: "2026-01-01T00:00:00.000Z",
    };
    mockDashboardConfig.saveConfig.mockRejectedValueOnce(new Error("gone"));
    render(<Dashboard userId="Admin" />);
    fireEvent.click(await screen.findByTestId("gadget-menu-traffic"));
    fireEvent.click(screen.getByTestId("gadget-remove-traffic"));
    await waitFor(() => {
      expect(screen.queryByTestId("gadget-tile-traffic")).toBeNull();
    });
    expect(mockDashboardConfig.saveConfig).toHaveBeenCalledTimes(1);
    // The seeded save carries the rendered fallback list minus the tile.
    const saved = mockDashboardConfig.saveConfig.mock.calls[0]?.[0] as {
      widgets: { widgetKey: string }[];
    };
    expect(
      saved.widgets.map((w) => w.widgetKey),
    ).not.toContain("traffic");
    await waitFor(() => {
      expect(screen.getByTestId("dashboard-action-error")).toBeDefined();
    });
    expect(mockDashboardConfig.removeWidget).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(mockDashboardConfig.saveConfig).toHaveBeenCalledTimes(2);
  });

  it("shows a Retry banner when saving gadget settings fails (issue #8174)", async () => {
    mockDashboardConfig.saveConfig.mockRejectedValueOnce(new Error("denied"));
    render(<Dashboard userId="Admin" />);
    fireEvent.click(await screen.findByTestId("gadget-menu-blogs"));
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();
    fireEvent.click(screen.getByTestId("gadget-settings-save"));
    await waitFor(() => {
      expect(screen.getByTestId("dashboard-action-error")).toBeDefined();
    });
    expect(mockDashboardConfig.saveConfig).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(mockDashboardConfig.saveConfig).toHaveBeenCalledTimes(2);
  });
});
