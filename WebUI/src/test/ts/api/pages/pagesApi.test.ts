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
import {
  fetchPageLayoutStyleOverrides,
  savePageLayoutStyleOverrides,
  unwrapPageLayoutStyleOverrides,
  unwrapPageRegion,
} from "../../../../main/ts/api/pages/pagesApi";
import { PATHS } from "../../../../main/ts/api/paths";
import * as client from "../../../../main/ts/api/client";

vi.mock("../../../../main/ts/api/client", async () => {
  const actual = await vi.importActual<typeof import("../../../../main/ts/api/client")>(
    "../../../../main/ts/api/client",
  );
  return {
    ...actual,
    get: vi.fn(),
    put: vi.fn(),
  };
});

const overridesPath = `${PATHS.PAGES}/42/layout-style-overrides`;

describe("pagesApi PageLayoutStyleOverrides unwrap (#9052 scoped contract)", () => {
  it("unwraps a camel-case override payload with regions, widgets, and head", () => {
    const overrides = unwrapPageLayoutStyleOverrides({
      id: "42",
      name: "Home",
      siteName: "SiteA",
      folderPath: "/About/",
      templateName: "Generic",
      head: '<meta name="generator" content="perc"><style data-perc-page-css-override>.a{}</style>',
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
    expect(overrides.id).toBe("42");
    expect(overrides.siteName).toBe("SiteA");
    expect(overrides.folderPath).toBe("/About/");
    expect(overrides.templateName).toBe("Generic");
    expect(overrides.head).toContain("data-perc-page-css-override");
    expect(overrides.body).toHaveLength(2);
    expect(overrides.body[0]).toMatchObject({
      name: "Header",
      type: "TEMPLATE",
      editable: false,
    });
    expect(overrides.body[0]?.widgets[0]).toMatchObject({
      id: "w1",
      name: "Nav",
      editable: false,
      scope: "shared",
    });
  });

  it("unwraps capitalized variants and wrappers identically", () => {
    const overrides = unwrapPageLayoutStyleOverrides({
      PageLayoutStyleOverrides: {
        Id: "42",
        Name: "Home",
        SiteName: "SiteA",
        FolderPath: "",
        TemplateName: "Generic",
        Head: "h",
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
    expect(overrides.name).toBe("Home");
    expect(overrides.head).toBe("h");
    expect(overrides.body[0]).toMatchObject({ name: "Main", editable: true });
    expect(overrides.body[0]?.widgets[0]).toMatchObject({ id: "w9", editable: true });
    // No capitalized duplicates ride along on save.
    expect(overrides).not.toHaveProperty("Name");
    expect(overrides.body[0]).not.toHaveProperty("Widgets");
  });

  it("defaults missing body/head to empty values", () => {
    const overrides = unwrapPageLayoutStyleOverrides({ name: "Home" });
    expect(overrides.body).toEqual([]);
    expect(overrides.head).toBe("");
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

describe("pagesApi scoped layout-style-overrides client (#9052)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it("GETs /pages/{id}/layout-style-overrides and unwraps the payload", async () => {
    vi.mocked(client.get).mockResolvedValue({
      id: "42",
      templateName: "Generic",
      head: "<style data-perc-page-css-override>.a{}</style>",
      body: [{ name: "Main", type: "PAGE", editable: true, widgets: [] }],
    });
    const out = await fetchPageLayoutStyleOverrides(42);
    expect(client.get).toHaveBeenCalledWith(overridesPath);
    expect(out.templateName).toBe("Generic");
    expect(out.head).toContain(".a{}");
    expect(out.body[0]?.name).toBe("Main");
  });

  it("PUTs only body regions when saving layout overrides", async () => {
    const body = [{ name: "Main", type: "PAGE", editable: true, widgets: [] }];
    vi.mocked(client.put).mockResolvedValue({
      id: "42",
      head: "<meta>",
      body,
    });
    const out = await savePageLayoutStyleOverrides(42, { body });
    expect(client.put).toHaveBeenCalledWith(overridesPath, { body });
    expect(out.body).toEqual(body);
    expect(out.head).toBe("<meta>");
  });

  it("PUTs only head when saving style overrides, including clearing head", async () => {
    vi.mocked(client.put).mockResolvedValue({
      id: "42",
      head: "",
      body: [],
    });
    const out = await savePageLayoutStyleOverrides("42", { head: "" });
    expect(client.put).toHaveBeenCalledWith(overridesPath, { head: "" });
    expect(out.head).toBe("");
  });
});
