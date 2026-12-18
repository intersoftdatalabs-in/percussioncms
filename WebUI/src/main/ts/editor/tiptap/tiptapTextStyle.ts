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

/**
 * Styled {@code <span>} runs for the TipTap editor (#8397, parent #4530).
 *
 * <p>One unified mark ({@code textStyle}) carries every allow-listed
 * presentational attribute a stored span may hold — text color, highlight
 * (background) color, class, and safe font properties — so a span with
 * several of them round-trips as the single span TinyMCE wrote instead of
 * a nest of per-property spans. The toolbar color/highlight pickers and
 * the {@code setTextColor} / {@code setHighlightColor} commands merge into
 * the same mark (applying highlight keeps an existing text color and
 * vice versa).</p>
 *
 * <p>Sanitization is allow-list only: every style declaration and class
 * token is validated by the {@code sanitize*} helpers below before it can
 * enter editor state, and anything unrecognized (unsafe declarations such
 * as {@code url(...)}/{@code expression(...)}, event attributes, unknown
 * properties) is dropped on parse while the span text survives. The
 * save-side {@code htmlField.ts} script/event guard still applies on top.
 * Percussion marker spans (global variable, more link, inline variant)
 * are node-parsed elsewhere and are explicitly excluded here.</p>
 *
 * <p>MIT TipTap 3 / ProseMirror only; no new extension packages.</p>
 */

import { Mark, mergeAttributes } from "@tiptap/core";
import type { Editor } from "@tiptap/core";
import type { MarkType, Node as PMNode } from "@tiptap/pm/model";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import {
  PERC_GLOBAL_VARIABLE_CLASS,
  PERC_INLINE_VARIANT_CLASS,
  PERC_MORE_LINK_CLASS,
} from "./tiptapPercussion";

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    percTextStyle: {
      /** Set (or, with {@code null}, clear) only the text color, keeping other span styling. */
      setTextColor: (color: string | null) => ReturnType;
      /** Set (or, with {@code null}, clear) only the highlight/background color, keeping other span styling. */
      setHighlightColor: (color: string | null) => ReturnType;
      /** Remove the whole styled-span mark from the selection. */
      unsetTextStyle: () => ReturnType;
    };
  }
}

/** CSS named colors plus the safe {@code transparent}/{@code currentColor} keywords. */
const NAMED_COLORS = new Set([
  "aliceblue", "antiquewhite", "aqua", "aquamarine", "azure", "beige",
  "bisque", "black", "blanchedalmond", "blue", "blueviolet", "brown",
  "burlywood", "cadetblue", "chartreuse", "chocolate", "coral",
  "cornflowerblue", "cornsilk", "crimson", "cyan", "darkblue", "darkcyan",
  "darkgoldenrod", "darkgray", "darkgreen", "darkgrey", "darkkhaki",
  "darkmagenta", "darkolivegreen", "darkorange", "darkorchid", "darkred",
  "darksalmon", "darkseagreen", "darkslateblue", "darkslategray",
  "darkslategrey", "darkturquoise", "darkviolet", "deeppink", "deepskyblue",
  "dimgray", "dimgrey", "dodgerblue", "firebrick", "floralwhite",
  "forestgreen", "fuchsia", "gainsboro", "ghostwhite", "gold", "goldenrod",
  "gray", "green", "greenyellow", "grey", "honeydew", "hotpink",
  "indianred", "indigo", "ivory", "khaki", "lavender", "lavenderblush",
  "lawngreen", "lemonchiffon", "lightblue", "lightcoral", "lightcyan",
  "lightgoldenrodyellow", "lightgray", "lightgreen", "lightgrey",
  "lightpink", "lightsalmon", "lightseagreen", "lightskyblue",
  "lightslategray", "lightslategrey", "lightsteelblue", "lightyellow",
  "lime", "limegreen", "linen", "magenta", "maroon", "mediumaquamarine",
  "mediumblue", "mediumorchid", "mediumpurple", "mediumseagreen",
  "mediumslateblue", "mediumspringgreen", "mediumturquoise",
  "mediumvioletred", "midnightblue", "mintcream", "mistyrose", "moccasin",
  "navajowhite", "navy", "oldlace", "olive", "olivedrab", "orange",
  "orangered", "orchid", "palegoldenrod", "palegreen", "paleturquoise",
  "palevioletred", "papayawhip", "peachpuff", "peru", "pink", "plum",
  "powderblue", "purple", "rebeccapurple", "red", "rosybrown", "royalblue",
  "saddlebrown", "salmon", "sandybrown", "seagreen", "seashell", "sienna",
  "silver", "skyblue", "slateblue", "slategray", "slategrey", "snow",
  "springgreen", "steelblue", "tan", "teal", "thistle", "tomato",
  "turquoise", "violet", "wheat", "white", "whitesmoke", "yellow",
  "yellowgreen", "transparent", "currentcolor",
]);

