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
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowNotificationsSection } from "../../../main/ts/developer/WorkflowNotificationsSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  NOTIFICATION_STATE_ROLE_TYPES: [
    { value: "NO_STATE_RECIPIENTS", label: "No step-role recipients" },
    { value: "TO_STATE_RECIPIENTS", label: "To-state role recipients" },
  ],
  listWorkflowNotificationDefs: vi.fn(),
  createWorkflowNotificationDef: vi.fn(),
  updateWorkflowNotificationDef: vi.fn(),
  deleteWorkflowNotificationDef: vi.fn(),
  getWorkflowGraph: vi.fn(),
  listWorkflowTransitionNotifications: vi.fn(),
  setWorkflowTransitionNotification: vi.fn(),
  removeWorkflowTransitionNotification: vi.fn(),
}));

const listDefs = workflowsApi.listWorkflowNotificationDefs as ReturnType<typeof vi.fn>;
const createDef = workflowsApi.createWorkflowNotificationDef as ReturnType<typeof vi.fn>;
const updateDef = workflowsApi.updateWorkflowNotificationDef as ReturnType<typeof vi.fn>;
const deleteDef = workflowsApi.deleteWorkflowNotificationDef as ReturnType<typeof vi.fn>;
const getGraph = workflowsApi.getWorkflowGraph as ReturnType<typeof vi.fn>;
const listAttachments = workflowsApi.listWorkflowTransitionNotifications as ReturnType<
  typeof vi.fn
>;
const setAttachment = workflowsApi.setWorkflowTransitionNotification as ReturnType<typeof vi.fn>;
const removeAttachment = workflowsApi.removeWorkflowTransitionNotification as ReturnType<
  typeof vi.fn
>;

const defs = [
  { notificationId: 5, description: "Notify editors", subject: "Submitted", body: "Hello" },
  { notificationId: 6, description: "Notify admins", subject: "Escalated", body: "Hey" },
];

const graph = {
  workflowName: "Nightly QA",
  packaged: false,
  nodes: [{ name: "Draft" }, { name: "Review" }],
  edges: [
    { from: "Draft", to: "Review", label: "Submit", approvalsRequired: 1 },
    {
      from: "Draft",
      to: "Review",
      label: "Send back",
      approvalsRequired: 1,
      defaultTransition: false,
    },
    { from: "Draft", to: "Review", label: "Expire", interval: 60 },
  ],
};

const otherDefs = [
  { notificationId: 9, description: "Other def", subject: "Other subject", body: "Other body" },
];

const otherGraph = {
  workflowName: "Other workflow",
  packaged: false,
  nodes: [{ name: "Draft" }],
  edges: [],
};

