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
  CONTENT_TYPE_FIELD_SET_ROOT,
  createContentTypeFieldSet,
  deleteContentTypeFieldSet,
  renameContentTypeFieldSet,
  unwrapContentTypeDetail,
  updateContentTypeFieldSet,
  wrapContentTypeFieldSetForWire,
} from "../../../../main/ts/api/developer/contentTypesApi";
import { normalizeContentTypeFieldSets } from "../../../../main/ts/api/developer/contentTypeLists";
import { PATHS } from "../../../../main/ts/api/paths";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

describe("content type child field-set API (#8545)", () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("wraps the body under ContentTypeFieldSet", () => {
    expect(wrapContentTypeFieldSetForWire({ name: "kid", label: "Kids" })).toEqual({
      [CONTENT_TYPE_FIELD_SET_ROOT]: { name: "kid", label: "Kids" },
    });
  });

  it("creates a child field set and normalizes the returned fieldSets", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ContentTypeDetail: {
          name: "percPage",
          childFieldSets: ["kid"],
          fieldSets: [{ name: "kid", label: "Kids:", repeatability: "oneOrMore", sequence: 0 }],
        },
      }),
    );
    const saved = await createContentTypeFieldSet("percPage", {
      name: "kid",
      label: "Kids",
      repeatability: "oneOrMore",
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain(`${PATHS.CONTENT_TYPES}/percPage/fieldSets`);
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      ContentTypeFieldSet: {
        name: "kid",
        label: "Kids",
        repeatability: "oneOrMore",
      },
    });
    expect(saved.fieldSets).toEqual([
      { name: "kid", label: "Kids:", repeatability: "oneOrMore", sequence: 0 },
    ]);
    expect(saved.childFieldSets).toEqual(["kid"]);
  });

  it("updates metadata at /fieldSets/{name}", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ContentTypeDetail: {
          name: "percPage",
          fieldSets: [
            {
              name: "kid",
              label: "Children:",
              errorLabel: "Children error",
              repeatability: "count",
              count: 2,
              sequence: 0,
            },
          ],
        },
      }),
    );
    const saved = await updateContentTypeFieldSet("percPage", "kid", {
      label: "Children",
      errorLabel: "Children error",
      repeatability: "count",
      count: 2,
    });
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain(`${PATHS.CONTENT_TYPES}/percPage/fieldSets/kid`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      ContentTypeFieldSet: {
        label: "Children",
        errorLabel: "Children error",
        repeatability: "count",
        count: 2,
      },
    });
    expect(saved.fieldSets?.[0]?.count).toBe(2);
  });

  it("renames at /fieldSets/{name}/name wrapped as ContentTypeFieldSet", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({
        ContentTypeDetail: {
          name: "percPage",
          fieldSets: [{ name: "kid2", label: "kid2:", sequence: 0 }],
        },
      }),
    );
    const saved = await renameContentTypeFieldSet("percPage", "kid", "kid2");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain(`${PATHS.CONTENT_TYPES}/percPage/fieldSets/kid/name`);
    expect(init.method).toBe("PUT");
    expect(JSON.parse(String(init.body))).toEqual({
      ContentTypeFieldSet: { name: "kid2" },
    });
    expect(saved.fieldSets?.[0]?.name).toBe("kid2");
  });

  it("deletes at /fieldSets/{name}", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 204 }));
    await deleteContentTypeFieldSet("percPage", "kid");
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(String(url)).toContain(`${PATHS.CONTENT_TYPES}/percPage/fieldSets/kid`);
    expect(init.method).toBe("DELETE");
  });

  it("surfaces 409 duplicate/lock and 400 invalid input", async () => {
    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "Child field set already exists: kid" }, 409),
    );
    await expect(
      createContentTypeFieldSet("percPage", { name: "kid" }),
    ).rejects.toMatchObject({ status: 409 });

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "Invalid repeatability: sometimes" }, 400),
    );
    await expect(
      updateContentTypeFieldSet("percPage", "kid", { repeatability: "sometimes" }),
    ).rejects.toMatchObject({ status: 400 });

    fetchMock.mockResolvedValueOnce(
      jsonResponse({ message: "Design lock required" }, 409),
    );
    await expect(deleteContentTypeFieldSet("percPage", "kid")).rejects.toMatchObject({
      status: 409,
    });
  });

  it("normalizes fieldSets envelopes and singleton rows", () => {
    expect(
      normalizeContentTypeFieldSets({
        ContentTypeFieldSet: { name: "only", label: "Only:", sequence: 0 },
      }),
    ).toEqual([{ name: "only", label: "Only:", sequence: 0 }]);
    expect(normalizeContentTypeFieldSets({ empty: true })).toEqual([]);
    expect(normalizeContentTypeFieldSets(null)).toEqual([]);
    const detail = unwrapContentTypeDetail({
      ContentTypeDetail: {
        name: "percPage",
        fieldSets: [{ name: "kid", repeatability: "zeroOrMore", sequence: 0 }],
      },
    });
    expect(detail.fieldSets).toEqual([
      { name: "kid", repeatability: "zeroOrMore", sequence: 0 },
    ]);
  });
});
