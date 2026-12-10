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
import { GadgetSettingsModal } from "@/dashboard/GadgetSettingsModal";

describe("GadgetSettingsModal", () => {
  const mockOnSave = vi.fn();
  const mockOnClose = vi.fn();

  beforeEach(() => {
    mockOnSave.mockClear();
    mockOnClose.mockClear();
  });

  it("should not render when isOpen is false", () => {
    const { container } = render(
      <GadgetSettingsModal
        isOpen={false}
        gadgetId="traffic"
        gadgetName="Traffic"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    expect(container.firstChild).toBeNull();
  });

  it("should render title field for gadgets without a schema entry", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="blogs"
        gadgetName="Blogs"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();
    expect(screen.getByTestId("gadget-settings-field-title")).toBeDefined();
  });

  it("should offer Title for the Welcome tile (consumed by WelcomeWidget, issue #8020)", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="welcome"
        gadgetName="Welcome"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    expect(screen.getByTestId("gadget-settings-modal")).toBeDefined();
    expect(screen.getByTestId("gadget-settings-field-title")).toBeDefined();
  });

  it("should render site field for forms-tracker with the saved value", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="forms-tracker"
        gadgetName="Form Tracker"
        initialSettings={{ title: "Forms", site: "EI" }}
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    expect(screen.getByTestId("gadget-settings-field-site")).toBeDefined();
    expect(
      (screen.getByTestId("gadget-settings-field-site") as HTMLInputElement).value,
    ).toBe("EI");
  });

  it("should save typed settings and emit reset for blank fields", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="comments"
        gadgetName="Comments"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "My Comments" },
    });
    fireEvent.change(screen.getByTestId("gadget-settings-field-maxComments"), {
      target: { value: "25" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));
    expect(mockOnSave).toHaveBeenCalledWith({ title: "My Comments", maxComments: 25 });
  });

  it("should emit explicit reset (undefined) for cleared fields (issue #8011)", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="forms-tracker"
        gadgetName="Form Tracker"
        initialSettings={{ title: "Old Title", site: "EI" }}
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    // Clearing the title resets it; the untouched site value survives.
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));
    expect(mockOnSave).toHaveBeenCalledWith({ title: undefined, site: "EI" });
  });

  it("should skip non-finite number input instead of persisting NaN", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="comments"
        gadgetName="Comments"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    fireEvent.change(screen.getByTestId("gadget-settings-field-title"), {
      target: { value: "My Comments" },
    });
    // Partial/intermediate number keystrokes ("-", "e", ".") parse to NaN
    // via Number(); "Infinity" parses but is not finite. None may persist.
    for (const bad of ["-", "e", ".", "NaN", "Infinity"]) {
      fireEvent.change(screen.getByTestId("gadget-settings-field-maxComments"), {
        target: { value: bad },
      });
      fireEvent.click(screen.getByTestId("gadget-settings-save"));
      expect(mockOnSave).toHaveBeenLastCalledWith({ title: "My Comments" });
      expect(mockOnSave.mock.calls.at(-1)[0]).not.toHaveProperty("maxComments");
    }
  });

  it("should reset a cleared number field instead of preserving the old value (issue #8011)", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="comments"
        gadgetName="Comments"
        initialSettings={{ title: "My Comments", maxComments: 25 }}
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    fireEvent.change(screen.getByTestId("gadget-settings-field-maxComments"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("gadget-settings-save"));
    expect(mockOnSave).toHaveBeenCalledWith({ title: "My Comments", maxComments: undefined });
  });

  it("should close without saving", () => {
    render(
      <GadgetSettingsModal
        isOpen={true}
        gadgetId="traffic"
        gadgetName="Traffic"
        onSave={mockOnSave}
        onClose={mockOnClose}
      />,
    );
    fireEvent.click(screen.getByTestId("gadget-settings-close"));
    expect(mockOnClose).toHaveBeenCalled();
    expect(mockOnSave).not.toHaveBeenCalled();
  });
});
