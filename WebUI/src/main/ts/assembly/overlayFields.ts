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

/**
 * Map known text, long-text, HTML, link, whole-number, decimal-number,
 * calendar-date, datetime, keyword, yes-no, single-choice, multi-choice,
 * and image alternative-text itemmanagement fields onto assembled preview
 * nodes and persist edits through the same fields API as the React editor.
 * Does not open leftover Active Assembly or Content Editor HTML. A float is
 * one decimal number. An integer still rejects a decimal. A required
 * keyword with no choice is refused before PUT. A keyword that contains a
 * NUL is refused before PUT. A keyword saves its catalog choice with
 * {@code dataType} keyword. A yes-no field saves {@code yes} or {@code no}
 * with {@code dataType} boolean. A later slice refuses a yes-no NUL. Image
 * alternative text (spec 998 T013) edits the {@code <image>_alt} sibling
 * through the same PUT; a required managed image with blank alt text is
 * refused before PUT, mirroring the Content Editor gate in
 * {@code editor/imageAlt.ts}. Choice fields (custom widgets) save their
 * catalog selection; multi-choice values travel newline-joined like the
 * backend {@code MULTI_VALUE_SEPARATOR} contract.
 */

import type { ContentTypeFieldSummary } from "../api/developer/types";
import {
  choiceContainsNul,
  MULTI_VALUE_SEPARATOR,
} from "../editor/choiceField";
import { classifyEditorControl } from "../editor/controlKinds";
import { fromWidgetValue, toWidgetValue } from "../editor/dateField";
import {
  imageAltFieldName,
  imageAltStoredValue,
  managedImageAltNames,
} from "../editor/imageAlt";
import type { ItemEditorField, ItemEditorFields } from "../editor/itemFieldsApi";
import {
  keywordContainsNul,
  type KeywordOption,
} from "../editor/widgets/KeywordFieldWidget";
import { bindRichTextPasteGuard } from "./richTextPaste";

export { keywordContainsNul };

export type OverlayFieldKind =
  | "text"
  | "longtext"
  | "html"
  | "link"
  | "number"
  | "date"
  | "datetime"
  | "keyword"
  | "yesno"
  | "singlechoice"
  | "multichoice"
  | "imagealt";

/** Assembled HTML nodes store markup in innerHTML, not stripped text. */
export const ASSEMBLY_VALUE_HTML = "html";

/** Link edits send {@code dataType: link} on the existing item field save. */
export const ASSEMBLY_VALUE_LINK = "link";

/** Single-line text is one line. Long text uses {@link ASSEMBLY_VALUE_LONGTEXT}. */
export const ASSEMBLY_VALUE_TEXT = "text";

/** Long text keeps line breaks. Single-line text is not marked with this value. */
export const ASSEMBLY_VALUE_LONGTEXT = "longtext";

/** Whole-number edits send {@code dataType: integer} on the item field save. */
export const ASSEMBLY_VALUE_NUMBER = "number";

/** Float edits send {@code dataType: float}. The value kind stays {@link ASSEMBLY_VALUE_NUMBER}. */
export const ASSEMBLY_NUMBER_FLOAT = "float";

/** Calendar-date edits send {@code dataType: date} and {@code yyyy-MM-dd}. */
export const ASSEMBLY_VALUE_DATE = "date";

/**
 * Datetime edits send {@code dataType: datetime} and {@code yyyy-MM-dd HH:mm:ss}.
 * The picker value is {@code yyyy-MM-ddTHH:mm}.
 */
export const ASSEMBLY_VALUE_DATETIME = "datetime";

/** Keyword catalog choice. The stored value is the selected choice. */
export const ASSEMBLY_VALUE_KEYWORD = "keyword";

/** Yes-no edits send {@code dataType: boolean} and {@code yes} or {@code no}. */
export const ASSEMBLY_VALUE_YESNO = "yesno";

/** Single/multi-choice catalog edits; multi-selects join with the wire separator. */
export const ASSEMBLY_VALUE_CHOICE = "choice";

/**
 * Image alternative-text edits ride the {@code <image>_alt} sibling entry as
 * single-line text, so the value kind stays {@link ASSEMBLY_VALUE_TEXT}; the
 * field kind {@code imagealt} marks the managed-alt row for validation.
 */

const WHOLE_NUMBER_RE = /^-?\d+$/;
const DECIMAL_NUMBER_RE = /^-?(?:\d+(?:\.\d+)?|\.\d+)$/;

/**
 * Trimmed whole number, or null when the text is blank, a decimal, or not numeric.
 * Range checks and optional clear stay out of this helper.
 */
export function wholeNumberText(value: string): string | null {
  const text = value.trim();
  if (!WHOLE_NUMBER_RE.test(text)) {
    return null;
  }
  return text;
}

/**
 * Trimmed decimal or whole number, or null when blank or not numeric.
 * Integer fields do not use this. Range checks and optional clear stay out.
 */
export function decimalNumberText(value: string): string | null {
  const text = value.trim();
  if (!DECIMAL_NUMBER_RE.test(text)) {
    return null;
  }
  return text;
}

/**
 * Canonical yes-no ({@code yes}, {@code no}, or empty). {@code null} when the
 * text cannot be stored. A later slice refuses a yes-no NUL.
 */
export function yesNoText(value: string): string | null {
  const text = value.trim();
  if (!text) {
    return "";
  }
  const lower = text.toLowerCase();
  if (lower === "yes") {
    return "yes";
  }
  if (lower === "no") {
    return "no";
  }
  return null;
}

/**
 * One calendar date ({@code yyyy-MM-dd}), or null when blank, invalid, or a datetime.
 * A blank result must not be written over a stored date.
 */
export function calendarDateText(value: string): string | null {
  const text = value.trim();
  if (!text) {
    return null;
  }
  const widget = toWidgetValue("date", text);
  return widget === text ? text : null;
}

/**
 * CMS datetime ({@code yyyy-MM-dd HH:mm:ss}), or null when blank or not a
 * date and time. A blank is not a datetime; callers decide whether a blank
 * may clear an optional field.
 */
export function datetimeText(value: string): string | null {
  const text = value.trim();
  if (!text) {
    return null;
  }
  const widget = toWidgetValue("datetime", text);
  if (!widget) {
    return null;
  }
  const cms = fromWidgetValue("datetime", widget);
  if (text === widget || text === cms) {
    return cms;
  }
  const kept = fromWidgetValue("datetime", text);
  if (kept === text && toWidgetValue("datetime", kept) === widget) {
    return kept;
  }
  return null;
}

/**
 * Value read from a datetime picker. Blank stays blank. A valid picker or
 * CMS value becomes {@code yyyy-MM-dd HH:mm:ss}. Anything else is returned
 * unchanged so the save can refuse it.
 */
export function assemblyDatetimeValue(raw: string): string {
  const text = raw.trim();
  if (!text) {
    return "";
  }
  const widget = toWidgetValue("datetime", text);
  if (!widget) {
    return text;
  }
  return fromWidgetValue("datetime", widget);
}

/**
 * Collapse line breaks so a single-line text field cannot store a new line.
 * Long text does not use this.
 */
export function singleLineText(value: string): string {
  return value.replace(/\s*[\r\n]+\s*/g, " ").trim();
}

/**
 * Normalize long text to `\n` line breaks and trim only the ends.
 * Internal breaks stay. Single-line text does not use this.
 */
export function longTextValue(value: string): string {
  return value.replace(/\r\n/g, "\n").replace(/\r/g, "\n").trim();
}

const LONG_TEXT_BLOCK =
  /^(ADDRESS|ARTICLE|BLOCKQUOTE|DD|DIV|DL|DT|FIGCAPTION|FIGURE|H1|H2|H3|H4|H5|H6|LI|P|PRE|SECTION|TR)$/;

/**
 * Read long text from an assembled node. A content-editable break is a
 * `<br>` or a block element; those must survive the item field save.
 */
export function longTextFromElement(el: Element): string {
  if (el.childElementCount === 0) {
    return longTextValue(el.textContent ?? "");
  }
  const parts: string[] = [];
  const appendBreak = (): void => {
    if (parts.length > 0 && !parts[parts.length - 1].endsWith("\n")) {
      parts.push("\n");
    }
  };
  const walk = (node: Node): void => {
    if (node.nodeType === Node.TEXT_NODE) {
      parts.push(node.textContent ?? "");
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) {
      return;
    }
    const child = node as Element;
    if (child.tagName === "BR") {
      parts.push("\n");
      return;
    }
    const block = LONG_TEXT_BLOCK.test(child.tagName);
    if (block) {
      appendBreak();
    }
    child.childNodes.forEach((grand) => walk(grand));
    if (block) {
      appendBreak();
    }
  };
  el.childNodes.forEach((node) => walk(node));
  return longTextValue(parts.join(""));
}

export function overlayEditKey(
  edit: Pick<OverlayFieldEdit, "contentId" | "name">,
): string {
  return `${edit.contentId}\n${edit.name}`;
}

/**
 * Edits whose value differs from the post-paint snapshot.
 * A field missing from the snapshot is kept. Unchanged fields are dropped so
 * one field save does not rewrite the other fields on the page.
 */
export function changedOverlayEdits(
  edits: OverlayFieldEdit[],
  baseline: ReadonlyMap<string, string>,
): OverlayFieldEdit[] {
  return edits.filter((edit) => {
    const previous = baseline.get(overlayEditKey(edit));
    return previous === undefined || previous !== edit.value;
  });
}

/**
 * Required single-line text fields whose current value is blank or whitespace.
 * Long text, HTML, and link are not checked here. Later edits for the same
 * name win so the overlay strip and the assembled node agree.
 */
export function blankRequiredTextFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "required" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "text" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * True when a single-line text value contains a NUL.
 * A NUL cannot be stored in item field XML / JDBC text.
 */
export function singleLineTextContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/**
 * Single-line text fields whose current value contains a NUL.
 * Long text, HTML, link, keyword, numbers, dates, and datetimes are not
 * checked here. A long-text NUL is {@link nulLongTextFieldNames}. An HTML NUL
 * is {@link nulHtmlFieldNames}. A link NUL is {@link nulLinkFieldNames}. A
 * keyword NUL is {@link nulKeywordFieldNames}.
 * Later edits for the same name win so the overlay
 * strip and the assembled node agree. A blank required field stays on
 * {@link blankRequiredTextFieldNames}.
 */
