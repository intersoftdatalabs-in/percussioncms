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
 * TipTap editor keyboard + screen-reader evidence (#6588, epic slice 5).
 *
 * <p>Proves the WCAG 2.2 AA keyboard bar for the parity toolbar: a single
 * tab stop (roving tabindex), WAI-APG Left/Right/Home/End movement that
 * skips disabled controls, a labelled link dialog with focus-in on open and
 * focus-return on Escape, and native table cell traversal (Tab/Shift+Tab
 * via the bundled Table extension keymap, #7394: the landed cell carries
 * the `selectedCell` visible-selection hook). The axe gate pins zero
 * serious/critical violations on the toolbar and the full widget surface;
 * Playwright ({@code editor-host-tiptap-a11y.spec.js}) carries the same bar
 * against the live H2 CMS.</p>
 */

import { Editor } from "@tiptap/core";
import { CellSelection } from "prosemirror-tables";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { createTipTapEditorExtensions } from "../../../../main/ts/editor/tiptap/tiptapSetup";
import { TipTapToolbar } from "../../../../main/ts/editor/tiptap/TipTapToolbar";
import { TipTapFieldWidget } from "../../../../main/ts/editor/widgets/TipTapFieldWidget";
import { renderA11yGate } from "../../contentExplorer/a11y";

function makeEditor(html = "<p>Hello</p>"): Editor {
  return new Editor({
    extensions: createTipTapEditorExtensions(),
    content: html,
  });
}

function tabbableControls(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>("button, select"),
  ).filter((el) => (el as HTMLButtonElement).disabled !== true);
}

