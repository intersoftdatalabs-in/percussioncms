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
import { EditorWorkflowAssigneeDialog } from "../../../main/ts/editor/EditorWorkflowAssigneeDialog";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";

// EDITOR_MSG values are raw TMX keys; message() renders the English
// segment after "@" (see EditorHost.publishNowDialog test mock).
function label(key: string): string {
  return key.slice(key.lastIndexOf("@") + 1);
}

function renderDialog(props?: {
  trigger?: string;
  assignees?: readonly string[];
  busy?: boolean;
  serverError?: string | null;
}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <EditorWorkflowAssigneeDialog
      trigger={props?.trigger ?? "Send to Review"}
      assignees={props?.assignees ?? ["amy"]}
      busy={props?.busy ?? false}
      serverError={props?.serverError ?? null}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("EditorWorkflowAssigneeDialog (#8826)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key.slice(key.lastIndexOf("@") + 1),
    };
  });

  it("renders title, trigger-named body, and the chosen assignees joined", () => {
    renderDialog({ trigger: "Send to Review", assignees: ["amy", "bo"] });
    const dialog = screen.getByTestId("editor-workflow-assignee-dialog");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByText(label(EDITOR_MSG.WORKFLOW_ASSIGNEE_TITLE))).toBeTruthy();
    expect(
      screen.getByText(`${label(EDITOR_MSG.WORKFLOW_ASSIGNEE_BODY)} Send to Review`),
    ).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-assignee-chosen")).toHaveTextContent(
      "amy, bo",
    );
    expect(screen.getByTestId("editor-workflow-assignee-confirm")).toHaveTextContent(
      label(EDITOR_MSG.WORKFLOW_ASSIGNEE_CONFIRM),
    );
    expect(screen.getByTestId("editor-workflow-assignee-cancel")).toHaveTextContent(
      label(EDITOR_MSG.WORKFLOW_ASSIGNEE_CANCEL),
    );
    expect(screen.queryByTestId("editor-workflow-assignee-error")).toBeNull();
    expect(screen.getByTestId("editor-workflow-assignee-confirm")).not.toHaveAttribute(
      "aria-describedby",
    );
  });

  it("shows an empty chosen line when no assignees were picked", () => {
    renderDialog({ assignees: [] });
    expect(screen.getByTestId("editor-workflow-assignee-chosen").textContent).toBe("");
  });

  it("delegates confirm to onConfirm even with an empty list (host gates the transition)", () => {
    // The dialog itself does not run the transition: EditorHost's
    // handleAssigneeConfirm rejects an empty list via
    // confirmEditorAssignees before anything fires. The dialog contract
    // is to forward the confirm intent; busy is its only local guard.
    const { onConfirm } = renderDialog({ assignees: [] });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("calls onCancel from cancel", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("shows the server error as an alert linked from the confirm button", () => {
    renderDialog({ serverError: "choose an assignee first" });
    const error = screen.getByTestId("editor-workflow-assignee-error");
    expect(error).toHaveTextContent("choose an assignee first");
    expect(error).toHaveAttribute("role", "alert");
    expect(error.id).toBe("editor-workflow-assignee-error");
    expect(screen.getByTestId("editor-workflow-assignee-confirm")).toHaveAttribute(
      "aria-describedby",
      "editor-workflow-assignee-error",
    );
  });

  it("disables both buttons with the busy label while busy and ignores Escape", () => {
    const { onCancel, onConfirm } = renderDialog({ busy: true });
    expect(screen.getByTestId("editor-workflow-assignee-cancel")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-assignee-confirm")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-assignee-confirm")).toHaveTextContent(
      label(EDITOR_MSG.WORKFLOW_ASSIGNEE_BUSY),
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("calls onCancel on Escape when not busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("moves initial focus to Cancel", async () => {
    renderDialog();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-workflow-assignee-cancel"),
      );
    });
  });
});
