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

import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { MenuAction } from "../../../main/ts/api/contentExplorer/types";
import { ActionToolbar } from "../../../main/ts/contentExplorer/ActionToolbar";
import { EXPLORER_TREE_TYPE_AHEAD_TIMEOUT_MS } from "../../../main/ts/contentExplorer/ExplorerTree";

/**
 * One dropdown whose enabled labels share prefixes and include a slot-only
 * child that renders aria-disabled without a slot (#6915). "Add to slot"
 * sorts after "Archive" but starts with A too, so the skip assertion proves
 * disabled children never receive type-ahead focus.
 */
const MENU: MenuAction[] = [
  {
    name: "create",
    label: "Create",
    sortRank: 0,
    menuType: "MENU",
    children: [
      { name: "new-folder", label: "Folder", sortRank: 0, menuType: "MENUITEM" },
      { name: "slot_add", label: "Add to slot", sortRank: 1, menuType: "MENUITEM" },
      { name: "new-archive", label: "Archive", sortRank: 2, menuType: "MENUITEM" },
      { name: "new-page", label: "Page", sortRank: 3, menuType: "MENUITEM" },
      { name: "new-project", label: "Project", sortRank: 4, menuType: "MENUITEM" },
    ],
  },
];

function item(name: string): HTMLElement {
  return screen.getByTestId(`action-toolbar-item-${name}`) as HTMLElement;
}

function openMenu(): void {
  fireEvent.click(item("create"));
  expect(screen.getByTestId("action-toolbar-menu-create")).toBeTruthy();
  expect(document.activeElement).toBe(item("new-folder"));
}

describe("ActionToolbar dropdown character type-ahead (#9714)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("moves focus to the next enabled item matching a typed prefix", () => {
    render(<ActionToolbar actions={MENU} />);
    openMenu();

    // "p" from Folder lands on Page (first enabled label starting with p).
    fireEvent.keyDown(item("new-folder"), { key: "p" });
    expect(document.activeElement).toBe(item("new-page"));
    expect(item("new-page").getAttribute("tabindex")).toBe("0");
    expect(item("new-folder").getAttribute("tabindex")).toBe("-1");

    // Rapid "r" extends the buffer to "pr" -> Project.
    fireEvent.keyDown(item("new-page"), { key: "r" });
    expect(document.activeElement).toBe(item("new-project"));
  });

  it("skips aria-disabled slot-less children and wraps around the end", () => {
    vi.useFakeTimers();
    render(<ActionToolbar actions={MENU} slot={null} />);
    openMenu();

    expect(item("slot_add").getAttribute("aria-disabled")).toBe("true");

    // "a" skips disabled "Add to slot" and lands on Archive.
    fireEvent.keyDown(item("new-folder"), { key: "a" });
    expect(document.activeElement).toBe(item("new-archive"));

    // After the buffer window resets, "f" from the last item wraps to Folder.
    act(() => {
      vi.advanceTimersByTime(EXPLORER_TREE_TYPE_AHEAD_TIMEOUT_MS + 10);
    });
    fireEvent.keyDown(item("new-archive"), { key: "f" });
    expect(document.activeElement).toBe(item("new-folder"));
  });

  it("resets the buffer after a pause so a stale prefix never matches", () => {
    vi.useFakeTimers();
    render(<ActionToolbar actions={MENU} />);
    openMenu();

    fireEvent.keyDown(item("new-folder"), { key: "p" });
    expect(document.activeElement).toBe(item("new-page"));

    // With the buffer still holding "p", typing "f" would search "pf" and
    // match nothing. The pause resets it, so "f" moves to Folder.
    act(() => {
      vi.advanceTimersByTime(EXPLORER_TREE_TYPE_AHEAD_TIMEOUT_MS + 10);
    });
    fireEvent.keyDown(item("new-page"), { key: "f" });
    expect(document.activeElement).toBe(item("new-folder"));
  });

  it("ignores modified keys and keeps the current item", () => {
    render(<ActionToolbar actions={MENU} />);
    openMenu();

    fireEvent.keyDown(item("new-folder"), { key: "p", ctrlKey: true });
    expect(document.activeElement).toBe(item("new-folder"));
    fireEvent.keyDown(item("new-folder"), { key: "p", metaKey: true });
    expect(document.activeElement).toBe(item("new-folder"));
    fireEvent.keyDown(item("new-folder"), { key: "p", altKey: true });
    expect(document.activeElement).toBe(item("new-folder"));
  });

  it("keeps the current item when the prefix matches nothing", () => {
    render(<ActionToolbar actions={MENU} />);
    openMenu();

    fireEvent.keyDown(item("new-folder"), { key: "z" });
    expect(document.activeElement).toBe(item("new-folder"));
    // A second "z" extends to "zz" and still matches nothing.
    fireEvent.keyDown(item("new-folder"), { key: "z" });
    expect(document.activeElement).toBe(item("new-folder"));
  });

  it("resets the buffer when another menu opens", () => {
    const twoMenus: MenuAction[] = [
      MENU[0],
      {
        name: "edit",
        label: "Edit",
        sortRank: 1,
        menuType: "MENU",
        children: [
          { name: "edit-copy", label: "Copy", sortRank: 0, menuType: "MENUITEM" },
          { name: "edit-paste", label: "Paste", sortRank: 1, menuType: "MENUITEM" },
        ],
      },
    ];
    render(<ActionToolbar actions={twoMenus} />);
    fireEvent.click(item("create"));
    fireEvent.keyDown(item("new-folder"), { key: "p" });
    expect(document.activeElement).toBe(item("new-page"));

    // Escape closes Create; opening Edit starts from a clean buffer. Focus
    // Paste, then type "c": a clean buffer wraps to Copy, whereas a stale
    // "p" buffer ("pc") would match nothing and stay on Paste.
    fireEvent.keyDown(document, { key: "Escape" });
    fireEvent.click(item("edit"));
    fireEvent.keyDown(item("edit-copy"), { key: "ArrowDown" });
    expect(document.activeElement).toBe(item("edit-paste"));
    fireEvent.keyDown(item("edit-paste"), { key: "c" });
    expect(document.activeElement).toBe(item("edit-copy"));
  });
});
