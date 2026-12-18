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
  listLayoutThemes,
  listLayoutWidgets,
  listPageTemplates,
  loadPageTemplateLayout,
  parsePageTemplateXml,
  parseThemeSummaryXml,
  savePageTemplateLayout,
  serializePageTemplateXml,
} from "../../../../main/ts/api/design/pageTemplateLayoutApi";
import { PATHS } from "../../../../main/ts/api/paths";
import { addWidget, updateRegionCssClass } from "../../../../main/ts/design/pageTemplateLayoutModel";
import { SAMPLE_TEMPLATE_XML } from "../../design/pageTemplateLayoutFixture";

vi.mock("../../../../main/ts/api/client", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../../main/ts/api/client")>();
  return {
    ...actual,
    get: vi.fn(),
    postText: vi.fn(),
  };
});

const get = client.get as ReturnType<typeof vi.fn>;
const postText = client.postText as ReturnType<typeof vi.fn>;

describe("CM1 page template layout XML codec (#8395)", () => {
  it("parses template fields, region tree, region widgets, and properties", () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    expect(layout.id).toBe("1-101-7");
    expect(layout.name).toBe("sample.layout");
    expect(layout.label).toBe("Sample Layout");
    expect(layout.theme).toBe("perc-default");
    expect(layout.cssOverride).toBe(".sample { color: red; }");
    expect(layout.readOnly).toBe(false);
    expect(layout.rootRegion.regionId).toBe("percRoot");

    const containers = layout.rootRegion.children.filter(
      (child) => child.kind === "region",
    );
    expect(containers).toHaveLength(1);
    const container =
      containers[0].kind === "region" ? containers[0].region : null;
    expect(container?.regionId).toBe("container");
    expect(container?.cssClass).toBe("container-class");
    const contentChild = container?.children.find(
      (child) => child.kind === "region",
    );
    const content =
      contentChild?.kind === "region" ? contentChild.region : null;
    expect(content?.regionId).toBe("content");
    expect(content?.cssClass).toBe("content-class");
    expect(content?.children[0]).toEqual({
      kind: "code",
      templateCode: '#region("content","","","","")',
    });

    expect(layout.regionWidgets).toHaveLength(1);
    const association = layout.regionWidgets[0];
    expect(association?.regionId).toBe("content");
    expect(association?.widgets).toHaveLength(2);
    const hero = association?.widgets[0];
    expect(hero?.id).toBe("957627309");
    expect(hero?.definitionId).toBe("percWidgetOne");
    expect(hero?.name).toBe("Hero");
    expect(hero?.description).toBe("Primary widget");
    expect(hero?.properties).toEqual([
      { name: "title", valueJson: '{"text":"Hello"}' },
      { name: "count", valueJson: "3" },
    ]);
    expect(hero?.cssProperties).toEqual([
      { name: "bg", valueJson: '"#fff"' },
    ]);
  });

  it("rejects malformed XML and non-Template roots", () => {
    expect(() => parsePageTemplateXml("")).toThrow(/empty XML/i);
    expect(() => parsePageTemplateXml("<Template><id>1</Template>")).toThrow(
      /invalid XML/i,
    );
    expect(() => parsePageTemplateXml("<NotTemplate/>")).toThrow(/<Template>/);
  });

  it("serializes edits losslessly and re-parses them", () => {
    const original = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    let edited = updateRegionCssClass(original, [1, 0], "content-updated");
    edited = { ...edited, theme: "perc-alt", cssOverride: ".edited {}" };
    edited = addWidget(edited, "content", "percWidgetThree");
    const xml = serializePageTemplateXml(edited);
    expect(xml).toContain("<theme>perc-alt</theme>");
    expect(xml).toContain("<cssOverride>.edited {}</cssOverride>");
    expect(xml).toContain("preserved-head");
    expect(xml).toContain('&lt;meta name="x" content="keep"&gt;');

    const reparsed = parsePageTemplateXml(xml);
    expect(reparsed.theme).toBe("perc-alt");
    expect(reparsed.cssOverride).toBe(".edited {}");
    expect(reparsed.regionWidgets[0]?.widgets).toHaveLength(3);
    expect(reparsed.regionWidgets[0]?.widgets[2]?.definitionId).toBe(
      "percWidgetThree",
    );
    const container = reparsed.rootRegion.children.find(
      (child) => child.kind === "region",
    );
    const content =
      container?.kind === "region"
        ? container.region.children.find((c) => c.kind === "region")
        : null;
    expect(content?.kind === "region" ? content.region.cssClass : "").toBe(
      "content-updated",
    );
  });

  it("serializes an empty association list after removing all widgets", () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    const cleared = {
      ...layout,
      regionWidgets: [],
    };
    const xml = serializePageTemplateXml(cleared);
    expect(parsePageTemplateXml(xml).regionWidgets).toEqual([]);
  });
});

describe("parseThemeSummaryXml", () => {
  it("parses unique theme names and paths from XML", () => {
    const xml =
      "<ThemeSummarys>" +
      '<ThemeSummary><name>perc-default</name><cssFilePath>a.css</cssFilePath><thumbUrl>/t.png</thumbUrl></ThemeSummary>' +
      "<ThemeSummary><name>perc-alt</name></ThemeSummary>" +
      "<ThemeSummary><name>perc-default</name></ThemeSummary>" +
      "<ThemeSummary><name></name></ThemeSummary>" +
      "</ThemeSummarys>";
    expect(parseThemeSummaryXml(xml)).toEqual([
      { name: "perc-default", cssFilePath: "a.css", thumbUrl: "/t.png" },
      { name: "perc-alt", cssFilePath: undefined, thumbUrl: undefined },
    ]);
  });
});

