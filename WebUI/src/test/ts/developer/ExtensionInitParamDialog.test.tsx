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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import { ExtensionInitParamDialog } from "../../../main/ts/developer/ExtensionInitParamDialog";

describe("ExtensionInitParamDialog focus path (#7822)", () => {
  it("focuses the first key input on open", () => {
    render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[{ key: "qa-key", value: "qa-value" }]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(screen.getByTestId("developer-ex-init-key-0"));
  });

  it("focuses Add when there are no rows", () => {
    render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    expect(screen.getByTestId("developer-ex-init-dialog-empty")).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByTestId("developer-ex-init-add"));
  });

  it("traps Tab inside the dialog", () => {
    render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[{ key: "qa-key", value: "qa-value" }]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    const dialog = screen.getByTestId("developer-ex-init-dialog");
    const first = screen.getByTestId("developer-ex-init-key-0");
    const last = screen.getByTestId("developer-ex-init-apply");
    last.focus();
    const tab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    dialog.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(first);
    const shiftTab = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    dialog.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(last);
  });

  it("Escape cancels without applying", () => {
    const onCancel = vi.fn();
    const onApply = vi.fn();
    render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[{ key: "qa-key", value: "qa-value" }]}
        onCancel={onCancel}
        onApply={onApply}
      />,
    );
    fireEvent.change(screen.getByTestId("developer-ex-init-value-0"), {
      target: { value: "edited" },
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onApply).not.toHaveBeenCalled();
  });

  it("Apply returns the edited rows", () => {
    const onApply = vi.fn();
    render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[{ key: "qa-key", value: "qa-value" }]}
        onCancel={() => undefined}
        onApply={onApply}
      />,
    );
    fireEvent.change(screen.getByTestId("developer-ex-init-value-0"), {
      target: { value: "edited" },
    });
    fireEvent.click(screen.getByTestId("developer-ex-init-apply"));
    expect(onApply).toHaveBeenCalledTimes(1);
    expect(onApply).toHaveBeenCalledWith([{ key: "qa-key", value: "edited" }]);
  });

  it("keeps initial focus on reopen after Add + cancel (Codex P2 #7822)", () => {
    const { rerender } = render(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(screen.getByTestId("developer-ex-init-add"));
    // Draft a row, then cancel: the stale draft must not steal focus on
    // reopen (the reset would unmount the focused input and drop focus to
    // <body>, bypassing the Tab trap).
    fireEvent.click(screen.getByTestId("developer-ex-init-add"));
    expect(screen.getByTestId("developer-ex-init-key-0")).toBeTruthy();
    rerender(
      <ExtensionInitParamDialog
        open={false}
        readOnly={false}
        rows={[]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    rerender(
      <ExtensionInitParamDialog
        open
        readOnly={false}
        rows={[]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(screen.getByTestId("developer-ex-init-add"));
    expect(
      screen.getByTestId("developer-ex-init-dialog").contains(document.activeElement),
    ).toBe(true);
  });

  it("returns focus to the opener when the dialog closes", () => {
    const { rerender } = render(
      <ExtensionInitParamDialog
        open={false}
        readOnly={false}
        rows={[]}
        onCancel={() => undefined}
        onApply={() => undefined}
      />,
    );
    const opener = document.createElement("button");
    opener.setAttribute("data-testid", "opener");
    document.body.appendChild(opener);
    try {
      opener.focus();
      rerender(
        <ExtensionInitParamDialog
          open
          readOnly={false}
          rows={[]}
          onCancel={() => undefined}
          onApply={() => undefined}
        />,
      );
      expect(document.activeElement).toBe(screen.getByTestId("developer-ex-init-add"));
      rerender(
        <ExtensionInitParamDialog
          open={false}
          readOnly={false}
          rows={[]}
          onCancel={() => undefined}
          onApply={() => undefined}
        />,
      );
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });
});
