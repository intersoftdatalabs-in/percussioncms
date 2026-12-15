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

/**
 * Save and close / return-to-list from the editor host (#7523, parent
 * #4532). The header Save and close button persists through the same
 * fields PUT as Save, then navigates back to the invoking Explorer/list
 * route; a failed or save-blocked attempt stays on the item with the
 * field-error summary and never navigates. Closing (or navigating) with a
 * dirty draft offers Save and close / Discard / Cancel; Cancel changes
 * nothing and calls nothing.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 1,
  fields: [{ name: "sys_title", value: "Home" }],
};

function LocationProbe(): React.ReactElement {
  const location = useLocation();
  return <div data-testid="location-probe">{location.pathname + location.search}</div>;
}

function renderEdit(
  extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
  entry = "/editor?contentId=42&mode=edit",
) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue({ checkOutUser: "admin", currentUser: "admin" })}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={vi.fn().mockResolvedValue({
                fields: [{ name: "sys_title", label: "Title" }],
              })}
              loadTransitions={vi.fn().mockResolvedValue({ transitionTriggers: [] })}
              {...extra}
            />
          }
        />
        <Route path="/explorer" element={<LocationProbe />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function dirtyTitle(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
  });
  fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
    target: { value: "Draft title" },
  });
}

describe("EditorHost save and close", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("saves dirty fields then navigates to the invoking list route", async () => {
    const saveFields = vi.fn().mockResolvedValue({
      ...fields,
      fields: [{ name: "sys_title", value: "Draft title" }],
    });
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
    expect(screen.queryByTestId("editor-save-error")).toBeNull();
  });

  it("navigates without a PUT when the form is already clean", async () => {
    const saveFields = vi.fn();
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-close")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("stays on the item with the error summary when the PUT fails", async () => {
    const saveFields = vi.fn().mockRejectedValue({ status: 500, message: "boom" });
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("location-probe")).toBeNull();
    expect(screen.getByTestId("editor-form")).toBeTruthy();
  });

  it("blocks without a PUT or navigation while required fields are empty", async () => {
    const saveFields = vi.fn();
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadType: vi.fn().mockResolvedValue({
        fields: [{ name: "sys_title", label: "Title", required: true }],
      }),
    });
    await dirtyTitle();
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /required/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("location-probe")).toBeNull();
  });

  it("cancel on the unsaved-changes dialog keeps the draft and calls nothing", async () => {
    const saveFields = vi.fn();
    const close = vi.spyOn(window, "close").mockImplementation(() => {})
    renderEdit({ saveFields });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-unsaved-close-save")).toBeTruthy();
    expect(screen.getByTestId("editor-unsaved-close-discard")).toBeTruthy();
    expect(screen.getByTestId("editor-unsaved-close-cancel")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-unsaved-close-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-unsaved-close")).toBeNull();
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft title");
  });

  it("discard on the dialog drops the draft and closes without a PUT", async () => {
    const saveFields = vi.fn();
    const close = vi.spyOn(window, "close").mockImplementation(() => {})
    renderEdit({ saveFields });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-discard")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(close).toHaveBeenCalled();
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Home");
  });

  it("dialog save and close persists then continues the pending close", async () => {
    const saveFields = vi.fn().mockResolvedValue({
      ...fields,
      fields: [{ name: "sys_title", value: "Draft title" }],
    });
    const close = vi.spyOn(window, "close").mockImplementation(() => {})
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await dirtyTitle();
    // Open folder is another navigating flow guarded by the same dialog.
    fireEvent.click(screen.getByTestId("editor-open-folder"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
    expect(close).not.toHaveBeenCalled();
  });

  it("dialog save and close with a failed PUT stays on the item", async () => {
    const saveFields = vi.fn().mockRejectedValue({ status: 409, message: "stale" });
    renderEdit({
      saveFields,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-unsaved-close")).toBeNull();
    expect(screen.queryByTestId("location-probe")).toBeNull();
    expect(screen.getByTestId("editor-form")).toBeTruthy();
  });

  it("template-only change still saves and syncs before navigating", async () => {
    const saveFields = vi.fn().mockResolvedValue(fields);
    const changeTemplate = vi.fn().mockResolvedValue();
    renderEdit({
      saveFields,
      changeTemplate,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadType: vi.fn().mockResolvedValue({
        fields: [{ name: "sys_title", label: "Title" }],
        allowedTemplates: [{ name: "t1" }, { name: "t2" }],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-page-template")).toBeTruthy();
    });
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t1");
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    expect(changeTemplate).toHaveBeenCalledWith("42", "t2");
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
  });

  it("dialog discard restores the loaded page template without a PUT", async () => {
    const saveFields = vi.fn();
    const changeTemplate = vi.fn().mockResolvedValue();
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    renderEdit({
      saveFields,
      changeTemplate,
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
      loadType: vi.fn().mockResolvedValue({
        fields: [{ name: "sys_title", label: "Title" }],
        allowedTemplates: [{ name: "t1" }, { name: "t2" }],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-page-template")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-page-template"), {
      target: { value: "t2" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-discard")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(close).toHaveBeenCalled();
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(changeTemplate).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("editor-page-template") as HTMLSelectElement).value,
    ).toBe("t1");
  });

  it("child-only edit still saves on save and close (#8202)", async () => {
    const stored: ItemEditorFields = {
      ...fields,
      childTables: [
        {
          name: "speakers",
          displayName: "Speakers",
          rows: [
            {
              rowId: 7,
              fields: [{ name: "speaker_name", value: "Ada" }],
            },
          ],
        },
      ],
    };
    const saveFields = vi
      .fn()
      .mockImplementation(async (_itemId: unknown, payload: unknown) => payload);
    renderEdit({
      saveFields,
      loadFields: vi.fn().mockResolvedValue(stored),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title" },
          {
            name: "speaker_name",
            label: "Speaker",
            control: "sys_EditBox",
            fieldSet: "speakers",
          },
        ],
        childFieldSets: ["speakers"],
      }),
      loadItemLocation: vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" }),
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-child:speakers:0:speaker_name"),
      ).toBeTruthy();
    });
    // Only the child cell changes; the scalar title stays clean.
    fireEvent.change(
      screen.getByTestId("editor-field-child:speakers:0:speaker_name"),
      { target: { value: "Ada L" } },
    );
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
  });

  it("edits typed while the return route resolves fall back to the guard", async () => {
    const saveFields = vi.fn();
    let resolveLookup!: (value: { path: string }) => void;
    const lookupGate = new Promise<{ path: string }>((resolve) => {
      resolveLookup = resolve;
    });
    const loadItemLocation = vi.fn().mockReturnValue(lookupGate);
    renderEdit({
      saveFields,
      loadItemLocation,
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-close")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save-close"));
    await waitFor(() => {
      expect(loadItemLocation).toHaveBeenCalled();
    });
    // The form was clean at click time; the user types while the route
    // resolves, so the navigation must fall back to the guard.
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Late edit" },
    });
    resolveLookup({ path: "//Folders/Lab/Home" });
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close")).toBeTruthy();
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("location-probe")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
    // Discarding leaves the editor route, so the draft input is gone with
    // it — and the late edit was never persisted through a fields PUT.
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-field-sys_title")).toBeNull();
  });
});