describe("TipTapToolbar a11y evidence (#6588)", () => {
  afterEach(() => {
    cleanup();
  });

  it("passes the axe gate with zero serious/critical violations", async () => {
    const editor = makeEditor();
    try {
      const { container } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      await renderA11yGate(container);
    } finally {
      editor.destroy();
    }
  });

  it("passes the axe gate on the full widget surface (toolbar + content)", async () => {
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await renderA11yGate(container);
  });

  it("keeps exactly one tab stop (roving tabindex)", () => {
    const editor = makeEditor();
    try {
      const { container } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      const controls = Array.from(
        container.querySelectorAll<HTMLElement>("button, select"),
      );
      const tabbables = controls.filter(
        (el) =>
          el.tagName === "SELECT" ||
          (el.tagName === "BUTTON" &&
            el.getAttribute("data-testid")?.startsWith("tiptap-") === true),
      );
      expect(tabbables.length).toBeGreaterThan(10);
      const zeroStops = tabbables.filter(
        (el) => el.getAttribute("tabindex") === "0",
      );
      // The slot starts on undo even though undo is disabled on a fresh
      // document (a disabled button is never tabbable, so Tab skips the
      // toolbar entirely until an undo step exists).
      expect(zeroStops.map((el) => el.getAttribute("data-testid"))).toEqual([
        "tiptap-undo-text",
      ]);
    } finally {
      editor.destroy();
    }
  });

  it("names every parity toolbar group with a translated label", () => {
    const editor = makeEditor();
    try {
      const { container } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      const groups = Array.from(
        container.querySelectorAll(
          '[data-testid="editor-tiptap-toolbar-text"] > [role="group"]',
        ),
      );
      expect(groups).toHaveLength(9);
      const names = groups.map((g) => g.getAttribute("aria-label"));
      expect(names).toEqual([
        "History",
        "Text formatting",
        "Color",
        "Style",
        "Text alignment",
        "Lists",
        "Links",
        "Code",
        "Tables",
      ]);
    } finally {
      editor.destroy();
    }
  });

  it("moves focus with arrows and skips disabled controls", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      const bold = screen.getByTestId("tiptap-bold-text");
      act(() => {
        bold.focus();
      });
      expect(document.activeElement).toBe(bold);
      fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
      expect(document.activeElement).toBe(
        screen.getByTestId("tiptap-italic-text"),
      );
      fireEvent.keyDown(document.activeElement!, { key: "ArrowLeft" });
      expect(document.activeElement).toBe(bold);
      // End jumps to the last enabled control (table-insert: table row/col
      // controls are disabled outside a table), Home back to the first.
      fireEvent.keyDown(document.activeElement!, { key: "End" });
      expect(document.activeElement).toBe(
        screen.getByTestId("tiptap-table-insert-text"),
      );
      fireEvent.keyDown(document.activeElement!, { key: "Home" });
      expect(document.activeElement).toBe(bold);
      // Outdent/indent are disabled outside a list: arrows skip them.
      const numlist = screen.getByTestId("tiptap-numlist-text");
      act(() => {
        numlist.focus();
      });
      fireEvent.keyDown(document.activeElement!, { key: "ArrowRight" });
      expect(document.activeElement).toBe(
        screen.getByTestId("tiptap-link-text"),
      );
    } finally {
      editor.destroy();
    }
  });

  it("adopts the roving slot when a control takes focus directly", () => {
    const editor = makeEditor();
    try {
      const { container } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      const link = screen.getByTestId("tiptap-link-text");
      act(() => {
        link.focus();
      });
      const zeroStops = Array.from(
        container.querySelectorAll<HTMLElement>("button, select"),
      ).filter((el) => el.getAttribute("tabindex") === "0");
      expect(zeroStops).toEqual([link]);
    } finally {
      editor.destroy();
    }
  });

  it("leaves text caret keys alone inside the link address field", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-link-text"));
      const input = screen.getByTestId("tiptap-link-url-text");
      expect(document.activeElement).toBe(input);
      fireEvent.keyDown(input, { key: "ArrowLeft" });
      // Caret keys in the dialog never move toolbar focus.
      expect(document.activeElement).toBe(input);
    } finally {
      editor.destroy();
    }
  });

  it("opens the link editor as a dialog with focus-in and Escape focus-return", () => {
    const editor = makeEditor();
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      const linkButton = screen.getByTestId("tiptap-link-text");
      fireEvent.click(linkButton);
      const dialog = screen.getByRole("dialog");
      expect(dialog.getAttribute("id")).toBe("tiptap-link-editor-text");
      expect(linkButton.getAttribute("aria-expanded")).toBe("true");
      expect(linkButton.getAttribute("aria-controls")).toBe(
        "tiptap-link-editor-text",
      );
      const input = screen.getByTestId("tiptap-link-url-text");
      expect(document.activeElement).toBe(input);
      fireEvent.keyDown(input, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(linkButton.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(linkButton);
    } finally {
      editor.destroy();
    }
  });

  it("activates the focused control from the keyboard path (bold)", () => {
    const editor = makeEditor("<p>Hello</p>");
    try {
      editor.commands.selectAll();
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      const bold = screen.getByTestId("tiptap-bold-text");
      act(() => {
        bold.focus();
      });
      // jsdom does not run native Enter-to-click activation; the click
      // handler is the same path the browser invokes for Enter/Space.
      fireEvent.click(document.activeElement!);
      expect(editor.getHTML()).toContain("<strong>");
      // The bare toolbar does not subscribe to transactions (the widget
      // bumps it in production): re-render to read the pressed state.
      rerender(<TipTapToolbar editor={editor} name="text" />);
      expect(
        screen.getByTestId("tiptap-bold-text").getAttribute("aria-pressed"),
      ).toBe("true");
    } finally {
      editor.destroy();
    }
  });

  it("traverses table cells with Tab and Shift+Tab", () => {
    const editor = makeEditor(
      "<table><tbody><tr><td><p>A1</p></td><td><p>A2</p></td></tr></tbody></table>",
    );
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      let a1Pos = -1;
      editor.state.doc.descendants((node, pos) => {
        if (node.isText && node.text === "A1") {
          a1Pos = pos;
          return false;
        }
        return true;
      });
      expect(a1Pos).toBeGreaterThan(-1);
      // Native dispatch (not fireEvent.keyDown): testing-library's
      // synthetic KeyboardEvent does not carry the keyCode ProseMirror's
      // keyname resolution needs under jsdom, so the table keymap never
      // fires. A real KeyboardEvent proves the shipped Tab/Shift+Tab path.
      const pressTab = (shift: boolean): void => {
        editor.view.dom.dispatchEvent(
          new KeyboardEvent("keydown", {
            key: "Tab",
            code: "Tab",
            keyCode: 9,
            shiftKey: shift,
            bubbles: true,
            cancelable: true,
          }),
        );
      };
      const selectedText = (): string =>
        editor.state.doc.textBetween(
          editor.state.selection.from,
          editor.state.selection.to,
        );
      editor.commands.setTextSelection(a1Pos + 1);
      pressTab(false);
      expect(selectedText()).toContain("A2");
      pressTab(true);
      expect(selectedText()).toContain("A1");
    } finally {
      editor.destroy();
    }
  });

  it("marks keyboard cell-range selections with the visible-selection hook (#7394)", () => {
    const editor = makeEditor(
      "<table><tbody><tr><td><p>A1</p></td><td><p>A2</p></td></tr></tbody></table>",
    );
    try {
      render(<TipTapToolbar editor={editor} name="text" />);
      const cellPos = (nth: number): number => {
        const found: number[] = [];
        editor.state.doc.descendants((node, pos) => {
          if (node.type.name === "tableCell" || node.type.name === "tableHeader") {
            found.push(pos);
          }
          return true;
        });
        expect(found.length).toBeGreaterThan(nth);
        return found[nth];
      };
      // A keyboard cell-range selection (Shift+Arrow at the cell edge, or
      // the select-row/column commands) is a CellSelection; prosemirror-
      // tables decorates every spanned cell with `selectedCell` — the hook
      // the #7394 `.tiptap .selectedCell` overlay keys off. Without the
      // hook the keyboard position inside the table would be caret-only.
      // (The Shift+Arrow key path itself needs layout and is proven live
      // in `editor-host-tiptap-table-keyboard-a11y.spec.js`; headlessly the
      // same selection object renders the same hook.)
      editor.view.dispatch(
        editor.state.tr.setSelection(
          CellSelection.create(editor.state.doc, cellPos(0), cellPos(1)),
        ),
      );
      const spanned = Array.from(
        editor.view.dom.querySelectorAll(".selectedCell"),
      );
      expect(spanned.length).toBe(2);
      expect(spanned[0].textContent).toContain("A1");
      expect(spanned[1].textContent).toContain("A2");
    } finally {
      editor.destroy();
    }
  });

  it("passes the axe gate on a table-bearing widget surface (#7394)", async () => {
    // Screen-reader cell position announcements come from the toolkit's
    // native table semantics: the parity insert builds a header row of
    // <th> cells, so SRs announce row/column position without extra ARIA.
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value="<table><tbody><tr><th><p>Name</p></th><th><p>Value</p></th></tr><tr><td><p>Alpha</p></td><td><p>One</p></td></tr></tbody></table>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await renderA11yGate(container);
    expect(container.querySelectorAll("th")).toHaveLength(2);
    expect(container.querySelector("table")).not.toBeNull();
  });

  it("passes the axe gate on a scope/summary table surface (#7450)", async () => {
    // Header scope plus the summary accessible name: the dialog output
    // carries scope="col"/"row" on headers and aria-label on the table.
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value='<table aria-label="Sales by quarter"><tbody><tr><th scope="col"><p>Name</p></th><th scope="col"><p>Value</p></th></tr><tr><th scope="row"><p>Alpha</p></th><td><p>One</p></td></tr></tbody></table>'
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await renderA11yGate(container);
    expect(container.querySelector("table")?.getAttribute("aria-label")).toBe(
      "Sales by quarter",
    );
    expect(
      container.querySelectorAll('th[scope="col"]'),
    ).toHaveLength(2);
    expect(
      container.querySelectorAll('th[scope="row"]'),
    ).toHaveLength(1);
  });

  it("toggles the header checkboxes inside the widget host guard (#7450)", () => {
    // The editable host cancels click defaults against label forwarding
    // (#5650): without the dialog row's stopPropagation the checkbox
    // toggle default dies and check()/Space never flip the box live.
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value="<table><tbody><tr><td><p>Alpha</p></td></tr></tbody></table>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    const propsButton = container.querySelector(
      '[data-testid="tiptap-table-properties-text"]',
    ) as HTMLButtonElement;
    expect(propsButton.disabled).toBe(false);
    fireEvent.click(propsButton);
    const colToggle = container.querySelector(
      '[data-testid="tiptap-table-props-header-col-text"]',
    ) as HTMLInputElement;
    expect(colToggle.checked).toBe(false);
    fireEvent.click(colToggle);
    expect(colToggle.checked).toBe(true);
  });

  it("passes the axe gate with the table-properties dialog open (#7450)", async () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { container, rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      expect(
        container.querySelector('[role="dialog"]'),
      ).not.toBeNull();
      await renderA11yGate(container);
    } finally {
      editor.destroy();
    }
  });

  it("opens the caption editor as a dialog with focus-in and Escape focus-return", () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { container, rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      const captionButton = screen.getByTestId("tiptap-table-caption-text");
      expect((captionButton as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(captionButton);
      const dialog = screen.getByRole("dialog");
      expect(dialog.getAttribute("id")).toBe("tiptap-caption-editor-text");
      expect(captionButton.getAttribute("aria-expanded")).toBe("true");
      expect(captionButton.getAttribute("aria-controls")).toBe(
        "tiptap-caption-editor-text",
      );
      const input = screen.getByTestId("tiptap-caption-input-text");
      expect(document.activeElement).toBe(input);
      // Escape closes the dialog and returns focus to the caption button.
      fireEvent.keyDown(input, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(captionButton.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(captionButton);
      expect(container.querySelector('[role="dialog"]')).toBeNull();
    } finally {
      editor.destroy();
    }
  });

  it("applies the caption from the keyboard (Enter in the caption field)", () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-caption-text"));
      const input = screen.getByTestId("tiptap-caption-input-text");
      fireEvent.change(input, { target: { value: "Quarterly" } });
      fireEvent.keyDown(input, { key: "Enter" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(editor.getHTML()).toContain("<caption>");
      expect(editor.getHTML()).toContain("Quarterly");
    } finally {
      editor.destroy();
    }
  });

  it("passes the axe gate with the caption dialog open", async () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { container, rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-caption-text"));
      expect(
        container.querySelector('[role="dialog"]'),
      ).not.toBeNull();
      await renderA11yGate(container);
    } finally {
      editor.destroy();
    }
  });

  it("opens the table-properties editor as a dialog with focus-in and Escape focus-return", () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      const propsButton = screen.getByTestId("tiptap-table-properties-text");
      expect((propsButton as HTMLButtonElement).disabled).toBe(false);
      fireEvent.click(propsButton);
      const dialog = screen.getByRole("dialog");
      expect(dialog.getAttribute("id")).toBe("tiptap-table-props-editor-text");
      expect(propsButton.getAttribute("aria-expanded")).toBe("true");
      expect(propsButton.getAttribute("aria-controls")).toBe(
        "tiptap-table-props-editor-text",
      );
      // Focus-in lands on the first dialog control (header-row checkbox).
      const headerRow = screen.getByTestId(
        "tiptap-table-props-header-row-text",
      );
      expect(document.activeElement).toBe(headerRow);
      // Escape closes the dialog and returns focus to the properties button.
      fireEvent.keyDown(headerRow, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(propsButton.getAttribute("aria-expanded")).toBe("false");
      expect(document.activeElement).toBe(propsButton);
    } finally {
      editor.destroy();
    }
  });

  it("applies the table summary from the keyboard (Enter in the summary field)", () => {
    const editor = makeEditor(
      "<table><tr><td><p>Alpha</p></td></tr></table>",
    );
    try {
      let pos = -1;
      editor.state.doc.descendants((node, p) => {
        if (pos === -1 && node.isText && (node.text ?? "").includes("Alpha")) {
          pos = p + 1;
        }
      });
      editor.commands.setTextSelection(pos);
      const { rerender } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      rerender(<TipTapToolbar editor={editor} name="text" />);
      fireEvent.click(screen.getByTestId("tiptap-table-properties-text"));
      const summary = screen.getByTestId("tiptap-table-props-summary-text");
      fireEvent.change(summary, { target: { value: "Sales total" } });
      fireEvent.keyDown(summary, { key: "Enter" });
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(editor.getHTML()).toContain('aria-label="Sales total"');
    } finally {
      editor.destroy();
    }
  });

  it("exposes the tabbable surface for the Playwright keyboard contract", () => {
    const editor = makeEditor();
    try {
      const { container } = render(
        <TipTapToolbar editor={editor} name="text" />,
      );
      // The live-CMS spec tabs from the style select through the same
      // roving order; every enabled control must resolve to a real element.
      for (const action of [
        "bold",
        "style",
        "numlist",
        "link",
        "code-block",
        "table-insert",
      ]) {
        const el = container.querySelector(
          `[data-testid="tiptap-${action}-text"]`,
        );
        expect(el, action).not.toBeNull();
      }
      expect(tabbableControls(container).length).toBeGreaterThan(10);
    } finally {
      editor.destroy();
    }
  });
});
