/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 *
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

/**
 * Paste-from-Word/spreadsheet sanitation for the #5622 table-paste slice
 * (#7395; list rebuild #5831).
 *
 * <p>Ports the {@code paste_word_valid_elements} contract from
 * {@code rx_default_config.json}
 * ({@code b,strong,i,em,h1,h2,u,p,ol,ul,li,a[href],table,tr,td,th,style}, plus
 * {@code paste_data_images}): pasted Microsoft Word/Office HTML is reduced
 * to content the editor schema persists, and everything Word-specific
 * (namespaced {@code o:}/{@code w:}/{@code m:}/{@code v:}/{@code x:} markup,
 * {@code mso-*} classes and styles, conditional comments, {@code <style>} /
 * {@code <xml>} metadata blocks) is dropped. Word list paragraphs
 * ({@code MsoListParagraph}, the {@code mso-list} style) are rebuilt into
 * real {@code <ul>}/{@code <ol>} items — like the TinyMCE paste filter —
 * with {@code mso-list} levels nested and ordered markers ({@code 1.},
 * {@code a)}) landing in {@code <ol>}.</p>
 *
 * <p>Tables paste as real TipTap tables: {@code table}/{@code tr} structure
 * is kept, header cells ({@code th}, including {@code thead} data cells the
 * source marks as header rows) stay {@code th} so the header row survives,
 * and {@code colspan}/{@code rowspan} survive when they are positive
 * integers (anything else is dropped, never trusted). Section wrappers
 * ({@code thead}/{@code tbody}/{@code tfoot}) and column groups
 * carry no stored attributes and unwrap in place, while top-level captions
 * normalize to a single leading {@code <caption>} so they parse as real
 * table captions (#7448); nested-table captions hoist to a paragraph ahead
 * of their table so the nested flattening below cannot drop them. Nested
 * tables cannot be represented in
 * the TipTap table schema, so each one is flattened to its cell texts
 * behind an explicit {@code [Nested table]} marker paragraph — a named
 * fallback, never silent data loss.</p>
 *
 * <p>The sanitizer only rewrites HTML that smells like a Word/Office paste
 * (Office namespace, {@code mso-} markers, or {@code Mso*} classes).
 * Ordinary clipboard HTML — including copy/paste inside the editor itself
 * and clean spreadsheet (Google Sheets-style {@code <table>}) markup —
 * passes through byte-identical so intra-editor fidelity never regresses;
 * spreadsheet tables still land as real TipTap tables because the editor
 * schema parses plain {@code table}/{@code th}/{@code td} natively.</p>
 */

/**
 * Window key publishing the Word-paste capability of the served SPA bundle
 * (#5945). The live re-probe of the Word-list rebuild failed only because
 * the QA cell served a bundle built before the rebuild landed (#5933):
 * {@code transformPastedHTML} wiring and the base sanitizer were present,
 * the list rebuild was not. Specs read this marker fail-fast instead of
 * misreporting a stale bundle as a paste-path regression.
 */
export const TIPTAP_WORD_PASTE_WINDOW_KEY = "__PERC_TIPTAP_WORD_PASTE__";

/**
 * Capability payload for {@link TIPTAP_WORD_PASTE_WINDOW_KEY}.
 * {@code lists} is true when pasted Word list paragraphs
 * ({@code MsoListParagraph} / {@code mso-list}) are rebuilt into real
 * {@code <ul>}/{@code <ol>} items by {@link sanitizeWordPastedHtml}, and
 * {@code tables} is true when pasted Word/spreadsheet tables land as real
 * TipTap tables (header rows kept, merged cells kept, nested tables
 * flattened behind a named marker) by the same entry point.
 */
export interface TipTapWordPasteCapability {
  lists: boolean;
  tables: boolean;
}

/**
 * Publish the Word-paste capability marker on a global scope (browsers:
 * {@code globalThis}). Never throws; returns false when there is no
 * usable scope (SSR / non-browser). Called once at module load so marker
 * presence proves the served bundle contains the list rebuild.
 *
 * @param scope global scope to mark; defaults to {@code globalThis}.
 * @returns true when the marker was published.
 */
