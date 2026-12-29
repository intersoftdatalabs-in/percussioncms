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

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import type { ChildTableModel } from "../../../../main/ts/editor/childTable";
import { ChildTableWidget } from "../../../../main/ts/editor/widgets/ChildTableWidget";

function dateTable(): ChildTableModel {
  return {
    name: "sessions",
    displayName: "Sessions",
    columns: [
      { name: "day", label: "Day", kind: "date", required: false, readOnly: false },
      {
        name: "starts_at",
        label: "Starts",
        kind: "datetime",
        required: false,
        readOnly: false,
      },
    ],
    rows: [
      {
        key: "row:7",
        rowId: 7,
        cells: { day: "2026-01-01", starts_at: "2026-01-01 09:00:00" },
      },
    ],
  };
}

function renderWidget(table: ChildTableModel, onCell: (rowKey: string, field: string, value: string) => void) {
  render(
    <ChildTableWidget
      table={table}
      locked={false}
      errors={{}}
      onCell={onCell}
      onAddRow={vi.fn()}
      onRemoveRow={vi.fn()}
      onMoveRow={vi.fn()}
    />,
  );
}

describe("ChildTableWidget date cells (#8202)", () => {
  it("shows CMS date text in native inputs instead of blanking", () => {
    renderWidget(dateTable(), vi.fn());
    const day = screen.getByTestId(
      "editor-field-child:sessions:0:day",
    ) as HTMLInputElement;
    const startsAt = screen.getByTestId(
      "editor-field-child:sessions:0:starts_at",
    ) as HTMLInputElement;
    expect(day.type).toBe("date");
    expect(day.value).toBe("2026-01-01");
    expect(startsAt.type).toBe("datetime-local");
    // The raw CMS "yyyy-MM-dd HH:mm:ss" wire text would blank a native
    // datetime-local input and lose the time; the widget converts it.
    expect(startsAt.value).toBe("2026-01-01T09:00");
  });

  it("round-trips date edits back to CMS text", () => {
    const onCell = vi.fn();
    renderWidget(dateTable(), onCell);
    fireEvent.change(screen.getByTestId("editor-field-child:sessions:0:day"), {
      target: { value: "2026-09-18" },
    });
    expect(onCell).toHaveBeenCalledWith("row:7", "day", "2026-09-18");
  });

  it("names the grid and disambiguates cell labels (#9374)", () => {
    renderWidget(dateTable(), vi.fn());
    const table = screen
      .getByTestId("editor-child-table-sessions")
      .querySelector("table") as HTMLTableElement;
    expect(table.getAttribute("aria-label")).toBe("Sessions");
    expect(table.querySelectorAll('th[scope="col"]')).toHaveLength(3);
    const day = screen.getByTestId(
      "editor-field-child:sessions:0:day",
    ) as HTMLInputElement;
    expect(day.getAttribute("aria-label")).toBe("Day 1");
  });

  it("round-trips datetime edits back to CMS text with seconds", () => {
    const onCell = vi.fn();
    renderWidget(dateTable(), onCell);
    fireEvent.change(
      screen.getByTestId("editor-field-child:sessions:0:starts_at"),
      { target: { value: "2026-09-18T14:30" } },
    );
    expect(onCell).toHaveBeenCalledWith(
      "row:7",
      "starts_at",
      "2026-09-18 14:30:00",
    );
  });
});
