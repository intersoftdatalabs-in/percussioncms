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

import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderA11yGate } from "../contentExplorer/a11y";
import { AppRoutes } from "../../../main/ts/app/routes";
import {
  EditorHost,
  fieldValueAsString,
  mergeEditorRows,
} from "../../../main/ts/editor/EditorHost";
import {
  visibleEditorRevision,
  type ItemEditorFields,
} from "../../../main/ts/editor/itemFieldsApi";
import {
  browserFieldErrorAnchorStorage,
  editorFieldErrorAnchorsKey,
  writePersistedEditorFieldErrors,
} from "../../../main/ts/editor/editorFieldErrors";

// Each test owns a fresh browser state (#8373): persisted per-field error
// anchors and autosave drafts from one test must never leak into the next
// (a restored anchor can queue a focus pass that races the test's own focus).
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

afterEach(() => {
  localStorage.clear();
  sessionStorage.clear();
});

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

/**
 * Wall-clock budget for the move/copy destination-picker gates (#7151).
 * Opening either picker awaits {@code loadItemLocation} before mounting
 * the dialog, so the mount is a real async round trip — not synchronous
 * post-click state. Under full-suite parallel load the round trip plus
 * re-render can exceed the 1s testing-library default (observed:
 * {@code explorer-copy-dest-cancel} never mounted within budget while the
 * same test passed isolated). Same rationale as
 * {@code RETRY_ROUND_TRIP_TIMEOUT} (#7122): a loaded worker is merely
 * slow, and slowness alone must not fail the test.
 */
const PICKER_MOUNT_TIMEOUT = 15_000;

// jsdom Range has no caret geometry; ProseMirror scrollToSelection (via the
// fragment Apply chain's focus()) needs these two or the transaction throws.
// Zero rects keep scrolling a no-op without changing editor behavior.
// Hoisted to module scope (#5902) so every TipTap-driven test — not just the
// TipTap describe block — can drive fragment edits.
export function stubJsdomCaretRects(): void {
  const proto = window.Range.prototype as unknown as Record<string, unknown>;
  if (typeof proto.getClientRects !== "function") {
    proto.getClientRects = () => [];
  }
  if (typeof proto.getBoundingClientRect !== "function") {
    proto.getBoundingClientRect = () => ({
      x: 0,
      y: 0,
      top: 0,
      left: 0,
      bottom: 0,
      right: 0,
      width: 0,
      height: 0,
      toJSON: () => ({}),
    });
  }
}

describe("visibleEditorRevision", () => {
  it("keeps a positive integer and hides missing or fake ids", () => {
    expect(visibleEditorRevision(4)).toBe(4);
    expect(visibleEditorRevision("7")).toBe(7);
    expect(visibleEditorRevision(0)).toBeUndefined();
    expect(visibleEditorRevision("")).toBeUndefined();
    expect(visibleEditorRevision(undefined)).toBeUndefined();
    expect(visibleEditorRevision(1.5)).toBeUndefined();
  });
});

describe("EditorHost", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });
  it("asks for an item when contentId is missing", () => {
    render(
      <MemoryRouter initialEntries={["/editor"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost loadContentTypes={async () => []} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("editor-overlay")).toBeTruthy();
    expect(screen.getByTestId("editor-create-panel")).toBeTruthy();
    expect(screen.getByTestId("editor-create-empty").textContent).toMatch(
      /Explorer or Home/i,
    );
  });

  it("surfaces linkback warningMessage when contentId is missing", () => {
    render(
      <MemoryRouter
        initialEntries={[
          "/editor?warningMessage=The page you are attempting to reach, does not exist in the CMS.",
        ]}
      >
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost loadContentTypes={async () => []} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("editor-error").textContent).toMatch(/does not exist in the CMS/i);
    expect(screen.getByTestId("editor-create-panel")).toBeTruthy();
  });

  it("loads fields after checkout and saves edits", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const saveFields = vi.fn().mockResolvedValue({
      ...fields,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Updated" },
      ],
    });
    const loadType = vi.fn().mockResolvedValue({
      fields: [{ name: "displaytitle", label: "Display title", readOnly: false }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                saveFields={saveFields}
                loadType={loadType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(checkout).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-content-type").textContent).toContain("percPage");
    expect(screen.getByTestId("editor-revision").textContent).toMatch(/Revision 2/);
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "Updated" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "displaytitle")?.value).toBe("Updated");
    expect(saved.revision).toBe(2);
  });

  it("shows the loaded revision and updates it from a successful save", async () => {
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(fields)
      .mockResolvedValue({ ...fields, revision: 5 });
    const saveFields = vi.fn().mockResolvedValue({ ...fields, revision: 5 });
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
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision").textContent).toMatch(/Revision 2/);
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision").textContent).toMatch(/Revision 5/);
    });
  });

  it("hides the revision badge when the payload has no revision", async () => {
    const { revision: _ignored, ...withoutRevision } = fields;
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                loadFields={vi.fn().mockResolvedValue(withoutRevision)}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-revision")).toBeNull();
  });

  it("does not show a revision when load returns 404", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                loadFields={vi.fn().mockRejectedValue({ status: 404, message: "missing" })}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-revision")).toBeNull();
  });

  it("retries the item load after a failure and renders the form", async () => {
    const loadFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 500, message: "boom" })
      .mockResolvedValue(fields);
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
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-retry-load")).toBeTruthy();
    expect(screen.queryByTestId("editor-form")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-retry-load"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(loadFields).toHaveBeenCalledTimes(2);
    expect(loadFields).toHaveBeenLastCalledWith("42");
    expect(screen.queryByTestId("editor-error")).toBeNull();
  });

  it("keeps the alert when the load retry also fails", async () => {
    const loadFields = vi
      .fn()
      .mockRejectedValue({ status: 500, message: "boom" });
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
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-retry-load")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-retry-load"));
    await waitFor(() => {
      expect(loadFields).toHaveBeenCalledTimes(2);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-form")).toBeNull();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("refreshes the revision badge after check-in when reload returns a new id", async () => {
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(fields)
      .mockResolvedValueOnce({ ...fields, revision: 6, checkoutUser: "" });
    vi.spyOn(window, "close").mockImplementation(() => undefined);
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
                checkin={vi.fn().mockResolvedValue(undefined)}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision").textContent).toMatch(/Revision 2/);
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-revision").textContent).toMatch(/Revision 6/);
    });
    expect(loadFields).toHaveBeenCalledTimes(2);
  });

  it("does not checkout in view mode", async () => {
    const checkout = vi.fn();
    const loadFields = vi.fn().mockResolvedValue(fields);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(checkout).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("AppRoutes mounts editor outside BrandBar chrome", () => {
    render(
      <MemoryRouter initialEntries={["/editor"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect(screen.getByTestId("editor-host")).toBeTruthy();
    expect(screen.queryByTestId("perc-spa-app")).toBeNull();
  });

  it("loads fields view-only when checkout fails and maps the lock error", async () => {
    const checkout = vi.fn().mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "checked out" },
    });
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost checkout={checkout} loadFields={loadFields} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(loadFields).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
      /checked out to another user/i,
    );
    expect(screen.getByTestId("editor-locked")).toBeTruthy();
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(screen.getByTestId("editor-checkout")).toBeTruthy();
    expect(screen.getByTestId("editor-field-displaytitle")).toHaveProperty("readOnly", true);
  });

  it("maps 403 on check-out and does not treat it as success", async () => {
    const checkout = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost checkout={checkout} loadFields={loadFields} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(checkout).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
      /not allowed to check out/i,
    );
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(screen.getByTestId("editor-field-displaytitle")).toHaveProperty(
      "readOnly",
      true,
    );
  });

  it("names the lock owner in the locked warning and the steal confirm", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "editor",
      currentUser: "admin",
    });
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    const confirmForceCheckin = vi.fn().mockReturnValue(true);
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                forceCheckin={forceCheckin}
                confirmForceCheckin={confirmForceCheckin}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-force-checkin")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-locked").textContent).toMatch(/editor/i);
    expect(screen.queryByTestId("editor-save")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
    expect(confirmForceCheckin).toHaveBeenCalledTimes(1);
    expect(String(confirmForceCheckin.mock.calls[0][0])).toMatch(/editor/i);
  });

  it("keeps the named lock when force check-in answers 403 and claims no success", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "editor",
      currentUser: "admin",
    });
    const forceCheckin = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                forceCheckin={forceCheckin}
                confirmForceCheckin={() => true}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-force-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
        /not allowed to force check-in/i,
      );
    });
    expect(forceCheckin).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/editor/i);
    expect(screen.getByTestId("editor-locked").textContent).toMatch(/editor/i);
    expect(screen.getByTestId("editor-force-checkin")).toBeTruthy();
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(screen.queryByTestId("editor-checkin")).toBeNull();
  });

  it("stays view-only when checkout user-info has another holder and empty currentUser", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "editor",
      currentUser: "",
    });
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost checkout={checkout} loadFields={loadFields} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(screen.getByTestId("editor-field-displaytitle")).toHaveProperty(
      "readOnly",
      true,
    );
  });

  it("maps 403 on check-in and does not treat it as success", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "admin",
      currentUser: "admin",
    });
    const checkin = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    const loadFields = vi.fn().mockResolvedValue(fields);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                checkin={checkin}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    expect(checkin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    await waitFor(() => {
      expect(checkin).toHaveBeenCalledWith("42", undefined);
    });
    expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
      /not allowed to check in/i,
    );
    expect(screen.queryByTestId("editor-force-checkin")).toBeNull();
  });

  it("check-in comment cancel does not check in; confirm sends the comment", async () => {
    const checkin = vi.fn().mockResolvedValue(undefined);
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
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
                checkin={checkin}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    expect(screen.getByTestId("editor-checkin-comment")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-checkin-cancel"));
    expect(screen.queryByTestId("editor-checkin-comment")).toBeNull();
    expect(checkin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-checkin"));
    fireEvent.change(screen.getByTestId("editor-checkin-comment-input"), {
      target: { value: "  shipped copy  " },
    });
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    await waitFor(() => {
      expect(checkin).toHaveBeenCalledWith("42", "shipped copy");
    });
    close.mockRestore();
  });

  it("refuses a check-in comment NUL and still checks in a blank or normal comment", async () => {
    const checkin = vi.fn().mockResolvedValue(undefined);
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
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
                checkin={checkin}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/admin/i);
    fireEvent.click(screen.getByTestId("editor-checkin"));
    fireEvent.change(screen.getByTestId("editor-checkin-comment-input"), {
      target: { value: "bad\u0000value" },
    });
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    expect(checkin).not.toHaveBeenCalled();
    expect(close).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-checkin-comment")).toBeTruthy();
    expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/admin/i);
    expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
      /character that cannot be saved/i,
    );

    fireEvent.change(screen.getByTestId("editor-checkin-comment-input"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    await waitFor(() => {
      expect(checkin).toHaveBeenCalledTimes(1);
      expect(checkin).toHaveBeenCalledWith("42", undefined);
    });
    close.mockRestore();
  });

  it("does not check in on HTTP 400, 403, or 409", async () => {
    const close = vi.spyOn(window, "close").mockImplementation(() => undefined);
    const checkin = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: {} })
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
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
                checkin={checkin}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    fireEvent.change(screen.getByTestId("editor-checkin-comment-input"), {
      target: { value: "shipped copy" },
    });
    const patterns = [
      /could not check in/i,
      /not allowed to check in/i,
      /not checked out to you/i,
    ];
    for (const pattern of patterns) {
      fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-lock-error").textContent).toMatch(pattern);
      });
      expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/admin/i);
      expect(screen.getByTestId("editor-checkin-comment")).toBeTruthy();
      expect(close).not.toHaveBeenCalled();
    }
    expect(checkin).toHaveBeenCalledTimes(3);
    expect(checkin).toHaveBeenCalledWith("42", "shipped copy");
    close.mockRestore();
  });

  it("force check-in of another user clears the lock only after confirm", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "editor",
      currentUser: "admin",
    });
    const forceCheckin = vi.fn().mockResolvedValue(undefined);
    const confirmForceCheckin = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(true);
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                forceCheckin={forceCheckin}
                confirmForceCheckin={confirmForceCheckin}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-force-checkin")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/editor/i);
    expect(screen.queryByTestId("editor-checkin")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    expect(forceCheckin).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(forceCheckin).toHaveBeenCalledWith("42");
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-checkout-user")).toBeNull();
    });
    expect(screen.queryByTestId("editor-force-checkin")).toBeNull();
    expect(screen.getByTestId("editor-checkout")).toBeTruthy();
  });

  it("maps 403, 404, and 409 on force check-in as failures", async () => {
    const checkout = vi.fn().mockResolvedValue({
      checkOutUser: "editor",
      currentUser: "admin",
    });
    const forceCheckin = vi
      .fn()
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                forceCheckin={forceCheckin}
                confirmForceCheckin={() => true}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-force-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
        /not allowed to force check-in/i,
      );
    });
    expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/editor/i);
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-lock-error").textContent).toMatch(/not found/i);
    });
    fireEvent.click(screen.getByTestId("editor-force-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-lock-error").textContent).toMatch(
        /not checked out/i,
      );
    });
    expect(forceCheckin).toHaveBeenCalledTimes(3);
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("does not offer force check-in in view mode", async () => {
    const checkout = vi.fn();
    const loadFields = vi.fn().mockResolvedValue({
      ...fields,
      checkoutUser: "editor",
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost checkout={checkout} loadFields={loadFields} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkout-user").textContent).toMatch(/editor/i);
    });
    expect(checkout).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-force-checkin")).toBeNull();
    expect(screen.queryByTestId("editor-checkin")).toBeNull();
  });

  it("restore toggle loads revisions, restore revives fields, and 403 is not success", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(fields)
      .mockResolvedValueOnce({
        ...fields,
        fields: [
          { name: "sys_title", value: "Home (restored)" },
          { name: "displaytitle", value: "Restored welcome" },
        ],
      });
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: true,
      revisions: [
        {
          revId: 5,
          status: "Quick Edit",
          lastModifier: "admin",
          lastModifiedDate: "2026-04-12",
        },
      ],
      comments: [],
    });
    const restoreRevision = vi.fn().mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                restoreRevision={restoreRevision}
                confirmRestore={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-panel")).toBeTruthy();
    });
    expect(loadRevisions).toHaveBeenCalledWith("42");
    expect(screen.getByTestId("editor-restore-select")).toBeTruthy();
    fireEvent.change(screen.getByTestId("editor-restore-select"), {
      target: { value: "5" },
    });
    fireEvent.click(screen.getByTestId("editor-restore-confirm"));
    await waitFor(() => {
      expect(restoreRevision).toHaveBeenCalledWith("42", 5);
    });
    expect(loadFields).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-done")).toBeTruthy();
    });
    const titleField = screen.getByTestId(
      "editor-field-sys_title",
    ) as HTMLInputElement;
    expect(titleField.value).toBe("Home (restored)");
  });

  it("restore shows forbidden copy when REST returns 403 and does not refresh fields", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: true,
      revisions: [
        {
          revId: 3,
          status: "Live",
          lastModifier: "admin",
          lastModifiedDate: "2026-04-10",
        },
      ],
      comments: [],
    });
    const restoreRevision = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { message: "not allowed" },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                restoreRevision={restoreRevision}
                confirmRestore={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-panel")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-restore-error").textContent).toMatch(
      /not allowed to restore/i,
    );
    expect(loadFields).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-restore-done")).toBeNull();
  });

  it("restore maps 404 to the not-found copy and shows it in the panel", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: true,
      revisions: [
        {
          revId: 9,
          status: "Live",
          lastModifier: "admin",
          lastModifiedDate: "2026-04-10",
        },
      ],
      comments: [],
    });
    const restoreRevision = vi.fn().mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "no such revision" },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                restoreRevision={restoreRevision}
                confirmRestore={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-panel")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-restore-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-restore-error").textContent).toMatch(
      /was not found/i,
    );
    expect(loadFields).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("editor-restore-done")).toBeNull();
  });

  it("does not show the restore toggle in view or promote modes", async () => {
    const loadFields = vi.fn().mockResolvedValue(fields);
    const viewRender = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-restore-toggle")).toBeNull();
    viewRender.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=promote"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-restore-toggle")).toBeNull();
  });

  it("lists related slot and inline content", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const loadRelatedCanvas = vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: null,
      slots: [
        {
          slotId: 1,
          name: "content",
          label: "Content",
          items: [
            {
              relationshipId: 9,
              ownerId: 42,
              dependentId: 55,
              slotId: 1,
              templateId: 2,
              sortRank: 0,
            },
          ],
        },
      ],
    });
    const loadRelatedLocal = vi.fn().mockResolvedValue({
      count: 1,
      links: [{ type: "local", targetId: "88" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRelatedCanvas={loadRelatedCanvas}
                loadRelatedLocal={loadRelatedLocal}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-list")).toBeTruthy();
    });
    expect(screen.getAllByTestId("editor-related-row")).toHaveLength(2);
    expect(screen.queryByTestId("editor-related-empty")).toBeNull();
    expect(screen.getByTestId("editor-related-insert")).toBeTruthy();
    expect(screen.getAllByTestId("editor-related-remove")).toHaveLength(1);
  });

  it("does not offer related insert in view mode", async () => {
    const loadRelatedCanvas = vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [
        {
          slotId: 1,
          name: "content",
          label: "Content",
          items: [
            {
              relationshipId: 9,
              ownerId: 42,
              dependentId: 55,
              slotId: 1,
              templateId: 2,
              sortRank: 0,
            },
          ],
        },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                loadRelatedCanvas={loadRelatedCanvas}
                loadRelatedLocal={async () => ({ count: 0, links: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-panel")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-related-insert")).toBeNull();
    expect(screen.queryByTestId("editor-related-remove")).toBeNull();
  });

  it("shows empty related content when there are no links", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRelatedCanvas={async () => ({
                  ownerId: 42,
                  templateId: null,
                  slots: [],
                })}
                loadRelatedLocal={async () => ({ count: 0, links: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-related-empty").textContent).toMatch(
      /No related content/i,
    );
  });

  it("shows forbidden when related APIs return 403", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const forbidden = { status: 403, statusText: "Forbidden", body: {} };
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRelatedCanvas={async () => {
                  throw forbidden;
                }}
                loadRelatedLocal={async () => {
                  throw forbidden;
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-related-error").textContent).toMatch(
      /not allowed to list related content/i,
    );
    expect(screen.queryByTestId("editor-related-empty")).toBeNull();
  });
});

describe("fieldValueAsString", () => {
  it("coerces numbers and nulls to strings", () => {
    expect(fieldValueAsString(42)).toBe("42");
    expect(fieldValueAsString(null)).toBe("");
    expect(fieldValueAsString("news")).toBe("news");
  });
});

describe("mergeEditorRows", () => {
  it("uses content-type labels", () => {
    const rows = mergeEditorRows(fields, [
      { name: "displaytitle", label: "Display title", readOnly: false },
    ]);
    expect(rows.find((r) => r.name === "displaytitle")?.label).toBe("Display title");
    expect(rows.find((r) => r.name === "sys_title")?.label).toBe("sys_title");
  });
});

describe("EditorHost rich controls", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders rich-text / file / keyword / community widgets and uploads binary on save", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const storedRichText = {
      contentId: "42",
      contentType: "percRichText",
      name: "Intro",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Intro" },
        { name: "text", value: "<p>Hi</p>" },
        { name: "keywords", value: "news" },
        { name: "sys_communityid", value: "10" },
      ],
    };
    const savedRichText = {
      contentId: "42",
      contentType: "percRichText",
      name: "Intro",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Intro" },
        { name: "text", value: "<p>Hi</p>" },
        { name: "keywords", value: "events" },
        { name: "sys_communityid", value: "20" },
      ],
    };
    // The initial load serves the stored fixture; the post-save reload
    // serves the saved state (#5768), so the refreshed form keeps "20".
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(storedRichText)
      .mockResolvedValue(savedRichText);
    const saveFields = vi.fn().mockResolvedValue(savedRichText);
    const uploadBinary = vi.fn().mockResolvedValue({});
    const loadType = vi.fn().mockResolvedValue({
      fields: [
        { name: "sys_title", label: "Title", control: "sys_EditBox" },
        { name: "text", label: "Body", control: "sys_default_richtext_editor" },
        { name: "img", label: "Image", control: "sys_webImageFX" },
        { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
        { name: "sys_communityid", label: "Community", control: "sys_DropDownSingle" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                saveFields={saveFields}
                loadType={loadType}
                uploadBinary={uploadBinary}
                loadKeywords={async () => [
                  {
                    value: "keywords",
                    choices: [
                      { value: "news", label: "News" },
                      { value: "events", label: "Events" },
                    ],
                  },
                ]}
                loadCommunities={async () => [
                  { id: 10, name: "Default" },
                  { id: 20, name: "Enterprise" },
                ]}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "img",
                  filename: "",
                  contentType: "",
                  present: false,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    // Field rows commit after the type catalog resolves, which can lag the
    // form shell under parallel-worker load; wait for the first row (#5890).
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text").getAttribute("data-editor-kind")).toBe(
        "html",
      );
    });
    expect(screen.getByTestId("editor-field-img").getAttribute("data-editor-kind")).toBe(
      "image",
    );
    expect(screen.getByTestId("editor-field-keywords").getAttribute("data-editor-kind")).toBe(
      "keyword",
    );
    expect(
      screen.getByTestId("editor-field-sys_communityid").getAttribute("data-editor-kind"),
    ).toBe("community");
    await waitFor(() => {
      expect(screen.getByText("Events")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-keywords"), {
      target: { value: "events" },
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_communityid"), {
      target: { value: "20" },
    });
    const file = new File(["x"], "hero.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "keywords")?.value).toBe("events");
    expect(saved.fields.find((f) => f.name === "sys_communityid")?.value).toBe("20");
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value,
      ).toBe("20");
    });
    expect(saved.fields.find((f) => f.name === "img")).toBeUndefined();
    expect(uploadBinary).toHaveBeenCalledWith("42", "img", file);
  });

  it("does not PUT a keyword value outside the loaded catalog and names the field", async () => {
    const saveFields = vi.fn();
    const keywords = async () => [
      {
        value: "keywords",
        choices: [
          { value: "news", label: "News" },
          { value: "events", label: "Events" },
        ],
      },
    ];
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 1,
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "keywords", value: "legacy" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
                  ],
                })}
                loadKeywords={keywords}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      const select = screen.getByTestId("editor-field-keywords");
      expect(select.querySelector('option[value="events"]')).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    expect(saveFields).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(/Keywords/);
    });
    fireEvent.change(screen.getByTestId("editor-field-keywords"), {
      target: { value: "events" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "keywords")?.value).toBe("events");
  });

  it("still PUTs when the keyword catalog fails to load", async () => {
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percEvent",
      name: "Home",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Home edited" },
        { name: "keywords", value: "legacy" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 1,
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "keywords", value: "legacy" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
                  ],
                })}
                loadKeywords={async () => {
                  throw new Error("catalog down");
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Home edited" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "sys_title")?.value).toBe("Home edited");
    expect(sent.fields.find((field) => field.name === "keywords")?.value).toBe("legacy");
    expect(screen.queryByTestId("editor-field-error-keywords")).toBeNull();
  });

  it("saves a keyword choice, shows it again, and does not PUT on close", async () => {
    let stored = "news";
    const saveFields = vi.fn().mockImplementation(async (_id: string, body: ItemEditorFields) => {
      const next = body.fields.find((field) => field.name === "keywords")?.value ?? stored;
      stored = next;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 2,
        fields: body.fields,
      };
    });
    const keywords = async () => [
      {
        value: "keywords",
        choices: [
          { value: "news", label: "News" },
          { value: "events", label: "Events" },
        ],
      },
    ];
    const loadFields = vi.fn().mockImplementation(async () => ({
      contentId: "42",
      contentType: "percEvent",
      name: "Home",
      checkoutUser: "admin",
      revision: 2,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "keywords", value: stored },
      ],
    }));
    const host = (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={loadFields}
        saveFields={saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
          ],
        })}
        loadKeywords={keywords}
        confirmLeaveUnsaved={() => true}
      />
    );
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-keywords")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Events" })).toBeTruthy();
    });
    const select = screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
    expect(select.getAttribute("data-editor-kind")).toBe("keyword");
    expect(select.value).toBe("news");
    fireEvent.change(select, { target: { value: "events" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        "news",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-keywords"), {
      target: { value: "events" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "keywords")?.value).toBe("events");
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        "events",
      );
    });
    expect(screen.getByTestId("editor-saved")).toBeTruthy();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        "events",
      );
    });
  });

  it("keeps keyword HTTP 400 and 403 on the field and does not claim success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "keywords", value: "news" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
                  ],
                })}
                loadKeywords={async () => [
                  {
                    value: "keywords",
                    choices: [
                      { value: "news", label: "News" },
                      { value: "events", label: "Events" },
                    ],
                  },
                ]}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-keywords")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-keywords"), {
      target: { value: "events" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/not allowed/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("keeps a keyword field read-only in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Home",
                  checkoutUser: "",
                  fields: [{ name: "keywords", value: "news" }],
                })}
                loadType={async () => ({
                  fields: [
                    { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
                  ],
                })}
                loadKeywords={async () => [
                  {
                    value: "keywords",
                    choices: [{ value: "news", label: "News" }],
                  },
                ]}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const select = screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("clears a keyword on save, does not PUT on close, and keeps 400 and 403 on the field", async () => {
    let stored = "news";
    const saveFields = vi
      .fn()
      .mockImplementationOnce(async () => {
        throw { status: 400, body: { message: "rejected" } };
      })
      .mockImplementationOnce(async () => {
        throw { status: 403, body: { message: "denied" } };
      })
      .mockImplementation(async (_id: string, body: ItemEditorFields) => {
        const next = body.fields.find((field) => field.name === "keywords")?.value ?? stored;
        stored = next;
        return {
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 2,
          fields: body.fields,
        };
      });
    const host = (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 2,
          fields: [
            { name: "sys_title", value: "Home" },
            { name: "keywords", value: stored },
          ],
        })}
        saveFields={saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
          ],
        })}
        loadKeywords={async () => [
          {
            value: "keywords",
            choices: [
              { value: "news", label: "News" },
              { value: "events", label: "Events" },
            ],
          },
        ]}
        confirmLeaveUnsaved={() => true}
      />
    );
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-keyword-clear-keywords")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe("");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    view.unmount();
    const again = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        "news",
      );
    });
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(3);
    });
    const sent = saveFields.mock.calls[2][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "keywords")?.value).toBe("");
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe("");
    });
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
    expect(screen.getByTestId("editor-saved")).toBeTruthy();
    again.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe("");
    });
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
  });

  it("maps file-field upload 403 and 413 as errors, not success", async () => {
    const loadFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percFile",
      name: "Spec",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Spec" }],
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percFile",
      name: "Spec",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Spec" }],
    });
    const uploadBinary = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={loadFields}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: "",
                  contentType: "",
                  present: false,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-item_file_attachment")).toBeTruthy();
    });
    const file = new File(["x"], "spec.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /not allowed to upload/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();

    uploadBinary.mockRejectedValueOnce({
      status: 413,
      statusText: "Payload Too Large",
      body: {},
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/too large/i);
    });
  });

  it("maps image-field upload 403 as an error, not success", async () => {
    const loadFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Hero" }],
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Hero" }],
    });
    const uploadBinary = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={loadFields}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "img", label: "Image", control: "sys_webImageFX" },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "img",
                  filename: "",
                  contentType: "",
                  present: false,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-img")).toBeTruthy();
    });
    const file = new File(["x"], "hero.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /not allowed to upload an image/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("blocks a non-image file on an image field before PUT", async () => {
    const uploadBinary = vi.fn();
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percImage",
                  name: "Hero",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Hero" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "img", label: "Image", control: "sys_webImageFX" },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "img",
                  filename: "",
                  contentType: "",
                  present: false,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-img")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [new File(["x"], "spec.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /could not be uploaded/i,
      );
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("replaces a stored image on save and shows the reloaded name", async () => {
    let metaReads = 0;
    const uploadBinary = vi.fn().mockResolvedValue({
      contentId: "42",
      field: "img",
      filename: "new.png",
      contentType: "image/png",
      present: true,
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Hero" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percImage",
                  name: "Hero",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Hero" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "img", label: "Image", control: "sys_webImageFX" },
                  ],
                })}
                loadBinaryMeta={async () => {
                  metaReads += 1;
                  return {
                    contentId: "42",
                    field: "img",
                    filename: metaReads === 1 ? "old.png" : "new.png",
                    contentType: "image/png",
                    present: true,
                  };
                }}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("old.png");
    });
    const next = new File(["y"], "new.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(uploadBinary).toHaveBeenCalledWith("42", "img", next);
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("new.png");
    });
  });

  it("does not upload when Close is cancelled after an image pick", async () => {
    const uploadBinary = vi.fn();
    const saveFields = vi.fn();
    const confirmLeave = vi.fn().mockReturnValue(false);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                confirmLeaveUnsaved={confirmLeave}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percImage",
                  name: "Hero",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Hero" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "img", label: "Image", control: "sys_webImageFX" },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "img",
                  filename: "old.png",
                  contentType: "image/png",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("old.png");
    });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [new File(["y"], "new.png", { type: "image/png" })] },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(confirmLeave).toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not replace an image on an empty selection or HTTP 400/403/409", async () => {
    const uploadBinary = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {},
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Hero" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percImage",
                  name: "Hero",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Hero" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "img", label: "Image", control: "sys_webImageFX" },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "img",
                  filename: "old.png",
                  contentType: "image/png",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("old.png");
    });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [] },
    });
    expect(screen.getByTestId("editor-file-name-img").textContent).toBe("old.png");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-file-name-img").textContent).toBe("old.png");

    const next = new File(["y"], "new.png", { type: "image/png" });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /could not be uploaded/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();

    uploadBinary.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /not allowed to upload an image/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();

    uploadBinary.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: {},
    });
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /was not replaced/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("replaces a stored file on save and shows the reloaded name", async () => {
    let replaced = false;
    const next = new File(["y"], "next.pdf", { type: "application/pdf" });
    const uploadBinary = vi.fn().mockImplementation(async () => {
      replaced = true;
      return {
        contentId: "42",
        field: "item_file_attachment",
        filename: "next.pdf",
        contentType: "application/pdf",
        present: true,
      };
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Brief" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: replaced ? "next.pdf" : "brief.pdf",
                  contentType: "application/pdf",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "brief.pdf",
      );
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(uploadBinary).toHaveBeenCalledWith("42", "item_file_attachment", next);
    expect(saveFields).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "next.pdf",
      );
    });
  });

  it("does not replace a stored file when Close is cancelled", async () => {
    const uploadBinary = vi.fn();
    const saveFields = vi.fn();
    const confirmLeave = vi.fn().mockReturnValue(false);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                confirmLeaveUnsaved={confirmLeave}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: "brief.pdf",
                  contentType: "application/pdf",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "brief.pdf",
      );
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [new File(["y"], "next.pdf", { type: "application/pdf" })] },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(confirmLeave).toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "next.pdf",
    );
  });

  it("does not replace a file on an empty selection or HTTP 400/403/409", async () => {
    const uploadBinary = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {},
    });
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Brief" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: "brief.pdf",
                  contentType: "application/pdf",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "brief.pdf",
      );
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [] },
    });
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "brief.pdf",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "brief.pdf",
    );

    const next = new File(["y"], "next.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /could not be uploaded/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-save-error").textContent).not.toMatch(/image/i);

    uploadBinary.mockRejectedValueOnce({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /not allowed to upload a file/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();

    uploadBinary.mockRejectedValueOnce({
      status: 409,
      statusText: "Conflict",
      body: {},
    });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [next] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /was not replaced/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "next.pdf",
    );
  });

  it("clears a stored file only when save runs", async () => {
    const clearBinary = vi.fn().mockResolvedValue({
      contentId: "42",
      field: "item_file_attachment",
      filename: "",
      contentType: "",
      present: false,
    });
    const uploadBinary = vi.fn();
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      fields: [{ name: "sys_title", value: "Brief" }],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                saveFields={saveFields}
                uploadBinary={uploadBinary}
                clearBinary={clearBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: "brief.pdf",
                  contentType: "application/pdf",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const clear = await screen.findByTestId("editor-file-clear-item_file_attachment");
    fireEvent.click(clear);
    expect(clearBinary).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(clearBinary).toHaveBeenCalledWith("42", "item_file_attachment");
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).toHaveBeenCalled();
  });

  it("keeps clear 403 and 400 on the field", async () => {
    const clearBinary = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={async () => undefined}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                saveFields={async () => ({
                  contentId: "42",
                  contentType: "percFile",
                  name: "Brief",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Brief" }],
                })}
                clearBinary={clearBinary}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "item_file_attachment",
                      label: "File",
                      control: "sys_File",
                    },
                  ],
                })}
                loadBinaryMeta={async () => ({
                  contentId: "42",
                  field: "item_file_attachment",
                  filename: "brief.pdf",
                  contentType: "application/pdf",
                  present: true,
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(await screen.findByTestId("editor-file-clear-item_file_attachment"));
    fireEvent.click(screen.getByTestId("editor-save"));
    const error = await screen.findByTestId("editor-field-error-item_file_attachment");
    expect(error.textContent).toMatch(/not allowed to clear/i);
    expect(error.textContent).toContain("item_file_attachment");
    expect(screen.getByTestId("editor-form")).toBeTruthy();
    expect(screen.queryByTestId("editor-saved")).toBeNull();

    clearBinary.mockRejectedValueOnce({
      status: 400,
      statusText: "Bad Request",
      body: {},
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-item_file_attachment").textContent).toMatch(
        /could not be cleared/i,
      );
    });
  });

  it("opens the promote form without checkout", async () => {
    const checkout = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=promote"]}>
        <Routes>
          <Route
            path="/editor"
            element={<EditorHost checkout={checkout} loadFields={vi.fn()} />}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    expect(checkout).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("renders keyword select when field and catalog values are numbers", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percRichText",
      name: "Intro",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Intro" },
        { name: "keywords", value: 7 as unknown as string },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "keywords",
                      label: "Keywords",
                      control: "sys_DropDownSingle",
                    },
                  ],
                })}
                loadKeywords={async () =>
                  [
                    {
                      value: 7,
                      label: "keywords",
                      choices: [
                        { value: 7, label: "Seven" },
                        { value: 8, label: "Eight" },
                      ],
                    },
                  ] as never
                }
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByText("Seven")).toBeTruthy();
    });
    const select = screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
    expect(select.getAttribute("data-editor-kind")).toBe("keyword");
    expect(select.value).toBe("7");
    expect(screen.queryByTestId("editor-error")).toBeNull();
  });
});

