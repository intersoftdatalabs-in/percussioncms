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

import { Editor } from "@tiptap/core";
import { CellSelection, TableMap } from "@tiptap/pm/tables";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import { TipTapToolbar } from "../../../../main/ts/editor/tiptap/TipTapToolbar";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

describe("TipTapToolbar", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the parity toolbar groups", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      expect(screen.getByTestId("editor-tiptap-toolbar-text")).toBeTruthy();
      for (const action of [
        "undo",
        "redo",
        "bold",
        "italic",
        "underline",
        "strike",
        "text-color",
        "highlight-color",
        "text-style-clear",
        "bookmark",
        "quote",
        "bullist",
        "numlist",
        "outdent",
        "indent",
        "link",
        "unlink",
        "code-inline",
        "code-block",
        "table-insert",
        "table-add-row",
        "table-remove-row",
        "table-add-col",
        "table-remove-col",
        "table-merge-cells",
        "table-split-cell",
        "table-delete",
        "table-caption",
        "table-properties",
      ]) {
        expect(screen.getByTestId(`tiptap-${action}-text`)).toBeTruthy();
      }
      expect(screen.getByTestId("tiptap-style-text")).toBeTruthy();
    } finally {
      editor.destroy();
    }
  });

  it("toggles bold on the selection", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-bold-text"));
      expect(editor.getHTML()).toContain("<strong>Hello</strong>");
    } finally {
      editor.destroy();
    }
  });

  it("toggles a bullet list", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-bullist-text"));
      const html = editor.getHTML();
      expect(html).toContain("<ul>");
      expect(html).toContain("Hello");
    } finally {
      editor.destroy();
    }
  });

  it("renames and removes a bookmark selected across its outer boundaries (#8397 review)", () => {
    const editor = makeEditor('<p><a name="bm" id="bm">Section</a></p>');
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.setTextSelection({ from: 1, to: 10 });
      fireEvent.click(screen.getByTestId("tiptap-bookmark-text"));
      const input = screen.getByTestId("tiptap-anchor-name-text");
      expect((input as HTMLInputElement).value).toBe("bm");
      // #8823: example anchor placeholder now resolves via EDITOR_MSG/TMX.
      expect(input).toHaveAttribute("placeholder", "section-1");
      fireEvent.change(input, { target: { value: "renamed" } });
      fireEvent.click(screen.getByTestId("tiptap-anchor-apply-text"));
      expect(editor.getHTML()).toContain(
        '<a name="renamed" id="renamed">Section</a>',
      );
      // Remove through the dialog's empty-name path on the outer-boundary
      // selection.
      editor.commands.setTextSelection({ from: 1, to: 10 });
      fireEvent.click(screen.getByTestId("tiptap-bookmark-text"));
      const removeInput = screen.getByTestId("tiptap-anchor-name-text");
      expect((removeInput as HTMLInputElement).value).toBe("renamed");
      fireEvent.change(removeInput, { target: { value: "" } });
      fireEvent.click(screen.getByTestId("tiptap-anchor-apply-text"));
      expect(editor.getHTML()).toBe("<p>Section</p>");
    } finally {
      editor.destroy();
    }
  });

  it("toggles italic on the selection", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-italic-text"));
      expect(editor.getHTML()).toContain("<em>Hello</em>");
      expect(editor.isActive("italic")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("toggles an ordered list", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-numlist-text"));
      const html = editor.getHTML();
      expect(html).toContain("<ol>");
      expect(html).toContain("Hello");
      expect(editor.isActive("orderedList")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("indents a list item into a nested list and outdents it back (#7561)", () => {
    const editor = makeEditor("<ul><li><p>One</p></li><li><p>Two</p></li></ul>");
    // Toolbar active/disabled states read the editor on render (the host
    // re-renders after every transaction); put the caret in place first.
    const caretIntoSecondItem = () => {
      let anchor = -1;
      editor.state.doc.descendants((node, pos) => {
        if (anchor < 0 && node.isText && node.text?.includes("Two")) {
          anchor = pos + 1;
        }
      });
      expect(anchor).toBeGreaterThan(0);
      editor.commands.setTextSelection(anchor);
    };
    try {
      caretIntoSecondItem();
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      // Caret inside the second item: indent nests it under the first.
      fireEvent.click(screen.getByTestId("tiptap-indent-text"));
      expect(editor.getHTML()).toContain(
        "<li><p>One</p><ul><li><p>Two</p></li></ul></li>",
      );
      // Outdent lifts it back to a top-level sibling.
      caretIntoSecondItem();
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-outdent-text"));
      const html = editor.getHTML();
      expect(html).toContain("<li><p>Two</p></li>");
      expect(html).not.toContain("<li><p>One</p><ul>");
    } finally {
      editor.destroy();
    }
  });

  it("removes the link through the unlink control", () => {
    const editor = makeEditor('<p><a href="https://example.com/x">Hello</a></p>');
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      // The unlink control arms only inside a link.
      fireEvent.click(screen.getByTestId("tiptap-unlink-text"));
      expect(editor.getHTML()).not.toContain("<a");
      expect(editor.getHTML()).toContain("Hello");
    } finally {
      editor.destroy();
    }
  });

  it("disables unlink outside a link", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      expect(
        (screen.getByTestId("tiptap-unlink-text") as HTMLButtonElement).disabled,
      ).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("shows the empty-state hint and selects the existing address on open", () => {
    const editor = makeEditor('<p><a href="https://example.com/x">Hello</a></p>');
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId(
        "tiptap-link-url-text",
      ) as HTMLInputElement;
      // Empty-state copy: an empty address removes the link.
      expect(
        screen.getByText("Leave the address empty to remove the link."),
      ).toBeTruthy();
      expect(input.getAttribute("aria-describedby")).toBeTruthy();
      // Focus polish: editing an existing link selects its address so
      // typing replaces it instead of appending.
      expect(input.selectionStart).toBe(0);
      expect(input.selectionEnd).toBe(input.value.length);
      expect(input.value.length).toBeGreaterThan(0);
    } finally {
      editor.destroy();
    }
  });

  it("hides the remove-hint when the dialog adds a link to plain text", () => {
    const editor = makeEditor("<p>Hello</p>");
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId(
        "tiptap-link-url-text",
      ) as HTMLInputElement;
      // No link under the selection, so there is nothing to remove: the
      // hint stays out and no dangling describedby points at it (#7075
      // review).
      expect(
        screen.queryByText("Leave the address empty to remove the link."),
      ).toBeNull();
      expect(input.getAttribute("aria-describedby")).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("toggles inline code on the selection (#7561)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-code-inline-text"));
      expect(editor.getHTML()).toContain("<code>Hello</code>");
      expect(editor.isActive("code")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("toggles strikethrough on the selection (#7969)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-strike-text"));
      expect(editor.getHTML()).toContain("<s>Hello</s>");
      expect(editor.isActive("strike")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("toggles a blockquote around the paragraph (#7969)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-quote-text"));
      expect(editor.getHTML()).toContain("<blockquote>");
      expect(editor.isActive("blockquote")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("toggles a code block", () => {
    const editor = makeEditor("<p>var x = 1;</p>");
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-code-block-text"));
      expect(editor.getHTML()).toContain("<pre><code>var x = 1;</code></pre>");
    } finally {
      editor.destroy();
    }
  });

  it("stacks a link on inline code through the link dialog (#7681)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      // Inline code first, then the link dialog over the same range: the
      // pre-#7681 schema (StarterKit `excludes: "_"`) refused the second
      // mark, so setLink returned false and Apply closed the dialog with
      // no change. The stacked-marks port keeps code stackable instead.
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-code-inline-text"));
      expect(editor.isActive("code")).toBe(true);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "https://example.com/code" } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      // Success closes the dialog; both marks persist on the range.
      expect(screen.queryByTestId("tiptap-link-url-text")).toBeNull();
      const html = editor.getHTML();
      expect(html).toContain("<code>");
      expect(html).toContain('href="https://example.com/code"');
      editor.commands.selectAll();
      expect(editor.isActive("code")).toBe(true);
      expect(editor.isActive("link")).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("refuses a link loudly when the schema rejects the mark (#7681)", () => {
    const editor = makeEditor("<pre><code>var x = 1;</code></pre>");
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      // Code blocks take no marks, so setLink returns false here: Apply
      // must surface the refusal instead of closing silently with no
      // change (the pre-#7681 silent drop on code selections).
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "https://example.com/x" } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      expect(screen.getByText("That link address cannot be used.")).toBeTruthy();
      // Dialog stays open on the refused address; the document is unchanged.
      expect(screen.queryByTestId("tiptap-link-url-text")).not.toBeNull();
      expect(editor.getHTML()).not.toContain("<a");
    } finally {
      editor.destroy();
    }
  });

  it("applies a heading style through the style select", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.change(screen.getByTestId("tiptap-style-text"), {
        target: { value: "h1" },
      });
      expect(editor.getHTML()).toContain("<h1>Hello</h1>");
    } finally {
      editor.destroy();
    }
  });

  it("applies deeper heading levels through the style select (#7969)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      const select = screen.getByTestId("tiptap-style-text") as HTMLSelectElement;
      for (const level of ["h4", "h5", "h6"] as const) {
        fireEvent.change(select, { target: { value: level } });
        expect(editor.getHTML()).toContain(`<${level}>Hello</${level}>`);
        fireEvent.change(select, { target: { value: "p" } });
        expect(editor.getHTML()).toContain("<p>Hello</p>");
      }
    } finally {
      editor.destroy();
    }
  });

  it("centers the paragraph through the align control", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-align-center-text"));
      expect(editor.getHTML()).toContain("text-align: center");
    } finally {
      editor.destroy();
    }
  });

  it("applies a link address and refuses javascript: addresses", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "javascript:alert(1)" } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      expect(screen.getByText("That link address cannot be used.")).toBeTruthy();
      expect(editor.getHTML()).not.toContain("<a");
      fireEvent.change(input, { target: { value: "https://example.com/x" } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      expect(editor.getHTML()).toContain('<a href="https://example.com/x">Hello</a>');
    } finally {
      editor.destroy();
    }
  });

  it("collapses the selection after applying a link (#5932)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      expect(editor.state.selection.empty).toBe(false);
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "https://example.com/x" } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      // A leftover range here lets a fast follow-up Enter run
      // splitListItem against the stale selection and delete the list
      // item; the caret must settle synchronously on apply.
      expect(editor.state.selection.empty).toBe(true);
      expect(editor.getHTML()).toContain('<a href="https://example.com/x">Hello</a>');
    } finally {
      editor.destroy();
    }
  });

  it("collapses the selection after removing a link with an empty address", () => {
    const editor = makeEditor('<p><a href="https://example.com/x">Hello</a></p>');
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      editor.commands.selectAll();
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text") as HTMLInputElement;
      fireEvent.change(input, { target: { value: "  " } });
      fireEvent.click(screen.getByTestId("tiptap-link-apply-text"));
      expect(editor.state.selection.empty).toBe(true);
      expect(editor.getHTML()).not.toContain("<a");
    } finally {
      editor.destroy();
    }
  });

  it("inserts a table and removes a row", () => {
    const editor = makeEditor();
    try {
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-insert-text"));
      // Production re-renders the toolbar on every editor transaction
      // (TipTapFieldWidget bumps state); refresh the command states here.
      rerender(<TipTapToolbar editor={editor} name="text" />);
      // TipTap 3 serializes column bookkeeping (colgroup/width styles);
      // the round-trip normalizer already accepts that representation.
      expect(editor.getHTML()).toContain("<table");
      const rowsBefore = (editor.getHTML().match(/<tr>/g) ?? []).length;
      expect(rowsBefore).toBe(3);
      fireEvent.click(screen.getByTestId("tiptap-table-remove-row-text"));
      const rowsAfter = (editor.getHTML().match(/<tr>/g) ?? []).length;
      expect(rowsAfter).toBe(rowsBefore - 1);
    } finally {
      editor.destroy();
    }
  });

  it("edits table structure through every toolbar control (#7393)", () => {
    const editor = makeEditor();
    try {
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      const refresh = (): void => {
        // Production re-renders the toolbar on every editor transaction
        // (TipTapFieldWidget bumps state); refresh the command states here.
        rerender(<TipTapToolbar editor={editor} name="text" />);
      };
      const press = (action: string): void => {
        fireEvent.click(screen.getByTestId(`tiptap-${action}-text`));
        refresh();
      };
      const firstCell = (): void => {
        for (let i = 0; i < 20; i += 1) {
          editor.commands.goToPreviousCell();
        }
      };
      const nextCell = (steps: number): void => {
        for (let i = 0; i < steps; i += 1) {
          editor.commands.goToNextCell();
        }
      };
      press("table-insert");
      expect(editor.getHTML()).toContain("<table");
      expect((editor.getHTML().match(/<tr>/g) ?? []).length).toBe(3);
      // Every structure control arms once the selection is in the table.
      for (const action of [
        "table-add-row",
        "table-remove-row",
        "table-add-col",
        "table-remove-col",
        "table-delete",
      ]) {
        expect(
          (screen.getByTestId(`tiptap-${action}-text`) as HTMLButtonElement).disabled,
        ).toBe(false);
      }
      press("table-add-row");
      expect((editor.getHTML().match(/<tr>/g) ?? []).length).toBe(4);
      press("table-add-col");
      expect((editor.getHTML().match(/<th>/g) ?? []).length).toBe(4);
      // Steer into the added header cell so remove-col drops that column.
      firstCell();
      nextCell(3);
      press("table-remove-col");
      expect((editor.getHTML().match(/<th>/g) ?? []).length).toBe(3);
      // Steer into the first body cell so remove-row drops a body row and
      // the header row survives.
      firstCell();
      nextCell(3);
      press("table-remove-row");
      expect((editor.getHTML().match(/<tr>/g) ?? []).length).toBe(3);
      expect((editor.getHTML().match(/<th>/g) ?? []).length).toBe(3);
      press("table-delete");
      expect(editor.getHTML()).not.toContain("<table");
    } finally {
      editor.destroy();
    }
  });

  it("merges and splits table cells through the toolbar (#7969)", () => {
    const editor = makeEditor();
    try {
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      const refresh = (): void => {
        // Production re-renders the toolbar on every editor transaction
        // (TipTapFieldWidget bumps state); refresh the command states here.
        rerender(<TipTapToolbar editor={editor} name="text" />);
      };
      const mergeButton = (): HTMLButtonElement =>
        screen.getByTestId(
          "tiptap-table-merge-cells-text",
        ) as HTMLButtonElement;
      const splitButton = (): HTMLButtonElement =>
        screen.getByTestId("tiptap-table-split-cell-text") as HTMLButtonElement;
      // A caret (even inside a table) selects no cell range, so neither
      // control arms — like the TinyMCE table plugin's merge/split.
      expect(mergeButton().disabled).toBe(true);
      expect(splitButton().disabled).toBe(true);
      fireEvent.click(screen.getByTestId("tiptap-table-insert-text"));
      refresh();
      expect(mergeButton().disabled).toBe(true);
      const cellPos = (nth: number): number => {
        const found: number[] = [];
        editor.state.doc.descendants((node, pos) => {
          if (
            node.type.name === "tableCell" ||
            node.type.name === "tableHeader"
          ) {
            found.push(pos);
          }
          return true;
        });
        expect(found.length).toBeGreaterThan(nth);
        return found[nth];
      };
      // A two-cell range arms merge; split stays off (no spanned cell yet).
      editor.view.dispatch(
        editor.state.tr.setSelection(
          CellSelection.create(editor.state.doc, cellPos(0), cellPos(1)),
        ),
      );
      refresh();
      expect(mergeButton().disabled).toBe(false);
      expect(splitButton().disabled).toBe(true);
      fireEvent.click(screen.getByTestId("tiptap-table-merge-cells-text"));
      refresh();
      expect(editor.getHTML()).toContain('colspan="2"');
      // Steer a caret into the merged cell: split arms on the spanned cell
      // and restores the two original cells.
      let caret = -1;
      let tablePos = -1;
      editor.state.doc.descendants((node, pos) => {
        if (tablePos < 0 && node.type.name === "table") {
          tablePos = pos;
        } else if (
          caret < 0 &&
          tablePos >= 0 &&
          pos > tablePos &&
          node.isTextblock
        ) {
          caret = pos + 1;
        }
      });
      expect(caret).toBeGreaterThan(0);
      editor.commands.setTextSelection(caret);
      refresh();
      expect(splitButton().disabled).toBe(false);
      fireEvent.click(screen.getByTestId("tiptap-table-split-cell-text"));
      expect(editor.getHTML()).not.toContain("colspan");
    } finally {
      editor.destroy();
    }
  });

  it("disables table row controls outside a table", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      expect(
        (screen.getByTestId("tiptap-table-remove-row-text") as HTMLButtonElement).disabled,
      ).toBe(true);
      expect(
        (screen.getByTestId("tiptap-table-delete-text") as HTMLButtonElement).disabled,
      ).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("exposes full accessible names for glyph buttons (label-in-name)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      // Accessible name comes from content (not aria-label), so the
      // visible glyph can never mismatch the name (axe label-in-name).
      expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Numbered list" })).toBeTruthy();
      expect(screen.getByRole("button", { name: "Insert table" })).toBeTruthy();
    } finally {
      editor.destroy();
    }
  });

  it("renders disabled controls before the editor mounts", () => {
    render(<TipTapToolbar editor={null} name="text" />);
    expect(
      (screen.getByTestId("tiptap-bold-text") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("tiptap-bullist-text") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("disables the table-caption control outside a table", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      expect(
        (screen.getByTestId("tiptap-table-caption-text") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("edits a table caption through the caption dialog (#7448)", () => {
    const editor = makeEditor();
    try {
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      const refresh = (): void => {
        rerender(<TipTapToolbar editor={editor} name="text" />);
      };
      fireEvent.click(screen.getByTestId("tiptap-table-insert-text"));
      refresh();
      // The caption control arms once the selection is in the new table.
      expect(
        (screen.getByTestId("tiptap-table-caption-text") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
      fireEvent.click(screen.getByTestId("tiptap-table-caption-text"));
      const input = screen.getByTestId(
        "tiptap-caption-input-text",
      ) as HTMLInputElement;
      // No caption yet, so no remove hint and no dangling describedby.
      expect(
        screen.queryByText("Leave the caption empty to remove it."),
      ).toBeNull();
      expect(input.getAttribute("aria-describedby")).toBeNull();
      fireEvent.change(input, { target: { value: "Sales" } });
      fireEvent.click(screen.getByTestId("tiptap-caption-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain("<caption>Sales</caption>");
      expect(html.indexOf("<caption>")).toBeLessThan(html.indexOf("<tr>"));
      // A leftover range here would let a fast follow-up Enter run against
      // a stale selection (link-dialog parity, #5932).
      expect(editor.state.selection.empty).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("prefills the caption dialog and removes the caption on empty apply (#7448)", () => {
    const editor = makeEditor(
      "<table><caption>Quarterly results</caption>" +
        "<tr><td>Alpha</td></tr></table>",
    );
    try {
      // Steer the caret into the table body (document-edge selections are
      // outside every table node).
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-caption-text"));
      const input = screen.getByTestId(
        "tiptap-caption-input-text",
      ) as HTMLInputElement;
      expect(input.value).toBe("Quarterly results");
      // Editing an existing caption names the empty-removes contract.
      expect(
        screen.getByText("Leave the caption empty to remove it."),
      ).toBeTruthy();
      expect(input.getAttribute("aria-describedby")).toBeTruthy();
      fireEvent.change(input, { target: { value: "  " } });
      fireEvent.click(screen.getByTestId("tiptap-caption-apply-text"));
      expect(editor.getHTML()).not.toContain("<caption>");
    } finally {
      editor.destroy();
    }
  });

  it("disables the table-properties control outside a table (#7450)", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      expect(
        (screen.getByTestId("tiptap-table-properties-text") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("edits header scope and summary through the properties dialog (#7450)", () => {
    const editor = makeEditor("<table><tr><td>Name</td><td>1</td></tr></table>");
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Name")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      // The properties control arms once the selection is in the table.
      expect(
        (screen.getByTestId("tiptap-table-properties-text") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // Prefill: plain table means unchecked toggles and an empty summary
      // with no remove hint and no dangling describedby.
      const rowToggle = screen.getByTestId(
        "tiptap-table-props-header-row-text",
      ) as HTMLInputElement;
      const colToggle = screen.getByTestId(
        "tiptap-table-props-header-col-text",
      ) as HTMLInputElement;
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      expect(rowToggle.checked).toBe(false);
      expect(colToggle.checked).toBe(false);
      expect(summary.value).toBe("");
      expect(
        screen.queryByText("Leave the summary empty to remove it."),
      ).toBeNull();
      expect(summary.getAttribute("aria-describedby")).toBeNull();
      fireEvent.click(rowToggle);
      fireEvent.click(colToggle);
      fireEvent.change(summary, { target: { value: "Sales" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      expect(html).toContain('aria-label="Sales"');
      expect(html).toContain('<th scope="col"><p>Name</p></th>');
      // A leftover range here would let a fast follow-up Enter run against
      // a stale selection (link-dialog parity, #5932).
      expect(editor.state.selection.empty).toBe(true);
    } finally {
      editor.destroy();
    }
  });

  it("prefills the properties dialog and removes the summary on empty apply (#7450)", () => {
    const editor = makeEditor(
      '<table aria-label="Sales">' +
        '<tr><th scope="col">Name</th><th scope="col">Value</th></tr>' +
        "<tr><td>Alpha</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      const rowToggle = screen.getByTestId(
        "tiptap-table-props-header-row-text",
      ) as HTMLInputElement;
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      expect(rowToggle.checked).toBe(true);
      expect(summary.value).toBe("Sales");
      // Editing an existing summary names the empty-removes contract.
      expect(
        screen.getByText("Leave the summary empty to remove it."),
      ).toBeTruthy();
      expect(summary.getAttribute("aria-describedby")).toBeTruthy();
      fireEvent.change(summary, { target: { value: "  " } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      expect(editor.getHTML()).not.toContain("aria-label");
      // Untouched header row survives the summary-only apply.
      expect(editor.getHTML()).toContain('scope="col"');
    } finally {
      editor.destroy();
    }
  });

  it("applies the properties dialog to the opener table after the selection moves (#7479)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // The dialog is open on table A; the author clicks into table B
      // before applying (the #7479 cross-table wander).
      let beta = -1;
      editor.state.doc.descendants((node, p) => {
        if (beta === -1 && node.isText && (node.text ?? "").includes("Beta")) {
          beta = p + 1;
        }
      });
      editor.commands.setTextSelection(beta);
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      fireEvent.change(summary, { target: { value: "Opener name" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      // Table A took the name; table B is untouched.
      expect(html).toContain('aria-label="Opener name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
      expect(html).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("keeps the opener pin on the opener through an edit above it (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // The dialog is open on table A; the author inserts a paragraph at
      // the document start before applying. The raw capture is stale from
      // here on — the tracking effect maps it forward through the insert.
      expect(
        editor.commands.insertContentAt(0, "<p>Lead</p>"),
      ).toBe(true);
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      fireEvent.change(summary, { target: { value: "Shifted name" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      // Table A still took the name even though its position shifted;
      // table B is untouched.
      expect(html).toContain('aria-label="Shifted name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
      expect(html).not.toContain("<th");
    } finally {
      editor.destroy();
    }
  });

  it("maps the opener pin through plugin-appended repair above it (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // The dialog is open on table A; the author pastes a ragged table
      // above it. Table repair appends a fixup transaction whose mapping
      // the root transaction never sees — the tracker must map through
      // both, or the pin lands inside the inserted table and refuses.
      expect(
        editor.commands.insertContentAt(
          0,
          "<table><tr><td>X</td></tr><tr><td>Y</td><td>Z</td></tr></table>",
        ),
      ).toBe(true);
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      fireEvent.change(summary, { target: { value: "Repaired name" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      // Table A still took the name; the repaired insert and table B are
      // untouched (exactly one accessible name in the document).
      expect(html).toContain('aria-label="Repaired name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
    } finally {
      editor.destroy();
    }
  });

  it("keeps the opener pin through a caption edit mid-dialog (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<p>Between</p>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // The dialog is open on table A; a caption edit lands on the same
      // table before applying. The caption command replaces the opener
      // markup (attribute-only), which the naive offset map reads as
      // deleted — the inner re-anchor keeps the pin instead.
      expect(editor.commands.setTableCaption("Cap")).toBe(true);
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      fireEvent.change(summary, { target: { value: "Props name" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      // Table A kept its caption and took the props name; table B is
      // untouched.
      expect(html).toContain("Cap");
      expect(html).toContain('aria-label="Props name"');
      expect(html.match(/aria-label/g)).toHaveLength(1);
      expect(html).toContain("<td><p>Beta</p></td>");
    } finally {
      editor.destroy();
    }
  });

  it("refuses the properties apply when the opener is deleted mid-dialog (#7490)", () => {
    const editor = makeEditor(
      "<table><tr><td>Alpha</td></tr></table>" +
        "<table><tr><td>Beta</td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(<TipTapToolbar editor={editor} name="text" />);
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      // The dialog is open on table A; the author deletes the opener
      // table before applying. Table B slides onto the captured offset,
      // but the pin is already invalidated, so Apply refuses.
      expect(editor.commands.deleteTable()).toBe(true);
      const summary = screen.getByTestId(
        "tiptap-table-props-summary-text",
      ) as HTMLInputElement;
      fireEvent.change(summary, { target: { value: "Nowhere" } });
      fireEvent.click(screen.getByTestId("tiptap-table-props-apply-text"));
      const html = editor.getHTML();
      expect(html).not.toContain("Nowhere");
      expect(html).not.toContain("aria-label");
      // The neighbor survives untouched: still a plain body cell.
      expect(html).toContain("<td><p>Beta</p></td>");
      expect(html).not.toContain("<th");
      // The refusal closes the dialog like the stale-pin contract.
      expect(
        screen.queryByTestId("tiptap-table-props-summary-text"),
      ).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("closes the properties dialog on Escape and refocuses the button (#7450)", () => {
    const editor = makeEditor("<table><tr><td>Alpha</td></tr></table>");
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      expect(screen.getByTestId("tiptap-table-props-summary-text")).toBeTruthy();
      fireEvent.keyDown(screen.getByTestId("tiptap-table-props-summary-text"), {
        key: "Escape",
      });
      expect(screen.queryByTestId("tiptap-table-props-summary-text")).toBeNull();
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "tiptap-table-properties-text",
      );
    } finally {
      editor.destroy();
    }
  });
  it("closes the caption dialog on Escape and refocuses the button (#7448)", () => {
    const editor = makeEditor("<table><tr><td>Alpha</td></tr></table>");
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-caption-text"));
      expect(screen.getByTestId("tiptap-caption-input-text")).toBeTruthy();
      fireEvent.keyDown(screen.getByTestId("tiptap-caption-input-text"), {
        key: "Escape",
      });
      expect(screen.queryByTestId("tiptap-caption-input-text")).toBeNull();
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "tiptap-table-caption-text",
      );
    } finally {
      editor.destroy();
    }
  });

  it("arms table-properties on a large table without a per-cell scan (#7480)", () => {
    // Regression pin for the per-render enablement fast path. Before
    // #7480 the toolbar computed enablement with getTablePropertiesState,
    // which collects every direct-child cell and runs TableMap.findCell
    // per cell (quadratic — ~100 ms on a 1000x20 table) on every render,
    // even with the dialog closed. Enablement now only walks the
    // selection ancestry (getTablePos), so rendering must stay at a
    // probe-handful of grid lookups; the full scan runs only when the
    // dialog opens. The bound below has wide margins: a per-cell scan of
    // this table issues thousands of findCell calls, while the table
    // command enablement probes issue a single-digit handful.
    const rows: string[] = [];
    for (let r = 0; r < 150; r += 1) {
      const cells: string[] = [];
      for (let c = 0; c < 12; c += 1) {
        cells.push(`<td>R${r}C${c}</td>`);
      }
      rows.push(`<tr>${cells.join("")}</tr>`);
    }
    const editor = makeEditor(`<table>${rows.join("")}</table><p>After</p>`);
    const findCell = vi.spyOn(TableMap.prototype, "findCell");
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (
          pos === -1 &&
          node.isText &&
          (node.text ?? "").includes("R75C6")
        ) {
          pos = p + 1;
        }
      });
      expect(pos).toBeGreaterThan(-1);
      editor.commands.setTextSelection(pos);
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      // Enabled inside the table with no per-cell grid scan.
      expect(
        (
          screen.getByTestId(
            "tiptap-table-properties-text",
          ) as HTMLButtonElement
        ).disabled,
      ).toBe(false);
      expect(findCell.mock.calls.length).toBeLessThan(40);
      // The deferred full read still runs when the dialog opens, so the
      // prefill keeps working on the same large table.
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      expect(
        screen.getByTestId("tiptap-table-props-summary-text"),
      ).toBeTruthy();
      expect(findCell.mock.calls.length).toBeGreaterThanOrEqual(150 * 12);
    } finally {
      findCell.mockRestore();
      editor.destroy();
    }
  });
});