const UNSAFE_CSS = /(url\s*\(|expression\s*\(|javascript\s*:|vbscript\s*:|data\s*:|-moz-binding|behavior\s*:)/i;
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_COLOR =
  /^rgba?\(\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*,\s*\d{1,3}%?\s*(?:,\s*(?:0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/;
const RGB_SPACE_COLOR =
  /^rgba?\(\s*\d{1,3}%?\s+\d{1,3}%?\s+\d{1,3}%?\s*(?:\/\s*(?:0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/;
const HSL_COLOR =
  /^hsla?\(\s*\d{1,3}(?:\.\d+)?(?:deg|rad|grad|turn)?\s*,\s*\d{1,3}(?:\.\d+)?%\s*,\s*\d{1,3}(?:\.\d+)?%\s*(?:,\s*(?:0|1|0?\.\d+|\d{1,3}%)\s*)?\)$/;

/**
 * Validate one CSS color value against the allow-list (hex, rgb()/rgba(),
 * hsl()/hsla(), and named colors).
 *
 * @param value raw declaration value (any case/whitespace).
 * @returns the normalized (lowercased, trimmed) color, or {@code null} when
 *   the value is not a safe color — unsafe constructs ({@code url(...)},
 *   {@code expression(...)}, embedded quotes/semicolons) never pass.
 */
export function sanitizeCssColor(value: string | null | undefined): string | null {
  const normalized = (value ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  if (!normalized || normalized.length > 64) {
    return null;
  }
  if (UNSAFE_CSS.test(normalized) || /["'<>;{}|\\]/.test(normalized)) {
    return null;
  }
  if (
    HEX_COLOR.test(normalized) ||
    RGB_COLOR.test(normalized) ||
    RGB_SPACE_COLOR.test(normalized) ||
    HSL_COLOR.test(normalized) ||
    NAMED_COLORS.has(normalized)
  ) {
    return normalized;
  }
  return null;
}

const CLASS_TOKEN = /^[A-Za-z_-][A-Za-z0-9_-]*$/;

/**
 * Validate a span {@code class} value: keep only well-formed class tokens,
 * de-duplicated in first-seen order.
 *
 * @returns the cleaned class list, or {@code null} when no token survives.
 */
export function sanitizeClassList(value: string | null | undefined): string | null {
  const tokens = (value ?? "").split(/\s+/).filter((token) => CLASS_TOKEN.test(token));
  const unique = [...new Set(tokens)].slice(0, 20);
  const joined = unique.join(" ");
  return joined.length > 0 && joined.length <= 300 ? joined : null;
}

const FONT_WEIGHTS = new Set(["normal", "bold", "bolder", "lighter"]);
const FONT_STYLES = new Set(["normal", "italic", "oblique"]);
const FONT_SIZES = new Set([
  "xx-small", "x-small", "small", "medium", "large", "x-large", "xx-large",
  "larger", "smaller",
]);
const TEXT_DECORATIONS = new Set(["underline", "overline", "line-through"]);

function sanitizeFontFamily(value: string): string | null {
  const normalized = value.trim().replace(/\s+/g, " ");
  if (!normalized || normalized.length > 120) {
    return null;
  }
  if (UNSAFE_CSS.test(normalized) || /[<>;{}()|\\]/.test(normalized)) {
    return null;
  }
  // TinyMCE/browser serialization quotes multi-word families
  // ('Times New Roman', serif): strip optional matching quotes per
  // family token, validate the bare name, and re-emit multi-word names
  // double-quoted so the stored form is stable.
  const families: string[] = [];
  for (const part of normalized.split(",")) {
    let token = part.trim();
    const quoted = /^(['"])(.*)\1$/.exec(token);
    if (quoted) {
      token = quoted[2].trim();
    }
    if (!/^[A-Za-z0-9][A-Za-z0-9 -]*$/.test(token)) {
      return null;
    }
    families.push(token.includes(" ") ? `"${token}"` : token);
  }
  return families.length > 0 ? families.join(", ") : null;
}

function sanitizeFontSize(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (FONT_SIZES.has(normalized)) {
    return normalized;
  }
  return /^\d+(?:\.\d+)?(?:px|pt|em|rem|%)$/.test(normalized) ? normalized : null;
}

function sanitizeFontWeight(value: string): string | null {
  const normalized = value.trim().toLowerCase();
  if (FONT_WEIGHTS.has(normalized)) {
    return normalized;
  }
  return /^[1-9]00$/.test(normalized) ? normalized : null;
}

function sanitizeFontStyle(value: string): string | null {
  const normalized = value.trim().toLowerCase().split(/\s+/)[0] ?? "";
  return FONT_STYLES.has(normalized) ? normalized : null;
}

function sanitizeTextDecoration(value: string): string | null {
  const tokens = value
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((token) => TEXT_DECORATIONS.has(token));
  const unique = [...new Set(tokens)];
  return unique.length > 0 ? unique.join(" ") : null;
}

/** Allow-listed span style attributes carried by the {@code textStyle} mark. */
export interface SafeSpanStyles {
  color: string | null;
  backgroundColor: string | null;
  fontFamily: string | null;
  fontSize: string | null;
  fontStyle: string | null;
  fontWeight: string | null;
  textDecoration: string | null;
}

/**
 * Parse a raw {@code style} attribute into the allow-listed span styles.
 * Every other declaration (layout, positioning, unsafe functions) is
 * dropped; the caller decides whether the span survives at all.
 */
export function parseSafeSpanStyles(
  style: string | null | undefined,
): SafeSpanStyles {
  const out: SafeSpanStyles = {
    color: null,
    backgroundColor: null,
    fontFamily: null,
    fontSize: null,
    fontStyle: null,
    fontWeight: null,
    textDecoration: null,
  };
  for (const declaration of (style ?? "").split(";")) {
    const colon = declaration.indexOf(":");
    if (colon < 0) {
      continue;
    }
    const property = declaration.slice(0, colon).trim().toLowerCase();
    const value = declaration.slice(colon + 1).trim();
    // CSS cascade: within one declaration block a later INVALID
    // declaration is dropped at parse time and never clobbers an earlier
    // valid value (e.g. "color: red; color: notacolor" keeps red,
    // #8458) — so only a non-null sanitized value is assigned. A later
    // valid value still wins over an earlier one.
    const assign = (key: keyof SafeSpanStyles, sanitized: string | null) => {
      if (sanitized !== null) {
        out[key] = sanitized;
      }
    };
    switch (property) {
      case "color":
        assign("color", sanitizeCssColor(value));
        break;
      case "background-color":
        assign("backgroundColor", sanitizeCssColor(value));
        break;
      case "font-family":
        assign("fontFamily", sanitizeFontFamily(value));
        break;
      case "font-size":
        assign("fontSize", sanitizeFontSize(value));
        break;
      case "font-style":
        assign("fontStyle", sanitizeFontStyle(value));
        break;
      case "font-weight":
        assign("fontWeight", sanitizeFontWeight(value));
        break;
      case "text-decoration":
      case "text-decoration-line":
        assign("textDecoration", sanitizeTextDecoration(value));
        break;
      default:
        break;
    }
  }
  return out;
}

/** Style-declaration render order (stable serialization). */
const STYLE_RENDER_ORDER: Array<[keyof SafeSpanStyles, string]> = [
  ["color", "color"],
  ["backgroundColor", "background-color"],
  ["fontFamily", "font-family"],
  ["fontSize", "font-size"],
  ["fontStyle", "font-style"],
  ["fontWeight", "font-weight"],
  ["textDecoration", "text-decoration"],
];

function renderStyle(attrs: Record<string, unknown>): string {
  const declarations: string[] = [];
  for (const [attr, property] of STYLE_RENDER_ORDER) {
    const value = attrs[attr];
    if (typeof value === "string" && value) {
      declarations.push(`${property}: ${value};`);
    }
  }
  return declarations.join(" ");
}

/** Percussion marker classes parsed as nodes — never as styled spans. */
const MARKER_CLASSES = new Set([
  PERC_GLOBAL_VARIABLE_CLASS,
  PERC_MORE_LINK_CLASS,
  PERC_INLINE_VARIANT_CLASS,
]);

/**
 * Mark attributes are supplied wholesale by the span parse rule's
 * {@code getAttrs} (validated values only), so each attribute needs just a
 * null default — there is no per-attribute DOM source to read. The explicit
 * {@code parseHTML: () => null} is load-bearing: TipTap otherwise injects a
 * default per-attribute parser ({@code node.getAttribute(name)}) for any
 * attribute lacking one and merges it AFTER {@code getAttrs}, which would
 * let raw {@code color=}/{@code backgroundcolor=} HTML attributes bypass
 * the sanitizers entirely (#8397 review).
 */
function spanAttribute(): Record<string, unknown> {
  return { default: null, parseHTML: () => null };
}

const STYLE_KEYS = [
  "color",
  "backgroundColor",
  "fontFamily",
  "fontSize",
  "fontStyle",
  "fontWeight",
  "textDecoration",
  "className",
] as const;

type ColorStyleAttr = "color" | "backgroundColor";

interface TextStyleCommandProps {
  state: EditorState;
  tr: Transaction;
  dispatch?: (tr: Transaction) => void;
  commands: {
    setMark: (name: string, attrs: Record<string, unknown>) => boolean;
    unsetMark: (name: string) => boolean;
  };
  editor: Editor;
}

/**
 * Build the full attribute set for one text run (or caret stored mark):
 * the targeted color attribute overrides, every other allow-listed
 * attribute keeps the run's own existing value.
 */
function mergeStyleAttrs(
  existing: Record<string, unknown> | undefined,
  attr: ColorStyleAttr,
  value: string | null,
): Record<string, unknown> {
  const merged: Record<string, unknown> = {};
  for (const key of STYLE_KEYS) {
    const entry = key === attr ? value : existing?.[key];
    merged[key] = typeof entry === "string" && entry ? entry : null;
  }
  return merged;
}

function isEmptyStyle(merged: Record<string, unknown>): boolean {
  return Object.values(merged).every((entry) => entry === null);
}

function applyStyleToTextNode(
  state: EditorState,
  tr: Transaction,
  markType: MarkType,
  attr: ColorStyleAttr,
  value: string | null,
  node: PMNode,
  pos: number,
  from: number,
  to: number,
): boolean {
  if (!node.isText) {
    return false;
  }
  // Mark-allowance guard: parents whose spec disallows this mark
  // (code blocks take no marks) must refuse instead of reporting
  // success — the toolbar probes this same command for enablement.
  // allowsMarkType also honors "_"/group specs, unlike a raw string
  // split of the marks field (#8397 review).
  if (!state.doc.resolve(pos).parent.type.allowsMarkType(markType)) {
    return false;
  }
  const start = Math.max(pos, from);
  const end = Math.min(pos + node.nodeSize, to);
  const existing = node.marks.find((mark) => mark.type === markType);
  const merged = mergeStyleAttrs(existing?.attrs, attr, value);
  if (isEmptyStyle(merged)) {
    tr.removeMark(start, end, markType);
  } else {
    tr.addMark(start, end, markType.create(merged));
  }
  return true;
}

function applyStyleToRange(
  props: TextStyleCommandProps,
  markType: MarkType,
  attr: ColorStyleAttr,
  value: string | null,
): boolean {
  const { state, tr, dispatch } = props;
  const { from, to } = state.selection;
  // Range: merge the ONE targeted attribute onto each text run's
  // OWN textStyle mark. Reading a single getAttributes() snapshot
  // and stamping it over the range would smear the first run's
  // color/class/font onto sibling runs and clobber theirs.
  let applied = false;
  try {
    state.doc.nodesBetween(from, to, (node: PMNode, pos: number) => {
      if (
        applyStyleToTextNode(
          state,
          tr,
          markType,
          attr,
          value,
          node,
          pos,
          from,
          to,
        )
      ) {
        applied = true;
      }
    });
  } catch {
    return false;
  }
  if (!applied) {
    return false;
  }
  if (dispatch) {
    dispatch(tr);
  }
  return true;
}

function applyStyleToCaret(
  props: TextStyleCommandProps,
  markName: string,
  markType: MarkType,
  attr: ColorStyleAttr,
  value: string | null,
): boolean {
  const { state, commands, editor } = props;
  if (!state.selection.$from.parent.type.allowsMarkType(markType)) {
    return false;
  }
  // Caret only: merge onto the stored marks (what typing next
  // would carry) via setMark/unsetMark. setMark merges over the
  // existing attrs, so the cleared attribute is passed explicitly
  // as null — omitting it would keep the old value.
  const merged = mergeStyleAttrs(
    editor.getAttributes(markName),
    attr,
    value,
  );
  if (isEmptyStyle(merged)) {
    return commands.unsetMark(markName);
  }
  return commands.setMark(markName, merged);
}

function setStyleAttribute(
  markName: string,
  attr: ColorStyleAttr,
  rawValue: string | null,
) {
  return (props: TextStyleCommandProps): boolean => {
    const value = rawValue === null ? null : sanitizeCssColor(rawValue);
    if (rawValue !== null && value === null) {
      return false;
    }
    const markType = props.state.schema.marks[markName];
    if (!markType) {
      return false;
    }
    if (props.state.selection.empty) {
      return applyStyleToCaret(props, markName, markType, attr, value);
    }
    return applyStyleToRange(props, markType, attr, value);
  };
}

/**
 * Unified styled-{@code <span>} mark (#8397). Parses any span carrying at
 * least one safe allow-listed style or class (marker spans excluded) and
 * serializes it back as one span with the same safe attributes.
 */
export const PercTextStyle = Mark.create({
  name: "textStyle",

  addAttributes() {
    return {
      color: spanAttribute(),
      backgroundColor: spanAttribute(),
      fontFamily: spanAttribute(),
      fontSize: spanAttribute(),
      fontStyle: spanAttribute(),
      fontWeight: spanAttribute(),
      textDecoration: spanAttribute(),
      className: spanAttribute(),
    };
  },

  parseHTML() {
    return [
      {
        tag: "span",
        getAttrs: (el: HTMLElement | string) => {
          if (typeof el === "string") {
            return false;
          }
          const classes = Array.from(el.classList);
          if (classes.some((cls) => MARKER_CLASSES.has(cls))) {
            return false;
          }
          const styles = parseSafeSpanStyles(el.getAttribute("style"));
          const className = sanitizeClassList(el.getAttribute("class"));
          const attrs: Record<string, string> = {};
          for (const [key, value] of Object.entries(styles)) {
            if (value) {
              attrs[key] = value;
            }
          }
          if (className) {
            attrs["className"] = className;
          }
          return Object.keys(attrs).length > 0 ? attrs : false;
        },
      },
    ];
  },

  renderHTML({ mark }) {
    const attrs: Record<string, unknown> = {};
    const style = renderStyle(mark.attrs as Record<string, unknown>);
    if (style) {
      attrs["style"] = style;
    }
    const className = mark.attrs["className"];
    if (typeof className === "string" && className) {
      attrs["class"] = className;
    }
    return ["span", mergeAttributes(attrs), 0];
  },

  addCommands() {
    const markName = this.name;
    return {
      setTextColor: (color: string | null) =>
        setStyleAttribute(markName, "color", color),
      setHighlightColor: (color: string | null) =>
        setStyleAttribute(markName, "backgroundColor", color),
      unsetTextStyle: () => ({ commands }) => commands.unsetMark(markName),
    };
  },
});
