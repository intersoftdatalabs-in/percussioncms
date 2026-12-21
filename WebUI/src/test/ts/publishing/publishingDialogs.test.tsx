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

import React, { useState } from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { usePublishingDialogs } from "@/publishing/publishingDialogs";

function Harness({
  onConfirmResult,
}: {
  onConfirmResult?: (value: boolean) => void;
}): React.ReactElement {
  const dialogs = usePublishingDialogs("dlg");
  const [log, setLog] = useState<string[]>([]);
  return (
    <div>
      <button
        type="button"
        onClick={() => {
          void dialogs.confirm("Really do it?").then((ok) => {
            onConfirmResult?.(ok);
            setLog((prev) => [...prev, ok ? "confirm:yes" : "confirm:no"]);
          });
        }}
      >
        ask confirm
      </button>
      <button
        type="button"
        onClick={() => {
          void dialogs.prompt("New name?", "old").then((value) => {
            setLog((prev) => [
              ...prev,
              value == null ? "prompt:null" : `prompt:${value}`,
            ]);
          });
        }}
      >
        ask prompt
      </button>
      <span data-testid="log">{log.join(",")}</span>
      {dialogs.element}
    </div>
  );
}

describe("usePublishingDialogs (#8766)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("confirm OK resolves true with dialog semantics and no native dialogs", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    const nativePrompt = vi.spyOn(window, "prompt");
    render(<Harness />);
    fireEvent.click(screen.getByText("ask confirm"));
    const dialog = await screen.findByTestId("dlg");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByTestId("dlg-body")).toHaveTextContent("Really do it?");
    fireEvent.click(screen.getByTestId("dlg-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:yes"),
    );
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(nativePrompt).not.toHaveBeenCalled();
  });

  it("confirm Cancel and Escape resolve false", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ask confirm"));
    fireEvent.click(await screen.findByTestId("dlg-cancel"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:no"),
    );
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent(
        "confirm:no,confirm:no",
      ),
    );
  });

  it("prompt submits the typed value and Cancel resolves null", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ask prompt"));
    const input = await screen.findByTestId("dlg-prompt-input");
    expect(input).toHaveValue("old");
    fireEvent.change(input, { target: { value: "typed-name" } });
    fireEvent.click(screen.getByTestId("dlg-prompt-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("prompt:typed-name"),
    );
    fireEvent.click(screen.getByText("ask prompt"));
    fireEvent.click(await screen.findByTestId("dlg-prompt-cancel"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent(
        "prompt:typed-name,prompt:null",
      ),
    );
  });

  it("a displaced confirm resolves the first promise false", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByText("ask confirm"));
    await screen.findByTestId("dlg");
    fireEvent.click(screen.getByText("ask confirm"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent("confirm:no"),
    );
    fireEvent.click(screen.getByTestId("dlg-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("log")).toHaveTextContent(
        "confirm:no,confirm:yes",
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
});
