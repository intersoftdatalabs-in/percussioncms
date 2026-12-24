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

import { describe, expect, it } from "vitest";
import {
  pagePathForSave,
  unwrapPage,
  unwrapPageRegion,
} from "../../../../main/ts/api/pages/pagesApi";

describe("pagesApi unwrap (#8967 G3 contract)", () => {
  it("unwraps a camel-case Page with regions, widgets, and code", () => {
    const page = unwrapPage({
      id: "42",
      name: "Home",
      siteName: "SiteA",
      folderPath: "/About/",
      templateName: "Generic",
      seo: { browserTitle: "Welcome" },
      code: { head: "<style>.a{}</style>", afterStart: "", beforeClose: "" },
      body: [
        {
          name: "Header",
          type: "TEMPLATE",
          editable: false,
          widgets: [
            { id: "w1", name: "Nav", type: "nav", editable: false, scope: "shared" },
          ],
        },
        { name: "Main", type: "PAGE", editable: true, widgets: [] },
      ],
    });
    expect(page.id).toBe("42");
    expect(page.siteName).toBe("SiteA");
    expect(page.code?.head).toContain(".a{}");
    expect(page.body).toHaveLength(2);
    expect(page.body?.[0]).toMatchObject({
      name: "Header",
      type: "TEMPLATE",
      editable: false,
    });
    expect(page.body?.[0]?.widgets[0]).toMatchObject({
      id: "w1",
      name: "Nav",
      editable: false,
      scope: "shared",
    });
    // Unmodeled fields survive for the lossless full-page PUT.
    expect(page.seo).toEqual({ browserTitle: "Welcome" });
  });

  it("unwraps capitalized variants and wrappers identically", () => {
    const page = unwrapPage({
      Page: {
        Id: "42",
        Name: "Home",
        SiteName: "SiteA",
        FolderPath: "",
        TemplateName: "Generic",
        Code: { Head: "h", AfterStart: "a", BeforeClose: "b" },
        Body: [
          {
            Region: {
              Name: "Main",
              Type: "PAGE",
              Editable: true,
              Widgets: [{ Widget: { Id: "w9", Name: "Hero", Editable: true } }],
            },
          },
        ],
      },
    });
    expect(page.name).toBe("Home");
    expect(page.code).toMatchObject({ head: "h", afterStart: "a" });
    expect(page.body?.[0]).toMatchObject({ name: "Main", editable: true });
    expect(page.body?.[0]?.widgets[0]).toMatchObject({ id: "w9", editable: true });
    // No capitalized duplicates ride along on save.
    expect(page).not.toHaveProperty("Name");
    expect(page.body?.[0]).not.toHaveProperty("Widgets");
  });

  it("defaults missing body/widgets to empty lists and missing editable to undefined", () => {
    const page = unwrapPage({ name: "Home" });
    expect(page.body).toEqual([]);
    const region = unwrapPageRegion({ name: "Main" });
    expect(region.widgets).toEqual([]);
    expect(region.editable).toBeUndefined();
  });

  it("preserves widget asset payloads verbatim", () => {
    const region = unwrapPageRegion({
      name: "Main",
      editable: true,
      widgets: [{ id: "w1", name: "Hero", asset: { id: "99", fields: [] } }],
    });
    expect(region.widgets[0]?.asset).toEqual({ id: "99", fields: [] });
  });
});

describe("pagesApi pagePathForSave", () => {
  it("joins site, folder segments, and name with encoded URL segments", () => {
    expect(
      pagePathForSave({ siteName: "SiteA", folderPath: "/About/Team/", name: "Home" }),
    ).toBe("SiteA/About/Team/Home");
    expect(
      pagePathForSave({ siteName: "My Site", folderPath: "", name: "Home Page" }),
    ).toBe("My%20Site/Home%20Page");
  });

  it("refuses pages without site/name identity", () => {
    expect(pagePathForSave({ name: "Home" })).toBeNull();
    expect(pagePathForSave({ siteName: "SiteA" })).toBeNull();
    expect(pagePathForSave({ siteName: " ", name: " " })).toBeNull();
  });
});
