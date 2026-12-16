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
 * Schema-driven field fidelity in the React Content Editor (#8204, parent
 * #4530): sys_HiddenInput rows stay invisible but round-trip on save, the
 * content-type errorLabel prefixes the field message, and managed-link rows
 * offer the Content Picker browse action.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import { fetchInlineRenderLink } from "../../../main/ts/api/contentExplorer/renderLinkApi";

vi.mock("../../../main/ts/api/contentExplorer/pathApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../main/ts/api/contentExplorer/pathApi")>()),
  findChildren: vi.fn(async () => [
    { id: "101", name: "Home", path: "/Sites/Corporate/Home", type: "page" },
  ]),
}));
vi.mock("../../../main/ts/api/contentExplorer/searchApi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../../main/ts/api/contentExplorer/searchApi")>()),
  searchExtended: vi.fn(async () => ({ results: [], totalResults: 0 })),
}));
vi.mock("../../../main/ts/api/contentExplorer/renderLinkApi", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../../main/ts/api/contentExplorer/renderLinkApi")
  >()),
  fetchInlineRenderLink: vi.fn(async () => ({ title: "Home", url: "/home" })),
}));

afterEach(() => {
  vi.restoreAllMocks();
});

function host(overrides: Partial<React.ComponentProps<typeof EditorHost>> = {}) {
  return (
    <MemoryRouter initialEntries={["/editor?contentId=42&mode=edit"]}>
      <Routes>
        <Route path="/editor" element={<EditorHost {...overrides} />} />
      </Routes>
    </MemoryRouter>
  );
}

const loadFields = async () => ({
  contentId: "42",
  contentType: "percEvent",
  name: "Event",
  checkoutUser: "admin",
  fields: [
    { name: "sys_title", value: "Event" },
    { name: "secret_token", value: "abc123" },
    { name: "displaytitle", value: "" },
    { name: "target", value: "" },
  ],
});

const loadType = async () => ({
  fields: [
    { name: "sys_title", label: "Title", control: "sys_EditBox", sequence: 1 },
    {
      name: "secret_token",
      label: "Secret token",
      control: "sys_HiddenInput",
      sequence: 2,
    },
    {
      name: "displaytitle",
      label: "Display title",
      control: "sys_EditBox",
      required: true,
      errorLabel: "Display title is not valid",
      sequence: 0,
    },
    {
      name: "target",
      label: "Target",
      control: "sys_PageLink",
      dataType: "link",
      sequence: 3,
    },
  ],
});

