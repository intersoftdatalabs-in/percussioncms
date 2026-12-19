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

import { describe, expect, it, vi } from "vitest";
import type { TemplateDetail } from "../../../main/ts/api/developer/types";
import {
  buildTemplateSavePayload,
  templateDraftResetValues,
  type TemplateSavePayloadInput,
} from "../../../main/ts/developer/TemplateDetailPanel";

function saveInput(
  overrides: Partial<TemplateSavePayloadInput> = {},
): TemplateSavePayloadInput {
  return {
    detail: null,
    label: "Page",
    description: "Page template",
    source: "<html/>",
    assembler: "",
    assemblyUrl: "",
    styleSheet: "",
    templateType: "",
    outputFormat: "",
    aaType: "",
    mimeType: "",
    charset: "",
    locationPrefix: "",
    locationSuffix: "",
    publishWhen: "",
    globalTemplateUsage: "",
    globalTemplate: "",
    bindings: [],
    initialBindings: [],
    slotKeys: new Set<string>(),
    initialSlotKeys: new Set<string>(),
    slotPayloadFor: vi.fn(() => []),
    contentTypes: [],
    initialContentTypes: [],
    sites: [],
    initialSites: [],
    sitesLoadFailed: false,
    ...overrides,
  };
}

describe("buildTemplateSavePayload", () => {
  it("returns only the always-written fields when nothing else changed", () => {
    const slotPayloadFor = vi.fn(() => []);
    const body = buildTemplateSavePayload(
      saveInput({
        detail: {
          assembler: "Java/x",
          templateType: "Shared",
          globalTemplate: { stringValue: "0-4-42", uuid: 42 },
          bindings: [{ executionOrder: 1, variable: "$x", expression: "1" }],
          slots: [{ name: "target" }],
          associatedContentTypes: [{ name: "percPage" }],
          associatedSites: [{ name: "Default" }],
        },
        assembler: "Java/x",
        templateType: "Shared",
        globalTemplate: "0-4-42",
        bindings: [{ executionOrder: 1, variable: "$x", expression: "1" }],
        initialBindings: [{ executionOrder: 1, variable: "$x", expression: "1" }],
        slotKeys: new Set(["name:target"]),
        initialSlotKeys: new Set(["name:target"]),
        slotPayloadFor,
        contentTypes: [{ name: "percPage" }],
        initialContentTypes: [{ name: "percPage" }],
        sites: [{ name: "Default" }],
        initialSites: [{ name: "Default" }],
      }),
    );

    expect(body).toEqual({
      label: "Page",
      description: "Page template",
      templateSource: "<html/>",
    });
    expect(slotPayloadFor).not.toHaveBeenCalled();
  });

  it("includes changed fields and trims only the trimmed fields", () => {
    const body = buildTemplateSavePayload(
      saveInput({
        detail: {
          assembler: " old ",
          assemblyUrl: "old-url",
          styleSheet: "old.css",
          templateType: "Shared",
          outputFormat: "Snippet",
          aaType: "Normal",
          mimeType: "text/plain",
          charset: "UTF-8",
          locationPrefix: "/old/",
          locationSuffix: ".old",
          publishWhen: "Default",
          globalTemplateUsage: "Defined",
        },
        assembler: "  Java/new  ",
        assemblyUrl: "  https://example.test/new  ",
        styleSheet: "  new.css  ",
        templateType: " Local ",
        outputFormat: " Page ",
        aaType: " AutoIndex ",
        mimeType: "  text/html  ",
        charset: "  ISO-8859-1  ",
        locationPrefix: "  /new/  ",
        locationSuffix: "  .html  ",
        publishWhen: " Never ",
        globalTemplateUsage: " None ",
      }),
    );

    expect(body.assembler).toBe("Java/new");
    expect(body.assemblyUrl).toBe("https://example.test/new");
    expect(body.styleSheet).toBe("new.css");
    expect(body.templateType).toBe(" Local ");
    expect(body.outputFormat).toBe(" Page ");
    expect(body.aaType).toBe(" AutoIndex ");
    expect(body.mimeType).toBe("text/html");
    expect(body.charset).toBe("ISO-8859-1");
    expect(body.locationPrefix).toBe("/new/");
    expect(body.locationSuffix).toBe(".html");
    expect(body.publishWhen).toBe(" Never ");
    expect(body.globalTemplateUsage).toBe(" None ");
  });

  it("omits optional fields whose state matches the detail baseline", () => {
    const body = buildTemplateSavePayload(
      saveInput({
        detail: {
          assembler: "Java/x",
          publishWhen: "Default",
        },
        assembler: "Java/x",
        publishWhen: "Default",
      }),
    );

    expect(body).not.toHaveProperty("assembler");
    expect(body).not.toHaveProperty("publishWhen");
    expect(body).not.toHaveProperty("globalTemplate");
    expect(body).not.toHaveProperty("bindings");
    expect(body).not.toHaveProperty("slots");
    expect(body).not.toHaveProperty("associatedContentTypes");
    expect(body).not.toHaveProperty("associatedSites");
  });

  it("sends a changed global template as a trimmed stringValue", () => {
    const body = buildTemplateSavePayload(
      saveInput({
        detail: { globalTemplate: { stringValue: "0-4-42", uuid: 42 } },
        globalTemplate: "  0-4-99  ",
      }),
    );

    expect(body.globalTemplate).toEqual({ stringValue: "0-4-99" });
  });

  it("maps changed bindings with defaults and trims variable and expression", () => {
    const body = buildTemplateSavePayload(
      saveInput({
        detail: { bindings: [{ executionOrder: 1, variable: "$old", expression: "1" }] },
        bindings: [
          { executionOrder: 0, variable: " $a ", expression: " 1 + 2 " },
          { executionOrder: 5, variable: "$b", expression: " 3 " },
        ],
        initialBindings: [{ executionOrder: 1, variable: "$old", expression: "1" }],
      }),
    );

    expect(body.bindings).toEqual([
      { executionOrder: 1, variable: "$a", expression: "1 + 2" },
      { executionOrder: 5, variable: "$b", expression: "3" },
    ]);
  });

  it("calls slotPayloadFor only when the selected slot keys differ", () => {
    const slotPayloadFor = vi.fn(() => [{ name: "target", label: "Target" }]);
    const changedKeys = new Set(["name:target"]);
    const body = buildTemplateSavePayload(
      saveInput({
        slotKeys: changedKeys,
        initialSlotKeys: new Set<string>(),
        slotPayloadFor,
      }),
    );

    expect(slotPayloadFor).toHaveBeenCalledWith(changedKeys);
    expect(body.slots).toEqual([{ name: "target", label: "Target" }]);
  });

  it("sends changed associations and skips sites when the load failed", () => {
    const changed = buildTemplateSavePayload(
      saveInput({
        detail: {
          associatedContentTypes: [{ name: "percPage" }],
          associatedSites: [{ name: "Default" }],
        },
        contentTypes: [{ name: "percImage", guid: { stringValue: "0-1-2", uuid: 2 } }],
        initialContentTypes: [{ name: "percPage" }],
        sites: [{ name: "NewSite" }],
        initialSites: [{ name: "Default" }],
      }),
    );
    expect(changed.associatedContentTypes).toEqual([
      { name: "percImage", guid: { stringValue: "0-1-2", uuid: 2 } },
    ]);
    expect(changed.associatedSites).toEqual([{ name: "NewSite" }]);

    const failedSites = buildTemplateSavePayload(
      saveInput({
        contentTypes: [{ name: "percImage" }],
        initialContentTypes: [],
        sites: [{ name: "NewSite" }],
        initialSites: [{ name: "Default" }],
        sitesLoadFailed: true,
      }),
    );
    expect(failedSites.associatedContentTypes).toEqual([{ name: "percImage" }]);
    expect(failedSites).not.toHaveProperty("associatedSites");
  });
});

