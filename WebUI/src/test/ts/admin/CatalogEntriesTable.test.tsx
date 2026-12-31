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

import React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CatalogEntriesTable } from "../../../main/ts/admin/configuration/CatalogEntriesTable";
import type { ConfigurationCatalogEntry } from "../../../main/ts/api/configcatalog";

function entry(key: string, overrides: Partial<ConfigurationCatalogEntry> = {}): ConfigurationCatalogEntry {
  return {
    key,
    category: "Server",
    sourceFile: "server.properties",
    dataType: "string",
    visibility: "ADMIN",
    restartRequired: false,
    modifiedFromDefault: false,
    secret: false,
    ...overrides,
  };
}

/** Keys of the currently rendered rows, in display order. */
function renderedKeys(): string[] {
  return screen
    .getAllByTestId(/^config-row-/)
    .map((row) => (row.getAttribute("data-testid") ?? "").replace("config-row-", ""));
}

function renderTable(entries: ConfigurationCatalogEntry[], filterResetKey?: string) {
  return render(
    <CatalogEntriesTable
      entries={entries}
      detailLoading={false}
      onInspect={vi.fn()}
      filterResetKey={filterResetKey}
    />,
  );
}

describe("CatalogEntriesTable sorting and pagination (#9654)", () => {
  it("preserves server order initially and reports aria-sort=none on sortable headers", () => {
    renderTable([entry("zeta"), entry("alpha"), entry("mu")]);
    expect(renderedKeys()).toEqual(["zeta", "alpha", "mu"]);
    expect(screen.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-category")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-sourceFile")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-dataType")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-visibility")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-restartRequired")).toHaveAttribute("aria-sort", "none");
    expect(screen.getByTestId("config-col-modifiedFromDefault")).toHaveAttribute(
      "aria-sort",
      "none",
    );
  });

  it("sorts by key ascending then descending, flipping aria-sort on the header", () => {
    renderTable([entry("zeta"), entry("alpha"), entry("Mu")]);

    fireEvent.click(screen.getByTestId("config-sort-key"));
    expect(renderedKeys()).toEqual(["alpha", "Mu", "zeta"]);
    expect(screen.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "ascending");

    fireEvent.click(screen.getByTestId("config-sort-key"));
    expect(renderedKeys()).toEqual(["zeta", "Mu", "alpha"]);
    expect(screen.getByTestId("config-col-key")).toHaveAttribute("aria-sort", "descending");
  });

  it("sorts by category, restart-required, and modified state", () => {
    renderTable([
      entry("one", { category: "Threading", restartRequired: true, modifiedFromDefault: true }),
      entry("two", { category: "Cache", restartRequired: false, modifiedFromDefault: false }),
      entry("three", { category: "Auth", restartRequired: true, modifiedFromDefault: false }),
    ]);

    fireEvent.click(screen.getByTestId("config-sort-category"));
    expect(renderedKeys()).toEqual(["three", "two", "one"]);
    expect(screen.getByTestId("config-col-category")).toHaveAttribute("aria-sort", "ascending");

    fireEvent.click(screen.getByTestId("config-sort-restartRequired"));
    // false (no restart) before true; ties keep the previous relative order.
    expect(renderedKeys()).toEqual(["two", "one", "three"]);
    expect(screen.getByTestId("config-col-restartRequired")).toHaveAttribute(
      "aria-sort",
      "ascending",
    );

    fireEvent.click(screen.getByTestId("config-sort-modifiedFromDefault"));
    expect(renderedKeys()).toEqual(["two", "three", "one"]);
    expect(screen.getByTestId("config-col-modifiedFromDefault")).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  it("paginates at 25 rows by default with an accurate result-count summary and bounds", () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      entry(`key-${String(i + 1).padStart(2, "0")}`),
    );
    renderTable(entries);

    expect(renderedKeys()).toHaveLength(25);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("1 / 2");
    expect(screen.getByTestId("config-page-prev")).toBeDisabled();
    expect(screen.getByTestId("config-page-next")).toBeEnabled();

    fireEvent.click(screen.getByTestId("config-page-next"));
    expect(renderedKeys()).toEqual(["key-26", "key-27", "key-28", "key-29", "key-30"]);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 26–30 of 30 entries",
    );
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("2 / 2");
    expect(screen.getByTestId("config-page-next")).toBeDisabled();
    expect(screen.getByTestId("config-page-prev")).toBeEnabled();

    fireEvent.click(screen.getByTestId("config-page-prev"));
    expect(renderedKeys()).toHaveLength(25);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );
  });

  it("switches page size (All shows every filtered row) and resets to page 1", () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      entry(`key-${String(i + 1).padStart(2, "0")}`),
    );
    renderTable(entries);

    fireEvent.click(screen.getByTestId("config-page-next"));
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("2 / 2");

    fireEvent.change(screen.getByTestId("config-page-size"), { target: { value: "all" } });
    expect(renderedKeys()).toHaveLength(30);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–30 of 30 entries",
    );
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("1 / 1");

    fireEvent.change(screen.getByTestId("config-page-size"), { target: { value: "25" } });
    expect(renderedKeys()).toHaveLength(25);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );
  });

  it("resets to page 1 when the filter reset key changes", () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      entry(`key-${String(i + 1).padStart(2, "0")}`),
    );
    const { rerender } = renderTable(entries, "filters-a");

    fireEvent.click(screen.getByTestId("config-page-next"));
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 26–30 of 30 entries",
    );

    rerender(
      <CatalogEntriesTable
        entries={entries}
        detailLoading={false}
        onInspect={vi.fn()}
        filterResetKey="filters-b"
      />,
    );
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–25 of 30 entries",
    );
    expect(renderedKeys()).toHaveLength(25);
  });

  it("clamps to the last valid page when the entry list shrinks below the current page", () => {
    const entries = Array.from({ length: 30 }, (_, i) =>
      entry(`key-${String(i + 1).padStart(2, "0")}`),
    );
    const { rerender } = renderTable(entries, "filters-a");

    fireEvent.click(screen.getByTestId("config-page-next"));
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("2 / 2");

    rerender(
      <CatalogEntriesTable
        entries={[entry("only-a"), entry("only-b"), entry("only-c")]}
        detailLoading={false}
        onInspect={vi.fn()}
        filterResetKey="filters-a"
      />,
    );
    expect(renderedKeys()).toEqual(["only-a", "only-b", "only-c"]);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 1–3 of 3 entries",
    );
    expect(screen.getByTestId("config-page-info")).toHaveTextContent("1 / 1");
  });

  it("renders a zero-count summary with both pager buttons disabled for an empty list", () => {
    renderTable([]);
    expect(screen.getByTestId("config-page-summary")).toHaveTextContent(
      "Showing 0–0 of 0 entries",
    );
    expect(screen.getByTestId("config-page-prev")).toBeDisabled();
    expect(screen.getByTestId("config-page-next")).toBeDisabled();
  });
});

