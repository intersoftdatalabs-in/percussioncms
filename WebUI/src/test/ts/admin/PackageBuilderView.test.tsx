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

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PackageBuilderView } from "../../../main/ts/admin/packages/PackageBuilderView";
import * as packagesApi from "../../../main/ts/api/packages";
import { renderA11yGate } from "../contentExplorer/a11y";

vi.mock("../../../main/ts/api/packages", () => ({
  fetchBuilderObjectTypes: vi.fn(),
  fetchBuilderObjects: vi.fn(),
  resolveBuilderDependencies: vi.fn(),
  buildPackageArchive: vi.fn(),
  downloadPackageArchive: vi.fn(),
}));

const WORKFLOW_TYPE: packagesApi.PackageBuilderObjectType = {
  objectType: "Workflow",
  objectTypeName: "Workflow",
};

const WORKFLOW_OBJECT: packagesApi.PackageBuilderObject = {
  objectType: "Workflow",
  objectTypeName: "Workflow",
  objectId: "1",
  displayName: "Default Workflow",
};

const PREVIEW: packagesApi.PackageBuilderDependencyPreview = {
  requested: [WORKFLOW_OBJECT],
  resolved: [
    {
      objectType: "Workflow",
      objectTypeName: "Workflow",
      dependencyId: "1",
      displayName: "Default Workflow",
      dependencyType: "Shared",
      included: true,
    },
    {
      objectType: "WorkflowDef",
      objectTypeName: "Workflow Definition",
      dependencyId: "def-1",
      displayName: "Default Workflow Definition",
      dependencyType: "Local",
      included: true,
    },
    {
      objectType: "RoleDef",
      objectTypeName: "Role Definition",
      dependencyId: "role-1",
      displayName: "Admin",
      dependencyType: "Shared",
      included: false,
    },
  ],
  missing: [],
  warnings: ["Preview is complete."],
};

describe("PackageBuilderView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(packagesApi.fetchBuilderObjectTypes).mockResolvedValue([
      WORKFLOW_TYPE,
      { objectType: "ContentEditor", objectTypeName: "Content Type" },
    ]);
    vi.mocked(packagesApi.fetchBuilderObjects).mockResolvedValue([
      WORKFLOW_OBJECT,
      {
        objectType: "Workflow",
        objectTypeName: "Workflow",
        objectId: "2",
        displayName: "Local Content",
      },
    ]);
  });

  it("builds a package with metadata, dependency preview, download, and a11y gate", async () => {
    vi.mocked(packagesApi.resolveBuilderDependencies).mockResolvedValue(PREVIEW);
    const builtBytes = new Uint8Array([0x50, 0x4b, 3, 4]);
    vi.mocked(packagesApi.buildPackageArchive).mockResolvedValue({
      bytes: builtBytes,
      filename: "qa.builder.ppkg",
      contentType: "application/octet-stream",
    });

    const { container } = render(<PackageBuilderView />);
    await waitFor(() => {
      expect(screen.getByTestId("builder-object-checkbox-1")).toBeDefined();
    });
    expect(packagesApi.fetchBuilderObjectTypes).toHaveBeenCalled();
    expect(packagesApi.fetchBuilderObjects).toHaveBeenCalledWith("Workflow");

    // Preview and Build are disabled until name and selection are present
    expect(
      (screen.getByTestId("builder-preview-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("builder-build-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    fireEvent.change(screen.getByTestId("builder-name-input"), {
      target: { value: "qa.builder" },
    });
    fireEvent.change(screen.getByTestId("builder-publisher-input"), {
      target: { value: "QA" },
    });
    fireEvent.change(screen.getByTestId("builder-description-input"), {
      target: { value: "Builder proof package" },
    });
    fireEvent.click(screen.getByTestId("builder-object-checkbox-1"));
    expect(screen.getByTestId("builder-selected-Workflow-1")).toBeDefined();

    // Filter narrows the picker
    fireEvent.change(screen.getByTestId("builder-object-filter"), {
      target: { value: "local" },
    });
    expect(screen.queryByTestId("builder-object-checkbox-1")).toBeNull();
    expect(screen.getByTestId("builder-object-checkbox-2")).toBeDefined();
    fireEvent.change(screen.getByTestId("builder-object-filter"), {
      target: { value: "" },
    });

    fireEvent.click(screen.getByTestId("builder-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("builder-preview-table")).toBeDefined();
    });
    expect(packagesApi.resolveBuilderDependencies).toHaveBeenCalledWith([
      { type: "Workflow", id: "1" },
    ]);
    expect(screen.getByTestId("builder-preview-summary").textContent).toContain(
      "3 resolved design objects",
    );
    expect(
      screen.getByTestId("builder-preview-row-RoleDef-role-1").textContent,
    ).toContain("Excluded");
    expect(screen.getByTestId("builder-preview-warnings").textContent).toContain(
      "Preview is complete.",
    );

    fireEvent.click(screen.getByTestId("builder-build-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("builder-feedback").textContent).toContain(
        "qa.builder.ppkg",
      );
    });
    expect(packagesApi.buildPackageArchive).toHaveBeenCalledWith({
      name: "qa.builder",
      publisher: "QA",
      version: "1.0.0",
      description: "Builder proof package",
      objects: [{ type: "Workflow", id: "1" }],
    });
    expect(packagesApi.downloadPackageArchive).toHaveBeenCalledWith(
      builtBytes,
      "qa.builder.ppkg",
    );

    await renderA11yGate(container);
  });

  it("clears stale preview on selection change and surfaces preview/build errors", async () => {
    vi.mocked(packagesApi.resolveBuilderDependencies).mockResolvedValue(PREVIEW);
    vi.mocked(packagesApi.buildPackageArchive).mockRejectedValue(
      new Error("Package name is invalid"),
    );

    render(<PackageBuilderView />);
    await waitFor(() => {
      expect(screen.getByTestId("builder-object-checkbox-1")).toBeDefined();
    });
    fireEvent.change(screen.getByTestId("builder-name-input"), {
      target: { value: "qa.builder" },
    });
    fireEvent.click(screen.getByTestId("builder-object-checkbox-1"));
    fireEvent.click(screen.getByTestId("builder-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("builder-preview-table")).toBeDefined();
    });

    // Removing the selected object clears the preview and disables actions
    fireEvent.click(screen.getByTestId("builder-remove-Workflow-1"));
    expect(screen.queryByTestId("builder-preview-table")).toBeNull();
    expect(screen.getByTestId("builder-preview-empty")).toBeDefined();
    expect(
      (screen.getByTestId("builder-preview-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("builder-build-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Re-select and hit preview error
    vi.mocked(packagesApi.resolveBuilderDependencies).mockRejectedValueOnce(
      new Error("resolve failed"),
    );
    fireEvent.click(screen.getByTestId("builder-object-checkbox-1"));
    fireEvent.click(screen.getByTestId("builder-preview-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("builder-preview-error").textContent).toContain(
        "resolve failed",
      );
    });

    // Build failure surfaces in the feedback banner
    fireEvent.click(screen.getByTestId("builder-build-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("builder-feedback").textContent).toContain(
        "Package name is invalid",
      );
    });
  });

  it("shows empty state when no design objects are returned for a type", async () => {
    vi.mocked(packagesApi.fetchBuilderObjects).mockResolvedValue([]);
    render(<PackageBuilderView />);
    await waitFor(() => {
      expect(screen.getByTestId("builder-objects-empty")).toBeDefined();
    });
  });
});
