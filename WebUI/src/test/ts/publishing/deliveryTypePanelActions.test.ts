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

import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DeliveryTypeSummary } from "@/api/publishing/designApi";
import {
  closeDeliveryTypeMode,
  copyDeliveryTypeAction,
  deleteDeliveryTypeAction,
  openCopyDeliveryTypeMode,
  openEditDeliveryTypeMode,
  refreshDeliveryTypesOrNull,
  renameDeliveryTypeAction,
  saveDeliveryTypeAction,
  type DeliveryTypePanelSetters,
} from "@/publishing/design/deliveryTypePanelActions";

const createDeliveryType = vi.fn();
const updateDeliveryType = vi.fn();
const deleteDeliveryType = vi.fn();
const listDeliveryTypes = vi.fn();

vi.mock("@/api/publishing/designApi", () => ({
  createDeliveryType: (...args: unknown[]) => createDeliveryType(...args),
  updateDeliveryType: (...args: unknown[]) => updateDeliveryType(...args),
  deleteDeliveryType: (...args: unknown[]) => deleteDeliveryType(...args),
  listDeliveryTypes: (...args: unknown[]) => listDeliveryTypes(...args),
}));

const source: DeliveryTypeSummary = {
  deliveryTypeId: "1",
  name: "filesystem",
  beanName: "sys_fileDeliveryHandler",
  description: "Publish content to the filesystem",
  unpublishingRequiresAssembly: true,
};

function fakeSetters(): DeliveryTypePanelSetters {
  return {
    setItems: vi.fn(),
    setCreating: vi.fn(),
    setEditing: vi.fn(),
    setCopying: vi.fn(),
    setRenaming: vi.fn(),
    setDescribing: vi.fn(),
    setBeanEditing: vi.fn(),
    setAssemblyEditing: vi.fn(),
    setCopyName: vi.fn(),
    setRenameName: vi.fn(),
    setDescribeText: vi.fn(),
    setBeanText: vi.fn(),
    setAssemblyFlag: vi.fn(),
    setName: vi.fn(),
    setBeanName: vi.fn(),
    setDescription: vi.fn(),
    setError: vi.fn(),
    setSaving: vi.fn(),
    setDirty: vi.fn(),
  };
}

beforeEach(() => {
  createDeliveryType.mockReset();
  updateDeliveryType.mockReset();
  deleteDeliveryType.mockReset();
  listDeliveryTypes.mockReset();
});

describe("refreshDeliveryTypesOrNull", () => {
  it("returns the refreshed list on success", async () => {
    listDeliveryTypes.mockResolvedValue([source]);
    await expect(refreshDeliveryTypesOrNull()).resolves.toEqual([source]);
  });

  it("returns null when the refresh fails", async () => {
    listDeliveryTypes.mockRejectedValue(new Error("offline"));
    await expect(refreshDeliveryTypesOrNull()).resolves.toBeNull();
  });
});

describe("openCopyDeliveryTypeMode", () => {
  it("does nothing for an item without a delivery type id", () => {
    const setters = fakeSetters();
    openCopyDeliveryTypeMode({ name: "orphan" }, setters);
    expect(setters.setCopying).not.toHaveBeenCalled();
    expect(setters.setDirty).not.toHaveBeenCalled();
  });

  it("opens the copy mode with a suggested name and clears dirty/error", () => {
    const setters = fakeSetters();
    openCopyDeliveryTypeMode(source, setters);
    expect(setters.setCopying).toHaveBeenCalledWith(source);
    expect(setters.setCopyName).toHaveBeenCalledWith("filesystem copy");
    expect(setters.setCreating).toHaveBeenCalledWith(false);
    expect(setters.setError).toHaveBeenCalledWith(null);
    expect(setters.setDirty).toHaveBeenCalledWith(false);
  });
});

describe("openEditDeliveryTypeMode", () => {
  it("defaults missing text fields to empty strings", () => {
    const setters = fakeSetters();
    openEditDeliveryTypeMode({ deliveryTypeId: "7" }, setters);
    expect(setters.setEditing).toHaveBeenCalledWith({ deliveryTypeId: "7" });
    expect(setters.setName).toHaveBeenCalledWith("");
    expect(setters.setBeanName).toHaveBeenCalledWith("");
    expect(setters.setDescription).toHaveBeenCalledWith("");
  });
});

