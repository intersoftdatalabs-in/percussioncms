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
 * Related / inline content list, insert of an existing item, and remove of a slot row.
 */

import React, { useEffect, useRef, useState } from "react";
import { formatApiError, isSessionRedirectError } from "../api/client";
import { fetchLocal } from "../api/contentExplorer/relationshipsApi";
import type { PSLocalDependencySummary } from "../api/contentExplorer/relationship";
import {
  addSlotRelationship,
  changeSlotTemplateSlot,
  fetchSlotAllowedTemplates,
  fetchSlotCanvas,
  moveSlotRelationship,
  removeSlotRelationship,
  type SlotAddRequest,
  type SlotAllowedChoice,
  type SlotCanvas,
  type SlotRelationship,
} from "../api/contentExplorer/slotRelationshipApi";
import type { ContentTypeSummary } from "../api/developer/types";
import { listContentTypes } from "../api/developer/contentTypesApi";
import { findChildren } from "../api/contentExplorer/pathApi";
import type { PSPathItem } from "../api/contentExplorer/types";
import {
  canPreviewSnippetRow,
  openSnippetPreview,
} from "../contentExplorer/snippetPreview";
import { parseExplorerContentId } from "../contentExplorer/menuCatalogLoad";
import { captureDialogOpener, useDialogEscape, useDialogFocusTrap } from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import {
  canChangeRelatedSnippetTemplate,
  flattenRelatedContent,
  insertSlotChoices,
  relatedContentErrorReason,
  relatedInsertErrorReason,
  relatedItemOpenMode,
  relatedRemoveErrorReason,
  relatedReorderEnds,
  relatedReorderErrorReason,
  relatedRowCanOpen,
  type InsertSlotChoice,
  type RelatedContentRow,
} from "./editorRelatedContent";
import type { EditorHostMode } from "./editorHostUrl";
import { saveRelatedSnippetTemplate } from "./editorRelatedTemplate";
import {
  canMoveRelatedRowToAnotherSlot,
  relatedDestinationSlotChoices,
  saveRelatedSlotMove,
  type RelatedSlotDestination,
} from "./editorRelatedSlotMove";
import {
  RELATED_FOLDER_PICK_ROOT,
  relatedFolderRows,
  type RelatedFolderRow,
} from "./editorRelatedFolderPick";
import {
  saveRelatedQuickAdd,
  type RelatedQuickAddSave,
} from "./editorRelatedQuickAdd";
import {
  saveRelatedBulkAttach,
  type RelatedBulkAttachFailureReason,
  type RelatedBulkAttachReport,
} from "./editorRelatedBulkAttach";
import {
  createEditorItem,
  type ItemCreateRequest,
  type ItemCreateResult,
} from "./itemCreateApi";
import {
  closeReservedWindow,
  openEditorHost,
  reserveEditorWindow,
  type OpenEditorHostDeps,
} from "./openEditorHost";
import styles from "./EditorHost.module.css";
import { EDITOR_MSG } from "./messages";

export interface EditorRelatedContentPanelProps {
  itemId: string;
  /** View / promote: list only. Insert and remove are edit actions. */
  readOnly?: boolean;
  /** Current host mode. Open uses view for view and promote, otherwise edit. */
  hostMode?: EditorHostMode;
  loadCanvas?: (ownerId: number) => Promise<SlotCanvas>;
  loadLocal?: (itemId: string) => Promise<PSLocalDependencySummary>;
  insertRelationship?: (request: SlotAddRequest) => Promise<SlotRelationship>;
  removeRelationship?: (relationshipId: number) => Promise<void>;
  moveRelationship?: (
    relationshipId: number,
    direction: "UP" | "DOWN",
  ) => Promise<void>;
  /** POST template-slot. Keeps the current slot; only the snippet template changes. */
  changeSnippetTemplate?: (
    relationshipId: number,
    slotId: number,
    templateId: number,
  ) => Promise<SlotRelationship>;
  loadAllowedTemplates?: (
    slotId: number,
  ) => Promise<SlotAllowedChoice[]>;
  openRelatedItem?: (
    input: { id: number; mode: "edit" | "view" },
    deps: OpenEditorHostDeps,
  ) => Promise<boolean>;
  reserveRelatedWindow?: () => Window | null;
  /** Pathmanagement folder children. Pages and assets fill the item id. */
  listFolder?: (path: string) => Promise<PSPathItem[]>;
  /**
   * Create the quick-add item.
   * Defaults to the itemmanagement create POST.
   */
  createRelatedItem?: (
    request: ItemCreateRequest,
  ) => Promise<ItemCreateResult>;
  /** Content-type choices for the quick-add dialog. */
  loadContentTypes?: () => Promise<ContentTypeSummary[]>;
  /**
   * Optional injection seam: open one related snippet preview in a window.
   * Defaults to the assembly preview-location lookup + assembler render.
   */
  previewSnippet?: (request: {
    contentId: number;
    templateId: number;
  }) => Promise<void>;
}

function insertMessageKey(reason: ReturnType<typeof relatedInsertErrorReason>): string {
  if (reason === "bad_request") {
    return EDITOR_MSG.RELATED_INSERT_BAD;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_INSERT_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_INSERT_NOT_FOUND;
  }
  return EDITOR_MSG.RELATED_INSERT_FAILED;
}

function reorderMessageKey(
  reason: ReturnType<typeof relatedReorderErrorReason>,
): string {
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_MOVE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_MOVE_NOT_FOUND;
  }
  if (reason === "conflict") {
    return EDITOR_MSG.RELATED_MOVE_CONFLICT;
  }
  return EDITOR_MSG.RELATED_MOVE_FAILED;
}

function templateMessageKey(
  reason: ReturnType<typeof relatedInsertErrorReason>,
): string {
  if (reason === "bad_request") {
    return EDITOR_MSG.RELATED_TEMPLATE_BAD_REQUEST;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_TEMPLATE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_TEMPLATE_NOT_FOUND;
  }
  return EDITOR_MSG.RELATED_TEMPLATE_FAILED;
}

function slotMoveMessageKey(
  reason: "bad_request" | "forbidden" | "not_found" | "failed" | "same" | "not_allowed" | "no_template" | "needs_destination" | "not_slot",
): string {
  if (reason === "bad_request") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_BAD_REQUEST;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_NOT_FOUND;
  }
  if (reason === "same") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_SAME;
  }
  if (reason === "not_allowed") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_NOT_ALLOWED;
  }
  if (reason === "no_template" || reason === "not_slot") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_NO_TEMPLATE;
  }
  if (reason === "needs_destination") {
    return EDITOR_MSG.RELATED_MOVE_SLOT_NEEDS;
  }
  return EDITOR_MSG.RELATED_MOVE_SLOT_FAILED;
}

