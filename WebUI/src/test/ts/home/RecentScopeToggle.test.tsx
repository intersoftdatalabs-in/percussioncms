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

import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { RecentScopeToggle } from "../../../main/ts/home/create/RecentScopeToggle";
import type { CreateScope } from "../../../main/ts/home/create/recentFilter";

describe("RecentScopeToggle (#9278)", () => {
  afterEach(() => {
    cleanup();
  });

  function renderToggle(value: CreateScope, onChange = vi.fn()) {
    render(
      <RecentScopeToggle
        value={value}
        onChange={onChange}
        testIdPrefix="page-wizard"
      />,
    );
    return {
      onChange,
      recent: screen.getByTestId("page-wizard-scope-recent") as HTMLButtonElement,
      all: screen.getByTestId("page-wizard-scope-all") as HTMLButtonElement,
    };
  }

  it("labels the group and marks Recent pressed when value is recent", () => {
    const { recent, all } = renderToggle("recent");
    const group = screen.getByRole("group");
    expect(group.getAttribute("aria-label")).toBe("Recent vs All");
    expect(recent.textContent).toBe("Recent");
    expect(all.textContent).toBe("All");
    expect(recent.getAttribute("aria-pressed")).toBe("true");
    expect(all.getAttribute("aria-pressed")).toBe("false");
    expect(recent.type).toBe("button");
    expect(all.type).toBe("button");
  });

  it("marks All pressed when value is all", () => {
    const { recent, all } = renderToggle("all");
    expect(recent.getAttribute("aria-pressed")).toBe("false");
    expect(all.getAttribute("aria-pressed")).toBe("true");
  });

  it("calls onChange with the clicked scope exactly once per click", () => {
    const onChange = vi.fn();
    const { recent, all } = renderToggle("all", onChange);
    fireEvent.click(recent);
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith("recent");

    fireEvent.click(all);
    expect(onChange).toHaveBeenCalledTimes(2);
    expect(onChange).toHaveBeenLastCalledWith("all");
  });

  it("prefixes both testids from testIdPrefix", () => {
    render(
      <RecentScopeToggle
        value="recent"
        onChange={() => undefined}
        testIdPrefix="asset-wizard"
      />,
    );
    expect(screen.getByTestId("asset-wizard-scope-recent")).toBeTruthy();
    expect(screen.getByTestId("asset-wizard-scope-all")).toBeTruthy();
    expect(screen.queryByTestId("page-wizard-scope-recent")).toBeNull();
  });
});
