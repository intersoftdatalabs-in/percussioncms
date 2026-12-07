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
import { MemoryRouter, Route, Routes, createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import type {
  ItemAssignees,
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
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
  ],
};

const transitions: ItemStateTransition = {
  stateName: "Draft",
  transitionTriggers: ["Approve"],
};

const choices: ItemWorkflowChoices = {
  currentWorkflowId: "4",
  choices: [{ id: "4", name: "Local" }],
};

function renderHost({
  mode = "edit",
  loadAssignees,
  delegateAssignees,
}: {
  mode?: string;
  loadAssignees?: (id: string) => Promise<ItemAssignees>;
  delegateAssignees?: (id: string, assignees: readonly string[]) => Promise<ItemAssignees>;
}) {
  render(
    <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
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
              loadTransitions={vi.fn().mockResolvedValue({ ...transitions })}
              loadWorkflowChoices={vi.fn().mockResolvedValue({ ...choices })}
              loadAssignees={
                loadAssignees ?? (async () => ({ itemId: "42", assignees: ["alice"] }))
              }
              delegateAssignees={delegateAssignees}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function openDelegation(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-delegation-toggle")).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId("editor-delegation-toggle"));
  await waitFor(() => {
    expect(screen.getByTestId("editor-workflow-delegation")).toBeTruthy();
  });
}

function addName(name: string): void {
  fireEvent.change(screen.getByTestId("editor-workflow-delegation-input"), {
    target: { value: name },
  });
  fireEvent.click(screen.getByTestId("editor-workflow-delegation-add"));
}

describe("EditorHost delegation save/reload (#7811)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("save posts the draft and reloads the persisted assignees", async () => {
    let server = ["alice"];
    const loadAssignees = vi.fn().mockImplementation(async () => ({
      itemId: "42",
      assignees: [...server],
    }));
    const delegateAssignees = vi.fn().mockImplementation(async (_id, names) => {
      server = [...names];
      return { itemId: "42", assignees: [...server] };
    });
    renderHost({ loadAssignees, delegateAssignees });
    await openDelegation();
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice/,
    );
    addName("bob");
    expect(
      screen.getByTestId("editor-workflow-delegation-assignee-bob"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-saved")).toBeTruthy();
    });
    expect(delegateAssignees).toHaveBeenCalledWith("42", ["alice", "bob"]);
    // The save reloads the persisted names from the server — the notice
    // names the save, and the current row shows both assignees.
    await waitFor(() => {
      expect(loadAssignees.mock.calls.length).toBeGreaterThan(1);
    });
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice, bob/,
    );
  });

  it("cancel sends nothing and restores the loaded draft", async () => {
    const delegateAssignees = vi.fn();
    renderHost({ delegateAssignees });
    await openDelegation();
    addName("bob");
    expect(
      screen.getByTestId("editor-workflow-delegation-assignee-bob"),
    ).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-cancel"));
    expect(delegateAssignees).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-workflow-delegation-assignee-bob")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice/,
    );
  });

  it.each([400, 403, 409])(
    "HTTP %i keeps the draft and shows an error, never the saved notice",
    async (status) => {
      const delegateAssignees = vi
        .fn()
        .mockRejectedValue({ status, message: "rejected" });
      renderHost({ delegateAssignees });
      await openDelegation();
      addName("bob");
      fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-delegation-error")).toBeTruthy();
      });
      expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
      // The draft survives the failure so the author can fix and retry.
      expect(
        screen.getByTestId("editor-workflow-delegation-assignee-bob"),
      ).toBeTruthy();
      expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
        /alice/,
      );
    },
  );

  it("refuses a NUL name before any request", async () => {
    const delegateAssignees = vi.fn();
    renderHost({ delegateAssignees });
    await openDelegation();
    addName("a\u0000b");
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-error")).toBeTruthy();
    });
    expect(delegateAssignees).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
  });

  it("an unchanged draft sends no request", async () => {
    const delegateAssignees = vi.fn();
    renderHost({ delegateAssignees });
    await openDelegation();
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-current")).toBeTruthy();
    });
    expect(delegateAssignees).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-error")).toBeNull();
  });

  it("a delegation load failure shows a retry notice, and retry renders the names", async () => {
    const loadAssignees = vi
      .fn()
      .mockRejectedValueOnce({ status: 500, message: "boom" })
      .mockResolvedValue({ itemId: "42", assignees: ["alice"] });
    renderHost({ loadAssignees });
    await openDelegation();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-load-error")).toBeTruthy();
    });
    // A failed load is not mistaken for "nobody assigned".
    expect(screen.queryByTestId("editor-workflow-delegation-current")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-retry-delegation-load"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-current")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice/,
    );
    expect(screen.queryByTestId("editor-workflow-delegation-load-error")).toBeNull();
  });

  it("keeps the saved notice when the post-save reload loses read access", async () => {
    // Delegating away your own assignment: the POST succeeds, but the reload
    // GET is refused. The section keeps the persisted POST names with the
    // saved notice instead of swapping in the load error.
    const loadAssignees = vi
      .fn()
      .mockResolvedValueOnce({ itemId: "42", assignees: [] })
      .mockRejectedValueOnce({ status: 403, message: "rejected" });
    const delegateAssignees = vi
      .fn()
      .mockResolvedValue({ itemId: "42", assignees: ["bob"] });
    renderHost({ loadAssignees, delegateAssignees });
    await openDelegation();
    addName("bob");
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-saved")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /bob/,
    );
    expect(screen.queryByTestId("editor-workflow-delegation-load-error")).toBeNull();
  });

  it("stays closed until the toggle opens it, and closing keeps the draft", async () => {
    const loadAssignees = vi
      .fn()
      .mockResolvedValue({ itemId: "42", assignees: ["alice"] });
    const delegateAssignees = vi.fn();
    renderHost({ loadAssignees, delegateAssignees });
    await waitFor(() => {
      expect(screen.getByTestId("editor-delegation-toggle")).toBeTruthy();
    });
    // Closed: no assignee request fires on editor load.
    expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    expect(loadAssignees).not.toHaveBeenCalled();
    await openDelegation();
    expect(loadAssignees).toHaveBeenCalledTimes(1);
    addName("bob");
    // Closing keeps the staged draft without saving.
    fireEvent.click(screen.getByTestId("editor-delegation-toggle"));
    expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    expect(delegateAssignees).not.toHaveBeenCalled();
    // Reopening reloads the persisted names.
    await openDelegation();
    expect(loadAssignees).toHaveBeenCalledTimes(2);
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice/,
    );
  });

  it("view mode shows no delegation toggle and loads nothing", async () => {
    const loadAssignees = vi.fn();
    renderHost({ mode: "view", loadAssignees });
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-delegation-toggle")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    expect(loadAssignees).not.toHaveBeenCalled();
  });

  it("disables editing while the persisted list is still loading", async () => {
    let resolveLoad: ((value: ItemAssignees) => void) | undefined;
    const loadAssignees = vi
      .fn()
      .mockImplementation(
        () =>
          new Promise<ItemAssignees>((resolve) => {
            resolveLoad = resolve;
          }),
      );
    renderHost({ loadAssignees });
    await openDelegation();
    // The panel renders immediately, but the controls stay disabled until
    // the persisted list resolves so a staged draft cannot race the load.
    expect(screen.getByTestId("editor-workflow-delegation-input")).toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-save")).toBeDisabled();
    resolveLoad?.({ itemId: "42", assignees: ["alice"] });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-current")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-delegation-input")).not.toBeDisabled();
    expect(screen.getByTestId("editor-workflow-delegation-save")).not.toBeDisabled();
  });

  it("switching items closes the panel and clears the staged draft", async () => {
    const loadAssignees = vi
      .fn()
      .mockImplementation(async (id: string) => ({ itemId: id, assignees: ["alice"] }));
    const router = createMemoryRouter(
      [
        {
          path: "/editor",
          element: (
            <EditorHost
              checkout={vi.fn().mockResolvedValue({
                checkOutUser: "admin",
                currentUser: "admin",
              })}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => ({ fields: [] })}
              loadTransitions={vi.fn().mockResolvedValue({ ...transitions })}
              loadWorkflowChoices={vi.fn().mockResolvedValue({ ...choices })}
              loadAssignees={loadAssignees}
            />
          ),
        },
      ],
      { initialEntries: ["/editor?contentId=42&mode=edit"] },
    );
    render(<RouterProvider router={router} />);
    await openDelegation();
    addName("bob");
    expect(
      screen.getByTestId("editor-workflow-delegation-assignee-bob"),
    ).toBeTruthy();
    await router.navigate("/editor?contentId=43&mode=edit");
    // The panel closes and the staged draft is gone — reopening loads the
    // new item's persisted delegation instead of the stale draft.
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    });
    expect(screen.getByTestId("editor-delegation-toggle")).toHaveAttribute(
      "aria-expanded",
      "false",
    );
    await openDelegation();
    expect(loadAssignees).toHaveBeenLastCalledWith("43");
    expect(screen.queryByTestId("editor-workflow-delegation-assignee-bob")).toBeNull();
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /alice/,
    );
  });

  it("discards a rejected save that lands after switching items", async () => {
    let rejectSave: ((reason: unknown) => void) | undefined;
    const loadAssignees = vi
      .fn()
      .mockImplementation((id: string) => Promise.resolve({ itemId: id, assignees: [] }));
    const delegateAssignees = vi.fn().mockImplementation(
      () =>
        new Promise<ItemAssignees>((_resolve, reject) => {
          rejectSave = reject;
        }),
    );
    const router = createMemoryRouter(
      [
        {
          path: "/editor",
          element: (
            <EditorHost
              checkout={vi.fn().mockResolvedValue({
                checkOutUser: "admin",
                currentUser: "admin",
              })}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => ({ fields: [] })}
              loadTransitions={vi.fn().mockResolvedValue({ ...transitions })}
              loadWorkflowChoices={vi.fn().mockResolvedValue({ ...choices })}
              loadAssignees={loadAssignees}
              delegateAssignees={delegateAssignees}
            />
          ),
        },
      ],
      { initialEntries: ["/editor?contentId=42&mode=edit"] },
    );
    render(<RouterProvider router={router} />);
    await openDelegation();
    addName("bob");
    fireEvent.click(screen.getByTestId("editor-workflow-delegation-save"));
    // Navigate before item 42's save settles, then reject it: the new
    // item's panel must stay clean — no error from the previous item.
    await router.navigate("/editor?contentId=43&mode=edit");
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    });
    rejectSave?.({ status: 403, message: "rejected" });
    await openDelegation();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-current")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow-delegation-error")).toBeNull();
    expect(screen.queryByTestId("editor-workflow-delegation-saved")).toBeNull();
  });

  it("discards a pending load that resolves after switching items", async () => {
    let resolve42: ((value: ItemAssignees) => void) | undefined;
    let resolve43: ((value: ItemAssignees) => void) | undefined;
    const loadAssignees = vi.fn().mockImplementation(
      (id: string) =>
        new Promise<ItemAssignees>((resolve) => {
          if (id === "42") {
            resolve42 = resolve;
          } else {
            resolve43 = resolve;
          }
        }),
    );
    const router = createMemoryRouter(
      [
        {
          path: "/editor",
          element: (
            <EditorHost
              checkout={vi.fn().mockResolvedValue({
                checkOutUser: "admin",
                currentUser: "admin",
              })}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={async () => ({ fields: [] })}
              loadTransitions={vi.fn().mockResolvedValue({ ...transitions })}
              loadWorkflowChoices={vi.fn().mockResolvedValue({ ...choices })}
              loadAssignees={loadAssignees}
            />
          ),
        },
      ],
      { initialEntries: ["/editor?contentId=42&mode=edit"] },
    );
    render(<RouterProvider router={router} />);
    await openDelegation();
    // Navigate before item 42's load resolves, then resolve it late: the
    // stale response must not populate the new item's section.
    await router.navigate("/editor?contentId=43&mode=edit");
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-delegation")).toBeNull();
    });
    // The stale item-42 response resolves after the switch: it is discarded and must
    // neither populate names nor clear item 43's loading flag.
    resolve42?.({ itemId: "42", assignees: ["alice"] });
    await openDelegation();
    expect(screen.getByTestId("editor-workflow-delegation-input")).toBeDisabled();
    resolve43?.({ itemId: "43", assignees: ["carol"] });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-delegation-current")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-delegation-current").textContent).toMatch(
      /carol/,
    );
    expect(screen.queryByTestId("editor-workflow-delegation-assignee-alice")).toBeNull();
    expect(screen.getByTestId("editor-workflow-delegation-input")).not.toBeDisabled();
  });
});
