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

import { fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorkflowDef } from "../../../main/ts/api/developer/types";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { WorkflowCatalogTable } from "../../../main/ts/developer/WorkflowCatalogTable";

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const workflows: WorkflowDef[] = [
  {
    workflowName: "Nightly QA",
    workflowDescription: "QA flow",
    defaultWorkflow: true,
    workflowSteps: [{ stepName: "Draft" }, { stepName: "Review" }],
  },
  {
    workflowName: "  Spaced Name  ",
    workflowDescription: "",
    defaultWorkflow: false,
    workflowSteps: [],
  },
  {},
];

describe("WorkflowCatalogTable", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders headers, populated rows, default flag, and step counts with empty fallbacks", () => {
    render(
      <WorkflowCatalogTable
        workflows={workflows}
        onOpen={vi.fn()}
        onCopy={vi.fn()}
      />,
    );
    const table = screen.getByTestId("developer-wf-table");
    expect(table.tagName).toBe("TABLE");
    const headers = Array.from(table.querySelectorAll("thead th")).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual([
      DEV_MSG.WF_COL_NAME,
      DEV_MSG.WF_COL_DESC,
      DEV_MSG.WF_COL_DEFAULT,
      DEV_MSG.WF_COL_STEPS,
    ]);

    const row0 = screen.getByTestId("developer-wf-row-0");
    const open0 = within(row0).getByTestId("developer-wf-open");
    expect(open0.textContent).toBe("Nightly QA");
    expect(open0.getAttribute("data-wf-name")).toBe("Nightly QA");
    expect(open0.getAttribute("aria-label")).toBe("Open Nightly QA");
    const copy0 = within(row0).getByTestId("developer-wf-copy");
    expect(copy0.textContent).toBe(DEV_MSG.WF_COPY);
    expect(copy0.getAttribute("data-wf-name")).toBe("Nightly QA");
    expect(copy0.getAttribute("aria-label")).toBe("Copy Nightly QA");
    expect(row0.textContent).toContain("QA flow");
    expect(row0.textContent).toContain(DEV_MSG.WF_YES);
    expect(row0.textContent).toContain("2");

    const row1 = screen.getByTestId("developer-wf-row-1");
    const open1 = within(row1).getByTestId("developer-wf-open");
    expect(open1.textContent).toBe("Spaced Name");
    expect(open1.getAttribute("data-wf-name")).toBe("Spaced Name");
    expect(open1.getAttribute("aria-label")).toBe("Open Spaced Name");
    expect(row1.textContent).toContain("—");
    expect(within(row1).getByTestId("developer-wf-copy").getAttribute("aria-label")).toBe(
      "Copy Spaced Name",
    );

    const row2 = screen.getByTestId("developer-wf-row-2");
    expect(within(row2).getByTestId("developer-wf-open").textContent).toBe("");
    expect(within(row2).getByTestId("developer-wf-open").getAttribute("data-wf-name")).toBe(
      "",
    );
    expect(row2.textContent).toContain("—");
  });

  it("invokes open and copy callbacks once and stops button clicks bubbling to the row", () => {
    const onOpen = vi.fn();
    const onCopy = vi.fn();
    render(
      <WorkflowCatalogTable
        workflows={[workflows[0]]}
        onOpen={onOpen}
        onCopy={onCopy}
      />,
    );
    const row = screen.getByTestId("developer-wf-row-0");
    fireEvent.click(within(row).getByTestId("developer-wf-open"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenLastCalledWith("Nightly QA");
    expect(onCopy).not.toHaveBeenCalled();

    fireEvent.click(within(row).getByTestId("developer-wf-copy"));
    expect(onCopy).toHaveBeenCalledTimes(1);
    expect(onCopy).toHaveBeenLastCalledWith("Nightly QA");
    expect(onOpen).toHaveBeenCalledTimes(1);

    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith("Nightly QA");
  });

  it("supports keyboard activation on clickable catalog rows", () => {
    const onOpen = vi.fn();
    render(
      <WorkflowCatalogTable
        workflows={[workflows[1]]}
        onOpen={onOpen}
        onCopy={vi.fn()}
      />,
    );
    const row = screen.getByTestId("developer-wf-row-0");
    expect(row.getAttribute("role")).toBe("button");
    expect(row.tabIndex).toBe(0);
    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenNthCalledWith(1, "Spaced Name");
    expect(onOpen).toHaveBeenNthCalledWith(2, "Spaced Name");
  });

  it("renders an empty table when there are no workflows", () => {
    render(<WorkflowCatalogTable workflows={[]} onOpen={vi.fn()} onCopy={vi.fn()} />);
    const table = screen.getByTestId("developer-wf-table");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(screen.queryAllByTestId(/developer-wf-row-/)).toHaveLength(0);
    expect(screen.queryAllByTestId("developer-wf-open")).toHaveLength(0);
    expect(screen.queryAllByTestId("developer-wf-copy")).toHaveLength(0);
    expect(table.querySelectorAll("thead th")).toHaveLength(4);
  });
});