describe("EditorHost date calendar fields (#4569)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders a date widget, persists yyyy-MM-dd, and maps 400 onto the field", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percEvent",
      name: "Event",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Event" },
        { name: "sys_contentstartdate", value: "2026-01-01" },
      ],
    });
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {
        Error: {
          message: "sys_contentstartdate is not a valid date",
          errorData: "sys_contentstartdate",
        },
      },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    {
                      name: "sys_contentstartdate",
                      label: "Start",
                      control: "sys_CalendarSimple",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("date");
    expect(input.type).toBe("date");
    fireEvent.change(input, { target: { value: "2026-09-18" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "sys_contentstartdate")?.value).toBe(
      "2026-09-18",
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate")).toBeTruthy();
    });
  });

  it("keeps date widgets read-only in view mode", async () => {
    const checkout = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Event",
                  checkoutUser: "",
                  fields: [{ name: "sys_contentstartdate", value: "2026-09-18" }],
                })}
                loadType={async () => ({
                  fields: [
                    {
                      name: "sys_contentstartdate",
                      label: "Start",
                      control: "sys_CalendarSimple",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement;
    expect(input.readOnly || input.disabled).toBe(true);
  });
});

describe("EditorHost clear optional date (#5039)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function dateHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    startDate?: string;
    eventAt?: string;
    startRequired?: boolean;
    onlyStart?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holders so the post-save reload (#5768) serves the last-saved
    // values instead of a stale fixture copy.
    startDateRef?: { current: string };
    eventAtRef?: { current: string };
  }) {
    const startDate = opts.startDate ?? "2026-01-01";
    const eventAt = opts.eventAt ?? "2026-01-01 09:00:00";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => {
          const loaded = [
            { name: "sys_title", value: "Event" },
            {
              name: "sys_contentstartdate",
              value: opts.startDateRef ? opts.startDateRef.current : startDate,
            },
          ];
          if (!opts.onlyStart) {
            loaded.push({
              name: "event_at",
              value: opts.eventAtRef ? opts.eventAtRef.current : eventAt,
            });
          }
          return {
            contentId: "42",
            contentType: "percEvent",
            name: "Event",
            checkoutUser: "admin",
            revision: 3,
            fields: loaded,
          };
        }}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "sys_contentstartdate",
              label: "Start",
              control: "sys_CalendarSimple",
              required: opts.startRequired === true,
            },
            ...(opts.onlyStart
              ? []
              : [
                  {
                    name: "event_at",
                    label: "Event at",
                    control: "sys_CalendarSimple",
                    dataType: "datetime",
                  },
                ]),
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves cleared optional date and datetime and shows them empty after reload", async () => {
    const startRef = { current: "2026-01-01" };
    const eventAtRef = { current: "2026-01-01 09:00:00" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      startRef.current =
        body.fields.find((f) => f.name === "sys_contentstartdate")?.value ?? startRef.current;
      eventAtRef.current =
        body.fields.find((f) => f.name === "event_at")?.value ?? eventAtRef.current;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const host = dateHost({ saveFields, startDateRef: startRef, eventAtRef });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={host} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-sys_contentstartdate")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect(
      (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
    ).toBe("");
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "sys_contentstartdate")?.value).toBe("");
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("");
    expect(screen.queryByTestId("editor-date-clear-sys_contentstartdate")).toBeNull();
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={dateHost({ saveFields, startDateRef: startRef, eventAtRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
      ).toBe("");
    });
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
  });

  it("does not save when Close cancels an unsaved date clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={dateHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-sys_contentstartdate")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
    ).toBe("");
  });

  it("does not claim success when a required date is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={dateHost({ saveFields, startRequired: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-sys_contentstartdate")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /required/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a date save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={dateHost({
              saveFields,
              onlyStart: true,
            })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-sys_contentstartdate")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
  });
});

describe("EditorHost save datetime (#5092)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function datetimeHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    eventAt?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    eventAtRef?: { current: string };
  }) {
    const eventAt = opts.eventAt ?? "2026-01-01 09:00:00";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "sys_title", value: "Event" },
            { name: "event_at", value: opts.eventAtRef ? opts.eventAtRef.current : eventAt },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "event_at",
              label: "Event at",
              control: "sys_CalendarSimple",
              dataType: "datetime",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a datetime-local value and shows the same date and time after reload", async () => {
    const eventAtRef = { current: "2026-01-01 09:00:00" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      eventAtRef.current =
        body.fields.find((f) => f.name === "event_at")?.value ?? eventAtRef.current;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAtRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-event_at") as HTMLInputElement).value,
      ).toBe("2026-01-01T09:00");
    });
    const input = screen.getByTestId("editor-field-event_at") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("datetime");
    expect(input.type).toBe("datetime-local");
    fireEvent.change(input, { target: { value: "2026-09-18T14:30" } });
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
      "2026-09-18T14:30",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("2026-09-18 14:30:00");
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
      "2026-09-18T14:30",
    );
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAtRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
        "2026-09-18T14:30",
      );
    });
  });

  it("does not save when Close cancels an unsaved datetime change", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={datetimeHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-event_at") as HTMLInputElement).value,
      ).toBe("2026-01-01T09:00");
    });
    fireEvent.change(screen.getByTestId("editor-field-event_at"), {
      target: { value: "2026-09-18T14:30" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
      "2026-09-18T14:30",
    );
  });

  it("does not claim success when a required datetime is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-event_at")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a datetime save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-event_at") as HTMLInputElement).value,
      ).toBe("2026-01-01T09:00");
    });
    fireEvent.change(screen.getByTestId("editor-field-event_at"), {
      target: { value: "2026-09-18T14:30" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("2026-09-18 14:30:00");
  });
});

describe("EditorHost clear datetime (#5122)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function datetimeHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    eventAt?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    eventAtRef?: { current: string };
  }) {
    const eventAt = opts.eventAt ?? "2026-01-01 09:00:00";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "sys_title", value: "Event" },
            { name: "event_at", value: opts.eventAtRef ? opts.eventAtRef.current : eventAt },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "event_at",
              label: "Event at",
              control: "sys_CalendarSimple",
              dataType: "datetime",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared datetime and shows it empty after reload", async () => {
    const eventAtRef = { current: "2026-01-01 09:00:00" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      eventAtRef.current =
        body.fields.find((f) => f.name === "event_at")?.value ?? eventAtRef.current;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAtRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-event_at") as HTMLInputElement).value,
      ).toBe("2026-01-01T09:00");
    });
    expect(
      screen.getByTestId("editor-field-event_at").getAttribute("data-editor-kind"),
    ).toBe("datetime");
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("");
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAtRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    });
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not save when Close cancels an unsaved datetime clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={datetimeHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-event_at")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success when a required datetime is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-event_at")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not offer Clear on a datetime in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Event",
                  checkoutUser: "",
                  fields: [{ name: "event_at", value: "2026-01-01 09:00:00" }],
                })}
                loadType={async () => ({
                  fields: [
                    {
                      name: "event_at",
                      label: "Event at",
                      control: "sys_CalendarSimple",
                      dataType: "datetime",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-event_at") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("datetime");
    expect(input.value).toBe("2026-01-01T09:00");
    expect(input.disabled || input.readOnly).toBe(true);
    expect(screen.queryByTestId("editor-date-clear-event_at")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("does not claim the field was cleared for HTTP 400, 403, or 409", async () => {
    const eventAt = "2026-01-01 09:00:00";
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAt })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-date-clear-event_at")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("");
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={datetimeHost({ saveFields, eventAt })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
        "2026-01-01T09:00",
      );
    });
    expect(screen.getByTestId("editor-date-clear-event_at")).toBeTruthy();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost HTML field save (#4680)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("saves TipTap HTML through PUT fields (#5902)", async () => {
    stubJsdomCaretRects();
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percRichText",
      name: "Intro",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Intro" },
        { name: "text", value: "<p>Bye</p>" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "admin",
                  fields: [
                    { name: "sys_title", value: "Intro" },
                    { name: "text", value: "<p>Hi</p>" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "text", label: "Body", control: "sys_default_richtext_editor" },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "text")?.value).toContain("Bye");
  });

  it("blocks XSS markup before PUT and maps unnamed HTTP 400 onto the html field", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "admin",
                  fields: [
                    { name: "sys_title", value: "Intro" },
                    { name: "text", value: "<p><script>alert(1)</script></p>" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "text", label: "Body", control: "sys_default_richtext_editor" },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    // TipTap-only (#5902): the draft seeds from the loaded value, so the
    // save-side HTML gate refuses the seeded script markup with no edit.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text")).toBeTruthy();
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("maps unnamed HTTP 400 onto the html field", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { Error: { message: "HTML rejected" } },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "admin",
                  fields: [
                    { name: "sys_title", value: "Intro" },
                    { name: "text", value: "<p>Hi</p>" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox" },
                    { name: "text", label: "Body", control: "sys_default_richtext_editor" },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    // The loaded draft already carries clean HTML; the rejecting save maps
    // the unnamed 400 onto the html field with no edit required.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /could not be saved/i,
    );
  });

  it("keeps html widgets read-only in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "",
                  fields: [{ name: "text", value: "<p>Hi</p>" }],
                })}
                loadType={async () => ({
                  fields: [{ name: "text", label: "Body", control: "sys_default_richtext_editor" }],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    // TipTap-only (#5902): view mode renders the read-only TipTap surface —
    // no toolbar, no clear button, no save.
    const editable = screen.getByTestId("editor-field-text");
    expect(editable.getAttribute("data-editor-kind")).toBe("html");
    expect(editable.getAttribute("data-editor-engine")).toBe("tiptap");
    expect(editable.getAttribute("contenteditable")).toBe("false");
    expect(screen.queryByTestId("editor-html-clear-text")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("saves sys_EditBox maxtext through PUT and keeps line breaks", async () => {
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "description", value: "line one\nline two" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "description", value: "line one" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox", dataType: "text" },
                    {
                      name: "description",
                      label: "Description",
                      control: "sys_EditBox",
                      dataType: "maxtext",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-description")).toBeTruthy();
    });
    const area = screen.getByTestId("editor-field-description") as HTMLTextAreaElement;
    expect(area.getAttribute("data-editor-kind")).toBe("longtext");
    fireEvent.change(area, { target: { value: "line one\nline two" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(saved.fields.find((f) => f.name === "description")?.value).toBe(
      "line one\nline two",
    );
  });

  it("blocks a NUL in long text before PUT", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "description", value: "ok" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "description",
                      label: "Description",
                      control: "sys_TextArea",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-description")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-description"), {
      target: { value: "bad\u0000value" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description")).toBeTruthy();
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("maps unnamed HTTP 400 onto the long-text field", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { Error: { message: "rejected" } },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "description", value: "ok" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "description",
                      label: "Description",
                      control: "sys_TextArea",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-description")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-description"), {
      target: { value: "updated\nbody" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /long text could not be saved/i,
    );
  });

  it("keeps long-text read-only in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "",
                  fields: [{ name: "description", value: "line one" }],
                })}
                loadType={async () => ({
                  fields: [
                    {
                      name: "description",
                      label: "Description",
                      control: "sys_EditBox",
                      dataType: "maxtext",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const area = screen.getByTestId("editor-field-description") as HTMLTextAreaElement;
    expect(area.readOnly).toBe(true);
    expect(screen.queryByTestId("editor-longtext-clear-description")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  function longTextHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    value?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    valueRef?: { current: string };
  }) {
    const value = opts.value ?? "line one";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 2,
          fields: [
            { name: "sys_title", value: "Home" },
            { name: "description", value: opts.valueRef ? opts.valueRef.current : value },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox", dataType: "text" },
            {
              name: "description",
              label: "Description",
              control: "sys_TextArea",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared optional long-text field and shows it empty after reload", async () => {
    const storedRef = { current: "line one" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      storedRef.current =
        body.fields.find((f) => f.name === "description")?.value ?? storedRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 3,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={longTextHost({ saveFields, valueRef: storedRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-longtext-clear-description")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-longtext-clear-description"));
    expect((screen.getByTestId("editor-field-description") as HTMLTextAreaElement).value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "description")?.value).toBe("");
    expect(screen.queryByTestId("editor-longtext-clear-description")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={longTextHost({ saveFields, valueRef: storedRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-description") as HTMLTextAreaElement).value).toBe(
        "",
      );
    });
  });

  it("does not save when Close cancels an unsaved long-text clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={longTextHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-longtext-clear-description")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-longtext-clear-description"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-description") as HTMLTextAreaElement).value).toBe("");
  });

  it("does not claim success when required long text is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={longTextHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-longtext-clear-description")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-longtext-clear-description"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a long-text clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={longTextHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-longtext-clear-description")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-longtext-clear-description"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
  });

  it("saves an in-range sys_Number and blocks non-numeric input", async () => {
    const saveFields = vi.fn().mockResolvedValue({
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "qty", value: "7" },
      ],
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "qty", value: "1" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "sys_title", label: "Title", control: "sys_EditBox", dataType: "text" },
                    {
                      name: "qty",
                      label: "Quantity",
                      control: "sys_Number",
                      dataType: "integer",
                      controlProperties: [
                        { name: "minimum", value: "0" },
                        { name: "maximum", value: "10" },
                      ],
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-qty")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-qty") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    fireEvent.change(input, { target: { value: "abc" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/valid number/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "11" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/range/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const sent = saveFields.mock.calls[0][1] as {
      fields: { name: string; value: string; dataType?: string; minimum?: string; maximum?: string }[];
    };
    const qty = sent.fields.find((field) => field.name === "qty");
    expect(qty).toMatchObject({
      value: "7",
      dataType: "integer",
      minimum: "0",
      maximum: "10",
    });
  });

  it("maps a numeric fields HTTP 400 onto the number field", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "Field 'qty' is not a valid number." },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "qty", value: "1" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "qty",
                      label: "Quantity",
                      control: "sys_Number",
                      dataType: "integer",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-qty")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "4" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/number could not be saved/i);
  });

  it("keeps a number field read-only in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "",
                  fields: [{ name: "qty", value: "3" }],
                })}
                loadType={async () => ({
                  fields: [
                    {
                      name: "qty",
                      label: "Quantity",
                      control: "sys_Number",
                      dataType: "integer",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-qty") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(screen.queryByTestId("editor-number-clear-qty")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

describe("EditorHost clear optional number (#5070)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function numberHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    qty?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    qtyRef?: { current: string };
  }) {
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "sys_title", value: "Home" },
            { name: "qty", value: opts.qtyRef ? opts.qtyRef.current : (opts.qty ?? "4") },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              required: opts.required === true,
              controlProperties: [
                { name: "minimum", value: "0" },
                { name: "maximum", value: "10" },
              ],
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared optional number and shows it empty after reload", async () => {
    const qtyRef = { current: "4" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      qtyRef.current = body.fields.find((f) => f.name === "qty")?.value ?? qtyRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields, qtyRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-number-clear-qty"));
    expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "qty")?.value).toBe("");
    expect(screen.queryByTestId("editor-number-clear-qty")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields, qtyRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("");
    });
  });

  it("does not save when Close cancels an unsaved number clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={numberHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-number-clear-qty"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success when a required number is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-number-clear-qty"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for non-numeric or out-of-range values", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-qty")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "abc" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/valid number/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "11" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/range/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a number clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-number-clear-qty"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
  });
});

});

describe("EditorHost clear optional HTML (#5071)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function htmlHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    body?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    bodyRef?: { current: string };
  }) {
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percRichText",
          name: "Intro",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "sys_title", value: "Intro" },
            { name: "text", value: opts.bodyRef ? opts.bodyRef.current : (opts.body ?? "<p>Hi</p>") },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "text",
              label: "Body",
              control: "sys_default_richtext_editor",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared optional HTML body and shows it empty after reload", async () => {
    const bodyRef = { current: "<p>Hi</p>" };
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      bodyRef.current = payload.fields.find((f) => f.name === "text")?.value ?? bodyRef.current;
      return {
        contentId: "42",
        contentType: "percRichText",
        name: "Intro",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields, bodyRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-html-clear-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    // TipTap-only (#5902): the cleared draft empties the TipTap document, so
    // the loaded "Hi" content is gone and the clear button hides.
    expect(screen.queryByText("Hi")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "text")?.value).toBe("");
    expect(screen.queryByTestId("editor-html-clear-text")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields, bodyRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    expect(screen.queryByText("Hi")).toBeNull();
    expect(screen.queryByTestId("editor-html-clear-text")).toBeNull();
  });

  it("does not save when Close cancels an unsaved HTML clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={htmlHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-html-clear-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success when a required HTML field is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-html-clear-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on an HTML clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-html-clear-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
  });
});

