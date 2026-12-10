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
  saveConfig: vi.fn(),
  updateWidget: vi.fn(),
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
      addWidget: vi.fn(),
      removeWidget: vi.fn(),
      updateWidget: mockState.updateWidget,
      saveConfig: mockState.saveConfig,
      reorderWidget: vi.fn(),
    }),
  };
});

// Mock must be registered before the Dashboard import resolves the hook.
import { Dashboard } from "@/dashboard";

const nowIso = () => new Date().toISOString();

describe("Dashboard gadget settings persistence (issue #8011)", () => {
  beforeEach(() => {
    mockState.config = null;
    mockState.saveConfig.mockClear();
    mockState.updateWidget.mockClear();
    window.history.pushState({}, "", "/");
  });

  it("seeds the empty config with fallback widgets before saving settings", async () => {
    mockState.config = {
      userId: "Admin",
      widgets: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    render(<Dashboard userId="Admin" />);

    const menuButton = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();

    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "Seeded Title" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));

    await waitFor(() => {
      expect(mockState.saveConfig).toHaveBeenCalled();
    });
    // Empty config must be seeded (not a bare updateWidget no-op on []).
    expect(mockState.updateWidget).not.toHaveBeenCalled();
    const saved = mockState.saveConfig.mock.calls[0][0];
    expect(Array.isArray(saved.widgets)).toBe(true);
    expect(saved.widgets.length).toBeGreaterThan(0);
    const blogs = saved.widgets.find(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (w: any) => w.widgetKey === "blogs",
    );
    expect(blogs).toBeDefined();
    expect(blogs.settings.title).toBe("Seeded Title");
  });

  it("removes the old prop when a field is cleared (explicit reset)", async () => {
    mockState.config = {
      userId: "Admin",
      widgets: [
        {
          widgetKey: "forms-tracker",
          widgetType: "forms-tracker",
          position: { column: "left", order: 0 },
          settings: { title: "Old Title", site: "EI" },
        },
      ],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    render(<Dashboard userId="Admin" />);

    const menuButton = await screen.findByTestId("gadget-menu-forms-tracker");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-settings-forms-tracker"));
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();

    // Clearing the title resets it; the site value survives.
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));

    await waitFor(() => {
      expect(mockState.updateWidget).toHaveBeenCalled();
    });
    expect(mockState.updateWidget).toHaveBeenCalledWith("forms-tracker", {
      settings: { site: "EI" },
    });
    const persisted = mockState.updateWidget.mock.calls[0][1].settings;
    expect(persisted).not.toHaveProperty("title");
  });

  it("preserves theme/refreshInterval when seeding the empty config", async () => {
    mockState.config = {
      userId: "Admin",
      widgets: [],
      theme: "dark",
      refreshInterval: 300,
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };
    render(<Dashboard userId="Admin" />);

    const menuButton = await screen.findByTestId("gadget-menu-blogs");
    fireEvent.click(menuButton);
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();

    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "Seeded Title" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));

    await waitFor(() => {
      expect(mockState.saveConfig).toHaveBeenCalled();
    });
    expect(mockState.updateWidget).not.toHaveBeenCalled();
    const saved = mockState.saveConfig.mock.calls[0][0];
    expect(saved.theme).toBe("dark");
    expect(saved.refreshInterval).toBe(300);
    const blogs = saved.widgets.find(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (w: any) => w.widgetKey === "blogs",
    );
    expect(blogs).toBeDefined();
    expect(blogs.settings.title).toBe("Seeded Title");
  });
});
