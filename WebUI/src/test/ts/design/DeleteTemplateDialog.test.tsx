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
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeleteTemplateDialog } from "../../../main/ts/design/DeleteTemplateDialog";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  error?: string | null;
  label?: string;
}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <DeleteTemplateDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      error={props?.error ?? null}
      label={props?.label ?? "Landing Page"}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("DeleteTemplateDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-tpl-delete-dialog")).toBeNull();
  });

  it("renders the confirm sentence with the template label substituted", () => {
    renderDialog({ label: "Landing Page" });
    expect(screen.getByTestId("design-tpl-delete-dialog")).toBeTruthy();
    expect(screen.getByText(DESIGN_MSG.TPL_DELETE_TITLE)).toBeTruthy();
    expect(screen.getByTestId("design-tpl-delete-confirm")).toHaveTextContent(
      DESIGN_MSG.TPL_DELETE_CONFIRM.split("{0}").join("Landing Page"),
    );
    expect(screen.queryByTestId("design-tpl-delete-error")).toBeNull();
  });

  it("shows the server error when one is supplied", () => {
    renderDialog({ error: DESIGN_MSG.TPL_DELETE_ERROR });
    expect(screen.getByTestId("design-tpl-delete-error")).toHaveTextContent(
      DESIGN_MSG.TPL_DELETE_ERROR,
    );
    expect(screen.getByTestId("design-tpl-delete-error")).toHaveAttribute(
      "role",
      "alert",
    );
  });

  it("calls onConfirm and onCancel from their buttons", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("design-tpl-delete-submit"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("design-tpl-delete-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("disables both buttons while busy and ignores Escape", () => {
    const { onCancel, onConfirm } = renderDialog({ busy: true });
    expect(screen.getByTestId("design-tpl-delete-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-delete-submit")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onCancel on Escape when not busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
