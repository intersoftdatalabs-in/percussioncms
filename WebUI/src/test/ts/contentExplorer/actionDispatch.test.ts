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

import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenuAction, PSPathItem } from "../../../main/ts/api/contentExplorer/types";

const findChildren = vi.hoisted(() => vi.fn());
const safeNavigateMock = vi.hoisted(() => vi.fn());

vi.mock("../../../main/ts/api/contentExplorer/pathApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/contentExplorer/pathApi")>();
  return { ...actual, findChildren };
});

vi.mock("../../../main/ts/util/safeNavigate", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/util/safeNavigate")>();
  return { ...actual, safeNavigate: safeNavigateMock };
});

const fetchSlotAllowedTemplatesMock = vi.hoisted(() => vi.fn());

vi.mock(
  "../../../main/ts/api/contentExplorer/slotRelationshipApi",
  async (importOriginal) => {
    const actual =
      await importOriginal<
        typeof import("../../../main/ts/api/contentExplorer/slotRelationshipApi")
      >();
    return {
      ...actual,
      fetchSlotAllowedTemplates: fetchSlotAllowedTemplatesMock,
    };
  },
);

import * as itemWorkflowApi from "../../../main/ts/api/contentExplorer/itemWorkflowApi";
import * as itemFieldsApi from "../../../main/ts/editor/itemFieldsApi";
import {
  classifyAction,
  dispatchAction,
  findMenuParentName,
  firstPositiveTemplateId,
  isContentEditorActionUrl,
  isAssemblyCompareAction,
  isDataFlowActionUrl,
  isWhereUsedAction,
  parseTemplateIdFromAction,
} from "../../../main/ts/contentExplorer/actionDispatch";
import { isRetiredDataFlowCatalogAction } from "../../../main/ts/contentExplorer/menuCatalogLoad";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

function item(overrides: Partial<PSPathItem> = {}): PSPathItem {
  return {
    name: "page",
    path: "/Sites/Demo/page",
    type: "percPage",
    id: "42",
    ...overrides,
  };
}

function action(overrides: Partial<MenuAction> = {}): MenuAction {
  return {
    name: "Edit",
    label: "Edit",
    sortRank: 0,
    menuType: "MENUITEM",
    ...overrides,
  };
}

/**
 * Benign lock stub (#7909): nothing is checked out, so Schedule / Clear
 * dispatch tests keep asserting picker/confirm/POST behavior without the
 * production checkout-owner GET consuming (or re-reading) the fetch mock.
 * Tests that cover the guard itself inject a holder via this same
 * {@code lookupTakedownLock} seam.
 */
function noLock() {
  return Promise.resolve({
    itemName: "",
    checkOutUser: "",
    currentUser: "Admin",
  });
}

