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

import { describe, expect, it, vi } from "vitest";
import {
  acceptExplorerTreeDragOver,
  applyExplorerTreeLoadError,
  collectExpandAllPendingLoads,
  explorerTreeNodeRowStyle,
  fireExplorerTreeDrop,
  handleExplorerTreeNodeKeyDown,
  handleExplorerTreeRowKeyDown,
  isExplorerTreeNodeSelected,
  openExplorerTreeKeyboardContextMenu,
  openExplorerTreeRowContextMenu,
  readExplorerTreeDragTypes,
  readExplorerTreeDropFiles,
  resolveExplorerTreeError,
  resolveExplorerTreeRoot,
  selectExplorerTreeNodeRow,
  toggleExplorerTreeNodeRow,
} from "../../../main/ts/contentExplorer/ExplorerTree";
import {
  EXPLORER_DROP_HIGHLIGHT_OUTLINE,
  EXPLORER_ITEMS_DRAG_MIME,
  serializeExplorerItemDrag,
} from "../../../main/ts/contentExplorer/explorerDragDrop";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";

function folder(path: string, folderPath?: string): PSPathItem {
  return {
    id: path,
    path,
    name: path.split("/").pop() ?? path,
    type: "folder",
    hasFolderChildren: true,
    ...(folderPath ? { folderPath } : {}),
  };
}

describe("ExplorerTree complexity-extraction helpers (#5793)", () => {
  it("applies a root load error in place", () => {
    const next = applyExplorerTreeLoadError({}, "/Sites", "/", "boom", {
      isRoot: true,
    });
    expect(next["/Sites"]?.error).toBe("boom");
    expect(next["/Sites"]?.loaded).toBe(true);
  });

  it("drops a stale non-root node on forced reload failure", () => {
    const prev = {
      "/": { loaded: true, loading: false, error: null, children: [] },
      "/Sites/Foo": {
        loaded: true,
        loading: false,
        error: null,
        children: [],
      },
    };
    const next = applyExplorerTreeLoadError(prev, "/Sites/Foo", "/", "boom", {
      isRoot: false,
      force: true,
    });
    expect(next["/Sites/Foo"]).toBeUndefined();
    expect(next["/"]).toBeDefined();
  });

  it("resolves root state and prefers the root error", () => {
    const nodes = {
      "/": { loaded: true, loading: false, error: "root-boom", children: [] },
      "/Sites": {
        loaded: true,
        loading: false,
        error: "child-boom",
        children: [],
      },
    };
    const { rootKey, rootState } = resolveExplorerTreeRoot(nodes, "/");
    expect(rootKey).toBe("/");
    expect(rootState.error).toBe("root-boom");
    expect(resolveExplorerTreeError(nodes, rootState.error)).toBe("root-boom");
  });

  it("falls back to the first node error", () => {
    const nodes = {
      "/": { loaded: true, loading: false, error: null, children: [] },
      "/Sites": {
        loaded: true,
        loading: false,
        error: "child-boom",
        children: [],
      },
    };
    expect(resolveExplorerTreeError(nodes, null)).toBe("child-boom");
    expect(
      resolveExplorerTreeError(
        { "/": { loaded: true, loading: false, error: null, children: [] } },
        null,
      ),
    ).toBeNull();
  });

  it("matches selection by finder path or folderPath list path", () => {
    const item = folder("/Assets", "//Folders/$System$/Assets");
    expect(isExplorerTreeNodeSelected(item, "/Assets", "/Assets")).toBe(true);
    expect(
      isExplorerTreeNodeSelected(item, "/Assets", "//Folders/$System$/Assets"),
    ).toBe(true);
    expect(isExplorerTreeNodeSelected(item, "/Assets", "/Sites")).toBe(false);
  });

  it("collects expand-all pending loads without duplicating known nodes", () => {
    const snapshot = {
      "/": {
        loaded: true,
        loading: false,
        error: null,
        children: [folder("/Sites")],
        listPath: "/",
      },
      "/Stale": {
        loaded: false,
        loading: false,
        error: null,
        children: [],
      },
    };
    const pending = collectExpandAllPendingLoads(snapshot);
    const keys = pending.map((p) => p.key).sort();
    expect(keys).toEqual(["/Sites", "/Stale"].sort());
  });

  it("routes Enter/Space/arrows through the row-key handler", () => {
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    const onExpand = vi.fn();
    const ctx = {
      folderish: true,
      isOpen: false,
      isSiteRoot: false,
      onSelect,
      onToggle,
      onExpandIfCollapsed: onExpand,
    };
    handleExplorerTreeRowKeyDown(
      { key: "Enter", preventDefault: vi.fn() } as unknown as React.KeyboardEvent,
      ctx,
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onToggle).toHaveBeenCalledTimes(1);

    onToggle.mockClear();
    handleExplorerTreeRowKeyDown(
      { key: "ArrowLeft", preventDefault: vi.fn() } as unknown as React.KeyboardEvent,
      { ...ctx, isOpen: true },
    );
    expect(onToggle).toHaveBeenCalledTimes(1);

    const noopToggle = vi.fn();
    handleExplorerTreeRowKeyDown(
      { key: "ArrowDown", preventDefault: vi.fn() } as unknown as React.KeyboardEvent,
      { ...ctx, onToggle: noopToggle },
    );
    expect(noopToggle).not.toHaveBeenCalled();
  });
});

