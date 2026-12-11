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

import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PackagesSection } from "../../../main/ts/admin/packages/PackagesSection";
import * as packagesApi from "../../../main/ts/api/packages";
import { renderA11yGate } from "../contentExplorer/a11y";

vi.mock("../../../main/ts/api/packages", () => ({
  fetchPackages: vi.fn(),
  getPackageValidationResults: vi.fn(),
  reapplyPackageConfig: vi.fn(),
  reapplyPackageVisibility: vi.fn(),
  checkPackageDependencies: vi.fn(),
  uninstallPackage: vi.fn(),
  convertPackageToSource: vi.fn(),
  fetchPackageCommunities: vi.fn(),
  fetchCommunityPackages: vi.fn(),
  updatePackageCommunities: vi.fn(),
  updateCommunityPackages: vi.fn(),
}));

const SAMPLE_PACKAGES: packagesApi.PackageInfo[] = [
  {
    name: "perc.system.core",
    desc: "Core system package",
    publisher: "Percussion",
    version: "8.2.0",
    installdate: "2026-01-01T10:00:00Z",
    installer: "System",
    packageStatus: "Success",
    configStatus: "Success",
    category: "System",
    lockStatus: "Locked",
  },
  {
    name: "acme.custom.widget",
    desc: "Custom user widget",
    publisher: "Acme",
    version: "1.2.0",
    installdate: "2026-02-01T10:00:00Z",
    installer: "Admin",
    packageStatus: "Success",
    configStatus: "None",
    category: "User",
    lockStatus: "Unlocked",
  },
  {
    name: "acme.removed.pkg",
    desc: "Already uninstalled",
    publisher: "Acme",
    version: "0.9.0",
    installdate: "2026-01-15T10:00:00Z",
    installer: "Admin",
    packageStatus: "Uninstall",
    configStatus: "None",
    category: "User",
    lockStatus: "Unlocked",
  },
];

