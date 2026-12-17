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
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { flushSync } from "react-dom";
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

type TransferSelectId =
  | "visibility-available-select"
  | "visibility-assigned-select";

// Always resolve the select fresh: a successful save awaits
// loadVisibilityData, which flips `loading` and unmounts/remounts the whole
// splitLayout — any select captured before the save is a detached node
// afterwards and fireEvent.change on it updates nothing.
function getTransferSelect(testId: TransferSelectId): HTMLSelectElement {
  return screen.getByTestId(testId) as HTMLSelectElement;
}

// Full-suite flake guard (#7338 precedent): the transfer buttons enable off
// React highlight state flushed from the change event. Under full-suite jsdom
// contention the state can lag one tick, so a click issued immediately after
// selectOptions hits a still-disabled button and the transfer is silently
// swallowed (assigned stays stale). Wait for enabled before clicking.
async function selectForTransfer(
  selectTestId: TransferSelectId,
  values: string[],
  btnTestId: string,
) {
  selectOptions(getTransferSelect(selectTestId), values);
  await waitFor(() => {
    expect(
      (screen.getByTestId(btnTestId) as HTMLButtonElement).disabled,
    ).toBe(false);
  });
}

// A successful save awaits loadVisibilityData (loading → remount). A bare
// waitFor(postForm) resolves before that cycle settles, so settle here
// before touching the dual-list selects again.
async function settleAfterSave() {
  await waitFor(() => {
    expect(screen.getByTestId("visibility-feedback")).toBeTruthy();
    expect(screen.queryByTestId("visibility-loading")).toBeNull();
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
    await selectForTransfer(
      "visibility-available-select",
      ["Enterprise"],
      "visibility-add-btn",
    );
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
    await selectForTransfer(
      "visibility-available-select",
      ["Marketing"],
      "visibility-add-btn",
    );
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
      "visibility-assigned-select",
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

    let assignedSelect = screen.getByTestId(
      "visibility-assigned-select",
    ) as HTMLSelectElement;

    await selectForTransfer(
      "visibility-available-select",
      ["Enterprise"],
      "visibility-add-btn",
    );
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
    await selectForTransfer(
      "visibility-available-select",
      ["Enterprise"],
      "visibility-add-btn",
    );
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updatePackageCommunities.json?packageName=perc.beta&selectedComms=Default%2CEnterprise%2CMarketing",
      );
    });
    // Save remounts the dual-list: settle the reload, then re-query.
    await settleAfterSave();
    assignedSelect = getTransferSelect("visibility-assigned-select");

    fireEvent.click(screen.getByTestId("visibility-master-item-perc.alpha"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
    ]);

    // Switch to By Community, edit & save Marketing; perc.alpha's draft must remain preserved
    fireEvent.click(screen.getByTestId("visibility-mode-community"));
    fireEvent.click(screen.getByTestId("visibility-master-item-Marketing"));
    await selectForTransfer(
      "visibility-available-select",
      ["perc.alpha"],
      "visibility-add-btn",
    );
    fireEvent.click(screen.getByTestId("visibility-add-btn"));
    fireEvent.click(screen.getByTestId("visibility-save-btn"));

    await waitFor(() => {
      expect(client.postForm).toHaveBeenCalledWith(
        "/services/pkgmgt/updateCommunityPackages.json?communityName=Marketing&selectedPkgs=perc.alpha%2Cperc.beta",
      );
    });
    // Save remounts the dual-list: settle the reload, then re-query.
    await settleAfterSave();
    assignedSelect = getTransferSelect("visibility-assigned-select");

    fireEvent.click(screen.getByTestId("visibility-mode-package"));
    fireEvent.click(screen.getByTestId("visibility-master-item-perc.alpha"));
    expect(screen.getByTestId("visibility-dirty-badge")).toBeTruthy();
    expect(Array.from(assignedSelect.options).map((o) => o.value)).toEqual([
      "Default",
      "Enterprise",
      "Marketing",
    ]);
  });

  it("clears transfer highlights in the same commit as an owner change (#8429)", async () => {
    render(<PackageVisibilityView />);

    await waitFor(() => {
      expect(
        screen.getByTestId("visibility-master-item-perc.alpha"),
      ).toBeTruthy();
    });

    // Highlight Enterprise on perc.alpha (available: Enterprise, Marketing).
    selectOptions(
      screen.getByTestId(
        "visibility-available-select",
      ) as HTMLSelectElement,
      ["Enterprise"],
    );
    expect(
      (screen.getByTestId("visibility-add-btn") as HTMLButtonElement).disabled,
    ).toBe(false);

    // Switch to perc.beta (available: Enterprise). The highlight reset must
    // land in the owner-change commit, not in a deferred passive effect that
    // could flush after a selection on the new owner's list and wipe it.
    act(() => {
      flushSync(() => {
        (
          screen.getByTestId(
            "visibility-master-item-perc.beta",
          ) as HTMLButtonElement
        ).click();
      });
      const betaAvailable = screen.getByTestId(
        "visibility-available-select",
      ) as HTMLSelectElement;
      expect(
        Array.from(betaAvailable.selectedOptions).map((opt) => opt.value),
      ).toEqual([]);
    });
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
