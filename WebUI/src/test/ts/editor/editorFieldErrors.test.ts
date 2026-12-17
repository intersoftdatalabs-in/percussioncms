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

import { afterEach, describe, expect, it } from "vitest";
import {
  browserFieldErrorAnchorStorage,
  clearPersistedEditorFieldErrors,
  collectFieldErrorSummaryEntries,
  collectInvalidDateFieldErrors,
  collectRequiredFieldErrors,
  dropPersistedEditorFieldError,
  dropPersistedEditorFieldErrorsByPrefix,
  editorFieldErrorAnchorsKey,
  firstInvalidEditorFieldName,
  focusInvalidEditorField,
  isEmptyEditorFieldValue,
  mapSaveApiErrorToFieldErrors,
  readPersistedEditorFieldErrors,
  writePersistedEditorFieldErrors,
  type FieldErrorAnchorStorage,
} from "../../../main/ts/editor/editorFieldErrors";

describe("isEmptyEditorFieldValue", () => {
  it("treats whitespace as empty for text", () => {
    expect(isEmptyEditorFieldValue("text", "  ")).toBe(true);
    expect(isEmptyEditorFieldValue("text", "Home")).toBe(false);
  });

  it("treats a blank or whitespace number as empty and a stored number as present", () => {
    expect(isEmptyEditorFieldValue("number", "")).toBe(true);
    expect(isEmptyEditorFieldValue("number", "   ")).toBe(true);
    expect(isEmptyEditorFieldValue("number", "4")).toBe(false);
  });

  it("treats file/image as present when a pending file is set", () => {
    const file = new File(["x"], "hero.png", { type: "image/png" });
    expect(isEmptyEditorFieldValue("image", "", file)).toBe(false);
    expect(isEmptyEditorFieldValue("file", "", null)).toBe(true);
  });

  it("treats a cleared required file or image as empty even when the stored name remains", () => {
    const notes = new File(["x"], "notes.txt", { type: "text/plain" });
    const hero = new File(["x"], "hero.png", { type: "image/png" });
    expect(isEmptyEditorFieldValue("file", "brief.pdf", null, true)).toBe(true);
    expect(isEmptyEditorFieldValue("file", "brief.pdf", notes, true)).toBe(false);
    expect(isEmptyEditorFieldValue("file", "brief.pdf", null, false)).toBe(false);
    expect(isEmptyEditorFieldValue("file", "   ", null, false)).toBe(true);
    expect(isEmptyEditorFieldValue("image", "hero.png", null, true)).toBe(true);
    expect(isEmptyEditorFieldValue("image", "hero.png", hero, true)).toBe(false);
    expect(isEmptyEditorFieldValue("image", "hero.png", null, false)).toBe(false);
    expect(isEmptyEditorFieldValue("image", "", null)).toBe(true);
    expect(isEmptyEditorFieldValue("image", "   ", null, false)).toBe(true);
  });
});

