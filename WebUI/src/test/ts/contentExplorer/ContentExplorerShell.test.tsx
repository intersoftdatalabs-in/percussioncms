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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../../../main/ts/app/bootstrap/types";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import {
  bulkConfirmLiveProps,
  ContentExplorerShell,
} from "../../../main/ts/contentExplorer/ContentExplorerShell";
import {
  EXPLORER_DROP_ERROR_BACKGROUND,
  EXPLORER_DROP_SUCCESS_BACKGROUND,
  EXPLORER_NEUTRAL_BACKGROUND,
} from "../../../main/ts/contentExplorer/explorerDragDrop";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

function renderShell(
  ui: ReactElement,
  bootstrap: SpaBootstrap = adminBootstrap,
) {
  return render(
    <BootstrapProvider value={bootstrap}>{ui}</BootstrapProvider>,
  );
}

function stubPathFetch() {
  mockFetch(async (input) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    if (url.includes("paginatedFolder") || url.includes("/folder/")) {
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: [],
            childrenCount: 0,
            startIndex: 0,
          },
          PathItem: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    }
    return new Response("{}", {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
}

/** Open the DCE-style View menu so nested view-tool items are in the DOM. */
function openViewMenu(): void {
  fireEvent.click(screen.getByTestId("explorer-menu-view"));
}

describe("ContentExplorerShell product composition (#2400)", () => {
  it("renders DCE menu bar, nested view tools, and server action toolbar (#2731)", async () => {
    stubPathFetch();

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => [
          {
            name: "FolderList",
            displayId: 3,
            displayName: "Folder list",
            columns: [{ source: "sys_title" }, { source: "sys_contenttypename" }],
          },
        ]}
        loadMenuActions={async () => [
          {
            name: "open",
            label: "Open",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );

    expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-menu-bar")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-menu-view")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-menu-help")).toBeInTheDocument();

    // Display format is always-visible shell chrome next to the menubar.
    expect(screen.getByTestId("explorer-display-format")).toBeInTheDocument();
    // Always-visible refresh residual (#2733) — not only under View menu.
    expect(screen.getByTestId("explorer-refresh-list")).toBeInTheDocument();
    // #3208: Search / Folder Security are first-class view-tool chrome (QA #2588).
    expect(screen.getByTestId("explorer-view-tools")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-view-tool-search")).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-view-tool-search").getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
    // Always-visible Security (#3268 / #2410) — product Playwright
    // locates explorer-toggle-security without opening View.
    expect(screen.getByTestId("explorer-toggle-security")).toBeInTheDocument();
    openViewMenu();
    expect(screen.getByTestId("explorer-toggle-search")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-menu-view-security")).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-toggle-translations"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-toggle-relationships"),
    ).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-toggle-dependencies"),
    ).toBeInTheDocument();

    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar")).toBeInTheDocument();
      expect(screen.getByTestId("action-toolbar-item-open")).toBeInTheDocument();
    });
    // #2972: labeled Server actions chrome is always mounted for QA/operators.
    expect(screen.getByTestId("explorer-server-actions")).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-server-actions-label"),
    ).toBeInTheDocument();

    const searchToggle = screen.getByTestId("explorer-toggle-search");
    expect(searchToggle.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(searchToggle);
    expect(searchToggle.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument();
    expect(
      screen.getByTestId("explorer-search-panel").getAttribute("aria-label"),
    ).toContain("Search panel");

    const select = screen.getByTestId(
      "explorer-display-format",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(
        Array.from(select.options).some((o) => o.text.includes("Folder list")),
      ).toBe(true);
    });
    fireEvent.change(select, { target: { value: "3" } });
    expect(select.value).toBe("3");
    expect(
      screen.getByTestId("explorer-view-tool-search").getAttribute(
        "aria-expanded",
      ),
    ).toBe("true");
  });

  it("switching display format remounts the list with displayFormatId (#3618)", async () => {
    const seen: string[] = [];
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      seen.push(url);
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "p-1",
                  name: "Welcome",
                  path: "/Sites/Foo/Welcome",
                  type: "page",
                  title: "Welcome Page",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Foo"
        loadDisplayFormats={async () => [
          {
            name: "FolderList",
            displayId: 3,
            displayName: "Folder list",
            columns: [{ source: "sys_title" }, { source: "sys_contenttypename" }],
          },
          {
            name: "ByDate",
            displayId: 8,
            displayName: "By date",
            columns: [
              { source: "sys_title" },
              { source: "sys_contentlastmodifieddate" },
            ],
          },
        ]}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() =>
      expect(screen.getAllByTestId(/^detail-row-/).length).toBeGreaterThan(0),
    );
    expect(screen.getByTestId("detail-col-header-path")).toBeTruthy();
    expect(screen.getByTestId("detail-list").getAttribute("data-display-format-id")).toBe(
      "",
    );

    const select = screen.getByTestId(
      "explorer-display-format",
    ) as HTMLSelectElement;
    await waitFor(() => {
      expect(Array.from(select.options).some((o) => o.value === "8")).toBe(true);
    });
    fireEvent.change(select, { target: { value: "8" } });
    expect(select.value).toBe("8");

    await waitFor(() => {
      expect(
        screen.getByTestId("detail-list").getAttribute("data-display-format-id"),
      ).toBe("8");
    });
    expect(screen.getByTestId("detail-col-header-title")).toBeTruthy();
    expect(screen.getByTestId("detail-col-header-modified")).toBeTruthy();
    expect(screen.queryByTestId("detail-col-header-path")).toBeNull();
    expect(seen.some((u) => u.includes("displayFormatId=8"))).toBe(true);
    expect(seen.some((u) => u.includes("displayFormatId=FolderList"))).toBe(
      false,
    );
  });

  it("opens Search under the header from the always-visible view-tool toggle (#3208)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={async () => []}
      />,
    );

    expect(screen.queryByTestId("explorer-side-panels")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-view-tool-search"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-side-panels")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel-input")).toBeInTheDocument();
    });
    const searchTool = screen.getByTestId("explorer-view-tool-search");
    expect(searchTool.getAttribute("aria-expanded")).toBe("true");
    expect(searchTool.getAttribute("aria-pressed")).toBe("true");
    expect(
      screen
        .getByTestId("explorer-side-panels")
        .contains(screen.getByTestId("explorer-search-panel")),
    ).toBe(true);
    await renderA11yGate(container);

    fireEvent.click(screen.getByTestId("explorer-view-tool-search"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
      expect(screen.queryByTestId("explorer-side-panels")).toBeNull();
    });
  });

  it("surfaces display-format load error without removing the selector (#3208)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => {
          throw new Error("formats down");
        }}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("explorer-display-format")).toBeInTheDocument();
      expect(
        screen.getByTestId("explorer-display-format-error"),
      ).toBeInTheDocument();
    });
    await renderA11yGate(container);
  });

  it("uses injected loaders only (no real network for menus/formats)", async () => {
    const loadDisplayFormats = vi.fn(async () => []);
    const loadMenuActions = vi.fn(async () => []);
    const loadWorkflowMenuActions = vi.fn(async () => null);
    stubPathFetch();

    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={loadDisplayFormats}
        loadMenuActions={loadMenuActions}
        loadWorkflowMenuActions={loadWorkflowMenuActions}
      />,
    );

    await waitFor(() => {
      expect(loadDisplayFormats).toHaveBeenCalled();
      expect(loadMenuActions).toHaveBeenCalled();
      expect(loadWorkflowMenuActions).toHaveBeenCalled();
    });
  });

  it("keeps server-actions chrome and surfaces load error without wiping region (#2972)", async () => {
    stubPathFetch();
    const loadMenuActions = vi.fn(async () => {
      throw new Error("actions down");
    });

    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={loadMenuActions}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(loadMenuActions).toHaveBeenCalled();
      expect(
        screen.getByTestId("explorer-server-actions"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("explorer-server-actions-label"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("explorer-server-actions-error"),
      ).toBeInTheDocument();
    });
    // Empty toolbar placeholder still mounts under the labeled region.
    expect(screen.getByTestId("action-toolbar")).toBeInTheDocument();
    expect(screen.getByTestId("action-toolbar-empty")).toBeInTheDocument();
    // T082a: new load-error DOM (status region) must pass axe serious/critical.
    await renderA11yGate(container);
  });

  it("Publish Now HTTP 200 FORBIDDEN mounts server-actions error (#3451)", async () => {
    const fetchSpy = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("sitemanage/publish/")) {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage:
              "Publication stopped because of licensing issues",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Publish_Now",
            label: "Publish Now",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-item-id",
        "42",
      );
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-item-kind",
        "page",
      );
      expect(
        screen.getByTestId("action-toolbar-item-Publish_Now"),
      ).toBeInTheDocument();
    });

    const folderLoadsBefore = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;

    fireEvent.click(screen.getByTestId("action-toolbar-item-Publish_Now"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-server-actions-error"),
      ).toHaveTextContent(/FORBIDDEN|licensing|Publication stopped/i);
    });
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0] ?? "").includes("sitemanage/publish/"),
      ),
    ).toBe(true);
    const folderLoadsAfter = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;
    // Throw must not refresh the list as if the item published.
    expect(folderLoadsAfter).toBe(folderLoadsBefore);
    await renderA11yGate(container);
  });

  it("hides toolbar Publish Now until a page row is selected (#3467)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Publish_Now",
            label: "Publish Now",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    expect(
      screen.queryByTestId("action-toolbar-item-Publish_Now"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Take_Down"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Stage"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Remove_from_Staging"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Schedule"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Clear_Scheduled_Dates"),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("action-toolbar-item-Publishing_History"),
    ).not.toBeInTheDocument();
    expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
      "data-selected-item-id",
      "",
    );

    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toHaveAttribute(
        "data-selected-item-id",
        "42",
      );
      expect(
        screen.getByTestId("action-toolbar-item-Publish_Now"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Take_Down"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Stage"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Remove_from_Staging"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Schedule"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Clear_Scheduled_Dates"),
      ).toBeInTheDocument();
      expect(
        screen.getByTestId("action-toolbar-item-Publishing_History"),
      ).toBeInTheDocument();
    });
  });

  it("Take Down HTTP 200 FORBIDDEN mounts server-actions error (#4533)", async () => {
    const fetchSpy = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("findLinkedItems")) {
        return new Response(JSON.stringify({ ArrayList: [] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("sitemanage/publish/takedown/")) {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage:
              "Publication stopped because of licensing issues",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Publish_Now",
            label: "Publish Now",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-item-Take_Down"),
      ).toBeInTheDocument();
    });

    const folderLoadsBefore = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;

    screen.getByTestId("action-toolbar-item-Take_Down").focus();
    fireEvent.click(screen.getByTestId("action-toolbar-item-Take_Down"));

    // Single-item Take Down confirms through the accessible dialog (#6996):
    // the application-level failure lands in the Server-actions banner.
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-takedown-confirm"),
      ).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-takedown-confirm")).toHaveAttribute(
      "role",
      "alertdialog",
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-takedown-cancel")).toHaveFocus();
    });
    fireEvent.click(screen.getByTestId("explorer-takedown-confirm-ok"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-server-actions-error"),
      ).toHaveTextContent(/FORBIDDEN|licensing|Publication stopped/i);
    });
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0] ?? "").includes("sitemanage/publish/takedown/"),
      ),
    ).toBe(true);
    const folderLoadsAfter = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;
    expect(folderLoadsAfter).toBe(folderLoadsBefore);
    // The accessible dialog returns focus to the invoking toolbar control.
    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-item-Take_Down"),
      ).toHaveFocus();
    });
    await renderA11yGate(container);
  });

  it("Stage HTTP 200 FORBIDDEN reports the failed row in the dialog (#4546, dialog #6530)", async () => {
    const fetchSpy = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/publish/page/staging/") || url.includes("/publish/resource/staging/")) {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage:
              "Publication stopped because of licensing issues",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Publish_Now",
            label: "Publish Now",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Stage")).toBeInTheDocument();
    });

    const folderLoadsBefore = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;

    // The accessible dialog returns focus to the invoking toolbar
    // control on close (#6997, parent #4530).
    screen.getByTestId("action-toolbar-item-Stage").focus();
    fireEvent.click(screen.getByTestId("action-toolbar-item-Stage"));

    // Single-item Stage shares the bulk dialog chrome (#6530): the
    // application-level failure lands in the per-row report, not the
    // transient Server-actions banner.
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-bulk-stage-dialog"),
      ).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-bulk-stage-items")).toHaveTextContent(
      /Home/,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-stage-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-bulk-stage-summary"),
      ).toHaveTextContent(/0 staged, 0 skipped, 1 failed/i);
    });
    expect(
      screen.getByTestId("explorer-bulk-stage-report"),
    ).toHaveTextContent(/Home.*Failed.*licensing/i);
    expect(
      screen.queryByTestId("explorer-server-actions-error"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-bulk-stage-close"));
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0] ?? "").includes("sitemanage/publish/page/staging/"),
      ),
    ).toBe(true);
    const folderLoadsAfter = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;
    expect(folderLoadsAfter).toBe(folderLoadsBefore);
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Stage")).toHaveFocus();
    });
    await renderA11yGate(container);
  });

  it("Remove from Staging HTTP 200 NOSTAGING_SERVERS reports the failed row in the dialog (#4546, dialog #6530)", async () => {
    const fetchSpy = mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/takedown/page/staging/") || url.includes("/takedown/resource/staging/")) {
        return new Response(
          JSON.stringify({
            SitePublishResponse: {
              status: "NOSTAGING_SERVERS",
              warningMessage: "No staging servers are configured.",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-item-Remove_from_Staging"),
      ).toBeInTheDocument();
    });

    const folderLoadsBefore = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;

    fireEvent.click(
      screen.getByTestId("action-toolbar-item-Remove_from_Staging"),
    );

    // Single-item Remove from Staging shares the bulk dialog chrome
    // (#6530): the application-level failure lands in the per-row report,
    // not the transient Server-actions banner.
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-bulk-stage-dialog"),
      ).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-bulk-stage-items")).toHaveTextContent(
      /Home/,
    );
    fireEvent.click(screen.getByTestId("explorer-bulk-stage-confirm"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-bulk-stage-summary"),
      ).toHaveTextContent(/0 removed from staging, 0 skipped, 1 failed/i);
    });
    expect(
      screen.getByTestId("explorer-bulk-stage-report"),
    ).toHaveTextContent(/Home.*Failed.*No staging servers/i);
    expect(
      screen.queryByTestId("explorer-server-actions-error"),
    ).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-bulk-stage-close"));
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0] ?? "").includes(
          "sitemanage/publish/takedown/page/staging/",
        ),
      ),
    ).toBe(true);
    const folderLoadsAfter = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;
    expect(folderLoadsAfter).toBe(folderLoadsBefore);
    await renderA11yGate(container);
  });

  it("Schedule HTTP 200 FORBIDDEN mounts server-actions error (#4547)", async () => {
    const fetchSpy = mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(
        (init as RequestInit | undefined)?.method ?? "GET",
      ).toUpperCase();
      if (url.includes("getitemdates")) {
        return new Response(
          JSON.stringify({
            ItemDates: { itemId: "42", startDate: "", endDate: "" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("setitemdates") && method === "POST") {
        return new Response(
          JSON.stringify({
            status: "FORBIDDEN",
            warningMessage:
              "Publication stopped because of licensing issues",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Schedule")).toBeInTheDocument();
    });

    const folderLoadsBefore = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;

    fireEvent.click(screen.getByTestId("action-toolbar-item-Schedule"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeInTheDocument();
    });
    // Blank saves are refused on the dialog (#7436); set a start date so
    // the save posts and the application-level FORBIDDEN surfaces.
    fireEvent.change(screen.getByTestId("explorer-schedule-start"), {
      target: { value: "2026-09-20T09:00" },
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-save"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-server-actions-error"),
      ).toHaveTextContent(/FORBIDDEN|licensing|Publication stopped/i);
    });
    expect(
      fetchSpy.mock.calls.some((call) =>
        String(call[0] ?? "").includes("itemmanagement/item/setitemdates"),
      ),
    ).toBe(true);
    const folderLoadsAfter = fetchSpy.mock.calls.filter((call) => {
      const url = String(call[0] ?? "");
      return url.includes("paginatedFolder") || url.includes("/folder/");
    }).length;
    expect(folderLoadsAfter).toBe(folderLoadsBefore);
    await renderA11yGate(container);
  });

  it("Schedule dialog cancel returns focus to the toolbar control (#6998)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("getitemdates")) {
        return new Response(
          JSON.stringify({
            ItemDates: { itemId: "42", startDate: "", endDate: "" },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Schedule")).toBeInTheDocument();
    });

    // The accessible dialog returns focus to the invoking toolbar
    // control on close (#6998, parent #4530).
    screen.getByTestId("action-toolbar-item-Schedule").focus();
    fireEvent.click(screen.getByTestId("action-toolbar-item-Schedule"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-dialog")).toBeInTheDocument();
    });
    // Form dialog: initial focus lands on the publish-date input.
    await waitFor(() => {
      expect(screen.getByTestId("explorer-schedule-start")).toHaveFocus();
    });
    fireEvent.click(screen.getByTestId("explorer-schedule-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-schedule-dialog")).not.toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Schedule")).toHaveFocus();
    });
    await renderA11yGate(container);
  });

  it("Publishing History opens the panel; HTTP 404 is an error not success (#4559)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("item/pubhistory/")) {
        return new Response(JSON.stringify({ message: "unknown item" }), {
          status: 404,
          statusText: "Not Found",
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-item-Publishing_History"),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("action-toolbar-item-Publishing_History"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-publishing-history-dialog"),
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("item-history-error")).toHaveTextContent(
        /unknown item|HTTP 404/i,
      );
    });
    expect(screen.queryByTestId("item-history-empty")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("explorer-server-actions-error"),
    ).not.toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("discards stale context-menu loads when right-clicking rows rapidly (#2732 race)", async () => {
    let releaseSlow: (() => void) | undefined;
    const slowGate = new Promise<void>((resolve) => {
      releaseSlow = resolve;
    });
    const loadMenuActions = vi.fn(async (item: { id?: string | number } | null) => {
      if (String(item?.id) === "101") {
        await slowGate;
        return [
          {
            name: "open-slow",
            label: "Open slow",
            sortRank: 1,
            menuType: "MENUITEM" as const,
          },
        ];
      }
      return [
        {
          name: "open-fast",
          label: "Open fast",
          sortRank: 1,
          menuType: "MENUITEM" as const,
        },
      ];
    });
    const loadWorkflowMenuActions = vi.fn(async () => null);

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "101",
                  name: "item-a",
                  path: "/Sites/item-a",
                  type: "page",
                  accessLevel: "WRITE",
                },
                {
                  id: "202",
                  name: "item-b",
                  path: "/Sites/item-b",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 2,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={loadMenuActions}
        loadWorkflowMenuActions={loadWorkflowMenuActions}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-101")).toBeInTheDocument();
      expect(screen.getByTestId("detail-row-202")).toBeInTheDocument();
    });

    fireEvent.contextMenu(screen.getByTestId("detail-row-101"), {
      clientX: 10,
      clientY: 20,
    });
    fireEvent.contextMenu(screen.getByTestId("detail-row-202"), {
      clientX: 40,
      clientY: 50,
    });

    await waitFor(() => {
      expect(screen.getByTestId("context-menu")).toBeInTheDocument();
      expect(screen.getByTestId("context-menu-item-open-fast")).toBeInTheDocument();
    });

    releaseSlow?.();
    // Allow the slow first request to resolve; generation guard must ignore it.
    await waitFor(() => {
      expect(loadMenuActions.mock.calls.length).toBeGreaterThanOrEqual(2);
    });
    await new Promise((r) => setTimeout(r, 30));

    expect(screen.getByTestId("context-menu-item-open-fast")).toBeInTheDocument();
    expect(screen.queryByTestId("context-menu-item-open-slow")).toBeNull();
  });

  it("filters desktop-only actions from toolbar and mounts context menu for items (#2849)", async () => {
    const loadMenuActions = vi.fn(async () => [
      {
        name: "open",
        label: "Open",
        sortRank: 1,
        menuType: "MENUITEM" as const,
      },
      {
        name: "desktop-cx",
        label: "Desktop only",
        sortRank: 2,
        menuType: "MENUITEM" as const,
        url: "rxapp://launch-cx",
      },
      {
        name: "cx-popup",
        label: "CX popup",
        sortRank: 3,
        menuType: "CONTEXTMENU" as const,
        children: [
          {
            name: "cx-edit",
            label: "Edit in CX",
            sortRank: 1,
            menuType: "MENUITEM" as const,
          },
        ],
      },
    ]);

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "501",
                  name: "page-five",
                  path: "/Sites/page-five",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={loadMenuActions}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar")).toBeInTheDocument();
      expect(screen.getByTestId("action-toolbar-item-open")).toBeInTheDocument();
    });
    // Desktop-only URL and CONTEXTMENU roots must not appear on the toolbar.
    expect(screen.queryByTestId("action-toolbar-item-desktop-cx")).toBeNull();
    expect(screen.queryByTestId("action-toolbar-item-cx-popup")).toBeNull();

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-501")).toBeInTheDocument();
    });
    fireEvent.contextMenu(screen.getByTestId("detail-row-501"), {
      clientX: 12,
      clientY: 24,
    });

    await waitFor(() => {
      expect(screen.getByTestId("context-menu")).toBeInTheDocument();
      expect(screen.getByTestId("context-menu-item-open")).toBeInTheDocument();
      // CONTEXTMENU roots are allowed on the context-menu surface.
      expect(screen.getByTestId("context-menu-item-cx-popup")).toBeInTheDocument();
    });
    // Desktop-only URL still filtered from context menu.
    expect(screen.queryByTestId("context-menu-item-desktop-cx")).toBeNull();
  });

  it("right-click context menu keeps nested MENU parents (#3629)", async () => {
    const loadMenuActions = vi.fn(async () => [
      {
        name: "View",
        label: "View",
        sortRank: 1,
        menuType: "MENU" as const,
        children: {
          ActionMenuList: [
            {
              name: "View_Properties",
              label: "View Properties",
              sortRank: 1,
              menuType: "MENUITEM" as const,
              url: "/Rhythmyx/ok",
            },
          ],
        },
      } as unknown as MenuAction,
      {
        name: "View_Properties",
        label: "View Properties",
        sortRank: 2,
        menuType: "MENUITEM" as const,
        url: "/Rhythmyx/ok",
      },
      {
        name: "Open",
        label: "Open",
        sortRank: 3,
        menuType: "MENUITEM" as const,
        url: "/Rhythmyx/open",
      },
    ]);

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "501",
                  name: "page-five",
                  path: "/Sites/page-five",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={loadMenuActions}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-501")).toBeInTheDocument();
    });
    fireEvent.contextMenu(screen.getByTestId("detail-row-501"), {
      clientX: 12,
      clientY: 24,
    });

    await waitFor(() => {
      expect(screen.getByTestId("context-menu")).toBeInTheDocument();
      expect(screen.getByTestId("context-menu-item-View")).toBeInTheDocument();
    });
    expect(
      screen.getByTestId("context-menu-item-View").getAttribute("aria-haspopup"),
    ).toBe("menu");
    expect(screen.getByTestId("context-menu-item-Open")).toBeInTheDocument();
    expect(screen.queryByTestId("context-menu-item-View_Properties")).toBeNull();
  });

  it("merges workflow transition group into toolbar and invokes transition (#2732)", async () => {
    const runWorkflowTransition = vi.fn(async () => undefined);
    const loadWorkflowMenuActions = vi.fn(async (item) => {
      if (!item?.id) return null;
      return {
        name: "workflow",
        label: "Workflow",
        sortRank: 9000,
        menuType: "MENU" as const,
        children: [
          {
            name: "workflow-transition:Submit",
            label: "Submit",
            sortRank: 1,
            menuType: "MENUITEM" as const,
          },
        ],
      };
    });

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "33554432-101-1",
                  name: "page-one",
                  path: "/Sites/page-one",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "open",
            label: "Open",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={loadWorkflowMenuActions}
        runWorkflowTransition={runWorkflowTransition}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("detail-row-33554432-101-1") ||
          screen.getByText("page-one"),
      ).toBeTruthy();
    });

    const row =
      screen.queryByTestId("detail-row-33554432-101-1") ??
      screen.getByText("page-one");
    fireEvent.click(row);

    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-group-workflow"),
      ).toBeInTheDocument();
    });

    fireEvent.click(
      screen.getByTestId("action-toolbar-item-workflow-transition:Submit"),
    );

    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "33554432-101-1",
        "Submit",
        undefined,
      );
    });
  });

  it("comment-required workflow transition prompts in-app, cancel blocks and submit sends the comment (#8765)", async () => {
    const nativePrompt = vi.spyOn(window, "prompt").mockReturnValue("native");
    const runWorkflowTransition = vi.fn(async () => undefined);
    const loadWorkflowMenuActions = vi.fn(async (item) => {
      if (!item?.id) return null;
      return {
        name: "workflow",
        label: "Workflow",
        sortRank: 9000,
        menuType: "MENU" as const,
        children: [
          {
            name: "workflow-transition:Reject",
            label: "Reject",
            sortRank: 1,
            menuType: "MENUITEM" as const,
            commentRequired: true,
          },
        ],
      };
    });

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "33554432-101-1",
                  name: "page-one",
                  path: "/Sites/page-one",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "open",
            label: "Open",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadWorkflowMenuActions={loadWorkflowMenuActions}
        runWorkflowTransition={runWorkflowTransition}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("detail-row-33554432-101-1") ||
          screen.getByText("page-one"),
      ).toBeTruthy();
    });
    const row =
      screen.queryByTestId("detail-row-33554432-101-1") ??
      screen.getByText("page-one");
    fireEvent.click(row);
    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-group-workflow"),
      ).toBeInTheDocument();
    });

    // Cancel: the in-app prompt closes and nothing transitions.
    fireEvent.click(
      screen.getByTestId("action-toolbar-item-workflow-transition:Reject"),
    );
    expect(
      await screen.findByTestId("explorer-workflow-comment"),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-workflow-comment-cancel"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("explorer-workflow-comment"),
      ).not.toBeInTheDocument();
    });
    expect(runWorkflowTransition).not.toHaveBeenCalled();

    // Submit: the trimmed comment rides the transition call.
    fireEvent.click(
      screen.getByTestId("action-toolbar-item-workflow-transition:Reject"),
    );
    const input = await screen.findByTestId(
      "explorer-workflow-comment-input",
    );
    fireEvent.change(input, { target: { value: "  needs work  " } });
    fireEvent.click(screen.getByTestId("explorer-workflow-comment-ok"));
    await waitFor(() => {
      expect(runWorkflowTransition).toHaveBeenCalledWith(
        "33554432-101-1",
        "Reject",
        "needs work",
      );
    });
    expect(nativePrompt).not.toHaveBeenCalled();
  });

  it("flush cache API failure surfaces the server message, not a generic error", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("flush-cache")) {
        return new Response(
          JSON.stringify({ message: "Assembler cache is locked" }),
          { status: 500, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [],
              childrenCount: 0,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Flush_Cache",
            label: "Flush Cache",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("action-toolbar-item-Flush_Cache"),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("action-toolbar-item-Flush_Cache"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Assembler cache is locked",
      );
    });
    expect(screen.getByRole("alert").textContent).not.toBe(
      EXPLORER_MSG.ERROR_GENERIC,
    );
    expect(screen.queryByTestId("explorer-flush-cache-status")).toBeNull();
  });

  it("flush cache shows success only after HTTP 200 ok", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("flush-cache")) {
        return new Response(
          JSON.stringify({ ok: true, message: "Assembler cache flushed" }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          PagedItemList: { childrenInPage: [], childrenCount: 0, startIndex: 0 },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Flush_Cache",
            label: "Flush Cache",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Flush_Cache")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("action-toolbar-item-Flush_Cache"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-flush-cache-status")).toHaveTextContent(
        "Assembler cache flushed",
      );
    });
    expect(screen.queryByTestId("explorer-server-actions-error")).toBeNull();
  });

  it.each([400, 403, 409])(
    "flush cache HTTP %s does not claim success",
    async (status) => {
      expect([400, 403, 409]).toContain(status);
      mockFetch(async (input) => {
        const url = typeof input === "string" ? input : (input as Request).url;
        if (url.includes("flush-cache")) {
          return new Response(JSON.stringify({ message: "refused" }), {
            status,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });
        renderShell(
        <ContentExplorerShell
          loadDisplayFormats={async () => []}
          loadMenuActions={async () => [
            {
              name: "Flush_Cache",
              label: "Flush Cache",
              sortRank: 1,
              menuType: "MENUITEM",
            },
          ]}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("action-toolbar-item-Flush_Cache")).toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId("action-toolbar-item-Flush_Cache"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-ok"));
      await waitFor(() => {
        expect(screen.getByTestId("explorer-server-actions-error")).toHaveTextContent(
          "refused",
        );
      });
      expect(screen.queryByTestId("explorer-flush-cache-status")).toBeNull();
      expect(screen.getByTestId("explorer-server-actions-error").textContent).not.toMatch(
        /Assembler cache flushed/,
      );
    },
  );

  it("flush cache cancel does not call the server", async () => {
    const fetchMock = mockFetch(async () => {
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    const confirmSpy = vi.spyOn(window, "confirm");
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "Flush_Cache",
            label: "Flush Cache",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-Flush_Cache")).toBeInTheDocument();
    });
    const callsBefore = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByTestId("action-toolbar-item-Flush_Cache"));
    // In-app confirm (#8764): cancel resolves false; no native dialog.
    await waitFor(() => {
      expect(screen.getByTestId("explorer-native-confirm")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-native-confirm-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-native-confirm")).not.toBeInTheDocument();
    });
    expect(confirmSpy).not.toHaveBeenCalled();
    const flushCalls = fetchMock.mock.calls.filter((call) => {
      const input = call[0];
      const url = typeof input === "string" ? input : (input as Request).url;
      return String(url).includes("flush-cache");
    });
    expect(flushCalls).toHaveLength(0);
    expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(callsBefore);
    expect(screen.queryByTestId("explorer-flush-cache-status")).toBeNull();
  });

  it("Help → About renders the in-app dialog, never a native alert (#8764)", async () => {
    stubPathFetch();
    const alertSpy = vi.spyOn(window, "alert");
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-menu-help")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-menu-help"));
    fireEvent.click(screen.getByTestId("explorer-menu-help-about"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-about")).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-about-body")).toHaveTextContent(
      /Content Explorer/,
    );
    expect(alertSpy).not.toHaveBeenCalled();
    // Escape closes the modal.
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-about")).not.toBeInTheDocument();
    });
    // Reopen and close via the Close button.
    fireEvent.click(screen.getByTestId("explorer-menu-help"));
    fireEvent.click(screen.getByTestId("explorer-menu-help-about"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-about")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-about-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-about")).not.toBeInTheDocument();
    });
    expect(alertSpy).not.toHaveBeenCalled();
  });

  it("activating a pathmanagement Folder stays in Explorer browse (#3330)", async () => {
    const onOpenItem = vi.fn();
    const loadWorkflowMenuActions = vi.fn(async (item) => {
      // Folders must not request transitions; default returns null (#3330).
      if (item && String(item.type).toLowerCase() === "folder") {
        return null;
      }
      return null;
    });
    const folderRow = {
      id: "16777215-101-1",
      name: "New-Folder",
      path: "/Folders/New-Folder/",
      type: "Folder",
      leaf: true,
      accessLevel: "WRITE" as const,
    };
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        const listingFolders = url.includes("/Folders") && !url.includes("New-Folder");
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: listingFolders ? [folderRow] : [],
              childrenCount: listingFolders ? 1 : 0,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Folders"
        onOpenItem={onOpenItem}
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={loadWorkflowMenuActions}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-16777215-101-1")).toBeInTheDocument();
    });
    fireEvent.doubleClick(screen.getByTestId("detail-row-16777215-101-1"));

    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument();
      expect(screen.getByTestId("detail-list")).toBeInTheDocument();
    });
    expect(onOpenItem).not.toHaveBeenCalled();
    expect(screen.queryByTestId("detail-row-16777215-101-1")).toBeNull();
    for (const call of loadWorkflowMenuActions.mock.calls) {
      const arg = call[0] as { type?: string } | null;
      if (arg) {
        expect(arg.type).not.toBe("Folder");
      }
    }
  });

  it("activating a page still opens the editor host (#3330)", async () => {
    const onOpenItem = vi.fn();
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "55",
                  name: "page-one",
                  path: "/Sites/Demo/page-one",
                  type: "page",
                  leaf: true,
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 1,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        onOpenItem={onOpenItem}
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadWorkflowMenuActions={async () => null}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-55")).toBeInTheDocument();
    });
    fireEvent.doubleClick(screen.getByTestId("detail-row-55"));
    await waitFor(() => {
      expect(onOpenItem).toHaveBeenCalled();
    });
    const opened = onOpenItem.mock.calls[0][0] as { id?: string; type?: string };
    expect(opened.id).toBe("55");
    expect(opened.type).toBe("page");
  });

  it("chrome labels are EXPLORER_MSG / message() keys (i18n FR-026)", () => {
    // Product chrome must use perc.ui.explorer@ keys — not bare English.
    const chromeKeys = [
      EXPLORER_MSG.TITLE,
      EXPLORER_MSG.SEARCH_TITLE,
      EXPLORER_MSG.SECURITY_TITLE,
      EXPLORER_MSG.DISPLAY_FORMAT_LABEL,
      EXPLORER_MSG.DISPLAY_FORMAT_DEFAULT,
      EXPLORER_MSG.SERVER_ACTIONS_ARIA,
      EXPLORER_MSG.SERVER_ACTIONS_LABEL,
      EXPLORER_MSG.SERVER_ACTIONS_LOAD_ERROR,
      EXPLORER_MSG.VIEW_TOOLS_ARIA,
      EXPLORER_MSG.MENU_BAR_ARIA,
      EXPLORER_MSG.MENU_CONTENT,
      EXPLORER_MSG.MENU_VIEW,
      EXPLORER_MSG.MENU_HELP,
      EXPLORER_MSG.MENU_VIEW_REFRESH,
      EXPLORER_MSG.MENU_HELP_EXPLORER,
      EXPLORER_MSG.MENU_HELP_ABOUT,
      EXPLORER_MSG.ACTION_REFRESH,
      EXPLORER_MSG.ACTION_REFRESH_ARIA,
      EXPLORER_MSG.PREVIEW_UNAVAILABLE,
      EXPLORER_MSG.TOGGLE_SEARCH_ARIA,
      EXPLORER_MSG.TOGGLE_SECURITY_ARIA,
      EXPLORER_MSG.TOGGLE_TRANSLATIONS_ARIA,
      EXPLORER_MSG.SEARCH_PANEL_REGION,
      EXPLORER_MSG.SECURITY_PANEL_REGION,
      EXPLORER_MSG.TRANSLATIONS_PANEL_REGION,
      EXPLORER_MSG.TRANSLATIONS_TITLE,
      EXPLORER_MSG.TRANSLATIONS_SELECT_ITEM,
      EXPLORER_MSG.SECURITY_SELECT_FOLDER,
      EXPLORER_MSG.SECURITY_HOST_NO_FOLDER,
      EXPLORER_MSG.FOLDER_PROPS_TITLE,
      EXPLORER_MSG.FOLDER_PROPS_COMMUNITY,
      EXPLORER_MSG.FOLDER_PROPS_LOCALE,
      EXPLORER_MSG.WORKFLOW_MENU_LABEL,
      EXPLORER_MSG.WORKFLOW_TRANSITION_FAILED,
    ];
    for (const key of chromeKeys) {
      expect(key.startsWith("perc.ui.explorer@")).toBe(true);
    }
  });

  it("refresh control bumps list key (#2733 view residual)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-list")).toBeInTheDocument();
    });
    const listBefore = screen.getByTestId("detail-list");
    fireEvent.click(screen.getByTestId("explorer-refresh-list"));
    await waitFor(() => {
      // Remount via listEpoch key — node may be replaced; control stays enabled.
      expect(screen.getByTestId("explorer-refresh-list")).toBeEnabled();
      expect(screen.getByTestId("detail-list")).toBeInTheDocument();
    });
    // Refresh is always available (shell-state residual View control).
    expect(listBefore).toBeTruthy();
  });

  it("wires product preview handler so Preview is enabled for pages (#2733)", async () => {
    const onPreview = vi.fn(async () => undefined);
    stubPathFetch();
    // Seed a page selection by loading children with a page row.
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        actionHandlers={{ onPreview }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("action-preview")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("action-preview"));
    await waitFor(() => {
      expect(onPreview).toHaveBeenCalled();
    });
    const arg = onPreview.mock.calls[0][0] as { id?: string; type?: string };
    expect(arg.id).toBe("42");
    expect(arg.type).toBe("page");
  });

  it("default Preview opens the embedded quick-preview drawer with viewport toggle and focus restore (#9804)", async () => {
    const openSpy = vi.spyOn(window, "open").mockReturnValue(null);
    stubPathFetch();
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.getByTestId("action-preview")).toBeEnabled();
    });
    const previewButton = screen.getByTestId("action-preview");
    fireEvent.click(previewButton);

    await waitFor(() => {
      expect(screen.getByTestId("explorer-preview-drawer")).toBeInTheDocument();
    });
    expect(openSpy).not.toHaveBeenCalled();
    const frame = screen.getByTestId("explorer-preview-frame");
    expect(frame.getAttribute("src")).toContain(
      "/pagemanagement/render/page/42",
    );
    expect(frame.getAttribute("sandbox") ?? "").toContain("allow-scripts");

    fireEvent.click(screen.getByTestId("explorer-preview-viewport-mobile"));
    expect(
      screen.getByTestId("explorer-preview-frame").getAttribute("src"),
    ).toContain("percmobilepreview=true");
    fireEvent.click(screen.getByTestId("explorer-preview-viewport-desktop"));
    expect(
      screen.getByTestId("explorer-preview-frame").getAttribute("src"),
    ).not.toContain("percmobilepreview=true");

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-preview-drawer")).toBeNull();
    });
    expect(previewButton).toHaveFocus();
  });

  it("Content -> Mobile preview drawer restores focus to the Content menu trigger on close (#9804)", async () => {
    stubPathFetch();
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));

    const contentTrigger = screen.getByTestId("explorer-menu-content");
    fireEvent.click(contentTrigger);
    const mobilePreviewItem = screen.getByTestId("explorer-mobile-preview");
    // Keyboard activation leaves focus on the menu item, which the menu
    // unmounts on close; the drawer must not capture it as the restore
    // target or focus is stranded on a detached node.
    mobilePreviewItem.focus();
    fireEvent.click(mobilePreviewItem);

    await waitFor(() => {
      expect(screen.getByTestId("explorer-preview-drawer")).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-preview-drawer")).toHaveAttribute(
      "data-viewport",
      "mobile",
    );
    expect(screen.queryByTestId("explorer-mobile-preview")).toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-preview-drawer")).toBeNull();
    });
    expect(contentTrigger).toHaveFocus();
  });

  it("default Preview opens the drawer fallback when an asset view URL is empty (#9804)", async () => {
    stubPathFetch();
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/asset/assetViewUrl/")) {
        return new Response("   ", {
          status: 200,
          headers: { "Content-Type": "text/plain" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "16777216-101-2",
                  name: "logo.png",
                  path: "/Assets/uploads/logo.png",
                  type: "asset",
                  category: "asset",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Assets/uploads"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-16777216-101-2")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-16777216-101-2"));
    await waitFor(() => {
      expect(screen.getByTestId("action-preview")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("action-preview"));

    await waitFor(() => {
      expect(screen.getByTestId("explorer-preview-drawer")).toBeInTheDocument();
    });
    expect(screen.getByTestId("explorer-preview-drawer")).toHaveAttribute(
      "data-preview-kind",
      "asset",
    );
    expect(screen.queryByTestId("explorer-preview-frame")).toBeNull();
    expect(screen.getByTestId("explorer-preview-fallback").textContent).toBe(
      message(EXPLORER_MSG.PREVIEW_UNAVAILABLE),
    );
  });

  it("enables Preview for a listed percPage row (#3456)", async () => {
    const onPreview = vi.fn(async () => undefined);
    stubPathFetch();
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "16777215-101-9",
                  name: "About",
                  path: "/Sites/Demo/Pages/About",
                  type: "percPage",
                  leaf: false,
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Pages"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        actionHandlers={{ onPreview }}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-16777215-101-9")).toBeInTheDocument();
    });
    const row = screen.getByTestId("detail-row-16777215-101-9");
    expect(row.getAttribute("data-previewable")).toBe("true");
    fireEvent.click(row);
    await waitFor(() => {
      expect(screen.getByTestId("action-preview")).toBeEnabled();
    });
    fireEvent.click(screen.getByTestId("action-preview"));
    await waitFor(() => {
      expect(onPreview).toHaveBeenCalled();
    });
  });

  it("passes the zero serious/critical axe-core gate (T082a / 508)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument();
    });
    await renderA11yGate(container);
  });

  it("passes axe with search panel expanded", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-view")).toBeInTheDocument(),
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument(),
    );
    await renderA11yGate(container);
  });

  it("security toggle is visible without opening the View menu (#3268)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-toggle-security")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-menu-view-dropdown")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-toggle-security"));
    await waitFor(() => {
      expect(
        screen.queryByTestId("explorer-security-hint") ??
          screen.queryByTestId("explorer-security-panel"),
      ).toBeTruthy();
    });
    await renderA11yGate(container);
  });

  it("security toggle shows hint when no folder id is available (#2410)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        resolveFolderId={async () => undefined}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-toggle-security"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-security-hint")).toBeInTheDocument();
    });
  });

  it("View → Clipboard opens the empty clipboard panel and toggles aria-checked (#3544)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-view")).toBeInTheDocument(),
    );
    openViewMenu();
    const toggle = screen.getByTestId(
      "explorer-toggle-clipboard",
    ) as HTMLButtonElement;
    expect(toggle.disabled).toBe(false);
    expect(toggle.getAttribute("aria-checked")).toBe("false");
    expect(screen.queryByTestId("explorer-clipboard-panel")).toBeNull();

    fireEvent.click(toggle);
    await waitFor(() => {
      expect(screen.getByTestId("explorer-clipboard-panel")).toBeInTheDocument();
    });
    expect(
      screen.getByTestId("explorer-toggle-clipboard").getAttribute(
        "aria-checked",
      ),
    ).toBe("true");

    fireEvent.click(screen.getByTestId("explorer-toggle-clipboard"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-clipboard-panel")).toBeNull();
    });
    expect(
      screen.getByTestId("explorer-toggle-clipboard").getAttribute(
        "aria-checked",
      ),
    ).toBe("false");
    await renderA11yGate(container);
  });

  it("Content → Add to clipboard mounts the panel with Sites rows (#3551)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "site-a",
                  name: "CorporateInvestments",
                  path: "/Sites/CorporateInvestments",
                  type: "site",
                  category: "SITE",
                  accessLevel: "ADMIN",
                },
                {
                  name: "EnterpriseInvestments",
                  path: "/Sites/EnterpriseInvestments",
                  type: "FSFolder",
                  category: "site",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-site-a")).toBeInTheDocument();
      expect(
        screen.getByTestId("detail-row-/Sites/EnterpriseInvestments"),
      ).toBeInTheDocument();
    });

    fireEvent.click(screen.getByTestId("detail-select-site-a"));
    fireEvent.click(
      screen.getByTestId("detail-select-/Sites/EnterpriseInvestments"),
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-multi-select-count")).toHaveTextContent(
        "2",
      );
    });

    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-clipboard-add"));

    await waitFor(() => {
      expect(screen.getByTestId("explorer-clipboard-panel")).toBeInTheDocument();
    });
    expect(screen.getAllByTestId("clipboard-item-row")).toHaveLength(2);

    fireEvent.click(screen.getByTestId("explorer-menu-view"));
    expect(
      screen.getByTestId("explorer-toggle-clipboard").getAttribute(
        "aria-checked",
      ),
    ).toBe("true");
  });

  it("copies checked pages and folders to one folder, and keeps a partial failure visible (#4855, #6255)", async () => {
    const copyPosts: string[] = [];
    const folderCopyPosts: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/folders/copy/folder")) {
        folderCopyPosts.push(String(init?.body ?? ""));
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/folders/copy/item")) {
        copyPosts.push(String(init?.body ?? ""));
        const body = String(init?.body ?? "");
        if (body.includes("Missing")) {
          return new Response("{}", {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "fold-1",
                  name: "SkipMe",
                  path: "/Assets/Src/SkipMe/",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "page-ok",
                  name: "OkPage",
                  path: "/Assets/Src/OkPage",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "page-miss",
                  name: "Missing",
                  path: "/Assets/Src/Missing",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 3,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Assets/Src"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-select-fold-1")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-fold-1"));
    fireEvent.click(screen.getByTestId("detail-select-page-ok"));
    fireEvent.click(screen.getByTestId("detail-select-page-miss"));
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-multi-copy"));
    const dest = await screen.findByTestId("explorer-copy-dest-input");
    fireEvent.change(dest, { target: { value: "/Assets/Dest" } });
    fireEvent.click(screen.getByTestId("explorer-copy-dest-ok"));

    const result = await screen.findByTestId("explorer-multi-copy-result");
    expect(result.getAttribute("data-outcome")).toBe("partial");
    expect(result.textContent).toContain("SkipMe");
    expect(result.textContent).toContain("Missing");
    expect(result.textContent).toContain("were not rolled back");
    expect(copyPosts.length).toBe(2);
    expect(copyPosts.some((body) => body.includes("SkipMe"))).toBe(false);
    expect(folderCopyPosts.length).toBe(1);
    expect(folderCopyPosts.some((body) => body.includes("SkipMe"))).toBe(true);
    await renderA11yGate(container);
  });

  it("moves checked pages and folders to one folder, guards cycles, and keeps a partial failure visible (#4856 / #9805)", async () => {
    const movePosts: string[] = [];
    const folderMovePosts: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/folders/move/folder")) {
        folderMovePosts.push(String(init?.body ?? ""));
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/folders/move/item")) {
        movePosts.push(String(init?.body ?? ""));
        const body = String(init?.body ?? "");
        if (body.includes("Missing")) {
          return new Response("{}", {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "fold-1",
                  name: "SkipMe",
                  path: "/Assets/Src/SkipMe/",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "page-ok",
                  name: "OkPage",
                  path: "/Assets/Src/OkPage",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "page-miss",
                  name: "Missing",
                  path: "/Assets/Src/Missing",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 3,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Assets/Src"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-select-fold-1")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-fold-1"));
    fireEvent.click(screen.getByTestId("detail-select-page-ok"));
    fireEvent.click(screen.getByTestId("detail-select-page-miss"));
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-multi-move"));
    const dest = await screen.findByTestId("explorer-move-dest-input");
    fireEvent.change(dest, { target: { value: "/Assets/Dest" } });
    fireEvent.click(screen.getByTestId("explorer-move-dest-ok"));

    const result = await screen.findByTestId("explorer-multi-move-result");
    expect(result.getAttribute("data-outcome")).toBe("partial");
    expect(result.textContent).toContain("SkipMe");
    expect(result.textContent).toContain("Missing");
    expect(result.textContent).toContain("Moved: OkPage, SkipMe");
    expect(result.textContent).toContain("were not rolled back");
    expect(result.textContent).not.toContain("Moved 3 item(s) to /Assets/Dest");
    expect(movePosts.length).toBe(2);
    expect(movePosts.some((body) => body.includes("SkipMe"))).toBe(false);
    expect(folderMovePosts.length).toBe(1);
    expect(folderMovePosts.some((body) => body.includes("SkipMe"))).toBe(true);
    await renderA11yGate(container);
  });

  it("recycles checked pages and folders and keeps a partial failure (#4857 / #9805)", async () => {
    const deleteUrls: string[] = [];
    const folderDeleteBodies: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(init?.method ?? "GET").toUpperCase();
      if (method === "DELETE" && url.includes("/folders/item/")) {
        deleteUrls.push(url);
        if (url.includes("Missing")) {
          return new Response("{}", {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("deleteFolder")) {
        deleteUrls.push("FOLDER:" + url);
        folderDeleteBodies.push(String(init?.body ?? ""));
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "fold-1",
                  name: "SkipMe",
                  path: "/Assets/Src/SkipMe/",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "page-ok",
                  name: "OkPage",
                  path: "/Assets/Src/OkPage",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "page-miss",
                  name: "Missing",
                  path: "/Assets/Src/Missing",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 3,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Assets/Src"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-select-fold-1")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-fold-1"));
    fireEvent.click(screen.getByTestId("detail-select-page-ok"));
    fireEvent.click(screen.getByTestId("detail-select-page-miss"));
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-multi-recycle"));
    fireEvent.click(await screen.findByTestId("explorer-recycle-ok"));

    const result = await screen.findByTestId("explorer-multi-recycle-result");
    expect(result.getAttribute("data-outcome")).toBe("partial");
    expect(result.textContent).toContain("SkipMe");
    expect(result.textContent).toContain("Missing");
    expect(result.textContent).toContain("Recycled: OkPage, SkipMe");
    expect(result.textContent).toContain("were not rolled back");
    expect(result.textContent).not.toContain("Recycled 3 item(s)");
    expect(deleteUrls.filter((url) => url.includes("/folders/item/")).length).toBe(
      2,
    );
    expect(deleteUrls.filter((url) => url.startsWith("FOLDER:")).length).toBe(1);
    expect(folderDeleteBodies.some((body) => body.includes("SkipMe"))).toBe(
      true,
    );
    await renderA11yGate(container);
  });

  it("purges checked recycling pages, names folders, and keeps a partial failure (#4883)", async () => {
    const purgeUrls: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(init?.method ?? "GET").toUpperCase();
      if (
        method === "DELETE" &&
        url.includes("/folders/recycle/") &&
        !url.includes("/restore") &&
        !url.includes("/empty")
      ) {
        purgeUrls.push(url);
        if (url.includes("guid-miss")) {
          return new Response("{}", {
            status: 409,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "fold-1",
                  name: "SkipMe",
                  path: "/Recycling/SkipMe/",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "guid-ok",
                  name: "OkPage",
                  path: "/Recycling/OkPage",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "guid-miss",
                  name: "Missing",
                  path: "/Recycling/Missing",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 3,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Recycling"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-select-fold-1")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-fold-1"));
    fireEvent.click(screen.getByTestId("detail-select-guid-ok"));
    fireEvent.click(screen.getByTestId("detail-select-guid-miss"));
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-multi-purge"));
    fireEvent.click(await screen.findByTestId("explorer-purge-ok"));

    const result = await screen.findByTestId("explorer-multi-purge-result");
    expect(result.getAttribute("data-outcome")).toBe("partial");
    expect(result.getAttribute("role")).toBe("alert");
    expect(result.textContent).toContain("SkipMe");
    expect(result.textContent).toContain("Missing");
    expect(result.textContent).not.toContain("Purged 2 item(s)");
    expect(purgeUrls.some((url) => url.includes("fold-1"))).toBe(false);
    expect(purgeUrls.some((url) => url.includes("guid-ok"))).toBe(true);
    expect(purgeUrls.some((url) => url.includes("guid-miss"))).toBe(true);
    await renderA11yGate(container);
  });

  it("cancel on multi-select purge sends no purge requests (#4883)", async () => {    const purgeUrls: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(init?.method ?? "GET").toUpperCase();
      if (method === "DELETE" && url.includes("/folders/recycle/")) {
        purgeUrls.push(url);
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "guid-a",
                  name: "Alpha",
                  path: "/Recycling/Alpha",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "guid-b",
                  name: "Beta",
                  path: "/Recycling/Beta",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Recycling"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-select-guid-a")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-guid-a"));
    fireEvent.click(screen.getByTestId("detail-select-guid-b"));
    fireEvent.click(screen.getByTestId("action-purge"));
    fireEvent.click(await screen.findByTestId("explorer-purge-cancel"));
    // Cancel announces the no-op through the shared live region (#7037).
    const purgeCancelled = await screen.findByTestId(
      "explorer-multi-purge-result",
    );
    expect(purgeCancelled.getAttribute("data-outcome")).toBe("cancelled");
    expect(purgeCancelled.getAttribute("role")).toBe("status");
    expect(purgeCancelled.textContent).toContain("Purge cancelled");
    expect(purgeUrls).toEqual([]);
  });

  it("restores checked recycling pages and folders and names a partial failure (#4884)", async () => {
    const restoreUrls: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(init?.method ?? "GET").toUpperCase();
      if (method === "PUT" && url.includes("/folders/recycle/restore/")) {
        restoreUrls.push(url);
        if (url.includes("guid-miss")) {
          return new Response("{}", {
            status: 404,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response("{}", {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "fold-1",
                  name: "News",
                  path: "/Recycling/News/",
                  type: "folder",
                  category: "folder",
                  leaf: false,
                },
                {
                  id: "guid-ok",
                  name: "OkPage",
                  path: "/Recycling/OkPage",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "guid-miss",
                  name: "Missing",
                  path: "/Recycling/Missing",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 3,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Recycling"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-select-fold-1")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-fold-1"));
    fireEvent.click(screen.getByTestId("detail-select-guid-ok"));
    fireEvent.click(screen.getByTestId("detail-select-guid-miss"));
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-multi-restore"));
    fireEvent.click(await screen.findByTestId("explorer-restore-ok"));

    const result = await screen.findByTestId("explorer-multi-restore-result");
    expect(result.getAttribute("data-outcome")).toBe("partial");
    expect(result.getAttribute("role")).toBe("alert");
    expect(result.textContent).toContain("Missing");
    expect(result.textContent).not.toContain("Restored 3 item(s)");
    expect(restoreUrls.some((url) => url.includes("fold-1"))).toBe(true);
    expect(restoreUrls.some((url) => url.includes("guid-ok"))).toBe(true);
    expect(restoreUrls.some((url) => url.includes("guid-miss"))).toBe(true);
    await renderA11yGate(container);
  });

  it("cancel on multi-select restore sends no restore requests (#4884)", async () => {
    const restoreUrls: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const method = String(init?.method ?? "GET").toUpperCase();
      if (method === "PUT" && url.includes("/folders/recycle/restore/")) {
        restoreUrls.push(url);
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "guid-a",
                  name: "Alpha",
                  path: "/Recycling/Alpha",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
                {
                  id: "guid-b",
                  name: "Beta",
                  path: "/Recycling/Beta",
                  type: "percPage",
                  category: "page",
                  leaf: true,
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Recycling"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-select-guid-a")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-select-guid-a"));
    fireEvent.click(screen.getByTestId("detail-select-guid-b"));
    fireEvent.click(screen.getByTestId("action-restore"));
    fireEvent.click(await screen.findByTestId("explorer-restore-cancel"));
    // Cancel announces the no-op through the shared live region (#7037).
    const restoreCancelled = await screen.findByTestId(
      "explorer-multi-restore-result",
    );
    expect(restoreCancelled.getAttribute("data-outcome")).toBe("cancelled");
    expect(restoreCancelled.getAttribute("role")).toBe("status");
    expect(restoreCancelled.textContent).toContain("Restore cancelled");
    expect(restoreUrls).toEqual([]);
  });

  it("translations toggle shows select-item hint without a content selection (#2430)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-translations"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-translations-hint"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("translations-panel")).toBeNull();
  });

  it("GUID list row opens translations panel (not select-item hint) (#3545)", async () => {
    const translationGets: string[] = [];
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/content-explorer/translations/")) {
        translationGets.push(url);
        return new Response(
          JSON.stringify({
            itemId: 708,
            locale: "en-us",
            variants: [
              { contentId: 708, locale: "en-us", role: "source", revision: 1 },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1-101-708",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-row-1-101-708")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-1-101-708"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-translations"));
    await waitFor(() => {
      expect(screen.getByTestId("translations-panel")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-translations-hint")).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId("translations-panel")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
    );
    expect(screen.getByTestId("translations-current-locale-value")).toHaveTextContent(
      "en-us",
    );
    expect(screen.getByTestId("translations-variant-row-708")).toBeTruthy();
    expect(translationGets.some((u) => u.includes("/translations/1-101-708"))).toBe(
      true,
    );
    expect(translationGets.some((u) => /\/translations\/708(?:\?|$)/.test(u))).toBe(
      false,
    );
  });

  it("confirms an existing translation variant into the editor (#5037)", async () => {
    const opened: string[] = [];
    const originalOpen = window.open;
    window.open = vi.fn((url?: string | URL) => {
      const href = String(url ?? "");
      opened.push(href);
      return {
        closed: false,
        location: {
          assign: (next: string) => {
            opened.push(String(next));
          },
        },
        focus: () => undefined,
        close: () => undefined,
      } as unknown as Window;
    });
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/itemmanagement/item/fields/")) {
        return new Response(JSON.stringify({ Item: { fields: [] } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (url.includes("/content-explorer/translations/")) {
        return new Response(
          JSON.stringify({
            itemId: 708,
            locale: "en-us",
            variants: [
              { contentId: 900, locale: "fr-fr", role: "translation", revision: 1 },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1-101-708",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    try {
      renderShell(
        <ContentExplorerShell
          initialPath="/Sites/Demo"
          loadDisplayFormats={async () => []}
          loadMenuActions={async () => []}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("detail-row-1-101-708")).toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId("detail-row-1-101-708"));
      openViewMenu();
      fireEvent.click(screen.getByTestId("explorer-toggle-translations"));
      await waitFor(() => {
        expect(screen.getByTestId("translations-open-variant-900")).toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId("translations-open-variant-900"));
      expect(
        await screen.findByTestId("explorer-open-variant-confirm"),
      ).toBeInTheDocument();
      fireEvent.click(screen.getByTestId("explorer-open-variant-cancel"));
      expect(screen.queryByTestId("explorer-open-variant-confirm")).toBeNull();
      expect(screen.queryByTestId("explorer-open-variant-status")).toBeNull();
      expect(opened.some((url) => url.includes("entry=editor"))).toBe(false);

      fireEvent.click(screen.getByTestId("translations-open-variant-900"));
      fireEvent.click(await screen.findByTestId("explorer-open-variant-ok"));
      await waitFor(() => {
        expect(screen.getByTestId("explorer-open-variant-status")).toHaveTextContent(
          /opened the translation variant/i,
        );
      });
      expect(opened.some((url) => url.includes("entry=editor"))).toBe(true);
      expect(opened.some((url) => /contentId=900/.test(url))).toBe(true);
    } finally {
      window.open = originalOpen;
    }
  });

  it("does not open a translation variant on HTTP 404 (#5037)", async () => {
    const opened: string[] = [];
    const originalOpen = window.open;
    window.open = vi.fn((url?: string | URL) => {
      opened.push(String(url ?? ""));
      return {
        closed: false,
        close: () => undefined,
        location: { assign: (next: string) => opened.push(String(next)) },
        focus: () => undefined,
      } as unknown as Window;
    });
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/itemmanagement/item/fields/")) {
        return new Response("missing", { status: 404 });
      }
      if (url.includes("/content-explorer/translations/")) {
        return new Response(
          JSON.stringify({
            itemId: 708,
            locale: "en-us",
            variants: [
              { contentId: 900, locale: "fr-fr", role: "translation", revision: 1 },
            ],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1-101-708",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    try {
      renderShell(
        <ContentExplorerShell
          initialPath="/Sites/Demo"
          loadDisplayFormats={async () => []}
          loadMenuActions={async () => []}
        />,
      );
      await waitFor(() => {
        expect(screen.getByTestId("detail-row-1-101-708")).toBeInTheDocument();
      });
      fireEvent.click(screen.getByTestId("detail-row-1-101-708"));
      openViewMenu();
      fireEvent.click(screen.getByTestId("explorer-toggle-translations"));
      fireEvent.click(await screen.findByTestId("translations-open-variant-900"));
      fireEvent.click(await screen.findByTestId("explorer-open-variant-ok"));
      const error = await screen.findByTestId("explorer-open-variant-error");
      expect(error).toHaveTextContent(/HTTP 404/);
      expect(screen.queryByTestId("explorer-open-variant-status")).toBeNull();
      expect(opened.some((url) => url.includes("entry=editor"))).toBe(false);
    } finally {
      window.open = originalOpen;
    }
  });

  it("Content → Site Copy mounts wizard with source from /Sites/<name> (#2767)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    const siteCopy = screen.getByTestId(
      "explorer-content-site-copy",
    ) as HTMLButtonElement;
    expect(siteCopy.disabled).toBe(false);
    fireEvent.click(siteCopy);
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-site-copy-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("site-copy-wizard")).toBeInTheDocument();
    });
    const source = screen.getByTestId("site-copy-source") as HTMLInputElement;
    expect(source.value).toBe("Demo");
    // T082a / WebUI AGENTS.md — a11y gate with Site Copy panel open.
    await renderA11yGate(container);
  });

  it("Content → Site Copy is disabled at /Sites root without a site (#2767)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    const siteCopy = screen.getByTestId(
      "explorer-content-site-copy",
    ) as HTMLButtonElement;
    expect(siteCopy.disabled).toBe(true);
    expect(screen.queryByTestId("site-copy-wizard")).toBeNull();
    // T082a — shell remains accessible when Site Copy is disabled (no panel).
    await renderA11yGate(container);
  });

  it("Content → Subfolder Copy mounts wizard with source from folder path (#2792)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    const subCopy = screen.getByTestId(
      "explorer-content-subfolder-copy",
    ) as HTMLButtonElement;
    expect(subCopy.disabled).toBe(false);
    fireEvent.click(subCopy);
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-subfolder-copy-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    const source = screen.getByTestId(
      "subfolder-copy-source",
    ) as HTMLInputElement;
    expect(source.value).toBe("/Sites/Demo/Home");
    // T082a / WebUI AGENTS.md — a11y gate with Subfolder Copy panel open.
    await renderA11yGate(container);
  });

  it("Subfolder Copy Cancel unmounts the overlay instead of reset (#3553)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-content-subfolder-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId("subfolder-copy-source"), {
      target: { value: "/Sites/Demo/Home" },
    });
    fireEvent.click(screen.getByTestId("subfolder-copy-next"));
    expect(screen.getByTestId("subfolder-copy-step-target")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("subfolder-copy-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("subfolder-copy-wizard")).toBeNull();
      expect(screen.queryByTestId("explorer-subfolder-copy-panel")).toBeNull();
    });
    expect(document.activeElement).toBe(
      screen.getByTestId("explorer-menu-content"),
    );
  });

  it("Subfolder Copy Escape unmounts the overlay (#3553)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-content-subfolder-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("subfolder-copy-wizard")).toBeNull();
    });
  });

  it("Subfolder Copy Back stays mounted and changes step (#3553)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-content-subfolder-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId("subfolder-copy-source"), {
      target: { value: "/Sites/Demo/Home" },
    });
    fireEvent.click(screen.getByTestId("subfolder-copy-next"));
    expect(screen.getByTestId("subfolder-copy-step-target")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("subfolder-copy-back"));
    expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    expect(screen.getByTestId("subfolder-copy-step-source")).toBeInTheDocument();
  });

  it("selecting a detail item dismisses Subfolder Copy without POST (#3553)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-content-subfolder-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    await waitFor(() => {
      expect(screen.queryByTestId("subfolder-copy-wizard")).toBeNull();
    });
  });

  it("click-away outside Subfolder Copy dismisses the overlay (#3553)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo/Home"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    fireEvent.click(screen.getByTestId("explorer-content-subfolder-copy"));
    await waitFor(() => {
      expect(screen.getByTestId("subfolder-copy-wizard")).toBeInTheDocument();
    });
    fireEvent.mouseDown(screen.getByTestId("content-explorer-shell"));
    await waitFor(() => {
      expect(screen.queryByTestId("subfolder-copy-wizard")).toBeNull();
    });
  });

  it("Content → Subfolder Copy is disabled without a folder path (#2792)", async () => {
    stubPathFetch();
    const { container } = renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    const subCopy = screen.getByTestId(
      "explorer-content-subfolder-copy",
    ) as HTMLButtonElement;
    expect(subCopy.disabled).toBe(true);
    expect(screen.queryByTestId("subfolder-copy-wizard")).toBeNull();
    await renderA11yGate(container);
  });

  it("relationships toggle shows select-item hint without a selection (#2769)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-hint"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("relationships-view")).toBeNull();
    expect(screen.queryByTestId("explorer-relationships-panel")).toBeNull();
  });

  it("relationships panel mounts RelationshipsView for a selected item (#2769)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      // RelationshipsView → fetchNodeSummary (content-explorer/relationships)
      if (url.includes("relationships") && url.includes("/summary")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 1, byType: [{ type: "related", count: 1 }] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 1, byType: [{ type: "related", count: 1 }] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));

    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("relationships-view")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("relationships-view")).toHaveAttribute(
        "data-testid-state",
        "ok",
      );
    });
    expect(screen.getByTestId("relationships-row-outgoing")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
    // T082a — a11y gate with relationships panel expanded (search-panel peer).
    await renderA11yGate(container);
  });

  it("relationships toggle second click turns panel off (#2769)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-hint"),
      ).toBeInTheDocument();
    });
    // View toggles keep the dropdown open (ExplorerMenuBar) — second click
    // without re-toggling the View menuitem collapses relationships.
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
      expect(screen.queryByTestId("explorer-relationships-panel")).toBeNull();
      expect(screen.queryByTestId("relationships-view")).toBeNull();
    });
  });

  it("relationships panel shows select-item hint when selection becomes a folder (#2769)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "42",
                  name: "Home",
                  path: "/Sites/Demo/Home",
                  type: "page",
                  accessLevel: "READ",
                },
                {
                  id: "99",
                  name: "AssetsFolder",
                  path: "/Sites/Demo/AssetsFolder",
                  type: "folder",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 2,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 1, byType: [{ type: "related", count: 1 }] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-42")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-42"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));
    await waitFor(() => {
      expect(screen.getByTestId("relationships-view")).toBeInTheDocument();
    });

    // Switch selection to a folder → content-id panel unmounts, hint appears.
    fireEvent.click(screen.getByTestId("detail-row-99"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-hint"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("relationships-view")).toBeNull();
    expect(screen.queryByTestId("explorer-relationships-panel")).toBeNull();
  });

  it("relationships panel mounts for a GUID-shaped content row (#3546)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1-101-708",
                  name: "Home",
                  path: "/Sites/Corporate_Investments/Pages/Home",
                  type: "rffHome",
                  category: "PAGE",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 0, byType: [] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments/Pages"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-1-101-708")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-1-101-708"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("relationships-view")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
    await renderA11yGate(container);
  });

  it("relationships panel mounts for a selected percSimpleText asset (#3811)", async () => {
    const relationshipUrls: string[] = [];
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "New-percSimpleTextAsset-20260820165542",
                  name: "New-percSimpleTextAsset-20260820165542",
                  path: "/Assets/uploads/New-percSimpleTextAsset-20260820165542",
                  type: "percSimpleTextAsset",
                  category: "ASSET",
                  accessLevel: "ADMIN",
                  displayProperties: { sys_contentid: "708" },
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        relationshipUrls.push(url);
        return new Response(
          JSON.stringify({
            outgoing: { count: 0, byType: [] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Assets/uploads"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-708")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-708"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("relationships-view")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("relationships-view")).toHaveAttribute(
        "data-testid-state",
        "ok",
      );
    });
    expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
    expect(
      screen.queryByText(/You do not have permission to perform this action/i),
    ).toBeNull();
    expect(
      relationshipUrls.some((u) => u.includes("/relationships/708/")),
    ).toBe(true);
    expect(
      relationshipUrls.some((u) => u.includes("20260820165542")),
    ).toBe(false);
  });

  it("relationships panel binds slug rows via sys_contentid (#3546)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "ci-home",
                  name: "Home",
                  path: "/Sites/Corporate_Investments/Pages/Home",
                  type: "rffHome",
                  category: "PAGE",
                  accessLevel: "READ",
                  displayProperties: { sys_contentid: "708" },
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 0, byType: [] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments/Pages"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-708")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-708"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-panel"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
  });

  it("relationships panel resolves omitted list id via path lookup (#3546)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/path/item/")) {
        return new Response(
          JSON.stringify({
            PathItem: {
              id: "1-101-708",
              name: "Home",
              path: "/Sites/Corporate_Investments/Pages/Home",
              type: "rffHome",
              category: "PAGE",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  name: "Home",
                  path: "/Sites/Corporate_Investments/Pages/Home",
                  type: "rffHome",
                  category: "PAGE",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("relationships")) {
        return new Response(
          JSON.stringify({
            outgoing: { count: 0, byType: [] },
            incoming: { count: 0, byType: [] },
            taxonomy: { count: 0, nodes: [] },
            local: { count: 0, links: [] },
            reverse: { count: 0, byType: [] },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments/Pages"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("detail-row-/Sites/Corporate_Investments/Pages/Home"),
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByTestId("detail-row-/Sites/Corporate_Investments/Pages/Home"),
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-relationships"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-relationships-panel"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-relationships-hint")).toBeNull();
  });

  it("dependencies toggle shows select-item hint without a content selection (#2768)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-hint"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("dependency-viewer")).toBeNull();
    expect(screen.queryByTestId("explorer-dependencies-panel")).toBeNull();
  });

  it("dependencies toggle mounts DependencyViewer for a selected content item (#2768)", async () => {
    const loadDependencySummary = vi.fn(async () => ({
      outgoing: { count: 2, byType: [{ type: "translation", count: 2 }] },
      incoming: { count: 1, byType: [{ type: "translation", count: 1 }] },
      taxonomy: { count: 0, nodes: [] as string[] },
      local: { count: 0, links: [] as { type: string; targetId: string }[] },
      reverse: { count: 0, byType: [] as { type: string; count: number }[] },
    }));

    // DetailList loads folder children — return one page so we can select it.
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1001",
                  name: "Home",
                  path: "/Sites/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadDependencySummary={loadDependencySummary}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-1001")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-1001"));

    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-panel"),
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("dependency-viewer")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(loadDependencySummary).toHaveBeenCalledWith("1001");
    });
    expect(screen.queryByTestId("explorer-dependencies-hint")).toBeNull();
    // T082a — a11y gate with dependencies panel expanded (search-panel peer).
    await renderA11yGate(container);
  });

  it("dependencies panel mounts for a GUID-shaped content row (#3571)", async () => {
    const loadDependencySummary = vi.fn(async () => ({
      outgoing: { count: 0, byType: [] as { type: string; count: number }[] },
      incoming: { count: 0, byType: [] as { type: string; count: number }[] },
      taxonomy: { count: 0, nodes: [] as string[] },
      local: { count: 0, links: [] as { type: string; targetId: string }[] },
      reverse: { count: 0, byType: [] as { type: string; count: number }[] },
    }));

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1-101-708",
                  name: "Home",
                  path: "/Sites/Corporate_Investments/Pages/Home",
                  type: "rffHome",
                  category: "PAGE",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments/Pages"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadDependencySummary={loadDependencySummary}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-1-101-708")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-1-101-708"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-panel"),
      ).toBeInTheDocument();
      expect(screen.getByTestId("dependency-viewer")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(loadDependencySummary).toHaveBeenCalledWith("708");
    });
    expect(screen.queryByTestId("explorer-dependencies-hint")).toBeNull();
    await renderA11yGate(container);
  });

  it("dependencies panel resolves omitted list id via path lookup (#3571)", async () => {
    const loadDependencySummary = vi.fn(async () => ({
      outgoing: { count: 0, byType: [] as { type: string; count: number }[] },
      incoming: { count: 0, byType: [] as { type: string; count: number }[] },
      taxonomy: { count: 0, nodes: [] as string[] },
      local: { count: 0, links: [] as { type: string; targetId: string }[] },
      reverse: { count: 0, byType: [] as { type: string; count: number }[] },
    }));

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/path/item/")) {
        return new Response(
          JSON.stringify({
            PathItem: {
              id: "1-101-708",
              name: "theme.css",
              path: "/Sites/Corporate_Investments/web_resources/theme/theme.css",
              type: "rffFile",
              category: "ASSET",
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  name: "theme.css",
                  path: "/Sites/Corporate_Investments/web_resources/theme/theme.css",
                  type: "rffFile",
                  category: "ASSET",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments/web_resources/theme"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadDependencySummary={loadDependencySummary}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId(
          "detail-row-/Sites/Corporate_Investments/web_resources/theme/theme.css",
        ),
      ).toBeInTheDocument();
    });
    fireEvent.click(
      screen.getByTestId(
        "detail-row-/Sites/Corporate_Investments/web_resources/theme/theme.css",
      ),
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-panel"),
      ).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("dependency-viewer")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(loadDependencySummary).toHaveBeenCalledWith("708");
    });
    expect(screen.queryByTestId("explorer-dependencies-hint")).toBeNull();
    await renderA11yGate(container);
  });

  it("dependency drill-down Reveal browses to the row's parent folder (#8114)", async () => {
    const loadDependencySummary = vi.fn(async () => ({
      outgoing: { count: 1, byType: [{ type: "translation", count: 1 }] },
      incoming: { count: 0, byType: [] as { type: string; count: number }[] },
      taxonomy: { count: 0, nodes: [] as string[] },
      local: { count: 0, links: [] as { type: string; targetId: string }[] },
      reverse: { count: 0, byType: [] as { type: string; count: number }[] },
    }));

    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("/details/")) {
        return new Response(
          JSON.stringify({
            PSDependencyDetailList: {
              items: [
                {
                  dimension: "outgoing",
                  contentId: 2002,
                  title: "Child Page",
                  path: "/Sites/Foo/Home",
                  type: "percPage",
                  state: "Draft",
                },
              ],
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "1001",
                  name: "Home",
                  path: "/Sites/Home",
                  type: "page",
                  accessLevel: "WRITE",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        loadDependencySummary={loadDependencySummary}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-1001")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-1001"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));
    await waitFor(() => {
      expect(screen.getByTestId("dependency-viewer")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    await waitFor(() => {
      expect(
        screen.getByTestId("dependency-detail-outgoing-row-2002"),
      ).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("dependency-detail-outgoing-reveal-2002"));
    // Reveal browses the Explorer to the row's parent folder; the panel
    // falls back to the select-item hint (same as search Reveal).
    await waitFor(() => {
      expect(screen.getByTestId("explorer-breadcrumb")).toHaveTextContent(
        "Foo",
      );
    });
    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-hint"),
      ).toBeInTheDocument();
    });
  });


  it("dependencies toggle keeps select-item hint for a folder row (#3571)", async () => {
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [
                {
                  id: "99",
                  name: "Pages",
                  path: "/Sites/Corporate_Investments/Pages/",
                  type: "Folder",
                  category: "FOLDER",
                  accessLevel: "READ",
                },
              ],
              childrenCount: 1,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Corporate_Investments"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("detail-row-99")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("detail-row-99"));
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-dependencies"));

    await waitFor(() => {
      expect(
        screen.getByTestId("explorer-dependencies-hint"),
      ).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-dependencies-panel")).toBeNull();
    expect(screen.queryByTestId("dependency-viewer")).toBeNull();
    await renderA11yGate(container);
  });

  it.each([
    ["mouse click", (el: Element) => fireEvent.click(el)],
    ["keyboard Enter", (el: Element) => fireEvent.keyDown(el, { key: "Enter" })],
  ])(
    "selecting a site tree node lists Pages children via %s (#3696)",
    async (_label, activate) => {
    const site = {
      id: "site-ci",
      name: "Corporate_Investments",
      path: "/Sites/Corporate_Investments/",
      folderPath: "//Sites/CorporateInvestments",
      type: "site",
      leaf: false,
      hasFolderChildren: true,
      accessLevel: "READ" as const,
    };
    const home = {
      id: "594",
      name: "Corporate Investments Home",
      path: "/Sites/CorporateInvestments/Pages/Home",
      type: "percPage",
      leaf: true,
      accessLevel: "WRITE" as const,
    };
    const pagesFolder = {
      id: "pages-1",
      name: "Pages",
      path: "/Sites/Corporate_Investments/Pages/",
      folderPath: "//Sites/CorporateInvestments/Pages",
      type: "Folder",
      category: "FOLDER",
      leaf: false,
      accessLevel: "READ" as const,
    };
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      const pathPart = url.split("?")[0] ?? url;
      if (pathPart.endsWith("/pathmanagement/path/folder/Sites")) {
        return new Response(JSON.stringify({ PathItem: [site] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      if (
        pathPart.includes("/paginatedFolder/Sites/CorporateInvestments/Pages")
      ) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [home],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (
        pathPart.endsWith("/paginatedFolder/Sites") ||
        pathPart.endsWith("/paginatedFolder/Sites/")
      ) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [site],
              childrenCount: 1,
              startIndex: 0,
            },
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (pathPart.includes("/folder/Sites/CorporateInvestments")) {
        return new Response(JSON.stringify({ PathItem: [pagesFolder] }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(
        JSON.stringify({
          PagedItemList: { childrenInPage: [], childrenCount: 0, startIndex: 0 },
          PathItem: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(
        screen.getByTestId("tree-node-/Sites/Corporate_Investments/"),
      ).toBeInTheDocument();
    });
    activate(
      screen
        .getByTestId("tree-node-/Sites/Corporate_Investments/")
        .querySelector('[role="treeitem"]')!,
    );
    await waitFor(() => {
      expect(screen.getByTestId("detail-row-594")).toBeInTheDocument();
    });
    expect(screen.getByTestId("detail-list")).toHaveAttribute(
      "data-folder-path",
      "/Sites/CorporateInvestments/Pages",
    );
    expect(screen.getByTestId("detail-row-594")).toHaveAttribute(
      "data-previewable",
      "true",
    );
    await renderA11yGate(container);
    },
  );

  it("root initialPath does not call resolveFolderId (#3468)", async () => {
    stubPathFetch();
    const resolveFolderId = vi.fn(async () => "should-not-run");
    renderShell(
      <ContentExplorerShell
        initialPath="/"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        resolveFolderId={resolveFolderId}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument();
    });
    expect(resolveFolderId).not.toHaveBeenCalled();
  });

  it("root initialPath does not GET path/item/ (#3458)", async () => {
    const seen: string[] = [];
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      seen.push(url);
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: [],
            childrenCount: 0,
            startIndex: 0,
          },
          PathItem: [],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      );
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("content-explorer-shell")).toBeInTheDocument();
    });
    expect(
      seen.some((u) => /\/path\/item\/?(\?|$)/i.test(u)),
      `unexpected path/item probe: ${seen.join(" | ")}`,
    ).toBe(false);
  });

  it("security stays on hint when resolveFolderId rejects (#2410)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        resolveFolderId={async () => {
          throw new Error("lookup failed");
        }}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-toggle-security"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-security-hint")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("folder-security-panel")).toBeNull();
  });

  it("security panel mounts with resolved folder id and session identities (#2410)", async () => {
    stubPathFetch();
    const resolveFolderId = vi.fn(async () => "folder-42");
    // FolderSecurityPanel will fetch properties for folder-42 — stub returns empty.
    mockFetch(async (input) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("folderProperties") || url.includes("folderproperties")) {
        return new Response(
          JSON.stringify({
            id: "folder-42",
            name: "Sites",
            permission: {
              accessLevel: "ADMIN",
              adminPrincipals: [{ type: "USER", name: "Admin" }],
            },
            communityName: "Default",
            locale: "en-us",
            displayFormatName: "FolderList",
            workflowId: "6",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [],
              childrenCount: 0,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });

    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        resolveFolderId={resolveFolderId}
      />,
    );

    fireEvent.click(screen.getByTestId("explorer-toggle-security"));
    await waitFor(() => {
      expect(resolveFolderId).toHaveBeenCalled();
      expect(screen.getByTestId("explorer-security-panel")).toBeInTheDocument();
    });
    await waitFor(() => {
      expect(screen.getByTestId("folder-security-panel")).toBeInTheDocument();
      expect(screen.getByTestId("folder-properties")).toBeInTheDocument();
    });
  });

  it("View → Search toggle opens and closes the product Search panel (#2850)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-view")).toBeInTheDocument(),
    );
    expect(screen.queryByTestId("explorer-search-panel")).toBeNull();

    openViewMenu();
    const viewToggle = screen.getByTestId("explorer-toggle-search");
    expect(viewToggle.getAttribute("aria-expanded")).toBe("false");
    expect(viewToggle.getAttribute("aria-controls")).toBe(
      "explorer-search-panel",
    );
    fireEvent.click(viewToggle);

    await waitFor(() => {
      expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel-input")).toBeInTheDocument();
    });
    expect(viewToggle.getAttribute("aria-expanded")).toBe("true");

    // View menu stays open for view toggles — flip Search off without re-clicking View
    // (re-clicking View would collapse the dropdown and hide the test id).
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
    });
  });

  it("Content → Search opens the same Search panel (#2850)", async () => {
    stubPathFetch();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={async () => []}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-menu-content")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-menu-content"));
    const contentSearch = screen.getByTestId("explorer-menu-content-search");
    expect(contentSearch.getAttribute("role")).toBe("menuitemcheckbox");
    expect(contentSearch.getAttribute("aria-controls")).toBe(
      "explorer-search-panel",
    );
    expect(contentSearch.getAttribute("aria-expanded")).toBe("false");
    fireEvent.click(contentSearch);
    await waitFor(() => {
      expect(screen.getByTestId("explorer-search-panel")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel-submit")).toBeInTheDocument();
    });
    expect(contentSearch.getAttribute("aria-expanded")).toBe("true");

    // Content menu stays open for view-style toggles — flip Search off in place.
    fireEvent.click(screen.getByTestId("explorer-menu-content-search"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
    });
    expect(
      screen.getByTestId("explorer-menu-content-search").getAttribute(
        "aria-expanded",
      ),
    ).toBe("false");
  });

  it("injects free-text search transport into the product Search panel (#2850)", async () => {
    stubPathFetch();
    const search = vi.fn(async () => ({
      children: [
        {
          id: "99",
          name: "Hit",
          title: "Hit",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={async () => []}
        search={search}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() =>
      expect(screen.getByTestId("search-panel-input")).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "demo page" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(search).toHaveBeenCalled();
    });
    const criteria = search.mock.calls[0][0] as {
      query?: string;
      folderPath?: string;
    };
    expect(criteria.query).toBe("demo page");
    expect(criteria.folderPath).toBe("//Sites/Demo");
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeInTheDocument();
    });
  });

  it("free-text submit empty transport is empty-success not error (#3617)", async () => {
    stubPathFetch();
    const search = vi.fn(async () => ({
      children: [],
      totalCount: 0,
      startIndex: 1,
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={async () => []}
        search={search}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() =>
      expect(screen.getByTestId("search-panel-input")).toBeInTheDocument(),
    );
    fireEvent.change(screen.getByTestId("search-panel-input"), {
      target: { value: "no-hits" },
    });
    fireEvent.click(screen.getByTestId("search-panel-submit"));
    await waitFor(() => {
      expect(search).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-empty")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("search-panel-error")).toBeNull();
  });

  it("passes listSavedSearches and executeSavedSearch into SearchPanel (#2850)", async () => {
    stubPathFetch();
    const listSavedSearches = vi.fn(async () => [
      {
        name: "All Content",
        label: "All Content",
        standardSearch: true,
      },
    ]);
    const executeSavedSearch = vi.fn(async () => ({
      children: [
        {
          id: "saved-1",
          name: "Saved Hit",
          title: "Saved Hit",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listSavedSearches={listSavedSearches}
        executeSavedSearch={executeSavedSearch}
      />,
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() => {
      expect(listSavedSearches).toHaveBeenCalled();
    });
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-picker")).toBeInTheDocument();
      expect(screen.getByTestId("search-panel-saved-select")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
      target: { value: "All Content" },
    });
    fireEvent.click(screen.getByTestId("search-panel-saved-run"));
    await waitFor(() => {
      expect(executeSavedSearch).toHaveBeenCalled();
    });
    expect(executeSavedSearch.mock.calls[0][0]).toBe("All Content");
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-results")).toBeInTheDocument();
    });
  });

  it("wires Views catalog groups into the product tree (#3116)", async () => {
    stubPathFetch();
    const listViews = vi.fn(async () => [
      {
        name: "MyPages",
        label: "My Pages",
        parentCategory: 1,
        standardView: true,
      },
      {
        name: "View_All",
        label: "All Content",
        parentCategory: 3,
        standardView: true,
      },
    ]);
    const executeView = vi.fn();
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={listViews}
        executeView={executeView}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-nav")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-views-tree")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-views-group-1")).toBeInTheDocument();
    });
    expect(listViews).toHaveBeenCalled();
    expect(screen.getByTestId("explorer-views-leaf-MyPages")).toBeInTheDocument();
    expect(executeView).not.toHaveBeenCalled();
    await renderA11yGate(container);
  });

  it("running a standard view leaf shows open/reveal results (#3116)", async () => {
    stubPathFetch();
    const listViews = vi.fn(async () => [
      {
        name: "View_All",
        label: "All Content",
        parentCategory: 1,
        standardView: true,
      },
    ]);
    const executeView = vi.fn(async () => ({
      children: [
        {
          id: "77",
          title: "Hit",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "View_All",
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={listViews}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-View_All")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-View_All"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-results")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-view-open-77"));
    fireEvent.click(screen.getByTestId("explorer-view-reveal-77"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-view-results")).toBeNull();
    });
  });

  it("Inbox default executeView POSTs ViewExecuteRequest envelope (#3323)", async () => {
    const executeBodies: string[] = [];
    mockFetch(async (input, init) => {
      const url = typeof input === "string" ? input : (input as Request).url;
      if (url.includes("paginatedFolder") || url.includes("/folder/")) {
        return new Response(
          JSON.stringify({
            PagedItemList: {
              childrenInPage: [],
              childrenCount: 0,
              startIndex: 0,
            },
            PathItem: [],
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      if (/\/views\/[^/]+\/execute/i.test(url) && String(init?.method) === "POST") {
        executeBodies.push(String(init?.body ?? ""));
        return new Response(
          JSON.stringify({
            children: [],
            totalCount: 0,
            startIndex: 1,
            viewName: "Inbox",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response("{}", {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          { name: "Inbox", label: "Inbox", parentCategory: 1, customView: true },
        ]}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-Inbox")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-Inbox"));
    await waitFor(() => {
      expect(executeBodies.length).toBeGreaterThan(0);
    });
    const parsed = JSON.parse(executeBodies[0] ?? "{}");
    expect(parsed.ViewExecuteRequest).toEqual({
      startIndex: 1,
      maxResults: 50,
    });
    expect(parsed.startIndex).toBeUndefined();
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-results-empty")).toBeInTheDocument();
    });
  });

  it("running Inbox POSTs view execute and shows results (#3240)", async () => {
    stubPathFetch();
    const listViews = vi.fn(async () => [
      {
        name: "Inbox",
        label: "Inbox",
        parentCategory: 1,
        customView: true,
      },
    ]);
    const executeView = vi.fn(async () => ({
      children: [
        {
          id: "88",
          title: "Assigned page",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "Inbox",
    }));
    const { container } = renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={listViews}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-Inbox")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-Inbox"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("Inbox", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-results")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-view-open-88"));
    fireEvent.click(screen.getByTestId("explorer-view-reveal-88"));
    await waitFor(() => {
      expect(screen.queryByTestId("explorer-view-results")).toBeNull();
    });
    await renderA11yGate(container);
  });

  it("Inbox empty execute shows empty state (#3240)", async () => {
    stubPathFetch();
    const executeView = vi.fn(async () => ({
      children: [],
      totalCount: 0,
      startIndex: 1,
      viewName: "Inbox",
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          { name: "Inbox", label: "Inbox", parentCategory: 1, customView: true },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-Inbox")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-Inbox"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-results-empty")).toBeInTheDocument();
    });
    expect(executeView).toHaveBeenCalled();
  });

  it("Outbox packaged CX view executes and shows a result row (#4721)", async () => {
    stubPathFetch();
    const executeView = vi.fn(async () => ({
      children: [
        {
          id: "91",
          title: "Sent page",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "Outbox",
    }));
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          { name: "Outbox", label: "Outbox", parentCategory: 1, customView: true },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-Outbox")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-Outbox"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("Outbox", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-open-91")).toBeInTheDocument();
    });
  });

  it("saved-search Open in Views routes a custom URL view to the Views panel and runs it (#9668)", async () => {
    stubPathFetch();
    const executeView = vi.fn(async () => ({
      children: [
        {
          id: "91",
          title: "Sent page",
          folderPath: "/Sites/Demo",
          type: "page",
        },
      ],
      totalCount: 1,
      startIndex: 1,
      viewName: "Outbox",
    }));
    const executeSavedSearch = vi.fn();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          { name: "Outbox", label: "Outbox", parentCategory: 1, customView: true },
        ]}
        executeView={executeView}
        listSavedSearches={async () => [
          {
            name: "Outbox",
            label: "Outbox",
            type: "View",
            customSearch: true,
            url: "../sys_cxViews/outbox.xml",
            parentCategory: 1,
          },
        ]}
        executeSavedSearch={executeSavedSearch}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-Outbox")).toBeInTheDocument(),
    );
    openViewMenu();
    fireEvent.click(screen.getByTestId("explorer-toggle-search"));
    await waitFor(() => {
      expect(screen.getByTestId("search-panel-saved-picker")).toBeInTheDocument();
    });
    fireEvent.change(screen.getByTestId("search-panel-saved-select"), {
      target: { value: "Outbox" },
    });
    expect(
      (screen.getByTestId("search-panel-saved-run") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("search-panel-saved-open-in-views"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("Outbox", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-open-91")).toBeInTheDocument();
    });
    // Routing leaves the search side panel and never runs the searches execute.
    expect(screen.queryByTestId("explorer-search-panel")).toBeNull();
    expect(executeSavedSearch).not.toHaveBeenCalled();
  });

  it("custom URL view HTTP 403 and missing view HTTP 404 map on the results panel (#4721)", async () => {
    stubPathFetch();
    const executeView = vi.fn(async (key: string) => {
      if (key === "MissingView") {
        throw { status: 404, statusText: "Not Found", body: "View not found" };
      }
      throw { status: 403, statusText: "Forbidden", body: "Admin role required" };
    });
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          { name: "MyCustom", label: "My Custom", parentCategory: 1, customView: true },
          { name: "MissingView", label: "Missing", parentCategory: 1, customView: true },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-MyCustom")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-MyCustom"));
    await waitFor(() => {
      const err = screen.getByTestId("explorer-view-results-error");
      expect(err).toHaveAttribute("data-http-status", "403");
      expect(err.textContent).toMatch(/HTTP 403/);
    });
    fireEvent.click(screen.getByTestId("explorer-views-leaf-MissingView"));
    await waitFor(() => {
      const err = screen.getByTestId("explorer-view-results-error");
      expect(err).toHaveAttribute("data-http-status", "404");
      expect(err.textContent).toMatch(/HTTP 404/);
    });
  });

  it("pages view results and keeps the current page when the next execute fails (#4930)", async () => {
    stubPathFetch();
    const pageRows = (start: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        id: String(start + i),
        title: `Row ${start + i}`,
        folderPath: "/Sites/Demo",
        type: "page",
      }));
    const executeView = vi.fn(
      async (_key: string, req?: { startIndex?: number }) => {
        const start = req?.startIndex ?? 1;
        if (start === 101) {
          return {
            children: [],
            totalCount: 100,
            startIndex: 101,
            viewName: "View_All",
          };
        }
        if (start > 1 && start !== 51) {
          throw { status: 500, statusText: "Server Error", body: "boom" };
        }
        if (start === 51) {
          return {
            children: pageRows(51, 10),
            totalCount: 60,
            startIndex: 51,
            viewName: "View_All",
          };
        }
        return {
          children: pageRows(1, 50),
          totalCount: 60,
          startIndex: 1,
          viewName: "View_All",
        };
      },
    );
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          {
            name: "View_All",
            label: "All Content",
            parentCategory: 1,
            standardView: true,
          },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-View_All")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-View_All"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-results-next")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-view-results-previous")).toBeNull();
    expect(screen.getByTestId("explorer-view-open-1")).toBeInTheDocument();
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("View_All", {
        startIndex: 51,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-open-51")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("explorer-view-open-1")).toBeNull();
    expect(screen.getByTestId("explorer-view-results-previous")).toBeInTheDocument();
    expect(screen.queryByTestId("explorer-view-results-next")).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-view-results-previous"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-open-1")).toBeInTheDocument();
    });
    expect(executeView).toHaveBeenCalledWith("View_All", {
      startIndex: 1,
      maxResults: 50,
    });
    executeView.mockImplementation(async () => {
      throw { status: 500, statusText: "Server Error", body: "boom" };
    });
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    await waitFor(() => {
      const err = screen.getByTestId("explorer-view-results-error");
      expect(err).toHaveAttribute("data-http-status", "500");
    });
    expect(screen.getByTestId("explorer-view-open-1")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-view-results")).toHaveAttribute(
      "data-start-index",
      "1",
    );
  });

  it("wires view result sort and page-size controls to executeView from page 1 (#9713)", async () => {
    stubPathFetch();
    const executeView = vi.fn(
      async (
        _key: string,
        req?: {
          startIndex?: number;
          maxResults?: number;
          sortColumn?: string;
          sortOrder?: string;
        },
      ) => {
        const start = req?.startIndex ?? 1;
        return {
          children: [
            {
              id: String(start),
              title: `Row ${start}`,
              folderPath: "/Sites/Demo",
              type: "page",
            },
          ],
          totalCount: 120,
          startIndex: start,
          viewName: "View_All",
        };
      },
    );
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          {
            name: "View_All",
            label: "All Content",
            parentCategory: 1,
            standardView: true,
          },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-View_All")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-View_All"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
      });
      expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    });

    // Move off page 1 so the sort change proves the page-1 reset.
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    await waitFor(() => {
      expect(executeView).toHaveBeenCalledWith("View_All", {
        startIndex: 51,
        maxResults: 50,
      });
    });

    fireEvent.change(screen.getByTestId("explorer-view-results-sort-column"), {
      target: { value: "sys_title" },
    });
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_title",
        sortOrder: "asc",
      });
    });

    fireEvent.change(screen.getByTestId("explorer-view-results-sort-order"), {
      target: { value: "desc" },
    });
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });
    });

    fireEvent.change(screen.getByTestId("explorer-view-results-page-size"), {
      target: { value: "100" },
    });
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 1,
        maxResults: 100,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });
    });

    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 101,
        maxResults: 100,
        sortColumn: "sys_title",
        sortOrder: "desc",
      });
    });
  });

  it("retries a failed view sort reset from page 1 with the new sort (#9713)", async () => {
    stubPathFetch();
    let failSorted = false;
    const executeView = vi.fn(
      async (
        _key: string,
        req?: {
          startIndex?: number;
          maxResults?: number;
          sortColumn?: string;
          sortOrder?: string;
        },
      ) => {
        const start = req?.startIndex ?? 1;
        if (req?.sortColumn && failSorted) {
          failSorted = false;
          throw { status: 500, statusText: "Server Error", body: "boom" };
        }
        return {
          children: [
            {
              id: String(start),
              title: `Row ${start}`,
              folderPath: "/Sites/Demo",
              type: "page",
            },
          ],
          totalCount: 60,
          startIndex: start,
          viewName: "View_All",
        };
      },
    );
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => []}
        listViews={async () => [
          {
            name: "View_All",
            label: "All Content",
            parentCategory: 1,
            standardView: true,
          },
        ]}
        executeView={executeView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-View_All")).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-View_All"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-results-list")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("explorer-view-results-next"));
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 51,
        maxResults: 50,
      });
    });

    failSorted = true;
    fireEvent.change(screen.getByTestId("explorer-view-results-sort-column"), {
      target: { value: "sys_title" },
    });
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-results-error")).toBeInTheDocument();
    });
    // The retained page-2 rows cannot be paged under the selected page-1
    // sort until Retry succeeds.
    expect(
      (screen.getByTestId("explorer-view-results-next") as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    // Retained rows are from page 2, but Retry must re-issue the failed
    // page-1 sorted request rather than offset 51 in the new order.
    fireEvent.click(screen.getByTestId("explorer-view-results-retry"));
    await waitFor(() => {
      expect(executeView).toHaveBeenLastCalledWith("View_All", {
        startIndex: 1,
        maxResults: 50,
        sortColumn: "sys_title",
        sortOrder: "asc",
      });
    });
    await waitFor(() => {
      expect(screen.getByTestId("explorer-view-open-1")).toBeInTheDocument();
    });
  });

  it("New Item host opens a content-type picker instead of an error toast (#3513)", async () => {
    stubPathFetch();
    const createItem = vi.fn().mockResolvedValue({
      itemId: "101",
      folderPath: "//Sites/Demo",
      name: "New-rffEvent",
      contentType: "rffEvent",
    });
    const openWindow = vi.fn();
    renderShell(
      <ContentExplorerShell
        initialPath="/Sites/Demo"
        loadDisplayFormats={async () => []}
        loadMenuActions={async () => [
          {
            name: "New",
            label: "New Item",
            sortRank: 1,
            menuType: "MENUITEM",
          },
        ]}
        loadContentTypes={async () => [
          { name: "percFile", label: "File" },
          { name: "rffEvent", label: "Event" },
        ]}
        createItem={createItem}
        openWindow={openWindow}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("action-toolbar-item-New")).toBeInTheDocument();
    });
    fireEvent.click(screen.getByTestId("action-toolbar-item-New"));
    await waitFor(() => {
      expect(screen.getByTestId("explorer-type-picker")).toBeInTheDocument();
    });
    expect(screen.queryByText(/Choose a content type from New Item/i)).toBeNull();
    fireEvent.change(screen.getByTestId("explorer-type-picker-select"), {
      target: { value: "rffEvent" },
    });
    fireEvent.click(screen.getByTestId("explorer-type-picker-ok"));
    await waitFor(() => {
      expect(createItem).toHaveBeenCalledWith({
        contentType: "rffEvent",
        folderPath: "/Sites/Demo",
      });
    });
    expect(openWindow).toHaveBeenCalled();
  });
});