export function nulSingleLineTextFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "text") {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (singleLineTextContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * True when a long-text value contains a NUL.
 * A NUL cannot be stored in item field XML / JDBC text.
 * Line breaks are not a NUL. Single-line text uses {@link singleLineTextContainsNul}.
 */
export function longTextContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/**
 * Long-text fields whose current value contains a NUL.
 * Single-line text, HTML, link, keyword, numbers, dates, and datetimes are
 * not checked here. An HTML NUL is {@link nulHtmlFieldNames}. A link NUL is
 * {@link nulLinkFieldNames}. A keyword NUL is {@link nulKeywordFieldNames}.
 * Later edits for the same
 * name win so the overlay strip and the assembled node agree. Line breaks
 * without a NUL are not named.
 */
export function nulLongTextFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "longtext") {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (longTextContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * True when HTML markup contains a NUL.
 * A NUL cannot be stored in item field XML / JDBC text.
 * Ordinary tags are not a NUL. Single-line text uses {@link singleLineTextContainsNul}.
 * Long text uses {@link longTextContainsNul}.
 */
export function htmlContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/**
 * HTML fields whose current value contains a NUL.
 * Single-line text, long text, link, keyword, numbers, dates, and datetimes
 * are not checked here. A link NUL is {@link nulLinkFieldNames}. A keyword
 * NUL is {@link nulKeywordFieldNames}. A blank required HTML
 * field is {@link blankRequiredHtmlFieldNames}. Later edits for the same name
 * win so the overlay strip and the assembled node agree. Ordinary markup
 * without a NUL is not named.
 */
export function nulHtmlFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "html") {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (htmlContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/** Elements whose mere presence is executable or embeds active content. */
const UNSAFE_HTML_ELEMENTS = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "LINK",
  "META",
  "FORM",
  "BASE",
  "TEMPLATE",
  // SVG SMIL/animation mutators can set a link attribute to javascript:
  // after the static markup passes (same contract as the rich-text
  // sanitizer's UNSAFE_ELEMENTS).
  "ANIMATE",
  "ANIMATECOLOR",
  "ANIMATEMOTION",
  "ANIMATETRANSFORM",
  "SET",
  "DISCARD",
  "MPATH",
  "HANDLER",
]);

/** URL attributes whose value can navigate or load. */
const UNSAFE_HTML_URL_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "xlink:href",
]);

const UNSAFE_HTML_SCHEMES = ["javascript:", "data:", "vbscript:"];

function unsafeHtmlScheme(value: string): boolean {
  const head = value.replace(/[\u0000-\u0020]+/g, "").toLowerCase();
  return UNSAFE_HTML_SCHEMES.some((scheme) => head.startsWith(scheme));
}

/** Attribute-aware unsafe check: real event handlers and unsafe URL schemes. */
function unsafeHtmlAttribute(name: string, value: string): boolean {
  const lower = name.toLowerCase();
  if (lower.startsWith("on") || lower === "srcdoc") {
    return true;
  }
  if (lower === "srcset") {
    return value
      .split(",")
      .some((candidate) => unsafeHtmlScheme(candidate.trim()));
  }
  return UNSAFE_HTML_URL_ATTRS.has(lower) && unsafeHtmlScheme(value);
}

/**
 * True when HTML markup carries executable or active content: script/style/
 * frame/form elements, inline event-handler attributes, {@code srcdoc}, or
 * {@code javascript:}/{@code data:}/{@code vbscript:} URLs on link/load
 * attributes. Attribute-aware (unlike the Content Editor regex heuristic):
 * ordinary text or URL query parameters such as {@code ?only=published}
 * are never mistaken for an event handler. Parsing uses an inert DOMParser
 * document, so nothing runs before the check.
 */
export function htmlContainsUnsafeMarkup(value: string): boolean {
  const html = value ?? "";
  if (html.trim().length === 0) {
    return false;
  }
  if (typeof DOMParser === "undefined") {
    // Non-DOM environment: fall back to the narrow executable-tag check.
    return /<\s*(?:script|iframe|object|embed)\b/i.test(html);
  }
  const parsed = new DOMParser().parseFromString(
    `<body>${html}</body>`,
    "text/html",
  );
  // Query the whole parsed document (html/head/body and descendants): a
  // wrapper like <body onload> merges its attributes onto parsed.body, and
  // head-only elements must be inspected too.
  for (const el of [...parsed.querySelectorAll("*")]) {
    if (UNSAFE_HTML_ELEMENTS.has(el.tagName.toUpperCase())) {
      return true;
    }
    for (const attr of [...el.attributes]) {
      if (unsafeHtmlAttribute(attr.name, attr.value)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * HTML fields among the submitted, changed edits whose value carries unsafe
 * markup (script/frame/form elements, inline event handlers, unsafe URL
 * schemes). The inline toolbar sanitizes every insert; this gate blocks
 * unsafe markup that reaches a save another way before any PUT. Only values
 * actually being written are checked: an untouched stored HTML field must
 * not block an unrelated field save or inline commit. Ordinary text and URL
 * query parameters are never treated as executable attributes.
 */
export function unsafeHtmlFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind">[],
  edits: readonly OverlayFieldEdit[],
  baseline: ReadonlyMap<string, string>,
): string[] {
  const htmlNames = new Set(
    fields.filter((field) => field.kind === "html").map((field) => field.name),
  );
  const names = new Set<string>();
  for (const edit of changedOverlayEdits([...edits], baseline)) {
    if (htmlNames.has(edit.name) && htmlContainsUnsafeMarkup(edit.value)) {
      names.add(edit.name);
    }
  }
  return [...names];
}

/**
 * True when a link value contains a NUL.
 * A NUL cannot be stored in item field XML / JDBC text.
 * A content id, a hyphenated content GUID, and a folder path are not a NUL.
 * HTML uses {@link htmlContainsNul}.
 */
export function linkContainsNul(value: string): boolean {
  return (value ?? "").includes("\u0000");
}

/**
 * Link fields whose current value contains a NUL.
 * Single-line text, long text, HTML, keyword, numbers, dates, and datetimes
 * are not checked here. An HTML NUL is {@link nulHtmlFieldNames}. A keyword
 * NUL is {@link nulKeywordFieldNames}. Later edits for the same name win so
 * the overlay strip and the assembled node agree. A content id, GUID, or
 * folder path without a NUL is not named.
 */
export function nulLinkFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "link") {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (linkContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required link fields whose current value is blank or whitespace.
 * Optional links are not named, so a clear stays out of this gate.
 * Single-line text, long text, HTML, numbers, dates, and datetimes are not
 * checked here. A blank required HTML field is {@link blankRequiredHtmlFieldNames}.
 * A link NUL is {@link nulLinkFieldNames}. Later edits for the same
 * name win so the overlay strip and the assembled node agree.
 */
export function blankRequiredLinkFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "link" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required HTML fields whose current value is blank or whitespace.
 * Optional HTML is not named, so a clear stays out of this gate.
 * Single-line text, long text, link, numbers, dates, and datetimes are not
 * checked here. An HTML NUL is {@link nulHtmlFieldNames}. Later edits for the
 * same name win so the overlay strip and the assembled node agree.
 */
export function blankRequiredHtmlFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "html" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required whole-number fields whose current value is blank or whitespace.
 * Optional numbers stay on {@link invalidChangedNumberFieldNames} so a clear
 * is not written. Decimals and non-numeric text are not named here. Long text,
 * HTML, link, date, and single-line text are not checked here. Later edits for
 * the same name win so the overlay strip and the assembled node agree.
 */
export function blankRequiredNumberFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "number" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Number fields the author changed to a value that field cannot store.
 * A whole number rejects a decimal, a non-numeric value, or an optional blank.
 * A float accepts one decimal such as {@code 1.5} and still rejects a
 * non-numeric value or an optional blank. A blank or whitespace required
 * number is not listed; that refusal is {@link blankRequiredNumberFieldNames}.
 * Unchanged values, including a blank that was already stored, are not listed.
 * Long text, HTML, link, and single-line text are not checked here.
 */
export function invalidChangedNumberFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
    numericFloat?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "contentId" | "name" | "value">[],
  baseline: ReadonlyMap<string, string>,
): string[] {
  const latest = new Map<string, (typeof edits)[number]>();
  for (const edit of edits) {
    latest.set(edit.name, edit);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "number") {
      continue;
    }
    const edit = latest.get(field.name);
    if (!edit) {
      continue;
    }
    const previous = baseline.has(overlayEditKey(edit))
      ? (baseline.get(overlayEditKey(edit)) ?? "")
      : field.value;
    if (edit.value.trim() === previous.trim()) {
      continue;
    }
    if (field.required === true && edit.value.trim().length === 0) {
      continue;
    }
    const numeric =
      field.numericFloat === true
        ? decimalNumberText(edit.value)
        : wholeNumberText(edit.value);
    if (numeric == null) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required calendar-date fields whose current value is blank or whitespace.
 * Optional dates stay on {@link invalidChangedDateFieldNames} so a clear is
 * not written. A non-blank value that is not one calendar date is not named
 * here. Long text, HTML, link, numbers, and single-line text are not checked.
 * Later edits for the same name win so the overlay strip and the assembled
 * node agree.
 */
export function blankRequiredDateFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "date" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Date fields the author changed to something other than one calendar date.
 * A blank or whitespace required date is not listed; that refusal is
 * {@link blankRequiredDateFieldNames}. An optional blank is still listed so
 * a clear is not written. Unchanged values, including a blank that was already
 * stored, are not listed. Datetime text is not a calendar date. Long text,
 * HTML, link, and numbers are not checked.
 */
export function invalidChangedDateFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "contentId" | "name" | "value">[],
  baseline: ReadonlyMap<string, string>,
): string[] {
  const latest = new Map<string, (typeof edits)[number]>();
  for (const edit of edits) {
    latest.set(edit.name, edit);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "date") {
      continue;
    }
    const edit = latest.get(field.name);
    if (!edit) {
      continue;
    }
    const previous = baseline.has(overlayEditKey(edit))
      ? (baseline.get(overlayEditKey(edit)) ?? "")
      : field.value;
    if (edit.value.trim() === previous.trim()) {
      continue;
    }
    if (field.required === true && edit.value.trim().length === 0) {
      continue;
    }
    if (calendarDateText(edit.value) == null) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required datetime fields whose current value is blank or whitespace.
 * An optional blank is a clear and is not named here. A non-blank value that
 * is not a date and time is not named here. Calendar dates, numbers, and
 * text are not checked. Later edits for the same name win.
 */
export function blankRequiredDatetimeFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "datetime" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Required keyword fields whose current value is blank or whitespace.
 * Optional keyword clear stays out of this gate. A keyword NUL is
 * {@link nulKeywordFieldNames}. Single-line text, HTML, link, numbers, dates,
 * and datetimes are not checked here. Later edits for the same name win so
 * the overlay strip and the assembled node agree.
 */
export function blankRequiredKeywordFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "keyword" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Keyword fields whose current value contains a NUL.
 * A NUL cannot be stored in item field XML / JDBC text. Single-line text,
 * long text, HTML, link, numbers, dates, and datetimes are not checked here.
 * A blank required keyword is {@link blankRequiredKeywordFieldNames}. Later
 * edits for the same name win so the overlay strip and the assembled node
 * agree. An ordinary catalog choice without a NUL is not named.
 */
export function nulKeywordFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "keyword") {
      continue;
    }
    const value = values.has(field.name) ? (values.get(field.name) ?? "") : field.value;
    if (keywordContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

function latestEditValues(
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): Map<string, string> {
  const values = new Map<string, string>();
  for (const edit of edits) {
    values.set(edit.name, edit.value);
  }
  return values;
}

/**
 * Required single/multi-choice fields whose current value selects nothing.
 * The DOM select restricts values to the loaded catalog, so no
 * outside-catalog gate is needed here (unlike free-text keyword entry in
 * the Content Editor). Later edits for the same name win.
 */
export function blankRequiredChoiceFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = latestEditValues(edits);
  const names: string[] = [];
  for (const field of fields) {
    if (
      (field.kind !== "singlechoice" && field.kind !== "multichoice") ||
      field.required !== true
    ) {
      continue;
    }
    const value = values.has(field.name)
      ? (values.get(field.name) ?? "")
      : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/** Choice fields whose current value contains a NUL. */
export function nulChoiceFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = latestEditValues(edits);
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "singlechoice" && field.kind !== "multichoice") {
      continue;
    }
    const value = values.has(field.name)
      ? (values.get(field.name) ?? "")
      : field.value;
    if (choiceContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Managed image alternative-text rows ({@code imagealt}) whose current alt
 * text is blank while the parent image field is required. Names are the
 * {@code <image>_alt} sibling names so the error lands on the alt chip,
 * matching {@code markAssemblyFieldErrors} DOM matching in this host.
 * Image fields without a managed alt sibling never produce rows, so the
 * Content Editor required-alt gate applies only where an alt slot exists.
 */
export function blankRequiredImageAltFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = latestEditValues(edits);
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "imagealt" || field.required !== true) {
      continue;
    }
    const value = values.has(field.name)
      ? (values.get(field.name) ?? "")
      : field.value;
    if (value.trim().length === 0) {
      names.push(field.name);
    }
  }
  return names;
}

/** Image alternative-text rows whose current alt text contains a NUL. */
export function nulImageAltFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "name" | "value">[],
): string[] {
  const values = latestEditValues(edits);
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "imagealt") {
      continue;
    }
    const value = values.has(field.name)
      ? (values.get(field.name) ?? "")
      : field.value;
    if (singleLineTextContainsNul(value)) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Yes-no fields the author changed to something other than {@code yes},
 * {@code no}, or empty. Unchanged values, including a blank that was already
 * stored, are not listed. Keyword, number, and text kinds are not checked.
 * A later slice refuses a yes-no NUL.
 */
export function invalidChangedYesNoFieldNames(
  fields: readonly Pick<OverlayField, "name" | "kind" | "value">[],
  edits: readonly Pick<OverlayFieldEdit, "contentId" | "name" | "value">[],
  baseline: ReadonlyMap<string, string>,
): string[] {
  const latest = new Map<string, (typeof edits)[number]>();
  for (const edit of edits) {
    latest.set(edit.name, edit);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "yesno") {
      continue;
    }
    const edit = latest.get(field.name);
    if (!edit) {
      continue;
    }
    const previous = baseline.has(overlayEditKey(edit))
      ? (baseline.get(overlayEditKey(edit)) ?? "")
      : field.value;
    if (edit.value.trim() === previous.trim()) {
      continue;
    }
    if (yesNoText(edit.value) == null) {
      names.push(field.name);
    }
  }
  return names;
}

