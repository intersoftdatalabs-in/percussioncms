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
import {
  EXPLORER_ITEMS_DRAG_MIME,
  serializeExplorerItemDrag,
} from "../../../main/ts/contentExplorer/explorerDragDrop";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

const DRAG_DROP_ROUND_TRIP_TIMEOUT = 15_000;
const DRAG_DROP_TEST_TIMEOUT = 30_000;

const adminBootstrap: SpaBootstrap = {
  userName: "Admin",
  locale: "en-us",
  entry: "explorer",
  isAdmin: true,
  isDesigner: false,
  isWidgetBuilderActive: false,
  allowExternalAvatarFetch: true,
};

function renderShell(ui: ReactElement) {
  return render(
    <BootstrapProvider value={adminBootstrap}>{ui}</BootstrapProvider>,
  );
}

const FILE_ITEM = {
  id: "dd-file-1",
  path: "/Assets/drag_src/item1",
  name: "item1",
  type: "percFileAsset",
  category: "asset",
  accessLevel: "WRITE" as const,
  folderPath: "//Folders/$System$/Assets/drag_src/item1",
  leaf: true,
};

const FILE_ITEM2 = {
  id: "dd-file-2",
  path: "/Assets/drag_src/item2",
  name: "item2",
  type: "percFileAsset",
  category: "asset",
  accessLevel: "WRITE" as const,
  folderPath: "//Folders/$System$/Assets/drag_src/item2",
  leaf: true,
};

const DST_FOLDER = {
  id: "dd-dst",
  path: "/Assets/drag_src/dst",
  name: "dst",
  type: "folder",
  category: "folder",
  accessLevel: "WRITE" as const,
  folderPath: "//Folders/$System$/Assets/drag_src/dst",
};

