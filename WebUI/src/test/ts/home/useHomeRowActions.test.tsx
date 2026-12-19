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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, renderHook } from "@testing-library/react";
import {
  homeItemToPathItem,
  useHomeRowActions,
} from "@/home/hooks/useHomeRowActions";
import { createNewCopy } from "@/api/contentExplorer/itemCopyApi";
import { deleteFolderItem } from "@/api/contentExplorer/folderMutations";
import { openPreviewItem } from "@/contentExplorer/previewItem";

vi.mock("@/api/contentExplorer/itemCopyApi", () => ({
  createNewCopy: vi.fn().mockResolvedValue({
    itemId: "copy-1",
    folderPath: "/Sites/Demo",
    promotable: false,
  }),
}));

vi.mock("@/api/contentExplorer/folderMutations", () => ({
  deleteFolderItem: vi.fn().mockResolvedValue(undefined),
}));

vi.mock("@/contentExplorer/previewItem", () => ({
  openPreviewItem: vi.fn().mockResolvedValue(undefined),
}));

const item = { id: "1", name: "Page A", path: "/Sites/Demo/a.html" };

describe("useHomeRowActions default REST wiring (#8543)", () => {
  beforeEach(() => {
    vi.mocked(createNewCopy).mockClear();
    vi.mocked(deleteFolderItem).mockClear();
    vi.mocked(openPreviewItem).mockClear();
  });

  it("homeItemToPathItem adapts id/name/path/type", () => {
    expect(homeItemToPathItem(item)).toMatchObject({
      id: "1",
      name: "Page A",
      path: "/Sites/Demo/a.html",
    });
    expect(homeItemToPathItem({})).toMatchObject({ name: "", path: "" });
  });

  it("preview delegates to openPreviewItem with the adapted row", async () => {
    const { result } = renderHook(() => useHomeRowActions());
    await act(async () => {
      await result.current.previewItem(item);
    });
    expect(openPreviewItem).toHaveBeenCalledWith(
      expect.objectContaining({ id: "1", path: "/Sites/Demo/a.html" }),
    );
    expect(result.current.error).toBeNull();
  });

  it("copy requires an id, then calls createNewCopy and refreshes", async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useHomeRowActions({ onRefresh }));
    await act(async () => {
      await result.current.copyItem({ name: "no-id" });
    });
    expect(createNewCopy).not.toHaveBeenCalled();
    expect(result.current.error).toContain("id");

    await act(async () => {
      await result.current.copyItem(item);
    });
    expect(createNewCopy).toHaveBeenCalledWith("1");
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.notice).toContain("Copy");
  });

  it("delete requires a path, then recycles via deleteFolderItem and refreshes", async () => {
    const onRefresh = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useHomeRowActions({ onRefresh }));
    await act(async () => {
      await result.current.deleteItemByRow({ id: "9", name: "no-path" });
    });
    expect(deleteFolderItem).not.toHaveBeenCalled();
    expect(result.current.error).toContain("path");

    await act(async () => {
      await result.current.deleteItemByRow(item);
    });
    expect(deleteFolderItem).toHaveBeenCalledWith("/Sites/Demo/a.html");
    expect(onRefresh).toHaveBeenCalledTimes(1);
    expect(result.current.notice).toContain("deleted");
  });

  it("surfaces REST failures as error and clears any notice", async () => {
    vi.mocked(createNewCopy).mockRejectedValueOnce(new Error("boom"));
    const { result } = renderHook(() => useHomeRowActions());
    await act(async () => {
      await result.current.copyItem(item);
    });
    expect(result.current.error).not.toBeNull();
    expect(result.current.notice).toBeNull();
    expect(result.current.pendingFor(item)).toBeNull();
  });
});