describe("closeDeliveryTypeMode", () => {
  it("does not ask for confirmation while saving", async () => {
    const confirmIfDirty = vi.fn().mockResolvedValue(true);
    const onConfirmed = vi.fn();
    await closeDeliveryTypeMode({ saving: true, confirmIfDirty, onConfirmed });
    expect(confirmIfDirty).not.toHaveBeenCalled();
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("keeps the mode open when dirty confirmation is declined", async () => {
    const confirmIfDirty = vi.fn().mockResolvedValue(false);
    const onConfirmed = vi.fn();
    await closeDeliveryTypeMode({ saving: false, confirmIfDirty, onConfirmed });
    expect(onConfirmed).not.toHaveBeenCalled();
  });

  it("runs the confirmed callback, and skipSavingGuard bypasses the saving guard", async () => {
    const confirmIfDirty = vi.fn().mockResolvedValue(true);
    const onConfirmed = vi.fn();
    await closeDeliveryTypeMode({
      saving: true,
      skipSavingGuard: true,
      confirmIfDirty,
      onConfirmed,
    });
    expect(onConfirmed).toHaveBeenCalledOnce();
  });
});

describe("saveDeliveryTypeAction", () => {
  it("rejects blank name/bean without calling the API", async () => {
    const setters = fakeSetters();
    await saveDeliveryTypeAction({
      editing: null,
      name: "  ",
      beanName: "bean",
      description: "",
      setters,
      reload: vi.fn(),
    });
    expect(setters.setError).toHaveBeenCalledWith(
      "Name and bean name are required",
    );
    expect(createDeliveryType).not.toHaveBeenCalled();
  });

  it("creates, clears dirty, closes the editor, and reloads", async () => {
    const setters = fakeSetters();
    const reload = vi.fn();
    createDeliveryType.mockResolvedValue({ deliveryTypeId: "9" });
    await saveDeliveryTypeAction({
      editing: null,
      name: "new type",
      beanName: "newBean",
      description: "desc",
      setters,
      reload,
    });
    expect(createDeliveryType).toHaveBeenCalledWith({
      name: "new type",
      beanName: "newBean",
      description: "desc",
    });
    expect(setters.setDirty).toHaveBeenCalledWith(false);
    expect(setters.setCreating).toHaveBeenCalledWith(false);
    expect(setters.setEditing).toHaveBeenCalledWith(null);
    expect(reload).toHaveBeenCalledOnce();
    expect(setters.setSaving).toHaveBeenLastCalledWith(false);
  });
});

describe("copyDeliveryTypeAction", () => {
  it("does nothing while another save is in flight", async () => {
    const setters = fakeSetters();
    await copyDeliveryTypeAction({
      copying: source,
      saving: true,
      copyName: "filesystem copy",
      items: [source],
      setters,
    });
    expect(createDeliveryType).not.toHaveBeenCalled();
  });

  it("surfaces validation errors without calling the API", async () => {
    const setters = fakeSetters();
    await copyDeliveryTypeAction({
      copying: source,
      saving: false,
      copyName: "   ",
      items: [source],
      setters,
    });
    expect(setters.setError).toHaveBeenCalledWith(
      expect.any(String),
    );
    expect(createDeliveryType).not.toHaveBeenCalled();
  });
});

describe("renameDeliveryTypeAction", () => {
  it("updates, closes the rename mode, and applies the refreshed list", async () => {
    const setters = fakeSetters();
    const renamed: DeliveryTypeSummary = { ...source, name: "renamed" };
    updateDeliveryType.mockResolvedValue(undefined);
    listDeliveryTypes.mockResolvedValue([renamed]);
    await renameDeliveryTypeAction({
      renaming: source,
      saving: false,
      renameName: "renamed",
      items: [source],
      setters,
    });
    expect(updateDeliveryType).toHaveBeenCalledWith("1", { name: "renamed" });
    expect(setters.setRenaming).toHaveBeenCalledWith(null);
    expect(setters.setItems).toHaveBeenCalledWith([renamed]);
    expect(setters.setSaving).toHaveBeenLastCalledWith(false);
  });

  it("falls back to the previous list with the new name when refresh fails", async () => {
    const setters = fakeSetters();
    updateDeliveryType.mockResolvedValue(undefined);
    listDeliveryTypes.mockRejectedValue(new Error("offline"));
    await renameDeliveryTypeAction({
      renaming: source,
      saving: false,
      renameName: "renamed",
      items: [source],
      setters,
    });
    expect(setters.setItems).toHaveBeenCalledWith([
      { ...source, name: "renamed" },
    ]);
  });
});

describe("deleteDeliveryTypeAction", () => {
  it("does nothing for an empty id", async () => {
    const setters = fakeSetters();
    const confirmDelete = vi.fn().mockResolvedValue(true);
    await deleteDeliveryTypeAction({
      id: "",
      saving: false,
      items: [source],
      setters,
      confirmDelete,
    });
    expect(confirmDelete).not.toHaveBeenCalled();
    expect(deleteDeliveryType).not.toHaveBeenCalled();
  });

  it("does not delete when the confirmation is declined", async () => {
    const setters = fakeSetters();
    const confirmDelete = vi.fn().mockResolvedValue(false);
    await deleteDeliveryTypeAction({
      id: "1",
      saving: false,
      items: [source],
      setters,
      confirmDelete,
    });
    expect(deleteDeliveryType).not.toHaveBeenCalled();
  });

  it("deletes and applies the refreshed list when confirmed", async () => {
    const setters = fakeSetters();
    const confirmDelete = vi.fn().mockResolvedValue(true);
    deleteDeliveryType.mockResolvedValue(undefined);
    listDeliveryTypes.mockResolvedValue([]);
    await deleteDeliveryTypeAction({
      id: "1",
      saving: false,
      items: [source],
      setters,
      confirmDelete,
    });
    expect(deleteDeliveryType).toHaveBeenCalledWith("1");
    expect(setters.setItems).toHaveBeenCalledWith([]);
    expect(setters.setSaving).toHaveBeenLastCalledWith(false);
  });
});
