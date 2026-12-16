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
import { CheckboxTreeFieldWidget } from "../../../main/ts/editor/widgets/CheckboxTreeFieldWidget";
import type { CategoryNode } from "../../../main/ts/workflowAdmin/category/CategoriesSection";
import { renderA11yGate } from "../contentExplorer/a11y";

const NODES: CategoryNode[] = [
  {
    id: "cat1",
    title: "News",
    selectable: true,
    childNodes: [{ id: "cat2", title: "Sports", selectable: true, childNodes: [] }],
  },
  { id: "cat3", title: "Group only", selectable: false, childNodes: [] },
];

describe("CheckboxTreeFieldWidget (#8341)", () => {
  it("renders the tree and toggles the legacy delimited value", async () => {
    const onChange = vi.fn();
    const { container } = render(
      <CheckboxTreeFieldWidget
        name="categories"
        value="cat1"
        readOnly={false}
        loadTree={async () => NODES}
        onChange={onChange}
      />,
    );
    const group = await screen.findByTestId("editor-field-categories");
    expect(group.getAttribute("data-editor-kind")).toBe("checkboxtree");
    expect(screen.getByTestId("editor-checkboxtree-categories-cat1")).toBeChecked();
    const sports = screen.getByTestId("editor-checkboxtree-categories-cat2");
    expect(sports).not.toBeChecked();
    fireEvent.click(sports);
    expect(onChange).toHaveBeenCalledWith("cat1;cat2");
    // Non-selectable nodes render a disabled checkbox.
    expect(screen.getByTestId("editor-checkboxtree-categories-cat3")).toBeDisabled();
    await renderA11yGate(container);
  });

  it("disables every checkbox in read-only mode", async () => {
    const onChange = vi.fn();
    render(
      <CheckboxTreeFieldWidget
        name="categories"
        value="cat1"
        readOnly
        loadTree={async () => NODES}
        onChange={onChange}
      />,
    );
    const parent = await screen.findByTestId("editor-checkboxtree-categories-cat1");
    expect(parent).toBeDisabled();
    fireEvent.click(parent);
    expect(onChange).not.toHaveBeenCalled();
  });

  it("degrades to a text input when the tree fails to load", async () => {
    const onChange = vi.fn();
    render(
      <CheckboxTreeFieldWidget
        name="categories"
        value="cat1;cat2"
        readOnly={false}
        loadTree={async () => {
          throw new Error("offline");
        }}
        onChange={onChange}
      />,
    );
    const input = await screen.findByTestId("editor-field-categories");
    expect(input.getAttribute("data-editor-tree-failed")).toBe("true");
    expect(screen.getByRole("alert").textContent).toContain("category tree");
    fireEvent.change(input, { target: { value: "cat3" } });
    expect(onChange).toHaveBeenCalledWith("cat3");
  });

  it("shows the empty state when no node is selectable", async () => {
    render(
      <CheckboxTreeFieldWidget
        name="categories"
        value=""
        readOnly={false}
        loadTree={async () => [
          { id: "root", title: "Root", selectable: false, childNodes: [] },
        ]}
        onChange={vi.fn()}
      />,
    );
    expect(await screen.findByText("No selectable categories.")).toBeTruthy();
  });
});
