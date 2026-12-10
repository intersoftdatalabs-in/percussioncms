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
 * Async per-field server validation in the React Content Editor host
 * (#7960, parent #4532). A rejected debounced check renders through the
 * same inline message + field-error summary as save-time errors, never
 * steals focus, and never saves; a corrected value clears it.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { AsyncFieldValidateFn } from "../../../main/ts/editor/editorAsyncFieldValidation";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const fields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  revision: 1,
  fields: [{ name: "sys_title", value: "Home" }],
};

const schemaFields = [
  {
    name: "sys_title",
    label: "Title",
    control: "sys_EditBox",
  },
];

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
              loadType={vi.fn().mockResolvedValue({ fields: schemaFields })}
              loadTransitions={vi.fn().mockResolvedValue({ transitionTriggers: [] })}
              loadTemplates={vi.fn().mockResolvedValue([])}
              {...extra}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
}

async function loadedTitle(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("editor-field-sys_title")).toBeTruthy();
  });
}

/** Rejects the sentinel value after the debounce; everything else validates. */
function sentinelCheck(sentinel: string, rejection: string): AsyncFieldValidateFn {
  return async (_itemId, field) =>
    field.name === "sys_title" && field.value === sentinel ? rejection : null;
}

describe("EditorHost async field validation (#7960)", () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    sessionStorage.clear();
    vi.restoreAllMocks();
  });

  it("shows the server rejection inline and in the summary without saving", async () => {
    const saveFields = vi.fn();
    const validateField = vi.fn(sentinelCheck("taken", "That title is taken."));
    renderEdit({ saveFields, validateField });
    await loadedTitle();

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "taken" },
    });
    screen.getByTestId("editor-field-sys_title").focus();

    await waitFor(
      () => {
        expect(
          screen.getByTestId("editor-field-error-sys_title"),
        ).toHaveTextContent("That title is taken.");
      },
      { timeout: 5000 },
    );
    expect(screen.getByTestId("editor-field-error-summary")).toContainElement(
      screen.getByTestId("editor-field-error-summary-sys_title"),
    );
    // Focus stays in the field the author is typing in — only save-time
    // validation moves focus to the first invalid row.
    expect(document.activeElement).toBe(
      screen.getByTestId("editor-field-sys_title"),
    );
    expect(saveFields).not.toHaveBeenCalled();
    expect(validateField).toHaveBeenCalledWith(
      "42",
      expect.objectContaining({ name: "sys_title", value: "taken" }),
    );
  });

  it("clears the async error when the value validates", async () => {
    renderEdit({ validateField: sentinelCheck("taken", "That title is taken.") });
    await loadedTitle();

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "taken" },
    });
    await waitFor(
      () => {
        expect(
          screen.getByTestId("editor-field-error-sys_title"),
        ).toHaveTextContent("That title is taken.");
      },
      { timeout: 5000 },
    );

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "free" },
    });
    await waitFor(
      () => {
        expect(
          screen.queryByTestId("editor-field-error-sys_title"),
        ).toBeNull();
      },
      { timeout: 5000 },
    );
    expect(
      screen.queryByTestId("editor-field-error-summary"),
    ).toBeNull();
  });

  it("drops a stale response superseded by a newer keystroke", async () => {
    let releaseFirst: ((message: string | null) => void) | null = null;
    const validateField: AsyncFieldValidateFn = (itemId, field) => {
      if (field.value === "slow") {
        return new Promise<string | null>((resolve) => {
          releaseFirst = resolve;
        });
      }
      return Promise.resolve(
        field.value === "slow-two" ? "Too slow." : null,
      );
    };
    renderEdit({ validateField });
    await loadedTitle();

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "slow" },
    });
    await waitFor(
      () => {
        expect(
          screen.queryByTestId("editor-field-error-sys_title"),
        ).toBeNull();
      },
      { timeout: 1000 },
    );
    // Let the first check go in flight, then supersede it.
    await new Promise((resolve) => setTimeout(resolve, 600));
    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "slow-two" },
    });
    await waitFor(
      () => {
        expect(
          screen.getByTestId("editor-field-error-sys_title"),
        ).toHaveTextContent("Too slow.");
      },
      { timeout: 5000 },
    );
    // The superseded check resolves last with a different message: it must
    // not overwrite the current error.
    releaseFirst?.("First wins.");
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.getByTestId("editor-field-error-sys_title")).toHaveTextContent(
      "Too slow.",
    );
  });

  it("ignores transport failures; save stays the source of truth", async () => {
    const saveFields = vi.fn().mockResolvedValue(fields);
    renderEdit({
      saveFields,
      validateField: async () => {
        throw new Error("network down");
      },
    });
    await loadedTitle();

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "anything" },
    });
    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(
      screen.queryByTestId("editor-field-error-sys_title"),
    ).toBeNull();
    expect(screen.queryByTestId("editor-field-error-summary")).toBeNull();
  });

  it("keeps both errors when two fields resolve in the same frame", async () => {
    const twoFields: ItemEditorFields = {
      ...fields,
      fields: [
        { name: "sys_title", value: "Home" },
        { name: "displaytitle", value: "Sub" },
      ],
    };
    const releases = new Map<string, (message: string | null) => void>();
    const validateField: AsyncFieldValidateFn = (_itemId, field) =>
      new Promise<string | null>((resolve) => {
        releases.set(field.name, resolve);
      });
    render(
      <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
        <Routes>
          <Route
            path="/editor"
            element={
              <EditorHost
                checkout={vi.fn().mockResolvedValue(undefined)}
                loadFields={vi.fn().mockResolvedValue(twoFields)}
                loadType={vi.fn().mockResolvedValue({
                  fields: [
                    ...schemaFields,
                    {
                      name: "displaytitle",
                      label: "Display title",
                      control: "sys_EditBox",
                    },
                  ],
                })}
                loadTransitions={vi.fn().mockResolvedValue({ transitionTriggers: [] })}
                loadTemplates={vi.fn().mockResolvedValue([])}
                validateField={validateField}
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-field-displaytitle")).toBeTruthy();
    });

    fireEvent.change(screen.getByTestId("editor-field-sys_title"), {
      target: { value: "bad-one" },
    });
    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "bad-two" },
    });
    await new Promise((resolve) => setTimeout(resolve, 600));
    // Resolve both in the same frame: neither may clobber the other.
    releases.get("sys_title")?.("First rejected.");
    releases.get("displaytitle")?.("Second rejected.");
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-sys_title"),
      ).toHaveTextContent("First rejected.");
      expect(
        screen.getByTestId("editor-field-error-displaytitle"),
      ).toHaveTextContent("Second rejected.");
    });
  });
});
