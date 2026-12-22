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
import { describe, expect, it, vi } from "vitest";
import { PurgeConfirmDialog } from "../../../main/ts/contentExplorer/PurgeConfirmDialog";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";

describe("PurgeConfirmDialog (#4883)", () => {
  it("renders the purge confirm chrome from the catalog", () => {
    render(<PurgeConfirmDialog onConfirm={() => undefined} onCancel={() => undefined} />);
    const dialog = screen.getByRole("dialog");
    expect(dialog).toBe(screen.getByTestId("explorer-purge-confirm"));
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(dialog).toHaveAttribute(
      "aria-labelledby",
      "explorer-purge-confirm-title",
    );
    expect(
      document.getElementById("explorer-purge-confirm-title")?.textContent,
    ).toBe(message(EXPLORER_MSG.ACTION_PURGE));
    expect(dialog.textContent).toContain(
      message(EXPLORER_MSG.MULTI_PURGE_CONFIRM),
    );
    expect(screen.getByTestId("explorer-purge-cancel").textContent).toBe(
      message(EXPLORER_MSG.CONFIRM_CANCEL),
    );
    expect(screen.getByTestId("explorer-purge-ok").textContent).toBe(
      message(EXPLORER_MSG.CONFIRM_OK),
    );
  });

  it("puts initial focus on Cancel so an accidental Enter cannot purge", () => {
    render(<PurgeConfirmDialog onConfirm={() => undefined} onCancel={() => undefined} />);
    expect(screen.getByTestId("explorer-purge-cancel")).toHaveFocus();
  });

  it("cancels on Cancel click and Escape, and confirms on OK/submit", () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { container, rerender } = render(
      <PurgeConfirmDialog onConfirm={onConfirm} onCancel={onCancel} />,
    );
    fireEvent.click(screen.getByTestId("explorer-purge-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    rerender(<PurgeConfirmDialog onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("explorer-purge-ok"));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    const form = container.querySelector("form");
    expect(form).toBeTruthy();
    fireEvent.submit(form as HTMLFormElement);
    expect(onConfirm).toHaveBeenCalledTimes(2);
  });

  it("traps Tab inside the dialog", () => {
    render(<PurgeConfirmDialog onConfirm={() => undefined} onCancel={() => undefined} />);
    const root = screen.getByTestId("explorer-purge-confirm");
    const cancel = screen.getByTestId("explorer-purge-cancel");
    const ok = screen.getByTestId("explorer-purge-ok");
    ok.focus();
    fireEvent.keyDown(root, { key: "Tab" });
    expect(cancel).toHaveFocus();
    fireEvent.keyDown(root, { key: "Tab", shiftKey: true });
    expect(ok).toHaveFocus();
  });
});
