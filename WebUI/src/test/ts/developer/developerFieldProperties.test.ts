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
  draftDirty,
  draftFromFieldProperties,
  fieldPropertyPatch,
  withMultiFieldQuery,
} from "../../../main/ts/developer/developerFieldProperties";
import type { DesignFieldPropertyDraft } from "../../../main/ts/developer/developerFieldProperties";

function draft(
  overrides: Partial<DesignFieldPropertyDraft> = {},
): DesignFieldPropertyDraft {
  return {
    label: "Title",
    control: "sys_control",
    storageSize: "50",
    defaultValue: "untitled",
    mimeTypeMode: "default",
    mimeTypeValue: "",
    mnemonic: "t",
    errorLabel: "Title error",
    showInPreview: true,
    showClearBinary: false,
    includeInMultiFieldQuery: true,
    visibleToGlobalQuery: true,
    enableTransformation: false,
    tokenizeSearchContent: false,
    ...overrides,
  };
}

describe("draftFromFieldProperties", () => {
  it("returns safe defaults for undefined input", () => {
    expect(draftFromFieldProperties(undefined)).toEqual({
      label: "",
      control: "",
      storageSize: "",
      defaultValue: "",
      mimeTypeMode: "default",
      mimeTypeValue: "",
      mnemonic: "",
      errorLabel: "",
      showInPreview: false,
      showClearBinary: false,
      includeInMultiFieldQuery: false,
      visibleToGlobalQuery: false,
      enableTransformation: false,
      tokenizeSearchContent: false,
    });
  });

  it("maps loaded fields and coerces storageSize to a string", () => {
    expect(
      draftFromFieldProperties({
        label: "Title",
        control: "sys_control",
        storageSize: 50,
        defaultValue: "untitled",
        mimeTypeMode: "inline",
        mimeTypeValue: "text/plain",
        mnemonic: "t",
        errorLabel: "Title required",
        showInPreview: true,
        showClearBinary: true,
        enableTransformation: true,
        tokenizeSearchContent: true,
      }),
    ).toEqual({
      label: "Title",
      control: "sys_control",
      storageSize: "50",
      defaultValue: "untitled",
      mimeTypeMode: "inline",
      mimeTypeValue: "text/plain",
      mnemonic: "t",
      errorLabel: "Title required",
      showInPreview: true,
      showClearBinary: true,
      includeInMultiFieldQuery: false,
      visibleToGlobalQuery: false,
      enableTransformation: true,
      tokenizeSearchContent: true,
    });
  });

  it("keeps numeric zero as storageSize '0'", () => {
    expect(draftFromFieldProperties({ storageSize: 0 }).storageSize).toBe("0");
  });

  it("prefers visibleToGlobalQuery over includeInMultiFieldQuery for both FTS aliases", () => {
    const visibleWins = draftFromFieldProperties({
      visibleToGlobalQuery: true,
      includeInMultiFieldQuery: false,
    });
    expect(visibleWins.visibleToGlobalQuery).toBe(true);
    expect(visibleWins.includeInMultiFieldQuery).toBe(true);

    const fallback = draftFromFieldProperties({
      includeInMultiFieldQuery: true,
    });
    expect(fallback.visibleToGlobalQuery).toBe(true);
    expect(fallback.includeInMultiFieldQuery).toBe(true);

    const visibleFalseWins = draftFromFieldProperties({
      visibleToGlobalQuery: false,
      includeInMultiFieldQuery: true,
    });
    expect(visibleFalseWins.visibleToGlobalQuery).toBe(false);
    expect(visibleFalseWins.includeInMultiFieldQuery).toBe(false);
  });
});

describe("fieldPropertyPatch", () => {
  it("returns an empty patch when nothing changed", () => {
    const start = draft();
    expect(fieldPropertyPatch(start, draft())).toEqual({});
    expect(draftDirty(start, draft())).toBe(false);
  });

  it("trims a changed label", () => {
    const patch = fieldPropertyPatch(draft(), draft({ label: "  Heading  " }));
    expect(patch).toEqual({ label: "Heading" });
    expect(draftDirty(draft(), draft({ label: "  Heading  " }))).toBe(true);
  });

  it("includes only changed scalar fields", () => {
    expect(
      fieldPropertyPatch(draft(), draft({ control: "sys_new" })),
    ).toEqual({ control: "sys_new" });
    expect(
      fieldPropertyPatch(draft(), draft({ defaultValue: "" })),
    ).toEqual({ defaultValue: "" });
    expect(
      fieldPropertyPatch(draft(), draft({ mnemonic: "h" })),
    ).toEqual({ mnemonic: "h" });
    expect(
      fieldPropertyPatch(draft(), draft({ errorLabel: "" })),
    ).toEqual({ errorLabel: "" });
  });

  it("sends mimeTypeMode and mimeTypeValue together when either changes", () => {
    expect(
      fieldPropertyPatch(draft(), draft({ mimeTypeMode: "inline" })),
    ).toEqual({ mimeTypeMode: "inline", mimeTypeValue: "" });
    expect(
      fieldPropertyPatch(draft(), draft({ mimeTypeValue: "text/html" })),
    ).toEqual({ mimeTypeMode: "default", mimeTypeValue: "text/html" });
  });

  it("sends boolean flags only when toggled", () => {
    expect(
      fieldPropertyPatch(draft(), draft({ showInPreview: false })),
    ).toEqual({ showInPreview: false });
    expect(
      fieldPropertyPatch(draft(), draft({ showClearBinary: true })),
    ).toEqual({ showClearBinary: true });
    expect(
      fieldPropertyPatch(draft(), draft({ enableTransformation: true })),
    ).toEqual({ enableTransformation: true });
    expect(
      fieldPropertyPatch(draft(), draft({ tokenizeSearchContent: true })),
    ).toEqual({ tokenizeSearchContent: true });
  });

  it("keeps both FTS visibility aliases in lockstep when either changes", () => {
    expect(
      fieldPropertyPatch(
        draft(),
        draft({ includeInMultiFieldQuery: false, visibleToGlobalQuery: false }),
      ),
    ).toEqual({
      includeInMultiFieldQuery: false,
      visibleToGlobalQuery: false,
    });

    const patch = fieldPropertyPatch(
      draft({ includeInMultiFieldQuery: false, visibleToGlobalQuery: false }),
      draft({ includeInMultiFieldQuery: true, visibleToGlobalQuery: true }),
    );
    expect(patch).toEqual({
      includeInMultiFieldQuery: true,
      visibleToGlobalQuery: true,
    });
  });
});

describe("withMultiFieldQuery", () => {
  it("updates both FTS aliases on a new object without mutating the input", () => {
    const start = draft({
      includeInMultiFieldQuery: false,
      visibleToGlobalQuery: false,
    });
    const next = withMultiFieldQuery(start, true);
    expect(next).not.toBe(start);
    expect(next.includeInMultiFieldQuery).toBe(true);
    expect(next.visibleToGlobalQuery).toBe(true);
    expect(start.includeInMultiFieldQuery).toBe(false);
    expect(start.visibleToGlobalQuery).toBe(false);

    const cleared = withMultiFieldQuery(next, false);
    expect(cleared.includeInMultiFieldQuery).toBe(false);
    expect(cleared.visibleToGlobalQuery).toBe(false);
    expect(next.includeInMultiFieldQuery).toBe(true);
  });
});
