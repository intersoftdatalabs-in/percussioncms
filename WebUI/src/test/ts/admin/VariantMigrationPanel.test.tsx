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
import { VariantMigrationPanel } from "../../../main/ts/admin/tools/VariantMigrationPanel";
import * as api from "../../../main/ts/api/admintools";
import { SessionRedirectError } from "../../../main/ts/api/client";

vi.mock("../../../main/ts/api/admintools", async () => {
  const actual = await vi.importActual<typeof import("../../../main/ts/api/admintools")>(
    "../../../main/ts/api/admintools",
  );
  return {
    ...actual,
    listVariants: vi.fn(),
    convertVariants: vi.fn(),
  };
});

const variant = {
  name: "legacy.variant",
  resource: "../rxs_Shared/legacy",
  stylesheet: "P_Legacy.xsl",
  contentTypes: [301],
  processed: false,
  newTemplateName: "legacy.variant_v",
  errors: [],
};

describe("VariantMigrationPanel (#8176)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(api.listVariants).mockResolvedValue([variant]);
  });

  it("renders variants and keeps Convert disabled until one is selected", async () => {
    render(<VariantMigrationPanel />);
    expect(screen.getByTestId("perc-variant-migration-panel")).toBeDefined();
    await waitFor(() => expect(screen.getByTestId("variant-migration-list")).toBeDefined());
    const convert = screen.getByTestId("variant-migration-convert-btn") as HTMLButtonElement;
    expect(convert.disabled).toBe(true);

    fireEvent.click(screen.getByTestId("variant-migration-checkbox-0"));
    expect(
      (screen.getByTestId("variant-migration-convert-btn") as HTMLButtonElement).disabled,
    ).toBe(false);
    // Residual nit (#8244): row checkboxes expose an accessible name.
    expect(
      screen.getByRole("checkbox", { name: "Select variant legacy.variant" }),
    ).toBeDefined();
  });

  it("converts selected variants and renders results", async () => {
    vi.mocked(api.convertVariants).mockResolvedValue([
      { ...variant, processed: true, newTemplateName: "legacy.variant_v1" },
    ]);

    render(<VariantMigrationPanel />);
    await waitFor(() => expect(screen.getByTestId("variant-migration-checkbox-0")).toBeDefined());
    fireEvent.click(screen.getByTestId("variant-migration-checkbox-0"));
    fireEvent.change(screen.getByTestId("variant-migration-template-0"), {
      target: { value: "legacy.variant_v1" },
    });
    fireEvent.click(screen.getByTestId("variant-migration-convert-btn"));

    await waitFor(() => expect(screen.getByTestId("variant-migration-results")).toBeDefined());
    expect(api.convertVariants).toHaveBeenCalledWith([
      { name: "legacy.variant", newTemplateName: "legacy.variant_v1" },
    ]);
    expect(screen.getByTestId("variant-migration-result-0")).toBeDefined();
  });

  it("refreshes the variant list when returning to selection after convert", async () => {
    vi.mocked(api.convertVariants).mockResolvedValue([
      { ...variant, processed: true, newTemplateName: "legacy.variant_v1" },
    ]);
    vi.mocked(api.listVariants)
      .mockResolvedValueOnce([variant])
      .mockResolvedValueOnce([
        { ...variant, processed: true, newTemplateName: "legacy.variant_v1" },
      ]);

    render(<VariantMigrationPanel />);
    await waitFor(() => expect(screen.getByTestId("variant-migration-checkbox-0")).toBeDefined());
    fireEvent.click(screen.getByTestId("variant-migration-checkbox-0"));
    fireEvent.click(screen.getByTestId("variant-migration-convert-btn"));
    await waitFor(() => expect(screen.getByTestId("variant-migration-results")).toBeDefined());

    vi.mocked(api.listVariants).mockClear();
    fireEvent.click(screen.getByTestId("variant-migration-reset-btn"));
    await waitFor(() => expect(api.listVariants).toHaveBeenCalledTimes(1));
    // The refreshed list shows the already-processed status.
    await waitFor(() => expect(screen.getByTestId("variant-migration-list")).toBeDefined());
    expect(screen.getByTestId("variant-migration-row-0").textContent).toContain(
      "Already Processed",
    );
  });

  it("does not render the list or empty state while loading", async () => {
    vi.mocked(api.listVariants).mockReturnValue(new Promise(() => undefined));
    render(<VariantMigrationPanel />);
    expect(screen.getByTestId("variant-migration-loading")).toBeDefined();
    expect(screen.queryByTestId("variant-migration-list")).toBeNull();
    expect(screen.queryByTestId("variant-migration-empty")).toBeNull();
  });

  it("surfaces plain ApiError messages and ignores session redirects", async () => {
    vi.mocked(api.listVariants).mockRejectedValueOnce({
      status: 500,
      statusText: "Server Error",
      body: { message: "Variant service unavailable" },
    });
    const first = render(<VariantMigrationPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("variant-migration-error")).toBeDefined(),
    );
    expect(screen.getByTestId("variant-migration-error").textContent).toContain(
      "Variant service unavailable",
    );
    // Residual nit (#8244): error banners assert role=alert for screen readers.
    expect(screen.getByRole("alert").textContent).toContain(
      "Variant service unavailable",
    );
    first.unmount();

    vi.mocked(api.listVariants).mockRejectedValueOnce(new SessionRedirectError());
    render(<VariantMigrationPanel />);
    await waitFor(() =>
      expect(screen.queryByTestId("variant-migration-loading")).toBeNull(),
    );
    expect(screen.queryByTestId("variant-migration-error")).toBeNull();
  });

  it("shows the forbidden state on 403 without a list or empty state", async () => {
    vi.mocked(api.listVariants).mockRejectedValue(new api.VariantMigrationForbiddenError());
    render(<VariantMigrationPanel />);
    await waitFor(() =>
      expect(screen.getByTestId("variant-migration-error")).toBeDefined(),
    );
    expect(screen.queryByTestId("variant-migration-list")).toBeNull();
    expect(screen.queryByTestId("variant-migration-empty")).toBeNull();
  });
});
