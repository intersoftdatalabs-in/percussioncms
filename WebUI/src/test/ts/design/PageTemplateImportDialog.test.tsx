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
import type { PageTemplateSiteOption } from "../../../main/ts/api/design/types";
import { PageTemplateImportDialog } from "../../../main/ts/design/PageTemplateImportDialog";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

const SITES: PageTemplateSiteOption[] = [
  { id: "site-1", name: "Demo Site" },
  { id: "site-2", name: "Other Site" },
];

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  error?: string | null;
  sites?: readonly PageTemplateSiteOption[];
}) {
  const onCancel = vi.fn();
  const onSubmit = vi.fn();
  render(
    <PageTemplateImportDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      error={props?.error ?? null}
      sites={props?.sites ?? SITES}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />,
  );
  return { onCancel, onSubmit };
}

function xmlFile(name = "layout.xml"): File {
  return new File(["<Template/>"], name, { type: "text/xml" });
}

describe("PageTemplateImportDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-layout-import-dialog")).toBeNull();
  });

  it("renders with the first site preselected and no error", () => {
    renderDialog();
    expect(screen.getByTestId("design-layout-import-dialog")).toBeTruthy();
    expect(screen.getByText(DESIGN_MSG.PT_IMPORT_TITLE)).toBeTruthy();
    expect(screen.getByTestId("design-layout-import-site")).toHaveValue(
      "site-1",
    );
    expect(screen.getByTestId("design-layout-import-file")).toHaveAttribute(
      "type",
      "file",
    );
    expect(screen.queryByTestId("design-layout-import-error")).toBeNull();
  });

  it("shows the server error and disables controls while busy", () => {
    renderDialog({ busy: true, error: "import blew up" });
    expect(screen.getByTestId("design-layout-import-error")).toHaveTextContent(
      "import blew up",
    );
    expect(screen.getByTestId("design-layout-import-site")).toBeDisabled();
    expect(screen.getByTestId("design-layout-import-file")).toBeDisabled();
    expect(screen.getByTestId("design-layout-import-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-layout-import-submit")).toBeDisabled();
  });

  it("rejects a missing site before checking the file", () => {
    const { onSubmit } = renderDialog({ sites: [] });
    fireEvent.click(screen.getByTestId("design-layout-import-submit"));
    expect(screen.getByTestId("design-layout-import-error")).toHaveTextContent(
      DESIGN_MSG.PT_IMPORT_SITE_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects a missing file when a site is available", () => {
    const { onSubmit } = renderDialog();
    fireEvent.click(screen.getByTestId("design-layout-import-submit"));
    expect(screen.getByTestId("design-layout-import-error")).toHaveTextContent(
      DESIGN_MSG.PT_IMPORT_FILE_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the chosen site and file", () => {
    const { onSubmit } = renderDialog();
    const file = xmlFile();
    fireEvent.change(screen.getByTestId("design-layout-import-site"), {
      target: { value: "site-2" },
    });
    fireEvent.change(screen.getByTestId("design-layout-import-file"), {
      target: { files: [file] },
    });
    fireEvent.click(screen.getByTestId("design-layout-import-submit"));
    expect(onSubmit).toHaveBeenCalledTimes(1);
    expect(onSubmit).toHaveBeenCalledWith({ siteId: "site-2", file });
    expect(screen.queryByTestId("design-layout-import-error")).toBeNull();
  });

  it("calls onCancel from the cancel button and from Escape", () => {
    const { onCancel } = renderDialog();
    fireEvent.click(screen.getByTestId("design-layout-import-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
