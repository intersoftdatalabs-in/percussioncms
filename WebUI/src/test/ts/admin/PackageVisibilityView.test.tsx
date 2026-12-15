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
import * as client from "../../../main/ts/api/client";
import { PackageVisibilityView } from "../../../main/ts/admin/packages/PackageVisibilityView";
import { renderA11yGate } from "../contentExplorer/a11y";

vi.mock("../../../main/ts/api/client", () => ({
  get: vi.fn(),
  postForm: vi.fn(),
  isSessionRedirectError: vi.fn(() => false),
  formatApiError: vi.fn((_err: unknown, fallback = "Request failed") => fallback),
}));

const MOCK_PKG_COMMS = {
  Packages: {
    allcommunities: "Default,Enterprise,Marketing",
    package: [
      { package: "perc.alpha", communities: "Default" },
      { package: "perc.beta", communities: "Default,Marketing" },
    ],
  },
};

const MOCK_COMM_PKGS = {
  Communities: {
    allpackages: "perc.alpha,perc.beta",
    community: [
      { community: "Default", packages: "perc.alpha,perc.beta" },
      { community: "Enterprise", packages: "" },
      { community: "Marketing", packages: "perc.beta" },
    ],
  },
};

function selectOptions(selectEl: HTMLSelectElement, values: string[]) {
  const valueSet = new Set(values);
  for (const opt of Array.from(selectEl.options)) {
    opt.selected = valueSet.has(opt.value);
  }
  fireEvent.change(selectEl);
}