/**
 * Datetime fields the author changed to something other than one date and time.
 * A blank is not listed: a required blank is {@link blankRequiredDatetimeFieldNames},
 * and an optional blank may clear. Unchanged values, including a blank that was
 * already stored, are not listed. Calendar dates, numbers, and text are not checked.
 */
export function invalidChangedDatetimeFieldNames(
  fields: readonly (Pick<OverlayField, "name" | "kind" | "value"> & {
    required?: boolean;
  })[],
  edits: readonly Pick<OverlayFieldEdit, "contentId" | "name" | "value">[],
  baseline: ReadonlyMap<string, string>,
): string[] {
  const latest = new Map<string, (typeof edits)[number]>();
  for (const edit of edits) {
    latest.set(edit.name, edit);
  }
  const names: string[] = [];
  for (const field of fields) {
    if (field.kind !== "datetime") {
      continue;
    }
    const edit = latest.get(field.name);
    if (!edit) {
      continue;
    }
    const previous = baseline.has(overlayEditKey(edit))
      ? (baseline.get(overlayEditKey(edit)) ?? "")
      : field.value;
    if (edit.value.trim() === previous.trim()) {
      continue;
    }
    if (edit.value.trim().length === 0) {
      continue;
    }
    if (datetimeText(edit.value) == null) {
      names.push(field.name);
    }
  }
  return names;
}

/** Mark overlay controls invalid when a required-text save was refused. */
export function markAssemblyFieldErrors(
  root: ParentNode | null,
  errors: Readonly<Record<string, string>>,
): void {
  if (root == null) {
    return;
  }
  root.querySelectorAll("[data-assembly-field]").forEach((el) => {
    const tag = el.tagName;
    if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") {
      el.removeAttribute("aria-invalid");
      return;
    }
    const name = el.getAttribute("data-assembly-field")?.trim() ?? "";
    if (name && errors[name]) {
      el.setAttribute("aria-invalid", "true");
    } else {
      el.removeAttribute("aria-invalid");
    }
  });
}

const LINK_INPUT_ATTR = "data-assembly-link-input";
const DATE_INPUT_ATTR = "data-assembly-date-input";
const DATETIME_INPUT_ATTR = "data-assembly-datetime-input";
const KEYWORD_INPUT_ATTR = "data-assembly-keyword-input";
const YESNO_INPUT_ATTR = "data-assembly-yesno-input";

export interface OverlayField {
  name: string;
  value: string;
  label: string;
  kind: OverlayFieldKind;
  readOnly: boolean;
  /** Content-type required flag. Single-line text, HTML, links, whole numbers, calendar dates, datetimes, and keywords are enforced on save. */
  required: boolean;
  /** True when the content-type data type is float. Whole numbers stay false. */
  numericFloat?: boolean;
  /** Catalog choices for a keyword picker. Missing until the catalog loads. */
  choices?: readonly KeywordOption[];
  /** Empty option on a keyword picker. */
  emptyChoiceLabel?: string;
  /** Yes option on a yes-no picker. */
  yesLabel?: string;
  /** No option on a yes-no picker. */
  noLabel?: string;
  /**
   * Parent image field name for an {@code imagealt} row: {@code name} is the
   * {@code <image>_alt} sibling that persists, while the image row label and
   * required flag come from the image field itself.
   */
  imageFieldName?: string;
}

export interface OverlayFieldHit {
  contentId: string;
  name: string;
  element: Element;
  source: "marker" | "aa-object-id" | "value";
}

export interface OverlayFieldEdit {
  contentId: string;
  name: string;
  value: string;
  /**
   * Present for the field kinds the item field save types: {@code link},
   * {@code integer}/{@code float}, {@code date}, {@code datetime},
   * {@code keyword}, and {@code boolean}. The server stores the value; the
   * type tells it which kind of field this is.
   */
  dataType?: string;
}

/** PSAAObjectId JSON array: index 1 = content id, 11 = field name. */
export const AA_OBJECT_CONTENT_ID_INDEX = 1;
export const AA_OBJECT_FIELD_NAME_INDEX = 11;

const MARKER_ATTRS = [
  "data-perc-field",
  "data-field-name",
  "data-assembly-field",
  "data-field",
] as const;

const SKIP_VALUE_TAGS = new Set([
  "HTML",
  "HEAD",
  "BODY",
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "IFRAME",
  "SVG",
]);

export function isScalarOverlayKind(
  kind: string,
): kind is "text" | "longtext" {
  return kind === "text" || kind === "longtext";
}

export function isOverlayFieldKind(kind: string): kind is OverlayFieldKind {
  return (
    isScalarOverlayKind(kind) ||
    kind === "html" ||
    kind === "link" ||
    kind === "number" ||
    kind === "date" ||
    kind === "datetime" ||
    kind === "keyword" ||
    kind === "yesno" ||
    kind === "singlechoice" ||
    kind === "multichoice" ||
    kind === "imagealt"
  );
}

/**
 * Text, long-text, HTML, link, whole-number, decimal-number, calendar-date,
 * datetime, keyword, yes-no, single-choice, and multi-choice rows from
 * itemmanagement. File, image binary, community, and table stay on the
 * Content Editor (image alternative text is added by
 * {@link imageAltOverlayFields}). Read-only rows are omitted so the overlay
 * cannot write them. A float row is a decimal number. An integer or number
 * row stays a whole number. A required keyword with no choice is refused
 * before PUT. A keyword that contains a NUL is refused before PUT. A yes-no
 * row sends {@code dataType} boolean. Choice rows carry their loaded value
 * verbatim (multi-choice newline-joined); catalog options attach in the
 * host once loaded.
 */
