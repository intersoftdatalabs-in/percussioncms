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

import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EditorRelatedContentPanel } from "../../../main/ts/editor/EditorRelatedContentPanel";

const canvas = {
  ownerId: 42,
  templateId: 7,
  slots: [{ slotId: 9, name: "content", label: "Content", items: [] }],
};

const FOLDER_CHILDREN = [
  { name: "News", path: "/Sites/News/", type: "folder" },
  { id: "1-101-77", name: "About", path: "/Sites/About", type: "page" },
  { id: "88", name: "Logo", path: "/Assets/logo", category: "asset" },
];

function okRelation(request: {
  ownerId: number;
  dependentId: number;
  slotId: number;
  templateId: number;
}) {
  return {
    relationshipId: request.dependentId,
    ownerId: request.ownerId,
    dependentId: request.dependentId,
    slotId: request.slotId,
    templateId: request.templateId,
    sortRank: 0,
  };
}

function panelProps(overrides: Record<string, unknown> = {}) {
  return {
    itemId: "42",
    loadCanvas: async () => canvas,
    loadLocal: async () => ({ count: 0, links: [] }),
    listFolder: vi.fn().mockResolvedValue(FOLDER_CHILDREN),
    insertRelationship: vi.fn().mockImplementation(async (request: {
      ownerId: number;
      dependentId: number;
      slotId: number;
      templateId: number;
    }) => okRelation(request)),
    ...overrides,
  };
}

describe("EditorRelatedContentPanel bulk attach (#7525)", () => {
  afterEach(() => {
    cleanup();
  });

  it("attaches every picked item and reports attached counts", async () => {
    const insertRelationship = vi
      .fn()
      .mockImplementation(async (request: {
        ownerId: number;
        dependentId: number;
        slotId: number;
        templateId: number;
      }) => okRelation(request));
    render(<EditorRelatedContentPanel {...panelProps({ insertRelationship })} />);
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-bulk-attach"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    const toggles = screen.getAllByTestId("editor-related-bulk-toggle");
    expect(toggles).toHaveLength(2);
    fireEvent.click(toggles[0]);
    fireEvent.click(toggles[1]);
    expect(screen.getByTestId("editor-related-bulk-selected")).toHaveTextContent("2");
    fireEvent.click(screen.getByTestId("editor-related-bulk-run"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-summary")).toHaveTextContent(
        /Attached 2, skipped 0, failed 0/,
      );
    });
    const rows = screen.getAllByTestId("editor-related-bulk-row");
    expect(rows.filter((row) => row.getAttribute("data-outcome") === "attached")).toHaveLength(2);
    expect(insertRelationship).toHaveBeenCalledTimes(2);
    expect(insertRelationship).toHaveBeenNthCalledWith(1, {
      ownerId: 42,
      dependentId: 77,
      slotId: 9,
      templateId: 7,
    });
    expect(insertRelationship).toHaveBeenNthCalledWith(2, {
      ownerId: 42,
      dependentId: 88,
      slotId: 9,
      templateId: 7,
    });
  });

  it("cancel selects nothing and calls nothing", async () => {
    const insertRelationship = vi.fn();
    render(<EditorRelatedContentPanel {...panelProps({ insertRelationship })} />);
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-bulk-attach"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    fireEvent.click(screen.getAllByTestId("editor-related-bulk-toggle")[0]);
    fireEvent.click(screen.getByTestId("editor-related-bulk-cancel"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-dialog")).toBeNull();
    });
    expect(insertRelationship).not.toHaveBeenCalled();
  });

  it("keeps HTTP failures in the report instead of success", async () => {
    const insertRelationship = vi
      .fn()
      .mockRejectedValueOnce({ status: 409 })
      .mockImplementation(async (request: {
        ownerId: number;
        dependentId: number;
        slotId: number;
        templateId: number;
      }) => okRelation(request));
    render(<EditorRelatedContentPanel {...panelProps({ insertRelationship })} />);
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-bulk-attach"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    const toggles = screen.getAllByTestId("editor-related-bulk-toggle");
    fireEvent.click(toggles[0]);
    fireEvent.click(toggles[1]);
    fireEvent.click(screen.getByTestId("editor-related-bulk-run"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-summary")).toHaveTextContent(
        /Attached 1, skipped 0, failed 1/,
      );
    });
    const rows = screen.getAllByTestId("editor-related-bulk-row");
    expect(rows.filter((row) => row.getAttribute("data-outcome") === "failed")).toHaveLength(1);
    expect(rows.filter((row) => row.getAttribute("data-outcome") === "attached")).toHaveLength(1);
    expect(insertRelationship).toHaveBeenCalledTimes(2);
  });

  it("Escape closes the bulk dialog and calls nothing", async () => {    const insertRelationship = vi.fn();
    render(<EditorRelatedContentPanel {...panelProps({ insertRelationship })} />);
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    const opener = screen.getByTestId("editor-related-bulk-attach");
    fireEvent.click(opener);
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-dialog")).toBeNull();
    });
    expect(insertRelationship).not.toHaveBeenCalled();
  });

  it("reloads the list when the report closes after attaches", async () => {
    const loadCanvas = vi.fn().mockResolvedValue(canvas);
    render(
      <EditorRelatedContentPanel
        {...panelProps({
          loadCanvas,
          loadLocal: async () => ({ count: 0, links: [] }),
        })}
      />,
    );
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-attach")).toBeTruthy();
    });
    fireEvent.click(screen.getByTestId("editor-related-bulk-attach"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-dialog")).toBeTruthy();
    });
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-loading")).toBeNull();
    });
    fireEvent.click(screen.getAllByTestId("editor-related-bulk-toggle")[0]);
    fireEvent.click(screen.getByTestId("editor-related-bulk-run"));
    await waitFor(() => {
      expect(screen.getByTestId("editor-related-bulk-summary")).toBeTruthy();
    });
    expect(loadCanvas).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByTestId("editor-related-bulk-close"));
    await waitFor(() => {
      expect(screen.queryByTestId("editor-related-bulk-dialog")).toBeNull();
    });
    await waitFor(() => {
      expect(loadCanvas).toHaveBeenCalledTimes(2);
    });
  });
});
