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

import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import {
  DeveloperSlushBucket,
  type DeveloperSlushBucketItem,
} from "../../../main/ts/developer/DeveloperSlushBucket";

const sampleItems: DeveloperSlushBucketItem[] = [
  {
    key: "alpha",
    label: "Alpha Slot",
    subtitle: "rffSlotAlpha",
    selected: false,
    checkboxTestId: "chk-alpha",
  },
  {
    key: "beta",
    label: "Beta Slot",
    subtitle: "rffSlotBeta",
    selected: true,
    checkboxTestId: "chk-beta",
  },
  {
    key: "gamma",
    label: "Gamma Slot",
    subtitle: "rffSlotGamma",
    selected: false,
    checkboxTestId: "chk-gamma",
  },
];

describe("DeveloperSlushBucket", () => {
  it("splits items into Available and Selected panes with counts", () => {
    render(
      <DeveloperSlushBucket
        testId="slush-root"
        testIdPrefix="slush"
        items={sampleItems}
        onToggle={vi.fn()}
      />,
    );

    expect(screen.getByTestId("slush-available-count").textContent).toBe("2");
    expect(screen.getByTestId("slush-selected-count").textContent).toBe("1");

    const availPane = screen.getByTestId("slush-available");
    const selPane = screen.getByTestId("slush-selected");

    expect(within(availPane).getByText("Alpha Slot")).toBeTruthy();
    expect(within(availPane).getByText("Gamma Slot")).toBeTruthy();
    expect(within(availPane).queryByText("Beta Slot")).toBeNull();
    expect(within(selPane).getByText("Beta Slot")).toBeTruthy();
  });

  it("invokes onToggle when clicking checkboxes or add/remove buttons", () => {
    const onToggle = vi.fn();
    render(
      <DeveloperSlushBucket
        testIdPrefix="slush"
        items={sampleItems}
        onToggle={onToggle}
      />,
    );

    fireEvent.click(screen.getByTestId("chk-alpha"));
    expect(onToggle).toHaveBeenCalledWith("alpha", true);

    fireEvent.click(screen.getByTestId("slush-add-gamma"));
    expect(onToggle).toHaveBeenCalledWith("gamma", true);

    fireEvent.click(screen.getByTestId("slush-remove-beta"));
    expect(onToggle).toHaveBeenCalledWith("beta", false);
  });

  it("filters Available and Selected panes by label or subtitle and scopes bulk actions", () => {
    const onToggleMany = vi.fn();
    render(
      <DeveloperSlushBucket
        testIdPrefix="slush"
        items={sampleItems}
        onToggle={vi.fn()}
        onToggleMany={onToggleMany}
      />,
    );

    fireEvent.change(screen.getByTestId("slush-available-filter"), {
      target: { value: "rffSlotGamma" },
    });
    const availPane = screen.getByTestId("slush-available");
    expect(within(availPane).queryByText("Alpha Slot")).toBeNull();
    expect(within(availPane).getByText("Gamma Slot")).toBeTruthy();

    fireEvent.click(screen.getByTestId("slush-add-all"));
    expect(onToggleMany).toHaveBeenCalledWith(["gamma"], true);

    fireEvent.change(screen.getByTestId("slush-selected-filter"), {
      target: { value: "none" },
    });
    expect(screen.getByTestId("slush-selected-empty")).toBeTruthy();
    expect(screen.getByTestId("slush-remove-all")).toBeDisabled();
  });

  it("renders custom selected action and honors disabled state", () => {
    render(
      <DeveloperSlushBucket
        testIdPrefix="slush"
        items={sampleItems}
        onToggle={vi.fn()}
        disabled={true}
        renderSelectedAction={(item) => (
          <button type="button" data-testid={`custom-${item.key}`}>
            Custom
          </button>
        )}
      />,
    );

    expect(screen.getByTestId("chk-alpha")).toBeDisabled();
    expect(screen.getByTestId("slush-add-all")).toBeDisabled();
    expect(screen.getByTestId("custom-beta")).toBeTruthy();
  });
});
