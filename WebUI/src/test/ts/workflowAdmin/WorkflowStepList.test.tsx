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
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  formatAdminStepEligibility,
  WorkflowStepList,
  type WorkflowStep,
} from "../../../main/ts/workflowAdmin/workflow/WorkflowStepList";
import { message } from "../../../main/ts/i18n/message";
import { WF_ADMIN_MSG } from "../../../main/ts/workflowAdmin/messages";

const ROLES = ["Author", "Editor"];

function renderList(steps: WorkflowStep[], onChange = vi.fn()) {
  render(<WorkflowStepList steps={steps} availableRoles={ROLES} onChange={onChange} />);
  return onChange;
}

describe("WorkflowStepList #8401 fields (#8544)", () => {
  it("labels the step reorder controls from the message catalog (#8846)", () => {
    renderList([
      { name: "Draft", roleNames: [], position: 0, contentValidValue: "n", sortOrder: 1 },
      { name: "Review", roleNames: ["Editor"], position: 1, contentValidValue: "y", sortOrder: 2 },
    ]);
    const up = screen.getAllByLabelText(message(WF_ADMIN_MSG.MOVE_UP));
    const down = screen.getAllByLabelText(message(WF_ADMIN_MSG.MOVE_DOWN));
    expect(up).toHaveLength(2);
    expect(down).toHaveLength(2);
    expect(up[0].getAttribute("aria-label")).toBe("Move Up");
    expect(down[0].getAttribute("aria-label")).toBe("Move Down");
  });

  it("displays description, publishing eligibility and sort order columns", () => {
    renderList([
      {
        name: "Review",
        roleNames: ["Editor"],
        position: 0,
        description: "Editor review",
        contentValidValue: "y",
        sortOrder: 42,
      },
    ]);
    expect(screen.getByTestId("step-desc-0").textContent).toBe("Editor review");
    expect(screen.getByTestId("step-cv-0").textContent).toBe("Public (y)");
    expect(screen.getByTestId("step-sort-0").textContent).toBe("42");
  });

  it("formatAdminStepEligibility labels every code and falls back to raw code", () => {
    const base = { name: "S", roleNames: [], position: 0 };
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "y" })).toBe("Public (y)");
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "n" })).toBe("Draft (n)");
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "i" })).toBe("Ignore (i)");
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "u" })).toBe("Unpublish (u)");
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "x" })).toBe("Archive (x)");
    expect(formatAdminStepEligibility({ ...base, contentValidValue: "z" })).toBe("z");
    expect(formatAdminStepEligibility({ ...base })).toBe("");
  });

  it("edit dialog prefills stored fields and saves them back", () => {
    const onChange = renderList([
      {
        name: "Review",
        roleNames: ["Editor"],
        position: 0,
        description: "Editor review",
        contentValidValue: "y",
        sortOrder: 42,
      },
    ]);

    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    expect(screen.getByTestId("step-description-input")).toHaveProperty("value", "Editor review");
    expect(screen.getByTestId("step-content-valid-select")).toHaveProperty("value", "y");
    expect(screen.getByTestId("step-sort-order-input")).toHaveProperty("value", "42");

    fireEvent.change(screen.getByTestId("step-description-input"), {
      target: { value: "Final review" },
    });
    fireEvent.change(screen.getByTestId("step-content-valid-select"), {
      target: { value: "x" },
    });
    fireEvent.change(screen.getByTestId("step-sort-order-input"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));

    expect(onChange).toHaveBeenCalledWith([
      {
        name: "Review",
        originalName: "Review",
        roleNames: ["Editor"],
        position: 0,
        description: "Final review",
        contentValidValue: "x",
        sortOrder: 7,
      },
    ]);
  });

  it("retains the loaded step identity when the edit renames the step (#8544 Erlang BLOCK)", () => {
    const onChange = renderList([
      {
        name: "Review",
        originalName: "Review",
        roleNames: ["Editor"],
        position: 0,
        description: "Editor review",
        contentValidValue: "y",
        sortOrder: 42,
      },
    ]);

    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    fireEvent.change(screen.getByTestId("step-name-input"), {
      target: { value: "Legal Review" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));

    expect(onChange).toHaveBeenCalledWith([
      {
        name: "Legal Review",
        originalName: "Review",
        roleNames: ["Editor"],
        position: 0,
        description: "Editor review",
        contentValidValue: "y",
        sortOrder: 42,
      },
    ]);
  });

  it("add dialog defaults eligibility to Draft and sort to next position", () => {
    const onChange = renderList([]);
    fireEvent.click(screen.getByTestId("add-step-button"));
    fireEvent.change(screen.getByTestId("step-name-input"), { target: { value: "Draft" } });
    fireEvent.change(screen.getByTestId("step-description-input"), {
      target: { value: "Start" },
    });
    expect(screen.getByTestId("step-content-valid-select")).toHaveProperty("value", "n");
    expect(screen.getByTestId("step-sort-order-input")).toHaveProperty("value", "1");
    fireEvent.click(screen.getByTestId("save-step-button"));

    expect(onChange).toHaveBeenCalledWith([
      {
        name: "Draft",
        roleNames: [],
        position: 1,
        description: "Start",
        contentValidValue: "n",
        sortOrder: 1,
      },
    ]);
  });

  it("blocks saving with an invalid sort order and shows the error", () => {
    const onChange = renderList([
      { name: "Review", roleNames: [], position: 0, contentValidValue: "n", sortOrder: 42 },
    ]);
    fireEvent.click(screen.getByText("Edit", { selector: "button" }));
    fireEvent.change(screen.getByTestId("step-sort-order-input"), {
      target: { value: "-5" },
    });
    fireEvent.click(screen.getByTestId("save-step-button"));

    expect(screen.getByTestId("step-edit-error").textContent).toContain(
      "Sort order must be a whole number",
    );
    expect(onChange).not.toHaveBeenCalled();
  });
});
