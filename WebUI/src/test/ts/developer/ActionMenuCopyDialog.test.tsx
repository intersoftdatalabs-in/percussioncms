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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActionMenuCopyDialog } from "../../../main/ts/developer/ActionMenuCopyDialog";
import { DEV_MSG } from "../../../main/ts/developer/messages";

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof ActionMenuCopyDialog>> = {},
) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <ActionMenuCopyDialog
      sourceName="Rss"
      busy={false}
      error={null}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onCancel, onConfirm };
}

describe("ActionMenuCopyDialog", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders a modal dialog with source hint and focuses the new-name input", () => {
    renderDialog();
    const dialog = screen.getByTestId("developer-am-copy-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("developer-am-copy-title");
    expect(dialog.getAttribute("aria-describedby")).toBe("developer-am-copy-hint");
    expect(document.getElementById("developer-am-copy-title")?.textContent).toBe(
      DEV_MSG.AM_COPY_TITLE,
    );
    expect(screen.getByTestId("developer-am-copy-source").textContent).toContain("Rss");
    expect(document.activeElement).toBe(screen.getByTestId("developer-am-copy-name"));
    expect(screen.getByTestId("developer-am-copy-confirm")).toBeDisabled();
  });

  it("gates confirm on a valid name and trims the submitted target", () => {
    const { onConfirm } = renderDialog();
    const input = screen.getByTestId("developer-am-copy-name");
    const confirm = screen.getByTestId("developer-am-copy-confirm");

    fireEvent.change(input, { target: { value: "bad name" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "bad*name" } });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  NightlyMenu  " } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("NightlyMenu");
  });

  it("shows an in-dialog error alert", () => {
    renderDialog({ error: "Could not copy action menu." });
    const alert = screen.getByTestId("developer-am-copy-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Could not copy action menu.");
  });

  it("disables controls and blocks Escape while busy", () => {
    renderDialog({ busy: true });
    expect(screen.getByTestId("developer-am-copy-name")).toBeDisabled();
    expect(screen.getByTestId("developer-am-copy-cancel")).toBeDisabled();
    expect(screen.getByTestId("developer-am-copy-confirm")).toBeDisabled();
    expect(screen.getByTestId("developer-am-copy-confirm").textContent).toBe(
      DEV_MSG.AM_COPYING,
    );
  });

  it("cancels via the Cancel button and Escape, but not while busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("developer-am-copy-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("ignores cancel button and Escape when busy", () => {
    const { onCancel } = renderDialog({ busy: true });
    fireEvent.click(screen.getByTestId("developer-am-copy-cancel"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
