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
 * TipTap ports of the first-party TinyMCE plugins (#5622 slice #5652).
 *
 * <p>{@code PercLink} and {@code PercImage} extend the parity-slice
 * {@code Link}/{@code Image} marks with the CMS inline attributes
 * {@code percadvlink}, {@code percadvimage}, and {@code rxinline} persist
 * ({@code rxinlineslot}, {@code inlinetype}, {@code sys_dependentid},
 * {@code sys_dependentvariantid}, {@code rxselectedtext},
 * {@code data-jcrpath}, plus link {@code title} and image
 * {@code width}/{@code height}). Ordinary links and images serialize exactly
 * as before — CMS attributes render only when set — so the parity corpus
 * stays zero-drift and already-stored inline content round-trips.</p>
 *
 * <p>{@code PercGlobalVariable} is the {@code percglobalvariables} marker:
 * stored as {@code <span class="perc-global-variable-marker" title="NAME">}
 * (the save-time form), parsed from the stored span and from the legacy
 * TinyMCE edit-time {@code <img>} marker. {@code PercMoreLink} is the
 * {@code percmorelink} marker: stored as an empty
 * {@code <span class="perc-blog-more-link">} (self-closed on disk; see
 * {@code preparePercussionHtml}), parsed from the span and the legacy edit
 * {@code <img>}, shown in the editor as an uneditable "More" badge through a
 * node view while serializing back to the bare stored span.</p>
 *
 * <p>{@code PercInlineVariant} and {@code PercBlockVariant} are the stored
 * template-variant wrappers ({@code span.rx_inlinevariant} /
 * {@code div.rx_ephox_inlinevariant}): unlike the classic edit-time span the
 * retired {@code editorinline.js} consumed, the stored wrappers carry the
 * inline-template relationship ({@code rxinlineslot} /
 * {@code inlinetype="rxvariant"} / {@code sys_dependentid}, moved to the
 * block {@code div} by {@code PSSingleValueBuilder}), so the schema keeps
 * them — with their relationship attributes — instead of flattening them.
 * Dropping the wrapper would drop the relationship and
 * {@code PSInlineLinkField} would delete it on save. Publish-time stripping
 * ({@code PSDivTagCleanup}) is unchanged: it applies to the published
 * output, never to the stored edit-time value.</p>
 *
 * <p>MIT TipTap 3 / ProseMirror only; no classic-frame services.</p>
 */

import { Link } from "@tiptap/extension-link";
import { Image } from "@tiptap/extension-image";
import { Node, mergeAttributes } from "@tiptap/core";
import type { CommandProps } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { ViewMutationRecord } from "@tiptap/pm/view";
import { message } from "../../i18n/message";
import { EDITOR_MSG } from "../messages";
import {
  PERC_BLOCK_VARIANT_CLASS,
  PERC_CONTENT_EDITABLE_ATTR,
  PERC_DEPENDENT_ID_ATTR,
  PERC_DEPENDENT_VARIANT_ATTR,
  PERC_GLOBAL_VARIABLE_CLASS,
  PERC_INLINE_SLOT_ATTR,
  PERC_INLINE_TYPE_ATTR,
  PERC_INLINE_VARIANT_CLASS,
  PERC_JCR_PATH_ATTR,
  PERC_MORE_LINK_CLASS,
  PERC_RELATIONSHIP_ATTR,
  PERC_SELECTED_TEXT_ATTR,
  isCsrfTokenOnlyAddressRewrite,
  parseGlobalVariableMarker,
  readGlobalVariableData,
  stripCsrfGuardTokenParam,
} from "./tiptapPercussion";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    percGlobalVariable: {
      insertPercGlobalVariable: (name: string, value: string) => ReturnType;
    };
    percMoreLink: {
      insertPercMoreLink: () => ReturnType;
    };
    percAnchor: {
      insertPercAnchor: (name: string) => ReturnType;
      removePercAnchor: () => ReturnType;
    };
  }
}