export function scalarOverlayFields(
  payload: ItemEditorFields,
  schemaFields: ContentTypeFieldSummary[] = [],
): OverlayField[] {
  const byName = new Map(schemaFields.map((f) => [f.name ?? "", f]));
  // Paired <image>_alt siblings hide behind their image row (#6263 parity
  // with EditorHost): they classify as plain text, so without this skip a
  // managed alt would render twice — once here and once as an imagealt row.
  // Unpaired siblings (no image field in the payload) keep rendering.
  const pairedAltNames = new Set(
    payload.fields
      .filter(
        (field) =>
          classifyEditorControl(byName.get(field.name), field.name) ===
          "image",
      )
      .map((field) => imageAltFieldName(field.name).toLowerCase()),
  );
  const out: OverlayField[] = [];
  for (const field of payload.fields) {
    if (pairedAltNames.has(field.name.trim().toLowerCase())) {
      continue;
    }
    const schema = byName.get(field.name);
    const kind = classifyEditorControl(schema, field.name);
    if (!isOverlayFieldKind(kind) || schema?.readOnly === true) {
      continue;
    }
    const numericFloat =
      kind === "number" && (schema?.dataType ?? "").trim().toLowerCase() === "float";
    const rawValue = field.value ?? "";
    const value =
      kind === "date"
        ? toWidgetValue("date", rawValue)
        : kind === "datetime"
          ? toWidgetValue("datetime", rawValue)
          : kind === "yesno"
            ? (yesNoText(rawValue) ?? rawValue)
            : rawValue;
    out.push({
      name: field.name,
      value,
      label: schema?.label || field.name,
      kind,
      readOnly: false,
      required: schema?.required === true,
      numericFloat,
    });
  }
  return out;
}

/**
 * Image alternative-text rows for image fields whose payload defines the
 * {@code <image>_alt} sibling (managed alt slots, spec 998 T013). The row
 * persists through the sibling entry on the ordinary fields PUT, exactly
 * like the Content Editor ({@code editor/imageAlt.ts}); the binary itself
 * stays on the Content Editor upload path. Read-only image rows and
 * read-only alt siblings are omitted. The required flag mirrors the parent
 * image field so {@link blankRequiredImageAltFieldNames} can refuse a
 * blank alt on a required managed image.
 */
export function imageAltOverlayFields(
  payload: ItemEditorFields,
  schemaFields: ContentTypeFieldSummary[] = [],
): OverlayField[] {
  const byName = new Map(schemaFields.map((f) => [f.name ?? "", f]));
  const imageRows = payload.fields.filter((field) => {
    const schema = byName.get(field.name);
    return (
      classifyEditorControl(schema, field.name) === "image" &&
      schema?.readOnly !== true
    );
  });
  const managed = new Set(
    managedImageAltNames(
      imageRows.map((field) => field.name),
      payload.fields.map((field) => ({
        name: field.name,
        value: field.value ?? "",
      })),
    ),
  );
  const out: OverlayField[] = [];
  for (const field of imageRows) {
    if (!managed.has(field.name)) {
      continue;
    }
    const altName = imageAltFieldName(field.name);
    const altSchema = byName.get(altName);
    if (altSchema?.readOnly === true) {
      continue;
    }
    const schema = byName.get(field.name);
    out.push({
      name: altName,
      value: imageAltStoredValue(payload.fields, field.name),
      label: schema?.label || field.name,
      kind: "imagealt",
      readOnly: false,
      required: schema?.required === true,
      imageFieldName: field.name,
    });
  }
  return out;
}

/**
 * Every Content-mode inline row: scalar/choice fields plus managed image
 * alternative-text rows. This is the list the visual editor field bar and
 * save validation operate on (spec 998 T013).
 */
export function contentOverlayFields(
  payload: ItemEditorFields,
  schemaFields: ContentTypeFieldSummary[] = [],
): OverlayField[] {
  return [
    ...scalarOverlayFields(payload, schemaFields),
    ...imageAltOverlayFields(payload, schemaFields),
  ];
}

export function decodeAaObjectIdText(raw: string): string {
  return raw
    .replace(/&quot;/gi, '"')
    .replace(/&#34;/g, '"')
    .replace(/&amp;/gi, "&");
}

/**
 * Parse a classic {@code PSAAObjectId} JSON-array id for content id + field.
 */
export function parseAaFieldObjectId(
  raw: string | null | undefined,
): { contentId: string; fieldName: string } | null {
  if (raw == null) {
    return null;
  }
  const text = decodeAaObjectIdText(raw).trim();
  if (!text.startsWith("[")) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length <= AA_OBJECT_FIELD_NAME_INDEX) {
      return null;
    }
    const fieldName = String(parsed[AA_OBJECT_FIELD_NAME_INDEX] ?? "").trim();
    const contentId = String(parsed[AA_OBJECT_CONTENT_ID_INDEX] ?? "").trim();
    if (!fieldName || !contentId) {
      return null;
    }
    return { contentId, fieldName };
  } catch {
    return null;
  }
}

/** PSAAObjectId JSON array: index 0 = node type, 9 = slot id, 10 = relationship id. */
export const AA_OBJECT_NODE_TYPE_INDEX = 0;
export const AA_OBJECT_SLOT_ID_INDEX = 9;
export const AA_OBJECT_RELATIONSHIP_ID_INDEX = 10;

/** Classic AA node types carried at PSAAObjectId index 0. */
export const AA_NODE_TYPE_SLOT = 1;
export const AA_NODE_TYPE_SNIPPET = 2;

export interface AaSlotObjectId {
  nodeType: number | null;
  contentId: string;
  slotId: number | null;
  relationshipId: number | null;
}