describe("EditorHost schema fidelity", () => {
  it("renders sys_HiddenInput invisibly but saves its value", async () => {
    const saveFields = vi.fn(async () => loadFields());
    render(host({ loadFields, loadType, saveFields, checkout: vi.fn().mockResolvedValue(undefined) }));

    const hidden = await screen.findByTestId("editor-field-secret_token");
    expect(hidden.getAttribute("type")).toBe("hidden");
    expect(hidden.getAttribute("data-editor-kind")).toBe("hidden");
    expect(screen.queryByText("Secret token")).toBeNull();

    fireEvent.change(screen.getByTestId("editor-field-displaytitle"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0][1] as {
      fields: Array<{ name: string; value: string }>;
    };
    expect(saved.fields).toEqual(
      expect.arrayContaining([{ name: "secret_token", value: "abc123" }]),
    );
  });

  it("prefixes the catalog errorLabel to the field message", async () => {
    render(
      host({
        loadFields,
        loadType,
        saveFields: vi.fn(),
        checkout: vi.fn().mockResolvedValue(undefined),
      }),
    );
    await screen.findByTestId("editor-field-displaytitle");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      const text =
        screen.getByTestId("editor-field-error-displaytitle").textContent ?? "";
      // The catalog label prefixes the real message; neither is dropped.
      expect(text).toContain("Display title is not valid:");
      expect(text.length).toBeGreaterThan("Display title is not valid:".length);
    });
  });

  it("does not block save on a required blank hidden field", async () => {
    const saveFields = vi.fn(async () => loadFields());
    render(
      host({
        loadFields: async () => ({
          ...(await loadFields()),
          fields: [
            { name: "sys_title", value: "Event" },
            { name: "secret_token", value: "" },
            { name: "displaytitle", value: "Welcome" },
            { name: "target", value: "" },
          ],
        }),
        loadType: async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox", sequence: 1 },
            {
              name: "secret_token",
              label: "Secret token",
              control: "sys_HiddenInput",
              required: true,
              sequence: 2,
            },
            {
              name: "displaytitle",
              label: "Display title",
              control: "sys_EditBox",
              sequence: 0,
            },
            {
              name: "target",
              label: "Target",
              control: "sys_PageLink",
              dataType: "link",
              sequence: 3,
            },
          ],
        }),
        saveFields,
        checkout: vi.fn().mockResolvedValue(undefined),
      }),
    );
    await screen.findByTestId("editor-field-secret_token");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    // The invisible required gate never produces a hidden-only error.
    expect(screen.queryByTestId("editor-field-error-secret_token")).toBeNull();
  });

  it("drops an in-flight link preview after a discard", async () => {
    let resolvePreview: (value: { title: string; url: string } | null) => void =
      () => {};
    vi.mocked(fetchInlineRenderLink).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve;
        }),
    );
    render(
      host({
        loadFields,
        loadType: async () => ({
          fields: [
            { name: "sys_title", label: "Title", control: "sys_EditBox" },
            {
              name: "target",
              label: "Target",
              control: "sys_PageLink",
              dataType: "link",
            },
          ],
        }),
        saveFields: vi.fn(),
        checkout: vi.fn().mockResolvedValue(undefined),
      }),
    );
    const input = await screen.findByTestId("editor-field-target");
    fireEvent.change(input, { target: { value: "42" } });
    fireEvent.blur(input);
    // Discard while the resolve is still pending, then let it settle.
    fireEvent.click(screen.getByTestId("editor-revert"));
    resolvePreview({ title: "Home", url: "/home" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-link-preview-target")).toBeNull();
    });
  });

  it("orders rows by content-type sequence", async () => {
    render(
      host({
        loadFields,
        loadType,
        saveFields: vi.fn(),
        checkout: vi.fn().mockResolvedValue(undefined),
      }),
    );
    await screen.findByTestId("editor-field-displaytitle");
    const rows = screen
      .getAllByTestId(/^editor-field-row-/)
      .map((el) => el.getAttribute("data-testid"));
    expect(rows).toEqual([
      "editor-field-row-displaytitle",
      "editor-field-row-sys_title",
      "editor-field-row-target",
    ]);
  });

  it("browses, picks, resolves, and clears a managed link", async () => {
    render(
      host({
        loadFields,
        loadType,
        saveFields: vi.fn(),
        checkout: vi.fn().mockResolvedValue(undefined),
      }),
    );
    const input = await screen.findByTestId("editor-field-target");
    const preview = () => screen.queryByTestId("editor-link-preview-target");

    // Manual entry: a content id resolves through the render-link preview.
    fireEvent.change(input, { target: { value: "42" } });
    fireEvent.blur(input);
    await waitFor(() => {
      expect(preview()?.textContent).toContain("Home (/home)");
    });

    // Clear removes the value and the preview.
    fireEvent.click(screen.getByTestId("editor-link-clear-target"));
    expect((input as HTMLInputElement).value).toBe("");
    expect(preview()).toBeNull();

    // Browse opens the Content Picker; picking a row fills the field and
    // previews the picked name and path.
    fireEvent.click(screen.getByTestId("editor-link-browse-target"));
    await screen.findAllByTestId("tiptap-content-picker-root-target");
    fireEvent.click(screen.getByTestId("tiptap-content-picker-row-target"));
    fireEvent.click(screen.getByTestId("tiptap-content-picker-use-target"));
    await waitFor(() => {
      expect((input as HTMLInputElement).value).toBe("/Sites/Corporate/Home");
    });
    expect(preview()?.textContent).toContain("Home (/Sites/Corporate/Home)");
    expect(screen.queryByTestId("tiptap-content-picker-target")).toBeNull();
    // Closing the picker returns focus to the Browse button that opened it
    // (#8324) instead of dropping it on the document body.
    expect(screen.getByTestId("editor-link-browse-target")).toHaveFocus();

    // The same return applies to the ✕ close path.
    fireEvent.click(screen.getByTestId("editor-link-browse-target"));
    await screen.findAllByTestId("tiptap-content-picker-root-target");
    fireEvent.click(screen.getByTestId("tiptap-content-picker-close-target"));
    expect(screen.queryByTestId("tiptap-content-picker-target")).toBeNull();
    expect(screen.getByTestId("editor-link-browse-target")).toHaveFocus();
  });
});
