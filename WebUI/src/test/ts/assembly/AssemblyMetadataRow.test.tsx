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
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AssemblyMetadataRow } from "../../../main/ts/assembly/AssemblyMetadataRow";
import type { EditorFieldRow } from "../../../main/ts/editor/controlKinds";

function row(
  kind: EditorFieldRow["kind"],
  overrides: Partial<EditorFieldRow> = {},
): EditorFieldRow {
  return {
    name: "title",
    value: "Server value",
    label: "Title",
    readOnly: false,
    kind,
    required: false,
    ...overrides,
  };
}

describe("AssemblyMetadataRow (#9385)", () => {
  it("renders yes-no rows as a select and forwards changes", () => {
    const onValueChange = vi.fn();
    const fieldRow = row("yesno", { name: "published", required: true });
    render(
      <AssemblyMetadataRow
        row={fieldRow}
        metadataDraft={{ published: "yes" }}
        error={undefined}
        recycleBusy={false}
        onValueChange={onValueChange}
      />,
    );
    const select = screen.getByTestId(
      "assembly-metadata-field-published",
    ) as HTMLSelectElement;
    expect(select.tagName).toBe("SELECT");
    expect(select.value).toBe("yes");
    expect(screen.getByText(/Title/).textContent).toContain(" *");
    fireEvent.change(select, { target: { value: "no" } });
    expect(onValueChange).toHaveBeenCalledWith(fieldRow, "no");
  });

  it("renders long-text and HTML rows as textareas", () => {
    for (const kind of ["longtext", "html"] as const) {
      const { unmount } = render(
        <AssemblyMetadataRow
          row={row(kind, { name: "body" })}
          metadataDraft={{}}
          error={undefined}
          recycleBusy={false}
          onValueChange={vi.fn()}
        />,
      );
      expect(
        screen.getByTestId("assembly-metadata-field-body").tagName,
      ).toBe("TEXTAREA");
      unmount();
    }
  });

  it("falls back to a text input for other kinds and honors recycleBusy", () => {
    render(
      <AssemblyMetadataRow
        row={row("text")}
        metadataDraft={{}}
        error="Required"
        recycleBusy
        onValueChange={vi.fn()}
      />,
    );
    const input = screen.getByTestId(
      "assembly-metadata-field-title",
    ) as HTMLInputElement;
    expect(input.tagName).toBe("INPUT");
    expect(input.value).toBe("Server value");
    expect(input.disabled).toBe(true);
    expect(
      screen.getByTestId("assembly-metadata-error-title").textContent,
    ).toBe("Required");
  });
});
