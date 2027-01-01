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

/**
 * Search panel draft-query observer for Explorer URL sync (#9849, parent #4530).
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SearchPanel } from "../../../main/ts/contentExplorer/SearchPanel";

const emptyResults = () => ({
  children: [],
  totalCount: 0,
  startIndex: 0,
});

describe("SearchPanel draft query observer (#9849)", () => {
  it("reports draft edits without executing, and Escape clears to empty", async () => {
    const onQueryChange = vi.fn();
    const search = vi.fn(async () => emptyResults());
    render(
      <SearchPanel
        onQueryChange={onQueryChange}
        search={search}
        listSavedSearches={async () => []}
      />,
    );
    const input = screen.getByTestId("search-panel-input");
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "home" } });
    await waitFor(() =>
      expect(onQueryChange).toHaveBeenLastCalledWith("home"),
    );
    expect(search).not.toHaveBeenCalled();

    fireEvent.keyDown(input, { key: "Escape" });
    await waitFor(() => expect(onQueryChange).toHaveBeenLastCalledWith(""));
  });

  it("seeds the draft and runs the initial query from a deep link", async () => {
    const onQueryChange = vi.fn();
    const search = vi.fn(async () => emptyResults());
    render(
      <SearchPanel
        initialQuery="welcome"
        onQueryChange={onQueryChange}
        search={search}
        listSavedSearches={async () => []}
      />,
    );
    expect(screen.getByTestId("search-panel-input")).toHaveValue("welcome");
    await waitFor(() =>
      expect(search).toHaveBeenCalledWith(
        expect.objectContaining({ query: "welcome" }),
      ),
    );
    expect(onQueryChange).toHaveBeenCalledWith("welcome");
  });
});
