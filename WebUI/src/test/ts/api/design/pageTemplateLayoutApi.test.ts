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
  assignPageTemplateToSites,
  createPageTemplateFromPage,
  createPageTemplateFromSource,
  deletePageTemplate,
  downloadPageTemplateXml,
  exportPageTemplateXml,
  importPageTemplateXml,
  listLayoutThemes,
  listLayoutWidgets,
  listPageTemplateSiteIds,
  listPageTemplateSites,
  listPageTemplates,
  loadPageTemplateHtmlMetadata,
  loadPageTemplateLayout,
  pageTemplateXmlFilename,
  parsePageTemplateXml,
  parseThemeSummaryXml,
  savePageTemplateHtmlMetadata,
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
    post: vi.fn(),
    del: vi.fn(),
  };
});

const get = client.get as ReturnType<typeof vi.fn>;
const postText = client.postText as ReturnType<typeof vi.fn>;
const post = client.post as ReturnType<typeof vi.fn>;
const del = client.del as ReturnType<typeof vi.fn>;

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

  it("exportPageTemplateXml produces re-importable XML with a safe filename (#9246)", () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    const exported = exportPageTemplateXml(layout);
    expect(exported.filename).toBe("sample.layout.xml");
    expect(exported.xml).toContain("<name>sample.layout</name>");
    // The exported document parses with the same codec import validates with.
    const reparsed = parsePageTemplateXml(exported.xml);
    expect(reparsed.name).toBe("sample.layout");
    expect(reparsed.id).toBe(layout.id);
  });

  it("pageTemplateXmlFilename sanitizes separators, wildcards, and dot-only names (#9246)", () => {
    expect(pageTemplateXmlFilename("sample.layout")).toBe("sample.layout.xml");
    expect(pageTemplateXmlFilename("already.xml")).toBe("already.xml");
    expect(pageTemplateXmlFilename("UPPER.XML")).toBe("UPPER.XML");
    expect(pageTemplateXmlFilename("../../etc/passwd")).toBe(
      "_.._etc_passwd.xml",
    );
    expect(pageTemplateXmlFilename('a/b\\c:d*e?f"g<h>i|j')).toBe(
      "a_b_c_d_e_f_g_h_i_j.xml",
    );
    expect(pageTemplateXmlFilename("")).toBe("page-template.xml");
    expect(pageTemplateXmlFilename("...")).toBe("page-template.xml");
    expect(pageTemplateXmlFilename(null)).toBe("page-template.xml");
  });

  it("downloadPageTemplateXml downloads the serialized XML blob (#9246)", async () => {
    const layout = parsePageTemplateXml(SAMPLE_TEMPLATE_XML);
    const create = vi.fn(() => "blob:page-template-export");
    const revoke = vi.fn();
    const realUrl = globalThis.URL;
    vi.stubGlobal("URL", { createObjectURL: create, revokeObjectURL: revoke });
    try {
      const filename = downloadPageTemplateXml(layout);
      expect(filename).toBe("sample.layout.xml");
      expect(create).toHaveBeenCalledTimes(1);
      const blob = create.mock.calls[0]?.[0] as Blob;
      const text = await blob.text();
      expect(text).toContain("<Template");
      expect(parsePageTemplateXml(text).name).toBe("sample.layout");
      expect(document.querySelector('a[download="sample.layout.xml"]')).toBeNull();
    } finally {
      vi.stubGlobal("URL", realUrl);
    }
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
    post.mockReset();
    del.mockReset();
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

describe("page template lifecycle API (#8540)", () => {
  beforeEach(() => {
    get.mockReset();
    postText.mockReset();
    post.mockReset();
    del.mockReset();
  });

  it("createPageTemplateFromSource GETs create/{name}/{srcId} and unwraps the summary", async () => {
    get.mockResolvedValue({
      TemplateSummary: {
        id: "16777215-101-200",
        name: "qa.clone",
        label: "QA Clone",
        readOnly: false,
      },
    });
    const created = await createPageTemplateFromSource("qa.clone", "0-4-563");
    expect(get).toHaveBeenCalledWith(
      `${PATHS.PAGE_TEMPLATE_CREATE}/qa.clone/0-4-563`,
    );
    expect(created).toEqual({
      id: "16777215-101-200",
      name: "qa.clone",
      label: "QA Clone",
      description: undefined,
      readOnly: false,
    });
  });

  it("createPageTemplateFromSource parses a single-row XML summary", async () => {
    get.mockResolvedValue(
      "<TemplateSummary><id>42</id><name>xml.clone</name><readOnly>true</readOnly></TemplateSummary>",
    );
    const created = await createPageTemplateFromSource("xml.clone", "src-1");
    expect(created.id).toBe("42");
    expect(created.name).toBe("xml.clone");
    expect(created.readOnly).toBe(true);
  });

  it("createPageTemplateFromSource rejects blank name/source without a request", async () => {
    await expect(createPageTemplateFromSource("  ", "src")).rejects.toThrow(
      /name is required/i,
    );
    await expect(createPageTemplateFromSource("n", "")).rejects.toThrow(
      /source/i,
    );
    expect(get).not.toHaveBeenCalled();
  });

  it("createPageTemplateFromPage POSTs the pair (site NAME + optional templateName) and unwraps the summary (#9802)", async () => {
    post.mockResolvedValue({
      TemplateSummary: {
        id: "16777215-101-201",
        name: "FromPageTpl",
        readOnly: false,
      },
    });
    const created = await createPageTemplateFromPage({
      pageId: "42",
      siteId: "SiteA",
      templateName: " FromPageTpl ",
    });
    expect(post).toHaveBeenCalledWith(PATHS.SITE_TEMPLATE_CREATE_FROM_PAGE, {
      PageToTemplatePair: {
        pageId: "42",
        siteId: "SiteA",
        templateName: "FromPageTpl",
      },
    });
    expect(created).toEqual({
      id: "16777215-101-201",
      name: "FromPageTpl",
      label: undefined,
      description: undefined,
      readOnly: false,
    });
  });

  it("createPageTemplateFromPage unwraps the Template envelope the runtime PSTemplate serializes as (#9802 Erlang P1)", async () => {
    // The REST method declares PSTemplateSummary, but
    // templateService.createTemplate returns a PSTemplate instance
    // (@JsonRootName("Template")) and WRAP_ROOT_VALUE is on, so the
    // wire shape is {"Template": {...}} — the shape the legacy
    // PercTemplateService.js caller reads. Accepting only
    // TemplateSummary misreported a committed create as a failure.
    post.mockResolvedValue({
      Template: {
        id: "16777215-101-202",
        name: "FromPageTpl",
        label: "From Page",
        readOnly: false,
      },
    });
    const created = await createPageTemplateFromPage({
      pageId: "42",
      siteId: "SiteA",
      templateName: "FromPageTpl",
    });
    expect(created).toEqual({
      id: "16777215-101-202",
      name: "FromPageTpl",
      label: "From Page",
      description: undefined,
      readOnly: false,
    });
  });

  it("createPageTemplateFromPage parses a Template-rooted XML summary (#9802 Erlang P1)", async () => {
    post.mockResolvedValue(
      "<Template><id>16777215-101-203</id><name>FromPageTpl</name><readOnly>false</readOnly></Template>",
    );
    const created = await createPageTemplateFromPage({
      pageId: "42",
      siteId: "SiteA",
    });
    expect(created.id).toBe("16777215-101-203");
    expect(created.name).toBe("FromPageTpl");
  });

  it("createPageTemplateFromPage omits a blank templateName so the server generates the name (#9802)", async () => {
    post.mockResolvedValue({
      TemplateSummary: { id: "9", name: "Template1", readOnly: false },
    });
    await createPageTemplateFromPage({
      pageId: "42",
      siteId: "SiteA",
      templateName: "   ",
    });
    expect(post).toHaveBeenCalledWith(PATHS.SITE_TEMPLATE_CREATE_FROM_PAGE, {
      PageToTemplatePair: { pageId: "42", siteId: "SiteA" },
    });
  });

  it("createPageTemplateFromPage rejects blank page/site and empty summaries without inventing a result (#9802)", async () => {
    await expect(
      createPageTemplateFromPage({ pageId: " ", siteId: "SiteA" }),
    ).rejects.toThrow(/page id is required/i);
    await expect(
      createPageTemplateFromPage({ pageId: "42", siteId: "" }),
    ).rejects.toThrow(/site is required/i);
    expect(post).not.toHaveBeenCalled();
    post.mockResolvedValue({});
    await expect(
      createPageTemplateFromPage({ pageId: "42", siteId: "SiteA" }),
    ).rejects.toThrow(/did not return a template summary/i);
  });

  it("deletePageTemplate DELETEs template/{id} and rejects blank id", async () => {
    del.mockResolvedValue(undefined);
    await deletePageTemplate("1-101-7");
    expect(del).toHaveBeenCalledWith(`${PATHS.TEMPLATE_LOAD}/1-101-7`);
    await expect(deletePageTemplate(" ")).rejects.toThrow(/id is required/i);
    expect(del).toHaveBeenCalledTimes(1);
  });

  it("loadPageTemplateHtmlMetadata unwraps HtmlMetadata and normalizes docType", async () => {
    get.mockResolvedValue({
      HtmlMetadata: {
        id: "7",
        additionalHeadContent: "<meta name=\"x\">",
        afterBodyStartContent: "after",
        beforeBodyCloseContent: "before",
        protectedRegion: "header",
        protectedRegionText: "protected",
        docType: {
          selected: "PERC_HTML5",
          options: [
            { option: "html5", value: "PERC_HTML5" },
            { option: "custom", value: "<!DOCTYPE html>" },
          ],
        },
      },
    });
    const metadata = await loadPageTemplateHtmlMetadata("7");
    expect(get).toHaveBeenCalledWith(
      `${PATHS.PAGE_TEMPLATE_METADATA_LOAD}/7`,
    );
    expect(metadata).toEqual({
      id: "7",
      additionalHeadContent: "<meta name=\"x\">",
      afterBodyStartContent: "after",
      beforeBodyCloseContent: "before",
      protectedRegion: "header",
      protectedRegionText: "protected",
      description: "",
      docType: {
        selected: "PERC_HTML5",
        options: [
          { option: "html5", value: "PERC_HTML5" },
          { option: "custom", value: "<!DOCTYPE html>" },
        ],
      },
    });
  });

  it("loadPageTemplateHtmlMetadata parses the XML fallback shape", async () => {
    get.mockResolvedValue(
      "<HtmlMetadata><id>9</id><additionalHeadContent>head-xml</additionalHeadContent>" +
        "<docType><selected>html5</selected>" +
        "<options><option>html5</option><value>&lt;!DOCTYPE html&gt;</value></options>" +
        "<options><option>custom</option><value></value></options>" +
        "</docType></HtmlMetadata>",
    );
    const metadata = await loadPageTemplateHtmlMetadata("9");
    expect(metadata.additionalHeadContent).toBe("head-xml");
    expect(metadata.docType.selected).toBe("html5");
    expect(metadata.docType.options).toEqual([
      { option: "html5", value: "<!DOCTYPE html>" },
      { option: "custom", value: "" },
    ]);
  });

  it("savePageTemplateHtmlMetadata posts the root-wrapped HtmlMetadata body", async () => {
    post.mockResolvedValue(undefined);
    await savePageTemplateHtmlMetadata({
      id: "7",
      additionalHeadContent: "head",
      afterBodyStartContent: "",
      beforeBodyCloseContent: "",
      protectedRegion: "p",
      protectedRegionText: "",
      description: "",
      docType: {
        selected: "PERC_HTML5",
        options: [{ option: "html5", value: "PERC_HTML5" }],
      },
    });
    expect(post).toHaveBeenCalledWith(PATHS.PAGE_TEMPLATE_METADATA_SAVE, {
      HtmlMetadata: {
        id: "7",
        additionalHeadContent: "head",
        afterBodyStartContent: "",
        beforeBodyCloseContent: "",
        protectedRegion: "p",
        protectedRegionText: "",
        description: "",
        docType: {
          selected: "PERC_HTML5",
          options: [{ option: "html5", value: "PERC_HTML5" }],
        },
      },
    });
  });

  it("listPageTemplateSites maps id/name rows and falls back to name as id", async () => {
    get.mockResolvedValue({
      SiteSummary: [
        { id: "Demo", name: "Demo" },
        { name: "NoIdSite" },
        { id: "Demo", name: "Demo duplicate" },
      ],
    });
    await expect(listPageTemplateSites()).resolves.toEqual([
      { id: "Demo", name: "Demo" },
      { id: "NoIdSite", name: "NoIdSite" },
    ]);
    expect(get).toHaveBeenCalledWith(`${PATHS.SITES_ALL}/`);
  });

  it("listPageTemplateSiteIds returns only assigned site ids", async () => {
    get.mockResolvedValue({
      SiteSummary: [{ id: "Demo", name: "Demo" }],
    });
    await expect(listPageTemplateSiteIds("tpl-1")).resolves.toEqual(["Demo"]);
    expect(get).toHaveBeenCalledWith(
      `${PATHS.SITE_TEMPLATES_SITES}/tpl-1`,
    );
  });

  it("assignPageTemplateToSites posts one assignTemplates row and returns summaries", async () => {
    post.mockResolvedValue({
      TemplateSummary: [{ id: "tpl-1", name: "qa.clone", readOnly: false }],
    });
    const rows = await assignPageTemplateToSites("tpl-1", "qa.clone", [
      "Demo",
      "Other",
    ]);
    expect(post).toHaveBeenCalledWith(PATHS.SITE_TEMPLATES, {
      SiteTemplates: {
        assignTemplates: [
          { templateId: "tpl-1", name: "qa.clone", siteIds: ["Demo", "Other"] },
        ],
        createTemplates: [],
      },
    });
    expect(rows).toEqual([
      {
        id: "tpl-1",
        name: "qa.clone",
        label: undefined,
        description: undefined,
        readOnly: false,
      },
    ]);
  });

  it("importPageTemplateXml strips ids, site-saves as new, returns the filed name", async () => {
    postText.mockResolvedValue(SAMPLE_TEMPLATE_XML);
    get.mockResolvedValue({
      TemplateSummary: [
        { id: "1-101-7", name: "sample.layout", readOnly: false },
      ],
    });
    post.mockResolvedValue({
      TemplateSummary: [{ id: "1-101-7", name: "sample.layout", readOnly: false }],
    });
    const file = new File([SAMPLE_TEMPLATE_XML], "qa-import.xml", {
      type: "application/xml",
    });
    await expect(importPageTemplateXml("Demo", file)).resolves.toBe(
      "sample.layout",
    );
    expect(postText).toHaveBeenCalledTimes(1);
    const [url, body] = postText.mock.calls[0] as [string, string];
    expect(url).toBe(`${PATHS.PAGE_TEMPLATE_SAVE_FOR_SITE}/Demo`);
    // Export shape: no template/widget <id> elements survive the strip.
    expect(body).not.toContain("<id>");
    expect(body).toContain("<readOnly>false</readOnly>");
  });

  it("importPageTemplateXml rejects a non-template file before saving", async () => {
    const file = new File(["<NotTemplate/>"], "bad.xml", {
      type: "application/xml",
    });
    await expect(importPageTemplateXml("Demo", file)).rejects.toThrow(
      /<Template>/,
    );
    expect(postText).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it("importPageTemplateXml rejects a blank site without saving", async () => {
    const file = new File([SAMPLE_TEMPLATE_XML], "qa-import.xml", {
      type: "application/xml",
    });
    await expect(importPageTemplateXml(" ", file)).rejects.toThrow(
      /site is required/i,
    );
    expect(postText).not.toHaveBeenCalled();
  });
});
