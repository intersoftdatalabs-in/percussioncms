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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CloneToFolderDialog } from "../../../main/ts/contentExplorer/CloneToFolderDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  onClone?: (destPath: string, newName: string) => Promise<void>;
  onCancel?: () => void;
  defaultName?: string;
}) {
  const onClone =
    overrides.onClone ?? (vi.fn(async () => undefined) as () => Promise<void>);
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <CloneToFolderDialog
      itemName="qa7527itm"
      defaultPath="/Assets/Dst"
      defaultName={overrides.defaultName ?? "qa7527itm"}
      onCancel={onCancel}
      onClone={onClone}
    />,
  );
  return { ...view, onClone, onCancel };
}

describe("CloneToFolderDialog (#7527)", () => {
  it("refuses a blank destination before onClone and stays open", async () => {
    const { container, onClone } = renderDialog({});
    fireEvent.change(screen.getByTestId("explorer-clone-dest"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    expect(onClone).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-clone-to-folder")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
      /destination folder path/i,
    );
    await renderA11yGate(container);
  });

  it("refuses a blank name before onClone and stays open", async () => {
    const { container, onClone } = renderDialog({});
    fireEvent.change(screen.getByTestId("explorer-clone-name"), {
      target: { value: "" },
    });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    expect(onClone).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
      /new item name/i,
    );
    await renderA11yGate(container);
  });

  it("refuses a slash name before onClone and stays open", async () => {
    const { onClone } = renderDialog({});
    fireEvent.change(screen.getByTestId("explorer-clone-name"), {
      target: { value: "a/b" },
    });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    expect(onClone).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
      /not valid/i,
    );
  });

  it("clones with trimmed destination and name", async () => {
    const onClone = vi.fn(async () => undefined);
    renderDialog({ onClone });
    fireEvent.change(screen.getByTestId("explorer-clone-dest"), {
      target: { value: "  /Assets/Dst  " },
    });
    fireEvent.change(screen.getByTestId("explorer-clone-name"), {
      target: { value: "  qa7527clone  " },
    });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    await waitFor(() => expect(onClone).toHaveBeenCalledTimes(1));
    expect(onClone).toHaveBeenCalledWith("/Assets/Dst", "qa7527clone");
  });

  it("keeps a failed clone open with a failure that names the item", async () => {
    const onClone = vi.fn(async () => {
      throw { status: 409, statusText: "Conflict", body: {} };
    });
    const onCancel = vi.fn();
    const { container } = renderDialog({ onClone, onCancel });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
        /qa7527itm/,
      ),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-clone-to-folder")).toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("blocks Escape while a clone is submitting", async () => {
    let resolveClone: (value: void) => void = () => {};
    const onClone = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveClone = resolve;
        }),
    );
    const onCancel = vi.fn();
    renderDialog({ onClone, onCancel });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    await waitFor(() => expect(onClone).toHaveBeenCalledTimes(1));
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-clone-to-folder")).toBeInTheDocument();
    resolveClone();
    await waitFor(() =>
      expect(screen.queryByTestId("explorer-clone-error")).toBeNull(),
    );
  });

  it("cancel does not clone", () => {
    const { onClone, onCancel } = renderDialog({});
    fireEvent.click(screen.getByTestId("explorer-clone-cancel"));
    expect(onClone).not.toHaveBeenCalled();
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
