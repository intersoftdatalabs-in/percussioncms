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

import { describe, expect, it } from "vitest";
import type { MenuAction, PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import {
  canOpenIaRelationships,
  filterContextMenuActions,
  filterEnabledMenuActions,
  filterToolbarActions,
  isPurgeActionName,
  isRecycledRow,
  isRestoreActionName,
  normalizeMenuActionTree,
  prepareMenuActionTree,
  prepareToolbarActions,
  unwrapMenuActionChildren,
  withExplorerRecycleActions,
  isActionAllowedOnSurface,
  isToolbarPublishNowHidden,
  isToolbarTakedownHidden,
  isToolbarStageHidden,
  isToolbarScheduleHidden,
  isToolbarClearScheduleHidden,
  isToolbarPublishingHistoryHidden,
  isToolbarEditorActionHidden,
  isClientHandledAction,
  isDesktopOnlyActionUrl,
  isWebExecutableLeaf,
} from "../../../main/ts/contentExplorer/actionEnablement";
import { bindExplorerPathItemId } from "../../../main/ts/api/contentExplorer/pathItemId";

const BASE = "http://localhost:9992/Rhythmyx/cm/app/spa.jsp?entry=explorer";

function leaf(
  partial: Partial<MenuAction> & Pick<MenuAction, "name">,
): MenuAction {
  return {
    label: partial.label ?? partial.name,
    sortRank: partial.sortRank ?? 1,
    menuType: partial.menuType ?? "MENUITEM",
    ...partial,
  };
}

describe("isClientHandledAction", () => {
  it("treats missing / blank / CLIENT sentinel URLs as client-handled", () => {
    expect(isClientHandledAction(leaf({ name: "open" }))).toBe(true);
    expect(isClientHandledAction(leaf({ name: "open", url: "" }))).toBe(true);
    expect(isClientHandledAction(leaf({ name: "open", url: "  " }))).toBe(true);
    expect(isClientHandledAction(leaf({ name: "open", url: "CLIENT" }))).toBe(
      true,
    );
    expect(isClientHandledAction(leaf({ name: "open", url: "client" }))).toBe(
      true,
    );
  });

  it("treats real URLs as not client-handled", () => {
    expect(
      isClientHandledAction(
        leaf({ name: "edit", url: "/Rhythmyx/cm/app/editAsset.jsp?id=1" }),
      ),
    ).toBe(false);
  });
});

describe("isDesktopOnlyActionUrl / isWebExecutableLeaf", () => {
  it("flags javascript:, file:, and custom app protocols as desktop-only", () => {
    expect(isDesktopOnlyActionUrl("javascript:alert(1)", BASE)).toBe(true);
    expect(isDesktopOnlyActionUrl("file:///C:/secret", BASE)).toBe(true);
    expect(isDesktopOnlyActionUrl("rxapp://launch-cx", BASE)).toBe(true);
    expect(isDesktopOnlyActionUrl("applet:foo", BASE)).toBe(true);
  });

  it("allows relative CMS paths and same-origin http(s)", () => {
    expect(isDesktopOnlyActionUrl("/Rhythmyx/sys_ActionPage/panel.html", BASE)).toBe(
      false,
    );
    expect(
      isDesktopOnlyActionUrl(
        "http://localhost:9992/Rhythmyx/cm/app/editAsset.jsp",
        BASE,
      ),
    ).toBe(false);
    expect(isDesktopOnlyActionUrl("CLIENT", BASE)).toBe(false);
    expect(isDesktopOnlyActionUrl(undefined, BASE)).toBe(false);
  });

  it("marks leaves with desktop-only URLs as non-executable", () => {
    expect(
      isWebExecutableLeaf(
        leaf({ name: "bad", url: "javascript:void(0)" }),
        BASE,
      ),
    ).toBe(false);
    expect(
      isWebExecutableLeaf(
        leaf({ name: "ok", url: "/Rhythmyx/cm/app/editAsset.jsp" }),
        BASE,
      ),
    ).toBe(true);
    expect(isWebExecutableLeaf(leaf({ name: "client-only" }), BASE)).toBe(true);
    expect(
      isWebExecutableLeaf(
        leaf({
          name: "Flush_Cache",
          url: "../sys_uiSupport/flushcache.html",
        }),
        BASE,
      ),
    ).toBe(true);
  });
});

describe("isActionAllowedOnSurface", () => {
  it("hides CONTEXTMENU roots on the toolbar but keeps them for context menu", () => {
    const ctxRoot = leaf({
      name: "cx-popup",
      menuType: "CONTEXTMENU",
    });
    expect(isActionAllowedOnSurface(ctxRoot, "toolbar")).toBe(false);
    expect(isActionAllowedOnSurface(ctxRoot, "contextmenu")).toBe(true);
  });

  it("allows MENUITEM and MENU on both surfaces", () => {
    expect(
      isActionAllowedOnSurface(leaf({ name: "open", menuType: "MENUITEM" }), "toolbar"),
    ).toBe(true);
    expect(
      isActionAllowedOnSurface(
        leaf({ name: "file", menuType: "MENU", children: [] }),
        "contextmenu",
      ),
    ).toBe(true);
  });
});

describe("filterEnabledMenuActions", () => {
  it("drops desktop-only leaves and empty cascade parents", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open", sortRank: 1 }),
      leaf({ name: "evil", url: "javascript:alert(1)", sortRank: 2 }),
      {
        name: "file",
        label: "File",
        sortRank: 3,
        menuType: "MENU",
        children: [
          leaf({ name: "desktop-only", url: "rxapp://cx" }),
          leaf({ name: "nested-ok", url: "/Rhythmyx/ok" }),
        ],
      },
      {
        name: "empty-after-filter",
        label: "Empty",
        sortRank: 4,
        menuType: "MENU",
        children: [leaf({ name: "gone", url: "file:///tmp/x" })],
      },
    ];

    const filtered = filterToolbarActions(actions, BASE);
    expect(filtered.map((a) => a.name)).toEqual(["open", "file"]);
    const file = filtered.find((a) => a.name === "file");
    expect(file?.children?.map((c) => c.name)).toEqual(["nested-ok"]);
  });

  it("keeps CONTEXTMENU roots only on the context-menu surface", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open", menuType: "MENUITEM" }),
      {
        name: "cx-root",
        label: "CX",
        sortRank: 2,
        menuType: "CONTEXTMENU",
        children: [leaf({ name: "cx-child" })],
      },
    ];

    expect(filterToolbarActions(actions, BASE).map((a) => a.name)).toEqual([
      "open",
    ]);
    expect(filterContextMenuActions(actions, BASE).map((a) => a.name)).toEqual([
      "open",
      "cx-root",
    ]);
  });

  it("returns empty for null/empty input without throwing", () => {
    expect(filterEnabledMenuActions(null, { surface: "toolbar", baseHref: BASE })).toEqual(
      [],
    );
    expect(filterEnabledMenuActions([], { surface: "toolbar", baseHref: BASE })).toEqual(
      [],
    );
  });

  it("keeps the Arrange cascade as a context-menu pivot (#6889)", () => {
    // Seeded Arrange children carry legacy relative sys_rcSupport URLs —
    // same-origin, so the SPA keeps them as web-executable leaves and the
    // MENU parent survives as a nested pivot instead of dropping.
    const actions: MenuAction[] = [
      {
        name: "Arrange",
        label: "Arrange",
        sortRank: 1,
        menuType: "MENU",
        children: [
          leaf({
            name: "Arrange_MoveUpLeft",
            url: "../sys_rcSupport/updaterelateditems.html",
          }),
          leaf({
            name: "Arrange_MoveDownRight",
            url: "../sys_rcSupport/updaterelateditems.html",
          }),
          leaf({
            name: "Arrange_ChangeTemplateSlot",
            url: "../sys_rcSupport/modifyslotitem.html",
          }),
          leaf({
            name: "Arrange_Remove",
            url: "../sys_rcSupport/updaterelateditems.html",
          }),
        ],
      },
    ];
    const filtered = filterContextMenuActions(actions, BASE);
    expect(filtered.map((a) => a.name)).toEqual(["Arrange"]);
    expect(filtered[0]?.children?.map((c) => c.name)).toEqual([
      "Arrange_MoveUpLeft",
      "Arrange_MoveDownRight",
      "Arrange_ChangeTemplateSlot",
      "Arrange_Remove",
    ]);
  });

  it("collapses descendant names that were also dumped as toolbar roots (#3560)", () => {
    const actions: MenuAction[] = [
      {
        name: "View",
        label: "View",
        sortRank: 1,
        menuType: "MENU",
        children: [
          leaf({ name: "View_Properties", url: "/Rhythmyx/ok" }),
          leaf({ name: "Flush_Cache", url: "/Rhythmyx/flush" }),
        ],
      },
      leaf({ name: "View_Properties", url: "/Rhythmyx/ok", sortRank: 2 }),
      leaf({ name: "Open", url: "/Rhythmyx/open", sortRank: 3 }),
    ];
    const filtered = filterToolbarActions(actions, BASE);
    expect(filtered.map((a) => a.name)).toEqual(["View", "Open"]);
    expect(filtered[0]?.children?.map((c) => c.name)).toEqual(["Flush_Cache"]);
    const withPage = filterToolbarActions(actions, BASE, {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    });
    expect(withPage.map((a) => a.name)).toEqual([
      "View",
      "Open",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(withPage[0]?.children?.map((c) => c.name)).toEqual([
      "View_Properties",
      "Flush_Cache",
    ]);
  });

  it("unwraps envelope children before toolbar enablement (#3560)", () => {
    const actions = [
      {
        name: "Create",
        label: "Create",
        sortRank: 1,
        menuType: "MENU",
        children: {
          ActionMenu: [
            leaf({ name: "Translate", url: "/Rhythmyx/translate" }),
            leaf({ name: "gone", url: "javascript:void(0)" }),
          ],
        },
      } as unknown as MenuAction,
    ];
    expect(
      unwrapMenuActionChildren(actions[0].children).map((c) => c.name),
    ).toEqual(["Translate", "gone"]);
    const filtered = filterToolbarActions(actions, BASE);
    expect(filtered.map((a) => a.name)).toEqual(["Create"]);
    expect(filtered[0]?.children?.map((c) => c.name)).toEqual(["Translate"]);
    expect(
      prepareToolbarActions(normalizeMenuActionTree(actions)).map((a) => a.name),
    ).toEqual(["Create"]);
  });

  it("keeps MENU children nested rather than hoisting them to the toolbar (#3379)", () => {
    const actions: MenuAction[] = [
      {
        name: "file",
        label: "File",
        sortRank: 1,
        menuType: "MENU",
        children: [
          leaf({ name: "open", url: "/Rhythmyx/ok" }),
          leaf({ name: "saveAs", url: "/Rhythmyx/saveas" }),
        ],
      },
    ];
    const filtered = filterToolbarActions(actions, BASE);
    expect(filtered.map((a) => a.name)).toEqual(["file"]);
    expect(filtered[0]?.children?.map((c) => c.name)).toEqual(["open", "saveAs"]);
  });

  it("does not mutate the input tree", () => {
    const child = leaf({ name: "child", url: "javascript:x" });
    const parent: MenuAction = {
      name: "parent",
      label: "Parent",
      sortRank: 1,
      menuType: "MENU",
      children: [child, leaf({ name: "keep" })],
    };
    const input = [parent];
    const filtered = filterToolbarActions(input, BASE);
    expect(input[0].children?.length).toBe(2);
    expect(filtered[0].children?.map((c) => c.name)).toEqual(["keep"]);
    expect(filtered[0]).not.toBe(input[0]);
  });

  it("hides toolbar Publish Now until a page, asset, or folder is selected (#3467)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    expect(filterToolbarActions(actions, BASE, null).map((a) => a.name)).toEqual(
      ["open"],
    );
    expect(
      filterToolbarActions(actions, BASE, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }).map((a) => a.name),
    ).toEqual(["open", "Publish_Now", "Stage", "Remove_from_Staging"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }).map((a) => a.name),
    ).toEqual([
      "open",
      "Publish_Now",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(
      isToolbarPublishNowHidden(leaf({ name: "Publish_Now" }), null),
    ).toBe(true);
  });

  it("hides the FastForward EI Publish Now alias until an item or folder is selected", () => {
    const alias = leaf({ name: "EI_Publish_Now", label: "EI Publish Now" });
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(isToolbarPublishNowHidden(alias, null)).toBe(true);
    expect(
      isToolbarPublishNowHidden(alias, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }),
    ).toBe(false);
    expect(isToolbarPublishNowHidden(alias, page)).toBe(false);
    expect(
      filterToolbarActions([leaf({ name: "open" }), alias], BASE, null).map(
        (a) => a.name,
      ),
    ).toEqual(["open"]);
    expect(
      filterToolbarActions([leaf({ name: "open" }), alias], BASE, page).map(
        (a) => a.name,
      ),
    ).toContain("EI_Publish_Now");
    expect(
      filterContextMenuActions([leaf({ name: "open" }), alias], BASE, page).map(
        (a) => a.name,
      ),
    ).toContain("EI_Publish_Now");
  });

  it("shows context-menu Publish Now and Stage children for a folder and a page (#4945, #6419)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    const folder = {
      id: "1",
      name: "Sites",
      path: "/Sites",
      type: "folder",
    };
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(
      filterContextMenuActions(actions, BASE, folder).map((a) => a.name),
    ).toEqual(["open", "Publish_Now", "Stage", "Remove_from_Staging"]);
    expect(
      filterContextMenuActions(actions, BASE, page).map((a) => a.name),
    ).toEqual([
      "open",
      "Publish_Now",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
  });

  it("injects Take Down for a page and hides it for folders (#4533)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    expect(
      filterToolbarActions(actions, BASE, null).map((a) => a.name),
    ).toEqual(["open"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }).map((a) => a.name),
    ).toEqual(["open", "Publish_Now", "Stage", "Remove_from_Staging"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }).map((a) => a.name),
    ).toEqual([
      "open",
      "Publish_Now",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(
      isToolbarTakedownHidden(leaf({ name: "Take_Down" }), null),
    ).toBe(true);
    expect(
      isToolbarTakedownHidden(
        leaf({ name: "Take_Down" }),
        {
          id: "42",
          name: "Home",
          path: "/Sites/Demo/Home",
          type: "percPage",
          category: "page",
          leaf: true,
        },
      ),
    ).toBe(false);
  });

  it("does not duplicate Take Down when the catalog already has it", () => {
    const actions: MenuAction[] = [
      leaf({ name: "Take_Down", label: "Take Down" }),
    ];
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(
      filterToolbarActions(actions, BASE, page).map((a) => a.name),
    ).toEqual([
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(
      filterToolbarActions(actions, BASE, page, true).map((a) => a.name),
    ).toContain("Force_Checkin");
    expect(
      filterToolbarActions(actions, BASE, null).map((a) => a.name),
    ).not.toEqual(expect.arrayContaining(["Check_Out", "Check_In"]));
    expect(
      filterToolbarActions(actions, BASE, page, false).map((a) => a.name),
    ).not.toContain("Force_Checkin");
  });

  it("injects Stage and Remove from Staging for a page and a folder (#4546, #6419)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    expect(
      filterToolbarActions(actions, BASE, null).map((a) => a.name),
    ).toEqual(["open"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }).map((a) => a.name),
    ).toEqual(["open", "Publish_Now", "Stage", "Remove_from_Staging"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }).map((a) => a.name),
    ).toEqual([
      "open",
      "Publish_Now",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(isToolbarStageHidden(leaf({ name: "Stage" }), null)).toBe(true);
    expect(
      isToolbarStageHidden(leaf({ name: "Remove_from_Staging" }), {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }),
    ).toBe(false);
    expect(
      isToolbarStageHidden(leaf({ name: "Stage" }), {
        id: "9",
        name: "NoPath",
        type: "folder",
      }),
    ).toBe(true);
    expect(
      isToolbarStageHidden(leaf({ name: "Stage" }), {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }),
    ).toBe(false);
  });

  it("does not duplicate Stage or Remove from Staging when the catalog already has them", () => {
    const actions: MenuAction[] = [
      leaf({ name: "Stage", label: "Stage" }),
      leaf({ name: "Remove_from_Staging", label: "Remove from Staging" }),
    ];
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(
      filterToolbarActions(actions, BASE, page).map((a) => a.name),
    ).toEqual([
      "Stage",
      "Remove_from_Staging",
      "Take_Down",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
  });

  it("injects Schedule for a page and hides it for folders (#4547)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    expect(
      filterToolbarActions(actions, BASE, null).map((a) => a.name),
    ).toEqual(["open"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }).map((a) => a.name),
    ).toEqual(["open", "Publish_Now", "Stage", "Remove_from_Staging"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }).map((a) => a.name),
    ).toEqual([
      "open",
      "Publish_Now",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(
      isToolbarClearScheduleHidden(
        leaf({ name: "Clear_Scheduled_Dates" }),
        null,
      ),
    ).toBe(true);
    expect(isToolbarScheduleHidden(leaf({ name: "Schedule" }), null)).toBe(
      true,
    );
    expect(
      isToolbarScheduleHidden(leaf({ name: "Schedule" }), {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }),
    ).toBe(false);
  });

  it("does not duplicate Schedule when the catalog already has it", () => {
    const actions: MenuAction[] = [
      leaf({ name: "Schedule", label: "Schedule" }),
    ];
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(
      filterToolbarActions(actions, BASE, page).map((a) => a.name),
    ).toEqual([
      "Schedule",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
  });

  it("injects Publishing History for a page and hides it for folders (#4559)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Publish_Now", label: "Publish Now" }),
    ];
    expect(
      filterToolbarActions(actions, BASE, null).map((a) => a.name),
    ).toEqual(["open"]);
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(filterToolbarActions(actions, BASE, page).map((a) => a.name)).toEqual(
      [
        "open",
        "Publish_Now",
        "Take_Down",
        "Stage",
        "Remove_from_Staging",
        "Schedule",
        "Clear_Scheduled_Dates",
        "Publishing_History",
        "Check_Out",
        "Check_In",
      ],
    );
    expect(
      isToolbarPublishingHistoryHidden(
        leaf({ name: "Publishing_History" }),
        null,
      ),
    ).toBe(true);
    expect(
      isToolbarPublishingHistoryHidden(
        leaf({ name: "Publishing_History" }),
        page,
      ),
    ).toBe(false);
  });

  it("does not duplicate Publishing History when the catalog already has it", () => {
    const actions: MenuAction[] = [
      leaf({ name: "Publishing_History", label: "Publishing History" }),
    ];
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    expect(
      filterToolbarActions(actions, BASE, page).map((a) => a.name),
    ).toEqual([
      "Publishing_History",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Check_Out",
      "Check_In",
    ]);
  });

  it("unwraps envelope children and collapses dumped descendants on the context menu (#3629)", () => {
    const actions = [
      {
        name: "View",
        label: "View",
        sortRank: 1,
        menuType: "MENU",
        children: {
          ActionMenuList: [
            leaf({ name: "View_Properties", url: "/Rhythmyx/ok" }),
            leaf({ name: "gone", url: "javascript:void(0)" }),
          ],
        },
      } as unknown as MenuAction,
      leaf({ name: "View_Properties", url: "/Rhythmyx/ok", sortRank: 2 }),
      leaf({ name: "Open", url: "/Rhythmyx/open", sortRank: 3 }),
    ];
    expect(
      unwrapMenuActionChildren(actions[0].children).map((c) => c.name),
    ).toEqual(["View_Properties", "gone"]);
    const page = {
      id: "42",
      name: "Home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "page",
      leaf: true,
    };
    // No selection: View_Properties is editor-scoped (#3638) so View
    // becomes empty after the javascript child is dropped.
    expect(filterContextMenuActions(actions, BASE).map((a) => a.name)).toEqual([
      "Open",
    ]);
    const filtered = filterContextMenuActions(actions, BASE, page);
    expect(filtered.map((a) => a.name)).toEqual([
      "View",
      "Open",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(filtered[0]?.children?.map((c) => c.name)).toEqual([
      "View_Properties",
    ]);
    expect(
      prepareMenuActionTree(normalizeMenuActionTree(actions)).map((a) => a.name),
    ).toEqual(["View", "Open"]);
    expect(prepareToolbarActions(actions).map((a) => a.name)).toEqual([
      "View",
      "Open",
    ]);
  });

  it("hides toolbar Edit until a page or asset is selected (#3638)", () => {
    const actions: MenuAction[] = [
      leaf({ name: "open" }),
      leaf({ name: "Edit", label: "Edit" }),
      leaf({ name: "Quick_Edit", label: "Quick Edit" }),
    ];
    expect(filterToolbarActions(actions, BASE, null).map((a) => a.name)).toEqual(
      ["open"],
    );
    expect(
      filterToolbarActions(actions, BASE, {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }).map((a) => a.name),
    ).toEqual(["open", "Stage", "Remove_from_Staging"]);
    expect(
      filterToolbarActions(actions, BASE, {
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "page",
        leaf: true,
      }).map((a) => a.name),
    ).toEqual([
      "open",
      "Edit",
      "Quick_Edit",
      "Take_Down",
      "Stage",
      "Remove_from_Staging",
      "Schedule",
      "Clear_Scheduled_Dates",
      "Publishing_History",
      "Check_Out",
      "Check_In",
    ]);
    expect(isToolbarEditorActionHidden(leaf({ name: "Edit" }), null)).toBe(true);
    expect(
      isToolbarEditorActionHidden(leaf({ name: "open" }), {
        id: "1",
        name: "Sites",
        path: "/Sites",
        type: "folder",
      }),
    ).toBe(false);
  });
});

