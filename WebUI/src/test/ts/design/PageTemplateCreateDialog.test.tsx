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
import type {
  PageTemplateSiteOption,
  PageTemplateSummary,
} from "../../../main/ts/api/design/types";
import { PageTemplateCreateDialog } from "../../../main/ts/design/PageTemplateCreateDialog";
import { DESIGN_MSG } from "../../../main/ts/design/messages";

const SOURCES: PageTemplateSummary[] = [
  { id: "src-1", name: "base-one", label: "Base One", readOnly: true },
  { id: "src-2", name: "base-two", readOnly: false },
];

const SITES: PageTemplateSiteOption[] = [
  { id: "site-1", name: "Demo Site" },
  { id: "site-2", name: "Other Site" },
];

function renderDialog(props?: {
  open?: boolean;
  busy?: boolean;
  error?: string | null;
  sources?: readonly PageTemplateSummary[];
  sites?: readonly PageTemplateSiteOption[];
  initialName?: string;
  initialSourceId?: string;
  onCancel?: () => void;
  onSubmit?: (input: { name: string; sourceTemplateId: string; siteId: string }) => void;
}) {
  const onCancel = props?.onCancel ?? vi.fn();
  const onSubmit = props?.onSubmit ?? vi.fn();
  const utils = render(
    <PageTemplateCreateDialog
      open={props?.open ?? true}
      busy={props?.busy ?? false}
      error={props?.error ?? null}
      sources={props?.sources ?? SOURCES}
      sites={props?.sites ?? SITES}
      initialName={props?.initialName}
      initialSourceId={props?.initialSourceId}
      onCancel={onCancel}
      onSubmit={onSubmit}
    />,
  );
  return { ...utils, onCancel, onSubmit };
}

describe("PageTemplateCreateDialog (#8825)", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders nothing when closed", () => {
    renderDialog({ open: false });
    expect(screen.queryByTestId("design-layout-create-dialog")).toBeNull();
  });

  it("defaults to the first source and first site, labelling rows with label or name", () => {
    renderDialog();
    expect(screen.getByTestId("design-layout-create-dialog")).toBeTruthy();
    expect(screen.getByTestId("design-layout-create-name")).toHaveValue("");
    expect(screen.getByTestId("design-layout-create-source")).toHaveValue(
      "src-1",
    );
    expect(screen.getByTestId("design-layout-create-site")).toHaveValue(
      "site-1",
    );
    const sourceOptions = screen.getByTestId(
      "design-layout-create-source",
    ).textContent;
    expect(sourceOptions).toContain("Base One (base-one)");
    expect(sourceOptions).toContain("base-two (base-two)");
    expect(screen.queryByTestId("design-layout-create-error")).toBeNull();
  });

  it("prefills name and source from the clone affordance", () => {
    renderDialog({ initialName: "copied-layout", initialSourceId: "src-2" });
    expect(screen.getByTestId("design-layout-create-name")).toHaveValue(
      "copied-layout",
    );
    expect(screen.getByTestId("design-layout-create-source")).toHaveValue(
      "src-2",
    );
  });

  it("shows the server error and disables controls while busy", () => {
    renderDialog({ busy: true, error: "clone failed" });
    expect(screen.getByTestId("design-layout-create-error")).toHaveTextContent(
      "clone failed",
    );
    expect(screen.getByTestId("design-layout-create-name")).toBeDisabled();
    expect(screen.getByTestId("design-layout-create-source")).toBeDisabled();
    expect(screen.getByTestId("design-layout-create-site")).toBeDisabled();
    expect(screen.getByTestId("design-layout-create-cancel")).toBeDisabled();
    expect(screen.getByTestId("design-layout-create-submit")).toBeDisabled();
  });

  it("rejects a blank or spaced new name before checking source/site", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit, sources: [], sites: [] });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(screen.getByTestId("design-layout-create-error")).toHaveTextContent(
      DESIGN_MSG.PT_CREATE_NAME_REQUIRED,
    );
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "has space" },
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(screen.getByTestId("design-layout-create-error")).toHaveTextContent(
      DESIGN_MSG.PT_CREATE_NAME_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects a missing source template", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit, sources: [] });
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "new-layout" },
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(screen.getByTestId("design-layout-create-error")).toHaveTextContent(
      DESIGN_MSG.PT_CREATE_SOURCE_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("rejects a missing site", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit, sites: [] });
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "new-layout" },
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(screen.getByTestId("design-layout-create-error")).toHaveTextContent(
      DESIGN_MSG.PT_CREATE_SITE_REQUIRED,
    );
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it("submits the trimmed name with the chosen source and site", () => {
    const onSubmit = vi.fn();
    renderDialog({ onSubmit });
    fireEvent.change(screen.getByTestId("design-layout-create-name"), {
      target: { value: "  my-layout  " },
    });
    fireEvent.change(screen.getByTestId("design-layout-create-source"), {
      target: { value: "src-2" },
    });
    fireEvent.change(screen.getByTestId("design-layout-create-site"), {
      target: { value: "site-2" },
    });
    fireEvent.click(screen.getByTestId("design-layout-create-submit"));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "my-layout",
      sourceTemplateId: "src-2",
      siteId: "site-2",
    });
    expect(screen.queryByTestId("design-layout-create-error")).toBeNull();
  });

  it("calls onCancel from the cancel button and from Escape", () => {
    const onCancel = vi.fn();
    renderDialog({ onCancel });
    fireEvent.click(screen.getByTestId("design-layout-create-cancel"));
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onCancel).toHaveBeenCalledTimes(2);
  });
});
