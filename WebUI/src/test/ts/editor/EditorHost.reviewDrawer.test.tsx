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
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 1,
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "body", value: "Old body" },
  ],
};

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
              checkout={vi.fn().mockResolvedValue(undefined)}
              loadFields={vi.fn().mockResolvedValue(fields)}
              loadType={vi.fn().mockResolvedValue({
                fields: [
                  { name: "sys_title", label: "Title", readOnly: false },
                  { name: "body", label: "Body", readOnly: false },
                ],
              })}
              loadTransitions={vi.fn().mockResolvedValue({ transitionTriggers: [] })}
              {...extra}
            />
          }
        />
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

describe("EditorHost unsaved-changes review drawer (#7524)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("is hidden while the form is clean", async () => {
    renderEdit({ saveFields: vi.fn() });
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-review-open")).toBeNull();
    expect(screen.queryByTestId("editor-review-drawer")).toBeNull();
  });

  it("lists the changed field old→new and omits unchanged fields", async () => {
    renderEdit({ saveFields: vi.fn() });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-drawer")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-review-row-sys_title")).toBeTruthy();
    expect(screen.getByTestId("editor-review-old-sys_title").textContent).toBe(
      "Home",
    );
    expect(screen.getByTestId("editor-review-new-sys_title").textContent).toBe(
      "Draft title",
    );
    expect(screen.queryByTestId("editor-review-row-body")).toBeNull();
    expect(screen.getByTestId("editor-review-notice").textContent).toContain("1");
  });

  it("per-field revert restores the value, announces, and keeps the drawer open", async () => {
    renderEdit({ saveFields: vi.fn() });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-revert-sys_title")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-sys_title"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
      ).toBe("Home");
    });
    // The drawer stays open with an empty state; the revert is announced.
    expect(screen.getByTestId("editor-review-drawer")).toBeTruthy();
    expect(screen.getByTestId("editor-review-empty")).toBeTruthy();
    expect(screen.getByTestId("editor-review-notice").textContent).toContain(
      "No unsaved changes",
    );
  });

  it("Escape closes the drawer and changes nothing", async () => {
    const saveFields = vi.fn();
    renderEdit({ saveFields });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-drawer")).toBeTruthy();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-drawer")).toBeNull();
    });
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft title");
    expect(saveFields).not.toHaveBeenCalled();
    // Focus returns to the invoking control.
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-review-open",
    );
  });

  it("summarizes a staged binary pick instead of dumping it", async () => {
    renderEdit({
      saveFields: vi.fn(),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "item_file_attachment", label: "File", control: "sys_File" },
        ],
      }),
      loadBinaryMeta: vi.fn().mockResolvedValue({ present: false, filename: "" }),
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-file-item_file_attachment"),
      ).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: {
        files: [new File(["bytes"], "notes.txt", { type: "text/plain" })],
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-review-row-item_file_attachment"),
      ).toBeTruthy();
    });
    const summary = screen.getByTestId(
      "editor-review-new-item_file_attachment",
    ).textContent;
    expect(summary).toContain("notes.txt");
    expect(summary).not.toContain("bytes");
  });

  it("reverting one staged binary keeps the sibling staged pick displayed", async () => {
    const saveFields = vi.fn().mockImplementation(async () => fields);
    const uploadBinary = vi.fn().mockImplementation(async () => ({}));
    renderEdit({
      saveFields,
      uploadBinary,
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "sys_title", label: "Title", readOnly: false },
          { name: "fileA", label: "File A", control: "sys_File" },
          { name: "fileB", label: "File B", control: "sys_File" },
        ],
      }),
      loadBinaryMeta: vi.fn().mockResolvedValue({ present: false, filename: "" }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-fileA")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-file-fileA"), {
      target: {
        files: [new File(["a-bytes"], "a.txt", { type: "text/plain" })],
      },
    });
    fireEvent.change(screen.getByTestId("editor-file-fileB"), {
      target: {
        files: [new File(["b-bytes"], "b.txt", { type: "text/plain" })],
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-row-fileB")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-fileA"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-row-fileA")).toBeNull();
    });
    // The sibling keeps its staged pick in host state and on screen: only
    // the reverted widget remounts, so the other pick is still displayed
    // and still uploads on save.
    expect(screen.getByTestId("editor-review-row-fileB")).toBeTruthy();
    expect(screen.getByTestId("editor-file-name-fileB").textContent).toContain(
      "b.txt",
    );
    expect(screen.getByTestId("editor-file-name-fileA").textContent).not.toContain(
      "a.txt",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(uploadBinary).toHaveBeenCalledTimes(1);
    expect(uploadBinary.mock.calls[0][1]).toBe("fileB");
  });

  it("moves focus to the next revert, then Close review, after reverts", async () => {
    renderEdit({ saveFields: vi.fn() });
    await dirtyTitle();
    fireEvent.change(screen.getByTestId("editor-field-body"), {
      target: { value: "Draft body" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-review-revert-sys_title"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-sys_title"));
    await waitFor(() => {
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "editor-review-revert-body",
      );
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-body"));
    await waitFor(() => {
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "editor-review-close",
      );
    });
    expect(screen.getByTestId("editor-review-drawer")).toBeTruthy();
  });


  it("falls back to Save when the opener unmounted after a full revert (#7550)", async () => {
    renderEdit({ saveFields: vi.fn() });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-revert-sys_title")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-sys_title"));
    // The full revert cleans the draft, so the Review-changes opener
    // unmounts while the drawer is still open.
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-open")).toBeNull();
    });
    fireEvent.click(screen.getByTestId("editor-review-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-drawer")).toBeNull();
    });
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-save",
    );
  });

  it("falls back to Save on Escape when the opener unmounted after a full revert (#7550)", async () => {
    renderEdit({ saveFields: vi.fn() });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-revert-sys_title")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-revert-sys_title"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-open")).toBeNull();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-review-drawer")).toBeNull();
    });
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-save",
    );
  });

  it("disables per-field revert during an in-flight save; a revert then is a no-op (#7549)", async () => {
    let resolveSave!: (value: ItemEditorFields) => void;
    const saveFields = vi
      .fn()
      .mockImplementation(
        () =>
          new Promise<ItemEditorFields>(
            (resolve) => void (resolveSave = resolve),
          ),
      );
    renderEdit({ saveFields });
    await dirtyTitle();
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-open")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-review-open"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-review-revert-sys_title")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    // The PUT is pending: per-field revert is disabled like bulk revert.
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-review-revert-sys_title"),
      ).toHaveProperty("disabled", true);
    });
    // A click that lands after Save started changes nothing: handleSave
    // already captured the draft, so the revert is a guarded no-op.
    fireEvent.click(screen.getByTestId("editor-review-revert-sys_title"));
    expect(
      (screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value,
    ).toBe("Draft title");
    expect(screen.getByTestId("editor-review-row-sys_title")).toBeTruthy();
    resolveSave(fields);
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
  });
});
