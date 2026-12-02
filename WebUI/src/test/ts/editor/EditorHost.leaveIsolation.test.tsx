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
 * Unsaved-changes leave dialog isolation (#7539, parent #7539).
 *
 * <p>The dialog renders on a modal backdrop ({@code aria-modal}) so pointer
 * users cannot activate editor leave actions behind it, and a second leave
 * trigger while a decision is pending keeps the first pending action instead
 * of silently replacing it (Close, then Open folder behind the dialog, then
 * Discard must still close — never navigate to the folder).</p>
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

describe("EditorHost leave dialog isolation", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders the dialog on a modal backdrop", async () => {
    const saveFields = vi.fn();
    renderEdit({ saveFields });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-unsaved-close-backdrop")).toBeTruthy();
    expect(screen.getByTestId("editor-unsaved-close").getAttribute("aria-modal")).toBe(
      "true",
    );
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("a second leave trigger keeps the first pending action", async () => {
    const saveFields = vi.fn();
    const loadItemLocation = vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" });
    const close = vi.spyOn(window, "close").mockImplementation(() => {});
    renderEdit({ saveFields, loadItemLocation });
    await dirtyTitle();
    // Close opens the dialog with window.close as the pending action.
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-discard")).toBeTruthy();
    });
    // A background leave attempt (the backdrop blocks the pointer in a real
    // browser; jsdom dispatches anyway) must not replace the pending close.
    // Note: the page-template effect already calls loadItemLocation once on
    // mount, so assert no *additional* lookup starts here.
    const lookupsBefore = loadItemLocation.mock.calls.length;
    fireEvent.click(screen.getByTestId("editor-open-folder"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close")).toBeTruthy();
    });
    expect(loadItemLocation).toHaveBeenCalledTimes(lookupsBefore);
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(close).toHaveBeenCalled();
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("location-probe")).toBeNull();
  });

  it("cancel releases the guard so the next leave starts fresh", async () => {
    const saveFields = vi.fn();
    const loadItemLocation = vi.fn().mockResolvedValue({ path: "//Folders/Lab/Home" });
    renderEdit({ saveFields, loadItemLocation });
    await dirtyTitle();
    fireEvent.click(screen.getByTestId("editor-close"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-cancel")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-unsaved-close")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("editor-open-folder"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close-discard")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(screen.getByTestId("location-probe").textContent).toBe(
        "/explorer?path=%2FFolders%2FLab",
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
  });
});