describe("EditorHost clear optional single-line text (#5205)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function textHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    summary?: string;
    required?: boolean;
    withTitle?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    summaryRef?: { current: string };
  }) {
    const summary = opts.summary ?? "Hello";
    const schema = [
      ...(opts.withTitle === false
        ? []
        : [{ name: "sys_title", label: "Title", control: "sys_EditBox", dataType: "text" }]),
      {
        name: "summary",
        label: "Summary",
        control: "sys_EditBox",
        dataType: "text",
        required: opts.required === true,
      },
    ];
    const summaryValue = (): string =>
      opts.summaryRef ? opts.summaryRef.current : summary;
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            ...(opts.withTitle === false
              ? []
              : [{ name: "sys_title", value: "Home" }]),
            { name: "summary", value: summaryValue() },
          ],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({ fields: schema })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared optional text field and shows it empty after reload", async () => {
    const summaryRef = { current: "Hello" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      summaryRef.current =
        body.fields.find((f) => f.name === "summary")?.value ?? summaryRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summaryRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-text-clear-summary")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-summary") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("text");
    fireEvent.click(screen.getByTestId("editor-text-clear-summary"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "summary")?.value).toBe("");
    expect(sent.fields.find((f) => f.name === "sys_title")?.value).toBe("Home");
    expect(screen.queryByTestId("editor-text-clear-summary")).toBeNull();
    expect(screen.getByTestId("editor-text-clear-sys_title")).toBeTruthy();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summaryRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("");
    });
    expect((screen.getByTestId("editor-field-sys_title") as HTMLInputElement).value).toBe("Home");
  });

  it("does not save when Close cancels an unsaved text clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={textHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-text-clear-summary")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-text-clear-summary"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("");
  });

  it("does not claim success when a required text field is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-text-clear-summary")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-text-clear-summary"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a text clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={textHost({ saveFields, withTitle: false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-text-clear-summary")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-text-clear-summary"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, withTitle: false })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("Hello");
    });
  });

  it("does not offer Clear text in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route path="/editor" element={textHost({})} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-summary") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(input.value).toBe("Hello");
    expect(screen.queryByTestId("editor-text-clear-summary")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });
});

describe("EditorHost save single-line text (#5206)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function textHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    summary?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    summaryRef?: { current: string };
  }) {
    const summary = opts.summary ?? "Hello";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "summary", value: opts.summaryRef ? opts.summaryRef.current : summary }],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            {
              name: "summary",
              label: "Summary",
              control: "sys_EditBox",
              dataType: "text",
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a new single-line text value and shows it after reload", async () => {
    const summaryRef = { current: "Hello" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      summaryRef.current =
        body.fields.find((f) => f.name === "summary")?.value ?? summaryRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summaryRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    const input = screen.getByTestId("editor-field-summary") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("text");
    fireEvent.change(input, { target: { value: "Updated headline" } });
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
      "Updated headline",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields).toEqual([{ name: "summary", value: "Updated headline" }]);
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
      "Updated headline",
    );
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summaryRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Updated headline",
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not save when Close cancels an unsaved text change", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={textHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "Updated headline" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
      "Updated headline",
    );
  });

  it("does not claim success for HTTP 400, 403, or 409 on a text save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "Updated headline" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "summary")?.value).toBe("Updated headline");
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost refuse a single-line text NUL (#5388)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function textHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    summary?: string;
    description?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const summary = opts.summary ?? "Hello";
    const description = opts.description ?? "line one";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "summary", value: summary },
            { name: "description", value: description },
          ],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "summary",
              label: "Summary",
              control: "sys_EditBox",
              dataType: "text",
            },
            {
              name: "description",
              label: "Description",
              control: "sys_TextArea",
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("refuses a single-line NUL before PUT and keeps the previous text after reload", async () => {
    const saveFields = vi.fn();
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    const input = screen.getByTestId("editor-field-summary") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("text");
    fireEvent.change(input, { target: { value: "bad\u0000value" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /correct the text fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-summary").getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
  });

  it("does not write when Close cancels an unsaved single-line NUL", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={textHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-summary")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "bad\u0000value" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary single-line value", async () => {
    let summary = "Hello";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      summary = body.fields.find((f) => f.name === "summary")?.value ?? summary;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summary })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "Updated headline" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "summary")?.value).toBe("Updated headline");
    expect(String(sent.fields.find((f) => f.name === "summary")?.value)).not.toContain(
      "\u0000",
    );
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields: vi.fn(), summary })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Updated headline",
      );
    });
  });

  it("does not treat HTTP 400 on a single-line text save as success", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "rejected" },
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 3,
                  fields: [{ name: "summary", value: "Hello" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "summary",
                      label: "Summary",
                      control: "sys_EditBox",
                      dataType: "text",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "Rejected headline" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 3,
                  fields: [{ name: "summary", value: "Hello" }],
                })}
                saveFields={vi.fn()}
                loadType={async () => ({
                  fields: [
                    {
                      name: "summary",
                      label: "Summary",
                      control: "sys_EditBox",
                      dataType: "text",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
  });

  it("still refuses a long-text NUL with the long-text message", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-description")).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-field-description").getAttribute("data-editor-kind"),
    ).toBe("longtext");
    fireEvent.change(screen.getByTestId("editor-field-description"), {
      target: { value: "x\u0000y" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /long text fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-error-summary").textContent).toMatch(
      /description/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
  });
});

describe("EditorHost refuse an HTML NUL (#5389)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function htmlHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    html?: string;
    notes?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
    includeLongText?: boolean;
  }) {
    const html = opts.html ?? "<p>Hi</p>";
    const notes = opts.notes ?? "line one";
    const fields = opts.includeLongText
      ? [
          { name: "text", value: html },
          { name: "description", value: notes },
        ]
      : [{ name: "text", value: html }];
    const typeFields = opts.includeLongText
      ? [
          { name: "text", label: "Body", control: "sys_default_richtext_editor" },
          { name: "description", label: "Description", control: "sys_TextArea" },
        ]
      : [{ name: "text", label: "Body", control: "sys_default_richtext_editor" }];
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percRichText",
          name: "Intro",
          checkoutUser: "admin",
          revision: 3,
          fields,
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({ fields: typeFields })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("refuses an HTML NUL before PUT and keeps the previous HTML after reload", async () => {
    const saveFields = vi.fn();
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={htmlHost({ saveFields, html: "<p>bad\u0000value</p>" })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    // TipTap-only (#5902): the draft seeds from the loaded value, so the
    // save-side NUL gate refuses it with no edit.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /correct the HTML fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-text").getAttribute("aria-invalid")).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hi");
  });

  it("does not write when Close cancels an unsaved HTML NUL", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              htmlHost({
                saveFields,
                html: "<p>bad\u0000value</p>",
                confirmLeaveUnsaved: () => false,
              })
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves ordinary HTML", async () => {
    stubJsdomCaretRects();
    let html = "<p>Hi</p>";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      html = body.fields.find((f) => f.name === "text")?.value ?? html;
      return {
        contentId: "42",
        contentType: "percRichText",
        name: "Intro",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields, html })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "text")?.value).toContain("Bye");
    expect(String(sent.fields.find((f) => f.name === "text")?.value)).not.toContain("\u0000");
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields: vi.fn(), html })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Bye");
  });

  it("does not treat HTTP 400 on an HTML save as success", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "rejected" },
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hi");
    // The rejecting save maps the unnamed 400 onto the html field with no
    // edit required.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Hi");
  });

  it("still refuses unsafe HTML with the unsafe-HTML message", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={htmlHost({ saveFields, html: "<p><script>alert(1)</script></p>" })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    // TipTap-only (#5902): the draft seeds from the loaded value, so the
    // save-side HTML gate refuses the seeded script markup with no edit.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
        /script or event markup/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("still refuses a long-text NUL with the long-text message", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={htmlHost({ saveFields, includeLongText: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-description")).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-field-description").getAttribute("data-editor-kind"),
    ).toBe("longtext");
    fireEvent.change(screen.getByTestId("editor-field-description"), {
      target: { value: "x\u0000y" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-description").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /long text fields before saving/i,
    );
    expect(screen.queryByTestId("editor-field-error-text")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });
});

describe("EditorHost refuse a TipTap rich-text NUL (#5696)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function tiptapHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    html?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const html = opts.html ?? "<p>Hi</p>";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percRichText",
          name: "Intro",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "text", value: html }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [{ name: "text", label: "Body", control: "sys_default_richtext_editor" }],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  function tiptapRoute(element: React.ReactElement) {
    return (
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>
    );
  }

  function defaultRoute(element: React.ReactElement) {
    return (
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>
    );
  }

  function legacyEngineRoute(element: React.ReactElement) {
    return (
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit&engine=tinymce"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>
    );
  }

  beforeEach(() => {
    stubJsdomCaretRects();
  });

  it("refuses a TipTap NUL before PUT and keeps the previous HTML after reload", async () => {
    const saveFields = vi.fn();
    const view = render(tiptapRoute(tiptapHost({ saveFields, html: "<p>bad\u0000value</p>" })));
    const editable = await screen.findByTestId("editor-field-text");
    expect(editable.getAttribute("data-editor-kind")).toBe("html");
    expect(editable.getAttribute("data-editor-engine")).toBe("tiptap");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /correct the HTML fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-text").getAttribute("aria-invalid")).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    view.unmount();
    render(
      tiptapRoute(tiptapHost({ saveFields: vi.fn(), html: "<p>bad\u0000value</p>" })),
    );
    const reloaded = await screen.findByTestId("editor-field-text");
    expect(reloaded.getAttribute("data-editor-engine")).toBe("tiptap");
  });

  it("renders TipTap by default with no engine flag (#5758)", async () => {
    render(defaultRoute(tiptapHost({ saveFields: vi.fn() })));
    const editable = await screen.findByTestId("editor-field-text");
    expect(editable.getAttribute("data-editor-kind")).toBe("html");
    expect(editable.getAttribute("data-editor-engine")).toBe("tiptap");
    await screen.findByText("Hi");
  });

  it("ignores the legacy ?engine=tinymce param and renders TipTap (#5902)", async () => {
    render(legacyEngineRoute(tiptapHost({ saveFields: vi.fn() })));
    const editable = await screen.findByTestId("editor-field-text");
    expect(editable.getAttribute("data-editor-kind")).toBe("html");
    expect(editable.getAttribute("data-editor-engine")).toBe("tiptap");
    expect(editable.tagName).not.toBe("TEXTAREA");
    await screen.findByText("Hi");
  });

  it("refuses a TipTap fragment edit carrying a NUL before PUT", async () => {
    const saveFields = vi.fn();
    render(tiptapRoute(tiptapHost({ saveFields })));
    await screen.findByText("Hi");
    // Plain-text fragments insert as text (no markup parse), so an embedded
    // NUL reaches the document and the row value the save gate reads.
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "xa\u0000yb" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /correct the HTML fields before saving/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary TipTap fragment edit", async () => {
    let html = "<p>Hi</p>";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      html = body.fields.find((f) => f.name === "text")?.value ?? html;
      return {
        contentId: "42",
        contentType: "percRichText",
        name: "Intro",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    render(tiptapRoute(tiptapHost({ saveFields })));
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "text")?.value).toContain("Bye");
    expect(String(sent.fields.find((f) => f.name === "text")?.value)).not.toContain("\u0000");
  });

  it("does not write when Close cancels an unsaved TipTap edit", async () => {
    const saveFields = vi.fn();
    render(tiptapRoute(tiptapHost({ saveFields, confirmLeaveUnsaved: () => false })));
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it.each([
    { status: 400, message: /could not be saved/i },
    { status: 403, message: /not allowed/i },
    { status: 409, message: /newer revision/i },
  ])("does not treat HTTP $status on a TipTap save as success", async ({ status, message }) => {
    const saveFields = vi.fn().mockRejectedValue({
      status,
      body: { message: "rejected" },
    });
    render(tiptapRoute(tiptapHost({ saveFields })));
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Rejected</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(message);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
  });
});

describe("EditorHost refuse a link NUL (#5390)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function linkNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    page?: string;
    summary?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
    includeText?: boolean;
  }) {
    const page = opts.page ?? "594";
    const summary = opts.summary ?? "Hello";
    const fields = opts.includeText
      ? [
          { name: "summary", value: summary },
          { name: "page", value: page },
        ]
      : [{ name: "page", value: page }];
    const typeFields = opts.includeText
      ? [
          {
            name: "summary",
            label: "Summary",
            control: "sys_EditBox",
            dataType: "text",
          },
          {
            name: "page",
            label: "Page link",
            control: "sys_PageLink",
            dataType: "text",
          },
        ]
      : [
          {
            name: "page",
            label: "Page link",
            control: "sys_PageLink",
            dataType: "text",
          },
        ];
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields,
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({ fields: typeFields })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("refuses a link NUL before PUT and keeps the previous link after reload", async () => {
    const saveFields = vi.fn();
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
    const input = screen.getByTestId("editor-field-page") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("link");
    fireEvent.change(input, { target: { value: "594\u0000" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-page").textContent).not.toMatch(
      /content id or a site path/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /correct the link fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-page").getAttribute("aria-invalid")).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
  });

  it("does not write when Close cancels an unsaved link NUL", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={linkNulHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-page")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-page"), {
      target: { value: "594\u0000" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a content id, a GUID, and a folder path", async () => {
    let page = "594";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      page = body.fields.find((f) => f.name === "page")?.value ?? page;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields, page })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
    const cases = ["595", "0-101-594", "/Sites/Example/index"];
    for (let index = 0; index < cases.length; index += 1) {
      fireEvent.change(screen.getByTestId("editor-field-page"), {
        target: { value: cases[index] },
      });
      fireEvent.click(screen.getByTestId("editor-save"));
      await waitFor(() => {
        expect(saveFields).toHaveBeenCalledTimes(index + 1);
      });
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    }
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls.map((call) => {
      const body = call[1] as ItemEditorFields;
      return body.fields.find((f) => f.name === "page");
    });
    expect(sent[0]).toMatchObject({ value: "595", dataType: "link" });
    expect(sent[1]).toMatchObject({ value: "0-101-594", dataType: "link" });
    expect(sent[2]).toMatchObject({ value: "/Sites/Example/index", dataType: "link" });
    expect(sent.every((field) => !String(field?.value).includes("\u0000"))).toBe(true);
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields: vi.fn(), page })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe(
        "/Sites/Example/index",
      );
    });
  });

  it("does not treat HTTP 400 on a link save as success", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "rejected" },
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
    fireEvent.change(screen.getByTestId("editor-field-page"), { target: { value: "595" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields: vi.fn() })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
  });

  it("still refuses an invalid link with the shape message", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-page")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-page"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(
        /content id or a site path/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-page").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("still refuses a single-line NUL with the text message", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkNulHost({ saveFields, includeText: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-summary")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-field-summary").getAttribute("data-editor-kind")).toBe(
      "text",
    );
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "bad\u0000value" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /text fields before saving/i,
    );
    expect(screen.queryByTestId("editor-field-error-page")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });
});

describe("EditorHost refuse blank required single-line text (#5207)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function textHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    summary?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const summary = opts.summary ?? "Hello";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "summary", value: summary }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "summary",
              label: "Summary",
              control: "sys_EditBox",
              dataType: "text",
              required: true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredText(element: React.ReactElement): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Hello",
      );
    });
    return screen.getByTestId("editor-field-summary") as HTMLInputElement;
  }

  it("does not save a blank required text field and reloads the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredText(textHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("text");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(screen.getByTestId("editor-field-row-summary").getAttribute("data-required")).toBe(
      "true",
    );
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-summary"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-summary").getAttribute("data-required")).toBe(
      "true",
    );
    expect(
      (screen.getByTestId("editor-field-summary") as HTMLInputElement).getAttribute(
        "aria-required",
      ),
    ).toBe("true");
    cleanup();
    const reloaded = await openRequiredText(textHost({ saveFields }));
    expect(reloaded.value).toBe("Hello");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save whitespace-only required text and keeps the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredText(textHost({ saveFields }));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(within(screen.getByTestId("editor-field-row-summary")).getByTestId("editor-field-error-summary").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("   ");
    cleanup();
    const reloaded = await openRequiredText(textHost({ saveFields }));
    expect(reloaded.value).toBe("Hello");
  });

  it("does not write when Close cancels a blank required text edit", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredText(
      textHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("editor-field-row-summary").getAttribute("data-required")).toBe(
      "true",
    );
  });

  it("still saves a non-blank required text value", async () => {
    let summary = "Hello";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      summary = body.fields.find((f) => f.name === "summary")?.value ?? summary;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredText(textHost({ saveFields, summary }));
    fireEvent.change(input, { target: { value: "Updated headline" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields).toEqual([{ name: "summary", value: "Updated headline" }]);
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={textHost({ saveFields, summary })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe(
        "Updated headline",
      );
    });
  });
});

describe("EditorHost refuse blank required number (#5224)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function numberHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    qty?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const qty = opts.qty ?? "4";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "qty", value: qty }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              required: true,
              controlProperties: [
                { name: "minimum", value: "0" },
                { name: "maximum", value: "10" },
              ],
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredNumber(element: React.ReactElement): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("4");
    });
    return screen.getByTestId("editor-field-qty") as HTMLInputElement;
  }

  it("does not save a blank required number and reloads the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredNumber(numberHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(screen.getByTestId("editor-field-row-qty").getAttribute("data-required")).toBe("true");
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-qty"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-qty").getAttribute("data-required")).toBe("true");
    expect(
      (screen.getByTestId("editor-field-qty") as HTMLInputElement).getAttribute("aria-required"),
    ).toBe("true");
    cleanup();
    const reloaded = await openRequiredNumber(numberHost({ saveFields }));
    expect(reloaded.value).toBe("4");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save whitespace-only required number and keeps the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredNumber(numberHost({ saveFields }));
    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("   ");
    cleanup();
    const reloaded = await openRequiredNumber(numberHost({ saveFields }));
    expect(reloaded.value).toBe("4");
  });

  it("does not write when Close cancels a blank required number edit", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredNumber(
      numberHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("editor-field-row-qty").getAttribute("data-required")).toBe("true");
  });

  it("still saves a non-blank in-range required number", async () => {
    let qty = "4";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      qty = body.fields.find((f) => f.name === "qty")?.value ?? qty;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredNumber(numberHost({ saveFields, qty }));
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "qty")).toMatchObject({
      value: "7",
      dataType: "integer",
      minimum: "0",
      maximum: "10",
    });
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={numberHost({ saveFields, qty })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("7");
    });
  });
});