function positiveIntOrNull(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Parse a classic {@code PSAAObjectId} JSON-array id for slot / snippet selection
 * (#8342 direct-on-canvas selection). Slot and snippet markers carry the numeric
 * slot id at index 9 and the relationship id at index 10.
 */
export function parseAaSlotObjectId(
  raw: string | null | undefined,
): AaSlotObjectId | null {
  if (raw == null) {
    return null;
  }
  const text = decodeAaObjectIdText(raw).trim();
  if (!text.startsWith("[")) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(text);
    if (!Array.isArray(parsed) || parsed.length <= AA_OBJECT_SLOT_ID_INDEX) {
      return null;
    }
    return {
      nodeType: positiveIntOrNull(parsed[AA_OBJECT_NODE_TYPE_INDEX]) ?? (parsed[AA_OBJECT_NODE_TYPE_INDEX] === 0 ? 0 : null),
      contentId: String(parsed[AA_OBJECT_CONTENT_ID_INDEX] ?? "").trim(),
      slotId: positiveIntOrNull(parsed[AA_OBJECT_SLOT_ID_INDEX]),
      relationshipId: positiveIntOrNull(parsed[AA_OBJECT_RELATIONSHIP_ID_INDEX]),
    };
  } catch {
    return null;
  }
}

export interface CanvasSlotLike {
  slotId: number;
  name?: string;
  label?: string;
  items: readonly { relationshipId: number; dependentId?: number }[];
}

export interface CanvasSlotSelection {
  slotId: number;
  relationshipId: number | null;
}

function slotById(
  slots: readonly CanvasSlotLike[],
  slotId: number | null,
): CanvasSlotLike | null {
  if (slotId == null) {
    return null;
  }
  return slots.find((slot) => slot.slotId === slotId) ?? null;
}

function selectionForSlot(
  slot: CanvasSlotLike,
  relationshipId: number | null,
  dependentId: string,
): CanvasSlotSelection {
  const byRel =
    relationshipId != null
      ? slot.items.find((item) => item.relationshipId === relationshipId)
      : undefined;
  if (byRel) {
    return { slotId: slot.slotId, relationshipId: byRel.relationshipId };
  }
  const wanted = Number(dependentId);
  const byDependent =
    Number.isFinite(wanted) && wanted > 0
      ? slot.items.find((item) => item.dependentId === wanted)
      : undefined;
  return {
    slotId: slot.slotId,
    relationshipId: byDependent?.relationshipId ?? null,
  };
}

/**
 * Resolve a click inside the assembled preview to a canvas slot (#8342). Explicit
 * {@code data-assembly-slot-id} markers win, then classic {@code PsAaSnippet} /
 * {@code PsAaSlot} markers and their PSAAObjectId slot/relationship ids, then the
 * slot marker label. Unknown slots resolve to {@code null} so a stray click never
 * selects a slot the canvas does not have.
 */
export function resolveCanvasSlotSelection(
  target: unknown,
  slots: readonly CanvasSlotLike[],
): CanvasSlotSelection | null {
  const el = target as Element | null;
  if (el == null || typeof el.closest !== "function" || slots.length === 0) {
    return null;
  }
  const explicit = el.closest("[data-assembly-slot-id]");
  if (explicit) {
    const slot = slotById(
      slots,
      positiveIntOrNull(explicit.getAttribute("data-assembly-slot-id")),
    );
    if (slot) {
      return selectionForSlot(
        slot,
        positiveIntOrNull(explicit.getAttribute("data-assembly-relationship-id")),
        explicit.getAttribute("data-assembly-dependent-id") ?? "",
      );
    }
  }
  const snippet = el.closest(".PsAaSnippet");
  if (snippet) {
    const parsed = parseAaSlotObjectId(snippet.getAttribute("id"));
    const slot =
      slotById(slots, parsed?.slotId ?? null) ??
      slots.find((row) =>
        parsed?.relationshipId != null
          ? row.items.some((item) => item.relationshipId === parsed.relationshipId)
          : false,
      ) ??
      null;
    if (slot) {
      return selectionForSlot(slot, parsed?.relationshipId ?? null, parsed?.contentId ?? "");
    }
  }
  const slotEl = el.closest(".PsAaSlot");
  if (slotEl) {
    const parsed = parseAaSlotObjectId(slotEl.getAttribute("id"));
    const byId = slotById(slots, parsed?.slotId ?? null);
    if (byId) {
      return { slotId: byId.slotId, relationshipId: null };
    }
    const label = (
      slotEl.getAttribute("psaalabel") ??
      slotEl.getAttribute("psAaLabel") ??
      ""
    ).trim();
    if (label) {
      const byLabel = slots.find(
        (row) => (row.label?.trim() ?? "") === label || (row.name?.trim() ?? "") === label,
      );
      if (byLabel) {
        return { slotId: byLabel.slotId, relationshipId: null };
      }
    }
  }
  return null;
}

function knownFieldNames(fields: OverlayField[]): Set<string> {
  return new Set(fields.map((f) => f.name));
}

function markerFieldName(el: Element, known: Set<string>): string | null {
  for (const attr of MARKER_ATTRS) {
    const value = el.getAttribute(attr)?.trim() ?? "";
    if (value && known.has(value)) {
      return value;
    }
  }
  return null;
}

function ownerContentId(fields: OverlayField[], fallback: string): string {
  return fallback.trim();
}

/**
 * Drop leftover Dojo AA chrome (field images and {@code ps.aa} handlers)
 * so the overlay does not execute classic Active Assembly JS.
 */
export function stripLeftoverAaChrome(root: ParentNode): number {
  let removed = 0;
  const images = root.querySelectorAll("img.PsAaObjectImage");
  images.forEach((img) => {
    const host = img.closest("a") ?? img;
    host.remove();
    removed += 1;
  });
  const decorated = root.querySelectorAll("[onclick], [onmouseover], [onmouseout]");
  decorated.forEach((el) => {
    for (const attr of ["onclick", "onmouseover", "onmouseout"] as const) {
      const value = el.getAttribute(attr) ?? "";
      if (/ps\.(aa|DivActionHelper)/i.test(value)) {
        el.removeAttribute(attr);
      }
    }
  });
  return removed;
}

/** Explicit marker hit for an assembled node, if a known marker names it. */
function markerElementHit(
  el: Element,
  known: Set<string>,
  owner: string,
): OverlayFieldHit | null {
  const marked = markerFieldName(el, known);
  if (!marked) {
    return null;
  }
  return {
    contentId: el.getAttribute("data-assembly-content-id")?.trim() || owner,
    name: marked,
    element: el,
    source: "marker",
  };
}

/** Classic AA wrapper hit when its PSAAObjectId names a known field. */
function aaFieldElementHit(
  el: Element,
  known: Set<string>,
): OverlayFieldHit | null {
  if (!el.classList.contains("PsAaField")) {
    return null;
  }
  const parsed = parseAaFieldObjectId(el.getAttribute("id"));
  if (!parsed || !known.has(parsed.fieldName)) {
    return null;
  }
  return {
    contentId: parsed.contentId,
    name: parsed.fieldName,
    element: el,
    source: "aa-object-id",
  };
}

/** Explicit hits: markers win over classic AA object ids on the same node. */
function explicitElementHit(
  el: Element,
  known: Set<string>,
  owner: string,
): OverlayFieldHit | null {
  return markerElementHit(el, known, owner) ?? aaFieldElementHit(el, known);
}

function collectExplicitHits(
  candidates: NodeListOf<Element>,
  known: Set<string>,
  owner: string,
  claimed: Set<Element>,
  hits: OverlayFieldHit[],
): void {
  candidates.forEach((el) => {
    const hit = explicitElementHit(el, known, owner);
    if (!hit) {
      return;
    }
    claimed.add(el);
    hits.push(hit);
  });
}

function fieldAlreadyHit(
  hits: OverlayFieldHit[],
  field: OverlayField,
  owner: string,
): boolean {
  return hits.some((h) => h.name === field.name && h.contentId === owner);
}

function htmlValueMatches(el: Element, value: string): boolean {
  return (el.innerHTML ?? "").trim() === value;
}

function datetimeValueMatches(
  el: Element,
  widget: string,
  cms: string,
): boolean {
  if (el.childElementCount > 0) {
    return false;
  }
  const text = (el.textContent ?? "").trim();
  if (text === widget || text === cms) {
    return true;
  }
  return text.length > 0 && toWidgetValue("datetime", text) === widget;
}

function plainValueMatches(el: Element, value: string): boolean {
  if (el.childElementCount > 0) {
    return false;
  }
  return (el.textContent ?? "").trim() === value;
}

/**
 * Value matcher for one field, or null when the field cannot match by value.
 * An HTML field only matches markup when the value carries a tag; otherwise
 * it falls through to the plain trimmed-text match.
 */
function valueMatcher(
  field: OverlayField,
  value: string,
): ((el: Element) => boolean) | null {
  if (field.kind === "html" && value.includes("<")) {
    return (el) => htmlValueMatches(el, value);
  }
  if (field.kind === "link") {
    if (!value) {
      return null;
    }
    return (el) => linkValueMatches(el, value);
  }
  if (field.kind === "datetime") {
    if (!value) {
      return null;
    }
    const cms = fromWidgetValue("datetime", value);
    return (el) => datetimeValueMatches(el, value, cms);
  }
  if (value.length < 2) {
    return null;
  }
  return (el) => plainValueMatches(el, value);
}

/**
 * The single unclaimed candidate the matcher accepts, or null when it matches
 * zero or more than one node (a duplicated value is never guessed).
 */
function uniqueValueMatch(
  candidates: NodeListOf<Element>,
  claimed: Set<Element>,
  matches: (el: Element) => boolean,
): Element | null {
  let found: Element | null = null;
  for (const el of candidates) {
    if (claimed.has(el) || SKIP_VALUE_TAGS.has(el.tagName)) {
      continue;
    }
    if (!matches(el)) {
      continue;
    }
    if (found) {
      return null;
    }
    found = el;
  }
  return found;
}

/**
 * Find assembled-page nodes that correspond to known scalar fields.
 * Prefers explicit markers and AA object ids, then unique text values.
 */
export function mapAssembledFieldElements(
  root: ParentNode,
  fields: OverlayField[],
  ownerId: string,
): OverlayFieldHit[] {
  const known = knownFieldNames(fields);
  if (known.size === 0) {
    return [];
  }
  const hits: OverlayFieldHit[] = [];
  const claimed = new Set<Element>();
  const owner = ownerContentId(fields, ownerId);
  const candidates = root.querySelectorAll("*");

  collectExplicitHits(candidates, known, owner, claimed, hits);

  for (const field of fields) {
    if (fieldAlreadyHit(hits, field, owner)) {
      continue;
    }
    const matches = valueMatcher(field, field.value.trim());
    if (!matches) {
      continue;
    }
    const el = uniqueValueMatch(candidates, claimed, matches);
    if (!el) {
      continue;
    }
    claimed.add(el);
    hits.push({
      contentId: owner,
      name: field.name,
      element: el,
      source: "value",
    });
  }
  return hits;
}

function linkValueMatches(el: Element, value: string): boolean {
  if (!value) {
    return false;
  }
  if (el.tagName === "A" && (el.getAttribute("href") ?? "").trim() === value) {
    return true;
  }
  if (el.childElementCount > 0) {
    return false;
  }
  return (el.textContent ?? "").trim() === value;
}

function mountLinkInput(
  host: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField,
): void {
  host.contentEditable = "false";
  host.removeAttribute("contenteditable");
  const input = host.ownerDocument.createElement("input");
  input.type = "text";
  input.value = field.value;
  input.setAttribute("data-assembly-field", hit.name);
  input.setAttribute("data-assembly-content-id", hit.contentId);
  input.setAttribute("data-assembly-value", ASSEMBLY_VALUE_LINK);
  input.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  input.setAttribute(LINK_INPUT_ATTR, hit.name);
  input.setAttribute("spellcheck", "false");
  input.setAttribute("aria-label", field.label || hit.name);
  if (field.required) {
    input.setAttribute("aria-required", "true");
    input.setAttribute("data-assembly-required", "true");
  }
  input.autocomplete = "off";
  input.setAttribute(
    "style",
    "display:inline-block;min-width:12rem;margin-left:4px;color:#0f172a;background:#fff;border:1px solid #64748b;font:inherit;",
  );
  // An input inside an anchor is invalid and would navigate on click.
  if (host.tagName === "A") {
    host.insertAdjacentElement("afterend", input);
  } else {
    host.appendChild(input);
  }
}

function mountDateInput(
  host: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField,
): void {
  host.contentEditable = "false";
  host.removeAttribute("contenteditable");
  const input = host.ownerDocument.createElement("input");
  input.type = "date";
  input.value = toWidgetValue("date", field.value);
  input.setAttribute("data-assembly-field", hit.name);
  input.setAttribute("data-assembly-content-id", hit.contentId);
  input.setAttribute("data-assembly-value", ASSEMBLY_VALUE_DATE);
  input.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  input.setAttribute(DATE_INPUT_ATTR, hit.name);
  input.setAttribute("aria-label", field.label || hit.name);
  if (field.required) {
    input.setAttribute("aria-required", "true");
    input.setAttribute("data-assembly-required", "true");
  }
  input.setAttribute(
    "style",
    "display:inline-block;margin-left:4px;color:#0f172a;background:#fff;border:1px solid #64748b;font:inherit;",
  );
  if (host.tagName === "A") {
    host.insertAdjacentElement("afterend", input);
  } else {
    host.textContent = "";
    host.appendChild(input);
  }
}

function mountDatetimeInput(
  host: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField,
): void {
  host.contentEditable = "false";
  host.removeAttribute("contenteditable");
  const input = host.ownerDocument.createElement("input");
  input.type = "datetime-local";
  input.value = toWidgetValue("datetime", field.value);
  input.setAttribute("data-assembly-field", hit.name);
  input.setAttribute("data-assembly-content-id", hit.contentId);
  input.setAttribute("data-assembly-value", ASSEMBLY_VALUE_DATETIME);
  input.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  input.setAttribute(DATETIME_INPUT_ATTR, hit.name);
  input.setAttribute("aria-label", field.label || hit.name);
  if (field.required) {
    input.setAttribute("aria-required", "true");
    input.setAttribute("data-assembly-required", "true");
  }
  input.setAttribute(
    "style",
    "display:inline-block;margin-left:4px;color:#0f172a;background:#fff;border:1px solid #64748b;font:inherit;",
  );
  if (host.tagName === "A") {
    host.insertAdjacentElement("afterend", input);
  } else {
    host.textContent = "";
    host.appendChild(input);
  }
}

function mountKeywordSelect(
  host: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField,
): void {
  host.contentEditable = "false";
  host.removeAttribute("contenteditable");
  const select = host.ownerDocument.createElement("select");
  const selected = field.value.trim();
  const empty = host.ownerDocument.createElement("option");
  empty.value = "";
  empty.textContent = field.emptyChoiceLabel || "Select a keyword";
  select.appendChild(empty);
  const seen = new Set<string>();
  for (const choice of field.choices ?? []) {
    if (!choice.value || seen.has(choice.value)) {
      continue;
    }
    seen.add(choice.value);
    const option = host.ownerDocument.createElement("option");
    option.value = choice.value;
    option.textContent = choice.label || choice.value;
    select.appendChild(option);
  }
  if (selected && !seen.has(selected)) {
    const current = host.ownerDocument.createElement("option");
    current.value = selected;
    current.textContent = selected;
    select.appendChild(current);
  }
  select.value = selected;
  select.setAttribute("data-assembly-field", hit.name);
  select.setAttribute("data-assembly-content-id", hit.contentId);
  select.setAttribute("data-assembly-value", ASSEMBLY_VALUE_KEYWORD);
  select.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  select.setAttribute(KEYWORD_INPUT_ATTR, hit.name);
  select.setAttribute("aria-label", field.label || hit.name);
  if (field.required) {
    select.setAttribute("aria-required", "true");
    select.setAttribute("data-assembly-required", "true");
  }
  select.setAttribute(
    "style",
    "display:inline-block;min-width:12rem;margin-left:4px;color:#0f172a;background:#fff;border:1px solid #64748b;font:inherit;",
  );
  if (host.tagName === "A") {
    host.insertAdjacentElement("afterend", select);
  } else {
    host.textContent = "";
    host.appendChild(select);
  }
}

function mountYesNoSelect(
  host: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField,
): void {
  host.contentEditable = "false";
  host.removeAttribute("contenteditable");
  const select = host.ownerDocument.createElement("select");
  const selected = yesNoText(field.value) ?? field.value.trim();
  const empty = host.ownerDocument.createElement("option");
  empty.value = "";
  empty.textContent = field.emptyChoiceLabel || "Select yes or no";
  select.appendChild(empty);
  const yes = host.ownerDocument.createElement("option");
  yes.value = "yes";
  yes.textContent = field.yesLabel || "Yes";
  select.appendChild(yes);
  const no = host.ownerDocument.createElement("option");
  no.value = "no";
  no.textContent = field.noLabel || "No";
  select.appendChild(no);
  if (selected && selected !== "yes" && selected !== "no") {
    const current = host.ownerDocument.createElement("option");
    current.value = selected;
    current.textContent = selected;
    select.appendChild(current);
  }
  select.value = selected;
  select.setAttribute("data-assembly-field", hit.name);
  select.setAttribute("data-assembly-content-id", hit.contentId);
  select.setAttribute("data-assembly-value", ASSEMBLY_VALUE_YESNO);
  select.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  select.setAttribute(YESNO_INPUT_ATTR, hit.name);
  select.setAttribute("aria-label", field.label || hit.name);
  if (field.required) {
    select.setAttribute("aria-required", "true");
    select.setAttribute("data-assembly-required", "true");
  }
  select.setAttribute(
    "style",
    "display:inline-block;min-width:8rem;margin-left:4px;color:#0f172a;background:#fff;border:1px solid #64748b;font:inherit;",
  );
  if (host.tagName === "A") {
    host.insertAdjacentElement("afterend", select);
  } else {
    host.textContent = "";
    host.appendChild(select);
  }
}

/** Drop markers from a previous paint so a field that is no longer editable cannot be saved. */
export function clearFieldOverlay(root: ParentNode): void {
  root.querySelectorAll(`input[${LINK_INPUT_ATTR}]`).forEach((el) => {
    el.remove();
  });
  root.querySelectorAll(`input[${DATE_INPUT_ATTR}]`).forEach((el) => {
    el.remove();
  });
  root.querySelectorAll(`input[${DATETIME_INPUT_ATTR}]`).forEach((el) => {
    el.remove();
  });
  root.querySelectorAll(`select[${KEYWORD_INPUT_ATTR}]`).forEach((el) => {
    el.remove();
  });
  root.querySelectorAll(`select[${YESNO_INPUT_ATTR}]`).forEach((el) => {
    el.remove();
  });
  root.querySelectorAll("[data-assembly-field]").forEach((el) => {
    const html = el as HTMLElement;
    html.contentEditable = "false";
    html.removeAttribute("contenteditable");
    if (html.getAttribute("data-assembly-value") === ASSEMBLY_VALUE_LONGTEXT) {
      html.style.whiteSpace = "";
    }
    html.removeAttribute("data-assembly-field");
    // data-assembly-content-id deliberately survives the clear: it is the
    // per-hit owner marker the next paint reads back (markerElementHit),
    // so a snippet field keeps its dependent id across repaints instead
    // of being remounted as the page owner (#9439).
    html.removeAttribute("data-assembly-value");
    html.removeAttribute("data-assembly-required");
    html.removeAttribute("data-assembly-number");
    html.removeAttribute("data-assembly-preview-only");
    html.removeAttribute("data-assembly-was-editable");
    html.style.display = "";
    html.style.outline = "";
    html.removeAttribute("spellcheck");
    const testId = html.getAttribute("data-testid") ?? "";
    if (testId.startsWith("assembly-inline-field-")) {
      html.removeAttribute("data-testid");
    }
  });
}

/** Marker left on a painted node while Preview Only hides its edit chrome (#8342). */
export const PREVIEW_ONLY_ATTR = "data-assembly-preview-only";
const PREVIEW_ONLY_WAS_EDITABLE_ATTR = "data-assembly-was-editable";

/**
 * Hide or restore the inline edit chrome on a painted preview document (#8342
 * Edit Outlines / Preview-Only toggle). Preview-only strips {@code contenteditable}
 * (remembering which nodes were editable), suppresses the outline, and hides the
 * mounted link/date/keyword inputs in place; turning it off restores exactly those
 * nodes. Values are untouched, so a later save still reads the same edits. Returns
 * the number of painted nodes toggled.
 */
export function setPreviewOnly(root: ParentNode, previewOnly: boolean): number {
  let toggled = 0;
  if (previewOnly) {
    root.querySelectorAll("[data-assembly-field]").forEach((el) => {
      const html = el as HTMLElement;
      if (html.getAttribute(PREVIEW_ONLY_ATTR) === "true") {
        return;
      }
      const editable = html.contentEditable === "true";
      html.setAttribute(PREVIEW_ONLY_WAS_EDITABLE_ATTR, editable ? "true" : "false");
      html.setAttribute(PREVIEW_ONLY_ATTR, "true");
      if (isFormValueElement(html)) {
        html.style.display = "none";
      } else {
        // Set the attribute explicitly (and the property for jsdom): removing
        // contenteditable after setting "false" would leave "inherit" in Chromium.
        html.setAttribute("contenteditable", "false");
        html.contentEditable = "false";
        html.style.outline = "none";
      }
      toggled += 1;
    });
    return toggled;
  }
  root.querySelectorAll(`[${PREVIEW_ONLY_ATTR}="true"]`).forEach((el) => {
    const html = el as HTMLElement;
    if (isFormValueElement(html)) {
      html.style.display = "";
    } else {
      html.style.outline = "";
      if (html.getAttribute(PREVIEW_ONLY_WAS_EDITABLE_ATTR) === "true") {
        html.setAttribute("contenteditable", "true");
        html.contentEditable = "true";
      }
    }
    html.removeAttribute(PREVIEW_ONLY_ATTR);
    html.removeAttribute(PREVIEW_ONLY_WAS_EDITABLE_ATTR);
    toggled += 1;
  });
  return toggled;
}

/**
 * Paint assembled fields again.
 * A late iframe load used to remount inputs from the stored values and wipe
 * an in-progress edit. A blank required datetime then showed the previous
 * date and time while the required error was still up. Edits already on the
 * nodes are written back. The first paint has nothing to keep.
 */
export function repaintFieldOverlay(
  root: ParentNode,
  fields: OverlayField[],
  ownerId: string,
): { hits: OverlayFieldHit[]; preserved: boolean } {
  const prior = readOverlayEdits(root, ownerId);
  const hits = applyFieldOverlay(root, fields, ownerId);
  if (prior.length > 0) {
    // Owner-keyed restore: the name-based restore would write the last
    // same-named value into every owner's node (page title overwritten
    // with the snippet title), so each hit takes its own prior value.
    const draft: Record<string, string> = {};
    for (const edit of prior) {
      draft[overlayEditKey(edit)] = edit.value;
    }
    applyOverlayDraft([root], draft);
  }
  return { hits, preserved: prior.length > 0 };
}

/**
 * Field kinds that stay in the host field bar and never paint onto preview
 * nodes (spec 998 T013): choice catalogs need a real picker (a generic
 * contenteditable would accept arbitrary text the catalog never offered),
 * and image alt text edits its {@code <image>_alt} sibling from the bar,
 * mirroring the Content Editor form rows.
 */
const BAR_ONLY_OVERLAY_KINDS: ReadonlySet<OverlayFieldKind> = new Set([
  "singlechoice",
  "multichoice",
  "imagealt",
]);

/** True when a field kind paints inline controls onto preview nodes. */
export function isPreviewPaintableKind(kind: OverlayFieldKind): boolean {
  return !BAR_ONLY_OVERLAY_KINDS.has(kind);
}

export function applyFieldOverlay(
  root: ParentNode,
  fields: OverlayField[],
  ownerId: string,
): OverlayFieldHit[] {
  stripLeftoverAaChrome(root);
  clearFieldOverlay(root);
  const paintable = fields.filter((field) =>
    isPreviewPaintableKind(field.kind),
  );
  const hits = mapAssembledFieldElements(root, paintable, ownerId);
  for (const hit of hits) {
    mountFieldOverlayHit(hit, paintable.find((row) => row.name === hit.name));
  }
  return hits;
}

/**
 * Mark a contenteditable overlay node required. aria-required is not
 * allowed on that role; the field chip and overlay input carry it instead.
 */
function markOverlayRequired(html: HTMLElement, required: boolean): void {
  if (required) {
    html.setAttribute("data-assembly-required", "true");
  }
}

/** Mount the inline control for one matched preview node. */
function mountFieldOverlayHit(
  hit: OverlayFieldHit,
  field: OverlayField | undefined,
): void {
  const html = hit.element as HTMLElement;
  if (field?.kind === "link") {
    mountLinkInput(html, hit, field);
    return;
  }
  if (field?.kind === "date") {
    mountDateInput(html, hit, field);
    return;
  }
  if (field?.kind === "datetime") {
    mountDatetimeInput(html, hit, field);
    return;
  }
  if (field?.kind === "keyword") {
    mountKeywordSelect(html, hit, field);
    return;
  }
  if (field?.kind === "yesno") {
    mountYesNoSelect(html, hit, field);
    return;
  }
  mountContentEditableHit(html, hit, field);
}

/** Mount a generic contenteditable region for scalar overlay kinds. */
function mountContentEditableHit(
  html: HTMLElement,
  hit: OverlayFieldHit,
  field: OverlayField | undefined,
): void {
  html.contentEditable = "true";
  html.setAttribute("data-assembly-field", hit.name);
  html.setAttribute("data-assembly-content-id", hit.contentId);
  html.setAttribute("data-testid", `assembly-inline-field-${hit.name}`);
  html.setAttribute("spellcheck", "false");
  if (field?.kind === "html") {
    html.setAttribute("data-assembly-value", ASSEMBLY_VALUE_HTML);
    markOverlayRequired(html, field.required);
    // Word/Office and unsafe clipboard HTML is intercepted before it can
    // land raw in the preview DOM (#9913); the guard re-checks the value
    // kind per paste, so a repainted non-HTML node stays inert.
    bindRichTextPasteGuard(html);
  } else if (field?.kind === "text") {
    html.setAttribute("data-assembly-value", ASSEMBLY_VALUE_TEXT);
    markOverlayRequired(html, field.required);
    bindSingleLineGuard(html);
  } else if (field?.kind === "longtext") {
    html.setAttribute("data-assembly-value", ASSEMBLY_VALUE_LONGTEXT);
    html.style.whiteSpace = "pre-wrap";
  } else if (field?.kind === "number") {
    html.setAttribute("data-assembly-value", ASSEMBLY_VALUE_NUMBER);
    if (field.numericFloat) {
      html.setAttribute("data-assembly-number", ASSEMBLY_NUMBER_FLOAT);
    }
    markOverlayRequired(html, field.required);
    bindSingleLineGuard(html);
  }
}

const TEXT_GUARD_ATTR = "data-assembly-text-guard";

/**
 * Enter in an in-place single-line field must not insert a line break.
 * The flag stays on the node so a later paint does not stack listeners.
 */
function bindSingleLineGuard(el: HTMLElement): void {
  if (el.getAttribute(TEXT_GUARD_ATTR) === "true") {
    return;
  }
  el.setAttribute(TEXT_GUARD_ATTR, "true");
  el.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  });
}

