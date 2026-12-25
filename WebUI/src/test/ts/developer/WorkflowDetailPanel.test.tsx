/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowDetailPanel } from "../../../main/ts/developer/WorkflowDetailPanel";

vi.mock("../../../main/ts/developer/ObjectAclSection", () => ({
  ObjectAclSection: (props: {
    objectGuid?: string | null;
    objectKind?: string | null;
    testIdPrefix?: string;
  }) => (
    <div
      data-testid={`${props.testIdPrefix ?? "developer-acl"}-stub`}
      data-object-guid={props.objectGuid ?? ""}
      data-object-kind={props.objectKind ?? ""}
    />
  ),
}));

vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  getWorkflowDetail: vi.fn(),
  listWorkflows: vi.fn(),
  getWorkflowAllowedContentTypes: vi.fn(),
  setWorkflowAllowedContentTypes: vi.fn(),
  updateWorkflow: vi.fn(),
  renameWorkflow: vi.fn(),
  setDefaultWorkflow: vi.fn(),
  deleteWorkflow: vi.fn(),
  createWorkflowStep: vi.fn(),
  updateWorkflowStep: vi.fn(),
  listStepRoleAssignments: vi.fn().mockResolvedValue([]),
  setStepRoleAssignment: vi.fn(),
  addStepRole: vi.fn(),
  removeStepRole: vi.fn(),
  getWorkflowGraph: vi.fn(),
  deleteWorkflowTransition: vi.fn(),
  deleteWorkflowStep: vi.fn(),
  listWorkflowNotificationDefs: vi.fn().mockResolvedValue([]),
  createWorkflowNotificationDef: vi.fn(),
  updateWorkflowNotificationDef: vi.fn(),
  deleteWorkflowNotificationDef: vi.fn(),
  listWorkflowTransitionNotifications: vi.fn().mockResolvedValue({ notifications: [] }),
  setWorkflowTransitionNotification: vi.fn(),
  removeWorkflowTransitionNotification: vi.fn(),
  NOTIFICATION_STATE_ROLE_TYPES: [
    { value: "NO_STATE_RECIPIENTS", label: "No step-role recipients" },
  ],
  isValidWorkflowStepName: (name: string) =>
    !!name && name.trim().length > 0 && name.trim().length <= 50 && /^[\s\w-]+$/.test(name.trim()),
  WORKFLOW_STEP_CONTENT_VALID_VALUES: ["y", "n", "i", "u", "x"],
  parseWorkflowStepSortOrder: (raw: string | number | undefined | null) => {
    if (raw == null) {
      return undefined;
    }
    if (typeof raw === "number") {
      return Number.isSafeInteger(raw) && raw >= 0 && raw <= 2147483647 ? raw : null;
    }
    const trimmed = raw.trim();
    if (!trimmed) {
      return undefined;
    }
    return /^(0|[1-9]\d*)$/.test(trimmed) ? Number(trimmed) : null;
  },
  wrapWorkflowContentTypesForWire: vi.fn((body) => ({ WorkflowContentTypes: body })),
  WORKFLOW_CONTENT_TYPES_ROOT: "WorkflowContentTypes",
  WORKFLOW_DESIGN_GAPS: [
    {
      code: "WF_GRAPH_ONLY",
      message: "Full workflow graph design is not exposed in the Developer catalog",
    },
  ],
}));

const getWorkflowDetail = workflowsApi.getWorkflowDetail as ReturnType<typeof vi.fn>;
const getWorkflowAllowedContentTypes =
  workflowsApi.getWorkflowAllowedContentTypes as ReturnType<typeof vi.fn>;
const setWorkflowAllowedContentTypes =
  workflowsApi.setWorkflowAllowedContentTypes as ReturnType<typeof vi.fn>;
const updateWorkflowMock = workflowsApi.updateWorkflow as ReturnType<typeof vi.fn>;
const renameWorkflowMock = workflowsApi.renameWorkflow as ReturnType<typeof vi.fn>;
const setDefaultWorkflowMock = workflowsApi.setDefaultWorkflow as ReturnType<typeof vi.fn>;
const deleteWorkflowMock = workflowsApi.deleteWorkflow as ReturnType<typeof vi.fn>;
const createWorkflowStepMock = workflowsApi.createWorkflowStep as ReturnType<typeof vi.fn>;
const updateWorkflowStepMock = workflowsApi.updateWorkflowStep as ReturnType<typeof vi.fn>;
const getWorkflowGraphMock = workflowsApi.getWorkflowGraph as ReturnType<typeof vi.fn>;

