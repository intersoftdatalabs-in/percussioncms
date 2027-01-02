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
  applyContentTypeDefaults,
  choiceVariantForControl,
  classifyEditorControl,
  isEditorFieldRequired,
  isSchemaInjectedKind,
  maxLengthFromStorageSize,
  mergeEditorRows,
} from "../../../main/ts/editor/controlKinds";
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";

describe("classifyEditorControl", () => {
  it("maps TinyMCE / file / image / keyword / community controls", () => {
    expect(classifyEditorControl({ control: "sys_tinymce" }, "body")).toBe("html");
    // #7873: pre-EditLive rich-text control stored on ancient content types.
    expect(classifyEditorControl({ control: "sys_eWebEditPro" }, "body")).toBe("html");
    // #6834 rename: the new emitted name maps to html; the legacy alias
    // keeps working until the installer upgrade task migrates stored types.
    expect(classifyEditorControl({ control: "sys_default_richtext_editor" }, "body")).toBe(
      "html",
    );
    expect(classifyEditorControl({ control: "sys_File" }, "item_file_attachment")).toBe(
      "file",
    );
    expect(classifyEditorControl({ control: "sys_webImageFX" }, "img")).toBe("image");
    expect(classifyEditorControl({ control: "sys_DropDownSingle" }, "keywords")).toBe(
      "keyword",
    );
    expect(classifyEditorControl({ control: "sys_DropDownSingle" }, "sys_communityid")).toBe(
      "community",
    );
    expect(classifyEditorControl({ control: "sys_EditBox" }, "sys_title")).toBe("text");
    expect(classifyEditorControl({ control: "sys_CalendarSimple" }, "sys_contentstartdate")).toBe(
      "date",
    );
    expect(
      classifyEditorControl({ control: "sys_CalendarSimple", dataType: "datetime" }, "event_at"),
    ).toBe("datetime");
    expect(classifyEditorControl({ control: "sys_TextArea" }, "description")).toBe(
      "longtext",
    );
    expect(
      classifyEditorControl({ control: "sys_EditBox", dataType: "text" }, "sys_title"),
    ).toBe("text");
    expect(
      classifyEditorControl({ control: "sys_EditBox", dataType: "maxtext" }, "description"),
    ).toBe("longtext");
    expect(classifyEditorControl({ control: "sys_PageLink", dataType: "text" }, "page")).toBe(
      "link",
    );
    expect(
      classifyEditorControl({ control: "sys_EditBox", dataType: "link" }, "target"),
    ).toBe("link");
    expect(
      classifyEditorControl({ control: "sys_RelatedContentTable" }, "slots"),
    ).not.toBe("link");
    expect(classifyEditorControl({ control: "sys_Number", dataType: "integer" }, "qty")).toBe(
      "number",
    );
    expect(
      classifyEditorControl({ control: "sys_SingleCheckBox" }, "no_propagate"),
    ).toBe("yesno");
    expect(
      classifyEditorControl({ control: "sys_EditBox", dataType: "boolean" }, "flag"),
    ).toBe("yesno");
    expect(
      classifyEditorControl({ control: "sys_CheckBoxGroup" }, "tags"),
    ).not.toBe("yesno");
    expect(classifyEditorControl({ control: "sys_EditBox", dataType: "float" }, "rate")).toBe(
      "number",
    );
    expect(classifyEditorControl({ control: "sys_EditBox" }, "img_alt")).toBe("text");
    expect(
      classifyEditorControl({ control: "sys_webImageFX" }, "heroimage_alt"),
    ).toBe("text");
    expect(classifyEditorControl({ control: "sys_Table" }, "hours")).toBe("table");
    expect(classifyEditorControl({ control: "sys_EditBox", dataType: "table" }, "grid")).toBe(
      "table",
    );
    expect(classifyEditorControl({ control: "sys_RelatedContentTable" }, "slots")).not.toBe(
      "table",
    );
  });

  it("maps sys_HiddenInput to hidden regardless of data type (#8204)", () => {
    expect(classifyEditorControl({ control: "sys_HiddenInput" }, "secret")).toBe(
      "hidden",
    );
    expect(
      classifyEditorControl({ control: "sys_HiddenInput", dataType: "link" }, "secret"),
    ).toBe("hidden");
    expect(classifyEditorControl({ control: "sys_EditBox" }, "secret")).toBe("text");
    // A hidden field is never injected schema-only: an empty injected value
    // would overwrite the stored one on save.
    expect(isSchemaInjectedKind("hidden")).toBe(false);
  });
});