export function markTipTapWordPasteCapable(scope: unknown = globalThis): boolean {
  try {
    const target = scope as Record<string, unknown> | null | undefined;
    if (
      target === null ||
      target === undefined ||
      (typeof target !== "object" && typeof target !== "function")
    ) {
      return false;
    }
    const capability: TipTapWordPasteCapability = { lists: true, tables: true };
    target[TIPTAP_WORD_PASTE_WINDOW_KEY] = capability;
    return true;
  } catch {
    return false;
  }
}

markTipTapWordPasteCapable();

/** Tags Word content may keep (element allowlist, local names). */
const KEPT_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "h1",
  "h2",
  "u",
  "p",
  "ol",
  "ul",
  "li",
  "a",
  "table",
  "caption",
  "tr",
  "td",
  "th",
  "img",
  "br",
]);

/**
 * Elements dropped with their entire subtree (metadata, never content).
 * {@code style} is dropped rather than kept: the paste contract names the
 * element, but Word style blocks only feed classes the sanitizer strips, and
 * the editor schema drops them on parse either way.
 */
const DROPPED_SUBTREE_TAGS = new Set(["style", "xml", "script", "meta", "link"]);

/** Office/metadata namespace prefixes Word and Excel emit (local name kept or dropped). */
const OFFICE_PREFIXES = new Set(["o", "w", "m", "v", "x", "st1", "st2"]);

function localName(tag: string): string {
  const lower = tag.toLowerCase();
  const colon = lower.lastIndexOf(":");
  return colon >= 0 ? lower.slice(colon + 1) : lower;
}

function namespacePrefix(tag: string): string | null {
  const lower = tag.toLowerCase();
  const colon = lower.indexOf(":");
  return colon > 0 ? lower.slice(0, colon) : null;
}

/** True when the pasted HTML carries Word/Office markers. */
export function looksLikeWordHtml(html: string): boolean {
  if (!html) {
    return false;
  }
  return (
    /schemas-microsoft-com:office/i.test(html) ||
    /<\s*o:p[\s>]/i.test(html) ||
    /\bmso-[a-z-]+\s*:/i.test(html) ||
    /class\s*=\s*["'][^"']*\bMso\w*/.test(html)
  );
}

/**
 * Reduce a Word/Office HTML paste to the paste-contract allowlist.
 *
 * <p>Non-Word HTML is returned unchanged. Attribute policy: {@code a} keeps
 * {@code href} only, {@code img} keeps {@code src}/{@code alt} only (ported
 * {@code paste_data_images}, data: URLs included), {@code td}/{@code th}
 * keep {@code colspan}/{@code rowspan} only, and every element keeps only a
 * {@code text-align} declaration from inline styles (the one alignment form
 * the editor schema persists). All other attributes — classes, ids, lang,
 * event handlers, and every {@code mso-*} style — are dropped.</p>
 *
 * @param html raw pasted HTML (may be a full Word document).
 * @returns sanitized HTML, or the input unchanged when it is not Word HTML.
 */
export function sanitizeWordPastedHtml(html: string): string {
  if (!html || !looksLikeWordHtml(html)) {
    return html;
  }
  const doc = new DOMParser().parseFromString(html, "text/html");
  const body = doc.body;
  if (!body) {
    return "";
  }
  rebuildWordLists(body);
  preparePasteTables(body);
  sanitizeNode(body);
  // Flatten after the allowlist pass: wrappers the sanitizer unwraps
  // (div, span, sections) are already gone, so per-cell paragraph grouping
  // below cannot be merged away by a later unwrap.
  flattenNestedTables(body);
  wrapMixedCellText(body);
  return body.innerHTML;
}

/**
 * Word list paragraph ({@code MsoListParagraph} / {@code mso-list} style)
 * seen as a body-level run, with its marker stripped and content kept.
 */
interface WordListItem {
  paragraph: HTMLElement;
  level: number;
  ordered: boolean;
  content: ChildNode[];
}

/** Bullet glyphs Word emits for unordered list paragraphs. */
const WORD_BULLETS = "·•◦○●■□▪▫►‣⁃–—*o§v";

/** True for a plain (unprefixed) {@code <p>} carrying Word list markers. */
function wordListItemInfo(p: HTMLElement): { level: number; ordered: boolean } | null {
  if (localName(p.tagName) !== "p" || namespacePrefix(p.tagName) !== null) {
    return null;
  }
  const cls = p.getAttribute("class") ?? "";
  const style = p.getAttribute("style") ?? "";
  const isListParagraph =
    /(^|\s)MsoListParagraph(\s|$)/i.test(cls) || /mso-list\s*:/i.test(style);
  if (!isListParagraph) {
    return null;
  }
  const levelMatch = /mso-list\s*:[^;]*?\blevel\s*0*([1-9]\d*)/i.exec(style);
  const level = levelMatch ? Math.min(Number(levelMatch[1]), 9) : 1;
  return { level, ordered: isOrderedWordListItem(p) };
}

/**
 * Ordered when the leading marker reads like {@code 1.} / {@code a)} /
 * {@code iv.}; anything else (Symbol bullets, {@code ·}, no marker) is an
 * unordered item, matching the TinyMCE paste filter default.
 */
function isOrderedWordListItem(p: HTMLElement): boolean {
  const marker = readWordListMarker(p);
  return marker !== null && marker.ordered;
}

/** Leading marker text of a list paragraph, without surrounding spacing. */
function readWordListMarker(
  p: HTMLElement,
): { ordered: boolean; node: ChildNode; element: boolean } | null {
  let node: ChildNode | null = p.firstChild;
  while (
    node !== null &&
    (node.nodeType === Node.COMMENT_NODE ||
      (node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === ""))
  ) {
    node = node.nextSibling;
  }
  if (node === null) {
    return null;
  }
  if (node.nodeType === Node.ELEMENT_NODE) {
    const tag = localName((node as HTMLElement).tagName);
    if (tag !== "span" && tag !== "font") {
      return null;
    }
    return classifyWordMarker(node.textContent ?? "", node, true);
  }
  if (node.nodeType === Node.TEXT_NODE) {
    // A bare text marker ("1. Item", "· Item") classifies on its leading
    // token; anything else is content, not a marker.
    const leading = /^[\s\u00a0]*(\S+[.)])[\s\u00a0]+/.exec(node.textContent ?? "");
    if (!leading) {
      return null;
    }
    return classifyWordMarker(leading[1], node, false);
  }
  return null;
}

