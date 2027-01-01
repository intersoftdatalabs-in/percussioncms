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

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost, type PageOverrideContext } from "../../../main/ts/assembly/AssemblyHost";
import type {
  PageLayoutStyleOverridesUpdateWire,
  PageLayoutStyleOverridesWire,
} from "../../../main/ts/api/pages/pagesApi";
import { SHARED_ASSET_DRAG_MIME } from "../../../main/ts/contentBrowser/sharedAssetDrag";
import { PAGE_REGION_WIDGET_DRAG_MIME } from "../../../main/ts/assembly/pageLayoutOverrides";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import {
  createCanvasMessage,
  normalizeOrigin,
} from "../../../main/ts/visualCanvas";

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
      {
        name: "Sidebar",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w5", name: "Side", type: "side", editable: true }],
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
    // Server drop criteria (#9844): the page's widgets accept images and
    // rich text, so shared-asset placement is authorized by default.
    loadAssetWidgetDropCriteria: vi.fn().mockResolvedValue([
      { widgetId: "w2", supportedCtypes: ["percImageAsset", "percRichTextAsset"] },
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

function NavProbe(): React.ReactElement {
  const navigate = useNavigate();
  return (
    <button
      type="button"
      data-testid="nav-probe"
      onClick={() => navigate("/assembly?contentId=43&templateId=7")}
    >
      Navigate to another item
    </button>
  );
}

async function flushAsync(): Promise<void> {
  await act(async () => {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  });
}

function widgetDragDataTransfer(): {
  readonly types: string[];
  effectAllowed: string;
  dropEffect: string;
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
} {
  const store = new Map<string, string>();
  return {
    get types() {
      return Array.from(store.keys());
    },
    effectAllowed: "",
    dropEffect: "",
    setData: (type: string, value: string) => {
      store.set(type, value);
    },
    getData: (type: string) => store.get(type) ?? "",
  };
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

  it("edits widget properties and region cssClass through history and saves them in the PUT body (#9488)", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    // Locked regions/widgets expose no inspector; unlocked Hero does.
    expect(
      screen.queryByTestId("assembly-region-widget-properties-Header-0"),
    ).toBeNull();
    expect(
      screen.queryByTestId("assembly-region-widget-properties-Main-2"),
    ).toBeNull();
    expect(screen.queryByTestId("assembly-region-cssclass-Header")).toBeNull();
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-properties-Main-0"),
    );
    const inspector = "assembly-region-widget-inspector-Main-0";
    fireEvent.change(screen.getByTestId(`${inspector}-name`), {
      target: { value: "HeroMain" },
    });
    fireEvent.change(screen.getByTestId(`${inspector}-description`), {
      target: { value: "Lead banner" },
    });
    fireEvent.click(screen.getByTestId(`${inspector}-prop-add`));
    fireEvent.change(screen.getByTestId(`${inspector}-prop-name-0`), {
      target: { value: "variant" },
    });
    fireEvent.change(screen.getByTestId(`${inspector}-prop-value-0`), {
      target: { value: '"wide"' },
    });
    fireEvent.click(screen.getByTestId(`${inspector}-cssprop-add`));
    fireEvent.change(screen.getByTestId(`${inspector}-cssprop-name-0`), {
      target: { value: "class" },
    });
    fireEvent.change(screen.getByTestId(`${inspector}-cssprop-value-0`), {
      target: { value: '"hero"' },
    });
    fireEvent.change(screen.getByTestId("assembly-region-cssclass-Main"), {
      target: { value: "landing" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId(`${inspector}-name`) as HTMLInputElement).value,
      ).toBe("HeroMain");
    });

    // Typing-burst coalescing: one Undo returns to the pre-inspector
    // baseline (name/description cleared back, save clean again)... but
    // the discrete property add/remove steps sit between bursts, so
    // undo until the name field is back at the baseline first.
    const undoButton = screen.getByTestId(
      "assembly-layout-override-undo",
    ) as HTMLButtonElement;
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (
        (screen.getByTestId(`${inspector}-name`) as HTMLInputElement).value ===
        "Hero"
      ) {
        break;
      }
      fireEvent.click(undoButton);
    }
    await waitFor(() => {
      expect(
        (screen.getByTestId(`${inspector}-name`) as HTMLInputElement).value,
      ).toBe("Hero");
    });
    const redoButton = screen.getByTestId(
      "assembly-layout-override-redo",
    ) as HTMLButtonElement;
    fireEvent.click(redoButton);
    // Redo walks forward again; the name returns at an intermediate
    // step, so redo until the last edit (region cssClass) is back.
    for (let attempt = 0; attempt < 12; attempt += 1) {
      if (
        (
          screen.getByTestId("assembly-region-cssclass-Main") as HTMLInputElement
        ).value === "landing"
      ) {
        break;
      }
      fireEvent.click(redoButton);
    }
    await waitFor(() => {
      expect(
        (screen.getByTestId("assembly-region-cssclass-Main") as HTMLInputElement)
          .value,
      ).toBe("landing");
      expect(
        (screen.getByTestId(`${inspector}-name`) as HTMLInputElement).value,
      ).toBe("HeroMain");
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
    const layoutUpdate = savePageOverrides.mock
      .calls[0]?.[1] as PageLayoutStyleOverridesUpdateWire;
    const main = layoutUpdate.body?.find((region) => region.name === "Main");
    const headerSaved = layoutUpdate.body?.find((region) => region.name === "Header");
    expect(main?.cssClass).toBe("landing");
    const hero = main?.widgets.find((widget) => widget.id === "w2");
    expect(hero).toMatchObject({
      name: "HeroMain",
      description: "Lead banner",
      properties: [{ name: "variant", valueJson: '"wide"' }],
      cssProperties: [{ name: "class", valueJson: '"hero"' }],
    });
    // Locked template region round-trips untouched.
    expect(headerSaved?.widgets.map((w) => w.name)).toEqual(["Nav"]);
    expect(headerSaved?.cssClass).toBeUndefined();
  });

  it("drag-reorders widgets in unlocked regions into layout history; undo/redo restores order (#9323)", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const source = screen.getByTestId("assembly-region-widget-Main-0");
    const target = screen.getByTestId("assembly-region-widget-Main-1");
    const locked = screen.getByTestId("assembly-region-widget-Header-0");
    expect(source.getAttribute("draggable")).toBe("true");
    expect(locked.getAttribute("draggable")).not.toBe("true");

    const dt = widgetDragDataTransfer();
    fireEvent.dragStart(source, { dataTransfer: dt });
    expect(dt.getData(PAGE_REGION_WIDGET_DRAG_MIME)).toContain('"Main"');
    fireEvent.dragOver(target, { dataTransfer: dt });
    expect(target.getAttribute("data-drop-target")).toBe("true");
    fireEvent.drop(target, { dataTransfer: dt });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Text");
    });
    expect(
      screen.getByTestId("assembly-region-widget-Main-1").textContent,
    ).toContain("Hero");

    const undo = screen.getByTestId(
      "assembly-layout-override-undo",
    ) as HTMLButtonElement;
    const redo = screen.getByTestId(
      "assembly-layout-override-redo",
    ) as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);
    fireEvent.click(undo);
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Hero");
    });
    expect(
      screen.getByTestId("assembly-region-widget-Main-1").textContent,
    ).toContain("Text");
    expect(redo.disabled).toBe(false);
    fireEvent.click(redo);
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toContain("Text");
    });
    expect(savePageOverrides).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("assembly-layout-override-save") as HTMLButtonElement)
        .disabled,
    ).toBe(false);

    // Locked widget rows reject drag reorder and stay untouched.
    const lockedDt = widgetDragDataTransfer();
    fireEvent.dragStart(locked, { dataTransfer: lockedDt });
    fireEvent.dragOver(locked, { dataTransfer: lockedDt });
    fireEvent.drop(locked, { dataTransfer: lockedDt });
    expect(
      screen.getByTestId("assembly-region-widget-Header-0").textContent,
    ).toContain("Nav");
    expect(lockedDt.getData(PAGE_REGION_WIDGET_DRAG_MIME)).toBe("");
  });

  it("duplicates and cross-region moves widgets into layout history with announcements (#9370)", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    // Duplicate Hero (Main-0): copy lands at Main-1 with a uniquified
    // name, announced via the role=status notice, no server write yet.
    fireEvent.click(screen.getByTestId("assembly-region-widget-duplicate-Main-0"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-1").textContent,
      ).toContain("Hero 2");
    });
    expect(
      screen.getByTestId("assembly-layout-override-notice").textContent,
    ).toMatch(/Widget Hero duplicated\./);
    expect(savePageOverrides).not.toHaveBeenCalled();

    // Keyboard move-to-region: Text (now Main-2) moves to Sidebar; the
    // locked Header region is not offered as a destination.
    const moveSelect = screen.getByTestId(
      "assembly-region-widget-move-region-Main-2",
    ) as HTMLSelectElement;
    expect(
      Array.from(moveSelect.querySelectorAll("option")).map((o) => o.value),
    ).not.toContain("Header");
    fireEvent.change(moveSelect, { target: { value: "Sidebar" } });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-move-to-region-Main-2"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Sidebar-1").textContent,
      ).toContain("Text");
    });
    expect(
      screen.getByTestId("assembly-layout-override-notice").textContent,
    ).toMatch(/Widget Text moved to region Sidebar\./);
    expect(screen.queryByTestId("assembly-region-widget-Main-2")).toBeTruthy();

    // Both operations joined the bounded layout history: two undos
    // restore the baseline (Main [Hero, Text, LockedPromo], Sidebar [Side]).
    const undo = screen.getByTestId(
      "assembly-layout-override-undo",
    ) as HTMLButtonElement;
    fireEvent.click(undo);
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-2").textContent,
      ).toContain("Text");
    });
    fireEvent.click(undo);
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-1").textContent,
      ).toContain("Text");
    });
    expect(
      screen.getByTestId("assembly-region-widget-Sidebar-0").textContent,
    ).toContain("Side");
    expect(screen.queryByTestId("assembly-region-widget-Sidebar-1")).toBeNull();
    expect(savePageOverrides).not.toHaveBeenCalled();
  });

  it("copies widgets across unlocked regions, blocks locked paste, and pastes into layout history (#9573)", async () => {
    const savePageOverrides = saveEcho();
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ savePageOverrides }),
    );
    await awaitTitleField();
    await openLayoutTab();

    const notice = () =>
      screen.getByTestId("assembly-layout-override-notice");

    // Empty clipboard: per-region paste buttons render disabled.
    expect(
      (
        screen.getByTestId(
          "assembly-region-widget-paste-Sidebar",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);

    // Keyboard copy: focus Hero's row controls, Ctrl+C snapshots it and
    // announces via role=status; nothing is mutated or saved.
    const copyHero = screen.getByTestId(
      "assembly-region-widget-copy-Main-0",
    );
    fireEvent.focusIn(copyHero);
    fireEvent.keyDown(copyHero, { key: "c", ctrlKey: true });
    await waitFor(() => {
      expect(notice().textContent).toMatch(/Widget Hero copied\./);
    });
    expect(notice().getAttribute("role")).toBe("status");
    expect(savePageOverrides).not.toHaveBeenCalled();
    expect(screen.queryByTestId("assembly-region-widget-Main-3")).toBeNull();

    // Button paste into another unlocked region: fresh identity copy
    // lands at Sidebar-1, announced via role=status.
    expect(
      (
        screen.getByTestId(
          "assembly-region-widget-paste-Sidebar",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("assembly-region-widget-paste-Sidebar"));
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Sidebar-1").textContent,
      ).toContain("Hero 2");
    });
    expect(notice().textContent).toMatch(
      /Widget Hero pasted into region Sidebar\./,
    );
    expect(notice().getAttribute("role")).toBe("status");

    // Locked-region paste is blocked with the locked-hint alert and
    // changes nothing (Header keeps its single template widget).
    fireEvent.click(screen.getByTestId("assembly-region-widget-paste-Header"));
    await waitFor(() => {
      expect(notice().textContent).toMatch(/Locked by the page template/);
    });
    expect(notice().getAttribute("role")).toBe("alert");
    expect(screen.getByTestId("assembly-region-widget-Header-0").textContent).toContain(
      "Nav",
    );
    expect(screen.queryByTestId("assembly-region-widget-Header-1")).toBeNull();
    expect(
      screen.getByTestId("assembly-region-widget-Sidebar-1").textContent,
    ).toContain("Hero 2");

    // Keyboard paste into the focused widget's region (Main, where the
    // copy button still holds focus) appends the next unique copy.
    fireEvent.keyDown(copyHero, { key: "v", ctrlKey: true });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-3").textContent,
      ).toContain("Hero 3");
    });
    expect(notice().textContent).toMatch(
      /Widget Hero pasted into region Main\./,
    );

    // Both pastes joined the bounded layout history: undos remove them
    // in reverse order, redo reapplies the cross-region paste.
    const undo = screen.getByTestId(
      "assembly-layout-override-undo",
    ) as HTMLButtonElement;
    const redo = screen.getByTestId(
      "assembly-layout-override-redo",
    ) as HTMLButtonElement;
    fireEvent.click(undo);
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-region-widget-Main-3")).toBeNull();
    });
    fireEvent.click(undo);
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-region-widget-Sidebar-1")).toBeNull();
    });
    fireEvent.click(redo);
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Sidebar-1").textContent,
      ).toContain("Hero 2");
    });
    expect(savePageOverrides).not.toHaveBeenCalled();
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

  it("syncs Style-mode region/widget selection and hover between the preview iframe and host target rows (#9406)", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitTitleField();
    fireEvent.click(screen.getByTestId("assembly-mode-tab-style"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-style-css")).toBeTruthy();
    });

    // Page regions carry their widgets into the style preview sketch so
    // preview clicks/hovers can target widgets and the host lists them.
    const frame = screen.getByTestId(
      "assembly-style-preview-iframe",
    ) as HTMLIFrameElement;
    const srcdoc = frame.getAttribute("srcdoc") ?? "";
    expect(srcdoc).toContain('data-region-id="Main"');
    expect(srcdoc).toContain('data-widget-id="w2"');
    expect(srcdoc).toContain('data-widget-id="w3"');
    expect(screen.getByTestId("assembly-style-target-region-Main")).toBeTruthy();
    expect(
      screen.getByTestId("assembly-style-target-widget-Main-w2"),
    ).toBeTruthy();
    expect(
      screen.getByTestId("assembly-style-target-widget-Header-w1"),
    ).toBeTruthy();

    const dispatchCanvas = (message: unknown, origin = window.location.origin) => {
      window.dispatchEvent(
        new MessageEvent("message", {
          data: message,
          origin,
          source: frame.contentWindow as MessageEventSource,
        }),
      );
    };

    // Preview click/hover messages update the host Style-mode state.
    dispatchCanvas(
      createCanvasMessage("canvas/select", {
        target: { kind: "region", regionId: "Main" },
      }),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-style-target-region-Main")
          .getAttribute("data-selected"),
      ).toBe("true");
    });
    dispatchCanvas(
      createCanvasMessage("canvas/select", {
        target: { kind: "widget", regionId: "Main", widgetId: "w2" },
      }),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-style-target-widget-Main-w2")
          .getAttribute("data-selected"),
      ).toBe("true");
    });
    dispatchCanvas(
      createCanvasMessage("canvas/hover", {
        target: { kind: "widget", regionId: "Main", widgetId: "w3" },
      }),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-style-target-widget-Main-w3")
          .getAttribute("data-hovered"),
      ).toBe("true");
    });
    dispatchCanvas(createCanvasMessage("canvas/hover", { target: null }));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-style-target-widget-Main-w3")
          .getAttribute("data-hovered"),
      ).toBeNull();
    });

    // Host selection/hover posts origin-safe host/select + host/hover to the iframe.
    const postMessage = vi.spyOn(frame.contentWindow!, "postMessage");
    fireEvent.load(frame);
    await waitFor(() => {
      expect(postMessage).toHaveBeenCalled();
    });
    postMessage.mockClear();
    fireEvent.click(
      screen.getByTestId("assembly-style-target-region-select-Header"),
    );
    await waitFor(() => {
      const calls = postMessage.mock.calls as Array<
        [Record<string, unknown>, string]
      >;
      expect(
        calls.some(
          ([message]) =>
            message.type === "host/select" &&
            (message.payload as { target?: { kind?: string; regionId?: string } })
              .target?.kind === "region" &&
            (message.payload as { target?: { regionId?: string } }).target
              ?.regionId === "Header",
        ),
      ).toBe(true);
    });
    const origin = normalizeOrigin(window.location.origin);
    expect(origin).toBeTruthy();
    for (const [, targetOrigin] of postMessage.mock.calls as Array<
      [Record<string, unknown>, string]
    >) {
      expect(targetOrigin).toBe(origin);
    }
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
    await waitFor(() =>
      screen.getByTestId("assembly-overlay-field-displaytitle"),
    );
    // Let the first paint snapshot the baseline before the edit (#9820).
    await flushAsync();
    const title = screen.getByTestId(
      "assembly-overlay-field-displaytitle",
    ) as HTMLInputElement;
    fireEvent.change(title, { target: { value: "Edited title" } });
    // The guard reads measured dirty state (painted baseline vs visible
    // edits); wait until the session bar proves it is measurable and
    // dirty. Keep the distinct-value retry as belt-and-braces in case a
    // cold isolated run still snapshots the first change as baseline.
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

  it("drops an asset-scope reload that resolves after navigating to another item (#9423)", async () => {
    const page42 = pageDocument();
    const main42 = page42.body?.find((region) => region.name === "Main");
    if (main42) {
      main42.widgets = [
        {
          id: "w2",
          name: "Hero",
          type: "hero",
          editable: true,
          scope: "shared",
          asset: { id: "99", name: "shared-hero", folderPath: "Assets/SiteA" },
        },
      ];
    }
    const about43 = pageDocument();
    about43.id = "43";
    about43.name = "About";
    about43.body = [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w43", name: "AboutOnly", type: "hero", editable: true }],
      },
    ];
    const staleReload = pageDocument();
    staleReload.id = "42";
    staleReload.body = [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "stale", name: "Stale42Reload", type: "hero", editable: true },
        ],
      },
    ];

    let resolveDetach: ((value: { assetId: string; scope: string }) => void) | null =
      null;
    const detachWidgetAsset = vi.fn(
      () =>
        new Promise<{ assetId: string; scope: string }>((resolve) => {
          resolveDetach = resolve;
        }),
    );
    let resolve43Read: ((ctx: PageOverrideContext) => void) | null = null;
    const overrideCalls: string[] = [];
    let calls42 = 0;
    const loadPageOverrides = vi.fn((pageId: number) => {
      overrideCalls.push(String(pageId));
      if (pageId === 43) {
        return new Promise<PageOverrideContext>((resolve) => {
          resolve43Read = resolve;
        });
      }
      calls42 += 1;
      return Promise.resolve({
        page: calls42 === 1 ? page42 : staleReload,
        theme: "perc-default",
      });
    });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));

    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({
                    loadPageOverrides,
                    detachWidgetAsset,
                    loadFields,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await openLayoutTab();

    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-detach-Main-0"),
    );
    await waitFor(() => {
      expect(detachWidgetAsset).toHaveBeenCalledWith(42, "w2", "hero");
    });

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await waitFor(() => {
      expect(overrideCalls).toContain("43");
    });

    await act(async () => {
      resolveDetach?.({ assetId: "100", scope: "local" });
    });
    await flushAsync();

    // The stale detach never starts a reload for item 42 and never paints
    // its success notice on item 43.
    expect(overrideCalls.filter((id) => id === "42")).toHaveLength(1);
    expect(screen.queryByTestId("assembly-layout-override-notice")).toBeNull();

    // Item 43's pending mount read still owns its generation and installs
    // its own regions — no 42 contamination survives.
    await act(async () => {
      resolve43Read?.({ page: about43, theme: "perc-default" });
    });
    await flushAsync();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toMatch(/AboutOnly/);
    });
    expect(screen.queryByTestId("assembly-region-widget-Main-1")).toBeNull();
    expect(screen.queryByText(/Stale42Reload/)).toBeNull();
    expect(screen.queryByTestId("assembly-layout-override-notice")).toBeNull();
  });

  it("drops an in-flight asset reload that resolves after navigating to another item (#9423)", async () => {
    const page42 = pageDocument();
    const main42 = page42.body?.find((region) => region.name === "Main");
    if (main42) {
      main42.widgets = [
        {
          id: "w2",
          name: "Hero",
          type: "hero",
          editable: true,
          scope: "shared",
          asset: { id: "99", name: "shared-hero", folderPath: "Assets/SiteA" },
        },
      ];
    }
    const about43 = pageDocument();
    about43.id = "43";
    about43.name = "About";
    about43.body = [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [{ id: "w43", name: "AboutOnly", type: "hero", editable: true }],
      },
    ];
    const staleReload = pageDocument();
    staleReload.id = "42";
    staleReload.body = [
      {
        name: "Main",
        type: "PAGE",
        editable: true,
        widgets: [
          { id: "stale", name: "Stale42Reload", type: "hero", editable: true },
        ],
      },
    ];

    const detachWidgetAsset = vi
      .fn()
      .mockResolvedValue({ assetId: "100", scope: "local" });
    let resolveReload42: ((ctx: PageOverrideContext) => void) | null = null;
    const overrideCalls: string[] = [];
    const loadPageOverrides = vi.fn((pageId: number) => {
      overrideCalls.push(String(pageId));
      if (pageId === 43) {
        return Promise.resolve({ page: about43, theme: "perc-default" });
      }
      if (overrideCalls.filter((id) => id === "42").length === 1) {
        return Promise.resolve({ page: page42, theme: "perc-default" });
      }
      return new Promise<PageOverrideContext>((resolve) => {
        resolveReload42 = resolve;
      });
    });
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
      name: id === "43" ? "About" : "Home",
    }));

    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <AssemblyHost
                  {...baseProps({
                    loadPageOverrides,
                    detachWidgetAsset,
                    loadFields,
                  })}
                />
                <NavProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitTitleField();
    await openLayoutTab();

    fireEvent.click(
      screen.getByTestId("assembly-region-widget-asset-detach-Main-0"),
    );
    await waitFor(() => {
      expect(overrideCalls.filter((id) => id === "42")).toHaveLength(2);
    });

    fireEvent.click(screen.getByTestId("nav-probe"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-content-id").textContent).toContain(
        "43",
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-region-widget-Main-0").textContent,
      ).toMatch(/AboutOnly/);
    });

    await act(async () => {
      resolveReload42?.({ page: staleReload, theme: "perc-default" });
    });
    await flushAsync();

    // The in-flight 42 reload drops: item 43 keeps its own regions and no
    // stale notice is painted on it.
    expect(
      screen.getByTestId("assembly-region-widget-Main-0").textContent,
    ).toMatch(/AboutOnly/);
    expect(screen.queryByText(/Stale42Reload/)).toBeNull();
    expect(screen.queryByTestId("assembly-layout-override-notice")).toBeNull();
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

  it("refuses a dropped shared asset the server drop criteria reject (#9844)", async () => {
    const loadAssetWidgetDropCriteria = vi.fn().mockResolvedValue([
      { widgetId: "w3", supportedCtypes: ["percRichTextAsset"] },
    ]);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadAssetWidgetDropCriteria,
        loadLayoutWidgets: vi.fn().mockResolvedValue([
          { id: "img-def", name: "Image", type: "image" },
        ]),
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    await waitFor(() => {
      expect(loadAssetWidgetDropCriteria).toHaveBeenCalledWith(42, true);
    });
    await flushAsync();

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
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /not compatible with any widget/i,
      );
    });
    // Nothing was placed: Main still holds its three fixture widgets.
    expect(screen.queryByTestId("assembly-region-widget-Main-3")).toBeNull();
  });

  it("fails closed when the drop-criteria lookup fails (#9844)", async () => {
    const loadAssetWidgetDropCriteria = vi
      .fn()
      .mockRejectedValue(new Error("HTTP 500"));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadAssetWidgetDropCriteria,
        loadLayoutWidgets: vi.fn().mockResolvedValue([
          { id: "img-def", name: "Image", type: "image" },
        ]),
      }),
    );
    await awaitTitleField();
    await openLayoutTab();
    await waitFor(() => {
      expect(loadAssetWidgetDropCriteria).toHaveBeenCalledWith(42, true);
    });
    await flushAsync();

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
      expect(screen.getByTestId("assembly-layout-override-notice").textContent).toMatch(
        /Could not verify that shared asset/i,
      );
    });
    expect(screen.queryByTestId("assembly-region-widget-Main-3")).toBeNull();
  });
});