// Full-suite flake guard (#7338 precedent): the transfer buttons enable off
// React highlight state flushed from the change event. Under full-suite jsdom
// contention the state can lag one tick, so a click issued immediately after
// selectOptions hits a still-disabled button and the transfer is silently
// swallowed (assigned stays stale). Wait for enabled before clicking.
async function selectForTransfer(
  selectEl: HTMLSelectElement,
  values: string[],
  btnTestId: string,
) {
  selectOptions(selectEl, values);
  await waitFor(() => {
    expect(
      (screen.getByTestId(btnTestId) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(client.get).mockImplementation(async (url: string) => {
    if (url.includes("packageCommunities")) {
      return MOCK_PKG_COMMS;
    }
    if (url.includes("communityPackages")) {
      return MOCK_COMM_PKGS;
    }
    return {};
  });
  vi.mocked(client.postForm).mockResolvedValue({
    Response: { type: "SUCCESS", message: "" },
  });
});

describe("PackageVisibilityView", () => {
  it("supports By Package dual-list transfer, dirty-state discard, and save", async () => {
    render(<PackageVisibilityView />);

    await waitFor(() => {
      expect(
        screen.getByTestId("visibility-master-item-perc.alpha"),
      ).toBeTruthy();
    });

    const availSelect = screen.getByTestId(
      "visibility-available-select",
    ) as HTMLSelectElement;
    const assignedSelect = screen.getByTestId(
      "visibility-assigned-select",
    ) as HTMLSelectElement;

    expect(Array.from(availSelect.options).map((o) => o.value)).toEqual([
      "Enterprise",
      "Marketing",
    ]);
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
    ]);
    expect(screen.queryByTestId("visibility-dirty-badge")).toBeNull();
    expect(
      (screen.getByTestId("visibility-save-btn") as HTMLButtonElement).disabled,
    ).toBe(true);

    // Transfer Enterprise to Assigned
    await selectForTransfer(availSelect, ["Enterprise"], "visibility-add-btn");
    fireEvent.click(screen.getByTestId("visibility-add-btn"));

    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(
      (screen.getByTestId("visibility-save-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
    ]);

    // Discard changes resets state
    fireEvent.click(screen.getByTestId("visibility-reset-btn"));
    expect(screen.queryByTestId("visibility-dirty-badge")).toBeNull();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
    ]);

    // Add Marketing and Save
    await selectForTransfer(availSelect, ["Marketing"], "visibility-add-btn");
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updatePackageCommunities.json?packageName=perc.alpha&selectedComms=Default%2CMarketing",
      );
    });
    expect(screen.getByTestId("visibility-feedback").textContent).toContain(
      "Visibility associations saved successfully.",
    );
  });

  it("supports By Community mode, Add All / Remove All, filtering, and failure feedback", async () => {
    render(<PackageVisibilityView />);

    await waitFor(() => {
      expect(
        screen.getByTestId("visibility-master-item-perc.alpha"),
      ).toBeTruthy();
    });

    fireEvent.click(screen.getByTestId("visibility-mode-community"));
    expect(
      screen.getByTestId("visibility-master-item-Enterprise"),
    ).toBeTruthy();

    // Filter master list
    fireEvent.change(screen.getByTestId("visibility-master-filter"), {
      target: { value: "Enterprise" },
    });
    expect(
      screen.queryByTestId("visibility-master-item-Default"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("visibility-master-item-Enterprise"));

    // Add All packages to Enterprise
    fireEvent.click(screen.getByTestId("visibility-add-all-btn"));
    const assignedSelect = screen.getByTestId(
      "visibility-assigned-select",
    ) as HTMLSelectElement;
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "perc.alpha",
      "perc.beta",
    ]);

    // Remove one package
    await selectForTransfer(
      assignedSelect,
      ["perc.alpha"],
      "visibility-remove-btn",
    );
    fireEvent.click(screen.getByTestId("visibility-remove-btn"));
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "perc.beta",
    ]);

    // Simulate server failure on Save
    vi.mocked(client.postForm).mockResolvedValueOnce({
      Response: { type: "FAILURE", message: "Permission denied" },
    });
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updateCommunityPackages.json?communityName=Enterprise&selectedPkgs=perc.beta",
      );
    });
    expect(screen.getByTestId("visibility-feedback").textContent).toContain(
      "Permission denied",
    );

    // Remove All clears assigned list
    fireEvent.click(screen.getByTestId("visibility-remove-all-btn"));
    expect(Array.from(assignedSelect.options)).toHaveLength(0);
  });

  it("preserves unsaved draft assignments when switching between owners", async () => {
    render(<PackageVisibilityView />);

    await waitFor(() => {
      expect(
        screen.getByTestId("visibility-master-item-perc.alpha"),
      ).toBeTruthy();
    });

    const availSelect = screen.getByTestId(
      "visibility-available-select",
    ) as HTMLSelectElement;
    const assignedSelect = screen.getByTestId(
      "visibility-assigned-select",
    ) as HTMLSelectElement;

    await selectForTransfer(availSelect, ["Enterprise"], "visibility-add-btn");
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
    ]);

    // Switch to perc.beta, then back to perc.alpha
    fireEvent.click(screen.getByTestId("visibility-master-item-perc.beta"));
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Marketing",
    ]);

    fireEvent.click(screen.getByTestId("visibility-master-item-perc.alpha"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
    ]);

    // Edit perc.beta and save perc.beta; perc.alpha's unsaved draft must remain preserved
    fireEvent.click(screen.getByTestId("visibility-master-item-perc.beta"));
    await selectForTransfer(availSelect, ["Enterprise"], "visibility-add-btn");
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updatePackageCommunities.json?packageName=perc.beta&selectedComms=Default%2CEnterprise%2CMarketing",
      );
    });

    fireEvent.click(screen.getByTestId("visibility-master-item-perc.alpha"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
    ]);

    // Switch to By Community, edit & save Marketing; perc.alpha's draft must remain preserved
    fireEvent.click(screen.getByTestId("visibility-mode-community"));
    fireEvent.click(screen.getByTestId("visibility-master-item-Marketing"));
    await selectForTransfer(availSelect, ["perc.alpha"], "visibility-add-btn");
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updateCommunityPackages.json?communityName=Marketing&selectedPkgs=perc.alpha%2Cperc.beta",
      );
    });

    fireEvent.click(screen.getByTestId("visibility-mode-package"));
    fireEvent.click(screen.getByTestId("visibility-master-item-perc.alpha"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
      "Marketing",
    ]);
  });

  it("passes WCAG 2.1 AA accessibility audit", async () => {
    const { container } = render(<PackageVisibilityView />);
    await waitFor(() => {
      expect(
        screen.getByTestId("visibility-master-item-perc.alpha"),
      ).toBeTruthy();
    });
    await renderA11yGate(container);
  });
});