describe("EditorHost refuse a number outside its range (#5312)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function numberHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    qty?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const qty = opts.qty ?? "4";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "qty", value: qty }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              controlProperties: [
                { name: "minimum", value: "0" },
                { name: "maximum", value: "10" },
              ],
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openNumber(
    element: React.ReactElement,
    expected = "4",
  ): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe(expected);
    });
    return screen.getByTestId("editor-field-qty") as HTMLInputElement;
  }

  it("does not save a number below the minimum or above the maximum", async () => {
    const saveFields = vi.fn();
    const input = await openNumber(numberHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    fireEvent.change(input, { target: { value: "-1" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(
        /outside the allowed range/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /number fields before saving/i,
    );
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(input);
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.change(input, { target: { value: "11" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(
        /outside the allowed range/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openNumber(numberHost({ saveFields }));
    expect(reloaded.value).toBe("4");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an out-of-range edit", async () => {
    const saveFields = vi.fn();
    const input = await openNumber(
      numberHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(input, { target: { value: "-1" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("-1");
  });

  it("still saves an in-range number including the inclusive bounds", async () => {
    let qty = "4";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      qty = body.fields.find((f) => f.name === "qty")?.value ?? qty;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openNumber(numberHost({ saveFields, qty }));
    fireEvent.change(input, { target: { value: "0" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields.mock.calls[0][1].fields.find((f: { name: string }) => f.name === "qty")).toMatchObject({
      value: "0",
      dataType: "integer",
      minimum: "0",
      maximum: "10",
    });
    cleanup();
    const atMin = await openNumber(numberHost({ saveFields, qty }), "0");
    fireEvent.change(atMin, { target: { value: "10" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(2);
    });
    expect(saveFields.mock.calls[1][1].fields.find((f: { name: string }) => f.name === "qty")?.value).toBe(
      "10",
    );
    cleanup();
    const reloaded = await openNumber(numberHost({ saveFields, qty }), "10");
    expect(reloaded.value).toBe("10");
  });

  it("does not claim success when an in-range number save returns HTTP 400", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "Field 'qty' is outside the allowed range." },
    });
    const input = await openNumber(numberHost({ saveFields }));
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/range/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
    cleanup();
    const reloaded = await openNumber(numberHost({ saveFields }));
    expect(reloaded.value).toBe("4");
  });
});

describe("EditorHost refuse a number field NUL (#5557)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function numberNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    qty?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const qty = opts.qty ?? "4";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "qty", value: qty }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              required: opts.required === true,
              controlProperties: [
                { name: "minimum", value: "0" },
                { name: "maximum", value: "10" },
              ],
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openNumber(
    element: React.ReactElement,
    expected = "4",
  ): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe(expected);
    });
    return screen.getByTestId("editor-field-qty") as HTMLInputElement;
  }

  it("refuses a number NUL before PUT and keeps the previous integer after reload", async () => {
    const saveFields = vi.fn();
    const input = await openNumber(numberNulHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    expect(input.getAttribute("data-editor-numeric")).toBe("integer");
    fireEvent.change(input, { target: { value: "7\u0000" } });
    expect(input.getAttribute("data-editor-has-nul")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-qty").textContent).not.toMatch(/required/i);
    expect(screen.getByTestId("editor-field-error-qty").textContent).not.toMatch(/valid number/i);
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /number fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-qty").getAttribute("aria-invalid")).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openNumber(numberNulHost({ saveFields }));
    expect(reloaded.value).toBe("4");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved number NUL", async () => {
    const saveFields = vi.fn();
    const input = await openNumber(
      numberNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(input, { target: { value: "7\u0000" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary whole number", async () => {
    let qty = "4";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      qty = payload.fields.find((f) => f.name === "qty")?.value ?? qty;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openNumber(numberNulHost({ saveFields, qty }));
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "qty")?.value).toBe("7");
    expect(String(sent.fields.find((f) => f.name === "qty")?.value)).not.toContain("\u0000");
    cleanup();
    const reloaded = await openNumber(numberNulHost({ saveFields, qty }), "7");
    expect(reloaded.value).toBe("7");
  });

  it("leaves the required-blank number gate unchanged", async () => {
    const saveFields = vi.fn();
    const input = await openNumber(numberNulHost({ saveFields, required: true }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-field-error-qty").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a number save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const input = await openNumber(numberNulHost({ saveFields }));
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost save a decimal number (#5346)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function decimalHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    rate?: string;
    qty?: string;
    fields?: "both" | "float";
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holders so the post-save reload (#5768) serves the last-saved
    // values instead of a stale fixture copy.
    rateRef?: { current: string };
    qtyRef?: { current: string };
  }) {
    const rate = opts.rate ?? "1";
    const qty = opts.qty ?? "4";
    const floatOnly = opts.fields === "float";
    const rateSchema = {
      name: "rate",
      label: "Rate",
      control: "sys_Number",
      dataType: "float",
    };
    const qtySchema = {
      name: "qty",
      label: "Quantity",
      control: "sys_Number",
      dataType: "integer",
      controlProperties: [
        { name: "minimum", value: "0" },
        { name: "maximum", value: "10" },
      ],
    };
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: floatOnly
            ? [{ name: "rate", value: opts.rateRef ? opts.rateRef.current : rate }]
            : [
                { name: "rate", value: opts.rateRef ? opts.rateRef.current : rate },
                { name: "qty", value: opts.qtyRef ? opts.qtyRef.current : qty },
              ],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: floatOnly ? [rateSchema] : [rateSchema, qtySchema],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  function requireQty(qty: HTMLInputElement | null): HTMLInputElement {
    if (!qty) {
      throw new Error("integer field missing");
    }
    return qty;
  }

  async function openDecimal(
    element: React.ReactElement,
    expectedRate = "1",
    expectedQty: string | null = "4",
  ): Promise<{ rate: HTMLInputElement; qty: HTMLInputElement | null }> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe(
        expectedRate,
      );
    });
    const qty =
      expectedQty == null
        ? null
        : (screen.getByTestId("editor-field-qty") as HTMLInputElement);
    if (qty) {
      expect(qty.value).toBe(expectedQty);
    }
    return {
      rate: screen.getByTestId("editor-field-rate") as HTMLInputElement,
      qty,
    };
  }

  it("saves 1.5 on a float field and shows that decimal after reload", async () => {
    const rateRef = { current: "1" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      rateRef.current = body.fields.find((f) => f.name === "rate")?.value ?? rateRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const { rate: input } = await openDecimal(decimalHost({ saveFields, rateRef }));
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    expect(input.getAttribute("inputmode")).toBe("decimal");
    fireEvent.change(input, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields.mock.calls[0][1].fields.find((f: { name: string }) => f.name === "rate")).toMatchObject({
      value: "1.5",
      dataType: "float",
    });
    expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe("1.5");
    cleanup();
    const reloaded = await openDecimal(decimalHost({ saveFields, rateRef }), "1.5");
    expect(reloaded.rate.value).toBe("1.5");
  });

  it("does not save a decimal on an integer field and reloads the previous integer", async () => {
    const saveFields = vi.fn();
    const opened = await openDecimal(decimalHost({ saveFields }));
    const qty = requireQty(opened.qty);
    expect(qty.getAttribute("inputmode")).toBe("numeric");
    fireEvent.change(qty, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(/valid number/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /number fields before saving/i,
    );
    expect(qty.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(qty);
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openDecimal(decimalHost({ saveFields }));
    expect(requireQty(reloaded.qty).value).toBe("4");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved decimal", async () => {
    const saveFields = vi.fn();
    const { rate } = await openDecimal(
      decimalHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(rate, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe("1.5");
  });

  it("does not claim success for HTTP 400, 403, or 409 on a decimal save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const { rate } = await openDecimal(
      decimalHost({ saveFields, fields: "float" }),
      "1",
      null,
    );
    fireEvent.change(rate, { target: { value: "1.5" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    cleanup();
    const reloaded = await openDecimal(decimalHost({ saveFields, fields: "float" }), "1", null);
    expect(reloaded.rate.value).toBe("1");
  });

  it("still saves an in-range integer", async () => {
    let qty = "4";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      qty = body.fields.find((f) => f.name === "qty")?.value ?? qty;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const opened = await openDecimal(decimalHost({ saveFields, qty }));
    const input = requireQty(opened.qty);
    fireEvent.change(input, { target: { value: "7" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields.mock.calls[0][1].fields.find((f: { name: string }) => f.name === "qty")).toMatchObject({
      value: "7",
      dataType: "integer",
      minimum: "0",
      maximum: "10",
    });
    cleanup();
    const reloaded = await openDecimal(decimalHost({ saveFields, qty }), "1", "7");
    expect(requireQty(reloaded.qty).value).toBe("7");
  });
});

describe("EditorHost refuse a decimal field NUL (#5558)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function decimalNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    rate?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const rate = opts.rate ?? "1.5";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "rate", value: rate }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "rate",
              label: "Rate",
              control: "sys_Number",
              dataType: "float",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openDecimalNul(
    element: React.ReactElement,
    expected = "1.5",
  ): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe(expected);
    });
    return screen.getByTestId("editor-field-rate") as HTMLInputElement;
  }

  it("refuses a decimal NUL before PUT and keeps the previous decimal after reload", async () => {
    const saveFields = vi.fn();
    const input = await openDecimalNul(decimalNulHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("number");
    expect(input.getAttribute("data-editor-numeric")).toBe("float");
    fireEvent.change(input, { target: { value: "2.5\u0000" } });
    expect(input.getAttribute("data-editor-has-nul")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-rate").textContent).not.toMatch(/required/i);
    expect(screen.getByTestId("editor-field-error-rate").textContent).not.toMatch(/valid number/i);
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /number fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-rate").getAttribute("aria-invalid")).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openDecimalNul(decimalNulHost({ saveFields }));
    expect(reloaded.value).toBe("1.5");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved decimal NUL", async () => {
    const saveFields = vi.fn();
    const input = await openDecimalNul(
      decimalNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(input, { target: { value: "2.5\u0000" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary decimal", async () => {
    let rate = "1.5";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      rate = payload.fields.find((f) => f.name === "rate")?.value ?? rate;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openDecimalNul(decimalNulHost({ saveFields, rate }));
    fireEvent.change(input, { target: { value: "2.5" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "rate")?.value).toBe("2.5");
    expect(String(sent.fields.find((f) => f.name === "rate")?.value)).not.toContain("\u0000");
    cleanup();
    const reloaded = await openDecimalNul(decimalNulHost({ saveFields, rate }), "2.5");
    expect(reloaded.value).toBe("2.5");
  });

  it("leaves the required-blank number gate unchanged", async () => {
    const saveFields = vi.fn();
    const input = await openDecimalNul(decimalNulHost({ saveFields, required: true }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-field-error-rate").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a decimal save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const input = await openDecimalNul(decimalNulHost({ saveFields }));
    fireEvent.change(input, { target: { value: "2.5" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("leaves the whole-number NUL gate on the integer sibling", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 3,
                  fields: [
                    { name: "rate", value: "1.5" },
                    { name: "qty", value: "4" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "rate", label: "Rate", control: "sys_Number", dataType: "float" },
                    { name: "qty", label: "Quantity", control: "sys_Number", dataType: "integer" },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("4");
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), { target: { value: "7\u0000" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-qty").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-field-error-rate")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });
});

describe("EditorHost refuse a yes-no field NUL (#5559)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function yesNoNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    flag?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const flag = opts.flag ?? "yes";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "no_propagate", value: flag }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "no_propagate",
              label: "Propagate",
              control: "sys_SingleCheckBox",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openYesNo(
    element: React.ReactElement,
    expected = "yes",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value,
      ).toBe(expected);
    });
    return screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement;
  }

  function injectYesNoNul(select: HTMLSelectElement, value: string): void {
    if (!Array.from(select.options).some((opt) => opt.value === value)) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = "nul";
      select.appendChild(opt);
    }
    fireEvent.change(select, { target: { value } });
  }

  it("refuses a yes-no NUL before PUT and keeps the previous yes/no after reload", async () => {
    const saveFields = vi.fn();
    const select = await openYesNo(yesNoNulHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("yesno");
    injectYesNoNul(select, "no\u0000");
    expect(
      screen.getByTestId("editor-field-no_propagate").getAttribute("data-editor-has-nul"),
    ).toBe("true");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-no_propagate").textContent).not.toMatch(
      /required/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /yes-no fields before saving/i,
    );
    expect(
      screen.getByTestId("editor-field-no_propagate").getAttribute("aria-invalid"),
    ).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openYesNo(yesNoNulHost({ saveFields }));
    expect(reloaded.value).toBe("yes");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved yes-no NUL", async () => {
    const saveFields = vi.fn();
    const select = await openYesNo(
      yesNoNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    injectYesNoNul(select, "no\u0000");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary yes or no", async () => {
    let flag = "yes";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      flag = payload.fields.find((f) => f.name === "no_propagate")?.value ?? flag;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openYesNo(yesNoNulHost({ saveFields, flag }));
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "no_propagate")?.value).toBe("no");
    expect(String(sent.fields.find((f) => f.name === "no_propagate")?.value)).not.toContain(
      "\u0000",
    );
    cleanup();
    const reloaded = await openYesNo(yesNoNulHost({ saveFields, flag }), "no");
    expect(reloaded.value).toBe("no");
  });

  it("leaves the required-blank yes-no gate unchanged", async () => {
    const saveFields = vi.fn();
    const select = await openYesNo(yesNoNulHost({ saveFields, required: true }));
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-no_propagate").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a yes-no save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const select = await openYesNo(yesNoNulHost({ saveFields }));
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost save a yes-no field (#5586)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function yesNoSaveHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    flag?: string;
    summary?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
    readOnly?: boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    flagRef?: { current: string };
  }) {
    const flag = opts.flag ?? "yes";
    const summary = opts.summary ?? "Hello";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "no_propagate", value: opts.flagRef ? opts.flagRef.current : flag },
            { name: "summary", value: summary },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            {
              name: "no_propagate",
              label: "Propagate",
              control: "sys_SingleCheckBox",
              dataType: "boolean",
              readOnly: opts.readOnly === true,
            },
            {
              name: "summary",
              label: "Summary",
              control: "sys_EditBox",
              dataType: "text",
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openYesNo(
    element: React.ReactElement,
    expected = "yes",
    path = "/editor?contentId=42&mode=edit",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value,
      ).toBe(expected);
    });
    return screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement;
  }

  it("saves yes or no with boolean dataType and keeps the sibling text", async () => {
    const flagRef = { current: "yes" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      flagRef.current =
        body.fields.find((f) => f.name === "no_propagate")?.value ?? flagRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const select = await openYesNo(yesNoSaveHost({ saveFields, flagRef }));
    expect(select.getAttribute("data-editor-kind")).toBe("yesno");
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("Hello");
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "no_propagate")).toEqual({
      name: "no_propagate",
      value: "no",
      dataType: "boolean",
    });
    expect(sent.fields.find((f) => f.name === "summary")?.value).toBe("Hello");
    expect((screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value).toBe(
      "no",
    );
    cleanup();
    const reloaded = await openYesNo(yesNoSaveHost({ saveFields, flagRef }), "no");
    expect(reloaded.value).toBe("no");
    expect((screen.getByTestId("editor-field-summary") as HTMLInputElement).value).toBe("Hello");
  });

  it("does not write when Close cancels an unsaved yes-no change", async () => {
    const saveFields = vi.fn();
    const select = await openYesNo(
      yesNoSaveHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value).toBe(
      "no",
    );
  });

  it("does not save in view mode or when the yes-no field is schema read-only", async () => {
    const saveFields = vi.fn();
    const view = await openYesNo(
      yesNoSaveHost({ saveFields }),
      "yes",
      "/editor?contentId=42&mode=view",
    );
    expect(view.disabled).toBe(true);
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(screen.queryByTestId("editor-yesno-clear-no_propagate")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
    cleanup();
    const locked = await openYesNo(yesNoSaveHost({ saveFields, readOnly: true }));
    expect(locked.disabled).toBe(true);
    fireEvent.change(screen.getByTestId("editor-field-summary"), {
      target: { value: "Updated headline" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "no_propagate")).toBeUndefined();
    expect(sent.fields.find((f) => f.name === "summary")?.value).toBe("Updated headline");
  });

  it("does not claim success for HTTP 400, 403, or 409 on a yes-no save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const select = await openYesNo(yesNoSaveHost({ saveFields }));
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "no_propagate")).toMatchObject({
      value: "no",
      dataType: "boolean",
    });
    cleanup();
    const reloaded = await openYesNo(yesNoSaveHost({ saveFields: vi.fn() }));
    expect(reloaded.value).toBe("yes");
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost refuse blank required yes-no (#5587)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function requiredYesNoHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    flag?: string;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const flag = opts.flag ?? "yes";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "no_propagate", value: flag }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "no_propagate",
              label: "Propagate",
              control: "sys_SingleCheckBox",
              dataType: "boolean",
              required: true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredYesNo(
    element: React.ReactElement,
    expected = "yes",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value,
      ).toBe(expected);
    });
    return screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement;
  }

  function injectYesNoDraft(select: HTMLSelectElement, value: string): void {
    if (!Array.from(select.options).some((opt) => opt.value === value)) {
      const opt = document.createElement("option");
      opt.value = value;
      opt.textContent = "draft";
      select.appendChild(opt);
    }
    fireEvent.change(select, { target: { value } });
  }

  it("does not save a blank required yes-no and reloads the previous yes or no", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("yesno");
    expect(select.getAttribute("aria-required")).toBe("true");
    expect(
      screen.getByTestId("editor-field-row-no_propagate").getAttribute("data-required"),
    ).toBe("true");
    fireEvent.click(screen.getByTestId("editor-yesno-clear-no_propagate"));
    expect(select.value).toBe("");
    expect(screen.queryByTestId("editor-yesno-clear-no_propagate")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-no_propagate").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-no_propagate"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      screen.getByTestId("editor-field-row-no_propagate").getAttribute("data-required"),
    ).toBe("true");
    cleanup();
    const reloaded = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    expect(reloaded.value).toBe("yes");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required empty option is chosen", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    fireEvent.change(select, { target: { value: "" } });
    expect(select.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /required/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    expect(reloaded.value).toBe("yes");
  });

  it("does not save whitespace-only required yes-no and keeps the previous yes or no", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    injectYesNoDraft(select, "   ");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-no_propagate").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    expect(reloaded.value).toBe("yes");
  });

  it("does not write when Close cancels a blank required yes-no edit", async () => {
    const saveFields = vi.fn();
    await openRequiredYesNo(
      requiredYesNoHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-yesno-clear-no_propagate"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      (screen.getByTestId("editor-field-no_propagate") as HTMLSelectElement).value,
    ).toBe("");
    expect(
      screen.getByTestId("editor-field-row-no_propagate").getAttribute("data-required"),
    ).toBe("true");
  });

  it("still saves a catalog yes or no", async () => {
    let flag = "yes";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      flag = payload.fields.find((f) => f.name === "no_propagate")?.value ?? flag;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openRequiredYesNo(requiredYesNoHost({ saveFields, flag }));
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "no_propagate")).toEqual({
      name: "no_propagate",
      value: "no",
      dataType: "boolean",
    });
    cleanup();
    const reloaded = await openRequiredYesNo(requiredYesNoHost({ saveFields, flag }), "no");
    expect(reloaded.value).toBe("no");
  });

  it("does not claim success for HTTP 400, 403, or 409 on a required yes-no save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const select = await openRequiredYesNo(requiredYesNoHost({ saveFields }));
    fireEvent.change(select, { target: { value: "no" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-no_propagate").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    cleanup();
    const reloaded = await openRequiredYesNo(requiredYesNoHost({ saveFields: vi.fn() }));
    expect(reloaded.value).toBe("yes");
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost clear optional decimal (#5415)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function decimalClearHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    rate?: string;
    qty?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    rateRef?: { current: string };
  }) {
    const rate = opts.rate ?? "1.5";
    const qty = opts.qty ?? "4";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "rate", value: opts.rateRef ? opts.rateRef.current : rate },
            { name: "qty", value: qty },
          ],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "rate",
              label: "Rate",
              control: "sys_Number",
              dataType: "float",
            },
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              controlProperties: [
                { name: "minimum", value: "0" },
                { name: "maximum", value: "10" },
              ],
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openDecimalClear(
    element: React.ReactElement,
    expectedRate = "1.5",
    expectedQty = "4",
  ): Promise<{ rate: HTMLInputElement; qty: HTMLInputElement }> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe(
        expectedRate,
      );
    });
    const qty = screen.getByTestId("editor-field-qty") as HTMLInputElement;
    expect(qty.value).toBe(expectedQty);
    return {
      rate: screen.getByTestId("editor-field-rate") as HTMLInputElement,
      qty,
    };
  }

  it("clears an optional float on save and leaves the integer", async () => {
    const rateRef = { current: "1.5" };
    const qty = "4";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      rateRef.current = body.fields.find((f) => f.name === "rate")?.value ?? rateRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const opened = await openDecimalClear(decimalClearHost({ saveFields, rateRef, qty }));
    expect(opened.rate.getAttribute("data-editor-numeric")).toBe("float");
    expect(opened.qty.getAttribute("data-editor-numeric")).toBe("integer");
    const clearRate = screen.getByTestId("editor-number-clear-rate");
    expect(clearRate.getAttribute("data-editor-numeric")).toBe("float");
    fireEvent.click(clearRate);
    expect(opened.rate.value).toBe("");
    expect(opened.qty.value).toBe("4");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "rate")).toMatchObject({
      value: "",
      dataType: "float",
    });
    expect(sent.fields.find((f) => f.name === "qty")).toMatchObject({
      value: "4",
      dataType: "integer",
    });
    expect(screen.queryByTestId("editor-number-clear-rate")).toBeNull();
    expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
    cleanup();
    const reloaded = await openDecimalClear(decimalClearHost({ saveFields, rateRef, qty }), "", "4");
    expect(reloaded.rate.value).toBe("");
    expect(reloaded.qty.value).toBe("4");
    expect(screen.queryByTestId("editor-number-clear-rate")).toBeNull();
    expect(screen.getByTestId("editor-number-clear-qty")).toBeTruthy();
  });

  it("does not write when Close cancels an unsaved decimal clear", async () => {
    const saveFields = vi.fn();
    const opened = await openDecimalClear(
      decimalClearHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-number-clear-rate"));
    expect(opened.rate.value).toBe("");
    expect(opened.qty.value).toBe("4");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-rate") as HTMLInputElement).value).toBe("");
    expect((screen.getByTestId("editor-field-qty") as HTMLInputElement).value).toBe("4");
    cleanup();
    const reloaded = await openDecimalClear(decimalClearHost({ saveFields }));
    expect(reloaded.rate.value).toBe("1.5");
    expect(reloaded.qty.value).toBe("4");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a decimal clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "Field 'rate' rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "Field 'rate' denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    await openDecimalClear(decimalClearHost({ saveFields }));
    fireEvent.click(screen.getByTestId("editor-number-clear-rate"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/rate/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/not allowed/i);
    });
    expect(screen.getByTestId("editor-field-error-rate").textContent).toMatch(/rate/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "qty")?.value).toBe("4");
    cleanup();
    const reloaded = await openDecimalClear(decimalClearHost({ saveFields }));
    expect(reloaded.rate.value).toBe("1.5");
    expect(reloaded.qty.value).toBe("4");
  });
});

describe("EditorHost refuse blank required date (#5225)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function requiredDateHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    startDate?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const startDate = opts.startDate ?? "2026-01-01";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "sys_contentstartdate", value: startDate }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "sys_contentstartdate",
              label: "Start",
              control: "sys_CalendarSimple",
              required: true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredDate(element: React.ReactElement): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
      ).toBe("2026-01-01");
    });
    return screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement;
  }

  it("does not save a blank required date and reloads the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredDate(requiredDateHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("date");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(
      screen.getByTestId("editor-field-row-sys_contentstartdate").getAttribute("data-required"),
    ).toBe("true");
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-sys_contentstartdate"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      screen.getByTestId("editor-field-row-sys_contentstartdate").getAttribute("data-required"),
    ).toBe("true");
    cleanup();
    const reloaded = await openRequiredDate(requiredDateHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required date picker is emptied", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredDate(requiredDateHost({ saveFields }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /required/i,
      );
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
    ).toBe("");
    cleanup();
    const reloaded = await openRequiredDate(requiredDateHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01");
  });

  it("does not write when Close cancels a blank required date edit", async () => {
    const saveFields = vi.fn();
    await openRequiredDate(
      requiredDateHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
    ).toBe("");
    expect(
      screen.getByTestId("editor-field-row-sys_contentstartdate").getAttribute("data-required"),
    ).toBe("true");
  });

  it("still saves a non-blank required date", async () => {
    let startDate = "2026-01-01";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      startDate = body.fields.find((f) => f.name === "sys_contentstartdate")?.value ?? startDate;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredDate(requiredDateHost({ saveFields, startDate }));
    fireEvent.change(input, { target: { value: "2026-09-18" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "sys_contentstartdate")?.value).toBe("2026-09-18");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={requiredDateHost({ saveFields, startDate })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
      ).toBe("2026-09-18");
    });
  });
});

describe("EditorHost refuse blank required datetime (#5253)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function requiredDatetimeHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    eventAt?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const eventAt = opts.eventAt ?? "2026-01-01 09:00:00";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "event_at", value: eventAt }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "event_at",
              label: "Event at",
              control: "sys_CalendarSimple",
              dataType: "datetime",
              required: opts.required !== false,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredDatetime(element: React.ReactElement): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
        "2026-01-01T09:00",
      );
    });
    return screen.getByTestId("editor-field-event_at") as HTMLInputElement;
  }

  it("does not save a blank required datetime and reloads the previous date and time", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredDatetime(requiredDatetimeHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("datetime");
    expect(input.type).toBe("datetime-local");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(screen.getByTestId("editor-field-row-event_at").getAttribute("data-required")).toBe(
      "true",
    );
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-event_at"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-event_at").getAttribute("data-required")).toBe(
      "true",
    );
    cleanup();
    const reloaded = await openRequiredDatetime(requiredDatetimeHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01T09:00");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required datetime picker is emptied", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredDatetime(requiredDatetimeHost({ saveFields }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    cleanup();
    const reloaded = await openRequiredDatetime(requiredDatetimeHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01T09:00");
  });

  it("does not write when Close cancels a blank required datetime edit", async () => {
    const saveFields = vi.fn();
    await openRequiredDatetime(
      requiredDatetimeHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("editor-field-row-event_at").getAttribute("data-required")).toBe(
      "true",
    );
  });

  it("still saves a non-blank required datetime", async () => {
    let eventAt = "2026-01-01 09:00:00";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      eventAt = body.fields.find((f) => f.name === "event_at")?.value ?? eventAt;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredDatetime(requiredDatetimeHost({ saveFields, eventAt }));
    fireEvent.change(input, { target: { value: "2026-09-18T14:30" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("2026-09-18 14:30:00");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={requiredDatetimeHost({ saveFields, eventAt })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
        "2026-09-18T14:30",
      );
    });
  });

  it("still saves a cleared optional datetime", async () => {
    let eventAt = "2026-01-01 09:00:00";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      eventAt = body.fields.find((f) => f.name === "event_at")?.value ?? eventAt;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredDatetime(
      requiredDatetimeHost({ saveFields, eventAt, required: false }),
    );
    expect(input.getAttribute("aria-required")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("");
    expect(screen.queryByTestId("editor-field-error-event_at")).toBeNull();
  });
});

describe("EditorHost refuse date NUL (#5527)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function dateNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    startDate?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const startDate = opts.startDate ?? "2026-01-01";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "sys_contentstartdate", value: startDate }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "sys_contentstartdate",
              label: "Start",
              control: "sys_CalendarSimple",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openDate(
    element: React.ReactElement,
    expected = "2026-01-01",
  ): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement).value,
      ).toBe(expected);
    });
    return screen.getByTestId("editor-field-sys_contentstartdate") as HTMLInputElement;
  }

  function injectDateNul(input: HTMLInputElement, value: string): void {
    input.type = "text";
    fireEvent.change(input, { target: { value } });
  }

  it("refuses a date NUL before PUT and keeps the previous date after reload", async () => {
    const saveFields = vi.fn();
    const input = await openDate(dateNulHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("date");
    expect(input.type).toBe("date");
    injectDateNul(input, "2026-09-18\u0000");
    expect(input.getAttribute("data-editor-has-nul")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).not.toMatch(
      /required/i,
    );
    expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).not.toMatch(
      /valid date/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /date fields before saving/i,
    );
    expect(
      screen.getByTestId("editor-field-sys_contentstartdate").getAttribute("aria-invalid"),
    ).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openDate(dateNulHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved date NUL", async () => {
    const saveFields = vi.fn();
    const input = await openDate(
      dateNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    injectDateNul(input, "2026-09-18\u0000");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a non-blank valid date", async () => {
    let startDate = "2026-01-01";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      startDate =
        payload.fields.find((f) => f.name === "sys_contentstartdate")?.value ?? startDate;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openDate(dateNulHost({ saveFields, startDate }));
    fireEvent.change(input, { target: { value: "2026-09-18" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "sys_contentstartdate")?.value).toBe("2026-09-18");
    expect(
      String(sent.fields.find((f) => f.name === "sys_contentstartdate")?.value),
    ).not.toContain("\u0000");
    cleanup();
    const reloaded = await openDate(dateNulHost({ saveFields, startDate }), "2026-09-18");
    expect(reloaded.value).toBe("2026-09-18");
  });

  it("leaves the required-blank date gate unchanged", async () => {
    const saveFields = vi.fn();
    const input = await openDate(dateNulHost({ saveFields, required: true }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a cleared optional date", async () => {
    let startDate = "2026-01-01";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      startDate =
        payload.fields.find((f) => f.name === "sys_contentstartdate")?.value ?? startDate;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openDate(dateNulHost({ saveFields, startDate }));
    fireEvent.click(screen.getByTestId("editor-date-clear-sys_contentstartdate"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "sys_contentstartdate")?.value).toBe("");
    expect(screen.queryByTestId("editor-field-error-sys_contentstartdate")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a date save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const input = await openDate(dateNulHost({ saveFields }));
    fireEvent.change(input, { target: { value: "2026-09-18" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_contentstartdate").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost refuse datetime NUL (#5526)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function datetimeNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    eventAt?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const eventAt = opts.eventAt ?? "2026-01-01 09:00:00";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Event",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "event_at", value: eventAt }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "event_at",
              label: "Event at",
              control: "sys_CalendarSimple",
              dataType: "datetime",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openDatetime(
    element: React.ReactElement,
    expected = "2026-01-01T09:00",
  ): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-event_at") as HTMLInputElement).value).toBe(
        expected,
      );
    });
    return screen.getByTestId("editor-field-event_at") as HTMLInputElement;
  }

  function injectDatetimeNul(input: HTMLInputElement, value: string): void {
    input.type = "text";
    fireEvent.change(input, { target: { value } });
  }

  it("refuses a datetime NUL before PUT and keeps the previous date and time after reload", async () => {
    const saveFields = vi.fn();
    const input = await openDatetime(datetimeNulHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("datetime");
    expect(input.type).toBe("datetime-local");
    injectDatetimeNul(input, "2026-09-18T14:30\u0000");
    expect(input.getAttribute("data-editor-has-nul")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-event_at").textContent).not.toMatch(
      /required/i,
    );
    expect(screen.getByTestId("editor-field-error-event_at").textContent).not.toMatch(
      /valid date/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /date and time fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-event_at").getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openDatetime(datetimeNulHost({ saveFields }));
    expect(reloaded.value).toBe("2026-01-01T09:00");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved datetime NUL", async () => {
    const saveFields = vi.fn();
    const input = await openDatetime(
      datetimeNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    injectDatetimeNul(input, "2026-09-18T14:30\u0000");
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a non-blank valid datetime", async () => {
    let eventAt = "2026-01-01 09:00:00";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      eventAt = payload.fields.find((f) => f.name === "event_at")?.value ?? eventAt;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openDatetime(datetimeNulHost({ saveFields, eventAt }));
    fireEvent.change(input, { target: { value: "2026-09-18T14:30" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("2026-09-18 14:30:00");
    expect(String(sent.fields.find((f) => f.name === "event_at")?.value)).not.toContain(
      "\u0000",
    );
    cleanup();
    const reloaded = await openDatetime(
      datetimeNulHost({ saveFields, eventAt }),
      "2026-09-18T14:30",
    );
    expect(reloaded.value).toBe("2026-09-18T14:30");
  });

  it("leaves the required-blank datetime gate unchanged", async () => {
    const saveFields = vi.fn();
    const input = await openDatetime(datetimeNulHost({ saveFields, required: true }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-event_at").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a cleared optional datetime", async () => {
    let eventAt = "2026-01-01 09:00:00";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      eventAt = payload.fields.find((f) => f.name === "event_at")?.value ?? eventAt;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Event",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const input = await openDatetime(datetimeNulHost({ saveFields, eventAt }));
    fireEvent.click(screen.getByTestId("editor-date-clear-event_at"));
    expect(input.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "event_at")?.value).toBe("");
    expect(screen.queryByTestId("editor-field-error-event_at")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a datetime save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const input = await openDatetime(datetimeNulHost({ saveFields }));
    fireEvent.change(input, { target: { value: "2026-09-18T14:30" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-event_at").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost refuse blank required link (#5226)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function requiredLinkHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    page?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const page = opts.page ?? "594";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "page", value: page }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "page",
              label: "Page link",
              control: "sys_PageLink",
              dataType: "text",
              required: true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredLink(element: React.ReactElement): Promise<HTMLInputElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("594");
    });
    return screen.getByTestId("editor-field-page") as HTMLInputElement;
  }

  it("does not save a blank required link and reloads the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredLink(requiredLinkHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("link");
    expect(input.getAttribute("aria-required")).toBe("true");
    expect(screen.getByTestId("editor-field-row-page").getAttribute("data-required")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    expect(input.value).toBe("");
    expect(screen.queryByTestId("editor-link-clear-page")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-page"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-page").getAttribute("data-required")).toBe("true");
    cleanup();
    const reloaded = await openRequiredLink(requiredLinkHost({ saveFields }));
    expect(reloaded.value).toBe("594");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required link is emptied or only spaces", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredLink(requiredLinkHost({ saveFields }));
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.change(screen.getByTestId("editor-field-page"), { target: { value: "   " } });
    fireEvent.click(screen.getByTestId("editor-save"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("   ");
    cleanup();
    const reloaded = await openRequiredLink(requiredLinkHost({ saveFields }));
    expect(reloaded.value).toBe("594");
  });

  it("does not write when Close cancels a blank required link edit", async () => {
    const saveFields = vi.fn();
    await openRequiredLink(requiredLinkHost({ saveFields, confirmLeaveUnsaved: () => false }));
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("");
    expect(screen.getByTestId("editor-field-row-page").getAttribute("data-required")).toBe("true");
  });

  it("still saves a non-blank required link", async () => {
    let page = "594";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      page = body.fields.find((f) => f.name === "page")?.value ?? page;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const input = await openRequiredLink(requiredLinkHost({ saveFields, page }));
    fireEvent.change(input, { target: { value: "//Sites/Example/index" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "page")).toMatchObject({
      value: "//Sites/Example/index",
      dataType: "link",
    });
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={requiredLinkHost({ saveFields, page })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe(
        "//Sites/Example/index",
      );
    });
  });
});

describe("EditorHost refuse blank required HTML (#5251)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function requiredHtmlHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    body?: string;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const body = opts.body ?? "<p>Hi</p>";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percRichText",
          name: "Intro",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "text", value: body }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "text",
              label: "Body",
              control: "sys_default_richtext_editor",
              required: true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredHtml(
    element: React.ReactElement,
    expectedText: string | null = "Hi",
  ): Promise<HTMLElement> {
    stubJsdomCaretRects();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    if (expectedText === null) {
      await screen.findByTestId("editor-field-text");
    } else {
      await screen.findByText(expectedText);
    }
    const editable = screen.getByTestId("editor-field-text");
    expect(editable.getAttribute("data-editor-engine")).toBe("tiptap");
    return editable;
  }

  it("does not save a blank required HTML field and reloads the previous value", async () => {
    const saveFields = vi.fn();
    const input = await openRequiredHtml(requiredHtmlHost({ saveFields }));
    expect(input.getAttribute("data-editor-kind")).toBe("html");
    expect(screen.getByTestId("editor-field-row-text").getAttribute("data-required")).toBe("true");
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    expect(screen.queryByText("Hi")).toBeNull();
    expect(screen.queryByTestId("editor-html-clear-text")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-text").getAttribute("data-required")).toBe("true");
    cleanup();
    await openRequiredHtml(requiredHtmlHost({ saveFields }));
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required HTML is emptied or only spaces", async () => {
    const saveFields = vi.fn();
    await openRequiredHtml(requiredHtmlHost({ saveFields }));
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    // A whitespace-only stored value is still blank for the required gate.
    await openRequiredHtml(requiredHtmlHost({ saveFields, body: "   " }), null);
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    await openRequiredHtml(requiredHtmlHost({ saveFields }));
  });

  it("does not write when Close cancels a blank required HTML edit", async () => {
    const saveFields = vi.fn();
    await openRequiredHtml(requiredHtmlHost({ saveFields, confirmLeaveUnsaved: () => false }));
    fireEvent.click(screen.getByTestId("editor-html-clear-text"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.queryByText("Hi")).toBeNull();
    expect(screen.getByTestId("editor-field-row-text").getAttribute("data-required")).toBe("true");
  });

  it("still saves a non-blank required HTML value", async () => {
    let body = "<p>Hi</p>";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      body = payload.fields.find((f) => f.name === "text")?.value ?? body;
      return {
        contentId: "42",
        contentType: "percRichText",
        name: "Intro",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    await openRequiredHtml(requiredHtmlHost({ saveFields, body }));
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye</p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "text")?.value).toContain("Bye");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={requiredHtmlHost({ saveFields, body })} />
        </Routes>
      </MemoryRouter>,
    );
    await screen.findByText("Bye");
  });
});

describe("EditorHost refuse unsafe HTML on save (#5313)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function htmlHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    body?: string;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const body = opts.body ?? "<p>Hi</p>";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percRichText",
          name: "Intro",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "text", value: body }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "text",
              label: "Body",
              control: "sys_default_richtext_editor",
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openHtml(element: React.ReactElement): Promise<HTMLElement> {
    stubJsdomCaretRects();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-text")).toBeTruthy();
    });
    return screen.getByTestId("editor-field-text");
  }

  it("does not save script, event-handler, or javascript URL HTML", async () => {
    const saveFields = vi.fn();
    // TipTap-only (#5902): the draft seeds from the loaded value, so each
    // unsafe payload is refused by the save-side HTML gate with no edit.
    for (const unsafe of [
      "<p><script>alert(1)</script></p>",
      '<img src="x" onerror="alert(1)">',
      '<a href="javascript:alert(1)">x</a>',
    ]) {
      cleanup();
      const input = await openHtml(htmlHost({ saveFields, body: unsafe }));
      expect(input.getAttribute("data-editor-kind")).toBe("html");
      expect(input.getAttribute("data-editor-engine")).toBe("tiptap");
      fireEvent.click(screen.getByTestId("editor-save"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(
          /script or event markup/i,
        );
      });
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /HTML fields before saving/i,
      );
      expect(input.getAttribute("aria-invalid")).toBe("true");
      expect(saveFields).not.toHaveBeenCalled();
      expect(screen.queryByTestId("editor-saved")).toBeNull();
    }
    cleanup();
    await openHtml(htmlHost({ saveFields }));
    await screen.findByText("Hi");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsafe HTML edit", async () => {
    const saveFields = vi.fn();
    await openHtml(
      htmlHost({ saveFields, body: "<script>x</script>", confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves ordinary HTML", async () => {
    let body = "<p>Hi</p>";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      body = payload.fields.find((f) => f.name === "text")?.value ?? body;
      return {
        contentId: "42",
        contentType: "percRichText",
        name: "Intro",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    await openHtml(htmlHost({ saveFields, body }));
    await screen.findByText("Hi");
    fireEvent.click(await screen.findByTestId("tiptap-perc-insert-html-text"));
    fireEvent.change(screen.getByTestId("tiptap-perc-html-text"), {
      target: { value: "<p>Bye <strong>there</strong></p>" },
    });
    fireEvent.click(screen.getByTestId("tiptap-perc-apply-text"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "text")?.value).toContain("Bye");
    cleanup();
    await openHtml(htmlHost({ saveFields, body }));
    await screen.findByText("Bye");
  });

  it("does not claim success when a safe HTML save returns HTTP 400", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      body: { message: "Field 'text' contains script that cannot be saved." },
    });
    await openHtml(htmlHost({ saveFields }));
    // The rejecting save maps the named 400 onto the html field with no
    // edit required.
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-text").textContent).toMatch(/script/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/could not be saved/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(1);
    cleanup();
    await openHtml(htmlHost({ saveFields }));
    await screen.findByText("Hi");
  });
});

describe("EditorHost refuse blank required keyword (#5252)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const keywordCatalog = async () => [
    {
      value: "keywords",
      label: "Keywords",
      choices: [
        { value: "news", label: "News" },
        { value: "events", label: "Events" },
      ],
    },
  ];

  function requiredKeywordHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    choice?: string;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const choice = opts.choice ?? "news";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "keywords", value: choice }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "keywords",
              label: "Keywords",
              control: "sys_DropDownSingle",
              required: true,
            },
          ],
        })}
        loadKeywords={keywordCatalog}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredKeyword(
    element: React.ReactElement,
    expected = "news",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        expected,
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Events" })).toBeTruthy();
    });
    return screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
  }

  it("does not save a required keyword with no choice and reloads the previous choice", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredKeyword(requiredKeywordHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("keyword");
    expect(screen.getByTestId("editor-field-row-keywords").getAttribute("data-required")).toBe(
      "true",
    );
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    expect(select.value).toBe("");
    expect(screen.queryByTestId("editor-keyword-clear-keywords")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(/required/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-keywords"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-keywords").getAttribute("data-required")).toBe(
      "true",
    );
    cleanup();
    const reloaded = await openRequiredKeyword(requiredKeywordHost({ saveFields }));
    expect(reloaded.value).toBe("news");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save when the required keyword empty option is chosen", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredKeyword(requiredKeywordHost({ saveFields }));
    fireEvent.change(select, { target: { value: "" } });
    expect(select.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openRequiredKeyword(requiredKeywordHost({ saveFields }));
    expect(reloaded.value).toBe("news");
  });

  it("does not write when Close cancels a blank required keyword edit", async () => {
    const saveFields = vi.fn();
    await openRequiredKeyword(
      requiredKeywordHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe("");
    expect(screen.getByTestId("editor-field-row-keywords").getAttribute("data-required")).toBe(
      "true",
    );
  });

  it("still saves a listed catalog choice", async () => {
    let choice = "news";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      choice = payload.fields.find((f) => f.name === "keywords")?.value ?? choice;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openRequiredKeyword(requiredKeywordHost({ saveFields, choice }));
    fireEvent.change(select, { target: { value: "events" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "keywords")?.value).toBe("events");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={requiredKeywordHost({ saveFields, choice })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        "events",
      );
    });
  });

  it("still saves a cleared optional keyword", async () => {
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => ({
      contentId: "42",
      contentType: "percEvent",
      name: "Home",
      checkoutUser: "admin",
      revision: 4,
      fields: payload.fields,
    }));
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percEvent",
                  name: "Home",
                  checkoutUser: "admin",
                  revision: 3,
                  fields: [{ name: "keywords", value: "news" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "keywords",
                      label: "Keywords",
                      control: "sys_DropDownSingle",
                      required: false,
                    },
                  ],
                })}
                loadKeywords={keywordCatalog}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-keyword-clear-keywords")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-keyword-clear-keywords"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "keywords")?.value).toBe("");
    expect(screen.queryByTestId("editor-field-error-keywords")).toBeNull();
  });
});

