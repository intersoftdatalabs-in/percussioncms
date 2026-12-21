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

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import React, { useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { UserFolderNode } from "../../../main/ts/api/developer/types";
import * as userFoldersApi from "../../../main/ts/api/developer/userFoldersApi";
import { DEV_MSG } from "../../../main/ts/developer/messages";
import {
  UserFolderAssignSelect,
  UserFolderBar,
} from "../../../main/ts/developer/UserFolderBar";
import {
  FOLDER_FILTER_ALL,
  FOLDER_FILTER_UNFILED,
} from "../../../main/ts/developer/userFolders";

vi.mock("../../../main/ts/api/developer/userFoldersApi", () => ({
  createUserFolder: vi.fn(),
  renameUserFolder: vi.fn(),
  deleteUserFolder: vi.fn(),
  moveItemToUserFolder: vi.fn(),
}));

const createUserFolder = vi.mocked(userFoldersApi.createUserFolder);
const renameUserFolder = vi.mocked(userFoldersApi.renameUserFolder);
const deleteUserFolder = vi.mocked(userFoldersApi.deleteUserFolder);
const moveItemToUserFolder = vi.mocked(userFoldersApi.moveItemToUserFolder);

type I18NWindow = { I18N?: { message: (key: string) => string } };
const originalI18N = (window as unknown as I18NWindow).I18N;

const nodes: UserFolderNode[] = [
  { guid: "f-ed", parentGuid: null, name: "Editorial", nodeType: "FOLDER" },
  { guid: "f-news", parentGuid: "f-ed", name: "News", nodeType: "FOLDER" },
  { guid: "f-arch", parentGuid: null, name: "Archive", nodeType: "FOLDER" },
  {
    guid: "p-1",
    parentGuid: "f-news",
    name: "Page",
    nodeType: "PLACEHOLDER",
    objectKey: "percPage",
    objectGuid: "0-6-311",
  },
];

function BarHarness({
  initialFolder = FOLDER_FILTER_ALL,
  onSelectFolder,
  onChanged,
}: {
  initialFolder?: string;
  onSelectFolder?: (folder: string) => void;
  onChanged?: () => void | Promise<void>;
}): React.ReactElement {
  const [folder, setFolder] = useState(initialFolder);
  return (
    <UserFolderBar
      domain="content-types"
      testIdPrefix="ct"
      nodes={nodes}
      selectedFolder={folder}
      onSelectFolder={(next) => {
        setFolder(next);
        onSelectFolder?.(next);
      }}
      onChanged={onChanged ?? vi.fn()}
    />
  );
}

describe("UserFolderBar", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    createUserFolder.mockReset();
    renameUserFolder.mockReset();
    deleteUserFolder.mockReset();
    moveItemToUserFolder.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders the folder filter with All, Unfiled, and sorted folder paths", () => {
    render(<BarHarness />);
    expect(screen.getByTestId("ct-folder-bar")).toBeTruthy();
    expect(
      screen.getByText(DEV_MSG.FOLDER_LABEL).getAttribute("for"),
    ).toBe("ct-folder-select");
    const select = screen.getByTestId("ct-folder-select") as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      FOLDER_FILTER_ALL,
      FOLDER_FILTER_UNFILED,
      "f-arch",
      "f-ed",
      "f-news",
    ]);
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      DEV_MSG.FOLDER_ALL,
      DEV_MSG.FOLDER_UNFILED,
      "Archive",
      "Editorial",
      "Editorial / News",
    ]);
    expect(select.value).toBe(FOLDER_FILTER_ALL);
    expect(screen.queryByTestId("ct-folder-rename-btn")).toBeNull();
    expect(screen.queryByTestId("ct-folder-delete-btn")).toBeNull();
  });

  it("shows rename/delete only for a selected folder and resets modes on filter change", () => {
    render(<BarHarness initialFolder="f-ed" />);
    expect(screen.getByTestId("ct-folder-rename-btn")).toBeTruthy();
    expect(screen.getByTestId("ct-folder-delete-btn")).toBeTruthy();

    fireEvent.click(screen.getByTestId("ct-folder-rename-btn"));
    expect(screen.getByTestId("ct-folder-rename-form")).toBeTruthy();

    fireEvent.change(screen.getByTestId("ct-folder-select"), {
      target: { value: "f-news" },
    });
    expect(screen.queryByTestId("ct-folder-rename-form")).toBeNull();
    expect(
      (screen.getByTestId("ct-folder-select") as HTMLSelectElement).value,
    ).toBe("f-news");

    fireEvent.change(screen.getByTestId("ct-folder-select"), {
      target: { value: FOLDER_FILTER_UNFILED },
    });
    expect(screen.queryByTestId("ct-folder-rename-btn")).toBeNull();
    expect(screen.queryByTestId("ct-folder-delete-btn")).toBeNull();
  });

  it("creates a root folder, validates blank names, and selects the created folder", async () => {
    const onSelectFolder = vi.fn();
    const onChanged = vi.fn().mockResolvedValue(undefined);
    createUserFolder.mockResolvedValue({ guid: "f-new", name: "Guides" });
    render(
      <BarHarness onSelectFolder={onSelectFolder} onChanged={onChanged} />,
    );

    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    expect(screen.getByTestId("ct-folder-create-form")).toBeTruthy();

    fireEvent.submit(screen.getByTestId("ct-folder-create-form"));
    expect(screen.getByTestId("ct-folder-error").textContent).toBe(
      DEV_MSG.FOLDER_NAME_REQUIRED,
    );
    expect(createUserFolder).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId("ct-folder-create-input"), {
      target: { value: "  Guides  " },
    });
    fireEvent.submit(screen.getByTestId("ct-folder-create-form"));
    await waitFor(() => {
      expect(screen.queryByTestId("ct-folder-create-form")).toBeNull();
    });
    expect(createUserFolder).toHaveBeenCalledWith(
      "content-types",
      "Guides",
      null,
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(onSelectFolder).toHaveBeenCalledWith("f-new");
    expect(screen.queryByTestId("ct-folder-error")).toBeNull();
  });

  it("creates a child folder under the active folder and skips selection without a guid", async () => {
    const onSelectFolder = vi.fn();
    createUserFolder.mockResolvedValue({ name: "Sub" });
    render(
      <BarHarness initialFolder="f-ed" onSelectFolder={onSelectFolder} />,
    );
    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    fireEvent.change(screen.getByTestId("ct-folder-create-input"), {
      target: { value: "Sub" },
    });
    fireEvent.submit(screen.getByTestId("ct-folder-create-form"));
    await waitFor(() => {
      expect(screen.queryByTestId("ct-folder-create-form")).toBeNull();
    });
    expect(createUserFolder).toHaveBeenCalledWith("content-types", "Sub", "f-ed");
    expect(onSelectFolder).not.toHaveBeenCalled();
  });

  it("shows API errors on create and keeps the form open", async () => {
    createUserFolder.mockRejectedValue(new Error("denied"));
    render(<BarHarness />);
    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    fireEvent.change(screen.getByTestId("ct-folder-create-input"), {
      target: { value: "Blocked" },
    });
    fireEvent.submit(screen.getByTestId("ct-folder-create-form"));
    await waitFor(() => {
      expect(screen.getByTestId("ct-folder-error").textContent).toBe(
        `${DEV_MSG.FOLDER_ERROR} denied`,
      );
    });
    expect(screen.getByTestId("ct-folder-error").getAttribute("role")).toBe(
      "alert",
    );
    expect(screen.getByTestId("ct-folder-create-form")).toBeTruthy();
    expect(
      (screen.getByTestId("ct-folder-create-input") as HTMLInputElement).value,
    ).toBe("Blocked");
  });

  it("cancels the create form and clears the entered name", () => {
    render(<BarHarness />);
    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    fireEvent.change(screen.getByTestId("ct-folder-create-input"), {
      target: { value: "Draft" },
    });
    fireEvent.click(screen.getByTestId("ct-folder-create-cancel"));
    expect(screen.queryByTestId("ct-folder-create-form")).toBeNull();
    expect(createUserFolder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    expect(
      (screen.getByTestId("ct-folder-create-input") as HTMLInputElement).value,
    ).toBe("");
  });

  it("renames the active folder with validation and error handling", async () => {
    const onChanged = vi.fn().mockResolvedValue(undefined);
    renameUserFolder.mockResolvedValue({ guid: "f-ed", name: "Editorial 2" });
    render(<BarHarness initialFolder="f-ed" onChanged={onChanged} />);

    fireEvent.click(screen.getByTestId("ct-folder-rename-btn"));
    const input = screen.getByTestId("ct-folder-rename-input") as HTMLInputElement;
    expect(input.value).toBe("Editorial");

    fireEvent.change(input, { target: { value: "   " } });
    fireEvent.submit(screen.getByTestId("ct-folder-rename-form"));
    expect(screen.getByTestId("ct-folder-error").textContent).toBe(
      DEV_MSG.FOLDER_NAME_REQUIRED,
    );
    expect(renameUserFolder).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: "  Editorial 2  " } });
    fireEvent.submit(screen.getByTestId("ct-folder-rename-form"));
    await waitFor(() => {
      expect(screen.queryByTestId("ct-folder-rename-form")).toBeNull();
    });
    expect(renameUserFolder).toHaveBeenCalledWith(
      "content-types",
      "f-ed",
      "Editorial 2",
    );
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("keeps the rename form open and shows the error when rename fails", async () => {
    renameUserFolder.mockRejectedValue(new Error("conflict"));
    render(<BarHarness initialFolder="f-ed" />);
    fireEvent.click(screen.getByTestId("ct-folder-rename-btn"));
    fireEvent.change(screen.getByTestId("ct-folder-rename-input"), {
      target: { value: "Taken" },
    });
    fireEvent.submit(screen.getByTestId("ct-folder-rename-form"));
    await waitFor(() => {
      expect(screen.getByTestId("ct-folder-error").textContent).toBe(
        `${DEV_MSG.FOLDER_ERROR} conflict`,
      );
    });
    expect(screen.getByTestId("ct-folder-rename-form")).toBeTruthy();
  });

  it("cancels the rename form and toggles between modes", () => {
    render(<BarHarness initialFolder="f-ed" />);
    fireEvent.click(screen.getByTestId("ct-folder-rename-btn"));
    fireEvent.click(screen.getByTestId("ct-folder-rename-cancel"));
    expect(screen.queryByTestId("ct-folder-rename-form")).toBeNull();

    fireEvent.click(screen.getByTestId("ct-folder-rename-btn"));
    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    expect(screen.queryByTestId("ct-folder-rename-form")).toBeNull();
    expect(screen.getByTestId("ct-folder-create-form")).toBeTruthy();

    fireEvent.click(screen.getByTestId("ct-folder-delete-btn"));
    expect(screen.queryByTestId("ct-folder-create-form")).toBeNull();
    expect(screen.getByTestId("ct-folder-delete-confirm")).toBeTruthy();
  });

  it("deletes the active folder after inline confirmation and resets to All", async () => {
    const onSelectFolder = vi.fn();
    const onChanged = vi.fn().mockResolvedValue(undefined);
    deleteUserFolder.mockResolvedValue(undefined);
    render(
      <BarHarness
        initialFolder="f-ed"
        onSelectFolder={onSelectFolder}
        onChanged={onChanged}
      />,
    );

    fireEvent.click(screen.getByTestId("ct-folder-delete-btn"));
    expect(screen.getByTestId("ct-folder-delete-confirm").textContent).toContain(
      DEV_MSG.FOLDER_DELETE_CONFIRM,
    );
    fireEvent.click(screen.getByTestId("ct-folder-delete-cancel-btn"));
    expect(screen.queryByTestId("ct-folder-delete-confirm")).toBeNull();
    expect(deleteUserFolder).not.toHaveBeenCalled();

    fireEvent.click(screen.getByTestId("ct-folder-delete-btn"));
    fireEvent.click(screen.getByTestId("ct-folder-delete-confirm-btn"));
    await waitFor(() => {
      expect(screen.queryByTestId("ct-folder-delete-confirm")).toBeNull();
    });
    expect(deleteUserFolder).toHaveBeenCalledWith("content-types", "f-ed");
    expect(onSelectFolder).toHaveBeenCalledWith(FOLDER_FILTER_ALL);
    expect(onChanged).toHaveBeenCalledTimes(1);
    expect(
      (screen.getByTestId("ct-folder-select") as HTMLSelectElement).value,
    ).toBe(FOLDER_FILTER_ALL);
  });

  it("shows the error and keeps confirmation open when delete fails", async () => {
    deleteUserFolder.mockRejectedValue(new Error("locked"));
    render(<BarHarness initialFolder="f-ed" />);
    fireEvent.click(screen.getByTestId("ct-folder-delete-btn"));
    fireEvent.click(screen.getByTestId("ct-folder-delete-confirm-btn"));
    await waitFor(() => {
      expect(screen.getByTestId("ct-folder-error").textContent).toBe(
        `${DEV_MSG.FOLDER_ERROR} locked`,
      );
    });
    expect(screen.getByTestId("ct-folder-delete-confirm")).toBeTruthy();
  });

  it("disables controls while an operation is in flight", async () => {
    let resolveCreate: (node: UserFolderNode) => void = () => undefined;
    createUserFolder.mockImplementation(
      () =>
        new Promise<UserFolderNode>((resolve) => {
          resolveCreate = resolve;
        }),
    );
    render(<BarHarness />);
    fireEvent.click(screen.getByTestId("ct-folder-new-btn"));
    fireEvent.change(screen.getByTestId("ct-folder-create-input"), {
      target: { value: "Slow" },
    });
    fireEvent.submit(screen.getByTestId("ct-folder-create-form"));
    await waitFor(() => {
      expect(
        (screen.getByTestId("ct-folder-create-submit") as HTMLButtonElement)
          .disabled,
      ).toBe(true);
    });
    expect(
      (screen.getByTestId("ct-folder-select") as HTMLSelectElement).disabled,
    ).toBe(true);
    await act(async () => {
      resolveCreate({ guid: "f-slow", name: "Slow" });
    });
    await waitFor(() => {
      expect(screen.queryByTestId("ct-folder-create-form")).toBeNull();
    });
  });
});

