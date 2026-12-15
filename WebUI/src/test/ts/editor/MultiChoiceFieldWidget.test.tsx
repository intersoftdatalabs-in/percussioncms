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
import { describe, expect, it, vi } from "vitest";
import { MultiChoiceFieldWidget } from "../../../main/ts/editor/widgets/MultiChoiceFieldWidget";
import type { ChoiceOption } from "../../../main/ts/editor/choiceField";
import { renderA11yGate } from "../contentExplorer/a11y";

const OPTIONS: ChoiceOption[] = [
  { value: "news", label: "News" },
  { value: "events", label: "Events" },
  { value: "sports", label: "Sports" },
];

describe("MultiChoiceFieldWidget (#8170)", () => {
  it("renders checkboxes and joins selections on the newline wire format", async () => {
    const onChange = vi.fn();
    const onChoices = vi.fn();
    const { container } = render(
      <label>
        Tags
        <MultiChoiceFieldWidget
          name="tags"
          value={"news\nevents"}
          readOnly={false}
          variant="checkbox"
          loadChoices={async () => OPTIONS}
          onChoices={onChoices}
          onChange={onChange}
        />
      </label>,
    );
    const group = await screen.findByRole("group");
    expect(group.getAttribute("data-editor-kind")).toBe("multichoice");
    const news = screen.getByDisplayValue("news");
    const sports = screen.getByDisplayValue("sports");
    expect(news).toBeChecked();
    expect(sports).not.toBeChecked();
    fireEvent.click(sports);
    expect(onChange).toHaveBeenCalledWith("news\nevents\nsports");
    await waitFor(() => expect(onChoices).toHaveBeenCalledWith(OPTIONS));
    await renderA11yGate(container);
  });

  it("renders a multi-select dropdown that round-trips the wire value", async () => {
    const onChange = vi.fn();
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\nevents"}
        readOnly={false}
        loadChoices={async () => OPTIONS}
        onChange={onChange}
      />,
    );
    const select = (await screen.findByText("Sports")).closest("select");
    expect(select).not.toBeNull();
    const multi = select as HTMLSelectElement;
    expect(multi.multiple).toBe(true);
    const selected = Array.from(multi.selectedOptions, (opt) => opt.value);
    expect(selected).toEqual(["news", "events"]);
    for (const opt of Array.from(multi.options)) {
      opt.selected = opt.value === "news" || opt.value === "sports";
    }
    fireEvent.change(multi);
    expect(onChange).toHaveBeenCalledWith("news\nsports");
  });

  it("falls back to a one-value-per-line textarea without a catalog", async () => {
    const onChange = vi.fn();
    const onChoices = vi.fn();
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\nevents"}
        readOnly={false}
        variant="checkbox"
        loadChoices={async () => []}
        onChoices={onChoices}
        onChange={onChange}
      />,
    );
    const area = await screen.findByTestId("editor-field-tags");
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-tags").getAttribute("data-choice-fallback"),
      ).toBe("textarea");
    });
    const fallback = screen.getByTestId("editor-field-tags");
    expect(fallback).toHaveValue("news\nevents");
    fireEvent.change(fallback, { target: { value: "news\nsports" } });
    expect(onChange).toHaveBeenCalledWith("news\nsports");
    expect(onChoices).not.toHaveBeenCalled();
  });

  it("keeps outside-catalog values visible instead of dropping them", async () => {
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\nmystery"}
        readOnly={false}
        variant="checkbox"
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    await screen.findByRole("group");
    const mystery = screen.getByDisplayValue("mystery");
    expect(mystery).toBeChecked();
  });

  it("clears every selection with the clear button", async () => {
    const onChange = vi.fn();
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\nevents"}
        readOnly={false}
        variant="checkbox"
        loadChoices={async () => OPTIONS}
        onChange={onChange}
      />,
    );
    await screen.findByRole("group");
    fireEvent.click(screen.getByTestId("editor-multichoice-clear-tags"));
    expect(onChange).toHaveBeenCalledWith("");
  });

  it("keeps a required checkbox group with an error free of serious/critical a11y violations", async () => {
    // aria-required is not permitted on role="group" (axe aria-allowed-attr,
    // critical), so requiredness is conveyed by the row label marker and the
    // required-field save gate instead; aria-invalid stays (global state).
    const { container } = render(
      <div>
        <span id="tags-label">Tags</span>
        <MultiChoiceFieldWidget
          name="tags"
          value="news"
          readOnly={false}
          variant="checkbox"
          required
          invalid
          labelledById="tags-label"
          describedById="tags-error"
          loadChoices={async () => OPTIONS}
          onChange={() => {}}
        />
        <span id="tags-error">Select at least one tag.</span>
      </div>,
    );
    const group = await screen.findByRole("group");
    expect(group.getAttribute("aria-required")).toBeNull();
    expect(group.getAttribute("aria-invalid")).toBe("true");
    await renderA11yGate(container);
  });

  it("renders the empty-catalog fallback when loadChoices is omitted", async () => {
    // The omitted-prop path uses the stable module-level default loader, so
    // the [loadChoices] effect runs once instead of looping render→fetch.
    const onChange = vi.fn();
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\nevents"}
        readOnly={false}
        variant="checkbox"
        onChange={onChange}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-tags").getAttribute("data-choice-fallback"),
      ).toBe("textarea");
    });
    expect(screen.getByTestId("editor-field-tags")).toHaveValue("news\nevents");
  });

  it("treats whitespace-padded known values as selected instead of drafts (#8267)", async () => {
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\n events "}
        readOnly={false}
        variant="checkbox"
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    await screen.findByRole("group");
    expect(screen.getByDisplayValue("news")).toBeChecked();
    // Surrounding whitespace is not significant: " events " matches the
    // catalog entry, so it renders checked and never as an outside-catalog
    // draft (the save gate trims per part the same way).
    expect(screen.getByDisplayValue("events")).toBeChecked();
    expect(screen.queryByDisplayValue(" events ")).toBeNull();
  });

  it("selects whitespace-padded known values in the dropdown without draft options (#8267)", async () => {
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\n events "}
        readOnly={false}
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    const select = (await screen.findByText("Sports")).closest("select");
    expect(select).not.toBeNull();
    const multi = select as HTMLSelectElement;
    const selected = Array.from(multi.selectedOptions, (opt) => opt.value);
    expect(selected).toEqual(["news", "events"]);
    expect(
      Array.from(multi.options, (opt) => opt.value).filter((v) => v.trim() !== v),
    ).toEqual([]);
  });

  it("still surfaces a genuinely unknown value as a draft after trimming (#8267)", async () => {
    render(
      <MultiChoiceFieldWidget
        name="tags"
        value={"news\n mystery "}
        readOnly={false}
        variant="checkbox"
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    await screen.findByRole("group");
    // Real value difference still detected: the trimmed unknown renders as
    // a checked draft, not silently dropped or folded into the catalog.
    const mystery = screen.getByDisplayValue("mystery");
    expect(mystery).toBeChecked();
  });
});
