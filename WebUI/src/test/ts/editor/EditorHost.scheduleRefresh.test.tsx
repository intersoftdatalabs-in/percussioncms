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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

/**
 * Post-schedule workflow/checkout/revision refresh (#9212, parent #4530):
 * {@code setitemdates} auto-approves schedulable items, so after a Set or
 * Clear the host must refresh workflow transitions and merge the refreshed
 * checkout owner + tip revision while preserving the unsaved draft, block
 * Content saves until the refresh settles, and offer a retry on failure.
 * Mirrors the AssemblyHost cases from #9196.
 */

const loadedFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 3,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
  ],
};

/** Server state after the auto-approve check-in: checked in, tip advanced. */
const refreshedFields: ItemEditorFields = {
  ...loadedFields,
  checkoutUser: "",
  revision: 5,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
  ],
};

const STORED = {
  itemId: "42",
  startDate: "09/18/2026 09:00 am",
  endDate: "09/19/2026 10:00 am",
  comments: "",
};

/**
 * Stable-identity default seams: the host's load effect depends on these
 * props, so inline arrows would rerun the load on every render and consume
 * the per-test {@code mockResolvedValueOnce} chains. The checkout seam must
 * resolve a lock held by the session user or {@code canEdit} stays false
 * (no Save button / workflow panel renders).
 */
const stableCheckout = async () => ({
  checkOutUser: "admin",
  currentUser: "admin",
});
const stableLoadType = async () => ({
  fields: [
    { name: "sys_title", label: "Title", readOnly: false },
    { name: "displaytitle", label: "Display title", readOnly: false },
  ],
});
const stableLoadWorkflowChoices = async () => ({ choices: [] });

function renderHost(extra: Partial<React.ComponentProps<typeof EditorHost>>) {
  return render(
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={stableCheckout}
              loadType={stableLoadType}
              loadWorkflowChoices={stableLoadWorkflowChoices}
              {...extra}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function openForm(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-form")).toBeTruthy();
  });
}

function statefulSchedule() {
  let stored = { ...STORED };
  return {
    loadScheduleDates: vi.fn(async () => ({ ...stored })),
    saveScheduleDates: vi.fn(async (dates: typeof STORED) => {
      stored = { ...dates };
    }),
  };
}

