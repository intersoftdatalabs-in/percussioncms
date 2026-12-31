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
 * Persisted page-template switch model (#9661, parent #8960): the
 * page-owned override summary (locked/empty regions never count) and
 * the session/selection guard precedence the AssemblyHost dialog and
 * confirm paths share.
 */

import { describe, expect, it } from "vitest";
import type { PageRegionWire } from "../../../main/ts/api/pages/pagesApi";
import {
  pageOwnedOverrideRegionNames,
  pageTemplateSwitchBlockReason,
  summarizePageTemplateSwitch,
} from "../../../main/ts/assembly/pageTemplateSwitch";

function region(
  name: string,
  editable: boolean,
  widgetCount: number,
): PageRegionWire {
  return {
    name,
    editable,
    widgets: Array.from({ length: widgetCount }, (_, index) => ({
      id: `w-${name}-${index}`,
      name: `Widget${index}`,
      type: "hero",
      editable: true,
    })),
  };
}

const REGIONS: PageRegionWire[] = [
  region("Header", false, 1),
  region("Main", true, 2),
  region("Sidebar", true, 1),
  region("Empty", true, 0),
  region("Main", true, 1),
  region("  ", true, 1),
];

describe("pageOwnedOverrideRegionNames (#9661)", () => {
  it("keeps unlocked regions with widgets only, deduped in order", () => {
    expect(pageOwnedOverrideRegionNames(REGIONS)).toEqual([
      "Main",
      "Sidebar",
    ]);
    expect(pageOwnedOverrideRegionNames([])).toEqual([]);
    expect(
      pageOwnedOverrideRegionNames([region("Header", false, 3)]),
    ).toEqual([]);
    // Fail-closed lock semantics: editable absent reads as locked.
    expect(
      pageOwnedOverrideRegionNames([{ name: "Legacy", widgets: [{}] }]),
    ).toEqual([]);
  });
});

describe("summarizePageTemplateSwitch (#9661)", () => {
  it("names only the overrides missing from a known target layout", () => {
    expect(
      summarizePageTemplateSwitch(REGIONS, ["Header", "Main", "Footer"]),
    ).toEqual({
      overrideNames: ["Main", "Sidebar"],
      atRiskNames: ["Sidebar"],
      targetKnown: true,
      sourceKnown: true,
    });
    expect(summarizePageTemplateSwitch(REGIONS, ["Main", "Sidebar"])).toEqual(
      {
        overrideNames: ["Main", "Sidebar"],
        atRiskNames: [],
        targetKnown: true,
        sourceKnown: true,
      },
    );
  });

  it("puts every override at risk when the target layout is unknown", () => {
    expect(summarizePageTemplateSwitch(REGIONS, null)).toEqual({
      overrideNames: ["Main", "Sidebar"],
      atRiskNames: ["Main", "Sidebar"],
      targetKnown: false,
      sourceKnown: true,
    });
  });
});

describe("pageTemplateSwitchBlockReason (#9661)", () => {
  const base = {
    isPage: true,
    previewOnly: false,
    dirty: false,
    checkedOutToOther: false,
    writeLocked: false,
    selectedId: "9",
    currentId: "7",
    allowedIds: ["7", "9"],
  };

  it("allows a clean page switch to an allowed different template", () => {
    expect(pageTemplateSwitchBlockReason(base)).toBeNull();
  });

  it("reports session guards in precedence order", () => {
    expect(
      pageTemplateSwitchBlockReason({ ...base, isPage: false, dirty: true }),
    ).toBe("not-page");
    expect(
      pageTemplateSwitchBlockReason({
        ...base,
        previewOnly: true,
        dirty: true,
      }),
    ).toBe("preview-only");
    expect(
      pageTemplateSwitchBlockReason({
        ...base,
        dirty: true,
        checkedOutToOther: true,
        writeLocked: true,
      }),
    ).toBe("dirty");
    expect(
      pageTemplateSwitchBlockReason({
        ...base,
        checkedOutToOther: true,
        writeLocked: true,
      }),
    ).toBe("checked-out");
    expect(
      pageTemplateSwitchBlockReason({ ...base, writeLocked: true }),
    ).toBe("write-locked");
  });

  it("gates blank, unchanged, and forbidden selections", () => {
    expect(pageTemplateSwitchBlockReason({ ...base, selectedId: " " })).toBe(
      "blank",
    );
    expect(pageTemplateSwitchBlockReason({ ...base, selectedId: "7" })).toBe(
      "unchanged",
    );
    expect(pageTemplateSwitchBlockReason({ ...base, selectedId: "11" })).toBe(
      "forbidden",
    );
  });
});
