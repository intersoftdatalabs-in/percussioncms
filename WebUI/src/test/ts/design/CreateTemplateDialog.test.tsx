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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CreateTemplateDialog } from "../../../main/ts/design/CreateTemplateDialog";
import { DEFAULT_CREATE_ASSEMBLER } from "../../../main/ts/design/assemblerOptions";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  error?: string | null;
  onCancel?: () => void;
  onSubmit?: (input: {
    name: string;
    label: string;
    description: string;
    assembler: string;
  }) => void;
}) {
  const onCancel = props?.onCancel ?? vi.fn();
  const onSubmit = props?.onSubmit ?? vi.fn();
  const utils = render(
    <CreateTemplateDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      error={props?.error ?? null}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />,
  );
  return { ...utils, onCancel, onSubmit };
}

describe("CreateTemplateDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-tpl-create-dialog")).toBeNull();
  });

  it("renders empty fields with the default assembler when open", () => {
    renderDialog();
    expect(screen.getByTestId("design-tpl-create-dialog")).toBeTruthy();
    expect(screen.getByText(DESIGN_MSG.TPL_CREATE_TITLE)).toBeTruthy();
    expect(screen.getByTestId("design-tpl-create-name")).toHaveValue("");
    expect(screen.getByTestId("design-tpl-create-label")).toHaveValue("");
    expect(screen.getByTestId("design-tpl-create-description")).toHaveValue("");
    expect(screen.getByTestId("design-tpl-create-assembler")).toHaveValue(
      DEFAULT_CREATE_ASSEMBLER,
    );
    expect(screen.queryByTestId("design-tpl-create-error")).toBeNull();
  });

  it("shows the server error and blocks submit while busy", () => {
    renderDialog({ busy: true, error: "server said no" });
    expect(screen.getByTestId("design-tpl-create-error")).toHaveTextContent(
      "server said no",
    );
    expect(screen.getByTestId("design-tpl-create-name")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-create-label")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-create-assembler")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-create-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-tpl-create-submit")).toBeDisabled();
  });

  it("validates a blank name locally and does not submit", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    expect(screen.getByTestId("design-tpl-create-error")).toHaveTextContent(
      DESIGN_MSG.TPL_CREATE_NAME_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("validates a name with spaces locally and does not submit", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit });
    fireEvent.change(screen.getByTestId("design-tpl-create-name"), {
      target: { value: "has space" },
    });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    expect(screen.getByTestId("design-tpl-create-error")).toHaveTextContent(
      DESIGN_MSG.TPL_CREATE_NAME_SPACES,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits trimmed name, label and description with the chosen assembler", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit });
    fireEvent.change(screen.getByTestId("design-tpl-create-name"), {
      target: { value: "  site.html.snippet  " },
    });
    fireEvent.change(screen.getByTestId("design-tpl-create-label"), {
      target: { value: "  Landing  " },
    });
    fireEvent.change(screen.getByTestId("design-tpl-create-description"), {
      target: { value: "  Landing page  " },
    });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "site.html.snippet",
      label: "Landing",
      description: "Landing page",
      assembler: DEFAULT_CREATE_ASSEMBLER,
    });
    expect(screen.queryByTestId("design-tpl-create-error")).toBeNull();
  });

  it("calls onCancel from the cancel button and from Escape", () => {
    const onCancel = vi.fn();
    renderDialog({ onCancel });
    fireEvent.click(screen.getByTestId("design-tpl-create-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("does not call onCancel on Escape while busy", () => {
    const onCancel = vi.fn();
    renderDialog({ onCancel, busy: true });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("resets fields and local error when reopened", () => {
    const onSubmit = vi.fn();
    const { rerender } = renderDialog({ onSubmit });
    fireEvent.click(screen.getByTestId("design-tpl-create-submit"));
    expect(screen.getByTestId("design-tpl-create-error")).toBeTruthy();
    fireEvent.change(screen.getByTestId("design-tpl-create-name"), {
      target: { value: "typed.name" },
    });
    rerender(
      <CreateTemplateDialog
        open={false}
        busy={false}
        error={null}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    rerender(
      <CreateTemplateDialog
        open
        busy={false}
        error={null}
        onCancel={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByTestId("design-tpl-create-name")).toHaveValue("");
    expect(screen.queryByTestId("design-tpl-create-error")).toBeNull();
  });
});
