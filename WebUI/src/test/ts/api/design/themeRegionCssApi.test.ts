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

import { beforeEach, describe, expect, it, vi } from "vitest";
import * as client from "../../../../main/ts/api/client";
import {
  buildRegionCssRuleCss,
  clearRegionCssCache,
  deleteRegionCss,
  escapeRegionIdForCss,
  getRegionCss,
  isSafeRegionId,
  isValidCssPropertyName,
  isValidCssPropertyDeclaration,
  isValidCssPropertyValue,
  mergeRegionCss,
  nonBlankRegionCssProperties,
  parseRegionCssPayload,
  prepareRegionCssForEdit,
  saveRegionCss,
  validateRegionCssProperties,
} from "../../../../main/ts/api/design/themeRegionCssApi";
import { PATHS } from "../../../../main/ts/api/paths";

vi.mock("../../../../main/ts/api/client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../main/ts/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
    post: vi.fn(),
    del: vi.fn(),
  };
});

const get = client.get as ReturnType<typeof vi.fn>;
const post = client.post as ReturnType<typeof vi.fn>;
const del = client.del as ReturnType<typeof vi.fn>;

describe("themeRegionCssApi (#9801)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue({});
    post.mockResolvedValue(undefined);
    del.mockResolvedValue(undefined);
  });

  it("prepareForEdit posts with no body and encoded path segments", async () => {
    await prepareRegionCssForEdit("theme one", "tpl/name");
    expect(post).toHaveBeenCalledTimes(1);
    const [url, body] = post.mock.calls[0];
    expect(url).toBe(
      `${PATHS.THEME_REGION_CSS_PREPARE_FOR_EDIT}/theme%20one/tpl%2Fname`,
    );
    expect(body).toBeUndefined();
  });

  it("getRegionCss encodes all segments and parses root-wrapped payloads", async () => {
    get.mockResolvedValue({
      RegionCSS: {
        outerRegionName: "container",
        regionName: "content",
        properties: {
          property: { name: "color", value: "red" },
        },
      },
    });
    const rule = await getRegionCss("perc-default", "tpl", "container", "content");
    expect(get.mock.calls[0][0]).toBe(
      `${PATHS.THEME_REGION_CSS}/perc-default/tpl/container/content`,
    );
    expect(rule).toEqual({
      outerRegionName: "container",
      regionName: "content",
      properties: [{ name: "color", value: "red" }],
    });
  });

  it("falls back to requested region identity when the payload is empty", () => {
    const rule = parseRegionCssPayload(
      { RegionCSS: { properties: [] } },
      "container",
      "header",
    );
    expect(rule).toEqual({
      outerRegionName: "container",
      regionName: "header",
      properties: [],
    });
    expect(
      parseRegionCssPayload({ properties: null }, "outer", "inner").properties,
    ).toEqual([]);
  });

  it("parses array, single-object, and CXF-wrapped property lists", () => {
    const rows = parseRegionCssPayload(
      {
        RegionCSS: {
          properties: {
            property: [
              { name: "color", value: " red " },
              { name: " ", value: "ignored" },
              { name: "margin", value: "0" },
            ],
          },
        },
      },
      "outer",
      "inner",
    ).properties;
    expect(rows).toEqual([
      { name: "color", value: "red" },
      { name: "margin", value: "0" },
    ]);
    expect(
      parseRegionCssPayload(
        { properties: [{ name: "padding", value: "2px" }] },
        "outer",
        "inner",
      ).properties,
    ).toEqual([{ name: "padding", value: "2px" }]);
  });

  it("saveRegionCss posts the RegionCSS envelope", async () => {
    await saveRegionCss("theme", "tpl", {
      outerRegionName: "container",
      regionName: "content",
      properties: [{ name: "color", value: " blue " }],
    });
    expect(post).toHaveBeenCalledWith(
      `${PATHS.THEME_REGION_CSS}/theme/tpl`,
      {
        RegionCSS: {
          properties: [{ name: "color", value: "blue" }],
          regionName: "content",
          outerRegionName: "container",
        },
      },
    );
  });

  it("rejects unsafe region ids before issuing requests", async () => {
    await expect(
      getRegionCss("theme", "tpl", "../outer", "inner"),
    ).rejects.toThrow(/Invalid outer region id/);
    await expect(
      saveRegionCss("theme", "tpl", {
        outerRegionName: "container",
        regionName: "bad id",
        properties: [],
      }),
    ).rejects.toThrow(/Invalid region id/);
    await expect(deleteRegionCss("theme", "tpl", "container", "")).rejects.toThrow(
      /Invalid region id/,
    );
    expect(get).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
    expect(del).not.toHaveBeenCalled();
  });

  it("deleteRegionCss and clearRegionCssCache issue DELETE requests", async () => {
    await deleteRegionCss("theme", "tpl", "container", "content");
    expect(del.mock.calls[0][0]).toBe(
      `${PATHS.THEME_REGION_CSS}/theme/tpl/container/content`,
    );
    await clearRegionCssCache("theme", "tpl");
    expect(del.mock.calls[1][0]).toBe(
      `${PATHS.THEME_REGION_CSS_CLEAR_CACHE}/theme/tpl`,
    );
  });

  it("mergeRegionCss posts the deleted-region envelope (or null list)", async () => {
    await mergeRegionCss("theme", "tpl-1", []);
    expect(post.mock.calls[0][0]).toBe(
      `${PATHS.THEME_REGION_CSS_MERGE}/theme/tpl-1`,
    );
    expect(post.mock.calls[0][1]).toEqual({ RegionCssList: null });

    await mergeRegionCss("theme", "tpl-1", [
      { outerRegionName: "container", regionName: "content" },
    ]);
    expect(post.mock.calls[1][1]).toEqual({
      RegionCssList: {
        regions: [
          {
            properties: [],
            regionName: "content",
            outerRegionName: "container",
          },
        ],
      },
    });
  });

  it("validates region ids, property names and values", () => {
    expect(isSafeRegionId("new.name")).toBe(true);
    expect(isSafeRegionId("1bad")).toBe(false);
    expect(isValidCssPropertyName("--brand-color")).toBe(true);
    expect(isValidCssPropertyName("background-color")).toBe(true);
    expect(isValidCssPropertyName("color: red; }")).toBe(false);
    expect(isValidCssPropertyValue("0 1px 2px rgb(0, 0, 0)")).toBe(true);
    expect(isValidCssPropertyValue("red; } body { display:none")).toBe(false);
    expect(isValidCssPropertyValue("url(</style>)")).toBe(false);
    expect(isValidCssPropertyValue("url(javascript:alert(1))")).toBe(false);
    expect(isValidCssPropertyValue("expression(alert(1))")).toBe(false);
    expect(isValidCssPropertyValue("   ")).toBe(false);
    expect(isValidCssPropertyDeclaration("color", "red")).toBe(true);
    expect(
      isValidCssPropertyDeclaration("behavior", "url(example.htc)"),
    ).toBe(false);
    expect(
      isValidCssPropertyDeclaration("-moz-binding", "url(example.xml)"),
    ).toBe(false);
  });

  it("validateRegionCssProperties ignores blank rows and reports row issues", () => {
    expect(
      validateRegionCssProperties("outer", "inner", [
        { name: "", value: "" },
        { name: "color", value: "red" },
      ]),
    ).toBeNull();
    expect(
      validateRegionCssProperties("outer", "inner", [
        { name: "color", value: "red" },
        { name: "bad name", value: "blue" },
      ]),
    ).toEqual({ code: "property-name", index: 1 });
    expect(
      validateRegionCssProperties("outer", "inner", [
        { name: "color", value: "red; }" },
      ]),
    ).toEqual({ code: "property-value", index: 0 });
    expect(
      validateRegionCssProperties("outer", "inner", [
        { name: "behavior", value: "url(example.htc)" },
      ]),
    ).toEqual({ code: "property-value", index: 0 });
    expect(validateRegionCssProperties("../bad", "inner", [])).toEqual({
      code: "region-id",
    });
    expect(
      nonBlankRegionCssProperties([
        { name: " ", value: " " },
        { name: "color", value: " red " },
      ]),
    ).toEqual([{ name: "color", value: "red" }]);
  });

  it("escapeRegionIdForCss escapes backslashes before dots (CodeQL 2160)", () => {
    // Valid (safe) ids: behaviour unchanged — dots escaped, rest untouched.
    expect(escapeRegionIdForCss("new.name")).toBe("new\\.name");
    expect(escapeRegionIdForCss("a-b_c1")).toBe("a-b_c1");
    expect(escapeRegionIdForCss("container")).toBe("container");
    // A pre-existing backslash must not hijack the dot escape: a\.b is the
    // id `a\.b`, so both the backslash and the dot need escaping.
    expect(escapeRegionIdForCss("a\\.b")).toBe("a\\\\\\.b");
    expect(escapeRegionIdForCss("a\\")).toBe("a\\\\");
    expect(escapeRegionIdForCss("\\")).toBe("\\\\");
    // Callers gate on isSafeRegionId, so backslash ids never render a rule.
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "a\\.b",
        regionName: "inner",
        properties: [{ name: "color", value: "red" }],
      }),
    ).toBe("");
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "outer",
        regionName: "a\\b",
        properties: [{ name: "color", value: "red" }],
      }),
    ).toBe("");
  });

  it("buildRegionCssRuleCss mirrors the backend selector escaping", () => {
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "new.outer",
        regionName: "new.inner",
        properties: [{ name: "color", value: "red" }],
      }),
    ).toBe(
      "#new\\.outer.perc-region #new\\.inner.perc-region {\n   color: red;\n}\n",
    );
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "container",
        regionName: "container",
        properties: [{ name: "margin", value: "0" }],
      }),
    ).toBe("#container.perc-region {\n   margin: 0;\n}\n");
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "container",
        regionName: "content",
        properties: [
          { name: "color", value: "red" },
          { name: "bad name", value: "blue" },
          { name: "background", value: "red; }" },
        ],
      }),
    ).toBe(
      "#container.perc-region #content.perc-region {\n   color: red;\n}\n",
    );
    expect(
      buildRegionCssRuleCss({
        outerRegionName: "container",
        regionName: "content",
        properties: [],
      }),
    ).toBe("");
  });
});
