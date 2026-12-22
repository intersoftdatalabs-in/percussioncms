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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExplorerPromptDialog } from "../../../main/ts/contentExplorer/ExplorerPromptDialog";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

function renderPrompt(
  overrides: Partial<React.ComponentProps<typeof ExplorerPromptDialog>> = {},
) {
  const props: React.ComponentProps<typeof ExplorerPromptDialog> = {
    label: "Enter new name",
    defaultValue: "Home",
    testIdPrefix: "explorer-rename-item-prompt",
    onSubmit: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<ExplorerPromptDialog {...props} />) };
}

describe("ExplorerPromptDialog (#8764)", () => {
  afterEach(() => {
    delete (window as unknown as { I18N?: unknown }).I18N;
  });

  it("renders the heading and labeled input seeded with defaultValue", () => {
    renderPrompt();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBe(screen.getByTestId("explorer-rename-item-prompt"));
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute(
      "aria-labelledby",
      "explorer-rename-item-prompt-title",
    );
    expect(
      document.getElementById("explorer-rename-item-prompt-title")?.textContent,
    ).toBe("Enter new name");
    const input = screen.getByTestId("explorer-rename-item-prompt-input");
    expect(input).toHaveValue("Home");
    expect(input).toHaveAttribute("aria-label", "Enter new name");
    expect(input).toHaveFocus();
    expect(
      screen.getByTestId("explorer-rename-item-prompt-cancel").textContent,
    ).toBe(message(EXPLORER_MSG.CONFIRM_CANCEL));
    expect(screen.getByTestId("explorer-rename-item-prompt-ok").textContent).toBe(
      message(EXPLORER_MSG.CONFIRM_OK),
    );
  });

  it("submits the raw entered value without trimming", () => {
    const { props } = renderPrompt({ defaultValue: "" });
    const input = screen.getByTestId("explorer-rename-item-prompt-input");
    fireEvent.change(input, { target: { value: "  spaced  " } });
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-ok"));
    expect(props.onSubmit).toHaveBeenCalledWith("  spaced  ");
    expect(props.onCancel).not.toHaveBeenCalled();
  });

  it("honors a custom submit label", () => {
    renderPrompt({ submitLabel: "Create" });
    expect(screen.getByTestId("explorer-rename-item-prompt-ok").textContent).toBe(
      "Create",
    );
  });

  it("never submits on Cancel or Escape", () => {
    const { props, container } = renderPrompt();
    fireEvent.click(screen.getByTestId("explorer-rename-item-prompt-cancel"));
    expect(props.onCancel).toHaveBeenCalledTimes(1);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onCancel).toHaveBeenCalledTimes(2);
    expect(props.onSubmit).not.toHaveBeenCalled();

    // Enter on the form submits the current input value.
    const form = container.querySelector("form");
    expect(form).toBeTruthy();
    fireEvent.submit(form as HTMLFormElement);
    expect(props.onSubmit).toHaveBeenCalledTimes(1);
    expect(props.onSubmit).toHaveBeenCalledWith("Home");
  });

  it("traps Tab inside the dialog", () => {
    renderPrompt();
    const root = screen.getByTestId("explorer-rename-item-prompt");
    const input = screen.getByTestId("explorer-rename-item-prompt-input");
    const ok = screen.getByTestId("explorer-rename-item-prompt-ok");
    ok.focus();
    fireEvent.keyDown(root, { key: "Tab" });
    expect(input).toHaveFocus();
    input.focus();
    fireEvent.keyDown(root, { key: "Tab", shiftKey: true });
    expect(ok).toHaveFocus();
  });

  it("passes the Content Explorer a11y gate", async () => {
    const { container } = renderPrompt();
    await renderA11yGate(container);
  });
});