/** CMS attribute passthrough: parse when present, omit when empty. */
function percAttribute(name: string): Record<string, unknown> {
  return {
    default: null,
    parseHTML: (el: HTMLElement) => el.getAttribute(name),
    renderHTML: (attrs: Record<string, unknown>) => {
      const value = attrs[name];
      if (typeof value !== "string" || !value) {
        return {};
      }
      return { [name]: value };
    },
  };
}

/**
 * Parity {@code Link} mark plus the CMS inline attributes. Attribute order
 * follows the TinyMCE dialog serialization (slot, type, ids) so stored
 * snapshots compare stable.
 */
export const PercLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Canonicalize the address on parse (#7360): the live cell's CSRFGuard
      // rewrites relative hrefs in the DOM, and editor state must never
      // absorb the transport token (it would persist a session token into
      // stored content). Rendering stays the parent default (state is
      // token-free).
      href: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          stripCsrfGuardTokenParam(element.getAttribute("href")),
      },
      title: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("title"),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs["title"] === "string" && attrs["title"]
            ? { title: attrs["title"] }
            : {},
      },
      [PERC_INLINE_SLOT_ATTR]: percAttribute(PERC_INLINE_SLOT_ATTR),
      [PERC_INLINE_TYPE_ATTR]: percAttribute(PERC_INLINE_TYPE_ATTR),
      [PERC_DEPENDENT_ID_ATTR]: percAttribute(PERC_DEPENDENT_ID_ATTR),
      [PERC_DEPENDENT_VARIANT_ATTR]: percAttribute(PERC_DEPENDENT_VARIANT_ATTR),
      [PERC_RELATIONSHIP_ATTR]: percAttribute(PERC_RELATIONSHIP_ATTR),
      [PERC_SELECTED_TEXT_ATTR]: percAttribute(PERC_SELECTED_TEXT_ATTR),
      [PERC_JCR_PATH_ATTR]: percAttribute(PERC_JCR_PATH_ATTR),
      // Bookmark identity on a real link (#8397): <a href="#x" name="x">
      // keeps its name/id through the round-trip instead of dropping them.
      // Anchor-only <a name> (no href) parses as the percAnchor node below.
      // Values pass the same sanitizeAnchorName allow-list as bookmarks.
      name: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          sanitizeAnchorName(el.getAttribute("name")),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs["name"] === "string" && attrs["name"]
            ? { name: attrs["name"] }
            : {},
      },
      id: {
        default: null,
        parseHTML: (el: HTMLElement) =>
          sanitizeAnchorName(el.getAttribute("id")),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs["id"] === "string" && attrs["id"]
            ? { id: attrs["id"] }
            : {},
      },
    };
  },

  /**
   * External DOM-attribute reconciliation guard (#7360).
   *
   * <p>The live cell's CSRFGuard rewrites relative {@code href}s in place on
   * every anchor the editor (re-)renders. ProseMirror's DOM observer treats
   * each rewrite as an external change: the range is marked dirty and the
   * same state re-renders the anchor again, which the guard rewrites again —
   * a multi-kHz node re-creation storm that wedges the renderer (trusted
   * clicks hang; the inline-link dialog Apply times the Playwright suite
   * out) with no console or server errors. The parser already reuses state
   * attributes for described nodes, so reconciling these rewrites can never
   * converge: the only correct response is to ignore them.</p>
   *
   * <p>This mark view renders the anchor exactly like the default mark
   * serializer and ignores only token-only {@code href} rewrites (no
   * canonical address change). Genuine address changes still take the
   * normal reconciliation path.</p>
   */
  addMarkView() {
    return ({ HTMLAttributes }) => {
      const dom = document.createElement("a");
      for (const [key, value] of Object.entries(HTMLAttributes ?? {})) {
        if (value === null || value === undefined || value === false) {
          continue;
        }
        dom.setAttribute(key, String(value));
      }
      return {
        dom,
        contentDOM: dom,
        ignoreMutation: (mutation: ViewMutationRecord) =>
          isCsrfTokenOnlyAddressRewrite(mutation),
      };
    };
  },

  addCommands() {
    const parentSetLink = this.parent?.().setLink;
    return {
      ...this.parent?.(),
      // Nested-<a> guard (#8397 review): a link range that touches a
      // percAnchor bookmark (starting outside it and spanning across, or
      // starting inside and leaving) would serialize nested anchors.
      // Refuse loudly — the link dialog keeps its error visible, matching
      // its existing silent-drop refusal contract (#7681). Strictly-inside
      // ranges are already excluded by PercAnchor's marks allow-list.
      setLink:
        (attributes: {
          href: string;
          target?: string | null;
          rel?: string | null;
          class?: string | null;
          title?: string | null;
        }) =>
        (props: CommandProps) => {
          const { state } = props;
          const { from, to } = state.selection;
          let touchesAnchor = false;
          state.doc.nodesBetween(from, to, (node: PMNode) => {
            if (node.type.name === "percAnchor") {
              touchesAnchor = true;
            }
          });
          if (touchesAnchor) {
            return false;
          }
          return parentSetLink ? parentSetLink(attributes)(props) : false;
        },
    };
  },
});

