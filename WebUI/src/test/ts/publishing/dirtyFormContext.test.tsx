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
import {
  DirtyFormProvider,
  useDirtyForm,
} from "@/publishing/dirtyFormContext";

function Harness(): React.ReactElement {
  const { dirty, setDirty, confirmIfDirty } = useDirtyForm();
  const [results, setResults] = useState<string[]>([]);
  return (
    <div>
      <span data-testid="dirty-state">{dirty ? "dirty" : "clean"}</span>
      <button type="button" onClick={() => setDirty(true)}>
        make dirty
      </button>
      <button
        type="button"
        onClick={() => {
          void confirmIfDirty().then((ok) => {
            setResults((prev) => [...prev, ok ? "confirmed" : "cancelled"]);
          });
        }}
      >
        ask
      </button>
      <span data-testid="results">{results.join(",")}</span>
    </div>
  );
}

function renderHarness(): void {
  render(
    <DirtyFormProvider>
      <Harness />
    </DirtyFormProvider>,
  );
}

describe("DirtyFormProvider confirmIfDirty (#8766 dialog)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("resolves true without a dialog when clean and never touches native dialogs", async () => {
    const nativeConfirm = vi.spyOn(window, "confirm");
    const nativePrompt = vi.spyOn(window, "prompt");
    const nativeAlert = vi.spyOn(window, "alert");
    renderHarness();
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent("confirmed"),
    );
    expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull();
    expect(nativeConfirm).not.toHaveBeenCalled();
    expect(nativePrompt).not.toHaveBeenCalled();
    expect(nativeAlert).not.toHaveBeenCalled();
  });

  it("OK discards and clears dirty through the in-app dialog", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("make dirty"));
    expect(screen.getByTestId("dirty-state")).toHaveTextContent("dirty");
    fireEvent.click(screen.getByText("ask"));
    const dialog = await screen.findByTestId("publishing-dirty-confirm");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByTestId("publishing-dirty-confirm-body")).toBeTruthy();
    fireEvent.click(screen.getByTestId("publishing-dirty-confirm-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent("confirmed"),
    );
    expect(screen.getByTestId("dirty-state")).toHaveTextContent("clean");
    expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull();
  });

  it("Cancel keeps edits and leaves dirty set", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("make dirty"));
    fireEvent.click(screen.getByText("ask"));
    fireEvent.click(
      await screen.findByTestId("publishing-dirty-confirm-cancel"),
    );
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent("cancelled"),
    );
    expect(screen.getByTestId("dirty-state")).toHaveTextContent("dirty");
  });

  it("Escape cancels like Cancel", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("make dirty"));
    fireEvent.click(screen.getByText("ask"));
    await screen.findByTestId("publishing-dirty-confirm");
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent("cancelled"),
    );
    expect(screen.getByTestId("dirty-state")).toHaveTextContent("dirty");
    expect(screen.queryByTestId("publishing-dirty-confirm")).toBeNull();
  });

  it("a second ask displaces the first and resolves it cancelled (fail-closed)", async () => {
    renderHarness();
    fireEvent.click(screen.getByText("make dirty"));
    fireEvent.click(screen.getByText("ask"));
    await screen.findByTestId("publishing-dirty-confirm");
    fireEvent.click(screen.getByText("ask"));
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent("cancelled"),
    );
    fireEvent.click(screen.getByTestId("publishing-dirty-confirm-ok"));
    await waitFor(() =>
      expect(screen.getByTestId("results")).toHaveTextContent(
        "cancelled,confirmed",
      ),
    );
  });
});
