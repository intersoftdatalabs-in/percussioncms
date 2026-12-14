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
});
