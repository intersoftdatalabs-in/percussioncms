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
 * Inline rich-text commands for the Active Assembly HTML overlay (spec 996,
 * R15 / #8118). The assembled HTML node stays a plain contenteditable; this
 * module applies small deterministic DOM transforms (bold, italic, underline,
 * strikethrough, subscript, superscript, bullet/numbered lists, links,
 * clear formatting, block formats, horizontal rules, plain table
 * insert/row/column editing — #9845 — plus text alignment, block/list
 * indent-outdent, inline code, and code blocks (#9914), span-aware cell
 * merge/split, and captions (#9874)) and
 * sanitizes the resulting markup with the same unsafe-HTML contract as the
 * React Content Editor (script/style removed, inline event handlers removed,
 * {@code javascript:} URLs rejected). Numeric node-type constants are used
 * instead of {@code instanceof} so the helpers work in the preview-iframe
 * realm.
 */

import {
  buildGlobalVariableHtml,
  buildPercInlineLinkHtml,
  PERC_DEFAULT_VARIANT_SLOT,
  PERC_INLINE_TYPE_TEMPLATE,
} from "../editor/tiptap/tiptapPercussion";

export type RichInlineTag =
  | "STRONG"
  | "EM"
  | "U"
  | "S"
  | "SUB"
  | "SUP"
  | "CODE";

/**
 * Text alignments the toolbar offers (#9914, TipTap TextAlign parity). The
 * same four values are the only {@code text-align} values the sanitizer
 * keeps, so an aligned block survives save/reload verbatim.
 */
export type RichTextAlign = "left" | "center" | "right" | "justify";

/** The allow-listed {@code text-align} values (#9914). */
export const RICH_TEXT_ALIGNS: readonly RichTextAlign[] = [
  "left",
  "center",
  "right",
  "justify",
];

export type RichListTag = "UL" | "OL";

/** Block formats offered by the inline toolbar selector (#9665). */
export type RichBlockTag = "P" | "H2" | "H3" | "H4";

export interface RichInlineState {
  bold: boolean;
  italic: boolean;
  underline: boolean;
  /** Selection/region carries strikethrough (#9845). */
  strikethrough: boolean;
  /** Selection/region carries subscript (#9845). */
  subscript: boolean;
  /** Selection/region carries superscript (#9845). */
  superscript: boolean;
  /**
   * Selection/caret sits inside a table; gates the table-edit controls
   * (add/delete row/column, delete table) like Unlink's {@code linked} (#9845).
   */
  inTable: boolean;
  bullet: boolean;
  numbered: boolean;
  /** Current block format at the selection/caret (#9665). */
  blockFormat: RichBlockTag;
  /** Selection/caret sits inside a blockquote (#9665). */
  blockquote: boolean;
  /** Selection/caret is inside (or spans) a link; gates Unlink (#9665). */
  linked: boolean;
  /**
   * Alignment of the caret's block (or the first block without a selection);
   * {@code null} when no allow-listed {@code text-align} is set (#9914).
   */
  align: RichTextAlign | null;
  /** Selection/region carries inline {@code <code>} outside a code block (#9914). */
  inlineCode: boolean;
  /** Selection/region carries a {@code <pre>} code block (#9914). */
  codeBlock: boolean;
}

const UNSAFE_ELEMENTS = new Set([
  "SCRIPT",
  "STYLE",
  "IFRAME",
  "OBJECT",
  "EMBED",
  "LINK",
  "META",
  "FORM",
  "BASE",
  // A nested template's fragment is not traversed by querySelectorAll, so
  // drop the carrier instead of trusting its hidden content.
  "TEMPLATE",
  // SVG SMIL/animation elements can rewrite an attribute after sanitization
  // (e.g. animate attributeName="href" values="javascript:..." on an SVG
  // anchor), so drop the mutators even when the static markup looks safe.
  "ANIMATE",
  "ANIMATECOLOR",
  "ANIMATEMOTION",
  "ANIMATETRANSFORM",
  "SET",
  "DISCARD",
  "MPATH",
  "HANDLER",
]);

/**
 * URL attributes whose value can navigate or load. Mirrors the page-metadata
 * summary sanitizer peer ({@code editorPageMetadata.ts}).
 */
const UNSAFE_URL_ATTRS = new Set([
  "href",
  "src",
  "action",
  "formaction",
  "xlink:href",
]);

const UNSAFE_SCHEMES = ["javascript:", "data:", "vbscript:"];

/**
 * Scheme head with ASCII control characters removed. Browsers ignore embedded
 * tabs and newlines when parsing a URL scheme, so {@code java\tscript:} must
 * test the same as {@code javascript:}.
 */
function schemeHead(value: string): string {
  return value
    .replace(/[\u0000-\u0020]+/g, "")
    .toLowerCase();
}

/**
 * A {@code padding-inline-start}/{@code padding-left} length the indent
 * commands produce or the sanitizer keeps (#9914): a bare {@code 0} or a
 * non-negative length in a fixed unit, so a block can never be pushed
 * off-screen by an unbounded authored value.
 */
const SAFE_PADDING_LENGTH = /^(?:0|\d+(?:\.\d+)?(?:px|em|rem|%))$/i;

/** Declarations that can fetch/execute content historically (IE-era plus
 * {@code url(...)} loads) never survive a style attribute (#9914). */
const UNSAFE_STYLE_DECLARATION =
  /(?:url\s*\(|expression\s*\(|javascript:|vbscript:|behavior\s*:|-moz-binding)/i;

/**
 * Filter one {@code style} attribute value (#9914): {@code text-align} is
 * allow-listed to {@link RICH_TEXT_ALIGNS} (the only alignment form the
 * editor schema persists — the TipTap Word-paste peer reads style the same
 * way), indent padding lengths are bounded to {@link SAFE_PADDING_LENGTH},
 * and executable/fetching declarations drop. Other legacy declarations
 * (color, font, …) are preserved verbatim so a formatting command never
 * silently strips authored presentation it does not own. Returns the kept
 * declarations, or "" when nothing survives.
 */
function sanitizeStyleValue(value: string): string {
  const kept: string[] = [];
  for (const declaration of value.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const prop = declaration.slice(0, colon).trim().toLowerCase();
    const val = declaration.slice(colon + 1).trim();
    if (!prop || !val || UNSAFE_STYLE_DECLARATION.test(`${prop}: ${val}`)) {
      continue;
    }
    if (prop === "text-align") {
      const align = val.toLowerCase().replace(/!important$/, "").trim();
      if ((RICH_TEXT_ALIGNS as readonly string[]).includes(align)) {
        kept.push(`text-align: ${align}`);
      }
      continue;
    }
    if (prop === "padding-inline-start" || prop === "padding-left") {
      // Bound per unit: a percentage is relative to the containing block,
      // so the px cap cannot govern it (480% would hide the block off-edge).
      const cap = /%$/i.test(val) ? 100 : /(?:em|rem)$/i.test(val) ? 30 : 480;
      if (SAFE_PADDING_LENGTH.test(val) && Number.parseFloat(val) <= cap) {
        kept.push(`${prop}: ${val}`);
      }
      continue;
    }
    kept.push(`${prop}: ${val}`);
  }
  return kept.join("; ");
}

/**
 * Strip one element's executable attributes: inline event handlers, embedded
 * frames (`srcdoc`), unsafe URL schemes on link/load attributes, and unsafe
 * {@code style} declarations (#9914).
 */
function stripUnsafeAttributes(el: Element): void {
  for (const attr of [...el.attributes]) {
    const name = attr.name.toLowerCase();
    if (name.startsWith("on") || name === "srcdoc") {
      el.removeAttribute(attr.name);
      continue;
    }
    if (name === "style") {
      const cleaned = sanitizeStyleValue(attr.value);
      if (cleaned) {
        el.setAttribute(attr.name, cleaned);
      } else {
        el.removeAttribute(attr.name);
      }
      continue;
    }
    if (name === "srcset") {
      const unsafe = attr.value
        .split(",")
        .some((candidate) =>
          UNSAFE_SCHEMES.some((scheme) =>
            schemeHead(candidate.trim()).startsWith(scheme),
          ),
        );
      if (unsafe) {
        el.removeAttribute(attr.name);
      }
      continue;
    }
    if (
      UNSAFE_URL_ATTRS.has(name) &&
      UNSAFE_SCHEMES.some((scheme) => schemeHead(attr.value).startsWith(scheme))
    ) {
      el.removeAttribute(attr.name);
    }
  }
}
/**
 * True when the URL may be stored on a rich-text link. Relative links,
 * anchors, {@code http(s)}, {@code mailto}, and {@code tel} pass.
 * {@code javascript:}, {@code data:}, and {@code vbscript:} never pass,
 * including control-character-obfuscated spellings browsers would run.
 */
export function isSafeRichUrl(url: string): boolean {
  const text = (url ?? "").trim();
  if (!text) {
    return false;
  }
  const head = schemeHead(text);
  return !UNSAFE_SCHEMES.some((scheme) => head.startsWith(scheme));
}

/**
 * Strip unsafe markup (scripts, styles, frames, inline event handlers,
 * unsafe URL schemes) while keeping ordinary rich-text tags. The parse runs
 * in the caller's document so iframe-realm nodes stay valid.
 */
export function sanitizeRichHtml(html: string, doc: Document): string {
  const template = doc.createElement("template");
  template.innerHTML = html ?? "";
  stripUnsafeMarkup(template.content);
  return template.innerHTML;
}

/**
 * Walk a subtree in place, removing unsafe elements and stripping unsafe
 * attributes. Shared by {@link sanitizeRichHtml} (detached template) and
 * {@link sanitizeRichDom} (live DOM).
 */
function stripUnsafeMarkup(container: ParentNode): void {
  container.querySelectorAll("*").forEach((el) => {
    // Foreign namespaces (svg/math) report lowercase tag names.
    if (UNSAFE_ELEMENTS.has(el.tagName.toUpperCase())) {
      el.remove();
      return;
    }
    stripUnsafeAttributes(el);
  });
}

/**
 * Sanitize a live DOM subtree in place — same stripping contract as
 * {@link sanitizeRichHtml} but without serializing the subtree to an HTML
 * string and reparsing it. Link application mutates the editor region
 * directly, so its content is never reinterpreted as HTML (alerts
 * #2141–#2144, `js/xss-through-dom`).
 */
export function sanitizeRichDom(root: Element): void {
  stripUnsafeMarkup(root);
}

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
  if (selection == null || selection.rangeCount === 0 || selection.isCollapsed) {
    return null;
  }
  try {
    const range = selection.getRangeAt(0);
    const container = range.commonAncestorContainer;
    const host =
      container.nodeType === 3 ? container.parentElement : (container as Element);
    if (host == null || (host !== target && !target.contains(host))) {
      return null;
    }
    return range;
  } catch {
    return null;
  }
}

function wrapRange(
  range: Range,
  doc: Document,
  tag: string,
  href?: string,
): Element | null {
  const wrapper = doc.createElement(tag);
  if (href != null) {
    wrapper.setAttribute("href", href);
  }
  try {
    range.surroundContents(wrapper);
  } catch {
    // A selection across partial nodes cannot surround; extract and wrap.
    try {
      const extracted = range.extractContents();
      wrapper.appendChild(extracted);
      range.insertNode(wrapper);
    } catch {
      return null;
    }
  }
  if (tag === "A") {
    // A spanned selection can carry anchor fragments inside the new link.
    // Nested anchors are invalid HTML; flatten them into the new address.
    for (const nested of [...wrapper.querySelectorAll("a")]) {
      unwrapElement(nested);
    }
  }
  return wrapper;
}

/**
 * True when {@code candidate} still points at nodes inside {@code target}
 * (either endpoint). Realm-safe: node containment only, no instanceof.
 */
function rangeNodesInside(target: HTMLElement, candidate: Range): boolean {
  const inside = (node: Node | null): boolean =>
    node != null && (node === target || target.contains(node));
  return inside(candidate.startContainer) && inside(candidate.endContainer);
}

/**
 * Snapshot the editor's current selection inside {@code target} (collapsed
 * caret included) as a cloned range, so a modal picker can restore the
 * exact selection after it steals focus. Returns {@code null} when no
 * selection lives inside the region.
 */
export function captureRichSelection(target: HTMLElement): Range | null {
  const doc = target.ownerDocument;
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
    return rangeNodesInside(target, range) ? range.cloneRange() : null;
  } catch {
    return null;
  }
}

/** Collapse the region selection to its very end (fallback caret spot). */
function caretAtRegionEnd(target: HTMLElement): boolean {
  const doc = target.ownerDocument;
  const selection = doc.getSelection();
  if (selection == null) {
    return false;
  }
  try {
    const range = doc.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    selection.removeAllRanges();
    selection.addRange(range);
    return true;
  } catch {
    return false;
  }
}

/**
 * Restore focus and selection to the rich-text region: re-apply the cloned
 * {@code snapshot} when it still points inside the region, otherwise place
 * the caret at the region end. A {@code null} snapshot focuses the region
 * with the caret at its end. Returns whether the snapshot itself was
 * re-applied.
 */
export function restoreRichSelection(
  target: HTMLElement,
  snapshot: Range | null,
): boolean {
  try {
    target.focus();
  } catch {
    // A detached region cannot take focus; selection restore below is moot.
  }
  if (snapshot != null && rangeNodesInside(target, snapshot)) {
    const doc = target.ownerDocument;
    let selection: Selection | null = null;
    try {
      selection = doc.getSelection();
    } catch {
      selection = null;
    }
    if (selection != null) {
      try {
        selection.removeAllRanges();
        selection.addRange(snapshot.cloneRange());
        return true;
      } catch {
        // Fall through to the end caret.
      }
    }
  }
  caretAtRegionEnd(target);
  return false;
}

function wholeContentWrapped(target: HTMLElement, tags: string[]): Element | null {
  const meaningful = [...target.childNodes].filter((node) => {
    if (node.nodeType === 3) {
      return ((node.textContent ?? "").trim().length ?? 0) > 0;
    }
    return node.nodeType === 1;
  });
  if (meaningful.length === 1 && meaningful[0].nodeType === 1) {
    const only = meaningful[0] as Element;
    if (tags.includes(only.tagName)) {
      return only;
    }
  }
  return null;
}

/** Unwrap an element in place, keeping its children where it stood. */
function unwrapElement(el: Element): void {
  const parent = el.parentNode;
  if (parent == null) {
    return;
  }
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  el.remove();
}

/**
 * The nearest ancestor of the selection host, among {@code tags}, that still
 * lives inside the region, if the selection sits in already-formatted text.
 * Legacy aliases ({@code B} for Bold, {@code I} for Italic) unwrap together
 * so toggling never double-wraps existing markup.
 */
function selectedWrapper(
  target: HTMLElement,
  range: Range,
  tags: string[],
): Element | null {
  const container = range.commonAncestorContainer;
  const host =
    container.nodeType === 3 ? container.parentElement : (container as Element);
  if (host == null || (host !== target && !target.contains(host))) {
    return null;
  }
  // Realm-safe: preview nodes fail `instanceof Element` across the iframe.
  const candidate = host as unknown as {
    closest?: (selector: string) => Element | null;
  };
  if (typeof candidate.closest !== "function") {
    return null;
  }
  for (const tag of tags) {
    const wrapper = candidate.closest(tag);
    if (wrapper != null && wrapper !== target && target.contains(wrapper)) {
      return wrapper;
    }
  }
  return null;
}

/**
 * Toggle an inline wrapper on the current selection inside the target, or on
 * the whole region when nothing is selected. A second toggle (selection in
 * formatted text, or the whole region wrapped) unwraps.
 */
export function toggleRichInline(
  target: HTMLElement,
  tag: RichInlineTag,
): void {
  const doc = target.ownerDocument;
  const range = selectionRangeInside(target, doc);
  if (range != null) {
    const wrapped = selectedWrapper(target, range, INLINE_TAG_ALIASES[tag]);
    if (wrapped != null) {
      unwrapElement(wrapped);
      target.innerHTML = sanitizeRichHtml(target.innerHTML, doc);
      return;
    }
    if (wrapRange(range, doc, tag) != null) {
      target.innerHTML = sanitizeRichHtml(target.innerHTML, doc);
      return;
    }
  }
  const existing = wholeContentWrapped(target, INLINE_TAG_ALIASES[tag]);
  if (existing != null) {
    unwrapElement(existing);
  } else if (
    target.querySelector(INLINE_TAG_ALIASES[tag].join(",")) != null
  ) {
    // Stacked or block-wrapped formatting (Bold then Italic, or a selection
    // toggle that collapsed the selection): the pressed state is on but no
    // single wrapper covers the region. Unwrap every matching tag instead
    // of double-wrapping the whole region.
    for (const nested of [
      ...target.querySelectorAll(INLINE_TAG_ALIASES[tag].join(",")),
    ]) {
      if (nested !== target && target.contains(nested)) {
        unwrapElement(nested);
      }
    }
  } else {
    const previous = target.innerHTML;
    target.innerHTML = "";
    const wrapper = doc.createElement(tag);
    setInnerHtml(wrapper, previous, doc);
    target.appendChild(wrapper);
  }
  target.innerHTML = sanitizeRichHtml(target.innerHTML, doc);
}

/** Legacy aliases toggled together: {@code <b>} unwraps with Bold. */
const INLINE_TAG_ALIASES: Record<RichInlineTag, string[]> = {
  STRONG: ["STRONG", "B"],
  EM: ["EM", "I"],
  U: ["U"],
  S: ["S", "STRIKE"],
  SUB: ["SUB"],
  SUP: ["SUP"],
  CODE: ["CODE"],
};

/** Assign markup to a live element only after an inert-template sanitize
 * pass. Re-parsing unsanitized HTML in the live document would execute
 * resource-error handlers (for example {@code <img onerror>}) before the
 * trailing sanitize pass could strip them. */
function setInnerHtml(el: Element, html: string, doc: Document): void {
  el.innerHTML = sanitizeRichHtml(html, doc);
}

/** Escape literal text so `innerHTML` assignment cannot parse it as markup. */
function escapeHtmlText(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}
/** Block containers whose inner markup becomes one list item. Tables keep
 * their wrapper (bare table-section tags would not survive a list item). */
const LIST_BLOCK_TAGS = new Set([
  "P",
  "DIV",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "LI",
  "BLOCKQUOTE",
  "PRE",
  "SECTION",
  "ARTICLE",
  "HEADER",
  "FOOTER",
]);

/** Phrasing wrappers whose formatting survives a nested-list flatten. */
const INLINE_WRAPPER_TAGS = new Set([
  "A",
  "B",
  "EM",
  "FONT",
  "I",
  "MARK",
  "S",
  "SMALL",
  "SPAN",
  "STRONG",
  "SUB",
  "SUP",
  "U",
]);

/** Open/close markup for a phrasing wrapper, keeping its attributes. */
function openTag(el: Element): string {
  const name = el.tagName.toLowerCase();
  const attrs = [...el.attributes]
    .map((attr) => ` ${attr.name}="${escapeHtmlText(attr.value)}"`)
    .join("");
  return `<${name}${attrs}>`;
}

function closeTag(el: Element): string {
  return `</${el.tagName.toLowerCase()}>`;
}

/** Re-apply the still-open phrasing wrappers around emitted markup. */
function wrapMarkup(markup: string, wrappers: Element[]): string {
  const open = wrappers.map(openTag).join("");
  const close = [...wrappers].reverse().map(closeTag).join("");
  return `${open}${markup}${close}`;
}

/** Close the pending inline run as one item (if it carries anything). */
function flushInline(
  blocks: string[],
  inline: string[],
  wrappers: Element[],
): void {
  const markup = inline.join("").trim();
  if (markup) {
    blocks.push(wrapMarkup(markup, wrappers));
  }
}

/** Flatten one list into items, re-applying the phrasing wrappers around it. */
function pushListBlocks(
  blocks: string[],
  list: Element,
  wrappers: Element[],
): void {
  for (const item of [...list.children]) {
    if (item.tagName !== "LI") {
      continue;
    }
    const inner = item.innerHTML.trim();
    if (inner) {
      blocks.push(wrapMarkup(inner, wrappers));
    }
  }
}

/** Handle one element child of a list-conversion walk. */
function walkListElement(
  blocks: string[],
  inline: string[],
  el: Element,
  wrappers: Element[],
): void {
  if (el.tagName === "UL" || el.tagName === "OL") {
    flushInline(blocks, inline, wrappers);
    inline.length = 0;
    pushListBlocks(blocks, el, wrappers);
    return;
  }
  if (el.tagName === "BR") {
    // A line break separates items; never glue its neighbours together.
    flushInline(blocks, inline, wrappers);
    inline.length = 0;
    return;
  }
  if (LIST_BLOCK_TAGS.has(el.tagName)) {
    flushInline(blocks, inline, wrappers);
    inline.length = 0;
    const markup = el.innerHTML.trim();
    if (markup) {
      blocks.push(wrapMarkup(markup, wrappers));
    }
    return;
  }
  if (INLINE_WRAPPER_TAGS.has(el.tagName) && el.querySelector("ul, ol") != null) {
    flushInline(blocks, inline, wrappers);
    inline.length = 0;
    walkListBlocks(blocks, el, [...wrappers, el]);
    return;
  }
  inline.push(el.outerHTML);
}

/**
 * Walk one nesting level. The inline buffer is local, so content before and
 * after a nested wrapper keeps that level's formatting instead of leaking
 * into the wrapper's run.
 */
function walkListBlocks(
  blocks: string[],
  parent: Node,
  wrappers: Element[],
): void {
  const inline: string[] = [];
  for (const node of [...parent.childNodes]) {
    if (node.nodeType === 3) {
      // Literal text (including angle brackets) must not parse as markup
      // when the item is assigned through innerHTML.
      inline.push(escapeHtmlText(node.textContent ?? ""));
      continue;
    }
    if (node.nodeType !== 1) {
      continue;
    }
    walkListElement(blocks, inline, node as Element, wrappers);
  }
  flushInline(blocks, inline, wrappers);
}

function listBlocks(target: HTMLElement): string[] {
  const blocks: string[] = [];
  walkListBlocks(blocks, target, []);
  return blocks;
}

/**
 * Outermost lists of one kind inside the region (not nested in the same
 * kind). Unwrapping only these keeps nested sublists intact.
 */
function outermostLists(target: HTMLElement, list: RichListTag): Element[] {
  return [...target.querySelectorAll(list)].filter((el) => {
    let ancestor = el.parentElement;
    while (ancestor != null && ancestor !== target) {
      if (ancestor.tagName === list) {
        return false;
      }
      ancestor = ancestor.parentElement;
    }
    return true;
  });
}

/** Replace one list with its items as paragraphs, keeping siblings. */
function unwrapList(doc: Document, container: Element): void {
  const items = [...container.children]
    .filter((child) => child.tagName === "LI")
    .map((item) => item.innerHTML);
  if (items.length === 0) {
    container.remove();
    return;
  }
  const fragment = doc.createDocumentFragment();
  for (const item of items) {
    const paragraph = doc.createElement("p");
    setInnerHtml(paragraph, item, doc);
    fragment.appendChild(paragraph);
  }
  container.replaceWith(fragment);
}
/**
 * Toggle a bullet or numbered list on the region. Converting keeps each block
 * as one item. Each outermost list of the same kind — including one wrapped
 * in an inline tag by an earlier Bold — is replaced in place by its items as
 * paragraphs, so siblings around the list are preserved. Nested sublists of
 * the same kind stay nested.
 */
export function toggleRichList(target: HTMLElement, list: RichListTag): void {
  const doc = target.ownerDocument;
  const owned = outermostLists(target, list);
  if (owned.length > 0) {
    for (const container of owned) {
      unwrapList(doc, container);
    }
  } else {
    const blocks = listBlocks(target);
    if (blocks.length === 0) {
      return;
    }
    target.innerHTML = "";
    const container = doc.createElement(list);
    for (const block of blocks) {
      const item = doc.createElement("li");
      setInnerHtml(item, block, doc);
      container.appendChild(item);
    }
    target.appendChild(container);
  }
  target.innerHTML = sanitizeRichHtml(target.innerHTML, doc);
}

/** Managed-link reference resolved from a picked CMS item (#9571). */
export interface RichManagedLinkRef {
  href: string;
  title?: string;
  dependentId?: string;
  dependentVariantId?: string;
  jcrPath?: string;
}

/** Managed-image reference resolved from a picked CMS item (#9571). */
export interface RichManagedImageRef {
  src: string;
  alt?: string;
  title?: string;
  dependentId?: string;
  dependentVariantId?: string;
  jcrPath?: string;
}

/**
 * Inline slot/type markers (#9571, Codex P1): the server
 * ({@code PSInlineLinkField.processField}) only creates inline
 * relationships when BOTH {@code rxinlineslot} and {@code inlinetype} are
 * present, and {@code PSSingleValueBuilder} keys published-URL resolution
 * on them. Values mirror the TipTap builders' defaults
 * ({@code PERC_DEFAULT_LINK_SLOT} / {@code PERC_DEFAULT_IMAGE_SLOT}).
 */
const MANAGED_LINK_SLOT = "103";
const MANAGED_IMAGE_SLOT = "104";
const MANAGED_LINK_TYPE = "rxhyperlink";
const MANAGED_IMAGE_TYPE = "rximage";

/** Attributes a managed pick persists beside href/src (classic adv shape). */
const MANAGED_ATTRS = [
  "sys_dependentid",
  "sys_dependentvariantid",
  "data-jcrpath",
  "rxinlineslot",
  "inlinetype",
  "sys_relationshipid",
  "rxselectedtext",
  // Publishing context of a previous target: PSSingleValueBuilder renders
  // these into markup and processInlineLink copies them into the new
  // relationship, so a cross-site/folder re-link must drop the stale
  // values and let the server re-derive them (Codex round-3 P2, #9571).
  "sys_siteid",
  "sys_folderid",
] as const;

/**
 * Stamp the managed-link attributes on an anchor built from DOM APIs (so
 * values are escaped by construction). Stale managed attributes from a
 * previous pick are cleared first; {@code title} is set only when the new
 * pick carries one.
 */
function stampManagedLinkAttrs(anchor: Element, ref: RichManagedLinkRef): void {
  for (const name of MANAGED_ATTRS) {
    anchor.removeAttribute(name);
  }
  const title = (ref.title ?? "").trim();
  if (title) {
    anchor.setAttribute("title", title);
  } else {
    anchor.removeAttribute("title");
  }
  const dependentId = (ref.dependentId ?? "").trim();
  if (dependentId) {
    anchor.setAttribute("sys_dependentid", dependentId);
  }
  const dependentVariantId = (ref.dependentVariantId ?? "").trim();
  if (dependentVariantId) {
    anchor.setAttribute("sys_dependentvariantid", dependentVariantId);
  }
  const jcrPath = (ref.jcrPath ?? "").trim();
  if (jcrPath) {
    anchor.setAttribute("data-jcrpath", jcrPath);
  }
  // Inline-relationship markers the server keys on (see slot constants).
  anchor.setAttribute("rxinlineslot", MANAGED_LINK_SLOT);
  anchor.setAttribute("inlinetype", MANAGED_LINK_TYPE);
  anchor.setAttribute("sys_relationshipid", "");
  anchor.setAttribute(
    "rxselectedtext",
    anchor.textContent?.trim() ? anchor.textContent : ref.href,
  );
}

/**
 * Stock image-kind type tokens (mirror of the image entries in
 * {@code contentBrowser/passesFilters.ts} ASSET_KIND_ALIASES). The server
 * assigns the {@code ASSET} category to every non-page type (files,
 * FastForward pages, customer types), so category alone never proves an
 * image (#9571, Codex round-2 P2).
 */
const RICH_IMAGE_KIND_TOKENS = new Set([
  "image",
  "percimage",
  "rffimage",
  "rffnavimage",
]);

/**
 * Whether a picker row denotes an image (#9571): its type token must be a
 * known image kind, or a customer type whose name contains "image".
 * Fails closed otherwise (pages, files, token-less rows) so a non-image
 * pick can never silently become a broken {@code <img>}.
 */
export function isRichImagePick(item: {
  type?: string | null;
  category?: string | null;
}): boolean {
  const type = (item.type ?? "").trim().toLowerCase();
  if (!type) {
    return false;
  }
  return RICH_IMAGE_KIND_TOKENS.has(type) || type.includes("image");
}

/** File extensions that denote raster/vector image resources. */
const RICH_IMAGE_EXTENSIONS = [
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".bmp",
  ".ico",
  ".avif",
] as const;

/** True when the resolved {@code src} path ends in an image extension. */
export function hasRichImageExtension(src: string): boolean {
  const path = (src ?? "").trim().toLowerCase().split(/[?#]/)[0];
  return RICH_IMAGE_EXTENSIONS.some((ext) => path.endsWith(ext));
}

/**
 * Full image-insert eligibility (#9571): an image-kind picker row, or any
 * row whose resolved resource URL itself ends in an image extension. The
 * extension arm covers asset rows whose type token does not name an
 * image kind; pages and non-image files still fail closed on both arms.
 */
export function isRichImageInsertable(
  item: { type?: string | null; category?: string | null },
  src: string,
): boolean {
  return isRichImagePick(item) || hasRichImageExtension(src);
}

/**
 * Shared link application for typed and managed links. {@code ref} is null
 * for the typed-address path (legacy behavior touches href only); a managed
 * ref additionally stamps the dependent-id attributes. {@code savedRange}
 * is a picker snapshot to prefer over the live (post-modal) selection.
 */
function applyLinkInternal(
  target: HTMLElement,
  href: string,
  ref: RichManagedLinkRef | null,
  savedRange: Range | null,
): boolean {
  if (!isSafeRichUrl(href)) {
    return false;
  }
  const doc = target.ownerDocument;
  const saved =
    savedRange != null && rangeNodesInside(target, savedRange)
      ? savedRange.cloneRange()
      : null;
  const range = saved ?? selectionRangeInside(target, doc);
  const stamp = (anchor: Element): void => {
    if (ref != null) {
      stampManagedLinkAttrs(anchor, ref);
    }
  };
  if (range != null && !range.collapsed) {
    // Re-linking a selection that is already linked updates the address
    // instead of nesting anchors.
    const anchored = selectedWrapper(target, range, ["A"]);
    if (anchored != null) {
      anchored.setAttribute("href", href);
      stamp(anchored);
      sanitizeRichDom(target);
      return true;
    }
    const wrapper = wrapRange(range, doc, "A", href);
    if (wrapper != null) {
      stamp(wrapper);
      sanitizeRichDom(target);
      return true;
    }
  }
  // Re-linking a wholly linked region updates the address. Wrapping blindly
  // would nest anchors, which the HTML parser splits into an orphan anchor
  // plus the unchanged original.
  const linked = wholeContentWrapped(target, ["A"]);
  if (linked != null) {
    linked.setAttribute("href", href);
    stamp(linked);
    sanitizeRichDom(target);
    return true;
  }
  // A region that already carries links repoints them instead of nesting a
  // new anchor around them.
  const anchors = [...target.querySelectorAll("a")];
  if (anchors.length > 0) {
    for (const anchor of anchors) {
      anchor.setAttribute("href", href);
      stamp(anchor);
    }
    sanitizeRichDom(target);
    return true;
  }
  const anchor = doc.createElement("a");
  anchor.setAttribute("href", href);
  // Move the existing nodes into the anchor instead of serializing them
  // to an HTML string and reparsing (js/xss-through-dom, #2141-#2144).
  while (target.firstChild != null) {
    anchor.appendChild(target.firstChild);
  }
  // Stamp after the content lands so rxselectedtext sees the link text.
  stamp(anchor);
  target.appendChild(anchor);
  sanitizeRichDom(target);
  return true;
}

/**
 * Apply a link to the current selection, or to the whole region when nothing
 * is selected. Unsafe URLs are refused and leave the markup unchanged.
 * Re-linking never nests anchors: a selection inside a link updates it, a
 * selection spanning links unwraps the spanned ones first, and a region that
 * already contains links repoints them instead of wrapping the region.
 */
export function applyRichLink(target: HTMLElement, url: string): boolean {
  return applyLinkInternal(target, (url ?? "").trim(), null, null);
}

/**
 * Apply a managed link resolved from a picked page/asset (#9571). Same
 * selection semantics as {@link applyRichLink}, preferring the picker
 * {@code savedRange} snapshot, and stamps the managed dependent-id
 * attributes. Unsafe hrefs are refused with the markup unchanged.
 */
export function applyRichManagedLink(
  target: HTMLElement,
  ref: RichManagedLinkRef,
  savedRange?: Range | null,
): boolean {
  return applyLinkInternal(
    target,
    (ref.href ?? "").trim(),
    ref,
    savedRange ?? null,
  );
}

/**
 * Insert a managed image at the saved picker selection (replacing it), at
 * the live caret, or at the region end when neither exists (#9571). The
 * {@code <img>} is built with DOM APIs so attribute values are escaped by
 * construction; unsafe {@code src} values are refused with the markup
 * unchanged. The region is sanitized afterwards like every other command.
 */
export function insertRichImage(
  target: HTMLElement,
  ref: RichManagedImageRef,
  savedRange?: Range | null,
): boolean {
  const src = (ref.src ?? "").trim();
  if (!isSafeRichUrl(src)) {
    return false;
  }
  const doc = target.ownerDocument;
  const img = doc.createElement("img");
  img.setAttribute("src", src);
  img.setAttribute("alt", ref.alt ?? ref.title ?? "");
  const title = (ref.title ?? "").trim();
  if (title) {
    img.setAttribute("title", title);
  }
  const dependentId = (ref.dependentId ?? "").trim();
  if (dependentId) {
    img.setAttribute("sys_dependentid", dependentId);
  }
  const dependentVariantId = (ref.dependentVariantId ?? "").trim();
  if (dependentVariantId) {
    img.setAttribute("sys_dependentvariantid", dependentVariantId);
  }
  const jcrPath = (ref.jcrPath ?? "").trim();
  if (jcrPath) {
    img.setAttribute("data-jcrpath", jcrPath);
  }
  // Inline-relationship markers the server keys on (see slot constants).
  img.setAttribute("rxinlineslot", MANAGED_IMAGE_SLOT);
  img.setAttribute("inlinetype", MANAGED_IMAGE_TYPE);
  img.setAttribute("sys_relationshipid", "");
  const saved =
    savedRange != null && rangeNodesInside(target, savedRange)
      ? savedRange.cloneRange()
      : null;
  const range = saved ?? captureRichSelection(target);
  let inserted = false;
  if (range != null) {
    try {
      range.deleteContents();
      range.insertNode(img);
      inserted = true;
    } catch {
      inserted = false;
    }
  }
  if (!inserted) {
    target.appendChild(img);
  }
  target.innerHTML = sanitizeRichHtml(target.innerHTML, doc);
  return true;
}

/** Closing punctuation that clings to the preceding word. */
const CLING_BEFORE = /^[.,;:!?%…)\]}»”’]/;

/** Opening punctuation that must not be followed by a space. */
const CLING_AFTER = /[([{«“‘]$/;

/**
 * Join text runs with a space only where two words would otherwise glue.
 * Runs come from separate nodes (`Hello <strong>world</strong>!`), so a
 * blind join would insert a space before punctuation.
 */
function joinTextRuns(parts: string[]): string {
  let out = "";
  for (const part of parts) {
    if (!out) {
      out = part;
      continue;
    }
    const space = !CLING_AFTER.test(out) && !CLING_BEFORE.test(part);
    out += `${space ? " " : ""}${part}`;
  }
  return out;
}

/** Remove inline wrappers and lists, keeping the readable text with word
 * separation across blocks (including lists and inline-wrapped paragraphs).
 * Every text run becomes one part so nested blocks never glue words. */
export function clearRichFormatting(target: HTMLElement): void {
  // Realm-safe numeric constant for NodeFilter.SHOW_TEXT.
  const walker = target.ownerDocument.createTreeWalker(target, 4);
  const parts: string[] = [];
  let node = walker.nextNode();
  while (node != null) {
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    if (text) {
      parts.push(text);
    }
    node = walker.nextNode();
  }
  target.textContent = joinTextRuns(parts);
}

/**
 * Block containers whose inline run can be retagged as a paragraph/heading
 * or wrapped in a blockquote (#9665). Wrappers (DIV/SECTION/BLOCKQUOTE with
 * block children, LI, table parts) are never retagged themselves — their
 * inner format blocks are the candidates instead.
 */
const BLOCK_TAGS = new Set<string>([
  ...LIST_BLOCK_TAGS,
  "UL",
  "OL",
  "TABLE",
  "TR",
  "TD",
  "TH",
]);

/** Tags {@link setRichBlockFormat} may retag (never LI/table parts). */
const FORMAT_BLOCK_TAGS = new Set([
  "P",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "DIV",
  "BLOCKQUOTE",
  "SECTION",
  "ARTICLE",
  "HEADER",
  "FOOTER",
]);

const ALLOWED_BLOCK_FORMATS = new Set<string>(["P", "H2", "H3", "H4"]);

/** Host element for a selection endpoint (text node → its parent element). */
function hostElementOf(node: Node | null): Element | null {
  if (node == null) {
    return null;
  }
  return node.nodeType === 3 ? node.parentElement : (node as Element);
}

/** Nearest block-level ancestor of an endpoint, inside the region. */
function nearestBlockAncestor(
  target: HTMLElement,
  node: Node | null,
): Element | null {
  let el = hostElementOf(node);
  while (el != null && el !== target) {
    if (BLOCK_TAGS.has(el.tagName)) {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

/** True when the range meets the node; endpoint fallback where unsupported. */
function rangeIntersectsNode(range: Range, node: Node): boolean {
  const candidate = range as unknown as {
    intersectsNode?: (next: Node) => boolean;
  };
  if (typeof candidate.intersectsNode === "function") {
    try {
      return candidate.intersectsNode(node);
    } catch {
      // Fall through to the endpoint check below.
    }
  }
  const inside = (endpoint: Node | null): boolean =>
    endpoint != null && (endpoint === node || node.contains(endpoint));
  return inside(range.startContainer) || inside(range.endContainer);
}

/** True when the element carries block-level children (a wrapper). Tables
 * count: a DIV holding a table must never retag around it (#9665 review). */
function hasBlockChild(el: Element): boolean {
  return [...el.children].some((child) => BLOCK_TAGS.has(child.tagName));
}

/**
 * Format blocks a block-format/blockquote command may act on: every
 * retaggable candidate the range intersects. Wrapper candidates carrying
 * block children drop out, so a DIV/BLOCKQUOTE wrapper yields its inner
 * paragraphs. With no selection the region follows the whole-region
 * fallback of the inline commands: every retaggable block.
 */
function affectedFormatBlocks(
  target: HTMLElement,
  range: Range | null,
): Element[] {
  const candidates = [...target.querySelectorAll("*")].filter((el) =>
    FORMAT_BLOCK_TAGS.has(el.tagName),
  );
  const picked = candidates.filter((el) => {
    if (range != null && !rangeIntersectsNode(range, el)) {
      return false;
    }
    if (el.tagName === "LI") {
      return false;
    }
    if (hasBlockChild(el)) {
      return false;
    }
    return true;
  });
  if (
    range != null &&
    picked.length === 0 &&
    (range.startContainer === target || range.endContainer === target)
  ) {
    // The selection anchors at the region element itself (browsers collapse
    // it there when a retag replaces the block that held the caret). No
    // block owns the range, so follow the whole-region fallback. A caret in
    // bare top-level text anchors at the TEXT node (its parent is the
    // region) and must not take this path — it wraps its own phrasing run
    // instead (#9665 review).
    return affectedFormatBlocks(target, null);
  }
  return picked;
}

/** True for nodes that may sit inside a paragraph/heading/blockquote run. */
function isPhrasingNode(node: Node): boolean {
  if (node.nodeType === 3) {
    return true;
  }
  if (node.nodeType !== 1) {
    return false;
  }
  return !BLOCK_TAGS.has((node as Element).tagName);
}

/**
 * Contiguous phrasing runs, in document order, at every mixed-content
 * level: the region itself and any wrapper block (DIV/SECTION/BLOCKQUOTE/
 * …) carrying block children. A caret in bare text inside
 * {@code <div>before<p>middle</p>after</div>} therefore still finds its
 * run instead of no-opping against the wrapper (Erlang round-3 BLOCK).
 * Leaf format blocks are not descended into (they are retagged/quoted as
 * blocks themselves) and list/table parts never yield runs.
 */
function collectPhrasingRuns(target: HTMLElement): Node[][] {
  const runs: Node[][] = [];
  const walk = (container: Node): void => {
    let currentRun: Node[] = [];
    const flush = (): void => {
      if (currentRun.length > 0) {
        runs.push(currentRun);
        currentRun = [];
      }
    };
    for (const child of [...container.childNodes]) {
      if (isPhrasingNode(child)) {
        currentRun.push(child);
      } else {
        flush();
        if (
          child.nodeType === 1 &&
          FORMAT_BLOCK_TAGS.has((child as Element).tagName) &&
          hasBlockChild(child as Element)
        ) {
          walk(child);
        }
      }
    }
    flush();
  };
  walk(target);
  return runs;
}

/**
 * Wrap each recorded run in a fresh {@code tag} element in the run's own
 * parent (DOM moves only) — a wrapper-interior run wraps inside its DIV/
 * BLOCKQUOTE wrapper, not at the region root.
 */
function wrapPhrasingRuns(
  target: HTMLElement,
  doc: Document,
  tag: string,
  runs: Node[][],
  setup?: (wrapper: Element) => void,
): boolean {
  if (runs.length === 0) {
    return false;
  }
  for (const run of runs) {
    const wrapper = doc.createElement(tag);
    setup?.(wrapper);
    // Insert before moving the run: appendChild detaches each node from its
    // parent, so the first-run anchor must be consumed while it still sits
    // there.
    const parent = run[0].parentNode ?? target;
    parent.insertBefore(wrapper, run[0]);
    for (const node of run) {
      wrapper.appendChild(node);
    }
  }
  return true;
}

/** Runs a selection touches; a null range means the whole region. */
function intersectingPhrasingRuns(
  range: Range | null,
  runs: Node[][],
): Node[][] {
  return range == null
    ? runs
    : runs.filter((run) =>
        run.some((node) => rangeIntersectsNode(range, node)),
      );
}

/**
 * Wrap the phrasing runs a block command also owes formatting (#9665 review
 * round 2): with a range, every run the range intersects (a select-all over
 * {@code before<p>middle</p>after} formats the bare runs as well as the
 * block); without one, all runs — each wrapped in place, never merged
 * across intervening blocks (which would reorder content).
 */
function wrapIntersectingPhrasingRuns(
  target: HTMLElement,
  doc: Document,
  tag: string,
  range: Range | null,
  runs: Node[][],
): boolean {
  return wrapPhrasingRuns(target, doc, tag, intersectingPhrasingRuns(range, runs));
}

/**
 * Retag one format block in place by moving its children into a fresh
 * element (attributes copied through {@code setAttribute}, so values are
 * escaped by construction). A blockquote holding only phrasing content
 * keeps its quote wrapper and gains the format block inside it. Returns
 * whether the markup changed; the caller sanitizes the region afterwards.
 */
function retagBlock(doc: Document, el: Element, tag: RichBlockTag): Element | null {
  const wanted = tag;
  if (el.tagName === wanted) {
    return null;
  }
  if (el.tagName === "BLOCKQUOTE") {
    const inner = doc.createElement(wanted.toLowerCase());
    while (el.firstChild != null) {
      inner.appendChild(el.firstChild);
    }
    el.appendChild(inner);
    return inner;
  }
  const replacement = doc.createElement(wanted.toLowerCase());
  for (const attr of [...el.attributes]) {
    replacement.setAttribute(attr.name, attr.value);
  }
  while (el.firstChild != null) {
    replacement.appendChild(el.firstChild);
  }
  el.replaceWith(replacement);
  return replacement;
}

/**
 * Switch the block(s) touched by the selection/caret to {@code tag}
 * (Paragraph/H2/H3/H4, #9665). A caret in bare top-level inline content
 * wraps that inline run; with no selection every outermost format block in
 * the region switches (mirroring the whole-region fallback of the inline
 * commands). Blocks inside a blockquote keep the quote and reformat the
 * inner block. List/table blocks are never retagged. Content moves through
 * DOM APIs only and the region is sanitized in place (#9619). Returns
 * whether anything changed.
 */
/** Selection endpoints recorded by node reference (Ranges mutate live). */
interface SelectionPoints {
  startNode: Node;
  startOffset: number;
  endNode: Node;
  endOffset: number;
}

function recordSelectionPoints(range: Range | null): SelectionPoints | null {
  if (range == null) {
    return null;
  }
  return {
    startNode: range.startContainer,
    startOffset: range.startOffset,
    endNode: range.endContainer,
    endOffset: range.endOffset,
  };
}

/**
 * Re-apply recorded selection endpoints after a DOM move replaced the block
 * that held them. Browsers collapse the live selection to the region
 * element when {@code replaceWith} removes the caret's block, which would
 * retarget the next command at the whole region; a cloned Range collapses
 * with it (Ranges track DOM mutations), so raw node+offset pairs — the text
 * nodes themselves are moved, not recreated — are replayed into a fresh
 * Range instead (#9665 review).
 */
function restoreSnapshotSelection(
  target: HTMLElement,
  points: SelectionPoints | null,
): void {
  if (points == null) {
    return;
  }
  const inside = (node: Node): boolean => node === target || target.contains(node);
  if (!inside(points.startNode) || !inside(points.endNode)) {
    return;
  }
  const doc = target.ownerDocument;
  let selection: Selection | null = null;
  try {
    selection = doc.getSelection();
  } catch {
    return;
  }
  if (selection == null) {
    return;
  }
  try {
    const range = doc.createRange();
    range.setStart(points.startNode, points.startOffset);
    range.setEnd(points.endNode, points.endOffset);
    selection.removeAllRanges();
    selection.addRange(range);
  } catch {
    // The live selection stays wherever the browser left it.
  }
}

export function setRichBlockFormat(
  target: HTMLElement,
  tag: RichBlockTag,
): boolean {
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  const blocks = affectedFormatBlocks(target, range);
  const phrasingRuns = collectPhrasingRuns(target);
  let changed = false;
  for (const block of blocks) {
    const held = retagBlock(doc, block, tag);
    if (held != null) {
      changed = true;
      // Element-anchored endpoints (selectNodeContents) pointed at the
      // replaced block itself: remap them onto its replacement, whose
      // child list mirrors the original (#9665 review round 2).
      if (points != null) {
        if (points.startNode === block) {
          points.startNode = held;
        }
        if (points.endNode === block) {
          points.endNode = held;
        }
      }
    }
  }
  // Bare phrasing runs the selection touches format alongside the blocks
  // (select-all over mixed content, or a caret in bare top-level text). A
  // list/table-only region has no runs and stays untouched.
  changed =
    wrapIntersectingPhrasingRuns(target, doc, tag.toLowerCase(), range, phrasingRuns) ||
    changed;
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/** Nearest blockquote wrapping (or being) a node, inside the region. */
function quoteAncestorOf(target: HTMLElement, node: Node): Element | null {
  let el: Element | null = hostElementOf(node);
  while (el != null && el !== target) {
    if (el.tagName === "BLOCKQUOTE") {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

/**
 * Toggle a blockquote around the block(s) touched by the selection/caret
 * (#9665). When every affected block — and every bare phrasing run the
 * selection touches — already sits in a blockquote, that quote unwraps
 * (its blocks take its place); otherwise each unquoted block/run gains a
 * blockquote wrapper, so a heading inside the quote keeps its format and
 * a select-all over mixed quoted+bare content quotes the bare remainder
 * instead of unquoting the quoted part (Erlang round-3 BLOCK). With no
 * selection the outermost format blocks form the set, and bare inline
 * content wraps as one quoted run. DOM moves only, sanitized in place
 * (#9619). Returns whether anything changed.
 */
export function toggleRichBlockquote(target: HTMLElement): boolean {
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  const blocks = affectedFormatBlocks(target, range);
  const touchedRuns = intersectingPhrasingRuns(range, collectPhrasingRuns(target));
  const blockQuotes = blocks.map((block) => quoteAncestorOf(target, block));
  const runQuotes = touchedRuns.map((run) => quoteAncestorOf(target, run[0]));
  let changed = false;
  const everyTouchedQuoted =
    (blocks.length > 0 || touchedRuns.length > 0) &&
    blockQuotes.every((quote) => quote != null) &&
    runQuotes.every((quote) => quote != null);
  if (everyTouchedQuoted) {
    const quotes = new Set<Element>();
    for (const quote of [...blockQuotes, ...runQuotes]) {
      if (quote != null) {
        quotes.add(quote);
      }
    }
    for (const quote of quotes) {
      unwrapElement(quote);
      changed = true;
    }
  } else {
    for (const [index, block] of blocks.entries()) {
      if (blockQuotes[index] != null) {
        continue;
      }
      const quote = doc.createElement("blockquote");
      block.replaceWith(quote);
      quote.appendChild(block);
      changed = true;
    }
    // Unquoted bare runs the selection touches quote alongside the blocks
    // (already-quoted runs stay put — never nested quotes).
    const unquotedRuns = touchedRuns.filter(
      (_, index) => runQuotes[index] == null,
    );
    changed = wrapPhrasingRuns(target, doc, "blockquote", unquotedRuns) || changed;
  }
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Remove link(s) at the selection/caret (#9665): anchors the range
 * intersects (a collapsed caret inside a link counts) unwrap in place,
 * keeping their children and any inline formatting on the text. With no
 * selection every anchor in the region unwraps, mirroring the whole-region
 * fallback of {@link applyRichLink}. The selection is recorded and restored
 * around the unwrap like the sibling block commands, so the caret stays
 * with its text instead of collapsing to the region (Erlang round-3 BLOCK).
 * Returns false when there is no anchor to remove, leaving the markup
 * untouched.
 */
export function removeRichLink(target: HTMLElement): boolean {
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  const anchors = [...target.querySelectorAll("a")].filter(
    (anchor) => range == null || rangeIntersectsNode(range, anchor),
  );
  if (anchors.length === 0) {
    return false;
  }
  for (const anchor of anchors) {
    if (anchor.parentNode != null) {
      unwrapElement(anchor);
    }
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Text alignment, indent/outdent, and code formatting (#9914, parent #8960):
 * TipTap parity for the plain contenteditable overlay ({@code TextAlign},
 * list-item sink/lift, {@code code} mark, and code block). Alignment is an
 * allow-listed inline {@code text-align} on the affected blocks; indent
 * nests list items (falling back to a bounded {@code padding-inline-start}
 * step when an item cannot nest) or pads plain blocks by the same step, and
 * outdent lifts an item back out or removes one padding step. Inline code
 * reuses the inline-toggle machinery, and a code block converts the touched
 * blocks into {@code <pre><code>} (toggling again unwraps it). Every
 * command moves DOM nodes only (attributes via {@code setAttribute}) and
 * finishes with {@link sanitizeRichDom}, whose style filter keeps exactly
 * these declarations, so the markup survives save/reload.
 */

/**
 * Region hosts that ARE the block (#9914): an assembled field mapping onto
 * a paragraph/heading element itself. Wrapper hosts (DIV/SECTION/…) are
 * not blocks — their inner format blocks and phrasing runs are the targets,
 * exactly like the sibling block commands.
 */
const LEAF_HOST_BLOCK_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6"]);

/**
 * True when a fresh {@code <p>} wrapper may be inserted directly inside
 * {@code parent} (#9914 review): phrasing-only hosts (the guard table/rule
 * inserts already use) and list/table structure elements cannot contain a
 * paragraph, so wrapping a run there would nest invalid markup that a
 * reparse splits apart (e.g. a field mapped onto a span inside a
 * paragraph).
 */
function parentCanHostBlockWrapper(parent: Node | null): boolean {
  if (parent == null || parent.nodeType !== 1) {
    return false;
  }
  const el = parent as Element;
  if (targetCannotHostBlockInsert(el as HTMLElement)) {
    return false;
  }
  return ![
    "UL",
    "OL",
    "TABLE",
    "THEAD",
    "TBODY",
    "TFOOT",
    "TR",
    "COLGROUP",
    "DL",
    "SELECT",
  ].includes(el.tagName);
}

/**
 * Nearest in-region block carrying a run's formatting when the run's own
 * parent cannot take a block wrapper: the run's parent block itself, or
 * the enclosing format block/list item. Null when only the region host
 * (whose own style never persists) or no block encloses the run.
 */
function hostBlockForRun(target: HTMLElement, run: Node[]): Element | null {
  let el = run[0].parentElement;
  while (el != null && el !== target) {
    if (FORMAT_BLOCK_TAGS.has(el.tagName) || el.tagName === "LI") {
      return el;
    }
    el = el.parentElement;
  }
  return null;
}

/**
 * Split phrasing runs into wrapper-permitted runs and the deduped host
 * blocks of the rest, so align/indent can format the host block instead of
 * nesting a {@code <p>} inside a phrasing-only parent (#9914 review).
 */
function partitionRunsForBlockWrap(
  target: HTMLElement,
  runs: Node[][],
): { wrappable: Node[][]; hostBlocks: Element[] } {
  const wrappable: Node[][] = [];
  const hostBlocks: Element[] = [];
  for (const run of runs) {
    if (parentCanHostBlockWrapper(run[0].parentNode)) {
      wrappable.push(run);
    } else {
      const host = hostBlockForRun(target, run);
      if (host != null && !hostBlocks.includes(host)) {
        hostBlocks.push(host);
      }
    }
  }
  return { wrappable, hostBlocks };
}

/** One indent step for non-list blocks and un-nestable items (#9914). */
const RICH_INDENT_STEP_PX = 40;

/** Deepest padding indent (#9914): eight steps from the block edge. */
const RICH_INDENT_MAX_PX = RICH_INDENT_STEP_PX * 8;

/** Ordered {@code [property, value]} pairs of an element's style attribute. */
function stylePropsOf(el: Element): Array<[string, string]> {
  const style = el.getAttribute("style") ?? "";
  const props: Array<[string, string]> = [];
  for (const declaration of style.split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const prop = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    if (prop && value) {
      props.push([prop, value]);
    }
  }
  return props;
}

/** Last-wins lookup of one style property (CSS cascade order). */
function getStyleProp(el: Element, prop: string): string | null {
  let found: string | null = null;
  for (const [name, value] of stylePropsOf(el)) {
    if (name === prop) {
      found = value;
    }
  }
  return found;
}

/**
 * Set (or, with {@code null}, remove) one style property, preserving every
 * other declaration. The attribute is rebuilt through
 * {@code setAttribute}, so values are escaped by construction; callers only
 * ever pass allow-listed values.
 */
function setStyleProp(el: Element, prop: string, value: string | null): void {
  const kept = stylePropsOf(el).filter(([name]) => name !== prop);
  if (value != null) {
    kept.push([prop, value]);
  }
  if (kept.length === 0) {
    el.removeAttribute("style");
  } else {
    el.setAttribute(
      "style",
      kept.map(([name, val]) => `${name}: ${val}`).join("; "),
    );
  }
}

/** The element's allow-listed {@code text-align}, or null when unset/invalid. */
function textAlignOf(el: Element | null): RichTextAlign | null {
  if (el == null) {
    return null;
  }
  const raw = (getStyleProp(el, "text-align") ?? "").toLowerCase().trim();
  return (RICH_TEXT_ALIGNS as readonly string[]).includes(raw)
    ? (raw as RichTextAlign)
    : null;
}

type PaddingInlineRead =
  | { kind: "none" }
  | { kind: "px"; px: number }
  | { kind: "unsupported" };

/**
 * The element's {@code padding-inline-start} as an approximate px count
 * ({@code em}/{@code rem} convert at 16px). Percentage and overflow lengths
 * report {@code unsupported} so an indent step never rewrites a layout it
 * cannot faithfully measure (#9914).
 */
function paddingInlineStartOf(el: Element): PaddingInlineRead {
  const raw = getStyleProp(el, "padding-inline-start");
  if (raw == null) {
    return { kind: "none" };
  }
  const value = raw.trim();
  if (value === "0") {
    return { kind: "px", px: 0 };
  }
  const match = /^(\d+(?:\.\d+)?)(px|em|rem)$/i.exec(value);
  if (match == null) {
    return { kind: "unsupported" };
  }
  const amount = Number.parseFloat(match[1]);
  const px = match[2].toLowerCase() === "px" ? amount : amount * 16;
  return px > 480 ? { kind: "unsupported" } : { kind: "px", px };
}

/** Move one element's indent padding by one step; false when at the bound. */
function adjustBlockPadding(el: Element, direction: 1 | -1): boolean {
  const read = paddingInlineStartOf(el);
  if (read.kind === "unsupported") {
    return false;
  }
  const current = read.kind === "px" ? read.px : 0;
  const next = current + direction * RICH_INDENT_STEP_PX;
  if (direction > 0 && next > RICH_INDENT_MAX_PX) {
    return false;
  }
  if (next <= 0) {
    if (read.kind === "none") {
      return false;
    }
    setStyleProp(el, "padding-inline-start", null);
    return true;
  }
  setStyleProp(el, "padding-inline-start", `${next}px`);
  return true;
}

/**
 * Apply {@code align} to the blocks a selection/caret touches (#9914).
 * Format blocks carry the style directly; a list item holding bare text
 * (no inner paragraph) carries it on the {@code <li>}; bare phrasing runs
 * wrap in an aligned paragraph, mirroring {@link setRichBlockFormat}. When
 * every touched block already carries {@code align}, the alignment toggles
 * off instead. A region whose host element IS the paragraph/heading
 * refuses: only the host's innerHTML is saved, so a style on the host
 * itself would never persist (Codex P2, #9914). Returns whether anything
 * changed.
 */
export function setRichTextAlign(
  target: HTMLElement,
  align: RichTextAlign,
): boolean {
  if (!(RICH_TEXT_ALIGNS as readonly string[]).includes(align)) {
    return false;
  }
  if (LEAF_HOST_BLOCK_TAGS.has(target.tagName)) {
    return false;
  }
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  const blocks = affectedFormatBlocks(target, range);
  const runs = intersectingPhrasingRuns(range, collectPhrasingRuns(target));
  const items = deepestListItems(
    [...target.querySelectorAll("li")].filter(
      (item) =>
        (range == null || rangeIntersectsNode(range, item)) &&
        !blocks.some((block) => item.contains(block)),
    ),
  );
  // Runs whose parent cannot host a <p> (phrasing-only host/paragraph)
  // align their host block instead of nesting a paragraph (#9914 review).
  const { wrappable: wrappableRuns, hostBlocks } =
    partitionRunsForBlockWrap(target, runs);
  const styled = [...new Set([...blocks, ...items, ...hostBlocks])];
  let changed = false;
  if (wrappableRuns.length === 0 && styled.length > 0) {
    const everyAligned = styled.every((el) => textAlignOf(el) === align);
    for (const el of styled) {
      setStyleProp(el, "text-align", everyAligned ? null : align);
    }
    changed = true;
  } else {
    for (const el of styled) {
      setStyleProp(el, "text-align", align);
      changed = true;
    }
    changed =
      wrapPhrasingRuns(target, doc, "p", wrappableRuns, (wrapper) =>
        setStyleProp(wrapper, "text-align", align),
      ) || changed;
  }
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Drop list items that merely CONTAIN another touched item (#9914, Codex
 * P2): a caret in a nested item intersects every ancestor {@code <li>}, but
 * only the deepest items are the selected ones — styling/nesting the
 * ancestors would rewrite unrelated levels.
 */
function deepestListItems(items: Element[]): Element[] {
  return items.filter(
    (item) =>
      !items.some((other) => other !== item && item.contains(other)),
  );
}

/** List items the range touches (every item with no selection). */
function affectedListItems(
  target: HTMLElement,
  range: Range | null,
): Element[] {
  return deepestListItems(
    [...target.querySelectorAll("li")].filter(
      (item) => range == null || rangeIntersectsNode(range, item),
    ),
  );
}

/**
 * The sublist of {@code previous} (an {@code <li>}) that items nest into:
 * its trailing nested list of the same kind, reused, or a fresh one
 * appended (#9914).
 */
function sublistOfPrevious(
  doc: Document,
  previous: Element,
  listTag: string,
): Element {
  let sublist = previous.lastElementChild;
  if (sublist == null || sublist.tagName !== listTag) {
    sublist = doc.createElement(listTag.toLowerCase());
    previous.appendChild(sublist);
  }
  return sublist;
}

/**
 * Nest the touched items under their previous sibling (#9914, TipTap
 * {@code sinkListItem} parity): CONSECUTIVE selected siblings move together
 * into one sublist under the item before the group, so selecting items two
 * and three of {@code one, two, three} yields {@code one(two, three)} —
 * never a chain {@code one(two(three))} (Codex P2). A group with no
 * previous sibling cannot nest; its items take the padding fallback
 * instead. Returns whether anything changed.
 */
function indentRichListItems(doc: Document, items: Element[]): boolean {
  let changed = false;
  // Consecutive-sibling groups in one parent list, processed back-to-front
  // so a move never disturbs a later group's previous-sibling lookup.
  const groups: Element[][] = [];
  for (const item of items) {
    const group = groups[groups.length - 1];
    const last = group?.[group.length - 1];
    if (
      group != null &&
      last != null &&
      item.parentElement === last.parentElement &&
      item.previousElementSibling === last
    ) {
      group.push(item);
    } else {
      groups.push([item]);
    }
  }
  for (const group of [...groups].reverse()) {
    const first = group[0];
    const list = first.parentElement;
    const previous = first.previousElementSibling;
    if (
      list == null ||
      (list.tagName !== "UL" && list.tagName !== "OL") ||
      previous == null ||
      previous.tagName !== "LI"
    ) {
      for (const item of group) {
        changed = adjustBlockPadding(item, 1) || changed;
      }
      continue;
    }
    const sublist = sublistOfPrevious(doc, previous, list.tagName);
    for (const item of group) {
      sublist.appendChild(item);
    }
    changed = true;
  }
  return changed;
}

/**
 * Lift {@code item} out of its nested sublist into the parent list, right
 * after the item that held the sublist (#9914, TipTap
 * {@code liftListItem}). Trailing siblings still inside the sublist lift
 * with it, in order, so lifting the first nested item can never reorder
 * the reading sequence (Codex P2): {@code one(two, three), four} lifting
 * {@code two} yields {@code one, two, three, four}, never
 * {@code one, three, two, four}. An emptied sublist is removed. False when
 * the item is not nested (the caller then removes one padding step).
 */
function liftRichListItem(item: Element): boolean {
  const list = item.parentElement;
  const holder = list?.parentElement ?? null;
  const parentList = holder?.parentElement ?? null;
  if (
    list == null ||
    holder == null ||
    holder.tagName !== "LI" ||
    parentList == null ||
    (parentList.tagName !== "UL" && parentList.tagName !== "OL")
  ) {
    return false;
  }
  const lifting: Element[] = [item];
  let sibling = item.nextElementSibling;
  while (sibling != null && sibling.tagName === "LI") {
    lifting.push(sibling);
    sibling = sibling.nextElementSibling;
  }
  const anchor = holder.nextSibling;
  for (const lifted of lifting) {
    parentList.insertBefore(lifted, anchor);
  }
  if ([...list.children].every((child) => child.tagName !== "LI")) {
    list.remove();
  }
  return true;
}

/**
 * Indent the touched blocks/items one level (#9914): list items nest under
 * their previous sibling (falling back to the padding step on the item when
 * nesting is impossible, e.g. the first item), plain format blocks gain one
 * {@link RICH_INDENT_STEP_PX} padding step, and bare phrasing runs wrap in a
 * padded paragraph. Returns whether anything changed.
 */
export function indentRichBlock(target: HTMLElement): boolean {
  if (LEAF_HOST_BLOCK_TAGS.has(target.tagName)) {
    // Host-carried padding would never persist (innerHTML-only save);
    // refuse like the code-block host case (Codex P2, #9914).
    return false;
  }
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  let changed = false;
  // List items and plain blocks/runs are independent targets (Codex P2):
  // a selection spanning both indents both, skipping only blocks already
  // handled through their owning list item.
  const items = affectedListItems(target, range);
  changed = indentRichListItems(doc, items) || changed;
  const blocks = affectedFormatBlocks(target, range).filter(
    (block) => !items.some((item) => item.contains(block)),
  );
  for (const block of blocks) {
    changed = adjustBlockPadding(block, 1) || changed;
  }
  const runs = intersectingPhrasingRuns(range, collectPhrasingRuns(target));
  // Runs whose parent cannot host a <p> pad their host block instead of
  // nesting a paragraph (#9914 review); a host already handled above as a
  // touched block/item must not take a second step for one command.
  const { wrappable: wrappableRuns, hostBlocks } =
    partitionRunsForBlockWrap(target, runs);
  for (const host of hostBlocks) {
    if (!blocks.includes(host) && !items.includes(host)) {
      changed = adjustBlockPadding(host, 1) || changed;
    }
  }
  changed =
    wrapPhrasingRuns(target, doc, "p", wrappableRuns, (wrapper) =>
      setStyleProp(wrapper, "padding-inline-start", `${RICH_INDENT_STEP_PX}px`),
    ) || changed;
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Outdent the touched blocks/items one level (#9914): nested list items
 * lift back into the parent list, and any remaining padding (on items that
 * could not nest, or on plain blocks) loses one step. Returns whether
 * anything changed.
 */
export function outdentRichBlock(target: HTMLElement): boolean {
  if (LEAF_HOST_BLOCK_TAGS.has(target.tagName)) {
    return false;
  }
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  let changed = false;
  const items = affectedListItems(target, range);
  for (const item of [...items].reverse()) {
    changed = liftRichListItem(item) || adjustBlockPadding(item, -1) || changed;
  }
  const blocks = affectedFormatBlocks(target, range).filter(
    (block) => !items.some((item) => item.contains(block)),
  );
  for (const block of blocks) {
    changed = adjustBlockPadding(block, -1) || changed;
  }
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Toggle inline {@code <code>} on the selection/region (#9914, TipTap
 * {@code toggleCode} parity), reusing the inline-toggle machinery. Refuses
 * (markup untouched) inside a code block, where an inline code mark is
 * meaningless, and for a whole-region toggle over a region that already
 * carries a {@code <pre>} (wrapping a block in {@code <code>} is invalid).
 */
export function toggleRichInlineCode(target: HTMLElement): boolean {
  const range = captureRichSelection(target);
  // Any <pre> the full range meets refuses (Codex P2): checking only the
  // endpoints misses a select-all spanning a code block in the middle,
  // which would wrap block markup in an inline <code>. Without a
  // selection, any pre in the region refuses the whole-region wrap too.
  if (range != null) {
    if (affectedCodeBlocks(target, range).length > 0) {
      return false;
    }
  } else if (target.querySelector("pre") != null) {
    return false;
  }
  toggleRichInline(target, "CODE");
  return true;
}

/** Leaf {@code <pre>} elements the range touches (every one with no selection). */
function affectedCodeBlocks(
  target: HTMLElement,
  range: Range | null,
): Element[] {
  return [...target.querySelectorAll("pre")].filter(
    (pre) =>
      (range == null || rangeIntersectsNode(range, pre)) &&
      pre.querySelector("pre") == null,
  );
}

/**
 * Convert one block into {@code <pre><code>} in place, moving its children
 * (attributes copy onto the {@code <pre>}). Element-anchored selection
 * points at the replaced block remap onto the {@code <code>} so a follow-up
 * command still finds the caret (#9914).
 */
function convertBlockToCodeBlock(
  doc: Document,
  block: Element,
  points: SelectionPoints | null,
): void {
  const pre = doc.createElement("pre");
  for (const attr of [...block.attributes]) {
    pre.setAttribute(attr.name, attr.value);
  }
  const code = doc.createElement("code");
  while (block.firstChild != null) {
    code.appendChild(block.firstChild);
  }
  pre.appendChild(code);
  block.replaceWith(pre);
  if (points != null) {
    // Code children mirror the block's child list, so in-range offsets
    // (the end offset included) carry over unchanged; an offset past the
    // last child collapses to the wrapper's end edge for BOTH endpoints,
    // so a collapsed caret stays collapsed instead of spanning the <pre>
    // (agy round-2 nit, #9914).
    if (points.startNode === block) {
      if (points.startOffset <= code.childNodes.length) {
        points.startNode = code;
      } else {
        points.startNode = pre;
        points.startOffset = 1;
      }
    }
    if (points.endNode === block) {
      if (points.endOffset <= code.childNodes.length) {
        points.endNode = code;
      } else {
        points.endNode = pre;
        points.endOffset = 1;
      }
    }
  }
}

/** Wrap each run in {@code <pre><code>} in the run's own parent (#9914). */
function wrapRunsAsCodeBlocks(
  target: HTMLElement,
  doc: Document,
  runs: Node[][],
): boolean {
  if (runs.length === 0) {
    return false;
  }
  for (const run of runs) {
    const pre = doc.createElement("pre");
    const code = doc.createElement("code");
    pre.appendChild(code);
    const parent = run[0].parentNode ?? target;
    parent.insertBefore(pre, run[0]);
    for (const node of run) {
      code.appendChild(node);
    }
  }
  return true;
}

/**
 * Unwrap one {@code <pre>} (and a sole {@code <code>} shell) in place,
 * restoring a paragraph boundary around phrasing content (Codex P2):
 * toggling two converted paragraphs back must not glue them into one word
 * run ({@code onetwo}). Block-level children move bare instead — a
 * paragraph cannot wrap them. Block attributes retained on the
 * {@code <pre>} (copied there on convert) transfer to the replacement
 * paragraph, mirroring {@link convertBlockToCodeBlock} (#9914 review), and
 * element-anchored selection points on the removed {@code <pre>}/{@code
 * <code>} wrappers remap onto the replacement so the caret survives —
 * otherwise it falls to the region boundary and the next toggle acts on
 * the whole region.
 */
function unwrapCodeBlock(pre: Element, points: SelectionPoints | null): boolean {
  const parent = pre.parentNode;
  if (parent == null) {
    return false;
  }
  const doc = pre.ownerDocument;
  const anchor = pre.nextSibling;
  const preIndexInParent = [...parent.childNodes].indexOf(pre);
  const preChildren = [...pre.childNodes];
  // Flattened replacement children (CODE shells stripped, mirroring the
  // collect walk below), snapshotted before mutation so element-anchored
  // offsets on the wrappers can map onto their flattened positions.
  const flatNodes: Node[] = [];
  const flatStartByNode = new Map<Node, number>();
  const flatEndByNode = new Map<Node, number>();
  const directChildrenByCode = new Map<Element, Node[]>();
  const flatten = (node: Node): void => {
    if (node.nodeType === 1 && (node as Element).tagName === "CODE") {
      const code = node as Element;
      flatStartByNode.set(code, flatNodes.length);
      const kids = [...code.childNodes];
      directChildrenByCode.set(code, kids);
      for (const kid of kids) {
        flatten(kid);
      }
      flatEndByNode.set(code, flatNodes.length);
      return;
    }
    flatStartByNode.set(node, flatNodes.length);
    flatNodes.push(node);
    flatEndByNode.set(node, flatNodes.length);
  };
  for (const child of preChildren) {
    flatten(child);
  }
  const paragraph = doc.createElement("p");
  for (const attr of [...pre.attributes]) {
    paragraph.setAttribute(attr.name, attr.value);
  }
  let hasBlockChild = false;
  const collect = (node: Node): void => {
    if (node.nodeType === 1 && (node as Element).tagName === "CODE") {
      const code = node as Element;
      while (code.firstChild != null) {
        collect(code.firstChild);
      }
      // Detach the drained shell so the outer firstChild walk progresses.
      code.remove();
      return;
    }
    if (node.nodeType === 1 && BLOCK_TAGS.has((node as Element).tagName)) {
      hasBlockChild = true;
    }
    paragraph.appendChild(node);
  };
  while (pre.firstChild != null) {
    collect(pre.firstChild);
  }
  if (hasBlockChild) {
    while (paragraph.firstChild != null) {
      parent.insertBefore(paragraph.firstChild, anchor);
    }
  } else {
    parent.insertBefore(paragraph, anchor);
  }
  pre.remove();
  if (points != null) {
    // Remap wrapper-anchored endpoints onto the replacement: the paragraph
    // (phrasing case) or the parent slot the bare children now occupy.
    // Boundaries inside the <pre>/<code> map to the same flattened child
    // boundary, so a collapsed caret stays collapsed at the same spot.
    const hostNode: Node = hasBlockChild ? parent : paragraph;
    const baseOffset = hasBlockChild
      ? flatNodes.length > 0
        ? Math.max(
            0,
            [...parent.childNodes].findIndex((child) => child === flatNodes[0]),
          )
        : Math.min(preIndexInParent, parent.childNodes.length)
      : 0;
    const preBoundary = (offset: number): number => {
      if (offset <= 0) {
        return 0;
      }
      if (offset >= preChildren.length) {
        return flatNodes.length;
      }
      return flatStartByNode.get(preChildren[offset]) ?? flatNodes.length;
    };
    const codeBoundary = (code: Element, offset: number): number => {
      const kids = directChildrenByCode.get(code) ?? [];
      if (offset <= 0) {
        return flatStartByNode.get(code) ?? 0;
      }
      if (offset >= kids.length) {
        return flatEndByNode.get(code) ?? flatNodes.length;
      }
      return flatStartByNode.get(kids[offset]) ?? flatNodes.length;
    };
    const remap = (
      node: Node,
      offset: number,
    ): { node: Node; offset: number } | null => {
      if (node === pre) {
        return { node: hostNode, offset: baseOffset + preBoundary(offset) };
      }
      if (node.nodeType === 1 && directChildrenByCode.has(node as Element)) {
        return {
          node: hostNode,
          offset: baseOffset + codeBoundary(node as Element, offset),
        };
      }
      return null;
    };
    const start = remap(points.startNode, points.startOffset);
    if (start != null) {
      points.startNode = start.node;
      points.startOffset = start.offset;
    }
    const end = remap(points.endNode, points.endOffset);
    if (end != null) {
      points.endNode = end.node;
      points.endOffset = end.offset;
    }
  }
  return true;
}

/**
 * Toggle a {@code <pre><code>} code block around the touched blocks
 * (#9914, TipTap {@code toggleCodeBlock} parity). When the touched content
 * is already only code blocks, they unwrap back to their inline content;
 * otherwise each touched format block (and bare phrasing run) converts,
 * keeping its children and attributes. Refuses on a phrasing-only region
 * host, which cannot legally contain a {@code <pre>} after reparse — the
 * same refusal as the table/rule inserts. Returns whether anything changed.
 */
export function toggleRichCodeBlock(target: HTMLElement): boolean {
  if (targetCannotHostBlockInsert(target)) {
    return false;
  }
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  const points = recordSelectionPoints(range);
  const blocks = affectedFormatBlocks(target, range);
  const runs = intersectingPhrasingRuns(range, collectPhrasingRuns(target));
  const pres = affectedCodeBlocks(target, range);
  let changed = false;
  if (pres.length > 0 && blocks.length === 0 && runs.length === 0) {
    for (const pre of [...pres].reverse()) {
      changed = unwrapCodeBlock(pre, points) || changed;
    }
  } else {
    for (const block of blocks) {
      convertBlockToCodeBlock(doc, block, points);
      changed = true;
    }
    changed = wrapRunsAsCodeBlocks(target, doc, runs) || changed;
  }
  if (!changed) {
    return false;
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Alignment reported for the toolbar's pressed state (#9914): the nearest
 * allow-listed {@code text-align} walking from the caret's host element up
 * through the region (inner blocks win over an aligned {@code <li>}), the
 * first alignable block's value for whole-region or region-anchored
 * carets, else {@code null}.
 */
function selectionAlign(target: HTMLElement): RichTextAlign | null {
  const firstBlockAlign = (): RichTextAlign | null => {
    const first =
      affectedFormatBlocks(target, null)[0] ??
      target.querySelector("li") ??
      (FORMAT_BLOCK_TAGS.has(target.tagName) ? target : null);
    return textAlignOf(first);
  };
  const range = captureRichSelection(target);
  if (range == null || range.startContainer === target) {
    return firstBlockAlign();
  }
  let el = hostElementOf(range.startContainer);
  while (el != null) {
    const align = textAlignOf(el);
    if (align != null) {
      return align;
    }
    if (el === target) {
      break;
    }
    el = el.parentElement;
  }
  return null;
}

/**
 * Inline table editing and horizontal-rule insertion (#9845, parent #8960):
 * TipTap parity for the plain contenteditable overlay. Every command builds
 * nodes with DOM APIs only (attribute values escaped by construction, no
 * HTML-string reparsing) and finishes with {@link sanitizeRichDom}, so the
 * stored markup carries the same unsafe-HTML contract as every sibling
 * command. Table edits act on the innermost table owning the caret (nested
 * tables keep their own rows/cells); with no caret in a table — or in a
 * merged-cell table, whose child indexes are not logical rows/columns —
 * they refuse ({@code false}) and leave the markup untouched, mirroring
 * Unlink. Block inserts split the caret's leaf paragraph/heading instead
 * of nesting inside it, so a later reparse cannot strand trailing text.
 */

/** Author-sane clamp for an inserted table dimension. */
function clampTableDimension(value: number, fallback: number): number {
  const count = Number.isFinite(value) ? Math.trunc(value) : fallback;
  return Math.min(10, Math.max(1, count));
}

/** One empty table cell; header cells carry {@code scope="col"} (the
 * {@code tiptapTableProperties} convention). The {@code <br>} gives the
 * empty cell a caret stop and line height in the preview. */
function buildRichTableCell(doc: Document, tag: "TD" | "TH"): Element {
  const cell = doc.createElement(tag);
  if (tag === "TH") {
    cell.setAttribute("scope", "col");
  }
  cell.appendChild(doc.createElement("br"));
  return cell;
}

/**
 * An empty cell mirroring {@code source}: same tag, {@code scope} copied when
 * the source carries one (a {@code scope="row"} header clone must not become
 * {@code col}), and no other attributes (colspan/rowspan layout attributes
 * deliberately do not clone — plain-grid parity only).
 */
function cloneRichTableCell(doc: Document, source: Element): Element {
  const tag = source.tagName === "TH" ? "TH" : "TD";
  const cell = buildRichTableCell(doc, tag);
  const scope = source.getAttribute("scope");
  if (scope != null) {
    cell.setAttribute("scope", scope);
  } else if (tag === "TH") {
    cell.removeAttribute("scope");
  }
  return cell;
}

function buildRichTable(doc: Document, rows: number, cols: number): Element {
  const table = doc.createElement("table");
  const body = doc.createElement("tbody");
  for (let rowIndex = 0; rowIndex < rows; rowIndex += 1) {
    const row = doc.createElement("tr");
    for (let colIndex = 0; colIndex < cols; colIndex += 1) {
      row.appendChild(
        buildRichTableCell(doc, rowIndex === 0 ? "TH" : "TD"),
      );
    }
    body.appendChild(row);
  }
  table.appendChild(body);
  return table;
}

/** Nearest table at or above {@code el} (realm-safe ancestor walk). */
function ancestorTableOf(el: Element | null): Element | null {
  let current = el;
  while (current != null) {
    if (current.tagName === "TABLE") {
      return current;
    }
    current = current.parentElement;
  }
  return null;
}

/** Rows owned by {@code table} itself (nested-table rows excluded). */
function ownTableRows(table: Element): Element[] {
  return [...table.querySelectorAll("tr")].filter(
    (row) => ancestorTableOf(row.parentElement) === table,
  );
}

/** The caret's cell/row/table context, or null when no caret sits in a table. */
interface RichTableContext {
  table: Element;
  row: Element;
  cell: Element;
  colIndex: number;
}

function caretTableContext(target: HTMLElement): RichTableContext | null {
  const range = captureRichSelection(target);
  if (range == null) {
    return null;
  }
  let el = hostElementOf(range.startContainer);
  let cell: Element | null = null;
  let row: Element | null = null;
  let table: Element | null = null;
  while (el != null && el !== target) {
    if (cell == null && (el.tagName === "TD" || el.tagName === "TH")) {
      cell = el;
    } else if (row == null && el.tagName === "TR") {
      row = el;
    } else if (el.tagName === "TABLE") {
      table = el;
      break;
    }
    el = el.parentElement;
  }
  if (table == null || row == null || cell == null) {
    return null;
  }
  const colIndex = [...row.children].indexOf(cell);
  return { table, row, cell, colIndex: colIndex < 0 ? 0 : colIndex };
}

/** Collapse the caret to the start of {@code cell} so typing lands in it. */
function placeCaretInCell(target: HTMLElement, cell: Element | null): void {
  if (cell == null) {
    return;
  }
  try {
    const doc = target.ownerDocument;
    const range = doc.createRange();
    range.setStart(cell, 0);
    range.collapse(true);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
  } catch {
    // The live selection stays wherever the browser left it.
  }
}

/** First cell of {@code row} at (clamped) {@code colIndex}, or null. */
function cellAt(row: Element | null, colIndex: number): Element | null {
  if (row == null || row.children.length === 0) {
    return null;
  }
  const index = Math.min(Math.max(0, colIndex), row.children.length - 1);
  return row.children[index];
}

/**
 * True when {@code range} cannot host a block insert (Codex round-2 P2,
 * #9845): anchored on table-structure elements (TABLE/TBODY/TR sections —
 * {@code deleteContents()} can collapse a cross-cell selection into the
 * row, and a block node inserted there produces invalid HTML that loses
 * structure on reparse), or spanning two different cells. Block inserts
 * refuse through this check BEFORE any contents are deleted.
 */
function selectionCannotHostBlockInsert(
  target: HTMLElement,
  range: Range,
): boolean {
  const cellContext = (node: Node): { cell: Element | null; structure: boolean } => {
    let el = hostElementOf(node);
    while (el != null && el !== target) {
      if (el.tagName === "TD" || el.tagName === "TH") {
        return { cell: el, structure: false };
      }
      if (
        el.tagName === "TR" ||
        el.tagName === "TABLE" ||
        el.tagName === "TBODY" ||
        el.tagName === "THEAD" ||
        el.tagName === "TFOOT"
      ) {
        return { cell: null, structure: true };
      }
      el = el.parentElement;
    }
    return { cell: null, structure: false };
  };
  const start = cellContext(range.startContainer);
  const end = cellContext(range.endContainer);
  if (start.structure || end.structure) {
    return true;
  }
  return start.cell != null && end.cell != null && start.cell !== end.cell;
}

/** True when the block carries nothing but whitespace/`<br>` filler. */
function isEmptyRichBlock(el: Element): boolean {
  if ((el.textContent ?? "").trim().length > 0) {
    return false;
  }
  return [...el.querySelectorAll("*")].every((child) => child.tagName === "BR");
}

/**
 * Insert {@code node} at a collapsed caret, splitting the leaf format block
 * that owns the caret when there is one (Codex P2, #9845): a table/rule
 * nested inside a `<p>` would be reparented by the next HTML reparse,
 * stranding the trailing text outside its styled paragraph. The block's
 * attributes clone onto the trailing half, and halves the split leaves
 * empty are pruned. Outside a leaf format block (bare text, a list item, a
 * table cell, a wrapper with block children) the node inserts at the caret
 * directly — those parents legally contain block-level children. Returns
 * whether the node landed via the caret (vs. the caller's end fallback).
 */
function insertNodeSplittingBlock(
  target: HTMLElement,
  doc: Document,
  range: Range,
  node: Node,
): boolean {
  try {
    if (selectionCannotHostBlockInsert(target, range)) {
      return false;
    }
    let block: Element | null = null;
    let el = hostElementOf(range.startContainer);
    while (el != null && el !== target) {
      if (FORMAT_BLOCK_TAGS.has(el.tagName)) {
        block = el;
        break;
      }
      if (BLOCK_TAGS.has(el.tagName)) {
        // LI/table parts own the caret: block children are legal there.
        break;
      }
      el = el.parentElement;
    }
    if (block == null || hasBlockChild(block) || block.parentNode == null) {
      range.insertNode(node);
      return true;
    }
    const second = block.cloneNode(false) as Element;
    const after = doc.createRange();
    after.selectNodeContents(block);
    after.setStart(range.startContainer, range.startOffset);
    second.appendChild(after.extractContents());
    const parent = block.parentNode;
    parent.insertBefore(second, block.nextSibling);
    parent.insertBefore(node, second);
    if (isEmptyRichBlock(block)) {
      block.remove();
    }
    if (isEmptyRichBlock(second)) {
      second.remove();
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * True when the region host itself cannot legally contain a block-level
 * child (Codex round-3 P2, #9845): assembled fields map to arbitrary page
 * elements, and a `<p>`/heading/inline host would lose an inserted
 * table/rule (and the trailing text) to the parser's paragraph splitting
 * on reparse. Flow containers (DIV/BLOCKQUOTE/LI/cells…) still host.
 */
function targetCannotHostBlockInsert(target: HTMLElement): boolean {
  return (
    INLINE_WRAPPER_TAGS.has(target.tagName) ||
    target.tagName === "STRIKE" ||
    target.tagName === "CODE" ||
    target.tagName === "PRE" ||
    target.tagName === "P" ||
    target.tagName === "H1" ||
    target.tagName === "H2" ||
    target.tagName === "H3" ||
    target.tagName === "H4" ||
    target.tagName === "H5" ||
    target.tagName === "H6"
  );
}

/**
 * Insert a horizontal rule at the saved/live caret (replacing a
 * non-collapsed selection), or at the region end when no selection lives in
 * the region (#9845). The caret lands after the rule. A selection that
 * cannot host a block insert (cross-cell / table-structure anchored,
 * Codex round-2 P2), or a phrasing-only region host (round-3 P2), refuses
 * with the markup untouched.
 */
export function insertRichHorizontalRule(target: HTMLElement): boolean {
  if (targetCannotHostBlockInsert(target)) {
    return false;
  }
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  if (range != null && selectionCannotHostBlockInsert(target, range)) {
    return false;
  }
  const hr = doc.createElement("hr");
  let inserted = false;
  if (range != null) {
    try {
      range.deleteContents();
      inserted = insertNodeSplittingBlock(target, doc, range, hr);
    } catch {
      inserted = false;
    }
  }
  if (!inserted) {
    target.appendChild(hr);
  }
  sanitizeRichDom(target);
  try {
    const caret = doc.createRange();
    caret.setStartAfter(hr);
    caret.collapse(true);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
  } catch {
    // The live selection stays wherever the browser left it.
  }
  return true;
}

/**
 * Insert a plain table ({@code rows} × {@code cols}, first row header cells,
 * TipTap's 3×3 default — {@code TipTapToolbar} insertTable parity) at the
 * saved/live caret, replacing a non-collapsed selection, or at the region
 * end when no selection lives in the region (#9845). The caret lands in the
 * first body cell so the table-edit controls arm immediately. Dimensions
 * clamp to 1–10. A selection that cannot host a block insert (cross-cell /
 * table-structure anchored, Codex round-2 P2), or a phrasing-only region
 * host (round-3 P2), refuses untouched.
 */
export function insertRichTable(
  target: HTMLElement,
  rows = 3,
  cols = 3,
): boolean {
  if (targetCannotHostBlockInsert(target)) {
    return false;
  }
  const doc = target.ownerDocument;
  const range = captureRichSelection(target);
  if (range != null && selectionCannotHostBlockInsert(target, range)) {
    return false;
  }
  const table = buildRichTable(
    doc,
    clampTableDimension(rows, 3),
    clampTableDimension(cols, 3),
  );
  let inserted = false;
  if (range != null) {
    try {
      range.deleteContents();
      inserted = insertNodeSplittingBlock(target, doc, range, table);
    } catch {
      inserted = false;
    }
  }
  if (!inserted) {
    target.appendChild(table);
  }
  sanitizeRichDom(target);
  placeCaretInCell(target, table.querySelector("td") ?? table.querySelector("th"));
  return true;
}

/**
 * True when any cell of the caret's table spans: {@code colspan > 1}, or
 * {@code rowspan > 1} — including {@code rowspan="0"}, which the HTML spec
 * defines as spanning to the end of its row group (Codex round-2 P2,
 * #9845). Child indexes then stop representing logical rows/columns, so
 * index-based row/column edits would silently hit unrelated cells. Such
 * tables refuse structural edits; insert/delete-table still apply.
 */
function tableHasMergedCells(table: Element): boolean {
  return ownTableRows(table).some((row) =>
    [...row.children].some((cell) => {
      const colspan = Number.parseInt(cell.getAttribute("colspan") ?? "", 10);
      const rowspan = Number.parseInt(cell.getAttribute("rowspan") ?? "", 10);
      return colspan > 1 || rowspan > 1 || rowspan === 0;
    }),
  );
}

/**
 * True when the caret's table carries `<colgroup>`/`<col>` definitions of
 * its own (incl. TipTap-serialized tables): column add/delete would leave
 * phantom/mis-sized columns behind, so column edits refuse until colgroup
 * sync is supported (Codex round-3 P2, #9845). Row edits are unaffected.
 */
function tableHasColumnDefinitions(table: Element): boolean {
  return [...table.children].some(
    (child) => child.tagName === "COLGROUP" || child.tagName === "COL",
  );
}

/**
 * Add a row after the caret's row, mirroring its cell tags (#9845). False
 * (markup untouched) when no caret sits in a table.
 */
export function addRichTableRow(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  if (tableHasMergedCells(context.table)) {
    return false;
  }
  const doc = target.ownerDocument;
  const points = recordSelectionPoints(captureRichSelection(target));
  const newRow = doc.createElement("tr");
  for (const cell of [...context.row.children]) {
    if (cell.tagName === "TD" || cell.tagName === "TH") {
      newRow.appendChild(cloneRichTableCell(doc, cell));
    }
  }
  if (newRow.children.length === 0) {
    return false;
  }
  context.row.parentNode?.insertBefore(newRow, context.row.nextSibling);
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Delete the caret's row (#9845); deleting the last remaining row deletes
 * the whole table instead of leaving an empty husk. The caret lands in the
 * row that takes the deleted row's place (or the new last row). False
 * (markup untouched) when no caret sits in a table.
 */
export function deleteRichTableRow(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  if (tableHasMergedCells(context.table)) {
    return false;
  }
  const rows = ownTableRows(context.table);
  if (rows.length <= 1) {
    context.table.remove();
    sanitizeRichDom(target);
    caretAtRegionEnd(target);
    return true;
  }
  const rowIndex = rows.indexOf(context.row);
  const successor = rows[rowIndex + 1] ?? rows[rowIndex - 1];
  context.row.remove();
  sanitizeRichDom(target);
  placeCaretInCell(target, cellAt(successor, context.colIndex));
  return true;
}

/**
 * Add a column after the caret's column in every row of the caret's table,
 * each new cell mirroring the tag/scope of the cell it follows (#9845).
 * Ragged rows shorter than the caret column gain a plain cell at their end.
 * False (markup untouched) when no caret sits in a table.
 */
export function addRichTableColumn(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  if (tableHasMergedCells(context.table)) {
    return false;
  }
  if (tableHasColumnDefinitions(context.table)) {
    return false;
  }
  const doc = target.ownerDocument;
  const points = recordSelectionPoints(captureRichSelection(target));
  for (const row of ownTableRows(context.table)) {
    const reference = row.children[context.colIndex] ?? null;
    const cell =
      reference != null && (reference.tagName === "TD" || reference.tagName === "TH")
        ? cloneRichTableCell(doc, reference)
        : buildRichTableCell(doc, "TD");
    if (reference != null) {
      row.insertBefore(cell, reference.nextSibling);
    } else {
      row.appendChild(cell);
    }
  }
  sanitizeRichDom(target);
  restoreSnapshotSelection(target, points);
  return true;
}

/**
 * Delete the caret's column from every row of the caret's table (#9845);
 * deleting the last remaining column deletes the whole table instead of
 * leaving cell-less rows. The caret lands in the column that takes the
 * deleted column's place (clamped). False (markup untouched) when no caret
 * sits in a table.
 */
export function deleteRichTableColumn(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  if (tableHasMergedCells(context.table)) {
    return false;
  }
  if (tableHasColumnDefinitions(context.table)) {
    return false;
  }
  const rows = ownTableRows(context.table);
  const widest = Math.max(0, ...rows.map((row) => row.children.length));
  if (widest <= 1) {
    context.table.remove();
    sanitizeRichDom(target);
    caretAtRegionEnd(target);
    return true;
  }
  for (const row of rows) {
    row.children[context.colIndex]?.remove();
  }
  sanitizeRichDom(target);
  placeCaretInCell(target, cellAt(context.row, context.colIndex));
  return true;
}

/**
 * Delete the caret's whole table (#9845). False (markup untouched) when no
 * caret sits in a table.
 */
export function deleteRichTable(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  context.table.remove();
  sanitizeRichDom(target);
  caretAtRegionEnd(target);
  return true;
}

/**
 * Inline table merge/split and caption parity (#9874, parent #8960): the
 * colspan/rowspan-aware plain-DOM transforms behind {@code table-merge-cells},
 * {@code table-split-cell}, and {@code table-caption}, mirroring the Content
 * Editor TipTap table surface ({@code tiptapTableCaption.ts} /
 * {@code TipTapToolbar.tsx}). The inline table from #9845 is a plain grid;
 * these commands read a span-aware logical grid (own direct-child rows/cells
 * only, so nested tables keep their own structure), mutate the DOM directly,
 * and finish with {@link sanitizeRichDom} like every sibling command. Like
 * the #9845 edits, each acts on the innermost table owning the selection and
 * refuses ({@code false}) untouched outside a table or on a no-op shape.
 */

/**
 * HTML's ceilings for table cell spans: browsers clamp {@code colspan} to
 * 1000 and {@code rowspan} to 65534 when parsing, so the grid must use the
 * clamped value (a hand-written {@code colspan="99999"} must not allocate a
 * 99999-column occupancy set or expand into 99999 split cells).
 */
const MAX_TABLE_COLSPAN = 1000;
const MAX_TABLE_ROWSPAN = 65534;

/**
 * Parsed span attribute: null when absent/blank/unparseable. Raw integer
 * kept as-is (negative included) so callers can tell HTML's special
 * {@code rowspan="0"} (span to end of row group) from invalid negative
 * values, which browsers treat as an effective span of one.
 */
function readTableCellSpan(cell: Element, name: string): number | null {
  const raw = cell.getAttribute(name);
  if (raw == null) {
    return null;
  }
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return null;
  }
  const value = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(value)) {
    return null;
  }
  return Math.trunc(value);
}

/** One logical grid cell with span-aware coordinates (own table only). */
interface RichTableGridCell {
  cell: Element;
  row: Element;
  rowIndex: number;
  colIndex: number;
  rowSpan: number;
  colSpan: number;
}

/** Span-aware logical grid over a table's direct-child rows and cells. */
interface RichTableGrid {
  rows: Element[];
  cells: RichTableGridCell[];
  /** Cell covering the logical (row, col) slot, or undefined when empty. */
  at(row: number, col: number): RichTableGridCell | undefined;
  /** Grid entry for a live cell element, or undefined when not in the table. */
  find(cell: Element): RichTableGridCell | undefined;
}

/** Index of the last row in {@code rows} sharing {@code index}'s row group. */
function rowGroupEndIndex(rows: Element[], index: number): number {
  const group = rows[index].parentElement;
  let end = index;
  while (end + 1 < rows.length && rows[end + 1].parentElement === group) {
    end += 1;
  }
  return end;
}

/**
 * Build the span-aware logical grid for {@code table} (direct-child rows and
 * cells only; nested tables excluded). {@code rowspan="0"} spans to the end
 * of its row group (HTML spec) and every span clamps to the remaining rows of
 * its group, so a ragged or hand-authored table still lays out predictably.
 */
function buildRichTableGrid(table: Element): RichTableGrid {
  const rows = ownTableRows(table);
  const occupied: Array<Set<number>> = rows.map(() => new Set<number>());
  const cells: RichTableGridCell[] = [];
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    const groupEnd = rowGroupEndIndex(rows, rowIndex);
    let colIndex = 0;
    for (const child of [...row.children]) {
      if (child.tagName !== "TD" && child.tagName !== "TH") {
        continue;
      }
      const rowSlot = occupied[rowIndex];
      while (rowSlot.has(colIndex)) {
        colIndex += 1;
      }
      const rawColSpan = readTableCellSpan(child, "colspan");
      const colSpan =
        rawColSpan != null && rawColSpan > 1
          ? Math.min(rawColSpan, MAX_TABLE_COLSPAN)
          : 1;
      const rawRowSpan = readTableCellSpan(child, "rowspan");
      let rowSpan = 1;
      if (rawRowSpan === 0) {
        rowSpan = groupEnd - rowIndex + 1;
      } else if (rawRowSpan != null && rawRowSpan > 1) {
        rowSpan = Math.min(
          rawRowSpan,
          MAX_TABLE_ROWSPAN,
          groupEnd - rowIndex + 1,
        );
      }
      for (let r = rowIndex; r < rowIndex + rowSpan; r += 1) {
        const slot = occupied[r];
        if (slot == null) {
          continue;
        }
        for (let c = colIndex; c < colIndex + colSpan; c += 1) {
          slot.add(c);
        }
      }
      cells.push({ cell: child, row, rowIndex, colIndex, rowSpan, colSpan });
      colIndex += colSpan;
    }
  }
  const at = (row: number, col: number): RichTableGridCell | undefined =>
    cells.find(
      (entry) =>
        row >= entry.rowIndex &&
        row < entry.rowIndex + entry.rowSpan &&
        col >= entry.colIndex &&
        col < entry.colIndex + entry.colSpan,
    );
  const find = (cell: Element): RichTableGridCell | undefined =>
    cells.find((entry) => entry.cell === cell);
  return { rows, cells, at, find };
}

/** True when the element is a table cell (TD/TH). */
function isTableCellElement(el: Element): boolean {
  return el.tagName === "TD" || el.tagName === "TH";
}

/** True when a cell carries meaningful content (beyond a lone `<br>` filler). */
function richTableCellHasContent(cell: Element): boolean {
  if ((cell.textContent ?? "").trim().length > 0) {
    return true;
  }
  return [...cell.querySelectorAll("*")].some((el) => el.tagName !== "BR");
}

/**
 * Innermost table owning both selection endpoints, or null when the
 * selection leaves the region or spans two different tables (merging across
 * tables is meaningless, so the command refuses).
 */
function selectionTableForCells(
  target: HTMLElement,
  range: Range,
): Element | null {
  const startTable = ancestorTableOf(hostElementOf(range.startContainer));
  const endTable = ancestorTableOf(hostElementOf(range.endContainer));
  if (startTable == null || startTable !== endTable) {
    return null;
  }
  return startTable === target || target.contains(startTable) ? startTable : null;
}

/** Grid cells the selection range meets (collapsed caret included). */
function selectedGridCells(
  grid: RichTableGrid,
  range: Range,
): RichTableGridCell[] {
  return grid.cells.filter((entry) => rangeIntersectsNode(range, entry.cell));
}

/**
 * Merge the cells the selection spans inside the innermost table (#9874,
 * parent #8960; {@code table-merge-cells} parity). Span-aware: the selected
 * cells must tile a complete rectangle in the logical grid of a single row
 * group, so partial or ragged selections refuse untouched (TipTap's
 * rectangular merge). The top-left logical cell becomes the merged cell,
 * carrying the rectangle's {@code colspan}/{@code rowspan}; the other cells'
 * content moves into it row-major (separated by {@code <br>}) so nothing is
 * lost, and rows fully emptied by the merge are removed unless another
 * (non-selected) rowspan still covers them — the anchor's rowspan clamps to
 * the rows that remain. Refuses ({@code false}, markup untouched) outside a
 * table, on a single-cell selection, across tables, or when the selection is
 * not a complete rectangle. The caret lands in the merged cell and the
 * region is sanitized in place.
 */
export function mergeRichTableCells(target: HTMLElement): boolean {
  const range = captureRichSelection(target);
  if (range == null) {
    return false;
  }
  const table = selectionTableForCells(target, range);
  if (table == null) {
    return false;
  }
  const grid = buildRichTableGrid(table);
  const selected = selectedGridCells(grid, range);
  if (selected.length < 2) {
    return false;
  }
  const selectedSet = new Set(selected.map((entry) => entry.cell));
  let minRow = Number.POSITIVE_INFINITY;
  let maxRow = -1;
  let minCol = Number.POSITIVE_INFINITY;
  let maxCol = -1;
  for (const entry of selected) {
    minRow = Math.min(minRow, entry.rowIndex);
    maxRow = Math.max(maxRow, entry.rowIndex + entry.rowSpan - 1);
    minCol = Math.min(minCol, entry.colIndex);
    maxCol = Math.max(maxCol, entry.colIndex + entry.colSpan - 1);
  }
  // A merged cell cannot represent a rectangle past HTML's span ceilings
  // (a browser would clamp it on reload); refuse instead of writing a
  // colspan/rowspan the round-trip would silently change.
  if (
    maxCol - minCol + 1 > MAX_TABLE_COLSPAN ||
    maxRow - minRow + 1 > MAX_TABLE_ROWSPAN
  ) {
    return false;
  }
  const anchor = grid.at(minRow, minCol);
  if (anchor == null || !selectedSet.has(anchor.cell)) {
    return false;
  }
  // The rectangle must stay inside one row group (rowspan cannot cross
  // thead/tbody/tfoot) and every logical slot in it must be one of the
  // selected cells; a slot owned by a non-selected cell refuses untouched.
  const anchorGroup = grid.rows[minRow]?.parentElement;
  for (let row = minRow; row <= maxRow; row += 1) {
    if (grid.rows[row]?.parentElement !== anchorGroup) {
      return false;
    }
    for (let col = minCol; col <= maxCol; col += 1) {
      const slot = grid.at(row, col);
      if (slot == null || !selectedSet.has(slot.cell)) {
        return false;
      }
    }
  }
  const doc = target.ownerDocument;
  const others = selected
    .filter((entry) => entry !== anchor)
    .sort((a, b) => a.rowIndex - b.rowIndex || a.colIndex - b.colIndex);
  for (const other of others) {
    if (richTableCellHasContent(other.cell)) {
      if (richTableCellHasContent(anchor.cell)) {
        anchor.cell.appendChild(doc.createElement("br"));
      }
      while (other.cell.firstChild != null) {
        anchor.cell.appendChild(other.cell.firstChild);
      }
    }
    other.cell.remove();
  }
  const colSpan = maxCol - minCol + 1;
  const desiredRowSpan = maxRow - minRow + 1;
  if (colSpan > 1) {
    anchor.cell.setAttribute("colspan", String(colSpan));
  } else {
    anchor.cell.removeAttribute("colspan");
  }
  // Empty rows inside the rectangle collapse into the merge; a row another
  // (non-selected) rowspan still reaches into stays as an empty row so that
  // span keeps its height. The anchor shrinks by the removed rows.
  let removedRows = 0;
  for (let row = minRow; row <= maxRow; row += 1) {
    const rowEl = grid.rows[row];
    if (rowEl === anchor.row || rowEl.parentNode == null) {
      continue;
    }
    if ([...rowEl.children].some(isTableCellElement)) {
      continue;
    }
    const rowStillSpanned = grid.cells.some(
      (entry) =>
        !selectedSet.has(entry.cell) &&
        entry.rowIndex < row &&
        row < entry.rowIndex + entry.rowSpan,
    );
    if (rowStillSpanned) {
      continue;
    }
    rowEl.remove();
    removedRows += 1;
  }
  const rowSpan = Math.max(1, desiredRowSpan - removedRows);
  if (rowSpan > 1) {
    anchor.cell.setAttribute("rowspan", String(rowSpan));
  } else {
    anchor.cell.removeAttribute("rowspan");
  }
  sanitizeRichDom(target);
  placeCaretInCell(target, anchor.cell);
  return true;
}

/**
 * Split the caret's spanned cell back into single grid cells (#9874, parent
 * #8960; {@code table-split-cell} parity). Span-aware: the anchor keeps its
 * content with the span attributes removed, the same row gains empty sibling
 * cells to its right (mirroring the anchor's tag and {@code scope}), and
 * each row the anchor spanned gains the split cells at their logical column
 * position — before the row's next logical cell, or at the row end — so
 * existing rowspans from above keep their alignment. The logical table width
 * is unchanged, so {@code <colgroup>} definitions stay in sync. Refuses
 * ({@code false}, markup untouched) outside a table or when the caret cell
 * does not span. Always sanitizes the region.
 */
export function splitRichTableCell(target: HTMLElement): boolean {
  const context = caretTableContext(target);
  if (context == null) {
    return false;
  }
  const grid = buildRichTableGrid(context.table);
  const anchor = grid.find(context.cell);
  if (anchor == null) {
    return false;
  }
  // Normalize explicit span attributes even when their effective span is
  // one (rowspan="0" in a group's last row, rowspan>1 in a one-row group):
  // the #9845 structural-edit guard still sees the raw attribute as a
  // merged cell, so Split is the path that clears it.
  const rawColSpan = readTableCellSpan(anchor.cell, "colspan");
  const rawRowSpan = readTableCellSpan(anchor.cell, "rowspan");
  const declaredColSpan = rawColSpan != null && rawColSpan > 1;
  const declaredRowSpan =
    rawRowSpan === 0 || (rawRowSpan != null && rawRowSpan > 1);
  if (!declaredColSpan && !declaredRowSpan) {
    return false;
  }
  const doc = target.ownerDocument;
  const buildCell = (): Element => cloneRichTableCell(doc, anchor.cell);
  if (anchor.colSpan > 1) {
    let reference: Element = anchor.cell;
    for (let col = 1; col < anchor.colSpan; col += 1) {
      const sibling = buildCell();
      reference.parentNode?.insertBefore(sibling, reference.nextSibling);
      reference = sibling;
    }
  }
  for (
    let rowIndex = anchor.rowIndex + 1;
    rowIndex < anchor.rowIndex + anchor.rowSpan;
    rowIndex += 1
  ) {
    const row = grid.rows[rowIndex];
    if (row == null) {
      continue;
    }
    const following = grid.cells
      .filter((entry) => entry.row === row && entry.colIndex >= anchor.colIndex + anchor.colSpan)
      .sort((a, b) => a.colIndex - b.colIndex)[0];
    const reference: Node | null = following != null ? following.cell : null;
    for (let col = 0; col < anchor.colSpan; col += 1) {
      const cell = buildCell();
      if (reference != null) {
        row.insertBefore(cell, reference);
      } else {
        row.appendChild(cell);
      }
    }
  }
  anchor.cell.removeAttribute("colspan");
  anchor.cell.removeAttribute("rowspan");
  sanitizeRichDom(target);
  return true;
}

/** Direct {@code <caption>} child of {@code table}, or null. */
function directTableCaption(table: Element): Element | null {
  for (const child of [...table.children]) {
    if (child.tagName === "CAPTION") {
      return child;
    }
  }
  return null;
}

/**
 * Innermost table the selection's start endpoint belongs to, including
 * anchors outside a cell (a caption, a row/tbody boundary, the table
 * element itself). The caption commands resolve the table this way so a
 * caret inside an existing {@code <caption>} — where {@code inTable} is
 * true but {@link caretTableContext} finds no TD/TR — still edits or
 * removes that caption instead of silently failing.
 */
function selectionCaptionTable(target: HTMLElement): Element | null {
  const range = captureRichSelection(target);
  if (range == null) {
    return null;
  }
  const table = ancestorTableOf(hostElementOf(range.startContainer));
  if (table == null) {
    return null;
  }
  return table === target || target.contains(table) ? table : null;
}

/**
 * Set, replace, or remove the caption of the innermost table owning the
 * caret (#9874, parent #8960; {@code table-caption} parity). The caption is a
 * plain-text direct {@code <caption>} child placed first in the table (valid
 * HTML, ahead of any {@code <colgroup>}/{@code <tbody>}), so it round-trips
 * through save/reload and survives {@link sanitizeRichDom}; an empty value
 * removes the caption (link/caption empty-removes contract). Refuses
 * ({@code false}, markup untouched) outside a table, when removing a caption
 * the table does not have, or when the value is unchanged.
 */
export function setRichTableCaption(
  target: HTMLElement,
  caption: string,
): boolean {
  const table = selectionCaptionTable(target);
  if (table == null) {
    return false;
  }
  const existing = directTableCaption(table);
  const next = (caption ?? "").trim();
  if (next.length === 0) {
    if (existing == null) {
      return false;
    }
    existing.remove();
    sanitizeRichDom(target);
    return true;
  }
  if (existing != null) {
    if ((existing.textContent ?? "") === next) {
      return false;
    }
    existing.textContent = next;
  } else {
    const captionEl = target.ownerDocument.createElement("caption");
    captionEl.textContent = next;
    table.insertBefore(captionEl, table.firstChild);
  }
  sanitizeRichDom(target);
  return true;
}

/**
 * Caption text of the innermost table owning the caret: the empty string
 * when the table has no caption, or {@code null} when no caret sits in a
 * table (a caret inside the caption itself resolves its table).
 */
export function richTableCaption(target: HTMLElement): string | null {
  const table = selectionCaptionTable(target);
  if (table == null) {
    return null;
  }
  return directTableCaption(table)?.textContent ?? "";
}

/**
 * True when the selection/caret sits in (or spans into) a table; without a
 * selection, true when the region carries any table — the whole-region
 * fallback {@link richInlineState} already uses for bold/linked (#9845).
 */
function selectionInTable(target: HTMLElement): boolean {
  if (caretTableContext(target) != null) {
    return true;
  }
  const range = captureRichSelection(target);
  if (range == null) {
    return target.querySelector("table") != null;
  }
  return [...target.querySelectorAll("table")].some((table) =>
    rangeIntersectsNode(range, table),
  );
}

/** The offered format tag for a block element, or null when not offered. */
function formatBlockTagOf(el: Element | null): RichBlockTag | null {
  if (el == null || !ALLOWED_BLOCK_FORMATS.has(el.tagName)) {
    return null;
  }
  return el.tagName as RichBlockTag;
}

/** First offered format block in the region; Paragraph when none. */
function firstFormatBlockTag(target: HTMLElement): RichBlockTag {
  const first = affectedFormatBlocks(target, null)[0] ?? null;
  return formatBlockTagOf(first) ?? "P";
}

/** True when the range meets any anchor in the region. */
function selectionIntersectsLink(
  target: HTMLElement,
  range: Range,
): boolean {
  return [...target.querySelectorAll("a")].some((anchor) =>
    rangeIntersectsNode(range, anchor),
  );
}

/**
 * True when walking from the host element up to (but not past) the region
 * crosses a blockquote.
 */
function hostInsideBlockquote(
  host: Element | null,
  target: HTMLElement,
): boolean {
  let el = host;
  while (el != null && el !== target) {
    if (el.tagName === "BLOCKQUOTE") {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/** Block/link slice of the pressed-state snapshot. */
interface SelectionBlockState {
  blockFormat: RichBlockTag;
  blockquote: boolean;
  linked: boolean;
}

/**
 * Block/link state for the current selection. Without a selection the
 * region falls back to the first format block / any quote / any anchor.
 * With a selection the caret's host element and nearest block decide. A
 * non-offered heading (H1/H5/H6) or non-format block reports the default
 * Paragraph until the author picks a format. When the caret is anchored
 * AT the region element (selection collapsed there by a retag) the state
 * reports whole-region signals instead, mirroring the no-selection
 * fallback — the ancestor walks cannot see past the region anchor. A
 * bare-text caret anchors at its text node instead and keeps the computed
 * defaults (never whole-region, #9665 review).
 */
function selectionBlockState(
  target: HTMLElement,
  hasTag: (tag: string) => boolean,
): SelectionBlockState {
  const range = captureRichSelection(target);
  if (range == null) {
    return {
      blockFormat: firstFormatBlockTag(target),
      blockquote: hasTag("blockquote"),
      linked: hasTag("a"),
    };
  }
  const state: SelectionBlockState = {
    blockFormat: "P",
    blockquote: hostInsideBlockquote(
      hostElementOf(range.startContainer),
      target,
    ),
    linked: selectionIntersectsLink(target, range),
  };
  const nearest = nearestBlockAncestor(target, range.startContainer);
  const nearestTag = formatBlockTagOf(nearest);
  if (nearestTag != null) {
    state.blockFormat = nearestTag;
    return state;
  }
  if (nearest == null && range.startContainer === target) {
    state.blockquote = hasTag("blockquote");
    state.linked = hasTag("a");
    state.blockFormat = firstFormatBlockTag(target);
  }
  return state;
}

/**
 * Pressed-state snapshot for toolbar buttons. Realm-safe tag checks.
 * Block/link state follows the selection caret when one lives in the
 * region (the state shown while editing); without a selection it falls
 * back to the first format block / any quote / any anchor in the region.
 */
export function richInlineState(target: HTMLElement): RichInlineState {
  const has = (tag: string): boolean => target.querySelector(tag) != null;
  const block = selectionBlockState(target, has);
  return {
    bold: has("strong") || has("b"),
    italic: has("em") || has("i"),
    underline: has("u"),
    strikethrough: has("s") || has("strike"),
    subscript: has("sub"),
    superscript: has("sup"),
    inTable: selectionInTable(target),
    bullet: has("ul"),
    numbered: has("ol"),
    blockFormat: block.blockFormat,
    blockquote: block.blockquote,
    linked: block.linked,
    align: selectionAlign(target),
    inlineCode: [...target.querySelectorAll("code")].some((code) => {
      let el: Element | null = code.parentElement;
      while (el != null && el !== target) {
        if (el.tagName === "PRE") {
          return false;
        }
        el = el.parentElement;
      }
      return true;
    }),
    codeBlock: has("pre"),
  };
}


/**
 * Percussion insertions for the Active Assembly inline toolbar (#9846,
 * parent #8960): raw HTML fragments, global-variable markers, and inline
 * template/variant links — the plain-contenteditable counterparts of the
 * Content Editor TipTap plugin bar ({@code rxinserthtml},
 * {@code percglobalvariables}, {@code rxinline}). Every insertion
 * reuses the shared TipTap stored-markup builders, parses through an
 * inert template with {@link sanitizeRichHtml}'s stripping contract
 * (scripts, styles, frames, inline event handlers, and unsafe URL
 * schemes are dropped before the nodes touch the live region), and
 * finishes with {@link sanitizeRichDom}.
 */

/** Inline template/variant insert reference (#9846). */
export interface RichInlineTemplateRef {
  /** Template/site path the stored anchor points at. */
  path: string;
  /** Visible link text (falls back to the path). */
  text?: string;
  /** Managed item id when the path came from a picked CMS item. */
  dependentId?: string;
  /** Snippet-template variant id paired with the managed item. */
  dependentVariantId?: string;
  /** Repository path of the managed target. */
  jcrPath?: string;
}

/** Parse a fragment in an inert template and strip unsafe markup in place. */
function sanitizeRichFragment(fragment: string, doc: Document): DocumentFragment {
  const template = doc.createElement("template");
  template.innerHTML = fragment ?? "";
  stripUnsafeMarkup(template.content);
  return template.content;
}

/**
 * HTML block-level elements a raw fragment can carry (broader than the
 * toolbar retag set {@link BLOCK_TAGS}: figure/aside/main/nav and friends
 * are still block containers whose insertion must split a leaf paragraph
 * and refuse a phrasing-only host so a reparse cannot strand trailing text).
 */
const FRAGMENT_BLOCK_TAGS = new Set<string>([
  ...BLOCK_TAGS,
  "ADDRESS",
  "ASIDE",
  "CAPTION",
  "DD",
  "DETAILS",
  "DIALOG",
  "DL",
  "DT",
  "FIELDSET",
  "FIGCAPTION",
  "FIGURE",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "HGROUP",
  "HR",
  "MAIN",
  "NAV",
  "PRE",
  "TBODY",
  "TFOOT",
  "THEAD",
]);

/**
 * True when any node of the fragment — top-level or nested (e.g. a block
 * card inside an anchor) — is a block container.
 */
function nodesContainBlock(nodes: Node[]): boolean {
  return nodes.some((node) => {
    if (node.nodeType !== 1) {
      return false;
    }
    const el = node as Element;
    if (FRAGMENT_BLOCK_TAGS.has(el.tagName)) {
      return true;
    }
    return [...el.querySelectorAll("*")].some((child) =>
      FRAGMENT_BLOCK_TAGS.has(child.tagName),
    );
  });
}

/** True when any node of the fragment is (or contains) an anchor. */
function nodesContainAnchor(nodes: Node[]): boolean {
  return nodes.some((node) => {
    if (node.nodeType !== 1) {
      return false;
    }
    const el = node as Element;
    return el.tagName === "A" || el.querySelector("a") != null;
  });
}

/**
 * True when {@code node} sits inside an anchor — including the region host
 * itself or an enclosing anchor around the field (an assembled HTML field
 * can map onto an {@code <a>} or a span inside one).
 */
function nodeInsideAnchor(node: Node): boolean {
  let el = hostElementOf(node);
  while (el != null) {
    if (el.tagName === "A") {
      return true;
    }
    el = el.parentElement;
  }
  return false;
}

/**
 * True when either selection endpoint sits inside an existing anchor —
 * inserting another anchor there would nest invalid HTML.
 */
function selectionInsideAnchor(range: Range): boolean {
  return (
    nodeInsideAnchor(range.startContainer) ||
    nodeInsideAnchor(range.endContainer)
  );
}

/** Collapse the region selection to just after {@code node}. */
function placeCaretAfter(target: HTMLElement, node: Node): void {
  try {
    const doc = target.ownerDocument;
    const caret = doc.createRange();
    caret.setStartAfter(node);
    caret.collapse(true);
    const selection = doc.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(caret);
  } catch {
    // The live selection stays wherever the browser left it.
  }
}

/** Append nodes at the region end (no selection inside the region). */
function appendRichNodes(
  target: HTMLElement,
  doc: Document,
  nodes: Node[],
): void {
  const fragment = doc.createDocumentFragment();
  for (const node of nodes) {
    fragment.appendChild(node);
  }
  target.appendChild(fragment);
}

/** Insert nodes at the live range; false when the range refuses/throws. */
function insertRichNodesAtRange(
  target: HTMLElement,
  doc: Document,
  range: Range,
  nodes: Node[],
  blockContent: boolean,
): boolean {
  try {
    range.deleteContents();
    const fragment = doc.createDocumentFragment();
    for (const node of nodes) {
      fragment.appendChild(node);
    }
    if (blockContent) {
      return insertNodeSplittingBlock(target, doc, range, fragment);
    }
    range.insertNode(fragment);
    return true;
  } catch {
    return false;
  }
}

/** True when the selection context refuses these nodes (markup untouched). */
function insertContextRefused(
  target: HTMLElement,
  range: Range,
  nodes: Node[],
): boolean {
  // A cross-cell selection or a table-structure anchor would collapse
  // deleteContents() into the row, stranding any insertion (inline or
  // block) outside its cell after reparse — refuse before deleting.
  if (selectionCannotHostBlockInsert(target, range)) {
    return true;
  }
  // Anchors cannot nest: refuse rather than split an existing link.
  return nodesContainAnchor(nodes) && selectionInsideAnchor(range);
}

/**
 * Insert sanitized nodes at the live caret (replacing any selection) or at
 * the region end when no selection lives in the region. Block-level nodes
 * split the caret's leaf format block exactly like the table/rule inserts,
 * and refuse (leaving the markup untouched) when the selection cannot host
 * a block insert. The caret lands after the inserted nodes.
 */
function insertSanitizedRichNodes(
  target: HTMLElement,
  nodes: Node[],
): boolean {
  if (nodes.length === 0) {
    return false;
  }
  const doc = target.ownerDocument;
  const blockContent = nodesContainBlock(nodes);
  if (blockContent && targetCannotHostBlockInsert(target)) {
    return false;
  }
  const range = captureRichSelection(target);
  if (range != null && insertContextRefused(target, range, nodes)) {
    return false;
  }
  const last = nodes[nodes.length - 1];
  const inserted =
    range != null &&
    insertRichNodesAtRange(target, doc, range, nodes, blockContent);
  if (!inserted) {
    appendRichNodes(target, doc, nodes);
  }
  sanitizeRichDom(target);
  if (last.parentNode != null) {
    placeCaretAfter(target, last);
  } else {
    caretAtRegionEnd(target);
  }
  return true;
}

/**
 * Insert a raw HTML fragment at the caret/selection (or region end). The
 * fragment is sanitized first — script/style/frame elements, inline event
 * handlers, and {@code javascript:}/{@code data:}/{@code vbscript:} URLs
 * never enter the region. False (markup untouched) for a blank fragment or
 * one whose every node was unsafe.
 */
export function insertRichHtmlFragment(
  target: HTMLElement,
  fragment: string,
): boolean {
  const markup = (fragment ?? "").trim();
  if (!markup) {
    return false;
  }
  const content = sanitizeRichFragment(markup, target.ownerDocument);
  const nodes = [...content.childNodes];
  return insertSanitizedRichNodes(target, nodes);
}

/**
 * Insert the stored Percussion global-variable marker
 * ({@code span.perc-global-variable-marker}) for {@code name}/{@code value}
 * at the caret/selection (or region end), reusing the Content Editor
 * builder. False (markup untouched) when the name is blank.
 */
export function insertRichGlobalVariable(
  target: HTMLElement,
  name: string,
  value: string,
): boolean {
  const variable = (name ?? "").trim();
  if (!variable) {
    return false;
  }
  const content = sanitizeRichFragment(
    buildGlobalVariableHtml(variable, value ?? ""),
    target.ownerDocument,
  );
  return insertSanitizedRichNodes(target, [...content.childNodes]);
}

/**
 * Insert an inline template/variant link at the caret/selection (or region
 * end), reusing the Content Editor inline-link builder with the inline
 * variant slot ({@code 105}) and {@code inlinetype="rxvariant"} the server
 * assembly relationship keys on. Both relationship ids are required
 * ({@code PSInlineLinkField.processInlineLink} throws on a variant anchor
 * missing {@code sys_dependentid} or {@code sys_dependentvariantid}), so a
 * blank/unresolved reference — or an unsafe address ({@code javascript:},
 * {@code data:}, …) — refuses (markup untouched).
 */
export function insertRichInlineTemplate(
  target: HTMLElement,
  ref: RichInlineTemplateRef,
): boolean {
  const path = (ref?.path ?? "").trim();
  const dependentId = (ref?.dependentId ?? "").trim();
  const dependentVariantId = (ref?.dependentVariantId ?? "").trim();
  if (!path || !isSafeRichUrl(path)) {
    return false;
  }
  if (!dependentId || !dependentVariantId) {
    return false;
  }
  const label = (ref.text ?? "").trim() || path;
  const html = buildPercInlineLinkHtml({
    href: path,
    text: label,
    slot: PERC_DEFAULT_VARIANT_SLOT,
    inlineType: PERC_INLINE_TYPE_TEMPLATE,
    selectedText: label,
    dependentId,
    dependentVariantId,
    jcrPath: ref.jcrPath,
  });
  const content = sanitizeRichFragment(html, target.ownerDocument);
  return insertSanitizedRichNodes(target, [...content.childNodes]);
}
