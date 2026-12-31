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

import { describe, expect, it } from "vitest";
import {
  hasOpenExplorerModalDialog,
  isExplorerShellEditableTarget,
  resolveExplorerShellShortcut,
} from "../../../main/ts/contentExplorer/explorerShellShortcuts";

/** Build an element whose closest() walks real ancestors (jsdom DOM tree). */
function mountDom(html: string): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = html;
  document.body.appendChild(host);
  return host;
}

describe("resolveExplorerShellShortcut (#9714)", () => {
  it("maps Ctrl+F and Cmd+F to focus-search", () => {
    expect(resolveExplorerShellShortcut({ key: "f", ctrlKey: true })).toBe(
      "focus-search",
    );
    expect(resolveExplorerShellShortcut({ key: "F", metaKey: true })).toBe(
      "focus-search",
    );
  });

  it("maps plain F2, F5, and Delete to their shell actions", () => {
    expect(resolveExplorerShellShortcut({ key: "F2" })).toBe("rename");
    expect(resolveExplorerShellShortcut({ key: "F5" })).toBe("refresh");
    expect(resolveExplorerShellShortcut({ key: "Delete" })).toBe("delete");
  });

  it("ignores modified function-key/Delete variants and unrelated keys", () => {
    expect(resolveExplorerShellShortcut({ key: "F2", shiftKey: true })).toBeNull();
    expect(resolveExplorerShellShortcut({ key: "F5", ctrlKey: true })).toBeNull();
    expect(resolveExplorerShellShortcut({ key: "Delete", metaKey: true })).toBeNull();
    expect(resolveExplorerShellShortcut({ key: "F5", altKey: true })).toBeNull();
    expect(
      resolveExplorerShellShortcut({ key: "f", ctrlKey: true, shiftKey: true }),
    ).toBeNull();
    expect(
      resolveExplorerShellShortcut({ key: "f", ctrlKey: true, altKey: true }),
    ).toBeNull();
    expect(resolveExplorerShellShortcut({ key: "a" })).toBeNull();
    expect(resolveExplorerShellShortcut({ key: "Backspace" })).toBeNull();
  });
});

describe("isExplorerShellEditableTarget (#9714)", () => {
  it("returns true for form controls and nested descendants", () => {
    const host = mountDom(
      '<label><input id="i" /></label><textarea id="t"></textarea>' +
        '<select id="s"><option>x</option></select>' +
        '<div id="ce" contenteditable="true"><span id="ce-child">x</span></div>',
    );
    try {
      expect(
        isExplorerShellEditableTarget(document.getElementById("i")),
      ).toBe(true);
      expect(
        isExplorerShellEditableTarget(document.getElementById("t")),
      ).toBe(true);
      expect(
        isExplorerShellEditableTarget(document.getElementById("s")),
      ).toBe(true);
      expect(
        isExplorerShellEditableTarget(document.getElementById("ce-child")),
      ).toBe(true);
    } finally {
      host.remove();
    }
  });

  it("returns false for chrome controls and non-editable regions", () => {
    const host = mountDom(
      '<button id="b">Rename</button>' +
        '<div id="chat" contenteditable="false"><span id="chat-child">x</span></div>',
    );
    try {
      expect(isExplorerShellEditableTarget(document.getElementById("b"))).toBe(
        false,
      );
      expect(
        isExplorerShellEditableTarget(document.getElementById("chat-child")),
      ).toBe(false);
      expect(isExplorerShellEditableTarget(document.body)).toBe(false);
      expect(isExplorerShellEditableTarget(null)).toBe(false);
    } finally {
      host.remove();
    }
  });
});

describe("hasOpenExplorerModalDialog (#9714)", () => {
  it("reports open dialog and alertdialog roles", () => {
    const host = mountDom('<div role="dialog" aria-modal="true"></div>');
    try {
      expect(hasOpenExplorerModalDialog(document)).toBe(true);
      expect(hasOpenExplorerModalDialog(host)).toBe(true);
    } finally {
      host.remove();
    }
    const alert = mountDom('<div role="alertdialog" aria-modal="true"></div>');
    try {
      expect(hasOpenExplorerModalDialog(document)).toBe(true);
    } finally {
      alert.remove();
    }
  });

  it("returns false when no dialog is mounted", () => {
    expect(hasOpenExplorerModalDialog(document)).toBe(false);
    expect(hasOpenExplorerModalDialog(null)).toBe(false);
  });
});
