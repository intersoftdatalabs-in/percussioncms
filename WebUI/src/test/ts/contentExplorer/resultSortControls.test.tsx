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
 * Shared result sort / page-size controls (#9713 / parent #4530).
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
  normalizeResultPageSize,
  normalizeResultSortColumn,
  normalizeResultSortDirection,
  ResultSortControls,
  resultPageSizeOptions,
  RESULT_SORT_COLUMN_TITLE,
  RESULT_SORT_COLUMN_TYPE,
} from "../../../main/ts/contentExplorer/resultSortControls";
import { renderA11yGate } from "./a11y";

describe("resultSortControls helpers (#9713)", () => {
  it("normalizes supported sort columns and falls back to natural order", () => {
    expect(normalizeResultSortColumn("sys_title")).toBe(RESULT_SORT_COLUMN_TITLE);
    expect(normalizeResultSortColumn("Title")).toBe(RESULT_SORT_COLUMN_TITLE);
    expect(normalizeResultSortColumn("name")).toBe(RESULT_SORT_COLUMN_TITLE);
    expect(normalizeResultSortColumn("sys_contenttypename")).toBe(
      RESULT_SORT_COLUMN_TYPE,
    );
    expect(normalizeResultSortColumn("TYPE")).toBe(RESULT_SORT_COLUMN_TYPE);
    expect(normalizeResultSortColumn("")).toBe("");
    expect(normalizeResultSortColumn(undefined)).toBe("");
    expect(normalizeResultSortColumn("sys_unsupported")).toBe("");
  });

  it("normalizes direction and page size", () => {
    expect(normalizeResultSortDirection("desc")).toBe("desc");
    expect(normalizeResultSortDirection("DESC")).toBe("desc");
    expect(normalizeResultSortDirection("asc")).toBe("asc");
    expect(normalizeResultSortDirection(undefined)).toBe("asc");
    expect(normalizeResultPageSize(50, 25)).toBe(50);
    expect(normalizeResultPageSize(undefined, 25)).toBe(25);
    expect(normalizeResultPageSize(0, 25)).toBe(25);
    expect(normalizeResultPageSize(-3, 25)).toBe(25);
  });

  it("keeps a host-pinned page size selectable alongside the presets", () => {
    expect(resultPageSizeOptions(25)).toEqual([25, 50, 100]);
    expect(resultPageSizeOptions(10)).toEqual([10, 25, 50, 100]);
  });
});

describe("ResultSortControls (#9713)", () => {
  it("renders the active values and delegates each change", async () => {
    const onSortColumnChange = vi.fn();
    const onSortOrderChange = vi.fn();
    const onPageSizeChange = vi.fn();
    const { container } = render(
      <ResultSortControls
        testIdPrefix="search-panel"
        sortColumn={RESULT_SORT_COLUMN_TITLE}
        sortOrder="asc"
        pageSize={25}
        onSortColumnChange={onSortColumnChange}
        onSortOrderChange={onSortOrderChange}
        onPageSizeChange={onPageSizeChange}
      />,
    );
    const column = screen.getByTestId(
      "search-panel-sort-column",
    ) as HTMLSelectElement;
    const order = screen.getByTestId(
      "search-panel-sort-order",
    ) as HTMLSelectElement;
    const size = screen.getByTestId(
      "search-panel-page-size",
    ) as HTMLSelectElement;
    expect(column.value).toBe(RESULT_SORT_COLUMN_TITLE);
    expect(order.value).toBe("asc");
    expect(size.value).toBe("25");
    expect(column).toHaveAttribute("aria-label", "Sort by");
    expect(order).toHaveAttribute("aria-label", "Sort direction");
    expect(size).toHaveAttribute("aria-label", "Page size");

    fireEvent.change(column, { target: { value: RESULT_SORT_COLUMN_TYPE } });
    expect(onSortColumnChange).toHaveBeenCalledWith(RESULT_SORT_COLUMN_TYPE);
    fireEvent.change(column, { target: { value: "" } });
    expect(onSortColumnChange).toHaveBeenLastCalledWith("");
    fireEvent.change(order, { target: { value: "desc" } });
    expect(onSortOrderChange).toHaveBeenCalledWith("desc");
    fireEvent.change(size, { target: { value: "100" } });
    expect(onPageSizeChange).toHaveBeenCalledWith(100);
    await renderA11yGate(container);
  });

  it("disables selects without callbacks or while loading", () => {
    render(
      <ResultSortControls
        testIdPrefix="explorer-view-results"
        sortColumn=""
        sortOrder="asc"
        pageSize={50}
        disabled
      />,
    );
    expect(
      (screen.getByTestId(
        "explorer-view-results-sort-column",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId(
        "explorer-view-results-sort-order",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
    expect(
      (screen.getByTestId(
        "explorer-view-results-page-size",
      ) as HTMLSelectElement).disabled,
    ).toBe(true);
  });
});
