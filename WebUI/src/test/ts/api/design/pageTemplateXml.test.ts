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
  directChildText,
  directChildren,
  parsePageTemplateXml,
  parseThemeSummaryXml,
  parseXmlDocument,
  serializePageTemplateXml,
} from "@/api/design/pageTemplateXml";

const FULL_XML = `<Template>
  <id> 42 </id>
  <name>mydemo</name>
  <label>Demo Label</label>
  <description>A description</description>
  <theme>perc-theme</theme>
  <cssOverride>.x{color:red}</cssOverride>
  <cssRegion>.region{margin:0}</cssRegion>
  <bodyMarkup>&lt;body&gt;hi&lt;/body&gt;</bodyMarkup>
  <htmlHeader>hdr</htmlHeader>
  <readOnly>true</readOnly>
  <customField>keepme</customField>
  <regionTree>
    <rootRegion>
      <regionId> percRoot </regionId>
      <startTag>&lt;div&gt;</startTag>
      <cssClass>root-cls</cssClass>
      <attributes>
        <attribute><name>data-x</name><value>1</value></attribute>
      </attributes>
      <children>
        <region>
          <regionId>main</regionId>
          <children>
            <code><templateCode>code-snippet</templateCode></code>
            <unknownThing><foo>bar</foo></unknownThing>
          </children>
        </region>
      </children>
      <endTag>&lt;/div&gt;</endTag>
    </rootRegion>
    <regionWidgetAssociations>
      <regionWidget>
        <regionId>main</regionId>
        <widgetItems>
          <widgetItem>
            <id>7</id>
            <definitionId>def-1</definitionId>
            <name>W1</name>
            <description>Widget desc</description>
            <properties>
              <property><name>title</name><value>{"text":"Hi"}</value></property>
            </properties>
            <cssProperties>
              <property><name>css</name><value>{"padding":"4px"}</value></property>
            </cssProperties>
          </widgetItem>
        </widgetItems>
      </regionWidget>
      <regionWidget>
        <regionId>emptyRegion</regionId>
        <widgetItems/>
      </regionWidget>
    </regionWidgetAssociations>
  </regionTree>
</Template>`;

describe("pageTemplateXml helpers (#8952)", () => {
  it("directChildren matches direct children only, by tag or local name", () => {
    const doc = parseXmlDocument(FULL_XML, "Page template");
    const root = doc.documentElement;
    expect(directChildren(root, "label")).toHaveLength(1);
    // <name> under root is direct; widget <name> elements are not.
    expect(directChildren(root, "name")).toHaveLength(1);
    expect(directChildText(root, "name")).toBe("mydemo");
    expect(directChildText(root, "missing")).toBe("");
    expect(directChildText(null, "name")).toBe("");
    expect(directChildText(undefined, "name")).toBe("");
  });

  it("parseXmlDocument rejects empty and malformed responses", () => {
    expect(() => parseXmlDocument("", "Page template")).toThrow(
      /empty XML response/,
    );
    expect(() => parseXmlDocument("   ", "Page template")).toThrow(
      /empty XML response/,
    );
    expect(() =>
      parseXmlDocument("<Template><unclosed>", "Page template"),
    ).toThrow(/invalid XML response/);
  });
});

describe("parsePageTemplateXml (#8952)", () => {
  it("parses metadata, nested regions, code children, attributes, and widgets", () => {
    const layout = parsePageTemplateXml(FULL_XML);
    expect(layout.id).toBe("42");
    expect(layout.name).toBe("mydemo");
    expect(layout.label).toBe("Demo Label");
    expect(layout.theme).toBe("perc-theme");
    expect(layout.cssOverride).toBe(".x{color:red}");
    expect(layout.readOnly).toBe(true);
    expect(layout.sourceXml).toBe(FULL_XML);

    expect(layout.rootRegion.regionId).toBe("percRoot");
    expect(layout.rootRegion.startTag).toBe("<div>");
    expect(layout.rootRegion.endTag).toBe("</div>");
    expect(layout.rootRegion.cssClass).toBe("root-cls");
    expect(layout.rootRegion.attributes).toEqual([
      { name: "data-x", value: "1" },
    ]);

    // Nested region + code child survive; the unknown child is skipped.
    expect(layout.rootRegion.children).toHaveLength(1);
    const nested = layout.rootRegion.children[0];
    expect(nested?.kind).toBe("region");
    if (nested?.kind === "region") {
      expect(nested.region.regionId).toBe("main");
      expect(nested.region.children).toEqual([
        { kind: "code", templateCode: "code-snippet" },
      ]);
    }

    expect(layout.regionWidgets).toHaveLength(2);
    const main = layout.regionWidgets[0];
    expect(main?.regionId).toBe("main");
    expect(main?.widgets).toHaveLength(1);
    expect(main?.widgets[0]).toMatchObject({
      id: "7",
      definitionId: "def-1",
      name: "W1",
      description: "Widget desc",
      properties: [{ name: "title", valueJson: '{"text":"Hi"}' }],
      cssProperties: [{ name: "css", valueJson: '{"padding":"4px"}' }],
    });
    expect(layout.regionWidgets[1]).toEqual({
      regionId: "emptyRegion",
      widgets: [],
    });
  });

  it("defaults the root region and empty fields when regionTree is absent", () => {
    const layout = parsePageTemplateXml(
      "<Template><id>1</id><name>sparse</name></Template>",
    );
    expect(layout.label).toBe("");
    expect(layout.readOnly).toBe(false);
    expect(layout.regionWidgets).toEqual([]);
    expect(layout.rootRegion).toEqual({
      kind: "region",
      regionId: "percRoot",
      startTag: "",
      endTag: "",
      cssClass: "",
      attributes: [],
      children: [],
    });
  });

  it("rejects a document whose root is not <Template>", () => {
    expect(() => parsePageTemplateXml("<NotTemplate/>")).toThrow(
      /root must be <Template>/,
    );
  });
});