function classifyWordMarker(
  text: string,
  node: ChildNode,
  element: boolean,
): { ordered: boolean; node: ChildNode; element: boolean } | null {
  const compact = text.replace(/[\s\u00a0]/g, "");
  if (compact === "") {
    return null;
  }
  if (/^[0-9]+[.)]$|^[a-zA-Z][.)]$|^[ivxlcdmIVXLCDM]+[.)]$/.test(compact)) {
    return { ordered: true, node, element };
  }
  const bullets = new RegExp(`^[${escapeRegExp(WORD_BULLETS)}]+$`, "u");
  if (bullets.test(compact)) {
    return { ordered: false, node, element };
  }
  return null;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\-]/g, "\\$&");
}

/** Drop the leading marker so the item keeps only its text and inline markup. */
function stripWordListMarker(p: HTMLElement): void {
  const marker = readWordListMarker(p);
  if (marker === null) {
    return;
  }
  if (marker.element) {
    marker.node.remove();
    trimLeadingSpacing(p);
    return;
  }
  const text = marker.node.textContent ?? "";
  const match = /^([\s\u00a0]*\S+[.)][\s\u00a0]*)/.exec(text);
  marker.node.textContent = match ? text.slice(match[1].length) : text.trimStart();
}

function trimLeadingSpacing(p: HTMLElement): void {
  const first = p.firstChild;
  if (first !== null && first.nodeType === Node.TEXT_NODE) {
    first.textContent = (first.textContent ?? "").trimStart();
  }
}

/**
 * Rebuild body-level runs of Word list paragraphs into real
 * {@code <ul>}/{@code <ol>} lists before the allowlist pass (which keeps
 * {@code ul}/{@code ol}/{@code li} and sanitizes their content like the
 * TinyMCE paste filter). Non-list content splits runs; {@code mso-list}
 * levels nest; a type change at one level starts a sibling list.
 */
function rebuildWordLists(body: HTMLElement): void {
  let node: Element | null = body.firstElementChild;
  let run: HTMLElement[] = [];
  const flush = (): void => {
    if (run.length > 0) {
      replaceWordListRun(run);
      run = [];
    }
  };
  while (node !== null) {
    const next = node.nextElementSibling;
    const info =
      node instanceof HTMLElement ? wordListItemInfo(node) : null;
    if (node instanceof HTMLElement && info !== null) {
      run.push(node);
    } else {
      flush();
    }
    node = next;
  }
  flush();
}

