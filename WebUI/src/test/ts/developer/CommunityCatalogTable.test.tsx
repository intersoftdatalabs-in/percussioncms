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
import type { CommunitySummary } from "../../../main/ts/api/developer/types";
import {
  CommunityCatalogTable,
  toCommunityCatalogRow,
} from "../../../main/ts/developer/CommunityCatalogTable";
import { DEV_MSG } from "../../../main/ts/developer/messages";

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const communities: CommunitySummary[] = [
  {
    id: 7,
    name: "DefaultComm",
    label: "Default Community",
    description: "System community",
    guid: { stringValue: "0-13-7" },
  },
  {
    id: 8,
    guid: { stringValue: "0-13-8", longValue: 8 },
    description: "Id fallback",
  },
  {
    guid: { stringValue: "0-13-9" },
    description: "Guid fallback",
  },
  {
    name: "Idless",
    label: "",
    description: "",
  },
  {},
];

describe("CommunityCatalogTable", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders headers and row cells with label/name/id/guid fallbacks", () => {
    render(<CommunityCatalogTable communities={communities} onOpen={vi.fn()} />);
    const table = screen.getByTestId("developer-comm-table");
    expect(table.tagName).toBe("TABLE");
    const headers = Array.from(table.querySelectorAll("thead th")).map(
      (th) => th.textContent,
    );
    expect(headers).toEqual([
      DEV_MSG.COMM_COL_LABEL,
      DEV_MSG.COMM_COL_NAME,
      DEV_MSG.COMM_COL_ID,
      DEV_MSG.COMM_COL_DESCRIPTION,
    ]);

    const row0 = screen.getByTestId("developer-comm-row-0");
    expect(row0.querySelectorAll("td")).toHaveLength(4);
    const open0 = within(row0).getByTestId("developer-comm-open");
    expect(open0.textContent).toBe("Default Community");
    expect(open0.getAttribute("data-comm-name")).toBe("DefaultComm");
    expect(open0.getAttribute("aria-label")).toBe("Open Default Community");
    expect(row0.textContent).toContain("DefaultComm");
    expect(row0.textContent).toContain("7");
    expect(row0.textContent).toContain("System community");

    const row1 = screen.getByTestId("developer-comm-row-1");
    const open1 = within(row1).getByTestId("developer-comm-open");
    expect(open1.textContent).toBe("—");
    expect(open1.getAttribute("data-comm-name")).toBe("8");
    expect(open1.getAttribute("aria-label")).toBe("Open 8");
    expect(row1.textContent).toContain("Id fallback");

    const row2 = screen.getByTestId("developer-comm-row-2");
    const open2 = within(row2).getByTestId("developer-comm-open");
    expect(open2.textContent).toBe("—");
    expect(open2.getAttribute("data-comm-name")).toBe("0-13-9");
    expect(open2.getAttribute("aria-label")).toBe("Open 0-13-9");
    expect(row2.textContent).toContain("0-13-9");
    expect(row2.textContent).toContain("Guid fallback");

    const row3 = screen.getByTestId("developer-comm-row-3");
    const open3 = within(row3).getByTestId("developer-comm-open");
    expect(open3.textContent).toBe("Idless");
    expect(open3.getAttribute("aria-label")).toBe("Open Idless");
    expect(row3.textContent).toContain("—");

    const row4 = screen.getByTestId("developer-comm-row-4");
    expect(within(row4).queryByTestId("developer-comm-open")).toBeNull();
    expect(row4.textContent).toContain("—");
    expect(row4.textContent).not.toContain("undefined");
  });

  it("opens with name preferred, then id, then guid string", () => {
    const onOpen = vi.fn();
    render(<CommunityCatalogTable communities={communities} onOpen={onOpen} />);

    fireEvent.click(
      within(screen.getByTestId("developer-comm-row-0")).getByTestId(
        "developer-comm-open",
      ),
    );
    expect(onOpen).toHaveBeenLastCalledWith("DefaultComm");

    fireEvent.click(
      within(screen.getByTestId("developer-comm-row-1")).getByTestId(
        "developer-comm-open",
      ),
    );
    expect(onOpen).toHaveBeenLastCalledWith("8");

    fireEvent.click(
      within(screen.getByTestId("developer-comm-row-2")).getByTestId(
        "developer-comm-open",
      ),
    );
    expect(onOpen).toHaveBeenLastCalledWith("0-13-9");

    fireEvent.click(
      within(screen.getByTestId("developer-comm-row-3")).getByTestId(
        "developer-comm-open",
      ),
    );
    expect(onOpen).toHaveBeenLastCalledWith("Idless");
    expect(onOpen).toHaveBeenCalledTimes(4);
  });

  it("prefers name over numeric id for the open key and uses id for row key", () => {
    const onOpen = vi.fn();
    const row = toCommunityCatalogRow(
      { id: 42, name: "WithId", guid: { stringValue: "0-13-42" } },
      0,
      onOpen,
    );
    expect(row.key).toBe("42");
    expect(row.cells).toHaveLength(4);
    render(
      <CommunityCatalogTable
        communities={[{ id: 42, name: "WithId", guid: { stringValue: "0-13-42" } }]}
        onOpen={onOpen}
      />,
    );
    fireEvent.click(screen.getByTestId("developer-comm-open"));
    expect(onOpen).toHaveBeenLastCalledWith("WithId");
  });

  it("falls back to positional row key when identity is absent", () => {
    const onOpen = vi.fn();
    const row = toCommunityCatalogRow({}, 5, onOpen);
    expect(row.key).toBe("comm-5");
    expect(row.cells).toHaveLength(4);
    const guidRow = toCommunityCatalogRow(
      { guid: { stringValue: "0-13-9" } },
      0,
      onOpen,
    );
    expect(guidRow.key).toBe("0-13-9");
    const namedRow = toCommunityCatalogRow({ name: "OnlyName" }, 0, onOpen);
    expect(namedRow.key).toBe("OnlyName");
  });

  it("renders an empty table when there are no communities", () => {
    render(<CommunityCatalogTable communities={[]} onOpen={vi.fn()} />);
    const table = screen.getByTestId("developer-comm-table");
    expect(table.querySelectorAll("tbody tr")).toHaveLength(0);
    expect(screen.queryAllByTestId(/developer-comm-row-/)).toHaveLength(0);
    expect(screen.queryAllByTestId("developer-comm-open")).toHaveLength(0);
    expect(table.querySelectorAll("thead th")).toHaveLength(4);
  });
});
