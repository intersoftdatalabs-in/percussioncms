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

import { cleanup, fireEvent, render } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  captureDialogOpener,
  useDialogEscape,
} from "../../../main/ts/architecture/useDialogEscape";

function Harness({
  open,
  busy,
  onCancel,
}: {
  open: boolean;
  busy: boolean;
  onCancel: () => void;
}): React.ReactElement {
  useDialogEscape(open, busy, onCancel);
  return <div data-testid="escape-harness">open</div>;
}

describe("useDialogEscape (#3098)", () => {
  afterEach(() => {
    cleanup();
  });

  it("calls onCancel on Escape when open and not busy", () => {
    const onCancel = vi.fn();
    render(<Harness open busy={false} onCancel={onCancel} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("ignores Escape when busy or closed", () => {
    const onCancel = vi.fn();
    const { rerender } = render(
      <Harness open busy onCancel={onCancel} />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    rerender(<Harness open={false} busy={false} onCancel={onCancel} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("restores focus to the captured toolbar button (#3350)", () => {
    const onCancel = vi.fn();
    const opener = document.createElement("button");
    opener.type = "button";
    document.body.appendChild(opener);
    captureDialogOpener(opener);

    const steal = document.createElement("input");
    document.body.appendChild(steal);
    steal.focus();

    const { rerender } = render(
      <Harness open busy={false} onCancel={onCancel} />,
    );
    rerender(<Harness open={false} busy={false} onCancel={onCancel} />);
    expect(document.activeElement).toBe(opener);

    steal.remove();
    opener.remove();
  });

  it("restores focus to the opener when the dialog closes (#3350)", () => {
    const onCancel = vi.fn();
    const opener = document.createElement("button");
    opener.type = "button";
    opener.setAttribute("data-testid", "escape-opener");
    document.body.appendChild(opener);
    opener.focus();
    expect(document.activeElement).toBe(opener);

    const { rerender } = render(
      <Harness open busy={false} onCancel={onCancel} />,
    );
    const steal = document.createElement("input");
    document.body.appendChild(steal);
    steal.focus();
    expect(document.activeElement).toBe(steal);

    rerender(<Harness open={false} busy={false} onCancel={onCancel} />);
    expect(document.activeElement).toBe(opener);

    steal.remove();
    opener.remove();
  });

  it("keeps one stable listener across busy flips so Escape is never swallowed (#8420)", () => {
    const onCancel = vi.fn();
    const addSpy = vi.spyOn(window, "addEventListener");
    const { rerender } = render(
      <Harness open busy onCancel={onCancel} />,
    );
    const keydownAdds = () =>
      addSpy.mock.calls.filter((c) => c[0] === "keydown").length;
    expect(keydownAdds()).toBe(1);
    // Busy flips (e.g. a wizard reaching its report step) must not tear
    // down and re-register the listener: the old passive-effect version
    // captured busy in its closure, so an Escape landing between the
    // committing render and the re-subscription flush was ignored.
    rerender(<Harness open busy={false} onCancel={onCancel} />);
    expect(keydownAdds()).toBe(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    // And flipping back to busy gates Escape via the latest ref, still
    // without re-subscribing.
    rerender(<Harness open busy onCancel={onCancel} />);
    expect(keydownAdds()).toBe(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
    addSpy.mockRestore();
  });

  it("removes keydown listener when open goes false or unmounts", () => {
    const onCancel = vi.fn();
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const { rerender, unmount } = render(
      <Harness open busy={false} onCancel={onCancel} />,
    );
    expect(
      addSpy.mock.calls.some(
        (c) => c[0] === "keydown" && typeof c[1] === "function",
      ),
    ).toBe(true);
    const handler = addSpy.mock.calls.find((c) => c[0] === "keydown")?.[1];
    rerender(<Harness open={false} busy={false} onCancel={onCancel} />);
    expect(
      removeSpy.mock.calls.some(
        (c) => c[0] === "keydown" && c[1] === handler,
      ),
    ).toBe(true);
    // Re-open then unmount to prove cleanup path again
    addSpy.mockClear();
    removeSpy.mockClear();
    rerender(<Harness open busy={false} onCancel={onCancel} />);
    const handler2 = addSpy.mock.calls.find((c) => c[0] === "keydown")?.[1];
    unmount();
    expect(
      removeSpy.mock.calls.some(
        (c) => c[0] === "keydown" && c[1] === handler2,
      ),
    ).toBe(true);
    addSpy.mockRestore();
    removeSpy.mockRestore();
  });
});
