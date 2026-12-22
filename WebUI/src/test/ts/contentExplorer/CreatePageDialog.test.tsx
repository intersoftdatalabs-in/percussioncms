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
import { CreatePageDialog } from "../../../main/ts/contentExplorer/CreatePageDialog";
import type { PageContentTypeChoice } from "../../../main/ts/contentExplorer/createPageInFolder";
import { renderA11yGate } from "./a11y";

const TYPES: PageContentTypeChoice[] = [
  { name: "percPage", label: "Page" },
  { name: "landingPage", label: "Landing Page" },
];

function renderDialog(overrides: {
  busy?: boolean;
  loadTypes?: () => Promise<PageContentTypeChoice[]>;
  onCancel?: () => void;
  onCreate?: (name: string, contentType: string) => Promise<void>;
} = {}) {
  const onCreate =
    overrides.onCreate ?? (vi.fn(async () => undefined) as (n: string, c: string) => Promise<void>);
  const onCancel = overrides.onCancel ?? vi.fn();
  const view = render(
    <CreatePageDialog
      busy={overrides.busy}
      loadTypes={overrides.loadTypes ?? (async () => TYPES)}
      onCancel={onCancel}
      onCreate={onCreate}
    />,
  );
  return { ...view, onCreate, onCancel };
}

describe("CreatePageDialog (#8828, parent #4530)", () => {
  it("renders with the first loaded type preselected and passes the a11y gate", async () => {
    const { container } = renderDialog();
    expect(screen.getByTestId("explorer-create-page")).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    expect(screen.getByTestId("explorer-create-page-type")).toHaveTextContent(/Landing Page/);
    await renderA11yGate(container);
  });

  it("shows the empty-types state, disables the type select, and refuses submit without a type", async () => {
    const { onCreate } = renderDialog({ loadTypes: async () => [] });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
        /No page content type is available/,
      ),
    );
    expect(screen.getByTestId("explorer-create-page-type")).toBeDisabled();
    fireEvent.change(screen.getByTestId("explorer-create-page-name"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-page-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
      /Choose a page content type/,
    );
  });

  it("surfaces a type-load failure instead of an empty picker", async () => {
    renderDialog({
      loadTypes: async () => {
        throw { status: 404, statusText: "Not Found", body: {} };
      },
    });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
        /destination folder was not found/i,
      ),
    );
  });

  it("refuses a blank name before onCreate", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    fireEvent.click(screen.getByTestId("explorer-create-page-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
      /Enter a page name/,
    );
  });

  it("refuses a name with a backslash separator before onCreate", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-page-name"), {
      target: { value: "a\\b" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-page-confirm"));
    expect(onCreate).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
      /without path separators/,
    );
  });

  it("creates with trimmed name and the selected type", async () => {
    const { onCreate } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-page-name"), {
      target: { value: "  Welcome  " },
    });
    fireEvent.change(screen.getByTestId("explorer-create-page-type"), {
      target: { value: "landingPage" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-page-confirm"));
    await waitFor(() => expect(onCreate).toHaveBeenCalledTimes(1));
    expect(onCreate).toHaveBeenCalledWith("Welcome", "landingPage");
  });

  it("keeps a failed create open with the mapped invalid error and never cancels", async () => {
    const onCreate = vi.fn(async () => {
      throw { status: 400, statusText: "Bad Request", body: {} };
    });
    const onCancel = vi.fn();
    renderDialog({ onCreate, onCancel });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    fireEvent.change(screen.getByTestId("explorer-create-page-name"), {
      target: { value: "Welcome" },
    });
    fireEvent.click(screen.getByTestId("explorer-create-page-confirm"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-error")).toHaveTextContent(
        /without path separators/,
      ),
    );
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.getByTestId("explorer-create-page")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-create-page-confirm")).not.toBeDisabled();
  });

  it("cancel does not create", async () => {
    const { onCreate, onCancel } = renderDialog();
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    fireEvent.click(screen.getByTestId("explorer-create-page-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCreate).not.toHaveBeenCalled();
  });

  it("busy locks name, type, cancel and confirm", async () => {
    renderDialog({ busy: true });
    await waitFor(() =>
      expect(screen.getByTestId("explorer-create-page-type")).toHaveValue("percPage"),
    );
    expect(screen.getByTestId("explorer-create-page-name")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-page-type")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-page-cancel")).toBeDisabled();
    expect(screen.getByTestId("explorer-create-page-confirm")).toBeDisabled();
  });
});
