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
import { AssemblyHost } from "../../../main/ts/assembly/AssemblyHost";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

function itemFields(contentType: string): ItemEditorFields {
  return {
    contentId: "42",
    contentType,
    name: "Item",
    checkoutUser: "Admin",
    revision: 1,
    fields: [{ name: "displaytitle", value: "Generic item" }],
  };
}

const itemSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

function baseProps(
  contentType: string,
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  return {
    fetchPreview: vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    }),
    loadTemplates: vi.fn().mockResolvedValue([
      {
        name: "rffSnSnippet",
        label: "Snippet",
        url: "../assembler/render?sys_template=7",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(itemFields(contentType)),
    loadType: vi.fn().mockResolvedValue({ fields: itemSchema }),
    loadCanvas: vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [{ slotId: 3, name: "body", label: "Body", items: [] }],
    }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(null),
    getPreviewDocument: () => null,
    ...overrides,
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitField(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
  });
}

describe("AssemblyHost non-page Rhythmyx item routing (spec 998 FR-011 / T021)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("keeps Content + Layout (slot editor) but never Style or page regions for a generic item", async () => {
    const loadPageOverrides = vi.fn().mockResolvedValue(null);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps("acmeJobPosting", { loadPageOverrides }),
    );
    await awaitField();

    const host = screen.getByTestId("assembly-host");
    expect(host.getAttribute("data-item-class")).toBe("generic");
    expect(host.getAttribute("data-item-host")).toBe("assembly");
    // Page-only Style mode is not offered for a non-page item.
    expect(screen.getByTestId("assembly-mode-tab-content")).toBeTruthy();
    expect(screen.getByTestId("assembly-mode-tab-layout")).toBeTruthy();
    expect(screen.queryByTestId("assembly-mode-tab-style")).toBeNull();
    // The page-region override REST read never fires for a non-page item.
    expect(loadPageOverrides).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-metadata-section")).toBeNull();

    // Layout still exposes the slot editor (snippet / AA authoring) without
    // page-level region overrides.
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-slot-bar")).toBeTruthy();
    });
    expect(screen.queryByTestId("assembly-page-regions")).toBeNull();
    expect(screen.queryByTestId("assembly-page-regions-unavailable")).toBeNull();
  });

  it("coerces a ?mode=style deep link to Content for a non-page item", async () => {
    renderHost("?contentId=42&templateId=7&mode=style", baseProps("percRichText"));
    await awaitField();
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-mode-tab-content")
          .getAttribute("aria-selected"),
      ).toBe("true");
    });
    expect(
      (screen.getByTestId("assembly-content-panel") as HTMLElement).hidden,
    ).toBe(false);
  });

  it("keeps the full Content/Layout/Style tabs and page overrides for a page item", async () => {
    const loadPageOverrides = vi.fn().mockResolvedValue(null);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps("percPage", { loadPageOverrides }),
    );
    await awaitField();
    expect(screen.getByTestId("assembly-mode-tab-style")).toBeTruthy();
    await waitFor(() => {
      expect(loadPageOverrides).toHaveBeenCalledWith(42);
    });
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
  });
});