function replaceWordListRun(run: HTMLElement[]): void {
  const doc = run[0].ownerDocument;
  const items: WordListItem[] = run.map((paragraph) => {
    const info = wordListItemInfo(paragraph) ?? { level: 1, ordered: false };
    stripWordListMarker(paragraph);
    const content = Array.from(paragraph.childNodes);
    return { paragraph, level: info.level, ordered: info.ordered, content };
  });
  const fragment = buildWordListLevel(doc, items, 0, items[0].level).fragment;
  run[0].before(fragment);
  for (const paragraph of run) {
    paragraph.remove();
  }
}

function buildWordListLevel(
  doc: Document,
  items: WordListItem[],
  start: number,
  level: number,
): { fragment: DocumentFragment; next: number } {
  const fragment = doc.createDocumentFragment();
  let current: HTMLElement | null = null;
  let currentOrdered: boolean | null = null;
  let lastItem: HTMLElement | null = null;
  let i = start;
  while (i < items.length && items[i].level >= level) {
    const item = items[i];
    if (item.level > level) {
      const nested = buildWordListLevel(doc, items, i, item.level);
      (lastItem ?? fragment).append(nested.fragment);
      i = nested.next;
      continue;
    }
    if (current === null || item.ordered !== currentOrdered) {
      current = doc.createElement(item.ordered ? "ol" : "ul");
      fragment.append(current);
      currentOrdered = item.ordered;
    }
    const listItem = doc.createElement("li");
    for (const child of item.content) {
      listItem.append(child);
    }
    current.append(listItem);
    lastItem = listItem;
    i += 1;
  }
  return { fragment, next: i };
}

/** Named fallback marker for nested tables the TipTap schema cannot represent. */
export const NESTED_TABLE_FALLBACK_MARKER = "[Nested table]";

/**
 * Prepare pasted tables before the allowlist pass so they land as real
 * TipTap tables: {@code thead} data cells promote to {@code th} (the
 * source marks that section as the header row) and captions normalize to a
 * single leading {@code <caption>} (stray text inside {@code table} would
 * otherwise be dropped silently by table parsing, and the schema only
 * accepts the caption as the first child). Nested-table flattening runs
 * after the allowlist pass (see the {@code sanitizeWordPastedHtml}
 * pipeline): wrappers the sanitizer unwraps are already gone, so grouping
 * each nested cell into its own blocks cannot be merged away.
 */
function preparePasteTables(body: HTMLElement): void {
  promoteTheadCells(body);
  keepTableCaptions(body);
}

/**
 * The {@code thead} section marks the header row: rename its data cells to
 * {@code th} so the header survives the paste as a real header row.
 */
function promoteTheadCells(body: HTMLElement): void {
  for (const head of Array.from(body.querySelectorAll("thead"))) {
    for (const cell of Array.from(head.querySelectorAll("td"))) {
      const header = head.ownerDocument.createElement("th");
      for (const attr of Array.from(cell.attributes)) {
        header.setAttribute(attr.name, attr.value);
      }
      while (cell.firstChild) {
        header.appendChild(cell.firstChild);
      }
      cell.replaceWith(header);
    }
  }
}

/**
 * Normalize {@code caption} elements to a single leading caption per
 * top-level table (#7448). The caption slot only accepts plain text as the
 * first child of {@code table}: block wrappers inside the caption unwrap
 * in place, whitespace-only captions drop, and extra captions merge into
 * the first (Word emits at most one, but the merge keeps the path total).
 * Kept in place so the table schema parses them as real captions.
 *
 * <p>Nested-table captions hoist to a paragraph ahead of their table
 * instead: the nested flattening below copies only cell texts, so an
 * in-place nested caption would be silently lost. The hoisted paragraph
 * survives the flattening like any other cell-external text.</p>
 */
function keepTableCaptions(body: HTMLElement): void {
  for (const table of Array.from(body.querySelectorAll("table"))) {
    if (isNestedTable(table)) {
      hoistNestedCaption(table);
      continue;
    }
    const direct = Array.from(table.children).filter(
      (child): child is HTMLElement =>
        child instanceof HTMLElement &&
        child.tagName.toLowerCase() === "caption",
    );
    if (direct.length === 0) {
      continue;
    }
    const [first, ...rest] = direct;
    for (const extra of rest) {
      while (extra.firstChild) {
        first.appendChild(extra.firstChild);
      }
      extra.remove();
    }
    unwrapCaptionBlocks(first);
    if ((first.textContent ?? "").trim().length === 0) {
      first.remove();
      continue;
    }
    if (table.firstChild !== first) {
      table.insertBefore(first, table.firstChild);
    }
  }
}

