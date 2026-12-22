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

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SectionTreePickerDialog } from "../../../main/ts/architecture/SectionTreePickerDialog";
import { ARCH_MSG } from "../../../main/ts/architecture/messages";
import type { NavTreeNode } from "../../../main/ts/api/architecture/types";

const tree: NavTreeNode = {
  id: "root",
  title: "Home",
  folderPath: "//Sites/Demo",
  sectionType: "section",
  requiresLogin: false,
  children: [
    {
      id: "a",
      title: "About",
      folderPath: "//Sites/Demo/About",
      sectionType: "section",
      requiresLogin: false,
      children: [],
    },
    {
      id: "b",
      title: "News",
      folderPath: "//Sites/Demo/News",
      sectionType: "section",
      requiresLogin: false,
      children: [
        {
          id: "b1",
          title: "Press",
          folderPath: "//Sites/Demo/News/Press",
          sectionType: "section",
          requiresLogin: false,
          children: [],
        },
      ],
    },
  ],
};

function renderPicker(
  overrides: Partial<React.ComponentProps<typeof SectionTreePickerDialog>> = {},
) {
  const props: React.ComponentProps<typeof SectionTreePickerDialog> = {
    open: true,
    root: tree,
    onCancel: vi.fn(),
    onConfirm: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<SectionTreePickerDialog {...props} />) };
}

describe("SectionTreePickerDialog (#3097)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => {
        const at = key.indexOf("@");
        return at >= 0 ? key.slice(at + 1) : key;
      },
    };
  });

  afterEach(() => {
    cleanup();
    delete (window as unknown as { I18N?: unknown }).I18N;
  });

  it("renders nothing while closed", () => {
    const { container } = renderPicker({ open: false });
    expect(container.firstChild).toBeNull();
    expect(screen.queryByTestId("architecture-tree-picker-dialog")).toBeNull();
  });

  it("renders the dialog title, hint, and tree nodes", () => {
    renderPicker();
    expect(screen.getByTestId("architecture-tree-picker-dialog")).toBeTruthy();
    expect(screen.getByRole("dialog").getAttribute("aria-modal")).toBe("true");
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      ARCH_MSG.TREE_PICKER_TITLE,
    );
    expect(screen.getByTestId("nav-tree-item-root")).toBeTruthy();
    expect(screen.getByTestId("nav-tree-item-a")).toBeTruthy();
    expect(screen.getByTestId("nav-tree-item-b")).toBeTruthy();
  });

  it("uses a custom title when provided", () => {
    renderPicker({ title: "Pick a parent section" });
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe(
      "Pick a parent section",
    );
  });

  it("keeps confirm disabled until a node is selected, then confirms the selected child", () => {
    const { props } = renderPicker();
    const confirm = screen.getByTestId(
      "architecture-tree-picker-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("nav-tree-item-b"));
    expect(confirm.disabled).toBe(false);

    fireEvent.click(confirm);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
    expect(props.onConfirm.mock.calls[0]?.[0]).toMatchObject({
      id: "b",
      title: "News",
    });
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("refuses the excluded node with a visible error and no confirm", () => {
    const { props } = renderPicker({ excludeId: "a" });
    fireEvent.click(screen.getByTestId("nav-tree-item-a"));
    fireEvent.click(screen.getByTestId("architecture-tree-picker-confirm"));
    expect(props.onConfirm).not.toHaveBeenCalled();
    expect(screen.getByTestId("architecture-tree-picker-error").textContent).toBe(
      ARCH_MSG.SECTION_LINK_INVALID_TARGET,
    );

    // Selecting another node clears the error.
    fireEvent.click(screen.getByTestId("nav-tree-item-b"));
    expect(screen.queryByTestId("architecture-tree-picker-error")).toBeNull();
  });

  it("cancels via the Cancel button, overlay click, and Escape; inner clicks do not cancel", () => {
    const { props } = renderPicker();
    fireEvent.click(screen.getByTestId("architecture-tree-picker-cancel"));
    expect(props.onCancel).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByTestId("architecture-tree-picker-overlay"));
    expect(props.onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("architecture-tree-picker-dialog"));
    expect(props.onCancel).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onCancel).toHaveBeenCalledTimes(3);
  });

  it("disables controls while busy and ignores Escape/overlay cancel", () => {
    const { props } = renderPicker({ busy: true });
    expect(
      (screen.getByTestId("architecture-tree-picker-cancel") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("architecture-tree-picker-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.keyDown(window, { key: "Escape" });
    fireEvent.click(screen.getByTestId("architecture-tree-picker-overlay"));
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("clears selection and errors when the dialog is reopened", () => {
    const { props, rerender } = renderPicker();
    fireEvent.click(screen.getByTestId("nav-tree-item-a"));
    expect(
      (screen.getByTestId("architecture-tree-picker-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    rerender(<SectionTreePickerDialog {...props} open={false} />);
    rerender(<SectionTreePickerDialog {...props} open />);

    expect(
      (screen.getByTestId("architecture-tree-picker-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.queryByTestId("architecture-tree-picker-error")).toBeNull();
  });
});