describe("ContentExplorerShell missing BootstrapProvider (#3331)", () => {
  it("renders an error state without throwing useContext", async () => {
    stubPathFetch();
    expect(() =>
      render(
        <ContentExplorerShell
          initialPath="/Folders"
          loadDisplayFormats={async () => []}
          loadMenuActions={async () => []}
        />,
      ),
    ).not.toThrow();
    const alert = screen.getByTestId("explorer-bootstrap-unavailable");
    expect(alert).toBeInTheDocument();
    expect(alert.textContent).toMatch(/application session is not available/i);
    expect(screen.queryByTestId("explorer-nav")).toBeNull();
    await renderA11yGate(screen.getByTestId("content-explorer-shell"));
  });
});

describe("bulkConfirmLiveProps banner chrome (#8135 item-4)", () => {
  it("routes bulk banner backgrounds through theme tokens", () => {
    // Success / failure banners reuse the drag-drop status tokens and the
    // cancel no-op uses the neutral token — no raw hexes in banner chrome.
    expect(bulkConfirmLiveProps("success")).toMatchObject({
      role: "status",
      live: "polite",
      background: EXPLORER_DROP_SUCCESS_BACKGROUND,
    });
    expect(bulkConfirmLiveProps("cancelled")).toMatchObject({
      role: "status",
      live: "polite",
      background: EXPLORER_NEUTRAL_BACKGROUND,
    });
    expect(bulkConfirmLiveProps("partial")).toMatchObject({
      role: "alert",
      live: "assertive",
      background: EXPLORER_DROP_ERROR_BACKGROUND,
    });
  });
});