/** Parity {@code Image} node plus the CMS inline attributes. */
export const PercImage = Image.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      // Same CSRFGuard canonicalization as the link href (#7360): a
      // tokenized DOM src must parse back to the tokenless state address.
      src: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          stripCsrfGuardTokenParam(element.getAttribute("src")),
      },
      width: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("width"),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs["width"] === "string" && attrs["width"]
            ? { width: attrs["width"] }
            : {},
      },
      height: {
        default: null,
        parseHTML: (el: HTMLElement) => el.getAttribute("height"),
        renderHTML: (attrs: Record<string, unknown>) =>
          typeof attrs["height"] === "string" && attrs["height"]
            ? { height: attrs["height"] }
            : {},
      },
      [PERC_INLINE_SLOT_ATTR]: percAttribute(PERC_INLINE_SLOT_ATTR),
      [PERC_INLINE_TYPE_ATTR]: percAttribute(PERC_INLINE_TYPE_ATTR),
      [PERC_DEPENDENT_ID_ATTR]: percAttribute(PERC_DEPENDENT_ID_ATTR),
      [PERC_DEPENDENT_VARIANT_ATTR]: percAttribute(PERC_DEPENDENT_VARIANT_ATTR),
      [PERC_RELATIONSHIP_ATTR]: percAttribute(PERC_RELATIONSHIP_ATTR),
      [PERC_JCR_PATH_ATTR]: percAttribute(PERC_JCR_PATH_ATTR),
    };
  },
});

/**
 * Global-variable marker node ({@code percglobalvariables} port). Atom and
 * selectable so backspace removes the whole marker; serializes to the stored
 * span form with the resolved value text.
 */
export const PercGlobalVariable = Node.create({
  name: "percGlobalVariable",
  inline: true,
  group: "inline",
  atom: true,
  selectable: true,

  addAttributes() {
    return {
      name: { default: "" },
      value: { default: "" },
    };
  },

  parseHTML() {
    return [
      {
        tag: `span.${PERC_GLOBAL_VARIABLE_CLASS}`,
        getAttrs: (el: HTMLElement | string) => {
          if (typeof el === "string") {
            return false;
          }
          const parsed = parseGlobalVariableMarker(el);
          return parsed ? { name: parsed.name, value: parsed.value } : false;
        },
      },
      {
        tag: `img.${PERC_GLOBAL_VARIABLE_CLASS}`,
        getAttrs: (el: HTMLElement | string) => {
          if (typeof el === "string") {
            return false;
          }
          const name = el.getAttribute("title") ?? "";
          if (!name) {
            return false;
          }
          return { name, value: readGlobalVariableData()?.[name] ?? "" };
        },
      },
    ];
  },

  renderHTML({ node }) {
    const name = String(node.attrs["name"] ?? "");
    const value = String(node.attrs["value"] ?? "");
    return [
      "span",
      mergeAttributes({ class: PERC_GLOBAL_VARIABLE_CLASS, title: name }),
      value,
    ];
  },

  addNodeView() {
    return ({ node }: { node: { attrs: Record<string, unknown> } }) => {
      const name = String(node.attrs["name"] ?? "");
      const dom = document.createElement("span");
      dom.className = PERC_GLOBAL_VARIABLE_CLASS;
      // Edit surface shows the variable name (TinyMCE showed an image
      // placeholder); the document keeps the stored span, so an unknown or
      // empty resolved value still renders a visible badge.
      dom.textContent = name ? `$${name}` : "";
      dom.setAttribute("title", name);
      dom.setAttribute("contenteditable", "false");
      return { dom };
    };
  },

  addCommands() {
    return {
      insertPercGlobalVariable:
        (name: string, value: string) =>
        ({ commands }) => {
          if (!name.trim()) {
            return false;
          }
          return commands.insertContent({
            type: this.name,
            attrs: { name: name.trim(), value },
          });
        },
    };
  },
});

