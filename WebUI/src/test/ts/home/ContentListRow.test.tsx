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

import { describe, it, expect, vi, beforeEach } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { ContentListRow } from "@/home/components/ContentListRow";

describe("ContentListRow row actions (#8543)", () => {
  beforeEach(() => {
    (window as unknown as { I18N: { message: (k: string) => string } }).I18N = {
      message: (key: string) => key,
    };
  });

  it("renders Preview/Copy/Delete and gates delete behind confirmation", () => {
    const onPreview = vi.fn();
    const onCopy = vi.fn();
    const onDelete = vi.fn();
    const item = { id: "1", name: "Page A", path: "/Sites/Demo/a" };
    render(
      <ContentListRow
        item={item}
        testIdPrefix="row"
        onPreview={onPreview}
        onCopy={onCopy}
        onDelete={onDelete}
      />,
    );
    fireEvent.click(screen.getByTestId("row-preview"));
    expect(onPreview).toHaveBeenCalledWith(item);
    fireEvent.click(screen.getByTestId("row-copy"));
    expect(onCopy).toHaveBeenCalledWith(item);

    fireEvent.click(screen.getByTestId("row-delete"));
    expect(screen.getByTestId("row-delete-confirm-bar")).toBeDefined();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("row-delete-cancel"));
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByTestId("row-delete"));
    fireEvent.click(screen.getByTestId("row-delete-confirm"));
    expect(onDelete).toHaveBeenCalledWith(item);
  });

  it("hides Preview/Copy/Delete for folder rows", () => {
    render(
      <ContentListRow
        item={{ id: "f1", name: "Blog", path: "/Sites/Demo/blog", folder: true }}
        testIdPrefix="folder-row"
        onPreview={vi.fn()}
        onCopy={vi.fn()}
        onDelete={vi.fn()}
      />,
    );
    expect(screen.queryByTestId("folder-row-preview")).toBeNull();
    expect(screen.queryByTestId("folder-row-copy")).toBeNull();
    expect(screen.queryByTestId("folder-row-delete")).toBeNull();
  });
});
