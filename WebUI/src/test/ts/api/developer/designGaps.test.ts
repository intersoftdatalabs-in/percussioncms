/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  designGapCode,
  designGapKey,
  formatDesignGap,
  normalizeDesignGapList,
  toDesignGap,
} from "../../../../main/ts/api/developer/designGaps";

describe("designGaps helpers (REST-GAPS-01)", () => {
  it("formatDesignGap prefers message over code", () => {
    expect(formatDesignGap({ code: "CT_ITEM_EXITS", message: "Item exits not exposed" })).toBe(
      "Item exits not exposed",
    );
  });

  it("formatDesignGap falls back to code when message empty", () => {
    expect(formatDesignGap({ code: "CT_ITEM_EXITS", message: "  " })).toBe("CT_ITEM_EXITS");
    expect(formatDesignGap({ code: "ONLY" })).toBe("ONLY");
  });

  it("formatDesignGap handles nullish and empty gaps", () => {
    expect(formatDesignGap(null)).toBe("");
    expect(formatDesignGap(undefined)).toBe("");
    expect(formatDesignGap({})).toBe("");
  });

  it("designGapKey uses code then message then index", () => {
    expect(designGapKey({ code: "A", message: "m" }, 0)).toBe("A");
    expect(designGapKey({ message: "only-msg" }, 1)).toBe("only-msg");
    expect(designGapKey({}, 2)).toBe("2");
  });

  it("designGapCode returns code only for structured gaps", () => {
    expect(designGapCode({ code: "X", message: "m" })).toBe("X");
    expect(designGapCode({ message: "no-code" })).toBeUndefined();
    expect(designGapCode(null)).toBeUndefined();
  });
});

describe("toDesignGap / normalizeDesignGapList wire boundary (#9073)", () => {
  it("coerces legacy free-text strings to { message } and drops blanks", () => {
    expect(toDesignGap("legacy gap text")).toEqual({ message: "legacy gap text" });
    expect(toDesignGap("   ")).toBeNull();
    expect(normalizeDesignGapList("legacy gap text")).toEqual([{ message: "legacy gap text" }]);
    expect(normalizeDesignGapList("")).toEqual([]);
  });

  it("keeps structured gaps and drops non-string code/message fields", () => {
    expect(toDesignGap({ code: "A", message: "m", extra: 1 })).toEqual({ code: "A", message: "m" });
    expect(toDesignGap({ code: "ONLY" })).toEqual({ code: "ONLY" });
    expect(toDesignGap({ message: 5 })).toBeNull();
    expect(toDesignGap({ unrelated: true })).toBeNull();
    expect(toDesignGap(7)).toBeNull();
    expect(toDesignGap(null)).toBeNull();
  });

  it("coerces legacy strings inside arrays and JAXB envelopes", () => {
    expect(normalizeDesignGapList(["legacy", { code: "B", message: "two" }, 3])).toEqual([
      { message: "legacy" },
      { code: "B", message: "two" },
    ]);
    expect(normalizeDesignGapList({ DesignGap: "legacy" })).toEqual([{ message: "legacy" }]);
    expect(normalizeDesignGapList({ designGaps: [{ code: "C" }] })).toEqual([{ code: "C" }]);
    expect(normalizeDesignGapList({ empty: true })).toEqual([]);
    expect(normalizeDesignGapList(null)).toEqual([]);
  });
});
