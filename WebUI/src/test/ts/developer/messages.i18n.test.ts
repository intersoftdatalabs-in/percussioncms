/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { describe, expect, it } from "vitest";
import { DEV_MSG, DEV_MSG_KEYS } from "../../../main/ts/developer/messages";
import { fallbackLabelFromKey } from "../../../main/ts/i18n/message";

describe("Developer DEV_MSG i18n keys", () => {
  it("uses perc.ui.developer@ catalog keys", () => {
    expect(DEV_MSG_KEYS.TITLE).toBe("perc.ui.developer@Developer");
    expect(DEV_MSG_KEYS.TITLE.startsWith("perc.ui.developer@")).toBe(true);
    for (const [name, key] of Object.entries(DEV_MSG_KEYS)) {
      expect(key.startsWith("perc.ui.developer@"), name).toBe(true);
      expect(key.length).toBeGreaterThan("perc.ui.developer@".length);
    }
  });

  it("resolves English fallback without I18N global", () => {
    expect(DEV_MSG.TITLE).toBe("Developer");
    expect(DEV_MSG.CATALOG_CONFIRM_TITLE).toBe("Confirm delete");
    expect(DEV_MSG.CATALOG_CONFIRM_SUBMIT).toBe("Delete");
    expect(DEV_MSG.TAB_CONTENT_TYPES).toBe("Content Types");
    expect(DEV_MSG.TAB_FILE_EXPLORER).toBe("File Explorer");
    expect(DEV_MSG.TAB_DATABASE_EXPLORER).toBe("Database Explorer");
    expect(DEV_MSG.TAB_PROBLEMS).toBe("Problems");
    expect(DEV_MSG.TAB_OBJECT_SORTER).toBe("Object Sorter");
    expect(DEV_MSG.ACL_SAVED).toBe("Object ACL saved.");
    expect(DEV_MSG.LOCK_EDIT).toBe("Edit");
    expect(DEV_MSG.LOCK_SAVE).toBe("Save");
    expect(DEV_MSG.LOCK_CANCEL).toBe("Cancel");
    expect(DEV_MSG.LOCK_ICON_LOCKED_LABEL).toBe("Locked. Activate for lock details.");
    expect(DEV_MSG.LOCK_ICON_UNLOCKED_LABEL).toBe("Not locked");
    expect(DEV_MSG.CT_RETRY).toBe("Retry");
    expect(DEV_MSG.TPL_RETRY).toBe("Retry");
    expect(DEV_MSG.CT_EDIT_DISCARDED).toBe("Changes discarded. Lock released.");
    expect(DEV_MSG.CT_FORM_SEARCH_INDEXING).toBe("Search indexing");
    expect(DEV_MSG.CT_FORM_HIDE_FROM_MENU).toBe("Hide from menu");
    expect(DEV_MSG.CT_SI_LOAD_ERROR).toBe("Could not load search indexing. Default is on.");
    expect(DEV_MSG.CT_ICON).toBe("Icon strategy");
    expect(DEV_MSG.CT_ICON_LOAD_ERROR).toBe("Could not load icon strategy.");
    expect(DEV_MSG.CT_ICON_SAVE_ERROR).toBe("Could not save icon strategy.");
    expect(DEV_MSG.CT_CONTROL_PROPS).toBe("Control property values");
    expect(DEV_MSG.CT_INCLUDE).toBe("Include system or shared field");
    expect(DEV_MSG.CT_INCLUDE_ACTION).toBe("Include field");
    expect(DEV_MSG.CT_FIELDS_TABLE_REGION).toBe(
      "Fields table (scrollable horizontally)",
    );
    expect(DEV_MSG.CTL_SAVE_HINT).toContain("blank description is cleared");
    expect("CTL_GAP_USER" in DEV_MSG_KEYS).toBe(false);
  });

  it("resolves content-type import/export forbidden and drop hints", () => {
    expect(DEV_MSG.CT_IMPORT_FORBIDDEN).toBe(
      "Admin role is required to import content types.",
    );
    expect(DEV_MSG.CT_EXPORT_FORBIDDEN).toBe(
      "Admin role is required to export content types.",
    );
    expect(DEV_MSG.CT_IMPORT_DROP_HINT).toBe("Or drop an ItemDefData XML file here.");
  });

  it("prunes dead *_GAP_* and PLACEHOLDER_* keys (#8685)", () => {
    const pruned = [
      "IF_GAP_RULE_EDIT",
      "DF_GAP_WRITE",
      "DF_GAP_COLUMNS_EDIT",
      "DF_GAP_COMMUNITIES",
      "AM_GAP_CHILDREN",
      "AM_GAP_UI03",
      "AM_GAP_VISIBILITY",
      "VW_GAP_FIELDS",
      "EX_GAP_METHODS",
      "WF_GAP_WRITE",
      "CFG_GAP_SAVE",
      "CFG_GAP_LOCK",
      "CTL_GAP_XSL",
      "PLACEHOLDER_TITLE",
      "PLACEHOLDER_BODY",
    ];
    for (const name of pruned) {
      expect(name in DEV_MSG_KEYS, name).toBe(false);
    }
  });

  it("fallbackLabelFromKey extracts text after @", () => {
    expect(fallbackLabelFromKey("perc.ui.developer@Hello")).toBe("Hello");
    expect(fallbackLabelFromKey("perc.ui.developer@A / B")).toBe("A / B");
  });
});
