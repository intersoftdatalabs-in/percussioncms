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

import { describe, expect, it } from "vitest";
import {
  buildFieldSaveErrors,
  collectVisibleFieldEdits,
  pickFieldSaveNotice,
  restoreRefusedFieldEdits,
  validateFieldEdits,
} from "../../../main/ts/assembly/AssemblyHost";
import { ASSEMBLY_MSG } from "../../../main/ts/assembly/messages";
import type {
  OverlayField,
  OverlayFieldEdit,
} from "../../../main/ts/assembly/overlayFields";
import { EDITOR_MSG } from "../../../main/ts/editor/messages";
import { message } from "../../../main/ts/i18n/message";

function field(
  overrides: Partial<OverlayField> &
    Pick<OverlayField, "name" | "kind" | "value">,
): OverlayField {
  return {
    label: overrides.name,
    readOnly: false,
    required: false,
    ...overrides,
  };
}

describe("AssemblyHost field save helpers", () => {
  it("collects known overlay edits from the preview document and field bar", () => {
    const doc = document.createElement("div");
    const title = document.createElement("input");
    title.setAttribute("data-assembly-field", "title");
    title.setAttribute("data-assembly-value", "text");
    title.value = "Doc title";
    doc.appendChild(title);

    const bar = document.createElement("div");
    const body = document.createElement("input");
    body.setAttribute("data-assembly-field", "body");
    body.setAttribute("data-assembly-value", "longtext");
    body.value = "Bar body";
    bar.appendChild(body);
    const unknown = document.createElement("input");
    unknown.setAttribute("data-assembly-field", "ghost");
    unknown.setAttribute("data-assembly-value", "text");
    unknown.value = "Ignored";
    bar.appendChild(unknown);

    const edits = collectVisibleFieldEdits(doc, bar, "42", [
      field({ name: "title", kind: "text", value: "Old title" }),
      field({ name: "body", kind: "longtext", value: "Old body" }),
    ]);

    expect(edits.map((edit) => [edit.name, edit.value])).toEqual([
      ["title", "Doc title"],
      ["body", "Bar body"],
    ]);
  });

  it("reports the required-blank gate first and builds per-field errors", () => {
    const fields = [
      field({ name: "title", kind: "text", value: "Old", required: true }),
      field({ name: "body", kind: "longtext", value: "Old" }),
    ];
    const edits: OverlayFieldEdit[] = [
      { contentId: "42", name: "title", value: "   " },
      { contentId: "42", name: "body", value: "bad\u0000value" },
    ];
    const baseline = new Map<string, string>([
      ["42\ntitle", "Old"],
      ["42\nbody", "Old"],
    ]);

    const validation = validateFieldEdits(fields, edits, baseline);

    expect(validation.hasErrors).toBe(true);
    expect(validation.requiredBlank).toBe(true);
    expect(validation.blankRequiredText).toEqual(["title"]);
    expect(validation.nulLongText).toEqual(["body"]);
    const errors = buildFieldSaveErrors(fields, validation);
    expect(errors).toEqual({
      title: message(ASSEMBLY_MSG.FIELD_REQUIRED),
      body: message(ASSEMBLY_MSG.FIELD_LONGTEXT_NUL),
    });
    expect(pickFieldSaveNotice(fields, validation)).toBe(
      message(ASSEMBLY_MSG.FIELD_REQUIRED),
    );
  });

  it("uses the decimal copy only when every refused number is a float", () => {
    const fields = [
      field({
        name: "ratio",
        kind: "number",
        value: "1.0",
        numericFloat: true,
      }),
      field({ name: "count", kind: "number", value: "1" }),
    ];
    const baseline = new Map<string, string>([
      ["42\nratio", "1.0"],
      ["42\ncount", "1"],
    ]);

    const mixed = validateFieldEdits(
      fields,
      [
        { contentId: "42", name: "ratio", value: "not-a-number" },
        { contentId: "42", name: "count", value: "1.5" },
      ],
      baseline,
    );
    const mixedErrors = buildFieldSaveErrors(fields, mixed);
    expect(mixedErrors.ratio).toBe(message(ASSEMBLY_MSG.FIELD_DECIMAL));
    expect(mixedErrors.count).toBe(message(ASSEMBLY_MSG.FIELD_NUMBER));
    expect(pickFieldSaveNotice(fields, mixed)).toBe(
      message(ASSEMBLY_MSG.FIELD_NUMBER),
    );

    const floatOnly = validateFieldEdits(
      fields,
      [{ contentId: "42", name: "ratio", value: "not-a-number" }],
      baseline,
    );
    expect(pickFieldSaveNotice(fields, floatOnly)).toBe(
      message(ASSEMBLY_MSG.FIELD_DECIMAL),
    );
  });

  it("returns an error-free snapshot and no notice for valid edits", () => {
    const fields = [
      field({ name: "title", kind: "text", value: "Old", required: true }),
    ];
    const validation = validateFieldEdits(
      fields,
      [{ contentId: "42", name: "title", value: "New" }],
      new Map<string, string>([["42\ntitle", "Old"]]),
    );

    expect(validation.hasErrors).toBe(false);
    expect(buildFieldSaveErrors(fields, validation)).toEqual({});
  });

  it("restores refused number edits and leaves accepted draft text alone", () => {
    const doc = document.createElement("div");
    const count = document.createElement("input");
    count.setAttribute("data-assembly-field", "count");
    count.setAttribute("data-assembly-value", "number");
    count.value = "9.5";
    doc.appendChild(count);
    const title = document.createElement("input");
    title.setAttribute("data-assembly-field", "title");
    title.setAttribute("data-assembly-value", "text");
    title.value = "Draft title";
    doc.appendChild(title);

    const fields = [
      field({ name: "count", kind: "number", value: "7" }),
      field({ name: "title", kind: "text", value: "Old title" }),
    ];
    const validation = validateFieldEdits(
      fields,
      [
        { contentId: "42", name: "count", value: "9.5" },
        { contentId: "42", name: "title", value: "Draft title" },
      ],
      new Map<string, string>([
        ["42\ncount", "7"],
        ["42\ntitle", "Old title"],
      ]),
    );

    restoreRefusedFieldEdits(doc, null, fields, validation);

    expect(count.value).toBe("7");
    expect(title.value).toBe("Draft title");
  });
  it("refuses unsafe HTML markup on save and names the field (#9846)", () => {
    const fields = [
      field({ name: "description", kind: "html", value: "<p>Safe</p>" }),
      field({ name: "title", kind: "text", value: "Old" }),
    ];
    const edits: OverlayFieldEdit[] = [
      {
        contentId: "42",
        name: "description",
        value: '<p onclick="alert(1)">Click</p>',
      },
    ];
    const validation = validateFieldEdits(
      fields,
      edits,
      new Map<string, string>([["42\ndescription", "<p>Safe</p>"]]),
    );

    expect(validation.hasErrors).toBe(true);
    expect(validation.unsafeHtml).toEqual(["description"]);
    const errors = buildFieldSaveErrors(fields, validation);
    expect(errors.description).toBe(message(EDITOR_MSG.HTML_UNSAFE));
    expect(pickFieldSaveNotice(fields, validation)).toBe(
      message(EDITOR_MSG.HTML_UNSAFE),
    );

    // Safe markup (including a safe link, a URL query parameter that looks
    // like an event-handler assignment, and ordinary text naming a scheme)
    // keeps passing the gate.
    for (const value of [
      '<p>See <a href="https://example.com">site</a></p>',
      '<p><a href="/search?only=published">Search</a></p>',
      "<p>javascript: is a URL scheme</p>",
      '<p><a href="mailto:editors@example.com">Mail</a></p>',
      '<p><svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4"/></svg></p>',
    ]) {
      const safe = validateFieldEdits(
        fields,
        [{ contentId: "42", name: "description", value }],
        new Map<string, string>(),
      );
      expect(safe.unsafeHtml, value).toEqual([]);
      expect(safe.hasErrors, value).toBe(false);
    }
  });

  it("ignores untouched stored HTML when another field is saved (#9846)", () => {
    const fields = [
      field({
        name: "description",
        kind: "html",
        value: '<iframe src="https://stored.example/legacy"></iframe>',
      }),
      field({ name: "title", kind: "text", value: "Old" }),
    ];
    const baseline = new Map<string, string>([
      ["42\ndescription", fields[0].value],
      ["42\ntitle", "Old"],
    ]);
    const validation = validateFieldEdits(
      fields,
      [
        { contentId: "42", name: "description", value: fields[0].value },
        { contentId: "42", name: "title", value: "New title" },
      ],
      baseline,
    );
    expect(validation.unsafeHtml).toEqual([]);
    expect(validation.hasErrors).toBe(false);
  });

  it("refuses script tags and javascript: URLs in HTML fields too (#9846)", () => {
    const fields = [field({ name: "description", kind: "html", value: "" })];
    for (const value of [
      "<script>alert(1)</script>",
      '<a href="javascript:alert(1)">x</a>',
      '<img src="/a.png" onerror="alert(1)">',
      '<iframe srcdoc="<p>x</p>"></iframe>',
      '<a href="data:text/html,x">x</a>',
      '<svg><a href="/x"><animate attributeName="href" values="javascript:alert(1)" dur="1ms"/></a></svg>',
      '<svg><set attributeName="href" to="javascript:alert(1)"/></svg>',
      '<body onload="alert(1)"><p>Hello</p></body>',
      '<html onmouseover="alert(1)"><p>Hello</p></html>',
    ]) {
      const validation = validateFieldEdits(
        fields,
        [{ contentId: "42", name: "description", value }],
        new Map<string, string>(),
      );
      expect(validation.unsafeHtml).toEqual(["description"]);
      expect(validation.hasErrors).toBe(true);
    }
  });
});
