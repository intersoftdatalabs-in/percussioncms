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

/**
 * Dedicated Vitest suite for ExplorerListColumnsPanel (#8953 / parent #4530):
 * open/close reset, locked title source, draft toggling and reordering,
 * validation, save success / fallback, HTTP error chrome, session redirect
 * suppression, busy locking, keyboard focus retention, and a11y.
 */

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SessionRedirectError } from "../../../main/ts/api/client";
import {
  ExplorerListColumnsPanel,
  listColumnLabel,
  moveListColumn,
} from "../../../main/ts/contentExplorer/ExplorerListColumnsPanel";
import { EXPLORER_MSG } from "../../../main/ts/contentExplorer/messages";
import { message } from "../../../main/ts/i18n/message";
import { renderA11yGate } from "./a11y";

type SaveColumns = (
  folderPath: string,
  columns: readonly string[],
) => Promise<{ columns: string[] }>;

function renderPanel(
  props: Partial<{
    folderPath: string | null;
    selectedSources: readonly string[];
    onSaved: (sources: string[]) => void;
    saveColumns: SaveColumns;
  }> = {},
): {
  container: HTMLElement;
  onSaved: ReturnType<typeof vi.fn>;
  saveColumns: ReturnType<typeof vi.fn>;
} {
  const onSaved = vi.fn();
  const saveColumns = vi.fn<SaveColumns>(async (_path, columns) => ({
    columns: [...columns],
  }));
  const folderPath =
    Object.prototype.hasOwnProperty.call(props, "folderPath")
      ? props.folderPath ?? null
      : "/Sites/Demo";
  const { container } = render(
    <ExplorerListColumnsPanel
      folderPath={folderPath}
      selectedSources={props.selectedSources ?? ["sys_title", "sys_workflow"]}
      onSaved={props.onSaved ?? onSaved}
      saveColumns={props.saveColumns ?? saveColumns}
    />,
  );
  return { container, onSaved, saveColumns };
}

function openPanel(): void {
  fireEvent.click(screen.getByTestId("explorer-list-columns-open"));
}

function orderLabels(): string[] {
  return screen
    .getAllByTestId(
      (id) =>
        typeof id === "string" &&
        id.startsWith("explorer-list-columns-order-item-"),
    )
    .map((el) => el.textContent ?? "");
}

describe("moveListColumn and listColumnLabel", () => {
  it("moves a column one slot without mutating the input draft", () => {
    const draft = ["sys_title", "sys_contenttypename", "sys_workflow"];
    const up = moveListColumn(draft, 2, -1);
    expect(up).toEqual(["sys_title", "sys_workflow", "sys_contenttypename"]);
    expect(draft).toEqual(["sys_title", "sys_contenttypename", "sys_workflow"]);
    expect(moveListColumn(draft, 1, 1)).toEqual([
      "sys_title",
      "sys_workflow",
      "sys_contenttypename",
    ]);
  });

  it("keeps the title source pinned at index 0 (case-insensitive)", () => {
    const draft = ["SYS_TITLE", "sys_contenttypename", "sys_workflow"];
    expect(moveListColumn(draft, 0, 1)).toEqual(draft);
    expect(moveListColumn(draft, 0, -1)).toEqual(draft);
    expect(moveListColumn(draft, 1, -1)).toEqual(draft);
    expect(moveListColumn(draft, 1, 1)).toEqual([
      "SYS_TITLE",
      "sys_workflow",
      "sys_contenttypename",
    ]);
  });

  it("returns identity copies for out-of-range indexes and boundary moves", () => {
    const draft = ["sys_title", "sys_contenttypename", "sys_workflow"];
    const noOp = moveListColumn(draft, 2, 1);
    expect(noOp).toEqual(draft);
    expect(noOp).not.toBe(draft);
    expect(moveListColumn(draft, 5, -1)).toEqual(draft);
    expect(moveListColumn(draft, -1, 1)).toEqual(draft);
  });

  it("allows free movement when the title source is not pinned first", () => {
    const draft = ["sys_workflow", "sys_statename", "sys_contenttypename"];
    expect(moveListColumn(draft, 0, 1)).toEqual([
      "sys_statename",
      "sys_workflow",
      "sys_contenttypename",
    ]);
    expect(moveListColumn(draft, 2, -1)).toEqual([
      "sys_workflow",
      "sys_contenttypename",
      "sys_statename",
    ]);
    expect(moveListColumn(draft, 0, -1)).toEqual(draft);
  });

  it("resolves catalog labels case-insensitively and falls back to the raw source", () => {
    expect(listColumnLabel("sys_title")).toBe("Content Title");
    expect(listColumnLabel("SYS_WORKFLOW")).toBe("Workflow");
    expect(listColumnLabel("sys_unknown_field")).toBe("sys_unknown_field");
  });
});

