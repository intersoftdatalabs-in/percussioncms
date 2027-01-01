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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Pure create-template-from-page rules (#9802): the name validation
 * codes mirror the server contract, and the Design landing URL focuses
 * the Page Templates section on the created template by id (name kept
 * for display; a name alone can match a same-named template that
 * belongs to another site).
 */

import { describe, expect, it } from "vitest";
import { createFromPageNameError } from "../../../main/ts/assembly/createTemplateFromPage";
import { buildDesignPageTemplateUrl } from "../../../main/ts/assembly/assemblyHostUrl";

describe("createFromPageNameError (#9802)", () => {
  it("accepts server-shaped names", () => {
    expect(createFromPageNameError("FromPageTpl")).toBeNull();
    expect(createFromPageNameError("  qa.clone-1_2 ")).toBeNull();
    expect(createFromPageNameError("A")).toBeNull();
  });

  it("classifies blank, spaced, and malformed names-mirroring the server rules", () => {
    expect(createFromPageNameError("")).toBe("required");
    expect(createFromPageNameError("   ")).toBe("required");
    expect(createFromPageNameError("bad name")).toBe("spaces");
    expect(createFromPageNameError("9bad")).toBe("format");
    expect(createFromPageNameError("-bad")).toBe("format");
    expect(createFromPageNameError("bad/name")).toBe("format");
    expect(createFromPageNameError("bad!name")).toBe("format");
  });
});

describe("buildDesignPageTemplateUrl (#9802)", () => {
  it("targets the Page Templates section focused by templateName", () => {
    const href = buildDesignPageTemplateUrl("From Page Tpl");
    expect(href).toContain("/cm/app/design/page-templates?");
    expect(href).toContain("templateName=From+Page+Tpl");
    expect(href).not.toContain("templateId=");
  });

  it("carries the created template id so Design selects by identity, not by name alone", () => {
    const href = buildDesignPageTemplateUrl("FromPageTpl", "16777215-101-99");
    expect(href).toContain("/cm/app/design/page-templates?");
    expect(href).toContain("templateName=FromPageTpl");
    expect(href).toContain("templateId=16777215-101-99");
  });

  it("omits a blank id and accepts numeric ids", () => {
    expect(buildDesignPageTemplateUrl("FromPageTpl", "  ")).not.toContain(
      "templateId=",
    );
    expect(buildDesignPageTemplateUrl("FromPageTpl", 99)).toContain(
      "templateId=99",
    );
    expect(buildDesignPageTemplateUrl("FromPageTpl", null)).not.toContain(
      "templateId=",
    );
  });
});
