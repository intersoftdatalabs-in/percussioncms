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

import React from "react";
import { act, render, screen, waitFor, fireEvent } from "@testing-library/react";
import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  applyPersistedStepWrite,
  planWorkflowStepSync,
  toWorkflowDefinition,
  toWorkflowWirePayload,
  WorkflowSection,
} from "../../../main/ts/workflowAdmin/workflow/WorkflowSection";
import type { WorkflowStep } from "../../../main/ts/workflowAdmin/workflow/WorkflowStepList";
import * as client from "../../../main/ts/api/client";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";

vi.mock("../../../main/ts/api/client", async (importOriginal) => {
  const actual = await importOriginal<typeof client>();
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    put: vi.fn(),
    del: vi.fn(),
  };
});

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/workflowsApi")>();
  return {
    ...actual,
    createWorkflowStep: vi.fn().mockResolvedValue({}),
    updateWorkflowStep: vi.fn().mockResolvedValue({}),
    deleteWorkflowStep: vi.fn().mockResolvedValue({}),
  };
});

function mockGets(workflowPayload: unknown, roles: string[] = ["Editor", "Publisher"]) {
  vi.mocked(client.get).mockImplementation(async (url: string) => {
    if (url.includes("user/roles") || url.includes("/roles")) {
      return { RoleList: { roles } };
    }
    return workflowPayload;
  });
}

