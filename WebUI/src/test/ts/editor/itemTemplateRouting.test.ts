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
  classifyContentItem,
  classifyTemplate,
  isBinaryTemplate,
  isTemplateContentType,
  isVelocityTemplate,
  resolveContentItemHost,
  resolveTemplateHost,
} from "../../../main/ts/editor/itemTemplateRouting";

describe("classifyContentItem (spec 998 FR-011 / T021)", () => {
  it("classifies stock CM1 and FastForward page types as pages", () => {
    expect(classifyContentItem({ contentType: "percPage" })).toBe("page");
    expect(classifyContentItem({ contentType: "Page" })).toBe("page");
    expect(classifyContentItem({ contentType: "percBlogPost" })).toBe("page");
    expect(classifyContentItem({ contentType: "percEvent" })).toBe("page");
    expect(classifyContentItem({ contentType: "rffHome" })).toBe("page");
    expect(classifyContentItem({ path: "/Sites/Demo/index" })).toBe("page");
  });

  it("classifies shared asset types and /Assets paths as assets", () => {
    expect(classifyContentItem({ contentType: "percRichText" })).toBe("asset");
    expect(classifyContentItem({ contentType: "percImage" })).toBe("asset");
    expect(classifyContentItem({ contentType: "rffImage" })).toBe("asset");
    expect(classifyContentItem({ path: "/Assets/hero.png" })).toBe("asset");
  });

  it("classifies customer and FastForward-extra items as generic Rhythmyx items", () => {
    expect(classifyContentItem({ contentType: "acmeJobPosting" })).toBe(
      "generic",
    );
    expect(classifyContentItem({ contentType: "rffGeneric" })).toBe("page");
    expect(classifyContentItem({ contentType: "percNavon" })).toBe("page");
    expect(classifyContentItem({ contentType: "customWidgetData" })).toBe(
      "generic",
    );
  });

  it("never routes folders or blank items to a host", () => {
    expect(classifyContentItem({ contentType: "Folder" })).toBe("folder");
    expect(classifyContentItem({ category: "site" })).toBe("folder");
    expect(classifyContentItem({})).toBe("unknown");
    expect(classifyContentItem(null)).toBe("unknown");
  });

  it("recognizes design template content types", () => {
    expect(isTemplateContentType("sys_template")).toBe(true);
    expect(isTemplateContentType("percTemplate")).toBe(true);
    expect(isTemplateContentType("percPage")).toBe(false);
  });
});

describe("resolveContentItemHost", () => {
  it("routes page, asset, and generic items to the editor host", () => {
    expect(resolveContentItemHost({ contentType: "percPage" }, "edit")).toBe(
      "editor",
    );
    expect(resolveContentItemHost({ contentType: "percImage" }, "edit")).toBe(
      "editor",
    );
    expect(
      resolveContentItemHost({ contentType: "acmeJobPosting" }, "edit"),
    ).toBe("editor");
  });

  it("routes the same classes to the assembly host for assembly intent", () => {
    expect(
      resolveContentItemHost({ contentType: "acmeJobPosting" }, "assembly"),
    ).toBe("assembly");
    expect(
      resolveContentItemHost({ contentType: "percRichText" }, "assembly"),
    ).toBe("assembly");
  });

  it("returns none for folders, templates, and unknown items", () => {
    expect(resolveContentItemHost({ contentType: "Folder" }, "edit")).toBe(
      "none",
    );
    expect(
      resolveContentItemHost({ contentType: "sys_template" }, "edit"),
    ).toBe("none");
    expect(resolveContentItemHost({}, "assembly")).toBe("none");
  });
});

describe("classifyTemplate", () => {
  it("uses the output format when present", () => {
    expect(classifyTemplate({ outputFormat: "Page" })).toBe("page");
    expect(classifyTemplate({ outputFormat: "Global" })).toBe("global");
    expect(classifyTemplate({ outputFormat: "Snippet" })).toBe("snippet");
    expect(classifyTemplate({ outputFormat: "Binary" })).toBe("binary");
    expect(classifyTemplate({ outputFormat: "Database" })).toBe("database");
  });

  it("classifies Velocity and Binary assemblers when output format is blank", () => {
    expect(
      classifyTemplate({
        assembler: "Java/global/percussion/assembly/velocityAssembler",
      }),
    ).toBe("velocity");
    expect(
      classifyTemplate({
        assembler: "Java/global/percussion/assembly/binaryAssembler",
      }),
    ).toBe("binary");
  });

  it("detects binary and Velocity templates regardless of output format", () => {
    const velocity = {
      outputFormat: "Snippet",
      assembler: "Java/global/percussion/assembly/velocityAssembler",
    };
    expect(isVelocityTemplate(velocity)).toBe(true);
    expect(isBinaryTemplate(velocity)).toBe(false);
    expect(
      isBinaryTemplate({
        outputFormat: "Page",
        assembler: "Java/global/percussion/assembly/binaryAssembler",
      }),
    ).toBe(true);
    expect(isBinaryTemplate({ outputFormat: "Snippet" })).toBe(false);
    expect(isVelocityTemplate({ assembler: "htmlAssembler" })).toBe(false);
  });

  it("routes page/global templates to the layout host and non-page templates to source", () => {
    expect(resolveTemplateHost({ outputFormat: "Page" })).toBe("page-layout");
    expect(resolveTemplateHost({ outputFormat: "Global" })).toBe("page-layout");
    expect(resolveTemplateHost({ outputFormat: "Snippet" })).toBe(
      "source-editor",
    );
    expect(resolveTemplateHost({ outputFormat: "Binary" })).toBe(
      "source-editor",
    );
    expect(resolveTemplateHost({ outputFormat: "Database" })).toBe(
      "source-editor",
    );
    expect(
      resolveTemplateHost({
        assembler: "Java/global/percussion/assembly/velocityAssembler",
      }),
    ).toBe("source-editor");
    expect(resolveTemplateHost({})).toBe("source-editor");
  });
});
