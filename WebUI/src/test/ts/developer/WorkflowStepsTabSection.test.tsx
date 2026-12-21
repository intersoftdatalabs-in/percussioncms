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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import * as workflowsApi from "../../../main/ts/api/developer/workflowsApi";
import type { WorkflowDef, WorkflowStepSummary } from "../../../main/ts/api/developer/types";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowStepsTabSection } from "../../../main/ts/developer/WorkflowStepsTabSection";

vi.mock("../../../main/ts/api/developer/workflowsApi", async (importOriginal) => {
  const actual = await importOriginal<
    typeof import("../../../main/ts/api/developer/workflowsApi")
  >();
  return {
    ...actual,
    createWorkflowStep: vi.fn(),
    updateWorkflowStep: vi.fn(),
    getWorkflowDetail: vi.fn(),
  };
});

vi.mock("../../../main/ts/developer/WorkflowStepRoleAssignmentSection", () => ({
  WorkflowStepRoleAssignmentSection: (props: {
    workflowName: string;
    defaultWorkflow: boolean;
  }) => (
    <div
      data-testid="developer-wf-role-assignment-stub"
      data-workflow-name={props.workflowName}
      data-default-workflow={String(props.defaultWorkflow)}
    />
  ),
}));

const createWorkflowStep = workflowsApi.createWorkflowStep as ReturnType<typeof vi.fn>;
const updateWorkflowStep = workflowsApi.updateWorkflowStep as ReturnType<typeof vi.fn>;
const getWorkflowDetail = workflowsApi.getWorkflowDetail as ReturnType<typeof vi.fn>;

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

const sampleSteps: WorkflowStepSummary[] = [
  {
    stepName: "Draft",
    description: "Initial draft",
    contentValidValue: "y",
    sortOrder: 10,
    permissionNames: ["Read", "Write"],
    stepRoles: [
      {
        roleName: "Author",
        roleTransitions: [
          { transitionPermission: "Submit" },
          { transitionName: "Approve" },
        ],
      },
      {
        roleName: "Editor",
        roleTransitions: [{ transitionPermission: "Submit" }],
      },
    ],
  },
  {
    stepName: "Review",
    description: "",
    contentValidValue: "i",
    sortOrder: 20,
    permissionNames: [],
    stepRoles: [{ roleName: "Admin" }],
  },
];

const reloadedDetail: WorkflowDef = {
  workflowName: "Nightly QA",
  workflowSteps: [...sampleSteps, { stepName: "Legal Review" }],
};

type SectionProps = React.ComponentProps<typeof WorkflowStepsTabSection>;

function renderSection(overrides?: Partial<SectionProps>) {
  const props: SectionProps = {
    name: "Nightly QA",
    detailName: "Nightly QA Detail",
    defaultWorkflow: false,
    steps: sampleSteps,
    fieldsLocked: false,
    cancelToken: 0,
    inflight: { current: false },
    onDetailReloaded: vi.fn(),
    ...overrides,
  };
  const result = render(<WorkflowStepsTabSection {...props} />);
  return { ...result, props };
}

