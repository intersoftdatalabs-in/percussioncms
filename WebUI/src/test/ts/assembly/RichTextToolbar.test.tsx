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

vi.mock("../../../main/ts/api/dashboard/gadgetApi", () => ({
  fetchGlobalVariables: vi.fn().mockRejectedValue(new Error("offline")),
}));
vi.mock("../../../main/ts/contentBrowser/ContentBrowser", () => ({
  ContentBrowser: (props: {
    onConfirm?: (selection: {
      items: Array<{ id: string; path: string; name?: string }>;
    }) => void;
  }) => (
    <div data-testid="mock-content-browser">
      <button
        type="button"
        data-testid="mock-content-browser-pick"
        onClick={() =>
          props.onConfirm?.({
            items: [
              {
                id: "4242",
                path: "/Sites/corp/teasers/news",
                name: "News teaser",
              },
            ],
          })
        }
      >
        pick
      </button>
    </div>
  ),
}));
vi.mock("../../../main/ts/api/contentExplorer/renderLinkApi", () => ({
  fetchInlineRenderLink: vi.fn().mockResolvedValue({
    url: "/Sites/corp/teasers/news",
    sys_dependentid: 4242,
    sys_dependentvariantid: 7,
    title: "News teaser",
  }),
}));
vi.mock("../../../main/ts/api/contentExplorer/actionMenuApi", () => ({
  findAllowedTemplateMenus: vi.fn().mockResolvedValue([
    {
      id: 9,
      name: "PromoSnippet",
      label: "Promo snippet",
      sortRank: 1,
      menuType: "MENUITEM",
      parameters: [{ name: "sys_template", value: "512" }],
    },
  ]),
  mapActionMenusToMenuActions: vi.fn((menus: unknown[]) => menus),
}));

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

  it("aligns the region block with pressed states and toggles off (#9914)", () => {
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
    const center = screen.getByTestId("assembly-rich-align-center");
    const left = screen.getByTestId("assembly-rich-align-left");
    expect(center.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(center);
    expect(target.querySelector("p")?.getAttribute("style")).toContain(
      "text-align: center",
    );
    expect(center.getAttribute("aria-pressed")).toBe("true");
    expect(left.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(center);
    expect(target.querySelector("p")?.getAttribute("style") ?? "").not.toContain(
      "text-align",
    );
    expect(center.getAttribute("aria-pressed")).toBe("false");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
  });

  it("indents and outdents the region block (#9914)", () => {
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
    const indent = screen.getByTestId("assembly-rich-indent");
    const outdent = screen.getByTestId("assembly-rich-outdent");
    // Indent/outdent are actions (TipTap parity): no pressed state.
    expect(indent.hasAttribute("aria-pressed")).toBe(false);
    expect(outdent.hasAttribute("aria-pressed")).toBe(false);
    fireEvent.click(indent);
    expect(target.querySelector("p")?.getAttribute("style")).toContain(
      "padding-inline-start: 40px",
    );
    fireEvent.click(outdent);
    expect(target.querySelector("p")?.getAttribute("style") ?? "").not.toContain(
      "padding-inline-start",
    );
    fireEvent.click(outdent);
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
  });

  it("toggles inline code and a code block with pressed states (#9914)", () => {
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
    const inlineCode = screen.getByTestId("assembly-rich-code-inline");
    expect(inlineCode.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(inlineCode);
    expect(target.querySelector("code")?.textContent).toBe("About the site");
    expect(inlineCode.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(inlineCode);
    expect(target.querySelector("code")).toBeNull();
    expect(inlineCode.getAttribute("aria-pressed")).toBe("false");

    const codeBlock = screen.getByTestId("assembly-rich-code-block");
    expect(codeBlock.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(codeBlock);
    expect(target.querySelector("pre > code")?.textContent).toBe(
      "About the site",
    );
    expect(codeBlock.getAttribute("aria-pressed")).toBe("true");
    // Inline code inside the block reports unpressed (marks do not apply).
    expect(inlineCode.getAttribute("aria-pressed")).toBe("false");
    fireEvent.click(codeBlock);
    expect(target.querySelector("pre")).toBeNull();
    expect(codeBlock.getAttribute("aria-pressed")).toBe("false");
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
    // so travel lands on the next enabled control — the Percussion insert
    // group (#9846) leads the link group.
    expect(document.activeElement).toBe(
      screen.getByTestId("assembly-rich-insert-html"),
    );
    // Indent/outdent (#9914) travel between Numbered list and the
    // horizontal rule, which in turn precedes Insert table.
    const numbered = screen.getByTestId("assembly-rich-numbered");
    numbered.focus();
    fireEvent.keyDown(numbered, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-indent"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-outdent"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-hrule"));
    fireEvent.keyDown(document.activeElement as Element, { key: "ArrowRight" });
    expect(document.activeElement).toBe(insert);
  });
  it("inserts a sanitized raw HTML fragment from the panel and reports markup (#9846)", () => {
    const target = makeTarget("<p>Hello world</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const trigger = screen.getByTestId("assembly-rich-insert-html");
    fireEvent.click(trigger);
    const dialog = screen.getByTestId("assembly-rich-html-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    const input = screen.getByTestId("assembly-rich-html-input");
    expect(document.activeElement).toBe(input);
    fireEvent.change(input, {
      target: {
        value:
          '<p onclick="alert(1)">Hi <a href="javascript:alert(2)">x</a></p><script>alert(3)</script>',
      },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-html-apply"));
    expect(screen.queryByTestId("assembly-rich-html-dialog")).toBeNull();
    expect(target.innerHTML).toContain("Hi");
    expect(target.innerHTML).not.toMatch(/script/i);
    expect(target.innerHTML).not.toMatch(/onclick/i);
    expect(target.innerHTML).not.toMatch(/javascript:/i);
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    // Focus is not returned to the trigger: in the live preview the region
    // keeps focus so the canvas does not auto-commit on a blur before Save.
    expect(document.activeElement).not.toBe(trigger);
    document.getSelection()?.removeAllRanges();
  });

  it("refuses an all-unsafe HTML fragment and Escape closes the panel (#9846)", () => {
    const target = makeTarget("<p>Hello</p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const trigger = screen.getByTestId("assembly-rich-insert-html");
    fireEvent.click(trigger);
    fireEvent.change(screen.getByTestId("assembly-rich-html-input"), {
      target: { value: "<script>alert(1)</script>" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-html-apply"));
    expect(screen.getByTestId("assembly-rich-html-error")).toBeTruthy();
    expect(screen.getByTestId("assembly-rich-html-dialog")).toBeTruthy();
    expect(target.innerHTML).toBe("<p>Hello</p>");
    expect(onApplied).not.toHaveBeenCalled();
    fireEvent.keyDown(screen.getByTestId("assembly-rich-html-input"), {
      key: "Escape",
    });
    expect(screen.queryByTestId("assembly-rich-html-dialog")).toBeNull();
    expect(document.activeElement).toBe(trigger);
  });

  it("inserts a hosted Percussion global variable marker (#9846)", () => {
    const hosted = { siteName: "Acme" };
    (window as unknown as Record<string, unknown>).PercGlobalVariablesData =
      hosted;
    try {
      const target = makeTarget("<p>Welcome to </p>");
      const onApplied = vi.fn();
      render(
        <RichTextToolbar
          target={target}
          fieldName="body"
          fieldLabel="Body"
          onApplied={onApplied}
        />,
      );
      fireEvent.click(screen.getByTestId("assembly-rich-variable"));
      const select = screen.getByTestId(
        "assembly-rich-variable-input",
      ) as HTMLSelectElement;
      expect(select.value).toBe("siteName");
      fireEvent.click(screen.getByTestId("assembly-rich-variable-apply"));
      const marker = target.querySelector(
        "span.perc-global-variable-marker",
      );
      expect(marker).not.toBeNull();
      expect(marker?.getAttribute("title")).toBe("siteName");
      expect(marker?.textContent).toBe("Acme");
      expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
      expect(screen.queryByTestId("assembly-rich-variable-dialog")).toBeNull();
      document.getSelection()?.removeAllRanges();
    } finally {
      delete (window as unknown as Record<string, unknown>).PercGlobalVariablesData;
    }
  });

  it("falls back to manual variable entry when the catalog cannot load (#9846)", async () => {
    const target = makeTarget("<p>Hello</p>");
    render(
      <RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />,
    );
    fireEvent.click(screen.getByTestId("assembly-rich-variable"));
    const input = (await screen.findByTestId(
      "assembly-rich-variable-input",
    )) as HTMLInputElement;
    await vi.waitFor(() => {
      expect(input.tagName).toBe("INPUT");
      expect(screen.getByTestId("assembly-rich-variable-load-failed")).toBeTruthy();
    });
    fireEvent.change(input, { target: { value: "customVar" } });
    fireEvent.click(screen.getByTestId("assembly-rich-variable-apply"));
    const marker = target.querySelector("span.perc-global-variable-marker");
    expect(marker?.getAttribute("title")).toBe("customVar");
    expect(marker?.textContent).toBe("");
    document.getSelection()?.removeAllRanges();
  });

  it("inserts a managed inline template anchor and refuses an unsafe path (#9846)", async () => {
    const target = makeTarget("<p>Read </p>");
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-rich-inline-template"));
    // Apply stays disabled until a CMS item and its snippet variant resolve.
    const apply = screen.getByTestId(
      "assembly-rich-template-apply",
    ) as HTMLButtonElement;
    expect(apply.disabled).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-rich-template-browse"));
    fireEvent.click(await screen.findByTestId("mock-content-browser-pick"));
    const templateSelect = (await screen.findByTestId(
      "assembly-rich-template-select",
    )) as HTMLSelectElement;
    expect(templateSelect.value).toBe("512");
    await vi.waitFor(() => {
      expect(
        (screen.getByTestId("assembly-rich-template-apply") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.click(screen.getByTestId("assembly-rich-template-apply"));
    const anchor = target.querySelector("a");
    expect(anchor?.getAttribute("href")).toBe("/Sites/corp/teasers/news");
    expect(anchor?.textContent).toBe("News teaser");
    expect(anchor?.getAttribute("rxinlineslot")).toBe("105");
    expect(anchor?.getAttribute("inlinetype")).toBe("rxvariant");
    expect(anchor?.getAttribute("sys_dependentid")).toBe("4242");
    expect(anchor?.getAttribute("sys_dependentvariantid")).toBe("512");
    expect(anchor?.getAttribute("data-jcrpath")).toBe(
      "/Sites/corp/teasers/news",
    );
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    expect(screen.queryByTestId("assembly-rich-template-dialog")).toBeNull();

    // Editing the path invalidates the picked item/variant: Apply disables
    // and the existing anchor stays untouched.
    const before = target.innerHTML;
    fireEvent.click(screen.getByTestId("assembly-rich-inline-template"));
    fireEvent.click(screen.getByTestId("assembly-rich-template-browse"));
    fireEvent.click(await screen.findByTestId("mock-content-browser-pick"));
    await screen.findByTestId("assembly-rich-template-select");
    await vi.waitFor(() => {
      expect(
        (screen.getByTestId("assembly-rich-template-apply") as HTMLButtonElement)
          .disabled,
      ).toBe(false);
    });
    fireEvent.change(screen.getByTestId("assembly-rich-template-path"), {
      target: { value: "javascript:alert(1)" },
    });
    const invalidatedApply = screen.getByTestId(
      "assembly-rich-template-apply",
    ) as HTMLButtonElement;
    expect(invalidatedApply.disabled).toBe(true);
    expect(
      screen.queryByTestId("assembly-rich-template-select"),
    ).toBeNull();
    fireEvent.click(invalidatedApply);
    expect(target.innerHTML).toBe(before);
    expect(target.querySelectorAll("a")).toHaveLength(1);
    document.getSelection()?.removeAllRanges();
  });

  it("undo/redo buttons start disabled, then walk a bold command (#9915)", () => {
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
    const undo = screen.getByTestId("assembly-rich-undo") as HTMLButtonElement;
    const redo = screen.getByTestId("assembly-rich-redo") as HTMLButtonElement;
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(true);
    // Accessible names are the visible TipTap Undo/Redo labels.
    expect(undo.getAttribute("aria-label")).toBeTruthy();
    expect(undo.textContent).toBeTruthy();

    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(target.innerHTML).toContain("<strong>");
    expect(undo.disabled).toBe(false);
    expect(redo.disabled).toBe(true);

    fireEvent.click(undo);
    expect(target.innerHTML).toBe("<p>About the site</p>");
    expect(onApplied).toHaveBeenCalledWith("<p>About the site</p>");
    expect(undo.disabled).toBe(true);
    expect(redo.disabled).toBe(false);

    fireEvent.click(redo);
    expect(target.innerHTML).toContain("<strong>");
    expect(redo.disabled).toBe(true);
    expect(undo.disabled).toBe(false);
  });

  it("Ctrl/Cmd+Z chords in the region undo and redo deterministically (#9915)", () => {
    const target = makeTarget("<p>About the site</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(target.innerHTML).toContain("<strong>");

    // Plain z without a modifier is left alone (typing).
    fireEvent.keyDown(target, { key: "z" });
    expect(target.innerHTML).toContain("<strong>");

    fireEvent.keyDown(target, { key: "z", ctrlKey: true });
    expect(target.innerHTML).toBe("<p>About the site</p>");

    // Ctrl+Shift+Z redoes; Ctrl+Z undoes again; Ctrl+Y redoes.
    fireEvent.keyDown(target, { key: "Z", metaKey: true, shiftKey: true });
    expect(target.innerHTML).toContain("<strong>");
    fireEvent.keyDown(target, { key: "z", ctrlKey: true });
    expect(target.innerHTML).toBe("<p>About the site</p>");
    fireEvent.keyDown(target, { key: "y", ctrlKey: true });
    expect(target.innerHTML).toContain("<strong>");

    // At the bottom of the stack the chord is a harmless no-op.
    fireEvent.keyDown(target, { key: "z", ctrlKey: true });
    fireEvent.keyDown(target, { key: "z", ctrlKey: true });
    expect(target.innerHTML).toBe("<p>About the site</p>");
  });

  it("always preventDefault undo/redo chords in the region, even on an exhausted stack (#9915)", () => {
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
    const dispatch = (el: Element, init: KeyboardEventInit): boolean => {
      const event = new KeyboardEvent("keydown", {
        bubbles: true,
        cancelable: true,
        ...init,
      });
      el.dispatchEvent(event);
      return event.defaultPrevented;
    };
    // Exhausted undo AND redo stacks: every recognized chord is
    // swallowed in the region so native undo never fires, with no
    // content change and no applied report.
    expect(dispatch(target, { key: "z", ctrlKey: true })).toBe(true);
    expect(dispatch(target, { key: "Z", metaKey: true, shiftKey: true })).toBe(true);
    expect(dispatch(target, { key: "y", ctrlKey: true })).toBe(true);
    expect(dispatch(target, { key: "Y", metaKey: true })).toBe(true);
    expect(target.innerHTML).toBe("<p>About the site</p>");
    expect(onApplied).not.toHaveBeenCalled();
    // Unrecognized chords and plain typing are not swallowed.
    expect(dispatch(target, { key: "z" })).toBe(false);
    expect(dispatch(target, { key: "a", ctrlKey: true })).toBe(false);
    // Scope is the region only: the link-address input keeps native undo.
    expect(
      dispatch(screen.getByTestId("assembly-rich-link-url"), {
        key: "z",
        ctrlKey: true,
      }),
    ).toBe(false);

    // Successful steps are unchanged — and still prevented.
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(target.innerHTML).toContain("<strong>");
    expect(dispatch(target, { key: "z", ctrlKey: true })).toBe(true);
    expect(target.innerHTML).toBe("<p>About the site</p>");
    expect(dispatch(target, { key: "y", ctrlKey: true })).toBe(true);
    expect(target.innerHTML).toContain("<strong>");
    // Back at the top of the stack, redo is exhausted again: prevented,
    // no content change.
    expect(
      dispatch(target, { key: "Z", ctrlKey: true, shiftKey: true }),
    ).toBe(true);
    expect(target.innerHTML).toContain("<strong>");
  });

  it("typing in the region records one coalesced undo step (#9915)", () => {
    const target = makeTarget("<p>About</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    target.innerHTML = "<p>About!</p>";
    fireEvent.input(target);
    target.innerHTML = "<p>About!!</p>";
    fireEvent.input(target);
    const undo = screen.getByTestId("assembly-rich-undo") as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    fireEvent.click(undo);
    // Both keystrokes undo as one burst back to the mount snapshot.
    expect(target.innerHTML).toBe("<p>About</p>");
  });

  it("a fresh command after undo clears redo (#9915)", () => {
    const target = makeTarget("<p>About the site</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    fireEvent.click(screen.getByTestId("assembly-rich-undo"));
    expect(
      (screen.getByTestId("assembly-rich-redo") as HTMLButtonElement).disabled,
    ).toBe(false);
    fireEvent.click(screen.getByTestId("assembly-rich-italic"));
    expect(target.innerHTML).toContain("<em>");
    expect(
      (screen.getByTestId("assembly-rich-redo") as HTMLButtonElement).disabled,
    ).toBe(true);
  });

  it("a managed pick landing after picker selection churn records one step (#9915)", () => {
    const target = makeTarget("<p>About the site</p>");
    const onBrowseManagedLink = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onBrowseManagedLink={onBrowseManagedLink}
      />,
    );
    fireEvent.click(screen.getByTestId("assembly-rich-link-browse"));
    expect(onBrowseManagedLink).toHaveBeenCalledTimes(1);
    // Picker focus-steal selection churn with unchanged markup must not
    // disarm the external-edit sync.
    fireEvent(document, new Event("selectionchange"));
    expect(
      (screen.getByTestId("assembly-rich-undo") as HTMLButtonElement).disabled,
    ).toBe(true);
    // The host applies the pick outside the toolbar; the following
    // selection change records it as one discrete step.
    target.innerHTML = '<p><a href="https://example.com">About the site</a></p>';
    fireEvent(document, new Event("selectionchange"));
    const undo = screen.getByTestId("assembly-rich-undo") as HTMLButtonElement;
    expect(undo.disabled).toBe(false);
    fireEvent.click(undo);
    expect(target.innerHTML).toBe("<p>About the site</p>");
  });

  it("replacing the target element resets the history epoch (#9915)", () => {
    const first = makeTarget("<p>First field</p>");
    const { rerender } = render(
      <RichTextToolbar target={first} fieldName="body" fieldLabel="Body" />,
    );
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(
      (screen.getByTestId("assembly-rich-undo") as HTMLButtonElement).disabled,
    ).toBe(false);

    // Same toolbar, new region element (save/reload repaint): the old
    // field's snapshots must not leak into the new baseline.
    const second = makeTarget("<p>Reloaded body</p>");
    rerender(<RichTextToolbar target={second} fieldName="body" fieldLabel="Body" />);
    expect(
      (screen.getByTestId("assembly-rich-undo") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("assembly-rich-redo") as HTMLButtonElement).disabled,
    ).toBe(true);
    fireEvent.click(screen.getByTestId("assembly-rich-bold"));
    expect(second.innerHTML).toContain("<strong>");
    fireEvent.click(screen.getByTestId("assembly-rich-undo"));
    expect(second.innerHTML).toBe("<p>Reloaded body</p>");
    expect(first.innerHTML).toContain("<strong>");
  });

  it("disables the Attributes button with a localized hint outside a link or image (#9823)", () => {
    const target = makeTarget("<p>plain text</p>");
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    const button = screen.getByTestId(
      "assembly-rich-attr-inspector",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(screen.getByTestId("assembly-rich-attr-hint").textContent).toBe(
      "Select a link or an image to edit its attributes.",
    );
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();
  });

  it("edits a link target and title through the Attributes dialog (#9823)", () => {
    const target = makeTarget(
      '<p>See <a href="https://example.com">the site</a> now</p>',
    );
    const anchor = target.querySelector("a") as HTMLElement;
    const text = anchor.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 2);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const button = screen.getByTestId(
      "assembly-rich-attr-inspector",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(screen.queryByTestId("assembly-rich-attr-hint")).toBeNull();
    fireEvent.click(button);
    expect(
      screen.getByTestId("assembly-rich-attr-dialog").getAttribute("role"),
    ).toBe("dialog");
    const select = screen.getByTestId(
      "assembly-rich-attr-target",
    ) as HTMLSelectElement;
    expect(select.value).toBe("");
    expect(
      (screen.getByTestId("assembly-rich-attr-title") as HTMLInputElement).value,
    ).toBe("");
    fireEvent.change(select, { target: { value: "_blank" } });
    fireEvent.change(screen.getByTestId("assembly-rich-attr-title"), {
      target: { value: "Open the site" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(anchor.getAttribute("target")).toBe("_blank");
    expect(anchor.getAttribute("title")).toBe("Open the site");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();

    // Reopening prefills the stored values; Same window clears the target.
    fireEvent(document, new Event("selectionchange"));
    fireEvent.click(button);
    expect(
      (screen.getByTestId("assembly-rich-attr-target") as HTMLSelectElement).value,
    ).toBe("_blank");
    fireEvent.change(screen.getByTestId("assembly-rich-attr-target"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("assembly-rich-attr-title"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(anchor.hasAttribute("target")).toBe(false);
    expect(anchor.hasAttribute("title")).toBe(false);
    selection?.removeAllRanges();
  });

  it("rejects an invalid image dimension and leaves the DOM unchanged (#9823)", () => {
    const target = makeTarget(
      '<p><img src="/logo.png" alt="Logo" width="100"></p>',
    );
    const img = target.querySelector("img") as HTMLElement;
    const range = document.createRange();
    range.selectNode(img);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    fireEvent(document, new Event("selectionchange"));
    fireEvent.click(screen.getByTestId("assembly-rich-attr-inspector"));
    expect(
      (screen.getByTestId("assembly-rich-attr-alt") as HTMLInputElement).value,
    ).toBe("Logo");
    expect(
      (screen.getByTestId("assembly-rich-attr-width") as HTMLInputElement).value,
    ).toBe("100");
    fireEvent.change(screen.getByTestId("assembly-rich-attr-alt"), {
      target: { value: "Site logo" },
    });
    fireEvent.change(screen.getByTestId("assembly-rich-attr-width"), {
      target: { value: "12.5" },
    });
    const before = target.innerHTML;
    const widthInput = screen.getByTestId(
      "assembly-rich-attr-width",
    ) as HTMLInputElement;
    widthInput.focus();
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(screen.getByTestId("assembly-rich-attr-error").textContent).toBe(
      "Width and height must be whole numbers.",
    );
    expect(screen.getByTestId("assembly-rich-attr-error").getAttribute("role")).toBe(
      "alert",
    );
    expect(target.innerHTML).toBe(before);
    expect(screen.getByTestId("assembly-rich-attr-dialog")).toBeTruthy();
    // Focus stays in the dialog on the offending field — never the editable
    // region — so correcting the value cannot act on the selected image
    // (Codex round-2 P2).
    expect(document.activeElement).toBe(widthInput);
    expect(onApplied).not.toHaveBeenCalled();

    // Correcting the value applies every image attribute at once.
    fireEvent.change(screen.getByTestId("assembly-rich-attr-width"), {
      target: { value: "320" },
    });
    fireEvent.change(screen.getByTestId("assembly-rich-attr-height"), {
      target: { value: "240" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(img.getAttribute("alt")).toBe("Site logo");
    expect(img.getAttribute("width")).toBe("320");
    expect(img.getAttribute("height")).toBe("240");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();
    selection?.removeAllRanges();
  });

  it("closes the Attributes dialog with Escape and returns focus to its button (#9823)", () => {
    const target = makeTarget('<p><a href="/x">the site</a></p>');
    const text = target.querySelector("a")?.firstChild as Text;
    const range = document.createRange();
    range.setStart(text, 1);
    range.collapse(true);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    const button = screen.getByTestId(
      "assembly-rich-attr-inspector",
    ) as HTMLButtonElement;
    fireEvent.click(button);
    const dialog = screen.getByTestId("assembly-rich-attr-dialog");
    // Opening focuses the first dialog field.
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-attr-target"));
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    // The close control does the same.
    fireEvent.click(button);
    fireEvent.click(screen.getByTestId("assembly-rich-attr-close"));
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();
    expect(document.activeElement).toBe(button);
    selection?.removeAllRanges();
  });

  it("applies the inspector from a region with a lone link and no selection (#9823)", () => {
    const target = makeTarget('<p><a href="https://example.com">the site</a></p>');
    document.getSelection()?.removeAllRanges();
    const onApplied = vi.fn();
    render(
      <RichTextToolbar
        target={target}
        fieldName="body"
        fieldLabel="Body"
        onApplied={onApplied}
      />,
    );
    const button = screen.getByTestId(
      "assembly-rich-attr-inspector",
    ) as HTMLButtonElement;
    // The lone link is the whole-region fallback, so the button is enabled.
    expect(button.disabled).toBe(false);
    fireEvent.click(button);
    fireEvent.change(screen.getByTestId("assembly-rich-attr-title"), {
      target: { value: "Only link" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(target.querySelector("a")?.getAttribute("title")).toBe("Only link");
    expect(onApplied).toHaveBeenCalledWith(target.innerHTML);
    expect(screen.queryByTestId("assembly-rich-attr-dialog")).toBeNull();
  });

  it("keeps a decorative empty alt when only image dimensions change (#9823)", () => {
    const target = makeTarget('<p><img src="/spacer.gif" alt=""></p>');
    const img = target.querySelector("img") as HTMLElement;
    const range = document.createRange();
    range.selectNode(img);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent(document, new Event("selectionchange"));
    fireEvent.click(screen.getByTestId("assembly-rich-attr-inspector"));
    expect(
      (screen.getByTestId("assembly-rich-attr-alt") as HTMLInputElement).value,
    ).toBe("");
    fireEvent.change(screen.getByTestId("assembly-rich-attr-width"), {
      target: { value: "48" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(img.getAttribute("width")).toBe("48");
    expect(img.hasAttribute("alt")).toBe(true);
    expect(img.getAttribute("alt")).toBe("");
    selection?.removeAllRanges();
  });

  it("keeps the inspector kind and target stable when the selection moves (#9823)", () => {
    const target = makeTarget(
      '<p><img src="/logo.png" alt="Logo"> <a href="/x">link</a></p>',
    );
    const img = target.querySelector("img") as HTMLElement;
    const anchor = target.querySelector("a") as HTMLElement;
    const range = document.createRange();
    range.selectNode(img);
    const selection = document.getSelection();
    selection?.removeAllRanges();
    selection?.addRange(range);
    render(<RichTextToolbar target={target} fieldName="body" fieldLabel="Body" />);
    fireEvent(document, new Event("selectionchange"));
    fireEvent.click(screen.getByTestId("assembly-rich-attr-inspector"));
    expect(screen.getByTestId("assembly-rich-attr-width")).toBeTruthy();

    // Move the live selection onto the link while the dialog is open.
    const linkText = anchor.firstChild as Text;
    const linkRange = document.createRange();
    linkRange.setStart(linkText, 1);
    linkRange.collapse(true);
    selection?.removeAllRanges();
    selection?.addRange(linkRange);
    fireEvent(document, new Event("selectionchange"));

    // The dialog stays on the opened image: image fields, no link fields.
    expect(screen.getByTestId("assembly-rich-attr-width")).toBeTruthy();
    expect(screen.queryByTestId("assembly-rich-attr-target")).toBeNull();
    // Image validation still applies and leaves both elements untouched.
    fireEvent.change(screen.getByTestId("assembly-rich-attr-width"), {
      target: { value: "abc" },
    });
    const before = target.innerHTML;
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(screen.getByTestId("assembly-rich-attr-error").textContent).toBe(
      "Width and height must be whole numbers.",
    );
    expect(target.innerHTML).toBe(before);
    // A valid Apply edits the opened image, never the link.
    fireEvent.change(screen.getByTestId("assembly-rich-attr-width"), {
      target: { value: "64" },
    });
    fireEvent.click(screen.getByTestId("assembly-rich-attr-apply"));
    expect(img.getAttribute("width")).toBe("64");
    expect(anchor.hasAttribute("title")).toBe(false);
    expect(anchor.hasAttribute("width")).toBe(false);
    selection?.removeAllRanges();
  });
});
