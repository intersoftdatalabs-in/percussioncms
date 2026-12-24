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
  TEMPLATE_AA_TYPE_VALUES,
  TEMPLATE_GLOBAL_USAGE_VALUES,
  TEMPLATE_OUTPUT_FORMAT_VALUES,
  TEMPLATE_PUBLISH_WHEN_VALUES,
  TEMPLATE_TYPE_VALUES,
  enumOptions,
  globalTemplateValue,
  isValidTemplateName,
} from "../../../main/ts/developer/templateProperties";

describe("template enum constants", () => {
  it("exposes the canonical wire values", () => {
    expect(TEMPLATE_TYPE_VALUES).toEqual(["Shared", "Local"]);
    expect(TEMPLATE_OUTPUT_FORMAT_VALUES).toEqual([
      "Snippet",
      "Page",
      "Binary",
      "Database",
      "Global",
    ]);
    expect(TEMPLATE_AA_TYPE_VALUES).toEqual(["Normal", "AutoIndex", "NonHtml"]);
    expect(TEMPLATE_PUBLISH_WHEN_VALUES).toEqual([
      "Unspecified",
      "Default",
      "Always",
      "Never",
    ]);
    expect(TEMPLATE_GLOBAL_USAGE_VALUES).toEqual([
      "None",
      "Default",
      "Defined",
      "Legacy",
    ]);
  });
});

describe("isValidTemplateName", () => {
  it("accepts names starting with a letter using letters, digits, '.', '_', '-'", () => {
    expect(isValidTemplateName("snipList")).toBe(true);
    expect(isValidTemplateName("  tpl_v1.2-rc  ")).toBe(true);
    expect(isValidTemplateName("A")).toBe(true);
  });

  it("rejects names with spaces, bad starts, or unsupported characters", () => {
    expect(isValidTemplateName("")).toBe(false);
    expect(isValidTemplateName("   ")).toBe(false);
    expect(isValidTemplateName(null)).toBe(false);
    expect(isValidTemplateName(undefined)).toBe(false);
    expect(isValidTemplateName("1tpl")).toBe(false);
    expect(isValidTemplateName(".tpl")).toBe(false);
    expect(isValidTemplateName("-tpl")).toBe(false);
    expect(isValidTemplateName("snip list")).toBe(false);
    expect(isValidTemplateName("snip/list")).toBe(false);
    expect(isValidTemplateName("tpl\u00e9")).toBe(false);
  });
});

describe("globalTemplateValue", () => {
  it("returns empty for missing detail or globalTemplate", () => {
    expect(globalTemplateValue(null)).toBe("");
    expect(globalTemplateValue(undefined)).toBe("");
    expect(globalTemplateValue({})).toBe("");
    expect(globalTemplateValue({ globalTemplate: null })).toBe("");
  });

  it("prefers a trimmed stringValue over uuid parts", () => {
    expect(
      globalTemplateValue({
        globalTemplate: { stringValue: "  0-4-10  ", uuid: 10, hostId: 0 },
      }),
    ).toBe("0-4-10");
  });

  it("falls back to hostId-4-uuid when stringValue is missing/blank", () => {
    expect(
      globalTemplateValue({ globalTemplate: { uuid: 12, hostId: 3 } }),
    ).toBe("3-4-12");
    expect(globalTemplateValue({ globalTemplate: { uuid: 12 } })).toBe(
      "0-4-12",
    );
    expect(
      globalTemplateValue({ globalTemplate: { stringValue: "   ", uuid: 5, hostId: 1 } }),
    ).toBe("1-4-5");
  });

  it("returns empty when uuid is not positive", () => {
    expect(globalTemplateValue({ globalTemplate: { uuid: 0, hostId: 1 } })).toBe(
      "",
    );
    expect(
      globalTemplateValue({ globalTemplate: { uuid: -1, hostId: 1 } }),
    ).toBe("");
    expect(
      globalTemplateValue({ globalTemplate: { stringValue: "" } }),
    ).toBe("");
  });
});

describe("enumOptions", () => {
  const values = ["Shared", "Local"] as const;

  it("returns a copy of the catalog values when current is in-catalog or blank", () => {
    const inCatalog = enumOptions(values, "Shared");
    expect(inCatalog).toEqual(["Shared", "Local"]);
    expect(inCatalog).not.toBe(values);

    expect(enumOptions(values, "")).toEqual(["Shared", "Local"]);
    expect(enumOptions(values, "   ")).toEqual(["Shared", "Local"]);
  });

  it("prepends an out-of-catalog current value (trimmed) so it stays selectable", () => {
    expect(enumOptions(values, "  Custom  ")).toEqual([
      "Custom",
      "Shared",
      "Local",
    ]);
    expect(enumOptions(values, "local")).toEqual([
      "local",
      "Shared",
      "Local",
    ]);
  });

  it("does not mutate the source values array", () => {
    const source = ["A", "B"];
    const out = enumOptions(source, "C");
    expect(out).toEqual(["C", "A", "B"]);
    expect(source).toEqual(["A", "B"]);
  });
});
