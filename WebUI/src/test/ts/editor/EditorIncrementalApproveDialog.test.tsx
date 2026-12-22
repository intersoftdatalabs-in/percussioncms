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
import { EditorIncrementalApproveDialog } from "../../../main/ts/editor/EditorIncrementalApproveDialog";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

// EDITOR_MSG values are raw TMX keys; message() renders the English
// segment after "@" (see EditorHost.publishNowDialog test mock).
function label(key: string): string {
  return key.slice(key.lastIndexOf("@") + 1);
}

function renderDialog(props?: { busy?: boolean; serverError?: string | null }) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <EditorIncrementalApproveDialog
      busy={props?.busy ?? false}
      serverError={props?.serverError ?? null}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("EditorIncrementalApproveDialog (#8826)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key.slice(key.lastIndexOf("@") + 1),
    };
  });

  it("renders title, body, and confirm/cancel labels with no error", () => {
    renderDialog();
    const dialog = screen.getByTestId("editor-incremental-approve-dialog");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText(label(EDITOR_MSG.APPROVE_INCREMENTAL_TITLE))).toBeTruthy();
    expect(screen.getByText(label(EDITOR_MSG.APPROVE_INCREMENTAL_BODY))).toBeTruthy();
    expect(
      screen.getByTestId("editor-incremental-approve-confirm"),
    ).toHaveTextContent(label(EDITOR_MSG.APPROVE_INCREMENTAL_CONFIRM));
    expect(screen.getByTestId("editor-incremental-approve-cancel")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_INCREMENTAL_CANCEL),
    );
    expect(screen.queryByTestId("editor-incremental-approve-error")).toBeNull();
  });

  it("calls onConfirm from confirm and onCancel from cancel", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("editor-incremental-approve-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("editor-incremental-approve-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows the server error in the alert region", () => {
    renderDialog({ serverError: "cannot queue" });
    const error = screen.getByTestId("editor-incremental-approve-error");
    expect(error).toHaveTextContent("cannot queue");
    expect(error).toHaveAttribute("role", "alert");
  });

  it("disables both buttons with the busy label while busy and ignores Escape", () => {
    const { onCancel, onConfirm } = renderDialog({ busy: true });
    expect(screen.getByTestId("editor-incremental-approve-cancel")).toBeDisabled();
    expect(screen.getByTestId("editor-incremental-approve-confirm")).toBeDisabled();
    expect(
      screen.getByTestId("editor-incremental-approve-confirm"),
    ).toHaveTextContent(label(EDITOR_MSG.APPROVE_INCREMENTAL_BUSY));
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
