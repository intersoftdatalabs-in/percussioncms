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
import React, { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PageTemplateDeleteDialog } from "../../../main/ts/design/PageTemplateDeleteDialog";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  error?: string | null;
  label?: string;
  affectedCount?: number | null;
  affectedPages?: readonly { name: string; path?: string }[];
  affectedLoading?: boolean;
  affectedError?: boolean;
}) {
  const onCancel = vi.fn();
  const onConfirm = vi.fn();
  render(
    <PageTemplateDeleteDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      error={props?.error ?? null}
      label={props?.label ?? "Homepage Layout"}
      affectedCount={props?.affectedCount}
      affectedPages={props?.affectedPages}
      affectedLoading={props?.affectedLoading}
      affectedError={props?.affectedError}
      onCancel={onCancel}
      onConfirm={onConfirm}
    />,
  );
  return { onCancel, onConfirm };
}

describe("PageTemplateDeleteDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-layout-delete-dialog")).toBeNull();
  });

  it("renders the confirm sentence with the template label substituted", () => {
    renderDialog({ label: "Homepage Layout" });
    expect(screen.getByTestId("design-layout-delete-dialog")).toBeTruthy();
    expect(screen.getByText(DESIGN_MSG.PT_DELETE_TITLE)).toBeTruthy();
    expect(
      screen.getByTestId("design-layout-delete-confirm"),
    ).toHaveTextContent(
      DESIGN_MSG.PT_DELETE_CONFIRM.split("{0}").join("Homepage Layout"),
    );
    expect(screen.queryByTestId("design-layout-delete-error")).toBeNull();
  });

  it("shows the server error when one is supplied", () => {
    renderDialog({ error: DESIGN_MSG.PT_DELETE_ERROR });
    expect(screen.getByTestId("design-layout-delete-error")).toHaveTextContent(
      DESIGN_MSG.PT_DELETE_ERROR,
    );
  });

  it("calls onConfirm and onCancel from their buttons", () => {
    const { onCancel, onConfirm } = renderDialog();
    fireEvent.click(screen.getByTestId("design-layout-delete-submit"));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("design-layout-delete-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("disables both buttons while busy and ignores Escape", () => {
    const { onCancel } = renderDialog({ busy: true });
    expect(screen.getByTestId("design-layout-delete-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-layout-delete-submit")).toBeDisabled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it("calls onCancel on Escape when not busy", () => {
    const { onCancel } = renderDialog();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it("hides the affected-pages section when no check ran", () => {
    renderDialog();
    expect(screen.queryByTestId("design-layout-delete-affected")).toBeNull();
  });

  it("shows the checking state while loading without trapping confirm (#9709)", () => {
    renderDialog({ affectedLoading: true });
    expect(
      screen.getByTestId("design-layout-delete-affected-loading"),
    ).toHaveTextContent(DESIGN_MSG.PT_DELETE_AFFECTED_LOADING);
    // Non-blocking by design: the check degrades gracefully, so confirm
    // stays available even before the count arrives.
    expect(screen.getByTestId("design-layout-delete-submit")).not.toBeDisabled();
  });

  it("shows the live count and preview before confirming (#9709)", () => {
    renderDialog({
      affectedCount: 7,
      affectedPages: [
        { name: "Grade School Home", path: "/Sites/GradeSchool/Home" },
        { name: "About", path: "/Sites/GradeSchool/About" },
      ],
    });
    expect(
      screen.getByTestId("design-layout-delete-affected-count"),
    ).toHaveTextContent(DESIGN_MSG.PT_USAGE_COUNT.split("{0}").join("7"));
    expect(
      screen.getByTestId("design-layout-delete-affected-preview"),
    ).toHaveTextContent("Grade School Home");
    expect(
      screen.getByTestId("design-layout-delete-affected-preview"),
    ).toHaveTextContent("/Sites/GradeSchool/Home");
    expect(
      screen.getByTestId("design-layout-delete-affected-more"),
    ).toHaveTextContent(DESIGN_MSG.PT_USAGE_MORE.split("{0}").join("5"));
    expect(screen.getByTestId("design-layout-delete-submit")).not.toBeDisabled();
  });

  it("states plainly when no page uses the template (#9709)", () => {
    renderDialog({ affectedCount: 0, affectedPages: [] });
    expect(
      screen.getByTestId("design-layout-delete-affected-none"),
    ).toHaveTextContent(DESIGN_MSG.PT_USAGE_EMPTY);
  });

  it("degrades gracefully when the usage lookup failed (#9709)", () => {
    renderDialog({ affectedError: true });
    expect(
      screen.getByTestId("design-layout-delete-affected-fallback"),
    ).toHaveTextContent(DESIGN_MSG.PT_DELETE_AFFECTED_FALLBACK);
    // The fallback must never trap the operator: confirm stays available.
    expect(screen.getByTestId("design-layout-delete-submit")).not.toBeDisabled();
  });

  it("moves initial focus to Cancel and cycles Tab within the dialog", () => {
    render(
      <>
        <button type="button" data-testid="background-save">
          background Save
        </button>
        <PageTemplateDeleteDialog
          open
          busy={false}
          error={null}
          label="Homepage Layout"
          onCancel={vi.fn()}
          onConfirm={vi.fn()}
        />
      </>,
    );
    const dialog = screen.getByTestId("design-layout-delete-dialog");
    const background = screen.getByTestId("background-save");

    // Destructive confirm: initial focus lands on Cancel, not Delete.
    expect(screen.getByTestId("design-layout-delete-cancel")).toHaveFocus();

    // Tab from the last control (Delete) wraps to Cancel instead of
    // reaching the enabled background control behind the aria-modal.
    screen.getByTestId("design-layout-delete-submit").focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByTestId("design-layout-delete-cancel")).toHaveFocus();
    expect(background).not.toHaveFocus();

    // Shift+Tab from Cancel wraps back to Delete.
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByTestId("design-layout-delete-submit")).toHaveFocus();
    expect(background).not.toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("restores focus to the opener on Escape close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            data-testid="delete-opener"
            onClick={() => setOpen(true)}
          >
            Delete
          </button>
          <PageTemplateDeleteDialog
            open={open}
            busy={false}
            error={null}
            label="Homepage Layout"
            onCancel={() => setOpen(false)}
            onConfirm={vi.fn()}
          />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByTestId("delete-opener");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByTestId("design-layout-delete-cancel")).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("design-layout-delete-dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });
});
