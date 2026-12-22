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
import { OpenRelatedItemDialog } from "../../../main/ts/contentExplorer/OpenRelatedItemDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  itemLabel?: string;
  busy?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
} = {}) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <OpenRelatedItemDialog
      itemLabel={overrides.itemLabel ?? "Press Release"}
      busy={overrides.busy ?? false}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { ...view, onConfirm, onCancel };
}

describe("OpenRelatedItemDialog (#8828, parent #4530)", () => {
  it("names the related item in the body, focuses Confirm, and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("relationships-open-dialog")).toHaveAttribute("role", "dialog");
    expect(screen.getByTestId("relationships-open-confirm-body")).toHaveTextContent(
      /Open this related item in the editor\? \(Press Release\)/,
    );
    expect(screen.getByTestId("relationships-open-confirm")).toHaveFocus();
    await renderA11yGate(container);
  });

  it("omits the parenthetical when the label is blank (empty state)", () => {
    renderDialog({ itemLabel: "   " });
    expect(screen.getByTestId("relationships-open-confirm-body")).toHaveTextContent(
      /Open this related item in the editor\?$/,
    );
    expect(screen.getByTestId("relationships-open-confirm-body")).not.toHaveTextContent("(");
  });

  it("confirm opens the item without cancelling", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("relationships-open-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancel declines without confirming", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("relationships-open-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("Escape cancels when not busy", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("busy disables both buttons, blocks Escape, and swallows form submit", () => {
    const { onConfirm, onCancel, container } = renderDialog({ busy: true });
    expect(screen.getByTestId("relationships-open-confirm")).toBeDisabled();
    expect(screen.getByTestId("relationships-open-cancel")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    // Even a programmatic submit must not confirm while busy.
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
