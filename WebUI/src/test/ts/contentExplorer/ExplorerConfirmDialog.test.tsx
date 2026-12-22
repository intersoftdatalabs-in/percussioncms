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
import { ExplorerConfirmDialog } from "../../../main/ts/contentExplorer/ExplorerConfirmDialog";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

function renderConfirm(
  overrides: Partial<React.ComponentProps<typeof ExplorerConfirmDialog>> = {},
) {
  const props: React.ComponentProps<typeof ExplorerConfirmDialog> = {
    title: "Confirm action",
    body: "Proceed?",
    testIdPrefix: "explorer-native-confirm",
    onConfirm: vi.fn(),
    onCancel: vi.fn(),
    ...overrides,
  };
  return { props, ...render(<ExplorerConfirmDialog {...props} />) };
}

describe("ExplorerConfirmDialog (#8764)", () => {
  afterEach(() => {
    delete (window as unknown as { I18N?: unknown }).I18N;
  });

  it("renders title, body, and default catalog button labels with the prefix test ids", () => {
    renderConfirm();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBe(screen.getByTestId("explorer-native-confirm"));
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute(
      "aria-labelledby",
      "explorer-native-confirm-title",
    );
    expect(document.getElementById("explorer-native-confirm-title")?.textContent).toBe(
      "Confirm action",
    );
    expect(screen.getByTestId("explorer-native-confirm-body").textContent).toBe(
      "Proceed?",
    );
    expect(screen.getByTestId("explorer-native-confirm-cancel").textContent).toBe(
      message(EXPLORER_MSG.CONFIRM_CANCEL),
    );
    expect(screen.getByTestId("explorer-native-confirm-ok").textContent).toBe(
      message(EXPLORER_MSG.CONFIRM_OK),
    );
  });

  it("honors custom labels", () => {
    renderConfirm({ confirmLabel: "Delete", cancelLabel: "Keep" });
    expect(screen.getByTestId("explorer-native-confirm-ok").textContent).toBe(
      "Delete",
    );
    expect(screen.getByTestId("explorer-native-confirm-cancel").textContent).toBe(
      "Keep",
    );
  });

  it("puts initial focus on Cancel and confirms only via OK/submit", () => {
    const { props } = renderConfirm();
    const cancel = screen.getByTestId("explorer-native-confirm-cancel");
    const ok = screen.getByTestId("explorer-native-confirm-ok");
    expect(cancel).toHaveFocus();

    fireEvent.click(cancel);
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();

    fireEvent.click(ok);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("cancels on Escape and confirms on form submit", () => {
    const { props, container } = renderConfirm();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(props.onCancel).toHaveBeenCalledTimes(1);
    expect(props.onConfirm).not.toHaveBeenCalled();

    const form = container.querySelector("form");
    expect(form).toBeTruthy();
    fireEvent.submit(form as HTMLFormElement);
    expect(props.onConfirm).toHaveBeenCalledTimes(1);
  });

  it("traps Tab inside the dialog", () => {
    renderConfirm();
    const root = screen.getByTestId("explorer-native-confirm");
    const cancel = screen.getByTestId("explorer-native-confirm-cancel");
    const ok = screen.getByTestId("explorer-native-confirm-ok");
    ok.focus();
    fireEvent.keyDown(root, { key: "Tab" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(root, { key: "Tab", shiftKey: true });
    expect(ok).toHaveFocus();
  });

  it("passes the Content Explorer a11y gate", async () => {
    const { container } = renderConfirm();
    await renderA11yGate(container);
  });
});
