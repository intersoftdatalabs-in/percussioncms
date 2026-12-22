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
import { OpenTranslationVariantDialog } from "../../../main/ts/contentExplorer/OpenTranslationVariantDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  localeLabel?: string;
  busy?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
} = {}) {
  const onConfirm = overrides.onConfirm ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <OpenTranslationVariantDialog
      localeLabel={overrides.localeLabel ?? "French (fr_FR)"}
      busy={overrides.busy ?? false}
      onConfirm={onConfirm}
      onCancel={onCancel}
    />,
  );
  return { ...view, onConfirm, onCancel };
}

describe("OpenTranslationVariantDialog (#8828, parent #4530)", () => {
  it("names the locale in the body, focuses the open button, and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("explorer-open-variant-confirm")).toHaveAttribute(
      "aria-modal",
      "true",
    );
    expect(screen.getByTestId("explorer-open-variant-confirm-body")).toHaveTextContent(
      /Open this translation variant in the editor\? \(French \(fr_FR\)\)/,
    );
    expect(screen.getByTestId("explorer-open-variant-ok")).toHaveFocus();
    await renderA11yGate(container);
  });

  it("omits the parenthetical when the locale label is blank (empty state)", () => {
    renderDialog({ localeLabel: "" });
    expect(screen.getByTestId("explorer-open-variant-confirm-body")).toHaveTextContent(
      /Open this translation variant in the editor\?$/,
    );
    expect(screen.getByTestId("explorer-open-variant-confirm-body")).not.toHaveTextContent("(");
  });

  it("confirm opens the variant without cancelling", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("explorer-open-variant-ok"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancel declines without confirming", () => {
    const { onConfirm, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("explorer-open-variant-cancel"));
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
    expect(screen.getByTestId("explorer-open-variant-ok")).toBeDisabled();
    expect(screen.getByTestId("explorer-open-variant-cancel")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.submit(container.querySelector("form") as HTMLFormElement);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});
