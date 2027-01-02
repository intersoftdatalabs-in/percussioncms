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
 * Safe paste interceptor for Active Assembly inline HTML regions (#9913,
 * parent #8960).
 *
 * <p>The Content Editor already reduces Word/Office clipboard HTML through
 * {@code sanitizeWordPastedHtml} ({@code editor/tiptap/tiptapWordPaste.ts}):
 * Office namespaced markup, {@code mso-*} classes/styles, and conditional
 * comments are dropped, {@code MsoListParagraph} runs rebuild into real
 * lists, and clean tables keep header cells and merged spans. Inline
 * Active Assembly {@code contenteditable} regions had no {@code paste}
 * interceptor at all, so the same clipboard payload landed raw in the
 * preview DOM. This module is the inline counterpart:</p>
 *
 * <ul>
 *   <li>Word/Office HTML is reduced by the shared TipTap Word cleaner, then
 *   every payload (Word or not) passes {@code sanitizeRichHtml} so scripts,
 *   frames, inline handlers, {@code srcdoc}, and {@code javascript:} /
 *   {@code data:} / {@code vbscript:} URLs never reach the region.</li>
 *   <li>Non-Word HTML keeps its ordinary tags (the Word cleaner only runs
 *   on Word-smelling markup, so intra-editor copy/paste fidelity is not
 *   regressed) but still loses every unsafe element/attribute.</li>
 *   <li>Plain-text-only clipboard payloads insert as escaped text with
 *   line breaks preserved; when cleaned HTML is empty the plain-text
 *   rendition is the fallback, and a payload that is unsafe-only is
 *   swallowed instead of falling through to the browser's raw paste.</li>
 *   <li>Insertion prefers {@code execCommand("insertHTML")} so Chromium
 *   keeps the paste in its native undo stack, and falls back to a
 *   deterministic Range insertion (jsdom, older engines) followed by a
 *   bubbling {@code input} event — the signal the Assembly host's
 *   autosave/dirty sync and the rich-text toolbar already listen for.</li>
 * </ul>
 *
 * <p>The guard is bound from {@code overlayFields.ts} for HTML overlay
 * fields only and re-checks the node's current value kind at paste time,
 * so a stale listener left on a repainted node stays inert. The bounded
 * toolbar undo/redo stack is the sibling slice #9915; this module does
 * not snapshot history itself.</p>
 */

import {
  looksLikeWordHtml,
  sanitizeWordPastedHtml,
} from "../editor/tiptap/tiptapWordPaste";
import { sanitizeRichHtml } from "./richTextCommands";

/** Marker left on a node whose paste guard is bound (idempotent repaints). */
export const ASSEMBLY_PASTE_GUARD_ATTR = "data-assembly-paste-guard";

/**
 * Overlay value kind this guard serves. Mirrors {@code ASSEMBLY_VALUE_HTML}
 * in {@code overlayFields.ts}; kept as a literal here so this module does
 * not import back into the overlay mounter (which imports this module).
 */
const ASSEMBLY_VALUE_HTML_KIND = "html";

/** Minimal clipboard surface the interceptor reads (real {@code DataTransfer} or a test fake). */
export interface RichTextPasteClipboard {
  getData(format: string): string;
}

/** Minimal paste-event surface the interceptor consumes. */
export interface RichTextPasteEventLike {
  clipboardData: RichTextPasteClipboard | null;
  /** True once an inner owning region already handled this paste (nested markers). */
  defaultPrevented?: boolean;
  preventDefault(): void;
}

/**
 * Reduce pasted HTML to what an inline HTML region may hold: the shared
 * Word/Office cleanup for Word-smelling payloads, then the inline
 * unsafe-markup stripping contract for every payload.
 *
 * @param html raw clipboard HTML.
 * @param doc document the region lives in (preview-iframe realm aware).
 * @returns sanitized HTML, possibly empty when nothing safe remains.
 */
export function cleanPastedHtmlForRichText(html: string, doc: Document): string {
  if (!html) {
    return "";
  }
  const wordCleaned = looksLikeWordHtml(html)
    ? sanitizeWordPastedHtml(html)
    : html;
  return sanitizeRichHtml(wordCleaned, doc);
}

function escapePlainTextLine(line: string): string {
  return line
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/**
 * Plain clipboard text as paste HTML: each line is escaped text, single
 * newlines become {@code <br>}, and blank lines become paragraph breaks
 * ({@code <br><br>}). Markup typed/clipboarded as text stays literal.
 */
export function plainTextToPasteHtml(text: string): string {
  const normalized = (text ?? "").replace(/\r\n?/g, "\n");
  if (!normalized) {
    return "";
  }
  // Every line break is preserved (blank lines included) and
  // whitespace-only text stays valid paste content: swallowing it
  // would make "paste a space over the selection" a silent no-op.
  return normalized
    .split("\n")
    .map(escapePlainTextLine)
    .join("<br>");
}

function safeClipboardData(
  data: RichTextPasteClipboard | null,
  format: string,
): string {
  if (data == null || typeof data.getData !== "function") {
    return "";
  }
  try {
    return data.getData(format) ?? "";
  } catch {
    return "";
  }
}

/** Selection range when the caret/selection sits inside {@code target}, else null. */
function selectionRangeInside(
  target: HTMLElement,
  doc: Document,
): Range | null {
  let selection: Selection | null = null;
  try {
    selection = doc.getSelection();
  } catch {
    return null;
  }
  if (selection == null || selection.rangeCount === 0) {
    return null;
  }
  try {
    const range = selection.getRangeAt(0);
    const container = range.commonAncestorContainer;
    const host =
      container.nodeType === 3
        ? container.parentElement
        : (container as Element);
    if (host == null || (host !== target && !target.contains(host))) {
      return null;
    }
    return range;
  } catch {
    return null;
  }
}

function collapseCaretAfter(node: Node, doc: Document): void {
  try {
    const range = doc.createRange();
    range.setStartAfter(node);
    range.collapse(true);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  } catch {
    // Caret placement is best-effort; the paste itself already landed.
  }
}

/**
 * Dispatch the bubbling {@code input} event the Assembly host autosave
 * sync and toolbar refresh listen for. Used only on the manual-insertion
 * path — the native {@code execCommand} path fires it itself.
 */
function dispatchPasteInput(target: HTMLElement, doc: Document): void {
  try {
    const view = doc.defaultView as (Window & typeof globalThis) | null;
    const event =
      view != null && typeof view.InputEvent === "function"
        ? new view.InputEvent("input", {
            bubbles: true,
            cancelable: false,
            inputType: "insertFromPaste",
          })
        : null;
    if (event != null) {
      target.dispatchEvent(event);
      return;
    }
    throw new Error("InputEvent unavailable");
  } catch {
    try {
      const fallback = doc.createEvent("Event");
      fallback.initEvent("input", true, false);
      target.dispatchEvent(fallback);
    } catch {
      // No usable event constructor in this realm; the DOM edit stands.
    }
  }
}

type PasteInsertOutcome = "native" | "manual" | null;

/**
 * Insert already-sanitized HTML at the caret inside {@code target}.
 * Prefers the browser's own {@code insertHTML} command (native undo
 * participation); falls back to Range insertion at the selection, or at
 * the end of the region when there is no selection inside it.
 */
function insertPasteHtml(
  target: HTMLElement,
  html: string,
  doc: Document,
): PasteInsertOutcome {
  if (!html) {
    return null;
  }
  const inside = selectionRangeInside(target, doc);
  if (inside != null) {
    try {
      const exec = (
        doc as Document & {
          execCommand?: (
            commandId: string,
            showUI?: boolean,
            value?: string,
          ) => boolean;
        }
      ).execCommand;
      if (typeof exec === "function" && exec.call(doc, "insertHTML", false, html)) {
        return "native";
      }
    } catch {
      // execCommand unavailable/throwing (jsdom): deterministic fallback below.
    }
  }
  try {
    const range = inside ?? doc.createRange();
    if (inside == null) {
      range.selectNodeContents(target);
      range.collapse(false);
    }
    range.deleteContents();
    const template = doc.createElement("template");
    template.innerHTML = html;
    const inserted = Array.from(template.content.childNodes);
    range.insertNode(template.content);
    const last = inserted[inserted.length - 1];
    if (last != null) {
      collapseCaretAfter(last, doc);
    }
    return "manual";
  } catch {
    return null;
  }
}

/**
 * Handle one paste into an inline HTML region. Returns true when the
 * paste was owned (default prevented): cleaned HTML inserted, plain-text
 * fallback inserted, or an unsafe-only/empty-after-cleaning payload
 * swallowed. Returns false — leaving the browser default untouched — for
 * non-HTML overlay nodes and payloads with neither HTML nor text.
 */
export function handleRichTextPaste(
  event: RichTextPasteEventLike,
  target: HTMLElement,
): boolean {
  // A paste already owned by an inner region (nested explicit markers
  // mount both regions; the event bubbles from inner to outer) must not
  // insert a second time in the outer region.
  if (event.defaultPrevented) {
    return false;
  }
  if (target.getAttribute("data-assembly-value") !== ASSEMBLY_VALUE_HTML_KIND) {
    return false;
  }
  // Preview Only strips contenteditable but keeps the value marker and
  // this listener; a non-editable region must stay untouched. Check the
  // attribute and the property (Preview Only sets both to "false"; some
  // realms do not reflect one into the other).
  const editableAttr = (
    target.getAttribute("contenteditable") ?? ""
  ).toLowerCase();
  if (
    editableAttr === "false" ||
    target.contentEditable?.toLowerCase() === "false" ||
    (editableAttr !== "true" && target.contentEditable !== "true")
  ) {
    return false;
  }
  const data = event.clipboardData;
  if (data == null) {
    return false;
  }
  const doc = target.ownerDocument;
  const html = safeClipboardData(data, "text/html");
  const text = safeClipboardData(data, "text/plain");
  if (!html && !text) {
    return false;
  }
  let toInsert = "";
  if (html) {
    const cleaned = cleanPastedHtmlForRichText(html, doc);
    if (cleaned.trim()) {
      toInsert = cleaned;
    }
  }
  if (!toInsert && text) {
    toInsert = plainTextToPasteHtml(text);
  }
  // The interceptor owns this paste either way: falling through to the
  // browser default would re-insert the raw payload we just cleaned away.
  event.preventDefault();
  if (!toInsert) {
    return true;
  }
  const outcome = insertPasteHtml(target, toInsert, doc);
  if (outcome === "manual") {
    dispatchPasteInput(target, doc);
  }
  return outcome !== null;
}

/**
 * True when a bubbling paste originated in {@code el} itself rather than
 * in a nested field: a nested mounted control (input/select/textarea for
 * link/date/keyword fields), a nested editable region, or any nested
 * {@code data-assembly-field} subtree owns its own paste. Preview nodes
 * live in the iframe realm, so origin detection duck-types
 * {@code closest} instead of {@code instanceof Element} (mirroring the
 * Assembly host's focusin probe). Events with no usable origin (direct
 * handler calls) are treated as owned by {@code el}.
 */
function pasteOriginatedInRegion(event: Event, el: HTMLElement): boolean {
  const raw = event.target as { closest?: unknown; tagName?: string } | null;
  if (raw == null || typeof raw.closest !== "function") {
    return true;
  }
  if (
    raw.tagName === "INPUT" ||
    raw.tagName === "TEXTAREA" ||
    raw.tagName === "SELECT"
  ) {
    return false;
  }
  const closest = raw.closest.bind(raw) as (selector: string) => Element | null;
  const nestedEditable = closest('[contenteditable="true"]');
  if (nestedEditable != null && nestedEditable !== el) {
    return false;
  }
  const nestedField = closest("[data-assembly-field]");
  if (nestedField != null && nestedField !== el) {
    return false;
  }
  return true;
}

/**
 * Bind the paste interceptor to one overlay node. Idempotent: the guard
 * marker stays on the node across repaints (like the single-line guard
 * in {@code overlayFields.ts}), so a later paint never stacks a second
 * listener, and the handler re-checks the node's value kind per paste.
 */
export function bindRichTextPasteGuard(el: HTMLElement): void {
  if (el.getAttribute(ASSEMBLY_PASTE_GUARD_ATTR) === "true") {
    return;
  }
  el.setAttribute(ASSEMBLY_PASTE_GUARD_ATTR, "true");
  el.addEventListener("paste", (event) => {
    if (!pasteOriginatedInRegion(event, el)) {
      return;
    }
    handleRichTextPaste(event as ClipboardEvent, el);
  });
}
