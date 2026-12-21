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
 * Top-level mode-open / mode-close / save actions for {@code DeliveryTypesPanel}.
 *
 * Extracted from the panel component (issue #8817) so each function stays
 * under the cognitive/cyclomatic complexity gate. Behavior is unchanged:
 * every action performs the same guards, REST calls, refresh-or-fallback,
 * and state updates, in the same order, as the former inline handlers.
 * Pure body-building / validation / list-reconciliation logic lives in the
 * sibling {@code deliveryType*.ts} helpers; this module is the async glue.
 */
import {
  createDeliveryType,
  deleteDeliveryType,
  listDeliveryTypes,
  updateDeliveryType,
  type DeliveryTypeSummary,
} from "../../api/publishing/designApi";
import {
  buildDeliveryTypeCopyBody,
  deliveryTypesAfterSuccessfulCopy,
  suggestedDeliveryTypeCopyName,
  validateDeliveryTypeCopyName,
} from "../deliveryTypeCopy";
import {
  buildDeliveryTypeAssemblyBody,
  deliveryTypesAfterSuccessfulAssembly,
} from "../deliveryTypeAssembly";
import {
  buildDeliveryTypeBeanBody,
  deliveryTypesAfterSuccessfulBean,
  validateDeliveryTypeBeanName,
} from "../deliveryTypeBean";
import {
  buildDeliveryTypeDescriptionBody,
  deliveryTypesAfterSuccessfulDescription,
  validateDeliveryTypeDescription,
} from "../deliveryTypeDescription";
import {
  buildDeliveryTypeRenameBody,
  deliveryTypesAfterSuccessfulRename,
  validateDeliveryTypeRenameName,
} from "../deliveryTypeRename";
import {
  deliveryTypesAfterSuccessfulDelete,
  mapDeliveryTypeDeleteError,
} from "../deliveryTypeDelete";
import { mapDeliveryTypeSaveError } from "../deliveryTypeSaveErrors";

/** State setters owned by {@code DeliveryTypesPanel}, passed to every action. */
export interface DeliveryTypePanelSetters {
  setItems: (items: DeliveryTypeSummary[]) => void;
  setCreating: (creating: boolean) => void;
  setEditing: (item: DeliveryTypeSummary | null) => void;
  setCopying: (item: DeliveryTypeSummary | null) => void;
  setRenaming: (item: DeliveryTypeSummary | null) => void;
  setDescribing: (item: DeliveryTypeSummary | null) => void;
  setBeanEditing: (item: DeliveryTypeSummary | null) => void;
  setAssemblyEditing: (item: DeliveryTypeSummary | null) => void;
  setCopyName: (name: string) => void;
  setRenameName: (name: string) => void;
  setDescribeText: (text: string) => void;
  setBeanText: (text: string) => void;
  setAssemblyFlag: (flag: boolean) => void;
  setName: (name: string) => void;
  setBeanName: (name: string) => void;
  setDescription: (description: string) => void;
  setError: (error: string | null) => void;
  setSaving: (saving: boolean) => void;
  setDirty: (dirty: boolean) => void;
}

/**
 * Refresh the delivery-type list, returning {@code null} when the refresh
 * call fails so callers can fall back to their optimistic list update.
 */
export async function refreshDeliveryTypesOrNull(): Promise<
  DeliveryTypeSummary[] | null
> {
  try {
    return await listDeliveryTypes();
  } catch {
    return null;
  }
}

export function openCreateDeliveryTypeMode(
  setters: DeliveryTypePanelSetters,
): void {
  setters.setCreating(true);
  setters.setEditing(null);
  setters.setCopying(null);
  setters.setRenaming(null);
  setters.setDescribing(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(null);
  setters.setName("");
  setters.setBeanName("");
  setters.setDescription("");
  setters.setError(null);
  setters.setDirty(false);
}

export function openCopyDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  if (!item.deliveryTypeId) {
    return;
  }
  setters.setCreating(false);
  setters.setEditing(null);
  setters.setRenaming(null);
  setters.setDescribing(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(null);
  setters.setCopying(item);
  setters.setCopyName(suggestedDeliveryTypeCopyName(item.name));
  setters.setError(null);
  setters.setDirty(false);
}

export function openRenameDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  if (!item.deliveryTypeId) {
    return;
  }
  setters.setCreating(false);
  setters.setEditing(null);
  setters.setCopying(null);
  setters.setDescribing(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(null);
  setters.setRenaming(item);
  setters.setRenameName(item.name ?? "");
  setters.setError(null);
  setters.setDirty(false);
}

export function openDescribeDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  if (!item.deliveryTypeId) {
    return;
  }
  setters.setCreating(false);
  setters.setEditing(null);
  setters.setCopying(null);
  setters.setRenaming(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(null);
  setters.setDescribing(item);
  setters.setDescribeText(item.description ?? "");
  setters.setError(null);
  setters.setDirty(false);
}

export function openSetBeanDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  if (!item.deliveryTypeId) {
    return;
  }
  setters.setCreating(false);
  setters.setEditing(null);
  setters.setCopying(null);
  setters.setRenaming(null);
  setters.setDescribing(null);
  setters.setAssemblyEditing(null);
  setters.setBeanEditing(item);
  setters.setBeanText(item.beanName ?? "");
  setters.setError(null);
  setters.setDirty(false);
}

export function openSetAssemblyDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  if (!item.deliveryTypeId) {
    return;
  }
  setters.setCreating(false);
  setters.setEditing(null);
  setters.setCopying(null);
  setters.setRenaming(null);
  setters.setDescribing(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(item);
  setters.setAssemblyFlag(item.unpublishingRequiresAssembly === true);
  setters.setError(null);
  setters.setDirty(false);
}

export function openEditDeliveryTypeMode(
  item: DeliveryTypeSummary,
  setters: DeliveryTypePanelSetters,
): void {
  setters.setCreating(false);
  setters.setCopying(null);
  setters.setRenaming(null);
  setters.setDescribing(null);
  setters.setBeanEditing(null);
  setters.setAssemblyEditing(null);
  setters.setEditing(item);
  setters.setName(item.name ?? "");
  setters.setBeanName(item.beanName ?? "");
  setters.setDescription(item.description ?? "");
  setters.setError(null);
  setters.setDirty(false);
}

export interface CloseDeliveryTypeModeArgs {
  saving: boolean;
  /** Editor close has no saving guard (matches the former inline handler). */
  skipSavingGuard?: boolean;
  confirmIfDirty: () => Promise<boolean>;
  onConfirmed: () => void;
}

/** Shared cancel flow: saving guard, dirty confirmation, then {@code onConfirmed}. */
export async function closeDeliveryTypeMode(
  args: CloseDeliveryTypeModeArgs,
): Promise<void> {
  if (!args.skipSavingGuard && args.saving) {
    return;
  }
  if (!(await args.confirmIfDirty())) {
    return;
  }
  args.onConfirmed();
}

export interface SaveDeliveryTypeArgs {
  editing: DeliveryTypeSummary | null;
  name: string;
  beanName: string;
  description: string;
  setters: DeliveryTypePanelSetters;
  reload: () => void;
}

export async function saveDeliveryTypeAction(
  args: SaveDeliveryTypeArgs,
): Promise<void> {
  const { editing, name, beanName, description, setters, reload } = args;
  if (!name.trim() || !beanName.trim()) {
    setters.setError("Name and bean name are required");
    return;
  }
  setters.setSaving(true);
  setters.setError(null);
  try {
    const body: DeliveryTypeSummary = {
      name: name.trim(),
      beanName: beanName.trim(),
      description,
    };
    if (editing?.deliveryTypeId) {
      await updateDeliveryType(editing.deliveryTypeId, body);
    } else {
      await createDeliveryType(body);
    }
    setters.setDirty(false);
    setters.setCreating(false);
    setters.setEditing(null);
    reload();
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface CopyDeliveryTypeArgs {
  copying: DeliveryTypeSummary | null;
  saving: boolean;
  copyName: string;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
}

export async function copyDeliveryTypeAction(
  args: CopyDeliveryTypeArgs,
): Promise<void> {
  const { copying, saving, copyName, items, setters } = args;
  if (!copying?.deliveryTypeId || saving) {
    return;
  }
  const validated = validateDeliveryTypeCopyName(copyName);
  if (!validated.ok) {
    setters.setError(validated.error);
    return;
  }
  setters.setSaving(true);
  setters.setError(null);
  const previous = items;
  try {
    const created = await createDeliveryType(
      buildDeliveryTypeCopyBody(copying, validated.name),
    );
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(
      deliveryTypesAfterSuccessfulCopy(refreshed, created, previous),
    );
    setters.setDirty(false);
    setters.setCopying(null);
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface RenameDeliveryTypeArgs {
  renaming: DeliveryTypeSummary | null;
  saving: boolean;
  renameName: string;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
}

export async function renameDeliveryTypeAction(
  args: RenameDeliveryTypeArgs,
): Promise<void> {
  const { renaming, saving, renameName, items, setters } = args;
  if (!renaming?.deliveryTypeId || saving) {
    return;
  }
  const validated = validateDeliveryTypeRenameName(renameName);
  if (!validated.ok) {
    setters.setError(validated.error);
    return;
  }
  const id = renaming.deliveryTypeId;
  setters.setSaving(true);
  setters.setError(null);
  const previous = items;
  try {
    await updateDeliveryType(id, buildDeliveryTypeRenameBody(validated.name));
    setters.setDirty(false);
    setters.setRenaming(null);
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(
      deliveryTypesAfterSuccessfulRename(refreshed, id, validated.name, previous),
    );
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface SaveDeliveryTypeDescriptionArgs {
  describing: DeliveryTypeSummary | null;
  saving: boolean;
  describeText: string;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
}

export async function saveDeliveryTypeDescriptionAction(
  args: SaveDeliveryTypeDescriptionArgs,
): Promise<void> {
  const { describing, saving, describeText, items, setters } = args;
  if (!describing?.deliveryTypeId || saving) {
    return;
  }
  const validated = validateDeliveryTypeDescription(describeText);
  if (!validated.ok) {
    setters.setError(validated.error);
    return;
  }
  const id = describing.deliveryTypeId;
  setters.setSaving(true);
  setters.setError(null);
  const previous = items;
  try {
    await updateDeliveryType(
      id,
      buildDeliveryTypeDescriptionBody(validated.description),
    );
    setters.setDirty(false);
    setters.setDescribing(null);
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(
      deliveryTypesAfterSuccessfulDescription(
        refreshed,
        id,
        validated.description,
        previous,
      ),
    );
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface SaveDeliveryTypeBeanArgs {
  beanEditing: DeliveryTypeSummary | null;
  saving: boolean;
  beanText: string;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
}

export async function saveDeliveryTypeBeanAction(
  args: SaveDeliveryTypeBeanArgs,
): Promise<void> {
  const { beanEditing, saving, beanText, items, setters } = args;
  if (!beanEditing?.deliveryTypeId || saving) {
    return;
  }
  const validated = validateDeliveryTypeBeanName(beanText);
  if (!validated.ok) {
    setters.setError(validated.error);
    return;
  }
  const id = beanEditing.deliveryTypeId;
  setters.setSaving(true);
  setters.setError(null);
  const previous = items;
  try {
    await updateDeliveryType(id, buildDeliveryTypeBeanBody(validated.beanName));
    setters.setDirty(false);
    setters.setBeanEditing(null);
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(
      deliveryTypesAfterSuccessfulBean(refreshed, id, validated.beanName, previous),
    );
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface SaveDeliveryTypeAssemblyArgs {
  assemblyEditing: DeliveryTypeSummary | null;
  saving: boolean;
  assemblyFlag: boolean;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
}

export async function saveDeliveryTypeAssemblyAction(
  args: SaveDeliveryTypeAssemblyArgs,
): Promise<void> {
  const { assemblyEditing, saving, assemblyFlag, items, setters } = args;
  if (!assemblyEditing?.deliveryTypeId || saving) {
    return;
  }
  const id = assemblyEditing.deliveryTypeId;
  const nextFlag = assemblyFlag;
  setters.setSaving(true);
  setters.setError(null);
  const previous = items;
  try {
    await updateDeliveryType(id, buildDeliveryTypeAssemblyBody(nextFlag));
    setters.setDirty(false);
    setters.setAssemblyEditing(null);
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(
      deliveryTypesAfterSuccessfulAssembly(refreshed, id, nextFlag, previous),
    );
  } catch (e) {
    setters.setError(mapDeliveryTypeSaveError(e));
  } finally {
    setters.setSaving(false);
  }
}

export interface DeleteDeliveryTypeArgs {
  id: string | number;
  saving: boolean;
  items: DeliveryTypeSummary[];
  setters: DeliveryTypePanelSetters;
  confirmDelete: () => Promise<boolean>;
}

export async function deleteDeliveryTypeAction(
  args: DeleteDeliveryTypeArgs,
): Promise<void> {
  const { id, saving, items, setters, confirmDelete } = args;
  if (saving || id === "" || id == null) {
    return;
  }
  if (!(await confirmDelete())) {
    return;
  }
  setters.setError(null);
  setters.setSaving(true);
  const previous = items;
  try {
    await deleteDeliveryType(id);
    const refreshed = await refreshDeliveryTypesOrNull();
    setters.setItems(deliveryTypesAfterSuccessfulDelete(refreshed, id, previous));
  } catch (e) {
    setters.setError(mapDeliveryTypeDeleteError(e));
  } finally {
    setters.setSaving(false);
  }
}