describe("EditorHost refuse keyword NUL (#5525)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const keywordCatalog = async () => [
    {
      value: "keywords",
      label: "Keywords",
      choices: [
        { value: "news", label: "News" },
        { value: "events", label: "Events" },
        { value: "news\u0000", label: "News NUL" },
      ],
    },
  ];

  function keywordNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    choice?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const choice = opts.choice ?? "news";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "keywords", value: choice }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "keywords",
              label: "Keywords",
              control: "sys_DropDownSingle",
              required: opts.required === true,
            },
          ],
        })}
        loadKeywords={keywordCatalog}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openKeyword(
    element: React.ReactElement,
    expected = "news",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-keywords") as HTMLSelectElement).value).toBe(
        expected,
      );
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Events" })).toBeTruthy();
    });
    return screen.getByTestId("editor-field-keywords") as HTMLSelectElement;
  }

  it("refuses a keyword NUL before PUT and keeps the previous choice after reload", async () => {
    const saveFields = vi.fn();
    const select = await openKeyword(keywordNulHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("keyword");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "News NUL" })).toBeTruthy();
    });
    fireEvent.change(select, { target: { value: "news\u0000" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-keywords").textContent).not.toMatch(
      /catalog choices/i,
    );
    expect(screen.getByTestId("editor-field-error-keywords").textContent).not.toMatch(
      /required/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /keyword fields before saving/i,
    );
    expect(screen.getByTestId("editor-field-keywords").getAttribute("aria-invalid")).toBe(
      "true",
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openKeyword(keywordNulHost({ saveFields }));
    expect(reloaded.value).toBe("news");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved keyword NUL", async () => {
    const saveFields = vi.fn();
    const select = await openKeyword(
      keywordNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(select, { target: { value: "news\u0000" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a listed catalog choice", async () => {
    let choice = "news";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      choice = payload.fields.find((f) => f.name === "keywords")?.value ?? choice;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openKeyword(keywordNulHost({ saveFields, choice }));
    fireEvent.change(select, { target: { value: "events" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "keywords")?.value).toBe("events");
    expect(String(sent.fields.find((f) => f.name === "keywords")?.value)).not.toContain(
      "\u0000",
    );
    cleanup();
    const reloaded = await openKeyword(keywordNulHost({ saveFields, choice }), "events");
    expect(reloaded.value).toBe("events");
  });

  it("leaves the required-empty keyword gate unchanged", async () => {
    const saveFields = vi.fn();
    const select = await openKeyword(keywordNulHost({ saveFields, required: true }));
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-keywords").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a keyword save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const select = await openKeyword(keywordNulHost({ saveFields }));
    fireEvent.change(select, { target: { value: "events" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-keywords").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost refuse community NUL (#5694)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const communityCatalog = async () => [
    { id: 10, name: "Default", label: "Default" },
    { id: 20, name: "Enterprise", label: "Enterprise" },
    { name: "Nul", label: "Nul Community", guid: { stringValue: "10\u0000" } },
  ];

  function communityNulHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    communityId?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (message: string) => boolean;
  }) {
    const communityId = opts.communityId ?? "10";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "sys_communityid", value: communityId }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "sys_communityid",
              label: "Community",
              control: "sys_DropDownSingle",
              required: opts.required === true,
            },
          ],
        })}
        loadCommunities={communityCatalog}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openCommunity(
    element: React.ReactElement,
    expected = "10",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value,
      ).toBe(expected);
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Enterprise" })).toBeTruthy();
    });
    return screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement;
  }

  it("refuses a community NUL before PUT and keeps the previous community after reload", async () => {
    const saveFields = vi.fn();
    const select = await openCommunity(communityNulHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("community");
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Nul Community" })).toBeTruthy();
    });
    fireEvent.change(select, { target: { value: "10\u0000" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /character that cannot be saved/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).not.toMatch(
      /required/i,
    );
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /community fields before saving/i,
    );
    expect(
      screen.getByTestId("editor-field-sys_communityid").getAttribute("aria-invalid"),
    ).toBe("true");
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    const reloaded = await openCommunity(communityNulHost({ saveFields }));
    expect(reloaded.value).toBe("10");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an unsaved community NUL", async () => {
    const saveFields = vi.fn();
    const select = await openCommunity(
      communityNulHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(select, { target: { value: "10\u0000" } });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves a listed community", async () => {
    let communityId = "10";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      communityId =
        payload.fields.find((f) => f.name === "sys_communityid")?.value ?? communityId;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openCommunity(communityNulHost({ saveFields, communityId }));
    fireEvent.change(select, { target: { value: "20" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "sys_communityid")?.value).toBe("20");
    expect(String(sent.fields.find((f) => f.name === "sys_communityid")?.value)).not.toContain(
      "\u0000",
    );
    cleanup();
    const reloaded = await openCommunity(communityNulHost({ saveFields, communityId }), "20");
    expect(reloaded.value).toBe("20");
  });

  it("leaves the required-empty community gate unchanged", async () => {
    const saveFields = vi.fn();
    const select = await openCommunity(communityNulHost({ saveFields, required: true }));
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not treat HTTP 400, 403, or 409 on a community save as success", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    const select = await openCommunity(communityNulHost({ saveFields }));
    fireEvent.change(select, { target: { value: "20" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost page link fields", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("saves and clears a page link without calling save for an invalid target", async () => {
    const pageRef = { current: "" };
    const saveFields = vi.fn().mockImplementation(async (_id: string, body: { fields: { name: string; value: string }[] }) => {
      pageRef.current =
        body.fields.find((field) => field.name === "page")?.value ?? pageRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 3,
        fields: body.fields,
      };
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "page", value: pageRef.current }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "page",
                      label: "Page link",
                      control: "sys_PageLink",
                      dataType: "text",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-page")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-page") as HTMLInputElement;
    expect(input.getAttribute("data-editor-kind")).toBe("link");
    fireEvent.change(input, { target: { value: "javascript:alert(1)" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/content id|site path/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("editor-field-page"), { target: { value: "594" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const sent = saveFields.mock.calls[0][1] as {
      fields: { name: string; value: string; dataType?: string }[];
    };
    expect(sent.fields.find((field) => field.name === "page")).toMatchObject({
      value: "594",
      dataType: "link",
    });
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields.mock.calls.length).toBeGreaterThan(1);
    });
    const cleared = saveFields.mock.calls[1][1] as {
      fields: { name: string; value: string }[];
    };
    expect(cleared.fields.find((field) => field.name === "page")?.value).toBe("");
  });

  it("maps link HTTP 404 and 403 onto the link field", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 404, body: { message: "missing" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "admin",
                  fields: [{ name: "page", value: "594" }],
                })}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    {
                      name: "page",
                      label: "Page link",
                      control: "sys_ManagedLink",
                      dataType: "text",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/not found/i);
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(/not found/i);
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/not allowed/i);
    });
  });

  it("keeps a link field read-only in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={async () => ({
                  contentId: "42",
                  contentType: "percPage",
                  name: "Home",
                  checkoutUser: "",
                  fields: [{ name: "page", value: "594" }],
                })}
                loadType={async () => ({
                  fields: [
                    {
                      name: "page",
                      label: "Page link",
                      control: "sys_PageLink",
                      dataType: "text",
                    },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const input = screen.getByTestId("editor-field-page") as HTMLInputElement;
    expect(input.readOnly).toBe(true);
    expect(screen.queryByTestId("editor-link-clear-page")).toBeNull();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });
});

describe("EditorHost clear optional link (#5072)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function linkHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    page?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
    // Shared holder so the post-save reload (#5768) serves the last-saved
    // value instead of a stale fixture copy.
    pageRef?: { current: string };
  }) {
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "sys_title", value: "Home" },
            { name: "page", value: opts.pageRef ? opts.pageRef.current : (opts.page ?? "594") },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "page",
              label: "Page link",
              control: "sys_PageLink",
              dataType: "text",
              required: opts.required === true,
            },
          ],
        })}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves a cleared optional link and shows it empty after reload", async () => {
    const pageRef = { current: "594" };
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      pageRef.current = body.fields.find((f) => f.name === "page")?.value ?? pageRef.current;
      return {
        contentId: "42",
        contentType: "percPage",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkHost({ saveFields, pageRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-link-clear-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("");
    expect(screen.queryByTestId("editor-link-clear-page")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((f) => f.name === "page")).toMatchObject({
      value: "",
      dataType: "link",
    });
    expect(screen.queryByTestId("editor-link-clear-page")).toBeNull();
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkHost({ saveFields, pageRef })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("");
    });
    expect(screen.queryByTestId("editor-link-clear-page")).toBeNull();
  });

  it("does not save when Close cancels an unsaved link clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={linkHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-link-clear-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-page") as HTMLInputElement).value).toBe("");
  });

  it("does not claim success when a required link is cleared", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkHost({ saveFields, required: true })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-link-clear-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/required/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a link clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={linkHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-link-clear-page")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-link-clear-page"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/could not be saved/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-page").textContent).toMatch(/not allowed/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
  });
});

