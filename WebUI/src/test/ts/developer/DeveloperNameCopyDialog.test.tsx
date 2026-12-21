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
import { DeveloperNameCopyDialog } from "../../../main/ts/developer/DeveloperNameCopyDialog";

const isValidName = (name: string): boolean => /^[A-Za-z][A-Za-z0-9_]*$/.test(name);

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof DeveloperNameCopyDialog>> = {},
) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <DeveloperNameCopyDialog
      testIdPrefix="developer-df-copy"
      title="Copy display format"
      hint="Copy display format from"
      scope="Catalog scope: UI Elements"
      sourceName="By_Author"
      nameLabel="New display format name"
      nameHint="Letters and underscores only"
      confirmLabel="Copy"
      busyLabel="Copying..."
      cancelLabel="Cancel"
      busy={false}
      error={null}
      isValidName={isValidName}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onCancel, onConfirm };
}

describe("DeveloperNameCopyDialog", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders prefixed test ids, source, scope, and focuses the name field", () => {
    renderDialog();
    const dialog = screen.getByTestId("developer-df-copy-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("developer-df-copy-copy-title");
    expect(dialog.getAttribute("aria-describedby")).toBe(
      "developer-df-copy-copy-hint developer-df-copy-copy-scope",
    );
    expect(screen.getByTestId("developer-df-copy-source").textContent).toContain("By_Author");
    expect(screen.getByTestId("developer-df-copy-scope").textContent).toBe(
      "Catalog scope: UI Elements",
    );
    expect(document.activeElement).toBe(screen.getByTestId("developer-df-copy-name"));
    expect(screen.getByTestId("developer-df-copy-confirm")).toBeDisabled();
  });

  it("rejects invalid, blank, and same-as-source names (case-insensitive)", () => {
    const { onConfirm } = renderDialog();
    const input = screen.getByTestId("developer-df-copy-name");
    const confirm = screen.getByTestId("developer-df-copy-confirm");

    fireEvent.change(input, { target: { value: "   " } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "1starts_digit" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "by_author" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "  BY_AUTHOR  " } });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("submits the trimmed name when valid and different from the source", () => {
    const { onConfirm } = renderDialog();
    fireEvent.change(screen.getByTestId("developer-df-copy-name"), {
      target: { value: "  By_Author_Copy  " },
    });
    const confirm = screen.getByTestId("developer-df-copy-confirm");
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("By_Author_Copy");
  });

  it("shows an in-dialog error alert", () => {
    renderDialog({ error: "Name already exists." });
    const alert = screen.getByTestId("developer-df-copy-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Name already exists.");
  });

  it("switches labels while busy and disables all controls", () => {
    const { onCancel } = renderDialog({ busy: true });
    expect(screen.getByTestId("developer-df-copy-name")).toBeDisabled();
    expect(screen.getByTestId("developer-df-copy-cancel")).toBeDisabled();
    const confirm = screen.getByTestId("developer-df-copy-confirm");
    expect(confirm).toBeDisabled();
    expect(confirm.textContent).toBe("Copying...");
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("cancels via Cancel and Escape when idle", () => {
    const { onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("developer-df-copy-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