/**
 * Blog more-link marker node ({@code percmorelink} port). Atom with no
 * content: the edit surface shows an uneditable badge through the node view
 * while the document keeps (and serializes) the bare stored span.
 */
export const PercMoreLink = Node.create({
  name: "percMoreLink",
  inline: true,
  group: "inline",
  atom: true,
  selectable: true,

  parseHTML() {
    return [
      { tag: `span.${PERC_MORE_LINK_CLASS}` },
      { tag: `img.${PERC_MORE_LINK_CLASS}` },
    ];
  },

  renderHTML() {
    return ["span", mergeAttributes({ class: PERC_MORE_LINK_CLASS })];
  },

  addNodeView() {
    return () => {
      const dom = document.createElement("span");
      dom.className = `${PERC_MORE_LINK_CLASS} perc-more-link-edit`;
      // Session-locale badge (#7694, epic #5622 slice 4): the edit-time
      // "More" marker resolves through the TMX catalog like every other
      // TipTap chrome string, falling back to English without a catalog.
      dom.textContent = message(EDITOR_MSG.TIPTAP_PERC_MORE_LINK_BADGE);
      dom.setAttribute(
        "aria-label",
        message(EDITOR_MSG.TIPTAP_PERC_MORE_LINK_BADGE_LABEL),
      );
      dom.setAttribute("contenteditable", "false");
      return { dom };
    };
  },

  addCommands() {
    return {
      insertPercMoreLink: () => ({ commands }) =>
        commands.insertContent({ type: this.name }),
    };
  },
});

/** Relationship attributes kept on template-variant wrappers. */
function variantRelationshipAttributes(): Record<string, unknown> {
  return {
    [PERC_INLINE_SLOT_ATTR]: percAttribute(PERC_INLINE_SLOT_ATTR),
    [PERC_INLINE_TYPE_ATTR]: percAttribute(PERC_INLINE_TYPE_ATTR),
    [PERC_DEPENDENT_ID_ATTR]: percAttribute(PERC_DEPENDENT_ID_ATTR),
    [PERC_DEPENDENT_VARIANT_ATTR]: percAttribute(PERC_DEPENDENT_VARIANT_ATTR),
    [PERC_RELATIONSHIP_ATTR]: percAttribute(PERC_RELATIONSHIP_ATTR),
    // #7104: the stored wrappers also carry the broken-link selected text
    // and the edit-time lock flag. Both must survive the round-trip:
    // processInlineLink falls back to rxselectedtext for broken-link
    // cleanup, and dropping contenteditable would misrepresent the stored
    // lock state on the next save.
    [PERC_SELECTED_TEXT_ATTR]: percAttribute(PERC_SELECTED_TEXT_ATTR),
    [PERC_CONTENT_EDITABLE_ATTR]: percAttribute(PERC_CONTENT_EDITABLE_ATTR),
  };
}

/**
 * Stored inline template-variant wrapper ({@code rxvariant} port). Keeps
 * the wrapper — with its relationship attributes — so the inline-template
 * relationship survives the edit round-trip; renders the stored span form.
 */