const sampleDetail = {
  workflowName: "Simple Workflow",
  workflowDescription: "Default",
  defaultWorkflow: true,
  stagingRoleNames: "Admin;Editor",
  workflowSteps: [
    {
      stepName: "Draft",
      permissionNames: ["Read", "Write"],
      stepRoles: [
        {
          roleName: "Author",
          roleTransitions: [{ transitionPermission: "Submit" }],
        },
      ],
    },
    {
      stepName: "Approved",
      permissionNames: ["Read"],
      stepRoles: [{ roleName: "Admin" }],
    },
  ],
  designGaps: [{ code: "WF_GAP_A", message: "gap-a" }],
};

describe("WorkflowDetailPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    getWorkflowDetail.mockReset();
    getWorkflowAllowedContentTypes.mockReset();
    setWorkflowAllowedContentTypes.mockReset();
    updateWorkflowMock.mockReset();
    renameWorkflowMock.mockReset();
    setDefaultWorkflowMock.mockReset();
    deleteWorkflowMock.mockReset();
    createWorkflowStepMock.mockReset();
    updateWorkflowStepMock.mockReset();
    getWorkflowGraphMock.mockReset();
    getWorkflowGraphMock.mockResolvedValue({
      workflowName: "Simple Workflow",
      packaged: true,
      guid: { stringValue: "0-23-42" },
      nodes: [{ name: "Draft" }, { name: "Review" }],
      edges: [{ from: "Draft", to: "Review", label: "Submit" }],
    });
    createWorkflowStepMock.mockResolvedValue({ workflowName: "Simple Workflow" });
    updateWorkflowStepMock.mockResolvedValue({ workflowName: "Simple Workflow" });
    getWorkflowAllowedContentTypes.mockResolvedValue([{ name: "percPage", label: "Page" }]);
    setWorkflowAllowedContentTypes.mockImplementation(async (_id, body) => body.allowedContentTypes);
  });

  it("loads detail on success and supports back", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    const onBack = vi.fn();
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={onBack} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-title")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-title").textContent).toContain(
      "Simple Workflow",
    );
    expect(screen.getByTestId("developer-wf-steps-table")).toBeTruthy();
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-graph-kind").textContent).toContain(
        DEV_MSG.WF_GRAPH_PACKAGED,
      );
    });
    expect(screen.getByTestId("developer-wf-graph-edge-0").textContent).toContain("Submit");
    expect(screen.getByTestId("developer-wf-graph-node-0").textContent).toContain("Draft");
    expect(screen.getByTestId("developer-wf-step-name-0").textContent).toContain("Draft");
    expect(screen.getByTestId("developer-wf-step-transitions-0").textContent).toContain(
      "Submit",
    );
    const wfGaps = screen.getByTestId("developer-wf-gaps");
    expect(wfGaps.textContent).toContain("gap-a");
    expect(wfGaps.querySelector('li[data-gap-code="WF_GAP_A"]')).toBeTruthy();
    expect(getWorkflowDetail).toHaveBeenCalledWith("Simple Workflow");
    const back = screen.getByTestId("developer-wf-back");
    expect(back.getAttribute("aria-label")).toBe("Back to list");
    fireEvent.click(back);
    expect(onBack).toHaveBeenCalled();
  });

  it("loads and edits allowed content types then saves (SY-06)", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(getWorkflowAllowedContentTypes).toHaveBeenCalledWith("Simple Workflow");
    expect(screen.getByTestId("developer-wf-ct-row-0").textContent).toContain("percPage");
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-1")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-save")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(setWorkflowAllowedContentTypes).toHaveBeenCalled();
    });
    expect(setWorkflowAllowedContentTypes).toHaveBeenCalledWith("Simple Workflow", {
      allowedContentTypes: [{ name: "percPage" }, { name: "percImage" }],
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-notice").textContent).toBe(
        DEV_MSG.WF_CT_SAVE_SUCCESS,
      );
    });
    expect(screen.getByTestId("developer-wf-ct-save")).toBeDisabled();
  });

  it("removes a content type and can clear the set on save", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-wf-ct-remove-0"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-empty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(setWorkflowAllowedContentTypes).toHaveBeenCalledWith("Simple Workflow", {
        allowedContentTypes: [],
      });
    });
  });

  it("maps GET 404 to WF_NOT_FOUND without a blank success body", async () => {
    getWorkflowDetail.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    render(<WorkflowDetailPanel name="Missing" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toContain(
      DEV_MSG.WF_NOT_FOUND,
    );
    expect(screen.queryByTestId("developer-wf-detail-title")).toBeNull();
    expect(screen.queryByTestId("developer-wf-steps-table")).toBeNull();
  });

  it("maps GET 403 to WF_FORBIDDEN without a blank success body", async () => {
    getWorkflowDetail.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toContain(
      DEV_MSG.WF_FORBIDDEN,
    );
    expect(screen.queryByTestId("developer-wf-detail-title")).toBeNull();
  });

  it("shows empty steps section when detail has none", async () => {
    getWorkflowDetail.mockResolvedValue({
      ...sampleDetail,
      workflowSteps: [],
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-steps")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-steps").textContent).toContain(DEV_MSG.WF_NONE);
    expect(screen.queryByTestId("developer-wf-steps-table")).toBeNull();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    getWorkflowDetail.mockRejectedValue(new SessionRedirectError());
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toBe(
      DEV_MSG.SESSION_REDIRECT,
    );
    expect(screen.queryByTestId("developer-wf-detail-loading")).toBeNull();
    expect(screen.queryByTestId("developer-wf-detail-title")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    getWorkflowDetail.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toBe(
      `${DEV_MSG.WF_DETAIL_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    getWorkflowDetail.mockRejectedValue(new Error("network down"));
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toBe(
      `${DEV_MSG.WF_DETAIL_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-wf-detail-title")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    getWorkflowDetail.mockRejectedValue("boom");
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-detail-error").textContent).toBe(
      DEV_MSG.WF_DETAIL_ERROR,
    );
  });

  it("surfaces allowed-content-type load errors without blocking detail", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: null,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-title")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-ct-error").textContent).toContain(
      DEV_MSG.WF_CT_LOAD_ERROR,
    );
  });

  it("rejects invalid content-type names client-side before add", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "bad name" },
    });
    expect(screen.getByTestId("developer-wf-ct-add")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-ct-name-invalid").textContent).toBe(
      DEV_MSG.WF_CT_NAME_INVALID,
    );
  });

  it("dedupes by guid stringValue when adding a Percussion GUID", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([
      { name: "percPage", guid: { stringValue: "2-1-100" } },
    ]);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "2-1-100" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-error").textContent).toBe(DEV_MSG.WF_CT_DUP);
    });
    expect(screen.queryByTestId("developer-wf-ct-row-1")).toBeNull();
  });

  it("exposes status live region and stable remove aria-label", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-row-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(screen.getByLabelText(`${DEV_MSG.CT_ASSOC_REMOVE} percPage`)).toBeTruthy();
    expect(screen.getByLabelText(DEV_MSG.WF_CT_ADD_LABEL)).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-wf-ct-add-name"), {
      target: { value: "percImage" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-ct-add"));
    fireEvent.click(screen.getByTestId("developer-wf-ct-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-ct-notice").getAttribute("role")).toBe("status");
    });
    expect(screen.getByTestId("developer-wf-ct-notice").getAttribute("aria-live")).toBe(
      "polite",
    );
  });

  it("hides set-default when the workflow is already default", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-current")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-wf-set-default")).toBeNull();
  });

  it("sets the system default and notifies the catalog", async () => {
    getWorkflowDetail.mockResolvedValue({ ...sampleDetail, defaultWorkflow: false });
    setDefaultWorkflowMock.mockResolvedValue({
      workflowName: "Simple Workflow",
      defaultWorkflow: true,
    });
    const onDefaultChanged = vi.fn();
    render(
      <WorkflowDetailPanel
        name="Simple Workflow"
        onBack={() => undefined}
        onDefaultChanged={onDefaultChanged}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-set-default")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(setDefaultWorkflowMock).toHaveBeenCalledWith("Simple Workflow");
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-notice").textContent).toBe(
        DEV_MSG.WF_DETAIL_SET_DEFAULT_SAVED,
      );
    });
    expect(screen.getByTestId("developer-wf-default-flag").textContent).toContain(DEV_MSG.WF_YES);
    expect(screen.queryByTestId("developer-wf-set-default")).toBeNull();
    expect(onDefaultChanged).toHaveBeenCalledWith("Simple Workflow");
  });

  it("keeps the description save disabled until the draft differs", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(
      screen.getByTestId("developer-wf-description-input").getAttribute("value") ??
        (screen.getByTestId("developer-wf-description-input") as HTMLInputElement).value,
    ).toBe("Default");
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    expect(screen.getByTestId("developer-wf-description-save")).not.toBeDisabled();
  });

  it("saves description via PUT and resets the dirty flag on success", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    updateWorkflowMock.mockResolvedValue({
      workflowName: "Simple Workflow",
      workflowDescription: "Edited",
      defaultWorkflow: true,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));

    await waitFor(() => {
      expect(updateWorkflowMock).toHaveBeenCalledWith("Simple Workflow", {
        name: "Simple Workflow",
        description: "Edited",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-notice")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-description-notice").textContent).toBe(
      DEV_MSG.WF_DETAIL_SAVED,
    );
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();
  });

  it("surfaces update 409 errors as name mismatch", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    updateWorkflowMock.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: null,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-input")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Edited" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-description-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-description-error").textContent).toContain(
      DEV_MSG.WF_DETAIL_NAME_MISMATCH,
    );
  });

  it("opens the delete confirm dialog, cancels, and does not delete", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    const onDeleted = vi.fn();
    render(
      <WorkflowDetailPanel
        name="Simple Workflow"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-delete")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-wf-delete"));
    expect(screen.getByTestId("developer-catalog-confirm-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
    expect(deleteWorkflowMock).not.toHaveBeenCalled();
    expect(onDeleted).not.toHaveBeenCalled();
  });

  it("confirms the delete dialog and calls onDeleted on success", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    deleteWorkflowMock.mockResolvedValue(undefined);
    const onDeleted = vi.fn();
    render(
      <WorkflowDetailPanel
        name="Simple Workflow"
        onBack={() => undefined}
        onDeleted={onDeleted}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-delete")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-wf-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));

    await waitFor(() => {
      expect(deleteWorkflowMock).toHaveBeenCalledWith("Simple Workflow");
    });
    await waitFor(() => {
      expect(onDeleted).toHaveBeenCalledTimes(1);
    });
  });

  it("surfaces a 409 delete error message about items-in-use", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    deleteWorkflowMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      message: "Workflow still has associated items",
      body: null,
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-delete")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("developer-wf-delete"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-delete-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-delete-error").textContent).toContain(
      DEV_MSG.WF_DETAIL_DELETE_HAS_ITEMS,
    );
  });

  it("creates a workflow step then reloads detail", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(createWorkflowStepMock).toHaveBeenCalled();
    });
    expect(createWorkflowStepMock).toHaveBeenCalledWith("Nightly QA", {
      name: "Review",
      afterStep: "Draft",
      roleNames: ["Admin"],
      description: "",
      contentValidValue: "n",
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-notice").textContent).toContain(
        DEV_MSG.WF_STEP_SAVED,
      );
    });
  });

  it("maps packaged-workflow 403 on step create", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    createWorkflowStepMock.mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: "Packaged or default workflows cannot be modified from this surface",
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(
      DEV_MSG.WF_STEP_PACKAGED,
    );
  });

  it("updates an existing step from the edit control", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-edit-0")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Draft 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(updateWorkflowStepMock).toHaveBeenCalled();
    });
    expect(updateWorkflowStepMock).toHaveBeenCalledWith("Nightly QA", "Draft", {
      name: "Draft 2",
      roleNames: ["Admin"],
      description: "",
      contentValidValue: "n",
    });
  });

  it("sends publishing eligibility, description, and sort order on step create", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-content-valid"), {
      target: { value: "y" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-description"), {
      target: { value: "Legal sign-off before publish" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-sort-order"), {
      target: { value: "40" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(createWorkflowStepMock).toHaveBeenCalled();
    });
    expect(createWorkflowStepMock).toHaveBeenCalledWith("Nightly QA", {
      name: "Legal Review",
      afterStep: "Draft",
      roleNames: ["Admin"],
      description: "Legal sign-off before publish",
      contentValidValue: "y",
      sortOrder: 40,
    });
  });

  it("populates eligibility fields when editing a step and saves the change", async () => {
    getWorkflowDetail.mockResolvedValue({
      ...sampleDetail,
      workflowName: "Nightly QA",
      defaultWorkflow: false,
      workflowSteps: [
        {
          stepName: "Review",
          description: "Editorial review",
          contentValidValue: "i",
          sortOrder: 30,
          stepRoles: [{ roleName: "Admin" }],
        },
      ],
    });
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-edit-0")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-step-desc-0").textContent).toContain(
      "Editorial review",
    );
    expect(screen.getByTestId("developer-wf-step-cv-0").textContent).toContain("Ignore");
    expect(screen.getByTestId("developer-wf-step-sort-0").textContent).toContain("30");
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    expect(
      (screen.getByTestId("developer-wf-step-description") as HTMLInputElement).value,
    ).toBe("Editorial review");
    expect(
      (screen.getByTestId("developer-wf-step-content-valid") as HTMLSelectElement).value,
    ).toBe("i");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe(
      "30",
    );
    fireEvent.change(screen.getByTestId("developer-wf-step-content-valid"), {
      target: { value: "y" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(updateWorkflowStepMock).toHaveBeenCalled();
    });
    expect(updateWorkflowStepMock).toHaveBeenCalledWith("Nightly QA", "Review", {
      name: "Review",
      roleNames: ["Admin"],
      description: "Editorial review",
      contentValidValue: "y",
      sortOrder: 30,
    });
  });

  it("rejects an invalid sort order without calling the step endpoint", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-editor")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-sort-order"), {
      target: { value: "-1" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(
        DEV_MSG.WF_STEP_SORT_INVALID,
      );
    });
    expect(createWorkflowStepMock).not.toHaveBeenCalled();
  });

  const customDetail = {
    workflowName: "Nightly QA",
    workflowDescription: "Keep me",
    defaultWorkflow: false,
    stagingRoleNames: "Editor",
    workflowSteps: [{ stepName: "Draft", stepRoles: [{ roleName: "Admin" }] }],
  };

  it("hides rename for packaged and system-default workflows", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-unavailable")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-wf-rename-save")).toBeNull();
  });

  it("renames a custom workflow only after confirm", async () => {
    getWorkflowDetail.mockResolvedValue(customDetail);
    renameWorkflowMock.mockResolvedValue({
      workflowName: "Nightly QA 2",
      workflowDescription: "Keep me",
      defaultWorkflow: false,
    });
    const onRenamed = vi.fn();
    render(
      <WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} onRenamed={onRenamed} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(screen.getByTestId("developer-wf-rename-save")).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-cancel"));
    expect(renameWorkflowMock).not.toHaveBeenCalled();
    expect(screen.getByTestId("developer-wf-detail-title").textContent).toContain("Nightly QA");
    expect((screen.getByTestId("developer-wf-rename-name") as HTMLInputElement).value).toBe(
      "Nightly QA",
    );

    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(renameWorkflowMock).toHaveBeenCalledWith("Nightly QA", { name: "Nightly QA 2" });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-title").textContent).toContain(
        "Nightly QA 2",
      );
    });
    expect(screen.getByTestId("developer-wf-rename-notice").textContent).toContain(
      DEV_MSG.WF_RENAMED,
    );
    expect(onRenamed).toHaveBeenCalledWith("Nightly QA", "Nightly QA 2");
    expect(updateWorkflowMock).not.toHaveBeenCalled();
  });

  it("does not claim success on duplicate or forbidden rename", async () => {
    getWorkflowDetail.mockResolvedValue(customDetail);
    renameWorkflowMock.mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      message: "already exists",
      body: "already exists",
    });
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Simple Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-rename-error").textContent).toContain(
      DEV_MSG.WF_DUPLICATE,
    );
    expect(screen.queryByTestId("developer-wf-rename-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-detail-title").textContent).toContain("Nightly QA");
  });
  it("preserves unsaved description draft when a step save reloads workflow detail", async () => {
    getWorkflowDetail
      .mockResolvedValueOnce(customDetail)
      .mockResolvedValueOnce({
        ...customDetail,
        workflowDescription: "Reloaded server description",
        workflowSteps: [
          ...customDetail.workflowSteps,
          { stepName: "Review", stepRoles: [{ roleName: "Admin" }] },
        ],
      });
    render(<WorkflowDetailPanel name="Nightly QA" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-description-input")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Unsaved draft" },
    });
    expect(screen.getByTestId("developer-wf-description-save")).not.toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));

    await waitFor(() => {
      expect(createWorkflowStepMock).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(getWorkflowDetail).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-notice").textContent).toContain(
        DEV_MSG.WF_STEP_SAVED,
      );
    });

    expect((screen.getByTestId("developer-wf-description-input") as HTMLInputElement).value).toBe(
      "Unsaved draft",
    );
    expect(screen.getByTestId("developer-wf-description-save")).not.toBeDisabled();
  });

  it("gates fields behind Edit, opens lock toast, and discards edits on Cancel (#8045)", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(screen.getByTestId("developer-wf-description-input")).not.toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-wf-lock-icon"));
    expect(screen.getByTestId("developer-wf-lock-toast")).toBeTruthy();

    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Temporary Desc" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-cancel"));
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue(
      sampleDetail.workflowDescription ?? "",
    );
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL,
    );
  });

  it("handles 409 lock conflict on toolbar Save and allows Retry (#8045)", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);
    updateWorkflowMock
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: { locker: "bob" } })
      .mockResolvedValueOnce({ workflowName: "Simple Workflow", workflowDescription: "Saved Desc" });

    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "Saved Desc" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-save"));

    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-retry")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-lock-edit")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-wf-lock-retry"));
    expect(screen.getByTestId("developer-wf-description-input")).not.toBeDisabled();
    fireEvent.click(screen.getByTestId("developer-wf-lock-save"));
    await waitFor(() => {
      expect(updateWorkflowMock).toHaveBeenCalledTimes(2);
    });
    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-detail-notice").textContent).toBe(
      DEV_MSG.LOCK_SAVED_LOCAL,
    );
  });

  it("disables description input and save button while aggregate toolbar save is in flight", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);
    let resolveSave!: (value: { workflowName: string; workflowDescription: string }) => void;
    updateWorkflowMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "In-flight desc" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-save"));

    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();

    resolveSave({ workflowName: "Simple Workflow", workflowDescription: "In-flight desc" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).not.toBeDisabled();
    });
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("In-flight desc");
  });

  it("resets stepRolesDraft and stepAfter on Cancel so stale step drafts do not leak (#8056)", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);

    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.click(screen.getByTestId("developer-wf-tab-steps"));

    const afterSelect = screen.getByTestId("developer-wf-step-after") as HTMLSelectElement;
    const rolesInput = screen.getByTestId("developer-wf-step-roles") as HTMLInputElement;
    expect(afterSelect.value).toBe("Draft");
    expect(rolesInput.value).toBe("Admin");

    fireEvent.change(afterSelect, { target: { value: "Approved" } });
    fireEvent.change(rolesInput, { target: { value: "Editor, Reviewer" } });
    expect(afterSelect.value).toBe("Approved");
    expect(rolesInput.value).toBe("Editor, Reviewer");

    fireEvent.click(screen.getByTestId("developer-wf-lock-cancel"));
    expect(afterSelect.value).toBe("Draft");
    expect(rolesInput.value).toBe("Admin");
  });

  it("disables description input and save button while aggregate toolbar save is in flight", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);
    let resolveSave!: (value: { workflowName: string; workflowDescription: string }) => void;
    updateWorkflowMock.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );

    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-description-input"), {
      target: { value: "In-flight desc" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-save"));

    expect(screen.getByTestId("developer-wf-description-input")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-description-save")).toBeDisabled();

    resolveSave({ workflowName: "Simple Workflow", workflowDescription: "In-flight desc" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).not.toBeDisabled();
    });
    expect(screen.getByTestId("developer-wf-description-input")).toHaveValue("In-flight desc");
  });

  it("mounts ObjectAclSection with workflow kind and graph guid", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowGraphMock.mockResolvedValue({
      workflowName: "Simple Workflow",
      packaged: true,
      guid: { stringValue: "0-23-42" },
      nodes: [],
      edges: [],
    });
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-acl-stub")).toBeTruthy();
    });
    const acl = screen.getByTestId("developer-wf-acl-stub");
    expect(acl.getAttribute("data-object-kind")).toBe("workflow");
    expect(acl.getAttribute("data-object-guid")).toBe("0-23-42");
  });

  it("pins client-only localEditMode: /services/workflows has no lock endpoint (#9072)", async () => {
    getWorkflowDetail.mockResolvedValue(sampleDetail);
    getWorkflowAllowedContentTypes.mockResolvedValue([]);
    render(<WorkflowDetailPanel name="Simple Workflow" onBack={() => undefined} />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-lock-edit")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_UNLOCKED_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    expect(screen.getByTestId("developer-wf-lock-icon").getAttribute("aria-label")).toBe(
      DEV_MSG.LOCK_ICON_LOCAL_LABEL,
    );
    fireEvent.click(screen.getByTestId("developer-wf-lock-icon"));
    expect(screen.getByTestId("developer-wf-lock-toast").textContent).toContain(
      DEV_MSG.LOCK_TOAST_LOCAL_TITLE,
    );
  });
});