describe("mergeEditorRows", () => {
  const payload: ItemEditorFields = {
    contentId: "42",
    contentType: "percRichText",
    name: "Intro",
    checkoutUser: "admin",
    fields: [{ name: "sys_title", value: "Intro" }],
  };

  it("uses content-type labels and injects schema-only rich controls", () => {
    const rows = mergeEditorRows(payload, [
      { name: "sys_title", label: "Title", control: "sys_EditBox" },
      { name: "text", label: "Body", control: "sys_default_richtext_editor" },
      { name: "img", label: "Image", control: "sys_webImageFX" },
      { name: "keywords", label: "Keywords", control: "sys_DropDownSingle" },
      { name: "sys_communityid", label: "Community", control: "sys_DropDownSingle" },
    ]);
    expect(rows.find((r) => r.name === "sys_title")?.label).toBe("Title");
    expect(rows.find((r) => r.name === "text")?.kind).toBe("html");
    expect(rows.find((r) => r.name === "img")?.kind).toBe("image");
    expect(rows.find((r) => r.name === "keywords")?.kind).toBe("keyword");
    expect(rows.find((r) => r.name === "sys_communityid")?.kind).toBe("community");
  });

  it("copies required from the catalog flag or occurrence", () => {
    const rows = mergeEditorRows(payload, [
      { name: "sys_title", label: "Title", required: true },
      { name: "text", label: "Body", control: "sys_default_richtext_editor", occurrence: "required" },
      {
        name: "sys_communityid",
        label: "Community",
        control: "sys_DropDownSingle",
        required: true,
      },
    ]);
    expect(isEditorFieldRequired({ required: true })).toBe(true);
    expect(isEditorFieldRequired({ occurrence: "oneOrMore" })).toBe(true);
    expect(isEditorFieldRequired({ required: false, occurrence: "optional" })).toBe(
      false,
    );
    expect(rows.find((r) => r.name === "sys_title")?.required).toBe(true);
    expect(rows.find((r) => r.name === "text")?.required).toBe(true);
    const community = rows.find((r) => r.name === "sys_communityid");
    expect(community?.kind).toBe("community");
    expect(community?.required).toBe(true);
  });

  it("orders rows by content-type sequence with a deterministic fallback (#8204)", () => {
    const fields: ItemEditorFields = {
      contentId: "42",
      contentType: "percPage",
      name: "Intro",
      checkoutUser: "admin",
      fields: [
        { name: "zeta", value: "z" },
        { name: "alpha", value: "a" },
        { name: "middle", value: "m" },
      ],
    };
    const rows = mergeEditorRows(fields, [
      { name: "alpha", label: "Alpha", sequence: 2 },
      { name: "middle", label: "Middle", sequence: 0 },
      // zeta has no sequence: last, after every sequenced row.
    ]);
    expect(rows.map((r) => r.name)).toEqual(["middle", "alpha", "zeta"]);

    // No sequences at all: the incoming order is kept (stable sort), never
    // reshuffled by map iteration or an alphabetical rewrite.
    const unsequenced = mergeEditorRows(fields, [
      { name: "zeta", label: "Zeta" },
      { name: "alpha", label: "Alpha" },
      { name: "middle", label: "Middle" },
    ]);
    expect(unsequenced.map((r) => r.name)).toEqual(["zeta", "alpha", "middle"]);

    // Equal sequences tie-break by name so the order never depends on input.
    const tied = mergeEditorRows(fields, [
      { name: "zeta", label: "Zeta", sequence: 5 },
      { name: "alpha", label: "Alpha", sequence: 5 },
    ]);
    expect(tied.map((r) => r.name)).toEqual(["alpha", "zeta", "middle"]);
  });

  it("carries defaultValue and errorLabel from the catalog (#8204)", () => {
    const rows = mergeEditorRows(payload, [
      {
        name: "sys_title",
        label: "Title",
        defaultValue: "Untitled",
        errorLabel: "Title is not valid",
      },
      { name: "text", label: "Body", defaultValue: "   ", errorLabel: "" },
    ]);
    const title = rows.find((r) => r.name === "sys_title");
    expect(title?.defaultValue).toBe("Untitled");
    expect(title?.errorLabel).toBe("Title is not valid");
    const body = rows.find((r) => r.name === "text");
    expect(body?.defaultValue).toBeUndefined();
    expect(body?.errorLabel).toBeUndefined();
  });

  it("coerces numeric catalog defaults instead of crashing (#9827)", () => {
    // CXF/JAXB emits numeric-looking DTO strings as JSON numbers live:
    // percPage auto_generate_summary carries defaultValue 1 (number).
    // AssemblyHost merges rows via useMemo, so a raw .trim() here blanked
    // the whole Active Assembly host for real percPage items.
    const rows = mergeEditorRows(payload, [
      {
        name: "sys_title",
        label: "Title",
        defaultValue: 1 as unknown as string,
        errorLabel: 7 as unknown as string,
      },
    ]);
    const title = rows.find((r) => r.name === "sys_title");
    expect(title?.defaultValue).toBe("1");
    expect(title?.errorLabel).toBe("7");

    const seeded = applyContentTypeDefaults({ title: "" }, [
      { name: "title", defaultValue: 1 as unknown as string },
    ]);
    expect(seeded).toEqual({ title: "1" });
  });

  it("seeds defaults only into empty draft slots (#8204)", () => {
    const seeded = applyContentTypeDefaults(
      { title: "", body: "stored", upload: "", locked: "" },
      [
        { name: "title", defaultValue: "Untitled" },
        { name: "body", defaultValue: "ignored" },
        { name: "upload", control: "sys_File", defaultValue: "ignored.txt" },
        { name: "locked", defaultValue: "ignored", readOnly: true },
        { name: "", defaultValue: "ignored" },
      ],
    );
    expect(seeded).toEqual({
      title: "Untitled",
      body: "stored",
      upload: "",
      locked: "",
    });

    // Complex-child columns never seed the scalar draft (#8204).
    expect(
      applyContentTypeDefaults(
        { title: "" },
        [
          { name: "title", defaultValue: "Untitled" },
          { name: "childTitle", fieldSet: "related", defaultValue: "child" },
        ],
        ["related"],
      ),
    ).toEqual({ title: "Untitled" });

    const untouched = { title: "kept" };
    expect(applyContentTypeDefaults(untouched, [{ name: "title", defaultValue: "x" }])).toBe(
      untouched,
    );
  });
});