describe("templateDraftResetValues", () => {
  it("normalizes missing fields and derives the stored display strings", () => {
    const detail: TemplateDetail = {
      label: "Line one\nLine two ",
      description: "  Folder list ",
      templateSource: "<p>stay</p>",
      assembler: "Java/x",
      globalTemplate: { stringValue: " 0-4-42 ", uuid: 42 },
      bindings: [
        { executionOrder: 1, variable: "$qa", expression: "1" },
      ],
      slots: [
        { name: "target", label: "Target" },
        { guid: { stringValue: "0-2-3", uuid: 3 } },
        { guid: { uuid: 9 } },
        {},
      ],
      associatedContentTypes: [
        { name: "percPage", label: "Page", guid: { stringValue: "0-6-311", uuid: 311 } },
      ],
      associatedSites: [{ name: "Default" }],
    };

    const values = templateDraftResetValues(detail);

    expect(values.label).toBe("Line one\nLine two ");
    expect(values.labelShown).toBe("Line one Line two");
    expect(values.description).toBe("  Folder list ");
    expect(values.descriptionShown).toBe("Folder list");
    expect(values.source).toBe("<p>stay</p>");
    expect(values.assembler).toBe("Java/x");
    expect(values.assemblyUrl).toBe("");
    expect(values.styleSheet).toBe("");
    expect(values.templateType).toBe("");
    expect(values.outputFormat).toBe("");
    expect(values.aaType).toBe("");
    expect(values.mimeType).toBe("");
    expect(values.charset).toBe("");
    expect(values.locationPrefix).toBe("");
    expect(values.locationSuffix).toBe("");
    expect(values.publishWhen).toBe("");
    expect(values.globalTemplateUsage).toBe("");
    expect(values.globalTemplate).toBe("0-4-42");
    expect([...values.slotKeys].sort()).toEqual(
      ["guid:0-2-3", "name:target", "uuid:9"].sort(),
    );
    expect(values.contentTypes).toEqual(detail.associatedContentTypes);
    expect(values.contentTypes).not.toBe(detail.associatedContentTypes);
    expect(values.sites).toEqual(detail.associatedSites);
    expect(values.sites).not.toBe(detail.associatedSites);
  });

  it("defaults every optional string to an empty string for a bare detail", () => {
    const values = templateDraftResetValues({});

    expect(values.label).toBe("");
    expect(values.description).toBe("");
    expect(values.source).toBe("");
    expect(values.globalTemplate).toBe("");
    expect(values.slotKeys.size).toBe(0);
    expect(values.contentTypes).toEqual([]);
    expect(values.sites).toEqual([]);
  });
});