export const PercInlineVariant = Node.create({
  name: "percInlineVariant",
  inline: true,
  group: "inline",
  content: "inline*",

  addAttributes() {
    return variantRelationshipAttributes();
  },

  parseHTML() {
    return [{ tag: `span.${PERC_INLINE_VARIANT_CLASS}` }];
  },

  renderHTML({ node }) {
    const htmlAttributes: Record<string, unknown> = {
      class: PERC_INLINE_VARIANT_CLASS,
    };
    for (const attr of Object.keys(variantRelationshipAttributes())) {
      const value = node.attrs[attr];
      if (typeof value === "string" && value) {
        htmlAttributes[attr] = value;
      }
    }
    return ["span", mergeAttributes(htmlAttributes), 0];
  },
});

/**
 * Stored block template-variant wrapper ({@code rxvariant} port). Keeps the
 * wrapper div — with its relationship attributes — so the inline-template
 * relationship survives the edit round-trip; renders the stored div form.
 */
export const PercBlockVariant = Node.create({
  name: "percBlockVariant",
  group: "block",
  content: "block+",

  addAttributes() {
    return variantRelationshipAttributes();
  },

  parseHTML() {
    return [{ tag: `div.${PERC_BLOCK_VARIANT_CLASS}` }];
  },

  renderHTML({ node }) {
    const htmlAttributes: Record<string, unknown> = {
      class: PERC_BLOCK_VARIANT_CLASS,
    };
    for (const attr of Object.keys(variantRelationshipAttributes())) {
      const value = node.attrs[attr];
      if (typeof value === "string" && value) {
        htmlAttributes[attr] = value;
      }
    }
    return ["div", mergeAttributes(htmlAttributes), 0];
  },
});

/**
 * Validate a bookmark anchor name ({@code <a name="...">} / {@code id}).
 *
 * <p>Allow-list only: letters, digits, {@code -}, {@code _}, {@code :},
 * {@code .} — no whitespace, quotes, or markup-significant characters can
 * ever reach a serialized attribute. Returns the trimmed name, or
 * {@code null} when invalid.</p>
 */
export function sanitizeAnchorName(
  value: string | null | undefined,
): string | null {
  const trimmed = (value ?? "").trim();
  if (!trimmed || trimmed.length > 128) {
    return null;
  }
  return /^[A-Za-z0-9][A-Za-z0-9\-_:.]*$/.test(trimmed) ? trimmed : null;
}

function findAnchorAtSelection(
  state: EditorState,
): { pos: number; node: PMNode } | null {
  const { $from } = state.selection;
  for (let depth = $from.depth; depth >= 0; depth -= 1) {
    const node = $from.node(depth);
    if (node.type.name === "percAnchor") {
      return { pos: $from.before(depth), node };
    }
  }
  const { from, to, empty } = state.selection;
  if (empty) {
    return null;
  }
  // A selection that spans the bookmark's OUTER boundaries (drag across
  // the whole bookmarked run, or NodeSelection on the anchor) has $from
  // in the parent paragraph, not inside the node — match a single anchor
  // bounded exactly by from..to so rename/removal target it instead of
  // silently failing or reporting a nested-anchor error.
  const selectionNode = (state.selection as { node?: PMNode | null }).node;
  if (selectionNode && selectionNode.type.name === "percAnchor") {
    return { pos: from, node: selectionNode };
  }
  let found: { pos: number; node: PMNode } | null = null;
  state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
    if (
      found === null &&
      node.type.name === "percAnchor" &&
      pos === from &&
      pos + node.nodeSize === to
    ) {
      found = { pos, node };
    }
  });
  return found;
}

/**
 * Nested-{@code <a>} guard for anchor insertion (#8397 review): true when
 * the caret is inside a link, or the range touches an existing link or
 * bookmark anywhere (checking only the range start would miss a range
 * that begins outside a link/bookmark and spans into one).
 */
