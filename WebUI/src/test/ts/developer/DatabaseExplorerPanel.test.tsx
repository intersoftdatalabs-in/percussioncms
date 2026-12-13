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

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import * as api from "../../../main/ts/api/developer/databaseExplorerApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import { DatabaseExplorerPanel } from "../../../main/ts/developer/DatabaseExplorerPanel";

vi.mock("../../../main/ts/api/developer/databaseExplorerApi", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../../main/ts/api/developer/databaseExplorerApi")>();
  return {
    ...actual,
    listDatabaseExplorerDatasources: vi.fn(),
    listDatabaseExplorerTables: vi.fn(),
    listDatabaseExplorerColumns: vi.fn(),
    previewDatabaseExplorerRows: vi.fn(),
  };
});

const listDatabaseExplorerDatasources = api.listDatabaseExplorerDatasources as ReturnType<
  typeof vi.fn
>;
const listDatabaseExplorerTables = api.listDatabaseExplorerTables as ReturnType<typeof vi.fn>;
const listDatabaseExplorerColumns = api.listDatabaseExplorerColumns as ReturnType<
  typeof vi.fn
>;
const previewDatabaseExplorerRows = api.previewDatabaseExplorerRows as ReturnType<
  typeof vi.fn
>;

describe("DatabaseExplorerPanel", () => {
  beforeEach(() => {
    (window as unknown as { I18N?: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
    listDatabaseExplorerDatasources.mockReset();
    listDatabaseExplorerTables.mockReset();
    listDatabaseExplorerColumns.mockReset();
    previewDatabaseExplorerRows.mockReset();
    listDatabaseExplorerColumns.mockResolvedValue([]);
    previewDatabaseExplorerRows.mockResolvedValue({ columns: [], rows: [], limit: 25 });
  });

  it("lists datasources and drills into tables then back", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "cms", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "CONTENTSTATUS", type: "TABLE", schema: "PUBLIC" },
      { name: "CMS_V", type: "VIEW", schema: "PUBLIC" },
    ]);
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-datasources-table")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-tables-table")).toBeTruthy();
    });
    expect(listDatabaseExplorerTables).toHaveBeenCalledWith("cms");
    expect(screen.getAllByTestId("developer-dbx-open-table")[0].textContent).toBe(
      "CONTENTSTATUS",
    );
    fireEvent.click(screen.getByTestId("developer-dbx-back-datasources"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-datasources-table")).toBeTruthy();
    });
  });

  it("shows empty state when no datasources are configured", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([]);
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-empty")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-empty").textContent).toBe(DEV_MSG.DBX_EMPTY);
  });

  it("shows empty tables when a datasource has none", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "cms", available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([]);
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-tables-empty")).toBeTruthy();
    });
  });

  it("shows session-redirect message via panelErrMsg", async () => {
    listDatabaseExplorerDatasources.mockRejectedValue(new SessionRedirectError());
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-error").textContent).toBe(DEV_MSG.SESSION_REDIRECT);
  });

  it("shows tables error without leaving browse chrome", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "cms", available: false },
    ]);
    listDatabaseExplorerTables.mockRejectedValue({
      status: 400,
      statusText: "Bad Request",
      body: { message: "Datasource is not allow-listed" },
    });
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-tables-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-browse")).toBeTruthy();
    expect(screen.getByTestId("developer-dbx-tables-error").textContent).toContain(
      DEV_MSG.DBX_TABLES_ERROR,
    );
  });

  it("opens a table to show its column/PK schema grid then back to tables", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([
      { id: "cms", displayName: "cms", repository: true, available: true },
    ]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "CONTENTSTATUS", type: "TABLE", schema: "PUBLIC" },
    ]);
    listDatabaseExplorerColumns.mockResolvedValue([
      { name: "CONTENTID", typeName: "INTEGER", columnSize: 32, nullable: false, primaryKey: true },
      { name: "TITLE", typeName: "VARCHAR", columnSize: 255, nullable: true, primaryKey: false },
    ]);
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-dbx-open-table")[0]).toBeTruthy();
    });
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-columns-table")).toBeTruthy();
    });
    expect(listDatabaseExplorerColumns).toHaveBeenCalledWith("cms", "CONTENTSTATUS", "PUBLIC");
    expect(screen.getAllByTestId("developer-dbx-column-name")[0].textContent).toBe(
      "CONTENTID",
    );
    expect(screen.getByTestId("developer-dbx-table-detail")).toHaveAttribute(
      "data-dbx-name",
      "CONTENTSTATUS",
    );
    fireEvent.click(screen.getByTestId("developer-dbx-back-tables"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-tables-table")).toBeTruthy();
    });
  });

  it("shows columns error without leaving table detail chrome", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([{ id: "cms", displayName: "cms" }]);
    listDatabaseExplorerTables.mockResolvedValue([{ name: "T", type: "TABLE" }]);
    listDatabaseExplorerColumns.mockRejectedValue({
      status: 404,
      statusText: "Not Found",
      body: { message: "Table not found" },
    });
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-dbx-open-table")[0]).toBeTruthy();
    });
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-columns-error")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-table-detail")).toBeTruthy();
    expect(screen.getByTestId("developer-dbx-columns-error").textContent).toContain(
      DEV_MSG.DBX_SCHEMA_ERROR,
    );
  });

  it("loads a bounded read-only preview on demand with the selected limit", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([{ id: "cms", displayName: "cms" }]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "CONTENTSTATUS", type: "TABLE", schema: "PUBLIC" },
    ]);
    listDatabaseExplorerColumns.mockResolvedValue([
      { name: "CONTENTID", typeName: "INTEGER", nullable: false, primaryKey: true },
    ]);
    previewDatabaseExplorerRows.mockResolvedValue({
      columns: ["CONTENTID"],
      rows: [["1"], ["2"]],
      limit: 10,
    });
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-dbx-open-table")[0]).toBeTruthy();
    });
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-button")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-dbx-preview-table")).toBeNull();
    fireEvent.change(screen.getByTestId("developer-dbx-preview-limit"), {
      target: { value: "10" },
    });
    fireEvent.click(screen.getByTestId("developer-dbx-preview-button"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-table")).toBeTruthy();
    });
    expect(previewDatabaseExplorerRows).toHaveBeenCalledWith("cms", "CONTENTSTATUS", {
      schema: "PUBLIC",
      limit: 10,
    });
    expect(screen.getAllByTestId("developer-dbx-preview-cell")[0].textContent).toBe("1");
  });

  it("shows preview error and renders NULL cells", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([{ id: "cms", displayName: "cms" }]);
    listDatabaseExplorerTables.mockResolvedValue([{ name: "T", type: "TABLE" }]);
    listDatabaseExplorerColumns.mockResolvedValue([
      { name: "C", typeName: "VARCHAR", nullable: true, primaryKey: false },
    ]);
    previewDatabaseExplorerRows
      .mockRejectedValueOnce({
        status: 500,
        statusText: "Error",
        body: { message: "boom" },
      })
      .mockResolvedValueOnce({ columns: ["C"], rows: [[null]], limit: 25 });
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-dbx-open-table")[0]).toBeTruthy();
    });
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-button")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-preview-button"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-error")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-preview-button"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-cell")).toBeTruthy();
    });
    expect(screen.getByTestId("developer-dbx-preview-cell").textContent).toBe(
      DEV_MSG.DBX_PREVIEW_NULL,
    );
  });

  it("stale preview responses never overwrite the new table", async () => {
    listDatabaseExplorerDatasources.mockResolvedValue([{ id: "cms", displayName: "cms" }]);
    listDatabaseExplorerTables.mockResolvedValue([
      { name: "TABLE_A", type: "TABLE", schema: "PUBLIC" },
      { name: "TABLE_B", type: "TABLE", schema: "PUBLIC" },
    ]);
    listDatabaseExplorerColumns.mockImplementation(async (ds: string, table: string) => [
      { name: `${table}_ID`, typeName: "INTEGER", nullable: false, primaryKey: true },
    ]);
    let resolvePreview!: (value: { columns: string[]; rows: string[][]; limit: number }) => void;
    previewDatabaseExplorerRows.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePreview = resolve;
        }),
    );
    render(<DatabaseExplorerPanel />);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-open-datasource")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-open-datasource"));
    await waitFor(() => {
      expect(screen.getAllByTestId("developer-dbx-open-table")[0]).toBeTruthy();
    });
    // Start a preview on TABLE_A, then navigate away before it settles.
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[0]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-preview-button")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("developer-dbx-preview-button"));
    fireEvent.click(screen.getByTestId("developer-dbx-back-tables"));
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-tables-table")).toBeTruthy();
    });
    // The stale TABLE_A response settles after leaving the detail view.
    const { act } = await import("@testing-library/react");
    await act(async () => {
      resolvePreview({ columns: ["TABLE_A_ID"], rows: [["1"]], limit: 25 });
    });
    expect(screen.queryByTestId("developer-dbx-preview-table")).toBeNull();
    expect(screen.queryByTestId("developer-dbx-table-detail")).toBeNull();
    // Opening TABLE_B starts clean with no leaked preview.
    fireEvent.click(screen.getAllByTestId("developer-dbx-open-table")[1]);
    await waitFor(() => {
      expect(screen.getByTestId("developer-dbx-table-detail")).toBeTruthy();
    });
    expect(screen.queryByTestId("developer-dbx-preview-table")).toBeNull();
    expect(previewDatabaseExplorerRows).toHaveBeenCalledTimes(1);
  });
});