describe("EditorHost workflow transitions (#4539)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  function renderEdit(extra: Partial<React.ComponentProps<typeof EditorHost>> = {}) {
    const checkout = extra.checkout ?? vi.fn().mockResolvedValue(undefined);
    const loadFields = extra.loadFields ?? vi.fn().mockResolvedValue(fields);
    return render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={extra.loadType ?? (async () => titleType())}
                loadTransitions={
                  extra.loadTransitions ??
                  (async () => ({
                    stateName: "Draft",
                    transitionTriggers: ["Submit", "Reject"],
                  }))
                }
                runTransition={extra.runTransition}
                commentRequiredTriggers={extra.commentRequiredTriggers}
                loadWorkflowChoices={
                  extra.loadWorkflowChoices ??
                  (async () => ({
                    currentWorkflowId: "4",
                    choices: [
                      { id: "4", name: "Local" },
                      { id: "7", name: "Review" },
                    ],
                  }))
                }
                changeWorkflow={extra.changeWorkflow}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("lists allowed triggers in edit mode and runs Submit with a comment", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit", "Reject"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
      });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    expect(screen.queryByTestId("editor-workflow-trigger-Approve")).toBeNull();
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", "ready");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
  });

  it("announces the run on the same live-region nodes and lands focus on the result (#7134)", async () => {
    let resolveRun!: (value: unknown) => void;
    const runTransition = vi
      .fn()
      .mockImplementation(
        () => new Promise((resolve) => void (resolveRun = resolve)),
      );
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow")).toBeTruthy();
    });
    // Both live regions stay mounted; only their text swaps.
    const done = screen.getByTestId("editor-workflow-done");
    expect(done.getAttribute("role")).toBe("status");
    expect(done.textContent).toBe("");
    const running = screen.getByTestId("editor-workflow-running");
    expect(running.getAttribute("role")).toBe("status");
    expect(running.textContent).toBe("");
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", "ready");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-running").textContent).toMatch(
        /Running transition/,
      );
    });
    resolveRun({});
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done").textContent).toMatch(
        /completed/i,
      );
    });
    // Same nodes: text swapped, not remounted.
    expect(screen.getByTestId("editor-workflow-done")).toBe(done);
    expect(screen.getByTestId("editor-workflow-running")).toBe(running);
    expect(screen.getByTestId("editor-workflow-running").textContent).toBe("");
    // Keyboard flow: focus lands on the announced result.
    await waitFor(() => {
      expect(document.activeElement).toBe(done);
    });
    await renderA11yGate(screen.getByTestId("editor-workflow"));
  });

  it("leaves focus alone when the user tabs elsewhere mid-run (#7134)", async () => {
    let resolveRun!: (value: unknown) => void;
    const runTransition = vi
      .fn()
      .mockImplementation(
        () => new Promise((resolve) => void (resolveRun = resolve)),
      );
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow")).toBeTruthy();
    });
    const done = screen.getByTestId("editor-workflow-done");
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", "ready");
    });
    // The user tabs to a control outside the workflow surface mid-run.
    const outside = document.createElement("button");
    outside.textContent = "elsewhere";
    document.body.appendChild(outside);
    outside.focus();
    resolveRun({});
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done").textContent).toMatch(
        /completed/i,
      );
    });
    // The result still announces, but focus is not yanked back.
    expect(document.activeElement).toBe(outside);
    expect(document.activeElement).not.toBe(done);
    outside.remove();
  });

  it("blocks comment-required Reject until a comment is present", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
        /Enter a comment/i,
      );
    });
    expect(runTransition).not.toHaveBeenCalled();
    // Keyboard path (#4554): the block moves focus to the comment box so
    // keyboard / screen-reader users land where the fix happens.
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-workflow-comment"),
    );
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "needs work" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Reject", "needs work");
    });
  });

  it("honors the server-driven comment-required list (#5828)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({
      runTransition,
      loadTransitions: async () => ({
        stateName: "Draft",
        transitionTriggers: ["Approve", "Submit"],
        commentRequiredTriggers: ["Approve"],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Approve")).toBeTruthy();
    });
    expect(
      screen.getByTestId("editor-workflow-trigger-Approve").getAttribute(
        "data-comment-required",
      ),
    ).toBe("true");
    expect(
      screen.getByTestId("editor-workflow-trigger-Submit").getAttribute(
        "data-comment-required",
      ),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Approve"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
        /Enter a comment/i,
      );
    });
    expect(runTransition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined);
    });
  });

  it("marks comment-required triggers with a visible affordance before click (#6632)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    });
    const rejectButton = screen.getByTestId("editor-workflow-trigger-Reject");
    expect(rejectButton.textContent).toMatch(/requires comment/i);
    expect(
      screen.getByTestId("editor-workflow-trigger-Reject-requires-comment")
        .textContent,
    ).toMatch(/requires comment/i);
    expect(rejectButton.getAttribute("aria-describedby")).toBe(
      "editor-workflow-comment-label",
    );
    expect(
      screen.queryByTestId("editor-workflow-trigger-Submit-requires-comment"),
    ).toBeNull();
    expect(
      screen.getByTestId("editor-workflow-trigger-Submit").getAttribute(
        "aria-describedby",
      ),
    ).toBeNull();
  });

  it("returns focus to the trigger button on assignee-dialog cancel (#6632)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({
      runTransition,
      loadTransitions: async () => ({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
        assigneeRequiredTriggers: ["Submit"],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ok" },
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "cara" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-workflow-trigger-Submit"),
    );
  });

  it("keeps the comment-gate message and focuses the comment box on dialog cancel (#6632)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({
      runTransition,
      commentRequiredTriggers: ["Submit"],
      loadTransitions: async () => ({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
        assigneeRequiredTriggers: ["Submit"],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ok" },
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "cara" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    // The panel comment box is disabled while the modal is open; the change
    // simulates the comment going stale behind the dialog.
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
        /Enter a comment/i,
      );
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-workflow-comment"),
    );
  });

  it("does not run a trigger that is not in the allowlist", async () => {    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({
      runTransition,
      loadTransitions: async () => ({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      }),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow-trigger-Approve")).toBeNull();
    expect(runTransition).not.toHaveBeenCalled();
  });

  it("hides workflow controls in view mode", async () => {
    const loadTransitions = vi.fn();
    const runTransition = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                loadTransitions={loadTransitions}
                runTransition={runTransition}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow")).toBeNull();
    expect(loadTransitions).not.toHaveBeenCalled();
  });

  it("saves a different workflow and shows the new state (#4861)", async () => {
    const changeWorkflow = vi.fn().mockResolvedValue({
      stateName: "Pending",
      workflowId: "7",
      transitionTriggers: ["Approve"],
    });
    renderEdit({ changeWorkflow });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-picker")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-picker"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-save"));
    await waitFor(() => {
      expect(changeWorkflow).toHaveBeenCalledWith("42", "7");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-changed")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Pending/);
    expect(screen.getByTestId("editor-workflow-trigger-Approve")).toBeTruthy();
    expect(screen.queryByTestId("editor-workflow-trigger-Submit")).toBeNull();
  });

  it("does not claim success when the workflow is forbidden (#4861)", async () => {
    const changeWorkflow = vi.fn().mockRejectedValue(new Error("HTTP 403"));
    renderEdit({ changeWorkflow });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-picker")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-picker"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-save"));
    await waitFor(() => {
      expect(changeWorkflow).toHaveBeenCalledWith("42", "7");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
        /Could not change/i,
      );
    });
    expect(screen.queryByTestId("editor-workflow-changed")).toBeNull();
  });

  it("sends chosen assignees on a transition that does not require them (#5163)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-input")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "alice" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", "ready", ["alice"]);
    });
    expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
  });

  it("does not fire when required assignees are empty and cancel stays put (#5163)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: ["Submit", "Reject"],
      assigneeRequiredTriggers: ["Submit"],
    });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit").getAttribute(
        "data-assignees-required",
      )).toBe("true");
    });
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-error").textContent).toMatch(
        /at least one assignee/i,
      );
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    // Cancel claims no success (#7134): the persistently-mounted result
    // region stays empty instead of unmounting.
    expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
  });

  it("confirms assignees then updates state only after success (#5163)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
        assigneeRequiredTriggers: ["Submit"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
        assigneeRequiredTriggers: [],
      });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined, ["bob"]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Review/);
    expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
  });

  it("lands focus on the result after an assignee-confirmed run (#7134)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
        assigneeRequiredTriggers: ["Submit"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
        assigneeRequiredTriggers: [],
      });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined, ["bob"]);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
    });
    const done = screen.getByTestId("editor-workflow-done");
    await waitFor(() => {
      expect(done.textContent).toMatch(/completed/i);
    });
    // The dialog's opener-restore must not overwrite the result focus.
    await waitFor(() => {
      expect(document.activeElement).toBe(done);
    });
  });

  it("keeps the state label on HTTP 400, 403, and 409 (#5163)", async () => {
    const statuses = [400, 403, 409];
    for (const status of statuses) {
      cleanup();
      const runTransition = vi.fn().mockRejectedValue({
        status,
        statusText: "no",
        body: null,
      });
      const loadTransitions = vi.fn().mockResolvedValue({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
        assigneeRequiredTriggers: ["Submit"],
      });
      renderEdit({ runTransition, loadTransitions });
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
        target: { value: "cara" },
      });
      fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
      fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-assignee-confirm")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("editor-workflow-assignee-confirm"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-assignee-error")).toBeTruthy();
      });
      expect(runTransition).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
      // HTTP failures claim no success (#7134): the result region stays
      // mounted but empty while the dialog shows the alert.
      expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
      expect(loadTransitions).toHaveBeenCalledTimes(1);
    }
  });

  it("shows the delegation notice with chosen names after success (#5890)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
      });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-input")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "alice" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
      target: { value: "bob" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined, [
        "alice",
        "bob",
      ]);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-workflow-delegated").textContent).toMatch(
      /Delegated to alice, bob/,
    );
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Review/);
  });

  it("shows no delegation notice for a transition without assignees (#5890)", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    renderEdit({ runTransition });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-workflow-delegated")).toBeNull();
  });

  it("shows no delegation notice on HTTP 400, 403, and 409 (#5890)", async () => {
    const statuses = [400, 403, 409];
    for (const status of statuses) {
      cleanup();
      const runTransition = vi.fn().mockRejectedValue({
        status,
        statusText: "no",
        body: null,
      });
      const loadTransitions = vi.fn().mockResolvedValue({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      });
      renderEdit({ runTransition, loadTransitions });
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("editor-workflow-assignee-input"), {
        target: { value: "cara" },
      });
      fireEvent.click(screen.getByTestId("editor-workflow-assignee-add"));
      fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-error")).toBeTruthy();
      });
      expect(runTransition).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
      // HTTP failures claim no success (#7134): the result region stays
      // mounted but empty while the dialog shows the alert.
      expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
      expect(screen.queryByTestId("editor-workflow-delegated")).toBeNull();
      expect(loadTransitions).toHaveBeenCalledTimes(1);
    }
  });
});

describe("EditorHost refuse a workflow comment NUL (#5443)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  function renderEdit(extra: Partial<React.ComponentProps<typeof EditorHost>> = {}) {
    const checkout = extra.checkout ?? vi.fn().mockResolvedValue(undefined);
    const loadFields = extra.loadFields ?? vi.fn().mockResolvedValue(fields);
    return render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={extra.loadType ?? (async () => titleType())}
                loadTransitions={
                  extra.loadTransitions ??
                  (async () => ({
                    stateName: "Draft",
                    transitionTriggers: ["Submit", "Reject"],
                  }))
                }
                runTransition={extra.runTransition}
                commentRequiredTriggers={extra.commentRequiredTriggers}
                loadWorkflowChoices={
                  extra.loadWorkflowChoices ?? (async () => ({ choices: [] }))
                }
                changeWorkflow={extra.changeWorkflow}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("refuses a NUL comment before transition and keeps the Draft state", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: ["Submit", "Reject"],
    });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "bad\u0000value" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
      /transition comment contains a character that cannot be saved/i,
    );
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
    // NUL refusal claims no success (#7134): the result region stays
    // mounted but empty.
    expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
    expect(loadTransitions).toHaveBeenCalledTimes(1);
  });

  it("still runs a blank optional comment and an ordinary comment", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit", "Reject"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
      });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runTransition).toHaveBeenCalledWith("42", "Submit", undefined);
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Review/);
    });

    cleanup();
    const runAgain = vi.fn().mockResolvedValue({});
    const loadAgain = vi
      .fn()
      .mockResolvedValueOnce({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      })
      .mockResolvedValue({
        stateName: "Review",
        transitionTriggers: ["Approve"],
      });
    renderEdit({ runTransition: runAgain, loadTransitions: loadAgain });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(runAgain).toHaveBeenCalledWith("42", "Submit", "ready");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-done")).toBeTruthy();
    });
  });

  it("keeps the required-comment gate and does not call the server on cancel", async () => {
    const runTransition = vi.fn().mockResolvedValue({});
    const loadTransitions = vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: ["Submit", "Reject"],
      assigneeRequiredTriggers: ["Submit"],
    });
    renderEdit({ runTransition, loadTransitions });
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-trigger-Reject")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(/Enter a comment/i);
    expect(screen.getByTestId("editor-workflow-error").textContent).not.toMatch(
      /character that cannot be saved/i,
    );
    expect(runTransition).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "needs\u0000work" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Reject"));
    expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(
      /transition comment contains a character that cannot be saved/i,
    );
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();

    fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
      target: { value: "ready" },
    });
    fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-workflow-assignee-dialog")).toBeTruthy();
    });
    expect(runTransition).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("editor-workflow-assignee-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-workflow-assignee-dialog")).toBeNull();
    });
    expect(runTransition).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
  });

  it("does not treat HTTP 400, 403, or 409 as a completed transition", async () => {
    const statuses = [400, 403, 409];
    const patterns = [
      /was rejected/i,
      /not allowed for this item/i,
      /item state rejected it/i,
    ];
    for (let i = 0; i < statuses.length; i += 1) {
      cleanup();
      const runTransition = vi.fn().mockRejectedValue({
        status: statuses[i],
        statusText: "no",
        body: null,
      });
      const loadTransitions = vi.fn().mockResolvedValue({
        stateName: "Draft",
        transitionTriggers: ["Submit"],
      });
      renderEdit({ runTransition, loadTransitions });
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-trigger-Submit")).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("editor-workflow-comment"), {
        target: { value: "ready" },
      });
      fireEvent.click(screen.getByTestId("editor-workflow-trigger-Submit"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-workflow-error").textContent).toMatch(patterns[i]);
      });
      expect(runTransition).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId("editor-workflow-state").textContent).toMatch(/Draft/);
      // HTTP failures claim no success (#7134): the result region stays
      // mounted but empty while the dialog shows the alert.
      expect(screen.getByTestId("editor-workflow-done").textContent).toBe("");
      expect(loadTransitions).toHaveBeenCalledTimes(1);
    }
  });
});

describe("EditorHost stage the open item (#4915)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  it("confirms then stages a percPage and reports success", async () => {
    const stageItem = vi.fn().mockResolvedValue(true);
    const confirmStage = vi.fn().mockReturnValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
                confirmStage={confirmStage}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-stage-item"));
    await waitFor(() => {
      expect(confirmStage).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(stageItem).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-done").textContent).toMatch(
        /staged/i,
      );
    });
    expect(screen.queryByTestId("editor-stage-error")).toBeNull();
  });

  it("does not stage when the confirm is cancelled", async () => {
    const stageItem = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
                confirmStage={() => false}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-stage-item"));
    await waitFor(() => {
      expect(stageItem).not.toHaveBeenCalled();
    });
    // Cancel leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-stage-done").textContent).toBe("");
  });

  it("keeps HTTP 403 on the host and does not claim success", async () => {
    const stageItem = vi.fn().mockRejectedValue({ status: 403, statusText: "Forbidden" });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
                confirmStage={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-stage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-error").textContent).toMatch(/403/);
    });
    // Failure leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-stage-done").textContent).toBe("");
  });

  it("shows Stage unavailable (no detail) when stageItem resolves false (#8850)", async () => {
    const stageItem = vi.fn().mockResolvedValue(false);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
                confirmStage={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-stage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-stage-error").textContent).toMatch(
        /only available for saved pages and assets/i,
      );
    });
    expect(stageItem).toHaveBeenCalledWith("42", "page");
    expect(screen.getByTestId("editor-stage-done").textContent).toBe("");
    // No failure detail is appended on the unavailable path (#8850).
    expect(screen.getByTestId("editor-stage-error").textContent).not.toMatch(
      /Could not stage/,
    );
  });

  it("hides Stage for a template and in view mode", async () => {
    const stageItem = vi.fn();
    const templateFields = { ...fields, contentType: "percTemplate" };
    const { unmount } = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(templateFields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-stage-item")).toBeNull();
    unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                stageItem={stageItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-stage-item")).toBeNull();
    expect(stageItem).not.toHaveBeenCalled();
  });
});

describe("EditorHost remove the open item from staging (#4916)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  it("confirms then removes a percPage from staging and reports success", async () => {
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    const confirmRemoveFromStaging = vi.fn().mockReturnValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
                confirmRemoveFromStaging={confirmRemoveFromStaging}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unstage-item"));
    await waitFor(() => {
      expect(confirmRemoveFromStaging).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(removeFromStaging).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-done").textContent).toMatch(
        /removed from staging/i,
      );
    });
    expect(screen.queryByTestId("editor-unstage-error")).toBeNull();
  });

  it("does not remove from staging when the confirm is cancelled", async () => {
    const removeFromStaging = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
                confirmRemoveFromStaging={() => false}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unstage-item"));
    await waitFor(() => {
      expect(removeFromStaging).not.toHaveBeenCalled();
    });
    // Cancel leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-unstage-done").textContent).toBe("");
  });

  it("keeps HTTP 403 and HTTP 400 on the host and does not claim success", async () => {
    const removeFromStaging = vi
      .fn()
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden" })
      .mockRejectedValueOnce({ status: 400, statusText: "Bad Request" });
    const { unmount } = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
                confirmRemoveFromStaging={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unstage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-error").textContent).toMatch(/403/);
    });
    // Failure leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-unstage-done").textContent).toBe("");
    unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
                confirmRemoveFromStaging={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-item")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-unstage-item"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-unstage-error").textContent).toMatch(/400/);
    });
    // Failure leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-unstage-done").textContent).toBe("");
  });

  it("hides Remove from staging for a template and in view mode", async () => {
    const removeFromStaging = vi.fn();
    const templateFields = { ...fields, contentType: "percTemplate" };
    const { unmount } = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(templateFields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-unstage-item")).toBeNull();
    unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                removeFromStaging={removeFromStaging}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-unstage-item")).toBeNull();
    expect(removeFromStaging).not.toHaveBeenCalled();
  });
});

describe("EditorHost publish now (#4540)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  it("confirms then demand-publishes a percPage in edit mode", async () => {
    const publishItem = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publish-now"));
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
    expect(publishItem).not.toHaveBeenCalled();
    // The done region stays mounted (persistent live region, #7135) and is
    // empty until the publish completes.
    expect(screen.getByTestId("editor-publish-done").textContent).toBe("");
    fireEvent.click(screen.getByTestId("editor-publish-now-confirm"));
    await waitFor(() => {
      expect(publishItem).toHaveBeenCalledWith("42", "page");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-done").textContent).toMatch(
        /publish started/i,
      );
    });
    expect(screen.queryByTestId("editor-publish-now-dialog")).toBeNull();
    expect(screen.queryByTestId("editor-publish-now-error")).toBeNull();
  });

  it("does not publish when the confirm dialog is cancelled", async () => {
    const publishItem = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publish-now"));
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-publish-now-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-publish-now-dialog")).toBeNull();
    });
    expect(publishItem).not.toHaveBeenCalled();
    // Cancel leaves the persistently mounted done region empty (#7135).
    expect(screen.getByTestId("editor-publish-done").textContent).toBe("");
  });

  it("keeps HTTP 403 on the dialog as failure, not success", async () => {
    const publishItem = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publish-now"));
    fireEvent.click(screen.getByTestId("editor-publish-now-confirm"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now-error").textContent).toMatch(
        /not allowed/i,
      );
    });
    // Failure leaves the persistently mounted done region empty (#7135).
    expect(screen.getByTestId("editor-publish-done").textContent).toBe("");
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
  });

  it("hides Publish now in view mode", async () => {
    const publishItem = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-publish-now")).toBeNull();
    expect(publishItem).not.toHaveBeenCalled();
  });

  it("opens publish history for the open item without publishing (#4863)", async () => {
    const publishItem = vi.fn();
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/item/pubhistory/")) {
        return new Response(
          JSON.stringify({
            ItemPublishingHistory: [
              { server: "prod", operation: "publish", status: "SUCCESS" },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publishing-history")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-publish-now")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-publishing-history-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.getByTestId("item-history-row").textContent).toMatch(/prod/);
    });
    expect(publishItem).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("explorer-publishing-history-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-publishing-history-dialog")).toBeNull();
    });
  });

  it("shows an empty history state and an HTTP error without treating them as success (#4863)", async () => {
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ ItemPublishingHistory: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={vi.fn()}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publishing-history")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("item-history-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("item-history-error")).toBeNull();
    cleanup();
    vi.spyOn(global, "fetch").mockImplementation(
      async () => new Response("missing", { status: 404, statusText: "Not Found" }),
    );
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                publishItem={vi.fn()}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publishing-history")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publishing-history"));
    await waitFor(() => {
      expect(screen.getByTestId("item-history-error")).toBeTruthy();
    });
    expect(screen.queryByTestId("item-history-empty")).toBeNull();
  });

  it("demand-publishes percRichText as an asset", async () => {
    const publishItem = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=99&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue({
                  contentId: "99",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Intro" }],
                })}
                loadType={async () => titleType()}
                publishItem={publishItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-publish-now")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-publish-now"));
    expect(screen.getByTestId("editor-publish-now-dialog")).toBeTruthy();
    fireEvent.click(screen.getByTestId("editor-publish-now-confirm"));
    await waitFor(() => {
      expect(publishItem).toHaveBeenCalledWith("99", "asset");
    });
  });
});

describe("EditorHost takedown (#4862)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  it("confirms then takes down a percPage and reports success", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    const confirmTakedown = vi.fn().mockReturnValue(true);
    const loadTakedownLinked = vi.fn().mockResolvedValue([
      { pagePath: "/Sites/Demo/Home" },
    ]);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                takedownItem={takedownItem}
                loadTakedownLinked={loadTakedownLinked}
                confirmTakedown={confirmTakedown}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-takedown")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-takedown"));
    await waitFor(() => {
      expect(confirmTakedown).toHaveBeenCalled();
    });
    const body = String(confirmTakedown.mock.calls[0]?.[0] ?? "");
    expect(body).toContain("/Sites/Demo/Home");
    await waitFor(() => {
      expect(takedownItem).toHaveBeenCalledWith(
        "42",
        "page",
        [{ pagePath: "/Sites/Demo/Home" }],
      );
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-takedown-done").textContent).toMatch(
        /taken down/i,
      );
    });
    expect(screen.queryByTestId("editor-takedown-error")).toBeNull();
  });

  it("does not call takedown when confirm is cancelled", async () => {
    const takedownItem = vi.fn().mockResolvedValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                takedownItem={takedownItem}
                loadTakedownLinked={async () => []}
                confirmTakedown={() => false}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-takedown")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-takedown"));
    await waitFor(() => {
      expect(takedownItem).not.toHaveBeenCalled();
    });
    // Cancel leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-takedown-done").textContent).toBe("");
  });

  it("surfaces FORBIDDEN as failure, not success", async () => {
    const takedownItem = vi.fn().mockRejectedValue(new Error("FORBIDDEN"));
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                takedownItem={takedownItem}
                loadTakedownLinked={async () => []}
                confirmTakedown={() => true}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-takedown")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-takedown"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-takedown-error").textContent).toMatch(
        /FORBIDDEN/,
      );
    });
    // Failure leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-takedown-done").textContent).toBe("");
  });

  it("hides Take down in view mode and for a new unsaved item", async () => {
    const takedownItem = vi.fn();
    const { unmount } = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                takedownItem={takedownItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-takedown")).toBeNull();
    unmount();
    render(
      <MemoryRouter initialEntries={["/editor?mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn()}
                loadContentTypes={async () => []}
                takedownItem={takedownItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-host")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-takedown")).toBeNull();
    expect(takedownItem).not.toHaveBeenCalled();
  });

  it("hides Take down for a folder content type", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=8&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue({
                  contentId: "8",
                  contentType: "Folder",
                  name: "News",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "News" }],
                })}
                loadType={async () => titleType()}
                takedownItem={vi.fn()}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-takedown")).toBeNull();
  });
});

describe("EditorHost required field save errors (#4541)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const requiredType = {
    fields: [
      { name: "sys_title", label: "Title", readOnly: false, required: true },
      { name: "displaytitle", label: "Display title", readOnly: false, required: true },
    ],
  };

  it("shows inline required errors on save and does not PUT", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue({
                  ...fields,
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "displaytitle", value: "" },
                  ],
                })}
                saveFields={saveFields}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-displaytitle")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(screen.getByTestId("editor-form")).toBeTruthy();
    expect(saveFields).not.toHaveBeenCalled();
    // Poll the focus landing, not just the error-row mount (#8606, #7213
    // pattern): focusing the first invalid field runs in a passive effect
    // after the error commit, so a single-shot activeElement check can
    // race effect scheduling under full-suite load even though the error
    // row above already rendered.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-field-displaytitle"),
      );
    });
  });

  it("focuses the first empty required field, not a later one", async () => {
    const scroll = vi.fn();
    HTMLElement.prototype.scrollIntoView = scroll;
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue({
                  ...fields,
                  fields: [
                    { name: "sys_title", value: "" },
                    { name: "displaytitle", value: "" },
                  ],
                })}
                saveFields={vi.fn()}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByTestId("editor-field-sys_title"));
    });
    expect(scroll).toHaveBeenCalled();
    expect(screen.getByTestId("editor-field-error-displaytitle")).toBeTruthy();
  });

  it("maps a save 400 onto the named field and keeps the form", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {
        Error: {
          message: "displaytitle is invalid",
          errorData: "displaytitle",
        },
      },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                saveFields={saveFields}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-displaytitle").textContent).toMatch(
        /displaytitle/i,
      );
    });
    expect(screen.getByTestId("editor-save-error")).toBeTruthy();
    expect(screen.getByTestId("editor-form")).toBeTruthy();
    expect(screen.queryByTestId("editor-error")).toBeNull();
    // Poll the focus landing, not just the error-row mount (#8606, #7213
    // pattern): the save-400 handler queues the focus target and the
    // passive effect focuses it after the error commit, so under
    // full-suite load the error text can render while document.activeElement
    // is still <body>. A synchronous assert flakes there; waitFor polls
    // until the effect lands (global asyncUtilTimeout covers load).
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-field-displaytitle"),
      );
    });
  });

  it("does not move focus onto a field after a clean save", async () => {
    const saveFields = vi.fn().mockImplementation(async (_id: string, body: ItemEditorFields) => body);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                saveFields={saveFields}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const title = screen.getByTestId("editor-field-sys_title");
    title.focus();
    fireEvent.submit(screen.getByTestId("editor-form"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(document.activeElement).toBe(title);
    expect(saveFields).toHaveBeenCalled();
  });

  it("keeps focus off restored error anchors after a clean save (#8373)", async () => {
    writePersistedEditorFieldErrors(browserFieldErrorAnchorStorage(), "42", {
      displaytitle: "Display title is required.",
    });
    const saveFields = vi.fn().mockImplementation(async (_id: string, body: ItemEditorFields) => body);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                saveFields={saveFields}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    const title = screen.getByTestId("editor-field-sys_title");
    title.focus();
    fireEvent.submit(screen.getByTestId("editor-form"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(document.activeElement).toBe(title);
    expect(screen.queryByTestId("editor-field-error-displaytitle")).toBeNull();
    expect(
      sessionStorage.getItem(editorFieldErrorAnchorsKey("42")),
    ).toBeNull();
  });

  it("blocks check-in when a required field is empty", async () => {
    const checkin = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue({
                  ...fields,
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "displaytitle", value: "  " },
                  ],
                })}
                checkin={checkin}
                loadType={async () => requiredType}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-displaytitle")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before checking in/i,
    );
    expect(checkin).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-checkin-comment")).toBeNull();
  });
});

describe("EditorHost save field values (#4645)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("maps save HTTP 409 to a stale revision banner", async () => {
    const saveFields = vi.fn().mockRejectedValue({
      status: 409,
      statusText: "Conflict",
      body: { message: "newer revision" },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                saveFields={saveFields}
                loadType={async () => ({
                  fields: [
                    { name: "displaytitle", label: "Display title", readOnly: false },
                  ],
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "Updated" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(
        /newer revision/i,
      );
    });
    expect(screen.queryByText(/Saved/)).toBeNull();
    expect(screen.getByTestId("editor-form")).toBeTruthy();
  });
});

