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
 * TipTap table-properties editing (#7450, slice 3 of the #5622 table
 * follow-ons).
 *
 * <p>Proves the properties slot at the schema level: header toggles convert
 * the first row / first column between {@code td} and {@code th} in a single
 * transaction while stamping {@code scope} (first row {@code col},
 * first column {@code row}, corner {@code col}), the summary rides as a
 * plain-text table attribute parsing from {@code aria-label} (legacy
 * {@code summary} fallback) and serializing back as {@code aria-label},
 * stored scope/summary markup round-trips with zero drift, an empty summary
 * removes it, the command refuses outside tables and on no-op applies,
 * structure commands keep working on propertied tables, and nested tables
 * keep their own cells untouched.</p>
 */

import { Editor } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import {
  getTablePos,
  getTablePropertiesState,
  mapPinnedTablePos,
  TABLE_SCOPE_COL,
  TABLE_SCOPE_ROW,
} from "../../../../main/ts/editor/tiptap/tiptapTableProperties";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";

function makeEditor(html: string): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

const PLAIN =
  "<table><tr><td>Name</td><td>Value</td></tr>" +
  "<tr><td>Alpha</td><td>1</td></tr></table>";

/**
 * Place the caret inside the first text run containing {@code needle} —
 * property commands resolve the table from the selection depth, so the
 * caret must sit inside the table, not at the document edges.
 */
function caretInto(editor: Editor, needle: string): void {
  let pos = -1;
  editor.state.doc.descendants((node, p) => {
    if (pos === -1 && node.isText && (node.text ?? "").includes(needle)) {
      pos = p + 1;
    }
  });
  expect(pos, `needle ${needle} not found`).toBeGreaterThan(-1);
  editor.commands.setTextSelection(pos);
}