/**
 * Preview nodes live in the iframe realm, so {@code instanceof HTMLInputElement}
 * against the assembly host window is false. Tag name is realm-safe.
 */
function isFormValueElement(el: Element): boolean {
  return el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT";
}

function formValue(el: Element): string {
  return (el as HTMLInputElement).value;
}

/**
 * Markup that would be saved for an assembled HTML node.
 * HTML serialization drops a NUL text node. Keep one NUL on the value so the
 * save gate can refuse the edit instead of writing the stripped markup.
 */
function htmlMarkupFromElement(el: Element): string {
  const markup = ((el as HTMLElement).innerHTML ?? "").trim();
  if (markup.includes("\u0000")) {
    return markup;
  }
  if ((el.textContent ?? "").includes("\u0000")) {
    return `${markup}\u0000`;
  }
  return markup;
}

/** Trimmed value of a link node: the input value when mounted, else its text. */
function readLinkNodeValue(el: Element): string {
  if (isFormValueElement(el)) {
    return formValue(el).trim();
  }
  return (el.textContent ?? "").trim();
}

/**
 * Selected values of a multi-select in sorted order. A multi-choice value
 * is a set: normalize to catalog-independent sorted order so a catalog
 * arriving in a different option order cannot make an untouched field
 * read as changed vs its baseline.
 */
