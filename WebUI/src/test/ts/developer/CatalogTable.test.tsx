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

describe("CatalogTable helpers", () => {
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
});