describe("collectRequiredFieldErrors", () => {
  it("maps empty required rows and skips optional ones", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "sys_title", kind: "text", required: true, value: "" },
        { name: "displaytitle", kind: "text", required: true, value: "Hi" },
        { name: "page_title", kind: "text", required: false, value: "" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ sys_title: "This field is required." });
  });

  it("refuses a blank required number and still allows an optional blank number", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "qty", kind: "number", required: true, value: "   " },
        { name: "optionalQty", kind: "number", required: false, value: "" },
        { name: "count", kind: "number", required: true, value: "7" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ qty: "This field is required." });
  });

  it("refuses a blank required date and still allows an optional blank date", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "start", kind: "date", required: true, value: "" },
        { name: "end", kind: "date", required: false, value: "   " },
        { name: "publish", kind: "date", required: true, value: "2026-09-18" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ start: "This field is required." });
  });

  it("refuses a blank required datetime and still allows an optional blank datetime", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "event_at", kind: "datetime", required: true, value: "" },
        { name: "optionalAt", kind: "datetime", required: false, value: "   " },
        { name: "ends", kind: "datetime", required: true, value: "2026-09-18 14:30:00" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ event_at: "This field is required." });
    expect(isEmptyEditorFieldValue("datetime", "")).toBe(true);
    expect(isEmptyEditorFieldValue("datetime", " \n\t ")).toBe(true);
    expect(isEmptyEditorFieldValue("datetime", "2026-09-18 14:30:00")).toBe(false);
  });

  it("refuses a blank required link and still allows an optional blank link", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "page", kind: "link", required: true, value: "   " },
        { name: "optionalPage", kind: "link", required: false, value: "" },
        { name: "related", kind: "link", required: true, value: "594" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ page: "This field is required." });
    expect(isEmptyEditorFieldValue("link", "")).toBe(true);
    expect(isEmptyEditorFieldValue("link", "  ")).toBe(true);
    expect(isEmptyEditorFieldValue("link", "//Sites/Example/index")).toBe(false);
  });

  it("refuses a blank required HTML field and still allows an optional blank HTML field", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "text", kind: "html", required: true, value: "   " },
        { name: "optionalBody", kind: "html", required: false, value: "" },
        { name: "intro", kind: "html", required: true, value: "<p>Hi</p>" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({ text: "This field is required." });
    expect(isEmptyEditorFieldValue("html", "")).toBe(true);
    expect(isEmptyEditorFieldValue("html", " \n\t ")).toBe(true);
    expect(isEmptyEditorFieldValue("html", "<p>Hi</p>")).toBe(false);
  });

  it("refuses a blank required yes-no and still allows an optional blank yes-no", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "no_propagate", kind: "yesno", required: true, value: "" },
        { name: "spaces", kind: "yesno", required: true, value: "   " },
        { name: "optionalFlag", kind: "yesno", required: false, value: "" },
        { name: "kept", kind: "yesno", required: true, value: "yes" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({
      no_propagate: "This field is required.",
      spaces: "This field is required.",
    });
    expect(isEmptyEditorFieldValue("yesno", "")).toBe(true);
    expect(isEmptyEditorFieldValue("yesno", " \n\t ")).toBe(true);
    expect(isEmptyEditorFieldValue("yesno", "yes")).toBe(false);
    expect(isEmptyEditorFieldValue("yesno", "no")).toBe(false);
  });

  it("refuses a blank required keyword and still allows an optional blank keyword", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "keywords", kind: "keyword", required: true, value: "" },
        { name: "tags", kind: "keyword", required: true, value: "   " },
        { name: "optionalKeywords", kind: "keyword", required: false, value: "" },
        { name: "topic", kind: "keyword", required: true, value: "news" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({
      keywords: "This field is required.",
      tags: "This field is required.",
    });
    expect(isEmptyEditorFieldValue("keyword", "")).toBe(true);
    expect(isEmptyEditorFieldValue("keyword", " \n\t ")).toBe(true);
    expect(isEmptyEditorFieldValue("keyword", "news")).toBe(false);
  });

  it("refuses an empty required community and still allows an optional empty community", () => {
    const errors = collectRequiredFieldErrors(
      [
        { name: "sys_communityid", kind: "community", required: true, value: "" },
        { name: "otherCommunity", kind: "community", required: true, value: "   " },
        { name: "optionalCommunity", kind: "community", required: false, value: "" },
        { name: "kept", kind: "community", required: true, value: "10" },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({
      sys_communityid: "This field is required.",
      otherCommunity: "This field is required.",
    });
    expect(isEmptyEditorFieldValue("community", "")).toBe(true);
    expect(isEmptyEditorFieldValue("community", " \n\t ")).toBe(true);
    expect(isEmptyEditorFieldValue("community", "10")).toBe(false);
  });

  it("refuses a required file with nothing chosen and a cleared stored name", () => {
    const notes = new File(["x"], "notes.txt", { type: "text/plain" });
    const errors = collectRequiredFieldErrors(
      [
        { name: "item_file_attachment", kind: "file", required: true, value: "" },
        { name: "brief", kind: "file", required: true, value: "brief.pdf" },
        { name: "optional_file", kind: "file", required: false, value: "" },
        { name: "img", kind: "image", required: true, value: "hero.png" },
      ],
      { notes: notes },
      "This field is required.",
      { brief: true, optional_file: true },
    );
    expect(errors).toEqual({
      item_file_attachment: "This field is required.",
      brief: "This field is required.",
    });
  });

  it("refuses an empty required table and still allows cell text or an optional empty table", () => {
    const withCells = JSON.stringify({ columns: ["day"], rows: [["Mon"]] });
    const columnsOnly = JSON.stringify({ columns: ["day", "hours"], rows: [] });
    const blankRow = JSON.stringify({ columns: ["value"], rows: [[""]] });
    const errors = collectRequiredFieldErrors(
      [
        { name: "hours", kind: "table", required: true, value: "" },
        { name: "spaces", kind: "table", required: true, value: "   " },
        { name: "blank", kind: "table", required: true, value: blankRow },
        { name: "headers", kind: "table", required: true, value: columnsOnly },
        { name: "optional", kind: "table", required: false, value: "" },
        { name: "days", kind: "table", required: true, value: withCells },
      ],
      {},
      "This field is required.",
    );
    expect(errors).toEqual({
      hours: "This field is required.",
      spaces: "This field is required.",
      blank: "This field is required.",
      headers: "This field is required.",
    });
    expect(isEmptyEditorFieldValue("table", "")).toBe(true);
    expect(isEmptyEditorFieldValue("table", "   ")).toBe(true);
    expect(isEmptyEditorFieldValue("table", blankRow)).toBe(true);
    expect(isEmptyEditorFieldValue("table", columnsOnly)).toBe(true);
    expect(isEmptyEditorFieldValue("table", withCells)).toBe(false);
  });

  it("refuses a required image with nothing chosen and a cleared stored name", () => {
    const next = new File(["x"], "next.png", { type: "image/png" });
    const errors = collectRequiredFieldErrors(
      [
        { name: "img", kind: "image", required: true, value: "" },
        { name: "hero", kind: "image", required: true, value: "hero.png" },
        { name: "optional_img", kind: "image", required: false, value: "old.png" },
        { name: "replacement", kind: "image", required: true, value: "hero.png" },
      ],
      { replacement: next },
      "This field is required.",
      { hero: true, optional_img: true, replacement: true },
    );
    expect(errors).toEqual({
      img: "This field is required.",
      hero: "This field is required.",
    });
  });
});

