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

import { cleanup, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as homeApi from "../../../main/ts/api/home/homeApi";
import { CreateSection } from "../../../main/ts/home/sections/CreateSection";
import { MSG, message } from "../../../main/ts/i18n/message";

vi.mock("../../../main/ts/api/home/homeApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/home/homeApi")>();
  return { ...actual, fetchSites: vi.fn() };
});

const fetchSitesMock = vi.mocked(homeApi.fetchSites);

describe("CreateSection (Home create wizard)", () => {
  afterEach(() => {
    cleanup();
    fetchSitesMock.mockReset();
  });

  it("delegates to CreateWizard and shows the type chooser when sites exist", async () => {
    fetchSitesMock.mockResolvedValue([
      { name: "Demo", siteId: "1" } as never,
    ]);
    render(<CreateSection />);
    await waitFor(() => {
      expect(screen.getByTestId("create-type-chooser")).toBeTruthy();
    });
    expect(screen.getByTestId("create-choose-page")).toBeTruthy();
    expect(screen.getByTestId("create-choose-asset")).toBeTruthy();
    expect(screen.getByTestId("create-choose-blog")).toBeTruthy();
    expect(screen.getByTestId("create-choose-content")).toBeTruthy();
  });

  it("shows the no-sites message when the CMS has no sites", async () => {
    fetchSitesMock.mockResolvedValue([]);
    render(<CreateSection />);
    await waitFor(() => {
      expect(screen.getByTestId("create-wizard-no-sites").textContent).toBe(
        message(MSG.NO_SITES_ADMIN),
      );
    });
  });

  it("surfaces a load failure as an alert", async () => {
    fetchSitesMock.mockRejectedValue(new Error("site list offline"));
    render(<CreateSection />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("site list offline");
    expect(screen.queryByTestId("create-type-chooser")).toBeNull();
  });
});
