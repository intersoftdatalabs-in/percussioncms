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

/**
 * Content Explorer view-preferences client over PreferenceResource (#9920,
 * parent #4530): key mapping, backend column limits, JSON round-trip,
 * save/delete wire shape, and offline-safe Clear behavior.
 */

import { afterEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../main/ts/api/client";
import {
  EXPLORER_COLUMN_WIDTHS_PREF,
  EXPLORER_DENSITY_PREF,
  EXPLORER_HIDDEN_COLUMNS_PREF,
  EXPLORER_PREF_MAX_CATEGORY_LENGTH,
  EXPLORER_PREF_MAX_CONTEXT_LENGTH,
  EXPLORER_PREF_MAX_NAME_LENGTH,
  EXPLORER_VIEW_PREF_CATEGORY,
  EXPLORER_VIEW_PREF_CONTEXT,
  EXPLORER_VIEW_PREF_NAMES,
  clearExplorerViewPreferences,
  deleteExplorerViewPreference,
  loadExplorerViewPreferences,
  saveExplorerViewPreference,
  saveExplorerViewPreferences,
} from "../../../main/ts/api/contentExplorer/preferencesApi";
import {
  DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
  DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
  DETAIL_DENSITY_STORAGE_KEY,
} from "../../../main/ts/contentExplorer/DetailList";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("contentExplorer preferencesApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("keys mirror the localStorage cache keys and fit the backend columns", () => {
    expect(EXPLORER_HIDDEN_COLUMNS_PREF).toBe(
      DETAIL_COLUMN_VISIBILITY_STORAGE_KEY,
    );
    expect(EXPLORER_DENSITY_PREF).toBe(DETAIL_DENSITY_STORAGE_KEY);
    expect(EXPLORER_COLUMN_WIDTHS_PREF).toBe(DETAIL_COLUMN_WIDTHS_STORAGE_KEY);

    for (const name of EXPLORER_VIEW_PREF_NAMES) {
      expect(name.length).toBeLessThanOrEqual(EXPLORER_PREF_MAX_NAME_LENGTH);
    }
    expect(EXPLORER_VIEW_PREF_CATEGORY.length).toBeLessThanOrEqual(
      EXPLORER_PREF_MAX_CATEGORY_LENGTH,
    );
    expect(EXPLORER_VIEW_PREF_CONTEXT.length).toBeLessThanOrEqual(
      EXPLORER_PREF_MAX_CONTEXT_LENGTH,
    );
    // JSON values for the largest supported grid stay tiny (value column is CLOB).
    const widths = JSON.stringify({
      name: 640,
      type: 640,
      path: 640,
      title: 640,
      category: 640,
      modified: 640,
      workflow: 640,
    });
    expect(widths.length).toBeLessThan(200);
  });

  it("loadExplorerViewPreferences returns only Explorer keys with stored values", async () => {
    const getSpy = vi.spyOn(client, "get").mockResolvedValueOnce({
      UserPreferenceList: {
        UserPreference: [
          {
            name: EXPLORER_HIDDEN_COLUMNS_PREF,
            value: '["type"]',
            category: EXPLORER_VIEW_PREF_CATEGORY,
            context: EXPLORER_VIEW_PREF_CONTEXT,
          },
          {
            name: EXPLORER_DENSITY_PREF,
            value: '"compact"',
            category: EXPLORER_VIEW_PREF_CATEGORY,
            context: EXPLORER_VIEW_PREF_CONTEXT,
          },
          {
            name: EXPLORER_COLUMN_WIDTHS_PREF,
            value: '{"name":200}',
            category: EXPLORER_VIEW_PREF_CATEGORY,
            context: EXPLORER_VIEW_PREF_CONTEXT,
          },
          // Same name in another category and unrelated keys are ignored.
          {
            name: EXPLORER_HIDDEN_COLUMNS_PREF,
            value: '["path"]',
            category: "system",
            context: EXPLORER_VIEW_PREF_CONTEXT,
          },
          { name: "developer.defaultObjectAclTemplate", value: "{}" },
          {
            name: EXPLORER_DENSITY_PREF,
            value: "   ",
            category: EXPLORER_VIEW_PREF_CATEGORY,
            context: EXPLORER_VIEW_PREF_CONTEXT,
          },
        ],
      },
    });

    const loaded = await loadExplorerViewPreferences();

    expect(getSpy).toHaveBeenCalledTimes(1);
    expect(loaded).toEqual({
      [EXPLORER_HIDDEN_COLUMNS_PREF]: '["type"]',
      [EXPLORER_DENSITY_PREF]: '"compact"',
      [EXPLORER_COLUMN_WIDTHS_PREF]: '{"name":200}',
    });
  });

  it("loadExplorerViewPreferences resolves empty when the server has no preferences", async () => {
    vi.spyOn(client, "get").mockRejectedValueOnce({
      status: 404,
      statusText: "Not Found",
      body: null,
    });
    await expect(loadExplorerViewPreferences()).resolves.toEqual({});
  });

  it("saveExplorerViewPreference PUTs a root-wrapped preference with category/context/user", async () => {
    const putSpy = vi.spyOn(client, "put").mockResolvedValueOnce({
      UserPreference: {
        name: EXPLORER_DENSITY_PREF,
        value: '"compact"',
        category: EXPLORER_VIEW_PREF_CATEGORY,
        context: EXPLORER_VIEW_PREF_CONTEXT,
        userName: "Admin",
      },
    });

    await saveExplorerViewPreference(EXPLORER_DENSITY_PREF, '"compact"', " Admin ");

    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy.mock.calls[0][0]).toMatch(/\/preferences$/);
    const body = putSpy.mock.calls[0][1] as Record<
      string,
      Record<string, string>
    >;
    expect(body).not.toHaveProperty("name");
    expect(body.UserPreference).toEqual({
      name: EXPLORER_DENSITY_PREF,
      value: '"compact"',
      category: EXPLORER_VIEW_PREF_CATEGORY,
      context: EXPLORER_VIEW_PREF_CONTEXT,
      userName: "Admin",
    });
  });

  it("saveExplorerViewPreferences round-trips all three JSON values", async () => {
    const fetched: Array<Record<string, unknown>> = [];
    vi.spyOn(client, "put").mockImplementation(async (url, body) => {
      expect(String(url)).toMatch(/\/preferences$/);
      fetched.push((body as Record<string, Record<string, unknown>>).UserPreference);
      return { UserPreference: (body as Record<string, unknown>).UserPreference };
    });

    const values = {
      [EXPLORER_HIDDEN_COLUMNS_PREF]: JSON.stringify(["type"]),
      [EXPLORER_DENSITY_PREF]: JSON.stringify("compact"),
      [EXPLORER_COLUMN_WIDTHS_PREF]: JSON.stringify({ name: 200, type: 120 }),
    };
    await saveExplorerViewPreferences(values, "Admin");

    expect(fetched).toHaveLength(3);
    const byName = Object.fromEntries(
      fetched.map((entry) => [String(entry.name), String(entry.value)]),
    );
    expect(JSON.parse(byName[EXPLORER_HIDDEN_COLUMNS_PREF])).toEqual(["type"]);
    expect(JSON.parse(byName[EXPLORER_DENSITY_PREF])).toBe("compact");
    expect(JSON.parse(byName[EXPLORER_COLUMN_WIDTHS_PREF])).toEqual({
      name: 200,
      type: 120,
    });
  });

  it("deleteExplorerViewPreference sends the root-wrapped key and treats 404 as cleared", async () => {
    const delSpy = vi.spyOn(client, "del").mockResolvedValueOnce({
      status: 200,
      message: "OK",
    });

    await deleteExplorerViewPreference(EXPLORER_DENSITY_PREF, "Admin");

    expect(delSpy).toHaveBeenCalledTimes(1);
    expect(delSpy.mock.calls[0][0]).toMatch(/\/preferences$/);
    expect(delSpy.mock.calls[0][1]).toBeUndefined();
    expect(delSpy.mock.calls[0][2]).toEqual({
      UserPreference: {
        name: EXPLORER_DENSITY_PREF,
        value: "",
        category: EXPLORER_VIEW_PREF_CATEGORY,
        context: EXPLORER_VIEW_PREF_CONTEXT,
        userName: "Admin",
      },
    });

    delSpy.mockRejectedValueOnce({ status: 404, statusText: "Not Found", body: null });
    await expect(
      deleteExplorerViewPreference(EXPLORER_DENSITY_PREF, "Admin"),
    ).resolves.toBeUndefined();

    delSpy.mockRejectedValueOnce({ status: 500, statusText: "Error", body: null });
    await expect(
      deleteExplorerViewPreference(EXPLORER_DENSITY_PREF, "Admin"),
    ).rejects.toMatchObject({ status: 500 });
  });

  it("clearExplorerViewPreferences attempts every key and reports failures", async () => {
    const delSpy = vi
      .spyOn(client, "del")
      .mockResolvedValueOnce({ status: 200 })
      .mockRejectedValueOnce({ status: 500, statusText: "Error", body: null })
      .mockResolvedValueOnce({ status: 200 });

    const result = await clearExplorerViewPreferences("Admin");

    expect(delSpy).toHaveBeenCalledTimes(3);
    expect(result).toEqual({ failed: 1 });
    expect(
      delSpy.mock.calls.map(
        (call) =>
          (call[2] as Record<string, Record<string, string>>).UserPreference.name,
      ),
    ).toEqual([...EXPLORER_VIEW_PREF_NAMES]);
  });

  it("save then load round-trips JSON values through the real client + fetch path", async () => {
    const stored = new Map<string, string>();
    const fetchMock = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        if (init?.method === "PUT") {
          const body = JSON.parse(String(init.body)) as {
            UserPreference: {
              name: string;
              value: string;
              category: string;
              context: string;
            };
          };
          stored.set(body.UserPreference.name, body.UserPreference.value);
          return jsonResponse(body);
        }
        if (url.endsWith("/preferences")) {
          return jsonResponse({
            UserPreferenceList: {
              UserPreference: [...stored.entries()].map(([name, value]) => ({
                name,
                value,
                category: EXPLORER_VIEW_PREF_CATEGORY,
                context: EXPLORER_VIEW_PREF_CONTEXT,
              })),
            },
          });
        }
        return jsonResponse({});
      },
    );
    vi.stubGlobal("fetch", fetchMock);

    const values = {
      [EXPLORER_HIDDEN_COLUMNS_PREF]: JSON.stringify(["type"]),
      [EXPLORER_DENSITY_PREF]: JSON.stringify("compact"),
      [EXPLORER_COLUMN_WIDTHS_PREF]: JSON.stringify({ name: 200 }),
    };
    await saveExplorerViewPreferences(values, "Admin");
    await expect(loadExplorerViewPreferences()).resolves.toEqual(values);
  });
});