describe("firstInvalidEditorFieldName", () => {
  it("returns the first row in form order that has an error", () => {
    expect(
      firstInvalidEditorFieldName(["sys_title", "displaytitle", "body"], {
        displaytitle: "bad",
        body: "also",
      }),
    ).toBe("displaytitle");
  });

  it("returns null when no named row has an error", () => {
    expect(firstInvalidEditorFieldName(["sys_title"], {})).toBeNull();
    expect(
      firstInvalidEditorFieldName(["sys_title"], { other: "x" }),
    ).toBeNull();
  });
});

describe("collectInvalidDateFieldErrors", () => {
  it("flags unparseable date values and skips empty optional dates", () => {
    const errors = collectInvalidDateFieldErrors(
      [
        { name: "sys_contentstartdate", kind: "date", required: false, value: "not-a-date" },
        { name: "event_at", kind: "datetime", required: false, value: "2026-13-40 99:99" },
        { name: "ok", kind: "date", required: false, value: "2026-09-18" },
        { name: "empty", kind: "date", required: false, value: "" },
        { name: "title", kind: "text", required: false, value: "x" },
      ],
      "Enter a valid date.",
    );
    expect(errors.sys_contentstartdate).toBe("Enter a valid date.");
    expect(errors.event_at).toBe("Enter a valid date.");
    expect(errors.ok).toBeUndefined();
    expect(errors.empty).toBeUndefined();
    expect(errors.title).toBeUndefined();
  });
});

