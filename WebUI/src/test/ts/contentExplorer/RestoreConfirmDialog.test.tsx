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
import { RestoreConfirmDialog } from "../../../main/ts/contentExplorer/RestoreConfirmDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  itemName?: string;
  onConfirm?: (targetFolderPath?: string) => void;
  onCancel?: () => void;
  targetFolderPath?: string;
  originalParentMissing?: boolean;
} = {}) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <RestoreConfirmDialog
      itemName={overrides.itemName}
      onConfirm={onConfirm}
      onCancel={onCancel}
      targetFolderPath={overrides.targetFolderPath}
      originalParentMissing={overrides.originalParentMissing}
    />,
  );
  return { ...view, onConfirm, onCancel };
}

describe("RestoreConfirmDialog (#8828, parent #4530)", () => {
  it("bulk confirm asks about the checked items, focuses Cancel (not Restore), and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("explorer-restore-confirm")).toHaveTextContent(
      /Restore the checked pages, assets, and folders/,
    );
    // #7003 contract: initial focus on Cancel so Enter cannot confirm.
    expect(screen.getByTestId("explorer-restore-cancel")).toHaveFocus();
    await renderA11yGate(container);
  });

  it("single-item confirm names the recycled row", async () => {
    const { container } = renderDialog({ itemName: "Old Home" });
    expect(screen.getByTestId("explorer-restore-confirm")).toHaveTextContent(
      /Restore this recycled item to its original folder\? Old Home/,
    );
    await renderA11yGate(container);
  });

  it("confirm restores without cancelling", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancel declines without confirming", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("explorer-restore-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Escape cancels without confirming", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("destination picker defaults to the original parent and confirms it unchanged (#9919)", () => {
    const { onConfirm, onCancel } = renderDialog({
      itemName: "Old Home",
      targetFolderPath: "/Sites/home",
    });
    const dest = screen.getByTestId("explorer-restore-dest") as HTMLInputElement;
    expect(dest.value).toBe("/Sites/home");
    expect(screen.queryByTestId("explorer-restore-original-missing")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(onConfirm).toHaveBeenCalledWith("/Sites/home");
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("destination picker passes an edited alternate folder on confirm (#9919)", () => {
    const { onConfirm } = renderDialog({
      itemName: "Old Home",
      targetFolderPath: "/Sites/home",
    });
    fireEvent.change(screen.getByTestId("explorer-restore-dest"), {
      target: { value: " /Assets/archive " },
    });
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(onConfirm).toHaveBeenCalledWith("/Assets/archive");
  });

  it("blank destination stays in the dialog without confirming (#9919)", () => {
    const { onConfirm } = renderDialog({
      itemName: "Old Home",
      targetFolderPath: "/Sites/home",
    });
    fireEvent.change(screen.getByTestId("explorer-restore-dest"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(screen.getByTestId("explorer-restore-dest-error")).toBeTruthy();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("missing original parent is highlighted; blank confirms original-parent attempt, typed alternate passes through (#9919)", () => {
    const { onConfirm } = renderDialog({
      itemName: "Old Home",
      targetFolderPath: "",
      originalParentMissing: true,
    });
    expect(screen.getByTestId("explorer-restore-original-missing")).toHaveTextContent(
      /Original folder is no longer available/,
    );
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(onConfirm).toHaveBeenCalledWith(undefined);
    fireEvent.change(screen.getByTestId("explorer-restore-dest"), {
      target: { value: "/Assets/archive" },
    });
    fireEvent.click(screen.getByTestId("explorer-restore-ok"));
    expect(onConfirm).toHaveBeenCalledWith("/Assets/archive");
  });

  it("no destination picker in bulk confirm (#9919)", () => {
    renderDialog();
    expect(screen.queryByTestId("explorer-restore-dest")).toBeNull();
  });

  it("Tab trap wraps focus at both edges of the dialog", () => {
    renderDialog();
    const dialog = screen.getByTestId("explorer-restore-confirm");
    const cancel = screen.getByTestId("explorer-restore-cancel");
    const ok = screen.getByTestId("explorer-restore-ok");
    expect(cancel).toHaveFocus();
    // Shift+Tab from the first control wraps to the last.
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(ok);
    // Tab from the last control wraps back to the first.
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
  });
});
