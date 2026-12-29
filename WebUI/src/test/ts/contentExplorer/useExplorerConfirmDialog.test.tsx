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

import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useExplorerConfirmDialog } from "../../../main/ts/contentExplorer/useExplorerConfirmDialog";

function Harness({
  onConfirmResult,
  resetKey,
}: {
  onConfirmResult?: (value: boolean) => void;
  resetKey?: string | number | null;
}): React.ReactElement {
  const dialogs = useExplorerConfirmDialog("dlg", resetKey);
  const [text, setText] = useState("");
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          void dialogs.confirm("Really do it?").then((ok) => {
            onConfirmResult?.(ok);
            setText((prev) => `${prev}${ok ? "confirm:yes" : "confirm:no"},`);
          });
        }}
      >
        ask confirm
      </button>
      <span data-testid="log">{text}</span>
      <span data-testid="is-open">{String(dialogs.isOpen)}</span>
      {dialogs.element}
    </div>
  );
}

describe("useExplorerConfirmDialog (#8769)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("confirm OK resolves true with dialog semantics and no native dialogs", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    const nativeAlert = vi.spyOn(window, "alert");
    render(<Harness />);
    expect(screen.getByTestId("is-open")).toHaveTextContent("false");
    fireEvent.click(screen.getByText("ask confirm"));
    const dialog = await screen.findByTestId("dlg");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    // Hosts suspend background shortcuts while isOpen (#9489).
    expect(screen.getByTestId("is-open")).toHaveTextContent("true");
    expect(screen.getByTestId("dlg-body")).toHaveTextContent("Really do it?");
    fireEvent.click(screen.getByTestId("dlg-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:yes"),
    );
    expect(screen.getByTestId("is-open")).toHaveTextContent("false");
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(nativeAlert).not.toHaveBeenCalled();
  });

  it("confirm Cancel and Escape resolve false", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ask confirm"));
    fireEvent.click(await screen.findByTestId("dlg-cancel"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:no,"),
    );
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent(
        "confirm:no,confirm:no,",
      ),
    );
  });

  it("a displaced confirm resolves the first promise false", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    fireEvent.click(screen.getByText("ask confirm"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:no,"),
    );
    fireEvent.click(screen.getByTestId("dlg-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent(
        "confirm:no,confirm:yes,",
      ),
    );
  });

  it("unmount resolves a pending confirm false (fail-closed)", async () => {
    const seen: boolean[] = [];
    const { unmount } = render(
      <Harness onConfirmResult={(v) => seen.push(v)} />,
    );
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    unmount();
    await waitFor(() => expect(seen).toEqual([false]));
  });

  it("a resetKey change cancels a pending confirm false and closes the dialog (#9368)", async () => {
    const seen: boolean[] = [];
    const { rerender } = render(
      <Harness resetKey="42" onConfirmResult={(v) => seen.push(v)} />,
    );
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    rerender(
      <Harness resetKey="99" onConfirmResult={(v) => seen.push(v)} />,
    );
    await waitFor(() => expect(seen).toEqual([false]));
    expect(screen.queryByTestId("dlg")).toBeNull();
  });
});
