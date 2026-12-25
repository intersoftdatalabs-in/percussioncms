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

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorWorkflowPanel } from "../../../main/ts/editor/EditorWorkflowPanel";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";
import { message } from "../../../main/ts/i18n/message";

function renderPanel(
  overrides: Partial<React.ComponentProps<typeof EditorWorkflowPanel>> = {},
) {
  const props: React.ComponentProps<typeof EditorWorkflowPanel> = {
    triggers: ["Submit", "Reject"],
    comment: "",
    onCommentChange: vi.fn(),
    onTransition: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<EditorWorkflowPanel {...props} />) };
}

describe("EditorWorkflowPanel (#4539)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the workflow region, state name, triggers, and comment field", () => {
    renderPanel({ stateName: "Draft", comment: "ready" });
    const section = screen.getByTestId("editor-workflow");
    expect(section).toHaveAttribute(
      "aria-label",
      message(EDITOR_MSG.WORKFLOW_LABEL),
    );
    expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
      "Draft",
    );
    expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-comment")).toHaveValue("ready");
  });

  it("omits the state badge and shows the empty hint when there are no triggers", () => {
    renderPanel({ triggers: [] });
    expect(screen.queryByTestId("editor-workflow-state")).toBeNull();
    expect(screen.getByTestId("editor-workflow-empty").textContent).toBe(
      message(EDITOR_MSG.WORKFLOW_EMPTY),
    );
    expect(screen.queryByTestId("editor-workflow-actions")).toBeNull();
  });

  it("shows the transition-list load error with retry instead of the empty hint", () => {
    const onRetryLoad = vi.fn();
    renderPanel({
      triggers: [],
      loadErrorKey: EDITOR_MSG.WORKFLOW_LOAD_FAILED,
      loadErrorDetail: "HTTP 500",
      onRetryLoad,
    });
    expect(screen.queryByTestId("editor-workflow-empty")).toBeNull();
    const alert = screen.getByTestId("editor-workflow-load-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert.textContent).toContain(
      message(EDITOR_MSG.WORKFLOW_LOAD_FAILED),
    );
    expect(alert.textContent).toContain("HTTP 500");
    fireEvent.click(screen.getByTestId("editor-retry-workflow-load"));
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });

  it("marks comment-required and assignee-required triggers and invokes onTransition", () => {
    const onTransition = vi.fn();
    renderPanel({
      triggers: ["Submit", "Reject", "Approve"],
      onTransition,
      commentRequiredTriggers: ["Reject", "Approve"],
      assigneeRequiredTriggers: ["Reject"],
    });
    const reject = screen.getByTestId("editor-workflow-trigger-Reject");
    expect(reject).toHaveAttribute("data-comment-required", "true");
    expect(reject).toHaveAttribute("data-assignees-required", "true");
    expect(reject).toHaveAttribute(
      "aria-describedby",
      "editor-workflow-comment-label",
    );
    expect(
      screen.getByTestId("editor-workflow-trigger-Reject-requires-comment")
        .textContent,
    ).toContain(message(EDITOR_MSG.WORKFLOW_TRIGGER_REQUIRES_COMMENT));
    // Server-configured comment-required trigger is honored too.
    const approve = screen.getByTestId("editor-workflow-trigger-Approve");
    expect(approve).toHaveAttribute("data-comment-required", "true");
    expect(approve).toHaveAttribute("data-assignees-required", "false");

    const submit = screen.getByTestId("editor-workflow-trigger-Submit");
    expect(submit).toHaveAttribute("data-comment-required", "false");
    expect(submit).toHaveAttribute("data-assignees-required", "false");
    expect(submit).not.toHaveAttribute("aria-describedby");

    fireEvent.click(submit);
    expect(onTransition).toHaveBeenCalledWith("Submit");
  });

  it("disables the trigger buttons while busy", () => {
    renderPanel({ busy: true });
    expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeDisabled();
  });

  it("announces a transition run through the persistent status region", () => {
    const { rerender, props } = renderPanel();
    expect(screen.getByTestId("editor-workflow-running").textContent).toBe("");
    rerender(<EditorWorkflowPanel {...props} transitionRunning />);
    expect(screen.getByTestId("editor-workflow-running").textContent).toBe(
      message(EDITOR_MSG.WORKFLOW_ASSIGNEE_BUSY),
    );
  });

  it("marks an invalid comment and links the error description", () => {
    renderPanel({
      commentInvalid: true,
      errorKey: EDITOR_MSG.WORKFLOW_COMMENT_REQUIRED,
      errorDetail: "required",
    });
    const comment = screen.getByTestId("editor-workflow-comment");
    expect(comment).toHaveAttribute("aria-invalid", "true");
    expect(comment).toHaveAttribute(
      "aria-describedby",
      "editor-workflow-comment-error",
    );
    const error = screen.getByTestId("editor-workflow-error");
    expect(error).toHaveAttribute("id", "editor-workflow-comment-error");
    expect(error.textContent).toContain(
      message(EDITOR_MSG.WORKFLOW_COMMENT_REQUIRED),
    );
    expect(error.textContent).toContain("required");
  });

  it("reports comment edits and leaves the comment unmarked for non-comment errors", () => {
    const onCommentChange = vi.fn();
    renderPanel({
      onCommentChange,
      errorKey: EDITOR_MSG.WORKFLOW_FAILED,
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "approved" },
    });
    expect(onCommentChange).toHaveBeenCalledWith("approved");
    expect(screen.getByTestId("editor-workflow-comment")).not.toHaveAttribute(
      "aria-invalid",
    );
    expect(screen.getByTestId("editor-workflow-error")).not.toHaveAttribute("id");
  });

  it("adds, removes, and edits ad-hoc assignees", () => {
    const onAssigneeDraftChange = vi.fn();
    const onAddAssignee = vi.fn();
    const onRemoveAssignee = vi.fn();
    renderPanel({
      assignees: ["alice"],
      assigneeDraft: "bob",
      onAssigneeDraftChange,
      onAddAssignee,
      onRemoveAssignee,
    });
    expect(screen.getByTestId("editor-workflow-assignee-alice")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-remove-alice"));
    expect(onRemoveAssignee).toHaveBeenCalledWith("alice");

    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "carol" },
    });
    expect(onAssigneeDraftChange).toHaveBeenCalledWith("carol");

    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    expect(onAddAssignee).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(screen.getByTestId("editor-workflow-assignee-input"), {
      key: "Enter",
    });
    expect(onAddAssignee).toHaveBeenCalledTimes(2);
  });

  it("renders workflow choices, reports changes, and shows the changed badge", () => {
    const onWorkflowIdChange = vi.fn();
    const onChangeWorkflow = vi.fn();
    const { rerender, props } = renderPanel({
      workflowChoices: [
        { id: "1", name: "Default" },
        { id: "2", name: "Review" },
      ],
      selectedWorkflowId: "1",
      onWorkflowIdChange,
      onChangeWorkflow,
    });
    const picker = screen.getByTestId("editor-workflow-picker");
    expect(picker).toHaveValue("1");
    expect(
      Array.from((picker as HTMLSelectElement).options).map((o) => o.value),
    ).toEqual(["", "1", "2"]);

    fireEvent.change(picker, { target: { value: "2" } });
    expect(onWorkflowIdChange).toHaveBeenCalledWith("2");

    fireEvent.click(screen.getByTestId("editor-workflow-save"));
    expect(onChangeWorkflow).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-workflow-changed")).toBeNull();

    rerender(<EditorWorkflowPanel {...props} workflowChanged />);
    expect(screen.getByTestId("editor-workflow-changed").textContent).toBe(
      message(EDITOR_MSG.WORKFLOW_CHANGED),
    );
  });

  it("hides the workflow change controls when no choices are available", () => {
    renderPanel();
    expect(screen.queryByTestId("editor-workflow-change")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-picker")).toBeNull();
  });

  it("hides the ad-hoc assignee editor when showAssignees is false (#8968)", () => {
    renderPanel({ showAssignees: false });
    expect(screen.queryByTestId("editor-workflow-assignees")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-assignee-input")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-assignee-add")).toBeNull();
  });
});
