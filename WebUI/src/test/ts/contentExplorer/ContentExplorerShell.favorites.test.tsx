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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactElement } from "react";
import { describe, expect, it, vi } from "vitest";
import { BootstrapProvider } from "../../../main/ts/app/bootstrap/BootstrapContext";
import type { SpaBootstrap } from "../../../main/ts/app/bootstrap/types";
import { ContentExplorerShell } from "../../../main/ts/contentExplorer/ContentExplorerShell";
import { mockFetch } from "./setup";
import { renderA11yGate } from "./a11y";

const ROUND_TRIP_TIMEOUT = 15_000;
const TEST_TIMEOUT = 30_000;

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

const HOME_ID = "16777215-101-551";
const ABOUT_ID = "16777215-101-552";
const FOLDER_ID = "16777215-101-703";
// Explorer rows may carry only the bare numeric content id (#9834).
const NUMERIC_ID = "553";
const NUMERIC_GUID = "16777215-101-553";
const SECRET_ID = "16777215-101-554";

const ROWS = [
  {
    id: HOME_ID,
    name: "Home",
    path: "/Sites/Demo/Home",
    type: "percPage",
    leaf: true,
  },
  {
    id: ABOUT_ID,
    name: "About",
    path: "/Sites/Demo/About",
    type: "percPage",
    leaf: true,
  },
  {
    id: FOLDER_ID,
    name: "Subfolders",
    path: "/Sites/Demo/Subfolders",
    type: "Folder",
    category: "folder",
  },
  {
    id: NUMERIC_ID,
    name: "Numeric",
    path: "/Sites/Demo/Numeric",
    type: "percPage",
    leaf: true,
  },
  {
    id: SECRET_ID,
    name: "Secret",
    path: "/Sites/Demo/Secret",
    type: "percPage",
    leaf: true,
    accessLevel: "NONE",
  },
];

interface ApiCall {
  url: string;
  method: string;
}

/**
 * Wire a stateful fake for the bookmark REST surface: mycontent returns the
 * current favorites, add/remove mutate it, and paginatedFolder serves ROWS.
 * Returns the recorded calls and the mutable favorites list.
 */
function stubFavoritesFetch(options: {
  favorites?: Array<Record<string, unknown>>;
  failAdd?: boolean;
} = {}) {
  const favorites: Array<Record<string, unknown>> = [
    ...(options.favorites ?? [
      { id: HOME_ID, name: "Home", path: "/Sites/Demo/Home", type: "percPage" },
    ]),
  ];
  const calls: ApiCall[] = [];
  const json = (body: unknown, status = 200) =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  mockFetch(async (input, init) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    const method = (init?.method ?? "GET").toUpperCase();
    calls.push({ url, method });
    if (url.includes("itemmanagement/item/mycontent")) {
      return json({ ItemProperties: favorites });
    }
    if (url.includes("itemmanagement/item/addtomypages")) {
      if (options.failAdd) {
        return json({ message: "add failed" }, 500);
      }
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      if (!favorites.some((row) => row.id === id)) {
        favorites.push({
          id,
          name: id === ABOUT_ID ? "About" : id,
          path: id === ABOUT_ID ? "/Sites/Demo/About" : "",
          type: "percPage",
        });
      }
      return json({});
    }
    if (url.includes("itemmanagement/item/removefrommypages")) {
      const id = decodeURIComponent(url.split("/").pop() ?? "");
      const idx = favorites.findIndex((row) => row.id === id);
      if (idx >= 0) {
        favorites.splice(idx, 1);
      }
      return json({});
    }
    if (url.includes("paginatedFolder") || url.includes("/folder/")) {
      return json({
        PagedItemList: {
          childrenInPage: ROWS,
          childrenCount: ROWS.length,
          startIndex: 0,
        },
        PathItem: [],
      });
    }
    return json({});
  });
  return { calls, favorites };
}

function renderShell(ui: ReactElement) {
  return render(
    <BootstrapProvider value={adminBootstrap}>{ui}</BootstrapProvider>,
  );
}

