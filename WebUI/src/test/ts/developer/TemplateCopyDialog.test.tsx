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
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { TemplateCopyDialog } from "../../../main/ts/developer/TemplateCopyDialog";

function renderDialog(
  overrides: Partial<React.ComponentProps<typeof TemplateCopyDialog>> = {},
) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <TemplateCopyDialog
      sourceName="percPage"
      busy={false}
      error={null}
      onCancel={onCancel}
      onConfirm={onConfirm}
      {...overrides}
    />,
  );
  return { onCancel, onConfirm };
}

describe("TemplateCopyDialog", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders a modal with source, scope, and focused name input", () => {
    renderDialog();
    const dialog = screen.getByTestId("developer-tpl-copy-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(dialog.getAttribute("aria-labelledby")).toBe("developer-tpl-copy-title");
    expect(dialog.getAttribute("aria-describedby")).toBe(
      "developer-tpl-copy-hint developer-tpl-copy-scope",
    );
    expect(screen.getByTestId("developer-tpl-copy-source").textContent).toContain(
      "percPage",
    );
    expect(screen.getByTestId("developer-tpl-copy-scope").textContent).toBe(
      DEV_MSG.TPL_COPY_SCOPE,
    );
    expect(document.activeElement).toBe(screen.getByTestId("developer-tpl-copy-name"));
    expect(screen.getByTestId("developer-tpl-copy-confirm")).toBeDisabled();
  });

  it("gates confirm on a valid template name distinct from the source", () => {
    const { onConfirm } = renderDialog();
    const input = screen.getByTestId("developer-tpl-copy-name");
    const confirm = screen.getByTestId("developer-tpl-copy-confirm");

    fireEvent.change(input, { target: { value: "bad name" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "1StartsDigit" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "bad/slash" } });
    expect(confirm).toBeDisabled();
    fireEvent.change(input, { target: { value: "PERCPAGE" } });
    expect(confirm).toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  percPage-copy  " } });
    expect(confirm).not.toBeDisabled();
    fireEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledWith("percPage-copy");
  });

  it("shows an in-dialog error alert", () => {
    renderDialog({ error: "Template already exists." });
    const alert = screen.getByTestId("developer-tpl-copy-error");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(alert.textContent).toBe("Template already exists.");
  });

  it("cancels via Cancel and Escape when idle", () => {
    const { onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("developer-tpl-copy-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("locks controls and shows the busy label while copying", () => {
    const { onCancel } = renderDialog({ busy: true });
    expect(screen.getByTestId("developer-tpl-copy-name")).toBeDisabled();
    expect(screen.getByTestId("developer-tpl-copy-cancel")).toBeDisabled();
    const confirm = screen.getByTestId("developer-tpl-copy-confirm");
    expect(confirm).toBeDisabled();
    expect(confirm.textContent).toBe(DEV_MSG.TPL_COPYING);
    fireEvent.click(screen.getByTestId("developer-tpl-copy-cancel"));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });
});