describe("PackagesSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(packagesApi.fetchPackages).mockResolvedValue(SAMPLE_PACKAGES);
  });

  it("renders package rows, enforces selection guards, and passes axe a11y gate", async () => {
    const { container } = render(<PackagesSection />);

    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    expect(screen.getByTestId("package-row-perc.system.core")).toBeDefined();
    expect(screen.getByTestId("package-row-acme.custom.widget")).toBeDefined();

    // Uninstalled row checkbox is disabled
    const removedCheckbox = screen.getByTestId(
      "package-select-acme.removed.pkg",
    ) as HTMLInputElement;
    expect(removedCheckbox.disabled).toBe(true);

    // Selecting System+Locked package enables Verify/Reapply but disables Uninstall and Convert
    fireEvent.click(screen.getByTestId("package-select-perc.system.core"));
    expect(
      (screen.getByTestId("packages-verify-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("packages-uninstall-btn") as HTMLButtonElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId("packages-convert-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Switch to User+Unlocked package -> Uninstall and Convert enabled
    fireEvent.click(screen.getByTestId("package-select-perc.system.core"));
    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    expect(
      (screen.getByTestId("packages-uninstall-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(
      (screen.getByTestId("packages-convert-btn") as HTMLButtonElement).disabled,
    ).toBe(false);

    await renderA11yGate(container);
  });

  it("filters by text and category", async () => {
    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.change(screen.getByTestId("packages-filter-input"), {
      target: { value: "custom" },
    });
    expect(screen.queryByTestId("package-row-perc.system.core")).toBeNull();
    expect(screen.getByTestId("package-row-acme.custom.widget")).toBeDefined();

    fireEvent.change(screen.getByTestId("packages-filter-input"), {
      target: { value: "" },
    });
    fireEvent.change(screen.getByTestId("packages-category-filter"), {
      target: { value: "System" },
    });
    expect(screen.getByTestId("package-row-perc.system.core")).toBeDefined();
    expect(screen.queryByTestId("package-row-acme.custom.widget")).toBeNull();
  });

  it("opens Verify dialog and displays validation results", async () => {
    vi.mocked(packagesApi.getPackageValidationResults).mockResolvedValue({
      type: "FAILURE",
      message:
        "<b>Modified Design Objects</b><br/> The following objects were modified.<br/><br/>TemplateA",
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-verify-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("packages-verify-dialog")).toBeDefined();
      const pre = screen
        .getByTestId("packages-verify-dialog")
        .querySelector("pre");
      expect(pre?.textContent).toContain("Modified Design Objects");
      expect(pre?.textContent).toContain("TemplateA");
      expect(pre?.textContent).not.toContain("<b>");
      expect(pre?.textContent).not.toContain("<br/>");
    });
    expect(packagesApi.getPackageValidationResults).toHaveBeenCalledWith(
      "acme.custom.widget",
    );

    fireEvent.click(screen.getByTestId("packages-verify-close"));
    expect(screen.queryByTestId("packages-verify-dialog")).toBeNull();
  });

  it("runs dependency check before uninstall and handles dependency warnings", async () => {
    vi.mocked(packagesApi.checkPackageDependencies).mockResolvedValue({
      status: 1,
      messages: [
        {
          packageName: "acme.custom.widget",
          type: "Warning",
          body: "Site A depends on this package.",
        },
      ],
    });
    vi.mocked(packagesApi.uninstallPackage).mockResolvedValue({
      status: 0,
      messages: [
        {
          packageName: "acme.custom.widget",
          type: "Success",
          body: "Uninstalled successfully.",
        },
      ],
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-uninstall-btn"));

    expect(screen.getByTestId("packages-uninstall-dialog")).toBeDefined();
    fireEvent.click(screen.getByTestId("packages-uninstall-confirm"));

    await waitFor(() => {
      expect(screen.getByText("Site A depends on this package.")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("packages-uninstall-confirm"));
    await waitFor(() => {
      expect(screen.getByText("Uninstalled successfully.")).toBeDefined();
    });
    expect(packagesApi.uninstallPackage).toHaveBeenCalledWith(
      "acme.custom.widget",
    );
  });

  it("reapplies configuration and converts unlocked package to source", async () => {
    vi.mocked(packagesApi.reapplyPackageConfig).mockResolvedValue({
      type: "SUCCESS",
      message: "Config reapplied.",
    });
    vi.mocked(packagesApi.convertPackageToSource).mockResolvedValue({
      type: "SUCCESS",
      message: "Converted to source.",
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-reapply-config-btn"));

    await waitFor(() => {
      expect(screen.getByTestId("packages-feedback-banner").textContent).toContain(
        "Config reapplied.",
      );
    });

    fireEvent.click(screen.getByTestId("packages-convert-btn"));
    expect(screen.getByTestId("packages-convert-dialog")).toBeDefined();
    fireEvent.click(screen.getByTestId("packages-convert-confirm"));

    await waitFor(() => {
      expect(screen.getByText("Converted to source.")).toBeDefined();
    });
  });

  it("moves focus into dialog, restores focus on close, and blocks Escape while uninstall is busy", async () => {
    let resolveDeps!: (val: packagesApi.UninstallMessages) => void;
    vi.mocked(packagesApi.checkPackageDependencies).mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveDeps = resolve;
        }),
    );
    vi.mocked(packagesApi.uninstallPackage).mockResolvedValue({
      status: 0,
      messages: [
        {
          packageName: "acme.custom.widget",
          type: "Success",
          body: "Removed.",
        },
      ],
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    const uninstallBtn = screen.getByTestId("packages-uninstall-btn");
    uninstallBtn.focus();
    fireEvent.click(uninstallBtn);

    const dialog = screen.getByTestId("packages-uninstall-dialog");
    expect(document.activeElement).toBe(dialog);

    // Start dependency check (remains pending)
    fireEvent.click(screen.getByTestId("packages-uninstall-confirm"));

    // Escape must NOT dismiss while checking dependencies
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByTestId("packages-uninstall-dialog")).toBeDefined();

    // Resolve dependencies with no warnings -> runs uninstall -> done
    resolveDeps({ status: 0, messages: [] });
    await waitFor(() => {
      expect(screen.getByText("Removed.")).toBeDefined();
    });

    // Escape now dismisses and restores focus to the opener button, refreshing the list
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByTestId("packages-uninstall-dialog")).toBeNull();
    expect(document.activeElement).toBe(uninstallBtn);
    expect(packagesApi.fetchPackages).toHaveBeenCalledTimes(2);
  });

  it("surfaces application-level Error messages returned by uninstall", async () => {
    vi.mocked(packagesApi.checkPackageDependencies).mockResolvedValue({
      status: 0,
      messages: [],
    });
    vi.mocked(packagesApi.uninstallPackage).mockResolvedValue({
      status: 1,
      messages: [
        {
          packageName: "acme.custom.widget",
          type: "Error",
          body: "Failed to delete design object.",
        },
      ],
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-uninstall-btn"));
    fireEvent.click(screen.getByTestId("packages-uninstall-confirm"));

    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain(
        "Uninstall completed with errors",
      );
      expect(screen.getByText("Failed to delete design object.")).toBeDefined();
    });
  });

  it("shows failure fallback (not success default) when Verify returns FAILURE with empty message", async () => {
    vi.mocked(packagesApi.getPackageValidationResults).mockResolvedValue({
      type: "FAILURE",
      message: "",
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-verify-btn"));

    await waitFor(() => {
      const dialog = screen.getByTestId("packages-verify-dialog");
      expect(dialog.textContent).toContain("FAILURE");
      const pre = dialog.querySelector("pre");
      expect(pre?.textContent).toContain(
        "Package verification failed with no additional details.",
      );
      expect(pre?.textContent).not.toContain(
        "Package verification completed with no issues.",
      );
    });
  });

  it("normalizes <br/> markup in reapply FAILURE banner instead of rendering raw HTML", async () => {
    vi.mocked(packagesApi.reapplyPackageConfig).mockResolvedValue({
      type: "FAILURE",
      message: "<b>Reapply failed</b><br/>Missing config item<br/>Check logs",
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("package-select-acme.custom.widget"));
    fireEvent.click(screen.getByTestId("packages-reapply-config-btn"));

    await waitFor(() => {
      const banner = screen.getByTestId("packages-feedback-banner");
      expect(banner.getAttribute("role")).toBe("alert");
      expect(banner.textContent).toContain(
        "Reapply failed\nMissing config item\nCheck logs",
      );
      expect(banner.textContent).not.toContain("<br/>");
      expect(banner.textContent).not.toContain("<b>");
    });
  });

  it("switches to the Visibility sub-view and back to Installed Packages while preserving drafts", async () => {
    vi.mocked(packagesApi.fetchPackageCommunities).mockResolvedValue({
      items: [{ packageName: "perc.system.core", communities: ["Default"] }],
      allCommunities: ["Default", "Enterprise"],
    });
    vi.mocked(packagesApi.fetchCommunityPackages).mockResolvedValue({
      items: [
        { communityName: "Default", packages: ["perc.system.core"] },
        { communityName: "Enterprise", packages: [] },
      ],
      allPackages: ["perc.system.core"],
    });

    render(<PackagesSection />);
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("packages-subtab-visibility"));
    await waitFor(() => {
      expect(screen.getByTestId("visibility-available-select")).toBeDefined();
    });

    const availSelect = screen.getByTestId(
      "visibility-available-select",
    ) as HTMLSelectElement;
    for (const opt of Array.from(availSelect.options)) {
      opt.selected = opt.value === "Enterprise";
    }
    fireEvent.change(availSelect);
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeDefined();

    fireEvent.click(screen.getByTestId("packages-subtab-packages"));
    await waitFor(() => {
      expect(screen.getByTestId("packages-table")).toBeDefined();
    });

    fireEvent.click(screen.getByTestId("packages-subtab-visibility"));
    await waitFor(() => {
      expect(screen.getByTestId("visibility-dirty-badge")).toBeDefined();
    });
  });
});
