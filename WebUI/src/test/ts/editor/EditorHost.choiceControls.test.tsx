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
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorHost } from "../../../main/ts/editor/EditorHost";
import type { ChoiceOption } from "../../../main/ts/editor/choiceField";
import { renderA11yGate } from "../contentExplorer/a11y";

const CATALOGS: Record<string, ChoiceOption[]> = {
  color: [
    { value: "red", label: "Red" },
    { value: "blue", label: "Blue" },
  ],
  tags: [
    { value: "news", label: "News" },
    { value: "events", label: "Events" },
    { value: "sports", label: "Sports" },
  ],
};

const SCHEMA = [
  { name: "sys_title", label: "Title", control: "sys_EditBox" },
  { name: "color", label: "Color", control: "sys_DropDownSingle" },
  { name: "format", label: "Format", control: "sys_RadioButtons" },
  { name: "tags", label: "Tags", control: "sys_CheckBoxGroup" },
  { name: "audience", label: "Audience", control: "sys_DropDownMultiple" },
];

function storedFields() {
  return {
    contentId: "42",
    contentType: "percChoice",
    name: "Intro",
    checkoutUser: "admin",
    fields: [
      { name: "sys_title", value: "Intro" },
      { name: "color", value: "red" },
      { name: "tags", value: "news\nevents" },
    ],
  };
}

function renderChoiceHost({
  mode = "edit",
  loadChoiceCatalog,
  saved,
  stored,
  saveError,
}: {
  mode?: string;
  loadChoiceCatalog?: (type: string, field: string) => Promise<ChoiceOption[]>;
  saved?: unknown;
  stored?: unknown;
  saveError?: unknown;
}) {
  const checkout = vi.fn().mockResolvedValue(undefined);
  const loadFields = vi.fn().mockResolvedValue(stored ?? storedFields());
  const saveFields = saveError ? vi.fn().mockRejectedValue(saveError) : vi.fn().mockResolvedValue(saved ?? storedFields());
  const loadType = vi.fn().mockResolvedValue({ fields: SCHEMA });
  const catalog = vi.fn(
    async (_type: string, field: string) => CATALOGS[field] ?? [],
  );
  const rendered = render(
    <MemoryRouter initialEntries={[`/editor?contentId=42&mode=${mode}`]}>
      <Routes>
        <Route
          path="/editor"
          element={
            <EditorHost
              checkout={checkout}
              loadFields={loadFields}
              saveFields={saveFields}
              loadType={loadType}
              loadKeywords={async () => []}
              loadCommunities={async () => []}
              loadChoiceCatalog={loadChoiceCatalog ?? catalog}
            />
          }
        />
      </Routes>
    </MemoryRouter>,
  );
  return { checkout, loadFields, saveFields, loadType, catalog, container: rendered.container };
}

describe("EditorHost choice controls (#8170)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders single and multi choice widgets from the field catalogs", async () => {
    const { catalog } = renderChoiceHost({});
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    // Option labels render only after each catalog load resolves.
    await screen.findByText("Blue");
    await screen.findByText("Sports");
    const color = screen.getByTestId("editor-field-color");
    expect(color.getAttribute("data-editor-kind")).toBe("singlechoice");
    const tags = screen.getByTestId("editor-field-tags");
    expect(tags.getAttribute("data-editor-kind")).toBe("multichoice");
    // Schema-only choice rows inject with an empty value.
    const audience = screen.getByTestId("editor-field-audience");
    expect(audience.getAttribute("data-editor-kind")).toBe("multichoice");
    // One catalog fetch per choice field, not per render.
    await waitFor(() => {
      expect(catalog).toHaveBeenCalledWith("percChoice", "color");
    });
    await waitFor(() => {
      expect(catalog.mock.calls.length).toBe(4);
    });
    const calledFields = catalog.mock.calls.map((call) => call[1]).sort();
    expect(calledFields).toEqual(["audience", "color", "format", "tags"]);
    await renderA11yGate(screen.getByTestId("editor-form"));
  });

  it("saves chosen single and multi values through the fields PUT", async () => {
    const { saveFields } = renderChoiceHost({});
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    await screen.findByText("Blue");
    const color = screen.getByTestId("editor-field-color");
    fireEvent.change(color, { target: { value: "blue" } });
    const sports = await screen.findByDisplayValue("sports");
    fireEvent.click(sports);
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const payload = saveFields.mock.calls[0][1] as {
      fields: { name: string; value: string }[];
    };
    const byName = new Map(payload.fields.map((f) => [f.name, f.value]));
    expect(byName.get("color")).toBe("blue");
    // Multi selections join on the newline wire format.
    expect(byName.get("tags")).toBe("news\nevents\nsports");
  });

  it("blocks save when the stored choice left the catalog", async () => {
    const stored = storedFields();
    stored.fields = stored.fields.map((f) =>
      f.name === "color" ? { ...f, value: "mauve" } : f,
    );
    const { saveFields } = renderChoiceHost({
      stored,
      loadChoiceCatalog: async (_type, field) =>
        field === "color" ? [{ value: "red", label: "Red" }] : (CATALOGS[field] ?? []),
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    // The stored value is outside the catalog: the widget keeps it visible
    // as a draft option and save names the field instead of writing.
    await screen.findByText("mauve");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-color"),
      ).toHaveTextContent("Color is not one of the choice catalog.");
    });
    expect(saveFields).not.toHaveBeenCalled();
  });

  it("renders choice widgets read-only in view mode", async () => {
    renderChoiceHost({ mode: "view" });
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    await screen.findByText("Blue");
    const color = screen.getByTestId("editor-field-color");
    expect(color).toBeDisabled();
    expect(screen.queryByTestId("editor-save")).toBeNull();
  });

  it("maps a 400 naming a choice field onto that row", async () => {
    renderChoiceHost({
      saveError: {
        status: 400,
        statusText: "Bad Request",
        body: { message: "The value of the field 'color' is invalid" },
      },
    });
    await waitFor(() => {
      expect(screen.getByTestId("editor-form")).toBeTruthy();
    });
    await screen.findByText("Blue");
    fireEvent.click(screen.getByTestId("editor-save"));
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-error-color"),
      ).toHaveTextContent(/invalid/i);
    });
    expect(screen.getByTestId("editor-save-error")).toHaveTextContent(
      "That choice could not be saved.",
    );
  });
});
