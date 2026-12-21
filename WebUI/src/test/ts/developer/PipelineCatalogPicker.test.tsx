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
import type { CatalogPickerOption } from "../../../main/ts/developer/pipelineCatalog";
import { CatalogPickSelect } from "../../../main/ts/developer/PipelineCatalogPicker";

const options: CatalogPickerOption[] = [
  { value: "cms", label: "cms" },
  { value: "orders", label: "Orders schema" },
];

describe("PipelineCatalogPicker CatalogPickSelect", () => {
  it("renders placeholder, test id, aria label, and catalog options", () => {
    render(
      <CatalogPickSelect
        selectTestId="pick"
        ariaLabel="Pick datasource"
        value=""
        options={options}
        onChange={vi.fn()}
      />,
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.getAttribute("aria-label")).toBe("Pick datasource");
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "",
      "cms",
      "orders",
    ]);
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Catalog...",
      "cms",
      "Orders schema",
    ]);
    expect(select.value).toBe("");
    expect(select.style.maxWidth).toBe("16rem");
  });

  it("honors a custom placeholder and falls back to option value as label", () => {
    render(
      <CatalogPickSelect
        selectTestId="pick"
        ariaLabel="Pick"
        value="a"
        options={[{ value: "a" }, { value: "b", label: "Bee" }]}
        onChange={vi.fn()}
        placeholder="Choose a value"
      />,
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      "Choose a value",
      "a",
      "Bee",
    ]);
    // Current value is present in the list, so no duplicate custom option is added.
    expect(select.options).toHaveLength(3);
    expect(select.value).toBe("a");
  });

  it("preserves a custom value that is not in the catalog list", () => {
    render(
      <CatalogPickSelect
        selectTestId="pick"
        ariaLabel="Pick"
        value="custom/value"
        options={options}
        onChange={vi.fn()}
      />,
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      "",
      "custom/value",
      "cms",
      "orders",
    ]);
    expect(select.options[1].textContent).toBe("custom/value");
    expect(select.value).toBe("custom/value");
  });

  it("emits the chosen option through onChange and respects disabled", () => {
    const onChange = vi.fn();
    render(
      <CatalogPickSelect
        selectTestId="pick"
        ariaLabel="Pick"
        value=""
        options={options}
        onChange={onChange}
        disabled
      />,
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(select.disabled).toBe(true);
    fireEvent.change(select, { target: { value: "orders" } });
    expect(onChange).toHaveBeenCalledWith("orders");
  });

  it("merges custom style over the default max width and tolerates missing options", () => {
    render(
      <CatalogPickSelect
        selectTestId="pick"
        ariaLabel="Pick"
        value=""
        options={undefined as unknown as CatalogPickerOption[]}
        onChange={vi.fn()}
        style={{ maxWidth: "8rem", width: "12rem" }}
      />,
    );
    const select = screen.getByTestId("pick") as HTMLSelectElement;
    expect(select.style.maxWidth).toBe("8rem");
    expect(select.style.width).toBe("12rem");
    expect(Array.from(select.options).map((o) => o.value)).toEqual([""]);
  });
});