function rangeHasNestedAnchorTarget(
  state: EditorState,
  from: number,
  to: number,
  empty: boolean,
  anchorName: string,
): boolean {
  const inLink = state.selection.$from
    .marks()
    .some((mark) => mark.type.name === "link");
  if (inLink || empty) {
    return inLink;
  }
  const linkMark = state.schema.marks["link"];
  if (linkMark && state.doc.rangeHasMark(from, to, linkMark)) {
    return true;
  }
  let found = false;
  state.doc.nodesBetween(from, to, (node: PMNode) => {
    if (node.type.name === anchorName) {
      found = true;
    }
  });
  return found;
}

/**
 * Insertion guards for {@code insertPercAnchor} (#8456 extraction of the
 * former {@code PercAnchor.addCommands} body, behavior unchanged): the
 * range must sit in one parent (the inline anchor cannot wrap markup
 * spanning blocks), must not touch an existing link/bookmark, and the
 * parent's content expression must accept the anchor node — parents
 * that disallow inline nodes (codeBlock content is text*) would
 * silently fit/drop the anchor, deleting selected code, instead of
 * refusing.
 */
function canInsertPercAnchor(
  state: EditorState,
  anchorName: string,
): boolean {
  const { from, to, empty, $from, $to } = state.selection;
  if (!empty && !$from.sameParent($to)) {
    return false;
  }
  if (rangeHasNestedAnchorTarget(state, from, to, empty, anchorName)) {
    return false;
  }
  const anchorType = state.schema.nodes[anchorName];
  return Boolean(
    anchorType &&
      $from.parent.canReplaceWith($from.index(), $to.index(), anchorType),
  );
}

/**
 * {@code insertPercAnchor} command body (#8397, extracted #8456):
 * sanitize the name, rename the bookmark under the caret in place when
 * one is active, otherwise insert an empty bookmark at the caret or
 * wrap the selected inline range.
 */
function insertPercAnchor(
  name: string,
  props: CommandProps,
  anchorName: string,
): boolean {
  const { state, tr, dispatch, commands } = props;
  const valid = sanitizeAnchorName(name);
  if (!valid) {
    return false;
  }
  if (findAnchorAtSelection(state)) {
    // Caret already inside a bookmark: rename it in place.
    return commands.updateAttributes(anchorName, {
      name: valid,
      id: valid,
    });
  }
  if (!canInsertPercAnchor(state, anchorName)) {
    return false;
  }
  const { from, to, empty } = state.selection;
  if (empty) {
    return commands.insertContent({
      type: anchorName,
      attrs: { name: valid, id: valid },
      content: [],
    });
  }
  return tryWrapRangeInAnchor(state, tr, dispatch, from, to, valid, anchorName);
}

/** {@code removePercAnchor} command body (#8397, extracted #8456). */
function removePercAnchor(props: CommandProps): boolean {
  const { state, tr, dispatch } = props;
  const existing = findAnchorAtSelection(state);
  if (!existing) {
    return false;
  }
  tr.replaceWith(
    existing.pos,
    existing.pos + existing.node.nodeSize,
    existing.node.content,
  );
  if (dispatch) {
    dispatch(tr);
  }
  return true;
}