describe("choice catalog controls (#8170)", () => {
  it("maps single-choice controls to singlechoice", () => {
    expect(classifyEditorControl({ control: "sys_DropDownSingle" }, "color")).toBe(
      "singlechoice",
    );
    expect(classifyEditorControl({ control: "sys_RadioButtons" }, "color")).toBe(
      "singlechoice",
    );
    expect(classifyEditorControl({ control: "sys_ListBox" }, "color")).toBe(
      "singlechoice",
    );
    // Case-insensitive control names from stored content types.
    expect(classifyEditorControl({ control: "SYS_DROPDOWNSINGLE" }, "color")).toBe(
      "singlechoice",
    );
  });

  it("maps multi-choice controls to multichoice", () => {
    expect(classifyEditorControl({ control: "sys_DropDownMultiple" }, "tags")).toBe(
      "multichoice",
    );
    expect(classifyEditorControl({ control: "sys_CheckBoxGroup" }, "tags")).toBe(
      "multichoice",
    );
    expect(classifyEditorControl({ control: "sys_ListBoxMulti" }, "tags")).toBe(
      "multichoice",
    );
  });

  it("keeps keyword and community precedence over choice controls", () => {
    expect(classifyEditorControl({ control: "sys_DropDownSingle" }, "keywords")).toBe(
      "keyword",
    );
    expect(
      classifyEditorControl({ control: "sys_DropDownSingle" }, "sys_communityid"),
    ).toBe("community");
  });

  it("derives the widget presentation from the control name", () => {
    expect(choiceVariantForControl("sys_DropDownSingle")).toBe("dropdown");
    expect(choiceVariantForControl("sys_DropDownMultiple")).toBe("dropdown");
    expect(choiceVariantForControl("sys_RadioButtons")).toBe("radio");
    expect(choiceVariantForControl("sys_CheckBoxGroup")).toBe("checkbox");
    expect(choiceVariantForControl("sys_ListBox")).toBe("listbox");
    expect(choiceVariantForControl("sys_ListBoxMulti")).toBe("listbox");
    expect(choiceVariantForControl("sys_EditBox")).toBe("dropdown");
    expect(choiceVariantForControl(undefined)).toBe("dropdown");
  });

  it("attaches variants and injects schema-only choice rows", () => {
    expect(isSchemaInjectedKind("singlechoice")).toBe(true);
    expect(isSchemaInjectedKind("multichoice")).toBe(true);
    const payload: ItemEditorFields = {
      contentId: "42",
      contentType: "percChoice",
      name: "Intro",
      checkoutUser: "admin",
      fields: [{ name: "color", value: "red" }],
    };
    const rows = mergeEditorRows(payload, [
      { name: "color", label: "Color", control: "sys_DropDownSingle" },
      { name: "tags", label: "Tags", control: "sys_CheckBoxGroup" },
    ]);
    const color = rows.find((r) => r.name === "color");
    expect(color?.kind).toBe("singlechoice");
    expect(color?.choiceVariant).toBe("dropdown");
    // Schema-only choice rows inject so the widget renders on empty values.
    const tags = rows.find((r) => r.name === "tags");
    expect(tags?.kind).toBe("multichoice");
    expect(tags?.choiceVariant).toBe("checkbox");
    expect(tags?.value).toBe("");
    // Non-choice rows carry no variant.
    const title = mergeEditorRows(payload, [
      { name: "color", label: "Color", control: "sys_EditBox" },
    ]).find((r) => r.name === "color");
    expect(title?.choiceVariant).toBeUndefined();
  });
});