/** True when the table sits inside another table's cell. */
function isNestedTable(table: HTMLElement): boolean {
  let ancestor = table.parentElement;
  while (ancestor) {
    if (ancestor.tagName.toLowerCase() === "table") {
      return true;
    }
    ancestor = ancestor.parentElement;
  }
  return false;
}

/**
 * Hoist a nested table's caption text to a paragraph ahead of it, so the
 * cell-text flattening below cannot drop it silently.
 */
function hoistNestedCaption(table: HTMLElement): void {
  const caption = Array.from(table.children).find(
    (child): child is HTMLElement =>
      child instanceof HTMLElement && child.tagName.toLowerCase() === "caption",
  );
  if (!caption) {
    return;
  }
  unwrapCaptionBlocks(caption);
  if ((caption.textContent ?? "").trim().length === 0) {
    caption.remove();
    return;
  }
  const paragraph = caption.ownerDocument.createElement("p");
  while (caption.firstChild) {
    paragraph.appendChild(caption.firstChild);
  }
  table.parentNode?.insertBefore(paragraph, table);
  caption.remove();
}

/**
 * Unwrap block wrappers inside a pasted caption: the caption slot keeps
 * inline content only, and dropping a block node would take its text with
 * it.
 */
function unwrapCaptionBlocks(caption: HTMLElement): void {
  for (const child of Array.from(caption.childNodes)) {
    if (
      child.nodeType === Node.ELEMENT_NODE &&
      CELL_BLOCK_TAGS.has((child as HTMLElement).tagName.toLowerCase())
    ) {
      const el = child as HTMLElement;
      while (el.firstChild) {
        caption.insertBefore(el.firstChild, el);
      }
      el.remove();
    }
  }
}

/**
 * Flatten every table nested inside another table to its cell texts behind
 * an explicit marker paragraph. Innermost tables flatten first so
 * multiply-nested markup terminates with no table left inside a cell.
 * Each nested cell is grouped into its own blocks before moving, so
 * flattened cells keep their boundaries in the host cell.
 */
function flattenNestedTables(body: HTMLElement): void {
  let nested = findNestedTable(body);
  while (nested !== null) {
    flattenNestedTable(nested);
    nested = findNestedTable(body);
  }
}

function findNestedTable(body: HTMLElement): HTMLElement | null {
  for (const table of Array.from(body.querySelectorAll("table"))) {
    if (
      table.parentElement?.closest("table") !== null &&
      table.querySelector("table") === null
    ) {
      return table as HTMLElement;
    }
  }
  return null;
}

function flattenNestedTable(table: HTMLElement): void {
  const doc = table.ownerDocument;
  const fragment = doc.createDocumentFragment();
  const marker = doc.createElement("p");
  marker.textContent = NESTED_TABLE_FALLBACK_MARKER;
  fragment.append(marker);
  for (const cell of Array.from(table.querySelectorAll<HTMLElement>("th, td"))) {
    if (cell.closest("table") !== table) {
      continue;
    }
    // Group each cell's content into blocks up front so flattened cells
    // keep their boundaries (one cell never merges into its neighbor).
    paragraphizeInlineRuns(doc, cell);
    for (const child of Array.from(cell.childNodes)) {
      fragment.append(child);
    }
  }
  table.replaceWith(fragment);
}

/** Block-level tags split inline runs when grouping cell text into paragraphs. */
const CELL_BLOCK_TAGS = new Set([
  "p",
  "div",
  "ul",
  "ol",
  "li",
  "table",
  "thead",
  "tbody",
  "tfoot",
  "tr",
  "td",
  "th",
  "caption",
  "blockquote",
  "pre",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "hr",
  "figure",
  "figcaption",
]);

/**
 * Group a container's contiguous inline content (non-blank text runs and
 * inline elements) into paragraphs, splitting only at block boundaries;
 * blank text nodes are dropped and block children are left in place. Keeps
 * a formatted sentence ({@code Hello <b>world</b>!}) in one paragraph
 * instead of shattering it around each text node.
 */