describe("canOpenIaRelationships (#3811)", () => {
  const assetTitle: PSPathItem = {
    id: "New-percSimpleTextAsset-20260820165542",
    name: "New-percSimpleTextAsset-20260820165542",
    path: "/Assets/uploads/New-percSimpleTextAsset-20260820165542",
    type: "percSimpleTextAsset",
    category: "ASSET",
    leaf: true,
  };

  it("enables Admin for a selected asset with a GUID or numeric id", () => {
    expect(
      canOpenIaRelationships({
        ...assetTitle,
        id: "1-101-708",
      }),
    ).toBe(true);
    expect(
      canOpenIaRelationships({
        id: "42",
        name: "Home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "PAGE",
        leaf: true,
      }),
    ).toBe(true);
  });

  it("stays off for timestamped asset titles until sys_contentid is bound", () => {
    expect(canOpenIaRelationships(assetTitle)).toBe(false);
    const bound = bindExplorerPathItemId({
      ...assetTitle,
      displayProperties: { sys_contentid: "708" },
    });
    expect(canOpenIaRelationships(bound)).toBe(true);
  });

  it("stays off for folders and empty selection", () => {
    expect(canOpenIaRelationships(null)).toBe(false);
    expect(
      canOpenIaRelationships({
        id: "uploads",
        name: "uploads",
        path: "/Assets/uploads",
        type: "Folder",
        category: "FOLDER",
      }),
    ).toBe(false);
  });
});