describe("mapSaveApiErrorToFieldErrors", () => {
  const known = ["sys_title", "displaytitle"];

  it("maps RestError errorData field name onto the row", () => {
    const mapped = mapSaveApiErrorToFieldErrors(
      {
        status: 400,
        statusText: "Bad Request",
        body: {
          Error: {
            message: "displaytitle is required",
            errorData: "displaytitle",
          },
        },
      },
      known,
      "Could not save the item.",
    );
    expect(mapped.fieldErrors.displaytitle).toMatch(/displaytitle/i);
    expect(mapped.banner).toMatch(/displaytitle/i);
  });

  it("maps fieldErrors bag entries", () => {
    const mapped = mapSaveApiErrorToFieldErrors(
      {
        status: 400,
        statusText: "Bad Request",
        body: {
          fieldErrors: { sys_title: "Title cannot be blank" },
        },
      },
      known,
      "Could not save the item.",
    );
    expect(mapped.fieldErrors.sys_title).toBe("Title cannot be blank");
  });

  it("maps a quoted field name in the banner when no structured field", () => {
    const mapped = mapSaveApiErrorToFieldErrors(
      {
        status: 400,
        statusText: "Bad Request",
        body: { message: "The value of the field 'sys_title' is invalid" },
      },
      known,
      "Could not save the item.",
    );
    expect(mapped.fieldErrors.sys_title).toMatch(/invalid/i);
  });

  it("leaves unnamed 400s on the banner only", () => {
    const mapped = mapSaveApiErrorToFieldErrors(
      {
        status: 400,
        statusText: "Bad Request",
        body: { message: "Item is locked" },
      },
      known,
      "Could not save the item.",
    );
    expect(mapped.fieldErrors).toEqual({});
    expect(mapped.banner).toBe("Item is locked");
  });
});

describe("collectFieldErrorSummaryEntries", () => {
  const labels = { sys_title: "Title", qty: "Quantity" };

  it("lists invalid fields in form order with their labels and messages", () => {
    const entries = collectFieldErrorSummaryEntries(
      ["sys_title", "displaytitle", "qty"],
      { qty: "This field is required.", sys_title: "This field is required." },
      labels,
    );
    expect(entries).toEqual([
      { name: "sys_title", label: "Title", message: "This field is required." },
      { name: "qty", label: "Quantity", message: "This field is required." },
    ]);
  });

  it("skips fields without an error and falls back to the field name", () => {
    const entries = collectFieldErrorSummaryEntries(
      ["sys_title", "displaytitle"],
      { displaytitle: "Too long", unknown_row: "Stale" },
      labels,
    );
    expect(entries).toEqual([
      { name: "displaytitle", label: "displaytitle", message: "Too long" },
    ]);
  });

  it("returns an empty summary when no field has an error", () => {
    expect(collectFieldErrorSummaryEntries(["sys_title"], {}, labels)).toEqual(
      [],
    );
  });

  it("includes mapped HTTP 400 field errors", () => {
    const mapped = mapSaveApiErrorToFieldErrors(
      {
        status: 400,
        body: { fieldErrors: { qty: "Quantity cannot be blank" } },
      },
      ["sys_title", "qty"],
      "Could not save the item.",
    );
    const entries = collectFieldErrorSummaryEntries(
      ["sys_title", "qty"],
      mapped.fieldErrors,
      labels,
    );
    expect(entries).toEqual([
      {
        name: "qty",
        label: "Quantity",
        message: "Quantity cannot be blank",
      },
    ]);
  });
});

