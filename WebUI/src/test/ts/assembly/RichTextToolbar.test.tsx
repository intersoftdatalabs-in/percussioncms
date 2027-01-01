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

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RichTextToolbar } from "../../../main/ts/assembly/RichTextToolbar";

function makeTarget(html: string): HTMLElement {
  const el = document.createElement("div");
  el.innerHTML = html;
  document.body.appendChild(el);
  return el;
}

describe("RichTextToolbar", () => {
  afterEach(() => {
    cleanup();
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("renders nothing without a target", () => {
    const { container } = render(
      <RichTextToolbar target={null} fieldName="body" fieldLabel="Body" />,
    );
    expect(container.querySelector('[data-testid="assembly-rich-toolbar"]')).toBeNull();
  });

  it("applies bold to the inline region and reports the markup", () => {
    const target = makeTarget("<p>About the site</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    expect(screen.getByTestId("assembly-rich-toolbar")).toHaveProperty(
      "tagName",
      "DIV",
    );
    expect(
      screen.getByTestId("assembly-rich-toolbar").getAttribute("role"),
    ).toBe("toolbar");
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(target.innerHTML).toContain("<strong>");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    expect(screen.getByTestId("assembly-rich-bold").getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("toggles a bulleted list on the region", () => {
    const target = makeTarget("<p>one</p><p>two</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent.click(screen.getByTestId("assembly-rich-bullet"));
    expect(target.querySelectorAll("ul > li")).toHaveLength(2);
    expect(screen.getByTestId("assembly-rich-bullet").getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("applies a safe link in two steps and refuses an unsafe one", () => {
    const target = makeTarget("<p>Home page</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    // The address field stays off the Tab order (single Tab stop).
    expect(screen.getByTestId("assembly-rich-link-url").getAttribute("tabindex")).toBe("-1");
    // First activation focuses the address field without writing.
    fireEvent.click(screen.getByTestId("assembly-rich-link"));
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-link-url"));
    expect(target.querySelector("a")).toBeNull();
    expect(onApplied).not.toHaveBeenCalled();
    fireEvent.change(screen.getByTestId("assembly-rich-link-url"), {
      target: { value: "javascript:alert(1)" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-link"));
    expect(screen.getByTestId("assembly-rich-link-error")).toBeTruthy();
    expect(target.querySelector("a")).toBeNull();
    fireEvent.change(screen.getByTestId("assembly-rich-link-url"), {
      target: { value: "https://example.com" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-link"));
    expect(screen.queryByTestId("assembly-rich-link-error")).toBeNull();
    expect(target.querySelector("a")?.getAttribute("href")).toBe(
      "https://example.com",
    );
  });

  it("roves the single Tab stop with arrow keys and closes with Escape", () => {
    const target = makeTarget("<p>About the site</p>");
    const onClose = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onClose={onClose}
      />,
    );
    // The block-format select leads the roving order (#9665).
    const blockFormat = screen.getByTestId("assembly-rich-block-format");
    const blockquote = screen.getByTestId("assembly-rich-blockquote");
    const bold = screen.getByTestId("assembly-rich-bold");
    const italic = screen.getByTestId("assembly-rich-italic");
    expect(blockFormat.getAttribute("tabindex")).toBe("0");
    expect(bold.getAttribute("tabindex")).toBe("-1");
    blockFormat.focus();
    fireEvent.keyDown(blockFormat, { key: "ArrowRight" });
    expect(document.activeElement).toBe(blockquote);
    fireEvent.keyDown(blockquote, { key: "ArrowRight" });
    expect(document.activeElement).toBe(bold);
    expect(bold.getAttribute("tabindex")).toBe("0");
    expect(blockFormat.getAttribute("tabindex")).toBe("-1");
    fireEvent.keyDown(bold, { key: "ArrowRight" });
    expect(document.activeElement).toBe(italic);
    fireEvent.keyDown(italic, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(bold);
    fireEvent.keyDown(bold, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-clear"));
    fireEvent.keyDown(screen.getByTestId("assembly-rich-clear"), { key: "Home" });
    expect(document.activeElement).toBe(blockFormat);
    fireEvent.keyDown(blockFormat, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("leaves the action button without a pressed state", () => {
    const target = makeTarget("<p><strong>Bold</strong> text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    expect(screen.getByTestId("assembly-rich-clear").hasAttribute("aria-pressed")).toBe(false);
    expect(screen.getByTestId("assembly-rich-bold").getAttribute("aria-pressed")).toBe("true");
  });

  it("refreshes pressed states when the region is edited directly", () => {
    const target = makeTarget("<p>plain</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    expect(
      screen.getByTestId("assembly-rich-bold").getAttribute("aria-pressed"),
    ).toBe("false");
    target.innerHTML = "<p><strong>bold</strong></p>";
    fireEvent.input(target);
    expect(
      screen.getByTestId("assembly-rich-bold").getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("hides the browse triggers without callbacks", () => {
    const target = makeTarget("<p>About the site</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    expect(screen.queryByTestId("assembly-rich-link-browse")).toBeNull();
    expect(screen.queryByTestId("assembly-rich-image-browse")).toBeNull();
  });

  it("hands the selection snapshot to the browse callbacks (#9571)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onBrowseManagedLink = vi.fn();
    const onBrowseManagedImage = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onBrowseManagedLink={onBrowseManagedLink}
        onBrowseManagedImage={onBrowseManagedImage}
      />,
    );
    // Select "About" inside the region before activating a browse trigger.
    const text = target.querySelector("p")?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 0);
    range.setEnd(text, 5);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);

    fireEvent.click(screen.getByTestId("assembly-rich-link-browse"));
    expect(onBrowseManagedLink).toHaveBeenCalledTimes(1);
    const linkSnapshot = onBrowseManagedLink.mock.calls[0][0] as Range;
    expect(linkSnapshot).not.toBeNull();
    expect(linkSnapshot.toString()).toBe("About");

    fireEvent.click(screen.getByTestId("assembly-rich-image-browse"));
    expect(onBrowseManagedImage).toHaveBeenCalledTimes(1);
    const imageSnapshot = onBrowseManagedImage.mock.calls[0][0] as Range;
    expect(imageSnapshot.toString()).toBe("About");

    // Browse buttons are action buttons: no pressed state.
    expect(
      screen.getByTestId("assembly-rich-link-browse").hasAttribute("aria-pressed"),
    ).toBe(false);
    expect(
      screen.getByTestId("assembly-rich-image-browse").hasAttribute("aria-pressed"),
    ).toBe(false);
    selection?.removeAllRanges();
  });

  it("keeps End/Home travel anchored on the grown button order", () => {
    const target = makeTarget("<p>About the site</p>");
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onBrowseManagedLink={vi.fn()}
        onBrowseManagedImage={vi.fn()}
      />,
    );
    const bold = screen.getByTestId("assembly-rich-bold");
    bold.focus();
    fireEvent.keyDown(bold, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-clear"));
    fireEvent.keyDown(screen.getByTestId("assembly-rich-clear"), {
      key: "ArrowLeft",
    });
    expect(document.activeElement).toBe(
      screen.getByTestId("assembly-rich-image-browse"),
    );
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(
      screen.getByTestId("assembly-rich-link-browse"),
    );
  });

  it("clears formatting on demand", () => {
    const target = makeTarget("<p><strong>Bold</strong> text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent.click(screen.getByTestId("assembly-rich-clear"));
    expect(target.textContent).toBe("Bold text");
    expect(target.querySelector("strong")).toBeNull();
  });

  it("switches the block format from the selector and reports the markup (#9665)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const select = screen.getByTestId("assembly-rich-block-format") as HTMLSelectElement;
    expect(select.value).toBe("P");
    fireEvent.change(select, { target: { value: "H2" } });
    expect(target.querySelector("h2")?.textContent).toBe("About the site");
    expect(select.value).toBe("H2");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    fireEvent.change(select, { target: { value: "H4" } });
    expect(target.querySelector("h4")?.textContent).toBe("About the site");
    fireEvent.change(select, { target: { value: "P" } });
    expect(target.querySelector("p")?.textContent).toBe("About the site");
    expect(target.querySelector("h4")).toBeNull();
  });

  it("toggles blockquote with a pressed state (#9665)", () => {
    const target = makeTarget("<p>Quoted line</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    const quote = screen.getByTestId("assembly-rich-blockquote");
    expect(quote.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(quote);
    expect(target.querySelector("blockquote p")?.textContent).toBe("Quoted line");
    expect(quote.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(quote);
    expect(target.querySelector("blockquote")).toBeNull();
    expect(quote.getAttribute("aria-pressed")).toBe("false");
  });

  it("keeps Unlink disabled outside a link and removes the link inside one (#9665)", () => {
    const target = makeTarget(
      '<p>See <a href="https://example.com">the site</a> now</p>',
    );
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const unlink = screen.getByTestId("assembly-rich-unlink") as HTMLButtonElement;
    // No selection yet: whole-region state reports a link exists, so the
    // button starts enabled; move the caret to plain text to disarm it.
    expect(unlink.disabled).toBe(false);
    const paragraph = target.querySelector("p") as HTMLElement;
    const plainText = paragraph.firstChild as Text;
    let range = document.createRange();
    range.setStart(plainText, 1);
    range.collapse(true);
    let selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    fireEvent(document, new Event("selectionchange"));
    expect(unlink.disabled).toBe(true);

    const anchor = target.querySelector("a") as HTMLElement;
    range = document.createRange();
    range.setStart(anchor.firstChild as Text, 2);
    range.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(range);
    fireEvent(document, new Event("selectionchange"));
    expect(unlink.disabled).toBe(false);
    unlink.focus();
    fireEvent.click(unlink);
    expect(target.querySelector("a")).toBeNull();
    expect(target.textContent).toBe("See the site now");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    // Unlink disabled itself by removing the link: the single Tab stop must
    // move to the next enabled control (Clear), never rest on the disabled
    // button (#9665 review round 2).
    expect(unlink.disabled).toBe(true);
    expect(unlink.getAttribute("tabindex")).toBe("-1");
    expect(screen.getByTestId("assembly-rich-clear").getAttribute("tabindex")).toBe("0");
    selection?.removeAllRanges();
  });

  it("skips the disabled Unlink in arrow-key travel (#9665)", () => {
    const target = makeTarget("<p>plain text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    const clear = screen.getByTestId("assembly-rich-clear");
    clear.focus();
    fireEvent.keyDown(clear, { key: "ArrowLeft" });
    // Unlink is disabled (no link), so travel lands on the link button.
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-link"));
  });

  it("toggles strikethrough, subscript, and superscript with pressed states (#9845)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const strike = screen.getByTestId("assembly-rich-strikethrough");
    expect(strike.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(strike);
    expect(target.querySelector("s")).not.toBeNull();
    expect(strike.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(strike);
    expect(target.querySelector("s")).toBeNull();
    expect(strike.getAttribute("aria-pressed")).toBe("false");

    const sub = screen.getByTestId("assembly-rich-subscript");
    fireEvent.click(sub);
    expect(target.querySelector("sub")).not.toBeNull();
    expect(sub.getAttribute("aria-pressed")).toBe("true");

    const sup = screen.getByTestId("assembly-rich-superscript");
    fireEvent.click(sup);
    expect(target.querySelector("sup")).not.toBeNull();
    expect(sup.getAttribute("aria-pressed")).toBe("true");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
  });

  it("inserts a horizontal rule and reports the markup (#9845)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const hrule = screen.getByTestId("assembly-rich-hrule");
    // Action button: no pressed state.
    expect(hrule.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(hrule);
    expect(target.querySelector("hr")).not.toBeNull();
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
  });

  it("keeps table-edit controls disabled outside a table (#9845)", () => {
    const target = makeTarget("<p>plain text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    for (const testId of [
      "assembly-rich-table-add-row",
      "assembly-rich-table-delete-row",
      "assembly-rich-table-add-col",
      "assembly-rich-table-delete-col",
      "assembly-rich-table-delete",
    ]) {
      expect((screen.getByTestId(testId) as HTMLButtonElement).disabled).toBe(true);
    }
    // Insert stays available everywhere.
    expect(
      (screen.getByTestId("assembly-rich-table-insert") as HTMLButtonElement).disabled,
    ).toBe(false);
  });

  it("inserts a table, arms the edit controls, and grows it (#9845)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-rich-table-insert"));
    expect(target.querySelectorAll("table tr")).toHaveLength(3);
    expect(target.querySelectorAll("table th")).toHaveLength(3);
    // The insert parks the caret in the first body cell, so the edit
    // controls arm without another click into the region.
    const addRow = screen.getByTestId(
      "assembly-rich-table-add-row",
    ) as HTMLButtonElement;
    expect(addRow.disabled).toBe(false);
    fireEvent.click(addRow);
    expect(target.querySelectorAll("table tr")).toHaveLength(4);
    fireEvent.click(screen.getByTestId("assembly-rich-table-add-col"));
    expect(target.querySelectorAll("table tr")[0].children).toHaveLength(4);
    fireEvent.click(screen.getByTestId("assembly-rich-table-delete-row"));
    expect(target.querySelectorAll("table tr")).toHaveLength(3);
    fireEvent.click(screen.getByTestId("assembly-rich-table-delete-col"));
    expect(target.querySelectorAll("table tr")[0].children).toHaveLength(3);
    fireEvent.click(screen.getByTestId("assembly-rich-table-delete"));
    expect(target.querySelector("table")).toBeNull();
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    document.getSelection()?.removeAllRanges();
  });

  it("skips the disabled table-edit controls in arrow-key travel (#9845)", () => {
    const target = makeTarget("<p>plain text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    const insert = screen.getByTestId("assembly-rich-table-insert");
    insert.focus();
    fireEvent.keyDown(insert, { key: "ArrowRight" });
    // Add/delete row/column and delete-table are disabled outside a table,
    // so travel lands on the link button.
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-link"));
    // Horizontal rule travels between Numbered list and Insert table.
    const numbered = screen.getByTestId("assembly-rich-numbered");
    numbered.focus();
    fireEvent.keyDown(numbered, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-hrule"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(insert);
  });
});