describe("actionDispatch", () => {
  afterEach(() => {
    findChildren.mockReset();
    fetchSlotAllowedTemplatesMock.mockReset();
    vi.restoreAllMocks();
  });

  it("classifies Data Flow URLs as non-navigable", () => {
    expect(isDataFlowActionUrl("../sys_cxSupport/previewslotvariant.html")).toBe(
      true,
    );
    expect(isDataFlowActionUrl("../sys_action/checkoutedit.xml")).toBe(true);
    expect(isDataFlowActionUrl("/assembler/render?sys_template=1")).toBe(false);
  });

  it("classifyAction input matrix pins every branch output (#8187)", () => {
    // Characterization matrix for the classifyAction complexity refactor
    // (cognitive 22-23 > max 20, #8187). Strictly behavior-preserving: the
    // refactor must keep every mapping below unchanged.
    const cases: Array<{
      input: Partial<MenuAction>;
      expected: ReturnType<typeof classifyAction>;
    }> = [
      // workflow transition trigger
      { input: { name: "workflow-transition:Submit" }, expected: "workflow" },
      // P1 panel / clipboard client actions
      { input: { name: "Translate" }, expected: "client" },
      { input: { name: "Copy URL to Clipboard" }, expected: "client" },
      // P1 REST actions
      { input: { name: "Flush_Cache" }, expected: "rest" },
      // retired catalog names win over URL sniffing
      { input: { name: "aa_table_editor" }, expected: "client" },
      // lifecycle analysis panel
      { input: { name: "Lifecycle_Analysis" }, expected: "client" },
      // content editor by name and by URL
      { input: { name: "Edit" }, expected: "editor" },
      {
        input: { name: "Custom_Action", url: "../rx_ce/edit.xml" },
        expected: "editor",
      },
      // Active Assembly / compare / slot / preview REST hosts
      { input: { name: "Item_ActiveAssembly" }, expected: "rest" },
      {
        input: { name: "Compare", url: "../sys_Compare/compare.html" },
        expected: "rest",
      },
      { input: { name: "Slot_Add" }, expected: "rest" },
      { input: { name: "Item_Preview" }, expected: "rest" },
      {
        input: {
          name: "Custom_Action",
          url: "/assembler/render?sys_template=3",
        },
        expected: "rest",
      },
      // publishing lifecycle REST names
      { input: { name: "Purge" }, expected: "rest" },
      { input: { name: "Restore" }, expected: "rest" },
      { input: { name: "Publish_Now" }, expected: "rest" },
      { input: { name: "EI_Publish_Now" }, expected: "rest" },
      { input: { name: "Take_Down" }, expected: "rest" },
      { input: { name: "Stage" }, expected: "rest" },
      { input: { name: "Remove_from_Staging" }, expected: "rest" },
      { input: { name: "Schedule" }, expected: "rest" },
      { input: { name: "Clear_Scheduled_Dates" }, expected: "rest" },
      { input: { name: "Force_Checkin" }, expected: "rest" },
      { input: { name: "Check_Out" }, expected: "rest" },
      { input: { name: "Check_In" }, expected: "rest" },
      // new-item create hosts
      { input: { name: "Create_New_Item" }, expected: "rest" },
      { input: { name: "New" }, expected: "rest" },
      // where-used by name and by URL
      { input: { name: "Where Used" }, expected: "client" },
      {
        input: {
          name: "Custom_Action",
          url: "../sys_cxDependencyTree/dependencytree.html",
        },
        expected: "client",
      },
      // data flow HTML stays unavailable
      {
        input: { name: "Custom_Action", url: "../sys_action/customreport.xml" },
        expected: "unavailable",
      },
      // simple client actions (Open seed URL is a sys_cx Data Flow URL, #8728)
      { input: { name: "Open" }, expected: "client" },
      {
        input: { name: "Open", url: "../sys_cx/mainpage.html" },
        expected: "client",
      },
      { input: { name: "Refresh" }, expected: "client" },
      { input: { name: "Delete" }, expected: "client" },
      // legacy file fallback
      {
        input: { name: "Custom_Action", url: "/legacy/report.html" },
        expected: "legacy-file",
      },
      // default fallback
      { input: { name: "Custom_Action" }, expected: "client" },
    ];
    for (const { input, expected } of cases) {
      expect(
        classifyAction(action(input)),
        `classifyAction(${JSON.stringify(input)})`,
      ).toBe(expected);
    }
  });

  it("routes the DCE sys_Compare action to the React Assembly Compare host", () => {
    // #8117 retired compare.jsp: sys_compare is no longer Data Flow HTML and
    // no longer "unavailable" — it opens mode=compare in the Assembly window.
    expect(isDataFlowActionUrl("../sys_Compare/compare.html")).toBe(false);
    expect(isAssemblyCompareAction(action({ name: "Compare", url: "../sys_Compare/compare.html" }))).toBe(
      true,
    );
    expect(
      classifyAction(
        action({
          name: "Compare",
          url: "../sys_Compare/compare.html",
        }),
      ),
    ).toBe("rest");
  });

  it("opens the Assembly Compare window for the selected item", async () => {
    const open = vi.fn();
    await dispatchAction(
      action({ name: "Compare", url: "../sys_Compare/compare.html" }),
      { item: item({ id: "42" }), openWindow: open },
    );
    expect(open).toHaveBeenCalledTimes(1);
    const [url, name, features] = open.mock.calls[0];
    expect(url).toContain("spa.jsp?entry=assembly");
    expect(url).toContain("mode=compare");
    expect(url).toContain("contentId=42");
    expect(url).not.toContain("sys_compare");
    expect(name).toBe("percAssemblyCompare_42");
    expect(features).toContain("popup=yes");
  });

  it("does not open Assembly Compare for a folder row", async () => {
    const open = vi.fn();
    const result = await dispatchAction(
      action({ name: "Compare", url: "../sys_Compare/compare.html" }),
      { item: item({ id: "7", type: "Folder" }), openWindow: open },
    );
    expect(open).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("classifies Edit as editor (not CM1 editor navigation)", () => {
    expect(classifyAction(action({ name: "Edit" }))).toBe("editor");
    expect(classifyAction(action({ name: "Quick_Edit" }))).toBe("editor");
  });

  it("classifies New Item host as rest so the type picker can run", () => {
    expect(classifyAction(action({ name: "New" }))).toBe("rest");
    expect(classifyAction(action({ name: "Create_New_Item" }))).toBe("rest");
  });

  it("classifies Item_Preview and assembler URLs as rest", () => {
    expect(classifyAction(action({ name: "Item_Preview" }))).toBe("rest");
    expect(
      classifyAction(
        action({
          name: "rffSnTitle",
          url: "../assembler/render?sys_contentid=42&sys_template=7",
        }),
      ),
    ).toBe("rest");
  });

  it("parses template id from query and parameters", () => {
    expect(
      parseTemplateIdFromAction(
        action({
          url: "../assembler/render?sys_template=9&sys_contentid=1",
        }),
      ),
    ).toBe(9);
    expect(
      parseTemplateIdFromAction(
        action({
          parameters: [{ name: "sys_variantid", value: "11" }],
        }),
      ),
    ).toBe(11);
  });

  it("dispatch Edit opens the React editor host", async () => {
    const openWindow = vi.fn();
    const result = await dispatchAction(action({ name: "Edit" }), {
      item: item(),
      openWindow,
    });
    expect(result.kind).toBe("editor");
    expect(result.messageKey).toBeUndefined();
    const href = String(openWindow.mock.calls[0]?.[0] ?? "");
    expect(href).toContain("entry=editor");
    expect(href).toContain("contentId=42");
    expect(href).toContain("mode=edit");
    expect(href).not.toContain("view=editor");
  });

  it("dispatch View_Content opens the editor in view mode", async () => {
    const openWindow = vi.fn();
    const result = await dispatchAction(action({ name: "View_Content" }), {
      item: item(),
      openWindow,
    });
    expect(result.kind).toBe("editor");
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("mode=view");
  });

  it("dispatch revision_promote opens the editor promote form", async () => {
    const openWindow = vi.fn();
    const result = await dispatchAction(action({ name: "revision_promote" }), {
      item: item(),
      openWindow,
    });
    expect(result.kind).toBe("editor");
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("mode=promote");
  });

  it("Lifecycle Analysis with a Data Flow URL opens the native panel, never navigates (#8116)", async () => {
    const openWindow = vi.fn();
    const onShowLifecycleAnalysis = vi.fn();
    const result = await dispatchAction(
      action({
        name: "Lifecycle_Analysis",
        url: "../sys_cxSupport/aadocactions.html",
      }),
      { item: item(), openWindow, onShowLifecycleAnalysis },
    );
    expect(result.kind).toBe("client");
    expect(onShowLifecycleAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ id: "42" }),
    );
    expect(openWindow).not.toHaveBeenCalled();
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("dispatch template leaf fetches preview location and opens it", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const result = await dispatchAction(
      action({
        name: "rffSnTitle",
        url: "../assembler/render?sys_template=7&sys_contentid=42",
      }),
      { item: item(), openWindow, fetchPreview },
    );
    expect(result.kind).toBe("rest");
    expect(fetchPreview).toHaveBeenCalledWith(42, 7);
    expect(openWindow).toHaveBeenCalled();
    const href = String(openWindow.mock.calls[0]?.[0] ?? "");
    expect(href).toContain("/assembler/render");
    expect(href).not.toContain("sys_cxSupport");
  });

  it("creates a percPage with a picked template", async () => {
    const openWindow = vi.fn();
    const createItem = vi.fn().mockResolvedValue({
      itemId: "77",
      folderPath: "//Sites/Demo",
      name: "New-percPage.html",
      contentType: "percPage",
    });
    const loadPageTemplates = vi.fn().mockResolvedValue([
      { id: "tpl-a", name: "A" },
      { id: "tpl-b", name: "B" },
    ]);
    const pickPageTemplate = vi.fn().mockResolvedValue("tpl-b");
    const result = await dispatchAction(
      action({ name: "percPage", parentName: "New" }),
      {
        item: item({ type: "folder", path: "/Sites/Demo", id: "1" }),
        folderPath: "/Sites/Demo",
        parentName: "New",
        openWindow,
        createItem,
        loadPageTemplates,
        pickPageTemplate,
      },
    );
    expect(result.refresh).toBe(true);
    expect(createItem).toHaveBeenCalledWith({
      contentType: "percPage",
      folderPath: "/Sites/Demo",
      templateId: "tpl-b",
    });
  });

  it("does not create a percPage without templates", async () => {
    const createItem = vi.fn();
    const result = await dispatchAction(
      action({ name: "percPage", parentName: "New" }),
      {
        folderPath: "/Sites/Demo",
        parentName: "New",
        createItem,
        loadPageTemplates: async () => [],
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TEMPLATE);
    expect(createItem).not.toHaveBeenCalled();
  });

  it("auto-selects a single percPage template", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "78",
      folderPath: "//Sites/Demo",
      name: "New-percPage.html",
      contentType: "percPage",
    });
    const pickPageTemplate = vi.fn();
    const result = await dispatchAction(
      action({ name: "percPage", parentName: "New" }),
      {
        folderPath: "/Sites/Demo",
        parentName: "New",
        openWindow: vi.fn(),
        createItem,
        loadPageTemplates: async () => [{ id: "only", name: "Only" }],
        pickPageTemplate,
      },
    );
    expect(result.refresh).toBe(true);
    expect(pickPageTemplate).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith({
      contentType: "percPage",
      folderPath: "/Sites/Demo",
      templateId: "only",
    });
  });

  it("does not create a percPage when the template picker is cancelled", async () => {
    const createItem = vi.fn();
    const result = await dispatchAction(
      action({ name: "percPage", parentName: "New" }),
      {
        folderPath: "/Sites/Demo",
        parentName: "New",
        createItem,
        loadPageTemplates: async () => [
          { id: "tpl-a", name: "A" },
          { id: "tpl-b", name: "B" },
        ],
        pickPageTemplate: async () => null,
      },
    );
    expect(result.messageKey).toBeUndefined();
    expect(createItem).not.toHaveBeenCalled();
  });

  it("creates a New Item type and opens the editor", async () => {
    const openWindow = vi.fn();
    const createItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "//Sites/Demo",
      name: "New-rffEvent",
      contentType: "rffEvent",
    });
    const result = await dispatchAction(
      action({
        name: "rffEvent",
        url: "../rx_ceEvent/event.html",
        parentName: "New",
      }),
      {
        item: item({ type: "folder", path: "/Sites/Demo", id: "1" }),
        folderPath: "/Sites/Demo",
        parentName: "New",
        openWindow,
        createItem,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(createItem).toHaveBeenCalledWith({
      contentType: "rffEvent",
      folderPath: "/Sites/Demo",
    });
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("entry=editor");
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("contentId=99");
  });

  it("New Item host with no types still asks to choose a type", async () => {
    const createItem = vi.fn();
    const result = await dispatchAction(action({ name: "Create_New_Item" }), {
      item: item({ type: "folder", path: "/Sites/Demo" }),
      folderPath: "/Sites/Demo",
      createItem,
      loadContentTypes: async () => [],
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TYPE);
    expect(createItem).not.toHaveBeenCalled();
  });

  it("New Item host opens a type picker and creates the picked type", async () => {
    const openWindow = vi.fn();
    const createItem = vi.fn().mockResolvedValue({
      itemId: "88",
      folderPath: "//Sites/Demo",
      name: "New-rffEvent",
      contentType: "rffEvent",
    });
    const pickContentType = vi.fn().mockResolvedValue("rffEvent");
    const result = await dispatchAction(action({ name: "New" }), {
      item: item({ type: "folder", path: "/Sites/Demo", id: "1" }),
      folderPath: "/Sites/Demo",
      createItem,
      openWindow,
      pickContentType,
      loadContentTypes: async () => [
        { name: "percFile", label: "File" },
        { name: "rffEvent", label: "Event" },
      ],
    });
    expect(result.messageKey).toBeUndefined();
    expect(result.refresh).toBe(true);
    expect(pickContentType).toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith({
      contentType: "rffEvent",
      folderPath: "/Sites/Demo",
    });
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("contentId=88");
  });

  it("New Item host auto-selects a single allowed type", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "89",
      folderPath: "//Sites/Demo",
      name: "New-percFile",
      contentType: "percFile",
    });
    const pickContentType = vi.fn();
    const result = await dispatchAction(action({ name: "Create_New_Item" }), {
      folderPath: "/Sites/Demo",
      createItem,
      openWindow: vi.fn(),
      pickContentType,
      loadContentTypes: async () => [{ name: "percFile", label: "File" }],
    });
    expect(result.refresh).toBe(true);
    expect(pickContentType).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith({
      contentType: "percFile",
      folderPath: "/Sites/Demo",
    });
  });

  it("New Item host uses type children without calling the catalog", async () => {
    const createItem = vi.fn().mockResolvedValue({
      itemId: "90",
      folderPath: "//Sites/Demo",
      name: "New-rffEvent",
      contentType: "rffEvent",
    });
    const loadContentTypes = vi.fn();
    const pickContentType = vi.fn().mockResolvedValue("rffEvent");
    await dispatchAction(
      action({
        name: "New",
        children: [
          { name: "percFile", label: "File", sortRank: 1, menuType: "MENUITEM" },
          { name: "rffEvent", label: "Event", sortRank: 2, menuType: "MENUITEM" },
        ],
      }),
      {
        folderPath: "/Sites/Demo",
        createItem,
        openWindow: vi.fn(),
        pickContentType,
        loadContentTypes,
      },
    );
    expect(loadContentTypes).not.toHaveBeenCalled();
    expect(createItem).toHaveBeenCalledWith({
      contentType: "rffEvent",
      folderPath: "/Sites/Demo",
    });
  });

  it("does not create when the New Item type picker is cancelled", async () => {
    const createItem = vi.fn();
    const result = await dispatchAction(action({ name: "New" }), {
      folderPath: "/Sites/Demo",
      createItem,
      pickContentType: async () => null,
      loadContentTypes: async () => [
        { name: "percFile", label: "File" },
        { name: "rffEvent", label: "Event" },
      ],
    });
    expect(result.messageKey).toBeUndefined();
    expect(createItem).not.toHaveBeenCalled();
  });

  it("does not navigate Content Editor New Item URLs", async () => {
    const openWindow = vi.fn();
    expect(isContentEditorActionUrl("../rx_cePage/page.html")).toBe(true);
    const result = await dispatchAction(
      action({
        name: "percPage",
        url: "../rx_cePage/page.html?sys_folderid=1",
      }),
      { item: item(), openWindow },
    );
    expect(result.kind).toBe("editor");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("parses GUID item ids for template preview", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_template=7",
      contentId: 708,
      templateId: 7,
      revision: 1,
    });
    await dispatchAction(
      action({
        name: "rffSnTitle",
        url: "../assembler/render?sys_template=7",
      }),
      {
        item: item({ id: "1-101-708" }),
        openWindow,
        fetchPreview,
      },
    );
    expect(fetchPreview).toHaveBeenCalledWith(708, 7);
    expect(openWindow).toHaveBeenCalled();
  });

  it("maps a failed template preview lookup to product copy, not a raw HTTP error", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi
      .fn()
      .mockRejectedValue(new Error("HTTP 404 Not Found"));
    const result = await dispatchAction(
      action({
        name: "rffSnTitle",
        url: "../assembler/render?sys_template=7",
      }),
      {
        item: item({ id: "1-101-708" }),
        openWindow,
        fetchPreview,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.PREVIEW_UNAVAILABLE);
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("purge confirms then calls onPurge", async () => {
    const onPurge = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Purge" }), {
      item: item(),
      onPurge,
      confirm,
    });
    expect(confirm).toHaveBeenCalled();
    expect(onPurge).toHaveBeenCalled();
    expect(result.refresh).toBe(true);
  });

  it("purge cancel does not call onPurge", async () => {
    const onPurge = vi.fn();
    const result = await dispatchAction(action({ name: "Purge" }), {
      item: item(),
      onPurge,
      confirm: () => false,
    });
    expect(onPurge).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Translate opens the translations panel", async () => {
    const onShowTranslations = vi.fn();
    const result = await dispatchAction(action({ name: "Translate" }), {
      item: item(),
      onShowTranslations,
    });
    expect(result.kind).toBe("client");
    expect(onShowTranslations).toHaveBeenCalledTimes(1);
  });

  it("Impact Analysis opens the dependencies panel", async () => {
    const onShowDependencies = vi.fn();
    const result = await dispatchAction(
      action({ name: "Item_ViewDependents" }),
      { item: item(), onShowDependencies },
    );
    expect(result.kind).toBe("client");
    expect(onShowDependencies).toHaveBeenCalledTimes(1);
  });

  it("where-used Data Flow URL opens dependencies instead of unavailable (#4944)", async () => {
    const whereUsed = action({
      name: "Custom_Where_Used",
      url: "../sys_cxDependencyTree/dependencytree.html",
    });
    expect(isDataFlowActionUrl(whereUsed.url)).toBe(true);
    expect(isWhereUsedAction(whereUsed)).toBe(true);
    expect(classifyAction(whereUsed)).toBe("client");
    const onShowDependencies = vi.fn();
    const result = await dispatchAction(whereUsed, {
      item: item(),
      onShowDependencies,
    });
    expect(result.messageKey).toBeUndefined();
    expect(onShowDependencies).toHaveBeenCalledTimes(1);
  });

  it("where-used on a folder names the error and does not open the panel (#4944)", async () => {
    const onShowDependencies = vi.fn();
    const result = await dispatchAction(
      action({
        name: "Where_Used",
        url: "../sys_cxDependencyTree/dependencytree.html",
      }),
      {
        item: item({ type: "folder", id: undefined }),
        onShowDependencies,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowDependencies).not.toHaveBeenCalled();
  });

  it("other Data Flow URLs stay unavailable", () => {
    expect(
      classifyAction(
        action({
          name: "UI Support",
          url: "../sys_uisupport/uisupport.html",
        }),
      ),
    ).toBe("unavailable");
  });

  it("Copy URL writes the site preview URL", async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "Copy_URL_to_Clipboard" }),
      {
        item: item({ path: "/Sites/Demo/Home" }),
        writeClipboard,
      },
    );
    expect(result.kind).toBe("client");
    expect(writeClipboard).toHaveBeenCalled();
    const written = String(writeClipboard.mock.calls[0]?.[0] ?? "");
    expect(written.toLowerCase()).toContain("/sites/demo/home");
  });

  it("multi-select Copy URL writes one URL per line and names folders", async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const page = item({ id: "42", name: "Home", path: "/Sites/Demo/Home" });
    const asset = item({
      id: "9",
      name: "Logo",
      path: "/Assets/uploads/logo.png",
      type: "percImageAsset",
      category: "asset",
    });
    const folder = item({
      id: "7",
      name: "News",
      path: "/Sites/Demo/News",
      type: "folder",
      category: "folder",
      leaf: false,
    });
    const result = await dispatchAction(
      action({ name: "Copy_URL_to_Clipboard" }),
      {
        item: page,
        selectedItems: [page, asset, folder],
        writeClipboard,
      },
    );
    expect(result.kind).toBe("client");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_COPY_URL_SKIPPED_FOLDERS);
    expect(result.messageText).toMatch(/News/);
    const written = String(writeClipboard.mock.calls[0]?.[0] ?? "");
    const lines = written.split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0].toLowerCase()).toContain("/sites/demo/home");
    expect(lines[1].toLowerCase()).toContain("/assets/uploads/logo.png");
    expect(written.toLowerCase()).not.toContain("/sites/demo/news");
  });

  it("multi-select Copy URL names an empty URL and is not full success", async () => {
    const writeClipboard = vi.fn().mockResolvedValue(undefined);
    const page = item({ id: "42", name: "Home", path: "/Sites/Demo/Home" });
    const blank = item({
      id: "44",
      name: "Orphan",
      path: "   ",
      type: "percPage",
    });
    const result = await dispatchAction(
      action({ name: "Copy_URL_to_Clipboard" }),
      {
        item: page,
        selectedItems: [page, blank],
        writeClipboard,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_COPY_URL_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/Orphan/);
    expect(result.messageText).toMatch(/Not every selected item URL was copied/i);
    const written = String(writeClipboard.mock.calls[0]?.[0] ?? "");
    expect(written.split("\n")).toHaveLength(1);
    expect(written.toLowerCase()).toContain("/sites/demo/home");
  });

  it("classifies remaining P1 names even when the catalog still has Data Flow URLs", () => {
    expect(
      classifyAction(
        action({
          name: "Workflow_Revisions",
          url: "../sys_cxSupport/contenteditorurls.html?sys_userview=sys_Revisions",
        }),
      ),
    ).toBe("client");
    expect(
      classifyAction(
        action({
          name: "Workflow_NewVersion",
          url: "../sys_cxSupport/contenteditorurls.html?sys_command=relate",
        }),
      ),
    ).toBe("rest");
    expect(
      classifyAction(
        action({
          name: "Flush_Cache",
          url: "../sys_uiSupport/flushcache.html",
        }),
      ),
    ).toBe("rest");
    expect(
      classifyAction(
        action({
          name: "navreset",
          url: "../rxs_navSupport/navreset.html",
        }),
      ),
    ).toBe("rest");
  });

  it("Revisions without a content item asks to select one", async () => {
    const onShowRevisions = vi.fn();
    const result = await dispatchAction(action({ name: "Workflow_Revisions" }), {
      item: null,
      onShowRevisions,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowRevisions).toHaveBeenCalledWith("revisions");
  });

  it("folder and empty selection do not claim a revision restore (#5220)", async () => {
    const onShowRevisions = vi.fn();
    const folder = await dispatchAction(
      action({ name: "Workflow_Revisions" }),
      {
        item: item({
          id: "fold-1",
          name: "News",
          path: "/Sites/Demo/News/",
          type: "folder",
          category: "folder",
        }),
        onShowRevisions,
      },
    );
    expect(folder.outcome).not.toBe("success");
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const empty = await dispatchAction(action({ name: "Workflow_Revisions" }), {
      item: null,
      onShowRevisions,
    });
    expect(empty.outcome).not.toBe("success");
    expect(empty.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowRevisions).toHaveBeenCalledWith("revisions");
  });

  it("Revisions opens the revisions panel", async () => {
    const onShowRevisions = vi.fn();
    const result = await dispatchAction(action({ name: "Workflow_Revisions" }), {
      item: item(),
      onShowRevisions,
    });
    expect(result.kind).toBe("client");
    expect(onShowRevisions).toHaveBeenCalledWith("revisions");
  });

  it("Audit Trail opens the revisions panel on the audit tab", async () => {
    const onShowRevisions = vi.fn();
    const result = await dispatchAction(
      action({ name: "Workflow_AuditTrail" }),
      { item: item(), onShowRevisions },
    );
    expect(result.kind).toBe("client");
    expect(result.outcome).not.toBe("success");
    expect(onShowRevisions).toHaveBeenCalledWith("audit");
  });

  it("folder and empty selection do not claim an audit trail (#5245)", async () => {
    const onShowRevisions = vi.fn();
    const folder = await dispatchAction(
      action({
        name: "Workflow_AuditTrail",
        url: "../sys_cxSupport/contenteditorurls.html?sys_userview=sys_audittrail&sys_command=preview",
      }),
      {
        item: item({
          id: "fold-1",
          name: "News",
          path: "/Sites/Demo/News/",
          type: "folder",
          category: "folder",
        }),
        onShowRevisions,
      },
    );
    expect(folder.kind).toBe("client");
    expect(folder.outcome).not.toBe("success");
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const empty = await dispatchAction(
      action({ name: "Workflow_AuditTrail" }),
      { item: null, onShowRevisions },
    );
    expect(empty.outcome).not.toBe("success");
    expect(empty.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowRevisions).toHaveBeenCalledWith("audit");
  });

  it("Flush Cache confirms then flushes", async () => {
    const flushCache = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Flush_Cache" }), {
      item: item(),
      flushCache,
      confirm,
    });
    expect(result.kind).toBe("rest");
    expect(result.outcome).toBe("success");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_FLUSH_OK);
    expect(confirm).toHaveBeenCalled();
    expect(flushCache).toHaveBeenCalledTimes(1);
  });

  it("Flush Cache cancel does not flush", async () => {
    const flushCache = vi.fn();
    const result = await dispatchAction(action({ name: "Flush_Cache" }), {
      item: item(),
      flushCache,
      confirm: () => false,
    });
    expect(flushCache).not.toHaveBeenCalled();
    expect(result.kind).toBe("rest");
    expect(result.outcome).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
  });

  it("Flush Cache without a confirm handler fails closed (#8765)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const flushCache = vi.fn();
    const result = await dispatchAction(action({ name: "Flush_Cache" }), {
      item: item(),
      flushCache,
    });
    expect(flushCache).not.toHaveBeenCalled();
    expect(result.outcome).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it("Flush Cache ok false is not success", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ ok: false, message: "Assembler cache is locked" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Flush_Cache" }), {
      item: item(),
      confirm: () => true,
    });
    expect(result.outcome).toBeUndefined();
    expect(result.messageKey).not.toBe(EXPLORER_MSG.ACTION_FLUSH_OK);
    expect(result.messageText).toBe("Assembler cache is locked");
  });

  it.each([400, 403, 409])(
    "Flush Cache HTTP %s does not report success",
    async (status) => {
      vi.spyOn(global, "fetch").mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "no" }), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );
      await expect(
        dispatchAction(action({ name: "Flush_Cache" }), {
          item: item(),
          confirm: () => true,
        }),
      ).rejects.toMatchObject({ status });
    },
  );

  it("Nav Reset confirms then resets", async () => {
    const resetNav = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "navreset" }), {
      item: item(),
      resetNav,
      confirm: () => true,
    });
    expect(result.kind).toBe("rest");
    expect(resetNav).toHaveBeenCalledTimes(1);
  });

  it("New Copy confirms then copies", async () => {
    const createCopy = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      { item: item(), createCopy, confirm },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBeUndefined();
    expect(confirm).toHaveBeenCalledWith(EXPLORER_MSG.CONFIRM_NEW_COPY);
    expect(createCopy).toHaveBeenCalledWith("42");
  });

  it("New Copy under the Create menu copies instead of creating a content type", async () => {
    const createCopy = vi.fn().mockResolvedValue(undefined);
    const createItem = vi.fn();
    const result = await dispatchAction(
      action({
        name: "Workflow_NewVersion",
        parentName: "Create",
        url: "../sys_cxSupport/contenteditorurls.html?sys_command=relate&sys_relationshiptype=NewCopy",
      }),
      {
        item: item(),
        folderPath: "/Sites/Demo",
        parentName: "Create",
        createCopy,
        createItem,
        confirm: () => true,
      },
    );
    expect(createItem).not.toHaveBeenCalled();
    expect(createCopy).toHaveBeenCalledWith("42");
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBeUndefined();
  });

  it("New Copy on an asset confirms then copies", async () => {
    const createCopy = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      {
        item: item({
          id: "1-101-88",
          name: "Logo",
          type: "percImage",
          category: "asset",
          path: "/Assets/uploads/logo.png",
        }),
        createCopy,
        confirm: () => true,
      },
    );
    expect(result.refresh).toBe(true);
    expect(createCopy).toHaveBeenCalledWith("1-101-88");
  });

  it("New Copy on a folder or site does not copy or refresh", async () => {
    const createCopy = vi.fn();
    const folder = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      {
        item: item({
          id: "7",
          name: "News",
          type: "Folder",
          category: "folder",
          path: "/Sites/Demo/News/",
        }),
        createCopy,
        confirm: () => true,
      },
    );
    expect(createCopy).not.toHaveBeenCalled();
    expect(folder.refresh).toBeUndefined();
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const site = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      {
        item: item({
          id: "3",
          name: "Demo",
          type: "site",
          category: "site",
          path: "/Sites/Demo/",
        }),
        createCopy,
        confirm: () => true,
      },
    );
    expect(createCopy).not.toHaveBeenCalled();
    expect(site.refresh).toBeUndefined();
    expect(site.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("New Copy with no selection or a blank id does not copy", async () => {
    const createCopy = vi.fn();
    const empty = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      { item: null, createCopy, confirm: () => true },
    );
    expect(createCopy).not.toHaveBeenCalled();
    expect(empty.refresh).toBeUndefined();
    expect(empty.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const blank = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      { item: item({ id: "  " }), createCopy, confirm: () => true },
    );
    expect(createCopy).not.toHaveBeenCalled();
    expect(blank.refresh).toBeUndefined();
    expect(blank.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("New Copy HTTP 400, 403, and 409 do not refresh", async () => {
    const cases: Array<[number, string]> = [
      [400, EXPLORER_MSG.ACTION_NEW_COPY_REJECTED],
      [403, EXPLORER_MSG.ACTION_NEW_COPY_FORBIDDEN],
      [409, EXPLORER_MSG.ACTION_NEW_COPY_CONFLICT],
    ];
    for (const [status, messageKey] of cases) {
      const createCopy = vi.fn().mockRejectedValue({
        status,
        statusText: "no",
        body: { message: "denied" },
      });
      const result = await dispatchAction(
        action({ name: "Workflow_NewVersion" }),
        { item: item(), createCopy, confirm: () => true },
      );
      expect(createCopy).toHaveBeenCalledTimes(1);
      expect(result.refresh).toBeUndefined();
      expect(result.messageKey).toBe(messageKey);
    }
  });

  it("Promotable Version confirms then creates", async () => {
    const createPromotable = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      {
        item: item({
          id: "1-101-88",
          name: "Logo",
          type: "percImage",
          category: "asset",
          path: "/Assets/uploads/logo.png",
        }),
        createPromotable,
        confirm: () => true,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(createPromotable).toHaveBeenCalledWith("1-101-88");
  });

  it("Promotable Version on a folder or site does not create or refresh", async () => {
    const createPromotable = vi.fn();
    const folder = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      {
        item: item({
          id: "7",
          name: "News",
          type: "Folder",
          category: "folder",
          path: "/Sites/Demo/News/",
        }),
        createPromotable,
        confirm: () => true,
      },
    );
    expect(createPromotable).not.toHaveBeenCalled();
    expect(folder.refresh).toBeUndefined();
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const site = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      {
        item: item({
          id: "3",
          name: "Demo",
          type: "site",
          category: "site",
          path: "/Sites/Demo/",
        }),
        createPromotable,
        confirm: () => true,
      },
    );
    expect(createPromotable).not.toHaveBeenCalled();
    expect(site.refresh).toBeUndefined();
    expect(site.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("Promotable Version with no selection or a blank id does not create", async () => {
    const createPromotable = vi.fn();
    const empty = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      { item: null, createPromotable, confirm: () => true },
    );
    expect(createPromotable).not.toHaveBeenCalled();
    expect(empty.refresh).toBeUndefined();
    expect(empty.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);

    const blank = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      { item: item({ id: "  " }), createPromotable, confirm: () => true },
    );
    expect(createPromotable).not.toHaveBeenCalled();
    expect(blank.refresh).toBeUndefined();
    expect(blank.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("Promotable Version HTTP 400, 403, and 409 do not refresh", async () => {
    const cases: Array<[number, string]> = [
      [400, EXPLORER_MSG.ACTION_PROMOTABLE_REJECTED],
      [403, EXPLORER_MSG.ACTION_PROMOTABLE_FORBIDDEN],
      [409, EXPLORER_MSG.ACTION_PROMOTABLE_CONFLICT],
    ];
    for (const [status, messageKey] of cases) {
      const createPromotable = vi.fn().mockRejectedValue({
        status,
        statusText: "no",
        body: { message: "denied" },
      });
      const result = await dispatchAction(
        action({ name: "Edit_PromotableVersion" }),
        { item: item(), createPromotable, confirm: () => true },
      );
      expect(createPromotable).toHaveBeenCalledTimes(1);
      expect(result.refresh).toBeUndefined();
      expect(result.messageKey).toBe(messageKey);
    }
  });

  it("New Copy cancel does not copy", async () => {
    const createCopy = vi.fn();
    const result = await dispatchAction(
      action({ name: "Workflow_NewVersion" }),
      { item: item(), createCopy, confirm: () => false },
    );
    expect(createCopy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("New Copy on two checked rows copies each page and asset and names folders", async () => {
    const order: string[] = [];
    const createCopy = vi.fn(async (id: string) => {
      order.push(`copy:${id}`);
    });
    const onItemCopied = vi.fn(async (copied: { sourceId: string }) => {
      order.push(`shown:${copied.sourceId}`);
    });
    const result = await dispatchAction(action({ name: "Workflow_NewVersion" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({
          id: "7",
          name: "News",
          type: "Folder",
          category: "folder",
          path: "/Sites/Demo/News/",
        }),
        item({
          id: "88",
          name: "Logo",
          type: "percImage",
          category: "asset",
          path: "/Assets/uploads/logo.png",
        }),
      ],
      createCopy,
      onItemCopied,
      confirm: (body) => {
        expect(body).toContain("Create a new copy of 2 selected items");
        expect(body).toContain("Folders in the selection are not copied");
        return true;
      },
    });
    expect(order).toEqual(["copy:42", "shown:42", "copy:88", "shown:88"]);
    expect(createCopy).not.toHaveBeenCalledWith("7");
    expect(result.refresh).toBe(true);
    expect(result.outcome).toBeUndefined();
    expect(result.messageText).toContain("Folders are not copied: News");
    expect(result.messageKey).toBe(EXPLORER_MSG.NEW_COPY_SKIPPED_FOLDERS);
  });

  it("New Copy multi-select cancel copies nothing", async () => {
    const createCopy = vi.fn();
    const onItemCopied = vi.fn();
    const result = await dispatchAction(action({ name: "Workflow_NewVersion" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      createCopy,
      onItemCopied,
      confirm: () => false,
    });
    expect(createCopy).not.toHaveBeenCalled();
    expect(onItemCopied).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
  });

  it("New Copy multi-select without a confirm handler copies nothing (#8765)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const createCopy = vi.fn();
    const onItemCopied = vi.fn();
    const result = await dispatchAction(action({ name: "Workflow_NewVersion" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      createCopy,
      onItemCopied,
    });
    expect(createCopy).not.toHaveBeenCalled();
    expect(onItemCopied).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it("New Copy HTTP 409 on one checked item does not claim the whole selection", async () => {
    const shown: string[] = [];
    const result = await dispatchAction(action({ name: "Workflow_NewVersion" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      createCopy: async (id: string) => {
        if (id === "43") {
          throw { status: 409, statusText: "conflict", body: {} };
        }
      },
      onItemCopied: (copied) => {
        shown.push(copied.sourceId);
      },
      confirm: () => true,
    });
    expect(shown).toEqual(["42"]);
    expect(result.refresh).toBe(true);
    expect(result.outcome).toBeUndefined();
    expect(result.messageText).toContain("About (HTTP 409)");
    expect(result.messageText).toContain("Not every selected item got a new copy");
  });

  it("Promotable Version cancel does not create", async () => {
    const createPromotable = vi.fn();
    const result = await dispatchAction(
      action({ name: "Edit_PromotableVersion" }),
      { item: item(), createPromotable, confirm: () => false },
    );
    expect(createPromotable).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("classifies Publish Now as rest even with demandpublishing URL", () => {
    expect(
      classifyAction(
        action({
          name: "Publish_Now",
          url: "../publisher/demandpublishing",
        }),
      ),
    ).toBe("rest");
  });

  it("Publish Now confirms then publishes", async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const openWindow = vi.fn();
    const result = await dispatchAction(
      action({ name: "Publish_Now", url: "../publisher/demandpublishing" }),
      { item: item(), onPublish, confirm, openWindow },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onPublish).toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("classifies the FastForward EI Publish Now alias as rest", () => {
    expect(
      classifyAction(
        action({
          name: "EI_Publish_Now",
          url: "../publisher/demandpublishing",
        }),
      ),
    ).toBe("rest");
  });

  it("EI Publish Now confirms then publishes without legacy navigation", async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const openWindow = vi.fn();
    const result = await dispatchAction(
      action({
        name: "EI_Publish_Now",
        label: "EI Publish Now",
        url: "../publisher/demandpublishing",
      }),
      { item: item(), onPublish, confirm, openWindow },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(openWindow).not.toHaveBeenCalled();
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("EI Publish Now cancel does not publish or navigate", async () => {
    const onPublish = vi.fn();
    const result = await dispatchAction(
      action({
        name: "EI_Publish_Now",
        url: "../publisher/demandpublishing",
      }),
      { item: item(), onPublish, confirm: () => false },
    );
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("EI Publish Now on a folder confirms then publishes direct children", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/Nested",
        type: "folder",
        leaf: false,
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({
        name: "EI_Publish_Now",
        url: "../publisher/demandpublishing",
      }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirm,
      },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.refresh).toBe(true);
    expect(safeNavigateMock).not.toHaveBeenCalled();
    const urls = vi
      .mocked(global.fetch)
      .mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/page/8"))).toBe(false);
  });

  it("classifies Active Assembly parents and slot actions as rest", () => {
    expect(classifyAction(action({ name: "Item_ActiveAssembly" }))).toBe("rest");
    expect(
      classifyAction(action({ name: "EnterpriseItem_ActiveAssembly" })),
    ).toBe("rest");
    expect(classifyAction(action({ name: "Item_Assembly" }))).toBe("rest");
    expect(classifyAction(action({ name: "Arrange_Remove" }))).toBe("rest");
    expect(classifyAction(action({ name: "Slot_Add" }))).toBe("rest");
    expect(classifyAction(action({ name: "AA_Table_Editor" }))).toBe(
      "client",
    );
  });

  it("finds the parent menu name for a nested template child", () => {
    expect(
      findMenuParentName(
        [
          action({
            name: "Item_ActiveAssembly",
            children: [action({ name: "rffPgGeneric" })],
          }),
        ],
        "rffPgGeneric",
      ),
    ).toBe("Item_ActiveAssembly");
  });

  it("opens the assembly host for Active Assembly without fetching preview", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi.fn();
    const result = await dispatchAction(
      action({ name: "Item_ActiveAssembly" }),
      { item: item(), openWindow, fetchPreview },
    );
    expect(result.kind).toBe("rest");
    expect(fetchPreview).not.toHaveBeenCalled();
    expect(openWindow).toHaveBeenCalledTimes(1);
    const href = String(openWindow.mock.calls[0]?.[0] ?? "");
    expect(href).toContain("entry=assembly");
    expect(href).toContain("contentId=42");
    expect(href).not.toContain("templateId=");
    expect(openWindow.mock.calls[0]?.[1]).toBe("percAssembly_42");
  });

  it("opens the assembly host with a template when the AA child is invoked", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi.fn();
    const result = await dispatchAction(
      action({
        name: "rffPgGeneric",
        url: "../assembler/render?sys_template=7",
      }),
      {
        item: item(),
        parentName: "Item_ActiveAssembly",
        openWindow,
        fetchPreview,
      },
    );
    expect(result.kind).toBe("rest");
    expect(fetchPreview).not.toHaveBeenCalled();
    const href = String(openWindow.mock.calls[0]?.[0] ?? "");
    expect(href).toContain("entry=assembly");
    expect(href).toContain("contentId=42");
    expect(href).toContain("templateId=7");
  });

  it("still opens raw assembler preview for Preview template children", async () => {
    const openWindow = vi.fn();
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const result = await dispatchAction(
      action({
        name: "rffPgGeneric",
        url: "../assembler/render?sys_template=7",
      }),
      {
        item: item(),
        parentName: "Item_Preview",
        openWindow,
        fetchPreview,
      },
    );
    expect(result.kind).toBe("rest");
    expect(fetchPreview).toHaveBeenCalledWith(42, 7);
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain(
      "/assembler/render",
    );
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).not.toContain(
      "entry=assembly",
    );
  });

  it("Publish Now cancel does not publish", async () => {
    const onPublish = vi.fn();
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      onPublish,
      confirm: () => false,
    });
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Publish Now confirms once and publishes each page and asset", async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const folder = item({
      id: "7",
      name: "News",
      path: "/Sites/Demo/News",
      type: "folder",
      leaf: false,
    });
    const asset = item({
      id: "99",
      name: "logo",
      path: "/Assets/logo.png",
      type: "percImageAsset",
    });
    const page = item({ id: "42", name: "Home" });
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: page,
      selectedItems: [page, folder, asset],
      onPublish,
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain("2");
    expect(onPublish).toHaveBeenCalledTimes(2);
    expect(onPublish.mock.calls.map((call) => call[0].id)).toEqual(["42", "99"]);
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(/Folders are not published: News/);
  });

  it("multi-select Publish Now cancel publishes nothing", async () => {
    const onPublish = vi.fn();
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      onPublish,
      confirm: () => false,
    });
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Publish Now reports one HTTP failure without claiming full success", async () => {
    const onPublish = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        throw { status: 409, statusText: "Conflict", body: "locked" };
      }
    });
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onPublish,
      confirm: () => true,
    });
    expect(onPublish).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About \(HTTP 409\)/);
    expect(result.messageText ?? "").not.toMatch(/Home \(HTTP/);
  });

  it("multi-select Publish Now routes non-Error batch failures through the catalog (#7056)", async () => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) =>
          key === EXPLORER_MSG.BATCH_PUBLISH_FAILED
            ? "échec de publication (catalogue)"
            : key,
      };
    try {
      const onPublish = vi.fn(async () => {
        throw "kaput";
      });
      const result = await dispatchAction(action({ name: "Publish_Now" }), {
        item: item(),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        onPublish,
        confirm: () => true,
      });
      expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE);
      expect(result.messageText ?? "").toContain(
        "Home (échec de publication (catalogue))",
      );
    } finally {
      delete (window as unknown as Record<string, unknown>).I18N;
    }
  });

  it("multi-select Publish Now keeps the non-Error batch default byte-identical (#7056)", async () => {
    const onPublish = vi.fn(async () => {
      throw "kaput";
    });
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onPublish,
      confirm: () => true,
    });
    expect(result.messageText ?? "").toContain("Home (publish failed)");
  });

  it("multi-select of only folders does not publish", async () => {
    const onPublish = vi.fn();
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
        item({
          id: "2",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
      ],
      onPublish,
      confirm: () => true,
    });
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText ?? "").toMatch(
      /Folders are not published: Sites, News/,
    );
  });

  it("multi-select Publish Now routes through the BulkPublishDialog (#9850)", async () => {
    const onPublish = vi.fn();
    const confirm = vi.fn();
    const confirmBulkPublish = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const selected = [
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
    ];
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: selected,
      onPublish,
      confirm,
      confirmBulkPublish,
    });
    expect(confirmBulkPublish).toHaveBeenCalledTimes(1);
    expect(confirmBulkPublish.mock.calls[0]?.[0]).toEqual({ items: selected });
    expect(confirm).not.toHaveBeenCalled();
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Publish Now dialog cancel publishes nothing (#9850)", async () => {
    const onPublish = vi.fn();
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onPublish,
      confirmBulkPublish: vi.fn().mockResolvedValue(null),
    });
    expect(onPublish).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Publish Now legacy flow skips a locked row (#9850)", async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onPublish,
      confirm: () => true,
      lookupTakedownLock: (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    });
    expect(onPublish).toHaveBeenCalledTimes(1);
    expect(onPublish.mock.calls[0]?.[0].id).toBe("42");
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About \(Checked out to Editor2\)/);
  });

  it("Publish Now on a folder confirms then publishes direct page and asset children", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain(
      "Publish the items in this folder",
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(/Folders are not published: Nested/);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/resource/99"))).toBe(true);
    expect(urls.some((url) => url.includes("/publish/page/8"))).toBe(false);
  });

  it("Publish Now is blocked with a clear message when checked out to another user (#9876)", async () => {
    const onPublish = vi.fn();
    const confirm = vi.fn();
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({ name: "Home" }),
      onPublish,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "Editor2",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBeUndefined();
    expect(confirm).not.toHaveBeenCalled();
    expect(onPublish).not.toHaveBeenCalled();
  });

  it("Publish Now proceeds when checked out to me, incl. case-only difference (#9876)", async () => {
    for (const checkOutUser of ["Admin", "admin"]) {
      const onPublish = vi.fn().mockResolvedValue(undefined);
      const confirm = vi.fn().mockReturnValue(true);
      const result = await dispatchAction(action({ name: "Publish_Now" }), {
        item: item(),
        onPublish,
        confirm,
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "page",
            checkOutUser,
            currentUser: "Admin",
          }),
      });
      expect(result.kind).toBe("rest");
      expect(result.refresh).toBe(true);
      expect(confirm).toHaveBeenCalled();
      expect(onPublish).toHaveBeenCalled();
    }
  });

  it("Publish Now proceeds when the checkout lock lookup fails (#9876)", async () => {
    const onPublish = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item(),
      onPublish,
      confirm,
      lookupTakedownLock: () => Promise.reject(new Error("HTTP 403")),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onPublish).toHaveBeenCalled();
  });

  it("folder Publish Now names a locked child, skips it, and publishes the rest (#9876)", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/Nested",
        type: "folder",
        leaf: false,
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm,
      lookupTakedownLock: (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "42" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toContain("Home (Checked out to Editor2)");
    expect(result.messageText ?? "").toMatch(/Folders are not published: Nested/);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/publish/page/42"))).toBe(false);
    expect(urls.some((url) => url.includes("/publish/page/43"))).toBe(true);
  });

  it("folder Publish Now cancel lists nothing and publishes nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => false,
    });
    expect(findChildren).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("folder Publish Now preflight failure does not refresh", async () => {
    findChildren.mockResolvedValue([item({ id: "42", name: "Home" })]);
    // Fresh Response per call: the folder lock preflight (#9876) reads the
    // checkout-owner fetch before the publish fetch for the same child.
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify({ status: "FORBIDDEN" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => true,
    });
    expect(result.refresh).toBe(false);
    expect(result.messageText ?? "").toMatch(/FORBIDDEN/);
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_BATCH_INCOMPLETE);
  });

  it("empty folder Publish Now does not pretend a job started", async () => {
    findChildren.mockResolvedValue([]);
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Publish_Now" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBe(EXPLORER_MSG.PUBLISH_FOLDER_EMPTY);
  });

  it("classifies Check Out and Check In as rest", () => {
    expect(classifyAction(action({ name: "Check_Out" }))).toBe("rest");
    expect(classifyAction(action({ name: "Check_In" }))).toBe("rest");
  });

  it("Check Out calls workflow checkOut and refreshes", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: item(),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(result.refreshCheckoutOwner).toBe(true);
    expect(checkOut).toHaveBeenCalledWith("42");
  });

  it("Check Out on a folder asks for a content item", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: item({
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
        leaf: false,
      }),
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(checkOut).not.toHaveBeenCalled();
  });

  it("multi-select Check Out confirms once and skips folders (#4835)", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const page = item({ id: "42", name: "Home" });
    const asset = item({
      id: "44",
      name: "Logo",
      type: "percImageAsset",
      category: "asset",
    });
    const folder = item({
      id: "7",
      name: "News",
      type: "folder",
      category: "folder",
    });
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: page,
      selectedItems: [page, folder, asset],
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toMatch(
      /Check out 2 selected items/i,
    );
    expect(checkOut).toHaveBeenCalledTimes(2);
    expect(checkOut).toHaveBeenNthCalledWith(1, "42");
    expect(checkOut).toHaveBeenNthCalledWith(2, "44");
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not checked out: News/i);
  });

  it("multi-select Check Out cancel checks out nothing (#4835)", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      confirm: () => false,
    });
    expect(checkOut).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Check Out names HTTP 409 and still checks out the other item (#4835)", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockImplementation(async (id: string) => {
        if (id === "43") {
          throw { status: 409, statusText: "Conflict", body: {} };
        }
      });
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      confirm: () => true,
    });
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.CHECKOUT_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/About \(HTTP 409\)/i);
    expect(result.messageText).toMatch(
      /Not every selected item was checked out/i,
    );
    expect(checkOut).toHaveBeenCalledTimes(2);
  });

  it("multi-select of only folders does not check out (#4835)", async () => {
    const checkOut = vi
      .spyOn(itemWorkflowApi, "checkOutItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_Out" }), {
      item: item({ id: "7", type: "folder", category: "folder", name: "News" }),
      selectedItems: [
        item({ id: "7", type: "folder", category: "folder", name: "News" }),
        item({ id: "8", type: "folder", category: "folder", name: "Blog" }),
      ],
      confirm: () => true,
    });
    expect(checkOut).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toMatch(/Folders are not checked out/i);
  });

  it("Check Out maps HTTP 403/409", async () => {
    vi.spyOn(itemWorkflowApi, "checkOutItem")
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
    const forbidden = await dispatchAction(action({ name: "Check_Out" }), {
      item: item(),
    });
    expect(forbidden.messageKey).toBe(EXPLORER_MSG.CHECKOUT_FORBIDDEN);
    const conflict = await dispatchAction(action({ name: "Check_Out" }), {
      item: item(),
    });
    expect(conflict.messageKey).toBe(EXPLORER_MSG.CHECKOUT_CONFLICT);
  });

  it("multi-select Check In confirms once and skips folders (#4872)", async () => {
    const checkIn = vi
      .spyOn(itemWorkflowApi, "checkInItem")
      .mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const page = item({ id: "42", name: "Home" });
    const asset = item({
      id: "44",
      name: "Logo",
      type: "percImageAsset",
      category: "asset",
    });
    const folder = item({
      id: "7",
      name: "News",
      type: "folder",
      category: "folder",
    });
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const promptCheckinComment = vi.fn();
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: page,
      selectedItems: [page, folder, asset],
      confirm,
      promptCheckinComment,
    });
    expect(promptCheckinComment).not.toHaveBeenCalled();
    expect(editorCheckin).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toMatch(
      /Check in 2 selected items/i,
    );
    expect(checkIn).toHaveBeenCalledTimes(2);
    expect(checkIn).toHaveBeenNthCalledWith(1, "42");
    expect(checkIn).toHaveBeenNthCalledWith(2, "44");
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not checked in: News/i);
  });

  it("multi-select Check In cancel checks in nothing (#4872)", async () => {
    const checkIn = vi
      .spyOn(itemWorkflowApi, "checkInItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      confirm: () => false,
    });
    expect(checkIn).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Check In names HTTP 409 and still checks in the other item (#4872)", async () => {
    const checkIn = vi
      .spyOn(itemWorkflowApi, "checkInItem")
      .mockImplementation(async (id: string) => {
        if (id === "43") {
          throw { status: 409, statusText: "Conflict", body: {} };
        }
      });
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      confirm: () => true,
    });
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.CHECKIN_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/About \(HTTP 409\)/i);
    expect(result.messageText).toMatch(
      /Not every selected item was checked in/i,
    );
    expect(checkIn).toHaveBeenCalledTimes(2);
  });

  it("multi-select of only folders does not check in (#4872)", async () => {
    const checkIn = vi
      .spyOn(itemWorkflowApi, "checkInItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item({ id: "7", type: "folder", category: "folder", name: "News" }),
      selectedItems: [
        item({ id: "7", type: "folder", category: "folder", name: "News" }),
        item({ id: "8", type: "folder", category: "folder", name: "Blog" }),
      ],
      confirm: () => true,
    });
    expect(checkIn).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toMatch(/Folders are not checked in/i);
  });

  it("Check In prompts then uses the editor check-in with a trimmed comment (#5199)", async () => {
    const workflowCheckIn = vi
      .spyOn(itemWorkflowApi, "checkInItem")
      .mockResolvedValue(undefined);
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      promptCheckinComment: async () => "  shipped copy  ",
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(result.refreshCheckoutOwner).toBe(true);
    expect(editorCheckin).toHaveBeenCalledWith("42", "shipped copy");
    expect(workflowCheckIn).not.toHaveBeenCalled();
  });

  it("blank Check In comment still checks in without a comment (#5199)", async () => {
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item({
        id: "44",
        name: "Logo",
        type: "percImageAsset",
        category: "asset",
      }),
      promptCheckinComment: () => "   ",
    });
    expect(result.refresh).toBe(true);
    expect(editorCheckin).toHaveBeenCalledWith("44", undefined);
  });

  it("Check In cancel does not check in or send the comment (#5199)", async () => {
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      promptCheckinComment: () => null,
    });
    expect(editorCheckin).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.refreshCheckoutOwner).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
  });

  it("Check In without a prompt handler cancels without a native prompt (#8765)", async () => {
    const nativePrompt = vi.spyOn(window, "prompt").mockReturnValue("note");
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
    });
    expect(editorCheckin).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(nativePrompt).not.toHaveBeenCalled();
  });

  it("a folder selection does not prompt or check in (#5199)", async () => {
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockResolvedValue(undefined);
    const promptCheckinComment = vi.fn();
    const result = await dispatchAction(action({ name: "Check_In" }), {
      item: item({ id: "7", type: "folder", category: "folder", name: "News" }),
      promptCheckinComment,
    });
    expect(promptCheckinComment).not.toHaveBeenCalled();
    expect(editorCheckin).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });

  it("Check In HTTP 400, 403, and 409 do not claim success (#5199)", async () => {
    const editorCheckin = vi
      .spyOn(itemFieldsApi, "checkinEditorItem")
      .mockRejectedValueOnce({ status: 400, statusText: "Bad Request", body: {} })
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
    const rejected = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      promptCheckinComment: () => "note",
    });
    expect(rejected.messageKey).toBe(EXPLORER_MSG.CHECKIN_REJECTED);
    expect(rejected.refresh).toBeUndefined();
    expect(rejected.refreshCheckoutOwner).toBeUndefined();
    expect(rejected.outcome).toBeUndefined();
    const forbidden = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      promptCheckinComment: () => "",
    });
    expect(forbidden.messageKey).toBe(EXPLORER_MSG.CHECKIN_FORBIDDEN);
    expect(forbidden.refreshCheckoutOwner).toBeUndefined();
    const conflict = await dispatchAction(action({ name: "Check_In" }), {
      item: item(),
      promptCheckinComment: () => "note",
    });
    expect(conflict.messageKey).toBe(EXPLORER_MSG.CHECKIN_CONFLICT);
    expect(conflict.refresh).toBeUndefined();
    expect(editorCheckin).toHaveBeenCalledTimes(3);
  });

  it("multi-select Force Check-in confirms once and skips folders (#4873)", async () => {
    const force = vi
      .spyOn(itemWorkflowApi, "forceCheckInItem")
      .mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const page = item({ id: "42", name: "Home" });
    const asset = item({
      id: "44",
      name: "Logo",
      type: "percImageAsset",
      category: "asset",
    });
    const folder = item({
      id: "7",
      name: "News",
      type: "folder",
      category: "folder",
    });
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: page,
      selectedItems: [page, folder, asset],
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toMatch(
      /Force check-in 2 selected items/i,
    );
    expect(force).toHaveBeenCalledTimes(2);
    expect(force).toHaveBeenNthCalledWith(1, "42");
    expect(force).toHaveBeenNthCalledWith(2, "44");
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not force checked in: News/i);
  });

  it("multi-select Force Check-in cancel force-checks-in nothing (#4873)", async () => {
    const force = vi
      .spyOn(itemWorkflowApi, "forceCheckInItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      confirm: () => false,
    });
    expect(force).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Force Check-in names HTTP 409 and still force-checks-in the other item (#4873)", async () => {
    const force = vi
      .spyOn(itemWorkflowApi, "forceCheckInItem")
      .mockImplementation(async (id: string) => {
        if (id === "43") {
          throw { status: 409, statusText: "Conflict", body: {} };
        }
      });
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      confirm: () => true,
    });
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.FORCE_CHECKIN_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/About \(HTTP 409\)/i);
    expect(result.messageText).toMatch(
      /Not every selected item was force checked in/i,
    );
    expect(force).toHaveBeenCalledTimes(2);
  });

  it("multi-select of only folders does not force check in (#4873)", async () => {
    const force = vi
      .spyOn(itemWorkflowApi, "forceCheckInItem")
      .mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item({ id: "7", type: "folder", category: "folder", name: "News" }),
      selectedItems: [
        item({ id: "7", type: "folder", category: "folder", name: "News" }),
        item({ id: "8", type: "folder", category: "folder", name: "Blog" }),
      ],
      confirm: () => true,
    });
    expect(force).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toMatch(/Folders are not force checked in/i);
  });

  it("classifies Force Check-in as rest", () => {
    expect(classifyAction(action({ name: "Force_Checkin" }))).toBe("rest");
  });

  it("Force Check-in confirms then refreshes", async () => {
    const onForceCheckin = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      onForceCheckin,
      confirm,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onForceCheckin).toHaveBeenCalled();
  });

  it("Force Check-in cancel does not call REST", async () => {
    const onForceCheckin = vi.fn();
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      onForceCheckin,
      confirm: () => false,
    });
    expect(onForceCheckin).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Force Check-in on a folder asks for a content item", async () => {
    const onForceCheckin = vi.fn();
    const result = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item({
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
        leaf: false,
      }),
      onForceCheckin,
      confirm: () => true,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onForceCheckin).not.toHaveBeenCalled();
  });

  it("Force Check-in maps HTTP 403/404/409", async () => {
    const onForceCheckin = vi
      .fn()
      .mockRejectedValueOnce({ status: 403, statusText: "Forbidden", body: {} })
      .mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: {} })
      .mockRejectedValueOnce({ status: 409, statusText: "Conflict", body: {} });
    const forbidden = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      onForceCheckin,
      confirm: () => true,
    });
    expect(forbidden.messageKey).toBe(EXPLORER_MSG.FORCE_CHECKIN_FORBIDDEN);
    const missing = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      onForceCheckin,
      confirm: () => true,
    });
    expect(missing.messageKey).toBe(EXPLORER_MSG.FORCE_CHECKIN_NOT_FOUND);
    const notOut = await dispatchAction(action({ name: "Force_Checkin" }), {
      item: item(),
      onForceCheckin,
      confirm: () => true,
    });
    expect(notOut.messageKey).toBe(EXPLORER_MSG.FORCE_CHECKIN_NOT_CHECKED_OUT);
  });

  it("classifies Take Down as rest", () => {
    expect(classifyAction(action({ name: "Take_Down" }))).toBe("rest");
    expect(classifyAction(action({ name: "unpublish" }))).toBe("rest");
  });

  it("Take Down confirms then unpublishes", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ArrayList: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toMatch(/Take down/i);
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down cancel does not unpublish", async () => {
    const onTakedown = vi.fn();
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm: () => false,
    });
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Take Down is blocked with a clear message when checked out to another user (#7879)", async () => {
    const onTakedown = vi.fn();
    const confirm = vi.fn();
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item({ name: "Home" }),
      onTakedown,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "Editor2",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBeUndefined();
    expect(confirm).not.toHaveBeenCalled();
    expect(onTakedown).not.toHaveBeenCalled();
  });

  it("Take Down proceeds when checked out to me (#7879)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ArrayList: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "Admin",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down proceeds when the checkout differs only by case (#7879)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ArrayList: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "admin",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down proceeds when the lock lookup fails (#7879)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ArrayList: [] }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
      lookupTakedownLock: () => Promise.reject(new Error("HTTP 403")),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onTakedown).toHaveBeenCalled();
  });

  it("bulk Take Down names a locked row and still takes down the rest (#7903)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item({ id: "42", name: "Home" }),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onTakedown,
      confirm,
      lookupTakedownLock: (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_BATCH_INCOMPLETE);
    expect(result.messageText).toContain("About");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBe(true);
    expect(onTakedown).toHaveBeenCalledTimes(1);
    expect(onTakedown.mock.calls[0]?.[0]).toMatchObject({ id: "42" });
  });

  it("bulk Stage names a locked row and still stages the rest (#7907)", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ id: "42", name: "Home" }),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onStage,
      confirm,
      lookupTakedownLock: (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_BATCH_INCOMPLETE);
    expect(result.messageText).toContain("About");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBe(true);
    expect(onStage).toHaveBeenCalledTimes(1);
    expect(onStage.mock.calls[0]?.[0]).toMatchObject({ id: "42" });
  });

  it("bulk Remove from Staging names a locked row and still removes the rest (#7907)", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        onRemoveFromStaging,
        confirm,
        lookupTakedownLock: (id: string) =>
          Promise.resolve({
            itemName: id,
            checkOutUser: id === "43" ? "Editor2" : "",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_BATCH_INCOMPLETE);
    expect(result.messageText).toContain("About");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBe(true);
    expect(onRemoveFromStaging).toHaveBeenCalledTimes(1);
    expect(onRemoveFromStaging.mock.calls[0]?.[0]).toMatchObject({ id: "42" });
  });

  it("Stage is blocked with a clear message when checked out to another user (#7891)", async () => {
    const onStage = vi.fn();
    const confirm = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ name: "Home" }),
      onStage,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "Editor2",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBeUndefined();
    expect(confirm).not.toHaveBeenCalled();
    expect(onStage).not.toHaveBeenCalled();
  });

  it("Stage proceeds when checked out to me (#7891)", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "Admin",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onStage).toHaveBeenCalled();
  });

  it("Stage proceeds when the checkout differs only by case (#7891)", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "admin",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onStage).toHaveBeenCalled();
  });

  it("Stage proceeds when the lock lookup fails (#7891)", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm,
      lookupTakedownLock: () => Promise.reject(new Error("HTTP 403")),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onStage).toHaveBeenCalled();
  });

  it("Remove from Staging is blocked with a clear message when checked out to another user (#7891)", async () => {
    const onRemoveFromStaging = vi.fn();
    const confirm = vi.fn();
    const result = await dispatchAction(
      action({ name: "Remove_From_Staging" }),
      {
        item: item({ name: "Home" }),
        onRemoveFromStaging,
        confirm,
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "Home",
            checkOutUser: "Editor2",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBeUndefined();
    expect(confirm).not.toHaveBeenCalled();
    expect(onRemoveFromStaging).not.toHaveBeenCalled();
  });

  it("Remove from Staging proceeds when checked out to me (#7891)", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_From_Staging" }),
      {
        item: item(),
        onRemoveFromStaging,
        confirm,
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "page",
            checkOutUser: "Admin",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onRemoveFromStaging).toHaveBeenCalled();
  });

  it("Remove from Staging proceeds when the checkout differs only by case (#7891)", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_From_Staging" }),
      {
        item: item(),
        onRemoveFromStaging,
        confirm,
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "page",
            checkOutUser: "admin",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onRemoveFromStaging).toHaveBeenCalled();
  });

  it("Remove from Staging proceeds when the lock lookup fails (#7891)", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_From_Staging" }),
      {
        item: item(),
        onRemoveFromStaging,
        confirm,
        lookupTakedownLock: () => Promise.reject(new Error("HTTP 403")),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalled();
    expect(onRemoveFromStaging).toHaveBeenCalled();
  });

  it("Take Down maps HTTP 403/404/409 to a named failure without refresh (#5630)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    for (const status of [403, 404, 409]) {
      const onTakedown = vi.fn().mockRejectedValueOnce({ status, body: {} });
      const result = await dispatchAction(action({ name: "Take_Down" }), {
        item: item({ name: "Home" }),
        onTakedown,
        confirm: () => true,
      });
      expect(result.kind).toBe("rest");
      expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_FAILED);
      expect(result.messageText).toContain("Home");
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
      expect(onTakedown).toHaveBeenCalled();
    }
  });

  it("Take Down maps HTTP 400 to a named failure without refresh (#5942)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const onTakedown = vi.fn().mockRejectedValueOnce({ status: 400, body: {} });
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item({ name: "Home" }),
      onTakedown,
      confirm: () => true,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_FAILED);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("HTTP 400");
    expect(result.refresh).toBeUndefined();
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down rethrows non-HTTP failures (#5630)", async () => {
    const onTakedown = vi.fn().mockRejectedValueOnce(new Error("boom"));
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    await expect(
      dispatchAction(action({ name: "Take_Down" }), {
        item: item(),
        onTakedown,
        confirm: () => true,
      }),
    ).rejects.toThrow("boom");
  });

  it("Stage maps HTTP 403/404/409 to a named failure without refresh (#5631)", async () => {
    for (const status of [403, 404, 409]) {
      const onStage = vi.fn().mockRejectedValueOnce({ status, body: {} });
      const result = await dispatchAction(action({ name: "Stage" }), {
        item: item({ name: "Home" }),
        onStage,
        confirm: () => true,
      });
      expect(result.kind).toBe("rest");
      expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_FAILED);
      expect(result.messageText).toContain("Home");
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
      expect(onStage).toHaveBeenCalled();
    }
  });

  it("Stage maps HTTP 400 to a named failure without refresh (#5943)", async () => {
    const onStage = vi.fn().mockRejectedValueOnce({ status: 400, body: {} });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ name: "Home" }),
      onStage,
      confirm: () => true,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_FAILED);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("HTTP 400");
    expect(result.refresh).toBeUndefined();
    expect(onStage).toHaveBeenCalled();
  });

  it("Stage rethrows non-HTTP failures (#5631)", async () => {
    const onStage = vi.fn().mockRejectedValueOnce(new Error("boom"));
    await expect(
      dispatchAction(action({ name: "Stage" }), {
        item: item(),
        onStage,
        confirm: () => true,
      }),
    ).rejects.toThrow("boom");
  });

  it("Remove from Staging maps HTTP 403/404/409 to a named failure without refresh (#5631)", async () => {
    for (const status of [403, 404, 409]) {
      const onRemoveFromStaging = vi
        .fn()
        .mockRejectedValueOnce({ status, body: {} });
      const result = await dispatchAction(
        action({ name: "Remove_From_Staging" }),
        {
          item: item({ name: "Home" }),
          onRemoveFromStaging,
          confirm: () => true,
        },
      );
      expect(result.kind).toBe("rest");
      expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_FAILED);
      expect(result.messageText).toContain("Home");
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
      expect(onRemoveFromStaging).toHaveBeenCalled();
    }
  });

  it("Remove from Staging maps HTTP 400 to a named failure without refresh (#5943)", async () => {
    const onRemoveFromStaging = vi
      .fn()
      .mockRejectedValueOnce({ status: 400, body: {} });
    const result = await dispatchAction(
      action({ name: "Remove_From_Staging" }),
      {
        item: item({ name: "Home" }),
        onRemoveFromStaging,
        confirm: () => true,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_FAILED);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("HTTP 400");
    expect(result.refresh).toBeUndefined();
    expect(onRemoveFromStaging).toHaveBeenCalled();
  });

  it("Remove from Staging rethrows non-HTTP failures (#5631)", async () => {
    const onRemoveFromStaging = vi
      .fn()
      .mockRejectedValueOnce(new Error("boom"));
    await expect(
      dispatchAction(action({ name: "Remove_From_Staging" }), {
        item: item(),
        onRemoveFromStaging,
        confirm: () => true,
      }),
    ).rejects.toThrow("boom");
  });

  it("Take Down on a Sites folder asks for a content item", async () => {
    const onTakedown = vi.fn();
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item({
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
        leaf: false,
      }),
      onTakedown,
      confirm: () => true,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onTakedown).not.toHaveBeenCalled();
  });

  it("Take Down confirm lists linked page paths", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ArrayList: [{ pagePath: "/Sites/Demo/Home" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "",
          currentUser: "Admin",
        }),
    });
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain(
      "/Sites/Demo/Home",
    );
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down prefers the accessible dialog and passes linked paths (#6996)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirmTakedown = vi.fn().mockResolvedValue(true);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          ArrayList: [{ pagePath: "/Sites/Demo/Home" }],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirm,
      confirmTakedown,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "page",
          checkOutUser: "",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirmTakedown).toHaveBeenCalledTimes(1);
    expect(confirmTakedown.mock.calls[0]?.[0].items).toHaveLength(1);
    expect(confirmTakedown.mock.calls[0]?.[0].linkedPaths).toContain(
      "/Sites/Demo/Home",
    );
    expect(confirm).not.toHaveBeenCalled();
    expect(onTakedown).toHaveBeenCalled();
  });

  it("Take Down dialog cancel takes nothing down (#6996)", async () => {
    const onTakedown = vi.fn();
    const confirmTakedown = vi.fn().mockResolvedValue(false);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("[]", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      onTakedown,
      confirmTakedown,
    });
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Take Down prefers the accessible dialog (#6996)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirmTakedown = vi.fn().mockResolvedValue(true);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item(),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onTakedown,
      confirm,
      confirmTakedown,
    });
    expect(result.kind).toBe("rest");
    expect(confirmTakedown).toHaveBeenCalledTimes(1);
    expect(confirmTakedown.mock.calls[0]?.[0].items).toHaveLength(2);
    expect(confirm).not.toHaveBeenCalled();
    expect(onTakedown).toHaveBeenCalledTimes(2);
  });

  it("multi-select Take Down uses the bulk dialog hook when provided (#7741)", async () => {
    const onTakedown = vi.fn();
    const confirmTakedown = vi.fn();
    const confirm = vi.fn();
    const confirmBulkTakedown = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const selected = [
      item(),
      item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
    ];
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: selected,
      onTakedown,
      confirm,
      confirmTakedown,
      confirmBulkTakedown,
    });
    expect(confirmBulkTakedown).toHaveBeenCalledTimes(1);
    expect(confirmBulkTakedown.mock.calls[0]?.[0]).toEqual({
      items: selected,
    });
    expect(confirmTakedown).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Take Down dialog cancel takes nothing down (#7741)", async () => {
    const onTakedown = vi.fn();
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item(),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onTakedown,
      confirmBulkTakedown: vi.fn().mockResolvedValue(null),
    });
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Take Down forwards skipped folders to the confirm (#7640)", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirmTakedown = vi.fn().mockResolvedValue(true);
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item(),
        item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
      ],
      onTakedown,
      confirmTakedown,
    });
    expect(result.kind).toBe("rest");
    expect(confirmTakedown).toHaveBeenCalledTimes(1);
    expect(confirmTakedown.mock.calls[0]?.[0].items).toHaveLength(1);
    expect(confirmTakedown.mock.calls[0]?.[0].skippedFolders).toEqual([
      "News",
    ]);
    expect(onTakedown).toHaveBeenCalledTimes(1);
  });

  it("multi-select Take Down confirms once and unpublishes each page and asset", async () => {
    const onTakedown = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const folder = item({
      id: "7",
      name: "News",
      path: "/Sites/Demo/News",
      type: "folder",
      leaf: false,
    });
    const asset = item({
      id: "99",
      name: "logo",
      path: "/Assets/logo.png",
      type: "percImageAsset",
    });
    const page = item({ id: "42", name: "Home" });
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: page,
      selectedItems: [page, folder, asset],
      onTakedown,
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain("2");
    expect(onTakedown).toHaveBeenCalledTimes(2);
    expect(onTakedown.mock.calls.map((call) => call[0].id)).toEqual([
      "42",
      "99",
    ]);
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(/Folders are not taken down: News/);
  });

  it("multi-select Take Down cancel takes down nothing", async () => {
    const onTakedown = vi.fn();
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      onTakedown,
      confirm: () => false,
    });
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Take Down reports one HTTP failure without claiming full success", async () => {
    const onTakedown = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        throw { status: 403, statusText: "Forbidden", body: "denied" };
      }
    });
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onTakedown,
      confirm: () => true,
    });
    expect(onTakedown).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About \(HTTP 403\)/);
    expect(result.messageText ?? "").not.toMatch(/Home \(HTTP/);
  });

  it("multi-select Take Down routes non-Error batch failures through the catalog (#7056)", async () => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N =
      {
        message: (key: string) =>
          key === EXPLORER_MSG.BATCH_TAKEDOWN_FAILED
            ? "échec du retrait (catalogue)"
            : key,
      };
    try {
      const onTakedown = vi.fn(async () => {
        throw "kaput";
      });
      const result = await dispatchAction(action({ name: "Take_Down" }), {
        item: item(),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        onTakedown,
        confirm: () => true,
      });
      expect(result.messageKey).toBe(EXPLORER_MSG.TAKEDOWN_BATCH_INCOMPLETE);
      expect(result.messageText ?? "").toContain(
        "Home (échec du retrait (catalogue))",
      );
    } finally {
      delete (window as unknown as Record<string, unknown>).I18N;
    }
  });

  it("multi-select Take Down keeps the non-Error batch default byte-identical (#7056)", async () => {
    const onTakedown = vi.fn(async () => {
      throw "kaput";
    });
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onTakedown,
      confirm: () => true,
    });
    expect(result.messageText ?? "").toContain("Home (takedown failed)");
  });

  it("multi-select of only folders does not take down", async () => {
    const onTakedown = vi.fn();
    const result = await dispatchAction(action({ name: "Take_Down" }), {
      item: item(),
      selectedItems: [
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
        item({
          id: "2",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
      ],
      onTakedown,
      confirm: () => true,
    });
    expect(onTakedown).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText ?? "").toMatch(
      /Folders are not taken down: Sites, News/,
    );
  });

  it("classifies Stage and Remove from Staging as rest", () => {
    expect(classifyAction(action({ name: "Stage" }))).toBe("rest");
    expect(classifyAction(action({ name: "Remove_from_Staging" }))).toBe(
      "rest",
    );
    expect(classifyAction(action({ name: "unstage" }))).toBe("rest");
  });

  it("Stage confirms then stages", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalledWith(EXPLORER_MSG.CONFIRM_STAGE);
    expect(onStage).toHaveBeenCalled();
  });

  it("Stage cancel does not stage", async () => {
    const onStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm: () => false,
    });
    expect(onStage).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select Stage confirms once and stages each page and asset", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const folder = item({
      id: "7",
      name: "News",
      path: "/Sites/Demo/News",
      type: "folder",
      leaf: false,
    });
    const asset = item({
      id: "99",
      name: "logo",
      path: "/Assets/logo.png",
      type: "percImageAsset",
    });
    const page = item({ id: "42", name: "Home" });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: page,
      selectedItems: [page, folder, asset],
      onStage,
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain("2");
    expect(onStage).toHaveBeenCalledTimes(2);
    expect(onStage.mock.calls.map((call) => call[0].id)).toEqual(["42", "99"]);
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(/Folders are not staged: News/);
  });

  it("multi-select Stage cancel stages nothing", async () => {
    const onStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
      onStage,
      confirm: () => false,
    });
    expect(onStage).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Stage reports one HTTP failure without claiming full success", async () => {
    const onStage = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        throw { status: 409, statusText: "Conflict", body: "locked" };
      }
    });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onStage,
      confirm: () => true,
    });
    expect(onStage).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About \(HTTP 409\)/);
    expect(result.messageText ?? "").not.toMatch(/Home \(HTTP/);
  });

  it("multi-select Stage fallback names a non-Error row failure with catalog copy (#7894)", async () => {
    const onStage = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        // Non-Error, non-ApiError throw: the fallback reports the
        // BULK_STAGE_FAILED catalog text instead of bare English.
        throw "boom";
      }
    });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onStage,
      confirm: () => true,
    });
    expect(onStage).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About/);
    expect(result.messageText ?? "").toContain(
      message(EXPLORER_MSG.BULK_STAGE_FAILED),
    );
  });

  it("multi-select of only folders does not stage", async () => {
    const onStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      selectedItems: [
        item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
        item({
          id: "2",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
      ],
      onStage,
      confirm: () => true,
    });
    expect(onStage).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText ?? "").toMatch(/Folders are not staged: Sites, News/);
  });

  it("multi-select Stage uses the bulk dialog hook when provided (#6469)", async () => {
    const onStage = vi.fn();
    const confirm = vi.fn();
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const selected = [
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ];
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ id: "42", name: "Home" }),
      selectedItems: selected,
      onStage,
      confirm,
      confirmBulkStage,
    });
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "stage",
      items: selected,
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(onStage).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Stage dialog cancel runs nothing and keeps no banner (#6469)", async () => {
    const onStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ id: "42", name: "Home" }),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About" }),
      ],
      onStage,
      confirmBulkStage: vi.fn().mockResolvedValue(null),
    });
    expect(onStage).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Remove from Staging uses the bulk dialog hook (#6469)", async () => {
    const onRemove = vi.fn();
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: false });
    const selected = [
      item({ id: "42", name: "Home" }),
      item({ id: "43", name: "About" }),
    ];
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: selected,
        onRemoveFromStaging: onRemove,
        confirmBulkStage,
      },
    );
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "unstage",
      items: selected,
    });
    expect(onRemove).not.toHaveBeenCalled();
    expect(result.refresh).toBe(false);
    expect(result.messageText).toBeUndefined();
  });

  it("single Stage uses the bulk dialog hook when provided (#6530)", async () => {
    const confirm = vi.fn();
    const fetchSpy = vi.spyOn(global, "fetch");
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const single = item({ id: "42", name: "Home" });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: single,
      confirm,
      confirmBulkStage,
      // Lock guard (#7891) passes through: nothing checked out.
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "",
          currentUser: "Admin",
        }),
    });
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "stage",
      items: [single],
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("single Stage dialog cancel stages nothing (#6530)", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({ id: "42", name: "Home" }),
      confirmBulkStage: vi.fn().mockResolvedValue(null),
      // Lock guard (#7891) passes through: nothing checked out.
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "",
          currentUser: "Admin",
        }),
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("single Stage with an onStage hook keeps the legacy confirm flow (#6530)", async () => {
    const onStage = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const confirmBulkStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item(),
      onStage,
      confirm,
      confirmBulkStage,
    });
    expect(confirmBulkStage).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledWith(EXPLORER_MSG.CONFIRM_STAGE);
    expect(onStage).toHaveBeenCalled();
    expect(result.refresh).toBe(true);
  });

  it("single Stage on a template opens the bulk confirm like any item (#6580 reversal)", async () => {
    const confirm = vi.fn().mockReturnValue(true);
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
        id: "77",
      }),
      confirm,
      confirmBulkStage,
    });
    expect(confirmBulkStage).toHaveBeenCalledWith({
      mode: "stage",
      items: [
        expect.objectContaining({ id: "77", name: "page" }),
      ],
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
  });

  it("single Remove from Staging uses the bulk dialog hook (#6530)", async () => {
    const confirm = vi.fn();
    const fetchSpy = vi.spyOn(global, "fetch");
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const single = item({ id: "42", name: "Home" });
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: single,
        confirm,
        confirmBulkStage,
        // Lock guard (#7891) passes through: nothing checked out.
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "Home",
            checkOutUser: "",
            currentUser: "Admin",
          }),
      },
    );
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "unstage",
      items: [single],
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("single Remove from Staging dialog cancel removes nothing (#6530)", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({ id: "42", name: "Home" }),
        confirmBulkStage: vi.fn().mockResolvedValue(null),
        // Lock guard (#7891) passes through: nothing checked out.
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "Home",
            checkOutUser: "",
            currentUser: "Admin",
          }),
      },
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("Stage on a folder opens the bulk dialog with direct children (#6530)", async () => {
    const children = [
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ];
    findChildren.mockResolvedValue(children);
    const fetchSpy = vi.spyOn(global, "fetch");
    const confirm = vi.fn();
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm,
      confirmBulkStage,
    });
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "stage",
      items: children,
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("Stage on an empty folder keeps the empty message without the dialog (#6530)", async () => {
    findChildren.mockResolvedValue([]);
    const confirmBulkStage = vi.fn();
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirmBulkStage,
    });
    expect(confirmBulkStage).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_FOLDER_EMPTY);
  });

  it("Stage on a folder dialog cancel stages nothing (#6530)", async () => {
    findChildren.mockResolvedValue([item({ id: "42", name: "Home" })]);
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirmBulkStage: vi.fn().mockResolvedValue(null),
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("Remove from Staging on a folder opens the bulk dialog with direct children (#6530)", async () => {
    const children = [
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
    ];
    findChildren.mockResolvedValue(children);
    const fetchSpy = vi.spyOn(global, "fetch");
    const confirm = vi.fn();
    const confirmBulkStage = vi
      .fn()
      .mockResolvedValue({ ran: true, refresh: true });
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirm,
        confirmBulkStage,
      },
    );
    expect(confirmBulkStage).toHaveBeenCalledTimes(1);
    expect(confirmBulkStage.mock.calls[0]?.[0]).toEqual({
      mode: "unstage",
      items: children,
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
  });

  it("Remove from Staging on an empty folder keeps the empty message (#6530)", async () => {
    findChildren.mockResolvedValue([]);
    const confirmBulkStage = vi.fn();
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirmBulkStage,
      },
    );
    expect(confirmBulkStage).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY);
  });

  it("Stage on a folder confirms then stages direct page and asset children", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm,
    });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain(
      "Stage the items in this folder",
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(/Folders are not staged: Nested/);
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/page/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/resource/staging/99"))).toBe(true);
    expect(urls.some((url) => url.includes("/staging/8"))).toBe(false);
  });

  it("folder Stage cancel lists nothing and stages nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => false,
    });
    expect(findChildren).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("folder Stage preflight failure does not refresh", async () => {
    findChildren.mockResolvedValue([item({ id: "42", name: "Home" })]);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ status: "FORBIDDEN" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => true,
    });
    expect(result.refresh).toBe(false);
    expect(result.messageText ?? "").toMatch(/FORBIDDEN/);
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_BATCH_INCOMPLETE);
  });

  it("Stage on a folder without a path asks for a folder and lists nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "",
        type: "folder",
        leaf: false,
      }),
      confirm: () => true,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_FOLDER);
    expect(findChildren).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("empty folder Stage does not pretend a job started", async () => {
    findChildren.mockResolvedValue([]);
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        id: "7",
        name: "News",
        path: "/Sites/Demo/News",
        type: "folder",
        leaf: false,
      }),
      confirm: () => true,
    });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBe(EXPLORER_MSG.STAGE_FOLDER_EMPTY);
  });

  it("Stage on a template submits via the page endpoint like any item", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Stage" }), {
      item: item({
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
        id: "77",
      }),
      confirm: () => true,
      // Lock guard (#7891) passes through: nothing checked out, so the
      // staging fetch stays the first (and only) fetch call.
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "base",
          checkOutUser: "",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(String(global.fetch.mock.calls[0]?.[0] ?? "")).toContain(
      "/page/staging/77",
    );
  });

  it("Remove from Staging confirms then unstages", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        onRemoveFromStaging,
        confirm,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirm).toHaveBeenCalledWith(
      EXPLORER_MSG.CONFIRM_REMOVE_FROM_STAGING,
    );
    expect(onRemoveFromStaging).toHaveBeenCalled();
  });

  it("multi-select Remove from Staging confirms once and unstages each page and asset", async () => {
    const onRemoveFromStaging = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const folder = item({
      id: "7",
      name: "News",
      path: "/Sites/Demo/News",
      type: "folder",
      leaf: false,
    });
    const asset = item({
      id: "99",
      name: "logo",
      path: "/Assets/logo.png",
      type: "percImageAsset",
    });
    const page = item({ id: "42", name: "Home" });
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: page,
        selectedItems: [page, folder, asset],
        onRemoveFromStaging,
        confirm,
      },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain("2");
    expect(onRemoveFromStaging).toHaveBeenCalledTimes(2);
    expect(onRemoveFromStaging.mock.calls.map((call) => call[0].id)).toEqual([
      "42",
      "99",
    ]);
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(
      /Folders are not removed from staging: News/,
    );
  });

  it("multi-select Remove from Staging cancel unstages nothing", async () => {
    const onRemoveFromStaging = vi.fn();
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
        onRemoveFromStaging,
        confirm: () => false,
      },
    );
    expect(onRemoveFromStaging).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toBeUndefined();
  });

  it("multi-select Remove from Staging reports one HTTP failure without claiming full success", async () => {
    const onRemoveFromStaging = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        throw { status: 404, statusText: "Not Found", body: "missing" };
      }
    });
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        onRemoveFromStaging,
        confirm: () => true,
      },
    );
    expect(onRemoveFromStaging).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About \(HTTP 404\)/);
    expect(result.messageText ?? "").not.toMatch(/Home \(HTTP/);
  });

  it("multi-select Remove from Staging fallback names a non-Error row failure with catalog copy (#7900)", async () => {
    const onRemoveFromStaging = vi.fn(async (row: PSPathItem) => {
      if (row.id === "43") {
        // Non-Error, non-ApiError throw: the fallback reports the
        // BULK_UNSTAGE_FAILED catalog text instead of bare English.
        throw "boom";
      }
    });
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        onRemoveFromStaging,
        confirm: () => true,
      },
    );
    expect(onRemoveFromStaging).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_BATCH_INCOMPLETE);
    expect(result.messageText ?? "").toMatch(/About/);
    expect(result.messageText ?? "").toContain(
      message(EXPLORER_MSG.BULK_UNSTAGE_FAILED),
    );
  });

  it("multi-select of only folders does not remove from staging", async () => {
    const onRemoveFromStaging = vi.fn();
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        selectedItems: [
          item({
            id: "1",
            name: "Sites",
            path: "/Sites",
            type: "folder",
            leaf: false,
          }),
          item({
            id: "2",
            name: "News",
            path: "/Sites/Demo/News",
            type: "folder",
            leaf: false,
          }),
        ],
        onRemoveFromStaging,
        confirm: () => true,
      },
    );
    expect(onRemoveFromStaging).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText ?? "").toMatch(
      /Folders are not removed from staging: Sites, News/,
    );
  });

  it("Remove from Staging cancel does not unstage", async () => {
    const onRemoveFromStaging = vi.fn();
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item(),
        onRemoveFromStaging,
        confirm: () => false,
      },
    );
    expect(onRemoveFromStaging).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Remove from Staging on a folder confirms then unstages direct children", async () => {
    findChildren.mockResolvedValue([
      item({ id: "42", name: "Home" }),
      item({
        id: "8",
        name: "Nested",
        path: "/Sites/Demo/News/Nested",
        type: "folder",
        leaf: false,
      }),
      item({
        id: "99",
        name: "logo",
        path: "/Assets/logo.png",
        type: "percImageAsset",
      }),
    ]);
    vi.spyOn(global, "fetch").mockImplementation(
      async () =>
        new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );
    const confirm = vi.fn().mockReturnValue(true);
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirm,
      },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0] ?? "")).toContain(
      "Remove the items in this folder from staging",
    );
    expect(findChildren).toHaveBeenCalledWith("/Sites/Demo/News");
    expect(result.refresh).toBe(true);
    expect(result.messageText ?? "").toMatch(
      /Folders are not removed from staging: Nested/,
    );
    const urls = vi.mocked(global.fetch).mock.calls.map((call) => String(call[0]));
    expect(urls.some((url) => url.includes("/takedown/page/staging/42"))).toBe(true);
    expect(urls.some((url) => url.includes("/takedown/resource/staging/99"))).toBe(
      true,
    );
    expect(urls.some((url) => url.includes("/staging/8"))).toBe(false);
  });

  it("folder Remove from Staging cancel lists nothing and removes nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirm: () => false,
      },
    );
    expect(findChildren).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Remove from Staging on a folder without a path asks for a folder and lists nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "",
          type: "folder",
          leaf: false,
        }),
        confirm: () => true,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_FOLDER);
    expect(findChildren).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("empty folder Remove from Staging does not pretend a job started", async () => {
    findChildren.mockResolvedValue([]);
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "Remove_from_Staging" }),
      {
        item: item({
          id: "7",
          name: "News",
          path: "/Sites/Demo/News",
          type: "folder",
          leaf: false,
        }),
        confirm: () => true,
      },
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBe(EXPLORER_MSG.UNSTAGE_FOLDER_EMPTY);
  });

  it("classifies Schedule as rest", () => {
    expect(classifyAction(action({ name: "Schedule" }))).toBe("rest");
    expect(classifyAction(action({ name: "schedule_dates" }))).toBe("rest");
  });

  it("Schedule confirms then saves dates", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const pickScheduleDates = vi.fn().mockResolvedValue({
      itemId: "42",
      startDate: "09/18/2026 09:00 am",
      endDate: "",
      comments: "ok",
    });
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({
          ItemDates: { itemId: "42", startDate: "", endDate: "" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      onSchedule,
      pickScheduleDates,
      confirm,
      lookupTakedownLock: noLock,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(pickScheduleDates).toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledWith(EXPLORER_MSG.CONFIRM_SCHEDULE);
    expect(onSchedule).toHaveBeenCalled();
  });

  it("Schedule cancel from picker does not save", async () => {
    const onSchedule = vi.fn();
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(
        JSON.stringify({ ItemDates: { itemId: "42" } }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      onSchedule,
      pickScheduleDates: async () => null,
      confirm: () => true,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule multi-select uses one dialog and writes every page", async () => {
    const posted: string[] = [];
    const onSchedule = vi.fn(async (row: { id?: string }) => {
      posted.push(String(row.id));
    });
    const confirm = vi.fn().mockReturnValue(true);
    const pickScheduleDates = vi.fn().mockResolvedValue({
      itemId: "42",
      startDate: "09/20/2026 09:00 am",
      endDate: "",
      comments: "",
    });
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: { itemId: "42" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const folder = item({
      id: "1",
      name: "Sites",
      path: "/Sites",
      type: "folder",
      leaf: false,
    });
    const about = item({ id: "43", name: "About", path: "/Sites/Demo/About" });
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      selectedItems: [item(), folder, about],
      onSchedule,
      pickScheduleDates,
      confirm,
      lookupTakedownLock: noLock,
    });
    expect(result.refresh).toBe(true);
    expect(result.messageText).toBeUndefined();
    expect(pickScheduleDates).toHaveBeenCalledTimes(1);
    expect(pickScheduleDates.mock.calls[0]?.[2]).toEqual({ applyCount: 2 });
    expect(confirm).toHaveBeenCalledWith(EXPLORER_MSG.CONFIRM_SCHEDULE_MULTI);
    expect(posted).toEqual(["42", "43"]);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it("Schedule multi-select cancel writes nothing", async () => {
    const onSchedule = vi.fn();
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      selectedItems: [item(), item({ id: "43", path: "/Sites/Demo/About" })],
      onSchedule,
      pickScheduleDates: async () => null,
      confirm: () => true,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule multi-select partial failure is not full success", async () => {
    const onSchedule = vi
      .fn()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("FORBIDDEN"));
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: {} }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onSchedule,
      pickScheduleDates: async () => ({
        itemId: "42",
        startDate: "09/20/2026 09:00 am",
        endDate: "",
        comments: "",
      }),
      confirm: () => true,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).toHaveBeenCalledTimes(2);
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_PARTIAL);
    expect(result.messageText).toMatch(/About/);
    expect(result.messageText).toMatch(/FORBIDDEN/);
  });

  it("Schedule confirm cancel does not save", async () => {
    const onSchedule = vi.fn();
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item(),
      onSchedule,
      pickScheduleDates: async () => ({
        itemId: "42",
        startDate: "09/20/2026 09:00 am",
        endDate: "",
        comments: "",
      }),
      confirm: () => false,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule is blocked with a clear message when checked out to another user (#7909)", async () => {
    const onSchedule = vi.fn();
    const pickScheduleDates = vi.fn();
    const confirm = vi.fn();
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      onSchedule,
      pickScheduleDates,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "Editor2",
          currentUser: "Admin",
        }),
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(pickScheduleDates).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(onSchedule).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule proceeds on lookup failure and own checkout (#7909)", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    const pickScheduleDates = vi.fn().mockResolvedValue({
      itemId: "42",
      startDate: "09/20/2026 09:00 am",
      endDate: "",
      comments: "",
    });
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockImplementation(async () =>
      new Response(JSON.stringify({ ItemDates: { itemId: "42" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const own = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      onSchedule,
      pickScheduleDates,
      confirm,
      lookupTakedownLock: () =>
        Promise.resolve({
          itemName: "Home",
          checkOutUser: "admin",
          currentUser: "Admin",
        }),
    });
    expect(own.refresh).toBe(true);
    expect(onSchedule).toHaveBeenCalledTimes(1);
    onSchedule.mockClear();
    const failed = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      onSchedule,
      pickScheduleDates,
      confirm,
      lookupTakedownLock: () => Promise.reject(new Error("lock service down")),
    });
    expect(failed.refresh).toBe(true);
    expect(onSchedule).toHaveBeenCalledTimes(1);
  });

  it("Schedule multi-select names a locked row and still saves the rest (#7909)", async () => {
    const onSchedule = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: { itemId: "42" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      selectedItems: [
        item({ id: "42", name: "Home" }),
        item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
      ],
      onSchedule,
      pickScheduleDates: async () => ({
        itemId: "42",
        startDate: "09/20/2026 09:00 am",
        endDate: "",
        comments: "",
      }),
      confirm,
      lookupTakedownLock: (id: string) =>
        Promise.resolve({
          itemName: id,
          checkOutUser: id === "43" ? "Editor2" : "",
          currentUser: "Admin",
        }),
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_PARTIAL);
    expect(result.messageText).toContain("About");
    expect(result.messageText).toContain("Editor2");
    expect(result.refresh).toBe(true);
    expect(onSchedule).toHaveBeenCalledTimes(1);
    expect(onSchedule.mock.calls[0]?.[0]).toMatchObject({ id: "42" });
  });

  it("Clear scheduled dates is blocked with a clear message when checked out to another user (#7909)", async () => {
    const confirm = vi.fn();
    const result = await dispatchAction(
      action({ name: "clear_scheduled_dates" }),
      {
        item: item({ id: "42", name: "Home" }),
        confirmClearScheduledDates: async () => true,
        confirm,
        lookupTakedownLock: () =>
          Promise.resolve({
            itemName: "Home",
            checkOutUser: "Editor2",
            currentUser: "Admin",
          }),
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.CLEAR_SCHEDULE_CHECKED_OUT);
    expect(result.messageText).toContain("Home");
    expect(result.messageText).toContain("Editor2");
    expect(confirm).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule blank dates are refused before POST (#7436)", async () => {
    const onSchedule = vi.fn();
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: { itemId: "42" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      onSchedule,
      pickScheduleDates: async () => ({
        itemId: "42",
        startDate: "",
        endDate: "",
        comments: "",
      }),
      confirm: () => true,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).not.toHaveBeenCalled();
    // Only the getitemdates read; no setitemdates write.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_DATES_BLANK);
    expect(result.messageText).toMatch(/Clear scheduled dates/);
    expect(result.refresh).toBeUndefined();
  });

  it("Schedule invalid range is refused before POST", async () => {
    const onSchedule = vi.fn();
    const fetchSpy = vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ ItemDates: { itemId: "42" } }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({ id: "42", name: "Home" }),
      onSchedule,
      pickScheduleDates: async () => ({
        itemId: "42",
        startDate: "09/19/2026 09:00 am",
        endDate: "09/18/2026 09:00 am",
        comments: "",
      }),
      confirm: () => true,
      lookupTakedownLock: noLock,
    });
    expect(onSchedule).not.toHaveBeenCalled();
    // Only the getitemdates read; no setitemdates write.
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_DATE_RANGE);
    expect(result.messageText).toMatch(/Removal must be after publish/);
    expect(result.refresh).toBeUndefined();
  });

  it.each([400, 403, 404, 409])(
    "Schedule single-item HTTP %s names the item and leaves prior dates",
    async (status) => {
      const fetchSpy = vi.spyOn(global, "fetch").mockImplementation(
        async (input: string | URL | Request) => {
          const url = String(input);
          if (url.includes("setitemdates")) {
            return new Response("denied", {
              status,
              headers: { "Content-Type": "application/json" },
            });
          }
          return new Response(
            JSON.stringify({
              ItemDates: {
                itemId: "42",
                startDate: "09/18/2026 09:00 am",
                endDate: "",
                comments: "",
              },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        },
      );
      const result = await dispatchAction(action({ name: "Schedule" }), {
        item: item({ id: "42", name: "Home" }),
        pickScheduleDates: async () => ({
          itemId: "42",
          startDate: "09/20/2026 09:00 am",
          endDate: "",
          comments: "",
        }),
        confirm: () => true,
        lookupTakedownLock: noLock,
      });
      expect(fetchSpy).toHaveBeenCalledTimes(2);
      expect(result.messageKey).toBe(EXPLORER_MSG.SCHEDULE_FAILED);
      expect(result.messageText).toMatch(/Home \(HTTP/);
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
    },
  );

  it("Schedule on a Sites folder asks for a content item", async () => {
    const onSchedule = vi.fn();
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
        leaf: false,
      }),
      onSchedule,
      confirm: () => true,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onSchedule).not.toHaveBeenCalled();
  });

  it("Clear scheduled dates confirms empty dates and refreshes", async () => {
    const confirmClearScheduledDates = vi.fn().mockResolvedValue(true);
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      { item: item(), confirmClearScheduledDates, lookupTakedownLock: noLock },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(confirmClearScheduledDates).toHaveBeenCalledTimes(1);
  });

  it("Clear scheduled dates cancel does not refresh", async () => {
    const confirmClearScheduledDates = vi.fn().mockResolvedValue(false);
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      { item: item(), confirmClearScheduledDates, lookupTakedownLock: noLock },
    );
    expect(result.refresh).toBeUndefined();
    expect(confirmClearScheduledDates).toHaveBeenCalledTimes(1);
  });

  it("Clear scheduled dates does not write for a folder", async () => {
    const confirmClearScheduledDates = vi.fn();
    const folder = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item({
          id: "1",
          name: "Sites",
          path: "/Sites",
          type: "folder",
          leaf: false,
        }),
        confirmClearScheduledDates,
      },
    );
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(confirmClearScheduledDates).not.toHaveBeenCalled();
  });

  it("Clear scheduled dates uses one confirm for every checked page", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const confirm = vi.fn().mockReturnValue(true);
    const confirmClearScheduledDates = vi.fn();
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({
            id: "1",
            name: "Sites",
            path: "/Sites",
            type: "folder",
            leaf: false,
          }),
          item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
        ],
        confirm,
        confirmClearScheduledDates,
        lookupTakedownLock: noLock,
      },
    );
    expect(confirmClearScheduledDates).not.toHaveBeenCalled();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toMatch(/2 selected/);
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not cleared: Sites/);
    expect(bodies).toEqual([
      { ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" } },
      { ItemDates: { itemId: "43", startDate: "", endDate: "", comments: "" } },
    ]);
  });

  it("Clear scheduled dates cancel on a multi-selection writes nothing", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item(),
        selectedItems: [item(), item({ id: "43", path: "/Sites/Demo/About" })],
        confirm: () => false,
      },
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Clear scheduled dates multi-select prefers the accessible confirm (#7633)", async () => {
    const bodies: unknown[] = [];
    vi.spyOn(global, "fetch").mockImplementation(async (_url, init) => {
      bodies.push(JSON.parse(String(init?.body ?? "{}")));
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const confirm = vi.fn().mockReturnValue(true);
    const confirmClearScheduleMulti = vi.fn().mockResolvedValue(true);
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({
            id: "1",
            name: "Sites",
            path: "/Sites",
            type: "folder",
            leaf: false,
          }),
          item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
        ],
        confirm,
        confirmClearScheduleMulti,
        lookupTakedownLock: noLock,
      },
    );
    // Eligible rows only reach the dialog; the legacy confirm stays silent.
    expect(confirmClearScheduleMulti).toHaveBeenCalledTimes(1);
    expect(
      confirmClearScheduleMulti.mock.calls[0]?.[0].map(
        (row: { id?: string }) => row.id,
      ),
    ).toEqual(["42", "43"]);
    expect(confirm).not.toHaveBeenCalled();
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not cleared: Sites/);
    expect(bodies).toEqual([
      { ItemDates: { itemId: "42", startDate: "", endDate: "", comments: "" } },
      { ItemDates: { itemId: "43", startDate: "", endDate: "", comments: "" } },
    ]);
  });

  it("Clear scheduled dates multi-select accessible cancel writes nothing (#7633)", async () => {
    const fetchSpy = vi.spyOn(global, "fetch");
    const confirm = vi.fn();
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item(),
        selectedItems: [item(), item({ id: "43", path: "/Sites/Demo/About" })],
        confirm,
        confirmClearScheduleMulti: async () => false,
      },
    );
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(confirm).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("Clear scheduled dates multi-select HTTP 403 is not full success", async () => {
    vi.spyOn(global, "fetch")
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ status: "SUCCESS" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ message: "forbidden" }), {
          status: 403,
          headers: { "Content-Type": "application/json" },
        }),
      );
    const result = await dispatchAction(
      action({ name: "Clear_Scheduled_Dates" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About", path: "/Sites/Demo/About" }),
        ],
        confirm: () => true,
        lookupTakedownLock: noLock,
      },
    );
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.CLEAR_SCHEDULE_PARTIAL);
    expect(result.messageText).toMatch(/About/);
    expect(result.messageText).toMatch(/403|forbidden/i);
  });

  it("Schedule on a template submits like any item", async () => {
    vi.spyOn(global, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("getitemdates")) {
        return new Response(
          JSON.stringify({
            ItemDates: { itemId: "77", startDate: "", endDate: "", comments: "" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(JSON.stringify({ status: "SUCCESS" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const result = await dispatchAction(action({ name: "Schedule" }), {
      item: item({
        path: "/Design/Templates/base",
        type: "percTemplate",
        category: "template",
        id: "77",
      }),
      confirm: () => true,
      lookupTakedownLock: noLock,
      pickScheduleDates: async () => ({
        itemId: "77",
        startDate: "09/18/2026 09:00 am",
        endDate: "",
        comments: "",
      }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
  });

  it("classifies Publishing History as client", () => {
    expect(classifyAction(action({ name: "Publishing_History" }))).toBe(
      "client",
    );
  });

  it("Publishing History opens the history dialog", async () => {
    const onShowPublishingHistory = vi.fn();
    const result = await dispatchAction(
      action({ name: "Publishing_History" }),
      { item: item(), onShowPublishingHistory },
    );
    expect(result.kind).toBe("client");
    expect(onShowPublishingHistory).toHaveBeenCalled();
  });

  it("Publishing History on a Sites folder asks for a content item", async () => {
    const onShowPublishingHistory = vi.fn();
    const result = await dispatchAction(
      action({ name: "Publishing History" }),
      {
        item: item({
          path: "/Sites",
          type: "site",
          category: "SITE",
          id: "1",
        }),
        onShowPublishingHistory,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowPublishingHistory).not.toHaveBeenCalled();
  });

  it("Publishing History on a template opens the history dialog like any item", async () => {
    const onShowPublishingHistory = vi.fn();
    const result = await dispatchAction(
      action({ name: "pubhistory" }),
      {
        item: item({
          path: "/Design/Templates/base",
          type: "percTemplate",
          category: "template",
          id: "77",
        }),
        onShowPublishingHistory,
      },
    );
    expect(result.kind).toBe("client");
    expect(onShowPublishingHistory).toHaveBeenCalled();
  });

  it("dispatch workflow-transition runs the trigger", async () => {
    const runWorkflow = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      { item: item(), runWorkflow },
    );
    expect(result.kind).toBe("workflow");
    expect(result.refresh).toBe(true);
    expect(runWorkflow).toHaveBeenCalledWith("42", "Submit", undefined);
  });

  it("comment-required workflow cancel writes nothing (#4909)", async () => {
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      { item: item(), runWorkflow, promptWorkflowComment: () => null },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED);
    expect(result.refresh).toBeUndefined();
    expect(runWorkflow).not.toHaveBeenCalled();
  });

  it("comment-required workflow transition blocks a blank comment (#4723)", async () => {
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      { item: item(), runWorkflow, promptWorkflowComment: () => "  " },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED);
    expect(result.refresh).toBeUndefined();
    expect(runWorkflow).not.toHaveBeenCalled();
  });

  it("comment-required workflow transition sends the trimmed comment (#4723)", async () => {
    const runWorkflow = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      {
        item: item(),
        runWorkflow,
        promptWorkflowComment: () => " needs work ",
      },
    );
    expect(result.refresh).toBe(true);
    expect(runWorkflow).toHaveBeenCalledWith("42", "Reject", "needs work");
  });

  it("comment-required workflow without a prompt handler cancels (#8765)", async () => {
    const nativePrompt = vi
      .spyOn(window, "prompt")
      .mockReturnValue("needs work");
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      { item: item(), runWorkflow },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED);
    expect(result.refresh).toBeUndefined();
    expect(runWorkflow).not.toHaveBeenCalled();
    expect(nativePrompt).not.toHaveBeenCalled();
  });

  it("comment-required workflow accepts an async prompt handler (#8765)", async () => {
    const runWorkflow = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      {
        item: item(),
        runWorkflow,
        promptWorkflowComment: async () => " async note ",
      },
    );
    expect(result.refresh).toBe(true);
    expect(runWorkflow).toHaveBeenCalledWith("42", "Reject", "async note");
  });

  it("multi-select workflow transition confirms once and skips folders (#4833)", async () => {
    const runWorkflow = vi.fn().mockResolvedValue(undefined);
    const confirm = vi.fn().mockReturnValue(true);
    const page = item({ id: "42", name: "Home" });
    const asset = item({
      id: "44",
      name: "Logo",
      type: "percImageAsset",
      category: "asset",
    });
    const folder = item({
      id: "7",
      name: "News",
      type: "folder",
      category: "folder",
    });
    const result = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      { item: page, selectedItems: [page, folder, asset], runWorkflow, confirm },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(String(confirm.mock.calls[0]?.[0])).toMatch(/Apply Submit to 2 selected items/i);
    expect(runWorkflow).toHaveBeenCalledTimes(2);
    expect(runWorkflow).toHaveBeenNthCalledWith(1, "42", "Submit", undefined);
    expect(runWorkflow).toHaveBeenNthCalledWith(2, "44", "Submit", undefined);
    expect(result.refresh).toBe(true);
    expect(result.messageText).toMatch(/Folders are not transitioned: News/i);
  });

  it("multi-select workflow prefers the bulk dialog when the hook is present (#7526)", async () => {
    const runWorkflow = vi.fn();
    const confirm = vi.fn();
    const confirmBulkWorkflowTransition = vi.fn().mockResolvedValue({
      ran: true,
      refresh: true,
    });
    const result = await dispatchAction(
      action({ name: "workflow-transition:Approve" }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [item({ id: "42", name: "Home" }), item({ id: "43", name: "About" })],
        runWorkflow,
        confirm,
        confirmBulkWorkflowTransition,
      },
    );
    expect(confirmBulkWorkflowTransition).toHaveBeenCalledTimes(1);
    expect(confirmBulkWorkflowTransition).toHaveBeenCalledWith({
      trigger: "Approve",
      items: [item({ id: "42", name: "Home" }), item({ id: "43", name: "About" })],
      commentRequired: false,
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(runWorkflow).not.toHaveBeenCalled();
    expect(result.kind).toBe("workflow");
    expect(result.refresh).toBe(true);
  });

  it("bulk workflow dialog cancel runs nothing and claims nothing (#7526)", async () => {
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Approve", commentRequired: true }),
      {
        item: item({ id: "42", name: "Home" }),
        selectedItems: [item({ id: "42", name: "Home" }), item({ id: "43", name: "About" })],
        runWorkflow,
        confirmBulkWorkflowTransition: async () => null,
      },
    );
    expect(runWorkflow).not.toHaveBeenCalled();
    expect(result.kind).toBe("workflow");
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select workflow cancel transitions nothing (#4833)", async () => {
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      {
        item: item(),
        selectedItems: [item({ id: "42" }), item({ id: "43", name: "About" })],
        runWorkflow,
        confirm: () => false,
      },
    );
    expect(runWorkflow).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("multi-select workflow names an HTTP failure and still records the other item (#4833)", async () => {
    const runWorkflow = vi.fn(async (id: string) => {
      if (id === "43") {
        throw Object.assign(new Error("denied"), { status: 403 });
      }
    });
    const result = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      {
        item: item(),
        selectedItems: [
          item({ id: "42", name: "Home" }),
          item({ id: "43", name: "About" }),
        ],
        runWorkflow,
        confirm: () => true,
      },
    );
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBe(EXPLORER_MSG.WORKFLOW_BATCH_INCOMPLETE);
    expect(result.messageText).toMatch(/About \(HTTP 403\)/i);
    expect(result.messageText).toMatch(/Not every selected item was transitioned/i);
    expect(runWorkflow).toHaveBeenCalledTimes(2);
  });

  it("multi-select of only folders does not transition (#4833)", async () => {
    const runWorkflow = vi.fn();
    const result = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      {
        item: item({ id: "7", type: "folder", category: "folder", name: "News" }),
        selectedItems: [
          item({ id: "7", type: "folder", category: "folder", name: "News" }),
          item({ id: "8", type: "folder", category: "folder", name: "Blog" }),
        ],
        runWorkflow,
        confirm: () => true,
      },
    );
    expect(runWorkflow).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
    expect(result.messageText).toMatch(/Folders are not transitioned/i);
  });

  it("maps workflow transition HTTP 400 without refresh (#4909)", async () => {
    const rejected = await dispatchAction(
      action({ name: "workflow-transition:Reject", commentRequired: true }),
      {
        item: item(),
        promptWorkflowComment: () => "needs work",
        runWorkflow: async () => {
          throw Object.assign(new Error("bad comment"), { status: 400 });
        },
      },
    );
    expect(rejected.messageKey).toBe(EXPLORER_MSG.WORKFLOW_TRANSITION_REJECTED);
    expect(rejected.refresh).toBeUndefined();
  });

  it("maps workflow transition HTTP 403 and 409 (#4723)", async () => {
    const forbidden = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      {
        item: item(),
        runWorkflow: async () => {
          throw Object.assign(new Error("no"), { status: 403 });
        },
      },
    );
    expect(forbidden.messageKey).toBe(EXPLORER_MSG.WORKFLOW_TRANSITION_FORBIDDEN);
    expect(forbidden.refresh).toBeUndefined();

    const conflict = await dispatchAction(
      action({ name: "workflow-transition:Submit" }),
      {
        item: item(),
        runWorkflow: async () => {
          throw Object.assign(new Error("comment"), { status: 409 });
        },
      },
    );
    expect(conflict.messageKey).toBe(EXPLORER_MSG.WORKFLOW_TRANSITION_CONFLICT);
    expect(conflict.refresh).toBeUndefined();
  });

  it("slot add without AA slot context stays unavailable to invent", async () => {
    const addToSlot = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Add" }), {
      item: item(),
      addToSlot,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toMatch(/Select a slot/i);
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot add picker cancel does not POST", async () => {
    const addToSlot = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Add" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      pickSlotDependent: async () => null,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot add uses Content Browser pick + relationship REST", async () => {
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 9,
      ownerId: 42,
      dependentId: 7,
      slotId: 3,
      templateId: 4,
      sortRank: 0,
    });
    const result = await dispatchAction(action({ name: "Slot_Add" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      pickSlotDependent: async () => ({ contentId: 7, templateId: 4 }),
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(addToSlot).toHaveBeenCalledWith({
      ownerId: 42,
      dependentId: 7,
      slotId: 3,
      templateId: 4,
      folderId: undefined,
    });
  });

  it("arrange remove needs a relationship id from AA", async () => {
    const removeSlotRel = vi.fn();
    const missing = await dispatchAction(action({ name: "Arrange_Remove" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      removeSlotRel,
    });
    expect(missing.kind).toBe("rest");
    expect(missing.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_RELATIONSHIP);
    expect(missing.messageKey).toMatch(/item in the slot/i);
    expect(removeSlotRel).not.toHaveBeenCalled();

    const ok = await dispatchAction(action({ name: "Arrange_Remove" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      removeSlotRel,
      confirm: () => true,
    });
    expect(ok.refresh).toBe(true);
    expect(removeSlotRel).toHaveBeenCalledWith(88);
  });

  it("arrange without a slot stays needs-slot, not Data Flow unavailable", async () => {
    const removeSlotRel = vi.fn();
    const moveSlotRel = vi.fn();
    const changeSlotTemplate = vi.fn();
    const missing = await dispatchAction(action({ name: "Arrange_Remove" }), {
      item: item(),
      removeSlotRel,
      moveSlotRel,
      changeSlotTemplate,
    });
    expect(missing.kind).toBe("rest");
    expect(missing.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_SLOT);
    expect(missing.messageKey).not.toBe(EXPLORER_MSG.ACTION_UNAVAILABLE);
    expect(removeSlotRel).not.toHaveBeenCalled();
    expect(moveSlotRel).not.toHaveBeenCalled();
    expect(changeSlotTemplate).not.toHaveBeenCalled();
  });

  it("arrange remove confirm cancel does not DELETE", async () => {
    const removeSlotRel = vi.fn();
    const result = await dispatchAction(action({ name: "Arrange_Remove" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      removeSlotRel,
      confirm: () => false,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(removeSlotRel).not.toHaveBeenCalled();
  });

  it("arrange remove without a confirm handler fails closed (#8765)", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const removeSlotRel = vi.fn();
    const result = await dispatchAction(action({ name: "Arrange_Remove" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      removeSlotRel,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(removeSlotRel).not.toHaveBeenCalled();
    expect(nativeConfirm).not.toHaveBeenCalled();
  });

  it("arrange move and change template-slot use relationship REST", async () => {
    const moveSlotRel = vi.fn().mockResolvedValue(undefined);
    const changeSlotTemplate = vi.fn().mockResolvedValue({
      relationshipId: 88,
      ownerId: 42,
      dependentId: 7,
      slotId: 5,
      templateId: 6,
      sortRank: 0,
    });
    await dispatchAction(action({ name: "Arrange_MoveUpLeft" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      moveSlotRel,
    });
    expect(moveSlotRel).toHaveBeenCalledWith(88, "UP");
    await dispatchAction(action({ name: "Arrange_MoveDownRight" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      moveSlotRel,
    });
    expect(moveSlotRel).toHaveBeenCalledWith(88, "DOWN");
    await dispatchAction(action({ name: "Change_Template" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      changeSlotTemplate,
      pickSlotTemplateSlot: async () => ({ slotId: 5, templateId: 6 }),
    });
    expect(changeSlotTemplate).toHaveBeenCalledWith(88, 5, 6);
    await dispatchAction(action({ name: "Arrange_ChangeTemplateSlot" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      changeSlotTemplate,
      pickSlotTemplateSlot: async () => ({ slotId: 5, templateId: 6 }),
    });
    expect(changeSlotTemplate).toHaveBeenCalledTimes(2);
    await dispatchAction(action({ name: "Move_To_Slot" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      changeSlotTemplate,
      pickSlotTemplateSlot: async () => ({ slotId: 9, templateId: 4 }),
    });
    expect(changeSlotTemplate).toHaveBeenCalledWith(88, 9, 4);
  });

  it("change template without a pick stays needs-template", async () => {
    const changeSlotTemplate = vi.fn();
    const result = await dispatchAction(action({ name: "Change_Template" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      changeSlotTemplate,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TEMPLATE);
    expect(changeSlotTemplate).not.toHaveBeenCalled();
  });

  it("slot create picker cancel does not create or POST add", async () => {
    const addToSlot = vi.fn();
    const createItem = vi.fn();
    const openWindow = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      openWindow,
      pickSlotCreate: async () => null,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(createItem).not.toHaveBeenCalled();
    expect(addToSlot).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("slot create opens the React editor after relationship add", async () => {
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 1,
      ownerId: 42,
      dependentId: 99,
      slotId: 3,
      templateId: 4,
      sortRank: 0,
    });
    const createItem = vi.fn().mockResolvedValue({
      itemId: "99",
      folderPath: "/Sites/A",
      name: "n",
      contentType: "rffEvent",
    });
    const openWindow = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      openWindow,
      pickSlotCreate: async () => ({
        contentType: "rffEvent",
        folderPath: "/Sites/A",
        snippetTemplateId: 4,
      }),
    });
    expect(result.refresh).toBe(true);
    expect(createItem).toHaveBeenCalledWith({
      contentType: "rffEvent",
      folderPath: "/Sites/A",
      templateId: undefined,
    });
    expect(addToSlot).toHaveBeenCalledWith({
      ownerId: 42,
      dependentId: 99,
      slotId: 3,
      templateId: 4,
    });
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain("entry=editor");
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).not.toMatch(
      /editAsset\.jsp|itemassembly\.html/i,
    );
  });

  // Characterization for the dispatchSlotAction decomposition (#8811):
  // the extracted slot-add / slot-create / relationship handlers must keep
  // every mapping below unchanged (paste precedence, picker fallbacks,
  // and each validation result).

  it("paste as link uses the selected item and first allowed template (#8811)", async () => {
    fetchSlotAllowedTemplatesMock.mockResolvedValue([
      { id: 11, name: "tpl", label: "Tpl" },
    ]);
    const pickSlotDependent = vi.fn().mockResolvedValue({
      contentId: 999,
      templateId: 999,
    });
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 9,
      ownerId: 42,
      dependentId: 42,
      slotId: 3,
      templateId: 11,
      sortRank: 0,
    });
    const result = await dispatchAction(
      action({ name: "Paste_As_Link_To_Slot" }),
      {
        item: item(),
        slot: { ownerId: 42, slotId: 3 },
        addToSlot,
        pickSlotDependent,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(fetchSlotAllowedTemplatesMock).toHaveBeenCalledWith(3);
    expect(pickSlotDependent).not.toHaveBeenCalled();
    expect(addToSlot).toHaveBeenCalledWith({
      ownerId: 42,
      dependentId: 42,
      slotId: 3,
      templateId: 11,
      folderId: undefined,
    });
  });

  it("paste as link falls back to the action template id (#8811)", async () => {
    fetchSlotAllowedTemplatesMock.mockResolvedValue([]);
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 9,
      ownerId: 42,
      dependentId: 42,
      slotId: 3,
      templateId: 13,
      sortRank: 0,
    });
    const result = await dispatchAction(
      action({
        name: "Paste_As_Link_To_Slot",
        url: "../sys_cxItemAssembly/itemassembly.html?sys_template=13",
      }),
      {
        item: item(),
        slot: { ownerId: 42, slotId: 3 },
        addToSlot,
      },
    );
    expect(result.refresh).toBe(true);
    expect(addToSlot).toHaveBeenCalledWith({
      ownerId: 42,
      dependentId: 42,
      slotId: 3,
      templateId: 13,
      folderId: undefined,
    });
  });

  it("paste as link on a folder falls back to the dependent picker (#8811)", async () => {
    const addToSlot = vi.fn().mockResolvedValue({
      relationshipId: 9,
      ownerId: 42,
      dependentId: 7,
      slotId: 3,
      templateId: 4,
      sortRank: 0,
    });
    const result = await dispatchAction(
      action({ name: "Paste_As_Link_To_Slot" }),
      {
        item: item({ id: "5", type: "folder", category: "folder" }),
        slot: { ownerId: 42, slotId: 3 },
        addToSlot,
        pickSlotDependent: async () => ({
          contentId: 7,
          templateId: 4,
          folderId: 12,
        }),
      },
    );
    expect(result.refresh).toBe(true);
    expect(fetchSlotAllowedTemplatesMock).not.toHaveBeenCalled();
    expect(addToSlot).toHaveBeenCalledWith({
      ownerId: 42,
      dependentId: 7,
      slotId: 3,
      templateId: 4,
      folderId: 12,
    });
  });

  it("slot add without a picker stays needs-template (#8811)", async () => {
    const addToSlot = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Add" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TEMPLATE);
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot create without a picker stays needs-slot (#8811)", async () => {
    const addToSlot = vi.fn();
    const createItem = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_SLOT);
    expect(createItem).not.toHaveBeenCalled();
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot create with a blank type or folder stays needs-type (#8811)", async () => {
    const addToSlot = vi.fn();
    const createItem = vi.fn();
    const blankType = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      pickSlotCreate: async () => ({
        contentType: "  ",
        folderPath: "/Sites/A",
        snippetTemplateId: 4,
      }),
    });
    expect(blankType.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TYPE);
    const blankFolder = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      pickSlotCreate: async () => ({
        contentType: "rffEvent",
        folderPath: "",
        snippetTemplateId: 4,
      }),
    });
    expect(blankFolder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TYPE);
    expect(createItem).not.toHaveBeenCalled();
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot create with a non-positive snippet template stays needs-template (#8811)", async () => {
    const addToSlot = vi.fn();
    const createItem = vi.fn();
    const result = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      pickSlotCreate: async () => ({
        contentType: "rffEvent",
        folderPath: "/Sites/A",
        snippetTemplateId: 0,
      }),
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_TEMPLATE);
    expect(createItem).not.toHaveBeenCalled();
    expect(addToSlot).not.toHaveBeenCalled();
  });

  it("slot create with an unparseable created id stays editor-unavailable (#8811)", async () => {
    const addToSlot = vi.fn();
    const openWindow = vi.fn();
    const createItem = vi.fn().mockResolvedValue({
      itemId: "abc",
      folderPath: "/Sites/A",
      name: "n",
      contentType: "rffEvent",
    });
    const result = await dispatchAction(action({ name: "Slot_Create" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3 },
      addToSlot,
      createItem,
      openWindow,
      pickSlotCreate: async () => ({
        contentType: "rffEvent",
        folderPath: "/Sites/A",
        snippetTemplateId: 4,
      }),
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_EDITOR_UNAVAILABLE);
    expect(addToSlot).not.toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  it("change template picker cancel does not POST (#8811)", async () => {
    const changeSlotTemplate = vi.fn();
    const result = await dispatchAction(action({ name: "Change_Template" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
      changeSlotTemplate,
      pickSlotTemplateSlot: async () => null,
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(changeSlotTemplate).not.toHaveBeenCalled();
  });

  it("change template without a pick uses the action then slot template (#8811)", async () => {
    const changeSlotTemplate = vi.fn().mockResolvedValue({
      relationshipId: 88,
      ownerId: 42,
      dependentId: 7,
      slotId: 3,
      templateId: 9,
      sortRank: 0,
    });
    await dispatchAction(
      action({
        name: "Change_Template",
        url: "../sys_cxItemAssembly/itemassembly.html?sys_template=9",
      }),
      {
        item: item(),
        slot: { ownerId: 42, slotId: 3, relationshipId: 88, snippetTemplateId: 6 },
        changeSlotTemplate,
      },
    );
    expect(changeSlotTemplate).toHaveBeenCalledWith(88, 3, 9);
    await dispatchAction(action({ name: "Change_Template" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88, snippetTemplateId: 6 },
      changeSlotTemplate,
    });
    expect(changeSlotTemplate).toHaveBeenCalledWith(88, 3, 6);
    expect(changeSlotTemplate).toHaveBeenCalledTimes(2);
  });

  it("bare arrange with a slot stays a plain rest result (#8811)", async () => {
    const result = await dispatchAction(action({ name: "Arrange" }), {
      item: item(),
      slot: { ownerId: 42, slotId: 3, relationshipId: 88 },
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
  });

  it("walks nested template menus for the first positive template id", () => {
    expect(
      firstPositiveTemplateId([
        action({
          name: "group",
          children: [
            action({
              name: "rffPg",
              url: "../assembler/render?sys_template=15",
            }),
          ],
        }),
      ]),
    ).toBe(15);
  });

  it("opens assembler preview for previewslotvariant on a page", async () => {
    const openWindow = vi.fn();
    const onOpen = vi.fn();
    const fetchPreview = vi.fn().mockResolvedValue({
      previewUrl: "/assembler/render?sys_contentid=42&sys_template=7",
      contentId: 42,
      templateId: 7,
      revision: 1,
    });
    const resolveAssemblerTemplate = vi.fn().mockResolvedValue(7);
    const result = await dispatchAction(
      action({
        name: "Slot_Item_Preview",
        url: "../sys_cxSupport/previewslotvariant.html",
      }),
      {
        item: item(),
        openWindow,
        onOpen,
        fetchPreview,
        resolveAssemblerTemplate,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(result.messageKey).toBeUndefined();
    expect(result.messageKey).not.toBe(EXPLORER_MSG.ACTION_UNAVAILABLE);
    expect(resolveAssemblerTemplate).toHaveBeenCalledWith(42);
    expect(fetchPreview).toHaveBeenCalledWith(42, 7);
    expect(String(openWindow.mock.calls[0]?.[0] ?? "")).toContain(
      "/assembler/render",
    );
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("names a folder when assembler preview has no page", async () => {
    const openWindow = vi.fn();
    const resolveAssemblerTemplate = vi.fn();
    const result = await dispatchAction(
      action({
        name: "Qa_Assembler_Preview",
        url: "../assembler/render",
      }),
      {
        item: item({ type: "folder", id: "1", path: "/Sites" }),
        openWindow,
        resolveAssemblerTemplate,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ASSEMBLER_PREVIEW_NEEDS_PAGE);
    expect(result.messageKey).not.toBe(EXPLORER_MSG.ACTION_UNAVAILABLE);
    expect(result.refresh).toBeUndefined();
    expect(openWindow).not.toHaveBeenCalled();
    expect(resolveAssemblerTemplate).not.toHaveBeenCalled();
  });

  it("names an item with no assembler preview target and does not navigate", async () => {
    const openWindow = vi.fn();
    const result = await dispatchAction(
      action({
        name: "Qa_Assembler_Preview",
        url: "../sys_cxSupport/previewslotvariant.html",
      }),
      {
        item: item(),
        openWindow,
        resolveAssemblerTemplate: async () => null,
      },
    );
    expect(result.messageKey).toBe(EXPLORER_MSG.ASSEMBLER_PREVIEW_NO_TARGET);
    expect(openWindow).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("names an empty selection and does not approve onto the incremental queue", async () => {
    const approveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "approve_incremental" }), {
      item: null,
      approveIncremental,
    });
    expect(result.messageText).toMatch(/select a page or asset/i);
    expect(result.approvedItemId).toBeUndefined();
    expect(result.outcome).toBeUndefined();
    expect(approveIncremental).not.toHaveBeenCalled();
  });

  it("names a folder and does not approve onto the incremental queue", async () => {
    const approveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "approve_incremental" }), {
      item: item({ name: "Pages", type: "folder", category: "folder" }),
      approveIncremental,
    });
    expect(result.messageText).toMatch(/folders are not approved/i);
    expect(result.messageText).toContain("Pages");
    expect(approveIncremental).not.toHaveBeenCalled();
  });

  it("does not call approve when confirm is cancelled", async () => {
    const approveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "approve_incremental" }), {
      item: item(),
      confirm: () => false,
      approveIncremental,
    });
    expect(result.outcome).toBeUndefined();
    expect(result.approvedItemId).toBeUndefined();
    expect(approveIncremental).not.toHaveBeenCalled();
  });

  it("marks the item approved only after the server accepts it", async () => {
    const approveIncremental = vi.fn(async () => undefined);
    const result = await dispatchAction(action({ name: "approve_incremental" }), {
      item: item({ id: "42" }),
      confirm: () => true,
      approveIncremental,
    });
    expect(approveIncremental).toHaveBeenCalledWith("42");
    expect(result.outcome).toBe("success");
    expect(result.approvedItemId).toBe("42");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_APPROVE_INCREMENTAL_OK);
  });

  it("does not mark success for HTTP 400, 403, or 409", async () => {
    for (const status of [400, 403, 409]) {
      const approveIncremental = vi.fn(async () => {
        throw { status, statusText: "no", body: "" };
      });
      const result = await dispatchAction(action({ name: "approve_incremental" }), {
        item: item(),
        confirm: () => true,
        approveIncremental,
      });
      expect(result.outcome).toBeUndefined();
      expect(result.approvedItemId).toBeUndefined();
      expect(result.messageKey).toBeTruthy();
    }
  });

  it("names an empty selection and does not unapprove on the incremental queue", async () => {
    const unapproveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "unapprove_incremental" }), {
      item: null,
      unapproveIncremental,
    });
    expect(result.messageText).toMatch(/select a page or asset/i);
    expect(result.unapprovedItemId).toBeUndefined();
    expect(result.outcome).toBeUndefined();
    expect(unapproveIncremental).not.toHaveBeenCalled();
  });

  it("names a folder and does not unapprove on the incremental queue", async () => {
    const unapproveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "unapprove_incremental" }), {
      item: item({ name: "Pages", type: "folder", category: "folder" }),
      unapproveIncremental,
    });
    expect(result.messageText).toMatch(/folders are not unapproved/i);
    expect(result.messageText).toContain("Pages");
    expect(unapproveIncremental).not.toHaveBeenCalled();
  });

  it("does not call unapprove when confirm is cancelled", async () => {
    const unapproveIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "unapprove_incremental" }), {
      item: item(),
      confirm: () => false,
      unapproveIncremental,
    });
    expect(result.outcome).toBeUndefined();
    expect(result.unapprovedItemId).toBeUndefined();
    expect(unapproveIncremental).not.toHaveBeenCalled();
  });

  it("clears the approved mark only after the server accepts unapprove", async () => {
    const unapproveIncremental = vi.fn(async () => undefined);
    const result = await dispatchAction(action({ name: "unapprove_incremental" }), {
      item: item({ id: "42" }),
      confirm: () => true,
      unapproveIncremental,
    });
    expect(unapproveIncremental).toHaveBeenCalledWith("42");
    expect(result.outcome).toBe("success");
    expect(result.unapprovedItemId).toBe("42");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_UNAPPROVE_INCREMENTAL_OK);
  });

  it("does not mark unapprove success for HTTP 400, 403, or 409", async () => {
    for (const status of [400, 403, 409]) {
      const unapproveIncremental = vi.fn(async () => {
        throw { status, statusText: "no", body: "" };
      });
      const result = await dispatchAction(action({ name: "unapprove_incremental" }), {
        item: item(),
        confirm: () => true,
        unapproveIncremental,
      });
      expect(result.outcome).toBeUndefined();
      expect(result.unapprovedItemId).toBeUndefined();
      expect(result.messageKey).toBeTruthy();
    }
  });

  it("names an empty selection and does not remove from the incremental queue", async () => {
    const removeIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "remove_incremental" }), {
      item: null,
      removeIncremental,
    });
    expect(result.messageText).toMatch(/select a page or asset/i);
    expect(result.removedItemId).toBeUndefined();
    expect(result.outcome).toBeUndefined();
    expect(removeIncremental).not.toHaveBeenCalled();
  });

  it("names a folder and does not remove from the incremental queue", async () => {
    const removeIncremental = vi.fn();
    const result = await dispatchAction(action({ name: "remove_incremental" }), {
      item: item({ name: "Pages", type: "folder", category: "folder" }),
      removeIncremental,
    });
    expect(result.messageText).toMatch(/folders are not removed/i);
    expect(result.messageText).toContain("Pages");
    expect(removeIncremental).not.toHaveBeenCalled();
  });

  it("does not call remove when confirm is cancelled or several items are selected", async () => {
    const removeIncremental = vi.fn();
    const cancelled = await dispatchAction(action({ name: "remove_incremental" }), {
      item: item(),
      confirm: () => false,
      removeIncremental,
    });
    expect(cancelled.outcome).toBeUndefined();
    const multi = await dispatchAction(action({ name: "remove_incremental" }), {
      item: item(),
      selectedItems: [item({ id: "1" }), item({ id: "2", name: "Other" })],
      confirm: () => true,
      removeIncremental,
    });
    expect(multi.messageText).toMatch(/one selected page or asset/i);
    expect(multi.outcome).toBeUndefined();
    expect(removeIncremental).not.toHaveBeenCalled();
  });

  it("reports removed only after the server accepts it", async () => {
    const removeIncremental = vi.fn(async () => undefined);
    const result = await dispatchAction(action({ name: "remove_incremental" }), {
      item: item({ id: "42" }),
      confirm: () => true,
      removeIncremental,
    });
    expect(removeIncremental).toHaveBeenCalledWith("42");
    expect(result.outcome).toBe("success");
    expect(result.removedItemId).toBe("42");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_REMOVE_INCREMENTAL_OK);
  });

  it("does not mark remove success for HTTP 400, 403, or 409", async () => {
    for (const status of [400, 403, 409]) {
      const removeIncremental = vi.fn(async () => {
        throw { status, statusText: "no", body: "" };
      });
      const result = await dispatchAction(action({ name: "remove_incremental" }), {
        item: item(),
        confirm: () => true,
        removeIncremental,
      });
      expect(result.outcome).toBeUndefined();
      expect(result.removedItemId).toBeUndefined();
      expect(result.messageKey).toBeTruthy();
    }
  });
});

describe("actionDispatch recycled-row context-menu Restore (#6254)", () => {
  const recycled = () =>
    item({
      name: "old-page",
      path: "/Recycling/Sites/Demo/old-page",
      type: "percPage",
      id: "4242",
    });

  it("classifies Restore and Purge as rest", () => {
    expect(classifyAction(action({ name: "Restore" }))).toBe("rest");
    expect(classifyAction(action({ name: "restore" }))).toBe("rest");
    expect(classifyAction(action({ name: "Purge" }))).toBe("rest");
  });

  it("restores the recycled row through onRestore and refreshes", async () => {
    const onRestore = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Restore" }), {
      item: recycled(),
      onRestore,
    });
    expect(onRestore).toHaveBeenCalledTimes(1);
    expect(onRestore.mock.calls[0]?.[0]).toMatchObject({ id: "4242" });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBeUndefined();
  });

  it("needs an item id before restoring", async () => {
    const onRestore = vi.fn();
    const result = await dispatchAction(action({ name: "Restore" }), {
      item: { ...recycled(), id: "" },
      onRestore,
    });
    expect(onRestore).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(result.refresh).toBeUndefined();
  });

  it("maps HTTP 403/404/409 to a named restore failure without refresh", async () => {
    const expected: Record<number, string> = {
      403: EXPLORER_MSG.PERMISSION_DENIED,
      404: EXPLORER_MSG.ACTION_RESTORE_NOT_FOUND,
      409: EXPLORER_MSG.ACTION_RESTORE_CONFLICT,
    };
    for (const status of [403, 404, 409]) {
      const onRestore = vi.fn().mockRejectedValueOnce({ status, body: {} });
      const result = await dispatchAction(action({ name: "Restore" }), {
        item: recycled(),
        onRestore,
      });
      expect(result.kind).toBe("rest");
      expect(result.messageKey).toBe(expected[status]);
      expect(result.messageText).toContain("old-page");
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
      expect(onRestore).toHaveBeenCalledTimes(1);
    }
  });

  it("rethrows non-API restore failures to the generic path", async () => {
    const onRestore = vi.fn().mockRejectedValueOnce(new Error("boom"));
    await expect(
      dispatchAction(action({ name: "Restore" }), {
        item: recycled(),
        onRestore,
      }),
    ).rejects.toThrow("boom");
  });
});

describe("actionDispatch recycled-row context-menu Purge (#6254)", () => {
  const recycled = () =>
    item({
      name: "old-page",
      path: "/Recycling/Sites/Demo/old-page",
      type: "percPage",
      id: "4242",
    });

  it("purges the recycled row through onPurge after confirm and refreshes", async () => {
    const onPurge = vi.fn().mockResolvedValue(undefined);
    const result = await dispatchAction(action({ name: "Purge" }), {
      item: recycled(),
      onPurge,
      confirm: () => true,
    });
    expect(onPurge).toHaveBeenCalledTimes(1);
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    expect(result.messageKey).toBeUndefined();
  });

  it("purge cancel purges nothing", async () => {
    const onPurge = vi.fn();
    const result = await dispatchAction(action({ name: "Purge" }), {
      item: recycled(),
      onPurge,
      confirm: () => false,
    });
    expect(onPurge).not.toHaveBeenCalled();
    expect(result.refresh).toBeUndefined();
  });

  it("maps HTTP 403/404/409 to a named purge failure without refresh", async () => {
    const expected: Record<number, string> = {
      403: EXPLORER_MSG.PERMISSION_DENIED,
      404: EXPLORER_MSG.ACTION_PURGE_NOT_FOUND,
      409: EXPLORER_MSG.ACTION_PURGE_CONFLICT,
    };
    for (const status of [403, 404, 409]) {
      const onPurge = vi.fn().mockRejectedValueOnce({ status, body: {} });
      const result = await dispatchAction(action({ name: "Purge" }), {
        item: recycled(),
        onPurge,
        confirm: () => true,
      });
      expect(result.kind).toBe("rest");
      expect(result.messageKey).toBe(expected[status]);
      expect(result.messageText).toContain("old-page");
      expect(result.messageText).toContain(`HTTP ${status}`);
      expect(result.refresh).toBeUndefined();
      expect(onPurge).toHaveBeenCalledTimes(1);
    }
  });

  it("keeps asking for an item on a live folder row", async () => {
    const onPurge = vi.fn();
    const result = await dispatchAction(action({ name: "Purge" }), {
      item: item({ name: "News", path: "/Sites/Demo/News", type: "Folder", id: "77" }),
      onPurge,
      confirm: () => true,
    });
    expect(onPurge).not.toHaveBeenCalled();
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
  });
});

describe("actionDispatch dispatcher fallthrough and thin branches (#6649)", () => {
  it("unknown action falls through to client with no banner", async () => {
    const result = await dispatchAction(action({ name: "Zzz_No_Such_Action" }), {
      item: item(),
    });
    expect(result).toEqual({ kind: "client" });
  });

  it("Open calls back and stays client", async () => {
    const onOpen = vi.fn();
    const row = item();
    const result = await dispatchAction(action({ name: "Open" }), {
      item: row,
      onOpen,
    });
    expect(result).toEqual({ kind: "client" });
    expect(onOpen).toHaveBeenCalledWith(row);
  });

  it("Open without a callback stays client", async () => {
    const result = await dispatchAction(action({ name: "Open" }), {
      item: item(),
    });
    expect(result).toEqual({ kind: "client" });
  });

  it("Edit Properties opens the panel read-write, View Properties read-only", async () => {
    const onShowItemProperties = vi.fn();
    const edit = await dispatchAction(action({ name: "Edit_Properties" }), {
      item: item(),
      onShowItemProperties,
    });
    const view = await dispatchAction(action({ name: "View_Properties" }), {
      item: item(),
      onShowItemProperties,
    });
    expect(edit.kind).toBe("client");
    expect(view.kind).toBe("client");
    expect(onShowItemProperties).toHaveBeenNthCalledWith(1, false);
    expect(onShowItemProperties).toHaveBeenNthCalledWith(2, true);
  });

  it("Properties on a folder asks for a content item", async () => {
    const onShowItemProperties = vi.fn();
    const result = await dispatchAction(action({ name: "Edit_Properties" }), {
      item: item({ type: "Folder" }),
      onShowItemProperties,
    });
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowItemProperties).not.toHaveBeenCalled();
  });

  it("unavailable catalog action stays unavailable", async () => {
    const result = await dispatchAction(
      action({ name: "UI Support", url: "../sys_uisupport/uisupport.html" }),
      { item: item() },
    );
    expect(result.kind).toBe("unavailable");
    // #8728: stale Data Flow references get the explicit retired
    // message (catalog load filters these out; dispatch is defense).
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_DATA_FLOW_RETIRED);
  });

  it("Open with the seed sys_cx URL is wired client, never unavailable (#8728)", async () => {
    const seedOpen = action({ name: "Open", url: "../sys_cx/mainpage.html" });
    expect(classifyAction(seedOpen)).toBe("client");
    expect(isRetiredDataFlowCatalogAction(seedOpen)).toBe(false);
    const onOpen = vi.fn();
    const result = await dispatchAction(seedOpen, {
      item: item(),
      onOpen,
    });
    expect(result.kind).toBe("client");
    expect(result.messageKey).not.toBe(EXPLORER_MSG.ACTION_UNAVAILABLE);
    expect(result.messageKey).not.toBe(EXPLORER_MSG.ACTION_DATA_FLOW_RETIRED);
  });

  it("every unwired Data Flow marker retires at catalog load, wired hits classify non-unavailable (#8728)", () => {
    // Contract between classifyAction (actionDispatch) and the
    // catalog-load retirement predicate (menuCatalogLoad): a marker hit
    // must never reach the operator as a generic unavailable popup —
    // it is either wired (classify != unavailable) or retired at load.
    const unwiredUrls = [
      "../sys_cxSupport/customreport.html",
      "../sys_ActionPage/panel.html",
      "../sys_ceSupport/customreport.html",
      "../sys_rcSupport/customreport.html",
      "../sys_cx/customreport.html",
      "../sys_cx?sys_custom=1",
      "../sys_cxItemAssembly/customreport.html",
      "../sys_uisupport/uisupport.html",
      "../sys_actionTranslate/custom.html",
      "../rxs_navsupport/custom.html",
      "../sys_cmpMenuViews/menuitem.html",
    ];
    for (const url of unwiredUrls) {
      const leaf = action({ name: "Custom_Report", url });
      expect(classifyAction(leaf), url).toBe("unavailable");
      expect(isRetiredDataFlowCatalogAction(leaf), url).toBe(true);
    }
    const wired: Array<Partial<MenuAction>> = [
      { name: "Item_ViewDependents", url: "../sys_cxDependencyTree/dependencytree.html" },
      { name: "Compare", url: "../sys_Compare/compare.html" },
      { name: "Edit_Content", url: "../sys_action/checkoutedit.xml" },
      { name: "View_Content", url: "../sys_cxSupport/contenteditorurls.html" },
      { name: "Item_ActiveAssembly", url: "../sys_cxSupport/variantlistwithslots.html" },
      { name: "Arrange_Remove", url: "../sys_rcSupport/updaterelateditems.html" },
      { name: "Slot_Add", url: "../sys_cxItemAssembly/itemassembly.html" },
      { name: "Open", url: "../sys_cx/mainpage.html" },
    ];
    for (const partial of wired) {
      const leaf = action(partial);
      expect(classifyAction(leaf), leaf.name).not.toBe("unavailable");
      expect(isRetiredDataFlowCatalogAction(leaf), leaf.name).toBe(false);
    }
  });

  it("Lifecycle Analysis opens the native panel, never legacy-file (#8116)", async () => {
    const onShowLifecycleAnalysis = vi.fn();
    expect(
      classifyAction(
        action({
          name: "Lifecycle_Analysis",
          url: "../rx_reports/LifecycleAnalysisTemplate.xls",
        }),
      ),
    ).toBe("client");
    const result = await dispatchAction(
      action({
        name: "Lifecycle_Analysis",
        url: "../rx_reports/LifecycleAnalysisTemplate.xls",
      }),
      { item: item(), onShowLifecycleAnalysis },
    );
    expect(result.kind).toBe("client");
    expect(onShowLifecycleAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ id: "42" }),
    );
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("Lifecycle Analysis without a content item asks to select one (#8116)", async () => {
    const onShowLifecycleAnalysis = vi.fn();
    const folder = await dispatchAction(
      action({ name: "Lifecycle_Analysis" }),
      {
        item: item({
          id: "fold-1",
          name: "News",
          path: "/Sites/Demo/News/",
          type: "folder",
          category: "folder",
        }),
        onShowLifecycleAnalysis,
      },
    );
    expect(folder.kind).toBe("client");
    expect(folder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    // Panel (hint) still opens, mirroring Revisions (#8116).
    expect(onShowLifecycleAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ id: "fold-1" }),
    );

    const empty = await dispatchAction(action({ name: "Lifecycle_Analysis" }), {
      item: null,
      onShowLifecycleAnalysis,
    });
    expect(empty.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(onShowLifecycleAnalysis).toHaveBeenCalledWith(null);
  });

  it("legacy file URL navigates through the safe guard", async () => {
    safeNavigateMock.mockReturnValue({
      ok: true,
      href: "/Rhythmyx/help/some-legacy-report.html",
    });
    const result = await dispatchAction(
      action({
        name: "Some_Legacy_Report",
        url: "/Rhythmyx/help/some-legacy-report.html",
      }),
      { item: item() },
    );
    expect(result.kind).toBe("legacy-file");
    expect(safeNavigateMock).toHaveBeenCalledWith(
      "/Rhythmyx/help/some-legacy-report.html",
      expect.any(String),
    );
  });

  it("legacy javascript: URL is rejected without navigating", async () => {
    safeNavigateMock.mockReturnValue({ ok: false, reason: "javascript:" });
    const result = await dispatchAction(
      action({ name: "Some_Legacy_Report", url: "javascript:alert(1)" }),
      { item: item() },
    );
    expect(result.kind).toBe("legacy-file");
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("retired aa_table_editor is dropped from the catalog with an explicit message (#8116)", async () => {
    expect(classifyAction(action({ name: "aa_table_editor" }))).toBe(
      "client",
    );
    const result = await dispatchAction(
      action({
        name: "aa_table_editor",
        url: "../sys_action/checkoutaadoc.xml",
      }),
      { item: item() },
    );
    expect(result.kind).toBe("client");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_AA_TABLE_RETIRED);
  });

  it("Lifecycle Analysis javascript: URL never navigates (#8116)", async () => {
    const onShowLifecycleAnalysis = vi.fn();
    const result = await dispatchAction(
      action({ name: "Lifecycle_Analysis", url: "javascript:alert(1)" }),
      { item: item(), onShowLifecycleAnalysis },
    );
    expect(result.kind).toBe("client");
    expect(onShowLifecycleAnalysis).toHaveBeenCalledWith(
      expect.objectContaining({ id: "42" }),
    );
    expect(safeNavigateMock).not.toHaveBeenCalled();
  });

  it("New Item host with no folder asks for a folder", async () => {
    const result = await dispatchAction(action({ name: "Create_New_Item" }), {
      item: null,
      folderPath: null,
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_FOLDER);
  });

  it("pasteaslink shares the item into the open folder (#8205)", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("", { status: 200 }),
    );
    const result = await dispatchAction(action({ name: "pasteaslink" }), {
      item: item({ path: "/Sites/Demo/page" }),
      folderPath: "/Assets/Shared",
    });
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/folders/link/item");
    const posted = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Sites/Demo/page",
        targetFolderPath: "/Assets/Shared",
      },
    });
  });

  it("pasteaslink surfaces the already-linked 409 (#8205)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("conflict", { status: 409, statusText: "Conflict" }),
    );
    const result = await dispatchAction(action({ name: "pasteaslink" }), {
      item: item({ path: "/Sites/Demo/page" }),
      folderPath: "/Assets/Shared",
    });
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_LINK_CONFLICT);
  });

  it("pasteaslink needs an item and a folder (#8205)", async () => {
    const fetchMock = vi.spyOn(global, "fetch");
    const noItem = await dispatchAction(action({ name: "pasteaslink" }), {
      item: null,
      folderPath: "/Assets/Shared",
    });
    expect(noItem.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    const noFolder = await dispatchAction(action({ name: "pasteaslink" }), {
      item: item(),
      folderPath: "  ",
    });
    expect(noFolder.messageKey).toBe(EXPLORER_MSG.ACTION_NEEDS_ITEM);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unlinkfromfolder confirms then unlinks without purge (#8205)", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("", { status: 200 }),
    );
    const result = await dispatchAction(
      action({ name: "unlink_from_folder" }),
      {
        item: item({ path: "/Assets/Shared/page" }),
        folderPath: "/Assets/Shared",
        confirm: () => true,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBe(true);
    const [url, init] = fetchMock.mock.calls[0] ?? [];
    expect(String(url)).toContain("/folders/unlink/item");
    const posted = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Assets/Shared/page",
        targetFolderPath: "/Assets/Shared",
      },
    });
  });

  it("unlinkfromfolder cancel does not call the server (#8205)", async () => {
    const fetchMock = vi.spyOn(global, "fetch");
    const result = await dispatchAction(
      action({ name: "unlinkfromfolder" }),
      {
        item: item({ path: "/Assets/Shared/page" }),
        folderPath: "/Assets/Shared",
        confirm: () => false,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.refresh).toBeUndefined();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("unlinkfromfolder surfaces the last-folder 409 (#8205)", async () => {
    vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("conflict", { status: 409, statusText: "Conflict" }),
    );
    const result = await dispatchAction(
      action({ name: "unlinkfromfolder" }),
      {
        item: item({ path: "/Assets/only/page" }),
        folderPath: "/Assets/only",
        confirm: () => true,
      },
    );
    expect(result.kind).toBe("rest");
    expect(result.messageKey).toBe(EXPLORER_MSG.ACTION_UNLINK_CONFLICT);
  });

  it("unlinkfromfolder derives the parent folder from the item path (#8205)", async () => {
    const fetchMock = vi.spyOn(global, "fetch").mockResolvedValueOnce(
      new Response("", { status: 200 }),
    );
    const result = await dispatchAction(
      action({ name: "unlink_from_folder" }),
      {
        item: item({ path: "/Assets/Shared/page" }),
        confirm: () => true,
      },
    );
    expect(result.refresh).toBe(true);
    const [, init] = fetchMock.mock.calls[0] ?? [];
    const posted = JSON.parse(String(init?.body ?? "{}")) as Record<string, unknown>;
    expect(posted).toEqual({
      MoveFolderItem: {
        itemPath: "/Assets/Shared/page",
        targetFolderPath: "/Assets/Shared",
      },
    });
  });
});
