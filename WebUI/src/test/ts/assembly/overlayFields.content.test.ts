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
import type { ItemEditorFields } from "../../../main/ts/editor/itemFieldsApi";
import {
  applyFieldOverlay,
  applyOverlayDraft,
  applyOverlayDraftDetailed,
  blankRequiredChoiceFieldNames,
  blankRequiredImageAltFieldNames,
  contentOverlayFields,
  isPreviewPaintableKind,
  nulChoiceFieldNames,
  nulImageAltFieldNames,
  readOverlayEdits,
  scalarOverlayFields,
  type OverlayField,
} from "../../../main/ts/assembly/overlayFields";

const basePayload: ItemEditorFields = {
  contentId: "42",
  contentType: "percPage",
  name: "Home",
  checkoutUser: "admin",
  fields: [
    { name: "displaytitle", value: "Welcome" },
    { name: "heroImage", value: "hero.jpg" },
    { name: "heroImage_alt", value: "Team photo" },
    { name: "layoutKind", value: "narrow" },
    { name: "audience", value: "Staff\nPublic" },
  ],
};

const schema = [
  { name: "displaytitle", label: "Title", control: "sys_EditBox" },
  { name: "heroImage", label: "Hero image", control: "sys_Image", required: true },
  { name: "heroImage_alt", label: "Hero alt", control: "sys_EditBox" },
  { name: "layoutKind", label: "Layout", control: "sys_DropDownSingle" },
  { name: "audience", label: "Audience", control: "sys_DropDownMultiple" },
];

describe("contentOverlayFields (spec 998 T013)", () => {
  it("adds one managed image-alt row and no duplicate scalar alt row", () => {
    const rows = contentOverlayFields(basePayload, schema);
    const names = rows.map((row) => row.name);
    expect(names.filter((name) => name === "heroImage_alt")).toHaveLength(1);
    const alt = rows.find((row) => row.kind === "imagealt");
    expect(alt).toMatchObject({
      name: "heroImage_alt",
      value: "Team photo",
      kind: "imagealt",
      required: true,
      imageFieldName: "heroImage",
    });
    // The binary image field itself stays on the Content Editor.
    expect(names).not.toContain("heroImage");
  });

  it("keeps choice kinds as scalar rows with wire values intact", () => {
    const rows = scalarOverlayFields(basePayload, schema);
    expect(rows.find((row) => row.name === "layoutKind")?.kind).toBe(
      "singlechoice",
    );
    expect(rows.find((row) => row.name === "audience")).toMatchObject({
      kind: "multichoice",
      value: "Staff\nPublic",
    });
  });

  it("omits image-alt rows without a managed sibling or when read-only", () => {
    const noSibling = contentOverlayFields(
      {
        ...basePayload,
        fields: basePayload.fields.filter((f) => f.name !== "heroImage_alt"),
      },
      schema,
    );
    expect(noSibling.some((row) => row.kind === "imagealt")).toBe(false);

    const readOnly = contentOverlayFields(basePayload, [
      ...schema.slice(0, 2),
      { name: "heroImage", label: "Hero image", control: "sys_Image", readOnly: true },
      ...schema.slice(2),
    ]);
    expect(readOnly.some((row) => row.kind === "imagealt")).toBe(false);
  });

  it("keeps an unpaired alt sibling as a plain text row", () => {
    const rows = contentOverlayFields(
      {
        ...basePayload,
        fields: [{ name: "orphan_alt", value: "Loose alt" }],
      },
      [{ name: "orphan_alt", label: "Alt", control: "sys_EditBox" }],
    );
    expect(rows).toMatchObject([{ name: "orphan_alt", kind: "text" }]);
  });
});

describe("choice and image-alt validation", () => {
  const fields: OverlayField[] = [
    {
      name: "layoutKind",
      value: "narrow",
      label: "Layout",
      kind: "singlechoice",
      readOnly: false,
      required: true,
    },
    {
      name: "audience",
      value: "",
      label: "Audience",
      kind: "multichoice",
      readOnly: false,
      required: true,
    },
    {
      name: "heroImage_alt",
      value: "Team photo",
      label: "Hero image alt text",
      kind: "imagealt",
      readOnly: false,
      required: true,
      imageFieldName: "heroImage",
    },
  ];

  it("refuses blank required choices and managed alt text", () => {
    expect(blankRequiredChoiceFieldNames(fields, [])).toEqual(["audience"]);
    expect(
      blankRequiredChoiceFieldNames(fields, [
        { name: "audience", value: "Staff" },
        { name: "layoutKind", value: "  " },
      ]),
    ).toEqual(["layoutKind"]);
    expect(blankRequiredImageAltFieldNames(fields, [])).toEqual([]);
    expect(
      blankRequiredImageAltFieldNames(fields, [
        { name: "heroImage_alt", value: "   " },
      ]),
    ).toEqual(["heroImage_alt"]);
  });

  it("refuses NUL values in choices and alt text", () => {
    expect(
      nulChoiceFieldNames(fields, [
        { name: "layoutKind", value: "nar\u0000row" },
      ]),
    ).toEqual(["layoutKind"]);
    expect(
      nulImageAltFieldNames(fields, [
        { name: "heroImage_alt", value: "bad\u0000alt" },
      ]),
    ).toEqual(["heroImage_alt"]);
    expect(nulChoiceFieldNames(fields, [])).toEqual([]);
    expect(nulImageAltFieldNames(fields, [])).toEqual([]);
  });
});