function mockExplorerBackend(calls: {
  move: string[];
  copy: string[];
  upload: string[];
  uploadAssetTypes: string[];
}) {
  return mockFetch(async (input, init) => {
    const url = typeof input === "string" ? input : (input as Request).url;
    if (url.includes("/rest/folders/move/")) {
      calls.move.push(url);
      return new Response(JSON.stringify({ message: "Moved OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("/rest/folders/copy/")) {
      calls.copy.push(url);
      return new Response(JSON.stringify({ message: "Copied OK" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    if (url.includes("uploadAssetFile")) {
      calls.upload.push(url);
      const body = (init as { body?: unknown } | undefined)?.body;
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        calls.uploadAssetTypes.push(String(body.get("assetType") ?? ""));
      }
      return new Response(JSON.stringify({ result: "dropped.png" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }
    const kids = [FILE_ITEM, FILE_ITEM2, DST_FOLDER];
    if (url.includes("paginatedFolder") || url.includes("/folder/")) {
      return new Response(
        JSON.stringify({
          PagedItemList: {
            childrenInPage: kids,
            childrenCount: kids.length,
            startIndex: 0,
          },
          PathItem: kids,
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

function renderDragShell() {
  return renderShell(
    <ContentExplorerShell
      initialPath="/Assets/drag_src"
      loadDisplayFormats={async () => []}
      loadMenuActions={async () => []}
      loadWorkflowMenuActions={async () => null}
      listViews={async () => []}
      actionHandlers={{}}
    />,
  );
}

function itemDropTransfer(path: string, name = "item1") {
  const payload = serializeExplorerItemDrag([
    {
      id: "dd-file-1",
      name,
      path,
      type: "percFileAsset",
      category: "asset",
    },
  ]);
  return {
    types: [EXPLORER_ITEMS_DRAG_MIME],
    getData: (format: string) =>
      format === EXPLORER_ITEMS_DRAG_MIME ? payload : "",
    files: [] as File[],
  };
}

describe("ContentExplorerShell drag-and-drop (#8110)", () => {
  it("moves a list item onto a tree folder and refreshes", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    await screen.findByTestId("detail-row-dd-file-1", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    const treeRow = await screen.findByTestId(
      "tree-node-/Assets/drag_src/dst",
      undefined,
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const dropTarget = treeRow.querySelector('[role="treeitem"]') ?? treeRow;
    fireEvent.drop(dropTarget, {
      dataTransfer: itemDropTransfer("/Assets/drag_src/item1"),
    });

    await waitFor(
      () => {
        expect(
          calls.move.some((u) => u.includes("/rest/folders/move/item")),
        ).toBe(true);
      },
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "success");
    expect(banner).toHaveTextContent(/Moved 1 item\(s\) to \/Assets\/drag_src\/dst/);
    await renderA11yGate(container);
  });

  it("copies onto a tree folder when Ctrl is held", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    await screen.findByTestId("detail-row-dd-file-1", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    const treeRow = await screen.findByTestId(
      "tree-node-/Assets/drag_src/dst",
      undefined,
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const dropTarget = treeRow.querySelector('[role="treeitem"]') ?? treeRow;
    // jsdom has no DragEvent constructor and testing-library only
    // special-cases dataTransfer: a ctrlKey passed through fireEvent init
    // is silently dropped, so define it on the event (browsers deliver
    // the real modifier on the native event).
    const copyEvent = new Event("drop", {
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(copyEvent, "ctrlKey", { value: true });
    Object.defineProperty(copyEvent, "dataTransfer", {
      value: itemDropTransfer("/Assets/drag_src/item1"),
    });
    fireEvent(dropTarget, copyEvent);

    await waitFor(
      () => {
        expect(
          calls.copy.some((u) => u.includes("/rest/folders/copy/item")),
        ).toBe(true);
      },
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    expect(calls.move).toEqual([]);
    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "success");
    await renderA11yGate(container);
  });

  it("rejects a drop onto the item's own folder with no POST", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    await screen.findByTestId("detail-row-dd-file-1", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    const list = await screen.findByTestId("detail-list", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.drop(list, {
      dataTransfer: itemDropTransfer("/Assets/drag_src/item1"),
    });

    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "none");
    expect(banner).toHaveTextContent(/already in this folder/);
    expect(calls.move).toEqual([]);
    expect(calls.copy).toEqual([]);
    await renderA11yGate(container);
  });

  it("uploads an OS file dropped onto a tree folder", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    const treeRow = await screen.findByTestId(
      "tree-node-/Assets/drag_src/dst",
      undefined,
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const dropTarget = treeRow.querySelector('[role="treeitem"]') ?? treeRow;
    const file = new File(["hello"], "dropped.png", { type: "image/png" });
    fireEvent.drop(dropTarget, {
      dataTransfer: {
        types: ["Files"],
        getData: () => "",
        files: [file],
      },
    });

    await waitFor(
      () => {
        expect(calls.upload).toHaveLength(1);
      },
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "success");
    expect(banner).toHaveTextContent(/Uploaded 1 file\(s\) to \/Assets\/drag_src\/dst/);
    // PNG files upload as image assets, not generic file assets.
    expect(calls.uploadAssetTypes).toEqual(["image"]);
    await renderA11yGate(container);
  });

  it("drags the whole checked set when the dragged row is checked", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    renderDragShell();

    await screen.findByTestId("detail-row-dd-file-1", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    // Check both file rows: the drag payload must carry the set, not
    // just the dragged row.
    fireEvent.click(screen.getByTestId("detail-select-dd-file-1"));
    fireEvent.click(screen.getByTestId("detail-select-dd-file-2"));

    const setData = vi.fn();
    fireEvent.dragStart(screen.getByTestId("detail-row-dd-file-1"), {
      dataTransfer: { setData, getData: () => "", types: [], files: [] },
    });
    const explorerCall = setData.mock.calls.find(
      (call) => call[0] === EXPLORER_ITEMS_DRAG_MIME,
    );
    expect(explorerCall, "dragstart must write the Explorer MIME").toBeDefined();
    const payload = JSON.parse(String(explorerCall![1])) as Array<{
      path: string;
    }>;
    expect(payload.map((entry) => entry.path).sort()).toEqual([
      "/Assets/drag_src/item1",
      "/Assets/drag_src/item2",
    ]);
    // An unchecked drag carries just that row.
    fireEvent.click(screen.getByTestId("detail-select-dd-file-2"));
    fireEvent.click(screen.getByTestId("detail-select-dd-file-1"));
    const singleSetData = vi.fn();
    fireEvent.dragStart(screen.getByTestId("detail-row-dd-file-2"), {
      dataTransfer: { setData: singleSetData, getData: () => "", types: [], files: [] },
    });
    const singleCall = singleSetData.mock.calls.find(
      (call) => call[0] === EXPLORER_ITEMS_DRAG_MIME,
    );
    const singlePayload = JSON.parse(String(singleCall![1])) as Array<{
      path: string;
    }>;
    expect(singlePayload.map((entry) => entry.path)).toEqual([
      "/Assets/drag_src/item2",
    ]);
  });

  it("surfaces invalid status for an unparseable text drag with no POST", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    const treeRow = await screen.findByTestId(
      "tree-node-/Assets/drag_src/dst",
      undefined,
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const dropTarget = treeRow.querySelector('[role="treeitem"]') ?? treeRow;
    // Dragover accepts bare text/plain for compat (it cannot inspect the
    // payload there), so an unparseable drop must report invalid status
    // on drop instead of silently no-opping (#8135).
    fireEvent.drop(dropTarget, {
      dataTransfer: {
        types: ["text/plain"],
        getData: () => "hello, definitely not json {{{",
        files: [] as File[],
      },
    });

    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "none");
    expect(banner).toHaveTextContent(/Nothing to drop/);
    expect(calls.move).toEqual([]);
    expect(calls.copy).toEqual([]);
    expect(calls.upload).toEqual([]);
    await renderA11yGate(container);
  });

  it("moves a list row dropped onto a subfolder row", { timeout: DRAG_DROP_TEST_TIMEOUT }, async () => {
    const calls = { move: [] as string[], copy: [] as string[], upload: [] as string[], uploadAssetTypes: [] as string[] };
    mockExplorerBackend(calls);
    const { container } = renderDragShell();

    await screen.findByTestId("detail-row-dd-file-1", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    const subfolderRow = await screen.findByTestId("detail-row-dd-dst", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    fireEvent.drop(subfolderRow, {
      dataTransfer: itemDropTransfer("/Assets/drag_src/item1"),
    });

    await waitFor(
      () => {
        expect(
          calls.move.some((u) => u.includes("/rest/folders/move/item")),
        ).toBe(true);
      },
      { timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT },
    );
    const banner = await screen.findByTestId("explorer-drop-result", undefined, {
      timeout: DRAG_DROP_ROUND_TRIP_TIMEOUT,
    });
    expect(banner).toHaveAttribute("data-outcome", "success");
    expect(banner).toHaveTextContent(/Moved 1 item\(s\) to \/Assets\/drag_src\/dst/);
    await renderA11yGate(container);
  });
});
