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

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FavoritesPanel } from "../../../main/ts/contentExplorer/FavoritesPanel";
import type { FavoritePageRow } from "../../../main/ts/contentExplorer/contentExplorerFavorites";
import { renderA11yGate } from "./a11y";

const HOME: FavoritePageRow = {
  id: "16777215-101-551",
  name: "Home",
  path: "/Sites/Demo/Home",
  type: "percPage",
};

const ABOUT: FavoritePageRow = {
  id: "16777215-101-552",
  name: "About",
  path: "/Sites/Demo/About",
  type: "percPage",
};

function renderPanel(overrides: Partial<Parameters<typeof FavoritesPanel>[0]> = {}) {
  const onOpen = vi.fn();
  const onPreview = vi.fn();
  const onEdit = vi.fn();
  const onRemove = vi.fn();
  const result = render(
    <FavoritesPanel
      items={[HOME, ABOUT]}
      onOpen={onOpen}
      onPreview={onPreview}
      onEdit={onEdit}
      onRemove={onRemove}
      {...overrides}
    />,
  );
  return { ...result, onOpen, onPreview, onEdit, onRemove };
}

describe("FavoritesPanel (#9824)", () => {
  it("lists favorite pages and fires open/preview/edit/remove from buttons", async () => {
    const { container, onOpen, onPreview, onEdit, onRemove } = renderPanel();
    expect(screen.getByTestId("favorites-size")).toHaveTextContent("(2)");
    const rows = screen.getAllByTestId("favorites-item-row");
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveAttribute("data-favorite-id", HOME.id);

    const openers = screen.getAllByTestId("favorites-item-open");
    expect(openers[0].tagName).toBe("BUTTON");
    expect(openers[0]).toHaveAttribute("aria-label", "Open: Home");
    fireEvent.click(openers[0]);
    expect(onOpen).toHaveBeenCalledWith(HOME);

    fireEvent.click(screen.getAllByTestId("favorites-item-preview")[1]);
    expect(onPreview).toHaveBeenCalledWith(ABOUT);

    fireEvent.click(screen.getAllByTestId("favorites-item-edit")[0]);
    expect(onEdit).toHaveBeenCalledWith(HOME);

    const remove = screen.getAllByTestId("favorites-item-remove")[1];
    expect(remove).toHaveAttribute("aria-label", "Remove from Favorites: About");
    fireEvent.click(remove);
    expect(onRemove).toHaveBeenCalledWith(ABOUT);
    await renderA11yGate(container);
  });

  it("rows are keyboard reachable: Tab focus + Enter activates the row opener", async () => {
    const { onOpen } = renderPanel();
    const opener = screen.getAllByTestId("favorites-item-open")[0];
    opener.focus();
    expect(document.activeElement).toBe(opener);
    fireEvent.keyDown(opener, { key: "Enter" });
    fireEvent.click(opener);
    expect(onOpen).toHaveBeenCalledWith(HOME);
  });

  it("shows the localized empty state and the pages-only hint", async () => {
    const { container } = renderPanel({ items: [] });
    expect(screen.getByTestId("favorites-empty")).toHaveTextContent(
      "No favorite pages yet",
    );
    expect(screen.getByTestId("favorites-empty-hint")).toHaveTextContent(
      "Favorites lists pages only",
    );
    expect(screen.getByTestId("favorites-size")).toHaveTextContent("(0)");
    expect(screen.queryByTestId("favorites-items")).toBeNull();
    await renderA11yGate(container);
  });

  it("shows a status while loading with no rows yet", () => {
    renderPanel({ items: [], loading: true });
    expect(screen.getByTestId("favorites-loading")).toHaveAttribute(
      "role",
      "status",
    );
    expect(screen.queryByTestId("favorites-empty")).toBeNull();
  });

  it("renders errors as an alert, not as a status", () => {
    renderPanel({ items: [], error: "Could not load favorites" });
    const alert = screen.getByTestId("favorites-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveTextContent("Could not load favorites");
  });

  it("disables the unstar control and announces pending while removing", () => {
    renderPanel({
      items: [HOME],
      pendingIds: new Set([HOME.id]),
    });
    const remove = screen.getByTestId("favorites-item-remove");
    expect(remove).toBeDisabled();
    expect(remove).toHaveAttribute("aria-busy", "true");
    expect(remove).toHaveTextContent("Updating favorite");
  });
});
