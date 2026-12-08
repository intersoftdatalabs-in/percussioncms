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
import {
  editorFieldErrorAnchorsKey,
  writePersistedEditorFieldErrors,
} from "../../../main/ts/editor/editorFieldErrors";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const loadedFields: ItemEditorFields = {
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

/** Latest server state when the retry reloads: another author changed sys_title. */
const refreshedFields: ItemEditorFields = {
  ...loadedFields,
  revision: 7,
  fields: [
    { name: "sys_title", value: "Home-v2" },
    { name: "displaytitle", value: "Welcome" },
  ],
};

const retriedFields: ItemEditorFields = {
  ...refreshedFields,
  revision: 8,
  fields: [
    { name: "sys_title", value: "Home-v2" },
    { name: "displaytitle", value: "Updated" },
  ],
};

function renderHost({
  loadFields,
  saveFields,
  loadType,
  extra,
}: {
  loadFields: (id: string) => Promise<ItemEditorFields>;
  saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
  loadType?: () => Promise<{ fields: Array<{ name: string; label?: string; required?: boolean; control?: string }> }>;
  extra?: Partial<React.ComponentProps<typeof EditorHost>>;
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
              loadFields={loadFields}
              saveFields={saveFields}
              loadType={loadType ?? (async () => ({ fields: [] }))}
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

async function editDisplayTitle(value: string): Promise<void> {
  fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
    target: { value },
  });
  fireEvent.click(screen.getByTestId("editor-save"));
}

function putBodies(saveFields: ReturnType<typeof vi.fn>): ItemEditorFields[] {
  return saveFields.mock.calls.map((call) => call[1] as ItemEditorFields);
}

describe("EditorHost stale-revision save retry (#7586)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the stale banner with a retry action on 409, without claiming success", async () => {
    const loadFields = vi.fn().mockResolvedValue(loadedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValue({ status: 409, message: "stale revision" });
    renderHost({ loadFields, saveFields });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /newer revision/i,
    );
    // The retry action is offered on the stale banner.
    expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(loadFields).toHaveBeenCalledTimes(1);
    expect(saveFields).toHaveBeenCalledTimes(1);
  });

  it("retry reloads the latest revision, keeps the edit, and re-saves without clobbering", async () => {
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValueOnce(refreshedFields)
      .mockResolvedValue(retriedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" })
      .mockResolvedValueOnce(retriedFields);
    renderHost({ loadFields, saveFields });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-save-error")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(2);
    // The retry PUT carries the fresh revision, keeps the author's edited
    // displaytitle, and takes the untouched sys_title from the reload —
    // the concurrent edit is not clobbered by the stale value.
    const bodies = putBodies(saveFields);
    expect(bodies[1].revision).toBe(7);
    const byName = Object.fromEntries(
      bodies[1].fields.map((f) => [f.name, f.value]),
    );
    expect(byName["displaytitle"]).toBe("Updated");
    expect(byName["sys_title"]).toBe("Home-v2");
    // The refreshed revision lands on the form.
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision").textContent).toMatch(/8/);
    });
  });

  it("a second 409 on retry keeps the stale banner and never claims success", async () => {    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValue({ status: 409, message: "still stale" });
    renderHost({ loadFields, saveFields });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("retry runs the normal save validation first and does not PUT on failure", async () => {
    const requiredType = async () => ({
      fields: [
        { name: "sys_title", label: "Title", control: "sys_EditBox" },
        {
          name: "displaytitle",
          label: "Display title",
          control: "sys_EditBox",
          required: true,
        },
      ],
    });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" });
    renderHost({ loadFields, saveFields, loadType: requiredType });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    // Clearing a required field after the 409 must block the retry PUT
    // through the same required gate as an ordinary Save.
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("retry keeps an edited alt but takes an untouched alt from the reload", async () => {
    const imageFields: ItemEditorFields = {
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "Stored alt" },
      ],
    };
    const imageRefreshed: ItemEditorFields = {
      ...imageFields,
      revision: 7,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "Concurrent alt" },
      ],
    };
    const imageRetried: ItemEditorFields = {
      ...imageRefreshed,
      revision: 8,
      fields: [
        { name: "sys_title", value: "Hero edited" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "Concurrent alt" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(imageFields)
      .mockResolvedValueOnce(imageRefreshed)
      .mockResolvedValue(imageRetried);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" })
      .mockResolvedValueOnce(imageRetried);
    renderHost({
      loadFields,
      saveFields,
      loadType: async () => ({
        fields: [
          { name: "sys_title", label: "Title", control: "sys_EditBox" },
          { name: "img", label: "Image", control: "sys_webImageFX" },
        ],
      }),
      extra: {
        loadBinaryMeta: async () => ({
          contentId: "42",
          field: "img",
          filename: "hero.png",
          contentType: "image/png",
          present: true,
        }),
      },
    });
    await openForm();
    await waitFor(() => {
      expect(screen.getByTestId("editor-image-alt-img")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Hero edited" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalledTimes(2);
    const bodies = putBodies(saveFields);
    const byName = Object.fromEntries(
      bodies[1].fields.map((f) => [f.name, f.value]),
    );
    // Untouched alternative text follows the reload; the author's edited
    // title is kept. The stale stored alt is never re-sent.
    expect(byName["img_alt"]).toBe("Concurrent alt");
    expect(byName["sys_title"]).toBe("Hero edited");
  });

  it("retry keeps an author-edited alt over the concurrent server alt", async () => {
    const imageFields: ItemEditorFields = {
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "Stored alt" },
      ],
    };
    const imageRefreshed: ItemEditorFields = {
      ...imageFields,
      revision: 7,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "Concurrent alt" },
      ],
    };
    const imageRetried: ItemEditorFields = {
      ...imageRefreshed,
      revision: 8,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
        { name: "img_alt", value: "My alt" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(imageFields)
      .mockResolvedValueOnce(imageRefreshed)
      .mockResolvedValue(imageRetried);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" })
      .mockResolvedValueOnce(imageRetried);
    renderHost({
      loadFields,
      saveFields,
      loadType: async () => ({
        fields: [
          { name: "sys_title", label: "Title", control: "sys_EditBox" },
          { name: "img", label: "Image", control: "sys_webImageFX" },
        ],
      }),
      extra: {
        loadBinaryMeta: async () => ({
          contentId: "42",
          field: "img",
          filename: "hero.png",
          contentType: "image/png",
          present: true,
        }),
      },
    });
    await openForm();
    await waitFor(() => {
      expect(screen.getByTestId("editor-image-alt-img")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-image-alt-img"), {
      target: { value: "My alt" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalledTimes(2);
    const bodies = putBodies(saveFields);
    const byName = Object.fromEntries(
      bodies[1].fields.map((f) => [f.name, f.value]),
    );
    // The author's own alt edit wins over the concurrent server alt.
    expect(byName["img_alt"]).toBe("My alt");
  });

  it("retry keeps an edit to a schema-injected field missing from the load", async () => {
    // event_at is rendered from the schema (date is a schema-injected
    // kind) but absent from the loaded fields.
    const injectedType = async () => ({
      fields: [
        { name: "sys_title", label: "Title", control: "sys_EditBox" },
        { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
        {
          name: "event_at",
          label: "Event at",
          control: "sys_CalendarSimple",
          dataType: "datetime",
        },
      ],
    });
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValueOnce(refreshedFields)
      .mockResolvedValue(retriedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" })
      .mockResolvedValueOnce(retriedFields);
    renderHost({ loadFields, saveFields, loadType: injectedType });
    await openForm();
    // The event_at row comes from the schema, not the loaded fields.
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-event_at")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "Updated" },
    });
    fireEvent.change(screen.getByTestId("editor-field-event_at"), {
      target: { value: "2026-12-03T10:00" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalledTimes(2);
    const bodies = putBodies(saveFields);
    const byName = Object.fromEntries(
      bodies[1].fields.map((f) => [f.name, f.value]),
    );
    // The schema-injected edit is not silently discarded by the retry
    // (the datetime widget normalizes the input to a seconds timestamp).
    expect(byName["event_at"]).toBe("2026-12-03 10:00:00");
    expect(byName["displaytitle"]).toBe("Updated");
  });

  it("retry is hidden in view mode after a mode switch with discard", async () => {
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(loadedFields)
      .mockResolvedValue(refreshedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" });
    renderHost({ loadFields, saveFields });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    // Switch to view mode: the dirty draft opens the unsaved-changes
    // dialog; discarding keeps the stale banner but must hide the retry
    // action, so a read-only screen can never re-PUT.
    fireEvent.click(screen.getByTestId("editor-mode"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unsaved-close")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unsaved-close-discard"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-unsaved-close")).toBeNull();
    });
    expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    expect(screen.queryByTestId("editor-retry-stale-save")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
  });

  it("retry follows the refreshed page template when the selection is untouched", async () => {
    const pageFields: ItemEditorFields = {
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      revision: 2,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Welcome" },
        { name: "templateid", value: "7" },
      ],
    };
    const pageRefreshed: ItemEditorFields = {
      ...pageFields,
      revision: 7,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Welcome" },
        { name: "templateid", value: "9" },
      ],
    };
    const pageRetried: ItemEditorFields = {
      ...pageRefreshed,
      revision: 8,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Updated" },
        { name: "templateid", value: "9" },
      ],
    };
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(pageFields)
      .mockResolvedValueOnce(pageRefreshed)
      .mockResolvedValue(pageRetried);
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 409, message: "stale revision" })
      .mockResolvedValueOnce(pageRetried);
    renderHost({
      loadFields,
      saveFields,
      extra: {
        loadItemLocation: async () => ({ path: "//Sites/Home" }),
        loadTemplates: async () => [
          { id: "7", name: "T7" },
          { id: "9", name: "T9" },
        ],
      },
    });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-stale-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalledTimes(2);
    const bodies = putBodies(saveFields);
    const byName = Object.fromEntries(
      bodies[1].fields.map((f) => [f.name, f.value]),
    );
    // The untouched template selection follows the reload instead of
    // silently restoring the stale template through the fields PUT.
    expect(byName["templateid"]).toBe("9");
    expect(byName["displaytitle"]).toBe("Updated");
  });
});

describe("EditorHost stale-409 clears persisted error anchors (#7877)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
    sessionStorage.removeItem(editorFieldErrorAnchorsKey("42"));
  });

  it("drops persisted anchors from a prior blocked save on the stale banner", async () => {
    // A prior blocked save left persisted anchors behind; the reload
    // resurrects the obsolete summary until the next save attempt.
    writePersistedEditorFieldErrors(sessionStorage, "42", {
      sys_title: "Title cannot be blank",
    });
    const loadFields = vi.fn().mockResolvedValue(loadedFields);
    const saveFields = vi
      .fn()
      .mockRejectedValue({ status: 409, message: "stale revision" });
    renderHost({ loadFields, saveFields });
    await openForm();
    await editDisplayTitle("Updated");
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-stale-save")).toBeTruthy();
    });
    // In-memory errors clear with the stale banner, and the persisted
    // anchors go with them: a reload must show the stale banner state,
    // never the obsolete validation summary.
    expect(screen.queryByTestId("editor-field-error-summary")).toBeNull();
    expect(sessionStorage.getItem(editorFieldErrorAnchorsKey("42"))).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
  });
});
