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
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CatalogPickSelect } from "../../../main/ts/developer/PipelineCatalogPicker";
import {
  appendCommaToken,
  bareColumnOptions,
  datasourcePickerOptions,
  parseGuessDocumentFields,
  primaryKeyColumns,
  qualifiedColumnOptions,
  schemaFilePickerOptions,
  schemaSourceFromAppFile,
  tablePickerOptions,
} from "../../../main/ts/developer/pipelineCatalog";

afterEach(() => {
  cleanup();
});

describe("pipelineCatalog helpers (#8352)", () => {
  it("builds datasource and table picker options from live catalog rows", () => {
    expect(
      datasourcePickerOptions([
        { id: "cms", displayName: "CMS repository", repository: true },
        { id: "alt", displayName: "alt" },
      ]),
    ).toEqual([
      { value: "cms", label: "cms — CMS repository" },
      { value: "alt", label: "alt" },
    ]);
    expect(
      tablePickerOptions([{ name: "ORDERS", type: "TABLE", schema: "PUBLIC" }]),
    ).toEqual([{ value: "ORDERS", label: "ORDERS (TABLE, PUBLIC)" }]);
  });

  it("qualifies column options with the effective alias and marks primary keys", () => {
    const columns = {
      ORDERS: [
        { name: "ID", typeName: "INTEGER", nullable: false, primaryKey: true },
        { name: "ORDER_ID", typeName: "INTEGER", nullable: false, primaryKey: false },
      ],
    };
    const qualified = qualifiedColumnOptions(
      [{ alias: "o", table: "ORDERS" }],
      columns,
    );
    expect(qualified).toEqual([
      { value: "o.ID", label: "o.ID (PK)" },
      { value: "o.ORDER_ID", label: "o.ORDER_ID" },
    ]);
    expect(bareColumnOptions([{ table: "ORDERS" }], columns)).toEqual([
      { value: "ID", label: "ID (PK)" },
      { value: "ORDER_ID", label: "ORDER_ID" },
    ]);
    expect(qualifiedColumnOptions([{ alias: "", table: "ORDERS" }], columns)[0].value).toBe(
      "ORDERS.ID",
    );
    expect(primaryKeyColumns([{ table: "ORDERS" }], columns)).toEqual(["ID"]);
  });

  it("converts application files to schema picker options without traversal", () => {
    expect(schemaSourceFromAppFile("schemas/orders.json")).toBe(
      "file:///schemas/orders.json",
    );
    expect(schemaSourceFromAppFile("a b/orders.json")).toBe("file:///a%20b/orders.json");
    expect(
      schemaFilePickerOptions([
        { path: "schemas/orders.json", directory: false },
        { path: "schemas", directory: true },
        { path: "../escape.json", directory: false },
      ]),
    ).toEqual([{ value: "file:///schemas/orders.json", label: "schemas/orders.json" }]);
  });

  it("parses Guess document fields and appends key tokens idempotently", () => {
    expect(parseGuessDocumentFields("id, orderId\nid, /root/name")).toEqual([
      "id",
      "orderId",
      "/root/name",
    ]);
    expect(appendCommaToken("", "o.ID")).toBe("o.ID");
    expect(appendCommaToken("o.ID", "o.ID")).toBe("o.ID");
    expect(appendCommaToken("o.ID", "o.NAME")).toBe("o.ID, o.NAME");
  });

  it("CatalogPickSelect emits the chosen catalog option and preserves custom value", () => {
    const onChange = vi.fn();
    render(
      React.createElement(CatalogPickSelect, {
        selectTestId: "pick",
        ariaLabel: "Pick thing",
        value: "custom",
        options: [{ value: "cms", label: "cms" }],
        onChange,
        placeholder: "Pick",
      }),
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual(["", "custom", "cms"]);
    fireEvent.change(select, { target: { value: "cms" } });
    expect(onChange).toHaveBeenCalledWith("cms");
  });
});
