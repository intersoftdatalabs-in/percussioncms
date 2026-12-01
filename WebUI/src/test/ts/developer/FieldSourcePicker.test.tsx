/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import { fireEvent, render, screen } from "@testing-library/react";
import React from "react";
import { describe, expect, it, vi } from "vitest";
import {
  FieldSourcePicker,
  type FieldSourceOption,
} from "../../../main/ts/developer/FieldSourcePicker";

const OPTIONS: FieldSourceOption[] = [
  { source: "sys_title", label: "Content Title" },
  { source: "sys_statename", label: "State" },
];

function renderPicker(overrides: Partial<React.ComponentProps<typeof FieldSourcePicker>> = {}) {
  const onChange = vi.fn();
  const onAdd = vi.fn();
  render(
    <FieldSourcePicker
      selectId="shared-field-source"
      selectTestId="shared-field-source-select"
      addTestId="shared-field-source-add"
      pickerLabel="Field to add"
      addLabel="Add field"
      noneLabel="None"
      options={OPTIONS}
      value=""
      busy={false}
      canAdd={false}
      onChange={onChange}
      onAdd={onAdd}
      {...overrides}
    />,
  );
  return { onChange, onAdd };
}

describe("FieldSourcePicker shared UI-08 picker (#7492)", () => {
  it("lists catalog options as label + source with an em-dash placeholder", () => {
    renderPicker();
    const select = screen.getByTestId("shared-field-source-select");
    const texts = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
    expect(texts[0]).toBe("—");
    expect(texts).toContain("Content Title (sys_title)");
    expect(texts).toContain("State (sys_statename)");
  });

  it("forwards select changes and add clicks", () => {
    const { onChange, onAdd } = renderPicker({ value: "sys_title", canAdd: true });
    fireEvent.change(screen.getByTestId("shared-field-source-select"), {
      target: { value: "sys_statename" },
    });
    expect(onChange).toHaveBeenCalledWith("sys_statename");
    fireEvent.click(screen.getByTestId("shared-field-source-add"));
    expect(onAdd).toHaveBeenCalledTimes(1);
  });

  it("disables Add when the value is not valid", () => {
    renderPicker({ value: "", canAdd: false });
    expect(screen.getByTestId("shared-field-source-add")).toBeDisabled();
  });

  it("disables every control while busy", () => {
    const { onAdd } = renderPicker({ value: "sys_title", canAdd: true, busy: true });
    expect(screen.getByTestId("shared-field-source-select")).toBeDisabled();
    expect(screen.getByTestId("shared-field-source-add")).toBeDisabled();
    fireEvent.click(screen.getByTestId("shared-field-source-add"));
    expect(onAdd).not.toHaveBeenCalled();
  });

  it("shows the none label and disables the select when the catalog is empty", () => {
    renderPicker({ options: [] });
    const select = screen.getByTestId("shared-field-source-select");
    expect(select).toBeDisabled();
    const texts = Array.from(select.querySelectorAll("option")).map((o) => o.textContent);
    expect(texts).toEqual(["None"]);
    expect(screen.getByTestId("shared-field-source-add")).toBeDisabled();
  });

  it("renders per-surface extras between the select and the Add button", () => {
    renderPicker({
      renderExtras: () => <input data-testid="shared-extras-op" aria-label="Operator" />,
    });
    expect(screen.getByTestId("shared-extras-op")).toBeTruthy();
    const container = screen.getByTestId("shared-field-source-select").parentElement
      ?.parentElement as HTMLElement;
    const order = Array.from(container.querySelectorAll("[data-testid]")).map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(order.indexOf("shared-field-source-select")).toBeLessThan(
      order.indexOf("shared-extras-op"),
    );
    expect(order.indexOf("shared-extras-op")).toBeLessThan(
      order.indexOf("shared-field-source-add"),
    );
  });
});
