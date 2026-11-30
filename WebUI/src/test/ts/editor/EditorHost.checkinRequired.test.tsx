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
 * Check-in stays blocked while required fields are empty (#7433). The
 * check-in comment prompt is not modal — the draft stays editable behind
 * it — so the confirm step re-validates required fields instead of trusting
 * the prompt-open check. Clearing a required field after the prompt opens
 * blocks the confirm: no check-in request, inline error names the field,
 * focus moves to it, and the typed comment is preserved.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";

const TYPE_FIELDS = [
  { name: "sys_title", label: "Title", control: "sys_EditBox" },
  {
    name: "displaytitle",
    label: "Display title",
    control: "sys_EditBox",
    required: true,
  },
];

function filledFields() {
  return {
    contentId: "42",
    contentType: "percPage",
    name: "Home",
    checkoutUser: "admin",
    fields: [
      { name: "sys_title", value: "Home" },
      { name: "displaytitle", value: "Welcome" },
    ],
  };
}

function renderHost(checkin: ReturnType<typeof vi.fn>) {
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
              loadFields={vi.fn().mockResolvedValue(filledFields())}
              loadType={async () => ({ fields: TYPE_FIELDS })}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

describe("EditorHost check-in required confirm gate", () => {
  it("blocks confirm when a required field is emptied after the prompt opens", async () => {
    const checkin = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(window, "close").mockImplementation(() => undefined);
    renderHost(checkin);
    await waitFor(() => {
      expect(screen.getByTestId("editor-checkin")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-checkin"));
    expect(screen.getByTestId("editor-checkin-comment")).toBeTruthy();
    fireEvent.change(screen.getByTestId("editor-checkin-comment-input"), {
      target: { value: "ship it" },
    });
    // The prompt is not modal: the draft stays editable behind it.
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("editor-checkin-confirm"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-displaytitle"),
      ).toBeTruthy();
    });
    expect(checkin).not.toHaveBeenCalled();
    // The form stays on screen with an inline error naming the field.
    expect(
      screen.getByTestId("editor-field-error-displaytitle").textContent,
    ).toMatch(/required/i);
    expect(screen.getByTestId("editor-form")).toBeTruthy();
    expect(screen.getByTestId("editor-save-error").textContent).toMatch(
      /required fields before checking in/i,
    );
    // Cancel/confirm state is preserved: the prompt stays open with the
    // typed comment, so nothing is written and nothing is lost.
    expect(screen.getByTestId("editor-checkin-comment")).toBeTruthy();
    expect(
      (screen.getByTestId("editor-checkin-comment-input") as HTMLTextAreaElement)
        .value,
    ).toBe("ship it");
    // Focus moves to the first invalid row.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-field-displaytitle"),
      );
    });
  });

  it("moves focus to the first invalid row when check-in opens blocked", async () => {
    const checkin = vi.fn().mockResolvedValue(undefined);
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
                loadFields={vi.fn().mockResolvedValue({
                  ...filledFields(),
                  fields: [
                    { name: "sys_title", value: "Home" },
                    { name: "displaytitle", value: "" },
                  ],
                })}
                loadType={async () => ({ fields: TYPE_FIELDS })}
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
      expect(
        screen.getByTestId("editor-field-error-displaytitle"),
      ).toBeTruthy();
    });
    expect(checkin).not.toHaveBeenCalled();
    expect(screen.queryByTestId("editor-checkin-comment")).toBeNull();
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("editor-field-displaytitle"),
      );
    });
  });
});
