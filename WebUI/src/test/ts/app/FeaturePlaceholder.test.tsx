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

import { cleanup, render, screen } from "@testing-library/react";
import React from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { afterEach, describe, expect, it } from "vitest";
import { FeaturePlaceholder } from "../../../main/ts/app/FeaturePlaceholder";

describe("FeaturePlaceholder (#9278)", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the title under the default testid with no route detail or legacy link", () => {
    render(
      <MemoryRouter initialEntries={["/coming-soon"]}>
        <Routes>
          <Route
            path="/coming-soon"
            element={<FeaturePlaceholder title="Coming Soon" />}
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("perc-feature-placeholder")).toBeTruthy();
    expect(screen.getByTestId("perc-feature-placeholder-title").textContent).toBe(
      "Coming Soon",
    );
    expect(screen.getByTestId("perc-feature-placeholder").textContent).toContain(
      "SPA route is active",
    );
    expect(screen.queryByTestId("perc-feature-placeholder-legacy")).toBeNull();
    expect(screen.getByTestId("perc-feature-placeholder").querySelector("code")).toBeNull();
  });

  it("echoes non-empty route params as key=value detail", () => {
    render(
      <MemoryRouter initialEntries={["/feature/library/42"]}>
        <Routes>
          <Route
            path="/feature/:section/:id"
            element={<FeaturePlaceholder title="Feature" />}
          />
        </Routes>
      </MemoryRouter>,
    );
    const code = screen
      .getByTestId("perc-feature-placeholder")
      .querySelector("code");
    expect(code?.textContent).toBe("section=library, id=42");
  });

  it("renders the legacy product link only when legacyHref is given", () => {
    render(
      <MemoryRouter initialEntries={["/feature"]}>
        <Routes>
          <Route
            path="/feature"
            element={
              <FeaturePlaceholder title="Feature" legacyHref="/cm/app/legacy.jsp" />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    const link = screen.getByTestId("perc-feature-placeholder-legacy") as HTMLAnchorElement;
    expect(link.getAttribute("href")).toBe("/cm/app/legacy.jsp");
    expect(link.textContent).toBe("Open current product UI");
  });

  it("honors a custom testId prefix for the container, title, and link", () => {
    render(
      <MemoryRouter initialEntries={["/feature"]}>
        <Routes>
          <Route
            path="/feature"
            element={
              <FeaturePlaceholder
                title="Custom"
                legacyHref="/legacy"
                testId="my-placeholder"
              />
            }
          />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByTestId("my-placeholder-title").textContent).toBe("Custom");
    expect(screen.getByTestId("my-placeholder-legacy").getAttribute("href")).toBe(
      "/legacy",
    );
    expect(screen.queryByTestId("perc-feature-placeholder")).toBeNull();
  });
});