function paragraphizeInlineRuns(doc: Document, container: HTMLElement): void {
  let run: ChildNode[] = [];
  const flush = (before: ChildNode | null): void => {
    // Whitespace separates blocks, not words: drop it only at run edges
    // (beside block content), never between two inline nodes.
    trimRunEdges(run);
    if (run.length === 0) {
      return;
    }
    const paragraph = doc.createElement("p");
    if (before) {
      container.insertBefore(paragraph, before);
    } else {
      container.append(paragraph);
    }
    for (const node of run) {
      paragraph.append(node);
    }
    run = [];
  };
  for (const child of Array.from(container.childNodes)) {
    if (isInlineRunNode(child)) {
      run.push(child);
      continue;
    }
    flush(child);
  }
  flush(null);
}

/** Drop whitespace-only text at both ends of an inline run (block edges). */
function trimRunEdges(run: ChildNode[]): void {
  let first = run[0];
  while (first !== undefined && isBlankTextNode(first)) {
    first.remove();
    run.shift();
    first = run[0];
  }
  let last = run[run.length - 1];
  while (last !== undefined && isBlankTextNode(last)) {
    last.remove();
    run.pop();
    last = run[run.length - 1];
  }
}

/** True for whitespace-only text nodes (dropped between blocks). */
function isBlankTextNode(node: ChildNode): boolean {
  return (
    node.nodeType === Node.TEXT_NODE && (node.textContent ?? "").trim() === ""
  );
}

/** True for text runs and inline elements that belong in a paragraph run. */
function isInlineRunNode(node: ChildNode): boolean {
  if (node.nodeType === Node.TEXT_NODE) {
    return true;
  }
  return (
    node.nodeType === Node.ELEMENT_NODE &&
    !CELL_BLOCK_TAGS.has((node as HTMLElement).tagName.toLowerCase())
  );
}

/**
 * Wrap bare text in cells that also hold element children. Runs after the
 * allowlist pass so Word metadata (already dropped) cannot force spurious
 * wrapping. The editor serializes every cell text run inside a paragraph,
 * so a mixed cell (flattened nested-table text beside its marker
 * paragraph, for example) is wrapped up front and the sanitized output
 * matches the stored form. Single-text cells stay bare: the round-trip
 * normalizer already treats {@code <td>text</td>} and
 * {@code <td><p>text</p></td>} as identical.
 */
function wrapMixedCellText(body: HTMLElement): void {
  const doc = body.ownerDocument;
  for (const cell of Array.from(body.querySelectorAll<HTMLElement>("th, td"))) {
    const hasElement = Array.from(cell.childNodes).some(
      (child) => child.nodeType === Node.ELEMENT_NODE,
    );
    if (!hasElement) {
      continue;
    }
    paragraphizeInlineRuns(doc, cell);
  }
}

function sanitizeNode(parent: ParentNode): void {
  for (const child of Array.from(parent.childNodes)) {
    // A restructured subtree rescans the parent: stop the stale snapshot.
    if (sanitizeChild(parent, child)) {
      return;
    }
  }
}

/**
 * Sanitize one child node. Returns true when the child restructured the
 * parent (unwrap) and the parent was rescanned, so the caller must stop.
 */
function sanitizeChild(parent: ParentNode, child: ChildNode): boolean {
  if (child.nodeType === Node.COMMENT_NODE) {
    // Word conditional comments (supportLists/supportFootnotes) are not content.
    child.remove();
    return false;
  }
  if (child.nodeType !== Node.ELEMENT_NODE) {
    return false;
  }
  const el = child as HTMLElement;
  const local = localName(el.tagName);
  if (DROPPED_SUBTREE_TAGS.has(local)) {
    el.remove();
    return false;
  }
  if (isOfficeElement(el.tagName, local)) {
    return sanitizeOfficeElement(parent, el, local);
  }
  if (!KEPT_TAGS.has(local)) {
    unwrapElement(el);
    // Unwrapped children still need sanitation: rescan the parent.
    sanitizeNode(parent);
    return true;
  }
  sanitizeElement(el, local);
  sanitizeNode(el);
  return false;
}

/**
 * Content-bearing office wrappers (o:p, smart-tag inline wrappers) keep
 * their text; anything else namespaced is metadata.
 */