describe("toWorkflowDefinition", () => {
  it("maps admin shape fields", () => {
    expect(
      toWorkflowDefinition({
        name: "Default Workflow",
        isDefault: true,
        stagingRoleId: "Editor",
        steps: [],
      }),
    ).toEqual({
      name: "Default Workflow",
      isDefault: true,
      stagingRoleId: "Editor",
      steps: [],
    });
  });

  it("maps PSUiWorkflow / WorkflowDef fields", () => {
    expect(
      toWorkflowDefinition({
        workflowName: "Default Workflow",
        defaultWorkflow: true,
        stagingRoleNames: "Editor;Publisher",
        workflowSteps: [{ stepName: "Draft", stepRoles: [{ roleName: "Author" }] }],
      }),
    ).toEqual({
      name: "Default Workflow",
      isDefault: true,
      stagingRoleId: "Editor;Publisher",
      steps: [
        {
          name: "Draft",
          originalName: "Draft",
          roleNames: ["Author"],
          position: 0,
          description: "",
          contentValidValue: "n",
        },
      ],
    });
  });

  it("maps #8401 step fields (description, contentValidValue, sortOrder) (#8544)", () => {
    expect(
      toWorkflowDefinition({
        workflowName: "Blog Workflow",
        workflowSteps: [
          {
            stepName: "Review",
            description: "Editor review",
            contentValidValue: "Y",
            sortOrder: 42,
            stepRoles: [{ roleName: "Editor" }],
          },
          {
            stepName: "Archive Step",
            description: "Old content",
            contentValidValue: "bogus",
            sortOrder: -3,
            stepRoles: [],
          },
        ],
      }),
    ).toEqual({
      name: "Blog Workflow",
      isDefault: false,
      stagingRoleId: undefined,
      steps: [
        {
          name: "Review",
          originalName: "Review",
          roleNames: ["Editor"],
          position: 0,
          description: "Editor review",
          contentValidValue: "y",
          sortOrder: 42,
        },
        {
          name: "Archive Step",
          originalName: "Archive Step",
          roleNames: [],
          position: 1,
          description: "Old content",
          contentValidValue: "n",
        },
      ],
    });
  });

  it("normalizes legacy admin steps shape with #8401 fields (#8544)", () => {
    const def = toWorkflowDefinition({
      name: "Legacy",
      steps: [
        { name: "Draft", roleNames: ["Author"], position: 5, description: "Start", contentValidValue: "x", sortOrder: 7 },
      ],
    });
    expect(def.steps).toEqual([
      {
        name: "Draft",
        originalName: "Draft",
        roleNames: ["Author"],
        position: 5,
        description: "Start",
        contentValidValue: "x",
        sortOrder: 7,
      },
    ]);
  });

  it("plans step sync: update matched, create new after predecessor, delete removed (#8544)", () => {
    const original: WorkflowStep[] = [
      { name: "Draft", roleNames: ["Author"], position: 0, description: "old", contentValidValue: "n", sortOrder: 10 },
      { name: "Archive Step", roleNames: [], position: 1, description: "", contentValidValue: "x", sortOrder: 20 },
    ];
    const updated: WorkflowStep[] = [
      { name: "Draft", roleNames: ["Author"], position: 0, description: "new", contentValidValue: "y", sortOrder: 42 },
      { name: "Review", roleNames: ["Editor"], position: 1, description: "Review step", contentValidValue: "n", sortOrder: 50 },
    ];
    const plan = planWorkflowStepSync(original, updated);
    expect(plan.updates).toEqual([{ originalName: "Draft", step: updated[0] }]);
    expect(plan.creates).toEqual([{ step: updated[1], afterStep: "Draft" }]);
    expect(plan.deletes).toEqual(["Archive Step"]);
  });

  it("plans no step writes for a metadata-only save (#8544 Erlang BLOCK)", () => {
    const original: WorkflowStep[] = [
      { name: "Draft", originalName: "Draft", roleNames: ["Author"], position: 0, description: "old", contentValidValue: "n", sortOrder: 10 },
      { name: "Review", originalName: "Review", roleNames: ["Editor"], position: 1, description: "", contentValidValue: "y", sortOrder: 20 },
    ];
    // Same editable fields (role order differs only); position moves are not
    // part of the update payload, so nothing may be written — rewriting an
    // unchanged step would reset its role transitions to Submit-only.
    const updated: WorkflowStep[] = [
      { ...original[1], position: 0 },
      { ...original[0], position: 1 },
    ];
    expect(planWorkflowStepSync(original, updated)).toEqual({
      creates: [],
      updates: [],
      deletes: [],
    });
  });

  it("plans a rename as an in-place update under the original identity (#8544 Erlang BLOCK)", () => {
    const original: WorkflowStep[] = [
      { name: "Review", originalName: "Review", roleNames: ["Editor"], position: 0, description: "", contentValidValue: "n", sortOrder: 10 },
    ];
    const updated: WorkflowStep[] = [{ ...original[0], name: "Legal Review" }];
    const plan = planWorkflowStepSync(original, updated);
    expect(plan.updates).toEqual([{ originalName: "Review", step: updated[0] }]);
    expect(plan.creates).toEqual([]);
    expect(plan.deletes).toEqual([]);
  });

  it("advances the persisted baseline per accepted write (#8544 re-review BLOCK)", () => {
    const baseline: WorkflowStep[] = [
      { name: "Review", originalName: "Review", roleNames: ["Editor"], position: 0, description: "", contentValidValue: "n", sortOrder: 10 },
      { name: "Archive Step", originalName: "Archive Step", roleNames: [], position: 1, description: "", contentValidValue: "x", sortOrder: 20 },
    ];
    const renamed: WorkflowStep = { ...baseline[0], name: "Legal Review", originalName: "Review" };
    const afterRename = applyPersistedStepWrite(baseline, {
      kind: "update",
      originalName: "Review",
      step: renamed,
    });
    expect(afterRename[0]).toEqual({ ...renamed, originalName: "Legal Review" });
    const created: WorkflowStep = {
      name: "Publish",
      roleNames: ["Publisher"],
      position: 2,
      description: "Go live",
      contentValidValue: "y",
      sortOrder: 30,
    };
    const afterCreate = applyPersistedStepWrite(afterRename, { kind: "create", step: created });
    expect(afterCreate[2]).toEqual({ ...created, originalName: "Publish" });
    // Re-applying the same create (a retry) must not duplicate the step.
    expect(applyPersistedStepWrite(afterCreate, { kind: "create", step: created })).toEqual(afterCreate);
    expect(
      applyPersistedStepWrite(afterCreate, { kind: "delete", name: "Archive Step" }).map((s) => s.name),
    ).toEqual(["Legal Review", "Publish"]);
  });

  it("recognizes an already-persisted rename by current name on retry (#8544 re-review BLOCK)", () => {
    // Baseline advanced to the persisted name; the editor step still carries
    // the pre-rename originalName. The retry plan must be empty — replaying
    // the rename would 404 (the old name no longer exists server-side).
    const original: WorkflowStep[] = [
      { name: "Legal Review", originalName: "Legal Review", roleNames: ["Editor"], position: 0, description: "", contentValidValue: "n", sortOrder: 10 },
    ];
    const updated: WorkflowStep[] = [{ ...original[0], originalName: "Review" }];
    expect(planWorkflowStepSync(original, updated)).toEqual({
      creates: [],
      updates: [],
      deletes: [],
    });
  });

  it("builds PSUiWorkflow wire payload for workflowmanagement save (#8544)", () => {
    const payload = toWorkflowWirePayload(
      {
        name: "Blog Workflow",
        isDefault: false,
        stagingRoleId: "Editor",
        steps: [
          { name: "Review", roleNames: ["Editor"], position: 0, description: "Review step", contentValidValue: "y", sortOrder: 42 },
        ],
      },
      "Blog Workflow",
    );
    expect(payload).toEqual({
      Workflow: {
        workflowName: "Blog Workflow",
        previousWorkflowName: "Blog Workflow",
        previousStepName: "",
        workflowDescription: "",
        defaultWorkflow: false,
        stagingRoleNames: "Editor",
      },
    });
  });

  it("handles null / empty", () => {
    expect(toWorkflowDefinition(null)).toEqual({ name: "", isDefault: false, steps: [] });
    expect(toWorkflowDefinition(undefined)).toEqual({ name: "", isDefault: false, steps: [] });
  });
});

