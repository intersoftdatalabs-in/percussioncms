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

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  copyDisplayFormat,
  renameDisplayFormat,
  wrapDisplayFormatCopyForWire,
  wrapDisplayFormatRenameForWire,
} from "../../../main/ts/api/developer/displayFormatsApi";
import {
  copySearch,
  wrapSearchCopyForWire,
} from "../../../main/ts/api/developer/searchesApi";
import {
  copyView,
  wrapViewCopyForWire,
} from "../../../main/ts/api/developer/viewsApi";
import { PATHS } from "../../../main/ts/api/paths";

describe("UI elements copy/rename API (#8548)", () => {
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

  it("wraps copy and rename bodies under their Jackson roots", () => {
    expect(wrapDisplayFormatCopyForWire({ name: " CopyFmt " })).toEqual({
      DisplayFormatCopy: { name: "CopyFmt" },
    });
    expect(wrapDisplayFormatRenameForWire({ name: "RenamedFmt" })).toEqual({
      DisplayFormatRename: { name: "RenamedFmt" },
    });
    expect(wrapSearchCopyForWire({ name: "CopySearch" })).toEqual({
      SearchCopy: { name: "CopySearch" },
    });
    expect(wrapViewCopyForWire({ name: "CopyView" })).toEqual({
      ViewCopy: { name: "CopyView" },
    });
  });

  it("POSTs DisplayFormatCopy to /displayformats/{name}/copy", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "CopyFmt", label: "Copy" }));
    const copied = await copyDisplayFormat("Default", "CopyFmt");
    expect(copied.name).toBe("CopyFmt");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.DISPLAY_FORMATS}/${encodeURIComponent("Default")}/copy`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      DisplayFormatCopy: { name: "CopyFmt" },
    });
  });

  it("POSTs DisplayFormatRename to /displayformats/{name}/rename", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "RenamedFmt" }));
    const renamed = await renameDisplayFormat("MyFmt", "RenamedFmt");
    expect(renamed.name).toBe("RenamedFmt");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.DISPLAY_FORMATS}/${encodeURIComponent("MyFmt")}/rename`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      DisplayFormatRename: { name: "RenamedFmt" },
    });
  });

  it("POSTs SearchCopy to /searches/{name}/copy", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "CopySearch" }));
    const copied = await copySearch("Default_Search", "CopySearch");
    expect(copied.name).toBe("CopySearch");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.SEARCHES}/${encodeURIComponent("Default_Search")}/copy`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      SearchCopy: { name: "CopySearch" },
    });
  });

  it("POSTs ViewCopy to /views/{name}/copy", async () => {
    fetchMock.mockResolvedValueOnce(jsonResponse({ name: "CopyView" }));
    const copied = await copyView("View_All", "CopyView");
    expect(copied.name).toBe("CopyView");
    const init = fetchMock.mock.calls[0][1] as RequestInit;
    expect(init.method).toBe("POST");
    expect(String(fetchMock.mock.calls[0][0])).toBe(
      `${PATHS.VIEWS}/${encodeURIComponent("View_All")}/copy`,
    );
    expect(JSON.parse(String(init.body))).toEqual({
      ViewCopy: { name: "CopyView" },
    });
  });

  it("surfaces 409 and 404 copy failures and rejects blank keys client-side", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "Search already exists: CopySearch" }, 409),
    );
    await expect(copySearch("Default_Search", "CopySearch")).rejects.toMatchObject({
      status: 409,
    });
    fetchMock.mockResolvedValueOnce(jsonResponse({ message: "View not found" }, 404));
    await expect(copyView("missing", "CopyView")).rejects.toMatchObject({ status: 404 });
    await expect(copySearch("  ", "CopySearch")).rejects.toThrow();
    await expect(copyView("", "CopyView")).rejects.toThrow();
  });
});
