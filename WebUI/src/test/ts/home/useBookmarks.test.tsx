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

import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  hasPendingBookmark,
  useBookmarks,
} from "@/home/hooks/useBookmarks";
import {
  addToMyPages,
  fetchMyContent,
  removeFromMyPages,
} from "@/api/home/homeApi";
import { SessionRedirectError } from "@/api/client";
import type { ContentListItem } from "@/api/home/types";

vi.mock("@/api/home/homeApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("@/api/home/homeApi")>();
  return {
    ...actual,
    fetchMyContent: vi.fn(),
    addToMyPages: vi.fn(),
    removeFromMyPages: vi.fn(),
  };
});

const mockedFetch = vi.mocked(fetchMyContent);
const mockedAdd = vi.mocked(addToMyPages);
const mockedRemove = vi.mocked(removeFromMyPages);

function rows(...items: ContentListItem[]): ContentListItem[] {
  return items;
}

async function renderLoaded() {
  const view = renderHook(() => useBookmarks(true));
  await waitFor(() => expect(view.result.current.loading).toBe(false));
  return view;
}

describe("useBookmarks (#8952)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockedFetch.mockResolvedValue([]);
    mockedAdd.mockResolvedValue(undefined);
    mockedRemove.mockResolvedValue(undefined);
  });

  it("does not fetch or report loading when disabled", async () => {
    const { result } = renderHook(() => useBookmarks(false));
    expect(result.current.loading).toBe(false);
    expect(mockedFetch).not.toHaveBeenCalled();
    await act(async () => {
      await result.current.refresh();
    });
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("loads bookmark ids from id and contentId rows, skipping id-less rows", async () => {
    mockedFetch.mockResolvedValue(
      rows(
        { id: "1", name: "One" },
        { contentId: "2", name: "Two" } as ContentListItem,
        { name: "No identifier" },
        { id: "  " },
      ),
    );
    const { result } = await renderLoaded();
    expect([...result.current.bookmarkIds].sort()).toEqual(["1", "2"]);
    expect(result.current.error).toBeNull();
  });

  it("surfaces a load failure as an error and clears it on retry", async () => {
    mockedFetch.mockRejectedValueOnce(new Error("boom"));
    const { result } = await renderLoaded();
    expect(result.current.error).toBeTruthy();
    expect([...result.current.bookmarkIds]).toEqual([]);

    await act(async () => {
      result.current.clearError();
    });
    expect(result.current.error).toBeNull();

    mockedFetch.mockResolvedValue(rows({ id: "9" }));
    await act(async () => {
      await result.current.refresh();
    });
    expect(result.current.error).toBeNull();
    expect([...result.current.bookmarkIds]).toEqual(["9"]);
  });

  it("does not surface session-redirect load failures as errors", async () => {
    mockedFetch.mockRejectedValue(new SessionRedirectError());
    const { result } = await renderLoaded();
    expect(result.current.error).toBeNull();
    expect([...result.current.bookmarkIds]).toEqual([]);
  });

  it("answers isBookmarked for objects, raw ids, and blank inputs", async () => {
    mockedFetch.mockResolvedValue(rows({ id: "1" }, { contentId: "2" }));
    const { result } = await renderLoaded();
    expect(result.current.isBookmarked({ id: "1" })).toBe(true);
    expect(result.current.isBookmarked({ contentId: "2" })).toBe(true);
    expect(result.current.isBookmarked(" 2 ")).toBe(true);
    expect(result.current.isBookmarked("missing")).toBe(false);
    expect(result.current.isBookmarked({})).toBe(false);
    expect(result.current.isBookmarked("")).toBe(false);
    expect(result.current.isBookmarked(null)).toBe(false);
    expect(result.current.isBookmarked(undefined)).toBe(false);
  });

  it("adds and removes bookmarks through the API and tracks membership", async () => {
    const { result } = await renderLoaded();

    let added = false;
    await act(async () => {
      added = await result.current.addBookmark({ id: "10", name: "Page" });
    });
    expect(added).toBe(true);
    expect(mockedAdd).toHaveBeenCalledWith("10");
    expect(result.current.isBookmarked("10")).toBe(true);
    expect(result.current.pendingIds.has("10")).toBe(false);

    let removed = false;
    await act(async () => {
      removed = await result.current.removeBookmark("10");
    });
    expect(removed).toBe(true);
    expect(mockedRemove).toHaveBeenCalledWith("10");
    expect(result.current.isBookmarked("10")).toBe(false);
  });

  it("toggles between add and remove based on current membership", async () => {
    mockedFetch.mockResolvedValue(rows({ id: "1" }));
    const { result } = await renderLoaded();

    await act(async () => {
      expect(await result.current.toggleBookmark("1")).toBe(true);
    });
    expect(mockedRemove).toHaveBeenCalledWith("1");
    expect(mockedAdd).not.toHaveBeenCalled();

    await act(async () => {
      expect(await result.current.toggleBookmark("1")).toBe(true);
    });
    expect(mockedAdd).toHaveBeenCalledWith("1");
  });

  it("rejects id-less items with the needs-id error and no API call", async () => {
    const { result } = await renderLoaded();
    for (const bad of [{}, "", "   "] as const) {
      let ok = true;
      await act(async () => {
        ok = await result.current.addBookmark(bad as ContentListItem);
      });
      expect(ok).toBe(false);
      expect(result.current.error).toBe(
        "Cannot bookmark item without id",
      );
    }
    let toggled = true;
    await act(async () => {
      toggled = await result.current.toggleBookmark({});
    });
    expect(toggled).toBe(false);
    expect(mockedAdd).not.toHaveBeenCalled();
    expect(mockedRemove).not.toHaveBeenCalled();
  });

  it("matches a GUID bookmark from a bare numeric id, and toggles it off by the stored GUID (#9834)", async () => {
    const GUID = "16777215-101-551";
    mockedFetch.mockResolvedValue(
      rows({ id: GUID, name: "Home", path: "/Sites/Demo/Home" }),
    );
    const { result } = await renderLoaded();

    // Numeric representations see the GUID bookmark as favorited.
    expect(result.current.isBookmarked("551")).toBe(true);
    expect(result.current.isBookmarked(551)).toBe(true);
    expect(result.current.isBookmarked({ id: "551" })).toBe(true);
    expect(result.current.isBookmarked("552")).toBe(false);

    // Toggling from the numeric id removes (not re-adds) using the stored GUID.
    await act(async () => {
      expect(await result.current.toggleBookmark("551")).toBe(true);
    });
    expect(mockedRemove).toHaveBeenCalledWith(GUID);
    expect(mockedAdd).not.toHaveBeenCalled();
    expect(result.current.isBookmarked(GUID)).toBe(false);
    expect(result.current.bookmarkItems).toEqual([]);

    // Re-adding via the numeric id then matches the GUID form, with no
    // duplicate bookmark row.
    await act(async () => {
      expect(
        await result.current.toggleBookmark({
          id: "551",
          name: "Home",
          path: "/Sites/Demo/Home",
        }),
      ).toBe(true);
    });
    expect(mockedAdd).toHaveBeenCalledWith("551");
    expect(result.current.isBookmarked(GUID)).toBe(true);
    expect(result.current.bookmarkItems).toHaveLength(1);

    // Removing by GUID drops the numeric representation too.
    await act(async () => {
      expect(await result.current.removeBookmark(GUID)).toBe(true);
    });
    expect(result.current.isBookmarked("551")).toBe(false);
    expect(result.current.bookmarkItems).toEqual([]);
  });

  it("answers pending across numeric/GUID representations (#9834)", async () => {
    const { result } = await renderLoaded();
    let release: (() => void) | undefined;
    mockedAdd.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let addPromise: Promise<boolean> | undefined;
    act(() => {
      addPromise = result.current.addBookmark("551");
    });
    expect(
      hasPendingBookmark(result.current.pendingIds, "16777215-101-551"),
    ).toBe(true);
    expect(hasPendingBookmark(result.current.pendingIds, "551")).toBe(true);
    expect(
      hasPendingBookmark(result.current.pendingIds, "16777215-101-552"),
    ).toBe(false);
    await act(async () => {
      release?.();
      await addPromise;
    });
    expect(
      hasPendingBookmark(result.current.pendingIds, "16777215-101-551"),
    ).toBe(false);
  });

  it("keeps membership unchanged and reports the error when the API fails", async () => {
    mockedFetch.mockResolvedValue(rows({ id: "1" }));
    const { result } = await renderLoaded();

    mockedAdd.mockRejectedValueOnce(new Error("server down"));
    let added = true;
    await act(async () => {
      added = await result.current.addBookmark("5");
    });
    expect(added).toBe(false);
    expect(result.current.isBookmarked("5")).toBe(false);
    expect(result.current.error).toBeTruthy();

    mockedRemove.mockRejectedValueOnce(new Error("server down"));
    let removed = true;
    await act(async () => {
      removed = await result.current.removeBookmark("1");
    });
    expect(removed).toBe(false);
    expect(result.current.isBookmarked("1")).toBe(true);
  });

  it("keeps bookmarkItems in sync with load, add, and remove (#9824)", async () => {
    mockedFetch.mockResolvedValue(
      rows(
        { id: "1", name: "One", path: "/Sites/Demo/One" },
        { id: "2", name: "Two", path: "/Sites/Demo/Two" },
      ),
    );
    const { result } = await renderLoaded();
    expect(result.current.bookmarkItems.map((r) => r.id)).toEqual(["1", "2"]);

    await act(async () => {
      await result.current.addBookmark({ id: "3", name: "Three" });
    });
    expect(result.current.bookmarkItems.map((r) => r.id)).toEqual([
      "1",
      "2",
      "3",
    ]);
    // A duplicate add does not duplicate the row.
    await act(async () => {
      await result.current.addBookmark({ id: "3", name: "Three again" });
    });
    expect(result.current.bookmarkItems.map((r) => r.id)).toEqual([
      "1",
      "2",
      "3",
    ]);

    await act(async () => {
      await result.current.removeBookmark("2");
    });
    expect(result.current.bookmarkItems.map((r) => r.id)).toEqual(["1", "3"]);

    // Toggling with a row object keeps the display name in bookmarkItems
    // (Explorer Favorites rows, #9824).
    const { result: toggled } = await renderLoaded();
    await act(async () => {
      await toggled.current.toggleBookmark({
        id: "9",
        name: "Toggled Page",
        path: "/Sites/Demo/Toggled",
      });
    });
    expect(toggled.current.bookmarkItems).toContainEqual(
      expect.objectContaining({ id: "9", name: "Toggled Page" }),
    );
  });

  it("exposes the id as pending while an add is in flight", async () => {
    const { result } = await renderLoaded();
    let release: (() => void) | undefined;
    mockedAdd.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          release = resolve;
        }),
    );
    let addPromise: Promise<boolean> | undefined;
    act(() => {
      addPromise = result.current.addBookmark("7");
    });
    expect(result.current.pendingIds.has("7")).toBe(true);
    await act(async () => {
      release?.();
      await addPromise;
    });
    expect(result.current.pendingIds.has("7")).toBe(false);
    expect(result.current.isBookmarked("7")).toBe(true);
  });
});