function quickAddMessageKey(result: RelatedQuickAddSave & { ok: false }): string {
  if (result.reason === "incomplete") {
    return EDITOR_MSG.RELATED_QUICK_ADD_INCOMPLETE;
  }
  if (result.reason === "name_nul") {
    return EDITOR_MSG.CREATE_NAME_NUL;
  }
  if (result.reason === "folder_nul") {
    return EDITOR_MSG.CREATE_FOLDER_NUL;
  }
  if (result.reason === "forbidden") {
    return EDITOR_MSG.RELATED_QUICK_ADD_FORBIDDEN;
  }
  if (result.reason === "not_found") {
    return EDITOR_MSG.RELATED_QUICK_ADD_NOT_FOUND;
  }
  if (result.stage === "attach") {
    return EDITOR_MSG.RELATED_QUICK_ADD_ATTACH_FAILED;
  }
  if (result.reason === "conflict") {
    return EDITOR_MSG.RELATED_QUICK_ADD_CONFLICT;
  }
  if (result.reason === "bad_request") {
    return EDITOR_MSG.RELATED_QUICK_ADD_BAD;
  }
  return EDITOR_MSG.RELATED_QUICK_ADD_FAILED;
}

function bulkRowMessageKey(reason: RelatedBulkAttachFailureReason): string {
  if (reason === "conflict") {
    return EDITOR_MSG.RELATED_BULK_ROW_FAILED_CONFLICT;
  }
  if (reason === "bad_request") {
    return EDITOR_MSG.RELATED_BULK_ROW_FAILED_BAD_REQUEST;
  }
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_BULK_ROW_FAILED_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_BULK_ROW_FAILED_NOT_FOUND;
  }
  return EDITOR_MSG.RELATED_BULK_ROW_FAILED;
}

function bulkRowName(rows: RelatedFolderRow[], dependentId: number): string {
  const row = rows.find((candidate) => candidate.contentId === dependentId);
  return row ? `${row.name} (${dependentId})` : String(dependentId);
}

function removeMessageKey(reason: ReturnType<typeof relatedRemoveErrorReason>): string {
  if (reason === "forbidden") {
    return EDITOR_MSG.RELATED_REMOVE_FORBIDDEN;
  }
  if (reason === "not_found") {
    return EDITOR_MSG.RELATED_REMOVE_NOT_FOUND;
  }
  return EDITOR_MSG.RELATED_REMOVE_FAILED;
}

function handleOpenRelated(  rowItemId: string,
  hostMode: EditorHostMode,
  reserveRelatedWindow: () => Window | null,
  openRelatedItem: NonNullable<EditorRelatedContentPanelProps["openRelatedItem"]>,
  setOpenErrorKey: (key: string | null) => void,
): void {
  const contentId = parseExplorerContentId(rowItemId);
  if (contentId == null || !relatedRowCanOpen(rowItemId)) {
    return;
  }
  const reserved = reserveRelatedWindow();
  const mode = relatedItemOpenMode(hostMode);
  void openRelatedItem({ id: contentId, mode }, { reservedWindow: reserved }).then(
    (ok) => {
      if (!ok) {
        closeReservedWindow(reserved);
        setOpenErrorKey(EDITOR_MSG.RELATED_OPEN_FAILED);
        return;
      }
      setOpenErrorKey(null);
    },
  );
}

/**
 * Open the assembled snippet preview for one related row in a new window.
 * Rows without a snippet template id have no preview affordance.
 */
async function handlePreviewSnippet(
  row: RelatedContentRow,
  previewSnippet: NonNullable<
    EditorRelatedContentPanelProps["previewSnippet"]
  >,
  setPreviewBusy: (busy: boolean) => void,
  setPreviewErrorKey: (key: string | null) => void,
): Promise<void> {
  const contentId = Number(row.itemId);
  const templateId = Number(row.templateId);
  if (!canPreviewSnippetRow(contentId, templateId)) {
    setPreviewErrorKey(EDITOR_MSG.RELATED_PREVIEW_FAILED);
    return;
  }
  setPreviewBusy(true);
  setPreviewErrorKey(null);
  try {
    await previewSnippet({ contentId, templateId });
  } catch {
    setPreviewErrorKey(EDITOR_MSG.RELATED_PREVIEW_FAILED);
  } finally {
    setPreviewBusy(false);
  }
}