async function renderExplorer(options: {
  favorites?: Array<Record<string, unknown>>;
  failAdd?: boolean;
} = {}) {
  const api = stubFavoritesFetch(options);
  const onOpenItem = vi.fn();
  const result = renderShell(
    <ContentExplorerShell
      initialPath="/Sites/Demo"
      onOpenItem={onOpenItem}
      loadDisplayFormats={async () => []}
      loadMenuActions={async () => []}
    />,
  );
  await waitFor(
    () =>
      expect(screen.getByTestId(`detail-row-${HOME_ID}`)).toBeInTheDocument(),
    { timeout: ROUND_TRIP_TIMEOUT },
  );
  return { ...result, ...api, onOpenItem };
}

describe("Explorer Favorites star + panel (#9824)", () => {
  it("stars reflect the mycontent bookmark set and foldered rows have no star", { timeout: TEST_TIMEOUT }, async () => {
    const { container } = await renderExplorer();
    await waitFor(
      () =>
        expect(
          screen.getByTestId(`detail-favorite-${HOME_ID}`),
        ).toHaveAttribute("aria-pressed", "true"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    const aboutStar = screen.getByTestId(`detail-favorite-${ABOUT_ID}`);
    expect(aboutStar).toHaveAttribute("aria-pressed", "false");
    expect(screen.queryByTestId(`detail-favorite-${FOLDER_ID}`)).toBeNull();
    await renderA11yGate(container);
  });

  it("starring a row adds it via addtomypages and lists it in the Favorites panel", { timeout: TEST_TIMEOUT }, async () => {
    const { calls } = await renderExplorer();
    const aboutStar = screen.getByTestId(`detail-favorite-${ABOUT_ID}`);
    await waitFor(
      () => expect(aboutStar).toHaveAttribute("aria-pressed", "false"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(aboutStar);
    await waitFor(
      () =>
        expect(
          calls.some(
            (c) =>
              c.method === "PUT" &&
              c.url.includes("addtomypages") &&
              c.url.includes(ABOUT_ID),
          ),
        ).toBe(true),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    await waitFor(
      () => expect(aboutStar).toHaveAttribute("aria-pressed", "true"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    // Open the Favorites panel from the view tools.
    fireEvent.click(screen.getByTestId("explorer-view-tool-favorites"));
    expect(screen.getByTestId("explorer-favorites-panel")).toBeInTheDocument();
    const rows = screen.getAllByTestId("favorites-item-row");
    expect(rows.map((r) => r.getAttribute("data-favorite-id"))).toEqual([
      HOME_ID,
      ABOUT_ID,
    ]);
    expect(screen.getByTestId("favorites-size")).toHaveTextContent("(2)");
    const openers = screen.getAllByTestId("favorites-item-open");
    expect(openers[0]).toHaveAttribute("aria-label", "Open: Home");
    expect(openers[1]).toHaveAttribute("aria-label", "Open: About");
  });

  it("unstarring in the Favorites panel removes the row and the star unpresses", { timeout: TEST_TIMEOUT }, async () => {
    const { calls } = await renderExplorer();
    fireEvent.click(screen.getByTestId("explorer-view-tool-favorites"));
    await waitFor(
      () => expect(screen.getByTestId("favorites-item-row")).toBeInTheDocument(),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("favorites-item-remove"));
    await waitFor(
      () =>
        expect(
          calls.some(
            (c) =>
              c.method === "DELETE" &&
              c.url.includes("removefrommypages") &&
              c.url.includes(HOME_ID),
          ),
        ).toBe(true),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    await waitFor(
      () => expect(screen.getByTestId("favorites-empty")).toBeInTheDocument(),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    await waitFor(
      () =>
        expect(
          screen.getByTestId(`detail-favorite-${HOME_ID}`),
        ).toHaveAttribute("aria-pressed", "false"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
  });

  it("shows the localized empty state when the user has no favorites", { timeout: TEST_TIMEOUT }, async () => {
    await renderExplorer({ favorites: [] });
    fireEvent.click(screen.getByTestId("explorer-view-tool-favorites"));
    await waitFor(
      () => expect(screen.getByTestId("favorites-empty")).toBeInTheDocument(),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("favorites-empty")).toHaveTextContent(
      "No favorite pages yet",
    );
    expect(screen.getByTestId("favorites-empty-hint")).toHaveTextContent(
      "Favorites lists pages only",
    );
  });

  it("surfaces a failed add as an alert and keeps the star unpressed", { timeout: TEST_TIMEOUT }, async () => {
    const { container } = await renderExplorer({ failAdd: true });
    const aboutStar = screen.getByTestId(`detail-favorite-${ABOUT_ID}`);
    await waitFor(
      () => expect(aboutStar).toHaveAttribute("aria-pressed", "false"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(aboutStar);
    await waitFor(
      () =>
        expect(screen.getByTestId("explorer-favorites-error")).toBeInTheDocument(),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-favorites-error")).toHaveAttribute(
      "role",
      "alert",
    );
    expect(aboutStar).toHaveAttribute("aria-pressed", "false");
    await renderA11yGate(container);
  });

  it("offers the selected-item Favorites toggle for pages only, not folders", { timeout: TEST_TIMEOUT }, async () => {
    await renderExplorer();
    // Folder selection: no favorite toggle in the item action toolbar.
    fireEvent.click(screen.getByTestId(`detail-row-${FOLDER_ID}`));
    expect(screen.queryByTestId("explorer-toggle-favorite-selected")).toBeNull();
    // Page selection: toggle appears and reflects bookmark membership.
    fireEvent.click(screen.getByTestId(`detail-row-${HOME_ID}`));
    const toggle = screen.getByTestId("explorer-toggle-favorite-selected");
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    expect(toggle).toHaveAttribute("data-bookmarked", "true");
    fireEvent.click(toggle);
    await waitFor(
      () => expect(toggle).toHaveAttribute("aria-pressed", "false"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
  });

  it("stars a bare-numeric-id row favorited by GUID and unstarring removes by GUID (#9834)", { timeout: TEST_TIMEOUT }, async () => {
    const { calls, favorites } = await renderExplorer({
      favorites: [
        {
          id: NUMERIC_GUID,
          name: "Numeric",
          path: "/Sites/Demo/Numeric",
          type: "percPage",
        },
      ],
    });
    const numericStar = screen.getByTestId(`detail-favorite-${NUMERIC_ID}`);
    await waitFor(
      () => expect(numericStar).toHaveAttribute("aria-pressed", "true"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(numericStar);
    await waitFor(
      () =>
        expect(
          calls.some(
            (c) =>
              c.method === "DELETE" &&
              c.url.includes("removefrommypages") &&
              c.url.includes(NUMERIC_GUID),
          ),
        ).toBe(true),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    expect(calls.some((c) => c.url.includes("addtomypages"))).toBe(false);
    await waitFor(
      () => expect(numericStar).toHaveAttribute("aria-pressed", "false"),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    expect(favorites).toEqual([]);
  });

  it("shows no star and no selected-item toggle for an unreadable row (#9834)", { timeout: TEST_TIMEOUT }, async () => {
    await renderExplorer();
    expect(screen.queryByTestId(`detail-favorite-${SECRET_ID}`)).toBeNull();
    expect(screen.getByTestId(`detail-row-${SECRET_ID}`)).toHaveAttribute(
      "aria-disabled",
      "true",
    );
    fireEvent.click(screen.getByTestId(`detail-row-${SECRET_ID}`));
    expect(
      screen.queryByTestId("explorer-toggle-favorite-selected"),
    ).toBeNull();
  });

  it("Favorites panel rows open the page through the shell open handler", { timeout: TEST_TIMEOUT }, async () => {
    const { onOpenItem } = await renderExplorer();
    fireEvent.click(screen.getByTestId("explorer-view-tool-favorites"));
    await waitFor(
      () => expect(screen.getByTestId("favorites-item-row")).toBeInTheDocument(),
      { timeout: ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("favorites-item-open"));
    await waitFor(() => expect(onOpenItem).toHaveBeenCalled(), {
      timeout: ROUND_TRIP_TIMEOUT,
    });
    expect(onOpenItem.mock.calls[0][0]).toMatchObject({
      id: HOME_ID,
      name: "Home",
      path: "/Sites/Demo/Home",
    });
  });
});