describe("ExplorerListColumnsPanel interaction and validation", () => {
  it("opens and closes the dialog and shows the open/apply chrome", () => {
    renderPanel();
    expect(screen.queryByTestId("explorer-list-columns-dialog")).toBeNull();
    expect(screen.getByTestId("explorer-list-columns-open")).toHaveTextContent(
      message(EXPLORER_MSG.LIST_COLUMNS_OPEN),
    );
    openPanel();
    const dialog = screen.getByTestId("explorer-list-columns-dialog");
    expect(dialog).toHaveAttribute("role", "dialog");
    expect(dialog).toHaveAttribute(
      "aria-label",
      message(EXPLORER_MSG.LIST_COLUMNS_OPEN),
    );
    expect(screen.getByTestId("explorer-list-columns-apply")).toHaveTextContent(
      message(EXPLORER_MSG.LIST_COLUMNS_APPLY),
    );
    openPanel();
    expect(screen.queryByTestId("explorer-list-columns-dialog")).toBeNull();
  });

  it("defaults the draft to the locked title source when nothing is selected", () => {
    renderPanel({ selectedSources: [] });
    openPanel();
    const title = screen.getByTestId("explorer-list-column-sys_title");
    expect(title).toBeChecked();
    expect(title).toBeDisabled();
    expect(screen.getByTestId("explorer-list-column-sys_workflow")).not.toBeChecked();
    expect(orderLabels()).toHaveLength(1);
    expect(orderLabels()[0]).toContain("Content Title");
  });

  it("reflects selected sources case-insensitively and keeps title locked", () => {
    renderPanel({ selectedSources: ["SYS_TITLE", "SYS_WORKFLOW"] });
    openPanel();
    expect(screen.getByTestId("explorer-list-column-sys_title")).toBeChecked();
    expect(screen.getByTestId("explorer-list-column-sys_title")).toBeDisabled();
    expect(screen.getByTestId("explorer-list-column-sys_workflow")).toBeChecked();
    expect(orderLabels()).toHaveLength(2);
    expect(orderLabels()[0]).toContain("Content Title");
    expect(orderLabels()[1]).toContain("Workflow");
  });

  it("toggles optional columns in and out of the draft order", async () => {
    renderPanel({ selectedSources: ["sys_title"] });
    openPanel();
    const workflow = screen.getByTestId("explorer-list-column-sys_workflow");
    fireEvent.click(workflow);
    await waitFor(() =>
      expect(
        screen.getByTestId("explorer-list-columns-order-item-sys_workflow"),
      ).toBeInTheDocument(),
    );
    expect(workflow).toBeChecked();
    fireEvent.click(workflow);
    await waitFor(() =>
      expect(
        screen.queryByTestId("explorer-list-columns-order-item-sys_workflow"),
      ).toBeNull(),
    );
    expect(workflow).not.toBeChecked();
  });

  it("ignores a click on the locked title source (disabled control)", () => {
    renderPanel({ selectedSources: ["sys_title", "sys_workflow"] });
    openPanel();
    const title = screen.getByTestId("explorer-list-column-sys_title");
    fireEvent.click(title);
    expect(title).toBeChecked();
    expect(
      screen.getByTestId("explorer-list-columns-order-item-sys_title"),
    ).toBeInTheDocument();
  });

  it("resets the draft to the applied sources and clears errors when reopened", async () => {
    renderPanel({ selectedSources: ["sys_title", "sys_workflow"] });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-column-sys_statename"));
    await waitFor(() =>
      expect(
        screen.getByTestId("explorer-list-columns-order-item-sys_statename"),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await waitFor(() =>
      expect(
        screen.queryByTestId("explorer-list-columns-dialog"),
      ).toBeNull(),
    );

    // Reopen: draft resets to the originally applied sources.
    openPanel();
    expect(
      screen.queryByTestId("explorer-list-columns-order-item-sys_statename"),
    ).toBeNull();
    expect(orderLabels()).toHaveLength(2);
  });

  it("clears a validation error when the dialog is closed and reopened", async () => {
    renderPanel({ folderPath: "   " });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await waitFor(() =>
      expect(
        screen.getByTestId("explorer-list-columns-error"),
      ).toBeInTheDocument(),
    );
    openPanel();
    expect(
      screen.queryByTestId("explorer-list-columns-dialog"),
    ).toBeNull();
    expect(screen.queryByTestId("explorer-list-columns-error")).toBeNull();
    openPanel();
    expect(screen.queryByTestId("explorer-list-columns-error")).toBeNull();
  });

  it("refuses Apply with blank folder path before calling the save API", async () => {
    const { saveColumns, onSaved } = renderPanel({ folderPath: "   " });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    const alert = await screen.findByTestId("explorer-list-columns-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveAttribute("data-http-status", "400");
    expect(alert).toHaveTextContent(
      message(EXPLORER_MSG.LIST_COLUMNS_NEED_FOLDER),
    );
    expect(saveColumns).not.toHaveBeenCalled();
    expect(onSaved).not.toHaveBeenCalled();
    // The dialog stays open so the operator can retry after selecting a folder.
    expect(
      screen.getByTestId("explorer-list-columns-dialog"),
    ).toBeInTheDocument();
  });

  it("refuses Apply with a null folder path before calling the save API", async () => {
    const { saveColumns } = renderPanel({ folderPath: null });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    const alert = await screen.findByTestId("explorer-list-columns-error");
    expect(alert).toHaveAttribute("data-http-status", "400");
    expect(saveColumns).not.toHaveBeenCalled();
  });
});

describe("ExplorerListColumnsPanel save behavior", () => {
  it("saves the trimmed folder path and draft, applies returned columns, and closes", async () => {
    const { saveColumns, onSaved } = renderPanel({
      folderPath: "  /Sites/Demo  ",
      selectedSources: ["sys_title", "sys_contenttypename", "sys_workflow"],
    });
    openPanel();
    fireEvent.click(
      screen.getByTestId("explorer-list-column-move-down-sys_contenttypename"),
    );
    await waitFor(() =>
      expect(orderLabels()[1]).toContain("Workflow"),
    );
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(saveColumns).toHaveBeenCalledWith("/Sites/Demo", [
      "sys_title",
      "sys_workflow",
      "sys_contenttypename",
    ]);
    expect(onSaved).toHaveBeenCalledWith([
      "sys_title",
      "sys_workflow",
      "sys_contenttypename",
    ]);
    await waitFor(() =>
      expect(
        screen.queryByTestId("explorer-list-columns-dialog"),
      ).toBeNull(),
    );
  });

  it("uses the server-returned columns when the response is non-empty", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => ({
      columns: ["sys_title", "sys_statename"],
    }));
    const { onSaved } = renderPanel({
      selectedSources: ["sys_title", "sys_workflow"],
      saveColumns,
    });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved).toHaveBeenCalledWith(["sys_title", "sys_statename"]);
  });

  it("falls back to the local draft when the save response has no columns", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => ({ columns: [] }));
    const { onSaved } = renderPanel({
      selectedSources: ["sys_title", "sys_workflow"],
      saveColumns,
    });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1));
    expect(onSaved).toHaveBeenCalledWith(["sys_title", "sys_workflow"]);
  });

  it("shows the REST body detail plus the HTTP status for a 409 save failure", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => {
      throw {
        status: 409,
        statusText: "Conflict",
        body: { message: "duplicate column" },
      };
    });
    const { onSaved } = renderPanel({ saveColumns });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    const alert = await screen.findByTestId("explorer-list-columns-error");
    expect(alert).toHaveAttribute("role", "alert");
    expect(alert).toHaveAttribute("data-http-status", "409");
    expect(alert).toHaveTextContent("duplicate column (HTTP 409)");
    expect(onSaved).not.toHaveBeenCalled();
    expect(
      screen.getByTestId("explorer-list-columns-dialog"),
    ).toBeInTheDocument();
  });

  it("does not append a duplicate HTTP status when formatApiError already includes it", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => {
      throw { status: 500, statusText: "Server Error", body: {} };
    });
    const { onSaved } = renderPanel({ saveColumns });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    const alert = await screen.findByTestId("explorer-list-columns-error");
    expect(alert).toHaveAttribute("data-http-status", "500");
    expect(alert.textContent).toContain(
      message(EXPLORER_MSG.LIST_COLUMNS_SAVE_ERROR),
    );
    expect(alert.textContent).toContain("HTTP 500");
    expect(alert.textContent).not.toContain("HTTP 500 (HTTP 500)");
    expect(alert.textContent?.match(/HTTP 500/g)).toHaveLength(1);
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("renders a plain Error message without an HTTP status attribute", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => {
      throw new Error("network down");
    });
    renderPanel({ saveColumns });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    const alert = await screen.findByTestId("explorer-list-columns-error");
    expect(alert).toHaveAttribute("data-http-status", "");
    expect(alert).toHaveTextContent("network down");
  });

  it("suppresses the error chrome on a session redirect", async () => {
    const saveColumns = vi.fn<SaveColumns>(async () => {
      throw new SessionRedirectError();
    });
    const { onSaved } = renderPanel({ saveColumns });
    openPanel();
    const apply = screen.getByTestId("explorer-list-columns-apply");
    fireEvent.click(apply);
    await waitFor(() => expect(saveColumns).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(apply).not.toBeDisabled());
    expect(screen.queryByTestId("explorer-list-columns-error")).toBeNull();
    expect(
      screen.getByTestId("explorer-list-columns-dialog"),
    ).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();
  });

  it("disables Apply, optional columns, and move controls while a save is in flight", async () => {
    let resolveSave: ((value: { columns: string[] }) => void) | null = null;
    const saveColumns = vi.fn<SaveColumns>(
      () =>
        new Promise((resolve) => {
          resolveSave = resolve;
        }),
    );
    const { onSaved } = renderPanel({
      selectedSources: ["sys_title", "sys_contenttypename", "sys_workflow"],
      saveColumns,
    });
    openPanel();
    const apply = screen.getByTestId("explorer-list-columns-apply");
    fireEvent.click(apply);
    await waitFor(() => expect(apply).toBeDisabled());
    expect(screen.getByTestId("explorer-list-column-sys_workflow")).toBeDisabled();
    expect(
      screen.getByTestId("explorer-list-column-move-up-sys_workflow"),
    ).toBeDisabled();
    expect(
      screen.getByTestId("explorer-list-column-move-down-sys_contenttypename"),
    ).toBeDisabled();
    expect(screen.getByTestId("explorer-list-column-sys_title")).toBeDisabled();
    resolveSave?.({ columns: ["sys_title", "sys_workflow"] });
    await waitFor(() => expect(onSaved).toHaveBeenCalledWith(["sys_title", "sys_workflow"]));
    await waitFor(() =>
      expect(
        screen.queryByTestId("explorer-list-columns-dialog"),
      ).toBeNull(),
    );
  });
});

