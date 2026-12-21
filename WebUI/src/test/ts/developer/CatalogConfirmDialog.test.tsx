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
import { CatalogConfirmDialog } from "../../../main/ts/developer/CatalogConfirmDialog";
import { DEV_MSG } from "../../../main/ts/developer/messages";

describe("CatalogConfirmDialog (#4122)", () => {
  it("renders an in-app modal with the catalog message", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    const dialog = screen.getByTestId("developer-catalog-confirm-dialog");
    expect(dialog.getAttribute("role")).toBe("dialog");
    expect(dialog.getAttribute("aria-modal")).toBe("true");
    expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
      DEV_MSG.SR_DELETE_CONFIRM,
    );
    expect(screen.getByTestId("developer-catalog-confirm-submit").textContent).toBe(
      DEV_MSG.CATALOG_CONFIRM_SUBMIT,
    );
  });

  it("supports non-destructive labels while preserving delete defaults (#8734)", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        destructive={false}
        title={DEV_MSG.APPFILE_XML_CONFIRM_TITLE}
        hint={DEV_MSG.APPFILE_XML_CONFIRM_HINT}
        message={DEV_MSG.APPFILE_XML_CONFIRM}
        confirmLabel={DEV_MSG.APPFILE_XML_CONFIRM_SUBMIT}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    expect(document.getElementById("developer-catalog-confirm-title")?.textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM_TITLE,
    );
    expect(document.getElementById("developer-catalog-confirm-hint")?.textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM_HINT,
    );
    expect(screen.getByTestId("developer-catalog-confirm-body").textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM,
    );
    expect(screen.getByTestId("developer-catalog-confirm-submit").textContent).toBe(
      DEV_MSG.APPFILE_XML_CONFIRM_SUBMIT,
    );
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("does not render when closed", () => {
    render(
      <CatalogConfirmDialog
        open={false}
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(screen.queryByTestId("developer-catalog-confirm-dialog")).toBeNull();
  });

  it("cancel and confirm call the matching handlers", () => {
    const onCancel = vi.fn();
    const onConfirm = vi.fn();
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={onCancel}
        onConfirm={onConfirm}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("developer-catalog-confirm-submit"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("Escape cancels when not busy", () => {
    const onCancel = vi.fn();
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={onCancel}
        onConfirm={() => undefined}
      />,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("focuses Cancel on open so Enter cannot confirm (#7822)", () => {
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    expect(document.activeElement).toBe(
      screen.getByTestId("developer-catalog-confirm-cancel"),
    );
  });

  it("traps Tab inside the dialog (#7822)", () => {
    render(
      <CatalogConfirmDialog
        open
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    const dialog = screen.getByTestId("developer-catalog-confirm-dialog");
    const cancel = screen.getByTestId("developer-catalog-confirm-cancel");
    const submit = screen.getByTestId("developer-catalog-confirm-submit");
    submit.focus();
    const tab = new KeyboardEvent("keydown", {
      key: "Tab",
      bubbles: true,
      cancelable: true,
    });
    dialog.dispatchEvent(tab);
    expect(tab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(cancel);
    const shiftTab = new KeyboardEvent("keydown", {
      key: "Tab",
      shiftKey: true,
      bubbles: true,
      cancelable: true,
    });
    dialog.dispatchEvent(shiftTab);
    expect(shiftTab.defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(submit);
  });

  it("returns focus to the opener when the dialog closes (#7822)", () => {
    const { rerender } = render(
      <CatalogConfirmDialog
        open={false}
        busy={false}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={() => undefined}
        onConfirm={() => undefined}
      />,
    );
    const opener = document.createElement("button");
    opener.setAttribute("data-testid", "opener");
    document.body.appendChild(opener);
    try {
      opener.focus();
      rerender(
        <CatalogConfirmDialog
          open
          busy={false}
          message={DEV_MSG.SR_DELETE_CONFIRM}
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />,
      );
      expect(document.activeElement).toBe(
        screen.getByTestId("developer-catalog-confirm-cancel"),
      );
      rerender(
        <CatalogConfirmDialog
          open={false}
          busy={false}
          message={DEV_MSG.SR_DELETE_CONFIRM}
          onCancel={() => undefined}
          onConfirm={() => undefined}
        />,
      );
      expect(document.activeElement).toBe(opener);
    } finally {
      opener.remove();
    }
  });
});
