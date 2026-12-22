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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { EditorApproveRejectDialog } from "../../../main/ts/editor/EditorApproveRejectDialog";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

// EDITOR_MSG values are raw TMX keys; message() renders the English
// segment after "@" (see EditorHost.publishNowDialog test mock).
function label(key: string): string {
  return key.slice(key.lastIndexOf("@") + 1);
}

function renderDialog(props?: {
  action?: "approve" | "reject";
  trigger?: string;
  comment?: string;
  commentRequired?: boolean;
  busy?: boolean;
  serverError?: string | null;
  onCommentChange?: (value: string) => void;
  onCancel?: () => void;
  onConfirm?: () => void;
}) {
  const onCommentChange = props?.onCommentChange ?? vi.fn();
  const onCancel = props?.onCancel ?? vi.fn();
  const onConfirm = props?.onConfirm ?? vi.fn();
  const comment = props?.comment ?? "";
  const utils = render(
    <EditorApproveRejectDialog
      action={props?.action ?? "approve"}
      trigger={props?.trigger ?? "Approve"}
      comment={comment}
      onCommentChange={onCommentChange}
      commentRequired={props?.commentRequired ?? false}
      busy={props?.busy ?? false}
      serverError={props?.serverError ?? null}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { ...utils, onCommentChange, onCancel, onConfirm };
}

describe("EditorApproveRejectDialog (#8826)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key.slice(key.lastIndexOf("@") + 1),
    };
  });

  it("renders the approve title, trigger-substituted body, and dialog attrs", () => {
    renderDialog({ action: "approve", trigger: "Quick Approve" });
    const dialog = screen.getByTestId("editor-approve-reject-dialog");
    expect(dialog).toBeTruthy();
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute("data-action", "approve");
    expect(dialog).toHaveAttribute("data-trigger", "Quick Approve");
    expect(screen.getByText(label(EDITOR_MSG.APPROVE_REJECT_TITLE_APPROVE))).toBeTruthy();
    expect(
      screen.getByText(
        label(EDITOR_MSG.APPROVE_REJECT_BODY).split("{0}").join("Quick Approve"),
      ),
    ).toBeTruthy();
    expect(screen.getByTestId("editor-approve-reject-confirm")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_REJECT_APPROVE),
    );
    expect(screen.getByTestId("editor-approve-reject-cancel")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_REJECT_CANCEL),
    );
    expect(screen.queryByTestId("editor-approve-reject-required")).toBeNull();
    expect(screen.queryByTestId("editor-approve-reject-error")).toBeNull();
    expect(screen.getByTestId("editor-approve-reject-confirm")).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("renders the reject title and confirm label for a reject action", () => {
    renderDialog({ action: "reject", trigger: "Reject" });
    expect(screen.getByText(label(EDITOR_MSG.APPROVE_REJECT_TITLE_REJECT))).toBeTruthy();
    expect(screen.getByTestId("editor-approve-reject-dialog")).toHaveAttribute(
      "data-action",
      "reject",
    );
    expect(screen.getByTestId("editor-approve-reject-confirm")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_REJECT_REJECT),
    );
  });

  it("is a controlled comment box: typing forwards the raw value", () => {
    const { onCommentChange } = renderDialog({ comment: "ready" });
    const box = screen.getByTestId(
      "editor-approve-reject-comment",
    ) as HTMLTextAreaElement;
    expect(box.value).toBe("ready");
    fireEvent.change(box, { target: { value: "ready now" } });
    expect(onCommentChange).toHaveBeenCalledWith("ready now");
  });

  it("blocks confirm for a blank or whitespace comment when a comment is required", () => {
    renderDialog({ comment: "   ", commentRequired: true });
    expect(screen.getByTestId("editor-approve-reject-required")).toHaveTextContent(
      label(EDITOR_MSG.WORKFLOW_COMMENT_REQUIRED),
    );
    expect(screen.getByTestId("editor-approve-reject-confirm")).toBeDisabled();
  });

  it("enables confirm for a non-blank comment and for blank when not required", () => {
    const first = renderDialog({ comment: "looks good", commentRequired: true });
    expect(screen.getByTestId("editor-approve-reject-confirm")).not.toBeDisabled();
    first.unmount();
    renderDialog({ comment: "", commentRequired: false });
    expect(screen.getByTestId("editor-approve-reject-confirm")).not.toBeDisabled();
    expect(screen.queryByTestId("editor-approve-reject-required")).toBeNull();
  });

  it("re-enables confirm after the parent supplies the typed comment (rerender)", () => {
    const onCommentChange = vi.fn();
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    const { rerender } = render(
      <EditorApproveRejectDialog
        action="approve"
        trigger="Approve"
        comment=""
        onCommentChange={onCommentChange}
        commentRequired
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByTestId("editor-approve-reject-confirm")).toBeDisabled();
    rerender(
      <EditorApproveRejectDialog
        action="approve"
        trigger="Approve"
        comment="ship it"
        onCommentChange={onCommentChange}
        commentRequired
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    expect(screen.getByTestId("editor-approve-reject-confirm")).not.toBeDisabled();
  });

  it("calls onConfirm and onCancel from their buttons", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-approve-reject-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("shows the server error as an alert linked from the confirm button", () => {
    renderDialog({ serverError: "transition refused" });
    const error = screen.getByTestId("editor-approve-reject-error");
    expect(error).toHaveTextContent("transition refused");
    expect(error).toHaveAttribute("role", "alert");
    expect(error.id).toBe("editor-approve-reject-error");
    expect(screen.getByTestId("editor-approve-reject-confirm")).toHaveAttribute(
      "aria-describedby",
      "editor-approve-reject-error",
    );
  });

  it("disables comment, cancel and confirm while busy with the busy labels", () => {
    const { onCancel, onConfirm } = renderDialog({ busy: true, action: "reject" });
    expect(screen.getByTestId("editor-approve-reject-comment")).toBeDisabled();
    expect(screen.getByTestId("editor-approve-reject-cancel")).toBeDisabled();
    expect(screen.getByTestId("editor-approve-reject-confirm")).toBeDisabled();
    expect(screen.getByTestId("editor-approve-reject-confirm")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_REJECT_REJECTING),
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows the approving busy label for an approve action", () => {
    renderDialog({ busy: true, action: "approve" });
    expect(screen.getByTestId("editor-approve-reject-confirm")).toHaveTextContent(
      label(EDITOR_MSG.APPROVE_REJECT_APPROVING),
    );
  });

  it("calls onCancel on Escape when not busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("moves initial focus to the comment box", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-approve-reject-comment"),
      );
    });
  });
});
