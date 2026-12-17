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
 * Shared TipTap extension set for #5622 (spike #5650, parity #5651, Percussion
 * plugins #5652).
 *
 * <p>MIT-licensed TipTap 3 / ProseMirror extensions only. This set backs the
 * React editor host toolbar at {@code rx_default_config.json} parity (lists,
 * link, code, tables, plus the underline/align/image output the CMS already
 * persists), the Percussion plugin ports (CMS inline-link/image/template
 * attributes, the global-variable marker, the blog more-link marker), and
 * parsing already-stored TinyMCE 6.8.6 HTML without content drift (see
 * {@code tiptapRoundTrip}).</p>
 *
 * <p>TipTap 3 ships named exports only (no default exports); the imports
 * below use the v3 form.</p>
 */

import type { AnyExtension } from "@tiptap/core";
import { Code } from "@tiptap/extension-code";
import { TableCell } from "@tiptap/extension-table-cell";
import { TableRow } from "@tiptap/extension-table-row";
import { TextAlign } from "@tiptap/extension-text-align";
import { Underline } from "@tiptap/extension-underline";
import { StarterKit } from "@tiptap/starter-kit";
import {
  PercAnchor,
  PercBlockVariant,
  PercGlobalVariable,
  PercImage,
  PercInlineVariant,
  PercLink,
  PercMoreLink,
} from "./tiptapPercussionNodes";
import { PercTextStyle } from "./tiptapTextStyle";
import { PercCaretCell } from "./tiptapCaretCell";
import { AccessibleTable, ScopedTableHeader } from "./tiptapTableProperties";

/**
 * Inline-code mark that stacks with the link mark (#7681).
 *
 * <p>Upstream StarterKit ships inline code with {@code excludes: "_"} (no
 * other mark may share its ranges), so the link dialog's {@code setLink}
 * silently returned {@code false} on a code selection and the Apply button
 * closed the dialog without changing the document. TinyMCE allowed linked
 * code ({@code <a href><code>…</code></a>} persists in stored fields), so
 * the parity schema keeps code's parsing/rendering/input rules and drops
 * only the blanket exclusion. Other marks (bold, italic, underline) stack
 * with code the same way they do under TinyMCE.</p>
 */
const PercStackableCode = Code.extend({
  excludes: "",
});

/**
 * Build the toolbar-parity extension set.
 *
 * <p>StarterKit covers paragraphs, headings, bold/italic/strike, lists,
 * blockquote, hard breaks, rules, and history (undo/redo) — inline code
 * rides the stacked-marks port below ({@code PercStackableCode}, #7681) so
 * linked code survives the schema. The extra
 * marks/extensions cover the remaining TinyMCE toolbar/config output the
 * React host persists today: underline (current toolbar), links (current
 * toolbar/plugins, plus CMS inline attributes), images (plus CMS inline
 * attributes), tables, paragraph/heading alignment
 * ({@code rx_default_config.json} align buttons), the global-variable marker,
 * the blog more-link marker (plugin ports, #5652), the stored
 * inline/block template-variant wrappers (relationship-preserving, #7048),
 * styled {@code <span>} color/highlight runs, and {@code <a name>}
 * bookmark anchors (#8397).</p>
 *
 * @returns a fresh extension list per call (extensions hold config state).
 */
export function createTipTapEditorExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({ code: false }),
    PercStackableCode,
    Underline,
    PercLink.configure({
      openOnClick: false,
      autolink: true,
      // Null out the extension's default target/rel (options deep-merge, so
      // omitting them would keep _blank/noopener): the editor must not
      // silently mutate stored links on save. Explicit stored target/rel
      // still round-trips through the mark attributes.
      HTMLAttributes: { target: null, rel: null },
    }),
    // Inline images match TinyMCE's stored form (images inside paragraphs);
    // block images would otherwise split paragraphs on parse.
    PercImage.configure({ inline: true }),
    // Captions ride as a plain-text table attribute (#7448): a caption
    // child node would break the prosemirror-tables row model and serialize
    // inside <tbody>, so the attribute keeps every structure command intact
    // while parsing/serializing real <caption> markup. The #7450 summary
    // accessible name and header scope ride the same attribute path.
    AccessibleTable,
    TableRow,
    ScopedTableHeader,
    TableCell,
    // Active-cell highlight (#7403): a view-only caret-cell decoration so
    // Tab/Shift+Tab stops paint the landed cell, not just the caret.
    PercCaretCell,
    TextAlign.configure({ types: ["heading", "paragraph"] }),
    // Percussion plugin ports (#5652): marker nodes with no parity-slice
    // equivalent. They serialize to the same stored markup the TinyMCE
    // plugins persist.
    PercGlobalVariable,
    PercMoreLink,
    PercInlineVariant,
    PercBlockVariant,
    // Styled <span> runs + bookmark anchors (#8397): the unified textStyle
    // mark preserves allow-listed span color/highlight/class/font styling,
    // and percAnchor keeps href-less <a name>/<a id> bookmarks — both
    // round-trip TinyMCE output without stripping.
    PercTextStyle,
    PercAnchor,
  ];
}
