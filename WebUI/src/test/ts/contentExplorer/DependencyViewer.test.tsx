/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *     http://www.apache.org/licenses/LICENSE-2.0
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  DependencyViewer,
  type DependencyDetailTarget,
} from "../../../main/ts/contentExplorer/views/DependencyViewer";
import type { PSDependencyDetail } from "../../../main/ts/api/contentExplorer/relationship";
import type { PSNodeRelationshipSummary } from "../../../main/ts/api/contentExplorer/relationship";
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
const DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT = 15_000;

/**
 * Per-test wall-clock ceiling (#7226, same load-contention rationale as
 * the #7207/#7147 slices). The backstop gates above plus the axe gate can
 * jointly exceed the 20s global default when the worker host is
 * saturated. The primary gates stay progress-based (a single bounded
 * backstop per distinct state); this ceiling is strictly a
 * last-resort backstop.
 */
const DEPENDENCY_VIEWER_TEST_TIMEOUT = 30_000;

const SYNTHETIC_SERVER: PSNodeRelationshipSummary = {
  outgoing: { count: 2, byType: [{ type: "translation", count: 2 }] },
  incoming: { count: 1, byType: [{ type: "translation", count: 1 }] },
  taxonomy: { count: 3, nodes: ["a", "b", "c"] },
  local: { count: 2, links: [{ type: "local", targetId: "asset-1" }] },
  reverse: {
    count: 4,
    byType: [
      { type: "translation", count: 2 },
      { type: "linkback", count: 2 },
    ],
  },
};

function mockLoad(): Promise<PSNodeRelationshipSummary> {
  return Promise.resolve(SYNTHETIC_SERVER);
}

function deferred<T>(value: T) {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

describe("DependencyViewer", () => {
  it("renders the 6 dimension rows for a page item", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    render(
      <DependencyViewer
        item={{ id: "42", folderPath: "/Sites/Foo" }}
        aaLinkCount={2}
        loadServerSummary={mockLoad}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.getByTestId("dependency-row-outgoing")).toBeTruthy();
    expect(screen.getByTestId("dependency-row-incoming")).toBeTruthy();
    expect(screen.getByTestId("dependency-row-aa")).toBeTruthy();
    expect(screen.getByTestId("dependency-row-taxonomy")).toBeTruthy();
    expect(screen.getByTestId("dependency-row-local")).toBeTruthy();
    expect(screen.getByTestId("dependency-row-reverse")).toBeTruthy();
  });

  it("shows the AA count when known", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    render(
      <DependencyViewer
        item={{ id: "42", folderPath: "/p" }}
        aaLinkCount={5}
        loadServerSummary={mockLoad}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    const row = screen.getByTestId("dependency-row-aa");
    expect(row.textContent).toContain("5 AA links");
  });

  it("no longer renders the client-side preview banner (US8 ships)", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    render(
      <DependencyViewer item={{ id: "42" }} loadServerSummary={mockLoad} />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("dependency-client-side-preview")).toBeNull();
  });

  it("renders the loading skeleton until the server summary resolves", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const d = deferred<PSNodeRelationshipSummary>(SYNTHETIC_SERVER);
    render(
      <DependencyViewer
        item={{ id: "42" }}
        loadServerSummary={() => d.promise}
      />,
    );
    expect(screen.getByTestId("dependency-viewer")).toHaveAttribute(
      "data-testid-state",
      "loading",
    );
    d.resolve(SYNTHETIC_SERVER);
    await waitFor(() =>
      expect(screen.getByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("renders an explicit empty state when every dimension is zero", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const empty = {
      outgoing: { count: 0, byType: [] },
      incoming: { count: 0, byType: [] },
      taxonomy: { count: 0, nodes: [] },
      local: { count: 0, links: [] },
      reverse: { count: 0, byType: [] },
    };
    render(
      <DependencyViewer
        item={{ id: "42" }}
        aaLinkCount={0}
        loadServerSummary={() => Promise.resolve(empty)}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("dependency-empty")).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("dependency-edges")).toBeNull();
    expect(screen.getByTestId("dependency-row-outgoing")).toBeTruthy();
  });

  it("lists known edges and does not show the empty state", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    render(
      <DependencyViewer
        item={{ id: "42" }}
        aaLinkCount={2}
        loadServerSummary={mockLoad}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("dependency-edges")).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("dependency-empty")).toBeNull();
    expect(screen.getByTestId("dependency-edge-local").textContent).toContain(
      "asset-1",
    );
  });

  it("maps HTTP 404 to a not-found state, not success or forbidden", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    render(
      <DependencyViewer
        item={{ id: "42" }}
        loadServerSummary={() => Promise.reject({ status: 404 })}
      />,
    );
    await waitFor(() =>
      expect(screen.getByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "missing",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(screen.queryByTestId("dependency-empty")).toBeNull();
    expect(screen.queryByTestId("dependency-edges")).toBeNull();
  });

  it("renders the auth placeholder when the loader throws 403", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const denied = { status: 403, statusText: "Forbidden" };
    render(
      <DependencyViewer
        item={{ id: "42" }}
        loadServerSummary={() => Promise.reject(denied)}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "auth",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("passes the zero serious/critical axe-core gate", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const { container } = render(
      <DependencyViewer
        item={{ id: "42", folderPath: "/p" }}
        aaLinkCount={3}
        loadServerSummary={mockLoad}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });

  it("parses a GUID id before calling /relationships (#3571)", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const loader = vi.fn().mockResolvedValue(SYNTHETIC_SERVER);
    const { container } = render(
      <DependencyViewer
        item={{ id: "1-101-708", folderPath: "/Sites/Foo" }}
        loadServerSummary={loader}
      />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "ok",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(loader).toHaveBeenCalledWith("708");
    await renderA11yGate(container);
  });

  it("renders error and does not call loadServerSummary for an unparseable id", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const loader = vi.fn();
    const { container } = render(
      <DependencyViewer item={{ id: "nope" }} loadServerSummary={loader} />,
    );
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "error",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(loader).not.toHaveBeenCalled();
    await renderA11yGate(container);
  });

  it("renders the auth placeholder and does not call loadServerSummary when item.id is missing", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const loader = vi.fn();
    render(<DependencyViewer item={{}} loadServerSummary={loader} />);
    await waitFor(() =>
      expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
        "data-testid-state",
        "auth",
      ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(loader).not.toHaveBeenCalled();
  });
});

