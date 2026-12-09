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
import type {
  ItemStateTransition,
  ItemWorkflowChoices,
} from "../../../main/ts/api/contentExplorer/itemWorkflowApi";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 2,
  fields: [{ name: "sys_title", value: "Home" }],
};

const draftTransitions: ItemStateTransition = {
  stateName: "Draft",
  transitionTriggers: ["Submit", "Reject"],
};

const reviewTransitions: ItemStateTransition = {
  stateName: "Review",
  transitionTriggers: ["Approve"],
};

const choices: ItemWorkflowChoices = {
  currentWorkflowId: "4",
  choices: [{ id: "4", name: "Local" }],
};

function renderHost({
  runTransition,
  loadTransitions,
}: {
  runTransition?: (
    itemId: string,
    trigger: string,
    comment?: string,
    adhocAssignees?: readonly string[],
  ) => Promise<unknown>;
  loadTransitions?: (itemId: string) => Promise<ItemStateTransition>;
}) {
  render(
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue({
                checkOutUser: "admin",
                currentUser: "admin",
              })}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => ({ fields: [] })}
              loadTransitions={
                loadTransitions ?? (async () => ({ ...draftTransitions }))
              }
              loadWorkflowChoices={async () => ({ ...choices })}
              runTransition={
                runTransition ?? vi.fn().mockResolvedValue({ itemId: "42" })
              }
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function openWorkflow(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
  });
}

function commentBox(): HTMLElement {
  return screen.getByTestId("editor-workflow-comment");
}

describe("EditorHost workflow transition actions with comments (#7963)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("lists the loaded triggers with the current state; unlisted triggers have no button", async () => {
    renderHost({});
    await openWorkflow();
    expect(
      screen.getByTestId("editor-workflow-trigger-Reject"),
    ).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(
      /draft/i,
    );
    // Allowlist gate: a trigger the server did not list never renders.
    expect(screen.queryByTestId("editor-workflow-trigger-Approve")).toBeNull();
  });

  it("Submit with a comment runs the transition and reloads the workflow state", async () => {
    const runTransition = vi.fn().mockResolvedValue({ itemId: "42" });
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ ...draftTransitions })
      .mockResolvedValue({ ...reviewTransitions });
    renderHost({ runTransition, loadTransitions });
    await openWorkflow();
    fireEvent.change(commentBox(), { target: { value: "ready" } });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
    expect(runTransition).toHaveBeenCalledWith("42", "Submit", "ready");
    // The transition re-checkouts and reloads getTransitions: the panel now
    // shows the post-transition state and triggers.
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(
        /review/i,
      );
    });
    expect(
      screen.queryByTestId("editor-workflow-trigger-Submit"),
    ).toBeNull();
    expect(
      screen.getByTestId("editor-workflow-trigger-Approve"),
    ).toBeTruthy();
    // Success clears the comment and the error.
    expect((commentBox() as HTMLTextAreaElement).value).toBe("");
    expect(screen.queryByTestId("editor-workflow-error")).toBeNull();
  });

  it("HTTP 400 shows the rejected error and does not claim success", async () => {
    const runTransition = vi
      .fn()
      .mockRejectedValue({ status: 400, statusText: "Bad Request", body: {} });
    renderHost({ runTransition });
    await openWorkflow();
    fireEvent.change(commentBox(), { target: { value: "ready" } });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
      /rejected/i,
    );
    expect(runTransition).toHaveBeenCalledTimes(1);
    // Failure claims nothing: the persistently-mounted result region stays
    // empty (#7134) and the state is unchanged.
    expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(
      /draft/i,
    );
  });

  it("HTTP 403 shows the not-allowed error and does not claim success", async () => {
    const runTransition = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden", body: {} });
    renderHost({ runTransition });
    await openWorkflow();
    fireEvent.change(commentBox(), { target: { value: "ready" } });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
      /not allowed/i,
    );
    expect(runTransition).toHaveBeenCalledTimes(1);
    // Failure claims nothing: the persistently-mounted result region stays
    // empty (#7134) and the state is unchanged.
    expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(
      /draft/i,
    );
  });
});
