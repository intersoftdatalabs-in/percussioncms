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
    const bold = screen.getByTestId("assembly-rich-bold");
    const italic = screen.getByTestId("assembly-rich-italic");
    expect(bold.getAttribute("tabindex")).toBe("0");
    expect(italic.getAttribute("tabindex")).toBe("-1");
    bold.focus();
    fireEvent.keyDown(bold, { key: "ArrowRight" });
    expect(document.activeElement).toBe(italic);
    expect(italic.getAttribute("tabindex")).toBe("0");
    expect(bold.getAttribute("tabindex")).toBe("-1");
    fireEvent.keyDown(italic, { key: "ArrowLeft" });
    expect(document.activeElement).toBe(bold);
    fireEvent.keyDown(bold, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("assembly-rich-clear"));
    fireEvent.keyDown(screen.getByTestId("assembly-rich-clear"), { key: "Home" });
    expect(document.activeElement).toBe(bold);
    fireEvent.keyDown(bold, { key: "Escape" });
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
});