describe("focusInvalidEditorField", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function addRow(name: string, inner: string): HTMLElement {
    const row = document.createElement("label");
    row.setAttribute("data-testid", `editor-field-row-${name}`);
    row.innerHTML = inner;
    document.body.appendChild(row);
    return row;
  }

  it("returns false when the named row is not in the document", () => {
    expect(focusInvalidEditorField("missing")).toBe(false);
    expect(focusInvalidEditorField("")).toBe(false);
  });

  it("focuses the labelable control in a text row", () => {
    addRow("sys_title", '<input data-testid="editor-field-sys_title" />');
    expect(focusInvalidEditorField("sys_title")).toBe(true);
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-field-sys_title",
    );
  });

  it("focuses the contenteditable host in a rich-text row (#6474)", () => {
    addRow(
      "body",
      '<div data-testid="editor-tiptap-body"><div class="tiptap ProseMirror" contenteditable="true"></div></div>',
    );
    expect(focusInvalidEditorField("body")).toBe(true);
    const editable = document.querySelector(
      '[data-testid="editor-tiptap-body"] [contenteditable="true"]',
    );
    expect(document.activeElement).toBe(editable);
  });

  it("prefers the field control over toolbar chrome in a TipTap row", () => {
    addRow(
      "body",
      '<div><select data-testid="tiptap-style-body"><option value="p">P</option></select>' +
        '<button type="button">Bold</button></div><div class="tiptap ProseMirror" contenteditable="true" data-testid="editor-field-body"></div>',
    );
    expect(focusInvalidEditorField("body")).toBe(true);
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-field-body",
    );
  });

  it("prefers the labelable control over rich-text chrome in the same row", () => {
    addRow(
      "body",
      '<button type="button">Bold</button><div class="tiptap ProseMirror" contenteditable="true"></div><input data-testid="editor-field-body" />',
    );
    expect(focusInvalidEditorField("body")).toBe(true);
    expect(document.activeElement?.getAttribute("data-testid")).toBe(
      "editor-field-body",
    );
  });

  it("lands in the editable body rather than on toolbar buttons", () => {
    addRow(
      "body",
      '<div><button type="button">Bold</button><button type="button">Italic</button></div><div class="tiptap ProseMirror" contenteditable="true"></div>',
    );
    expect(focusInvalidEditorField("body")).toBe(true);
    expect(document.activeElement?.classList.contains("ProseMirror")).toBe(
      true,
    );
  });
});