describe("UserFolderAssignSelect", () => {
  beforeEach(() => {
    (window as unknown as I18NWindow).I18N = { message: (key: string) => key };
    moveItemToUserFolder.mockReset();
  });

  afterEach(() => {
    (window as unknown as I18NWindow).I18N = originalI18N;
  });

  it("renders unfiled and folder options with an aria label from objectName or objectKey", () => {
    const { rerender } = render(
      <UserFolderAssignSelect
        domain="templates"
        testId="row-folder"
        nodes={nodes}
        objectKey="tpl-key"
        objectName="Base Template"
        currentFolderGuid="f-news"
        onMoved={vi.fn()}
      />,
    );
    const select = screen.getByTestId("row-folder") as HTMLSelectElement;
    expect(select.getAttribute("aria-label")).toBe(
      `${DEV_MSG.FOLDER_COL} Base Template`,
    );
    expect(select.value).toBe("f-news");
    expect(Array.from(select.options).map((o) => o.textContent)).toEqual([
      DEV_MSG.FOLDER_UNFILED,
      "Archive",
      "Editorial",
      "Editorial / News",
    ]);

    rerender(
      <UserFolderAssignSelect
        domain="templates"
        testId="row-folder"
        nodes={nodes}
        objectKey="tpl-key"
        currentFolderGuid=""
        onMoved={vi.fn()}
      />,
    );
    expect(
      screen.getByTestId("row-folder").getAttribute("aria-label"),
    ).toBe(`${DEV_MSG.FOLDER_COL} tpl-key`);
  });

  it("stops click propagation to the containing row", () => {
    const onRowClick = vi.fn();
    render(
      <div onClick={onRowClick}>
        <UserFolderAssignSelect
          domain="slots"
          testId="row-folder"
          nodes={nodes}
          objectKey="slot-key"
          currentFolderGuid=""
          onMoved={vi.fn()}
        />
      </div>,
    );
    fireEvent.click(screen.getByTestId("row-folder"));
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it("moves the item to the selected folder and notifies onMoved", async () => {
    const onMoved = vi.fn().mockResolvedValue(undefined);
    moveItemToUserFolder.mockResolvedValue({ guid: "f-arch" });
    render(
      <UserFolderAssignSelect
        domain="content-types"
        testId="row-folder"
        nodes={nodes}
        objectKey="percPage"
        objectGuid="0-6-311"
        objectName="Page"
        currentFolderGuid="f-news"
        onMoved={onMoved}
      />,
    );
    const select = screen.getByTestId("row-folder") as HTMLSelectElement;
    fireEvent.change(select, { target: { value: "f-arch" } });
    await waitFor(() => {
      expect(onMoved).toHaveBeenCalledTimes(1);
    });
    expect(moveItemToUserFolder).toHaveBeenCalledWith("content-types", {
      objectKey: "percPage",
      objectGuid: "0-6-311",
      objectName: "Page",
      targetFolderGuid: "f-arch",
    });
    expect(select.disabled).toBe(false);
  });

  it("maps an empty selection to a null target folder (unfile)", async () => {
    const onMoved = vi.fn().mockResolvedValue(undefined);
    moveItemToUserFolder.mockResolvedValue(null);
    render(
      <UserFolderAssignSelect
        domain="templates"
        testId="row-folder"
        nodes={nodes}
        objectKey="tpl-key"
        currentFolderGuid="f-ed"
        onMoved={onMoved}
      />,
    );
    fireEvent.change(screen.getByTestId("row-folder"), {
      target: { value: "" },
    });
    await waitFor(() => {
      expect(onMoved).toHaveBeenCalledTimes(1);
    });
    expect(moveItemToUserFolder).toHaveBeenCalledWith("templates", {
      objectKey: "tpl-key",
      objectGuid: undefined,
      objectName: undefined,
      targetFolderGuid: null,
    });
  });

  it("shows an inline error and skips onMoved when the move fails", async () => {
    const onMoved = vi.fn();
    moveItemToUserFolder.mockRejectedValue(new Error("nope"));
    render(
      <UserFolderAssignSelect
        domain="content-types"
        testId="row-folder"
        nodes={nodes}
        objectKey="percPage"
        currentFolderGuid=""
        onMoved={onMoved}
      />,
    );
    fireEvent.change(screen.getByTestId("row-folder"), {
      target: { value: "f-ed" },
    });
    const error = await screen.findByTestId("row-folder-error");
    expect(error.getAttribute("role")).toBe("alert");
    expect(error.textContent).toBe(`${DEV_MSG.FOLDER_ERROR} nope`);
    expect(onMoved).not.toHaveBeenCalled();
    expect(
      (screen.getByTestId("row-folder") as HTMLSelectElement).disabled,
    ).toBe(false);
  });

  it("disables the select while the move is in flight", async () => {
    let resolveMove: (value: unknown) => void = () => undefined;
    moveItemToUserFolder.mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveMove = resolve;
        }),
    );
    const onMoved = vi.fn().mockResolvedValue(undefined);
    render(
      <UserFolderAssignSelect
        domain="content-types"
        testId="row-folder"
        nodes={nodes}
        objectKey="percPage"
        currentFolderGuid=""
        onMoved={onMoved}
      />,
    );
    fireEvent.change(screen.getByTestId("row-folder"), {
      target: { value: "f-ed" },
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("row-folder") as HTMLSelectElement).disabled,
      ).toBe(true);
    });
    await act(async () => {
      resolveMove({ guid: "f-ed" });
    });
    await waitFor(() => {
      expect(
        (screen.getByTestId("row-folder") as HTMLSelectElement).disabled,
      ).toBe(false);
    });
    expect(onMoved).toHaveBeenCalledTimes(1);
  });
});
