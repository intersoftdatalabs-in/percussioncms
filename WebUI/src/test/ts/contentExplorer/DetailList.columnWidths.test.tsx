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

/**
 * Detail-list resizable grid columns (#8115 / parent #4530).
 *
 * <p>Every rendered column header carries a keyboard-accessible and
 * pointer-draggable resize handle. Widths clamp to the resizable range
 * and persist per operator in {@code localStorage} with zero new REST;
 * Home resets a column to automatic width.</p>
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  DETAIL_COLUMN_RESIZE_SEED_WIDTH,
  DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
  DetailList,
  MAX_DETAIL_COLUMN_WIDTH,
  MIN_DETAIL_COLUMN_WIDTH,
  clampDetailColumnWidth,
  loadDetailColumnWidths,
  parseDetailColumnWidths,
  resetDetailColumnWidth,
  setDetailColumnWidth,
} from "../../../main/ts/contentExplorer/DetailList";
import type { PSPathItem } from "../../../main/ts/api/contentExplorer/types";
import { renderA11yGate } from "./a11y";
import { mockFetch } from "./setup";

/**
 * Single wall-clock budget for every polling gate in this file (same
 * rationale as the #7226 backstop in the sibling column suites).
 */
const WIDTHS_ROUND_TRIP_TIMEOUT = 15_000;

/** Per-test wall-clock ceiling (same rationale as #7226 / #7207). */
const WIDTHS_TEST_TIMEOUT = 30_000;

function item(id: string, name: string, type = "percPage"): PSPathItem {
  return {
    id,
    path: `/Sites/Demo/${name}`,
    name,
    type,
    category: "page",
    accessLevel: "WRITE",
    leaf: true,
  } as PSPathItem;
}

const ROWS: PSPathItem[] = [
  item("c-3", "Cherry"),
  item("a-1", "apple"),
  item("b-2", "Banana"),
];

function listingResponse(rows: PSPathItem[]): Response {
  return new Response(
    JSON.stringify({
      PagedItemList: {
        childrenInPage: rows,
        childrenCount: rows.length,
        startIndex: 0,
      },
    }),
    { status: 200, headers: { "Content-Type": "application/json" } },
  );
}

async function renderListing(): Promise<{ container: HTMLElement }> {
  mockFetch(async () => listingResponse(ROWS));
  const { container } = render(
    <DetailList
      folderPath="/Sites/Demo"
      selectedItemId={null}
      onSelectItem={() => undefined}
    />,
  );
  await waitFor(() =>
    expect(screen.getByTestId("detail-row-c-3")).toBeInTheDocument(),
    { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
  );
  return { container };
}

describe("detail-list column width helpers", () => {
  it("clamps widths into the resizable range", () => {
    expect(clampDetailColumnWidth(200)).toBe(200);
    expect(clampDetailColumnWidth(0)).toBe(MIN_DETAIL_COLUMN_WIDTH);
    expect(clampDetailColumnWidth(-40)).toBe(MIN_DETAIL_COLUMN_WIDTH);
    expect(clampDetailColumnWidth(10_000)).toBe(MAX_DETAIL_COLUMN_WIDTH);
    expect(clampDetailColumnWidth(Number.NaN)).toBe(MIN_DETAIL_COLUMN_WIDTH);
    expect(clampDetailColumnWidth(199.6)).toBe(200);
  });

  it("parseDetailColumnWidths keeps known ids and drops the rest", () => {
    expect(parseDetailColumnWidths(null)).toEqual({});
    expect(parseDetailColumnWidths("")).toEqual({});
    expect(parseDetailColumnWidths("not json")).toEqual({});
    expect(parseDetailColumnWidths("[1,2]")).toEqual({});
    expect(
      parseDetailColumnWidths(
        JSON.stringify({ name: 200, nope: 150, type: -5, path: "wide" }),
      ),
    ).toEqual({ name: 200, type: MIN_DETAIL_COLUMN_WIDTH });
    // Out-of-range entries clamp instead of dropping.
    expect(
      parseDetailColumnWidths(JSON.stringify({ name: 10_000 })),
    ).toEqual({ name: MAX_DETAIL_COLUMN_WIDTH });
  });

  it("set/reset produce the next widths map", () => {
    expect(setDetailColumnWidth({}, "name", 200)).toEqual({ name: 200 });
    expect(setDetailColumnWidth({ name: 200 }, "name", 5)).toEqual({
      name: MIN_DETAIL_COLUMN_WIDTH,
    });
    expect(resetDetailColumnWidth({ name: 200, type: 150 }, "name")).toEqual({
      type: 150,
    });
    expect(resetDetailColumnWidth({}, "name")).toEqual({});
  });

  it("loadDetailColumnWidths falls back to no overrides", () => {
    localStorage.clear();
    expect(loadDetailColumnWidths()).toEqual({});
    localStorage.setItem(
      DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
      JSON.stringify({ name: 210 }),
    );
    expect(loadDetailColumnWidths()).toEqual({ name: 210 });
    localStorage.setItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY, "corrupt");
    expect(loadDetailColumnWidths()).toEqual({});
  });
});

