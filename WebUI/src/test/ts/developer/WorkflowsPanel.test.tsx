/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DeveloperShellProvider } from "../../../main/ts/developer/DeveloperShellContext";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowsPanel } from "../../../main/ts/developer/WorkflowsPanel";

vi.mock("../../../main/ts/api/developer/workflowsApi", () => ({
  listWorkflows: vi.fn(),
  getWorkflowDetail: vi.fn(),
  getWorkflowAllowedContentTypes: vi.fn().mockResolvedValue([]),
  setWorkflowAllowedContentTypes: vi.fn(),
  updateWorkflow: vi.fn(),
  renameWorkflow: vi.fn(),
  deleteWorkflow: vi.fn(),
  getWorkflowGraph: vi.fn().mockResolvedValue({
    workflowName: "Simple Workflow",
    packaged: true,
    nodes: [{ name: "Draft" }],
    edges: [],
  }),
  createWorkflowStep: vi.fn(),
  updateWorkflowStep: vi.fn(),
  listStepRoleAssignments: vi.fn().mockResolvedValue([]),
  setStepRoleAssignment: vi.fn(),
  addStepRole: vi.fn(),
  removeStepRole: vi.fn(),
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
  copyWorkflow: vi.fn(),
  setDefaultWorkflow: vi.fn(),
  isWorkflowCreateReady: (opts: { name: string }) =>
    /^[\s\w-]+$/.test((opts.name || "").trim()) &&
    (opts.name || "").trim().length <= 50 &&
    !(opts.name || "").includes("*"),
  normalizeWorkflowName: (name: string | null | undefined) => (name == null ? "" : name.trim()),
  isValidWorkflowStepName: () => true,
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
  WORKFLOW_DESIGN_GAPS: [
    {
      code: "WF_GRAPH_ONLY",
      message: "Full workflow graph design is not exposed in the Developer catalog",
    },
  ],
}));

const listWorkflows = workflowsApi.listWorkflows as ReturnType<typeof vi.fn>;
const getWorkflowDetail = workflowsApi.getWorkflowDetail as ReturnType<typeof vi.fn>;
const copyWorkflow = workflowsApi.copyWorkflow as ReturnType<typeof vi.fn>;
const renameWorkflow = workflowsApi.renameWorkflow as ReturnType<typeof vi.fn>;
const setDefaultWorkflow = workflowsApi.setDefaultWorkflow as ReturnType<typeof vi.fn>;

