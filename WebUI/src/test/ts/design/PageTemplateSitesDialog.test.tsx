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
import type { PageTemplateSiteOption } from "../../../main/ts/api/design/types";
import { PageTemplateSitesDialog } from "../../../main/ts/design/PageTemplateSitesDialog";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

const SITES: PageTemplateSiteOption[] = [
  { id: "site-1", name: "Demo Site" },
  { id: "site-2", name: "Other Site" },
];

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  loading?: boolean;
  error?: string | null;
  label?: string;
  sites?: readonly PageTemplateSiteOption[];
  selectedSiteIds?: readonly string[];
}) {
  const onToggle = vi.fn();
  const onCancel = vi.fn();
  const onSave = vi.fn();
  render(
    <PageTemplateSitesDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      loading={props?.loading ?? false}
      error={props?.error ?? null}
      label={props?.label ?? "Homepage Layout"}
      sites={props?.sites ?? SITES}
      selectedSiteIds={props?.selectedSiteIds ?? ["site-2"]}
      onToggle={onToggle}
      onCancel={onCancel}
      onSave={onSave}
    />,
  );
  return { onToggle, onCancel, onSave };
}

describe("PageTemplateSitesDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
  });

  it("renders checked state from selectedSiteIds and the template label in the hint", () => {
    renderDialog();
    expect(screen.getByTestId("design-layout-sites-dialog")).toBeTruthy();
    const hint = document.getElementById("design-layout-sites-hint");
    expect(hint).not.toBeNull();
    expect(hint).toHaveTextContent("Homepage Layout");
    expect(hint).toHaveTextContent(DESIGN_MSG.PT_SITES_HINT);
    expect(screen.getByTestId("design-layout-site-0")).not.toBeChecked();
    expect(screen.getByTestId("design-layout-site-1")).toBeChecked();
    expect(screen.queryByTestId("design-layout-sites-error")).toBeNull();
  });

  it("reports toggle changes with the site id and checked value", () => {
    const { onToggle } = renderDialog();
    fireEvent.click(screen.getByTestId("design-layout-site-0"));
    expect(onToggle).toHaveBeenCalledWith("site-1", true);
    fireEvent.click(screen.getByTestId("design-layout-site-1"));
    expect(onToggle).toHaveBeenCalledWith("site-2", false);
  });

  it("shows the loading state instead of the site list", () => {
    renderDialog({ loading: true });
    expect(screen.getByTestId("design-layout-sites-loading")).toHaveTextContent(
      DESIGN_MSG.PT_SITES_LOADING,
    );
    expect(screen.queryByTestId("design-layout-site-0")).toBeNull();
    expect(screen.getByTestId("design-layout-sites-save")).toBeDisabled();
    expect(screen.getByTestId("design-layout-sites-cancel")).toBeDisabled();
  });

  it("shows the empty state and never allows saving with an empty catalog", () => {
    const { onSave } = renderDialog({ sites: [], selectedSiteIds: [] });
    expect(screen.getByTestId("design-layout-sites-empty")).toHaveTextContent(
      DESIGN_MSG.PT_SITES_EMPTY,
    );
    expect(screen.getByTestId("design-layout-sites-save")).toBeDisabled();
    fireEvent.click(screen.getByTestId("design-layout-sites-save"));
    expect(onSave).not.toHaveBeenCalled();
  });

  it("shows the server error when one is supplied", () => {
    renderDialog({ error: DESIGN_MSG.PT_SITES_ERROR });
    expect(screen.getByTestId("design-layout-sites-error")).toHaveTextContent(
      DESIGN_MSG.PT_SITES_ERROR,
    );
  });

  it("disables checkboxes and buttons while busy", () => {
    renderDialog({ busy: true });
    expect(screen.getByTestId("design-layout-site-0")).toBeDisabled();
    expect(screen.getByTestId("design-layout-sites-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-layout-sites-save")).toBeDisabled();
  });

  it("moves initial focus into the dialog (first site checkbox)", () => {
    renderDialog();
    expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();
  });

  it("cycles Tab/Shift+Tab within the dialog and never reaches the background", () => {
    render(
      <>
        <button type="button" data-testid="background-save">
          background Save
        </button>
        <PageTemplateSitesDialog
          open
          busy={false}
          loading={false}
          error={null}
          label="Homepage Layout"
          sites={SITES}
          selectedSiteIds={["site-2"]}
          onToggle={vi.fn()}
          onCancel={vi.fn()}
          onSave={vi.fn()}
        />
      </>,
    );
    const dialog = screen.getByTestId("design-layout-sites-dialog");
    const background = screen.getByTestId("background-save");

    // Tab from the last control (Save) wraps to the first (site-0),
    // instead of reaching the enabled background control behind the
    // aria-modal dialog.
    screen.getByTestId("design-layout-sites-save").focus();
    fireEvent.keyDown(dialog, { key: "Tab" });
    expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();
    expect(background).not.toHaveFocus();

    // Shift+Tab from the first control wraps to the last (Save).
    fireEvent.keyDown(dialog, { key: "Tab", shiftKey: true });
    expect(screen.getByTestId("design-layout-sites-save")).toHaveFocus();
    expect(background).not.toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it("pulls focus into the dialog when the async site load settles", () => {
    const { rerender } = render(
      <>
        <button type="button" data-testid="background-opener">
          Sites
        </button>
        <PageTemplateSitesDialog
          open
          busy={false}
          loading
          error={null}
          label="Homepage Layout"
          sites={[]}
          selectedSiteIds={[]}
          onToggle={vi.fn()}
          onCancel={vi.fn()}
          onSave={vi.fn()}
        />
      </>,
    );
    // While loading, every dialog control is disabled so the trap has
    // nothing to focus and focus remains on the background opener.
    screen.getByTestId("background-opener").focus();
    rerender(
      <>
        <button type="button" data-testid="background-opener">
          Sites
        </button>
        <PageTemplateSitesDialog
          open
          busy={false}
          loading={false}
          error={null}
          label="Homepage Layout"
          sites={SITES}
          selectedSiteIds={["site-2"]}
          onToggle={vi.fn()}
          onCancel={vi.fn()}
          onSave={vi.fn()}
        />
      </>,
    );
    expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();
  });

  it("restores focus to the opener on Escape close", () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            data-testid="sites-opener"
            onClick={() => setOpen(true)}
          >
            Sites
          </button>
          <PageTemplateSitesDialog
            open={open}
            busy={false}
            loading={false}
            error={null}
            label="Homepage Layout"
            sites={SITES}
            selectedSiteIds={[]}
            onToggle={vi.fn()}
            onCancel={() => setOpen(false)}
            onSave={vi.fn()}
          />
        </>
      );
    }
    render(<Harness />);
    const opener = screen.getByTestId("sites-opener");
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByTestId("design-layout-site-0")).toHaveFocus();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("design-layout-sites-dialog")).toBeNull();
    expect(opener).toHaveFocus();
  });

  it("calls onSave and onCancel, and onCancel on Escape when idle", () => {
    const { onSave, onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("design-layout-sites-save"));
    expect(onSave).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("design-layout-sites-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