describe("DetailList column resize rendering", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it(
    "every rendered column header carries a resize handle",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      await renderListing();
      for (const column of ["name", "type", "path"] as const) {
        const handle = screen.getByTestId(`detail-col-resize-${column}`);
        expect(handle).toHaveAttribute("role", "separator");
        expect(handle).toHaveAttribute("aria-orientation", "vertical");
        expect(handle).toHaveAttribute(
          "aria-valuemin",
          String(MIN_DETAIL_COLUMN_WIDTH),
        );
        expect(handle).toHaveAttribute(
          "aria-valuemax",
          String(MAX_DETAIL_COLUMN_WIDTH),
        );
      }
    },
  );

  it(
    "ArrowRight grows the column and persists the width choice",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      await renderListing();
      const handle = screen.getByTestId("detail-col-resize-name");
      handle.focus();
      fireEvent.keyDown(handle, { key: "ArrowRight" });
      const expected = DETAIL_COLUMN_RESIZE_SEED_WIDTH + 16;
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-name")
              .getAttribute("data-column-width"),
          ).toBe(String(expected)),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY) ?? "{}",
        ),
      ).toEqual({ name: expected });
      // Shift multiplies the step; Home tested below. (Reload
      // restoration from storage is covered by the pre-seeded mount
      // test below and by the Playwright reload spec.)
      fireEvent.keyDown(handle, { key: "ArrowRight", shiftKey: true });
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-name")
              .getAttribute("data-column-width"),
          ).toBe(String(expected + 64)),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      // Cell widths follow the header override.
      expect(
        screen
          .getByTestId("detail-cell-name-c-3")
          .style.getPropertyValue("width"),
      ).toContain(String(expected + 64));
    },
  );

  it(
    "ArrowLeft clamps at the minimum and Home resets to automatic",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ name: MIN_DETAIL_COLUMN_WIDTH + 4 }),
      );
      await renderListing();
      expect(
        screen
          .getByTestId("detail-col-header-name")
          .getAttribute("data-column-width"),
      ).toBe(String(MIN_DETAIL_COLUMN_WIDTH + 4));
      const handle = screen.getByTestId("detail-col-resize-name");
      handle.focus();
      fireEvent.keyDown(handle, { key: "ArrowLeft" });
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-name")
              .getAttribute("data-column-width"),
          ).toBe(String(MIN_DETAIL_COLUMN_WIDTH)),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      fireEvent.keyDown(handle, { key: "Home" });
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-name")
              .getAttribute("data-column-width"),
          ).toBeNull(),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY) ?? "{}",
        ),
      ).toEqual({});
    },
  );

  it(
    "pointer drag resizes the column and persists the width",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      await renderListing();
      const handle = screen.getByTestId("detail-col-resize-type");
      fireEvent.pointerDown(handle, { clientX: 100 });
      fireEvent(
        window,
        new MouseEvent("pointermove", { clientX: 160, bubbles: true }),
      );
      const expected = DETAIL_COLUMN_RESIZE_SEED_WIDTH + 60;
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-type")
              .getAttribute("data-column-width"),
          ).toBe(String(expected)),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      fireEvent(window, new MouseEvent("pointerup", { bubbles: true }));
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY) ?? "{}",
        ),
      ).toEqual({ type: expected });
    },
  );

  it(
    "a drag on an already-resized column starts from its current width",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      localStorage.setItem(
        DETAIL_COLUMN_WIDTHS_STORAGE_KEY,
        JSON.stringify({ name: 300 }),
      );
      await renderListing();
      expect(
        screen
          .getByTestId("detail-col-header-name")
          .getAttribute("data-column-width"),
      ).toBe("300");
      // Dragging +20px must build on 300, not snap back to the seed.
      const handle = screen.getByTestId("detail-col-resize-name");
      fireEvent.pointerDown(handle, { clientX: 100 });
      fireEvent(
        window,
        new MouseEvent("pointermove", { clientX: 120, bubbles: true }),
      );
      await waitFor(
        () =>
          expect(
            screen
              .getByTestId("detail-col-header-name")
              .getAttribute("data-column-width"),
          ).toBe("320"),
        { timeout: WIDTHS_ROUND_TRIP_TIMEOUT },
      );
      fireEvent(window, new MouseEvent("pointerup", { bubbles: true }));
      expect(
        JSON.parse(
          localStorage.getItem(DETAIL_COLUMN_WIDTHS_STORAGE_KEY) ?? "{}",
        ),
      ).toEqual({ name: 320 });
    },
  );

  it(
    "resize surface has no serious a11y violations",
    { timeout: WIDTHS_TEST_TIMEOUT },
    async () => {
      const { container } = await renderListing();
      await renderA11yGate(container);
    },
  );
});
