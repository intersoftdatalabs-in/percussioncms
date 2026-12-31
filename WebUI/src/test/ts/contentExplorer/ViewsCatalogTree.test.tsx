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
import { describe, expect, it, vi } from "vitest";
import type { ViewDef } from "../../../main/ts/api/developer/types";
import { ViewsCatalogTree } from "../../../main/ts/contentExplorer/ViewsCatalogTree";
import { renderA11yGate } from "./a11y";

/**
 * Single wall-clock budget for every polling gate in this file (#7226).
 * Each round trip here is purely microtask-driven (mocked promises
 * resolve, then setState, then render) with no real timers involved,
 * so the gates are deterministic in outcome; the budget is strictly a
 * backstop for loaded-worker scheduling lag. Every {@code findBy} and
 * {@code waitFor} uses it explicitly: the 1s/5s testing-library
 * defaults are the most-tripped cliffs when hundreds of suite files
 * share the worker host (same rationale as {@code RETRY_ROUND_TRIP_TIMEOUT}
 * in #7122 and the #7147 bin-lifecycle slice).
 */
const VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const VIEWS_CATALOG_TREE_TEST_TIMEOUT = 30_000;

const CATALOG: ViewDef[] = [
  { name: "MyPages", label: "My Pages", parentCategory: 1, standardView: true },
  { name: "Inbox", label: "Inbox", parentCategory: 1, customView: true },
  { name: "CommunityNews", label: "Community News", parentCategory: 2 },
  { name: "View_All", label: "All Content", parentCategory: 3, standardView: true },
];

describe("ViewsCatalogTree (#3116)", () => {
  it("renders Views root and four category groups from the catalog", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const listViews = vi.fn().mockResolvedValue(CATALOG);
    const { container } = render(<ViewsCatalogTree listViews={listViews} />);

    await waitFor(() => {
      expect(screen.getByTestId("explorer-views-tree")).toBeInTheDocument();
      expect(screen.getByTestId("explorer-views-group-1")).toBeInTheDocument();
    },
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-views-root")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-group-2")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-group-3")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-group-4")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-leaf-MyPages")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-leaf-Inbox")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-inbox")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-inbox-icon")).toBeInTheDocument();
    expect(screen.getByTestId("explorer-views-leaf-Inbox")).toHaveAttribute(
      "data-cx-path",
      "//Views//MyContent/Inbox",
    );
    expect(screen.queryByTestId("explorer-views-leaf-View_All")).toBeNull();

    fireEvent.click(screen.getByTestId("explorer-views-group-3-row"));
    expect(screen.getByTestId("explorer-views-leaf-View_All")).toBeInTheDocument();

    await renderA11yGate(container);
  });

  it("selecting a leaf reports the view to the host", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const onSelectView = vi.fn();
    render(
      <ViewsCatalogTree
        listViews={async () => CATALOG}
        onSelectView={onSelectView}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-leaf-MyPages")).toBeInTheDocument(),
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-views-leaf-MyPages"));
    expect(onSelectView).toHaveBeenCalledTimes(1);
    expect(onSelectView.mock.calls[0]?.[0]?.name).toBe("MyPages");
  });

  it("shows load error and retries", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const listViews = vi
      .fn()
      .mockRejectedValueOnce(new Error("views down"))
      .mockResolvedValueOnce([]);
    render(<ViewsCatalogTree listViews={listViews} />);
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-error")).toBeInTheDocument(),
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-views-retry"));
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-group-1")).toBeInTheDocument(),
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    expect(listViews).toHaveBeenCalledTimes(2);
  });

  it("renders one All leaf for seven catalog copies of View_All (#3325)", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const copies: ViewDef[] = Array.from({ length: 7 }, (_, i) => ({
      name: "View_All",
      label: "All",
      parentCategory: 3,
      id: i + 10,
      standardView: true,
    }));
    render(<ViewsCatalogTree listViews={async () => copies} />);
    await waitFor(() =>
      expect(screen.getByTestId("explorer-views-group-3")).toBeInTheDocument(),
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("explorer-views-group-3-row"));
    const leaves = screen.getAllByTestId("explorer-views-leaf-View_All");
    expect(leaves).toHaveLength(1);
    expect(leaves[0].textContent).toContain("All");
    expect(leaves[0].textContent).not.toMatch(/All.*All/);
  });

  it("always shows an Inbox leaf under My Content when catalog is empty (#3240)", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <ViewsCatalogTree listViews={async () => []} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-views-leaf-Inbox")).toBeInTheDocument();
    },
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("explorer-views-group-1")).toContainElement(
      screen.getByTestId("explorer-views-leaf-Inbox"),
    );
    expect(screen.getByTestId("explorer-views-inbox-icon")).toBeInTheDocument();
    await renderA11yGate(container);
  });

  it("renders a group empty row when an expanded group has no leaves (#6418)", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <ViewsCatalogTree listViews={async () => []} />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("explorer-views-group-2")).toBeInTheDocument();
    },
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    // Group 1 keeps the Inbox leaf (#3240): no empty row there.
    expect(
      screen.queryByTestId("explorer-views-group-1-empty"),
    ).toBeNull();
    fireEvent.click(screen.getByTestId("explorer-views-group-2-row"));
    const empty = screen.getByTestId("explorer-views-group-2-empty");
    expect(empty).toHaveAttribute("role", "status");
    expect(empty.textContent).toContain("No views in this group");
    expect(screen.getByTestId("explorer-views-group-2")).toContainElement(
      empty,
    );
    // The status live region sits inside a non-focusable treeitem wrapper
    // (#9676): role=tree may only own treeitem/group, otherwise axe
    // aria-required-children flags the status element.
    const emptyRow = screen.getByTestId("explorer-views-group-2-empty-row");
    expect(emptyRow).toHaveAttribute("role", "treeitem");
    expect(emptyRow).toHaveAttribute("aria-level", "3");
    expect(emptyRow).toHaveAttribute("aria-selected", "false");
    expect(emptyRow.tabIndex).toBe(-1);
    // Gate runs while the empty row is visible (the state that tripped axe
    // in #9667's shell-scoped run).
    await renderA11yGate(container);
    // Collapsing the group hides the empty row again.
    fireEvent.click(screen.getByTestId("explorer-views-group-2-row"));
    expect(
      screen.queryByTestId("explorer-views-group-2-empty"),
    ).toBeNull();
    expect(
      screen.queryByTestId("explorer-views-group-2-empty-row"),
    ).toBeNull();
    await renderA11yGate(container);
  });

  it("shows the loading indicator while the catalog promise is pending (#6418)", { timeout: VIEWS_CATALOG_TREE_TEST_TIMEOUT }, async () => {
    let resolveCatalog!: (views: ViewDef[]) => void;
    const pending = new Promise<ViewDef[]>((resolve) => {
      resolveCatalog = resolve;
    });
    render(<ViewsCatalogTree listViews={() => pending} />);
    const loading = screen.getByTestId("explorer-views-loading");
    expect(loading).toHaveAttribute("role", "status");
    expect(loading.textContent).toContain("Loading views");
    resolveCatalog([]);
    await waitFor(() => {
      expect(screen.getByTestId("explorer-views-group-1")).toBeInTheDocument();
    },
      { timeout: VIEWS_CATALOG_TREE_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("explorer-views-loading")).toBeNull();
  });
});