describe("EditorHost preview assembled item (#4568)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function titleType() {
    return { fields: [{ name: "sys_title", label: "Title", readOnly: false }] };
  }

  it("previews in view mode without a dirty confirm", async () => {
    const previewItem = vi.fn().mockResolvedValue(undefined);
    const confirmUnsavedPreview = vi.fn().mockReturnValue(false);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                previewItem={previewItem}
                confirmUnsavedPreview={confirmUnsavedPreview}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-preview"));
    await waitFor(() => {
      expect(previewItem).toHaveBeenCalledWith("42", "page");
    });
    expect(confirmUnsavedPreview).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview-done").textContent).toMatch(
        /preview opened/i,
      );
    });
    expect(screen.queryByTestId("editor-preview-error")).toBeNull();
  });

  it("reloads the preview frame for a chosen template without saving it", async () => {
    const loadPreviewLocation = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=8&sys_revision=1",
    });
    const changeTemplate = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue({
                  ...fields,
                  contentType: "percPage",
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "templateid", value: "7" },
                  ],
                })}
                loadType={async () => ({
                  fields: [{ name: "sys_title", label: "Title", readOnly: false }],
                  allowedTemplates: [
                    { name: "Home", label: "Home page", guid: { stringValue: "7" } },
                    { name: "Blog", label: "Blog", guid: { stringValue: "8" } },
                  ],
                })}
                loadPreviewLocation={loadPreviewLocation}
                changeTemplate={changeTemplate}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview-template")).toBeTruthy();
    });
    const select = screen.getByTestId("editor-preview-template") as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(screen.queryByTestId("editor-preview-frame")).toBeNull();
    fireEvent.change(select, { target: { value: "8" } });
    await waitFor(() => {
      expect(loadPreviewLocation).toHaveBeenCalledWith(42, 8);
    });
    const frame = screen.getByTestId("editor-preview-frame");
    expect(frame.getAttribute("src")).toContain("sys_template=8");
    expect(frame.getAttribute("data-preview-template")).toBe("8");
    expect(changeTemplate).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("editor-preview-template"), {
      target: { value: "" },
    });
    await waitFor(() => {
      const current = screen.getByTestId("editor-preview-frame");
      expect(current.getAttribute("src")).toContain("/pagemanagement/render/page/42");
      expect(current.getAttribute("data-preview-template")).toBe("current");
    });
  });

  it("confirms unsaved edits then previews the last saved revision", async () => {
    const previewItem = vi.fn().mockResolvedValue(undefined);
    const confirmUnsavedPreview = vi.fn().mockReturnValue(true);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                previewItem={previewItem}
                confirmUnsavedPreview={confirmUnsavedPreview}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Draft title" },
    });
    fireEvent.click(screen.getByTestId("editor-preview"));
    await waitFor(() => {
      expect(confirmUnsavedPreview).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(previewItem).toHaveBeenCalledWith("42", "page");
    });
  });

  it("does not preview when the unsaved confirm is cancelled", async () => {
    const previewItem = vi.fn().mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                previewItem={previewItem}
                confirmUnsavedPreview={() => false}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "Draft title" },
    });
    fireEvent.click(screen.getByTestId("editor-preview"));
    await waitFor(() => {
      expect(previewItem).not.toHaveBeenCalled();
    });
    // Cancel leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-preview-done").textContent).toBe("");
  });

  it("surfaces FORBIDDEN as failure, not success", async () => {
    const previewItem = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: { Error: { message: "FORBIDDEN" } },
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                previewItem={previewItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-preview"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview-error").textContent).toMatch(
        /FORBIDDEN/,
      );
    });
    // Failure leaves the persistently mounted done region empty (#7169).
    expect(screen.getByTestId("editor-preview-done").textContent).toBe("");
  });

  it("hides Preview in promote mode", async () => {
    const previewItem = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=promote"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost checkout={vi.fn()} loadFields={vi.fn()} previewItem={previewItem} />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promote-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-preview")).toBeNull();
    expect(previewItem).not.toHaveBeenCalled();
  });

  it("previews percRichText as an asset", async () => {
    const previewItem = vi.fn().mockResolvedValue(undefined);
    render(
      <MemoryRouter initialEntries={["/editor?contentId=99&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue({
                  contentId: "99",
                  contentType: "percRichText",
                  name: "Intro",
                  checkoutUser: "admin",
                  fields: [{ name: "sys_title", value: "Intro" }],
                })}
                loadType={async () => titleType()}
                previewItem={previewItem}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-preview")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-preview"));
    await waitFor(() => {
      expect(previewItem).toHaveBeenCalledWith("99", "asset");
    });
  });
});

describe("EditorHost new copy / promotable version (#4570)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const emptyRelated = {
    loadRelatedCanvas: async () => ({
      ownerId: 42,
      templateId: null,
      slots: [],
    }),
    loadRelatedLocal: async () => ({ count: 0, links: [] }),
  };

  function titleType() {
    return {
      fields: [{ name: "sys_title", label: "Title", readOnly: false }],
    };
  }

  it("lands on the new item id after new copy", async () => {
    const copyItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "//Sites/Demo",
      promotable: false,
    });
    const copyPromotable = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                copyItem={copyItem}
                copyPromotable={copyPromotable}
                confirmCopy={() => true}
                {...emptyRelated}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-new-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(copyItem).toHaveBeenCalledWith("42");
    });
    expect(copyPromotable).not.toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/99/);
    });
  });

  it("lands on the promotable version id", async () => {
    const copyPromotable = vi.fn().mockResolvedValue({
      itemId: "1-101-77",
      folderPath: "//Sites/Demo",
      promotable: true,
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                copyPromotable={copyPromotable}
                confirmCopy={() => true}
                {...emptyRelated}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-promotable-version")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-promotable-version"));
    await waitFor(() => {
      expect(copyPromotable).toHaveBeenCalledWith("42");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/77/);
    });
  });

  it("does not copy when confirm is cancelled", async () => {
    const copyItem = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                copyItem={copyItem}
                confirmCopy={() => false}
                {...emptyRelated}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-new-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(copyItem).not.toHaveBeenCalled();
    });
  });

  it("surfaces HTTP 403 as forbidden, not success", async () => {
    const copyItem = vi.fn().mockRejectedValue({
      status: 403,
      statusText: "Forbidden",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                copyItem={copyItem}
                confirmCopy={() => true}
                {...emptyRelated}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-new-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-error").textContent).toMatch(
        /not allowed to copy/i,
      );
    });
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
  });

  it("surfaces HTTP 404 as not found, not success", async () => {
    const copyItem = vi.fn().mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: {},
    });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                copyItem={copyItem}
                confirmCopy={() => true}
                {...emptyRelated}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-new-copy")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-new-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-error").textContent).toMatch(/not found/i);
    });
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
  });

  it("hides copy actions in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-new-copy")).toBeNull();
    expect(screen.queryByTestId("editor-promotable-version")).toBeNull();
    expect(screen.queryByTestId("editor-recycle")).toBeNull();
  });
});

describe("EditorHost recycle (#4773)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function host(extra: Record<string, unknown>) {
    return (
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                {...extra}
              />
            }
          />
        </Routes>
      </MemoryRouter>
    );
  }

  it("recycles the open item and leaves edit mode", async () => {
    const recycleItem = vi.fn().mockResolvedValue(undefined);
    const resolveRecycleTarget = vi.fn().mockResolvedValue({
      path: "//Sites/Demo/Home",
      type: "percPage",
    });
    render(
      host({
        recycleItem,
        resolveRecycleTarget,
        confirmRecycle: () => true,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(recycleItem).toHaveBeenCalledWith("//Sites/Demo/Home");
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-done")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-content-id")).toBeNull();
    expect(screen.queryByTestId("editor-form")).toBeNull();
    expect(screen.queryByTestId("editor-recycle")).toBeNull();
  });

  it("does not recycle when confirm is cancelled", async () => {
    const recycleItem = vi.fn();
    const resolveRecycleTarget = vi.fn();
    render(
      host({
        recycleItem,
        resolveRecycleTarget,
        confirmRecycle: () => false,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    expect(resolveRecycleTarget).not.toHaveBeenCalled();
    expect(recycleItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
    expect(screen.queryByTestId("editor-recycle-done")).toBeNull();
  });

  it("does not recycle a folder", async () => {
    const recycleItem = vi.fn();
    render(
      host({
        recycleItem,
        resolveRecycleTarget: async () => ({
          path: "//Sites/Demo/",
          type: "Folder",
        }),
        confirmRecycle: () => true,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-error").textContent).toMatch(
        /folder/i,
      );
    });
    expect(recycleItem).not.toHaveBeenCalled();
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
  });

  it.each([
    [403, /not allowed to recycle/i],
    [404, /not found/i],
    [409, /cannot be recycled/i],
  ])("surfaces HTTP %s as a failure, not success", async (status, pattern) => {
    const recycleItem = vi.fn().mockRejectedValue({
      status,
      statusText: "err",
      body: {},
    });
    render(
      host({
        recycleItem,
        resolveRecycleTarget: async () => ({
          path: "//Sites/Demo/Home",
          type: "percPage",
        }),
        confirmRecycle: () => true,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-recycle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-recycle-error").textContent).toMatch(pattern);
    });
    expect(screen.queryByTestId("editor-recycle-done")).toBeNull();
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
  });

  it("hides recycle in view mode", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn()}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-recycle")).toBeNull();
  });
});

describe("EditorHost move to folder (#4774)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const emptyRelated = {
    loadRelatedCanvas: async () => ({
      ownerId: 42,
      templateId: null,
      slots: [],
    }),
    loadRelatedLocal: async () => ({ count: 0, links: [] }),
  };

  function titleType() {
    return {
      fields: [{ name: "sys_title", label: "Title", readOnly: false }],
    };
  }

  function renderHost(
    mode: string,
    extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
  ) {
    return render(
      <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                loadItemLocation={async () => ({ path: "//Sites/Demo/Home" })}
                {...emptyRelated}
                {...extra}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("moves the open item and stays on the same content id", async () => {
    const moveItem = vi.fn().mockResolvedValue(undefined);
    renderHost("edit", { moveItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-move")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-move"));
    await waitFor(
      () => {
        expect(screen.getByTestId("explorer-move-dest-input")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
      target: { value: "//Sites/Other" },
    });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => {
      expect(moveItem).toHaveBeenCalledWith("//Sites/Demo/Home", "//Sites/Other");
    });
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
    await waitFor(() => {
      expect(screen.getByTestId("editor-move-done")).toBeTruthy();
    });
  });

  it("does not move when the picker is cancelled", async () => {
    const moveItem = vi.fn();
    renderHost("edit", { moveItem });
    await waitFor(
      () => {
        expect(screen.getByTestId("editor-move")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("editor-move"));
    // Deterministic drain (#7151): the open handler awaits loadItemLocation
    // (a resolved-promise mock — microtask-only) before mounting the dialog,
    // so flushing with act settles the mount without wall-clock polling.
    // The bounded gate below is strictly a backstop for loaded-worker lag.
    await act(async () => {});
    await waitFor(
      () => {
        expect(screen.getByTestId("explorer-move-dest-cancel")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-move-dest-cancel"));
    expect(moveItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-move-done")).toBeNull();
  });

  it("does not post when the destination is the current folder", async () => {
    const moveItem = vi.fn();
    renderHost("edit", { moveItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-move")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-move"));
    await waitFor(
      () => {
        expect(screen.getByTestId("explorer-move-dest-ok")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-move-error").textContent).toMatch(
        /already there/i,
      );
    });
    expect(moveItem).not.toHaveBeenCalled();
  });

  it("hides move in view mode", async () => {
    renderHost("view");
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-move")).toBeNull();
  });

  it("surfaces HTTP 403, 404, and 409", async () => {
    for (const [status, pattern] of [
      [403, /not allowed to move/i],
      [404, /not found/i],
      [409, /already has an item|not a folder/i],
    ] as const) {
      cleanup();
      const moveItem = vi.fn().mockRejectedValue({
        status,
        statusText: String(status),
        body: {},
      });
      renderHost("edit", { moveItem });
      await waitFor(() => {
        expect(screen.getByTestId("editor-move")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("editor-move"));
      await waitFor(
        () => {
          expect(screen.getByTestId("explorer-move-dest-input")).toBeTruthy();
        },
        { timeout: PICKER_MOUNT_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("explorer-move-dest-input"), {
        target: { value: "//Sites/Other" },
      });
      fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-move-error").textContent).toMatch(pattern);
      });
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
      expect(screen.queryByTestId("editor-move-done")).toBeNull();
    }
  });
});

describe("EditorHost copy to folder (#4793)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const emptyRelated = {
    loadRelatedCanvas: async () => ({
      ownerId: 42,
      templateId: null,
      slots: [],
    }),
    loadRelatedLocal: async () => ({ count: 0, links: [] }),
  };

  function titleType() {
    return {
      fields: [{ name: "sys_title", label: "Title", readOnly: false }],
    };
  }

  function renderHost(
    mode: string,
    extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
  ) {
    return render(
      <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => titleType()}
                loadItemLocation={async () => ({ path: "//Sites/Demo/Home" })}
                {...emptyRelated}
                {...extra}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("copies into the chosen folder and stays on the original item", async () => {
    const copyItemToFolder = vi.fn().mockResolvedValue(undefined);
    renderHost("edit", { copyItemToFolder });
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-to-folder")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
    await waitFor(
      () => {
        expect(screen.getByTestId("explorer-copy-dest-input")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
      target: { value: "//Sites/Other" },
    });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
    await waitFor(() => {
      expect(copyItemToFolder).toHaveBeenCalledWith("//Sites/Demo/Home", "//Sites/Other");
    });
    expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
    await waitFor(() => {
      expect(screen.getByTestId("editor-copy-to-folder-done").textContent).toMatch(
        /Sites\/Other/,
      );
    });
  });

  it("does not copy when the picker is cancelled", async () => {
    const copyItemToFolder = vi.fn();
    renderHost("edit", { copyItemToFolder });
    await waitFor(
      () => {
        expect(screen.getByTestId("editor-copy-to-folder")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
    // Deterministic drain (#7151): the open handler awaits loadItemLocation
    // (a resolved-promise mock — microtask-only) before mounting the dialog,
    // so flushing with act settles the mount without wall-clock polling.
    // The bounded gate below is strictly a backstop for loaded-worker lag.
    await act(async () => {});
    await waitFor(
      () => {
        expect(screen.getByTestId("explorer-copy-dest-cancel")).toBeTruthy();
      },
      { timeout: PICKER_MOUNT_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-copy-dest-cancel"));
    expect(copyItemToFolder).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-copy-to-folder-done")).toBeNull();
  });

  it("hides copy to folder in view mode", async () => {
    renderHost("view");
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-copy-to-folder")).toBeNull();
  });

  it("surfaces HTTP 400 and 404 without success", async () => {
    for (const [status, pattern] of [
      [400, /not valid/i],
      [404, /not found/i],
    ] as const) {
      cleanup();
      const copyItemToFolder = vi.fn().mockRejectedValue({
        status,
        statusText: String(status),
        body: {},
      });
      renderHost("edit", { copyItemToFolder });
      await waitFor(() => {
        expect(screen.getByTestId("editor-copy-to-folder")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
      await waitFor(
        () => {
          expect(screen.getByTestId("explorer-copy-dest-input")).toBeTruthy();
        },
        { timeout: PICKER_MOUNT_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
        target: { value: "//Sites/Other" },
      });
      fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-copy-error").textContent).toMatch(pattern);
      });
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
      expect(screen.queryByTestId("editor-copy-to-folder-done")).toBeNull();
    }
  });

  it("keeps HTTP 403 and 409 in the picker with a named error, then cancels (#6772)", async () => {
    for (const [status, pattern] of [
      [403, /not allowed to copy/i],
      [409, /already holds an item/i],
    ] as const) {
      cleanup();
      const copyItemToFolder = vi.fn().mockRejectedValue({
        status,
        statusText: String(status),
        body: {},
      });
      renderHost("edit", { copyItemToFolder });
      await waitFor(() => {
        expect(screen.getByTestId("editor-copy-to-folder")).toBeTruthy();
      });
      fireEvent.click(screen.getByTestId("editor-copy-to-folder"));
      await waitFor(
        () => {
          expect(screen.getByTestId("explorer-copy-dest-input")).toBeTruthy();
        },
        { timeout: PICKER_MOUNT_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("explorer-copy-dest-input"), {
        target: { value: "//Sites/Other" },
      });
      fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));
      await waitFor(() => {
        expect(
          screen.getByTestId("explorer-copy-dest-server-error").textContent,
        ).toMatch(pattern);
      });
      // The named error also names the attempted destination folder.
      expect(
        screen.getByTestId("explorer-copy-dest-server-error").textContent,
      ).toMatch(/Sites\/Other/);
      // The picker stays open and focus moves to the dialog error. Poll
      // the focus landing, not just the error mount (#7213, #7209
      // pattern): the error-focus effect can trail the textContent gate
      // under full-suite load, so a single-shot activeElement check races
      // effect scheduling while the mount gate above already passed.
      expect(screen.getByTestId("explorer-copy-dest-picker")).toBeTruthy();
      await waitFor(
        () => {
          expect(document.activeElement).toBe(
            screen.getByTestId("explorer-copy-dest-server-error"),
          );
        },
        { timeout: PICKER_MOUNT_TIMEOUT },
      );
      // No success notice, the open item is unchanged, and no host error.
      expect(screen.queryByTestId("editor-copy-to-folder-done")).toBeNull();
      expect(screen.queryByTestId("editor-copy-error")).toBeNull();
      expect(screen.getByTestId("editor-content-id").textContent).toMatch(/42/);
      // Cancel copies nothing and returns focus to the invoking button.
      fireEvent.click(screen.getByTestId("explorer-copy-dest-cancel"));
      await waitFor(() => {
        expect(screen.queryByTestId("explorer-copy-dest-picker")).toBeNull();
      });
      expect(copyItemToFolder).toHaveBeenCalledTimes(1);
      // Poll the focus return for the same reason (#7213): the
      // cancel-commit focus move can trail the picker-unmount gate while
      // the worker host is saturated by the full suite.
      await waitFor(
        () => {
          expect(document.activeElement).toBe(
            screen.getByTestId("editor-copy-to-folder"),
          );
        },
        { timeout: PICKER_MOUNT_TIMEOUT },
      );
    }
  });
});

describe("EditorHost rename open item (#4791)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function renderHost(
    mode: string,
    extra: Partial<React.ComponentProps<typeof EditorHost>> = {},
  ) {
    return render(
      <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                loadItemLocation={async () => ({ path: "//Assets/Home" })}
                {...extra}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
  }

  it("hides rename in view mode", async () => {
    renderHost("view");
    await waitFor(() => {
      expect(screen.getByTestId("editor-host")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-rename")).toBeNull();
    expect(screen.queryByTestId("editor-rename-name")).toBeNull();
  });

  it("renames via folders/rename/item and shows the reloaded name", async () => {
    const renameItem = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(fields)
      .mockResolvedValueOnce({
        ...fields,
        name: "Home2",
        fields: [
          { name: "sys_title", value: "Home2" },
          { name: "displaytitle", value: "Welcome" },
        ],
      });
    renderHost("edit", { renameItem, loadFields });
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Home2" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    expect(renameItem).toHaveBeenCalledWith("//Assets/Home", "Home2");
    expect(screen.getByTestId("editor-field-sys_title")).toHaveProperty(
      "value",
      "Home2",
    );
    expect(screen.queryByTestId("editor-rename-error")).toBeNull();
  });

  it("does not claim success for a blank name or HTTP 400/403/404", async () => {
    const renameItem = vi.fn();
    renderHost("edit", { renameItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "  " },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-error").textContent).toMatch(
        /slash/i,
      );
    });
    expect(renameItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-renamed")).toBeNull();

    for (const status of [400, 403, 404]) {
      cleanup();
      const failing = vi.fn().mockRejectedValue({
        status,
        statusText: String(status),
        body: {},
      });
      renderHost("edit", { renameItem: failing });
      await waitFor(() => {
        expect(screen.getByTestId("editor-rename-name")).toBeTruthy();
      });
      fireEvent.change(screen.getByTestId("editor-rename-name"), {
        target: { value: "Other" },
      });
      fireEvent.click(screen.getByTestId("editor-rename"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-rename-error")).toBeTruthy();
      });
      expect(screen.getByTestId("editor-field-sys_title")).toHaveProperty(
        "value",
        "Home",
      );
      expect(screen.queryByTestId("editor-renamed")).toBeNull();
    }
  });

  it("refuses a NUL listing name before folders/rename/item (#5473)", async () => {
    const renameItem = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi
      .fn()
      .mockResolvedValueOnce(fields)
      .mockResolvedValueOnce({
        ...fields,
        name: "Home2",
        fields: [
          { name: "sys_title", value: "Home2" },
          { name: "displaytitle", value: "Welcome" },
        ],
      });
    const loadItemLocation = vi.fn().mockResolvedValue({ path: "//Assets/Home" });
    renderHost("edit", { renameItem, loadFields, loadItemLocation });
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-name")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Home\u0000Next" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename-error").textContent).toMatch(
        /listing name contains a character/i,
      );
    });
    expect(renameItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-renamed")).toBeNull();
    expect(screen.getByTestId("editor-field-sys_title")).toHaveProperty(
      "value",
      "Home",
    );
    expect(
      (screen.getByTestId("editor-rename-name") as HTMLInputElement).value.includes(
        "\u0000",
      ),
    ).toBe(true);
    expect(screen.getByTestId("editor-rename-name").getAttribute("aria-invalid")).toBe(
      "true",
    );

    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Home2" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-renamed")).toBeTruthy();
    });
    expect(renameItem).toHaveBeenCalledTimes(1);
    expect(renameItem).toHaveBeenCalledWith("//Assets/Home", "Home2");
    expect(screen.getByTestId("editor-field-sys_title")).toHaveProperty(
      "value",
      "Home2",
    );
    expect(screen.queryByTestId("editor-rename-error")).toBeNull();
  });

  it("refuses a slash or backslash before folders/rename/item", async () => {
    const renameItem = vi.fn();
    renderHost("edit", { renameItem });
    await waitFor(() => {
      expect(screen.getByTestId("editor-rename")).toBeTruthy();
    });
    for (const value of ["a/b", "a\\b"]) {
      fireEvent.change(screen.getByTestId("editor-rename-name"), {
        target: { value },
      });
      fireEvent.click(screen.getByTestId("editor-rename"));
      await waitFor(() => {
        expect(screen.getByTestId("editor-rename-error").textContent).toMatch(
          /slash/i,
        );
      });
      expect(screen.queryByTestId("editor-renamed")).toBeNull();
      expect(screen.getByTestId("editor-field-sys_title")).toHaveProperty(
        "value",
        "Home",
      );
    }
    expect(renameItem).not.toHaveBeenCalled();
  });

  it("compares two revisions and shows field diffs without calling restore", async () => {
    const checkout = vi.fn().mockResolvedValue(undefined);
    const loadFields = vi.fn().mockResolvedValue(fields);
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: true,
      revisions: [
        {
          revId: 4,
          status: "Live",
          lastModifier: "admin",
          lastModifiedDate: "2026-04-10",
        },
        {
          revId: 5,
          status: "Quick Edit",
          lastModifier: "admin",
          lastModifiedDate: "2026-04-12",
        },
      ],
      comments: [],
    });
    const compareRevisions = vi.fn().mockResolvedValue({
      itemId: "42",
      rev1: 4,
      rev2: 5,
      fields: [
        {
          name: "sys_title",
          leftValue: "Old",
          rightValue: "Home",
          changed: true,
        },
      ],
    });
    const restoreRevision = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={checkout}
                loadFields={loadFields}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                restoreRevision={restoreRevision}
                compareRevisions={compareRevisions}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-left")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-compare-run"));
    await waitFor(() => {
      expect(compareRevisions).toHaveBeenCalledWith("42", 4, 5);
    });
    expect(screen.getByTestId("editor-compare-row-sys_title").textContent).toMatch(
      /Old/,
    );
    expect(screen.getByTestId("editor-compare-row-sys_title").textContent).toMatch(
      /Changed/,
    );
    expect(restoreRevision).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-compare-empty")).toBeNull();
  });

  it("does not show a diff when the history has fewer than two revisions", async () => {
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: false,
      revisions: [],
      comments: [],
    });
    const compareRevisions = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                compareRevisions={compareRevisions}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-need-two")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-compare-table")).toBeNull();
    expect(compareRevisions).not.toHaveBeenCalled();
  });

  it("shows an empty compare and a load failure instead of a fake diff", async () => {
    const loadRevisions = vi.fn().mockResolvedValue({
      restorable: true,
      revisions: [
        { revId: 1, status: "A", lastModifier: "a", lastModifiedDate: "d" },
        { revId: 2, status: "B", lastModifier: "b", lastModifiedDate: "e" },
      ],
      comments: [],
    });
    const compareRevisions = vi
      .fn()
      .mockResolvedValueOnce({ itemId: "42", rev1: 1, rev2: 2, fields: [] })
      .mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: {} });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                loadRevisions={loadRevisions}
                compareRevisions={compareRevisions}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-run")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-compare-right"), {
      target: { value: "1" },
    });
    const run = screen.getByTestId("editor-compare-run") as HTMLButtonElement;
    expect(run.disabled).toBe(true);
    expect(screen.queryByTestId("editor-compare-table")).toBeNull();
    fireEvent.change(screen.getByTestId("editor-compare-right"), {
      target: { value: "2" },
    });
    fireEvent.click(screen.getByTestId("editor-compare-run"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-empty")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-compare-table")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-compare-run"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-error").textContent).toMatch(
        /not found for compare/i,
      );
    });
    expect(screen.queryByTestId("editor-compare-table")).toBeNull();
  });

  it("shows compare unavailable when revision history fails to load", async () => {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(fields)}
                loadType={async () => ({ fields: [] })}
                loadRevisions={vi.fn().mockRejectedValue({
                  status: 403,
                  statusText: "Forbidden",
                  body: {},
                })}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-restore-toggle"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-compare-unavailable")).toBeTruthy();
    });
    expect(screen.getByTestId("editor-restore-load-error")).toBeTruthy();
    expect(screen.queryByTestId("editor-compare-table")).toBeNull();
  });
});