describe("ExplorerListColumnsPanel keyboard and accessibility", () => {
  it("exposes accessible labels on the move controls and retains focus after a reorder", async () => {
    renderPanel({
      selectedSources: ["sys_title", "sys_workflow", "sys_statename"],
    });
    openPanel();
    const moveUpState = screen.getByTestId(
      "explorer-list-column-move-up-sys_statename",
    );
    expect(moveUpState).toHaveAttribute(
      "aria-label",
      `State: ${message(EXPLORER_MSG.LIST_COLUMNS_MOVE_UP)}`,
    );
    expect(moveUpState).toHaveAttribute(
      "title",
      message(EXPLORER_MSG.LIST_COLUMNS_MOVE_UP),
    );
    const moveDownWorkflow = screen.getByTestId(
      "explorer-list-column-move-down-sys_workflow",
    );
    expect(moveDownWorkflow).toHaveAttribute(
      "aria-label",
      `Workflow: ${message(EXPLORER_MSG.LIST_COLUMNS_MOVE_DOWN)}`,
    );
    expect(moveDownWorkflow).toHaveAttribute(
      "title",
      message(EXPLORER_MSG.LIST_COLUMNS_MOVE_DOWN),
    );
    // The locked title row's move controls are disabled (not tabbable).
    expect(
      screen.getByTestId("explorer-list-column-move-up-sys_title"),
    ).toBeDisabled();
    expect(
      screen.getByTestId("explorer-list-column-move-down-sys_title"),
    ).toBeDisabled();

    moveUpState.focus();
    expect(document.activeElement).toBe(moveUpState);
    fireEvent.click(moveUpState);
    await waitFor(() => expect(orderLabels()[1]).toContain("State"));
    // The keyed row and its native button remain the same DOM element across
    // the reorder, so keyboard focus stays on the control the operator moved.
    expect(
      screen.getByTestId("explorer-list-column-move-up-sys_statename"),
    ).toBe(moveUpState);
    expect(document.activeElement).toBe(moveUpState);
  });

  it("passes the a11y gate with the dialog open", async () => {
    const { container } = renderPanel();
    openPanel();
    await renderA11yGate(container);
  });

  it("passes the a11y gate with a validation error alert visible", async () => {
    const { container } = renderPanel({ folderPath: "" });
    openPanel();
    fireEvent.click(screen.getByTestId("explorer-list-columns-apply"));
    await screen.findByTestId("explorer-list-columns-error");
    await renderA11yGate(container);
  });
});