describe("WorkflowSection", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("renders workflow list after loading bare array", async () => {
    const mockWorkflows = [
      { name: "Default Workflow", isDefault: true, stagingRoleId: "Editor", steps: [] },
      { name: "Blog Workflow", isDefault: false, stagingRoleId: "Publisher", steps: [] },
    ];
    mockGets(mockWorkflows);

    render(<WorkflowSection />);
    expect(screen.getByText(/loading/i)).toBeTruthy();

    await waitFor(() => {
      expect(screen.getByTestId("workflow-row-Default Workflow")).toBeTruthy();
      expect(screen.getByTestId("workflow-row-Blog Workflow")).toBeTruthy();
    });

    // #2701: must load role names via GET user/roles — never POST role/find with { name: "" }
    expect(client.post).not.toHaveBeenCalled();
    const getUrls = vi.mocked(client.get).mock.calls.map((c) => String(c[0]));
    expect(getUrls.some((u) => u.includes("user/roles") || u.endsWith("/roles"))).toBe(true);
  });

  it("unwraps nested Workflow WRAP_ROOT without throwing (#3202)", async () => {
    mockGets({
      Workflow: {
        Workflow: [
          {
            workflowName: "Default Workflow",
            defaultWorkflow: true,
            stagingRoleNames: "Editor",
          },
        ],
      },
    });

    render(<WorkflowSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
      expect(screen.getByTestId("workflow-row-Default Workflow")).toBeTruthy();
    });
    expect(screen.queryByTestId("route-error")).toBeNull();
  });

  it("unwraps Jackson Workflow root wrapper without throwing (#2959)", async () => {
    mockGets({
      Workflow: [
        {
          workflowName: "Default Workflow",
          defaultWorkflow: true,
          stagingRoleNames: "Editor",
        },
        {
          workflowName: "Simple Workflow",
          defaultWorkflow: false,
          stagingRoleNames: "",
        },
      ],
    });

    render(<WorkflowSection />);

    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
      expect(screen.getByTestId("workflow-row-Default Workflow")).toBeTruthy();
      expect(screen.getByTestId("workflow-row-Simple Workflow")).toBeTruthy();
    });
    expect(screen.queryByTestId("route-error")).toBeNull();
  });

  it("renders empty state for empty array payload", async () => {
    mockGets([]);

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
      expect(screen.getByTestId("create-workflow-button")).toBeTruthy();
    });
    expect(screen.queryByTestId(/^workflow-row-/)).toBeNull();
  });

  it("shows error and does not crash for unexpected non-array object (#2959)", async () => {
    mockGets({ unexpected: true, foo: 1 });

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
    });
    // Generic error path — no TypeError / no workflow rows
    expect(screen.queryByTestId(/^workflow-row-/)).toBeNull();
    expect(screen.getByTestId("create-workflow-button")).toBeTruthy();
  });

  it("opens create editor when Create Workflow button is clicked", async () => {
    mockGets([]);

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("create-workflow-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("create-workflow-button"));
    expect(screen.getByTestId("perc-workflow-editor")).toBeTruthy();
  });

  it("loads available roles from USER_ROLES and does not post PSStringWrapper shape { name }", async () => {
    mockGets(
      [{ name: "Default Workflow", isDefault: true, stagingRoleId: "Admin", steps: [] }],
      ["Admin", "Editor"],
    );

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("create-workflow-button")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("create-workflow-button"));
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-editor")).toBeTruthy();
    });

    // No role/find POST (legacy bug posted { name: "" } which Jackson rejects for PSStringWrapper)
    const postCalls = vi.mocked(client.post).mock.calls;
    for (const call of postCalls) {
      const url = String(call[0] ?? "");
      const body = call[1] as Record<string, unknown> | undefined;
      expect(url.includes("role/find")).toBe(false);
      if (body && typeof body === "object" && "name" in body && !("psstring" in body)) {
        // bare { name: ... } is never a valid PSStringWrapper body
        expect(url.includes("role/")).toBe(false);
      }
    }
  });

  it("blocks deletion of the default workflow without calling delete (US1-AC6)", async () => {
    mockGets([
      { name: "Default Workflow", isDefault: true, stagingRoleId: "Editor", steps: [] },
    ]);

    const alertSpy = vi.fn();
    window.alert = alertSpy;

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("delete-wf-Default Workflow")).toBeTruthy();
    });

    const deleteBtn = screen.getByTestId(
      "delete-wf-Default Workflow",
    ) as HTMLButtonElement;
    // Guard is enforced at render: the button is disabled for the default
    // workflow, so activation is impossible (React/jsdom suppress click on
    // disabled buttons — the attempted click below must be a no-op).
    expect(deleteBtn.disabled).toBe(true);

    fireEvent.click(deleteBtn);

    expect(alertSpy).not.toHaveBeenCalled();
    expect(client.del).not.toHaveBeenCalled();
  });

  it("surfaces the server 409 message when delete fails for in-flight items (US1-AC6/FR-019)", async () => {
    mockGets([
      { name: "Blog Workflow", isDefault: false, stagingRoleId: "Publisher", steps: [] },
    ]);
    vi.mocked(client.del).mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "Workflow has items still in-flight" },
    });

    const alertSpy = vi.spyOn(window, "alert");

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("delete-wf-Blog Workflow")).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("delete-wf-Blog Workflow"));
    // In-app confirm (#8768), then the 409 surfaces as an inline alert banner.
    fireEvent.click(await screen.findByTestId("workflow-confirm-ok"));

    await waitFor(() => {
      expect(screen.getByTestId("workflow-error")).toHaveTextContent(
        "Workflow has items still in-flight",
      );
    });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("persists edited step #8401 fields through save via per-step endpoint (#8544)", async () => {
    mockGets([
      {
        workflowName: "Blog Workflow",
        defaultWorkflow: false,
        stagingRoleNames: "Editor",
        workflowSteps: [
          {
            stepName: "Draft",
            description: "old",
            contentValidValue: "n",
            sortOrder: 10,
            stepRoles: [{ roleName: "Author" }],
          },
        ],
      },
    ]);
    vi.mocked(workflowsApi.updateWorkflowStep).mockClear();

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("edit-wf-Blog Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("edit-wf-Blog Workflow"));

    // Loaded step shows stored #8401 fields in the table.
    await waitFor(() => {
      expect(screen.getByTestId("step-desc-0").textContent).toBe("old");
    });
    expect(screen.getByTestId("step-cv-0").textContent).toContain("Draft (n)");
    expect(screen.getByTestId("step-sort-0").textContent).toBe("10");

    // Edit the step: description, publishing eligibility, sort order.
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    fireEvent.change(screen.getByTestId("step-description-input"), {
      target: { value: "Start here" },
    });
    fireEvent.change(screen.getByTestId("step-content-valid-select"), {
      target: { value: "y" },
    });
    fireEvent.change(screen.getByTestId("step-sort-order-input"), {
      target: { value: "42" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));
    expect(screen.getByTestId("step-desc-0").textContent).toBe("Start here");

    // Save the workflow: wire payload + per-step update carry the fields.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    await waitFor(() => {
      expect(workflowsApi.updateWorkflowStep).toHaveBeenCalledWith("Blog Workflow", "Draft", {
        name: "Draft",
        roleNames: ["Author"],
        description: "Start here",
        contentValidValue: "y",
        sortOrder: 42,
      });
    });
    const putBodies = vi
      .mocked(client.put)
      .mock.calls.map((c) => c[1] as { Workflow?: Record<string, unknown> });
    const wfPut = putBodies.find((b) => b?.Workflow?.workflowName === "Blog Workflow");
    expect(wfPut).toBeTruthy();
    expect(wfPut?.Workflow?.previousWorkflowName).toBe("Blog Workflow");
    expect(wfPut?.Workflow?.stagingRoleNames).toBe("Editor");
  });

  it("writes no steps on a metadata-only save, preserving their transitions (#8544 Erlang BLOCK)", async () => {
    mockGets([
      {
        workflowName: "Blog Workflow",
        defaultWorkflow: false,
        stagingRoleNames: "Editor",
        workflowSteps: [
          {
            stepName: "Draft",
            description: "old",
            contentValidValue: "n",
            sortOrder: 10,
            stepRoles: [{ roleName: "Author" }],
          },
        ],
      },
    ]);
    vi.mocked(workflowsApi.updateWorkflowStep).mockClear();
    vi.mocked(workflowsApi.createWorkflowStep).mockClear();
    vi.mocked(workflowsApi.deleteWorkflowStep).mockClear();

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("edit-wf-Blog Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("edit-wf-Blog Workflow"));
    await waitFor(() => {
      expect(screen.getByTestId("step-desc-0").textContent).toBe("old");
    });

    // Save without touching any step field: only the workflow metadata PUT
    // may run. Per-step updates replace a step's whole transition list, so
    // any write here would destroy Reject/custom transitions.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    // #8618 flake guard: wait for real save settlement. The editor unmounts
    // only after handleSave's sync resolves (setIsEditing(false) runs after
    // every write); the section testid alone is not settlement evidence.
    await waitFor(() => {
      expect(screen.queryByTestId("perc-workflow-editor")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
    });
    expect(workflowsApi.updateWorkflowStep).not.toHaveBeenCalled();
    expect(workflowsApi.createWorkflowStep).not.toHaveBeenCalled();
    expect(workflowsApi.deleteWorkflowStep).not.toHaveBeenCalled();
  });

  it("renames a connected step in place via update, never create+delete (#8544 Erlang BLOCK)", async () => {
    mockGets([
      {
        workflowName: "Blog Workflow",
        defaultWorkflow: false,
        stagingRoleNames: "Editor",
        workflowSteps: [
          {
            stepName: "Draft",
            description: "old",
            contentValidValue: "n",
            sortOrder: 10,
            stepRoles: [{ roleName: "Author" }],
          },
        ],
      },
    ]);
    vi.mocked(workflowsApi.updateWorkflowStep).mockClear();
    vi.mocked(workflowsApi.createWorkflowStep).mockClear();
    vi.mocked(workflowsApi.deleteWorkflowStep).mockClear();

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("edit-wf-Blog Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("edit-wf-Blog Workflow"));
    await waitFor(() => {
      expect(screen.getByTestId("step-desc-0").textContent).toBe("old");
    });

    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    fireEvent.change(screen.getByTestId("step-name-input"), {
      target: { value: "Draft Renamed" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));

    fireEvent.click(screen.getByTestId("save-workflow-button"));
    await waitFor(() => {
      expect(workflowsApi.updateWorkflowStep).toHaveBeenCalledWith("Blog Workflow", "Draft", {
        name: "Draft Renamed",
        roleNames: ["Author"],
        description: "old",
        contentValidValue: "n",
        sortOrder: 10,
      });
    });
    expect(workflowsApi.createWorkflowStep).not.toHaveBeenCalled();
    expect(workflowsApi.deleteWorkflowStep).not.toHaveBeenCalled();
  });

  const blogWithDraft = [
    {
      workflowName: "Blog Workflow",
      defaultWorkflow: false,
      stagingRoleNames: "Editor",
      workflowSteps: [
        {
          stepName: "Draft",
          description: "old",
          contentValidValue: "n",
          sortOrder: 10,
          stepRoles: [{ roleName: "Author" }],
        },
      ],
    },
  ];

  function addStepViaDialog(name: string) {
    fireEvent.click(screen.getByTestId("add-step-button"));
    fireEvent.change(screen.getByTestId("step-name-input"), { target: { value: name } });
    fireEvent.click(screen.getByTestId("save-step-button"));
  }

  it("retry after a mid-sync create failure does not re-create the persisted step (#8544 re-review BLOCK)", async () => {
    mockGets(blogWithDraft);
    const create = vi.mocked(workflowsApi.createWorkflowStep);
    create.mockReset();
    create
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(new Error("transient"))
      .mockResolvedValue({});
    vi.mocked(workflowsApi.updateWorkflowStep).mockReset();
    vi.mocked(workflowsApi.updateWorkflowStep).mockResolvedValue({});
    vi.mocked(client.put).mockResolvedValue({});
    vi.mocked(client.post).mockResolvedValue({});

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("edit-wf-Blog Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("edit-wf-Blog Workflow"));
    await waitFor(() => {
      expect(screen.getByTestId("step-desc-0").textContent).toBe("old");
    });
    addStepViaDialog("Step A");
    addStepViaDialog("Step B");

    // Attempt 1: Step A persists, Step B rejects -> save fails, editor stays open.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-error")).toHaveTextContent(
        "Failed to save workflow.",
      );
    });
    expect(create.mock.calls.map((c) => (c[1] as { name: string }).name)).toEqual([
      "Step A",
      "Step B",
    ]);
    expect(screen.getByTestId("save-workflow-button")).toBeTruthy();

    // Attempt 2 (retry): only Step B may be sent — Step A already persisted.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    // #8618 flake guard: editor unmounts only once the retry sync resolves.
    await waitFor(() => {
      expect(screen.queryByTestId("perc-workflow-editor")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
    });
    expect(create.mock.calls.map((c) => (c[1] as { name: string }).name)).toEqual([
      "Step A",
      "Step B",
      "Step B",
    ]);
    expect(create.mock.calls[2][1]).toMatchObject({ name: "Step B", afterStep: "Step A" });
    expect(workflowsApi.updateWorkflowStep).not.toHaveBeenCalled();
    expect(workflowsApi.deleteWorkflowStep).not.toHaveBeenCalled();
  });

  it("retry does not re-rename from the stale name after the rename persisted (#8544 re-review BLOCK)", async () => {
    mockGets(blogWithDraft);
    const update = vi.mocked(workflowsApi.updateWorkflowStep);
    update.mockReset();
    update.mockResolvedValue({});
    const create = vi.mocked(workflowsApi.createWorkflowStep);
    create.mockReset();
    create.mockRejectedValueOnce(new Error("transient")).mockResolvedValue({});
    vi.mocked(workflowsApi.deleteWorkflowStep).mockReset();
    vi.mocked(workflowsApi.deleteWorkflowStep).mockResolvedValue({});
    vi.mocked(client.put).mockResolvedValue({});
    vi.mocked(client.post).mockResolvedValue({});

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("edit-wf-Blog Workflow")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("edit-wf-Blog Workflow"));
    await waitFor(() => {
      expect(screen.getByTestId("step-desc-0").textContent).toBe("old");
    });

    // Rename Draft -> Draft Renamed in the editor, add a step whose create will fail.
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    fireEvent.change(screen.getByTestId("step-name-input"), {
      target: { value: "Draft Renamed" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));
    addStepViaDialog("Step B");

    // Attempt 1: rename persists, create rejects -> save fails, editor stays open.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-error")).toHaveTextContent(
        "Failed to save workflow.",
      );
    });
    expect(update.mock.calls).toHaveLength(1);
    expect(update.mock.calls[0][1]).toBe("Draft");
    expect((update.mock.calls[0][2] as { name: string }).name).toBe("Draft Renamed");

    // #8618: flush pending React work so the editor's persisted-baseline
    // identity sync (useEffect advancing originalName to Draft Renamed)
    // has run before the re-edit below captures it. Without this, under
    // full-suite load the Edit click can capture the stale "Draft"
    // identity and attempt 2 plans create+delete instead of the update.
    await act(async () => {});

    // The user edits the renamed step again: it must rename from its
    // PERSISTED name (Draft Renamed), not the stale original (Draft) —
    // a stale identity would 404 against the server.
    fireEvent.click(screen.getAllByText("Edit", { selector: "button" })[0]);
    fireEvent.change(screen.getByTestId("step-name-input"), {
      target: { value: "Draft Final" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));

    // Attempt 2: exactly one more update (from Draft Renamed), the create
    // retried once, no create/delete replay of the renamed step.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    // #8618 flake guard (WebUI AGENTS.md): wait for save settlement — the
    // editor unmounts only after handleSave's step sync resolves, i.e.
    // after the retry's second update has actually been issued. The bare
    // perc-workflow-section wait passed under full-suite load before that
    // update landed (expected [["Draft","Draft Renamed"], …], got one call).
    await waitFor(() => {
      expect(screen.queryByTestId("perc-workflow-editor")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
    });
    expect(update.mock.calls.map((c) => [c[1], (c[2] as { name: string }).name])).toEqual([
      ["Draft", "Draft Renamed"],
      ["Draft Renamed", "Draft Final"],
    ]);
    expect(create.mock.calls.map((c) => (c[1] as { name: string }).name)).toEqual([
      "Step B",
      "Step B",
    ]);
    expect(workflowsApi.deleteWorkflowStep).not.toHaveBeenCalled();
  });

  it("retry after a new-workflow POST persisted does not re-POST the workflow (#8544 re-review BLOCK)", async () => {
    mockGets([]);
    const create = vi.mocked(workflowsApi.createWorkflowStep);
    create.mockReset();
    create.mockRejectedValueOnce(new Error("transient")).mockResolvedValue({});
    vi.mocked(client.post).mockReset();
    vi.mocked(client.post).mockResolvedValue({});
    vi.mocked(client.put).mockReset();
    vi.mocked(client.put).mockResolvedValue({});

    render(<WorkflowSection />);
    await waitFor(() => {
      expect(screen.getByTestId("create-workflow-button")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("create-workflow-button"));
    fireEvent.change(screen.getByTestId("workflow-name-input"), {
      target: { value: "New WF 8544" },
    });
    addStepViaDialog("Step A");
    addStepViaDialog("Step B");

    // Attempt 1: workflow POST persists, first step create rejects.
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    await waitFor(() => {
      expect(screen.getByTestId("workflow-error")).toHaveTextContent(
        "Failed to save workflow.",
      );
    });
    expect(vi.mocked(client.post)).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("save-workflow-button")).toBeTruthy();

    // Attempt 2: the workflow exists now — PUT, never a second POST — and
    // both step creates run (Step A retried, Step B first attempted here).
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    // #8618 flake guard: editor unmounts only once the retry sync resolves.
    await waitFor(() => {
      expect(screen.queryByTestId("perc-workflow-editor")).toBeNull();
    });
    await waitFor(() => {
      expect(screen.getByTestId("perc-workflow-section")).toBeTruthy();
    });
    expect(vi.mocked(client.post)).toHaveBeenCalledTimes(1);
    expect(vi.mocked(client.put)).toHaveBeenCalledTimes(1);
    const putBodies = vi
      .mocked(client.put)
      .mock.calls.map((c) => c[1] as { Workflow?: Record<string, unknown> });
    expect(putBodies[0]?.Workflow?.workflowName).toBe("New WF 8544");
    expect(putBodies[0]?.Workflow?.previousWorkflowName).toBe("New WF 8544");
    expect(create.mock.calls.map((c) => (c[1] as { name: string }).name)).toEqual([
      "Step A",
      "Step A",
      "Step B",
    ]);
  });
});
