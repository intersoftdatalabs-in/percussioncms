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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { message, MSG } from "@/i18n/message";
import { SitesSection } from "@/publishing/sections/SitesSection";

vi.mock("@/api/home/homeApi", () => ({
  fetchSites: vi.fn(),
}));

import { fetchSites } from "@/api/home/homeApi";

const mockedFetch = vi.mocked(fetchSites);

const TWO_SITES = [
  { name: "Alpha Site", id: "1", siteId: "1" },
  { name: "Beta Site", id: "2", siteId: "2" },
];

/**
 * Direct load-state branches of SitesSection (#9199) beyond the CRUD
 * suites: loading, load failure, truly-empty vs filtered-empty copy,
 * and the card/list view toggle.
 */
describe("SitesSection load states (#9199)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("shows loading, then the site cards, once the list resolves", async () => {
    let resolveFetch: (sites: typeof TWO_SITES) => void = () => undefined;
    mockedFetch.mockImplementation(
      () =>
        new Promise<typeof TWO_SITES>((resolve) => {
          resolveFetch = resolve;
        }),
    );
    render(<SitesSection />);
    expect(screen.getByText(message(MSG.PUBLISH_LOADING))).toBeTruthy();
    expect(screen.queryByTestId("publish-site-card-Alpha Site")).toBeNull();

    resolveFetch(TWO_SITES);
    expect(
      await screen.findByTestId("publish-site-card-Alpha Site"),
    ).toBeTruthy();
    expect(screen.getByTestId("publish-site-card-Beta Site")).toBeTruthy();
    expect(screen.queryByText(message(MSG.PUBLISH_LOADING))).toBeNull();
  });

  it("names a load failure and does not show the empty state", async () => {
    mockedFetch.mockRejectedValue(new Error("down"));
    render(<SitesSection />);
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(message(MSG.PUBLISH_ERROR));
    expect(screen.queryByTestId("publish-empty-sites")).toBeNull();
    expect(screen.queryByTestId("publish-empty-sites-filter")).toBeNull();
  });

  it("uses the truly-empty state (with create CTA) when no sites exist", async () => {
    mockedFetch.mockResolvedValue([]);
    render(<SitesSection />);
    expect(await screen.findByTestId("publish-empty-sites")).toBeTruthy();
    expect(screen.queryByTestId("publish-empty-sites-filter")).toBeNull();

    fireEvent.click(screen.getByTestId("publish-empty-sites-create"));
    // The create panel opens from the empty-state CTA.
    expect(await screen.findByTestId("publish-site-create")).toBeTruthy();
    expect(screen.getByTestId("publish-site-create-name")).toBeTruthy();
    fireEvent.click(screen.getByTestId("publish-site-create-cancel"));
    await waitFor(() =>
      expect(screen.queryByTestId("publish-site-create")).toBeNull(),
    );
  });

  it("toggles between card grid and list rendering", async () => {
    mockedFetch.mockResolvedValue(TWO_SITES);
    render(<SitesSection />);
    expect(
      await screen.findByTestId("publish-site-card-Alpha Site"),
    ).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: message(MSG.PUBLISH_LIST) }));
    await waitFor(() =>
      expect(screen.queryByTestId("publish-site-card-Alpha Site")).toBeNull(),
    );
    expect(screen.getByText("Alpha Site")).toBeTruthy();
    expect(screen.getByText("Beta Site")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: message(MSG.PUBLISH_CARD) }));
    expect(
      await screen.findByTestId("publish-site-card-Alpha Site"),
    ).toBeTruthy();
  });
});