function readMultiSelectValue(select: HTMLSelectElement): string {
  const selected: string[] = [];
  for (let i = 0; i < select.options.length; i += 1) {
    const option = select.options[i];
    if (option?.selected) {
      selected.push(option.value);
    }
  }
  selected.sort();
  return selected.join(MULTI_VALUE_SEPARATOR);
}

/**
 * Normalize one mounted form value by its assembly value kind. Kinds with
 * no rule keep the raw control value untouched (not trimmed).
 */
function readFormScalarValue(valueKind: string | null, raw: string): string {
  if (valueKind === ASSEMBLY_VALUE_TEXT) {
    return singleLineText(raw);
  }
  if (valueKind === ASSEMBLY_VALUE_LONGTEXT) {
    return longTextValue(raw);
  }
  if (valueKind === ASSEMBLY_VALUE_DATETIME) {
    return assemblyDatetimeValue(raw);
  }
  if (valueKind === ASSEMBLY_VALUE_YESNO) {
    return yesNoText(raw) ?? raw.trim();
  }
  if (
    valueKind === ASSEMBLY_VALUE_NUMBER ||
    valueKind === ASSEMBLY_VALUE_DATE ||
    valueKind === ASSEMBLY_VALUE_KEYWORD
  ) {
    return raw.trim();
  }
  return raw;
}

/** Value of a mounted form node (input, textarea, or select). */
function readFormNodeValue(el: Element, valueKind: string | null): string {
  if (el.tagName === "SELECT" && (el as HTMLSelectElement).multiple) {
    return readMultiSelectValue(el as HTMLSelectElement);
  }
  return readFormScalarValue(valueKind, formValue(el));
}

/**
 * Value of a plain (non-form) assembled node. Number, date, keyword, and
 * yes-no text read back trimmed like every other plain kind; only text
 * additionally collapses line breaks.
 */
function readPlainNodeValue(el: Element, valueKind: string | null): string {
  if (valueKind === ASSEMBLY_VALUE_HTML) {
    return htmlMarkupFromElement(el);
  }
  if (valueKind === ASSEMBLY_VALUE_LONGTEXT) {
    return longTextFromElement(el);
  }
  if (valueKind === ASSEMBLY_VALUE_DATETIME) {
    return assemblyDatetimeValue(el.textContent ?? "");
  }
  const text = (el.textContent ?? "").trim();
  return valueKind === ASSEMBLY_VALUE_TEXT ? singleLineText(text) : text;
}

function readNodeValue(el: Element): string {
  const valueKind = el.getAttribute("data-assembly-value");
  if (valueKind === ASSEMBLY_VALUE_LINK) {
    return readLinkNodeValue(el);
  }
  if (isFormValueElement(el)) {
    return readFormNodeValue(el, valueKind);
  }
  return readPlainNodeValue(el, valueKind);
}

/**
 * HTML parsers drop U+0000, so assigning {@code innerHTML} hides a NUL the
 * save gate just refused. Put the markup back, then keep the NUL in a text
 * node so a repaint does not erase it (#5463).
 */
function writeHtmlMarkup(el: HTMLElement, value: string): void {
  if (!value.includes("\u0000")) {
    el.innerHTML = value;
    return;
  }
  const kept = value.replace(/\u0000/g, "");
  el.innerHTML = kept;
  const nuls = value.match(/\u0000/g);
  if (nuls != null && nuls.length > 0) {
    el.appendChild(el.ownerDocument.createTextNode(nuls.join("")));
  }
}

function selectHasOption(select: HTMLSelectElement, value: string): boolean {
  for (let i = 0; i < select.options.length; i += 1) {
    if (select.options[i]?.value === value) {
      return true;
    }
  }
  return false;
}

/**
 * Write a multi-select value. A non-empty wanted set with no matching
 * option (catalog not loaded or failed) must not clear the current
 * selection: the caller keeps the value pending instead of treating it
 * as applied.
 */
function writeMultiSelectValue(select: HTMLSelectElement, value: string): void {
  const wanted = new Set(
    value === "" ? [] : value.split(MULTI_VALUE_SEPARATOR),
  );
  if (wanted.size > 0) {
    let anyPresent = false;
    for (const wantedValue of wanted) {
      if (selectHasOption(select, wantedValue)) {
        anyPresent = true;
        break;
      }
    }
    if (!anyPresent) {
      return;
    }
  }
  for (let i = 0; i < select.options.length; i += 1) {
    const option = select.options[i];
    if (option) {
      option.selected = wanted.has(option.value);
    }
  }
}

function writeNodeValue(el: Element, value: string): void {
  const valueKind = el.getAttribute("data-assembly-value");
  if (el.tagName === "SELECT" && (el as HTMLSelectElement).multiple) {
    writeMultiSelectValue(el as HTMLSelectElement, value);
    return;
  }
  if (isFormValueElement(el)) {
    const next =
      valueKind === ASSEMBLY_VALUE_DATETIME
        ? toWidgetValue("datetime", value) || value
        : value;
    if (
      el.tagName === "SELECT" &&
      next !== "" &&
      !selectHasOption(el as HTMLSelectElement, next)
    ) {
      return;
    }
    (el as HTMLInputElement).value = next;
    return;
  }
  if (valueKind === ASSEMBLY_VALUE_HTML) {
    writeHtmlMarkup(el as HTMLElement, value);
    return;
  }
  if (valueKind === ASSEMBLY_VALUE_LONGTEXT) {
    (el as HTMLElement).style.whiteSpace = "pre-wrap";
  }
  el.textContent = value;
}

/**
 * Data type attached to an item field save for one overlay field kind,
 * mirroring {@link readOverlayEdits} for inline canvas commits.
 */
