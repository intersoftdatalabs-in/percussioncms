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
import {
  AssemblyHost,
  SLOT_ITEM_DRAG_MIME,
  slotItemLabel,
} from "../../../main/ts/assembly/AssemblyHost";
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

const depthFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "",
  fields: [
    { name: "sys_title", value: "Home" },
    { name: "displaytitle", value: "Welcome" },
  ],
};

/** Two-slot canvas: sidebar (slot 3) holds rel 88/89, main (slot 5) holds rel 99. */
function depthCanvas() {
  return {
    ownerId: 42,
    templateId: 7,
    slots: [
      {
        slotId: 3,
        name: "sidebar",
        label: "Sidebar",
        items: [
          {
            relationshipId: 88,
            ownerId: 42,
            dependentId: 7,
            slotId: 3,
            templateId: 4,
            sortRank: 0,
            dependentTitle: "Spring Announcement",
            templateLabel: "Callout snippet",
          },
          {
            relationshipId: 89,
            ownerId: 42,
            dependentId: 8,
            slotId: 3,
            templateId: 4,
            sortRank: 1,
          },
        ],
      },
      {
        slotId: 5,
        name: "main",
        label: "Main",
        items: [
          {
            relationshipId: 99,
            ownerId: 42,
            dependentId: 20,
            slotId: 5,
            templateId: 6,
            sortRank: 0,
            dependentTitle: "Hero Banner",
            templateLabel: "Hero snippet",
          },
        ],
      },
    ],
  };
}

