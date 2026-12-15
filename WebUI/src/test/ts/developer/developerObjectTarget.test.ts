/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import {
  communityVisibilityObjectId,
  communityVisibilitySectionForType,
  formatMissingTargetNotice,
  matchTargetRow,
  normalizeObjectTargetId,
} from "../../../main/ts/developer/developerObjectTarget";
import { DEV_MSG } from "../../../main/ts/developer/messages";

describe("developerObjectTarget", () => {
  it("normalizes blank and non-string ids to null", () => {
    expect(normalizeObjectTargetId("  ")).toBeNull();
    expect(normalizeObjectTargetId(null)).toBeNull();
    expect(normalizeObjectTargetId(undefined)).toBeNull();
    expect(normalizeObjectTargetId(42)).toBeNull();
    expect(normalizeObjectTargetId(" perc.page ")).toBe("perc.page");
  });

  it("matches rows exactly first, then case-insensitively", () => {
    const rows = [{ name: "percPage" }, { name: "percblog" }];
    expect(matchTargetRow(rows, "percPage", (r) => r.name)).toEqual({
      name: "percPage",
    });
    expect(matchTargetRow(rows, "PERCPAGE", (r) => r.name)).toEqual({
      name: "percPage",
    });
    expect(matchTargetRow(rows, "missing", (r) => r.name)).toBeUndefined();
    expect(matchTargetRow(rows, "", (r) => r.name)).toBeUndefined();
  });

  it("maps community visibility types to peer sections", () => {
    expect(communityVisibilitySectionForType("NODEDEF")).toBe("content-types");
    expect(communityVisibilitySectionForType("template")).toBe("templates");
    expect(communityVisibilitySectionForType("SLOT")).toBe("slots");
    expect(communityVisibilitySectionForType("DISPLAY_FORMAT")).toBe(
      "display-formats",
    );
    expect(communityVisibilitySectionForType("SEARCH_DEF")).toBe("searches");
    expect(communityVisibilitySectionForType("VIEW_DEF")).toBe("views");
    expect(communityVisibilitySectionForType("SITE")).toBe("sites");
    expect(communityVisibilitySectionForType("WORKFLOW")).toBe("workflows");
    expect(communityVisibilitySectionForType("ACTION")).toBe("action-menus");
    expect(communityVisibilitySectionForType("ITEM_FILTER")).toBe("item-filters");
    expect(communityVisibilitySectionForType("ROLE")).toBeNull();
    expect(communityVisibilitySectionForType("")).toBeNull();
    expect(communityVisibilitySectionForType(null)).toBeNull();
  });

  it("prefers name, then guid, then id for visible objects", () => {
    expect(communityVisibilityObjectId({ name: "percPage" })).toBe("percPage");
    expect(
      communityVisibilityObjectId({ guid: { stringValue: "0-2-301" } }),
    ).toBe("0-2-301");
    expect(communityVisibilityObjectId({ id: 7 })).toBe("7");
    expect(communityVisibilityObjectId({})).toBeNull();
  });

  it("formats the missing-object notice with the catalog token", () => {
    expect(formatMissingTargetNotice("perc.page")).toBe(
      DEV_MSG.OBJ_TARGET_MISSING.replace("{0}", "perc.page"),
    );
  });
});
