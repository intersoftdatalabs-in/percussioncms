/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  CatalogHint,
  CatalogStatus,
  SimpleCatalogTable,
} from "../../../main/ts/developer/CatalogTable";
import { SimpleCatalogTable as PromotedSimpleCatalogTable } from "../../../main/ts/components/CatalogTable";

describe("CatalogTable helpers", () => {
  it("developer path re-exports the promoted components implementation (#8730)", () => {
    expect(PromotedSimpleCatalogTable).toBe(SimpleCatalogTable);
  });

  it("CatalogHint renders children", () => {
    render(<CatalogHint>browse hint</CatalogHint>);
    expect(screen.getByText("browse hint")).toBeTruthy();
  });

  it("CatalogStatus supports error role and test id", () => {
    render(
      <CatalogStatus testId="cat-err" error>
        boom
      </CatalogStatus>,
    );
    const el = screen.getByTestId("cat-err");
    expect(el.getAttribute("role")).toBe("alert");
    expect(el.textContent).toBe("boom");
  });

  it("CatalogStatus non-error omits role and keeps test id", () => {
    render(<CatalogStatus testId="cat-ok">ok</CatalogStatus>);
    const el = screen.getByTestId("cat-ok");
    expect(el.getAttribute("role")).toBeNull();
    expect(el.textContent).toBe("ok");
  });

  it("SimpleCatalogTable renders columns, rows, and open cells with indexed testids", () => {
    const onOpen = vi.fn();
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name", "Id"]}
        rows={[
          {
            key: "a",
            cells: [
              <button key="o" type="button" data-testid="cat-open" onClick={onOpen}>
                Alpha
              </button>,
              "1",
            ],
          },
          { key: "b", cells: ["Beta", "2"] },
        ]}
      />,
    );
    const table = screen.getByTestId("cat-table");
    expect(table.textContent).toContain("Name");
    expect(table.textContent).toContain("Alpha");
    expect(table.textContent).toContain("Beta");
    expect(screen.getByTestId("cat-row-0")).toBeTruthy();
    expect(screen.getByTestId("cat-row-1")).toBeTruthy();
    fireEvent.click(screen.getByTestId("cat-open"));
    expect(onOpen).toHaveBeenCalledTimes(1);
  });

  it("SimpleCatalogTable row onClick opens when provided", () => {
    const onRow = vi.fn();
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name"]}
        rows={[{ key: "r1", onClick: onRow, cells: ["Row"] }]}
      />,
    );
    fireEvent.click(screen.getByTestId("cat-row-0"));
    expect(onRow).toHaveBeenCalledTimes(1);
  });

  it("SimpleCatalogTable clickable rows support Enter and Space", () => {
    const onRow = vi.fn();
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name"]}
        rows={[{ key: "r1", onClick: onRow, cells: ["Row"] }]}
      />,
    );
    const row = screen.getByTestId("cat-row-0");
    expect(row.getAttribute("role")).toBe("button");
    expect(row.tabIndex).toBe(0);
    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    expect(onRow).toHaveBeenCalledTimes(2);
  });

  it("SimpleCatalogTable copies data-* identity attrs onto the row (#3269)", () => {
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name"]}
        rows={[
          {
            key: "by-author",
            dataAttrs: { "data-df-name": "By_Author", onclick: "ignored" },
            cells: ["By_Author"],
          },
          {
            key: "by-author-date",
            dataAttrs: { "data-df-name": "By_Author_And_Date" },
            cells: ["By_Author_And_Date"],
          },
        ]}
      />,
    );
    const exact = document.querySelectorAll('tr[data-df-name="By_Author"]');
    expect(exact).toHaveLength(1);
    expect(exact[0].getAttribute("data-testid")).toBe("cat-row-0");
    expect(exact[0].getAttribute("onclick")).toBeNull();
    expect(document.querySelectorAll('tr[data-df-name="By_Author_And_Date"]')).toHaveLength(1);
  });

  it("SimpleCatalogTable keeps programmatic row testid when dataAttrs injects data-testid", () => {
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name"]}
        rows={[
          {
            key: "injected",
            dataAttrs: { "data-testid": "injected", "data-df-name": "By_Author" },
            cells: ["By_Author"],
          },
        ]}
      />,
    );
    const row = screen.getByTestId("cat-row-0");
    expect(row.getAttribute("data-testid")).toBe("cat-row-0");
    expect(row.getAttribute("data-df-name")).toBe("By_Author");
    expect(screen.queryByTestId("injected")).toBeNull();
  });

  it("SimpleCatalogTable supports explicit row test id, aria-selected, double-click, and row style", () => {
    const onRow = vi.fn();
    const onDouble = vi.fn();
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={["Name"]}
        rows={[
          {
            key: "custom",
            testId: "custom-row-id",
            ariaSelected: true,
            onClick: onRow,
            onDoubleClick: onDouble,
            style: { background: "#ebf8ff" },
            cells: ["Snippet"],
          },
        ]}
      />,
    );
    const row = screen.getByTestId("custom-row-id");
    expect(screen.queryByTestId("cat-row-0")).toBeNull();
    expect(row.getAttribute("aria-selected")).toBe("true");
    expect(row.style.background).toBe("rgb(235, 248, 255)");
    fireEvent.click(row);
    fireEvent.doubleClick(row);
    expect(onRow).toHaveBeenCalledTimes(1);
    expect(onDouble).toHaveBeenCalledTimes(1);
  });

  it("SimpleCatalogTable supports rich columns and grouped header rows", () => {
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        tableDataAttrs={{ "data-acl-layered": "true", "data-testid": "ignored" }}
        rowTestId="cat-row"
        headerRows={[
          {
            testId: "layer-headers",
            cells: [
              { label: "Entry", rowSpan: 2, style: { minWidth: "10rem" } },
              {
                label: "Design access",
                colSpan: 2,
                testId: "layer-design",
                title: "design hint",
                dataAttrs: { "data-acl-layer": "design" },
                style: { textAlign: "center" },
              },
            ],
          },
          {
            testId: "perm-headers",
            cells: [
              {
                label: "Read",
                testId: "perm-header-READ",
                title: "READ",
                dataAttrs: { "data-acl-permission": "READ" },
                style: { textAlign: "center" },
              },
              {
                label: "Update",
                testId: "perm-header-UPDATE",
                title: "UPDATE",
                dataAttrs: { "data-acl-permission": "UPDATE" },
                style: { textAlign: "center" },
              },
            ],
          },
        ]}
        rows={[{ key: "r1", cells: ["entry", "read", "update"] }]}
      />,
    );
    const table = screen.getByTestId("cat-table");
    expect(table.getAttribute("data-acl-layered")).toBe("true");
    expect(screen.queryByTestId("ignored")).toBeNull();
    expect(screen.getByTestId("layer-headers")).toBeTruthy();
    expect(screen.getByTestId("perm-headers")).toBeTruthy();
    const design = screen.getByTestId("layer-design");
    expect(design.textContent).toBe("Design access");
    expect(design.getAttribute("data-acl-layer")).toBe("design");
    expect(design.getAttribute("title")).toBe("design hint");
    expect(design.getAttribute("colspan")).toBe("2");
    const read = screen.getByTestId("perm-header-READ");
    expect(read.getAttribute("data-acl-permission")).toBe("READ");
    expect(read.style.textAlign).toBe("center");
    expect(table.querySelectorAll("thead tr")).toHaveLength(2);
  });

  it("SimpleCatalogTable accepts object columns with test ids and data attrs", () => {
    render(
      <SimpleCatalogTable
        tableTestId="cat-table"
        rowTestId="cat-row"
        columns={[
          { label: "Name" },
          { label: "Id", testId: "col-id", title: "identifier", dataAttrs: { "data-col": "id" } },
        ]}
        rows={[{ key: "a", cells: ["Alpha", "1"] }]}
      />,
    );
    const idHeader = screen.getByTestId("col-id");
    expect(idHeader.textContent).toBe("Id");
    expect(idHeader.getAttribute("title")).toBe("identifier");
    expect(idHeader.getAttribute("data-col")).toBe("id");
  });

  it("promoted extensions: cell specs, column aria, custom row keyboard/drag, no-wrap (#8730)", () => {
    const onKey = vi.fn();
    const onDragStart = vi.fn();
    const tbodyRef = React.createRef<HTMLTableSectionElement>();
    render(
      <SimpleCatalogTable
        tableTestId="ext-table"
        tableStyle={{ fontSize: "0.8rem" }}
        ariaRowCount={42}
        ariaBusy
        theadStyle={{ position: "sticky" }}
        tbodyRef={tbodyRef}
        tbodyDataAttrs={{ "data-mkd-lang-ignore": "1" }}
        wrapInScrollContainer={false}
        rowTestId="ext-row"
        columns={[
          {
            label: "Date",
            testId: "ext-col-date",
            scope: "col",
            ariaSort: "ascending",
            ariaLabel: "Date sorted",
          },
          { label: "", testId: "ext-col-icon", ariaLabel: "Icon" },
        ]}
        rows={[
          {
            key: "r1",
            testId: "ext-row-custom",
            role: "row",
            tabIndex: -1,
            ariaRowIndex: 3,
            ariaDisabled: true,
            draggable: true,
            onDragStart,
            onKeyDown: (e) => {
              if (e.key === "ArrowDown") onKey(e.key);
            },
            cells: [
              {
                content: "2026-01-01",
                testId: "ext-cell-date",
                title: "modified",
                style: { padding: "2px 10px" },
              },
              "icon-cell",
            ],
          },
        ]}
      />,
    );
    const table = screen.getByTestId("ext-table");
    // No scroll wrapper: the table's parent is the render container itself,
    // not an overflow-x:auto wrapper div.
    expect((table.parentElement as HTMLElement | null)?.style.overflowX).not.toBe(
      "auto",
    );
    expect(table.getAttribute("aria-rowcount")).toBe("42");
    expect(table.getAttribute("aria-busy")).toBe("true");
    expect(table.tagName).toBe("TABLE");
    expect(tbodyRef.current?.getAttribute("data-mkd-lang-ignore")).toBe("1");
    const dateHeader = screen.getByTestId("ext-col-date");
    expect(dateHeader.getAttribute("scope")).toBe("col");
    expect(dateHeader.getAttribute("aria-sort")).toBe("ascending");
    expect(dateHeader.getAttribute("aria-label")).toBe("Date sorted");
    expect(screen.getByTestId("ext-col-icon").getAttribute("aria-label")).toBe(
      "Icon",
    );
    const cell = screen.getByTestId("ext-cell-date");
    expect(cell.textContent).toBe("2026-01-01");
    expect(cell.getAttribute("title")).toBe("modified");
    expect(cell.style.padding).toBe("2px 10px");
    const row = screen.getByTestId("ext-row-custom");
    expect(row.getAttribute("role")).toBe("row");
    expect(row.tabIndex).toBe(-1);
    expect(row.getAttribute("aria-rowindex")).toBe("3");
    expect(row.getAttribute("aria-disabled")).toBe("true");
    expect(row.getAttribute("draggable")).toBe("true");
    fireEvent.keyDown(row, { key: "ArrowDown" });
    expect(onKey).toHaveBeenCalledWith("ArrowDown");
    fireEvent.keyDown(row, { key: "Enter" });
    expect(onKey).toHaveBeenCalledTimes(1);
    fireEvent.dragStart(row);
    expect(onDragStart).toHaveBeenCalledTimes(1);
  });

  it("SimpleCatalogTable supports cell colSpan/className and tableClassName (#8731)", () => {
    render(
      <SimpleCatalogTable
        tableTestId="admin-table"
        tableClassName="admin-table-class"
        wrapInScrollContainer={false}
        rowTestId="admin-row"
        columns={["A", "B", "C"]}
        rows={[
          {
            key: "detail",
            cells: [
              "",
              {
                content: "detail text",
                testId: "detail-cell",
                colSpan: 2,
                className: "detail-cell-class",
              },
            ],
          },
          {
            key: "empty",
            cells: [
              {
                content: "nothing here",
                testId: "empty-cell",
                colSpan: 3,
                rowSpan: 1,
                className: "empty-cell-class",
              },
            ],
          },
        ]}
      />,
    );
    const table = screen.getByTestId("admin-table");
    expect(table.className).toContain("admin-table-class");
    const detailCell = screen.getByTestId("detail-cell");
    expect(detailCell.textContent).toBe("detail text");
    expect(detailCell.getAttribute("colspan")).toBe("2");
    expect(detailCell.className).toContain("detail-cell-class");
    const emptyCell = screen.getByTestId("empty-cell");
    expect(emptyCell.getAttribute("colspan")).toBe("3");
    expect(emptyCell.getAttribute("rowspan")).toBe("1");
    expect(emptyCell.className).toContain("empty-cell-class");
  });

  it("SimpleCatalogTable omits data-testid when row testId is null (#8731)", () => {
    const { container } = render(
      <SimpleCatalogTable
        tableTestId="nullid-table"
        rowTestId="nullid-row"
        columns={["Name"]}
        rows={[
          { key: "empty", testId: null, cells: ["nothing here"] },
          { key: "real", cells: ["real row"] },
        ]}
      />,
    );
    const rows = container.querySelectorAll("tbody tr");
    expect(rows).toHaveLength(2);
    expect(rows[0].getAttribute("data-testid")).toBeNull();
    expect(rows[1].getAttribute("data-testid")).toBe("nullid-row-1");
  });

  it("SimpleCatalogTable renders header cell specs as th scope=row (#8732)", () => {
    render(
      <SimpleCatalogTable
        tableTestId="compare-table"
        wrapInScrollContainer={false}
        rowTestId="compare-row"
        columns={[
          { label: "Field", scope: "col" },
          { label: "Rev 1", scope: "col" },
        ]}
        rows={[
          {
            key: "sys_title",
            testId: "compare-field-sys_title",
            dataAttrs: { "data-changed": "true" },
            cells: [
              {
                content: "Title",
                header: true,
                scope: "row",
                title: "sys_title",
                testId: "compare-head-cell",
              },
              { content: "Old", title: "Rev 1 1" },
            ],
          },
        ]}
      />,
    );
    const head = screen.getByTestId("compare-head-cell");
    expect(head.tagName).toBe("TH");
    expect(head.getAttribute("scope")).toBe("row");
    expect(head.getAttribute("title")).toBe("sys_title");
    expect(head.textContent).toBe("Title");
    const row = screen.getByTestId("compare-field-sys_title");
    expect(row.getAttribute("data-changed")).toBe("true");
    expect(screen.getByRole("columnheader", { name: "Field" }).getAttribute("scope")).toBe(
      "col",
    );
    expect(screen.getByRole("rowheader", { name: "Title" })).toBeTruthy();
  });

  it("SimpleCatalogTable forwards rowRef callbacks and accessible table names (#9374)", () => {
    const seen: Array<HTMLTableRowElement | null> = [];
    render(
      <SimpleCatalogTable
        tableTestId="ref-table"
        tableAriaLabel="Compare fields"
        rowTestId="ref-row"
        columns={["Name"]}
        rows={[
          {
            key: "r1",
            rowRef: (row) => {
              seen.push(row);
            },
            cells: ["Row"],
          },
        ]}
      />,
    );
    const table = screen.getByTestId("ref-table");
    expect(table.getAttribute("aria-label")).toBe("Compare fields");
    const row = screen.getByTestId("ref-row-0");
    expect(seen).toContain(row);
  });

  it("SimpleCatalogTable accepts an aria-labelledby table name (#9374)", () => {
    render(
      <>
        <h4 id="ref-table-heading">History</h4>
        <SimpleCatalogTable
          tableTestId="labelled-table"
          tableAriaLabelledBy="ref-table-heading"
          rowTestId="labelled-row"
          columns={["Name"]}
          rows={[{ key: "r1", cells: ["Row"] }]}
        />
      </>,
    );
    expect(
      screen.getByTestId("labelled-table").getAttribute("aria-labelledby"),
    ).toBe("ref-table-heading");
  });

  it("custom onKeyDown replaces the default Enter/Space activation (#8730)", () => {
    const onRow = vi.fn();
    const onKey = vi.fn();
    render(
      <SimpleCatalogTable
        tableTestId="key-table"
        rowTestId="key-row"
        columns={["Name"]}
        rows={[
          {
            key: "r1",
            onClick: onRow,
            onKeyDown: () => onKey(),
            cells: ["Row"],
          },
        ]}
      />,
    );
    const row = screen.getByTestId("key-row-0");
    fireEvent.keyDown(row, { key: "Enter" });
    fireEvent.keyDown(row, { key: " " });
    expect(onKey).toHaveBeenCalledTimes(2);
    expect(onRow).not.toHaveBeenCalled();
    expect(screen.getByTestId("key-table").parentElement?.tagName).toBe(
      "DIV",
    );
  });
});