describe("preview painting exclusions (Codex P2 regression)", () => {
  it("keeps choice and image-alt fields in the field bar, never contenteditable", () => {
    expect(isPreviewPaintableKind("singlechoice")).toBe(false);
    expect(isPreviewPaintableKind("multichoice")).toBe(false);
    expect(isPreviewPaintableKind("imagealt")).toBe(false);
    expect(isPreviewPaintableKind("text")).toBe(true);

    const root = document.createElement("div");
    root.innerHTML = `
      <div data-perc-field="layoutKind">narrow</div>
      <div data-perc-field="heroImage_alt">Team photo</div>
      <h1 data-perc-field="displaytitle">Welcome</h1>
    `;
    const fields = contentOverlayFields(basePayload, schema);
    const hits = applyFieldOverlay(root, fields, "42");
    expect(hits.map((hit) => hit.name)).toEqual(["displaytitle"]);
    const choiceNode = root.querySelector(
      '[data-perc-field="layoutKind"]',
    ) as HTMLElement;
    expect(choiceNode.getAttribute("data-assembly-field")).toBeNull();
    expect(choiceNode.getAttribute("contenteditable")).toBeNull();
    expect(String(choiceNode.contentEditable ?? "")).not.toBe("true");
    const altNode = root.querySelector(
      '[data-perc-field="heroImage_alt"]',
    ) as HTMLElement;
    expect(altNode.getAttribute("data-assembly-field")).toBeNull();
    expect(altNode.getAttribute("contenteditable")).toBeNull();
    expect(String(altNode.contentEditable ?? "")).not.toBe("true");
  });
});

describe("applyOverlayDraft", () => {
  it("writes draft values into inputs and multi-selects", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <input data-assembly-field="displaytitle" data-assembly-value="text" value="Welcome">
      <select multiple data-assembly-field="audience" data-assembly-value="choice">
        <option value="Staff">Staff</option>
        <option value="Public">Public</option>
        <option value="Alumni">Alumni</option>
      </select>
      <input data-assembly-field="missing" data-assembly-value="text" value="x">
    `;
    const applied = applyOverlayDraft([root], {
      displaytitle: "Restored title",
      audience: "Public\nAlumni",
      notPainted: "ignored",
    });
    expect(applied).toEqual(["displaytitle", "audience"]);
    const edits = readOverlayEdits(root, "42");
    expect(edits.find((row) => row.name === "displaytitle")?.value).toBe(
      "Restored title",
    );
    // Multi-choice reads normalize to sorted order (catalog-independent).
    expect(edits.find((row) => row.name === "audience")?.value).toBe(
      "Alumni\nPublic",
    );
  });

  it("matches draft values to nodes by content id, not field name alone", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <input data-assembly-field="title" data-assembly-content-id="42" data-assembly-value="text" value="Page">
      <input data-assembly-field="title" data-assembly-content-id="7" data-assembly-value="text" value="Snippet">
    `;
    const applied = applyOverlayDraft([root], { "42\ntitle": "Restored page" });
    expect(applied).toEqual(["title"]);
    const inputs = root.querySelectorAll("input");
    expect((inputs[0] as HTMLInputElement).value).toBe("Restored page");
    expect((inputs[1] as HTMLInputElement).value).toBe("Snippet");
  });

  it("reads multi-choice selections in normalized order (Codex round-4 P2)", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <select multiple data-assembly-field="audience" data-assembly-value="choice">
        <option value="b" selected>B</option>
        <option value="a" selected>A</option>
      </select>
    `;
    const edits = readOverlayEdits(root, "42");
    expect(edits.find((row) => row.name === "audience")?.value).toBe("a\nb");
  });

  it("does not apply or clear a single-choice draft value with no matching option", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <select data-assembly-field="layoutKind" data-assembly-value="choice">
        <option value="narrow" selected>Narrow</option>
      </select>
    `;
    const applied = applyOverlayDraft([root], { layoutKind: "wide" });
    expect(applied).toEqual([]);
    const select = root.querySelector("select") as HTMLSelectElement;
    expect(select.value).toBe("narrow");
  });

  it("reports complete content-id identities for applied nodes", () => {
    const root = document.createElement("div");
    root.innerHTML = `
      <input data-assembly-field="title" data-assembly-content-id="42" data-assembly-value="text" value="Page">
    `;
    const result = applyOverlayDraftDetailed([root], {
      "42\ntitle": "Restored page",
      "7\ntitle": "Restored snippet",
    });
    expect(result.appliedNames).toEqual(["title"]);
    expect(result.appliedKeys).toEqual(["42\ntitle"]);
  });

  it("tolerates null roots and empty drafts", () => {
    expect(applyOverlayDraft([null], { a: "1" })).toEqual([]);
    const root = document.createElement("div");
    expect(applyOverlayDraft([root], {})).toEqual([]);
  });
});