describe("persisted per-field error anchors across reload (#7842)", () => {
  function fakeStorage(): FieldErrorAnchorStorage & { dump(): Record<string, string> } {
    const backing = new Map<string, string>();
    return {
      getItem: (key: string) => (backing.has(key) ? backing.get(key)! : null),
      setItem: (key: string, value: string) => {
        backing.set(key, value);
      },
      removeItem: (key: string) => {
        backing.delete(key);
      },
      dump: () => Object.fromEntries(backing),
    };
  }

  it("keys anchors per content id", () => {
    expect(editorFieldErrorAnchorsKey("42")).toBe("perc-editor-fielderrors-42");
    expect(editorFieldErrorAnchorsKey("42")).not.toBe(
      editorFieldErrorAnchorsKey("43"),
    );
  });

  it("round-trips the save-blocked error map", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
      qty: "Enter a valid number.",
    });
    expect(readPersistedEditorFieldErrors(storage, "42")).toEqual({
      headline: "This field is required.",
      qty: "Enter a valid number.",
    });
  });

  it("reads a foreign content id as absent", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
    });
    expect(readPersistedEditorFieldErrors(storage, "43")).toBeNull();
  });

  it("removes the entry when the error map is empty", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
    });
    writePersistedEditorFieldErrors(storage, "42", {});
    expect(storage.dump()).toEqual({});
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
  });

  it("reads corrupt JSON, version mismatches, and junk payloads as absent", () => {
    const storage = fakeStorage();
    const key = editorFieldErrorAnchorsKey("42");
    storage.setItem(key, "not-json{{{");
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
    storage.setItem(
      key,
      JSON.stringify({ version: 999, contentId: "42", errors: { headline: "x" } }),
    );
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
    storage.setItem(
      key,
      JSON.stringify({ version: 1, contentId: "43", errors: { headline: "x" } }),
    );
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
    storage.setItem(
      key,
      JSON.stringify({ version: 1, contentId: "42", errors: { headline: "" } }),
    );
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
    storage.setItem(key, JSON.stringify([1, 2, 3]));
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
  });

  it("returns null without storage instead of throwing", () => {
    expect(
      readPersistedEditorFieldErrors(null, "42"),
    ).toBeNull();
    expect(
      readPersistedEditorFieldErrors(undefined, "42"),
    ).toBeNull();
    expect(() =>
      writePersistedEditorFieldErrors(null, "42", { headline: "x" }),
    ).not.toThrow();
    expect(() => clearPersistedEditorFieldErrors(null, "42")).not.toThrow();
    expect(() =>
      dropPersistedEditorFieldError(null, "42", "headline"),
    ).not.toThrow();
  });

  it("clears the entry on save success", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
    });
    clearPersistedEditorFieldErrors(storage, "42");
    expect(storage.dump()).toEqual({});
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
  });

  it("drops one field anchor when its error clears, keeping the rest", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
      qty: "Enter a valid number.",
    });
    dropPersistedEditorFieldError(storage, "42", "headline");
    expect(readPersistedEditorFieldErrors(storage, "42")).toEqual({
      qty: "Enter a valid number.",
    });
  });

  it("dropping an unknown field or a missing entry is a no-op", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      qty: "Enter a valid number.",
    });
    const before = storage.dump();
    dropPersistedEditorFieldError(storage, "42", "headline");
    expect(storage.dump()).toEqual(before);
    dropPersistedEditorFieldError(storage, "43", "headline");
    expect(storage.dump()).toEqual(before);
  });

  it("dropping the last field anchor removes the entry", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
    });
    dropPersistedEditorFieldError(storage, "42", "headline");
    expect(storage.dump()).toEqual({});
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
  });

  it("drops every anchor with a prefix, keeping scalar and other-table errors (#8300)", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      headline: "This field is required.",
      "child:speakers:0:speaker_name": "Required.",
      "child:speakers:1:speaker_name": "Required.",
      "child:sessions:0:topic": "Required.",
    });
    dropPersistedEditorFieldErrorsByPrefix(storage, "42", "child:speakers:");
    expect(readPersistedEditorFieldErrors(storage, "42")).toEqual({
      headline: "This field is required.",
      "child:sessions:0:topic": "Required.",
    });
  });

  it("dropping a prefix that removes the last anchor removes the entry (#8300)", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      "child:speakers:0:speaker_name": "Required.",
    });
    dropPersistedEditorFieldErrorsByPrefix(storage, "42", "child:speakers:");
    expect(storage.dump()).toEqual({});
    expect(readPersistedEditorFieldErrors(storage, "42")).toBeNull();
  });

  it("dropping an unknown prefix, an empty prefix, or a missing entry is a no-op (#8300)", () => {
    const storage = fakeStorage();
    writePersistedEditorFieldErrors(storage, "42", {
      qty: "Enter a valid number.",
    });
    const before = storage.dump();
    dropPersistedEditorFieldErrorsByPrefix(storage, "42", "child:speakers:");
    dropPersistedEditorFieldErrorsByPrefix(storage, "42", "");
    dropPersistedEditorFieldErrorsByPrefix(storage, "43", "child:speakers:");
    expect(storage.dump()).toEqual(before);
    expect(() =>
      dropPersistedEditorFieldErrorsByPrefix(null, "42", "child:speakers:"),
    ).not.toThrow();
  });

  it("exposes tab-scoped sessionStorage in a browser", () => {
    expect(browserFieldErrorAnchorStorage()).toBe(sessionStorage);
  });
});