describe("checkbox tree and CD-05 schema fidelity (#8341)", () => {
  it("classifies sys_CheckBoxTree / sys_CheckBoxTreeJS as the tree widget", () => {
    expect(classifyEditorControl({ control: "sys_CheckBoxTree" }, "categories")).toBe(
      "checkboxtree",
    );
    expect(classifyEditorControl({ control: "sys_CheckBoxTreeJS" }, "categories")).toBe(
      "checkboxtree",
    );
    // The plain checkbox still maps to yes/no: only tree controls move.
    expect(classifyEditorControl({ control: "sys_SingleCheckBox" }, "flag")).toBe("yesno");
    expect(isSchemaInjectedKind("checkboxtree")).toBe(true);
  });

  it("parses a bounded storageSize and ignores unbounded formats", () => {
    expect(maxLengthFromStorageSize("255")).toBe(255);
    expect(maxLengthFromStorageSize("varchar(40)")).toBe(40);
    expect(maxLengthFromStorageSize(" maxtext ")).toBeUndefined();
    expect(maxLengthFromStorageSize("CLOB")).toBeUndefined();
    expect(maxLengthFromStorageSize("long")).toBeUndefined();
    expect(maxLengthFromStorageSize("")).toBeUndefined();
    expect(maxLengthFromStorageSize(undefined)).toBeUndefined();
    expect(maxLengthFromStorageSize("0")).toBeUndefined();
    // A negative width is not a positive limit (the sign must not be dropped).
    expect(maxLengthFromStorageSize("-5")).toBeUndefined();
    // JAXB JSON may emit the DTO string as a number.
    expect(maxLengthFromStorageSize(255 as unknown as string)).toBe(255);
  });

  it("carries storageSize / showInPreview / showClearBinary onto rows", () => {
    const payload: ItemEditorFields = {
      contentId: "42",
      contentType: "percDoc",
      name: "Doc",
      checkoutUser: "admin",
      fields: [{ name: "body", value: "hello" }],
    };
    const rows = mergeEditorRows(payload, [
      {
        name: "body",
        label: "Body",
        control: "sys_TextArea",
        storageSize: "255",
        showInPreview: false,
        showClearBinary: false,
      },
    ]);
    const body = rows.find((row) => row.name === "body");
    expect(body?.maxLength).toBe(255);
    expect(body?.showInPreview).toBe(false);
    expect(body?.showClearBinary).toBe(false);
    // Omitted metadata keeps the default (show) shape.
    const plain = mergeEditorRows(payload, [
      { name: "body", label: "Body", control: "sys_TextArea" },
    ]).find((row) => row.name === "body");
    expect(plain?.maxLength).toBeUndefined();
    expect(plain?.showInPreview).toBeUndefined();
    expect(plain?.showClearBinary).toBeUndefined();
  });
});
