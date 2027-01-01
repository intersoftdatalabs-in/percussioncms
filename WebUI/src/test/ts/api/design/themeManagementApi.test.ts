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
  createTheme,
  deleteTheme,
  isValidThemeName,
  listRichTextCustomStyles,
  listThemes,
  loadThemeCss,
  parseThemeCreatePayload,
  parseThemeCssPayload,
  validateThemeName,
} from "../../../../main/ts/api/design/themeManagementApi";
import { PATHS } from "../../../../main/ts/api/paths";

vi.mock("../../../../main/ts/api/client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../main/ts/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
    del: vi.fn(),
  };
});

const get = client.get as ReturnType<typeof vi.fn>;
const del = client.del as ReturnType<typeof vi.fn>;

describe("themeManagementApi (#9822)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    get.mockResolvedValue(undefined);
    del.mockResolvedValue(undefined);
  });

  describe("theme name validation mirrors the server path guard", () => {
    it("rejects blank names", () => {
      expect(validateThemeName("")).toBe("required");
      expect(validateThemeName("   ")).toBe("required");
      expect(validateThemeName(null)).toBe("required");
      expect(isValidThemeName("perc-default")).toBe(true);
    });

    it("rejects separators, traversal segments, and control characters", () => {
      expect(validateThemeName("a/b")).toBe("separator");
      expect(validateThemeName("a\\b")).toBe("separator");
      expect(validateThemeName("..")).toBe("traversal");
      expect(validateThemeName(".")).toBe("traversal");
      expect(validateThemeName("theme..copy")).toBe("traversal");
      expect(validateThemeName("bad\u0000name")).toBe("control");
      expect(validateThemeName("bad\nname")).toBe("control");
      expect(isValidThemeName("perc-theme_2.v1")).toBe(true);
    });
  });

  describe("listThemes", () => {
    it("lists JSON theme summary rows from an array", async () => {
      get.mockResolvedValue([
        { name: "perc-default", cssFilePath: "perc-default/perc.css" },
        { name: "perc-alt", thumbUrl: "/thumb/alt.png" },
      ]);
      const rows = await listThemes();
      expect(get).toHaveBeenCalledWith(PATHS.THEME_SUMMARY_ALL);
      expect(rows).toEqual([
        { name: "perc-default", cssFilePath: "perc-default/perc.css" },
        { name: "perc-alt", thumbUrl: "/thumb/alt.png" },
      ]);
    });

    it("unwraps root envelopes, drops placeholders, and dedupes names", async () => {
      get.mockResolvedValue({
        ThemeSummary: [
          { name: "one", cssFilePath: "one/one.css" },
          { name: "one", cssFilePath: "duplicate/ignored.css" },
          { name: "" },
          { name: "two" },
        ],
      });
      const rows = await listThemes();
      expect(rows).toEqual([
        { name: "one", cssFilePath: "one/one.css" },
        { name: "two" },
      ]);

      get.mockResolvedValue({ empty: true, size: 0 });
      expect(await listThemes()).toEqual([]);
    });

    it("parses XML theme summaries (legacy XML fallback)", async () => {
      get.mockResolvedValue(
        "<ThemeSummarys>" +
          "<ThemeSummary><name>t1</name><cssFilePath>t1/t1.css</cssFilePath></ThemeSummary>" +
          "<ThemeSummary><name>t2</name><regionCssFilePath>t2/perc/perc_region.css</regionCssFilePath></ThemeSummary>" +
          "</ThemeSummarys>",
      );
      const rows = await listThemes();
      expect(rows).toEqual([
        { name: "t1", cssFilePath: "t1/t1.css" },
        { name: "t2", regionCssFilePath: "t2/perc/perc_region.css" },
      ]);
    });
  });

  describe("loadThemeCss", () => {
    it("GETs the theme CSS path with an encoded segment and parses root-wrapped JSON", async () => {
      get.mockResolvedValue({
        ThemeCSS: { theme: "theme one", CSS: "body { color: red; }" },
      });
      const doc = await loadThemeCss("theme one");
      expect(get).toHaveBeenCalledWith(
        `${PATHS.THEME_CSS}/theme%20one`,
      );
      expect(doc).toEqual({
        theme: "theme one",
        css: "body { color: red; }",
      });
    });

    it("parses unwrapped JSON and XML ThemeCSS payloads", () => {
      expect(
        parseThemeCssPayload({ theme: "t1", css: ".a{}" }, "fallback"),
      ).toEqual({ theme: "t1", css: ".a{}" });
      expect(
        parseThemeCssPayload(
          "<ThemeCSS><theme>t3</theme><CSS>p { margin: 0; }</CSS></ThemeCSS>",
          "fallback",
        ),
      ).toEqual({ theme: "t3", css: "p { margin: 0; }" });
      expect(parseThemeCssPayload(null, "fallback")).toEqual({
        theme: "fallback",
        css: "",
      });
    });

    it("rejects invalid theme names without calling the API", async () => {
      await expect(loadThemeCss("../escape")).rejects.toThrow(
        "Invalid theme name",
      );
      await expect(loadThemeCss("")).rejects.toThrow("Theme name is required");
      expect(get).not.toHaveBeenCalled();
    });
  });

  describe("createTheme (legacy GET contract)", () => {
    it("creates from an existing theme with GET /theme/create/{new}/{existing}", async () => {
      get.mockResolvedValue({
        name: "copy",
        cssFilePath: "copy/copy.css",
        thumbUrl: "/thumb/copy.png",
      });
      const created = await createTheme("copy", "orig");
      expect(get).toHaveBeenCalledWith(
        `${PATHS.THEME_CREATE}/copy/orig`,
      );
      expect(created).toEqual({
        name: "copy",
        cssFilePath: "copy/copy.css",
        thumbUrl: "/thumb/copy.png",
      });
    });

    it("creates from the default theme with GET /theme/create/{new}", async () => {
      get.mockResolvedValue(undefined);
      const created = await createTheme("fresh");
      expect(get).toHaveBeenCalledWith(`${PATHS.THEME_CREATE}/fresh`);
      expect(created).toEqual({ name: "fresh" });
    });

    it("encodes both segments and ignores a blank existing theme", async () => {
      await createTheme("new theme", "  ");
      expect(get).toHaveBeenCalledWith(
        `${PATHS.THEME_CREATE}/new%20theme`,
      );

      get.mockClear();
      await createTheme("new theme", "old theme");
      expect(get).toHaveBeenCalledWith(
        `${PATHS.THEME_CREATE}/new%20theme/old%20theme`,
      );
    });

    it("parses XML create responses and rejects invalid names", async () => {
      expect(
        parseThemeCreatePayload(
          "<ThemeSummary><name>copyXml</name><cssFilePath>copyXml/copyXml.css</cssFilePath></ThemeSummary>",
          "fallback",
        ),
      ).toEqual({ name: "copyXml", cssFilePath: "copyXml/copyXml.css" });

      await expect(createTheme("bad/name", "orig")).rejects.toThrow(
        "Invalid theme name",
      );
      await expect(createTheme("new", "bad/name")).rejects.toThrow(
        "Invalid theme name",
      );
      expect(get).not.toHaveBeenCalled();
    });
  });

  describe("deleteTheme", () => {
    it("DELETEs the theme path with an encoded segment", async () => {
      await deleteTheme("old theme");
      expect(del).toHaveBeenCalledWith(`${PATHS.THEME_DELETE}/old%20theme`);
    });

    it("rejects invalid names without calling the API", async () => {
      await expect(deleteTheme("..")).rejects.toThrow("Invalid theme name");
      expect(del).not.toHaveBeenCalled();
    });
  });

  describe("listRichTextCustomStyles", () => {
    it("lists JSON styles from an array and a root envelope", async () => {
      get.mockResolvedValue([
        { className: "perc-body-text-1", classLabel: "Body text 1" },
      ]);
      expect(await listRichTextCustomStyles()).toEqual([
        { className: "perc-body-text-1", classLabel: "Body text 1" },
      ]);
      expect(get).toHaveBeenCalledWith(PATHS.THEME_CUSTOM_STYLES);

      get.mockResolvedValue({
        RichTextCustomStyle: [
          { className: "perc-box-1", classLabel: "Box 1" },
          { className: " ", classLabel: " " },
        ],
      });
      expect(await listRichTextCustomStyles()).toEqual([
        { className: "perc-box-1", classLabel: "Box 1" },
      ]);
    });

    it("parses XML rich-text styles", async () => {
      get.mockResolvedValue(
        "<RichTextCustomStyles>" +
          "<RichTextCustomStyle><className>c1</className><classLabel>Label 1</classLabel></RichTextCustomStyle>" +
          "</RichTextCustomStyles>",
      );
      expect(await listRichTextCustomStyles()).toEqual([
        { className: "c1", classLabel: "Label 1" },
      ]);
    });
  });
});
