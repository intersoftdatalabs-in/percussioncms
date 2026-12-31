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

import { fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useEscapeDismiss } from "../../../main/ts/admin/configuration/useEscapeDismiss";

/**
 * Tracks only the `keydown` listener registrations made on `document` so the
 * tests can prove the hook attaches while active and detaches when idle (#9605).
 */
function keydownSpies() {
  const add = vi.spyOn(document, "addEventListener");
  const remove = vi.spyOn(document, "removeEventListener");
  const keydownAdds = () =>
    add.mock.calls.filter(([type]) => type === "keydown").map(([, listener]) => listener);
  const keydownRemoves = () =>
    remove.mock.calls.filter(([type]) => type === "keydown").map(([, listener]) => listener);
  return { add, remove, keydownAdds, keydownRemoves };
}

describe("useEscapeDismiss document keydown listener lifecycle (#9605)", () => {
  let spies: ReturnType<typeof keydownSpies>;

  beforeEach(() => {
    spies = keydownSpies();
  });

  afterEach(() => {
    spies.add.mockRestore();
    spies.remove.mockRestore();
  });

  it("attaches a document keydown listener only while active and detaches it on unmount", () => {
    const onDismiss = vi.fn();
    expect(spies.keydownAdds()).toHaveLength(0);

    const { unmount } = renderHook(() => useEscapeDismiss(true, onDismiss));
    expect(spies.keydownAdds()).toHaveLength(1);
    expect(spies.keydownRemoves()).toHaveLength(0);

    unmount();
    expect(spies.keydownRemoves()).toHaveLength(1);
    // The exact same function reference is removed — no orphaned listener.
    expect(spies.keydownRemoves()[0]).toBe(spies.keydownAdds()[0]);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();
  });

  it("does not attach a listener when inactive", () => {
    const onDismiss = vi.fn();

    const { unmount } = renderHook(() => useEscapeDismiss(false, onDismiss));
    expect(spies.keydownAdds()).toHaveLength(0);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();

    unmount();
    expect(spies.keydownRemoves()).toHaveLength(0);
  });

  it("fires the dismiss handler exactly once per Escape keydown", () => {
    const onDismiss = vi.fn();
    const { unmount } = renderHook(() => useEscapeDismiss(true, onDismiss));

    fireEvent.keyDown(document, { key: "Enter" });
    expect(onDismiss).not.toHaveBeenCalled();

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    expect(onDismiss).toHaveBeenCalledTimes(1);

    unmount();
  });

  it("ignores Escape while an IME composition is in progress", () => {
    const onDismiss = vi.fn();
    const { unmount } = renderHook(() => useEscapeDismiss(true, onDismiss));

    fireEvent.keyDown(document, { key: "Escape", keyCode: 229 });
    fireEvent.keyDown(document, { key: "Escape", isComposing: true });
    expect(onDismiss).not.toHaveBeenCalled();

    unmount();
  });

  it("keeps one shared listener while panels are stacked and detaches after the last unmounts", () => {
    const detailDismiss = vi.fn();
    const importDismiss = vi.fn();
    const detail = renderHook(() => useEscapeDismiss(true, detailDismiss));
    const importPanel = renderHook(() => useEscapeDismiss(true, importDismiss));

    expect(spies.keydownAdds()).toHaveLength(1);

    // Top-down: the most recently opened panel handles Escape first.
    fireEvent.keyDown(document, { key: "Escape" });
    expect(importDismiss).toHaveBeenCalledTimes(1);
    expect(detailDismiss).not.toHaveBeenCalled();

    importPanel.unmount();
    expect(spies.keydownRemoves()).toHaveLength(0);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(detailDismiss).toHaveBeenCalledTimes(1);

    detail.unmount();
    expect(spies.keydownRemoves()).toHaveLength(1);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(detailDismiss).toHaveBeenCalledTimes(1);
  });

  it("stops propagation to window when the handler consumes the Escape (#9656)", () => {
    // A handler that acted (closed a panel or opened a confirm dialog) must
    // keep the same keydown from reaching window-level dialog Escape
    // handlers, which would instantly cancel a just-opened dialog.
    const onDismiss = vi.fn(() => true);
    const onWindowKeyDown = vi.fn();
    window.addEventListener("keydown", onWindowKeyDown);
    const { unmount } = renderHook(() => useEscapeDismiss(true, onDismiss));

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onWindowKeyDown).not.toHaveBeenCalled();

    unmount();
    window.removeEventListener("keydown", onWindowKeyDown);
  });

  it("lets propagation continue to window when the handler is suspended (#9656)", () => {
    // While a modal confirm owns Escape the panel handler declines (false),
    // so the event still reaches the dialog's window handler to cancel it.
    const onDismiss = vi.fn(() => false);
    const onWindowKeyDown = vi.fn();
    window.addEventListener("keydown", onWindowKeyDown);
    const { unmount } = renderHook(() => useEscapeDismiss(true, onDismiss));

    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    expect(onDismiss).toHaveBeenCalledTimes(1);
    expect(onWindowKeyDown).toHaveBeenCalledTimes(1);

    unmount();
    window.removeEventListener("keydown", onWindowKeyDown);
  });

  it("re-attaches on the next activation after the stack emptied", () => {
    const onDismiss = vi.fn();
    const first = renderHook(() => useEscapeDismiss(true, onDismiss));
    first.unmount();
    expect(spies.keydownRemoves()).toHaveLength(1);

    const second = renderHook(() => useEscapeDismiss(true, onDismiss));
    expect(spies.keydownAdds()).toHaveLength(2);

    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).toHaveBeenCalledTimes(1);

    second.unmount();
    expect(spies.keydownRemoves()).toHaveLength(2);
    expect(spies.keydownRemoves()[1]).toBe(spies.keydownAdds()[1]);
  });

  it("detaches the listener when the active flag turns false", () => {
    const onDismiss = vi.fn();
    const { rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) => useEscapeDismiss(active, onDismiss),
      { initialProps: { active: true } },
    );
    expect(spies.keydownAdds()).toHaveLength(1);

    rerender({ active: false });
    expect(spies.keydownRemoves()).toHaveLength(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onDismiss).not.toHaveBeenCalled();

    unmount();
    expect(spies.keydownRemoves()).toHaveLength(1);
  });
});
