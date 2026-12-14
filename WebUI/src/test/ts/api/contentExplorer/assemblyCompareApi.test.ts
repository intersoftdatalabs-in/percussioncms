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
import { parseAssemblyRevisionCompare } from "../../../../main/ts/api/contentExplorer/assemblyCompareApi";

describe("parseAssemblyRevisionCompare", () => {
  it("parses the AssemblyRevisionCompare envelope", () => {
    const out = parseAssemblyRevisionCompare({
      AssemblyRevisionCompare: {
        contentId: 42,
        templateId: 7,
        rev1: 1,
        rev2: 2,
        leftPreviewUrl: "/Rhythmyx/assembler/render?sys_revision=1",
        rightPreviewUrl: "/Rhythmyx/assembler/render?sys_revision=2",
        fields: [
          {
            name: "sys_title",
            label: "sys_title",
            leftValue: "one",
            rightValue: "two",
            changed: true,
          },
        ],
        slots: [
          {
            slotId: 5,
            name: "main",
            label: "Main",
            changed: true,
            leftItems: [
              { contentId: 201, name: "Snippet 201", templateId: 9, sortRank: 1 },
            ],
            rightItems: [
              { contentId: 202, name: "Snippet 202", templateId: 9, sortRank: 1 },
            ],
            added: [202],
            removed: [201],
            moved: [],
          },
        ],
      },
    });

    expect(out.contentId).toBe(42);
    expect(out.templateId).toBe(7);
    expect(out.rev1).toBe(1);
    expect(out.rev2).toBe(2);
    expect(out.fields).toHaveLength(1);
    expect(out.fields[0].changed).toBe(true);
    expect(out.slots).toHaveLength(1);
    expect(out.slots[0].added).toEqual([202]);
    expect(out.slots[0].removed).toEqual([201]);
  });

  it("accepts the PascalCase XML twin shape", () => {
    const out = parseAssemblyRevisionCompare({
      ContentId: 9,
      TemplateId: 3,
      Rev1: 1,
      Rev2: 2,
      Fields: [{ Name: "body", LeftValue: "a", RightValue: "b", Changed: true }],
      Slots: [
        {
          SlotId: 4,
          Name: "lead",
          LeftItems: [],
          RightItems: [],
          Added: [],
          Removed: [],
          Moved: [],
        },
      ],
    });
    expect(out.contentId).toBe(9);
    expect(out.fields[0].name).toBe("body");
    expect(out.slots[0].slotId).toBe(4);
    expect(out.slots[0].label).toBe("lead");
  });

  it("drops rows without a usable field name or slot/item id", () => {
    const out = parseAssemblyRevisionCompare({
      contentId: 1,
      fields: [{ name: "  " }, { name: "ok", leftValue: "v", rightValue: "v" }],
      slots: [
        { slotId: 0 },
        {
          slotId: 2,
          leftItems: [{ contentId: 0, name: "junk" }, { contentId: 7 }],
          rightItems: [],
        },
      ],
    });
    expect(out.fields.map((f) => f.name)).toEqual(["ok"]);
    expect(out.slots).toHaveLength(1);
    expect(out.slots[0].leftItems.map((i) => i.contentId)).toEqual([7]);
    expect(out.slots[0].leftItems[0].name).toBe("");
    expect(out.slots[0].name).toBe("2");
  });

  it("throws when the compare body is missing", () => {
    expect(() => parseAssemblyRevisionCompare(null)).toThrow(/empty/i);
    expect(() => parseAssemblyRevisionCompare([])).toThrow(/empty/i);
  });
});
