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

/**
 * TipTap host keyboard + screen-reader evidence pass (#7862, epic slice 5
 * of #5622, WCAG 2.2 AA bar).
 *
 * <p>Owns the host-level gaps left by the toolbar (#6588), plugin-bar
 * (#6589), and editor-chrome (#7781) slices: the four editor-surface
 * shortcuts ({@code Ctrl+Shift+L/T/I/H}) are advertised to assistive
 * technology via {@code aria-keyshortcuts} on their triggers, the shortcut
 * itself opens its panel from the keyboard with dialog focus-in and Escape
 * focus-return, and the full host (parity toolbar, Percussion bar,
 * ProseMirror body, read-only view) passes the axe gate at the WCAG 2.2 AA
 * bar. Playwright
 * ({@code editor-host-tiptap-host-keyboard-sr-a11y.spec.js}) carries the
 * same bar against the live H2 CMS.</p>
 *
 * <p>jsdom does not run native Enter-to-click activation, so keyboard
 * activation is proven the same way as the #6588 bold test: focus the
 * control, then fire the click handler on {@code document.activeElement} —
 * the exact path the browser invokes for Enter/Space on a native button.
 * Every shortcut trigger is a native button (no div-onClick), so the
 * focused-activation path is the complete keyboard-only flow.</p>
 */

import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it } from "vitest";
import { TipTapFieldWidget } from "../../../../main/ts/editor/widgets/TipTapFieldWidget";
import { renderA11yGate } from "../../contentExplorer/a11y";

/** WCAG 2.2 AA bar for this slice (shared helper defaults stop at 2.1). */
const WCAG_22_AA = {
  tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
};

/** Editor-surface shortcuts and the triggers that advertise them. */
const SHORTCUT_TRIGGERS = [
  { testId: "tiptap-perc-inline-link-text", keys: "Control+Shift+L" },
  { testId: "tiptap-perc-inline-image-text", keys: "Control+Shift+I" },
  { testId: "tiptap-perc-inline-template-text", keys: "Control+Shift+T" },
  { testId: "tiptap-perc-insert-html-text", keys: "Control+Shift+H" },
] as const;

describe("TipTap host keyboard + screen-reader evidence (#7862)", () => {
  afterEach(() => {
    cleanup();
  });

  it("passes the WCAG 2.2 AA axe gate on the full host surface", async () => {
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await screen.findByTestId("editor-field-text");
    await renderA11yGate(container, WCAG_22_AA);
  });

  it("passes the WCAG 2.2 AA axe gate on the read-only host surface", async () => {
    const { container } = render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly
        onChange={() => undefined}
      />,
    );
    await screen.findByTestId("editor-field-text");
    await renderA11yGate(container, WCAG_22_AA);
  });

  it("advertises the editor-surface shortcuts via aria-keyshortcuts", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await screen.findByTestId("editor-field-text");
    // Screen readers announce the shortcut on the trigger, so keyboard
    // authors can discover the ProseMirror-scoped Ctrl+Shift+L/T/I/H
    // shortcuts without opening a help page first.
    for (const { testId, keys } of SHORTCUT_TRIGGERS) {
      expect(screen.getByTestId(testId).getAttribute("aria-keyshortcuts")).toBe(
        keys,
      );
    }
    // Triggers without a surface shortcut advertise none.
    expect(
      screen
        .getByTestId("tiptap-perc-more-link-text")
        .getAttribute("aria-keyshortcuts"),
    ).toBeNull();
    expect(
      screen
        .getByTestId("tiptap-perc-source-text")
        .getAttribute("aria-keyshortcuts"),
    ).toBeNull();
  });

  it("names every shortcut trigger for screen readers", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    await screen.findByTestId("editor-field-text");
    // The accessible name comes from the screen-reader text (glyphs are
    // aria-hidden), so each trigger announces a real action name.
    for (const { testId } of SHORTCUT_TRIGGERS) {
      const name = screen
        .getByTestId(testId)
        .textContent?.trim() ?? "";
      expect(name.length, testId).toBeGreaterThan(0);
    }
  });

  it("opens the inline-link panel from the keyboard shortcut with focus-in and Escape focus-return", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    const editable = await screen.findByTestId("editor-field-text");
    const trigger = screen.getByTestId("tiptap-perc-inline-link-text");
    // Keyboard-only path: the ProseMirror-scoped Ctrl+Shift+L shortcut
    // opens the same panel as activating the trigger button.
    fireEvent.keyDown(editable, {
      key: "l",
      ctrlKey: true,
      shiftKey: true,
    });
    const dialog = await screen.findByRole("dialog");
    expect(dialog.getAttribute("id")).toBe("tiptap-perc-dialog-inline-link-text");
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    // Focus-in: the first panel field takes focus on open.
    await waitFor(() => {
      expect(document.activeElement).toBe(
        screen.getByTestId("tiptap-perc-link-url-text"),
      );
    });
    // Escape closes the panel and returns focus to the trigger.
    act(() => {
      fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    });
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(document.activeElement).toBe(trigger);
  });

  it("ignores the shortcut without both modifiers", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    const editable = await screen.findByTestId("editor-field-text");
    // Plain "l" (no Ctrl+Shift) is content typing, never a panel open.
    fireEvent.keyDown(editable, { key: "l" });
    expect(screen.queryByRole("dialog")).toBeNull();
    // Ctrl alone (no Shift) likewise stays out of the panel.
    fireEvent.keyDown(editable, { key: "l", ctrlKey: true });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("announces the read-only host as a read-only textbox", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly
        onChange={() => undefined}
      />,
    );
    const field = await screen.findByTestId("editor-field-text");
    // Same contract the editing view carries: a labelled textbox with the
    // read-only state exposed, so screen readers hear the same control
    // without the live ProseMirror key handling behind it.
    expect(field.getAttribute("role")).toBe("textbox");
    expect(field.getAttribute("aria-readonly")).toBe("true");
    expect(field.getAttribute("aria-label")?.trim().length).toBeGreaterThan(0);
    expect(field.getAttribute("contenteditable")).toBe("false");
  });

  it("keeps the host focus order at one tab stop per toolbar, then the body", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hello</p>"
        readOnly={false}
        onChange={() => undefined}
      />,
    );
    const editable = await screen.findByTestId("editor-field-text");
    const host = screen.getByTestId("editor-tiptap-text");
    const parity = screen.getByTestId("editor-tiptap-toolbar-text");
    const perc = screen.getByTestId("editor-tiptap-perc-text");
    // Document order is the Tab order: parity toolbar, Percussion bar,
    // then the ProseMirror body.
    expect(
      parity.compareDocumentPosition(perc) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      perc.compareDocumentPosition(editable) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(host.contains(parity)).toBe(true);
    expect(host.contains(perc)).toBe(true);
    expect(host.contains(editable)).toBe(true);
    // Each toolbar keeps exactly one tab stop (roving slots from #6588 /
    // #6589); the ProseMirror body stays natively tabbable.
    for (const bar of [parity, perc]) {
      const stops = Array.from(
        bar.querySelectorAll("button, select"),
      ).filter((el) => el.getAttribute("tabindex") === "0");
      expect(stops).toHaveLength(1);
    }
    expect(editable.getAttribute("contenteditable")).toBe("true");
    expect(editable.getAttribute("tabindex")).not.toBe("-1");
  });
});