function sanitizeOfficeElement(parent: ParentNode, el: HTMLElement, local: string): boolean {
  if (local === "p" || local === "a" || isInlineOfficeWrapper(local)) {
    unwrapElement(el);
    sanitizeNode(parent);
    return true;
  }
  el.remove();
  return false;
}

function isOfficeElement(tag: string, local: string): boolean {
  const prefix = namespacePrefix(tag);
  if (prefix !== null && OFFICE_PREFIXES.has(prefix)) {
    return true;
  }
  // Unprefixed but Word-only elements (Word's bookmark anchors, fields).
  return local === "o:p" || local === "w:sdt";
}

function isInlineOfficeWrapper(local: string): boolean {
  return (
    local === "span" ||
    local === "font" ||
    local === "personname" ||
    local === "placename" ||
    local === "country-region" ||
    local === "city" ||
    local === "place"
  );
}

/** Replace an element with its children (content kept, markup dropped). */
function unwrapElement(el: HTMLElement): void {
  const parent = el.parentNode;
  if (!parent) {
    return;
  }
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  el.remove();
}

/**
 * Canonicalize one kept element: drop disallowed attributes, keep only the
 * {@code text-align} style. Header cells ({@code th}, including promoted
 * {@code thead} cells) stay {@code th} so pasted header rows survive.
 */
function sanitizeElement(el: HTMLElement, local: string): void {
  const kept: Array<[string, string]> = [];
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const value = keepAttribute(local, name, attr.value);
    if (value !== null) {
      kept.push([name, value]);
    }
  }
  for (const attr of Array.from(el.attributes)) {
    el.removeAttribute(attr.name);
  }
  for (const [name, value] of kept) {
    el.setAttribute(name, value);
  }
}

/**
 * Attribute policy for kept elements. Returns the kept value or null.
 * {@code text-align} is the only inline style the editor schema persists,
 * so it is the only declaration salvaged from {@code style} attributes.
 */
function keepAttribute(
  local: string,
  name: string,
  value: string,
): string | null {
  if (name === "style") {
    return keepTextAlign(value);
  }
  if (name === "class" || name === "id" || name === "lang") {
    return null;
  }
  if (name.startsWith("on")) {
    return null;
  }
  if (local === "a") {
    return keepLinkAttribute(name, value);
  }
  if (local === "img") {
    return name === "src" || name === "alt" ? value : null;
  }
  if (local === "td" || local === "th") {
    return name === "colspan" || name === "rowspan"
      ? normalizeSpanSize(value)
      : null;
  }
  if (local === "p") {
    return keepParagraphAttribute(name, value);
  }
  return null;
}

function keepLinkAttribute(name: string, value: string): string | null {
  if (name !== "href") {
    return null;
  }
  return isPastedLinkHrefSafe(value) ? value : null;
}

function keepParagraphAttribute(name: string, value: string): string | null {
  if (name !== "align") {
    return null;
  }
  const align = value.trim().toLowerCase();
  if (align === "left" || align === "center" || align === "right" || align === "justify") {
    return `text-align: ${align}`;
  }
  return null;
}

/**
 * Keep only positive-integer merged-cell spans. Word and spreadsheet
 * markup occasionally carries {@code colspan="0"}, empty, or non-numeric
 * spans that table parsing cannot honor: the cells survive, the bogus span
 * does not.
 */
function normalizeSpanSize(value: string): string | null {
  const size = Number.parseInt((value ?? "").trim(), 10);
  return Number.isInteger(size) && size >= 1 ? String(size) : null;
}

function keepTextAlign(style: string): string | null {
  for (const part of style.split(";")) {
    const declaration = part.trim();
    const match = /^text-align\s*:\s*(left|center|right|justify)\s*$/i.exec(declaration);
    if (match) {
      return `text-align: ${match[1].toLowerCase()}`;
    }
  }
  return null;
}

/**
 * Href policy shared by pasted links (and the toolbar link control):
 * block active schemes ({@code javascript:}, {@code data:},
 * {@code vbscript:}) and control characters; everything else — absolute,
 * site-relative, anchor, and mailto — passes through like the TinyMCE
 * link dialog.
 */
export function isPastedLinkHrefSafe(href: string): boolean {
  const trimmed = (href ?? "").trim();
  if (!trimmed) {
    return false;
  }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001F\u007F]/.test(trimmed)) {
    return false;
  }
  return !/^\s*(javascript|data|vbscript)\s*:/i.test(trimmed);
}
