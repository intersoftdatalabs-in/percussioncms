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
import { render, screen, fireEvent } from "@testing-library/react";
import { DashboardLayout, type DashboardWidget } from "@/dashboard/DashboardLayout";

const Probe: React.FC = () => <div data-testid="probe-widget">probe</div>;

function widgets(): DashboardWidget[] {
  return [
    {
      id: "traffic",
      name: "Traffic",
      component: Probe,
      props: {},
      position: { column: "left", order: 0 },
    },
    {
      id: "blogs",
      name: "Blogs",
      component: Probe,
      props: {},
      position: { column: "right", order: 0 },
    },
  ];
}

describe("DashboardLayout gadget menu (issue #8001)", () => {
  const mockOnRemove = vi.fn();
  const mockOnSettings = vi.fn();

  beforeEach(() => {
    mockOnRemove.mockClear();
    mockOnSettings.mockClear();
  });

  it("should render a menu button per gadget tile", () => {
    render(
      <DashboardLayout
        widgets={widgets()}
        onRemoveGadget={mockOnRemove}
        onSettingsGadget={mockOnSettings}
      />,
    );
    expect(screen.getByTestId("gadget-menu-traffic")).toBeDefined();
    expect(screen.getByTestId("gadget-menu-blogs")).toBeDefined();
    // Menu popup is closed until the button is pressed
    expect(screen.queryByTestId("gadget-menu-popup-traffic")).toBeNull();
  });

  it("should open the menu with Edit Settings and Remove entries", () => {
    render(
      <DashboardLayout
        widgets={widgets()}
        onRemoveGadget={mockOnRemove}
        onSettingsGadget={mockOnSettings}
      />,
    );
    fireEvent.click(screen.getByTestId("gadget-menu-traffic"));
    expect(screen.getByTestId("gadget-menu-popup-traffic")).toBeDefined();
    expect(screen.getByTestId("gadget-settings-traffic")).toBeDefined();
    expect(screen.getByTestId("gadget-remove-traffic")).toBeDefined();
  });

  it("should call onSettingsGadget when Edit Settings is chosen", () => {
    render(
      <DashboardLayout
        widgets={widgets()}
        onRemoveGadget={mockOnRemove}
        onSettingsGadget={mockOnSettings}
      />,
    );
    fireEvent.click(screen.getByTestId("gadget-menu-blogs"));
    fireEvent.click(screen.getByTestId("gadget-settings-blogs"));
    expect(mockOnSettings).toHaveBeenCalledWith("blogs");
    expect(mockOnRemove).not.toHaveBeenCalled();
  });

  it("should call onRemoveGadget when Delete is chosen", () => {
    render(
      <DashboardLayout
        widgets={widgets()}
        onRemoveGadget={mockOnRemove}
        onSettingsGadget={mockOnSettings}
      />,
    );
    fireEvent.click(screen.getByTestId("gadget-menu-traffic"));
    fireEvent.click(screen.getByTestId("gadget-remove-traffic"));
    expect(mockOnRemove).toHaveBeenCalledWith("traffic");
    expect(mockOnSettings).not.toHaveBeenCalled();
  });
});