/** Wrap the selected inline range in a bookmark node; false when the slice cannot wrap. */
function tryWrapRangeInAnchor(
  state: EditorState,
  tr: Transaction,
  dispatch: ((tr: Transaction) => void) | undefined,
  from: number,
  to: number,
  valid: string,
  anchorName: string,
): boolean {
  try {
    const content = state.doc.slice(from, to).content;
    const node = state.schema.nodes[anchorName].create(
      { name: valid, id: valid },
      content,
    );
    tr.replaceWith(from, to, node);
    if (dispatch) {
      dispatch(tr);
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Bookmark anchor node (#8397): an href-less {@code <a name="…">} (and/or
 * {@code id}) wrapping inline content, or standing empty at the caret.
 * Real links ({@code <a href>}) stay on the {@code PercLink} mark, which
 * additionally keeps a {@code name}/{@code id} when both are present.
 */
export const PercAnchor = Node.create({
  name: "percAnchor",
  inline: true,
  group: "inline",
  content: "inline*",
  defining: true,
  // Nested <a> is invalid HTML (browsers auto-close the outer anchor on
  // reload, corrupting the markup): the anchor's content may carry every
  // current inline mark EXCEPT link — applying a link inside a bookmark
  // is refused by the schema and the link dialog reports it loudly.
  marks: "bold italic underline strike code textStyle",

  addAttributes() {
    // Values come solely from the sanitizing getAttrs below. The explicit
    // parseHTML: () => null is load-bearing: TipTap otherwise injects a
    // default per-attribute parser (raw getAttribute) merged AFTER
    // getAttrs, resurrecting unsanitized name/id values (#8397 review).
    return {
      name: { default: null, parseHTML: () => null },
      id: { default: null, parseHTML: () => null },
    };
  },

  parseHTML() {
    return [
      {
        tag: "a",
        // Anchor-only markup must win over the link mark's bare <a> rule;
        // getAttrs declines whenever an href is present so real links
        // (and href+name links) stay on PercLink.
        priority: 1000,
        getAttrs: (el: HTMLElement | string) => {
          if (typeof el === "string") {
            return false;
          }
          const href = el.getAttribute("href");
          if (href && href.trim()) {
            return false;
          }
          const name = sanitizeAnchorName(el.getAttribute("name"));
          const id = sanitizeAnchorName(el.getAttribute("id"));
          return name || id ? { name, id } : false;
        },
      },
    ];
  },

  renderHTML({ node }) {
    const htmlAttributes: Record<string, unknown> = {};
    if (typeof node.attrs["name"] === "string" && node.attrs["name"]) {
      htmlAttributes["name"] = node.attrs["name"];
    }
    if (typeof node.attrs["id"] === "string" && node.attrs["id"]) {
      htmlAttributes["id"] = node.attrs["id"];
    }
    return ["a", mergeAttributes(htmlAttributes), 0];
  },

  addNodeView() {
    return ({ node }: { node: PMNode }) => {
      const dom = document.createElement("span");
      dom.className = "perc-anchor-edit";
      const anchor = document.createElement("a");
      // Empty bookmarks serialize as <a name="…"></a> (zero width), so
      // the edit surface shows an anchor badge beside the contentDOM.
      // The badge lives outside contentDOM and never serializes.
      const badge = document.createElement("span");
      badge.setAttribute("aria-hidden", "true");
      // The badge is node-view chrome outside the contentDOM, never
      // document content: keep it non-editable so the browser caret
      // cannot land in (or type into) it when the caret sits at the
      // empty anchor's boundary — typed text must go to the anchor's
      // contentDOM, where update() then hides the badge live (#8458
      // live-Chromium proof: without this, "!" typed at the empty
      // anchor boundary landed inside the badge span itself).
      badge.setAttribute("contenteditable", "false");
      badge.textContent = "⚓";
      let current = node;
      const sync = () => {
        const name = current.attrs["name"];
        const id = current.attrs["id"];
        if (typeof name === "string" && name) {
          anchor.setAttribute("name", name);
        } else {
          anchor.removeAttribute("name");
        }
        if (typeof id === "string" && id) {
          anchor.setAttribute("id", id);
        } else {
          anchor.removeAttribute("id");
        }
        if (current.content.size === 0) {
          if (badge.parentNode !== dom) {
            dom.appendChild(badge);
          }
        } else {
          badge.remove();
        }
      };
      dom.appendChild(anchor);
      sync();
      return {
        dom,
        contentDOM: anchor,
        // Typing into an empty bookmark (or deleting its last character)
        // reuses this node view: refresh the name/id attributes and the
        // empty-only badge live instead of waiting for a re-render
        // (#8458). Returning false for a different node type lets
        // ProseMirror rebuild the view.
        update(updated: PMNode) {
          if (updated.type !== current.type) {
            return false;
          }
          current = updated;
          sync();
          return true;
        },
      };
    };
  },

  addCommands() {
    return {
      insertPercAnchor:
        (name: string) =>
        (props: CommandProps) =>
          insertPercAnchor(name, props, this.name),
      removePercAnchor: () => (props: CommandProps) => removePercAnchor(props),
    };
  },
});
