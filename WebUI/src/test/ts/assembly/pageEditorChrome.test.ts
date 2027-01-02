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
import type { ContentTypeFieldSummary } from "../../../main/ts/api/developer/types";
import type { EditorFieldRow } from "../../../main/ts/editor/controlKinds";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import {
  buildPageMetadataPanel,
  isPageMetadataFieldName,
  metadataDirtyFieldNames,
  metadataDraftFromApplyPatch,
  metadataFieldEdits,
  validateMetadataDraft,
} from "../../../main/ts/assembly/pageEditorChrome";

const payload: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "Admin",
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "sys_title", value: "Home" },
    { name: "page_title", value: "Home page" },
    { name: "page_description", value: "Welcome home" },
    { name: "page_noindex", value: "true" },
  ],
};

const schema: ContentTypeFieldSummary[] = [
  { name: "displaytitle", label: "Display title", control: "sys_EditBox" },
  { name: "sys_title", label: "Title", control: "sys_EditBox", required: true },
  {
    name: "page_title",
    label: "Browser title",
    control: "sys_EditBox",
    required: true,
  },
  {
    name: "page_description",
    label: "Description",
    control: "sys_TextArea",
  },
  {
    name: "page_noindex",
    label: "No index",
    control: "sys_SingleCheckBox",
    dataType: "boolean",
  },
];

describe("pageEditorChrome helpers (spec 998 T016)", () => {
  it("builds grouped page metadata rows only from metadata group fields", () => {
    const model = buildPageMetadataPanel(payload, schema);
    expect(model.rows.map((row) => row.name)).toEqual([
      "sys_title",
      "page_title",
      "page_description",
      "page_noindex",
    ]);
    expect(model.rows.map((row) => row.name)).not.toContain("displaytitle");
    expect(model.ungrouped).toEqual([]);
    const summary = model.sections.find((s) => s.id === "page-summary");
    expect(summary?.rows.map((row) => row.name)).toEqual(["sys_title"]);
    const seo = model.sections.find((s) => s.id === "seo");
    expect(seo?.rows.map((row) => row.name)).toEqual([
      "page_title",
      "page_description",
      "page_noindex",
    ]);
    const noIndex = model.rows.find((row) => row.name === "page_noindex");
    expect(noIndex?.kind).toBe("yesno");
    // Legacy boolean spellings canonicalize so the select shows the value.
    expect(noIndex?.value).toBe("yes");
    const description = model.rows.find(
      (row) => row.name === "page_description",
    );
    expect(description?.kind).toBe("longtext");
  });

  it("returns an empty model without a payload", () => {
    expect(buildPageMetadataPanel(null, schema)).toEqual({
      rows: [],
      sections: [],
      ungrouped: [],
    });
  });

  it("recognizes metadata group field names case-insensitively", () => {
    expect(isPageMetadataFieldName("PAGE_TITLE")).toBe(true);
    expect(isPageMetadataFieldName(" page_noindex ")).toBe(true);
    expect(isPageMetadataFieldName("displaytitle")).toBe(false);
  });

  it("derives dirty names and item-field edits for changed metadata rows", () => {
    const rows = buildPageMetadataPanel(payload, schema).rows;
    expect(metadataDirtyFieldNames(rows, {})).toEqual([]);
    expect(
      metadataDirtyFieldNames(rows, { sys_title: "Home", page_title: "New" }),
    ).toEqual(["page_title"]);
    expect(
      metadataFieldEdits(
        42,
        rows,
        { page_title: "New", page_noindex: "no", page_description: "Welcome home" },
      ),
    ).toEqual([
      { contentId: "42", name: "page_title", value: "New" },
      { contentId: "42", name: "page_noindex", value: "no", dataType: "boolean" },
    ]);
    expect(metadataFieldEdits(null, rows, { page_title: "New" })).toEqual([]);
    const dateRow: EditorFieldRow = {
      name: "sys_contentpostdate",
      value: "2026-12-01",
      label: "Post date",
      readOnly: false,
      kind: "date",
      required: false,
    };
    expect(
      metadataFieldEdits(42, [dateRow], {
        sys_contentpostdate: "2026-12-24",
      }),
    ).toEqual([
      {
        contentId: "42",
        name: "sys_contentpostdate",
        value: "2026-12-24",
        dataType: "date",
      },
    ]);
  });

  it("refuses NUL and blank required metadata edits before save", () => {
    const rows = buildPageMetadataPanel(payload, schema).rows;
    // Untouched required blank / NUL values do not block an unrelated save.
    expect(validateMetadataDraft(rows, {})).toEqual([]);
    expect(
      validateMetadataDraft(rows, { sys_title: "Home", page_title: "   " }),
    ).toEqual([
      { name: "page_title", reason: "required", kind: "text" },
    ]);
    expect(
      validateMetadataDraft(rows, {
        page_description: "bad\u0000text",
      }),
    ).toEqual([
      { name: "page_description", reason: "nul", kind: "longtext" },
    ]);
  });

  it("refuses unsafe HTML metadata edits before save (#9846)", () => {
    const rows = [
      {
        name: "page_description",
        value: "<p>Safe</p>",
        control: "sys_default_richtext_editor",
        label: "Body",
        readOnly: false,
        kind: "html",
        required: false,
      },
    ] as unknown as Parameters<typeof validateMetadataDraft>[0];
    expect(
      validateMetadataDraft(rows, {
        page_description: '<p onclick="alert(1)">x</p>',
      }),
    ).toEqual([
      { name: "page_description", reason: "unsafe", kind: "html" },
    ]);
    expect(
      validateMetadataDraft(rows, {
        page_description: "<p>Safe change</p>",
      }),
    ).toEqual([]);
  });

  it("patches only this item's metadata rows from an applied autosave draft", () => {
    const rows = buildPageMetadataPanel(payload, schema).rows;
    expect(
      metadataDraftFromApplyPatch(42, rows, {
        "42\npage_title": "Restored title",
        "page_noindex": "no",
        "99\npage_title": "Snippet title",
        "displaytitle": "Not metadata",
      }),
    ).toEqual({ page_title: "Restored title", page_noindex: "no" });
  });
});
