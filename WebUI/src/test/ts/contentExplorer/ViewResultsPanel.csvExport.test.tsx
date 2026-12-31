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
 * View results CSV export (#9667 / parent #4530).
 *
 * <p>Authors can export loaded View Results through the same detail-list CSV
 * builder (RFC 4180 quoting + formula-injection neutralization). The export
 * button stays disabled while loading and when zero rows return.</p>
 */

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ViewResultsPanel } from "../../../main/ts/contentExplorer/ViewResultsPanel";
import { renderA11yGate } from "./a11y";

const ROWS = [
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

function readyStatus() {
  return {
    kind: "ready" as const,
    label: "View_All",
    results: {
      children: ROWS,
      totalCount: ROWS.length,
      startIndex: 1,
    },
  };
}

describe("View results CSV export (#9667)", () => {
  it("exports loaded results with RFC 4180 quoting and formula neutralization", async () => {
    const { container } = render(
      <ViewResultsPanel status={readyStatus()} />,
    );
    const button = screen.getByTestId(
      "explorer-view-results-export-csv",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    expect(button).toHaveAttribute("aria-label", "Export CSV");

    let captured: Blob | null = null;
    const create = vi.fn((blob: Blob) => {
      captured = blob;
      return "blob:view-csv";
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
  });

  it("disables export while loading and when zero rows return", () => {
    const { rerender } = render(
      <ViewResultsPanel status={{ kind: "loading", label: "View_All" }} />,
    );
    const loadingButton = screen.getByTestId(
      "explorer-view-results-export-csv",
    ) as HTMLButtonElement;
    expect(loadingButton.disabled).toBe(true);

    rerender(
      <ViewResultsPanel
        status={{ kind: "ready", label: "View_All", results: { children: [] } }}
      />,
    );
    expect(screen.getByTestId("explorer-view-results-empty")).toBeTruthy();
    const emptyButton = screen.getByTestId(
      "explorer-view-results-export-csv",
    ) as HTMLButtonElement;
    expect(emptyButton.disabled).toBe(true);

    rerender(<ViewResultsPanel status={readyStatus()} />);
    const readyButton = screen.getByTestId(
      "explorer-view-results-export-csv",
    ) as HTMLButtonElement;
    expect(readyButton.disabled).toBe(false);
  });

  it("keeps export enabled for retained rows on a paging failure", () => {
    render(
      <ViewResultsPanel
        status={{
          kind: "error",
          label: "View_All",
          message: "HTTP 500",
          httpStatus: 500,
          startIndex: 51,
          retained: {
            children: [ROWS[0]!],
            totalCount: 51,
            startIndex: 51,
          },
        }}
      />,
    );
    const button = screen.getByTestId(
      "explorer-view-results-export-csv",
    ) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
  });
});