describe("EditorHost clear community (#5091)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function communityHost(opts: {
    saveFields: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    communityId?: string;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 2,
          fields: [
            { name: "sys_title", value: "Home" },
            { name: "sys_communityid", value: opts.communityId ?? "10" },
          ],
        })}
        saveFields={opts.saveFields}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            { name: "sys_communityid", label: "Community", control: "sys_DropDownSingle" },
          ],
        })}
        loadCommunities={async () => [
          { id: 10, name: "Default", label: "Default" },
          { id: 20, name: "Enterprise", label: "Enterprise" },
        ]}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  it("saves an empty community and shows the empty option after reload", async () => {
    let communityId = "10";
    const saveFields = vi.fn(async (_id: string, body: ItemEditorFields) => {
      communityId =
        body.fields.find((field) => field.name === "sys_communityid")?.value ?? communityId;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 3,
        fields: body.fields,
      };
    });
    const view = render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={communityHost({ saveFields, communityId })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Enterprise" })).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_communityid"), {
      target: { value: "" },
    });
    expect((screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value).toBe(
      "",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "sys_communityid")?.value).toBe("");
    view.unmount();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={communityHost({ saveFields, communityId })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value,
      ).toBe("");
    });
  });

  it("does not PUT when Close cancels an unsaved community clear", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={communityHost({ saveFields, confirmLeaveUnsaved: () => false })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Default" })).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_communityid"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value).toBe(
      "",
    );
  });

  it("does not offer a community change in view mode", async () => {
    const saveFields = vi.fn();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=view"]}>
        <Routes>
          <Route path="/editor" element={communityHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Default" })).toBeTruthy();
    });
    const select = screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    expect(select.value).toBe("10");
    expect(screen.queryByTestId("editor-save")).toBeNull();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a community clear", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={communityHost({ saveFields })} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Enterprise" })).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-sys_communityid"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /could not be saved/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /not allowed/i,
      );
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-save-error").textContent).toMatch(/newer revision/i);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(saveFields).toHaveBeenCalledTimes(3);
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "sys_communityid")?.value).toBe("");
  });
});

describe("EditorHost refuse clearing a required community (#5311)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  const communities = async () => [
    { id: 10, name: "Default", label: "Default" },
    { id: 20, name: "Enterprise", label: "Enterprise" },
  ];

  function requiredCommunityHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    communityId?: string;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const communityId = opts.communityId ?? "10";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percEvent",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "sys_communityid", value: communityId }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "sys_communityid",
              label: "Community",
              control: "sys_DropDownSingle",
              required: opts.required !== false,
            },
          ],
        })}
        loadCommunities={communities}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  async function openRequiredCommunity(
    element: React.ReactElement,
    expected = "10",
  ): Promise<HTMLSelectElement> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value,
      ).toBe(expected);
    });
    await waitFor(() => {
      expect(screen.getByRole("option", { name: "Enterprise" })).toBeTruthy();
    });
    return screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement;
  }

  it("does not save a required community cleared to the empty option and reloads the previous id", async () => {
    const saveFields = vi.fn();
    const select = await openRequiredCommunity(requiredCommunityHost({ saveFields }));
    expect(select.getAttribute("data-editor-kind")).toBe("community");
    expect(select.getAttribute("aria-required")).toBe("true");
    expect(screen.getByTestId("editor-field-row-sys_communityid").getAttribute("data-required")).toBe(
      "true",
    );
    fireEvent.change(select, { target: { value: "" } });
    expect(select.value).toBe("");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-sys_communityid").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(select.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-sys_communityid"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-sys_communityid").getAttribute("data-required")).toBe(
      "true",
    );
    cleanup();
    const reloaded = await openRequiredCommunity(requiredCommunityHost({ saveFields }));
    expect(reloaded.value).toBe("10");
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels an empty required community edit", async () => {
    const saveFields = vi.fn();
    await openRequiredCommunity(
      requiredCommunityHost({ saveFields, confirmLeaveUnsaved: () => false }),
    );
    fireEvent.change(screen.getByTestId("editor-field-sys_communityid"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect((screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value).toBe(
      "",
    );
    expect(screen.getByTestId("editor-field-row-sys_communityid").getAttribute("data-required")).toBe(
      "true",
    );
  });

  it("still saves a listed catalog community", async () => {
    let communityId = "10";
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => {
      communityId =
        payload.fields.find((field) => field.name === "sys_communityid")?.value ?? communityId;
      return {
        contentId: "42",
        contentType: "percEvent",
        name: "Home",
        checkoutUser: "admin",
        revision: 4,
        fields: payload.fields,
      };
    });
    const select = await openRequiredCommunity(
      requiredCommunityHost({ saveFields, communityId }),
    );
    fireEvent.change(select, { target: { value: "20" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "sys_communityid")?.value).toBe("20");
    cleanup();
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={requiredCommunityHost({ saveFields, communityId })}
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        (screen.getByTestId("editor-field-sys_communityid") as HTMLSelectElement).value,
      ).toBe("20");
    });
  });

  it("still saves a cleared optional community", async () => {
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => ({
      contentId: "42",
      contentType: "percEvent",
      name: "Home",
      checkoutUser: "admin",
      revision: 4,
      fields: payload.fields,
    }));
    const select = await openRequiredCommunity(
      requiredCommunityHost({ saveFields, required: false }),
    );
    expect(select.getAttribute("aria-required")).toBeNull();
    expect(screen.getByTestId("editor-field-row-sys_communityid").getAttribute("data-required")).toBe(
      "false",
    );
    fireEvent.change(select, { target: { value: "" } });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    const sent = saveFields.mock.calls[0][1] as ItemEditorFields;
    expect(sent.fields.find((field) => field.name === "sys_communityid")?.value).toBe("");
    expect(screen.queryByTestId("editor-field-error-sys_communityid")).toBeNull();
  });
});

describe("EditorHost refuse clearing a required file (#5279)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function fileMeta(filename: string, present: boolean) {
    return {
      contentId: "42",
      field: "item_file_attachment",
      filename,
      contentType: present ? "application/pdf" : "",
      present,
    };
  }

  function requiredFileHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    uploadBinary?: (id: string, field: string, file: File) => Promise<unknown>;
    clearBinary?: (id: string, field: string) => Promise<unknown>;
    storedName?: string;
    present?: boolean;
    meta?: { storedName: string; present: boolean };
    fieldValue?: string | null;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const meta = opts.meta ?? {
      storedName: opts.storedName ?? (opts.present === false ? "" : "brief.pdf"),
      present: opts.present !== false,
    };
    const present = meta.present;
    const storedName = meta.storedName;
    const fieldValue = opts.fieldValue === undefined ? (present ? storedName : null) : opts.fieldValue;
    const itemFields = [{ name: "sys_title", value: "Brief" }];
    if (fieldValue != null) {
      itemFields.push({ name: "item_file_attachment", value: fieldValue });
    }
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percFile",
          name: "Brief",
          checkoutUser: "admin",
          revision: 3,
          fields: itemFields,
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        uploadBinary={opts.uploadBinary ?? vi.fn()}
        clearBinary={opts.clearBinary ?? vi.fn()}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "item_file_attachment",
              label: "File",
              control: "sys_File",
              required: opts.required !== false,
            },
          ],
        })}
        loadBinaryMeta={async () => fileMeta(meta.storedName, meta.present)}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  function renderFileHost(element: React.ReactElement): void {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
  }

  async function openRequiredFile(
    element: React.ReactElement,
    filename = "brief.pdf",
  ): Promise<void> {
    renderFileHost(element);
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        filename,
      );
    });
  }

  it("does not save a required file when nothing is stored and nothing is chosen", async () => {
    const saveFields = vi.fn();
    const uploadBinary = vi.fn();
    const clearBinary = vi.fn();
    renderFileHost(
      requiredFileHost({
        saveFields,
        uploadBinary,
        clearBinary,
        present: false,
        fieldValue: null,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toMatch(
        /no file attached/i,
      );
    });
    expect(
      screen.getByTestId("editor-field-row-item_file_attachment").getAttribute("data-required"),
    ).toBe("true");
    expect(screen.queryByTestId("editor-file-clear-item_file_attachment")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-item_file_attachment").textContent).toMatch(
        /required/i,
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-file-item_file_attachment"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(
      screen.getByTestId("editor-field-row-item_file_attachment").getAttribute("data-required"),
    ).toBe("true");
  });

  it("does not remove a required file on clear then save and reloads the previous file", async () => {
    const saveFields = vi.fn();
    const uploadBinary = vi.fn();
    const clearBinary = vi.fn();
    await openRequiredFile(
      requiredFileHost({ saveFields, uploadBinary, clearBinary, fieldValue: "brief.pdf" }),
    );
    expect(
      screen.getByTestId("editor-field-item_file_attachment").getAttribute("data-editor-kind"),
    ).toBe("file");
    fireEvent.click(screen.getByTestId("editor-file-clear-item_file_attachment"));
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toMatch(
      /no file attached/i,
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-item_file_attachment").textContent).toBe(
        "This field is required.",
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toMatch(
      /no file attached/i,
    );
    cleanup();
    await openRequiredFile(requiredFileHost({ saveFields, uploadBinary, clearBinary }));
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "brief.pdf",
    );
    expect(clearBinary).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels a required file clear", async () => {
    const saveFields = vi.fn();
    const clearBinary = vi.fn();
    await openRequiredFile(
      requiredFileHost({
        saveFields,
        clearBinary,
        fieldValue: "brief.pdf",
        confirmLeaveUnsaved: () => false,
      }),
    );
    fireEvent.click(screen.getByTestId("editor-file-clear-item_file_attachment"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toMatch(
      /no file attached/i,
    );
    expect(
      screen.getByTestId("editor-field-row-item_file_attachment").getAttribute("data-required"),
    ).toBe("true");
    cleanup();
    await openRequiredFile(requiredFileHost({ saveFields, clearBinary }));
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "brief.pdf",
    );
    expect(clearBinary).not.toHaveBeenCalled();
  });

  it("still saves a chosen non-image file on a required file field", async () => {
    const meta = { storedName: "brief.pdf", present: true };
    const notes = new File(["hello"], "notes.txt", { type: "text/plain" });
    const uploadBinary = vi.fn(async () => {
      meta.storedName = "notes.txt";
      return fileMeta("notes.txt", true);
    });
    const clearBinary = vi.fn();
    const saveFields = vi.fn(async () => ({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Brief" },
        { name: "item_file_attachment", value: "notes.txt" },
      ],
    }));
    await openRequiredFile(
      requiredFileHost({
        saveFields,
        uploadBinary,
        clearBinary,
        meta,
        fieldValue: "brief.pdf",
      }),
    );
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [notes] },
    });
    expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
      "notes.txt",
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(uploadBinary).toHaveBeenCalledWith("42", "item_file_attachment", notes);
    expect(clearBinary).not.toHaveBeenCalled();
    expect(saveFields).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "notes.txt",
      );
    });
    cleanup();
    renderFileHost(
      requiredFileHost({
        saveFields,
        uploadBinary,
        clearBinary,
        meta,
        fieldValue: "notes.txt",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-item_file_attachment").textContent).toBe(
        "notes.txt",
      );
    });
  });

  it("still clears an optional file on save", async () => {
    const clearBinary = vi.fn().mockResolvedValue(fileMeta("", false));
    const uploadBinary = vi.fn();
    const saveFields = vi.fn(async () => ({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Brief" },
        { name: "item_file_attachment", value: "brief.pdf" },
      ],
    }));
    await openRequiredFile(
      requiredFileHost({
        saveFields,
        uploadBinary,
        clearBinary,
        required: false,
        fieldValue: "brief.pdf",
      }),
    );
    expect(
      screen.getByTestId("editor-field-row-item_file_attachment").getAttribute("data-required"),
    ).toBe("false");
    fireEvent.click(screen.getByTestId("editor-file-clear-item_file_attachment"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(clearBinary).toHaveBeenCalledWith("42", "item_file_attachment");
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).toHaveBeenCalled();
    expect(screen.queryByTestId("editor-field-error-item_file_attachment")).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
  });
});

describe("EditorHost refuse clearing a required image (#5280)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function imageMeta(filename: string, present: boolean) {
    return {
      contentId: "42",
      field: "img",
      filename,
      contentType: present ? "image/png" : "",
      present,
    };
  }

  function requiredImageHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    uploadBinary?: (id: string, field: string, file: File) => Promise<unknown>;
    clearBinary?: (id: string, field: string) => Promise<unknown>;
    storedName?: string;
    present?: boolean;
    meta?: { storedName: string; present: boolean };
    fieldValue?: string | null;
    required?: boolean;
    confirmLeaveUnsaved?: (body: string) => boolean;
  }) {
    const meta = opts.meta ?? {
      storedName: opts.storedName ?? (opts.present === false ? "" : "hero.png"),
      present: opts.present !== false,
    };
    const present = meta.present;
    const storedName = meta.storedName;
    const fieldValue = opts.fieldValue === undefined ? (present ? storedName : null) : opts.fieldValue;
    const itemFields = [{ name: "sys_title", value: "Hero" }];
    if (fieldValue != null) {
      itemFields.push({ name: "img", value: fieldValue });
    }
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percImage",
          name: "Hero",
          checkoutUser: "admin",
          revision: 3,
          fields: itemFields,
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        uploadBinary={opts.uploadBinary ?? vi.fn()}
        clearBinary={opts.clearBinary ?? vi.fn()}
        loadType={async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "img",
              label: "Image",
              control: "sys_webImageFX",
              required: opts.required !== false,
            },
          ],
        })}
        loadBinaryMeta={async () => imageMeta(meta.storedName, meta.present)}
        confirmLeaveUnsaved={opts.confirmLeaveUnsaved}
      />
    );
  }

  function renderImageHost(element: React.ReactElement): void {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
  }

  async function openRequiredImage(
    element: React.ReactElement,
    filename = "hero.png",
  ): Promise<void> {
    renderImageHost(element);
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe(filename);
    });
  }

  it("does not save a required image when nothing is stored and nothing is chosen", async () => {
    const saveFields = vi.fn();
    const uploadBinary = vi.fn();
    const clearBinary = vi.fn();
    renderImageHost(
      requiredImageHost({
        saveFields,
        uploadBinary,
        clearBinary,
        present: false,
        fieldValue: null,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toMatch(
        /no image attached/i,
      );
    });
    expect(screen.getByTestId("editor-field-img").getAttribute("data-editor-kind")).toBe(
      "image",
    );
    expect(screen.getByTestId("editor-field-row-img").getAttribute("data-required")).toBe(
      "true",
    );
    expect(screen.queryByTestId("editor-file-clear-img")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-img").textContent).toBe(
        "This field is required.",
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(screen.getByTestId("editor-file-img"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-field-row-img").getAttribute("data-required")).toBe(
      "true",
    );
  });

  it("does not remove a required image on clear then save and reloads the previous image", async () => {
    const saveFields = vi.fn();
    const uploadBinary = vi.fn();
    const clearBinary = vi.fn();
    await openRequiredImage(
      requiredImageHost({ saveFields, uploadBinary, clearBinary, fieldValue: "hero.png" }),
    );
    fireEvent.click(screen.getByTestId("editor-file-clear-img"));
    expect(screen.getByTestId("editor-file-name-img").textContent).toMatch(
      /no image attached/i,
    );
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-img").textContent).toBe(
        "This field is required.",
      );
    });
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-img").textContent).toMatch(
      /no image attached/i,
    );
    cleanup();
    await openRequiredImage(requiredImageHost({ saveFields, uploadBinary, clearBinary }));
    expect(screen.getByTestId("editor-file-name-img").textContent).toBe("hero.png");
    expect(clearBinary).not.toHaveBeenCalled();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not write when Close cancels a required image clear", async () => {
    const saveFields = vi.fn();
    const clearBinary = vi.fn();
    await openRequiredImage(
      requiredImageHost({
        saveFields,
        clearBinary,
        fieldValue: "hero.png",
        confirmLeaveUnsaved: () => false,
      }),
    );
    fireEvent.click(screen.getByTestId("editor-file-clear-img"));
    fireEvent.click(screen.getByTestId("editor-close"));
    expect(saveFields).not.toHaveBeenCalled();
    expect(clearBinary).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    expect(screen.getByTestId("editor-file-name-img").textContent).toMatch(
      /no image attached/i,
    );
    expect(screen.getByTestId("editor-field-row-img").getAttribute("data-required")).toBe(
      "true",
    );
    cleanup();
    await openRequiredImage(requiredImageHost({ saveFields, clearBinary }));
    expect(screen.getByTestId("editor-file-name-img").textContent).toBe("hero.png");
    expect(clearBinary).not.toHaveBeenCalled();
  });

  it("still saves a chosen image on a required image field", async () => {
    const meta = { storedName: "hero.png", present: true };
    const photo = new File(["png"], "photo.png", { type: "image/png" });
    const uploadBinary = vi.fn(async () => {
      meta.storedName = "photo.png";
      return imageMeta("photo.png", true);
    });
    const clearBinary = vi.fn();
    const saveFields = vi.fn(async () => ({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "photo.png" },
      ],
    }));
    await openRequiredImage(
      requiredImageHost({
        saveFields,
        uploadBinary,
        clearBinary,
        meta,
        fieldValue: "hero.png",
      }),
    );
    fireEvent.change(screen.getByTestId("editor-file-img"), {
      target: { files: [photo] },
    });
    expect(screen.getByTestId("editor-file-name-img").textContent).toBe("photo.png");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(uploadBinary).toHaveBeenCalledWith("42", "img", photo);
    expect(clearBinary).not.toHaveBeenCalled();
    expect(saveFields).toHaveBeenCalled();
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("photo.png");
    });
    cleanup();
    renderImageHost(
      requiredImageHost({
        saveFields,
        uploadBinary,
        clearBinary,
        meta,
        fieldValue: "photo.png",
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-file-name-img").textContent).toBe("photo.png");
    });
  });

  it("still clears an optional image on save", async () => {
    const clearBinary = vi.fn().mockResolvedValue(imageMeta("", false));
    const uploadBinary = vi.fn();
    const saveFields = vi.fn(async () => ({
      contentId: "42",
      contentType: "percImage",
      name: "Hero",
      checkoutUser: "admin",
      revision: 4,
      fields: [
        { name: "sys_title", value: "Hero" },
        { name: "img", value: "hero.png" },
      ],
    }));
    await openRequiredImage(
      requiredImageHost({
        saveFields,
        uploadBinary,
        clearBinary,
        required: false,
        fieldValue: "hero.png",
      }),
    );
    expect(screen.getByTestId("editor-field-row-img").getAttribute("data-required")).toBe(
      "false",
    );
    fireEvent.click(screen.getByTestId("editor-file-clear-img"));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(clearBinary).toHaveBeenCalledWith("42", "img");
    });
    expect(uploadBinary).not.toHaveBeenCalled();
    expect(saveFields).toHaveBeenCalled();
    expect(screen.queryByTestId("editor-field-error-img")).toBeNull();
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
  });
});
const NUL = "\u0000";

describe("EditorHost refuse a file field NUL (#5588)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function fileHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
    storedName?: string;
    uploadBinary?: (id: string, field: string, file: File) => Promise<unknown>;
  }) {
    const storedName = opts.storedName ?? "brief.pdf";
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percFile",
          name: "Brief",
          checkoutUser: "admin",
          revision: 3,
          fields: [{ name: "item_file_attachment", value: storedName }],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        uploadBinary={opts.uploadBinary ?? vi.fn().mockResolvedValue({})}
        loadType={async () => ({
          fields: [
            {
              name: "item_file_attachment",
              label: "File",
              control: "sys_File",
            },
          ],
        })}
        loadBinaryMeta={async () => ({
          contentId: "42",
          field: "item_file_attachment",
          filename: storedName,
          contentType: "",
          present: storedName.length > 0,
        })}
      />
    );
  }

  async function openFileHost(element: React.ReactElement): Promise<void> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
  }

  it("does not save a stored file name with a NUL and keeps the previous file", async () => {
    const saveFields = vi.fn();
    await openFileHost(
      fileHost({ saveFields, storedName: "bad" + NUL + ".pdf" }),
    );
    expect(
      screen.getByTestId("editor-field-item_file_attachment").getAttribute("data-editor-kind"),
    ).toBe("file");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-item_file_attachment").textContent,
      ).toMatch(/character that cannot be saved/i);
    });
    expect(
      screen.getByTestId("editor-field-error-item_file_attachment").textContent,
    ).not.toMatch(/required/i);
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /file fields before saving/i,
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    cleanup();
    await openFileHost(fileHost({ saveFields, storedName: "bad" + NUL + ".pdf" }));
    expect(screen.getByTestId("editor-field-item_file_attachment")).toBeTruthy();
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("does not save a picked file whose name carries a NUL", async () => {
    const saveFields = vi.fn();
    await openFileHost(fileHost({ saveFields }));
    const file = new File(["x"], "brief" + NUL + ".pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-item_file_attachment").textContent,
      ).toMatch(/character that cannot be saved/i);
    });
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("still saves an ordinary file name and an ordinary picked file", async () => {
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => ({
      contentId: "42",
      contentType: "percFile",
      name: "Brief",
      checkoutUser: "admin",
      revision: 4,
      fields: payload.fields,
    }));
    await openFileHost(fileHost({ saveFields }));
    const file = new File(["x"], "hero.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByTestId("editor-file-item_file_attachment"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(saveFields).toHaveBeenCalled();
    expect(screen.queryByTestId("editor-field-error-item_file_attachment")).toBeNull();
  });

  it("does not claim success for HTTP 400, 403, or 409 on a file item save", async () => {
    const saveFields = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: { message: "rejected" } })
      .mockRejectedValueOnce({ status: 403, body: { message: "denied" } })
      .mockRejectedValueOnce({ status: 409, body: { message: "stale" } });
    await openFileHost(fileHost({ saveFields }));
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(2);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(3);
    });
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});

describe("EditorHost required/invalid field error summary (#5680)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  function summaryHost(opts: {
    saveFields?: (id: string, body: ItemEditorFields) => Promise<ItemEditorFields>;
  }) {
    return (
      <EditorHost
        checkout={vi.fn().mockResolvedValue(undefined)}
        loadFields={async () => ({
          contentId: "42",
          contentType: "percPage",
          name: "Home",
          checkoutUser: "admin",
          revision: 3,
          fields: [
            { name: "headline", value: "Hello" },
            { name: "qty", value: "4" },
          ],
        })}
        saveFields={opts.saveFields ?? vi.fn()}
        loadType={async () => ({
          fields: [
            {
              name: "headline",
              label: "Headline",
              control: "sys_EditBox",
              dataType: "text",
              required: true,
            },
            {
              name: "qty",
              label: "Quantity",
              control: "sys_Number",
              dataType: "integer",
              required: true,
            },
          ],
        })}
      />
    );
  }

  async function openSummaryHost(
    element: React.ReactElement,
  ): Promise<void> {
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route path="/editor" element={element} />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-qty")).toBeTruthy();
    });
  }

  it("lists every invalid field when save is blocked", async () => {
    const saveFields = vi.fn();
    await openSummaryHost(summaryHost({ saveFields }));
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-summary")).toBeTruthy();
    });
    const region = screen.getByTestId("editor-field-error-summary");
    expect(region.getAttribute("role")).toBe("alert");
    expect(region.textContent).toMatch(/headline/i);
    expect(region.textContent).toMatch(/quantity/i);
    expect(
      within(screen.getByTestId("editor-field-row-headline")).getByTestId(
        "editor-field-error-headline",
      ).textContent,
    ).toMatch(/required/i);
    expect(
      within(screen.getByTestId("editor-field-row-qty")).getByTestId(
        "editor-field-error-qty",
      ).textContent,
    ).toMatch(/required/i);
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("moves focus to the field row when a summary entry is activated", async () => {
    const saveFields = vi.fn();
    await openSummaryHost(summaryHost({ saveFields }));
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-summary-qty")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-field-error-summary-qty"));
    expect(document.activeElement).toBe(screen.getByTestId("editor-field-qty"));
    fireEvent.click(screen.getByTestId("editor-field-error-summary-headline"));
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-field-headline"),
    );
  });

  it("clears the summary on successful save", async () => {
    const saveFields = vi.fn(async (_id: string, payload: ItemEditorFields) => ({
      contentId: "42",
      contentType: "percPage",
      name: "Home",
      checkoutUser: "admin",
      revision: 4,
      fields: payload.fields,
    }));
    await openSummaryHost(summaryHost({ saveFields }));
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-summary")).toBeTruthy();
    });
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "Hello again" },
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), {
      target: { value: "7" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-saved")).toBeTruthy();
    });
    expect(screen.queryByTestId("editor-field-error-summary")).toBeNull();
  });

  it("names every offending field when failures span validation kinds (#7821)", async () => {
    const saveFields = vi.fn();
    await openSummaryHost(summaryHost({ saveFields }));
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("editor-field-qty"), {
      target: { value: "abc" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-summary")).toBeTruthy();
    });
    const region = screen.getByTestId("editor-field-error-summary");
    expect(region.textContent).toMatch(/headline/i);
    expect(region.textContent).toMatch(/quantity/i);
    expect(
      within(screen.getByTestId("editor-field-row-headline")).getByTestId(
        "editor-field-error-headline",
      ).textContent,
    ).toMatch(/required/i);
    expect(
      within(screen.getByTestId("editor-field-row-qty")).getByTestId(
        "editor-field-error-qty",
      ).textContent,
    ).toMatch(/valid number/i);
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before saving/i,
    );
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-field-headline"),
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });

  it("lists mapped HTTP 400 field errors in the summary", async () => {    const saveFields = vi.fn().mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: {
        fieldErrors: {
          headline: "Headline was rejected",
          qty: "Quantity was rejected",
        },
      },
    });
    await openSummaryHost(summaryHost({ saveFields }));
    fireEvent.change(screen.getByTestId("editor-field-headline"), {
      target: { value: "Updated headline" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-error-summary")).toBeTruthy();
    });
    const region = screen.getByTestId("editor-field-error-summary");
    expect(region.textContent).toMatch(/headline was rejected/i);
    expect(region.textContent).toMatch(/quantity was rejected/i);
    expect(screen.queryByTestId("editor-saved")).toBeNull();
  });
});