/** Resolves a promise from the test body so a mutation can be held in flight across a switch. */
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("WorkflowNotificationsSection", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listDefs.mockReset();
    createDef.mockReset();
    updateDef.mockReset();
    deleteDef.mockReset();
    getGraph.mockReset();
    listAttachments.mockReset();
    setAttachment.mockReset();
    removeAttachment.mockReset();
    listDefs.mockResolvedValue(defs);
    getGraph.mockResolvedValue(graph);
    listAttachments.mockResolvedValue({ notifications: [] });
  });

  it("lists definitions and only offers regular transitions", async () => {
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-notif-row-0").textContent).toContain(
        "Notify editors",
      );
    });
    expect(screen.getByTestId("developer-wf-notif-row-1").textContent).toContain(
      "Notify admins",
    );
    const select = screen.getByTestId(
      "developer-wf-notif-transition-select",
    ) as HTMLSelectElement;
    const labels = Array.from(select.options).map((option) => option.textContent);
    expect(labels.some((text) => text?.includes("Submit"))).toBe(true);
    expect(labels.some((text) => text?.includes("Send back"))).toBe(true);
    expect(labels.some((text) => text?.includes("Expire"))).toBe(false);
  });

  it("creates a definition and reloads the list", async () => {
    const reloaded = [...defs, { notificationId: 7, description: "New", subject: "New subject" }];
    listDefs.mockResolvedValueOnce(defs).mockResolvedValueOnce(reloaded);
    createDef.mockResolvedValue({ notificationId: 7 });
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-add"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-add"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-description"), {
      target: { value: " New " },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-subject"), {
      target: { value: " New subject " },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-body"), {
      target: { value: "Body text" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-notif-save"));

    await waitFor(() => {
      expect(createDef).toHaveBeenCalledWith("Nightly QA", {
        subject: "New subject",
        description: "New",
        body: "Body text",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-notif-row-2").textContent).toContain("New");
    });
    expect(screen.getByTestId("developer-wf-notif-notice").textContent).toContain(
      DEV_MSG.WF_NOTIF_CREATED,
    );
  });

  it("does not call the server when the subject is blank", async () => {
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-add"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-add"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-save"));
    expect(createDef).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-wf-notif-error").textContent).toContain(
      DEV_MSG.WF_NOTIF_SUBJECT_REQUIRED,
    );
  });

  it("edits an existing definition", async () => {
    updateDef.mockResolvedValue({ notificationId: 5 });
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-edit-0"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-edit-0"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-wf-notif-subject") as HTMLInputElement).value,
      ).toBe("Submitted");
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-subject"), {
      target: { value: "Updated subject" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-notif-save"));
    await waitFor(() => {
      expect(updateDef).toHaveBeenCalledWith("Nightly QA", 5, {
        subject: "Updated subject",
        description: "Notify editors",
        body: "Hello",
      });
    });
  });

  it("clears the previous transition's rows when the next read fails", async () => {
    listAttachments.mockResolvedValueOnce({
      notifications: [
        {
          notificationId: 5,
          description: "Notify editors",
          stateRoleRecipientType: "NO_STATE_RECIPIENTS",
        },
      ],
    });
    listAttachments.mockRejectedValueOnce(new Error("boom"));
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-transition-select"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-transition-select"), {
      target: { value: "Draft\u0000Submit\u0000Review" },
    });
    await waitFor(() => screen.getByTestId("developer-wf-notif-attached-0"));

    fireEvent.change(screen.getByTestId("developer-wf-notif-transition-select"), {
      target: { value: "Draft\u0000Send back\u0000Review" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-notif-attach-error")).toBeTruthy();
    });
    expect(screen.queryAllByTestId(/developer-wf-notif-attached-/)).toHaveLength(0);
  });

  it("deletes a definition after the confirm dialog", async () => {
    deleteDef.mockResolvedValue(undefined);
    listDefs.mockResolvedValueOnce(defs).mockResolvedValueOnce([defs[1]]);
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-delete-0"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-delete-0"));
    await waitFor(() => {
      expect(screen.getByText(DEV_MSG.WF_NOTIF_DELETE_CONFIRM)).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(deleteDef).toHaveBeenCalledWith("Nightly QA", 5);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-notif-row-1")).toBeNull();
    });
  });

  it("closes the confirm dialog when delete fails and keeps the row", async () => {
    deleteDef.mockRejectedValue(new Error("nope"));
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-delete-0"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-delete-0"));
    await waitFor(() => screen.getByTestId("developer-catalog-confirm-submit"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    await waitFor(() => {
      expect(screen.queryByTestId("developer-catalog-confirm-submit")).toBeNull();
    });
    expect(screen.getByTestId("developer-wf-notif-error").textContent).toContain(
      DEV_MSG.WF_NOTIF_DELETE_ERROR,
    );
    expect(screen.getByTestId("developer-wf-notif-row-0")).toBeTruthy();
  });

  it("loads and attaches a notification on the selected transition", async () => {
    listAttachments.mockResolvedValue({ notifications: [] });
    setAttachment.mockResolvedValue({
      notifications: [
        {
          notificationId: 5,
          description: "Notify editors",
          stateRoleRecipientType: "TO_STATE_RECIPIENTS",
          recipients: ["a@example.com"],
          ccRecipients: ["cc@example.com"],
        },
      ],
    });
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-transition-select"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-transition-select"), {
      target: { value: "Draft\u0000Submit\u0000Review" },
    });
    await waitFor(() => {
      expect(listAttachments).toHaveBeenCalledWith("Nightly QA", "Draft", "Submit", "Review");
    });
    await waitFor(() => screen.getByTestId("developer-wf-notif-attach-def"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-def"), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-type"), {
      target: { value: "TO_STATE_RECIPIENTS" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-to"), {
      target: { value: "a@example.com, , " },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-cc"), {
      target: { value: "cc@example.com" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-notif-attach"));

    await waitFor(() => {
      expect(setAttachment).toHaveBeenCalledWith(
        "Nightly QA",
        "Draft",
        "Submit",
        {
          notificationId: 5,
          stateRoleRecipientType: "TO_STATE_RECIPIENTS",
          recipients: ["a@example.com"],
          ccRecipients: ["cc@example.com"],
        },
        "Review",
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-notif-attached-0").textContent).toContain(
        "Notify editors",
      );
    });
  });

  it("detaches an attached notification", async () => {
    listAttachments.mockResolvedValue({
      notifications: [
        {
          notificationId: 5,
          description: "Notify editors",
          stateRoleRecipientType: "NO_STATE_RECIPIENTS",
        },
      ],
    });
    removeAttachment.mockResolvedValue({ notifications: [] });
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-transition-select"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-transition-select"), {
      target: { value: "Draft\u0000Submit\u0000Review" },
    });
    await waitFor(() => screen.getByTestId("developer-wf-notif-detach-0"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-detach-0"));
    await waitFor(() => {
      expect(removeAttachment).toHaveBeenCalledWith("Nightly QA", 5, "Draft", "Submit", "Review");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-notif-transition-empty")).toBeTruthy();
    });
  });

  it("clears the attach draft when the selected transition changes", async () => {
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-transition-select"));
    const transitionSelect = screen.getByTestId(
      "developer-wf-notif-transition-select",
    ) as HTMLSelectElement;
    fireEvent.change(transitionSelect, { target: { value: "Draft\u0000Submit\u0000Review" } });
    await waitFor(() => screen.getByTestId("developer-wf-notif-attach-def"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-def"), {
      target: { value: "5" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-type"), {
      target: { value: "TO_STATE_RECIPIENTS" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-to"), {
      target: { value: "a@example.com" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-cc"), {
      target: { value: "cc@example.com" },
    });

    fireEvent.change(transitionSelect, { target: { value: "Draft\u0000Send back\u0000Review" } });

    await waitFor(() => {
      expect(
        (screen.getByTestId("developer-wf-notif-attach-def") as HTMLSelectElement).value,
      ).toBe("");
    });
    expect(
      (screen.getByTestId("developer-wf-notif-attach-type") as HTMLSelectElement).value,
    ).toBe("NO_STATE_RECIPIENTS");
    expect(
      (screen.getByTestId("developer-wf-notif-attach-to") as HTMLInputElement).value,
    ).toBe("");
    expect(
      (screen.getByTestId("developer-wf-notif-attach-cc") as HTMLInputElement).value,
    ).toBe("");
    // Clearing drafts is display-only: no write happens without an explicit Attach.
    expect(setAttachment).not.toHaveBeenCalled();
  });

  it("drops a definition save that settles after the workflow switches", async () => {
    const pending = deferred<{ notificationId: number }>();
    updateDef.mockReturnValue(pending.promise);
    getGraph.mockImplementation((requested: string) =>
      Promise.resolve(requested === "Nightly QA" ? graph : otherGraph),
    );
    listDefs.mockImplementation((requested: string) =>
      Promise.resolve(requested === "Nightly QA" ? defs : otherDefs),
    );
    const { rerender } = render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-edit-0"));
    fireEvent.click(screen.getByTestId("developer-wf-notif-edit-0"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-subject"), {
      target: { value: "Updated subject" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-notif-save"));
    await waitFor(() =>
      expect(updateDef).toHaveBeenCalledWith(
        "Nightly QA",
        5,
        expect.objectContaining({ subject: "Updated subject" }),
      ),
    );

    rerender(<WorkflowNotificationsSection name="Other workflow" />);
    await waitFor(() => expect(getGraph).toHaveBeenCalledWith("Other workflow"));

    pending.resolve({ notificationId: 5 });
    // The add button is disabled while busy, so it only becomes enabled once the stale handler's
    // finally has run — proving the late response was processed before these assertions.
    await waitFor(() => expect(screen.getByTestId("developer-wf-notif-add")).toBeEnabled());

    expect(screen.queryByTestId("developer-wf-notif-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-notif-row-0").textContent).toContain("Other def");
  });

  it("drops an attach result that settles after the workflow switches", async () => {
    const pending = deferred<{ notifications: Array<Record<string, unknown>> }>();
    setAttachment.mockReturnValue(pending.promise);
    getGraph.mockImplementation((requested: string) =>
      Promise.resolve(requested === "Nightly QA" ? graph : otherGraph),
    );
    listDefs.mockImplementation((requested: string) =>
      Promise.resolve(requested === "Nightly QA" ? defs : otherDefs),
    );
    const { rerender } = render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-transition-select"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-transition-select"), {
      target: { value: "Draft\u0000Submit\u0000Review" },
    });
    await waitFor(() => screen.getByTestId("developer-wf-notif-attach-def"));
    fireEvent.change(screen.getByTestId("developer-wf-notif-attach-def"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-notif-attach"));
    await waitFor(() =>
      expect(setAttachment).toHaveBeenCalledWith(
        "Nightly QA",
        "Draft",
        "Submit",
        expect.objectContaining({ notificationId: 5 }),
        "Review",
      ),
    );

    rerender(<WorkflowNotificationsSection name="Other workflow" />);
    await waitFor(() => expect(getGraph).toHaveBeenCalledWith("Other workflow"));

    pending.resolve({
      notifications: [
        {
          notificationId: 5,
          description: "Notify editors",
          stateRoleRecipientType: "NO_STATE_RECIPIENTS",
        },
      ],
    });
    await waitFor(() => expect(screen.getByTestId("developer-wf-notif-add")).toBeEnabled());

    expect(screen.queryByTestId("developer-wf-notif-notice")).toBeNull();
    expect(screen.queryAllByTestId(/developer-wf-notif-attached-/)).toHaveLength(0);
  });

  it("keeps packaged workflows read-only", async () => {
    getGraph.mockResolvedValue({ ...graph, packaged: true });
    render(<WorkflowNotificationsSection name="Nightly QA" />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-row-0"));
    expect(screen.queryByTestId("developer-wf-notif-add")).toBeNull();
    expect(screen.queryByTestId("developer-wf-notif-delete-0")).toBeNull();
    expect(screen.queryByTestId("developer-wf-notif-attach")).toBeNull();
  });

  it("honors an explicit readOnly prop", async () => {
    render(<WorkflowNotificationsSection name="Nightly QA" readOnly />);
    await waitFor(() => screen.getByTestId("developer-wf-notif-row-0"));
    expect(screen.queryByTestId("developer-wf-notif-add")).toBeNull();
  });
});
