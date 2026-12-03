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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  fields: [{ name: "sys_title", value: "Home" }],
};

function titleType() {
  return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
}

function renderAssigneeHost(
  extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
) {
  return render(
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue(undefined)}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => titleType()}
              loadTransitions={vi.fn().mockResolvedValue({
                stateName: "Draft",
                transitionTriggers: ["Submit"],
                assigneeRequiredTriggers: ["Submit"],
              })}
              {...extra}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function openAssigneeDialog(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
  });
  fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
    target: { value: "ready" },
  });
  fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
    target: { value: "cara" },
  });
  fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
  fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
  await waitFor(() => {
    expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
  });
}

function renderApproveRejectHost(
  extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
) {
  return render(
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue(undefined)}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => titleType()}
              loadTransitions={vi.fn().mockResolvedValue({
                stateName: "Draft",
                transitionTriggers: ["Submit", "Approve", "Reject"],
              })}
              {...extra}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function openReject(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-reject-quick")).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId("editor-reject-quick"));
  await waitFor(() => {
    expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
  });
}

describe("EditorHost workflow assignee dialog keyboard/a11y (#7588)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("moves keyboard focus to Cancel when the dialog opens", async () => {
    renderAssigneeHost({ runTransition: vi.fn().mockResolvedValue({}) });
    await openAssigneeDialog();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-workflow-assignee-cancel"),
      );
    });
  });

  it("Escape cancels without transitioning and returns focus to the trigger", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderAssigneeHost({ runTransition });
    await openAssigneeDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(
        screen.queryByTestId("editor-workflow-assignee-dialog"),
      ).toBeNull();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-workflow-trigger-Submit"),
    );
  });

  it("Tab on the last control wraps focus to the first control", async () => {
    renderAssigneeHost({ runTransition: vi.fn().mockResolvedValue({}) });
    await openAssigneeDialog();
    const cancel = screen.getByTestId("editor-workflow-assignee-cancel");
    const confirm = screen.getByTestId("editor-workflow-assignee-confirm");
    await waitFor(() => {
      expect(document.activeElement).toBe(cancel);
    });
    confirm.focus();
    expect(document.activeElement).toBe(confirm);
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(document.activeElement).toBe(cancel);
  });

  it("Shift+Tab on the first control wraps focus to the last control", async () => {
    renderAssigneeHost({ runTransition: vi.fn().mockResolvedValue({}) });
    await openAssigneeDialog();
    const cancel = screen.getByTestId("editor-workflow-assignee-cancel");
    const confirm = screen.getByTestId("editor-workflow-assignee-confirm");
    await waitFor(() => {
      expect(document.activeElement).toBe(cancel);
    });
    fireEvent.keyDown(cancel, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("a server failure is announced and described on the confirm button", async () => {
    const runTransition = vi
      .fn()
      .mockRejectedValue({ status: 403, message: "forbidden" });
    renderAssigneeHost({ runTransition });
    await openAssigneeDialog();
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-error")).toBeTruthy();
    });
    const error = screen.getByTestId("editor-workflow-assignee-error");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.getAttribute("id")).toBe("editor-workflow-assignee-error");
    expect(
      screen.getByTestId("editor-workflow-assignee-confirm").getAttribute(
        "aria-describedby",
      ),
    ).toBe("editor-workflow-assignee-error");
    // The dialog stays open so keyboard users can read the failure.
    expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
  });

  it("confirm carries no error description when there is no failure", async () => {
    renderAssigneeHost({ runTransition: vi.fn().mockResolvedValue({}) });
    await openAssigneeDialog();
    expect(
      screen.queryByTestId("editor-workflow-assignee-error"),
    ).toBeNull();
    expect(
      screen.getByTestId("editor-workflow-assignee-confirm").getAttribute(
        "aria-describedby",
      ),
    ).toBeNull();
  });
});

describe("EditorHost approve/reject dialog keyboard/a11y (#7588)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("moves keyboard focus to the comment box when the dialog opens", async () => {
    renderApproveRejectHost({ runTransition: vi.fn(async () => undefined) });
    await openReject();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-approve-reject-comment"),
      );
    });
  });

  it("Escape cancels without running and returns focus to the quick button", async () => {
    const runTransition = vi.fn(async () => undefined);
    renderApproveRejectHost({ runTransition });
    await openReject();
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-approve-reject-dialog")).toBeNull();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-reject-quick"),
    );
  });

  it("Tab on the last control wraps focus to the first control", async () => {
    renderApproveRejectHost({ runTransition: vi.fn(async () => undefined) });
    await openReject();
    const comment = screen.getByTestId("editor-approve-reject-comment");
    const confirm = screen.getByTestId("editor-approve-reject-confirm");
    await waitFor(() => {
      expect(document.activeElement).toBe(comment);
    });
    // Reject requires a comment: fill it so Confirm enables and can take focus.
    fireEvent.change(comment, { target: { value: "Nope" } });
    await waitFor(() => {
      expect(confirm.hasAttribute("disabled")).toBe(false);
    });
    confirm.focus();
    expect(document.activeElement).toBe(confirm);
    fireEvent.keyDown(confirm, { key: "Tab" });
    expect(document.activeElement).toBe(comment);
  });

  it("Shift+Tab on the first control wraps focus to the last control", async () => {
    renderApproveRejectHost({ runTransition: vi.fn(async () => undefined) });
    await openReject();
    const comment = screen.getByTestId("editor-approve-reject-comment");
    const confirm = screen.getByTestId("editor-approve-reject-confirm");
    await waitFor(() => {
      expect(document.activeElement).toBe(comment);
    });
    fireEvent.change(comment, { target: { value: "Nope" } });
    await waitFor(() => {
      expect(confirm.hasAttribute("disabled")).toBe(false);
    });
    fireEvent.keyDown(comment, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(confirm);
  });

  it("a server failure is announced and described on the confirm button", async () => {
    const runTransition = vi
      .fn()
      .mockRejectedValue({ status: 409, message: "state rejects it" });
    renderApproveRejectHost({ runTransition });
    await openReject();
    fireEvent.change(screen.getByTestId("editor-approve-reject-comment"), {
      target: { value: "Nope" },
    });
    fireEvent.click(screen.getByTestId("editor-approve-reject-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-approve-reject-error")).toBeTruthy();
    });
    const error = screen.getByTestId("editor-approve-reject-error");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.getAttribute("id")).toBe("editor-approve-reject-error");
    expect(
      screen.getByTestId("editor-approve-reject-confirm").getAttribute(
        "aria-describedby",
      ),
    ).toBe("editor-approve-reject-error");
    // The dialog stays open so keyboard users can read the failure.
    expect(screen.getByTestId("editor-approve-reject-dialog")).toBeTruthy();
  });

  it("confirm carries no error description when there is no failure", async () => {
    renderApproveRejectHost({ runTransition: vi.fn(async () => undefined) });
    await openReject();
    expect(screen.queryByTestId("editor-approve-reject-error")).toBeNull();
    expect(
      screen.getByTestId("editor-approve-reject-confirm").getAttribute(
        "aria-describedby",
      ),
    ).toBeNull();
  });
});
