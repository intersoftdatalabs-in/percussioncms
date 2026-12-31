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
 * Search results CSV export (#9667 / parent #4530).
 *
 * <p>Authors can export loaded Search Results through the same detail-list
 * CSV builder: RFC 4180 quoting plus formula-injection neutralization
 * ({@code =}, {@code +}, {@code -}, {@code @}). The export button stays
 * disabled while loading and when zero rows return.</p>
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type {
  PSItemProperties,
  PSSearchResults,
} from "../../../main/ts/api/contentExplorer/types";
import { SearchPanel } from "../../../main/ts/contentExplorer/SearchPanel";
import { renderA11yGate } from "./a11y";

const ROUND_TRIP_TIMEOUT = 15_000;
const TEST_TIMEOUT = 30_000;

function makeResults(children: PSItemProperties[]): PSSearchResults {
  return { children, totalCount: children.length, startIndex: 1 };
}

const CSV_ROWS: PSItemProperties[] = [
  {
    id: "1",
    title: "=SUM(A1:A2)",
    name: "Formula Page",
    type: "page",
    folderPath: "/Sites/Demo",
  },
  {
    id: "2",
    title: "+2+3",
    name: "+2+3",
    type: "page",
    folderPath: "/Sites/Demo",
  },
  {
    id: "3",
    title: "-2+3",
    name: "-2+3",
    type: "page",
    folderPath: "/Sites/Demo",
  },
  {
    id: "4",
    title: "@SUM(A1:A2)",
    name: "@SUM(A1:A2)",
    type: "page",
    folderPath: "/Sites/Demo",
  },
  {
    id: "5",
    title: 'Comma, "Quoted"',
    name: 'Comma, "Quoted"',
    type: "page",
    folderPath: '/Sites/Demo, "Quoted"',
  },
];

const EXPECTED_CSV =
  "Title,Name,Type,Folder\n" +
  "'=SUM(A1:A2),Formula Page,page,/Sites/Demo\n" +
  "'+2+3,'+2+3,page,/Sites/Demo\n" +
  "'-2+3,'-2+3,page,/Sites/Demo\n" +
  "'@SUM(A1:A2),'@SUM(A1:A2),page,/Sites/Demo\n" +
  '"Comma, ""Quoted""","Comma, ""Quoted""",page,"/Sites/Demo, ""Quoted"""\n';

async function renderSearchWithRows(rows: PSItemProperties[]) {
  const search = vi.fn().mockResolvedValue(makeResults(rows));
  const view = render(
    <SearchPanel
      search={search}
      listSavedSearches={() => Promise.resolve([])}
    />,
  );
  await waitFor(
    () => expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy(),
    { timeout: ROUND_TRIP_TIMEOUT },
  );
  fireEvent.change(screen.getByTestId("search-panel-input"), {
    target: { value: "demo" },
  });
  fireEvent.click(screen.getByTestId("search-panel-submit"));
  return view;
}

describe("Search results CSV export (#9667)", () => {
  it(
    "exports loaded results with RFC 4180 quoting and formula neutralization",
    { timeout: TEST_TIMEOUT },
    async () => {
      const { container } = await renderSearchWithRows(CSV_ROWS);
      await waitFor(
        () => expect(screen.getByTestId("search-panel-results")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      const button = screen.getByTestId(
        "search-panel-export-csv",
      ) as HTMLButtonElement;
      expect(button.disabled).toBe(false);
      expect(button).toHaveAttribute("aria-label", "Export CSV");

      let captured: Blob | null = null;
      const create = vi.fn((blob: Blob) => {
        captured = blob;
        return "blob:search-csv";
      });
      const realUrl = globalThis.URL;
      vi.stubGlobal("URL", {
        createObjectURL: create,
        revokeObjectURL: vi.fn(),
      });
      try {
        fireEvent.click(button);
        expect(create).toHaveBeenCalledTimes(1);
        const blob = captured as unknown as Blob;
        expect(blob).toBeInstanceOf(Blob);
        expect(blob.type).toContain("text/csv");
        const normalized = (await blob.text()).replace(/\r\n/g, "\n");
        expect(normalized).toBe(EXPECTED_CSV);
      } finally {
        vi.stubGlobal("URL", realUrl);
      }
      await renderA11yGate(container);
    },
  );

  it(
    "disables export while loading and when zero rows return",
    { timeout: TEST_TIMEOUT },
    async () => {
      let resolveSearch!: (results: PSSearchResults) => void;
      const search = vi.fn(
        () =>
          new Promise<PSSearchResults>((resolve) => {
            resolveSearch = resolve;
          }),
      );
      render(
        <SearchPanel
          search={search}
          listSavedSearches={() => Promise.resolve([])}
        />,
      );
      await waitFor(
        () => expect(screen.getByTestId("search-panel-saved-empty")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      fireEvent.change(screen.getByTestId("search-panel-input"), {
        target: { value: "nothing" },
      });
      fireEvent.click(screen.getByTestId("search-panel-submit"));

      expect(
        await screen.findByTestId("search-panel-loading", undefined, {
          timeout: ROUND_TRIP_TIMEOUT,
        }),
      ).toBeTruthy();
      const loadingButton = screen.getByTestId(
        "search-panel-export-csv",
      ) as HTMLButtonElement;
      expect(loadingButton.disabled).toBe(true);

      resolveSearch(makeResults([]));
      await waitFor(
        () => expect(screen.getByTestId("search-panel-empty")).toBeTruthy(),
        { timeout: ROUND_TRIP_TIMEOUT },
      );
      const emptyButton = screen.getByTestId(
        "search-panel-export-csv",
      ) as HTMLButtonElement;
      expect(emptyButton.disabled).toBe(true);
    },
  );
});
