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

import { fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DisplayFormat } from "../../../main/ts/api/developer/types";
import { DisplayFormatCatalogTable } from "../../../main/ts/developer/DisplayFormatCatalogTable";
import { DEV_MSG } from "../../../main/ts/developer/messages";

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const formats: DisplayFormat[] = [
  {
    name: "By_Author",
    label: "By Author",
    description: "Author view",
    validForFolder: true,
    validForViewsAndSearches: true,
    validForRelatedContent: true,
    columns: [
      { source: "sys_title", displayName: "Title", position: 0 },
      { source: "sys_author", displayName: "Author", position: 1 },
    ],
  },
  {
    internalName: "InternalOnly",
    displayName: "Internal Display",
    description: "No explicit label",
    validForFolder: true,
    validForViewsAndSearches: false,
    validForRelatedContent: false,
    columns: { DisplayFormatColumn: { source: "a", displayName: "A", position: 0 } },
  },
  {
    name: "BareColumn",
    columns: { source: "solo", displayName: "Solo", position: 0 },
  },
  {},
  {
    guid: { stringValue: "0-31-12" },
    validForRelatedContent: true,
  },
];

describe("DisplayFormatCatalogTable", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders headers, rows, column counts, usage flags, and fallbacks", () => {
    render(<DisplayFormatCatalogTable formats={formats} onOpen={vi.fn()} />);
    const table = screen.getByTestId("developer-df-table");
    expect(table.tagName).toBe("TABLE");
    const headers = Array.from(table.querySelectorAll("thead th")).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual([
      DEV_MSG.DF_COL_NAME,
      DEV_MSG.DF_COL_LABEL,
      DEV_MSG.DF_COL_COLUMNS,
      DEV_MSG.DF_COL_USAGE,
      DEV_MSG.DF_COL_DESCRIPTION,
    ]);

    const row0 = screen.getByTestId("developer-df-row-0");
    expect(row0.querySelectorAll("td")).toHaveLength(5);
    expect(row0.getAttribute("data-df-name")).toBe("By_Author");
    const open0 = within(row0).getByTestId("developer-df-open");
    expect(open0.textContent).toBe("By_Author");
    expect(open0.getAttribute("data-df-name")).toBe("By_Author");
    expect(open0.getAttribute("aria-label")).toBe("Open By_Author");
    const label0 = within(row0).getByTestId("developer-df-catalog-label");
    expect(label0.textContent).toBe("By Author");
    expect(label0.getAttribute("data-df-label")).toBe("By Author");
    expect(row0.textContent).toContain("2");
    expect(row0.textContent).toContain(
      [
        DEV_MSG.DF_USAGE_FOLDER,
        DEV_MSG.DF_USAGE_VIEWS,
        DEV_MSG.DF_USAGE_RELATED,
      ].join(", "),
    );
    const desc0 = within(row0).getByTestId("developer-df-catalog-description");
    expect(desc0.textContent).toBe("Author view");
    expect(desc0.getAttribute("data-df-description")).toBe("Author view");

    const row1 = screen.getByTestId("developer-df-row-1");
    expect(row1.getAttribute("data-df-name")).toBe("InternalOnly");
    const open1 = within(row1).getByTestId("developer-df-open");
    expect(open1.textContent).toBe("—");
    expect(open1.getAttribute("aria-label")).toBe("Open InternalOnly");
    expect(within(row1).getByTestId("developer-df-catalog-label").textContent).toBe(
      "Internal Display",
    );
    expect(row1.textContent).toContain("1");
    expect(row1.textContent).toContain(DEV_MSG.DF_USAGE_FOLDER);
    expect(row1.textContent).not.toContain(DEV_MSG.DF_USAGE_VIEWS);
    expect(row1.textContent).not.toContain(DEV_MSG.DF_USAGE_RELATED);

    const row2 = screen.getByTestId("developer-df-row-2");
    expect(row2.getAttribute("data-df-name")).toBe("BareColumn");
    expect(row2.textContent).toContain("1");
    expect(row2.textContent).toContain("—");
    expect(within(row2).getByTestId("developer-df-catalog-label").textContent).toBe(
      "",
    );

    const row3 = screen.getByTestId("developer-df-row-3");
    expect(row3.getAttribute("data-df-name")).toBeNull();
    expect(within(row3).queryByTestId("developer-df-open")).toBeNull();
    expect(within(row3).getByTestId("developer-df-catalog-label").textContent).toBe(
      "",
    );
    expect(row3.textContent).toContain("0");

    const row4 = screen.getByTestId("developer-df-row-4");
    expect(row4.getAttribute("data-df-name")).toBe("0-31-12");
    const open4 = within(row4).getByTestId("developer-df-open");
    expect(open4.textContent).toBe("—");
    expect(open4.getAttribute("aria-label")).toBe("Open 0-31-12");
    expect(row4.textContent).toContain(DEV_MSG.DF_USAGE_RELATED);
  });

  it("invokes onOpen once from the open button and from the clickable row", () => {
    const onOpen = vi.fn();
    render(<DisplayFormatCatalogTable formats={[formats[0]]} onOpen={onOpen} />);
    const row = screen.getByTestId("developer-df-row-0");
    expect(row.getAttribute("role")).toBe("button");
    expect(row.tabIndex).toBe(0);

    fireEvent.click(within(row).getByTestId("developer-df-open"));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenLastCalledWith(formats[0]);

    fireEvent.click(row);
    expect(onOpen).toHaveBeenCalledTimes(2);
    expect(onOpen).toHaveBeenLastCalledWith(formats[0]);

    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    expect(onOpen).toHaveBeenCalledTimes(4);
  });

  it("leaves rows without a usable key non-interactive", () => {
    const onOpen = vi.fn();
    render(<DisplayFormatCatalogTable formats={[{}]} onOpen={onOpen} />);
    const row = screen.getByTestId("developer-df-row-0");
    expect(row.getAttribute("role")).toBeNull();
    expect(row.tabIndex).toBe(-1);
    fireEvent.click(row);
    expect(onOpen).not.toHaveBeenCalled();
  });

  it("renders an empty table when there are no display formats", () => {
    render(<DisplayFormatCatalogTable formats={[]} onOpen={vi.fn()} />);
    const table = screen.getByTestId("developer-df-table");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(screen.queryAllByTestId(/developer-df-row-/)).toHaveLength(0);
    expect(screen.queryAllByTestId("developer-df-open")).toHaveLength(0);
    expect(table.querySelectorAll("thead th")).toHaveLength(5);
  });
});
