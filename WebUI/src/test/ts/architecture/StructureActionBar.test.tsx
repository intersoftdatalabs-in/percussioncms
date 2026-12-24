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
import {
  StructureActionBar,
  type StructureActionBarProps,
} from "@/architecture/StructureActionBar";

const ACTION_TESTIDS = [
  "architecture-action-create",
  "architecture-action-create-blog",
  "architecture-action-create-from-folder",
  "architecture-action-create-section-link",
  "architecture-action-create-external-link",
  "architecture-action-landing",
  "architecture-action-edit-link",
  "architecture-action-rename",
  "architecture-action-properties",
  "architecture-action-blog-posts",
  "architecture-action-folder-acl",
  "architecture-action-move",
  "architecture-action-move-up",
  "architecture-action-move-down",
  "architecture-action-convert-to-folder",
  "architecture-action-delete",
] as const;

function allAllowedProps(
  overrides: Partial<StructureActionBarProps> = {},
): StructureActionBarProps {
  const handler = () => vi.fn();
  return {
    busy: false,
    canCreate: true,
    canCreateBlog: true,
    canCreateFromFolder: true,
    canConvertToFolder: true,
    canCreateSectionLink: true,
    canCreateExternalLink: true,
    canLanding: true,
    canEditLink: true,
    canRename: true,
    canProperties: true,
    canBlogPosts: true,
    canFolderAcl: true,
    canMove: true,
    canMoveUp: true,
    canMoveDown: true,
    canDelete: true,
    onCreate: handler(),
    onCreateBlog: handler(),
    onCreateFromFolder: handler(),
    onConvertToFolder: handler(),
    onCreateSectionLink: handler(),
    onCreateExternalLink: handler(),
    onLanding: handler(),
    onEditLink: handler(),
    onRename: handler(),
    onProperties: handler(),
    onBlogPosts: handler(),
    onFolderAcl: handler(),
    onMove: handler(),
    onMoveUp: handler(),
    onMoveDown: handler(),
    onDelete: handler(),
    ...overrides,
  };
}

function button(testid: string): HTMLButtonElement {
  return screen.getByTestId(testid) as HTMLButtonElement;
}

describe("StructureActionBar (#8952)", () => {
  it("renders every action enabled when permitted and idle, without a busy hint", () => {
    render(<StructureActionBar {...allAllowedProps()} />);
    expect(
      screen.getByTestId("architecture-structure-actions").getAttribute("role"),
    ).toBe("toolbar");
    for (const testid of ACTION_TESTIDS) {
      expect(button(testid).disabled, testid).toBe(false);
    }
    expect(screen.queryByTestId("architecture-action-busy")).toBeNull();
  });

  it("disables all actions and shows the busy hint while busy", () => {
    render(<StructureActionBar {...allAllowedProps({ busy: true })} />);
    for (const testid of ACTION_TESTIDS) {
      expect(button(testid).disabled, testid).toBe(true);
    }
    expect(screen.getByTestId("architecture-action-busy").textContent).toBe(
      "Working…",
    );
  });

  it("disables only the actions whose can* flag is false", () => {
    render(
      <StructureActionBar
        {...allAllowedProps({
          canCreateBlog: false,
          canMoveUp: false,
          canDelete: false,
        })}
      />,
    );
    expect(button("architecture-action-create-blog").disabled).toBe(true);
    expect(button("architecture-action-move-up").disabled).toBe(true);
    expect(button("architecture-action-delete").disabled).toBe(true);
    // Neighbours stay enabled: gating is per-action, not all-or-nothing.
    expect(button("architecture-action-create").disabled).toBe(false);
    expect(button("architecture-action-move-down").disabled).toBe(false);
    expect(button("architecture-action-rename").disabled).toBe(false);
  });

  it("fires the matching handler for each clicked action", () => {
    const props = allAllowedProps();
    render(<StructureActionBar {...props} />);
    fireEvent.click(button("architecture-action-create"));
    expect(props.onCreate).toHaveBeenCalledTimes(1);
    expect(props.onCreateBlog).not.toHaveBeenCalled();

    fireEvent.click(button("architecture-action-rename"));
    expect(props.onRename).toHaveBeenCalledTimes(1);

    fireEvent.click(button("architecture-action-move-up"));
    expect(props.onMoveUp).toHaveBeenCalledTimes(1);

    fireEvent.click(button("architecture-action-convert-to-folder"));
    expect(props.onConvertToFolder).toHaveBeenCalledTimes(1);

    fireEvent.click(button("architecture-action-delete"));
    expect(props.onDelete).toHaveBeenCalledTimes(1);
  });
});
