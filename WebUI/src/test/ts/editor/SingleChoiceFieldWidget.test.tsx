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
import { SingleChoiceFieldWidget } from "../../../main/ts/editor/widgets/SingleChoiceFieldWidget";
import type { ChoiceOption } from "../../../main/ts/editor/choiceField";
import { renderA11yGate } from "../contentExplorer/a11y";

const OPTIONS: ChoiceOption[] = [
  { value: "red", label: "Red" },
  { value: "blue", label: "Blue" },
];

describe("SingleChoiceFieldWidget (#8170)", () => {
  it("renders a dropdown from the loaded catalog and reports choices", async () => {
    const onChange = vi.fn();
    const onChoices = vi.fn();
    const { container } = render(
      <label>
        Color
        <SingleChoiceFieldWidget
          name="color"
          value="red"
          readOnly={false}
          loadChoices={async () => OPTIONS}
          onChoices={onChoices}
          onChange={onChange}
        />
      </label>,
    );
    // Options render only after the catalog loads.
    await screen.findByText("Blue");
    const select = screen.getByTestId("editor-field-color");
    expect(select.getAttribute("data-editor-kind")).toBe("singlechoice");
    expect(select).toHaveValue("red");
    fireEvent.change(select, { target: { value: "blue" } });
    expect(onChange).toHaveBeenCalledWith("blue");
    await waitFor(() => expect(onChoices).toHaveBeenCalledWith(OPTIONS));
    await renderA11yGate(container);
  });

  it("renders radios for the radio variant", async () => {
    const onChange = vi.fn();
    render(
      <SingleChoiceFieldWidget
        name="color"
        value=""
        readOnly={false}
        variant="radio"
        loadChoices={async () => OPTIONS}
        onChange={onChange}
      />,
    );
    const group = await screen.findByRole("radiogroup");
    expect(group.getAttribute("data-editor-kind")).toBe("singlechoice");
    const blue = screen.getByDisplayValue("blue");
    fireEvent.click(blue);
    expect(onChange).toHaveBeenCalledWith("blue");
  });

  it("shows the stored value when it is outside the catalog", async () => {
    render(
      <SingleChoiceFieldWidget
        name="color"
        value="mauve"
        readOnly={false}
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    await screen.findByText("Blue");
    const select = screen.getByTestId("editor-field-color");
    expect(select).toHaveValue("mauve");
    expect(screen.getByText("mauve")).toBeTruthy();
  });

  it("falls back to a text input when the catalog is empty", async () => {
    const onChange = vi.fn();
    const onChoices = vi.fn();
    render(
      <SingleChoiceFieldWidget
        name="color"
        value="typed"
        readOnly={false}
        loadChoices={async () => []}
        onChoices={onChoices}
        onChange={onChange}
      />,
    );
    const input = await screen.findByTestId("editor-field-color");
    // The loading select and the fallback share a testid: poll until the
    // fallback replaces the loading state instead of pinning the first node.
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-color").getAttribute("data-choice-fallback"),
      ).toBe("text");
    });
    fireEvent.change(screen.getByTestId("editor-field-color"), {
      target: { value: "other" },
    });
    expect(onChange).toHaveBeenCalledWith("other");
    // A catalog-less field publishes nothing, so save never blocks on it.
    await waitFor(() => expect(input).toBeTruthy());
    expect(onChoices).not.toHaveBeenCalled();
  });

  it("keeps the value editable as text when the catalog load fails", async () => {
    render(
      <SingleChoiceFieldWidget
        name="color"
        value="kept"
        readOnly={false}
        loadChoices={async () => {
          throw new Error("down");
        }}
        onChange={() => {}}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-color").getAttribute("data-choice-fallback"),
      ).toBe("text");
    });
    const input = screen.getByTestId("editor-field-color");
    expect(input).toHaveValue("kept");
  });

  it("disables the widget and hides clear in read-only mode", async () => {
    render(
      <SingleChoiceFieldWidget
        name="color"
        value="red"
        readOnly
        loadChoices={async () => OPTIONS}
        onChange={() => {}}
      />,
    );
    await screen.findByText("Blue");
    const select = screen.getByTestId("editor-field-color");
    expect(select).toBeDisabled();
    expect(screen.queryByTestId("editor-singlechoice-clear-color")).toBeNull();
  });

  it("renders the empty-catalog fallback when loadChoices is omitted", async () => {
    // The omitted-prop path uses the stable module-level default loader, so
    // the [loadChoices] effect runs once instead of looping render→fetch.
    render(
      <SingleChoiceFieldWidget
        name="color"
        value="typed"
        readOnly={false}
        onChange={() => {}}
      />,
    );
    await waitFor(() => {
      expect(
        screen.getByTestId("editor-field-color").getAttribute("data-choice-fallback"),
      ).toBe("text");
    });
    expect(screen.getByTestId("editor-field-color")).toHaveValue("typed");
  });
});
