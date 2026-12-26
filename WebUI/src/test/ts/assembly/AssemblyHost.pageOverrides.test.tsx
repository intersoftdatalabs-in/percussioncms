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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost, type PageOverrideContext } from "../../../main/ts/assembly/AssemblyHost";
import type {
  PageLayoutStyleOverridesUpdateWire,
  PageLayoutStyleOverridesWire,
} from "../../../main/ts/api/pages/pagesApi";
import { SHARED_ASSET_DRAG_MIME } from "../../../main/ts/contentBrowser/sharedAssetDrag";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";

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

function pageDocument(): PageLayoutStyleOverridesWire {
  return {
    id: "42",
    name: "Home",
    siteName: "SiteA",
    folderPath: "/About/",
    templateName: "Generic",
    head: '<meta name="generator" content="perc">',
    body: [
      {
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w1", name: "Nav", type: "nav", editable: false }],
      },
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "w2", name: "Hero", type: "hero", editable: true },
          { id: "w3", name: "Text", type: "text", editable: true },
          { id: "w4", name: "LockedPromo", type: "promo", editable: false },
        ],
      },
    ],
  };
}

function context(): PageOverrideContext {
  return { page: pageDocument(), theme: "perc-default" };
}

function saveEcho() {
  return vi
    .fn()
    .mockImplementation(
      async (
        _pageId: number | string,
        overrides: PageLayoutStyleOverridesUpdateWire,
      ) => ({ ...pageDocument(), ...overrides }),
    );
}

function baseProps(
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
        name: "rffPgGeneric",
        label: "Generic Page",
        url: "../assembler/render?sys_template=7",
        sortRank: 0,
        menuType: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn().mockResolvedValue(pageFields),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(context()),
    savePageOverrides: saveEcho(),
    loadLayoutWidgets: vi.fn().mockResolvedValue([
      // Catalog classification ("system") is NOT the definition id; the
      // wire type must be option.id (Codex P1).
      { id: "quote-def", name: "Quote", type: "system" },
    ]),
    ...overrides,
  };
}

function renderHost(
  search: string,
  props: React.ComponentProps<typeof AssemblyHost>,
): { unmount: () => void } {
  return render(
    <MemoryRouter initialEntries={[`/assembly${search}`]}>
      <Routes>
        <Route path="/assembly" element={<AssemblyHost {...props} />} />
      </Routes>
    </MemoryRouter>,
  );
}

async function awaitTitleField(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay-field-displaytitle")).toBeTruthy();
  });
}

async function openLayoutTab(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
  await waitFor(() => {
    expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
  });
}