describe("DependencyViewer drill-down (#8114)", () => {
  const ROWS: PSDependencyDetail[] = [
    {
      dimension: "outgoing",
      contentId: 9,
      title: "Page Nine",
      path: "/Sites/Foo/Home",
      type: "percPage",
      state: "Draft",
    },
  ];

  function renderViewer(
    loadDetails?: (
      itemId: string,
      dimension: string,
    ) => Promise<PSDependencyDetail[]>,
    callbacks?: {
      onOpenItem?: (row: DependencyDetailTarget) => void;
      onRevealItem?: (row: DependencyDetailTarget) => void;
    },
  ) {
    return render(
      <DependencyViewer
        item={{ id: "42", folderPath: "/p" }}
        aaLinkCount={0}
        loadServerSummary={mockLoad}
        loadDetails={
          loadDetails as unknown as
            | ((
                itemId: string,
                dimension:
                  | "outgoing"
                  | "incoming"
                  | "aa"
                  | "taxonomy"
                  | "local"
                  | "reverse",
              ) => Promise<PSDependencyDetail[]>)
            | undefined
        }
        onOpenItem={callbacks?.onOpenItem}
        onRevealItem={callbacks?.onRevealItem}
      />,
    );
  }

  it("expands a non-zero dimension into item rows with Open and Reveal", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const opened: DependencyDetailTarget[] = [];
    const revealed: DependencyDetailTarget[] = [];
    renderViewer(() => Promise.resolve(ROWS), {
      onOpenItem: (row) => {
        opened.push(row);
      },
      onRevealItem: (row) => {
        revealed.push(row);
      },
    });
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-outgoing"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    const row = screen.getByTestId("dependency-detail-outgoing-row-9");
    expect(row.textContent).toContain("Page Nine");
    expect(row.textContent).toContain("/Sites/Foo/Home");
    expect(row.textContent).toContain("percPage");
    expect(row.textContent).toContain("Draft");
    fireEvent.click(screen.getByTestId("dependency-detail-outgoing-open-9"));
    fireEvent.click(screen.getByTestId("dependency-detail-outgoing-reveal-9"));
    expect(opened).toEqual([
      {
        contentId: 9,
        title: "Page Nine",
        path: "/Sites/Foo/Home",
        type: "percPage",
        state: "Draft",
      },
    ]);
    expect(revealed).toEqual(opened);
  });

  it("scopes detail testids by dimension so two expanded dimensions do not collide (#8162)", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    // Same content item in two dimensions: React keys are already
    // dimension-scoped, but the row/path/open/reveal testids were not, so
    // two simultaneously expanded dimensions handed Playwright/Vitest
    // duplicate selectors.
    const { container } = renderViewer(() => Promise.resolve(ROWS), {
      onOpenItem: () => {},
      onRevealItem: () => {},
    });
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    fireEvent.click(screen.getByTestId("dependency-details-toggle-incoming"));
    await waitFor(
      () => {
        expect(
          screen.queryByTestId("dependency-details-outgoing"),
        ).toBeTruthy();
        expect(
          screen.queryByTestId("dependency-details-incoming"),
        ).toBeTruthy();
      },
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    expect(
      screen.getAllByTestId("dependency-detail-outgoing-row-9"),
    ).toHaveLength(1);
    expect(
      screen.getAllByTestId("dependency-detail-incoming-row-9"),
    ).toHaveLength(1);
    expect(
      screen.getAllByTestId("dependency-detail-outgoing-open-9"),
    ).toHaveLength(1);
    expect(
      screen.getAllByTestId("dependency-detail-incoming-open-9"),
    ).toHaveLength(1);
    expect(
      screen.getAllByTestId("dependency-detail-outgoing-reveal-9"),
    ).toHaveLength(1);
    expect(
      screen.getAllByTestId("dependency-detail-incoming-reveal-9"),
    ).toHaveLength(1);
    // The unscoped legacy shape is gone, and every scoped row-level testid
    // in the document is unique (row + path + open + reveal per dimension).
    expect(
      container.querySelector('[data-testid="dependency-detail-row-9"]'),
    ).toBeNull();
    const scopedIds = Array.from(container.querySelectorAll("[data-testid]"))
      .map((el) => el.getAttribute("data-testid") ?? "")
      .filter((id) =>
        /^dependency-detail-(outgoing|incoming|aa|taxonomy|local|reverse)-(row|path|open|reveal)-/.test(
          id,
        ),
      );
    expect(scopedIds).toHaveLength(8);
    expect(new Set(scopedIds).size).toBe(scopedIds.length);
  });

  it("collapses an expanded dimension on second toggle", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    renderViewer(() => Promise.resolve(ROWS));
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-outgoing"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-outgoing"),
        ).toBeNull(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("renders no toggle for zero-count dimensions", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    renderViewer(() => Promise.resolve([]));
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    // Local has count 2 in SYNTHETIC_SERVER; AA is 0 with aaLinkCount={0}.
    expect(
      screen.queryByTestId("dependency-details-toggle-local"),
    ).toBeTruthy();
    expect(screen.queryByTestId("dependency-details-toggle-aa")).toBeNull();
  });

  it("maps details 403 to an auth notice and 404 to a missing notice", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const { unmount } = renderViewer(() => Promise.reject({ status: 403 }));
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-incoming"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-incoming-auth"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    unmount();
    renderViewer(() => Promise.reject({ status: 404 }));
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-incoming"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-incoming-missing"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("shows an empty notice when the dimension resolves no rows", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    renderViewer(() => Promise.resolve([]));
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-reverse"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-reverse-empty"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
  });

  it("passes the axe gate with an expanded dimension", { timeout: DEPENDENCY_VIEWER_TEST_TIMEOUT }, async () => {
    const { container } = renderViewer(() => Promise.resolve(ROWS), {
      onOpenItem: () => {},
      onRevealItem: () => {},
    });
    await waitFor(
      () =>
        expect(screen.queryByTestId("dependency-viewer")).toHaveAttribute(
          "data-testid-state",
          "ok",
        ),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    fireEvent.click(screen.getByTestId("dependency-details-toggle-outgoing"));
    await waitFor(
      () =>
        expect(
          screen.queryByTestId("dependency-details-outgoing"),
        ).toBeTruthy(),
      { timeout: DEPENDENCY_VIEWER_ROUND_TRIP_TIMEOUT },
    );
    await renderA11yGate(container);
  });
});
