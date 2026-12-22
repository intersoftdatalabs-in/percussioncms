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
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { FolderRenameDialog } from "../../../main/ts/contentExplorer/FolderRenameDialog";
import { renderA11yGate } from "./a11y";

function renderDialog(overrides: {
  currentName?: string;
  takenNames?: readonly string[];
  busy?: boolean;
  onCancel?: () => void;
  onRename?: (newName: string) => Promise<void>;
} = {}) {
  const onRename =
    overrides.onRename ?? (vi.fn(async () => undefined) as (n: string) => Promise<void>);
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <FolderRenameDialog
      currentName={overrides.currentName ?? "News"}
      takenNames={overrides.takenNames}
      busy={overrides.busy}
      onCancel={onCancel}
      onRename={onRename}
    />,
  );
  return { ...view, onRename, onCancel };
}

describe("FolderRenameDialog (#8828, parent #4530)", () => {
  it("prefills the current name and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    expect(screen.getByTestId("folder-rename-name")).toHaveValue("News");
    await renderA11yGate(container);
  });

  it("unchanged submit cancels without renaming (not an error)", () => {
    const { onRename, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.queryByTestId("folder-rename-error")).not.toBeInTheDocument();
  });

  it("case-only change is also unchanged and cancels", () => {
    const { onRename, onCancel } = renderDialog();
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "news" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRename).not.toHaveBeenCalled();
  });

  it("refuses a blank name before onRename", () => {
    const { onRename, onCancel } = renderDialog();
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "   " },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onRename).not.toHaveBeenCalled();
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(/Enter a folder name/);
  });

  it("refuses a name with a path separator before onRename", () => {
    const { onRename } = renderDialog();
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "a/b" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
      /without path separators/,
    );
  });

  it("refuses a name containing a NUL character before onRename", () => {
    const { onRename } = renderDialog();
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "a\u0000b" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
      /cannot be stored/,
    );
  });

  it("refuses a case-insensitive collision with a sibling name", () => {
    const { onRename } = renderDialog({ takenNames: ["Sports", "News"] });
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "sports" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    expect(onRename).not.toHaveBeenCalled();
    expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
      /already in this folder/,
    );
  });

  it("ignores the current name when checking collisions", async () => {
    const { onRename } = renderDialog({ takenNames: ["News", "Sports"] });
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "  Press  " },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() => expect(onRename).toHaveBeenCalledTimes(1));
    expect(onRename).toHaveBeenCalledWith("Press");
  });

  it("keeps a failed rename open with the mapped conflict error", async () => {
    const onRename = vi.fn(async () => {
      throw { status: 409, statusText: "Conflict", body: {} };
    });
    const onCancel = vi.fn();
    renderDialog({ onRename, onCancel });
    fireEvent.change(screen.getByTestId("folder-rename-name"), {
      target: { value: "Press" },
    });
    fireEvent.click(screen.getByTestId("folder-rename-submit"));
    await waitFor(() =>
      expect(screen.getByTestId("folder-rename-error")).toHaveTextContent(
        /name in use, locked, or not an item/,
      ),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-folder-rename")).toBeInTheDocument();
    expect(screen.getByTestId("folder-rename-submit")).not.toBeDisabled();
  });

  it("cancel does not rename", () => {
    const { onRename, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("folder-rename-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onRename).not.toHaveBeenCalled();
  });

  it("busy locks the input and both buttons", () => {
    renderDialog({ busy: true });
    expect(screen.getByTestId("folder-rename-name")).toBeDisabled();
    expect(screen.getByTestId("folder-rename-submit")).toBeDisabled();
    expect(screen.getByTestId("folder-rename-cancel")).toBeDisabled();
  });
});