export function EditorRelatedContentPanel({
  itemId,
  readOnly = false,
  hostMode = "edit",
  loadCanvas = fetchSlotCanvas,
  loadLocal = fetchLocal,
  insertRelationship = addSlotRelationship,
  removeRelationship = removeSlotRelationship,
  moveRelationship = (relationshipId, direction) =>
    moveSlotRelationship(relationshipId, direction),
  changeSnippetTemplate = changeSlotTemplateSlot,
  loadAllowedTemplates = (slotId) => fetchSlotAllowedTemplates(slotId),
  openRelatedItem = openEditorHost,
  reserveRelatedWindow = reserveEditorWindow,
  listFolder = findChildren,
  createRelatedItem = createEditorItem,
  loadContentTypes = listContentTypes,
  previewSnippet = openSnippetPreview,
}: EditorRelatedContentPanelProps): React.ReactElement {
  const [rows, setRows] = useState<RelatedContentRow[]>([]);
  const [choices, setChoices] = useState<InsertSlotChoice[]>([]);
  const [slotId, setSlotId] = useState("");
  const [dependentId, setDependentId] = useState("");
  const [inserting, setInserting] = useState(false);
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [movingId, setMovingId] = useState<number | null>(null);
  const [moveErrorKey, setMoveErrorKey] = useState<string | null>(null);
  const [moveDetail, setMoveDetail] = useState("");
  const [insertErrorKey, setInsertErrorKey] = useState<string | null>(null);
  const [insertDetail, setInsertDetail] = useState("");
  const [removeErrorKey, setRemoveErrorKey] = useState<string | null>(null);
  const [removeDetail, setRemoveDetail] = useState("");
  const [openErrorKey, setOpenErrorKey] = useState<string | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewErrorKey, setPreviewErrorKey] = useState<string | null>(null);
  const [templateRow, setTemplateRow] = useState<RelatedContentRow | null>(null);
  const [templateChoices, setTemplateChoices] = useState<SlotAllowedChoice[]>([]);
  const [pickedTemplate, setPickedTemplate] = useState("");
  const [templateNotice, setTemplateNotice] = useState<string | null>(null);
  const [templateErrorKey, setTemplateErrorKey] = useState<string | null>(null);
  const [templateDetail, setTemplateDetail] = useState("");
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateSaved, setTemplateSaved] = useState(false);
  const [slotMoveRow, setSlotMoveRow] = useState<RelatedContentRow | null>(null);
  const [pickedSlot, setPickedSlot] = useState("");
  const [pageSlots, setPageSlots] = useState<RelatedSlotDestination[]>([]);
  const [slotMoveBusy, setSlotMoveBusy] = useState(false);
  const [slotMoveSaved, setSlotMoveSaved] = useState(false);
  const [slotMoveErrorKey, setSlotMoveErrorKey] = useState<string | null>(null);
  const [slotMoveDetail, setSlotMoveDetail] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerPath, setPickerPath] = useState(RELATED_FOLDER_PICK_ROOT);
  const [pickerRows, setPickerRows] = useState<RelatedFolderRow[]>([]);
  const [pickerBusy, setPickerBusy] = useState(false);
  const [pickerErrorKey, setPickerErrorKey] = useState<string | null>(null);
  const [pickedId, setPickedId] = useState<number | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickAddTypes, setQuickAddTypes] = useState<ContentTypeSummary[]>([]);
  const [quickAddTypesBusy, setQuickAddTypesBusy] = useState(false);
  const [quickAddTypesError, setQuickAddTypesError] = useState(false);
  const [quickAddType, setQuickAddType] = useState("");
  const [quickAddFolder, setQuickAddFolder] = useState("");
  const [quickAddName, setQuickAddName] = useState("");
  const [quickAddBusy, setQuickAddBusy] = useState(false);
  const [quickAddErrorKey, setQuickAddErrorKey] = useState<string | null>(null);
  const [quickAddDetail, setQuickAddDetail] = useState("");
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkPath, setBulkPath] = useState(RELATED_FOLDER_PICK_ROOT);
  const [bulkRows, setBulkRows] = useState<RelatedFolderRow[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkErrorKey, setBulkErrorKey] = useState<string | null>(null);
  const [bulkSelected, setBulkSelected] = useState<number[]>([]);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkReport, setBulkReport] = useState<RelatedBulkAttachReport | null>(null);
  const [reloadToken, setReloadToken] = useState(0);
  const [loading, setLoading] = useState(true);
  const [errorKey, setErrorKey] = useState<string | null>(null);
  const [errorDetail, setErrorDetail] = useState("");

  // Escape closes each inline sub-dialog; focus returns to its opener (#4532).
  // Peer: EditorPublishNowDialog + architecture useDialogEscape dialogs.
  useDialogEscape(pickerOpen, pickerBusy, cancelPicker);
  useDialogEscape(quickAddOpen, quickAddBusy, cancelQuickAdd);
  useDialogEscape(bulkOpen, bulkBusy || bulkRunning, cancelBulk);
  useDialogEscape(templateRow != null, templateBusy, cancelTemplateDialog);
  useDialogEscape(slotMoveRow != null, slotMoveBusy, cancelSlotMoveDialog);

  // aria-modal dialogs move focus inside on open and trap Tab (#6718).
  // Peer: developer SnippetLibraryDialog + WorkflowAssociationDialog.
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const quickAddRef = useRef<HTMLDivElement | null>(null);
  const bulkRef = useRef<HTMLDivElement | null>(null);
  const templateRef = useRef<HTMLDivElement | null>(null);
  const slotMoveRef = useRef<HTMLDivElement | null>(null);
  useDialogFocusTrap(pickerOpen, pickerRef);
  useDialogFocusTrap(quickAddOpen, quickAddRef);
  useDialogFocusTrap(bulkOpen, bulkRef);
  useDialogFocusTrap(templateRow != null, templateRef);
  useDialogFocusTrap(slotMoveRow != null, slotMoveRef);

  useEffect(() => {
    let cancelled = false;
    const ownerId = Number(itemId);
    if (!Number.isFinite(ownerId) || ownerId <= 0) {
      setRows([]);
      setLoading(false);
      setErrorKey(EDITOR_MSG.RELATED_FAILED);
      return;
    }
    setLoading(true);
    setErrorKey(null);
    setErrorDetail("");
    setChoices([]);
    void (async () => {
      try {
        const [canvasSettled, localSettled] = await Promise.allSettled([
          loadCanvas(ownerId),
          loadLocal(itemId),
        ]);
        if (cancelled) {
          return;
        }
        const canvasForbidden =
          canvasSettled.status === "rejected" &&
          relatedContentErrorReason(canvasSettled.reason) === "forbidden";
        const localForbidden =
          localSettled.status === "rejected" &&
          relatedContentErrorReason(localSettled.reason) === "forbidden";
        if (canvasForbidden && localForbidden) {
          setRows([]);
          setChoices([]);
          setPageSlots([]);
          setErrorKey(EDITOR_MSG.RELATED_FORBIDDEN);
          return;
        }
        if (
          canvasSettled.status === "rejected" &&
          localSettled.status === "rejected"
        ) {
          const reason = relatedContentErrorReason(canvasSettled.reason);
          setRows([]);
          setChoices([]);
          setPageSlots([]);
          setErrorKey(
            reason === "forbidden"
              ? EDITOR_MSG.RELATED_FORBIDDEN
              : EDITOR_MSG.RELATED_FAILED,
          );
          setErrorDetail(
            formatApiError(
              canvasSettled.reason,
              message(EDITOR_MSG.RELATED_FAILED),
            ),
          );
          return;
        }
        const canvas =
          canvasSettled.status === "fulfilled" ? canvasSettled.value : null;
        const local =
          localSettled.status === "fulfilled" ? localSettled.value : null;
        const nextChoices = insertSlotChoices(canvas);
        setChoices(nextChoices);
        setPageSlots(
          (canvas?.slots ?? []).map((slot) => ({
            slotId: slot.slotId,
            label: (slot.label || slot.name || "").trim() || "Slot",
          })),
        );
        setSlotId((current) => {
          if (nextChoices.some((c) => String(c.slotId) === current)) {
            return current;
          }
          return nextChoices.length > 0 ? String(nextChoices[0].slotId) : "";
        });
        setRows(flattenRelatedContent(canvas, local));
        if (canvasForbidden || localForbidden) {
          setErrorKey(EDITOR_MSG.RELATED_FORBIDDEN);
        }
      } catch (err) {
        if (cancelled || isSessionRedirectError(err)) {
          return;
        }
        const reason = relatedContentErrorReason(err);
        setRows([]);
        setChoices([]);
        setPageSlots([]);
        setErrorKey(
          reason === "forbidden"
            ? EDITOR_MSG.RELATED_FORBIDDEN
            : EDITOR_MSG.RELATED_FAILED,
        );
        setErrorDetail(formatApiError(err, message(EDITOR_MSG.RELATED_FAILED)));
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [itemId, loadCanvas, loadLocal, reloadToken]);

  const selected = choices.find((c) => String(c.slotId) === slotId) ?? null;

  async function loadPicker(path: string): Promise<void> {
    const next = path.trim() || RELATED_FOLDER_PICK_ROOT;
    setPickerPath(next);
    setPickerBusy(true);
    setPickerErrorKey(null);
    setPickedId(null);
    try {
      const children = await listFolder(next);
      setPickerRows(relatedFolderRows(children));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setPickerRows([]);
      const reason = relatedContentErrorReason(err);
      setPickerErrorKey(
        reason === "forbidden"
          ? EDITOR_MSG.RELATED_PICK_FORBIDDEN
          : EDITOR_MSG.RELATED_PICK_FAILED,
      );
    } finally {
      setPickerBusy(false);
    }
  }

  function openPicker(): void {
    setPickerOpen(true);
    setPickerRows([]);
    setPickedId(null);
    setPickerErrorKey(null);
    void loadPicker(pickerPath || RELATED_FOLDER_PICK_ROOT);
  }

  function cancelPicker(): void {
    setPickerOpen(false);
    setPickedId(null);
    setPickerErrorKey(null);
    setPickerRows([]);
  }

  function usePickedItem(): void {
    if (pickedId == null || pickedId <= 0) {
      return;
    }
    setDependentId(String(pickedId));
    setInsertErrorKey(null);
    setInsertDetail("");
    cancelPicker();
  }

  async function openQuickAdd(): Promise<void> {
    setQuickAddOpen(true);
    setQuickAddErrorKey(null);
    setQuickAddDetail("");
    setQuickAddTypesError(false);
    setQuickAddTypesBusy(true);
    try {
      const types = await loadContentTypes();
      setQuickAddTypes(types);
      setQuickAddType((current) => {
        if (current && types.some((t) => t.name === current)) {
          return current;
        }
        return "";
      });
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setQuickAddTypes([]);
      setQuickAddTypesError(true);
    } finally {
      setQuickAddTypesBusy(false);
    }
  }

  function cancelQuickAdd(): void {
    if (quickAddBusy) {
      return;
    }
    setQuickAddOpen(false);
    setQuickAddErrorKey(null);
    setQuickAddDetail("");
    setQuickAddTypesError(false);
  }

  async function applyQuickAdd(): Promise<void> {
    if (quickAddBusy || !selected) {
      return;
    }
    setQuickAddBusy(true);
    setQuickAddErrorKey(null);
    setQuickAddDetail("");
    const ownerId = Number(itemId);
    const result = await saveRelatedQuickAdd({
      ownerId,
      slotId: selected.slotId,
      templateId: selected.templateId,
      contentType: quickAddType,
      folderPath: quickAddFolder,
      name: quickAddName,
      create: createRelatedItem,
      insert: insertRelationship,
    });
    setQuickAddBusy(false);
    if (!result.ok) {
      setQuickAddErrorKey(quickAddMessageKey(result));
      setQuickAddDetail("");
      return;
    }
    setQuickAddOpen(false);
    setQuickAddType("");
    setQuickAddFolder("");
    setQuickAddName("");
    setReloadToken((n) => n + 1);
  }

  async function loadBulk(path: string): Promise<void> {
    const next = path.trim() || RELATED_FOLDER_PICK_ROOT;
    setBulkPath(next);
    setBulkBusy(true);
    setBulkErrorKey(null);
    try {
      const children = await listFolder(next);
      setBulkRows(relatedFolderRows(children));
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setBulkRows([]);
      const reason = relatedContentErrorReason(err);
      setBulkErrorKey(
        reason === "forbidden"
          ? EDITOR_MSG.RELATED_BULK_FORBIDDEN
          : EDITOR_MSG.RELATED_BULK_FAILED,
      );
    } finally {
      setBulkBusy(false);
    }
  }

  function openBulk(): void {
    setBulkOpen(true);
    setBulkRows([]);
    setBulkSelected([]);
    setBulkReport(null);
    setBulkErrorKey(null);
    void loadBulk(bulkPath || RELATED_FOLDER_PICK_ROOT);
  }

  function cancelBulk(): void {
    if (bulkBusy || bulkRunning) {
      return;
    }
    dismissBulk();
  }

  /**
   * Close the bulk dialog. The list reloads here — not at apply time — so
   * the report stays mounted (and focus-trapped) across the refresh.
   */
  function dismissBulk(): void {
    if (bulkReport != null && bulkReport.attached.length > 0) {
      setReloadToken((n) => n + 1);
    }
    setBulkOpen(false);
    setBulkSelected([]);
    setBulkErrorKey(null);
    setBulkRows([]);
    setBulkReport(null);
  }

  function toggleBulkSelected(contentId: number): void {
    if (bulkRunning) {
      return;
    }
    setBulkSelected((current) =>
      current.includes(contentId)
        ? current.filter((id) => id !== contentId)
        : [...current, contentId],
    );
  }

  async function applyBulk(): Promise<void> {
    if (bulkRunning || !selected || bulkSelected.length === 0) {
      return;
    }
    setBulkRunning(true);
    const ownerId = Number(itemId);
    const result = await saveRelatedBulkAttach({
      ownerId,
      slotId: selected.slotId,
      templateId: selected.templateId,
      dependentIds: bulkSelected,
      insert: insertRelationship,
    });
    setBulkRunning(false);
    if ("reason" in result) {
      setBulkErrorKey(EDITOR_MSG.RELATED_BULK_FAILED);
      return;
    }
    setBulkReport(result.report);
  }

  function closeBulk(): void {
    dismissBulk();
  }

  async function handleInsert(): Promise<void> {
    const ownerId = Number(itemId);
    const dependent = Number(dependentId.trim());
    if (
      !selected ||
      selected.templateId <= 0 ||
      !Number.isFinite(ownerId) ||
      ownerId <= 0 ||
      !Number.isFinite(dependent) ||
      dependent <= 0
    ) {
      setInsertErrorKey(EDITOR_MSG.RELATED_INSERT_BAD);
      setInsertDetail("");
      return;
    }
    setInserting(true);
    setInsertErrorKey(null);
    setInsertDetail("");
    try {
      await insertRelationship({
        ownerId,
        dependentId: dependent,
        slotId: selected.slotId,
        templateId: selected.templateId,
      });
      setDependentId("");
      setReloadToken((n) => n + 1);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = relatedInsertErrorReason(err);
      setInsertErrorKey(insertMessageKey(reason));
      setInsertDetail(formatApiError(err, message(EDITOR_MSG.RELATED_INSERT_FAILED)));
    } finally {
      setInserting(false);
    }
  }

  async function handleMove(
    relationshipId: number,
    direction: "UP" | "DOWN",
  ): Promise<void> {
    if (!(relationshipId > 0) || movingId != null || removingId != null) {
      return;
    }
    setMovingId(relationshipId);
    setMoveErrorKey(null);
    setMoveDetail("");
    try {
      await moveRelationship(relationshipId, direction);
      setReloadToken((n) => n + 1);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = relatedReorderErrorReason(err);
      setMoveErrorKey(reorderMessageKey(reason));
      setMoveDetail(formatApiError(err, message(EDITOR_MSG.RELATED_MOVE_FAILED)));
    } finally {
      setMovingId(null);
    }
  }

  async function openTemplateDialog(row: RelatedContentRow): Promise<void> {
    if (!canChangeRelatedSnippetTemplate(row) || readOnly) {
      return;
    }
    setTemplateRow(row);
    setTemplateNotice(null);
    setTemplateErrorKey(null);
    setTemplateDetail("");
    setTemplateSaved(false);
    setPickedTemplate(row.templateId != null && row.templateId > 0 ? String(row.templateId) : "");
    setTemplateChoices([]);
    try {
      const choicesForSlot = await loadAllowedTemplates(Number(row.slotId));
      setTemplateChoices(choicesForSlot);
      setPickedTemplate((current) => {
        if (current && choicesForSlot.some((c) => String(c.id) === current)) {
          return current;
        }
        return choicesForSlot[0] ? String(choicesForSlot[0].id) : "";
      });
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      setTemplateNotice(message(EDITOR_MSG.RELATED_TEMPLATE_FAILED));
    }
  }

  function cancelTemplateDialog(): void {
    setTemplateRow(null);
    setTemplateChoices([]);
    setPickedTemplate("");
    setTemplateNotice(null);
  }

  async function applyTemplateDialog(): Promise<void> {
    if (templateRow == null || templateBusy) {
      return;
    }
    setTemplateBusy(true);
    setTemplateErrorKey(null);
    setTemplateDetail("");
    setTemplateSaved(false);
    const result = await saveRelatedSnippetTemplate({
      row: templateRow,
      templateId: Number(pickedTemplate),
      change: changeSnippetTemplate,
    });
    setTemplateBusy(false);
    if (!result.ok) {
      if (result.reason === "needs_template" || result.reason === "not_slot") {
        setTemplateNotice(message(EDITOR_MSG.RELATED_TEMPLATE_NEEDS));
        return;
      }
      setTemplateErrorKey(templateMessageKey(result.reason));
      setTemplateDetail("");
      return;
    }
    setTemplateSaved(true);
    setTemplateRow(null);
    setReloadToken((n) => n + 1);
  }

  function openSlotMoveDialog(row: RelatedContentRow): void {
    if (!canMoveRelatedRowToAnotherSlot(row) || readOnly) {
      return;
    }
    setSlotMoveRow(row);
    setPickedSlot("");
    setSlotMoveSaved(false);
    setSlotMoveErrorKey(null);
    setSlotMoveDetail("");
  }

  function cancelSlotMoveDialog(): void {
    setSlotMoveRow(null);
    setPickedSlot("");
    setSlotMoveErrorKey(null);
    setSlotMoveDetail("");
  }

  async function applySlotMoveDialog(): Promise<void> {
    if (slotMoveRow == null || slotMoveBusy) {
      return;
    }
    setSlotMoveBusy(true);
    setSlotMoveErrorKey(null);
    setSlotMoveDetail("");
    setSlotMoveSaved(false);
    const result = await saveRelatedSlotMove({
      row: slotMoveRow,
      destinationSlotId: Number(pickedSlot),
      pageSlotIds: pageSlots.map((slot) => slot.slotId),
      move: changeSnippetTemplate,
    });
    setSlotMoveBusy(false);
    if (!result.ok) {
      setSlotMoveErrorKey(slotMoveMessageKey(result.reason));
      setSlotMoveDetail("");
      return;
    }
    setSlotMoveSaved(true);
    setSlotMoveRow(null);
    setReloadToken((n) => n + 1);
  }

  async function handleRemove(relationshipId: number): Promise<void> {
    if (!(relationshipId > 0)) {
      return;
    }
    setRemovingId(relationshipId);
    setRemoveErrorKey(null);
    setRemoveDetail("");
    try {
      await removeRelationship(relationshipId);
      setReloadToken((n) => n + 1);
    } catch (err) {
      if (isSessionRedirectError(err)) {
        return;
      }
      const reason = relatedRemoveErrorReason(err);
      setRemoveErrorKey(removeMessageKey(reason));
      setRemoveDetail(formatApiError(err, message(EDITOR_MSG.RELATED_REMOVE_FAILED)));
    } finally {
      setRemovingId(null);
    }
  }

  return (
    <section className={styles.form} data-testid="editor-related-panel">
      <h2 className={styles.label}>{message(EDITOR_MSG.RELATED_TITLE)}</h2>
      {!readOnly && !loading && choices.length > 0 ? (
        <div className={styles.form} data-testid="editor-related-insert">
          <label className={styles.field}>
            {message(EDITOR_MSG.RELATED_SLOT)}
            <select
              className={styles.input}
              data-testid="editor-related-slot"
              value={slotId}
              onChange={(e) => setSlotId(e.target.value)}
            >
              {choices.map((choice) => (
                <option key={choice.slotId} value={String(choice.slotId)}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <label className={styles.field}>
            {message(EDITOR_MSG.RELATED_ITEM_ID)}
            <input
              className={styles.input}
              data-testid="editor-related-item"
              value={dependentId}
              inputMode="numeric"
              onChange={(e) => setDependentId(e.target.value)}
            />
          </label>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-related-pick"
              disabled={inserting}
              onClick={(e) => {
                captureDialogOpener(e.currentTarget);
                openPicker();
              }}
            >
              {message(EDITOR_MSG.RELATED_PICK)}
            </button>
            <button
              type="button"
              className={`${styles.button} ${styles.buttonPrimary}`}
              data-testid="editor-related-insert-submit"
              disabled={inserting}
              onClick={() => void handleInsert()}
            >
              {message(
                inserting ? EDITOR_MSG.RELATED_INSERTING : EDITOR_MSG.RELATED_INSERT,
              )}
            </button>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-related-quick-add"
              disabled={inserting}
              onClick={(e) => {
                captureDialogOpener(e.currentTarget);
                void openQuickAdd();
              }}
            >
              {message(EDITOR_MSG.RELATED_QUICK_ADD)}
            </button>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-related-bulk-attach"
              disabled={inserting}
              onClick={(e) => {
                captureDialogOpener(e.currentTarget);
                openBulk();
              }}
            >
              {message(EDITOR_MSG.RELATED_BULK)}
            </button>
          </div>
          {insertErrorKey ? (
            <div
              className={styles.status}
              role="alert"
              data-testid="editor-related-insert-error"
            >
              {message(insertErrorKey)}
              {insertDetail ? ` ${insertDetail}` : ""}
            </div>
          ) : null}
          {pickerOpen ? (
            <div
              className={styles.form}
              ref={pickerRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="editor-related-pick-title"
              data-testid="editor-related-pick-dialog"
            >
              <h3 id="editor-related-pick-title" className={styles.label}>
                {message(EDITOR_MSG.RELATED_PICK_TITLE)}
              </h3>
              <label className={styles.field}>
                {message(EDITOR_MSG.RELATED_PICK_PATH)}
                <input
                  className={styles.input}
                  data-testid="editor-related-pick-path"
                  value={pickerPath}
                  onChange={(e) => setPickerPath(e.target.value)}
                />
              </label>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-pick-list"
                  disabled={pickerBusy}
                  onClick={() => void loadPicker(pickerPath)}
                >
                  {message(EDITOR_MSG.RELATED_PICK_LIST)}
                </button>
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-pick-cancel"
                  onClick={cancelPicker}
                >
                  {message(EDITOR_MSG.RELATED_TEMPLATE_CANCEL)}
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  data-testid="editor-related-pick-use"
                  disabled={pickedId == null}
                  onClick={usePickedItem}
                >
                  {message(EDITOR_MSG.RELATED_PICK_USE)}
                </button>
              </div>
              {pickerBusy ? (
                <div className={styles.status} data-testid="editor-related-pick-loading">
                  {message(EDITOR_MSG.RELATED_PICK_LOADING)}
                </div>
              ) : null}
              {pickerErrorKey ? (
                <div
                  className={styles.status}
                  role="alert"
                  data-testid="editor-related-pick-error"
                >
                  {message(pickerErrorKey)}
                </div>
              ) : null}
              {!pickerBusy && pickerErrorKey == null && pickerRows.length === 0 ? (
                <div className={styles.status} data-testid="editor-related-pick-empty">
                  {message(EDITOR_MSG.RELATED_PICK_EMPTY)}
                </div>
              ) : null}
              {pickerRows.length > 0 ? (
                <ul data-testid="editor-related-pick-list-items">
                  {pickerRows.map((row) =>
                    row.folder ? (
                      <li key={row.key}>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-related-pick-folder"
                          onClick={() => void loadPicker(row.path)}
                        >
                          {row.name}
                        </button>
                      </li>
                    ) : (
                      <li key={row.key}>
                        <button
                          type="button"
                          className={styles.button}
                          data-testid="editor-related-pick-item"
                          data-content-id={String(row.contentId)}
                          aria-pressed={pickedId === row.contentId}
                          onClick={() => setPickedId(row.contentId)}
                        >
                          {row.name}
                        </button>
                      </li>
                    ),
                  )}
                </ul>
              ) : null}
            </div>
          ) : null}
          {quickAddOpen ? (
            <div
              className={styles.form}
              ref={quickAddRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="editor-related-quick-add-title"
              data-testid="editor-related-quick-add-dialog"
            >
              <h3 id="editor-related-quick-add-title" className={styles.label}>
                {message(EDITOR_MSG.RELATED_QUICK_ADD_TITLE)}
              </h3>
              <p className={styles.status}>
                {message(EDITOR_MSG.RELATED_QUICK_ADD_HINT)}
              </p>
              <label className={styles.field}>
                {message(EDITOR_MSG.RELATED_QUICK_ADD_TYPE)}
                <select
                  className={styles.input}
                  data-testid="editor-related-quick-add-type"
                  value={quickAddType}
                  disabled={quickAddBusy || quickAddTypesBusy}
                  onChange={(e) => setQuickAddType(e.target.value)}
                >
                  <option value="">
                    {message(EDITOR_MSG.RELATED_QUICK_ADD_TYPE)}
                  </option>
                  {quickAddTypes.map((t) => (
                    <option key={t.name} value={t.name}>
                      {t.label || t.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className={styles.field}>
                {message(EDITOR_MSG.RELATED_QUICK_ADD_FOLDER)}
                <input
                  className={styles.input}
                  data-testid="editor-related-quick-add-folder"
                  value={quickAddFolder}
                  disabled={quickAddBusy}
                  onChange={(e) => setQuickAddFolder(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                {message(EDITOR_MSG.RELATED_QUICK_ADD_NAME)}
                <input
                  className={styles.input}
                  data-testid="editor-related-quick-add-name"
                  value={quickAddName}
                  disabled={quickAddBusy}
                  onChange={(e) => setQuickAddName(e.target.value)}
                />
              </label>
              <div className={styles.actions}>
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-quick-add-cancel"
                  disabled={quickAddBusy}
                  onClick={cancelQuickAdd}
                >
                  {message(EDITOR_MSG.RELATED_TEMPLATE_CANCEL)}
                </button>
                <button
                  type="button"
                  className={`${styles.button} ${styles.buttonPrimary}`}
                  data-testid="editor-related-quick-add-create"
                  disabled={quickAddBusy || quickAddTypesBusy || quickAddTypesError}
                  onClick={() => void applyQuickAdd()}
                >
                  {message(
                    quickAddBusy
                      ? EDITOR_MSG.RELATED_QUICK_ADD_CREATING
                      : EDITOR_MSG.RELATED_QUICK_ADD_CREATE,
                  )}
                </button>
              </div>
              {quickAddTypesError ? (
                <div
                  className={styles.status}
                  role="alert"
                  data-testid="editor-related-quick-add-error"
                >
                  {message(EDITOR_MSG.RELATED_QUICK_ADD_TYPES_FAILED)}
                </div>
              ) : null}
              {quickAddErrorKey ? (
                <div
                  className={styles.status}
                  role="alert"
                  data-testid="editor-related-quick-add-error"
                >
                  {message(quickAddErrorKey)}
                  {quickAddDetail ? ` ${quickAddDetail}` : ""}
                </div>
              ) : null}
            </div>
          ) : null}
          {bulkOpen ? (
            <div
              className={styles.form}
              ref={bulkRef}
              role="dialog"
              aria-modal="true"
              aria-labelledby="editor-related-bulk-title"
              data-testid="editor-related-bulk-dialog"
            >
              <h3 id="editor-related-bulk-title" className={styles.label}>
                {message(EDITOR_MSG.RELATED_BULK_TITLE)}
              </h3>
              {bulkReport == null ? (
                <>
                  <p className={styles.status}>
                    {message(EDITOR_MSG.RELATED_BULK_HINT)}
                  </p>
                  <label className={styles.field}>
                    {message(EDITOR_MSG.RELATED_BULK_PATH)}
                    <input
                      className={styles.input}
                      data-testid="editor-related-bulk-path"
                      value={bulkPath}
                      disabled={bulkBusy || bulkRunning}
                      onChange={(e) => setBulkPath(e.target.value)}
                    />
                  </label>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={styles.button}
                      data-testid="editor-related-bulk-list"
                      disabled={bulkBusy || bulkRunning}
                      onClick={() => void loadBulk(bulkPath)}
                    >
                      {message(EDITOR_MSG.RELATED_BULK_LIST)}
                    </button>
                    <button
                      type="button"
                      className={styles.button}
                      data-testid="editor-related-bulk-cancel"
                      disabled={bulkBusy || bulkRunning}
                      onClick={cancelBulk}
                    >
                      {message(EDITOR_MSG.RELATED_TEMPLATE_CANCEL)}
                    </button>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonPrimary}`}
                      data-testid="editor-related-bulk-run"
                      disabled={bulkSelected.length === 0 || bulkBusy || bulkRunning}
                      onClick={() => void applyBulk()}
                    >
                      {message(
                        bulkRunning
                          ? EDITOR_MSG.RELATED_BULK_ATTACHING
                          : EDITOR_MSG.RELATED_BULK_ATTACH,
                      )}
                    </button>
                  </div>
                  <div
                    className={styles.status}
                    data-testid="editor-related-bulk-selected"
                  >
                    {message(EDITOR_MSG.RELATED_BULK_SELECTED)}:{" "}
                    {bulkSelected.length}
                  </div>
                  {bulkBusy ? (
                    <div
                      className={styles.status}
                      data-testid="editor-related-bulk-loading"
                    >
                      {message(EDITOR_MSG.RELATED_BULK_LOADING)}
                    </div>
                  ) : null}
                  {bulkErrorKey ? (
                    <div
                      className={styles.status}
                      role="alert"
                      data-testid="editor-related-bulk-error"
                    >
                      {message(bulkErrorKey)}
                    </div>
                  ) : null}
                  {!bulkBusy && bulkErrorKey == null && bulkRows.length === 0 ? (
                    <div
                      className={styles.status}
                      data-testid="editor-related-bulk-empty"
                    >
                      {message(EDITOR_MSG.RELATED_BULK_EMPTY)}
                    </div>
                  ) : null}
                  {bulkRows.length > 0 ? (
                    <ul data-testid="editor-related-bulk-list-items">
                      {bulkRows.map((row) =>
                        row.folder ? (
                          <li key={row.key}>
                            <button
                              type="button"
                              className={styles.button}
                              data-testid="editor-related-bulk-folder"
                              disabled={bulkBusy || bulkRunning}
                              onClick={() => void loadBulk(row.path)}
                            >
                              {row.name}
                            </button>
                          </li>
                        ) : (
                          <li key={row.key}>
                            <label>
                              <input
                                type="checkbox"
                                data-testid="editor-related-bulk-toggle"
                                data-content-id={String(row.contentId)}
                                checked={
                                  row.contentId != null &&
                                  bulkSelected.includes(row.contentId)
                                }
                                disabled={bulkRunning}
                                onChange={() => {
                                  if (row.contentId != null) {
                                    toggleBulkSelected(row.contentId);
                                  }
                                }}
                              />
                              {row.name}
                            </label>
                          </li>
                        ),
                      )}
                    </ul>
                  ) : null}
                </>
              ) : (
                <>
                  <div
                    className={styles.status}
                    role="status"
                    data-testid="editor-related-bulk-summary"
                  >
                    {message(EDITOR_MSG.RELATED_BULK_SUMMARY)
                      .split("{attached}")
                      .join(String(bulkReport.attached.length))
                      .split("{skipped}")
                      .join(String(bulkReport.skipped.length))
                      .split("{failed}")
                      .join(String(bulkReport.failed.length))}
                  </div>
                  <ul data-testid="editor-related-bulk-report">
                    {bulkReport.attached.map((id) => (
                      <li
                        key={`attached:${id}`}
                        data-testid="editor-related-bulk-row"
                        data-outcome="attached"
                        data-content-id={String(id)}
                      >
                        {message(EDITOR_MSG.RELATED_BULK_ROW_ATTACHED)}:{" "}
                        {bulkRowName(bulkRows, id)}
                      </li>
                    ))}
                    {bulkReport.skipped.map((row) => (
                      <li
                        key={`skipped:${row.dependentId}`}
                        data-testid="editor-related-bulk-row"
                        data-outcome="skipped"
                        data-content-id={String(row.dependentId)}
                      >
                        {message(
                          EDITOR_MSG.RELATED_BULK_ROW_SKIPPED_DUPLICATE,
                        )}
                        : {bulkRowName(bulkRows, row.dependentId)}
                      </li>
                    ))}
                    {bulkReport.failed.map((row) => (
                      <li
                        key={`failed:${row.dependentId}`}
                        data-testid="editor-related-bulk-row"
                        data-outcome="failed"
                        data-content-id={String(row.dependentId)}
                      >
                        {message(bulkRowMessageKey(row.reason))}:{" "}
                        {bulkRowName(bulkRows, row.dependentId)}
                      </li>
                    ))}
                  </ul>
                  <div className={styles.actions}>
                    <button
                      type="button"
                      className={`${styles.button} ${styles.buttonPrimary}`}
                      data-testid="editor-related-bulk-close"
                      onClick={closeBulk}
                    >
                      {message(EDITOR_MSG.RELATED_BULK_CLOSE)}
                    </button>
                  </div>
                </>
              )}
            </div>
          ) : null}
        </div>
      ) : null}
      {loading ? (
        <div className={styles.status} data-testid="editor-related-loading">
          {message(EDITOR_MSG.RELATED_LOADING)}
        </div>
      ) : null}
      {errorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-error"
        >
          {message(errorKey)}
          {errorDetail ? ` ${errorDetail}` : ""}
        </div>
      ) : null}
      {!loading && rows.length === 0 && errorKey == null ? (
        <div className={styles.status} data-testid="editor-related-empty">
          {message(EDITOR_MSG.RELATED_EMPTY)}
        </div>
      ) : null}
      {moveErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-move-error"
        >
          {message(moveErrorKey)}
          {moveDetail ? ` ${moveDetail}` : ""}
        </div>
      ) : null}
      {removeErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-remove-error"
        >
          {message(removeErrorKey)}
          {removeDetail ? ` ${removeDetail}` : ""}
        </div>
      ) : null}
      {templateErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-template-error"
        >
          {message(templateErrorKey)}
          {templateDetail ? ` ${templateDetail}` : ""}
        </div>
      ) : null}
      {templateSaved ? (
        <div className={styles.status} data-testid="editor-related-template-saved">
          {message(EDITOR_MSG.RELATED_TEMPLATE_SAVED)}
        </div>
      ) : null}
      {slotMoveSaved ? (
        <div className={styles.status} data-testid="editor-related-slot-move-saved">
          {message(EDITOR_MSG.RELATED_MOVE_SLOT_SAVED)}
        </div>
      ) : null}
      {slotMoveErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-slot-move-error"
        >
          {message(slotMoveErrorKey)}
          {slotMoveDetail ? ` ${slotMoveDetail}` : ""}
        </div>
      ) : null}
      {openErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-open-error"
        >
          {message(openErrorKey)}
        </div>
      ) : null}
      {previewErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-related-preview-error"
        >
          {message(previewErrorKey)}
        </div>
      ) : null}
      {rows.length > 0 ? (
        <ul className={styles.relatedList} data-testid="editor-related-list">
          {rows.map((row) => (
            <li
              key={row.key}
              className={styles.relatedItem}
              data-testid="editor-related-row"
              data-related-kind={row.kind}
            >
              <span className={styles.relatedSlot}>{row.slotLabel}</span>
              <span data-testid="editor-related-item-id">{row.itemId}</span>
              {relatedRowCanOpen(row.itemId) ? (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-open"
                  onClick={() =>
                    handleOpenRelated(
                      row.itemId,
                      hostMode,
                      reserveRelatedWindow,
                      openRelatedItem,
                      setOpenErrorKey,
                    )
                  }
                >
                  {message(EDITOR_MSG.RELATED_OPEN)}
                </button>
              ) : null}
              {canPreviewSnippetRow(Number(row.itemId), row.templateId) ? (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-preview"
                  disabled={previewBusy}
                  onClick={() =>
                    void handlePreviewSnippet(
                      row,
                      previewSnippet,
                      setPreviewBusy,
                      setPreviewErrorKey,
                    )
                  }
                >
                  {message(EDITOR_MSG.RELATED_PREVIEW)}
                </button>
              ) : null}
              {!readOnly && canChangeRelatedSnippetTemplate(row) ? (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-change-template"
                  disabled={templateBusy || slotMoveBusy || removingId != null || movingId != null}
                  onClick={(e) => {
                    captureDialogOpener(e.currentTarget);
                    void openTemplateDialog(row);
                  }}
                >
                  {message(EDITOR_MSG.RELATED_CHANGE_TEMPLATE)}
                </button>
              ) : null}
              {!readOnly && canMoveRelatedRowToAnotherSlot(row) ? (
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-move-slot"
                  disabled={templateBusy || slotMoveBusy || removingId != null || movingId != null}
                  onClick={(e) => {
                    captureDialogOpener(e.currentTarget);
                    openSlotMoveDialog(row);
                  }}
                >
                  {message(EDITOR_MSG.RELATED_MOVE_SLOT)}
                </button>
              ) : null}
              {!readOnly && row.relationshipId != null && row.relationshipId > 0 ? (
                <>
                {relatedReorderEnds(rows, row).up ? (
                  <button
                    type="button"
                    className={styles.button}
                    data-testid="editor-related-move-up"
                    disabled={movingId != null || removingId != null || slotMoveBusy}
                    onClick={() =>
                      void handleMove(row.relationshipId as number, "UP")
                    }
                  >
                    {message(
                      movingId === row.relationshipId
                        ? EDITOR_MSG.RELATED_MOVING
                        : EDITOR_MSG.RELATED_MOVE_UP,
                    )}
                  </button>
                ) : null}
                {relatedReorderEnds(rows, row).down ? (
                  <button
                    type="button"
                    className={styles.button}
                    data-testid="editor-related-move-down"
                    disabled={movingId != null || removingId != null || slotMoveBusy}
                    onClick={() =>
                      void handleMove(row.relationshipId as number, "DOWN")
                    }
                  >
                    {message(
                      movingId === row.relationshipId
                        ? EDITOR_MSG.RELATED_MOVING
                        : EDITOR_MSG.RELATED_MOVE_DOWN,
                    )}
                  </button>
                ) : null}
                <button
                  type="button"
                  className={styles.button}
                  data-testid="editor-related-remove"
                  disabled={removingId != null || movingId != null || slotMoveBusy}
                  onClick={() => void handleRemove(row.relationshipId as number)}
                >
                  {message(
                    removingId === row.relationshipId
                      ? EDITOR_MSG.RELATED_REMOVING
                      : EDITOR_MSG.RELATED_REMOVE,
                  )}
                </button>
                </>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {templateRow ? (
        <div
          className={styles.form}
          ref={templateRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-related-template-title"
          data-testid="editor-related-template-dialog"
        >
          <h3 id="editor-related-template-title" className={styles.label}>{message(EDITOR_MSG.RELATED_CHANGE_TITLE)}</h3>
          {templateNotice ? (
            <div role="alert" data-testid="editor-related-template-notice">
              {templateNotice}
            </div>
          ) : null}
          <label className={styles.field}>
            {message(EDITOR_MSG.RELATED_TEMPLATE_LABEL)}
            <select
              className={styles.input}
              data-testid="editor-related-template-select"
              value={pickedTemplate}
              onChange={(e) => setPickedTemplate(e.target.value)}
            >
              {templateChoices.map((choice) => (
                <option key={choice.id} value={String(choice.id)}>
                  {choice.label || choice.name || choice.id}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={styles.button}
            data-testid="editor-related-template-cancel"
            onClick={cancelTemplateDialog}
          >
            {message(EDITOR_MSG.RELATED_TEMPLATE_CANCEL)}
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            data-testid="editor-related-template-apply"
            disabled={templateBusy}
            onClick={() => void applyTemplateDialog()}
          >
            {message(EDITOR_MSG.RELATED_TEMPLATE_APPLY)}
          </button>
        </div>
      ) : null}
      {slotMoveRow ? (
        <div
          className={styles.form}
          ref={slotMoveRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="editor-related-slot-move-title"
          data-testid="editor-related-slot-move-dialog"
        >
          <h3 id="editor-related-slot-move-title" className={styles.label}>{message(EDITOR_MSG.RELATED_MOVE_SLOT_TITLE)}</h3>
          <label className={styles.field}>
            {message(EDITOR_MSG.RELATED_MOVE_SLOT_LABEL)}
            <select
              className={styles.input}
              data-testid="editor-related-slot-move-select"
              value={pickedSlot}
              onChange={(e) => setPickedSlot(e.target.value)}
            >
              <option value="">
                {message(EDITOR_MSG.RELATED_MOVE_SLOT_PLACEHOLDER)}
              </option>
              {relatedDestinationSlotChoices(
                Number(slotMoveRow.slotId),
                pageSlots,
              ).map((choice) => (
                <option key={choice.slotId} value={String(choice.slotId)}>
                  {choice.label}
                </option>
              ))}
            </select>
          </label>
          <button
            type="button"
            className={styles.button}
            data-testid="editor-related-slot-move-cancel"
            onClick={cancelSlotMoveDialog}
          >
            {message(EDITOR_MSG.RELATED_TEMPLATE_CANCEL)}
          </button>
          <button
            type="button"
            className={styles.buttonPrimary}
            data-testid="editor-related-slot-move-apply"
            disabled={slotMoveBusy}
            onClick={() => void applySlotMoveDialog()}
          >
            {message(EDITOR_MSG.RELATED_MOVE_SLOT_DO)}
          </button>
        </div>
      ) : null}
    </section>
  );
}