describe("pageTemplateLayoutApi", () => {
  beforeEach(() => {
    get.mockReset();
    postText.mockReset();
  });

  it("listPageTemplates unwraps TemplateSummary envelope and normalizes rows", async () => {
    get.mockResolvedValue({
      TemplateSummary: [
        {
          id: "1-101-7",
          name: "site.layout",
          label: "Site Layout",
          description: "desc",
          readOnly: false,
        },
        { id: "1-101-8", name: "perc.base", templateLabel: "Base", readOnly: true },
        { name: "missing-id" },
        { empty: false },
      ],
    });
    const rows = await listPageTemplates();
    expect(get).toHaveBeenCalledWith(PATHS.PAGE_TEMPLATES);
    expect(rows).toEqual([
      {
        id: "1-101-7",
        name: "site.layout",
        label: "Site Layout",
        description: "desc",
        readOnly: false,
      },
      {
        id: "1-101-8",
        name: "perc.base",
        label: "Base",
        description: undefined,
        readOnly: true,
      },
    ]);
  });

  it("loadPageTemplateLayout requests XML and parses", async () => {
    get.mockResolvedValue(SAMPLE_TEMPLATE_XML);
    const layout = await loadPageTemplateLayout("1-101-7");
    expect(get).toHaveBeenCalledWith(
      `${PATHS.TEMPLATE_LOAD}/${encodeURIComponent("1-101-7")}`,
      { Accept: "application/xml" },
    );
    expect(layout.name).toBe("sample.layout");
  });

  it("preserves the requested id when GET XML omits <id>", async () => {
    get.mockResolvedValue(
      SAMPLE_TEMPLATE_XML.replace(/<id>.*<\/id>\s*/, ""),
    );
    const layout = await loadPageTemplateLayout("16777215-101-10031");
    expect(layout.id).toBe("16777215-101-10031");
    const xml = serializePageTemplateXml(layout);
    expect(xml).toContain("<id>16777215-101-10031</id>");
  });

  it("loadPageTemplateLayout rejects non-XML payloads", async () => {
    get.mockResolvedValue({ Template: { id: "1" } });
    await expect(loadPageTemplateLayout("1")).rejects.toThrow(/did not return XML/i);
  });

  it("savePageTemplateLayout posts XML and parses the server response", async () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    const changed = { ...layout, theme: "perc-saved" };
    postText.mockImplementation(async (_url, body: string) =>
      body.replace("<theme>perc-default</theme>", "<theme>perc-saved</theme>").replace(
        "<id>957627309</id>",
        "<id>957627309</id>",
      ),
    );
    const saved = await savePageTemplateLayout(changed);
    expect(postText).toHaveBeenCalledWith(
      PATHS.PAGE_TEMPLATE_SAVE,
      expect.stringContaining("<theme>perc-saved</theme>"),
      {
        "Content-Type": "application/xml",
        Accept: "application/xml",
      },
    );
    expect(saved.theme).toBe("perc-saved");
  });

  it("savePageTemplateLayout rejects unexpected non-XML responses", async () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    postText.mockResolvedValue({ Template: { id: "1" } });
    await expect(savePageTemplateLayout(layout)).rejects.toThrow(
      /did not return XML/i,
    );
  });

  it("listLayoutThemes parses JSON envelope and XML fallback", async () => {
    get.mockResolvedValueOnce({
      ThemeSummary: [
        { name: "perc-default", cssFilePath: "default.css" },
        { name: "" },
      ],
    });
    expect(await listLayoutThemes()).toEqual([
      { name: "perc-default", cssFilePath: "default.css", thumbUrl: undefined },
    ]);
    expect(get).toHaveBeenCalledWith(PATHS.THEME_SUMMARY_ALL);

    get.mockResolvedValueOnce(
      "<ThemeSummarys><ThemeSummary><name>xml-theme</name></ThemeSummary></ThemeSummarys>",
    );
    expect(await listLayoutThemes()).toEqual([
      { name: "xml-theme", cssFilePath: undefined, thumbUrl: undefined },
    ]);
  });

  it("listLayoutWidgets unwraps WidgetSummary envelope", async () => {
    get.mockResolvedValue({
      WidgetSummary: [
        { id: "percWidgetOne", name: "Widget One", label: "One", type: "system" },
        { id: "percWidgetOne", name: "dup" },
        { name: "missing-id" },
      ],
    });
    expect(await listLayoutWidgets()).toEqual([
      {
        id: "percWidgetOne",
        name: "Widget One",
        label: "One",
        description: undefined,
        type: "system",
      },
    ]);
  });

  it("listLayoutWidgets parses XML and throws on malformed XML", async () => {
    get.mockResolvedValueOnce(
      "<WidgetSummarys><WidgetSummary><id>percWidgetOne</id><name>One</name></WidgetSummary></WidgetSummarys>",
    );
    expect(await listLayoutWidgets()).toEqual([
      {
        id: "percWidgetOne",
        name: "One",
        label: undefined,
        description: undefined,
        type: undefined,
      },
    ]);
    get.mockResolvedValueOnce("<WidgetSummary><id>broken");
    await expect(listLayoutWidgets()).rejects.toThrow(/invalid XML/i);
  });

  it("listLayoutWidgets XML reads direct WidgetSummary children only", async () => {
    get.mockResolvedValueOnce(
      "<WidgetSummarys>" +
        "<Wrapper><WidgetSummary><id>nested</id></WidgetSummary></Wrapper>" +
        "<WidgetSummary><id>direct</id><name>Direct</name></WidgetSummary>" +
        "</WidgetSummarys>",
    );
    expect(await listLayoutWidgets()).toEqual([
      {
        id: "direct",
        name: "Direct",
        label: undefined,
        description: undefined,
        type: undefined,
      },
    ]);
  });
});
