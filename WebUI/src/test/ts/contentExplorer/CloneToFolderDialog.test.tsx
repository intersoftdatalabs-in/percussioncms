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

  it("offers a rename-only retry after a rename-step partial failure (#7551)", async () => {
    const { CloneRenamePartialError } = await import(
      "../../../main/ts/contentExplorer/cloneItemToFolder"
    );
    const onClone = vi.fn(async () => {
      throw new CloneRenamePartialError(
        "qa7527itm",
        "qa7527clone",
        "/Assets/Dst/qa7527itm-1",
      );
    });
    const onRetryRename = vi.fn(async () => {});
    const onCancel = vi.fn();
    const { container } = render(
      <CloneToFolderDialog
        itemName="qa7527itm"
        defaultPath="/Assets/Dst"
        defaultName="qa7527clone"
        onCancel={onCancel}
        onClone={onClone}
        onRetryRename={onRetryRename}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    // Partial message names the persisted copy; the dialog stays open.
    await waitFor(() =>
      expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
        /qa7527itm-1/,
      ),
    );
    expect(onCancel).not.toHaveBeenCalled();
    const retry = await screen.findByTestId("explorer-clone-retry-rename");
    expect(retry).toHaveTextContent(/Retry rename/i);
    fireEvent.click(retry);
    // Rename-only retry targets the persisted copy — never a second copy.
    await waitFor(() => expect(onRetryRename).toHaveBeenCalledTimes(1));
    expect(onRetryRename).toHaveBeenCalledWith(
      "/Assets/Dst/qa7527itm-1",
      "qa7527clone",
    );
    expect(onClone).toHaveBeenCalledTimes(1);
    // Successful retry closes the dialog; the shell refresh shows the
    // new name (#7551).
    await waitFor(() => expect(onCancel).toHaveBeenCalledTimes(1));
    await renderA11yGate(container);
  });

  it("disables resubmit while a persisted copy awaits rename (#7551)", async () => {
    const { CloneRenamePartialError } = await import(
      "../../../main/ts/contentExplorer/cloneItemToFolder"
    );
    const onClone = vi.fn(async () => {
      throw new CloneRenamePartialError(
        "qa7527itm",
        "qa7527clone",
        "/Assets/Dst/qa7527itm-1",
      );
    });
    const onRetryRename = vi.fn(async () => {});
    const onCancel = vi.fn();
    render(
      <CloneToFolderDialog
        itemName="qa7527itm"
        defaultPath="/Assets/Dst"
        defaultName="qa7527clone"
        onCancel={onCancel}
        onClone={onClone}
        onRetryRename={onRetryRename}
      />,
    );
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
        /qa7527itm-1/,
      ),
    );
    // Resubmitting would duplicate the persisted copy: submit is disabled
    // until the rename-only retry succeeds or the dialog is cancelled.
    expect(screen.getByTestId("explorer-clone-submit")).toBeDisabled();
    expect(
      screen.getByTestId("explorer-clone-retry-rename"),
    ).not.toBeDisabled();
  });

  it("shows the partial message with no retry button when retry is unwired (#7551)", async () => {
    const { CloneRenamePartialError } = await import(
      "../../../main/ts/contentExplorer/cloneItemToFolder"
    );
    const onClone = vi.fn(async () => {
      throw new CloneRenamePartialError(
        "qa7527itm",
        "qa7527clone",
        "/Assets/Dst/qa7527itm-1",
      );
    });
    const onCancel = vi.fn();
    renderDialog({ onClone, onCancel });
    fireEvent.click(screen.getByTestId("explorer-clone-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-clone-error")).toHaveTextContent(
        /qa7527itm-1/,
      ),
    );
    expect(
      screen.queryByTestId("explorer-clone-retry-rename"),
    ).not.toBeInTheDocument();
    expect(onCancel).not.toHaveBeenCalled();
  });
});
