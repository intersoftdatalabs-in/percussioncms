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
import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";

const mockState = vi.hoisted(() => ({
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  config: null as any,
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
      config: mockState.config,
      isLoading: false,
      error: null,
      addWidget: mockState.addWidget,
      removeWidget: mockState.removeWidget,
      updateWidget: mockState.updateWidget,
      saveConfig: mockState.saveConfig,
      reorderWidget: vi.fn(),
    }),
  };
});

// Mock must be registered before the Dashboard import resolves the hook.
import { Dashboard } from "@/dashboard";

const nowIso = () => new Date().toISOString();

function blogsConfig() {
  return {
    userId: "Admin",
    widgets: [
      {
        widgetKey: "blogs",
        widgetType: "blogs",
        position: { column: "left", order: 0 },
        settings: {},
      },
    ],
    createdAt: nowIso(),
    updatedAt: nowIso(),
  };
}

describe("Dashboard action error UX (issue #8174)", () => {
  beforeEach(() => {
    mockState.config = blogsConfig();
    mockState.addWidget.mockReset().mockResolvedValue(undefined);
    mockState.removeWidget.mockReset().mockResolvedValue(undefined);
    mockState.updateWidget.mockReset().mockResolvedValue(undefined);
    mockState.saveConfig.mockReset().mockResolvedValue(undefined);
    window.history.pushState({}, "", "/");
  });

  it("shows an error banner with Retry when adding a gadget fails", async () => {
    mockState.addWidget.mockRejectedValueOnce(new Error("boom"));
    render(<Dashboard userId="Admin" />);

    fireEvent.click(screen.getByTestId("dashboard-add-gadget"));
    fireEvent.click(await screen.findByTestId("add-gadget-add-reports"));

    const banner = await screen.findByTestId("dashboard-action-error");
    expect(banner.getAttribute("role")).toBe("alert");
    // The modal closes so the banner is visible and actionable in a browser.
    expect(screen.queryByTestId("add-gadget-modal")).toBeNull();
    // Optimistic tile is rolled back on failure.
    expect(screen.queryByTestId("gadget-tile-reports")).toBeNull();

    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(mockState.addWidget).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(screen.getByTestId("gadget-tile-reports")).toBeDefined();
  });

  it("restores the tile and offers Retry when removing a gadget fails", async () => {
    mockState.removeWidget.mockRejectedValueOnce(new Error("boom"));
    render(<Dashboard userId="Admin" />);

    const menuButton = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-remove-blogs"));

    await screen.findByTestId("dashboard-action-error");
    // Rollback keeps the tile visible.
    expect(screen.getByTestId("gadget-tile-blogs")).toBeDefined();

    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(mockState.removeWidget).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(screen.queryByTestId("gadget-tile-blogs")).toBeNull();
  });

  it("shows an error banner with Retry when saving settings fails", async () => {
    mockState.updateWidget.mockRejectedValueOnce(new Error("boom"));
    render(<Dashboard userId="Admin" />);

    const menuButton = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "Retry Title" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));

    await screen.findByTestId("dashboard-action-error");
    // The settings modal closes so the banner is visible and actionable.
    expect(screen.queryByTestId("gadget-settings-modal")).toBeNull();

    // Rollback proof: reopening settings shows the pre-save title, not the
    // failed "Retry Title" edit.
    const reopenMenu = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(reopenMenu);
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(
      (screen.getByTestId("gadget-settings-field-title") as HTMLInputElement)
        .value,
    ).toBe("");
    // Close without saving so the pending Retry below is the 2nd server call.
    fireEvent.click(screen.getByTestId("gadget-settings-cancel"));

    fireEvent.click(screen.getByTestId("dashboard-action-retry"));
    await waitFor(() => {
      expect(mockState.updateWidget).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
  });

  it("dismisses the error banner without retrying", async () => {
    mockState.addWidget.mockRejectedValueOnce(new Error("boom"));
    render(<Dashboard userId="Admin" />);

    fireEvent.click(screen.getByTestId("dashboard-add-gadget"));
    fireEvent.click(await screen.findByTestId("add-gadget-add-reports"));
    await screen.findByTestId("dashboard-action-error");

    fireEvent.click(screen.getByTestId("dashboard-action-dismiss"));
    await waitFor(() => {
      expect(screen.queryByTestId("dashboard-action-error")).toBeNull();
    });
    expect(mockState.addWidget).toHaveBeenCalledTimes(1);
  });
});
