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
import { describe, expect, it, vi } from "vitest";
import { DetailList } from "../../../main/ts/contentExplorer/DetailList";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { mockFetch } from "./setup";
import { renderA11yGate } from "./a11y";

const ROUND_TRIP_TIMEOUT = 15_000;
const TEST_TIMEOUT = 30_000;

const PAGE_ID = "16777215-101-551";
const OTHER_ID = "16777215-101-552";
const FOLDER_ID = "16777215-101-703";
const SECRET_ID = "16777215-101-554";

const CHILDREN: PSPathItem[] = [
  {
    id: PAGE_ID,
    name: "Home",
    path: "/Sites/Demo/Home",
    type: "percPage",
    accessLevel: "WRITE",
  },
  {
    id: OTHER_ID,
    name: "About",
    path: "/Sites/Demo/About",
    type: "percPage",
    accessLevel: "WRITE",
  },
  {
    id: FOLDER_ID,
    name: "Subfolders",
    path: "/Sites/Demo/Subfolders",
    type: "Folder",
    category: "folder",
    accessLevel: "WRITE",
  },
  {
    name: "No identifier row",
    path: "/Sites/Demo/Orphan",
    type: "percPage",
    accessLevel: "WRITE",
  },
  {
    id: SECRET_ID,
    name: "Secret",
    path: "/Sites/Demo/Secret",
    type: "percPage",
    // Wire token outside the typed union; canRead rejects it (#9834).
    accessLevel: "NONE" as PSPathItem["accessLevel"],
  },
];

function stubRows() {
  mockFetch(async () =>
    new Response(
      JSON.stringify({
        PagedItemList: {
          childrenInPage: CHILDREN,
          childrenCount: CHILDREN.length,
          startIndex: 0,
        },
      }),
      { status: 200, headers: { "Content-Type": "application/json" } },
    ),
  );
}

async function renderList(
  props: Partial<Parameters<typeof DetailList>[0]> = {},
) {
  stubRows();
  const onSelectItem = vi.fn();
  const onActivateItem = vi.fn();
  const onToggleRowBookmark = vi.fn();
  const result = render(
    <DetailList
      folderPath="/Sites/Demo"
      selectedItemId={null}
      onSelectItem={onSelectItem}
      onActivateItem={onActivateItem}
      isRowBookmarked={(item) => item.id === PAGE_ID}
      isRowBookmarkPending={() => false}
      onToggleRowBookmark={onToggleRowBookmark}
      {...props}
    />,
  );
  await waitFor(
    () => expect(screen.getByTestId(`detail-row-${PAGE_ID}`)).toBeInTheDocument(),
    { timeout: ROUND_TRIP_TIMEOUT },
  );
  return { ...result, onSelectItem, onActivateItem, onToggleRowBookmark };
}

describe("DetailList favorites star column (#9824)", () => {
  it("renders a star only for bookmarkable rows and reflects membership", { timeout: TEST_TIMEOUT }, async () => {
    const { container } = await renderList();
    const star = screen.getByTestId(`detail-favorite-${PAGE_ID}`);
    expect(star).toHaveAttribute("aria-pressed", "true");
    expect(star).toHaveAttribute("data-bookmarked", "true");
    expect(star).toHaveAttribute(
      "aria-label",
      "Remove from Favorites: Home",
    );

    const other = screen.getByTestId(`detail-favorite-${OTHER_ID}`);
    expect(other).toHaveAttribute("aria-pressed", "false");
    expect(other).toHaveAttribute("data-bookmarked", "false");
    expect(other).toHaveAttribute("aria-label", "Add to Favorites: About");

    // Folder and id-less rows show no star affordance.
    expect(screen.queryByTestId(`detail-favorite-${FOLDER_ID}`)).toBeNull();
    expect(
      screen.queryByTestId("detail-favorite-/Sites/Demo/Orphan"),
    ).toBeNull();
    expect(screen.getByTestId("detail-row-/Sites/Demo/Orphan")).toBeInTheDocument();
    expect(screen.getByTestId("detail-col-header-favorite")).toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("toggles membership without selecting or activating the row", { timeout: TEST_TIMEOUT }, async () => {
    const { onSelectItem, onActivateItem, onToggleRowBookmark } =
      await renderList();
    const star = screen.getByTestId(`detail-favorite-${OTHER_ID}`);
    fireEvent.click(star);
    expect(onToggleRowBookmark).toHaveBeenCalledTimes(1);
    expect(onToggleRowBookmark.mock.calls[0][0]).toMatchObject({
      id: OTHER_ID,
      name: "About",
    });
    // Row click handlers do not fire from the star (stopPropagation).
    expect(onSelectItem).not.toHaveBeenCalled();
    expect(onActivateItem).not.toHaveBeenCalled();
  });

  it("keeps Enter/Space on the star from activating the row", { timeout: TEST_TIMEOUT }, async () => {
    const { onActivateItem } = await renderList();
    const star = screen.getByTestId(`detail-favorite-${PAGE_ID}`);
    fireEvent.keyDown(star, { key: "Enter" });
    fireEvent.keyDown(star, { key: " " });
    expect(onActivateItem).not.toHaveBeenCalled();
  });

  it("disables the star and marks it busy while a toggle is pending", { timeout: TEST_TIMEOUT }, async () => {
    await renderList({ isRowBookmarkPending: (item) => item.id === PAGE_ID });
    const star = screen.getByTestId(`detail-favorite-${PAGE_ID}`);
    expect(star).toBeDisabled();
    expect(star).toHaveAttribute("data-bookmark-pending", "true");
    expect(star).toHaveAttribute("aria-busy", "true");
  });

  it("shows no star on an unreadable row and never invokes the toggle (#9834)", { timeout: TEST_TIMEOUT }, async () => {
    const { onToggleRowBookmark } = await renderList();
    const row = screen.getByTestId(`detail-row-${SECRET_ID}`);
    expect(row).toHaveAttribute("aria-disabled", "true");
    expect(screen.queryByTestId(`detail-favorite-${SECRET_ID}`)).toBeNull();
    // Even a synthetic click on the row cell cannot star the secret row:
    // no star button exists to receive it, and the row stays unselectable.
    fireEvent.click(row);
    expect(onToggleRowBookmark).not.toHaveBeenCalled();
  });

  it("omits the star column entirely when the host passes no toggle", { timeout: TEST_TIMEOUT }, async () => {
    await renderList({ onToggleRowBookmark: undefined });
    expect(screen.queryByTestId("detail-col-header-favorite")).toBeNull();
    expect(screen.queryByTestId(`detail-favorite-${PAGE_ID}`)).toBeNull();
    // Row roving tabindex still works unchanged.
    const row = screen.getByTestId(`detail-row-${PAGE_ID}`);
    expect(row).toHaveAttribute("tabindex", "0");
  });
});
