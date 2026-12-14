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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  renameSearch,
  wrapSearchRenameForWire,
} from "../../../main/ts/api/developer/searchesApi";
import { PATHS } from "../../../main/ts/api/paths";
import {
  renameView,
  wrapViewRenameForWire,
} from "../../../main/ts/api/developer/viewsApi";

describe("search/view rename API (#8125)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  function jsonResponse(body: unknown, status = 200): Response {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  it("wraps the search rename body under SearchRename", () => {
    expect(wrapSearchRenameForWire({ name: "Renamed" })).toEqual({
      SearchRename: { name: "Renamed" },
    });
  });

  it("wraps the view rename body under ViewRename", () => {
    expect(wrapViewRenameForWire({ name: "Renamed" })).toEqual({
      ViewRename: { name: "Renamed" },
    });
  });

  it("POSTs SearchRename to /searches/{name}/rename", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "Renamed" }));
    const renamed = await renameSearch("MySearch", { name: "Renamed" });
    expect(renamed.name).toBe("Renamed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.SEARCHES}/${encodeURIComponent("MySearch")}/rename`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      SearchRename: { name: "Renamed" },
    });
  });

  it("POSTs ViewRename to /views/{name}/rename", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "Renamed" }));
    const renamed = await renameView("MyView", { name: "Renamed" });
    expect(renamed.name).toBe("Renamed");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.VIEWS}/${encodeURIComponent("MyView")}/rename`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      ViewRename: { name: "Renamed" },
    });
  });

  it("rejects blank keys client-side without a network call", async () => {
    await expect(renameSearch("  ", { name: "Renamed" })).rejects.toThrow();
    await expect(renameView("", { name: "Renamed" })).rejects.toThrow();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
