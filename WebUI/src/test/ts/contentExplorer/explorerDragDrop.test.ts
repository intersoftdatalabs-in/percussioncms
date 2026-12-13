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

import { describe, expect, it } from "vitest";
import {
  EXPLORER_DROP_ERROR_BACKGROUND,
  EXPLORER_DROP_HIGHLIGHT_OUTLINE,
  EXPLORER_DROP_STATUS_TEXT,
  EXPLORER_DROP_SUCCESS_BACKGROUND,
  EXPLORER_ITEMS_DRAG_MIME,
  EXPLORER_NEUTRAL_BACKGROUND,
  explorerDragOverAccepts,
  explorerDropHasItemTypes,
  explorerDropIsCopy,
  explorerUploadAssetTypeForFile,
  formatExplorerDropRejection,
  formatExplorerUploadStatus,
  normalizeExplorerDropPathKey,
  parentExplorerDropPath,
  parseExplorerItemDrag,
  runExplorerDropCopy,
  runExplorerDropMove,
  runExplorerDropUpload,
  serializeExplorerItemDrag,
  validateExplorerDrop,
  validateExplorerUploadTarget,
} from "../../../main/ts/contentExplorer/explorerDragDrop";
import type { BulkUploadResult } from "../../../main/ts/api/dashboard/shellGadgetsApi";

function dropData(types: string[], store: Record<string, string>) {
  return {
    types,
    getData: (format: string) => store[format] ?? "",
  };
}

