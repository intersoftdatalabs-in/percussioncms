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

/**
 * Persisted page-template switching in the visual editor (#9661,
 * parent #8960): the Change page template dialog is distinct from the
 * preview-only selector, warns about saved page-owned overrides that
 * may not map onto the target (named when the target layout is known,
 * generic with the override list when it is not), refuses while the
 * session is dirty or preview-only, cancel never writes, and a
 * confirmed switch writes through changeTemplate then refreshes
 * fields, overrides, and the preview template. A switch completing
 * after an item switch never lands on the new item (epoch guard).
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes, useNavigate } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssemblyHost, type PageOverrideContext } from "../../../main/ts/assembly/AssemblyHost";
import type { PageLayoutStyleOverridesWire } from "../../../main/ts/api/pages/pagesApi";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";

const pageFields: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  revision: 3,
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "templateid", value: "7" },
  ],
};

const pageSchema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
];

function pageDocument(
  templateName = "Generic",
): PageLayoutStyleOverridesWire {
  return {
    id: "42",
    name: "Home",
    siteName: "SiteA",
    folderPath: "/About/",
    templateName,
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

function context(templateName = "Generic"): PageOverrideContext {
  return { page: pageDocument(templateName), theme: "perc-default" };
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
      {
        name: "rffPgLanding",
        label: "Landing Page",
        url: "../assembler/render?sys_template=9",
        sortRank: 1,
        menuType: "MENUITEM",
      },
    ]),
    checkout: vi.fn().mockResolvedValue(undefined),
    loadFields: vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
    })),
    loadType: vi.fn().mockResolvedValue({ fields: pageSchema }),
    loadCanvas: vi.fn().mockResolvedValue({ ownerId: 42, templateId: 7, slots: [] }),
    loadTransitions: vi.fn().mockResolvedValue({
      stateName: "Draft",
      transitionTriggers: [],
    }),
    loadPageOverrides: vi.fn().mockResolvedValue(context()),
    loadLayoutWidgets: vi.fn().mockResolvedValue([]),
    loadPersistedPageTemplates: vi.fn().mockResolvedValue([
      { id: "7", name: "Generic Page" },
      { id: "9", name: "Landing Page" },
    ]),
    changePersistedPageTemplate: vi.fn().mockResolvedValue(undefined),
    loadPageTemplateRegionNames: vi
      .fn()
      .mockResolvedValue(["Header", "Main"]),
    getPreviewDocument: () => null,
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

async function awaitHost(): Promise<void> {
  await waitFor(() => {
    expect(screen.getByTestId("assembly-overlay")).toBeTruthy();
    expect(screen.getByTestId("assembly-change-page-template")).toBeTruthy();
  });
  // Let the mount override read settle so the switch warning sees the
  // saved baseline regions.
  await flushAsync();
  await flushAsync();
}

async function openSwitchDialog(): Promise<void> {
  fireEvent.click(screen.getByTestId("assembly-change-page-template"));
  await waitFor(() => {
    expect(
      screen.getByTestId("assembly-page-template-switch-dialog"),
    ).toBeTruthy();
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

describe("AssemblyHost persisted page-template switching (#9661)", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("is distinct from the preview selector and warns about unmapped overrides; cancel writes nothing", async () => {
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ changePersistedPageTemplate }),
    );
    await awaitHost();

    // The existing selector is preview-only, now labeled as such; the
    // persisted control is a separate button.
    expect(
      screen
        .getByTestId("assembly-template-select")
        .getAttribute("aria-label"),
    ).toBe("Preview template");
    expect(
      screen.getByTestId("assembly-change-page-template").textContent,
    ).toBe("Change page template");

    await openSwitchDialog();
    expect(
      screen
        .getByTestId("assembly-page-template-switch-current")
        .textContent,
    ).toContain("Generic Page");

    // Sidebar is a saved page-owned override missing from the target
    // layout; Main maps; locked Header is never an override.
    await waitFor(() => {
      const warning = screen.getByTestId(
        "assembly-page-template-switch-warning",
      );
      expect(warning.getAttribute("data-warning-target-known")).toBe("true");
      expect(warning.getAttribute("data-at-risk-regions")).toBe("Sidebar");
      expect(warning.textContent).toContain("Sidebar");
      expect(warning.textContent).toContain("may not map");
    });

    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-cancel"),
    );
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-page-template-switch-dialog"),
      ).toBeNull();
    });
    expect(changePersistedPageTemplate).not.toHaveBeenCalled();
  });

  it("warns generically with every override when the target layout is unknown", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageTemplateRegionNames: vi
          .fn()
          .mockResolvedValue(null),
      }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      const warning = screen.getByTestId(
        "assembly-page-template-switch-warning",
      );
      expect(warning.getAttribute("data-warning-target-known")).toBe("false");
      expect(warning.getAttribute("data-at-risk-regions")).toBe(
        "Main,Sidebar",
      );
      expect(warning.textContent).toContain("could not be checked");
    });
  });

  it("persists the switch and refreshes fields, overrides, and preview", async () => {
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=9",
      contentId: 42,
      templateId: 9,
      revision: 4,
    });
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      // Mount reads see the persisted template 7; the post-switch
      // refresh reads the server's new templateid 9.
      return {
        ...pageFields,
        contentId: id,
        revision: loadCount > 1 ? 4 : 3,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          { name: "templateid", value: loadCount > 1 ? "9" : "7" },
        ],
      };
    });
    const loadPageOverrides = vi
      .fn()
      .mockResolvedValueOnce(context("Generic"))
      .mockResolvedValue(context("Landing"));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        changePersistedPageTemplate,
        fetchPreview,
        loadFields,
        loadPageOverrides,
      }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );

    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    expect(changePersistedPageTemplate).toHaveBeenCalledTimes(1);
    expect(changePersistedPageTemplate).toHaveBeenCalledWith("42", "9");
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
    // Refresh legs: fields reloaded, overrides re-read for the new
    // template, preview re-fetched on the numeric menu template.
    expect(loadFields).toHaveBeenCalledTimes(2);
    expect(loadPageOverrides).toHaveBeenCalledWith(42);
    expect(loadPageOverrides.mock.calls.length).toBeGreaterThanOrEqual(2);
    await waitFor(() => {
      expect(fetchPreview).toHaveBeenCalledWith(42, 9);
    });
    expect(
      (
        screen.getByTestId(
          "assembly-template-select",
        ) as HTMLSelectElement
      ).value,
    ).toBe("9");
  });

  it("keeps the dialog open with an error when the PUT fails", async () => {
    const changePersistedPageTemplate = vi
      .fn()
      .mockRejectedValue(new Error("boom"));
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ changePersistedPageTemplate }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-error")
          .textContent,
      ).toMatch(/Could not change the page template/);
    });
    expect(changePersistedPageTemplate).toHaveBeenCalledTimes(1);
    expect(
      screen.getByTestId("assembly-page-template-switch-dialog"),
    ).toBeTruthy();
  });

  it("refuses to open while the session is dirty", async () => {
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ changePersistedPageTemplate }),
    );
    await awaitHost();

    // Dirty the Layout overrides (proven harness move), then try the
    // persisted switch: it must refuse with the dirty notice and
    // never open the dialog or write.
    fireEvent.click(screen.getByTestId("assembly-mode-tab-layout"));
    await waitFor(() => {
      expect(screen.getByTestId("assembly-page-regions")).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-region-widget-move-up-Main-1"),
    );
    await flushAsync();

    fireEvent.click(screen.getByTestId("assembly-change-page-template"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Save or discard your edits before changing the page template/);
    });
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
    expect(changePersistedPageTemplate).not.toHaveBeenCalled();
  });

  it("hides the persisted switch in Preview only", async () => {
    renderHost("?contentId=42&templateId=7", baseProps());
    await awaitHost();
    fireEvent.click(screen.getByTestId("assembly-preview-only-toggle"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-change-page-template"),
      ).toBeNull();
    });
  });

  it("clears the opening loader when cancelling during the warning read (Codex P2)", async () => {
    let releaseWarning: ((value: string[] | null) => void) | null = null;
    const warningGate = new Promise<string[] | null>((resolve) => {
      releaseWarning = resolve;
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageTemplateRegionNames: vi.fn().mockImplementation(() => warningGate),
      }),
    );
    await awaitHost();
    await openSwitchDialog();
    // Warning read still pending: the loading line shows instead.
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning-loading"),
      ).toBeTruthy();
    });

    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-cancel"),
    );
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-page-template-switch-dialog"),
      ).toBeNull();
    });

    // The pending read now lands stale; the Change button must be
    // re-enabled (the cancel cleared the opening loader).
    releaseWarning?.(["Header", "Main"]);
    await flushAsync();
    await flushAsync();
    const button = screen.getByTestId(
      "assembly-change-page-template",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });

  it("fetches a fresh preview location after the PUT even when the preview template is unchanged (Codex P2)", async () => {
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7&sys_revision=9",
      contentId: 42,
      templateId: 7,
      revision: 9,
    });
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      return {
        ...pageFields,
        contentId: id,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          // Persisted template is a GUID-style choice id; its menu
          // counterpart (by label) is the already-selected preview 7.
          { name: "templateid", value: loadCount > 1 ? "9" : "guid-7" },
        ],
      };
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadFields,
        loadPersistedPageTemplates: vi.fn().mockResolvedValue([
          { id: "guid-7", name: "Generic Page" },
          { id: "9", name: "Landing Page" },
        ]),
      }),
    );
    await awaitHost();
    await waitFor(() => {
      expect(
        fetchPreview.mock.calls.filter(([cid, tid]) => cid === 42 && tid === 7)
          .length,
      ).toBeGreaterThanOrEqual(1);
    });
    const previewCallsBefore = fetchPreview.mock.calls.length;

    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    // The numeric preview template never changed (7 -> 7), so only
    // the explicit post-PUT fetch can refresh the revision-pinned URL.
    expect(fetchPreview.mock.calls.length).toBeGreaterThan(previewCallsBefore);
    expect(fetchPreview).toHaveBeenCalledWith(42, 7);
  });

  it("offers no switch when the persisted-template catalog is empty (no menu-ID fallback, Codex P2)", async () => {
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        changePersistedPageTemplate,
        loadPersistedPageTemplates: vi.fn().mockResolvedValue([]),
      }),
    );
    await awaitHost();
    fireEvent.click(screen.getByTestId("assembly-change-page-template"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/No page template is available/);
    });
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
    expect(changePersistedPageTemplate).not.toHaveBeenCalled();
  });

  it("keeps confirmation blocked until saved overrides settle (Codex P2)", async () => {
    let releaseOverrides: (() => void) | null = null;
    const overridesGate = new Promise<void>((resolve) => {
      releaseOverrides = resolve;
    });
    const loadPageOverrides = vi
      .fn()
      .mockImplementation(() => overridesGate.then(() => context()));
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadPageOverrides, changePersistedPageTemplate }),
    );
    await awaitHost();

    await openSwitchDialog();
    // Overrides still pending: loading copy, confirm disabled, and
    // no PUT can slip through before the warning is evaluated.
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning-loading"),
      ).toBeTruthy();
    });
    const confirm = screen.getByTestId(
      "assembly-page-template-switch-confirm",
    ) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.click(confirm);
    expect(changePersistedPageTemplate).not.toHaveBeenCalled();

    releaseOverrides?.();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
      expect(
        (
          screen.getByTestId(
            "assembly-page-template-switch-confirm",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
  });

  it("refuses to open while a rename write is in flight (Codex P2)", async () => {
    let releaseRename: ((value: void) => void) | null = null;
    const renameGate = new Promise<void>((resolve) => {
      releaseRename = resolve;
    });
    const renameItem = vi.fn().mockImplementation(() => renameGate);
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        renameItem,
        changePersistedPageTemplate,
        loadItemLocation: vi
          .fn()
          .mockResolvedValue({ path: "//Sites/Demo/Home" }),
        loadFields: vi.fn(async (id: string) => ({
          ...pageFields,
          contentId: id,
        })),
      }),
    );
    await awaitHost();

    fireEvent.change(screen.getByTestId("editor-rename-name"), {
      target: { value: "Renamed" },
    });
    fireEvent.click(screen.getByTestId("editor-rename"));
    await waitFor(() => {
      expect(renameItem).toHaveBeenCalledWith("//Sites/Demo/Home", "Renamed");
    });

    fireEvent.click(screen.getByTestId("assembly-change-page-template"));
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/cannot be changed right now/);
    });
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
    expect(changePersistedPageTemplate).not.toHaveBeenCalled();

    releaseRename?.();
    await flushAsync();
  });

  it("warns that saved overrides could not be checked when the override read failed (Codex P2 round 3)", async () => {
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadPageOverrides: vi.fn().mockResolvedValue(null),
      }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      const warning = screen.getByTestId(
        "assembly-page-template-switch-warning",
      );
      expect(warning.getAttribute("data-source-known")).toBe("false");
      expect(warning.textContent).toMatch(/could not be checked/);
    });
    // The author is warned and may still confirm explicitly.
    expect(
      (
        screen.getByTestId(
          "assembly-page-template-switch-confirm",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(false);
  });

  it("reports saved-but-unrefreshed when the effect-owned preview fetch fails (Codex P2 round 3)", async () => {
    const fetchPreview = vi.fn(async (_cid: number, tid: number) => {
      if (tid === 9) {
        throw new Error("preview boom");
      }
      return {
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
        contentId: 42,
        templateId: 7,
        revision: 1,
      };
    });
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ fetchPreview, changePersistedPageTemplate }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/could not be refreshed/);
    });
    expect(changePersistedPageTemplate).toHaveBeenCalledWith("42", "9");
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
  });

  it("clears a stale preview error when the explicit post-switch fetch recovers (Codex P2 round 3)", async () => {
    let previewCalls = 0;
    const fetchPreview = vi.fn(async () => {
      previewCalls += 1;
      if (previewCalls === 1) {
        throw new Error("mount preview boom");
      }
      return {
        previewUrl: "/assembler/render?sys_contentid=42&sys_template=7&sys_revision=9",
        contentId: 42,
        templateId: 7,
        revision: 9,
      };
    });
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      return {
        ...pageFields,
        contentId: id,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          { name: "templateid", value: loadCount > 1 ? "guid-7" : "guid-old" },
        ],
      };
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadFields,
        loadPersistedPageTemplates: vi.fn().mockResolvedValue([
          { id: "guid-old", name: "Old Page" },
          { id: "guid-7", name: "Generic Page" },
        ]),
        loadPageTemplateRegionNames: vi
          .fn()
          .mockResolvedValue(["Header", "Main", "Sidebar"]),
      }),
    );
    await awaitHost();
    await waitFor(() => {
      expect(screen.getByTestId("assembly-error")).toBeTruthy();
    });

    await openSwitchDialog();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-page-template-switch-confirm",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    await waitFor(() => {
      expect(screen.queryByTestId("assembly-error")).toBeNull();
      expect(screen.getByTestId("assembly-preview-frame")).toBeTruthy();
    });
  });

  it("reloads the slot canvas after the PUT even when the preview template is unchanged (Codex P2 round 4)", async () => {
    const loadCanvas = vi.fn().mockResolvedValue({
      ownerId: 42,
      templateId: 7,
      slots: [],
    });
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      return {
        ...pageFields,
        contentId: id,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          { name: "templateid", value: loadCount > 1 ? "guid-7" : "guid-old" },
        ],
      };
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadCanvas,
        loadFields,
        loadPersistedPageTemplates: vi.fn().mockResolvedValue([
          { id: "guid-old", name: "Old Page" },
          { id: "guid-7", name: "Generic Page" },
        ]),
        loadPageTemplateRegionNames: vi
          .fn()
          .mockResolvedValue(["Header", "Main", "Sidebar"]),
      }),
    );
    await awaitHost();
    await waitFor(() => {
      expect(loadCanvas.mock.calls.length).toBeGreaterThanOrEqual(1);
    });
    const canvasCallsBefore = loadCanvas.mock.calls.length;

    await openSwitchDialog();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-page-template-switch-confirm",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    expect(loadCanvas.mock.calls.length).toBeGreaterThan(canvasCallsBefore);
    expect(loadCanvas).toHaveBeenCalledWith(42, 7);
  });

  it("reports saved-but-unrefreshed when the post-switch canvas reload fails (Codex P2 round 4)", async () => {
    const loadCanvas = vi.fn(async (_ownerId: number, tid: number) => {
      if (tid === 9) {
        throw new Error("canvas boom");
      }
      return { ownerId: 42, templateId: 7, slots: [] };
    });
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadCanvas, changePersistedPageTemplate }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/could not be refreshed/);
    });
    expect(changePersistedPageTemplate).toHaveBeenCalledWith("42", "9");
  });

  it("never resolves the preview template by a duplicated label (Codex P2 round 5)", async () => {
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      return {
        ...pageFields,
        contentId: id,
        fields: [
          { name: "displaytitle", value: "Welcome" },
          { name: "templateid", value: loadCount > 1 ? "guid-7" : "guid-9" },
        ],
      };
    });
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        fetchPreview,
        loadFields,
        changePersistedPageTemplate,
        loadTemplates: vi.fn().mockResolvedValue([
          {
            name: "rffPgLanding",
            label: "Generic Page",
            url: "../assembler/render?sys_template=9",
            sortRank: 0,
            menuType: "MENUITEM",
          },
          {
            name: "rffPgGeneric",
            label: "Generic Page",
            url: "../assembler/render?sys_template=7",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]),
        loadPersistedPageTemplates: vi.fn().mockResolvedValue([
          { id: "guid-9", name: "Generic Page" },
          { id: "guid-7", name: "Generic Page" },
        ]),
        loadPageTemplateRegionNames: vi
          .fn()
          .mockResolvedValue(["Header", "Main", "Sidebar"]),
      }),
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        (
          screen.getByTestId(
            "assembly-page-template-switch-confirm",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    expect(changePersistedPageTemplate).toHaveBeenCalledWith("42", "guid-7");
    // Ambiguous label: the preview selection is left untouched
    // instead of jumping to the first same-label template (9).
    expect(
      (
        screen.getByTestId(
          "assembly-template-select",
        ) as HTMLSelectElement
      ).value,
    ).toBe("7");
    expect(fetchPreview).not.toHaveBeenCalledWith(42, 9);
  });

  it("suppresses a schedule dialog that finishes loading during a template switch (Codex P2 round 5)", async () => {
    const scheduleReleases: Array<() => void> = [];
    const loadScheduleDates = vi.fn().mockImplementation(
      () =>
        new Promise<{ itemId: string; startDate: string; endDate: string; comments: string }>(
          (resolve) => {
            scheduleReleases.push(() =>
              resolve({
                itemId: "42",
                startDate: "09/18/2026 09:00 am",
                endDate: "",
                comments: "",
              }),
            );
          },
        ),
    );
    const saveScheduleDates = vi.fn().mockResolvedValue(undefined);
    let releaseChange: ((value: void) => void) | null = null;
    const changeGate = new Promise<void>((resolve) => {
      releaseChange = resolve;
    });
    const changePersistedPageTemplate = vi
      .fn()
      .mockImplementation(() => changeGate);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({
        loadScheduleDates,
        saveScheduleDates,
        changePersistedPageTemplate,
      }),
    );
    await awaitHost();

    // Open the scheduled-transitions panel, then start (but not
    // finish) the Set dialog's date load.
    fireEvent.click(
      screen.getByTestId("assembly-scheduled-transitions-toggle"),
    );
    await waitFor(() => {
      expect(scheduleReleases.length).toBeGreaterThanOrEqual(1);
    });
    scheduleReleases[0]?.();
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-scheduled-transitions-set"),
      ).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-scheduled-transitions-set"));
    await waitFor(() => {
      expect(scheduleReleases.length).toBeGreaterThanOrEqual(2);
    });

    // Start the template switch and hold its PUT in flight.
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(changePersistedPageTemplate).toHaveBeenCalledTimes(1);
    });

    // The pending schedule load lands during the switch: its dialog
    // must not appear above the switch or permit a concurrent save.
    scheduleReleases[1]?.();
    await flushAsync();
    await flushAsync();
    expect(screen.queryByTestId("explorer-schedule-dialog")).toBeNull();
    expect(saveScheduleDates).not.toHaveBeenCalled();

    releaseChange?.();
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/Page template saved/);
    });
    expect(saveScheduleDates).not.toHaveBeenCalled();
  });

  it("reconstructs a site-qualified folder for the template catalog (Codex P2 round 6)", async () => {
    const loadPersistedPageTemplates = vi.fn().mockResolvedValue([
      { id: "7", name: "Generic Page" },
      { id: "9", name: "Landing Page" },
    ]);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadPersistedPageTemplates }),
    );
    await awaitHost();
    await openSwitchDialog();
    // The override payload folderPath is site-relative ("/About/");
    // the loader must receive a Sites/<site> path or its site
    // fallback can never resolve templates.
    expect(loadPersistedPageTemplates).toHaveBeenCalledWith(
      expect.stringContaining("Sites/SiteA"),
      "percPage",
    );
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-cancel"),
    );
  });

  it("cannot revert the switch via a later field save when the fields reload fails (Codex P2 round 6)", async () => {
    let loadCount = 0;
    const loadFields = vi.fn(async (id: string) => {
      loadCount += 1;
      if (loadCount > 1) {
        throw new Error("fields boom");
      }
      return { ...pageFields, contentId: id };
    });
    const saveFields = vi.fn(
      async (_id: string, payload: ItemEditorFields) => ({
        ...payload,
        revision: 4,
      }),
    );
    const changePersistedPageTemplate = vi.fn().mockResolvedValue(undefined);
    renderHost(
      "?contentId=42&templateId=7",
      baseProps({ loadFields, saveFields, changePersistedPageTemplate }),
    );
    await awaitHost();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-overlay-field-displaytitle"),
      ).toBeTruthy();
    });
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(
        screen
          .getByTestId("assembly-page-template-switch-notice")
          .textContent,
      ).toMatch(/could not be refreshed/);
    });
    await waitFor(() => {
      expect(
        screen.queryByTestId("assembly-page-template-switch-dialog"),
      ).toBeNull();
    });

    // A later Content save submits the payload as patched locally:
    // its templateid must be the persisted target, never the stale 7.
    // Let any pending first-paint baseline snapshot settle before the edit (#9820).
    await flushAsync();
    fireEvent.change(screen.getByTestId("assembly-overlay-field-displaytitle"), {
      target: { value: "Changed title" },
    });
    fireEvent.click(screen.getByTestId("assembly-field-save"));
    await waitFor(() => {
      expect(saveFields).toHaveBeenCalledTimes(1);
    });
    const savedPayload = saveFields.mock.calls[0]?.[1] as ItemEditorFields;
    expect(
      savedPayload.fields.find((field) => field.name === "templateid")?.value,
    ).toBe("9");
  });

  it("drops a late switch completion after navigating to another item", async () => {
    let releaseChange: ((value: void) => void) | null = null;
    const changeGate = new Promise<void>((resolve) => {
      releaseChange = resolve;
    });
    const changePersistedPageTemplate = vi
      .fn()
      .mockImplementation(() => changeGate);
    const loadFields = vi.fn(async (id: string) => ({
      ...pageFields,
      contentId: id,
    }));
    render(
      <MemoryRouter initialEntries={["/assembly?contentId=42&templateId=7"]}>
        <Routes>
          <Route
            path="/assembly"
            element={
              <>
                <NavProbe />
                <AssemblyHost
                  {...baseProps({
                    changePersistedPageTemplate,
                    loadFields,
                  })}
                />
              </>
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    await awaitHost();
    await openSwitchDialog();
    await waitFor(() => {
      expect(
        screen.getByTestId("assembly-page-template-switch-warning"),
      ).toBeTruthy();
    });
    fireEvent.click(
      screen.getByTestId("assembly-page-template-switch-confirm"),
    );
    await waitFor(() => {
      expect(changePersistedPageTemplate).toHaveBeenCalledTimes(1);
    });

    // Navigate away while the PUT is in flight, then let it land:
    // the epoch guard must drop the refresh/notice for item 42.
    fireEvent.click(screen.getByTestId("nav-probe"));
    await flushAsync();
    releaseChange?.();
    await flushAsync();

    expect(
      screen.getByTestId("assembly-page-template-switch-notice").textContent,
    ).toBe("");
    expect(
      screen.queryByTestId("assembly-page-template-switch-dialog"),
    ).toBeNull();
    // Fields were only loaded for the initial item-42 mount (the
    // refresh leg was dropped as stale), never for a phantom switch.
    expect(loadFields.mock.calls.filter(([id]) => id === "43").length).toBe(
      1,
    );
  });
});
