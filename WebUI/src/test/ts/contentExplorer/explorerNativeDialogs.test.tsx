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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ExplorerAboutDialog } from "../../../main/ts/contentExplorer/ExplorerAboutDialog";
import { ExplorerConfirmDialog } from "../../../main/ts/contentExplorer/ExplorerConfirmDialog";
import { ExplorerPromptDialog } from "../../../main/ts/contentExplorer/ExplorerPromptDialog";
import { renderA11yGate } from "./a11y";

/**
 * Direct coverage for the in-app dialogs replacing native browser dialogs
 * in Explorer (#8764, parent #4530): confirm/cancel/Escape/Enter semantics
 * plus the zero-serious/critical axe gate for each surface.
 */
describe("Explorer native-dialog replacements (#8764)", () => {
  it("ExplorerConfirmDialog: OK confirms, Cancel and Escape cancel", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ExplorerConfirmDialog
        title="Confirm action"
        body="Proceed?"
        testIdPrefix="explorer-native-confirm"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-native-confirm-body")).toHaveTextContent("Proceed?");
    fireEvent.click(screen.getByTestId("explorer-native-confirm-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    rerender(
      <ExplorerConfirmDialog
        title="Confirm action"
        body="Proceed?"
        testIdPrefix="explorer-native-confirm"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("ExplorerConfirmDialog passes the axe gate", async () => {
    const { container } = render(
      <ExplorerConfirmDialog
        title="Confirm action"
        body="Proceed?"
        testIdPrefix="explorer-native-confirm"
        onConfirm={() => undefined}
        onCancel={() => undefined}
      />,
    );
    await renderA11yGate(container);
  });

  it("ExplorerPromptDialog: Enter submits the raw value, Cancel/Escape never submit", () => {
    const onSubmit = vi.fn();
    const onCancel = vi.fn();
    const { rerender } = render(
      <ExplorerPromptDialog
        label="Enter new name"
        defaultValue="Home"
        testIdPrefix="explorer-rename-item-prompt"
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );
    const input = screen.getByTestId("explorer-rename-item-prompt-input");
    expect(input).toHaveValue("Home");
    // Initial focus lands in the input (focus trap first focusable).
    expect(input).toHaveFocus();
    fireEvent.change(input, { target: { value: "  spaced  " } });
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-ok"));
    expect(onSubmit).toHaveBeenCalledWith("  spaced  ");
    expect(onCancel).not.toHaveBeenCalled();

    rerender(
      <ExplorerPromptDialog
        label="Enter new name"
        defaultValue="Home"
        testIdPrefix="explorer-rename-item-prompt"
        onSubmit={onSubmit}
        onCancel={onCancel}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("ExplorerPromptDialog passes the axe gate", async () => {
    const { container } = render(
      <ExplorerPromptDialog
        label="Enter new folder name"
        defaultValue="New Folder"
        testIdPrefix="explorer-create-folder-prompt"
        onSubmit={() => undefined}
        onCancel={() => undefined}
      />,
    );
    await renderA11yGate(container);
  });

  it("ExplorerAboutDialog: Close and Escape dismiss; body names the product", async () => {
    const onClose = vi.fn();
    const { container } = render(<ExplorerAboutDialog onClose={onClose} />);
    expect(screen.getByTestId("explorer-about")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-about-body")).toHaveTextContent(
      /Percussion CMS Content Explorer/,
    );
    await renderA11yGate(container);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("explorer-about-close"));
    expect(onClose).toHaveBeenCalledTimes(2);
  });
});