describe("WorkflowsPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listWorkflows.mockReset();
    getWorkflowDetail.mockReset();
    copyWorkflow.mockReset();
    renameWorkflow.mockReset();
    setDefaultWorkflow.mockReset();
  });

  it("clears the previous default flag when another workflow is set default", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Alpha Flow", defaultWorkflow: true, workflowSteps: [] },
      { workflowName: "Beta Flow", defaultWorkflow: false, workflowSteps: [] },
    ]);
    getWorkflowDetail.mockResolvedValue({
      workflowName: "Beta Flow",
      defaultWorkflow: false,
      workflowSteps: [],
    });
    setDefaultWorkflow.mockResolvedValue({
      workflowName: "Beta Flow",
      defaultWorkflow: true,
    });
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    fireEvent.click(screen.getAllByTestId("developer-wf-open")[1]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-set-default")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-set-default"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-default-notice")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    const alpha = screen.getByRole("button", { name: "Open Alpha Flow" }).closest("tr");
    const beta = screen.getByRole("button", { name: "Open Beta Flow" }).closest("tr");
    expect(alpha?.textContent).not.toContain(DEV_MSG.WF_YES);
    expect(beta?.textContent).toContain(DEV_MSG.WF_YES);
  });

  it("copies a catalog workflow and opens the new name", async () => {
    listWorkflows.mockResolvedValue([
      {
        workflowName: "Simple Workflow",
        workflowDescription: "Default",
        defaultWorkflow: true,
        workflowSteps: [{ stepName: "Draft" }],
      },
    ]);
    copyWorkflow.mockResolvedValue({
      workflowName: "Nightly Copy",
      workflowDescription: "copied",
      defaultWorkflow: false,
    });
    getWorkflowDetail.mockResolvedValue({
      workflowName: "Nightly Copy",
      workflowDescription: "copied",
      defaultWorkflow: false,
      workflowSteps: [{ stepName: "Draft", permissionNames: [], stepRoles: [] }],
    });

    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-panel")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-copy-source").textContent).toContain(
      "Simple Workflow",
    );
    const save = screen.getByTestId("developer-wf-copy-save") as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "bad/name" },
    });
    expect(save.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Nightly Copy" },
    });
    expect(save.disabled).toBe(false);
    fireEvent.click(save);
    await waitFor(() => {
      expect(copyWorkflow).toHaveBeenCalledWith("Simple Workflow", { name: "Nightly Copy" });
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail")).toBeTruthy();
    });
  });

  it("keeps the copy form when the name already exists", async () => {
    listWorkflows.mockResolvedValue([
      {
        workflowName: "Simple Workflow",
        workflowSteps: [],
      },
    ]);
    copyWorkflow.mockRejectedValue({ status: 409, statusText: "Conflict", body: null });
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy"));
    fireEvent.change(screen.getByTestId("developer-wf-copy-name"), {
      target: { value: "Simple Workflow" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-copy-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-copy-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-copy-error").textContent).toContain(
      DEV_MSG.WF_DUPLICATE,
    );
    expect(screen.getByTestId("developer-wf-copy-panel")).toBeTruthy();
  });

  it("lists workflows and opens detail", async () => {
    listWorkflows.mockResolvedValue([
      {
        workflowName: "Simple Workflow",
        workflowDescription: "Default",
        defaultWorkflow: true,
        workflowSteps: [{ stepName: "Draft" }],
      },
    ]);
    getWorkflowDetail.mockResolvedValue({
      workflowName: "Simple Workflow",
      workflowDescription: "Default",
      defaultWorkflow: true,
      stagingRoleNames: "Admin;Editor",
      workflowSteps: [
        {
          stepName: "Draft",
          permissionNames: ["Read", "Write"],
          stepRoles: [{ roleName: "Author" }],
        },
        {
          stepName: "Approved",
          permissionNames: ["Read"],
          stepRoles: [{ roleName: "Admin" }],
        },
      ],
      designGaps: [{ code: "WF_GAP_A", message: "gap-a" }],
    });

    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-table").textContent).toContain("Simple Workflow");
    fireEvent.click(screen.getByTestId("developer-wf-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-steps-table")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-gaps").textContent).toContain("gap-a");
    fireEvent.click(screen.getByTestId("developer-wf-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
  });

  it("shows loading state while list is pending", async () => {
    let resolveList!: (v: unknown) => void;
    listWorkflows.mockReturnValue(
      new Promise((resolve) => {
        resolveList = resolve;
      }),
    );
    render(<WorkflowsPanel />);
    expect(screen.getByTestId("developer-wf-loading")).toBeTruthy();
    resolveList([]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-empty")).toBeTruthy();
    });
  });

  it("shows empty state when API returns no workflows", async () => {
    listWorkflows.mockResolvedValue([]);
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-new")).toBeTruthy();
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listWorkflows.mockRejectedValue(new SessionRedirectError());
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
    expect(screen.queryByTestId("developer-wf-empty")).toBeNull();
  });

  it("shows ApiError status via panelErrMsg", async () => {
    listWorkflows.mockRejectedValue({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-error").textContent).toBe(
      `${DEV_MSG.WF_ERROR} (500)`,
    );
  });

  it("shows Error.message via panelErrMsg", async () => {
    listWorkflows.mockRejectedValue(new Error("network down"));
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-error").textContent).toBe(
      `${DEV_MSG.WF_ERROR} network down`,
    );
    expect(screen.queryByTestId("developer-wf-empty")).toBeNull();
    expect(screen.queryByTestId("developer-wf-table")).toBeNull();
  });

  it("shows fallback when rejection has no message", async () => {
    listWorkflows.mockRejectedValue("boom");
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-error").textContent).toBe(DEV_MSG.WF_ERROR);
  });

  it("refreshes the catalog name only after a successful rename", async () => {
    const initial = [
      {
        workflowName: "Nightly QA",
        defaultWorkflow: false,
        workflowDescription: "Keep",
        workflowSteps: [],
      },
    ];
    const renamedList = [
      {
        workflowName: "Nightly QA 2",
        defaultWorkflow: false,
        workflowDescription: "Keep",
        workflowSteps: [],
      },
    ];
    listWorkflows.mockResolvedValueOnce(initial).mockResolvedValue(renamedList);
    getWorkflowDetail.mockImplementation(async (workflowName: string) => ({
      workflowName,
      defaultWorkflow: false,
      workflowDescription: "Keep",
      workflowSteps: [],
    }));
    renameWorkflow.mockResolvedValue({
      workflowName: "Nightly QA 2",
      workflowDescription: "Keep",
      defaultWorkflow: false,
    });
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-open").textContent).toContain("Nightly QA");
    });
    fireEvent.click(screen.getByTestId("developer-wf-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-cancel"));
    expect(renameWorkflow).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("developer-wf-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-open").textContent).toContain("Nightly QA");
    });
    expect(screen.getByTestId("developer-wf-open").textContent).not.toContain("Nightly QA 2");

    fireEvent.click(screen.getByTestId("developer-wf-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-rename-name")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-lock-edit"));
    fireEvent.change(screen.getByTestId("developer-wf-rename-name"), {
      target: { value: "Nightly QA 2" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-rename-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail-title").textContent).toContain(
        "Nightly QA 2",
      );
    });
    fireEvent.click(screen.getByTestId("developer-wf-back"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-open").textContent).toContain("Nightly QA 2");
    });
  });

  it("filters catalog rows by query with a named empty state and no refetch", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Alpha Flow", defaultWorkflow: true, workflowSteps: [] },
      { workflowName: "Beta Flow", defaultWorkflow: false, workflowSteps: [] },
    ]);
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-search")).toBeTruthy();
    fireEvent.change(screen.getByTestId("developer-wf-search"), {
      target: { value: "beta" },
    });
    await waitFor(() => {
      expect(screen.queryByText("Alpha Flow")).toBeNull();
    });
    expect(screen.getByTestId("developer-wf-table").textContent).toContain("Beta Flow");
    fireEvent.change(screen.getByTestId("developer-wf-search"), {
      target: { value: "zzz-no-such-workflow" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-search-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-search-empty").textContent).toContain(
      DEV_MSG.WF_SEARCH_EMPTY,
    );
    expect(screen.queryByTestId("developer-wf-table")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-wf-search"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-table").textContent).toContain("Alpha Flow");
    expect(listWorkflows).toHaveBeenCalledTimes(1);
  });

  it("auto-opens the deep-link target workflow (#8179)", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Alpha Flow", defaultWorkflow: true, workflowSteps: [] },
    ]);
    getWorkflowDetail.mockResolvedValue({
      workflowName: "Alpha Flow",
      defaultWorkflow: true,
      workflowSteps: [],
    });
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "workflows", objectId: "Alpha Flow" }}
      >
        <WorkflowsPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail")).toBeTruthy();
    });
  });

  it("surfaces a missing-object notice when the target is gone (#8179)", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Alpha Flow", defaultWorkflow: true, workflowSteps: [] },
    ]);
    render(
      <DeveloperShellProvider
        initialObjectTarget={{ section: "workflows", objectId: "Ghost Flow" }}
      >
        <WorkflowsPanel />
      </DeveloperShellProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("developer-object-target-notice")).toBeTruthy();
    });
    expect(
      screen.getByTestId("developer-object-target-notice").textContent,
    ).toContain("Ghost Flow");
    expect(screen.queryByTestId("developer-wf-detail")).toBeNull();
  });

  it("renders structured workflow designGaps from detail", async () => {
    listWorkflows.mockResolvedValue([
      { workflowName: "Simple Workflow", defaultWorkflow: true, workflowSteps: [] },
    ]);
    getWorkflowDetail.mockResolvedValue({
      workflowName: "Simple Workflow",
      defaultWorkflow: true,
      workflowSteps: [],
      designGaps: [{ code: "WF_SERVER_GAP", message: "Server workflow gap" }],
    });
    render(<WorkflowsPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-wf-open"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-detail")).toBeTruthy();
    });
    const gap = screen
      .getByTestId("developer-wf-gaps")
      .querySelector('li[data-gap-code="WF_SERVER_GAP"]');
    expect(gap?.textContent).toBe("Server workflow gap");
  });
});