describe("explorerDragDrop (#8110)", () => {
  it("round-trips a multi-item drag payload through the Explorer MIME", () => {
    const items = [
      { id: "a", name: "alpha", path: "/Assets/alpha", type: "file" },
      { id: "b", name: "beta", path: "/Assets/beta", type: "page" },
    ];
    const data = dropData(
      [EXPLORER_ITEMS_DRAG_MIME],
      { [EXPLORER_ITEMS_DRAG_MIME]: serializeExplorerItemDrag(items) },
    );
    expect(parseExplorerItemDrag(data)).toEqual([
      { id: "a", name: "alpha", path: "/Assets/alpha", folderPath: "", type: "file", category: "" },
      { id: "b", name: "beta", path: "/Assets/beta", folderPath: "", type: "page", category: "" },
    ]);
  });

  it("falls back to a single Finder payload for compat drags", () => {
    const single = JSON.stringify({
      id: "p1",
      name: "home",
      path: "/Sites/Demo/Home",
      type: "percPage",
      category: "PAGE",
    });
    const data = dropData(
      ["application/x-percussion-finder-page", "text/plain"],
      {
        "application/x-percussion-finder-page": single,
        "text/plain": single,
      },
    );
    expect(parseExplorerItemDrag(data)).toEqual([
      {
        id: "p1",
        name: "home",
        path: "/Sites/Demo/Home",
        type: "percPage",
        category: "PAGE",
      },
    ]);
  });

  it("returns null when no item payload is present (pure file drop)", () => {
    expect(parseExplorerItemDrag(dropData(["Files"], {}))).toBeNull();
    expect(parseExplorerItemDrag(null)).toBeNull();
  });

  it("accepts dragover for files, Explorer, Finder, and text payloads only", () => {
    expect(explorerDragOverAccepts(["Files"])).toBe(true);
    expect(explorerDragOverAccepts([EXPLORER_ITEMS_DRAG_MIME])).toBe(true);
    expect(
      explorerDragOverAccepts(["application/x-percussion-finder-page"]),
    ).toBe(true);
    expect(explorerDragOverAccepts(["text/plain"])).toBe(true);
    expect(explorerDragOverAccepts(["text/html"])).toBe(false);
    expect(explorerDragOverAccepts([])).toBe(false);
    expect(explorerDragOverAccepts(null)).toBe(false);
  });

  it("treats Ctrl / Cmd / Shift as copy, plain drop as move", () => {
    expect(explorerDropIsCopy({})).toBe(false);
    expect(explorerDropIsCopy({ ctrlKey: true })).toBe(true);
    expect(explorerDropIsCopy({ metaKey: true })).toBe(true);
    expect(explorerDropIsCopy({ shiftKey: true })).toBe(true);
    expect(explorerDropIsCopy({ altKey: true })).toBe(false);
  });

  it("normalizes drop paths like the tree key (slashes, roots, prefixes)", () => {
    expect(normalizeExplorerDropPathKey("//Assets/")).toBe("/Assets");
    expect(normalizeExplorerDropPathKey("\\Assets\\Sub")).toBe("/Assets/Sub");
    expect(normalizeExplorerDropPathKey("/")).toBe("/");
    expect(normalizeExplorerDropPathKey("")).toBe("/");
    expect(parentExplorerDropPath("/Sites/Foo")).toBe("/Sites");
    expect(parentExplorerDropPath("/")).toBeNull();
  });

  it("rejects empty drops and blank targets", () => {
    expect(validateExplorerDrop([], { targetPath: "/Assets" })).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(
      validateExplorerDrop([{ path: "/Assets/a" }], { targetPath: "  " }),
    ).toEqual({ ok: false, reason: "empty" });
  });

  it("rejects a file dropped onto its own parent folder", () => {
    expect(
      validateExplorerDrop(
        [{ path: "/Assets/a", type: "percFileAsset", category: "asset" }],
        { targetPath: "/Assets" },
      ),
    ).toEqual({ ok: false, reason: "self" });
  });

  it("rejects a folder dropped onto itself or a descendant", () => {
    expect(
      validateExplorerDrop(
        [{ path: "/Assets/a", type: "folder", category: "folder" }],
        { targetPath: "/Assets/a" },
      ),
    ).toEqual({ ok: false, reason: "descendant" });
    expect(
      validateExplorerDrop(
        [{ path: "/Assets/a", type: "folder", category: "folder" }],
        { targetPath: "/Assets/a/b/c" },
      ),
    ).toEqual({ ok: false, reason: "descendant" });
  });

  it("rejects drops onto read-only targets but allows WRITE/ADMIN/unset", () => {
    const file = [{ path: "/Assets/a", type: "file", category: "asset" }];
    expect(
      validateExplorerDrop(file, {
        targetPath: "/Sites/Demo",
        targetAccessLevel: "READ",
      }),
    ).toEqual({ ok: false, reason: "readOnly" });
    expect(
      validateExplorerDrop(file, {
        targetPath: "/Sites/Demo",
        targetAccessLevel: "WRITE",
      }),
    ).toEqual({ ok: true });
    expect(
      validateExplorerDrop(file, {
        targetPath: "/Sites/Demo",
        targetAccessLevel: "ADMIN",
      }),
    ).toEqual({ ok: true });
    expect(validateExplorerDrop(file, { targetPath: "/Sites/Demo" })).toEqual(
      { ok: true },
    );
  });

  it("accepts a valid cross-folder move", () => {
    expect(
      validateExplorerDrop(
        [
          { path: "/Assets/a", type: "file", category: "asset" },
          { path: "/Assets/src", type: "folder", category: "folder" },
        ],
        { targetPath: "/Assets/dst", targetAccessLevel: "WRITE" },
      ),
    ).toEqual({ ok: true });
  });

  it("names rejection reasons with accessible status text", () => {
    expect(formatExplorerDropRejection("self", "/Assets")).toContain(
      "already in this folder",
    );
    expect(formatExplorerDropRejection("descendant", "/Assets/a/b")).toContain(
      "/Assets/a/b",
    );
    expect(formatExplorerDropRejection("readOnly", "/Sites")).toContain("/Sites");
    expect(formatExplorerDropRejection("empty", "/Assets")).toBeTruthy();
    expect(
      formatExplorerDropRejection("descendant", "/Assets/a/b", true),
    ).toContain("Cannot copy a folder");
    expect(formatExplorerDropRejection("self", "/Assets", true)).toContain(
      "would not copy anything",
    );
  });

  it("rejects drops across finder and repository naming forms", () => {
    // Live H2 rows carry a finder path plus a repository folderPath;
    // the open folder after double-click resolves to the repository
    // form, so the self check must see both (#8110 live finding).
    const asset = [
      {
        path: "/Assets/qa8110s/qa8110a",
        folderPath: "//Folders/$System$/Assets/qa8110s/qa8110a",
        type: "file",
        category: "asset",
      },
    ];
    expect(
      validateExplorerDrop(asset, {
        targetPath: "//Folders/$System$/Assets/qa8110s",
      }),
    ).toEqual({ ok: false, reason: "self" });
    expect(
      validateExplorerDrop(asset, { targetPath: "/Assets/qa8110s" }),
    ).toEqual({ ok: false, reason: "self" });
    expect(
      validateExplorerDrop(asset, {
        targetPath: "//Folders/$System$/Assets/qa8110s",
        copy: true,
      }),
    ).toEqual({ ok: true });
    const folder = [
      {
        path: "/Assets/qa8110s",
        folderPath: "//Folders/$System$/Assets/qa8110s",
        type: "folder",
        category: "folder",
      },
    ];
    expect(
      validateExplorerDrop(folder, {
        targetPath: "//Folders/$System$/Assets/qa8110s",
      }),
    ).toEqual({ ok: false, reason: "descendant" });
    expect(
      validateExplorerDrop(folder, {
        targetPath: "//Folders/$System$/Assets/qa8110s/sub",
      }),
    ).toEqual({ ok: false, reason: "descendant" });
    expect(
      validateExplorerDrop(folder, { targetPath: "/Assets" }),
    ).toEqual({ ok: false, reason: "self" });
  });

  it("allows copies onto the source's own parent but not plain moves", () => {
    const file = [{ path: "/Assets/a", type: "file", category: "asset" }];
    expect(
      validateExplorerDrop(file, { targetPath: "/Assets", copy: true }),
    ).toEqual({ ok: true });
    expect(
      validateExplorerDrop(file, { targetPath: "/Assets", copy: false }),
    ).toEqual({ ok: false, reason: "self" });
    const folder = [{ path: "/Assets/a", type: "folder", category: "folder" }];
    expect(
      validateExplorerDrop(folder, { targetPath: "/Assets", copy: true }),
    ).toEqual({ ok: true });
    expect(
      validateExplorerDrop(folder, { targetPath: "/Assets", copy: false }),
    ).toEqual({ ok: false, reason: "self" });
    expect(
      validateExplorerDrop(folder, { targetPath: "/Assets/a", copy: true }),
    ).toEqual({ ok: false, reason: "descendant" });
    expect(
      validateExplorerDrop(folder, {
        targetPath: "/Assets/a/b",
        copy: true,
      }),
    ).toEqual({ ok: false, reason: "descendant" });
  });

  it("validates OS file drop targets before anything is posted", () => {
    expect(validateExplorerUploadTarget({ targetPath: "" })).toEqual({
      ok: false,
      reason: "empty",
    });
    expect(
      validateExplorerUploadTarget({
        targetPath: "/Sites",
        targetAccessLevel: "READ",
      }),
    ).toEqual({ ok: false, reason: "readOnly" });
    expect(
      validateExplorerUploadTarget({
        targetPath: "/Sites",
        targetAccessLevel: "WRITE",
      }),
    ).toEqual({ ok: true });
    expect(validateExplorerUploadTarget({ targetPath: "/Sites" })).toEqual({
      ok: true,
    });
  });

  it("derives image vs file asset types for uploads", () => {
    expect(
      explorerUploadAssetTypeForFile({ type: "image/png", name: "a.png" }),
    ).toBe("image");
    expect(explorerUploadAssetTypeForFile({ type: "", name: "b.JPG" })).toBe(
      "image",
    );
    expect(
      explorerUploadAssetTypeForFile({ type: "text/plain", name: "c.txt" }),
    ).toBe("file");
    expect(explorerUploadAssetTypeForFile({})).toBe("file");
  });

  it("routes folder drops to moveFolder and files to moveItem", async () => {
    const calls: string[] = [];
    const result = await runExplorerDropMove(
      [
        { path: "/Assets/a", name: "a", type: "file", category: "asset" },
        { path: "/Assets/f", name: "f", type: "folder", category: "folder" },
      ],
      "/Assets/dst",
      {
        moveItem: async (s, t) => {
          calls.push(`item:${s}->${t}`);
        },
        moveFolder: async (s, t) => {
          calls.push(`folder:${s}->${t}`);
        },
      },
    );
    expect(calls).toEqual([
      "item:/Assets/a->/Assets/dst",
      "folder:/Assets/f->/Assets/dst",
    ]);
    expect(result.fullSuccess).toBe(true);
    expect(result.movedNames).toEqual(["a", "f"]);
  });

  it("never claims full success when a folder move fails", async () => {
    const result = await runExplorerDropMove(
      [{ path: "/Assets/f", name: "f", type: "folder", category: "folder" }],
      "/Assets/dst",
      {
        moveItem: async () => {},
        moveFolder: async () => {
          throw Object.assign(new Error("conflict"), { status: 409 });
        },
      },
    );
    expect(result.fullSuccess).toBe(false);
    expect(result.movedNames).toEqual([]);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.name).toBe("f");
  });

  it("routes copy drops through the copy batch with per-row failures", async () => {
    const result = await runExplorerDropCopy(
      [{ path: "/Assets/a", name: "a", type: "file", category: "asset" }],
      "/Assets/dst",
      {
        copyItem: async () => {
          throw Object.assign(new Error("forbidden"), { status: 403 });
        },
        copyFolder: async () => "dst",
      },
    );
    expect(result.fullSuccess).toBe(false);
    expect(result.copiedNames).toEqual([]);
    expect(result.failures).toHaveLength(1);
  });

  it("summarizes uploads without claiming partial success as full success", () => {
    const ok: BulkUploadResult[] = [
      { fileName: "a.png", ok: true, assetName: "a" },
    ];
    expect(formatExplorerUploadStatus(ok, "/Assets").outcome).toBe("success");
    const partial: BulkUploadResult[] = [
      ...ok,
      { fileName: "b.png", ok: false, error: "HTTP 403" },
    ];
    const summarized = formatExplorerUploadStatus(partial, "/Assets");
    expect(summarized.outcome).toBe("partial");
    expect(summarized.text).toContain("b.png");
    expect(summarized.text).toContain("HTTP 403");
    const none: BulkUploadResult[] = [
      { fileName: "c.png", ok: false, error: "HTTP 409" },
    ];
    const failed = formatExplorerUploadStatus(none, "/Assets");
    expect(failed.outcome).toBe("none");
    expect(failed.text).toContain("c.png");
  });

  it("slash-terminates the upload folder for the servlet", async () => {
    const seen: string[] = [];
    const file = new File(["x"], "a.png", { type: "image/png" });
    const result = await runExplorerDropUpload([file], "/Assets/dst", async (f, folder) => {
      seen.push(folder);
      return { fileName: f.name, ok: true, assetName: f.name };
    });
    expect(seen).toEqual(["/Assets/dst/"]);
    expect(result.outcome).toBe("success");
  });

  it("collects thrown upload errors per file instead of failing the batch", async () => {
    const file = new File(["x"], "boom.png", { type: "image/png" });
    const result = await runExplorerDropUpload([file], "/Assets", async () => {
      throw new Error("network down");
    });
    expect(result.outcome).toBe("none");
    expect(result.text).toContain("boom.png");
  });

  it("records empty-path folders as failures instead of POSTing an empty move", async () => {
    const calls: string[] = [];
    const result = await runExplorerDropMove(
      [
        { path: "", name: "ghost", type: "folder", category: "folder" },
        { path: "/Assets/f", name: "f", type: "folder", category: "folder" },
      ],
      "/Assets/dst",
      {
        moveItem: async () => {},
        moveFolder: async (s, t) => {
          calls.push(`folder:${s}->${t}`);
        },
      },
    );
    // Only the pathed folder reaches the transport; the empty-path row
    // (hand-crafted payload — validateExplorerDrop filters these up front)
    // is a named failure, never a POST with an empty source.
    expect(calls).toEqual(["folder:/Assets/f->/Assets/dst"]);
    expect(result.fullSuccess).toBe(false);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]?.name).toBe("ghost");
  });

  it("detects item-like drop types even when the payload no longer parses", () => {
    expect(explorerDropHasItemTypes([EXPLORER_ITEMS_DRAG_MIME])).toBe(true);
    expect(
      explorerDropHasItemTypes(["application/x-percussion-finder-page"]),
    ).toBe(true);
    expect(explorerDropHasItemTypes(["application/json"])).toBe(true);
    // Bare text/plain drags are accepted on dragover for compat, so an
    // unparseable one must surface status on drop, not a silent no-op.
    expect(explorerDropHasItemTypes(["text/plain"])).toBe(true);
    expect(explorerDropHasItemTypes(["Files"])).toBe(false);
    expect(explorerDropHasItemTypes([])).toBe(false);
    expect(explorerDropHasItemTypes(null)).toBe(false);
  });

  it("routes drag-drop chrome through theme tokens with identical fallbacks", () => {
    // Unthemed hosts render exactly the pre-token hexes; themed hosts
    // follow ui-themes tokens (see intersoftTheme successSurface).
    expect(EXPLORER_DROP_HIGHLIGHT_OUTLINE).toContain(
      "var(--color-primary, #1a73e8)",
    );
    expect(EXPLORER_DROP_SUCCESS_BACKGROUND).toContain(
      "var(--color-success-surface, #ecfdf5)",
    );
    expect(EXPLORER_DROP_ERROR_BACKGROUND).toContain(
      "var(--color-danger-surface, #fef2f2)",
    );
    expect(EXPLORER_NEUTRAL_BACKGROUND).toContain(
      "var(--color-surface-alt, #f1f5f9)",
    );
    expect(EXPLORER_DROP_STATUS_TEXT).toContain("var(--color-text, #0f172a)");
  });
});
