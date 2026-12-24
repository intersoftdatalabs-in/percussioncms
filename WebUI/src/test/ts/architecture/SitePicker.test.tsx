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
import { SitePicker } from "@/architecture/SitePicker";
import { MKD_LANG_IGNORE_ATTR } from "@/i18n/mkdLangIgnore";

const SITES = [{ name: "Alpha" }, { name: "Beta Site" }];

function select(): HTMLSelectElement {
  return screen.getByTestId(
    "architecture-site-select",
  ) as HTMLSelectElement;
}

describe("SitePicker (#8952)", () => {
  it("renders placeholder plus one option per site and marks the selection", () => {
    render(
      <SitePicker sites={SITES} selectedSite="Beta Site" onChange={vi.fn()} />,
    );
    expect(screen.getByTestId("architecture-site-picker")).toBeTruthy();
    // Label is wired to the native select via htmlFor/id.
    expect(screen.getByLabelText("Site")).toBe(select());
    const options = Array.from(select().options).map((o) => o.textContent);
    expect(options).toEqual(["Select a site…", "Alpha", "Beta Site"]);
    expect(select().value).toBe("Beta Site");
    // Site names are user data, not catalog chrome: mkd ignores them.
    expect(
      select().options[1].getAttribute(MKD_LANG_IGNORE_ATTR),
    ).toBe("1");
  });

  it("treats a null selection as the placeholder value", () => {
    render(<SitePicker sites={SITES} selectedSite={null} onChange={vi.fn()} />);
    expect(select().value).toBe("");
    expect(select().disabled).toBe(false);
  });

  it("reports the chosen site name and maps the placeholder back to null", () => {
    const onChange = vi.fn();
    render(
      <SitePicker sites={SITES} selectedSite={null} onChange={onChange} />,
    );
    fireEvent.change(select(), { target: { value: "Alpha" } });
    expect(onChange).toHaveBeenLastCalledWith("Alpha");
    fireEvent.change(select(), { target: { value: "" } });
    expect(onChange).toHaveBeenLastCalledWith(null);
  });

  it("disables the select while loading, when disabled, or with no sites", () => {
    const { rerender } = render(
      <SitePicker sites={SITES} selectedSite="Alpha" loading onChange={vi.fn()} />,
    );
    expect(select().disabled).toBe(true);
    expect(select().getAttribute("aria-busy")).toBe("true");

    rerender(
      <SitePicker sites={SITES} selectedSite="Alpha" disabled onChange={vi.fn()} />,
    );
    expect(select().disabled).toBe(true);
    expect(select().getAttribute("aria-busy")).toBeNull();

    rerender(<SitePicker sites={[]} selectedSite={null} onChange={vi.fn()} />);
    expect(select().disabled).toBe(true);
    expect(Array.from(select().options)).toHaveLength(1);
  });
});