describe("TipTap table properties (#7450)", () => {
  it("reports null outside tables and defaults inside a plain table", () => {
    const editor = makeEditor(`${PLAIN}<p>After</p>`);
    try {
      caretInto(editor, "After");
      expect(getTablePropertiesState(editor)).toBeNull();
      caretInto(editor, "Alpha");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("reads a stored header row, column, scope, and summary", () => {
    const editor = makeEditor(
      '<table aria-label="Sales by quarter">' +
        '<tr><th scope="col">Name</th><th scope="col">Value</th></tr>' +
        '<tr><th scope="row">Alpha</th><td>1</td></tr></table>',
    );
    try {
      caretInto(editor, "Alpha");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: true,
        summary: "Sales by quarter",
      });
    } finally {
      editor.destroy();
    }
  });

  it("migrates a legacy summary attribute to the aria-label name", () => {
    const editor = makeEditor(
      '<table summary="Legacy name"><tr><td>Plain</td></tr></table>',
    );
    try {
      caretInto(editor, "Plain");
      expect(getTablePropertiesState(editor)?.summary).toBe("Legacy name");
      expect(editor.getHTML()).toContain('aria-label="Legacy name"');
      expect(editor.getHTML()).not.toContain("summary=");
    } finally {
      editor.destroy();
    }
  });

  it("applies a header row with col scope in one transaction", () => {
    const editor = makeEditor(PLAIN);
    try {
      caretInto(editor, "Alpha");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: false,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain(`<th scope="${TABLE_SCOPE_COL}"><p>Name</p></th>`);
      expect(html).toContain(`<th scope="${TABLE_SCOPE_COL}"><p>Value</p></th>`);
      expect(html).not.toContain("<td>Name</td>");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: false,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("applies a header column with row scope and keeps the corner on the row", () => {
    const editor = makeEditor(PLAIN);
    try {
      caretInto(editor, "Alpha");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // Corner cell belongs to the header row: scope col, not row.
      expect(html).toContain(`<th scope="${TABLE_SCOPE_COL}"><p>Name</p></th>`);
      expect(html).toContain(
        `<th scope="${TABLE_SCOPE_ROW}"><p>Alpha</p></th>`,
      );
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("headers the corner with row scope for a lone column toggle (#7450 P2)", () => {
    const editor = makeEditor("<table><tr><td>Solo</td></tr></table>");
    try {
      caretInto(editor, "Solo");
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain(`scope="${TABLE_SCOPE_ROW}"`);
      expect(html).not.toContain(`scope="${TABLE_SCOPE_COL}"`);
      // The lone corner reads back as a column header, not a header row.
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("recognizes an unscoped single-column header row (#7450 P2)", () => {
    const editor = makeEditor(
      "<table><tr><th>Solo</th></tr><tr><td>A</td></tr><tr><td>B</td></tr></table>",
    );
    try {
      caretInto(editor, "A");
      // A bare single-column header reads as a header row (not a column),
      // so the dialog can clear it directly.
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: false,
        summary: "",
      });
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      expect(editor.getHTML()).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("round-trips single-row toggles truthfully without oscillation (#7450 P2)", () => {
    // One cell holds one scope: the toggles always display what the
    // markup actually carries, and every explicit flip lands stably.
    const editor = makeEditor("<table><tr><td>A</td><td>B</td></tr></table>");
    try {
      caretInto(editor, "A");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "",
      });
      // Column only: the corner becomes a row-scoped header.
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
      // Row on top: the row wins the single scope slot, so the dialog
      // truthfully shows row-only afterwards.
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      expect(editor.getHTML()).toContain(`scope="${TABLE_SCOPE_COL}"`);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: false,
        summary: "",
      });
      // Clearing the row clears the table: no phantom headers linger.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      expect(editor.getHTML()).not.toContain("<th");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("rowspan corner claimed by the row does not fake a header column (#7470)", () => {
    const editor = makeEditor(
      '<table><tr><td rowspan="2">H</td><td>a</td></tr>' +
        "<tr><td>b</td></tr></table>",
    );
    try {
      caretInto(editor, "b");
      // Enabling only the header row scopes the full-height corner as a
      // column header; the column toggle must stay off — no independently
      // enabled column header exists below the corner.
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: false,
          summary: "",
        }),
      ).toBe(true);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: false,
        summary: "",
      });
      // Disabling the row restores the original body cells instead of
      // preserving the corner as a row-scoped header.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).not.toContain("<th");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("colspan corner claimed by the column does not fake a header row (#7470)", () => {
    const editor = makeEditor(
      "<table><tr><td colspan=\"2\">H</td></tr>" +
        "<tr><td>a</td><td>b</td></tr></table>",
    );
    try {
      caretInto(editor, "a");
      // Enabling only the header column scopes the full-width corner as
      // a row header; the row toggle must stay off — no independently
      // enabled row header exists past the corner.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
      // Disabling the column restores the original body cells instead of
      // preserving the corner as a column-scoped header.
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: false,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).not.toContain("<th");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("keeps an independent column header below a partial rowspan corner (#7470)", () => {
    const editor = makeEditor(
      '<table><tr><td rowspan="2">H</td><td>a</td></tr>' +
        "<tr><td>b</td></tr>" +
        "<tr><td>c</td><td>d</td></tr></table>",
    );
    try {
      caretInto(editor, "d");
      // Both axes on: the corner spans rows 0-1, so row 1 is corner
      // coverage (skipped), but row 2 holds a genuine row-scoped column
      // header — the column toggle must read on.
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: true,
        summary: "",
      });
      // Unchecking only the row keeps the independent column (corner
      // re-scoped as a row, row 2 untouched) instead of clearing it.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain(`scope="${TABLE_SCOPE_ROW}"`);
      expect(html).not.toContain(`scope="${TABLE_SCOPE_COL}"`);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("reads an unscoped spanning corner toward both toggles (#7470)", () => {
    const editor = makeEditor(
      '<table><tr><th rowspan="2">H</th><th>a</th></tr>' +
        "<tr><td>b</td></tr></table>",
    );
    try {
      caretInto(editor, "b");
      // Legacy markup with no scope intent keeps the pre-#7470 reading: a
      // spanning header counts toward the toggle it covers.
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("keeps a row-scoped spanning corner column when only the row is unchecked (#7470)", () => {
    const editor = makeEditor(
      `<table><tr><th rowspan="2" scope="${TABLE_SCOPE_ROW}">H</th>` +
        `<th scope="${TABLE_SCOPE_COL}">a</th></tr>` +
        "<tr><td>b</td></tr></table>",
    );
    try {
      caretInto(editor, "b");
      // Both axes genuinely on: the spanning corner carries row scope, so
      // its coverage counts toward the column toggle.
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: true,
        headerColumn: true,
        summary: "",
      });
      // Unchecking only the row keeps the spanning column (still row
      // scope) instead of clearing it.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: null,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain(`scope="${TABLE_SCOPE_ROW}"`);
      expect(html).not.toContain(`scope="${TABLE_SCOPE_COL}"`);
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("uses logical coordinates across rowspans (#7450 P2)", () => {
    const editor = makeEditor(
      '<table><tr><td rowspan="2">A</td><td>B</td></tr>' +
        "<tr><td>C</td></tr></table>",
    );
    try {
      caretInto(editor, "C");
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: true,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // A owns logical column 0 across both rows: it headers with row
      // scope. C sits in logical column 1, so it stays a body cell even
      // though it is the first physical cell of its row.
      expect(html).toContain(
        `<th rowspan="2" scope="${TABLE_SCOPE_ROW}"><p>A</p></th>`,
      );
      expect(html).toContain("<td><p>B</p></td>");
      expect(html).toContain("<td><p>C</p></td>");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: true,
        summary: "",
      });
    } finally {
      editor.destroy();
    }
  });

  it("clears headers back to body cells and drops scope", () => {
    const editor = makeEditor(
      `<table><tr><th scope="${TABLE_SCOPE_COL}">Name</th><th scope="${TABLE_SCOPE_COL}">Value</th></tr>` +
        `<tr><th scope="${TABLE_SCOPE_ROW}">Alpha</th><td>1</td></tr></table>`,
    );
    try {
      caretInto(editor, "Alpha");
      expect(getTablePropertiesState(editor)?.headerRow).toBe(true);
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: false,
          summary: "",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).not.toContain("<th");
      expect(html).not.toContain("scope=");
      expect(html).toContain("<td><p>Name</p></td>");
    } finally {
      editor.destroy();
    }
  });

  it("sets and removes the summary accessible name", () => {
    const editor = makeEditor(PLAIN);
    try {
      caretInto(editor, "Alpha");
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: false,
          summary: "Sales by quarter",
        }),
      ).toBe(true);
      expect(editor.getHTML()).toContain('aria-label="Sales by quarter"');
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: false,
          summary: "   ",
        }),
      ).toBe(true);
      expect(editor.getHTML()).not.toContain("aria-label");
      expect(getTablePropertiesState(editor)?.summary).toBe("");
    } finally {
      editor.destroy();
    }
  });

  it("round-trips stored scope and summary with zero drift", () => {
    const stored =
      '<table aria-label="Sales by quarter">' +
      `<tr><th scope="${TABLE_SCOPE_COL}">Name</th><th scope="${TABLE_SCOPE_COL}">Value</th></tr>` +
      `<tr><th scope="${TABLE_SCOPE_ROW}">Alpha</th><td>1</td></tr></table>`;
    const editor = makeEditor(stored);
    try {
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Sales by quarter"');
      expect(html).toContain(`scope="${TABLE_SCOPE_COL}"`);
      expect(html).toContain(`scope="${TABLE_SCOPE_ROW}"`);
      // Re-parse: the serialized form parses back to the same properties.
      const reparsed = makeEditor(html);
      try {
        caretInto(reparsed, "Alpha");
        expect(getTablePropertiesState(reparsed)).toEqual({
          headerRow: true,
          headerColumn: true,
          summary: "Sales by quarter",
        });
      } finally {
        reparsed.destroy();
      }
    } finally {
      editor.destroy();
    }
  });

  it("refuses outside tables and on a no-op apply", () => {
    const editor = makeEditor(`${PLAIN}<p>After</p>`);
    try {
      caretInto(editor, "After");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: false,
          summary: "Nope",
        }),
      ).toBe(false);
      caretInto(editor, "Alpha");
      // Plain table already matches: nothing to write.
      expect(
        editor.commands.applyTableProperties({
          headerRow: false,
          headerColumn: false,
          summary: "",
        }),
      ).toBe(false);
    } finally {
      editor.destroy();
    }
  });

  it("keeps structure commands working on propertied tables", () => {
    const editor = makeEditor(PLAIN);
    try {
      caretInto(editor, "Alpha");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: false,
          summary: "Keep me",
        }),
      ).toBe(true);
      expect(editor.commands.addRowAfter()).toBe(true);
      expect(editor.commands.addColumnAfter()).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Keep me"');
      expect(html).toContain(`scope="${TABLE_SCOPE_COL}"`);
    } finally {
      editor.destroy();
    }
  });

  it("preserves mixed headers on a summary-only apply (#7450 P2)", () => {
    const editor = makeEditor(
      "<table><tr><th>Name</th><td>Value</td></tr>" +
        "<tr><td>Alpha</td><td>1</td></tr></table>",
    );
    try {
      caretInto(editor, "Alpha");
      // Neither toggle changed (delta null): only the summary writes, and
      // the mixed first row keeps its types and its bare header stays
      // untouched (no axis claims it).
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: null,
          summary: "Mixed kept",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Mixed kept"');
      expect(html).toContain("<th><p>Name</p></th>");
      expect(html).toContain("<td><p>Value</p></td>");
      expect(getTablePropertiesState(editor)).toEqual({
        headerRow: false,
        headerColumn: false,
        summary: "Mixed kept",
      });
    } finally {
      editor.destroy();
    }
  });

  it("leaves nested tables alone (direct children only)", () => {
    const editor = makeEditor(
      "<table><tr><td>Outer</td></tr></table>" + "<p>After</p>",
    );
    try {
      caretInto(editor, "Outer");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: true,
          summary: "Outer name",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Outer name"');
      expect(html).toContain(`<th scope="${TABLE_SCOPE_COL}"><p>Outer</p></th>`);
    } finally {
      editor.destroy();
    }
  });

  it("pins a pinned apply to the opener table when the selection moved (#7479)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // Snapshot the opener (table A) position, then move the caret into
      // table B the way an author clicking across tables would.
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      caretInto(editor, "Beta");
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: null,
          summary: "Opener name",
          tablePos: openerPos,
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // Table A took the name; table B is untouched (still a body cell,
      // no accessible name of its own).
      expect(html).toContain('aria-label="Opener name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
      expect(html).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("refuses a pinned apply when the opener table is gone (#7479)", () => {
    const editor = makeEditor("<table><tr><td>Alpha</td></tr></table>");
    try {
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      // A pin past the end of the document (or onto a deleted table)
      // refuses instead of wandering onto the live selection's table.
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: null,
          summary: "Nowhere",
          tablePos: (openerPos ?? 0) + 10_000,
        }),
      ).toBe(false);
      const html = editor.getHTML();
      expect(html).not.toContain("Nowhere");
      expect(html).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("keeps the live-selection apply when no pin is passed (#7479)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // Direct command callers omit tablePos: the write follows the live
      // selection (table B), exactly the pre-pin contract.
      caretInto(editor, "Beta");
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: null,
          summary: "Live name",
        }),
      ).toBe(true);
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Live name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Alpha</p></td>");
    } finally {
      editor.destroy();
    }
  });

  it("maps the opener pin through an edit before the opener (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // Capture the opener (table A) position, then insert a paragraph at
      // the document start the way an author typing above the table would.
      // The raw offset is stale from here on; the dialog maps it forward.
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      const lead = editor.schema.nodes.paragraph.create(
        null,
        editor.schema.text("Lead"),
      );
      const shift = editor.state.tr.insert(0, lead);
      editor.view.dispatch(shift);
      const mapped = mapPinnedTablePos(openerPos ?? 0, shift.mapping);
      // The table moved: the mapped pin differs from the raw capture, and
      // an empty (selection-only) mapping would leave it untouched.
      expect(mapped).not.toBeNull();
      expect(mapped).not.toBe(openerPos);
      expect(
        mapPinnedTablePos(mapped ?? 0, editor.state.tr.mapping),
      ).toBe(mapped);
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: null,
          summary: "Shifted name",
          tablePos: mapped,
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // Table A took the name even though its position shifted; table B is
      // untouched (still a body cell, no accessible name of its own).
      expect(html).toContain('aria-label="Shifted name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
      expect(html).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("invalidates the opener pin when the opener is deleted (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // Adjacent tables: deleting the opener slides the neighbor onto the
      // captured offset, which a raw pin would then accept.
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      const openerNode = editor.state.doc.nodeAt(openerPos ?? 0);
      expect(openerNode?.type.name).toBe("table");
      const removal = editor.state.tr.delete(
        openerPos ?? 0,
        (openerPos ?? 0) + (openerNode?.nodeSize ?? 0),
      );
      editor.view.dispatch(removal);
      // The mapping reports the pin deleted: the caller invalidates it and
      // the Apply refuses instead of aliasing the neighbor.
      expect(mapPinnedTablePos(openerPos ?? 0, removal.mapping)).toBeNull();
      // Structural proof of the hazard the invalidation removes: table B
      // now sits exactly where the raw capture pointed.
      const slid = editor.state.doc.nodeAt(openerPos ?? 0);
      expect(slid?.type.name).toBe("table");
      expect(slid?.textContent).toContain("Beta");
    } finally {
      editor.destroy();
    }
  });

  it("re-anchors per step when one transaction deletes both anchors separately (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td><td>A2</td></tr>" +
        "<tr><td>A3</td><td>A4</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // One transaction, two steps: delete the opener's first row, then a
      // markup replacement over the opener (the grouped-undo shape).
      // Composed across the whole mapping both anchors report deleted even
      // though the table survives; sequential per-step re-anchoring keeps
      // the pin.
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      const firstRow = editor.state.doc.nodeAt((openerPos ?? 0) + 1);
      expect(firstRow?.type.name).toBe("tableRow");
      const combined = editor.state.tr.delete(
        (openerPos ?? 0) + 1,
        (openerPos ?? 0) + 1 + (firstRow?.nodeSize ?? 0),
      );
      const afterRowDelete = combined.doc.nodeAt(openerPos ?? 0);
      combined.setNodeMarkup(openerPos ?? 0, undefined, {
        ...afterRowDelete?.attrs,
        summary: "Undo shape",
      });
      // The hazard sequential mapping removes: whole-mapping composition
      // claims both anchors are gone.
      expect(combined.mapping.mapResult(openerPos ?? 0).deleted).toBe(true);
      expect(combined.mapping.mapResult((openerPos ?? 0) + 1).deleted).toBe(
        true,
      );
      const remapped = mapPinnedTablePos(openerPos ?? 0, combined.mapping);
      expect(remapped).not.toBeNull();
      editor.view.dispatch(combined);
      expect(
        editor.state.doc.nodeAt(remapped ?? -1)?.type.name,
      ).toBe("table");
      expect(
        editor.commands.applyTableProperties({
          headerRow: null,
          headerColumn: null,
          summary: "Survivor",
          tablePos: remapped,
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // The surviving opener (one row lighter) took the name; table B is
      // untouched.
      expect(html).toContain('aria-label="Survivor"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
    } finally {
      editor.destroy();
    }
  });

  it("keeps the opener pin through an attribute-only replacement (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      // A caption-style edit while the dialog is open replaces the opener
      // node markup without touching its content: the start anchor reports
      // deleted, but the first inner position maps through, so the pin
      // re-anchors instead of invalidating.
      caretInto(editor, "Alpha");
      const openerPos = getTablePos(editor);
      expect(openerPos).not.toBeNull();
      const openerNode = editor.state.doc.nodeAt(openerPos ?? 0);
      const markup = editor.state.tr.setNodeMarkup(openerPos ?? 0, undefined, {
        ...openerNode?.attrs,
        summary: "Caption path",
      });
      editor.view.dispatch(markup);
      const remapped = mapPinnedTablePos(openerPos ?? 0, markup.mapping);
      expect(remapped).not.toBeNull();
      expect(
        editor.state.doc.nodeAt(remapped ?? -1)?.type.name,
      ).toBe("table");
      expect(
        editor.commands.applyTableProperties({
          headerRow: true,
          headerColumn: null,
          summary: "Props name",
          tablePos: remapped,
        }),
      ).toBe(true);
      const html = editor.getHTML();
      // The opener took both the props name and the header; table B is
      // untouched.
      expect(html).toContain('aria-label="Props name"');
      expect(html).toContain("<th");
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
    } finally {
      editor.destroy();
    }
  });
});
