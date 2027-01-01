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
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type {
  PageLayoutStyleOverridesUpdateWire,
  PageLayoutStyleOverridesWire,
  PageWidgetWire,
} from "../../../main/ts/api/pages/pagesApi";
import {
  AssemblyHost,
  type PageOverrideContext,
} from "../../../main/ts/assembly/AssemblyHost";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [{ name: "displaytitle", value: "Welcome" }],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

/**
 * Drain pending React work/effects before editing a field-bar input (#9820):
 * the host snapshots the field baseline in a passive paint effect, which under
 * full-suite load can land after the first change and capture the edit as
 * baseline (session reads clean). Mirrors the pageOverrides flushAsync idiom.
 */
async function flushAsync(): Promise<void> {
  await act(async () => {
    for (let round = 0; round < 3; round += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
  });
}

const imageSchema: ContentTypeFieldSummary[] = [
  { name: "img", label: "Hero image", control: "sys_Image" },
  { name: "img_filename", label: "Filename", control: "sys_EditBox" },
];

const textSchema: ContentTypeFieldSummary[] = [
  { name: "text", label: "Text", control: "sys_TextArea" },
];

function assetFields(id: string, checkoutUser = "Admin"): ItemEditorFields {
  return {
    contentId: id,
    contentType: "percImageAsset",
    name: "hero",
    checkoutUser,
    revision: 1,
    fields: [{ name: "displaytitle", value: "Hero" }],
  };
}

function pageDocument(widgets?: PageWidgetWire[]): PageLayoutStyleOverridesWire {
  return {
    id: "42",
    name: "Home",
    siteName: "SiteA",
    folderPath: "/About/",
    templateName: "Generic",
    head: "",
    body: [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: widgets ?? [
          {
            id: "w2",
            name: "Hero",
            type: "hero",
            editable: true,
            scope: "local",
            asset: { fields: [{ name: "text", value: "Hero copy" }] },
          },
          {
            id: "w3",
            name: "Text",
            type: "text",
            editable: true,
            scope: "local",
            asset: { type: "percRichTextAsset", fields: [] },
          },
        ],
      },
    ],
  };
}

function png(name = "hero.png"): File {
  return new File(["png-bytes"], name, { type: "image/png" });
}

function baseProps(
  page: PageLayoutStyleOverridesWire,
  overrides: React.ComponentProps<typeof AssemblyHost> = {},
): React.ComponentProps<typeof AssemblyHost> {
  const loadedFields = vi
    .fn()
    .mockImplementation(async (itemId: string) => {
      if (itemId === "42") {
        return pageFields;
      }
      if (itemId === "77-101-5" || itemId === "98-101-5") {
        return assetFields(itemId);
      }
      throw new Error(`unexpected fields load ${itemId}`);
    });
  const loadType = vi
    .fn()
    .mockImplementation(async (typeName: string) => {
      if (typeName === "percPage") {
        return { fields: pageSchema };
      }
      if (typeName === "percImageAsset") {
        return { fields: imageSchema };
      }
      if (typeName === "percRichTextAsset") {
        return { fields: textSchema };
      }
      return { fields: [] };
    });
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
      },
    ]),
    checkout: vi.fn().mockResolvedValue({
      checkOutUser: "Admin",
      currentUser: "Admin",
    }),
    loadFields: loadedFields,
    loadType,
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi
      .fn()
      .mockResolvedValue({ page, theme: "perc-default" } as PageOverrideContext),
    savePageOverrides: vi.fn(
      async (
        _pageId: number | string,
        overrides: PageLayoutStyleOverridesUpdateWire,
      ) => ({ ...page, ...overrides }),
    ),
    loadLayoutWidgets: vi.fn().mockResolvedValue([]),
    ...overrides,
  };
}

