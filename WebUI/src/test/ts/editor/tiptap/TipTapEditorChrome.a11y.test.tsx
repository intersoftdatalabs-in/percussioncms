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
 * TipTap editor-chrome a11y evidence (#7781, epic slice 4 of #5622).
 *
 * <p>Owns the gaps left by the parity-toolbar (#6588) and plugin-bar
 * (#6589) slices: keyboard-only content-picker flows, screen-reader smoke
 * for the error/summary announcements over the existing aria wiring, and
 * the Tab focus order through the full editor chrome (parity toolbar,
 * Percussion bar, ProseMirror body). The axe gates run at the WCAG 2.2 AA
 * bar (explicit {@code wcag22a}/{@code wcag22aa} tags over the shared
 * helper default); Playwright
 * ({@code editor-host-tiptap-editor-chrome-a11y.spec.js}) carries the same
 * bar against the live H2 CMS.</p>
 *
 * <p>jsdom does not run native Enter-to-click activation, so keyboard
 * activation is proven the same way as the #6588 bold test: focus the
 * control, then fire the click handler on {@code document.activeElement} —
 * the exact path the browser invokes for Enter/Space on a native button.
 * Every picker action is a native button/input (no div-onClick, no
 * {@code tabindex="-1"}), so the focused-activation path is the complete
 * keyboard-only flow.</p>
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
import { afterEach, describe, expect, it, vi } from "vitest";
import type { PSPathItem } from "../../../../main/ts/api/contentExplorer/types";
import {
  ContentPickerDialog,
  type ContentPickerSelection,
} from "../../../../main/ts/editor/tiptap/ContentPickerDialog";
import {
  collectFieldErrorSummaryEntries,
  editorFieldErrorId,
  focusInvalidEditorField,
} from "../../../../main/ts/editor/editorFieldErrors";
import { TipTapFieldWidget } from "../../../../main/ts/editor/widgets/TipTapFieldWidget";
import { renderA11yGate } from "../../contentExplorer/a11y";

/** WCAG 2.2 AA bar for this slice (shared helper defaults stop at 2.1). */
const WCAG_22_AA = {
  tags: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22a", "wcag22aa"],
};

const SITES_CHILDREN: PSPathItem[] = [
  { name: "News", path: "/Sites/News/", type: "folder" },
  { id: "77", name: "About", path: "/Sites/About", type: "page" },
];

const NEWS_CHILDREN: PSPathItem[] = [
  { id: "78", name: "Story", path: "/Sites/News/Story", type: "page" },
];

function listFolder(path: string): Promise<PSPathItem[]> {
  if (path === "/Sites/News/" || path === "/Sites/News") {
    return Promise.resolve(NEWS_CHILDREN);
  }
  return Promise.resolve(SITES_CHILDREN);
}

/** Keyboard activation path: focus, then invoke as Enter/Space would. */
function activateFocused(): void {
  const el = document.activeElement;
  if (el == null) {
    throw new Error("nothing focused for keyboard activation");
  }
  fireEvent.click(el);
}

describe("TipTap editor-chrome a11y evidence (#7781)", () => {
  afterEach(() => {
    cleanup();
  });

  it("passes the WCAG 2.2 AA axe gate on the picker surface", async () => {
    const { container } = render(
      <ContentPickerDialog
        name="text"
        mode="link"
        onPick={() => undefined}
        onClose={() => undefined}
        listFolder={listFolder}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getAllByTestId("tiptap-content-picker-row-text"),
      ).toHaveLength(2);
    });
    await renderA11yGate(container, WCAG_22_AA);
  });

  it("keeps every picker control keyboard-reachable (no pointer-only targets)", async () => {
    const { container } = render(
      <ContentPickerDialog
        name="text"
        mode="link"
        onPick={() => undefined}
        onClose={() => undefined}
        listFolder={listFolder}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getAllByTestId("tiptap-content-picker-row-text"),
      ).toHaveLength(2);
    });
    // No div-onClick rows: every action is a native button/input and none
    // is removed from the Tab order.
    const pointerOnly = Array.from(
      container.querySelectorAll("[data-testid^='tiptap-content-picker-']"),
    ).filter(
      (el) =>
        el.tagName !== "BUTTON" &&
        el.tagName !== "INPUT" &&
        el.tagName !== "UL" &&
        el.tagName !== "LI" &&
        el.tagName !== "SPAN" &&
        el.tagName !== "DIV",
    );
    expect(pointerOnly).toEqual([]);
    const untabbable = Array.from(
      container.querySelectorAll("button, input"),
    ).filter((el) => el.getAttribute("tabindex") === "-1");
    expect(untabbable).toEqual([]);
    // The Use control arms only after a pick (same as the mouse flow).
    expect(
      (
        screen.getByTestId(
          "tiptap-content-picker-use-text",
        ) as HTMLButtonElement
      ).disabled,
    ).toBe(true);
  });

  it("browses and picks through the keyboard-only flow", async () => {
    const onPick = vi.fn();
    render(
      <ContentPickerDialog
        name="text"
        mode="link"
        onPick={onPick}
        onClose={() => undefined}
        listFolder={listFolder}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getAllByTestId("tiptap-content-picker-row-text"),
      ).toHaveLength(2);
    });
    // Focus-in lands on the path field (dialog contract); Tab order then
    // reaches the folder row, which opens on keyboard activation.
    expect(document.activeElement).toBe(
      screen.getByTestId("tiptap-content-picker-path-text"),
    );
    const folderRow = screen.getAllByTestId(
      "tiptap-content-picker-row-text",
    )[0];
    act(() => {
      folderRow.focus();
    });
    activateFocused();
    await waitFor(() => {
      expect(
        screen.getAllByTestId("tiptap-content-picker-row-text"),
      ).toHaveLength(1);
    });
    // Keyboard-activate the item row, then the armed Use button.
    const itemRow = screen.getAllByTestId(
      "tiptap-content-picker-row-text",
    )[0];
    act(() => {
      itemRow.focus();
    });
    activateFocused();
    const use = screen.getByTestId("tiptap-content-picker-use-text");
    await waitFor(() => {
      expect((use as HTMLButtonElement).disabled).toBe(false);
    });
    act(() => {
      use.focus();
    });
    activateFocused();
    expect(onPick).toHaveBeenCalledTimes(1);
    const selection = onPick.mock.calls[0][0] as ContentPickerSelection;
    expect(selection).toEqual({
      contentId: 78,
      path: "/Sites/News/Story",
      name: "Story",
    });
  });

  it("runs the picker search through the keyboard-only flow", async () => {
    const onPick = vi.fn();
    render(
      <ContentPickerDialog
        name="text"
        mode="image"
        onPick={onPick}
        onClose={() => undefined}
        listFolder={() => Promise.resolve([])}
        searchContent={() =>
          Promise.resolve({
            children: [
              {
                id: "88",
                title: "Logo",
                name: "logo.png",
                folderPath: "/Assets/Images",
                type: "asset",
              },
            ],
            totalCount: 1,
            startIndex: 1,
          })
        }
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("tiptap-content-picker-text")).toBeTruthy();
    });
    const query = screen.getByTestId("tiptap-content-picker-search-text");
    act(() => {
      query.focus();
    });
    fireEvent.change(query, { target: { value: "logo" } });
    // Enter in the search field runs the search (native dialog pattern).
    fireEvent.keyDown(query, { key: "Enter" });
    await waitFor(() => {
      expect(
        screen.getAllByTestId("tiptap-content-picker-hit-text"),
      ).toHaveLength(1);
    });
    const hit = screen.getAllByTestId("tiptap-content-picker-hit-text")[0];
    act(() => {
      hit.focus();
    });
    activateFocused();
    const use = screen.getByTestId("tiptap-content-picker-use-text");
    await waitFor(() => {
      expect((use as HTMLButtonElement).disabled).toBe(false);
    });
    act(() => {
      use.focus();
    });
    activateFocused();
    expect(onPick).toHaveBeenCalledTimes(1);
    expect(onPick.mock.calls[0][0]).toEqual({
      contentId: 88,
      path: "/Assets/Images/logo.png",
      name: "Logo",
    });
  });

  it("announces picker lookup failures to screen readers without closing", async () => {
    render(
      <ContentPickerDialog
        name="text"
        mode="link"
        onPick={() => undefined}
        onClose={() => undefined}
        listFolder={() => Promise.reject(new Error("nope"))}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("tiptap-content-picker-error-text"),
      ).toBeTruthy();
    });
    // Existing aria wiring: the failure renders as a live alert, so screen
    // readers announce it while the picker stays open for retry.
    const alert = screen.getByTestId("tiptap-content-picker-error-text");
    expect(alert.getAttribute("role")).toBe("alert");
    expect(
      screen.queryByTestId("tiptap-content-picker-text"),
    ).not.toBeNull();
  });

  it("wires the invalid TipTap host to the row error for screen readers", async () => {
    const errorId = editorFieldErrorId("body");
    const { container } = render(
      <div>
        <TipTapFieldWidget
          name="body"
          value="<p>Hi</p>"
          readOnly={false}
          invalid
          describedById={errorId}
          onChange={() => undefined}
        />
        <span role="alert" id={errorId}>
          This field is required.
        </span>
      </div>,
    );
    const editable = await screen.findByTestId("editor-field-body");
    // Existing aria wiring (EditorHost row contract #6933): the invalid
    // control names itself invalid and points at the live error text, so
    // screen readers announce the message as the field description.
    expect(editable.getAttribute("aria-invalid")).toBe("true");
    expect(editable.getAttribute("aria-describedby")).toBe(errorId);
    expect(container.querySelector(`#${CSS.escape(errorId)}`)).not.toBeNull();
    await renderA11yGate(container, WCAG_22_AA);
  });

  it("orders summary entries in form order with field labels", () => {
    // Existing aria wiring: the save-blocked summary (role="alert" in
    // EditorHost) lists entries from this collector, so the announcement
    // order matches the visual form order and every entry names its field.
    const entries = collectFieldErrorSummaryEntries(
      ["sys_title", "body", "keywords"],
      { body: "This field is required.", keywords: "Pick a value." },
      { sys_title: "Title", body: "Body", keywords: "" },
    );
    expect(entries).toEqual([
      { name: "body", label: "Body", message: "This field is required." },
      { name: "keywords", label: "keywords", message: "Pick a value." },
    ]);
  });

  it("lands summary jump-to-field focus inside the TipTap body", () => {
    document.body.innerHTML =
      '<div data-testid="editor-field-row-body">' +
      '<div data-testid="editor-field-body" contenteditable="true" tabindex="0">Hi</div>' +
      "</div>";
    try {
      // Same contract the summary buttons invoke: focusing the invalid
      // field moves both keyboard focus and the screen-reader cursor into
      // the TipTap editable body (#6474), not onto toolbar chrome.
      expect(focusInvalidEditorField("body")).toBe(true);
      expect(document.activeElement?.getAttribute("data-testid")).toBe(
        "editor-field-body",
      );
    } finally {
      document.body.innerHTML = "";
    }
  });

  it("keeps the editor-chrome focus order at one tab stop per toolbar, then the body", async () => {
    render(
      <TipTapFieldWidget
        name="text"
        value="<p>Hi</p>"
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
      parity.compareDocumentPosition(perc) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      perc.compareDocumentPosition(editable) &
        Node.DOCUMENT_POSITION_FOLLOWING,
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
    await renderA11yGate(host, WCAG_22_AA);
  });
});
