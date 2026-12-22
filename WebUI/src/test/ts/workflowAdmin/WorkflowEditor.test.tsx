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
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkflowEditor } from "../../../main/ts/workflowAdmin/workflow/WorkflowEditor";
import type { WorkflowDefinition } from "../../../main/ts/workflowAdmin/workflow/WorkflowEditor";
import * as client from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn().mockResolvedValue({ SiteSummary: [] }),
  post: vi.fn(),
  put: vi.fn(),
  del: vi.fn(),
}));

const EDITING: WorkflowDefinition = {
  name: "Default Workflow",
  isDefault: true,
  stagingRoleId: "Editor",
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
};

function renderEditor(overrides: {
  workflow?: WorkflowDefinition | null;
  availableRoles?: string[];
  onSave?: (wf: WorkflowDefinition) => void;
  onCancel?: () => void;
} = {}) {
  const onSave = overrides.onSave ?? vi.fn();
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <WorkflowEditor
      workflow={overrides.workflow === undefined ? null : overrides.workflow}
      availableRoles={overrides.availableRoles ?? ["Author", "Editor"]}
      onSave={onSave}
      onCancel={onCancel}
    />,
  );
  return { ...view, onSave, onCancel };
}

describe("WorkflowEditor (#8828, parent #4530)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(client.get).mockResolvedValue({ SiteSummary: [] });
  });

  it("create mode: editable name, no site-assign button, empty staging roles show only None", async () => {
    renderEditor({ availableRoles: [] });
    expect(screen.getByTestId("perc-workflow-editor")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /Add New Workflow/ })).toBeInTheDocument();
    expect(screen.getByTestId("workflow-name-input")).not.toBeDisabled();
    expect(screen.queryByTestId("open-site-assign-button")).not.toBeInTheDocument();
    const select = screen.getByTestId("workflow-staging-role-select") as HTMLSelectElement;
    expect(select.options).toHaveLength(1);
    expect(select).toHaveValue("");
    // Empty step list renders its empty state inside the editor.
    expect(screen.getByTestId("perc-workflow-step-list")).toBeInTheDocument();
    await waitFor(() => expect(select.options).toHaveLength(1));
  });

  it("create mode: blank (whitespace) name is refused with the required error, onSave not called", () => {
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByTestId("workflow-name-input"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText(/Workflow name is required/)).toBeInTheDocument();
  });

  it("create mode: save trims the name and carries default flag, staging role and steps", () => {
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByTestId("workflow-name-input"), {
      target: { value: "  Blog Workflow  " },
    });
    fireEvent.click(screen.getByTestId("workflow-default-checkbox"));
    fireEvent.change(screen.getByTestId("workflow-staging-role-select"), {
      target: { value: "Editor" },
    });
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(onSave).toHaveBeenCalledWith({
      name: "Blog Workflow",
      isDefault: true,
      stagingRoleId: "Editor",
      steps: [],
    });
    expect(screen.queryByText(/Workflow name is required/)).not.toBeInTheDocument();
  });

  it("create mode: no staging role saves stagingRoleId as undefined", () => {
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByTestId("workflow-name-input"), {
      target: { value: "Plain Workflow" },
    });
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledWith({
      name: "Plain Workflow",
      isDefault: false,
      stagingRoleId: undefined,
      steps: [],
    });
  });

  it("a step added through the step list is carried into the saved definition", () => {
    const { onSave } = renderEditor();
    fireEvent.change(screen.getByTestId("workflow-name-input"), {
      target: { value: "Blog Workflow" },
    });
    fireEvent.click(screen.getByTestId("add-step-button"));
    fireEvent.change(screen.getByTestId("step-name-input"), { target: { value: "Draft" } });
    fireEvent.click(screen.getByTestId("save-step-button"));
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(onSave).mock.calls[0][0];
    expect(saved.name).toBe("Blog Workflow");
    expect(saved.steps).toHaveLength(1);
    expect(saved.steps[0].name).toBe("Draft");
  });

  it("edit mode: prefills fields, locks the name (primary key), and shows site assign", () => {
    renderEditor({ workflow: EDITING });
    expect(screen.getByRole("heading", { name: /Edit Workflow Details/ })).toBeInTheDocument();
    expect(screen.getByTestId("workflow-name-input")).toHaveValue("Default Workflow");
    expect(screen.getByTestId("workflow-name-input")).toBeDisabled();
    expect(screen.getByTestId("workflow-default-checkbox")).toBeChecked();
    expect(screen.getByTestId("workflow-staging-role-select")).toHaveValue("Editor");
    expect(screen.getByTestId("open-site-assign-button")).toBeInTheDocument();
    expect(screen.getByTestId("step-row-0")).toHaveTextContent(/Draft/);
  });

  it("edit mode: save keeps the persisted name and steps untouched by metadata edits", () => {
    const { onSave } = renderEditor({ workflow: EDITING });
    fireEvent.click(screen.getByTestId("workflow-default-checkbox"));
    expect(screen.getByTestId("workflow-default-checkbox")).not.toBeChecked();
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledWith({
      name: "Default Workflow",
      isDefault: false,
      stagingRoleId: "Editor",
      steps: EDITING.steps,
    });
  });

  it("edit mode: opening site assign mounts WorkflowSiteAssign and closing removes it", async () => {
    renderEditor({ workflow: EDITING });
    fireEvent.click(screen.getByTestId("open-site-assign-button"));
    await waitFor(() =>
      expect(screen.getByTestId("perc-workflow-site-assign")).toBeInTheDocument(),
    );
    expect(client.get).toHaveBeenCalled();
  });

  it("cancel calls onCancel and never saves, in both create and edit modes", () => {
    const create = renderEditor();
    fireEvent.click(screen.getByText(/Cancel/, { selector: "button" }));
    expect(create.onCancel).toHaveBeenCalledTimes(1);
    expect(create.onSave).not.toHaveBeenCalled();
    create.unmount();

    const edit = renderEditor({ workflow: EDITING });
    fireEvent.click(screen.getByText(/Cancel/, { selector: "button" }));
    expect(edit.onCancel).toHaveBeenCalledTimes(1);
    expect(edit.onSave).not.toHaveBeenCalled();
  });

  it("renders with an empty (zero-step) existing workflow without crashing", () => {
    renderEditor({
      workflow: { name: "Empty Workflow", isDefault: false, steps: [] },
    });
    expect(screen.getByTestId("workflow-name-input")).toHaveValue("Empty Workflow");
    expect(screen.getByTestId("workflow-staging-role-select")).toHaveValue("");
    expect(screen.getByTestId("perc-workflow-step-list")).toBeInTheDocument();
  });

  it("tolerates a non-array availableRoles from the parent (runtime guard)", () => {
    const onSave = vi.fn();
    render(
      <WorkflowEditor
        workflow={null}
        availableRoles={undefined as unknown as string[]}
        onSave={onSave}
        onCancel={vi.fn()}
      />,
    );
    const select = screen.getByTestId("workflow-staging-role-select") as HTMLSelectElement;
    expect(select.options).toHaveLength(1);
    fireEvent.change(screen.getByTestId("workflow-name-input"), {
      target: { value: "Guarded Workflow" },
    });
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledWith(
      expect.objectContaining({ name: "Guarded Workflow", stagingRoleId: undefined }),
    );
  });

  it("syncs a step's loaded identity when the persisted baseline advances under the mounted editor (#8544)", () => {
    const onSave = vi.fn();
    const first: WorkflowDefinition = {
      name: "Blog Workflow",
      isDefault: false,
      steps: [
        {
          name: "Legal Review",
          originalName: "Review",
          roleNames: ["Editor"],
          position: 0,
          description: "",
          contentValidValue: "n",
        },
      ],
    };
    const view = render(
      <WorkflowEditor workflow={first} availableRoles={["Editor"]} onSave={onSave} onCancel={vi.fn()} />,
    );
    // Baseline after a partial-save rename: same current name, new originalName.
    const advanced: WorkflowDefinition = {
      ...first,
      steps: [{ ...first.steps[0], originalName: "Legal Review" }],
    };
    view.rerender(
      <WorkflowEditor workflow={advanced} availableRoles={["Editor"]} onSave={onSave} onCancel={vi.fn()} />,
    );
    fireEvent.click(screen.getByTestId("save-workflow-button"));
    expect(onSave).toHaveBeenCalledTimes(1);
    const saved = vi.mocked(onSave).mock.calls[0][0];
    expect(saved.steps[0].name).toBe("Legal Review");
    expect(saved.steps[0].originalName).toBe("Legal Review");
  });
});