describe("parseThemeSummaryXml (#8952)", () => {
  it("deduplicates by name (first wins) and skips nameless summaries", () => {
    const xml = `<Themes>
      <ThemeSummary><name>Alpha</name><cssFilePath>/css/a.css</cssFilePath><thumbUrl>/img/a.png</thumbUrl></ThemeSummary>
      <ThemeSummary><name>Alpha</name><cssFilePath>/dup.css</cssFilePath></ThemeSummary>
      <ThemeSummary><name> </name><cssFilePath>/noname.css</cssFilePath></ThemeSummary>
      <ThemeSummary><name>Beta</name></ThemeSummary>
    </Themes>`;
    expect(parseThemeSummaryXml(xml)).toEqual([
      { name: "Alpha", cssFilePath: "/css/a.css", thumbUrl: "/img/a.png" },
      { name: "Beta", cssFilePath: undefined, thumbUrl: undefined },
    ]);
  });
});

describe("serializePageTemplateXml (#8952)", () => {
  it("round-trips edits while preserving unmodeled source fields", () => {
    const layout = parsePageTemplateXml(FULL_XML);
    layout.label = "Renamed";
    layout.theme = "other-theme";
    layout.rootRegion.cssClass = "new-cls";
    const serialized = serializePageTemplateXml(layout);
    // Unmodeled fields from the original document survive the save.
    expect(serialized).toContain("keepme");

    const reparsed = parsePageTemplateXml(serialized);
    expect(reparsed.label).toBe("Renamed");
    expect(reparsed.theme).toBe("other-theme");
    expect(reparsed.name).toBe("mydemo");
    expect(reparsed.readOnly).toBe(true);
    expect(reparsed.rootRegion.cssClass).toBe("new-cls");
    expect(reparsed.regionWidgets[0]?.widgets[0]?.name).toBe("W1");
  });

  it("injects the layout id when the GET document omits it", () => {
    const layout = parsePageTemplateXml(
      "<Template><name>x</name><label>L</label></Template>",
    );
    layout.id = "99";
    const serialized = serializePageTemplateXml(layout);
    expect(serialized).toContain("<id>99</id>");
    expect(parsePageTemplateXml(serialized).id).toBe("99");
  });

  it("collapses duplicate editable elements to a single updated element", () => {
    const layout = parsePageTemplateXml(
      "<Template><id>1</id><name>x</name><label>First</label><label>Second</label></Template>",
    );
    layout.label = "Only";
    const serialized = serializePageTemplateXml(layout);
    expect(serialized.match(/<label>/g)).toHaveLength(1);
    expect(serialized).toContain("<label>Only</label>");
    expect(serialized).not.toContain("Second");
  });

  it("drops widget associations with no widgets on save", () => {
    const layout = parsePageTemplateXml(FULL_XML);
    const serialized = serializePageTemplateXml(layout);
    expect(serialized).not.toContain("emptyRegion");
    const reparsed = parsePageTemplateXml(serialized);
    expect(reparsed.regionWidgets.map((r) => r.regionId)).toEqual(["main"]);
  });

  it("creates a regionTree when the source document has none", () => {
    const layout = parsePageTemplateXml(
      "<Template><id>1</id><name>x</name></Template>",
    );
    layout.rootRegion = {
      kind: "region",
      regionId: "r1",
      startTag: "",
      endTag: "",
      cssClass: "",
      attributes: [],
      children: [],
    };
    const serialized = serializePageTemplateXml(layout);
    expect(parsePageTemplateXml(serialized).rootRegion.regionId).toBe("r1");
  });
});