describe("WorkflowStepsTabSection", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    createWorkflowStep.mockReset();
    updateWorkflowStep.mockReset();
    getWorkflowDetail.mockReset();
    createWorkflowStep.mockResolvedValue({ workflowName: "Nightly QA" });
    updateWorkflowStep.mockResolvedValue({ workflowName: "Nightly QA" });
    getWorkflowDetail.mockResolvedValue(reloadedDetail);
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders step rows, editor defaults, and the role assignment child", () => {
    renderSection();
    expect(screen.getByTestId("developer-wf-steps").textContent).toContain(DEV_MSG.WF_STEPS);
    const table = screen.getByTestId("developer-wf-steps-table");
    expect(table.textContent).toContain(DEV_MSG.WF_COL_STEP);
    expect(table.textContent).toContain(DEV_MSG.WF_COL_PERMS);
    expect(table.textContent).toContain(DEV_MSG.WF_COL_ROLES);
    expect(table.textContent).toContain(DEV_MSG.WF_COL_TRANSITIONS);

    const row0 = screen.getByTestId("developer-wf-step-row-0");
    expect(screen.getByTestId("developer-wf-step-name-0").textContent).toBe("Draft");
    expect(screen.getByTestId("developer-wf-step-desc-0").textContent).toBe("Initial draft");
    expect(screen.getByTestId("developer-wf-step-cv-0").textContent).toBe("Public (y)");
    expect(screen.getByTestId("developer-wf-step-sort-0").textContent).toBe("10");
    expect(row0.textContent).toContain("Read, Write");
    expect(row0.textContent).toContain("Author, Editor");
    expect(screen.getByTestId("developer-wf-step-transitions-0").textContent).toBe(
      "Submit, Approve",
    );
    expect(screen.getByTestId("developer-wf-step-edit-0").textContent).toBe(
      DEV_MSG.WF_STEP_EDIT,
    );

    const row1 = screen.getByTestId("developer-wf-step-row-1");
    expect(screen.getByTestId("developer-wf-step-desc-1").textContent).toBe("—");
    expect(screen.getByTestId("developer-wf-step-cv-1").textContent).toBe("Ignore (i)");
    expect(screen.getByTestId("developer-wf-step-sort-1").textContent).toBe("20");
    expect(screen.getByTestId("developer-wf-step-transitions-1").textContent).toBe("—");
    expect(row1.textContent).toContain("—");

    expect(screen.getByTestId("developer-wf-step-editor")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-step-roles")).toHaveValue("Admin");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("");
    const after = screen.getByTestId("developer-wf-step-after") as HTMLSelectElement;
    expect(after.value).toBe("Draft");
    expect(Array.from(after.options).map((o) => o.textContent)).toEqual(["Draft", "Review"]);
    const cv = screen.getByTestId("developer-wf-step-content-valid") as HTMLSelectElement;
    expect(cv.value).toBe("n");
    expect(Array.from(cv.options).map((o) => o.textContent)).toEqual([
      DEV_MSG.WF_STEP_CV_PUBLIC,
      DEV_MSG.WF_STEP_CV_DRAFT,
      DEV_MSG.WF_STEP_CV_IGNORE,
      DEV_MSG.WF_STEP_CV_UNPUBLISH,
      DEV_MSG.WF_STEP_CV_ARCHIVE,
    ]);
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
    expect(screen.getByTestId("developer-wf-step-save")).toBeDisabled();

    const roleStub = screen.getByTestId("developer-wf-role-assignment-stub");
    expect(roleStub.getAttribute("data-workflow-name")).toBe("Nightly QA Detail");
    expect(roleStub.getAttribute("data-default-workflow")).toBe("false");
  });

  it("renders the empty state and fills the insert-after option when steps arrive", async () => {
    const { rerender, props } = renderSection({ steps: [] });
    expect(screen.getByTestId("developer-wf-steps").textContent).toContain(DEV_MSG.WF_NONE);
    expect(screen.queryByTestId("developer-wf-steps-table")).toBeNull();
    expect(screen.getByTestId("developer-wf-step-editor")).toBeTruthy();
    const after = screen.getByTestId("developer-wf-step-after") as HTMLSelectElement;
    expect(after.options).toHaveLength(0);
    expect(after.value).toBe("");

    rerender(<WorkflowStepsTabSection {...props} steps={sampleSteps} />);
    await waitFor(() => {
      expect((screen.getByTestId("developer-wf-step-after") as HTMLSelectElement).value).toBe(
        "Draft",
      );
    });
    expect(screen.getByTestId("developer-wf-steps-table")).toBeTruthy();
  });

  it("maps every publishing eligibility code, unknown codes, and missing step names", () => {
    const steps: WorkflowStepSummary[] = [
      { stepName: "A", contentValidValue: "y" },
      { stepName: "B", contentValidValue: "n" },
      { stepName: "C", contentValidValue: "i" },
      { stepName: "D", contentValidValue: "u" },
      { stepName: "E", contentValidValue: "x" },
      { stepName: "F", contentValidValue: "z" },
      { stepName: "G", contentValidValue: " Y " },
      {},
    ];
    renderSection({ steps });
    expect(screen.getByTestId("developer-wf-step-cv-0").textContent).toBe("Public (y)");
    expect(screen.getByTestId("developer-wf-step-cv-1").textContent).toBe("Draft (n)");
    expect(screen.getByTestId("developer-wf-step-cv-2").textContent).toBe("Ignore (i)");
    expect(screen.getByTestId("developer-wf-step-cv-3").textContent).toBe("Unpublish (u)");
    expect(screen.getByTestId("developer-wf-step-cv-4").textContent).toBe("Archive (x)");
    expect(screen.getByTestId("developer-wf-step-cv-5").textContent).toBe("z");
    expect(screen.getByTestId("developer-wf-step-cv-6").textContent).toBe("Public (Y)");
    expect(screen.getByTestId("developer-wf-step-cv-7").textContent).toBe("—");
    expect(screen.getByTestId("developer-wf-step-name-7").textContent).toBe("—");
    expect(screen.queryByTestId("developer-wf-step-edit-7")).toBeNull();
  });

  it("creates a step with eligibility, description, roles, and sort order then reloads detail", async () => {
    const onDetailReloaded = vi.fn();
    renderSection({ onDetailReloaded });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-after"), {
      target: { value: "Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-roles"), {
      target: { value: " Editor, , Reviewer " },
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
      expect(createWorkflowStep).toHaveBeenCalledWith("Nightly QA", {
        name: "Legal Review",
        afterStep: "Review",
        roleNames: ["Editor", "Reviewer"],
        description: "Legal sign-off before publish",
        contentValidValue: "y",
        sortOrder: 40,
      });
    });
    await waitFor(() => {
      expect(getWorkflowDetail).toHaveBeenCalledWith("Nightly QA");
    });
    await waitFor(() => {
      expect(onDetailReloaded).toHaveBeenCalledWith(reloadedDetail);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-notice").textContent).toBe(
        DEV_MSG.WF_STEP_SAVED,
      );
    });
    expect(screen.getByTestId("developer-wf-step-notice").getAttribute("role")).toBe("status");
    expect(screen.getByTestId("developer-wf-step-notice").getAttribute("aria-live")).toBe(
      "polite",
    );
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("n");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
  });

  it("omits sortOrder and afterStep when they are blank on step create", async () => {
    const onDetailReloaded = vi.fn();
    renderSection({ steps: [], onDetailReloaded });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "First Step" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(createWorkflowStep).toHaveBeenCalledTimes(1);
    });
    const body = createWorkflowStep.mock.calls[0][1] as Record<string, unknown>;
    expect(body).toEqual({
      name: "First Step",
      afterStep: undefined,
      roleNames: ["Admin"],
      description: "",
      contentValidValue: "n",
    });
    expect(Object.prototype.hasOwnProperty.call(body, "sortOrder")).toBe(false);
    await waitFor(() => {
      expect(onDetailReloaded).toHaveBeenCalledWith(reloadedDetail);
    });
  });

  it("edits an existing step, pre-fills its fields, and updates via the steps endpoint", async () => {
    const onDetailReloaded = vi.fn();
    renderSection({ onDetailReloaded });
    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("Draft");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("Initial draft");
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("y");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("10");
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(
      DEV_MSG.WF_STEP_SAVE,
    );
    expect(screen.queryByTestId("developer-wf-step-after")).toBeNull();

    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Draft Renamed" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-roles"), {
      target: { value: "Admin, Editor" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-description"), {
      target: { value: "Updated draft" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-content-valid"), {
      target: { value: "u" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-sort-order"), {
      target: { value: "15" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));

    await waitFor(() => {
      expect(updateWorkflowStep).toHaveBeenCalledWith("Nightly QA", "Draft", {
        name: "Draft Renamed",
        roleNames: ["Admin", "Editor"],
        description: "Updated draft",
        contentValidValue: "u",
        sortOrder: 15,
      });
    });
    await waitFor(() => {
      expect(onDetailReloaded).toHaveBeenCalledWith(reloadedDetail);
    });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-notice").textContent).toBe(
        DEV_MSG.WF_STEP_SAVED,
      );
    });
    expect(screen.getByTestId("developer-wf-step-after")).toBeTruthy();
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
  });

  it("normalizes step eligibility case and preserves a zero sort order when editing", async () => {
    renderSection({
      steps: [{ stepName: "Review", contentValidValue: " I ", sortOrder: 0 }],
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("i");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("0");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("");
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(updateWorkflowStep).toHaveBeenCalledWith("Nightly QA", "Review", {
        name: "Review",
        roleNames: ["Admin"],
        description: "",
        contentValidValue: "i",
        sortOrder: 0,
      });
    });
  });

  it("omits sortOrder when editing a step that has no stored sort order", async () => {
    renderSection({ steps: [{ stepName: "Review" }] });
    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("n");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("");
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(updateWorkflowStep).toHaveBeenCalledTimes(1);
    });
    const body = updateWorkflowStep.mock.calls[0][2] as Record<string, unknown>;
    expect(body).toEqual({
      name: "Review",
      roleNames: ["Admin"],
      description: "",
      contentValidValue: "n",
    });
    expect(Object.prototype.hasOwnProperty.call(body, "sortOrder")).toBe(false);
  });

  it("validates step names and sort orders client-side and clears errors on edit", async () => {
    renderSection();
    const save = () => screen.getByTestId("developer-wf-step-save");
    expect(save()).toBeDisabled();
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "   " },
    });
    expect(save()).toBeDisabled();

    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "bad/name!" },
    });
    expect(save()).not.toBeDisabled();
    fireEvent.click(save());
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(
        DEV_MSG.WF_STEP_INVALID,
      );
    });
    expect(screen.getByTestId("developer-wf-step-error").getAttribute("role")).toBe("alert");
    expect(createWorkflowStep).not.toHaveBeenCalled();
    expect(updateWorkflowStep).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("developer-wf-step-description"), {
      target: { value: "clears error" },
    });
    expect(screen.queryByTestId("developer-wf-step-error")).toBeNull();

    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-sort-order"), {
      target: { value: "-1" },
    });
    fireEvent.click(save());
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(
        DEV_MSG.WF_STEP_SORT_INVALID,
      );
    });
    expect(createWorkflowStep).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("developer-wf-step-content-valid"), {
      target: { value: "x" },
    });
    expect(screen.queryByTestId("developer-wf-step-error")).toBeNull();
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("x");
  });

  it("disables the editor while saving and resets on success", async () => {
    const pending = deferred<{ workflowName?: string }>();
    createWorkflowStep.mockReturnValueOnce(pending.promise);
    const inflight = { current: false };
    const onDetailReloaded = vi.fn();
    renderSection({ inflight, onDetailReloaded });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));

    expect(inflight.current).toBe(true);
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(
      DEV_MSG.WF_STEP_SAVING,
    );
    expect(screen.getByTestId("developer-wf-step-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-after")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-roles")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-content-valid")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-description")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-sort-order")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-save")).toBeDisabled();

    pending.resolve({ workflowName: "Nightly QA" });
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-notice")).toBeTruthy();
    });
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-step-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
    expect(onDetailReloaded).toHaveBeenCalledWith(reloadedDetail);
  });

  it.each([
    [{ status: 400, statusText: "Bad Request", body: null }, DEV_MSG.WF_STEP_INVALID],
    [
      {
        status: 403,
        statusText: "Forbidden",
        body: "Packaged or default workflows cannot be modified from this surface",
      },
      DEV_MSG.WF_STEP_PACKAGED,
    ],
    [{ status: 403, statusText: "Forbidden", body: null }, DEV_MSG.WF_STEP_FORBIDDEN],
    [{ status: 500, statusText: "Internal Server Error", body: null }, DEV_MSG.WF_STEP_ERROR],
    [new Error("network down"), DEV_MSG.WF_STEP_ERROR],
    ["boom", DEV_MSG.WF_STEP_ERROR],
  ])("maps step save failure %# without claiming success", async (error, expected) => {
    createWorkflowStep.mockRejectedValueOnce(error);
    const inflight = { current: false };
    const onDetailReloaded = vi.fn();
    renderSection({ inflight, onDetailReloaded });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(expected);
    expect(screen.queryByTestId("developer-wf-step-notice")).toBeNull();
    expect(getWorkflowDetail).not.toHaveBeenCalled();
    expect(onDetailReloaded).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-step-name")).not.toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
  });

  it("shows an error and keeps drafts when the detail reload fails after a create", async () => {
    getWorkflowDetail.mockRejectedValueOnce({
      status: 500,
      statusText: "Internal Server Error",
      body: null,
    });
    const inflight = { current: false };
    const onDetailReloaded = vi.fn();
    renderSection({ inflight, onDetailReloaded });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error")).toBeTruthy();
    });
    expect(createWorkflowStep).toHaveBeenCalledTimes(1);
    expect(getWorkflowDetail).toHaveBeenCalledWith("Nightly QA");
    expect(screen.getByTestId("developer-wf-step-error").textContent).toContain(
      DEV_MSG.WF_STEP_ERROR,
    );
    expect(screen.queryByTestId("developer-wf-step-notice")).toBeNull();
    expect(onDetailReloaded).not.toHaveBeenCalled();
    expect(inflight.current).toBe(false);
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("Legal Review");
    expect(screen.getByTestId("developer-wf-step-name")).not.toBeDisabled();
  });

  it("disables editor controls when fieldsLocked is set even after choosing a step to edit", () => {
    renderSection({ fieldsLocked: true });
    expect(screen.getByTestId("developer-wf-step-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-after")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-roles")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-content-valid")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-description")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-sort-order")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-save")).toBeDisabled();

    fireEvent.click(screen.getByTestId("developer-wf-step-edit-0"));
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("Draft");
    expect(screen.getByTestId("developer-wf-step-name")).toBeDisabled();
    expect(screen.getByTestId("developer-wf-step-save")).toBeDisabled();
  });

  it("blocks saving while another detail save is in flight", () => {
    const inflight = { current: true };
    renderSection({ inflight });
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    expect(createWorkflowStep).not.toHaveBeenCalled();
    expect(screen.queryByTestId("developer-wf-step-error")).toBeNull();
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
    expect(inflight.current).toBe(true);
  });

  it("resets drafts, editing state, and messages when cancelToken increments", async () => {
    const { rerender, props } = renderSection();
    fireEvent.change(screen.getByTestId("developer-wf-step-name"), {
      target: { value: "Legal Review" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-roles"), {
      target: { value: "Editor" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-content-valid"), {
      target: { value: "y" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-description"), {
      target: { value: "Draft text" },
    });
    fireEvent.change(screen.getByTestId("developer-wf-step-sort-order"), {
      target: { value: "-1" },
    });
    fireEvent.click(screen.getByTestId("developer-wf-step-save"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-wf-step-error")).toBeTruthy();
    });

    rerender(<WorkflowStepsTabSection {...props} cancelToken={1} />);
    await waitFor(() => {
      expect(screen.queryByTestId("developer-wf-step-error")).toBeNull();
    });
    expect(screen.getByTestId("developer-wf-step-name")).toHaveValue("");
    expect(screen.getByTestId("developer-wf-step-roles")).toHaveValue("Admin");
    expect(screen.getByTestId("developer-wf-step-content-valid")).toHaveValue("n");
    expect(screen.getByTestId("developer-wf-step-description")).toHaveValue("");
    expect((screen.getByTestId("developer-wf-step-sort-order") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("developer-wf-step-after") as HTMLSelectElement).value).toBe(
      "Draft",
    );
    expect(screen.queryByTestId("developer-wf-step-notice")).toBeNull();
    expect(screen.getByTestId("developer-wf-step-save").textContent).toBe(DEV_MSG.WF_STEP_ADD);
  });
});
