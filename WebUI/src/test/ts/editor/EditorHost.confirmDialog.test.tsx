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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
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

function renderEdit(extra: Partial<React.ComponentProps<typeof EditorHost>> = {}) {
  return render(
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={vi.fn().mockResolvedValue(undefined)}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={vi.fn().mockResolvedValue({ fields: [] })}
              loadTransitions={vi.fn().mockResolvedValue({ transitionTriggers: [] })}
              resolveRecycleTarget={vi
                .fn()
                .mockResolvedValue({ path: "//Sites/Demo/Home", type: "percPage" })}
              {...extra}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("EditorHost in-app confirm default (#8769)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("recycle without a seam confirms via the in-app dialog, never window.confirm", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    renderEdit({ recycleItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    const dialog = await screen.findByTestId("editor-confirm");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(screen.getByTestId("editor-confirm-body").textContent).toMatch(
      /recycle/i,
    );
    fireEvent.click(screen.getByTestId("editor-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-done")).toBeTruthy();
    });
    expect(recycleItem).toHaveBeenCalledTimes(1);
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it("cancel and Escape on the in-app dialog recycle nothing", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    renderEdit({ recycleItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    fireEvent.click(await screen.findByTestId("editor-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-confirm")).toBeNull();
    });
    expect(recycleItem).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("editor-recycle"));
    await screen.findByTestId("editor-confirm");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-confirm")).toBeNull();
    });
    expect(recycleItem).not.toHaveBeenCalled();
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it("an async confirm seam still decides the action (#8769 type widening)", async () => {
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    renderEdit({
      recycleItem,
      confirmRecycle: vi.fn().mockResolvedValue(true),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-done")).toBeTruthy();
    });
    expect(recycleItem).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-confirm")).toBeNull();
  });
});
