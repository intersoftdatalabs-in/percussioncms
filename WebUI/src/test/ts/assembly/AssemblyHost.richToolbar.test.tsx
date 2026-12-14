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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost> = {},
): void {
  render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

const htmlFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "description", value: "<p>About the site</p>" },
  ],
};

const htmlSchema = {
  fields: [
    { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
    {
      name: "description",
      label: "Body",
      control: "sys_default_richtext_editor",
    },
  ],
};

function htmlPreviewDoc(): Document {
  const previewDoc = document.implementation.createHTMLDocument("preview");
  previewDoc.body.innerHTML = `
    <div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"description",42,"Body",0]'><p>About the site</p></div>
    <h1 data-perc-field="displaytitle">Welcome</h1>
  `;
  return previewDoc;
}

describe("AssemblyHost rich-text toolbar", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("shows the toolbar when an inline rich-text region is selected and saves formatting", async () => {
    const previewDoc = htmlPreviewDoc();
    const saveFields = vi.fn().mockResolvedValue(htmlFields);
    renderHost("?contentId=42&templateId=7", {
      fetchPreview: vi.fn().mockResolvedValue({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
      loadTemplates: vi.fn().mockResolvedValue([
        {
          name: "rffPgGeneric",
          label: "Generic Page",
          url: "../assembler/render?sys_template=7",
          sortRank: 0,
          menuType: "MENUITEM",
        } satisfies MenuAction,
      ]),
      checkout: vi.fn().mockResolvedValue(undefined),
      loadFields: vi.fn().mockResolvedValue(htmlFields),
      saveFields,
      loadType: vi.fn().mockResolvedValue(htmlSchema),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-description"]',
        ),
      ).toBeTruthy();
      // Settle the preview URL first: resolving fetchPreview afterwards
      // would clear a toolbar opened before the switch.
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
    expect(
      screen.queryByTestId("assembly-rich-toolbar"),
    ).toBeNull();

    const inline = previewDoc.querySelector(
      '[data-testid="assembly-inline-field-description"]',
    ) as HTMLElement;
    act(() => {
      inline.dispatchEvent(new window.Event("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-rich-toolbar")).toBeTruthy();
    });
    expect(
      screen.getByTestId("assembly-rich-toolbar").getAttribute("role"),
    ).toBe("toolbar");

    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(inline.innerHTML).toContain("<strong>");

    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalled();
    });
    const saved = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(
      saved.fields.find((f) => f.name === "description")?.value,
    ).toContain("<strong>");
  });

  it("hides the toolbar when a non-HTML region is selected", async () => {
    const previewDoc = htmlPreviewDoc();
    renderHost("?contentId=42&templateId=7", {
      fetchPreview: vi.fn().mockResolvedValue({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
      loadTemplates: vi.fn().mockResolvedValue([
        {
          name: "rffPgGeneric",
          label: "Generic Page",
          url: "../assembler/render?sys_template=7",
          sortRank: 0,
          menuType: "MENUITEM",
        } satisfies MenuAction,
      ]),
      checkout: vi.fn().mockResolvedValue(undefined),
      loadFields: vi.fn().mockResolvedValue(htmlFields),
      saveFields: vi.fn().mockResolvedValue(htmlFields),
      loadType: vi.fn().mockResolvedValue(htmlSchema),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-description"]',
        ),
      ).toBeTruthy();
      // Settle the preview URL first: resolving fetchPreview afterwards
      // would clear a toolbar opened before the switch.
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
    act(() => {
      (
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-description"]',
        ) as HTMLElement
      ).dispatchEvent(new window.Event("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-rich-toolbar")).toBeTruthy();
    });
    act(() => {
      (
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-displaytitle"]',
        ) as HTMLElement
      ).dispatchEvent(new window.Event("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-rich-toolbar")).toBeNull();
    });
  });

  it("closes the toolbar with Escape without losing the formatted markup", async () => {
    const previewDoc = htmlPreviewDoc();
    const saveFields = vi.fn().mockResolvedValue(htmlFields);
    renderHost("?contentId=42&templateId=7", {
      fetchPreview: vi.fn().mockResolvedValue({
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      }),
      loadTemplates: vi.fn().mockResolvedValue([
        {
          name: "rffPgGeneric",
          label: "Generic Page",
          url: "../assembler/render?sys_template=7",
          sortRank: 0,
          menuType: "MENUITEM",
        } satisfies MenuAction,
      ]),
      checkout: vi.fn().mockResolvedValue(undefined),
      loadFields: vi.fn().mockResolvedValue(htmlFields),
      saveFields,
      loadType: vi.fn().mockResolvedValue(htmlSchema),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-description"]',
        ),
      ).toBeTruthy();
      // Settle the preview URL first: resolving fetchPreview afterwards
      // would clear a toolbar opened before the switch.
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
    act(() => {
      (
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-description"]',
        ) as HTMLElement
      ).dispatchEvent(new window.Event("click", { bubbles: true }));
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-rich-toolbar")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    const inline = previewDoc.querySelector(
      '[data-testid="assembly-inline-field-description"]',
    ) as HTMLElement;
    expect(inline.innerHTML).toContain("<strong>");
    fireEvent.keyDown(screen.getByTestId("assembly-rich-bold"), {
      key: "Escape",
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-rich-toolbar")).toBeNull();
    });
    // Escape closed the toolbar; the formatting stays for the next save.
    expect(inline.innerHTML).toContain("<strong>");
  });
});