describe("withExplorerRecycleActions (#6254)", () => {
  const recycledPage: PSPathItem = {
    id: "42",
    name: "old-page",
    path: "/Recycling/Sites/Demo/old-page",
    type: "percPage",
    category: "PAGE",
  };
  const recycledFolder: PSPathItem = {
    id: "43",
    name: "old-assets",
    path: "/Recycling/Assets/old-assets",
    type: "Folder",
    category: "FOLDER",
  };
  const livePage: PSPathItem = {
    id: "44",
    name: "home",
    path: "/Sites/Demo/home",
    type: "percPage",
    category: "PAGE",
  };

  it("names recycle matchers", () => {
    expect(isRestoreActionName("Restore")).toBe(true);
    expect(isRestoreActionName("restore")).toBe(true);
    expect(isRestoreActionName("Take_Down")).toBe(false);
    expect(isPurgeActionName("Purge")).toBe(true);
    expect(isPurgeActionName("purge")).toBe(true);
    expect(isPurgeActionName("Restore")).toBe(false);
  });

  it("detects recycled rows with an id", () => {
    expect(isRecycledRow(recycledPage)).toBe(true);
    expect(isRecycledRow(recycledFolder)).toBe(true);
    expect(isRecycledRow(livePage)).toBe(false);
    expect(isRecycledRow(null)).toBe(false);
    expect(isRecycledRow({ ...recycledPage, id: "" })).toBe(false);
  });

  it("injects Restore + Purge on recycled rows only", () => {
    expect(withExplorerRecycleActions([], recycledPage).map((a) => a.name)).toEqual([
      "Restore",
      "Purge",
    ]);
    expect(withExplorerRecycleActions([], recycledFolder).map((a) => a.name)).toEqual([
      "Restore",
      "Purge",
    ]);
    expect(withExplorerRecycleActions([], livePage)).toEqual([]);
    expect(withExplorerRecycleActions([leaf({ name: "Edit" })], livePage).map((a) => a.name)).toEqual([
      "Edit",
    ]);
  });

  it("does not duplicate injected or catalog Restore/Purge", () => {
    const seeded: MenuAction[] = [
      leaf({ name: "Edit" }),
      leaf({ name: "Restore" }),
      leaf({ name: "Purge" }),
    ];
    expect(withExplorerRecycleActions(seeded, recycledPage).map((a) => a.name)).toEqual([
      "Edit",
      "Restore",
      "Purge",
    ]);
  });

  it("exposes Restore + Purge on the recycled-row context menu", () => {
    const names = filterContextMenuActions([], BASE, recycledPage).map((a) => a.name);
    expect(names).toContain("Restore");
    expect(names).toContain("Purge");
  });

  it("keeps Restore + Purge off the live-row context menu", () => {
    const names = filterContextMenuActions([], BASE, livePage).map((a) => a.name);
    expect(names).not.toContain("Restore");
    expect(names).not.toContain("Purge");
  });
});