export function overlayEditDataType(
  field: Pick<OverlayField, "kind" | "numericFloat">,
): string | undefined {
  switch (field.kind) {
    case "link":
      return "link";
    case "number":
      return field.numericFloat === true ? "float" : "integer";
    case "date":
      return "date";
    case "datetime":
      return "datetime";
    case "keyword":
      return "keyword";
    case "yesno":
      return "boolean";
    default:
      return undefined;
  }
}

/**
 * Normalize a raw inline field commit value by field kind using the same
 * canonical rules the preview overlay reads (single-line collapse, long
 * text line endings, CMS datetime, yes/no).
 */
export function normalizeOverlayFieldValue(
  field: Pick<OverlayField, "kind">,
  raw: string,
): string {
  const text = typeof raw === "string" ? raw : "";
  switch (field.kind) {
    case "text":
      return singleLineText(text);
    case "longtext":
      return longTextValue(text);
    case "datetime":
      return assemblyDatetimeValue(text);
    case "yesno":
      return yesNoText(text) ?? text.trim();
    default:
      return text.trim();
  }
}

export function readOverlayEdits(
  root: ParentNode,
  fallbackOwnerId: string,
): OverlayFieldEdit[] {
  const nodes = root.querySelectorAll("[data-assembly-field]");
  const edits: OverlayFieldEdit[] = [];
  nodes.forEach((el) => {
    const name = el.getAttribute("data-assembly-field")?.trim() ?? "";
    if (!name) {
      return;
    }
    const valueKind = el.getAttribute("data-assembly-value");
    edits.push({
      contentId:
        el.getAttribute("data-assembly-content-id")?.trim() || fallbackOwnerId,
      name,
      value: readNodeValue(el),
      ...(valueKind === ASSEMBLY_VALUE_LINK ? { dataType: "link" } : {}),
      ...(valueKind === ASSEMBLY_VALUE_NUMBER
        ? {
            dataType:
              el.getAttribute("data-assembly-number") === ASSEMBLY_NUMBER_FLOAT
                ? "float"
                : "integer",
          }
        : {}),
      ...(valueKind === ASSEMBLY_VALUE_DATE ? { dataType: "date" } : {}),
      ...(valueKind === ASSEMBLY_VALUE_DATETIME ? { dataType: "datetime" } : {}),
      ...(valueKind === ASSEMBLY_VALUE_KEYWORD ? { dataType: "keyword" } : {}),
      ...(valueKind === ASSEMBLY_VALUE_YESNO ? { dataType: "boolean" } : {}),
    });
  });
  return edits;
}

/** Put field values back into overlay nodes after a failed save or a repaint. */
export function restoreOverlayValues(
  root: ParentNode,
  fields: readonly { name: string; value: string }[],
): void {
  const byName = new Map(fields.map((field) => [field.name, field]));
  root.querySelectorAll("[data-assembly-field]").forEach((el) => {
    const name = el.getAttribute("data-assembly-field")?.trim() ?? "";
    const field = byName.get(name);
    if (!field) {
      return;
    }
    writeNodeValue(el, field.value);
  });
}

/**
 * Owner-keyed counterpart to {@link restoreOverlayValues}: only nodes whose
 * {@code data-assembly-content-id} marker is exactly {@code ownerId} take the
 * given values. A same-named field painted for another item (page vs snippet)
 * is never overwritten with this owner's value, matching the owner-keyed
 * invariant of {@link repaintFieldOverlay} and {@code applyOverlayDraft}
 * (#9439 round 2). Nodes without an owner marker are left untouched rather
 * than guessed by name.
 */
export function restoreOverlayValuesForOwner(
  root: ParentNode,
  fields: readonly { name: string; value: string }[],
  ownerId: string,
): void {
  if (!ownerId) {
    return;
  }
  const byName = new Map(fields.map((field) => [field.name, field]));
  root.querySelectorAll("[data-assembly-field]").forEach((el) => {
    const nodeOwnerId =
      el.getAttribute("data-assembly-content-id")?.trim() ?? "";
    if (nodeOwnerId !== ownerId) {
      return;
    }
    const name = el.getAttribute("data-assembly-field")?.trim() ?? "";
    const field = byName.get(name);
    if (!field) {
      return;
    }
    writeNodeValue(el, field.value);
  });
}

/**
 * Write a stored autosave draft into painted overlay nodes across the
 * given roots (spec 998 T011). Draft keys carry content-id identity
 * ({@code contentId\nname}, see {@code overlayDraftFromEdits}): a node
 * only takes the value recorded for its own content id, so restoring a
 * page draft cannot overwrite a same-named snippet field (or vice versa).
 * Legacy bare-name keys still match any node with that field name. Names
 * with no painted node are skipped silently — the field bar may hold a
 * draft value whose preview node has not painted yet. Returns the field
 * names actually applied, in root scan order with duplicates removed.
 * Restoring only fills local nodes; it never issues a fields PUT.
 */
export interface OverlayDraftApplyResult {
  /** Field names applied, in root scan order with duplicates removed. */
  appliedNames: string[];
  /**
   * Complete applied identities ({@code contentId\nname} for owned nodes,
   * bare name otherwise) so same-named fields of different items can be
   * told apart by the caller.
   */
  appliedKeys: string[];
}

export function applyOverlayDraft(
  roots: ReadonlyArray<ParentNode | null>,
  draft: Readonly<Record<string, string>>,
): string[] {
  return applyOverlayDraftDetailed(roots, draft).appliedNames;
}

/** Draft lookup for one node: keyed identity first, bare name fallback. */
function draftValueForNode(
  el: Element,
  name: string,
  draft: Readonly<Record<string, string>>,
): { keyedKey: string | null; value: string | undefined } {
  const nodeOwnerId =
    el.getAttribute("data-assembly-content-id")?.trim() ?? "";
  const keyedKey = nodeOwnerId ? `${nodeOwnerId}\n${name}` : null;
  const value =
    keyedKey != null && Object.prototype.hasOwnProperty.call(draft, keyedKey)
      ? draft[keyedKey]
      : Object.prototype.hasOwnProperty.call(draft, name)
        ? draft[name]
        : undefined;
  return { keyedKey, value };
}

/**
 * True when a select node's read-back value equals the intended draft
 * value. A select whose options do not contain the draft value (catalog
 * unavailable) keeps its current selection and reads back differently;
 * multi-select reads normalize to sorted order, so compare sorted.
 */
function selectReadBackMatches(el: Element, value: string): boolean {
  const expected =
    (el as HTMLSelectElement).multiple && value
      ? value
          .split(MULTI_VALUE_SEPARATOR)
          .filter(Boolean)
          .sort()
          .join(MULTI_VALUE_SEPARATOR)
      : value;
  return readNodeValue(el) === expected;
}

export function applyOverlayDraftDetailed(
  roots: ReadonlyArray<ParentNode | null>,
  draft: Readonly<Record<string, string>>,
): OverlayDraftApplyResult {
  const applied: string[] = [];
  const appliedKeys: string[] = [];
  const seen = new Set<string>();
  for (const root of roots) {
    if (root == null) {
      continue;
    }
    root.querySelectorAll("[data-assembly-field]").forEach((el) => {
      const name = el.getAttribute("data-assembly-field")?.trim() ?? "";
      if (!name) {
        return;
      }
      const { keyedKey, value } = draftValueForNode(el, name, draft);
      if (value === undefined) {
        return;
      }
      writeNodeValue(el, value ?? "");
      if (el.tagName === "SELECT" && !selectReadBackMatches(el, value ?? "")) {
        return;
      }
      if (!seen.has(name)) {
        seen.add(name);
        applied.push(name);
      }
      appliedKeys.push(keyedKey ?? name);
    });
  }
  return { appliedNames: applied, appliedKeys };
}

export function mergeOverlayEdits(
  payload: ItemEditorFields,
  edits: OverlayFieldEdit[],
): ItemEditorFields {
  const byName = new Map<string, OverlayFieldEdit>();
  for (const edit of edits) {
    if (edit.contentId && edit.contentId !== String(payload.contentId)) {
      continue;
    }
    byName.set(edit.name, edit);
  }
  return {
    ...payload,
    fields: payload.fields.map((field: ItemEditorField) => {
      const edit = byName.get(field.name);
      if (!edit) {
        return field;
      }
      const next: ItemEditorField = { ...field, value: edit.value };
      if (edit.dataType) {
        next.dataType = edit.dataType;
      }
      if (edit.dataType === "boolean") {
        const canonical = yesNoText(edit.value);
        if (canonical != null) {
          next.value = canonical;
        }
      }
      return next;
    }),
  };
}

export function groupOverlayEdits(
  edits: OverlayFieldEdit[],
): Map<string, OverlayFieldEdit[]> {
  const groups = new Map<string, OverlayFieldEdit[]>();
  for (const edit of edits) {
    const id = edit.contentId.trim();
    if (!id) {
      continue;
    }
    const list = groups.get(id) ?? [];
    list.push(edit);
    groups.set(id, list);
  }
  return groups;
}

export async function persistOverlayEdits(options: {
  ownerId: string;
  ownerPayload: ItemEditorFields;
  edits: OverlayFieldEdit[];
  loadFields: (itemId: string) => Promise<ItemEditorFields>;
  saveFields: (
    itemId: string,
    payload: ItemEditorFields,
  ) => Promise<ItemEditorFields>;
  checkout?: (itemId: string) => Promise<unknown>;
}): Promise<ItemEditorFields> {
  const groups = groupOverlayEdits(options.edits);
  if (groups.size === 0) {
    return options.saveFields(
      options.ownerId,
      options.ownerPayload,
    );
  }
  let ownerSaved = options.ownerPayload;
  for (const [itemId, group] of groups) {
    const isOwner = itemId === options.ownerId;
    const current = isOwner
      ? options.ownerPayload
      : await options.loadFields(itemId);
    if (!isOwner && options.checkout) {
      await options.checkout(itemId);
    }
    const merged = mergeOverlayEdits(current, group);
    const saved = await options.saveFields(itemId, merged);
    if (isOwner) {
      ownerSaved = saved;
    }
  }
  if (!groups.has(options.ownerId)) {
    return options.ownerPayload;
  }
  return ownerSaved;
}