async function setScheduleViaDialog(): Promise<void> {
  fireEvent.click(screen.getByTestId("editor-schedule"));
  await waitFor(() => {
    expect(screen.getByTestId("explorer-schedule-dialog")).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId("explorer-schedule-save"));
}

async function clearScheduleViaDialog(): Promise<void> {
  fireEvent.click(screen.getByTestId("editor-clear-schedule"));
  await waitFor(() => {
    expect(screen.getByTestId("editor-clear-schedule-confirm")).toBeTruthy();
  });
  fireEvent.click(screen.getByTestId("editor-clear-schedule-confirm"));
}

describe("EditorHost post-schedule refresh (#9212)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("refreshes workflow, checkout, and revision after Set and Clear while preserving the dirty draft", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    // The check-out re-read consumes a second transitions read per write
    // (#9212 Codex P1): Draft (load) -> Live, Live (Set read + re-read)
    // -> Archived, Archived (Clear read + re-read).
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: ["Approve"] })
      .mockResolvedValueOnce({ stateName: "Live", transitionTriggers: ["Unapprove"] })
      .mockResolvedValueOnce({ stateName: "Live", transitionTriggers: ["Unapprove"] })
      .mockResolvedValue({ stateName: "Archived", transitionTriggers: [] });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const checkout = vi
      .fn()
      .mockResolvedValue({ checkOutUser: "admin", currentUser: "admin" });
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadTransitions,
      loadFields,
      checkout,
    });
    await openForm();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Draft",
      );
    });
    expect(screen.getByTestId("editor-checkout-user").textContent).toContain(
      "admin",
    );
    expect(screen.getByTestId("editor-revision").textContent).toContain("3");

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Draft survives scheduling" },
    });

    // Set: setitemdates auto-approves and checks the item in server-side.
    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Live",
      );
    });
    // Load check-out + the refresh re-check-out before the re-read (#9212 P1).
    expect(checkout).toHaveBeenCalledTimes(2);
    expect(loadTransitions).toHaveBeenCalledTimes(3);
    // The auto-approve checked the item in; the refresh re-checks it out to
    // the session user (the transition-handler recovery), so the header lock
    // is truthful and editing stays enabled on the new revision.
    expect(screen.getByTestId("editor-checkout-user").textContent).toContain(
      "admin",
    );
    expect(screen.getByTestId("editor-revision").textContent).toContain("5");
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft survives scheduling");

    // Clear refreshes the same chrome again.
    await clearScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-clear-schedule-done")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Archived",
      );
    });
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft survives scheduling");
  });

  it("merges the refreshed tip revision and rebases untouched fields so the next Content save uses the new token", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    const rebasedFields: ItemEditorFields = {
      ...refreshedFields,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Other author title" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(rebasedFields);
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 6 }),
    );
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadFields,
      saveFields,
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
    });
    await openForm();
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Local edit" },
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
    });
    // Untouched field adopts the refreshed server value; local draft survives.
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-displaytitle") as HTMLInputElement)
          .value,
      ).toBe("Other author title");
    });
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Local edit");

    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const body = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(body.revision).toBe(5);
    expect(body.fields.find((field) => field.name === "sys_title")?.value).toBe(
      "Local edit",
    );
    expect(
      body.fields.find((field) => field.name === "displaytitle")?.value,
    ).toBe("Other author title");
  });

  it("keeps Content Save disabled until the post-schedule refresh settles", async () => {
    // Every post-load read stays pending until the test resolves it; the
    // refresh reads twice when the auto-approve check-in is re-checked out
    // (#9212 Codex P1), so resolvers accumulate per read round.
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({ stateName: "Draft", transitionTriggers: [] });
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    renderHost({ loadScheduleDates, saveScheduleDates, loadTransitions, loadFields });
    await openForm();
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Draft during refresh" },
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
      ).toBe(true);
    });
    expect(screen.queryByTestId("editor-schedule-done")).toBeNull();

    // First read round resolves with the checked-in payload, which triggers
    // the re-check-out and a second read round; resolve that round too
    // before the done notice (and Save) may resume.
    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(pendingStates).toHaveLength(2);
      expect(pendingFields).toHaveLength(2);
    });
    expect(screen.queryByTestId("editor-schedule-done")).toBeNull();
    await act(async () => {
      pendingStates[1]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[1]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft during refresh");
  });

  it("surfaces a failed post-schedule refresh and retries while keeping the draft", async () => {
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: [] })
      .mockRejectedValueOnce(new Error("transitions down"))
      .mockResolvedValue({ stateName: "Live", transitionTriggers: [] });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockRejectedValueOnce(new Error("fields down"))
      .mockResolvedValue({ ...refreshedFields, revision: 7 });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    renderHost({ loadScheduleDates, saveScheduleDates, loadTransitions, loadFields });
    await openForm();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Draft",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Keep me" },
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-refresh-error")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Keep me");

    fireEvent.click(screen.getByTestId("editor-schedule-refresh-retry"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-schedule-refresh-error")).toBeNull();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
      "Live",
    );
    expect(screen.getByTestId("editor-revision").textContent).toContain("7");
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Keep me");
  });

  it("preserves an unsaved page-template choice across the post-schedule refresh", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 6 }),
    );
    const changeTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadFields,
      saveFields,
      changeTemplate,
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "displaytitle", label: "Display title", readOnly: false },
        ],
        allowedTemplates: [{ name: "t1" }, { name: "t2" }],
      }),
    });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });

    // Replacing the payload on refresh must not silently discard t2.
    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t2");

    // The preserved choice still syncs on the next Content save, which
    // submits the refreshed revision token.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(changeTemplate).toHaveBeenCalledWith("42", "t2");
    });
    const body = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(body.revision).toBe(5);
  });

  it("disables header schedule actions while a refresh retry is pending", async () => {
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({ stateName: "Draft", transitionTriggers: [] });
      }
      if (transitionsCalls === 2) {
        return Promise.reject(new Error("transitions down"));
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      if (fieldsCalls === 2) {
        return Promise.reject(new Error("fields down"));
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    renderHost({ loadScheduleDates, saveScheduleDates, loadTransitions, loadFields });
    await openForm();

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-refresh-error")).toBeTruthy();
    });

    // Retry starts a refresh; a second schedule write must not be able to
    // start (and later overwrite) it via the header buttons.
    fireEvent.click(screen.getByTestId("editor-schedule-refresh-retry"));
    await waitFor(() => {
      expect(pendingStates).toHaveLength(1);
      expect(pendingFields).toHaveLength(1);
    });
    expect(
      (screen.getByTestId("editor-schedule") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("editor-clear-schedule") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(pendingStates).toHaveLength(2);
      expect(pendingFields).toHaveLength(2);
    });
    expect(
      (screen.getByTestId("editor-schedule") as HTMLButtonElement).disabled,
    ).toBe(true);
    await act(async () => {
      pendingStates[1]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[1]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-schedule-refresh-error")).toBeNull();
    });
    expect(
      (screen.getByTestId("editor-schedule") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("drops a pending post-schedule refresh after switching Edit to View", async () => {
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({ stateName: "Draft", transitionTriggers: [] });
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const checkout = vi
      .fn()
      .mockResolvedValue({ checkOutUser: "admin", currentUser: "admin" });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    function ModeSwitchHarness(): React.ReactElement {
      const navigate = useNavigate();
      return (
        <>
          <button
            type="button"
            data-testid="mode-switch-view"
            onClick={() => navigate("/editor?contentId=42&mode=view")}
          >
            View
          </button>
          <EditorHost
            checkout={checkout}
            loadType={stableLoadType}
            loadWorkflowChoices={stableLoadWorkflowChoices}
            loadScheduleDates={loadScheduleDates}
            saveScheduleDates={saveScheduleDates}
            loadTransitions={loadTransitions}
            loadFields={loadFields}
          />
        </>
      );
    }
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={<ModeSwitchHarness />} />
        </Routes>
      </MemoryRouter>,
    );
    await openForm();
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Draft",
      );
    });
    expect(checkout).toHaveBeenCalledTimes(1);

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(pendingStates).toHaveLength(1);
      expect(pendingFields).toHaveLength(1);
    });

    // Edit -> View while the refresh reads are pending: the late checked-in
    // response must not call checkout() over the View host.
    fireEvent.click(screen.getByTestId("mode-switch-view"));
    await waitFor(() => {
      // The View load issued its own fields read.
      expect(pendingFields).toHaveLength(2);
    });
    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(checkout).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-schedule-done")).toBeNull();

    // Let the View load settle so no pending state leaks past the test.
    await act(async () => {
      pendingFields[1]?.(loadedFields);
      await Promise.resolve();
    });
  });

  it("refreshes workflow and revision even when the clear verification still reports dates", async () => {
    // The clear write succeeds (and auto-approves server-side) but the
    // verify read still returns dates: the host must not claim the clear
    // worked, yet it also must not resume saves on the pre-write revision.
    const loadScheduleDates = vi.fn().mockResolvedValue({ ...STORED });
    const saveScheduleDates = vi.fn().mockResolvedValue(undefined);
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({ stateName: "Draft", transitionTriggers: [] })
      .mockResolvedValue({ stateName: "Live", transitionTriggers: [] });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadTransitions,
      loadFields,
    });
    await openForm();
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Keep me" },
    });

    await clearScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-clear-schedule-error").textContent).toMatch(
        /still has dates/i,
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toContain(
        "Live",
      );
    });
    expect(screen.getByTestId("editor-revision").textContent).toContain("5");
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Keep me");
    expect(screen.queryByTestId("editor-clear-schedule-done")).toBeNull();
  });

  it("does not call checkout after the editor unmounts with a refresh pending", async () => {
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({ stateName: "Draft", transitionTriggers: [] });
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const checkout = vi
      .fn()
      .mockResolvedValue({ checkOutUser: "admin", currentUser: "admin" });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    const view = renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadTransitions,
      loadFields,
      checkout,
    });
    await openForm();
    expect(checkout).toHaveBeenCalledTimes(1);

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(pendingStates).toHaveLength(1);
      expect(pendingFields).toHaveLength(1);
    });

    // Leave the editor route, then let the checked-in response land: the
    // unmount cleanup must have invalidated the continuation before it can
    // reach checkout().
    view.unmount();
    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(checkout).toHaveBeenCalledTimes(1);
  });

  it("preserves an unsaved template choice when the fallback lookup fails after scheduling", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const loadTemplates = vi
      .fn()
      .mockResolvedValueOnce([
        { id: "t1", name: "t1" },
        { id: "t2", name: "t2" },
      ])
      .mockRejectedValue(new Error("templates down"));
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadFields,
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
      // No allowedTemplates on the type: choices come from the folder
      // fallback lookup (loadItemLocation + loadTemplates).
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "displaytitle", label: "Display title", readOnly: false },
        ],
      }),
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadTemplates,
    });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
    });
    // The payload swap retriggered the fallback lookup, which failed; the
    // preserved t2 choice (and its choices) must survive.
    await waitFor(() => {
      expect(loadTemplates).toHaveBeenCalledTimes(2);
    });
    await act(async () => {
      await Promise.resolve();
    });
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t2");
  });

  it("keeps workflow transition actions disabled while the post-schedule refresh is pending", async () => {
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({
          stateName: "Draft",
          transitionTriggers: ["Approve"],
        });
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    renderHost({ loadScheduleDates, saveScheduleDates, loadTransitions, loadFields });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-workflow-trigger-Approve") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(pendingStates).toHaveLength(1);
      expect(pendingFields).toHaveLength(1);
    });
    // A transition now would race the pending refresh reads and let them
    // overwrite the newer workflow state/revision (#9212 Codex P2 round 5).
    expect(
      (screen.getByTestId("editor-workflow-trigger-Approve") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    // Lock actions serialize with the refresh too: a check-in landing now
    // would be undone by the refresh's re-check-out continuation.
    expect(
      (screen.getByTestId("editor-checkin") as HTMLButtonElement).disabled,
    ).toBe(true);
    // Publishing mutations serialize as well (#9212 Codex P2 round 9).
    expect(
      (screen.getByTestId("editor-publish-now") as HTMLButtonElement).disabled,
    ).toBe(true);

    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: ["Approve"] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(pendingStates).toHaveLength(2);
      expect(pendingFields).toHaveLength(2);
    });
    await act(async () => {
      pendingStates[1]?.({ stateName: "Live", transitionTriggers: ["Approve"] });
      pendingFields[1]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-workflow-trigger-Approve") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    expect(
      (screen.getByTestId("editor-checkin") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("editor-publish-now") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("rebases an untouched template selection and blocks save until the fallback lookup settles", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    // Server template moved t1 -> t2 behind the schedule write.
    const serverTemplateFields: ItemEditorFields = {
      ...refreshedFields,
      fields: [
        ...refreshedFields.fields,
        { name: "templateid", value: "t2" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(serverTemplateFields);
    const saveFields = vi.fn((_id: string, payload: ItemEditorFields) =>
      Promise.resolve({ ...payload, revision: 6 }),
    );
    let resolveLookup: ((value: { id: string; name: string }[]) => void) | null =
      null;
    let templatesCalls = 0;
    const loadTemplates = vi.fn(() => {
      templatesCalls += 1;
      if (templatesCalls === 1) {
        return Promise.resolve([
          { id: "t1", name: "t1" },
          { id: "t2", name: "t2" },
        ]);
      }
      return new Promise<{ id: string; name: string }[]>((resolve) => {
        resolveLookup = resolve;
      });
    });
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadFields,
      saveFields,
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "displaytitle", label: "Display title", readOnly: false },
        ],
      }),
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadTemplates,
    });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
      expect(loadTemplates).toHaveBeenCalledTimes(2);
    });
    // Untouched selection rebased synchronously to the server template...
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t2");
    // ...and Save stays blocked until the fallback lookup settles, so the
    // stale t1 can never be submitted in the window (#9212 round 9).
    expect(
      (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    await act(async () => {
      resolveLookup?.([
        { id: "t1", name: "t1" },
        { id: "t2", name: "t2" },
      ]);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-save") as HTMLButtonElement).disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const body = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(body.revision).toBe(5);
    expect(body.fields.find((field) => field.name === "templateid")?.value).toBe(
      "t2",
    );
  });

  it("preserves a template choice made while the fallback lookup is pending", async () => {
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    let resolveLookup: ((value: { id: string; name: string }[]) => void) | null =
      null;
    let templatesCalls = 0;
    const loadTemplates = vi.fn(() => {
      templatesCalls += 1;
      if (templatesCalls === 1) {
        return Promise.resolve([
          { id: "t1", name: "t1" },
          { id: "t2", name: "t2" },
        ]);
      }
      return new Promise<{ id: string; name: string }[]>((resolve) => {
        resolveLookup = resolve;
      });
    });
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadFields,
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "displaytitle", label: "Display title", readOnly: false },
        ],
      }),
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadTemplates,
    });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });

    // Scheduling swaps the payload, retriggering the fallback lookup; the
    // selection is still clean at that snapshot.
    await setScheduleViaDialog();
    await waitFor(() => {
      expect(screen.getByTestId("editor-schedule-done")).toBeTruthy();
      expect(loadTemplates).toHaveBeenCalledTimes(2);
    });

    // Edit during the pending lookup, then let it settle: settle-time
    // dirty state (scoped to this item) must win over the server value.
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });
    await act(async () => {
      resolveLookup?.([
        { id: "t1", name: "t1" },
        { id: "t2", name: "t2" },
      ]);
      await Promise.resolve();
    });
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t2");
  });

  it("does not preserve an unsaved template choice across a revision restore", async () => {
    const restoredFields: ItemEditorFields = {
      ...loadedFields,
      revision: 9,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Welcome" },
        { name: "templateid", value: "t1" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(restoredFields);
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    renderHost({
      loadFields,
      restoreRevision,
      confirmRestore: vi.fn().mockResolvedValue(true),
      loadRevisions: vi.fn().mockResolvedValue({
        itemId: "42",
        restorable: true,
        revisions: [
          {
            revId: 4,
            status: "Live",
            lastModifier: "admin",
            lastModifiedDate: "2026-04-10",
          },
        ],
        comments: [],
      }),
      loadTransitions: vi
        .fn()
        .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "displaytitle", label: "Display title", readOnly: false },
        ],
        allowedTemplates: [{ name: "t1" }, { name: "t2" }],
      }),
    });
    await openForm();
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });

    // Restore discards draft edits by design: the restored template (t1)
    // must win over the unsaved t2 choice (#9212 Codex P2 round 7).
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-select")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-restore-confirm") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("editor-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-done")).toBeTruthy();
    });
    expect(restoreRevision).toHaveBeenCalledWith("42", 4);
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
      ).toBe("t1");
    });
  });

  it("disables revision restore while a post-schedule refresh is pending", async () => {
    const pendingStates: Array<
      (value: { stateName: string; transitionTriggers: string[] }) => void
    > = [];
    const pendingFields: Array<(value: ItemEditorFields) => void> = [];
    let transitionsCalls = 0;
    let fieldsCalls = 0;
    const loadTransitions = vi.fn(() => {
      transitionsCalls += 1;
      if (transitionsCalls === 1) {
        return Promise.resolve({ stateName: "Draft", transitionTriggers: [] });
      }
      return new Promise<{ stateName: string; transitionTriggers: string[] }>(
        (resolve) => {
          pendingStates.push(resolve);
        },
      );
    });
    const loadFields = vi.fn(() => {
      fieldsCalls += 1;
      if (fieldsCalls === 1) {
        return Promise.resolve(loadedFields);
      }
      return new Promise<ItemEditorFields>((resolve) => {
        pendingFields.push(resolve);
      });
    });
    const { loadScheduleDates, saveScheduleDates } = statefulSchedule();
    renderHost({
      loadScheduleDates,
      saveScheduleDates,
      loadTransitions,
      loadFields,
      loadRevisions: vi.fn().mockResolvedValue({
        itemId: "42",
        restorable: true,
        revisions: [
          {
            revId: 4,
            status: "Live",
            lastModifier: "admin",
            lastModifiedDate: "2026-04-10",
          },
        ],
        comments: [],
      }),
    });
    await openForm();
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-select")).toBeTruthy();
      expect(
        (screen.getByTestId("editor-restore-confirm") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });

    await setScheduleViaDialog();
    await waitFor(() => {
      expect(pendingStates).toHaveLength(1);
      expect(pendingFields).toHaveLength(1);
    });
    // A restore landing now would be overwritten when the pending refresh
    // applies its pre-restore reads (#9212 Codex P2 round 8).
    expect(
      (screen.getByTestId("editor-restore-confirm") as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    await act(async () => {
      pendingStates[0]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[0]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(pendingStates).toHaveLength(2);
      expect(pendingFields).toHaveLength(2);
    });
    await act(async () => {
      pendingStates[1]?.({ stateName: "Live", transitionTriggers: [] });
      pendingFields[1]?.(refreshedFields);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-restore-confirm") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
  });
});