describe("CatalogEntriesTable bulk-reset selection with pagination (#9655/#9654)", () => {
  function renderSelectable(
    entries: ConfigurationCatalogEntry[],
    overrides: {
      selectedKeys?: ReadonlySet<string>;
      readOnly?: boolean;
      onToggleSelectAll?: (keys: string[], checked: boolean) => void;
    } = {},
  ) {
    return render(
      <CatalogEntriesTable
        entries={entries}
        detailLoading={false}
        selectedKeys={overrides.selectedKeys}
        onToggleSelect={vi.fn()}
        onToggleSelectAll={overrides.onToggleSelectAll ?? vi.fn()}
        readOnly={overrides.readOnly}
        onInspect={vi.fn()}
      />,
    );
  }

  it("select-all toggles only the resettable rows on the currently rendered page", () => {
    const onToggleSelectAll = vi.fn();
    const entries = Array.from({ length: 30 }, (_, i) =>
      entry(`key-${String(i + 1).padStart(2, "0")}`, {
        modifiedFromDefault: true,
        readOnly: false,
      }),
    );
    renderSelectable(entries, { onToggleSelectAll });

    // Default page size 25 (#9654): select-all proposes only page 1 keys, never
    // page 2 rows the operator cannot see (#9655 coexistence).
    fireEvent.click(screen.getByTestId("config-select-all"));
    expect(onToggleSelectAll).toHaveBeenCalledWith(
      entries.slice(0, 25).map((e) => e.key),
      true,
    );

    fireEvent.click(screen.getByTestId("config-page-next"));
    fireEvent.click(screen.getByTestId("config-select-all"));
    expect(onToggleSelectAll).toHaveBeenLastCalledWith(
      entries.slice(25).map((e) => e.key),
      true,
    );
  });

  it("disables row and select-all checkboxes in read-only mode even for modified writable rows", () => {
    renderSelectable(
      [entry("bindPort", { modifiedFromDefault: true, readOnly: false })],
      { readOnly: true },
    );
    expect((screen.getByTestId("config-select-all") as HTMLInputElement).disabled).toBe(true);
    expect((screen.getByTestId("config-select-bindPort") as HTMLInputElement).disabled).toBe(
      true,
    );
  });
});