describe("ExplorerTreeNodeView drop/keyboard extraction (#8132)", () => {
  function dragEvent(
    overrides: Record<string, unknown> = {},
  ): React.DragEvent {
    return {
      preventDefault: vi.fn(),
      stopPropagation: vi.fn(),
      ctrlKey: false,
      metaKey: false,
      shiftKey: false,
      dataTransfer: { types: [], files: [], getData: () => "" },
      ...overrides,
    } as unknown as React.DragEvent;
  }

  it("declines dragover when disabled or when types mismatch", () => {
    const disabled = dragEvent();
    expect(acceptExplorerTreeDragOver(disabled, false)).toBe(false);
    expect(disabled.preventDefault).not.toHaveBeenCalled();

    const mismatch = dragEvent({
      dataTransfer: { types: ["text/html"], files: [] },
    });
    expect(acceptExplorerTreeDragOver(mismatch, true)).toBe(false);
    expect(mismatch.preventDefault).not.toHaveBeenCalled();
  });

  it("accepts a Files dragover and marks the move effect", () => {
    const e = dragEvent({
      dataTransfer: { types: ["Files"], files: [] },
    });
    expect(acceptExplorerTreeDragOver(e, true)).toBe(true);
    expect(e.preventDefault).toHaveBeenCalled();
    expect(
      (e.dataTransfer as unknown as { dropEffect?: string }).dropEffect,
    ).toBe("move");
  });

  it("reads drag types and drop files defensively", () => {
    expect(readExplorerTreeDragTypes(null)).toEqual([]);
    expect(readExplorerTreeDropFiles(null)).toEqual([]);
    expect(
      readExplorerTreeDragTypes({
        types: ["Files"],
      } as unknown as DataTransfer),
    ).toEqual(["Files"]);
  });

  it("routes file drops to onDropFiles before item drops", () => {
    const file = new File(["x"], "a.png", { type: "image/png" });
    const onDropFiles = vi.fn();
    const onDropItems = vi.fn();
    fireExplorerTreeDrop(
      dragEvent({ dataTransfer: { types: ["Files"], files: [file] } }),
      { path: "/Sites", accessLevel: "r", onDropFiles, onDropItems },
    );
    expect(onDropFiles).toHaveBeenCalledWith([file], "/Sites", "r");
    expect(onDropItems).not.toHaveBeenCalled();
  });

  it("routes item drops to onDropItems with the copy flag", () => {
    const payload = serializeExplorerItemDrag([
      { path: "/Sites/a", name: "a" },
    ]);
    const dataTransfer = {
      types: [EXPLORER_ITEMS_DRAG_MIME],
      files: [],
      getData: (t: string) => (t === EXPLORER_ITEMS_DRAG_MIME ? payload : ""),
    };
    const onDropItems = vi.fn();
    fireExplorerTreeDrop(dragEvent({ dataTransfer, ctrlKey: true }), {
      path: "/Sites",
      onDropItems,
    });
    expect(onDropItems).toHaveBeenCalledTimes(1);
    expect(onDropItems.mock.calls[0][1]).toBe("/Sites");
    expect(onDropItems.mock.calls[0][2]).toBe(true);
  });

  it("ignores drops with neither files nor items", () => {
    const onDropItems = vi.fn();
    fireExplorerTreeDrop(dragEvent(), { path: "/Sites", onDropItems });
    expect(onDropItems).not.toHaveBeenCalled();
  });

  it("surfaces unparseable item drags as an invalid drop (#8135)", () => {
    const onDropItems = vi.fn();
    const dataTransfer = {
      types: ["text/plain"],
      files: [],
      getData: () => "",
    };
    fireExplorerTreeDrop(dragEvent({ dataTransfer }), {
      path: "/Sites",
      accessLevel: "r",
      onDropItems,
    });
    expect(onDropItems).toHaveBeenCalledTimes(1);
    expect(onDropItems).toHaveBeenCalledWith([], "/Sites", false, "r");
  });

  it("anchors the keyboard context menu below the row", () => {
    const onSelect = vi.fn();
    const onMenu = vi.fn();
    const row = {
      getBoundingClientRect: () => ({ left: 10, bottom: 20 }),
    } as unknown as HTMLElement;
    const target = folder("/Sites");
    openExplorerTreeKeyboardContextMenu(row, onSelect, target, onMenu);
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onMenu).toHaveBeenCalledWith(target, 34, 24);
  });

  it("treats a keyboard menu without a host handler as selection", () => {
    const onSelect = vi.fn();
    openExplorerTreeKeyboardContextMenu(
      {
        getBoundingClientRect: () => ({ left: 0, bottom: 0 }),
      } as unknown as HTMLElement,
      onSelect,
      folder("/Sites"),
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
  });

  it("selects the row and opens the folder menu on right-click", () => {
    const e = {
      preventDefault: vi.fn(),
      clientX: 5,
      clientY: 6,
    } as unknown as React.MouseEvent;
    const onSelectFolder = vi.fn();
    const onMenu = vi.fn();
    const target = folder("/Sites");
    openExplorerTreeRowContextMenu(
      e,
      "/Sites",
      target,
      onSelectFolder,
      onMenu,
    );
    expect(onSelectFolder).toHaveBeenCalledWith("/Sites", target);
    expect(onMenu).toHaveBeenCalledWith(target, 5, 6);
  });

  it("selects every row and expands only collapsed site roots", () => {
    const onSelectFolder = vi.fn();
    const onExpandIfCollapsed = vi.fn();
    const target = folder("/Sites");
    selectExplorerTreeNodeRow("/Sites", target, {
      siteRoot: true,
      isOpen: false,
      onSelectFolder,
      onExpandIfCollapsed,
    });
    expect(onSelectFolder).toHaveBeenCalledWith("/Sites", target);
    expect(onExpandIfCollapsed).toHaveBeenCalledWith("/Sites", target);

    onSelectFolder.mockClear();
    onExpandIfCollapsed.mockClear();
    selectExplorerTreeNodeRow("/Sites", target, {
      siteRoot: false,
      isOpen: false,
      onSelectFolder,
      onExpandIfCollapsed,
    });
    expect(onSelectFolder).toHaveBeenCalledTimes(1);
    expect(onExpandIfCollapsed).not.toHaveBeenCalled();
  });

  it("toggles only folderish rows without selecting them", () => {
    const e = { stopPropagation: vi.fn() } as unknown as React.MouseEvent;
    const onToggle = vi.fn();
    const target = folder("/Sites");
    toggleExplorerTreeNodeRow(e, true, "/Sites", target, onToggle);
    expect(onToggle).toHaveBeenCalledWith("/Sites", target);

    onToggle.mockClear();
    toggleExplorerTreeNodeRow(e, false, "/Sites/leaf", target, onToggle);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("consumes the context-menu key through the keyboard menu", () => {
    const onSelect = vi.fn();
    const onToggle = vi.fn();
    const onExpand = vi.fn();
    const onMenu = vi.fn();
    const row = {
      getBoundingClientRect: () => ({ left: 0, bottom: 0 }),
    } as unknown as HTMLElement;
    handleExplorerTreeNodeKeyDown(
      {
        key: "ContextMenu",
        preventDefault: vi.fn(),
        stopPropagation: vi.fn(),
        currentTarget: row,
      } as unknown as React.KeyboardEvent,
      {
        folderish: true,
        isOpen: false,
        isSiteRoot: false,
        onSelect,
        onToggle,
        onExpandIfCollapsed: onExpand,
        folder: folder("/Sites"),
        onFolderContextMenu: onMenu,
      },
    );
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onMenu).toHaveBeenCalledTimes(1);
    expect(onToggle).not.toHaveBeenCalled();
  });

  it("keeps the base row style unless a folderish row is drop-hot", () => {
    const base = explorerTreeNodeRowStyle(false, 1, false, true);
    expect(base.outline).toBeUndefined();
    const hot = explorerTreeNodeRowStyle(false, 1, true, true);
    expect(hot.outline).toBe(EXPLORER_DROP_HIGHLIGHT_OUTLINE);
    expect(hot.paddingLeft).toBe(base.paddingLeft);
    expect(explorerTreeNodeRowStyle(false, 1, true, false)).toEqual(base);
  });
});