function renderHost(
  props: React.ComponentProps<typeof AssemblyHost>,
): void {
  render(
    <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function openLayout(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
  await waitFor(() => {
    expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
  });
}

describe("AssemblyHost widget-asset binary upload (#9197)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("uploads a legacy local widget asset, refreshes the preview, and keeps unsaved content", async () => {
    const page = pageDocument();
    const usage = vi.fn().mockResolvedValue({
      assetId: "77-101-5",
      scope: "local",
      usageCount: 0,
      referencingPages: [],
      referencingTemplates: [],
    });
    const upload = vi.fn().mockResolvedValue({ present: true });
    const savePageOverrides = vi.fn();
    renderHost(
      baseProps(page, {
        loadWidgetAssetUsage: usage,
        uploadWidgetAssetBinary: upload,
        savePageOverrides,
      }),
    );

    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
    });
    await flushAsync();
    fireEvent.change(screen.getByTestId("assembly-overlay-field-displaytitle"), {
      target: { value: "Unsaved title" },
    });
    await openLayout();

    // The plain rich-text asset has no binary field, so no upload action.
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-region-widget-asset-binary-Main-1")).toBeNull();
    });
    // Legacy local asset (no type) resolves lazily on click.
    const toggle = screen.getByTestId("assembly-region-widget-asset-binary-Main-0");
    const firstFrame = screen.getByTestId("assembly-preview-frame");
    fireEvent.click(toggle);
    const input = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-input-img",
    )) as HTMLInputElement;
    expect(usage).toHaveBeenCalledWith(42, "w2");

    const file = png();
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(upload).toHaveBeenCalledWith("77-101-5", "img", file);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-notice")
          .textContent,
      ).toMatch(/updated/i);
    });

    // Immediate canvas preview refresh remounts the preview iframe.
    await waitFor(() => {
      expect(screen.getByTestId("assembly-preview-frame")).not.toBe(firstFrame);
    });
    expect(savePageOverrides).not.toHaveBeenCalled();

    // The unsaved Content edit survives the upload untouched.
    fireEvent.click(screen.getByTestId("assembly-mode-tab-content"));
    expect(
      (screen.getByTestId("assembly-overlay-field-displaytitle") as HTMLInputElement)
        .value,
    ).toBe("Unsaved title");
    expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
  });

  it("warns before shared asset upload, maps errors inline, and reuses detach", async () => {
    let detached = false;
    const sharedPage = (): PageLayoutStyleOverridesWire =>
      pageDocument([
        {
          id: "w2",
          name: "Hero",
          type: "hero",
          editable: true,
          scope: detached ? "local" : "shared",
          asset: detached
            ? { name: "hero-local-copy", type: "percImageAsset", fields: [] }
            : {
                id: "98-101-5",
                name: "shared-hero",
                folderPath: "Assets/SiteA",
                type: "percImageAsset",
                workflow: { checkedOutUser: "Admin" },
              },
        },
      ]);
    const upload = vi
      .fn()
      .mockRejectedValueOnce({ status: 413, statusText: "Payload Too Large", body: null })
      .mockResolvedValueOnce({ present: true });
    const detach = vi.fn().mockImplementation(async () => {
      detached = true;
      return { assetId: "100", scope: "local" };
    });
    const loadPageOverrides = vi
      .fn()
      .mockImplementation(async () => ({
        page: sharedPage(),
        theme: "perc-default",
      }));
    renderHost(
      baseProps(sharedPage(), {
        loadPageOverrides,
        uploadWidgetAssetBinary: upload,
        detachWidgetAsset: detach,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
    });
    await openLayout();

    const toggle = await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0",
    );
    fireEvent.click(toggle);
    const input = (await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-input-img",
    )) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [png("shared.png")] } });

    // Shared-asset warning shown before any mutation.
    const warning = await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-shared-warning",
    );
    expect(warning.textContent).toMatch(/used elsewhere/i);
    expect(upload).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-binary-Main-0-continue"),
    );
    await waitFor(() => {
      expect(upload).toHaveBeenCalledTimes(1);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-error")
          .textContent,
      ).toMatch(/too large/i);
    });

    // Retry through the still-open shared warning succeeds inline.
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-binary-Main-0-continue"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-Main-0-notice")
          .textContent,
      ).toMatch(/updated/i);
    });

    // A fresh pick warns again; detach reuses the existing scope-change flow.
    fireEvent.change(input, { target: { files: [png("detach.png")] } });
    await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-shared-warning",
    );
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-binary-Main-0-detach"),
    );
    await waitFor(() => {
      expect(detach).toHaveBeenCalledWith(42, "w2", "hero");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /detached/i,
      );
    });
    expect(upload).toHaveBeenCalledTimes(2);
  });

  it("blocks upload when the page is checked out to another user", async () => {
    const page = pageDocument();
    const upload = vi.fn();
    renderHost(
      baseProps(page, {
        checkout: vi.fn().mockResolvedValue({
          checkOutUser: "OtherAuthor",
          currentUser: "Admin",
        }),
        loadFields: vi.fn().mockResolvedValue({
          ...pageFields,
          checkoutUser: "OtherAuthor",
        }),
        uploadWidgetAssetBinary: upload,
      }),
    );
    await waitFor(() => {
      expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
    });
    await openLayout();
    const toggle = screen.getByTestId("assembly-region-widget-asset-binary-Main-0");
    fireEvent.click(toggle);
    const locked = await screen.findByTestId(
      "assembly-region-widget-asset-binary-Main-0-locked",
    );
    expect(locked.textContent).toMatch(/OtherAuthor/);
    expect(
      screen.queryByTestId("assembly-region-widget-asset-binary-Main-0-input-img"),
    ).toBeNull();
    expect(upload).not.toHaveBeenCalled();
  });
});
