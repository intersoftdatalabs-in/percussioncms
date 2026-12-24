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
import { describe, expect, it, vi } from "vitest";
import { AssemblerPicker } from "@/design/AssemblerPicker";
import {
  ASSEMBLER_OPTIONS,
  DEFAULT_CREATE_ASSEMBLER,
} from "@/design/assemblerOptions";

function select(): HTMLSelectElement {
  return screen.getByTestId(
    "design-tpl-assembler-select",
  ) as HTMLSelectElement;
}

describe("AssemblerPicker (#8952)", () => {
  it("renders the assembler heading, hint, and catalog options with recommended stars", () => {
    render(
      <AssemblerPicker value={DEFAULT_CREATE_ASSEMBLER} onChange={vi.fn()} />,
    );
    expect(screen.getByTestId("design-tpl-assembler")).toBeTruthy();
    expect(screen.getByLabelText("Assembler")).toBe(select());
    expect(select().value).toBe(DEFAULT_CREATE_ASSEMBLER);

    const options = Array.from(select().options);
    expect(options).toHaveLength(ASSEMBLER_OPTIONS.length);
    // First catalog entry is recommended: label carries the star and the
    // short extension name after the em dash.
    expect(options[0].textContent).toContain("★");
    expect(options[0].textContent).toContain("htmlAssembler");
    expect(options[0].title).toBe(ASSEMBLER_OPTIONS[0].hint);
    // Non-recommended entries carry no star.
    const legacy = options.find((o) =>
      o.value.endsWith("legacyAssembler"),
    );
    expect(legacy?.textContent).not.toContain("★");
  });

  it("prepends a custom current assembler outside the catalog", () => {
    const custom = "Java/global/percussion/assembly/customAssembler";
    render(<AssemblerPicker value={custom} onChange={vi.fn()} />);
    const options = Array.from(select().options);
    expect(options).toHaveLength(ASSEMBLER_OPTIONS.length + 1);
    expect(options[0].value).toBe(custom);
    expect(options[0].textContent).toContain("Current (custom)");
    expect(options[0].textContent).toContain("customAssembler");
    expect(select().value).toBe(custom);
  });

  it("does not duplicate a catalog value and tolerates an empty value", () => {
    const { rerender } = render(
      <AssemblerPicker value={DEFAULT_CREATE_ASSEMBLER} onChange={vi.fn()} />,
    );
    const values = Array.from(select().options).map((o) => o.value);
    expect(new Set(values).size).toBe(values.length);

    rerender(<AssemblerPicker value="" onChange={vi.fn()} />);
    const emptyOptions = Array.from(select().options);
    expect(emptyOptions).toHaveLength(ASSEMBLER_OPTIONS.length);
    // No custom row is prepended for a blank current value; the native
    // select falls back to the first catalog option when none matches.
    expect(emptyOptions[0].textContent).not.toContain("Current (custom)");
    expect(select().value).toBe(emptyOptions[0].value);
  });

  it("reports changes and honors the disabled flag", () => {
    const onChange = vi.fn();
    const { rerender } = render(
      <AssemblerPicker value={DEFAULT_CREATE_ASSEMBLER} onChange={onChange} />,
    );
    const target = ASSEMBLER_OPTIONS.find((o) =>
      o.value.endsWith("velocityAssembler"),
    );
    expect(target).toBeTruthy();
    fireEvent.change(select(), { target: { value: target?.value } });
    expect(onChange).toHaveBeenCalledWith(target?.value);

    rerender(
      <AssemblerPicker
        value={DEFAULT_CREATE_ASSEMBLER}
        disabled
        onChange={onChange}
      />,
    );
    expect(select().disabled).toBe(true);
  });
});