describe("AssemblyHost Layout/Style page overrides (#8967 T014–T015)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("protects locked regions and saves unlocked widget reorders only", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    // Locked template region: badge + hint, widgets listed, no edit controls.
    const header = screen.getByTestId("assembly-region-Header");
    expect(header.getAttribute("data-locked")).toBe("true");
    expect(screen.getByTestId("assembly-region-Header-locked")).toBeTruthy();
    expect(header.textContent).toMatch(/Locked by the page template/);
    expect(
      screen.queryByTestId("assembly-region-widget-remove-Header-0"),
    ).toBeNull();
    expect(
      screen.queryByTestId("assembly-region-widget-move-up-Header-0"),
    ).toBeNull();
    expect(screen.queryByTestId("assembly-region-add-type-Header")).toBeNull();

    // Unlocked region with one widget-level lock (index 2: no buttons).
    expect(screen.getByTestId("assembly-region-Main-unlocked")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-region-widget-move-up-Main-1"),
    ).toBeTruthy();
    expect(
      screen.queryByTestId("assembly-region-widget-remove-Main-2"),
    ).toBeNull();

    // Reorder Text above Hero, then save: locked region round-trips untouched.
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-region-widget-Main-0")
          .textContent,
      ).toContain("Text");
    });
    const saveButton = screen.getByTestId(
      "assembly-layout-override-save",
    ) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);
    fireEvent.click(saveButton);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /Layout overrides saved/,
      );
    });
    expect(savePageOverrides).toHaveBeenCalledTimes(1);
    expect(savePageOverrides.mock.calls[0]?.[0]).toBe(42);
    const layoutUpdate = savePageOverrides.mock
      .calls[0]?.[1] as PageLayoutStyleOverridesUpdateWire;
    // Scoped layout save submits only the body regions; head is untouched.
    expect(layoutUpdate.head).toBeUndefined();
    const main = layoutUpdate.body?.find((region) => region.name === "Main");
    const headerSaved = layoutUpdate.body?.find((region) => region.name === "Header");
    expect(main?.widgets.map((w) => w.name)).toEqual([
      "Text",
      "Hero",
      "LockedPromo",
    ]);
    expect(headerSaved?.widgets.map((w) => w.name)).toEqual(["Nav"]);
    // Baseline adopted: save is clean again.
    expect(
      (screen.getByTestId("assembly-layout-override-save") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("adds and removes widgets in unlocked regions; discard restores baseline", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const picker = screen.getByTestId(
      "assembly-region-add-type-Main",
    ) as HTMLSelectElement;
    fireEvent.change(picker, { target: { value: "quote-def" } });
    fireEvent.click(screen.getByTestId("assembly-region-add-Main"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-3").textContent,
      ).toContain("Quote");
    });

    // Saved widget carries the catalog definition id as its wire type.
    fireEvent.click(screen.getByTestId("assembly-layout-override-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /Layout overrides saved/,
      );
    });
    const layoutUpdate = savePageOverrides.mock
      .calls[0]?.[1] as PageLayoutStyleOverridesUpdateWire;
    const added = layoutUpdate.body
      ?.find((region) => region.name === "Main")
      ?.widgets.find((widget) => widget.name === "Quote");
    expect(added).toMatchObject({ name: "Quote", type: "quote-def" });

    fireEvent.click(screen.getByTestId("assembly-region-widget-remove-Main-3"));
    expect(screen.queryByTestId("assembly-region-widget-Main-3")).toBeNull();

    // Move Hero down, then discard: baseline order returns and save disables.
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-down-Main-0"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Text");
    });
    fireEvent.click(screen.getByTestId("assembly-layout-override-discard"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Hero");
    });
    expect(
      (screen.getByTestId("assembly-layout-override-save") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("saves style CSS into the marked head block and previews the theme", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));

    const css = (await waitFor(() =>
      screen.getByTestId("assembly-style-css"),
    )) as HTMLTextAreaElement;
    // Shared preview panel renders with the template theme.
    expect(screen.getByTestId("assembly-style-preview-frame")).toBeTruthy();

    fireEvent.change(css, { target: { value: ".hero { color: red; }" } });
    const saveButton = screen.getByTestId(
      "assembly-style-save",
    ) as HTMLButtonElement;
    expect(saveButton.disabled).toBe(false);
    fireEvent.click(saveButton);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-style-notice").textContent).toMatch(
        /Style overrides saved/,
      );
    });
    const styleUpdate = savePageOverrides.mock
      .calls[0]?.[1] as PageLayoutStyleOverridesUpdateWire;
    // Scoped style save submits only head; body regions stay untouched.
    expect(styleUpdate.body).toBeUndefined();
    expect(styleUpdate.head).toContain("data-perc-page-css-override");
    expect(styleUpdate.head).toContain(".hero { color: red; }");
    // Pre-existing head content survives the write.
    expect(styleUpdate.head).toContain('name="generator"');
    expect(saveButton.disabled).toBe(true);
  });

  it("refuses sanitizer-blocked CSS before saving", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));
    const css = (await waitFor(() =>
      screen.getByTestId("assembly-style-css"),
    )) as HTMLTextAreaElement;
    fireEvent.change(css, {
      target: { value: "</style><script>alert(1)</script>" },
    });
    fireEvent.click(screen.getByTestId("assembly-style-save"));
    await waitFor(() => {
      const notice = screen.getByTestId("assembly-style-notice");
      expect(notice.getAttribute("role")).toBe("alert");
      expect(notice.textContent).toMatch(/cannot be saved/);
    });
    expect(savePageOverrides).not.toHaveBeenCalled();
  });

  it("shows unavailable states without breaking the slot bar when no page loads", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi.fn().mockResolvedValue(null),
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    expect(screen.getByTestId("assembly-slot-bar")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-page-regions-unavailable"),
    ).toBeTruthy();

    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));
    expect(screen.getByTestId("assembly-style-unavailable")).toBeTruthy();
    expect(screen.queryByTestId("assembly-style-css")).toBeNull();
    expect(screen.queryByTestId("assembly-style-save")).toBeNull();
  });

  it("refuses override saves while Content edits are unsaved (PUT checks in server-side)", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    const title = (await waitFor(() =>
      screen.getByTestId("assembly-overlay-field-displaytitle"),
    )) as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Edited title" } });
    // The guard reads measured dirty state (painted baseline vs visible
    // edits); wait until the session bar proves it is measurable and
    // dirty. On a cold isolated run the first-paint baseline snapshot
    // can race the first change and capture it as the baseline — a
    // second, distinct value is then dirty against that snapshot
    // deterministically.
    try {
      await waitFor(() => {
        expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
      });
    } catch {
      fireEvent.change(title, { target: { value: "Edited title!" } });
      await waitFor(() => {
        expect(screen.getByTestId("assembly-session-dirty")).toBeTruthy();
      });
    }

    await openLayoutTab();
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    fireEvent.click(screen.getByTestId("assembly-layout-override-save"));
    await waitFor(() => {
      const notice = screen.getByTestId("assembly-layout-override-notice");
      expect(notice.getAttribute("role")).toBe("alert");
      expect(notice.textContent).toMatch(/Content edits/);
    });
    expect(savePageOverrides).not.toHaveBeenCalled();
  });

  it("aborts the override save when the fresh page cannot be re-loaded", async () => {
    const savePageOverrides = saveEcho();
    const loadPageOverrides = vi
      .fn()
      .mockResolvedValueOnce(context())
      .mockResolvedValueOnce(null);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides, loadPageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    fireEvent.click(screen.getByTestId("assembly-layout-override-save"));
    await waitFor(() => {
      const notice = screen.getByTestId("assembly-layout-override-notice");
      expect(notice.getAttribute("role")).toBe("alert");
      expect(notice.textContent).toMatch(/Could not save layout overrides/);
    });
    // No stale-document PUT left the host.
    expect(savePageOverrides).not.toHaveBeenCalled();
  });

  it("merges working regions onto a freshly re-fetched payload before saving", async () => {
    const savePageOverrides = saveEcho();
    const freshPage = pageDocument();
    freshPage.head = '<meta name="generator" content="fresh">';
    freshPage.body = [
      {
        name: "Header",
        type: "TEMPLATE",
        editable: false,
        widgets: [{ id: "w9", name: "FreshNav", type: "nav", editable: false }],
      },
      ...(freshPage.body ?? []).filter((region) => region.name !== "Header"),
      { name: "Sidebar", type: "PAGE", editable: true, widgets: [] },
    ];
    const loadPageOverrides = vi
      .fn()
      .mockResolvedValueOnce(context())
      .mockResolvedValueOnce({ page: freshPage, theme: "perc-default" });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides, loadPageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();
    fireEvent.click(screen.getByTestId("assembly-region-widget-move-up-Main-1"));
    fireEvent.click(screen.getByTestId("assembly-layout-override-save"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /Layout overrides saved/,
      );
    });
    expect(loadPageOverrides).toHaveBeenCalledTimes(2);
    const layoutUpdate = savePageOverrides.mock
      .calls[0]?.[1] as PageLayoutStyleOverridesUpdateWire;
    // The scoped PUT never carries server-owned metadata or head...
    expect(layoutUpdate).not.toHaveProperty("seo");
    expect(layoutUpdate.head).toBeUndefined();
    // ...fresh-only regions are preserved, fresh locked regions win, and
    // the working reorder is applied to the unlocked region.
    expect(layoutUpdate.body?.map((region) => region.name)).toContain("Sidebar");
    expect(
      layoutUpdate.body
        ?.find((region) => region.name === "Header")
        ?.widgets.map((widget) => widget.name),
    ).toEqual(["FreshNav"]);
    expect(
      layoutUpdate.body
        ?.find((region) => region.name === "Main")
        ?.widgets.map((widget) => widget.name),
    ).toEqual(["Text", "Hero", "LockedPromo"]);
  });

  it("shows shared/local badges and runs promote, usage, and detach (#8969 T018-T019)", async () => {
    const assetPage = pageDocument();
    const main = assetPage.body?.find((region) => region.name === "Main");
    if (main) {
      main.widgets[0] = {
        id: "w2",
        name: "Hero",
        type: "hero",
        editable: true,
        scope: "local",
        asset: { fields: [{ name: "text", value: "hi" }] },
      };
      main.widgets[1] = {
        id: "w3",
        name: "Text",
        type: "text",
        editable: true,
        scope: "shared",
        asset: { id: "99", name: "shared-text", folderPath: "Assets/SiteA" },
      };
    }
    const promoteWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "99", scope: "shared" });
    const detachWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "100", scope: "local" });
    const loadWidgetAssetUsage = vi.fn().mockResolvedValue({
      assetId: "99",
      scope: "shared",
      usageCount: 2,
      referencingPages: ["Home"],
      referencingTemplates: [],
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi.fn().mockResolvedValue({ page: assetPage, theme: "perc-default" }),
        promoteWidgetAsset,
        detachWidgetAsset,
        loadWidgetAssetUsage,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    // Badges derive from the wire scope; the asset-less locked widget has none.
    expect(
      screen.getByTestId("assembly-region-widget-asset-scope-Main-0").textContent,
    ).toMatch(/Local asset/);
    expect(
      screen.getByTestId("assembly-region-widget-asset-scope-Main-0").getAttribute("data-scope"),
    ).toBe("local");
    expect(
      screen.getByTestId("assembly-region-widget-asset-scope-Main-1").textContent,
    ).toMatch(/Shared asset/);
    expect(screen.queryByTestId("assembly-region-widget-asset-scope-Main-2")).toBeNull();

    // Promote: form defaults to the widget name + Assets/<site>, confirm calls the seam.
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-promote-Main-0"));
    const nameInput = screen.getByTestId(
      "assembly-region-widget-asset-promote-name-Main-0",
    ) as HTMLInputElement;
    const folderInput = screen.getByTestId(
      "assembly-region-widget-asset-promote-folder-Main-0",
    ) as HTMLInputElement;
    expect(nameInput.value).toBe("Hero");
    expect(folderInput.value).toBe("Assets/SiteA");
    fireEvent.change(nameInput, { target: { value: "shared-hero" } });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-promote-confirm-Main-0"),
    );
    await waitFor(() => {
      expect(promoteWidgetAsset).toHaveBeenCalledWith(42, "w2", {
        widgetType: "hero",
        name: "shared-hero",
        folderPath: "Assets/SiteA",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /promoted/i,
      );
    });

    // Usage drawer: shared asset used elsewhere warns about impact.
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-usage-Main-1"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-usage-panel-Main-1").textContent,
      ).toMatch(/Home/);
    });
    expect(loadWidgetAssetUsage).toHaveBeenCalledWith(42, "w3");
    expect(
      screen.getByTestId("assembly-region-widget-asset-usage-panel-Main-1").textContent,
    ).toMatch(/used elsewhere/i);

    // Detach: shared widget copies to local through the seam.
    fireEvent.click(screen.getByTestId("assembly-region-widget-asset-detach-Main-1"));
    await waitFor(() => {
      expect(detachWidgetAsset).toHaveBeenCalledWith(42, "w3", "text");
    });
    await waitFor(() => {
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /detached/i,
      );
    });
  });

  it("places a dropped shared asset into an unlocked region (#8969 T020)", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadLayoutWidgets: vi.fn().mockResolvedValue([
          { id: "img-def", name: "Image", type: "image" },
        ]),
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const payload = JSON.stringify({
      assetId: "99-101-5",
      assetPath: "Assets/SiteA/hero.jpg",
      name: "hero.jpg",
      type: "percImageAsset",
    });
    fireEvent.drop(screen.getByTestId("assembly-region-Main"), {
      dataTransfer: {
        types: [SHARED_ASSET_DRAG_MIME],
        getData: () => payload,
        files: [],
      },
    });

    await waitFor(() => {
      expect(screen.getByTestId("assembly-region-widget-Main-3").textContent).toMatch(
        /hero\.jpg/,
      );
    });
    expect(
      screen.getByTestId("assembly-region-widget-asset-scope-Main-3").getAttribute("data-scope"),
    ).toBe("shared");
    expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
      /placed/i,
    );
  });

  function binaryPageDocument(shared: boolean): PageLayoutStyleOverridesWire {
    const doc = pageDocument();
    const main = doc.body?.find((region) => region.name === "Main");
    if (main) {
      main.widgets[0] = shared
        ? {
            id: "w2",
            name: "Hero",
            type: "hero",
            editable: true,
            scope: "shared",
            asset: {
              id: "1-101-99",
              name: "hero.jpg",
              folderPath: "Assets/SiteA",
              type: "percImageAsset",
            },
          }
        : {
            id: "w2",
            name: "Hero",
            type: "hero",
            editable: true,
            scope: "local",
            asset: {
              id: "1-101-55",
              name: "hero.jpg",
              type: "percImageAsset",
              fields: [{ name: "img_filename", value: "hero.jpg" }],
            },
          };
    }
    return doc;
  }

  function pngFile(name = "new-hero.png"): File {
    return new File(["png"], name, { type: "image/png" });
  }

  function pickBinary(region: string, index: number, file: File): void {
    const input = screen.getByTestId(
      `assembly-region-widget-asset-binary-${region}-${index}`,
    ) as HTMLInputElement;
    fireEvent.change(input, { target: { files: [file] } });
  }

  it("uploads a local image asset inline and refreshes the preview (#9197)", async () => {
    const doc = binaryPageDocument(false);
    const loadPageOverrides = vi
      .fn()
      .mockResolvedValue({ page: doc, theme: "perc-default" });
    const uploadAssetBinary = vi.fn().mockResolvedValue({
      contentId: "1-101-55",
      field: "img",
      filename: "new-hero.png",
      contentType: "image/png",
      present: true,
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({}),
        loadPageOverrides,
        uploadAssetBinary,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
    const frameBefore = screen.getByTestId("assembly-preview-frame");
    expect(loadPageOverrides).toHaveBeenCalledTimes(1);
    expect(
      screen
        .getByTestId("assembly-region-widget-asset-binary-Main-0")
        .getAttribute("accept"),
    ).toBe("image/*");

    const file = pngFile();
    pickBinary("Main", 0, file);

    await waitFor(() => {
      expect(uploadAssetBinary).toHaveBeenCalledWith("1-101-55", "img", file);
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-layout-override-notice").textContent,
      ).toMatch(/Asset file updated/);
    });
    // Fresh override read + preview iframe remount for the immediate refresh.
    expect(loadPageOverrides).toHaveBeenCalledTimes(2);
    await waitFor(() => {
      expect(screen.getByTestId("assembly-preview-frame")).not.toBe(frameBefore);
    });
  });

  it("uploads a file asset binary through the attachment field (#9197)", async () => {
    const doc = pageDocument();
    const main = doc.body?.find((region) => region.name === "Main");
    if (main) {
      main.widgets[0] = {
        id: "w2",
        name: "Guide",
        type: "file",
        editable: true,
        scope: "local",
        asset: {
          id: "1-101-77",
          name: "guide.pdf",
          type: "percFileAsset",
          fields: [
            { name: "item_file_attachment_filename", value: "guide.pdf" },
          ],
        },
      };
    }
    const uploadAssetBinary = vi.fn().mockResolvedValue({
      contentId: "1-101-77",
      field: "item_file_attachment",
      filename: "new-guide.pdf",
      contentType: "application/pdf",
      present: true,
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({}),
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue({ page: doc, theme: "perc-default" }),
        uploadAssetBinary,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const input = screen.getByTestId(
      "assembly-region-widget-asset-binary-Main-0",
    ) as HTMLInputElement;
    expect(input.getAttribute("data-kind")).toBe("file");
    expect(input.getAttribute("accept")).toBeNull();
    const file = new File(["pdf"], "new-guide.pdf", {
      type: "application/pdf",
    });
    fireEvent.change(input, { target: { files: [file] } });
    await waitFor(() => {
      expect(uploadAssetBinary).toHaveBeenCalledWith(
        "1-101-77",
        "item_file_attachment",
        file,
      );
    });
  });

  it("warns before mutating a shared asset and uploads only on confirm (#9197)", async () => {
    const doc = binaryPageDocument(true);
    const uploadAssetBinary = vi.fn().mockResolvedValue({
      contentId: "1-101-99",
      field: "img",
      filename: "new-hero.png",
      contentType: "image/png",
      present: true,
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({}),
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue({ page: doc, theme: "perc-default" }),
        uploadAssetBinary,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    pickBinary("Main", 0, pngFile());
    const warning = await screen.findByTestId(
      "assembly-region-widget-asset-binary-shared-warning-Main-0",
    );
    expect(warning.textContent).toMatch(/used elsewhere/i);
    expect(uploadAssetBinary).not.toHaveBeenCalled();

    fireEvent.click(
      screen.getByTestId(
        "assembly-region-widget-asset-binary-shared-cancel-Main-0",
      ),
    );
    expect(
      screen.queryByTestId(
        "assembly-region-widget-asset-binary-shared-warning-Main-0",
      ),
    ).toBeNull();
    expect(uploadAssetBinary).not.toHaveBeenCalled();

    pickBinary("Main", 0, pngFile("confirmed.png"));
    fireEvent.click(
      await screen.findByTestId(
        "assembly-region-widget-asset-binary-shared-confirm-Main-0",
      ),
    );
    await waitFor(() => {
      expect(uploadAssetBinary).toHaveBeenCalledWith(
        "1-101-99",
        "img",
        expect.any(File),
      );
    });
  });

  it("links the shared-asset warning to the existing detach flow (#9197)", async () => {
    const doc = binaryPageDocument(true);
    const uploadAssetBinary = vi.fn();
    const detachWidgetAsset = vi.fn().mockResolvedValue({
      assetId: "1-101-100",
      name: "hero-copy.jpg",
      scope: "local",
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({}),
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue({ page: doc, theme: "perc-default" }),
        uploadAssetBinary,
        detachWidgetAsset,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    pickBinary("Main", 0, pngFile());
    fireEvent.click(
      await screen.findByTestId(
        "assembly-region-widget-asset-binary-shared-detach-Main-0",
      ),
    );
    await waitFor(() => {
      expect(detachWidgetAsset).toHaveBeenCalledWith(42, "w2", "hero");
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-layout-override-notice").textContent,
      ).toMatch(/detached/i);
    });
    expect(uploadAssetBinary).not.toHaveBeenCalled();
  });

  it("surfaces invalid image and upload failures inline without mutating page state (#9197)", async () => {
    const doc = binaryPageDocument(false);
    const uploadAssetBinary = vi
      .fn()
      .mockRejectedValue({ status: 403, statusText: "Forbidden", body: null });
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        checkout: vi.fn().mockResolvedValue({}),
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue({ page: doc, theme: "perc-default" }),
        uploadAssetBinary,
        savePageOverrides,
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    pickBinary("Main", 0, new File(["notes"], "notes.txt", { type: "text/plain" }));
    const invalid = await screen.findByTestId(
      "assembly-region-widget-asset-binary-error-Main-0",
    );
    expect(invalid.textContent).toMatch(/Only an image file/);
    expect(uploadAssetBinary).not.toHaveBeenCalled();

    pickBinary("Main", 0, pngFile());
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-asset-binary-error-Main-0")
          .textContent,
      ).toMatch(/not allowed to upload an image/);
    });
    expect(uploadAssetBinary).toHaveBeenCalledTimes(1);
    expect(savePageOverrides).not.toHaveBeenCalled();
    // The widget row and local scope badge stay intact after the failure.
    expect(
      screen.getByTestId("assembly-region-widget-asset-scope-Main-0").getAttribute(
        "data-scope",
      ),
    ).toBe("local");
  });

  it("disables asset binary uploads while another user holds the checkout (#9197)", async () => {
    const doc = binaryPageDocument(false);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi
          .fn()
          .mockResolvedValue({ page: doc, theme: "perc-default" }),
        loadFields: vi.fn().mockResolvedValue({
          ...pageFields,
          checkoutUser: "OtherUser",
        }),
        checkout: vi
          .fn()
          .mockRejectedValue({ status: 409, statusText: "Conflict", body: null }),
      }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const input = screen.getByTestId(
      "assembly-region-widget-asset-binary-Main-0",
    ) as HTMLInputElement;
    expect(input.disabled).toBe(true);
    expect(
      screen.getByTestId(
        "assembly-region-widget-asset-binary-locked-Main-0",
      ).textContent,
    ).toMatch(/checked out by another user/);
  });
});