function baseProps() {
  return {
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
    loadFields: vi.fn().mockResolvedValue(depthFields),
    loadType: vi.fn().mockResolvedValue({
      fields: [
        { name: "sys_title", label: "Title", control: "sys_EditBox" },
        { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
      ],
    }),
    loadTransitions: vi
      .fn()
      .mockResolvedValue({ stateName: "Draft", transitionTriggers: [] }),
  };
}

describe("AssemblyHost authoring depth (#8342)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("labels slot items with title and template, falling back to the numeric id", async () => {
    expect(
      slotItemLabel({
        dependentId: 7,
        dependentTitle: "Spring Announcement",
        templateLabel: "Callout snippet",
      }),
    ).toBe("Spring Announcement (Callout snippet)");
    expect(slotItemLabel({ dependentId: 8 })).toBe("Item 8");

    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-3"));
    expect(screen.getByTestId("assembly-slot-item-88").textContent).toContain(
      "Spring Announcement",
    );
    expect(screen.getByTestId("assembly-slot-item-88").textContent).toContain(
      "Callout snippet",
    );
    expect(screen.getByTestId("assembly-slot-item-89").textContent).toBe("Item 8");
  });

  it("moves a snippet across slots by dropping it on another slot chip", async () => {
    const changeSlotTemplate = vi.fn().mockResolvedValue({
      relationshipId: 101,
      ownerId: 42,
      dependentId: 7,
      slotId: 5,
      templateId: 4,
      sortRank: 0,
    });
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
      changeSlotTemplate,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-3")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("assembly-slot-3"));
    const source = screen.getByTestId("assembly-slot-item-88");
    const getData = (format: string) =>
      format === SLOT_ITEM_DRAG_MIME || format === "text/plain" ? "88" : "";
    const dataTransfer = { setData: vi.fn(), getData, effectAllowed: "move" };

    // Dropping on its own slot chip is a no-op.
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.drop(screen.getByTestId("assembly-slot-3"), {
      dataTransfer: { getData, dropEffect: "" },
    });
    expect(changeSlotTemplate).not.toHaveBeenCalled();

    // Dropping on the Main chip moves through changeSlotTemplateSlot.
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(screen.getByTestId("assembly-slot-5"), {
      dataTransfer: { getData, dropEffect: "" },
    });
    expect(
      screen.getByTestId("assembly-slot-5").getAttribute("data-drop-target"),
    ).toBe("true");
    fireEvent.drop(screen.getByTestId("assembly-slot-5"), {
      dataTransfer: { getData, dropEffect: "" },
    });
    await waitFor(() => {
      expect(changeSlotTemplate).toHaveBeenCalledWith(88, 5, 4);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-5").getAttribute("data-selected"),
      ).toBe("true");
    });
    expect(screen.getByTestId("assembly-slot-item-99").textContent).toContain(
      "Hero Banner",
    );
  });

  it("preview-only toggle hides and restores inline edit chrome", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML = `<h1 data-perc-field="displaytitle">Welcome</h1>`;
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(
        previewDoc.querySelector(
          '[data-testid="assembly-inline-field-displaytitle"]',
        ),
      ).toBeTruthy();
    });
    const inline = previewDoc.querySelector(
      '[data-testid="assembly-inline-field-displaytitle"]',
    ) as HTMLElement;
    expect(inline.contentEditable).toMatch(/true/i);

    const toggle = screen.getByTestId("assembly-preview-only-toggle");
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("true");
    expect(inline.contentEditable).toMatch(/false/i);
    expect(screen.getByTestId("assembly-field-preview-only")).toBeTruthy();
    expect(
      (screen.getByTestId("assembly-field-save") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.click(toggle);
    expect(toggle.getAttribute("aria-pressed")).toBe("false");
    expect(inline.contentEditable).toMatch(/true/i);
    expect(screen.queryByTestId("assembly-field-preview-only")).toBeNull();
  });

  it("keeps unsaved non-inline field edits mounted across a preview-only round-trip", async () => {
    // No mappable preview node: displaytitle edits live in the (uncontrolled)
    // field-bar input. Preview Only must hide, not unmount, that list (#8342 review).
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML = `<p>No mappable fields here</p>`;
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
    });
    const input = screen.getByTestId(
      "assembly-overlay-field-displaytitle",
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { value: "Unsaved edit" } });
    expect(input.value).toBe("Unsaved edit");

    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    expect(
      screen.getByTestId("assembly-field-list").hasAttribute("hidden"),
    ).toBe(true);
    expect(input.value).toBe("Unsaved edit");

    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    expect(
      screen.getByTestId("assembly-field-list").hasAttribute("hidden"),
    ).toBe(false);
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Unsaved edit");
  });

  it("does not reopen the rich-text toolbar from an inline HTML region in preview-only", async () => {
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML =
      `<div class="PsAaField" id='[3,42,7,0,0,0,0,1,0,0,0,"description",42,"Body",0]'><p>About the site</p></div>` +
      `<h1 data-perc-field="displaytitle">Welcome</h1>`;
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadFields: vi.fn().mockResolvedValue({
        ...depthFields,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          { name: "description", value: "<p>About the site</p>" },
        ],
      }),
      loadType: vi.fn().mockResolvedValue({
        fields: [
          { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
          {
            name: "description",
            label: "Body",
            control: "sys_default_richtext_editor",
          },
        ],
      }),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(
        previewDoc.querySelector('[data-testid="assembly-inline-field-description"]'),
      ).toBeTruthy();
    });
    const region = previewDoc.querySelector(
      '[data-testid="assembly-inline-field-description"]',
    ) as HTMLElement;
    const clickRegion = (): void => {
      region.dispatchEvent(
        new window.MouseEvent("click", { bubbles: true, cancelable: true }),
      );
    };

    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    clickRegion();
    expect(screen.queryByTestId("assembly-rich-toolbar")).toBeNull();

    // Positive control: with Edit Outlines back on, the same click shows it.
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    clickRegion();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-rich-toolbar")).toBeTruthy();
    });
  });

  it("selects the slot and snippet when their marker is clicked on the canvas", async () => {
    const objectId = ((): string => {
      const row: unknown[] = new Array(15).fill(null);
      row[0] = 2;
      row[1] = 20;
      row[9] = 5;
      row[10] = 99;
      return JSON.stringify(row);
    })();
    const previewDoc = document.implementation.createHTMLDocument("preview");
    previewDoc.body.innerHTML = `<div class="PsAaSnippet" id='${objectId}'><span>Hero body</span></div>`;
    renderHost("?contentId=42&templateId=7", {
      ...baseProps(),
      loadCanvas: vi.fn().mockResolvedValue(depthCanvas()),
      getPreviewDocument: () => previewDoc,
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-5")).toBeTruthy();
    });
    await waitFor(() => {
      expect(
        previewDoc.documentElement.getAttribute("data-aa-slot-listeners"),
      ).toBe("true");
    });
    // fireEvent cannot resolve a window for a node in a second document, so
    // dispatch the bubbling click natively — the host listener lives on previewDoc.
    (previewDoc.querySelector("span") as HTMLElement).dispatchEvent(
      new window.MouseEvent("click", { bubbles: true, cancelable: true }),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-slot-5").getAttribute("data-selected"),
      ).toBe("true");
    });
    expect(
      screen.getByTestId("assembly-slot-item-99").getAttribute("data-selected"),
    ).toBe("true");
  });
});
