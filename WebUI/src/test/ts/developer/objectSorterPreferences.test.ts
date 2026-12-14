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
import * as preferencesApi from "../../../main/ts/api/developer/preferencesApi";
import {
  loadObjectSorterPreference,
  objectSorterCacheKey,
  readCachedObjectSorterPreference,
  saveObjectSorterPreference,
  useObjectSorterPreference,
} from "../../../main/ts/developer/objectSorterPreferences";
import type { ObjectSorterCatalog } from "../../../main/ts/developer/objectSorter";

vi.mock("../../../main/ts/api/developer/preferencesApi", () => ({
  loadUserPreference: vi.fn(),
  saveUserPreference: vi.fn(),
}));

const loadUserPreference = preferencesApi.loadUserPreference as ReturnType<
  typeof vi.fn
>;
const saveUserPreference = preferencesApi.saveUserPreference as ReturnType<
  typeof vi.fn
>;

function storedPreference(name: string, value: string): preferencesApi.UserPreference {
  return {
    name,
    value,
    category: "sys_preferences",
    context: "private",
    userName: "Admin",
  };
}

function deferred<T>(): {
  promise: Promise<T>;
  resolve: (value: T) => void;
} {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("objectSorterPreferences", () => {
  beforeEach(() => {
    sessionStorage.clear();
    loadUserPreference.mockReset();
    saveUserPreference.mockReset();
  });

  it("loads a stored per-catalog preference", async () => {
    loadUserPreference.mockResolvedValue(
      storedPreference(
        "developer.objectSorter.templates",
        JSON.stringify({ version: 1, mode: "name-desc", customOrder: ["b"] }),
      ),
    );
    const pref = await loadObjectSorterPreference("templates");
    expect(loadUserPreference).toHaveBeenCalledWith(
      "developer.objectSorter.templates",
    );
    expect(pref.mode).toBe("name-desc");
    expect(pref.customOrder).toEqual(["b"]);
  });

  it("defaults when no preference is stored", async () => {
    loadUserPreference.mockResolvedValue(null);
    const pref = await loadObjectSorterPreference("slots");
    expect(pref.mode).toBe("label-asc");
    expect(pref.customOrder).toEqual([]);
  });

  it("saves the per-catalog preference and caches it for instant paint", async () => {
    saveUserPreference.mockResolvedValue(storedPreference("x", "{}"));
    await saveObjectSorterPreference(
      "keywords",
      { version: 1, mode: "custom", customOrder: ["a", "b"] },
      " Admin ",
    );
    expect(saveUserPreference).toHaveBeenCalledWith({
      name: "developer.objectSorter.keywords",
      value: JSON.stringify({ version: 1, mode: "custom", customOrder: ["a", "b"] }),
      category: "sys_preferences",
      context: "private",
      userName: "Admin",
    });
    const cached = JSON.parse(
      sessionStorage.getItem(objectSorterCacheKey("keywords")) || "{}",
    ) as { mode?: string; customOrder?: string[] };
    expect(cached.mode).toBe("custom");
    expect(cached.customOrder).toEqual(["a", "b"]);
    expect(readCachedObjectSorterPreference("keywords").mode).toBe("custom");
  });

  it("hook replaces the cache with the server value", async () => {
    loadUserPreference.mockResolvedValue(
      storedPreference(
        "developer.objectSorter.contentTypes",
        JSON.stringify({ version: 1, mode: "label-desc", customOrder: [] }),
      ),
    );
    const { result } = renderHook(() =>
      useObjectSorterPreference("contentTypes", "Admin"),
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.pref.mode).toBe("label-desc");
  });

  it("hook persists updates with the signed-in user", async () => {
    loadUserPreference.mockResolvedValue(null);
    saveUserPreference.mockResolvedValue(storedPreference("x", "{}"));
    const { result } = renderHook(() =>
      useObjectSorterPreference("workflows", "Admin"),
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => {
      result.current.persist({
        version: 1,
        mode: "custom",
        customOrder: ["Standard"],
      });
    });
    await waitFor(() => expect(result.current.saved).toBe(true));
    expect(saveUserPreference).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "developer.objectSorter.workflows",
        userName: "Admin",
      }),
    );
  });

  it("hook exposes a save error without dropping the local order", async () => {
    loadUserPreference.mockResolvedValue(null);
    saveUserPreference.mockRejectedValue(new Error("boom"));
    const { result } = renderHook(() =>
      useObjectSorterPreference("contentTypes", "Admin"),
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));
    act(() => {
      result.current.persist({ version: 1, mode: "name-asc", customOrder: [] });
    });
    await waitFor(() => expect(result.current.saveError).toBeTruthy());
    expect(result.current.pref.mode).toBe("name-asc");
  });

  it("hook keeps the cached order when the stored preference read fails", async () => {
    sessionStorage.setItem(
      objectSorterCacheKey("slots"),
      JSON.stringify({ version: 1, mode: "custom", customOrder: ["slHeader"] }),
    );
    loadUserPreference.mockRejectedValue(new Error("read failed"));
    const { result } = renderHook(() => useObjectSorterPreference("slots", "Admin"));
    await waitFor(() => expect(result.current.loaded).toBe(true));
    expect(result.current.loadError).toBeTruthy();
    expect(result.current.pref.mode).toBe("custom");
    expect(result.current.pref.customOrder).toEqual(["slHeader"]);
  });

  it("hook reloads on catalog switch and ignores a stale previous load", async () => {
    const firstLoad = deferred<preferencesApi.UserPreference | null>();
    const secondLoad = deferred<preferencesApi.UserPreference | null>();
    loadUserPreference
      .mockReturnValueOnce(firstLoad.promise)
      .mockReturnValueOnce(secondLoad.promise);
    const { result, rerender } = renderHook(
      (props: { catalog: ObjectSorterCatalog }) =>
        useObjectSorterPreference(props.catalog, "Admin"),
      { initialProps: { catalog: "contentTypes" as ObjectSorterCatalog } },
    );
    rerender({ catalog: "templates" });
    expect(loadUserPreference).toHaveBeenCalledWith(
      "developer.objectSorter.templates",
    );
    secondLoad.resolve(
      storedPreference(
        "developer.objectSorter.templates",
        JSON.stringify({ version: 1, mode: "name-asc", customOrder: [] }),
      ),
    );
    await waitFor(() => expect(result.current.loadedCatalog).toBe("templates"));
    expect(result.current.pref.mode).toBe("name-asc");

    // The abandoned content-types load must not overwrite the templates value.
    firstLoad.resolve(
      storedPreference(
        "developer.objectSorter.contentTypes",
        JSON.stringify({ version: 1, mode: "name-desc", customOrder: [] }),
      ),
    );
    await waitFor(() => expect(result.current.pref.mode).toBe("name-asc"));
  });

  it("hook serializes queued saves and settles only the latest", async () => {
    loadUserPreference.mockResolvedValue(null);
    const firstSave = deferred<preferencesApi.UserPreference>();
    const secondSave = deferred<preferencesApi.UserPreference>();
    saveUserPreference
      .mockReturnValueOnce(firstSave.promise)
      .mockReturnValueOnce(secondSave.promise);
    const { result } = renderHook(() =>
      useObjectSorterPreference("contentTypes", "Admin"),
    );
    await waitFor(() => expect(result.current.loaded).toBe(true));

    act(() => {
      result.current.persist({ version: 1, mode: "name-asc", customOrder: [] });
      result.current.persist({ version: 1, mode: "name-desc", customOrder: [] });
    });
    await waitFor(() => expect(saveUserPreference).toHaveBeenCalledTimes(1));
    expect(result.current.saving).toBe(true);
    expect(result.current.saved).toBe(false);

    // First save settling must not mark the pair done or flip saving off.
    firstSave.resolve(storedPreference("x", "{}"));
    await waitFor(() => expect(saveUserPreference).toHaveBeenCalledTimes(2));
    expect(result.current.saving).toBe(true);
    expect(result.current.saved).toBe(false);

    secondSave.resolve(storedPreference("x", "{}"));
    await waitFor(() => expect(result.current.saved).toBe(true));
    expect(result.current.saving).toBe(false);
  });
});
