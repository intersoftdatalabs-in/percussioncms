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
import { CreateAssetDialog } from "../../../main/ts/contentExplorer/CreateAssetDialog";
import type { AssetContentTypeChoice } from "../../../main/ts/contentExplorer/createAssetInFolder";
import { renderA11yGate } from "./a11y";

const TYPES: AssetContentTypeChoice[] = [
  { id: "w1", contentType: "percImageAsset", label: "Image" },
  { id: "w2", contentType: "percFileAsset", label: "File" },
];

function renderDialog(overrides: {
  busy?: boolean;
  loadTypes?: () => Promise<AssetContentTypeChoice[]>;
  onCancel?: () => void;
  onCreate?: (name: string, contentType: string) => Promise<void>;
} = {}) {
  const onCreate =
    overrides.onCreate ?? (vi.fn(async () => undefined) as (n: string, c: string) => Promise<void>);
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <CreateAssetDialog
      busy={overrides.busy}
      loadTypes={overrides.loadTypes ?? (async () => TYPES)}
      onCancel={onCancel}
      onCreate={onCreate}
    />,
  );
  return { ...view, onCreate, onCancel };
}

describe("CreateAssetDialog (#8828, parent #4530)", () => {
  it("renders with the first loaded type preselected and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("explorer-create-asset")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    expect(screen.getByTestId("explorer-create-asset-type")).toHaveTextContent(/Image/);
    expect(screen.getByTestId("explorer-create-asset-type")).toHaveTextContent(/File/);
    await renderA11yGate(container);
  });

  it("shows the empty-types state, disables the type select, and refuses a nameless submit", async () => {
    const { onCreate } = renderDialog({ loadTypes: async () => [] });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
        /No asset type is available/,
      ),
    );
    expect(screen.getByTestId("explorer-create-asset-type")).toBeDisabled();
    fireEvent.change(screen.getByTestId("explorer-create-asset-name"), {
      target: { value: "hero.png" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-asset-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
      /Choose an asset type/,
    );
  });

  it("surfaces a type-load API failure instead of an empty picker", async () => {
    renderDialog({
      loadTypes: async () => {
        throw { status: 403, statusText: "Forbidden", body: {} };
      },
    });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
        /do not have permission/i,
      ),
    );
  });

  it("refuses a blank name before onCreate", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    fireEvent.click(screen.getByTestId("explorer-create-asset-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
      /Enter an asset name/,
    );
  });

  it("refuses a name with a path separator before onCreate", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-asset-name"), {
      target: { value: "a/b.png" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-asset-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
      /without path separators/,
    );
  });

  it("creates with trimmed name and the selected type", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-asset-name"), {
      target: { value: "  hero.png  " },
    });
    fireEvent.change(screen.getByTestId("explorer-create-asset-type"), {
      target: { value: "percFileAsset" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-asset-confirm"));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate).toHaveBeenCalledWith("hero.png", "percFileAsset");
  });

  it("keeps a failed create open with the mapped conflict error and never cancels", async () => {
    const onCreate = vi.fn(async () => {
      throw { status: 409, statusText: "Conflict", body: {} };
    });
    const onCancel = vi.fn();
    renderDialog({ onCreate, onCancel });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-asset-name"), {
      target: { value: "hero.png" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-asset-confirm"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-error")).toHaveTextContent(
        /name in use or folder is not writable/,
      ),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-asset")).toBeInTheDocument();
    // Controls unlock after the failure so the operator can retry or cancel.
    expect(screen.getByTestId("explorer-create-asset-confirm")).not.toBeDisabled();
  });

  it("cancel does not create", async () => {
    const { onCreate, onCancel } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    fireEvent.click(screen.getByTestId("explorer-create-asset-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("busy locks name, type, cancel and confirm", async () => {
    renderDialog({ busy: true });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-asset-type")).toHaveValue("percImageAsset"),
    );
    expect(screen.getByTestId("explorer-create-asset-name")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-asset-type")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-asset-cancel")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-asset-confirm")).toBeDisabled();
  });
});
