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

import React, { useEffect, useMemo, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import { resolveViewObjectGuid } from "../api/displayFormatGuid";
import {
  VIEW_DESIGN_GAPS,
  VIEW_NAME_MAX,
  VIEW_PARENT_CATEGORY_DEFAULT,
  VIEW_PARENT_CATEGORY_VALUES,
  VIEW_TYPE_CUSTOM,
  VIEW_TYPE_STANDARD,
  canonicalViewType,
  copyView,
  createView,
  deleteView,
  executeView,
  getViewDetail,
  isCustomViewType,
  isPackagedCxViewName,
  isProtectedViewWrite,
  isValidViewMaxResultsText,
  isValidViewName,
  isValidViewUrl,
  isViewWriteReady,
  normalizeViewMaxResults,
  normalizeViewName,
  normalizeViewUrl,
  parseViewMaxResultsText,
  parseViewParentCategory,
  saveView,
  type ViewParentCategoryValue,
  type ViewWriteBody,
} from "../api/developer/viewsApi";
import { VIEW_CATEGORY_MSG } from "../contentExplorer/viewCatalog";
import { message } from "../i18n/message";
import type { ViewDef, ViewExecuteResult, ViewFieldSummary } from "../api/developer/types";
import {
  addViewFieldCriterion,
  catalogViewFieldsNotInUse,
  isKnownViewFieldName,
  isValidViewFieldName,
  moveViewFieldCriterion,
  normalizeViewFields,
  patchViewFieldCriterion,
  removeViewFieldCriterion,
  viewFieldsEqual,
  VIEW_FIELD_OPERATORS,
  VIEW_FIELD_TYPES,
} from "./viewFieldCriteria";
import {
  catalogColors,
  errorAlert,
  metaGrid,
  monoCell,
} from "./catalogStyles";
import { SimpleCatalogTable } from "./CatalogTable";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { DeveloperNameCopyDialog } from "./DeveloperNameCopyDialog";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import {
  DeveloperObjectEditor,
  type DeveloperObjectTab,
} from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { panelErrMsg } from "./errors";
import { FieldSourcePicker } from "./FieldSourcePicker";
import { applyFtsOptions, ftsText } from "./ftsOptions";
import { DEV_MSG } from "./messages";
import { ObjectAclSection } from "./ObjectAclSection";
import { ViewRenameSection } from "./ViewRenameSection";

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

const actionButton: React.CSSProperties = {
  padding: "4px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: catalogColors.surface,
  cursor: "pointer",
  font: "inherit",
};

function typeFromDetail(detail: ViewDef | null, fallback: string): string {
  // REST persists CustomView as type "View" + customView=true + url; prefer the flag
  // so post-save chrome keeps the URL field (Playwright UI-07 / #4237).
  if (detail?.customView) return VIEW_TYPE_CUSTOM;
  if (detail?.type && detail.type.trim()) return canonicalViewType(detail.type);
  if (detail?.standardView) return VIEW_TYPE_STANDARD;
  return canonicalViewType(fallback);
}

/** CX view GUID wire shape {@code host-18-uuid} used after create catalog lag. */
function isViewGuidWriteKey(key: string | null | undefined): boolean {
  if (!key) return false;
  return /^\d+-18-\d+$/.test(key.trim());
}

/** Create-flow wizard steps: identity first, details + create last (#7530, parent #1690). */
const VW_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.VW_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.VW_WIZ_STEP_DETAILS },
];

/** Map a 400 save response body/message to the view editor's inline message. */
function saveBadRequestMessage(body: unknown, type: string, url: string): string {
  const raw =
    typeof body === "string"
      ? body
      : body && typeof body === "object" && "message" in body
        ? String((body as { message?: unknown }).message ?? "")
        : "";
  if (/parentcategory/i.test(raw)) return DEV_MSG.VW_SAVE_ERROR;
  if (!isCustomViewType(type)) return DEV_MSG.VW_INVALID_NAME;
  if (
    !isValidViewUrl(url) ||
    /\burl is required\b/i.test(raw) ||
    /custom url/i.test(raw) ||
    /invalid url/i.test(raw)
  ) {
    return DEV_MSG.VW_INVALID_URL;
  }
  return DEV_MSG.VW_INVALID_NAME;
}

export function ViewDetailPanel({
  idOrName,
  catalogGuid,
  onBack,
  onSaved,
  onDeleted,
  onRenamed,
  onCopied,
}: {
  /** null = create mode */
  idOrName: string | null;
  /** GUID from catalog list row when detail wire omits stringValue (#3380). */
  catalogGuid?: string | null;
  onBack: () => void;
  onSaved?: (detail: ViewDef) => void;
  onDeleted?: () => void;
  /** Fired only after a rename POST succeeds. */
  onRenamed?: (previousName: string, renamed: ViewDef) => void;
  /** Open the newly copied view after POST /views/{idOrName}/copy succeeds. */
  onCopied?: (detail: ViewDef) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [detail, setDetail] = useState<ViewDef | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState(VIEW_TYPE_STANDARD);
  const [url, setUrl] = useState("");
  const [displayFormatId, setDisplayFormatId] = useState("");
  const [parentCategory, setParentCategory] = useState<ViewParentCategoryValue>(
    VIEW_PARENT_CATEGORY_DEFAULT,
  );
  const [maxResultsText, setMaxResultsText] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const [userCustomizable, setUserCustomizable] = useState(false);
  const [useExternalSearch, setUseExternalSearch] = useState(false);
  const [searchEngineType, setSearchEngineType] = useState("");
  const [searchMode, setSearchMode] = useState("");
  const [fullTextQuery, setFullTextQuery] = useState("");
  const [queryType, setQueryType] = useState("");
  const [expansionLevel, setExpansionLevel] = useState("");
  const [bodyFilter, setBodyFilter] = useState("");
  const [folderPath, setFolderPath] = useState("");
  const [includeSubFolders, setIncludeSubFolders] = useState<boolean | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(idOrName != null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  /** Create-flow wizard step (0 = identity, 1 = details and create). */
  const [createStep, setCreateStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("general");
  useDeveloperDetailActive(true);
  const [executeResult, setExecuteResult] = useState<ViewExecuteResult | null>(null);
  const [executing, setExecuting] = useState(false);
  const [draftFields, setDraftFields] = useState<ViewFieldSummary[]>([]);
  const [addFieldName, setAddFieldName] = useState("");
  const [addOperator, setAddOperator] = useState("equal");
  const [addValue, setAddValue] = useState("");
  const [addType, setAddType] = useState("Text");
  const inflight = useRef(false);
  /** Set on rename success so the parent's reselect under the new key skips refetch. */
  const renamedToRef = useRef<string | null>(null);

  useEffect(() => {
    setActiveTab("general");
    if (idOrName == null) {
      return;
    }
    // Rename-driven reselect: the detail already reflects the renamed row
    // from the POST response. Skipping the reset keeps the rename notice
    // mounted instead of wiping it with a redundant refetch (#8125).
    if (
      renamedToRef.current != null &&
      normalizeViewName(renamedToRef.current) === normalizeViewName(idOrName)
    ) {
      renamedToRef.current = null;
      setLoading(false);
      return;
    }
    let cancelled = false;
    setDetail(null);
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    setError(null);
    setNotice(null);
    setCopyOpen(false);
    setCopyError(null);
    setDraftFields([]);
    setAddFieldName("");
    setLoading(true);
    getViewDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setExecuteResult(null);
        setExecuting(false);
        setName(d.name || idOrName);
        setLabel(d.label || "");
        setDescription(d.description || "");
        setType(typeFromDetail(d, VIEW_TYPE_STANDARD));
        setUrl(d.url || "");
        setDisplayFormatId(d.displayFormatId == null ? "" : String(d.displayFormatId));
        setParentCategory(
          parseViewParentCategory(d.parentCategory) ?? VIEW_PARENT_CATEGORY_DEFAULT,
        );
        setMaxResultsText(normalizeViewMaxResults(d.maximumResultSize));
        setCaseSensitive(Boolean(d.caseSensitive));
        setUserCustomizable(Boolean(d.userCustomizable));
        setUseExternalSearch(Boolean(d.useExternalSearch));
        setSearchEngineType(ftsText(d.searchEngineType));
        setSearchMode(ftsText(d.searchMode));
        setFullTextQuery(ftsText(d.fullTextQuery));
        setQueryType(ftsText(d.queryType));
        setExpansionLevel(ftsText(d.expansionLevel));
        setBodyFilter(ftsText(d.bodyFilter));
        setFolderPath(ftsText(d.folderPath));
        setIncludeSubFolders(d.includeSubFolders ?? null);
        const nextFields = normalizeViewFields(d.fields);
        setDraftFields(nextFields);
        setAddFieldName(catalogViewFieldsNotInUse(nextFields)[0]?.source || "");
        setAddOperator("equal");
        setAddValue("");
        setAddType("Text");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.VW_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const loadedName = normalizeViewName(detail?.name || idOrName || "");
  const loadedLabel = detail?.label || "";
  const loadedDescription = detail?.description || "";
  const loadedType = typeFromDetail(detail, VIEW_TYPE_STANDARD);
  const loadedUrl = detail?.url || "";
  const loadedDf = detail?.displayFormatId == null ? "" : String(detail.displayFormatId);
  const loadedParentCategory =
    parseViewParentCategory(detail?.parentCategory) ?? VIEW_PARENT_CATEGORY_DEFAULT;
  const loadedMaxResultsText = normalizeViewMaxResults(detail?.maximumResultSize);
  const loadedCaseSensitive = Boolean(detail?.caseSensitive);
  const loadedUserCustomizable = Boolean(detail?.userCustomizable);
  const loadedUseExternalSearch = Boolean(detail?.useExternalSearch);
  const maxResultsValid = isValidViewMaxResultsText(maxResultsText);
  const loadedEngine = ftsText(detail?.searchEngineType);
  const loadedMode = ftsText(detail?.searchMode);
  const loadedFullText = ftsText(detail?.fullTextQuery);
  const loadedQueryType = ftsText(detail?.queryType);
  const loadedExpansion = ftsText(detail?.expansionLevel);
  const loadedBodyFilter = ftsText(detail?.bodyFilter);
  const loadedFolder = ftsText(detail?.folderPath);
  const loadedSubFolders = detail?.includeSubFolders ?? null;
  const customUrl = isCustomViewType(type) || Boolean(detail?.customView);
  const protectedWrite = isProtectedViewWrite({
    name: isNew ? name : detail?.name || name,
    url: customUrl ? url : detail?.url || url,
    customView: customUrl,
  });
  const optionsDirty =
    searchEngineType !== loadedEngine ||
    searchMode !== loadedMode ||
    fullTextQuery !== loadedFullText ||
    queryType !== loadedQueryType ||
    expansionLevel !== loadedExpansion ||
    bodyFilter !== loadedBodyFilter ||
    folderPath !== loadedFolder ||
    includeSubFolders !== loadedSubFolders;
  const maxResultsDirty =
    maxResultsText.trim() !== "" && maxResultsText.trim() !== loadedMaxResultsText;
  const settingsDirty =
    maxResultsDirty ||
    caseSensitive !== loadedCaseSensitive ||
    userCustomizable !== loadedUserCustomizable ||
    useExternalSearch !== loadedUseExternalSearch;
  const dirty =
    isNew ||
    normalizeViewName(name) !== loadedName ||
    label !== loadedLabel ||
    description !== loadedDescription ||
    canonicalViewType(type) !== canonicalViewType(loadedType) ||
    normalizeViewUrl(url) !== normalizeViewUrl(loadedUrl) ||
    displayFormatId !== loadedDf ||
    parentCategory !== loadedParentCategory ||
    settingsDirty ||
    optionsDirty;
  const objectGuid = resolveViewObjectGuid(detail, catalogGuid);
  const writeKey = objectGuid || idOrName || createdKey || normalizeViewName(name);
  const loadedFields = useMemo(
    () => (detail != null ? normalizeViewFields(detail.fields) : []),
    [detail],
  );
  const hideFieldEditor = protectedWrite || customUrl;
  const fieldsEditable = !hideFieldEditor && !isNew && detail != null;
  const fields = fieldsEditable ? draftFields : loadedFields;
  const availableFields = catalogViewFieldsNotInUse(draftFields);
  const fieldsDirty = fieldsEditable && !viewFieldsEqual(draftFields, loadedFields);
  const anyDirty = dirty || fieldsDirty;
  const fieldsLocked = !isNew && !heldLock;
  const fieldDisabled = busy || protectedWrite || fieldsLocked;
  const fieldsTabDisabled = busy || fieldsLocked;
  const canSave =
    !busy &&
    !protectedWrite &&
    anyDirty &&
    maxResultsValid &&
    (isNew || heldLock) &&
    isViewWriteReady({ isNew, name, type, url });
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness
  // only (type/URL live on step 1 and the save button enforces full readiness).
  const canAdvanceCreate = !busy && !protectedWrite && isValidViewName(name);
  const canSaveFields = !busy && heldLock && fieldsDirty && maxResultsValid;
  const canExecute = !isNew && Boolean(writeKey) && customUrl && !busy && !loading;

  function writeBody(): ViewWriteBody {
    const df = displayFormatId == null ? "" : String(displayFormatId);
    const body: ViewWriteBody = {
      name: isNew ? normalizeViewName(name) : detail?.name || normalizeViewName(name),
      label: label == null ? "" : String(label),
      description: description == null ? "" : String(description),
      type: canonicalViewType(type),
      parentCategory,
    };
    if (df.trim()) {
      body.displayFormatId = df.trim();
    }
    const maxResults = parseViewMaxResultsText(maxResultsText);
    if (maxResults !== undefined && (isNew || maxResultsDirty)) {
      body.maximumResultSize = maxResults;
    }
    if (isNew || caseSensitive !== loadedCaseSensitive) {
      body.caseSensitive = caseSensitive;
    }
    if (isNew || userCustomizable !== loadedUserCustomizable) {
      body.userCustomizable = userCustomizable;
    }
    if (!customUrl && (isNew || useExternalSearch !== loadedUseExternalSearch)) {
      body.useExternalSearch = useExternalSearch;
    }
    applyFtsOptions(body, optionsDirty, {
      searchEngineType,
      searchMode,
      fullTextQuery,
      queryType,
      expansionLevel,
      bodyFilter,
      folderPath,
      includeSubFolders,
    });
    if (isCustomViewType(type)) {
      body.customView = true;
      body.url = normalizeViewUrl(url);
    } else if (!isNew && !hideFieldEditor && fieldsDirty) {
      body.fields = draftFields;
    }
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409 && isNew) return DEV_MSG.VW_DUPLICATE;
    if (isApiError(err) && err.status === 409) return DEV_MSG.VW_PROTECTED;
    if (isApiError(err) && err.status === 400) {
      return saveBadRequestMessage(err.body, type, url);
    }
    if (isApiError(err) && err.status === 403) return DEV_MSG.VW_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.VW_NOT_FOUND;
    return DEV_MSG.VW_SAVE_ERROR;
  }

  function fieldsSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.VW_FIELDS_INVALID;
    if (isApiError(err) && err.status === 403) return DEV_MSG.VW_FIELDS_FORBIDDEN;
    if (isApiError(err) && err.status === 409) return DEV_MSG.VW_PROTECTED;
    if (isApiError(err) && err.status === 404) return DEV_MSG.VW_NOT_FOUND;
    return DEV_MSG.VW_FIELDS_SAVE_ERROR;
  }

  function handleAddField(): void {
    if (!isValidViewFieldName(addFieldName) || !isKnownViewFieldName(addFieldName)) {
      return;
    }
    const next = addViewFieldCriterion(draftFields, addFieldName, addOperator, addValue, addType);
    setDraftFields(next);
    setAddFieldName(catalogViewFieldsNotInUse(next)[0]?.source || "");
    setAddValue("");
  }

  async function handleSaveFields(): Promise<void> {
    if (!canSaveFields || inflight.current || !writeKey) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const fieldsBody = {
        ...writeBody(),
        fields: normalizeViewFields(draftFields),
      };
      let saved;
      try {
        saved = await saveView(writeKey, fieldsBody);
      } catch (err: unknown) {
        const nameKey = normalizeViewName(detail?.name || createdKey || name);
        const guidWrite = isViewGuidWriteKey(writeKey);
        if (
          isApiError(err) &&
          err.status === 404 &&
          guidWrite &&
          createdKey != null &&
          nameKey &&
          nameKey !== writeKey
        ) {
          console.info(
            "View field save 404 on create GUID, retrying by name",
            writeKey,
            nameKey,
          );
          saved = await saveView(nameKey, fieldsBody);
        } else {
          throw err;
        }
      }
      setDetail(saved);
      const nextFields = normalizeViewFields(saved.fields);
      setDraftFields(nextFields);
      setAddFieldName(catalogViewFieldsNotInUse(nextFields)[0]?.source || "");
      const savedAt = new Date().toISOString();
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.VW_FIELDS_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, fieldsSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function applySaved(saved: ViewDef): void {
    setDetail(saved);
    setName(saved.name || name);
    setLabel(saved.label || "");
    setDescription(saved.description || "");
    setType(typeFromDetail(saved, VIEW_TYPE_STANDARD));
    setUrl(saved.url || "");
    setDisplayFormatId(saved.displayFormatId == null ? "" : String(saved.displayFormatId));
    setParentCategory(
      parseViewParentCategory(saved.parentCategory) ?? VIEW_PARENT_CATEGORY_DEFAULT,
    );
    setMaxResultsText(normalizeViewMaxResults(saved.maximumResultSize));
    setCaseSensitive(Boolean(saved.caseSensitive));
    setUserCustomizable(Boolean(saved.userCustomizable));
    setUseExternalSearch(Boolean(saved.useExternalSearch));
    setSearchEngineType(ftsText(saved.searchEngineType));
    setSearchMode(ftsText(saved.searchMode));
    setFullTextQuery(ftsText(saved.fullTextQuery));
    setQueryType(ftsText(saved.queryType));
    setExpansionLevel(ftsText(saved.expansionLevel));
    setBodyFilter(ftsText(saved.bodyFilter));
    setFolderPath(ftsText(saved.folderPath));
    setIncludeSubFolders(saved.includeSubFolders ?? null);
    const nextFields = normalizeViewFields(saved.fields);
    setDraftFields(nextFields);
    setAddFieldName(catalogViewFieldsNotInUse(nextFields)[0]?.source || "");
    setAddOperator("equal");
    setAddValue("");
    setAddType("Text");
  }

  function handleEdit(): void {
    if (isNew || protectedWrite || detail == null || busy || inflight.current) return;
    setError(null);
    setNotice(null);
    setLockConflict(null);
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (isNew || busy || inflight.current) return;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    if (detail) {
      applySaved(detail);
    }
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

  function handleRenamedSuccess(previousName: string, renamed: ViewDef): void {
    applySaved(renamed);
    // A create-then-rename without Back leaves createdKey stale; re-key it so
    // later Save/Delete target the renamed row (#8125).
    const renamedName = (renamed.name || "").trim();
    if (createdKey != null && renamedName) {
      setCreatedKey(renamedName);
    }
    renamedToRef.current = renamedName || null;
    setNotice(DEV_MSG.VW_RENAMED);
    onRenamed?.(previousName, renamed);
  }

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current || protectedWrite) return;
    if (isCustomViewType(type) && !isValidViewUrl(url)) {
      setError(DEV_MSG.VW_INVALID_URL);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved =
        isNew || !writeKey
          ? await createView(writeBody())
          : await saveView(writeKey, writeBody());
      const wasNew = isNew;
      if (isNew) {
        setCreatedKey(saved.name || normalizeViewName(name));
      }
      applySaved(saved);
      if (wasNew) {
        setNotice(DEV_MSG.VW_SAVED);
      } else {
        const savedAt = new Date().toISOString();
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
      }
      onSaved?.(saved);
    } catch (err: unknown) {
      if (!isNew && isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, saveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function copyFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) return DEV_MSG.VW_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.VW_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.VW_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.VW_NOT_FOUND;
    return DEV_MSG.VW_COPY_ERROR;
  }

  function requestCopy(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !detail || busy || heldLock || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setCopyError(null);
    setCopyOpen(true);
  }

  function closeCopyDialog(): void {
    if (copyBusy) return;
    setCopyOpen(false);
    setCopyError(null);
  }

  async function handleCopyView(targetName: string): Promise<void> {
    if (isNew || !detail || copyBusy || inflight.current) return;
    inflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copyView(
        idOrName || createdKey || detail.name || writeKey || "",
        targetName,
      );
      setCopyOpen(false);
      if (onCopied) {
        onCopied(copied);
      } else {
        setNotice(DEV_MSG.VW_COPIED);
      }
    } catch (err: unknown) {
      setCopyError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setCopyBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current || protectedWrite) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current || protectedWrite) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteView(writeKey);
      setNotice(DEV_MSG.VW_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.VW_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.VW_NOT_FOUND
            : isApiError(err) && err.status === 409
              ? DEV_MSG.VW_PROTECTED
              : DEV_MSG.VW_DELETE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function executeFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.VW_EXECUTE_INVALID_URL;
    if (isApiError(err) && err.status === 403) return DEV_MSG.VW_EXECUTE_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.VW_EXECUTE_NOT_FOUND;
    if (isApiError(err) && err.status === 503) return DEV_MSG.VW_EXECUTE_UNAVAILABLE;
    return DEV_MSG.VW_EXECUTE_ERROR;
  }

  async function handleExecute(): Promise<void> {
    if (!canExecute || inflight.current || !writeKey) return;
    inflight.current = true;
    setBusy(true);
    setExecuting(true);
    setError(null);
    setNotice(null);
    setExecuteResult(null);
    try {
      const result = await executeView(writeKey, { startIndex: 1, maxResults: 25 });
      setExecuteResult(result);
    } catch (err: unknown) {
      setError(panelErrMsg(err, executeFallback(err)));
    } finally {
      inflight.current = false;
      setExecuting(false);
      setBusy(false);
    }
  }

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const identityFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="vw-name">{DEV_MSG.VW_FORM_NAME}</label>
        <input
          id="vw-name"
          data-testid="developer-vw-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || busy}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        {!isNew ? (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.VW_NAME_READONLY}
          </span>
        ) : (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.VW_NAME_HINT}
          </span>
        )}
      </div>
      <div style={fieldStyle}>
        <label htmlFor="vw-label">{DEV_MSG.VW_FORM_LABEL}</label>
        <input
          id="vw-label"
          data-testid="developer-vw-label"
          style={inputStyle}
          value={label}
          disabled={fieldDisabled}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
    </>
  );

  const detailsFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="vw-desc">{DEV_MSG.VW_FORM_DESCRIPTION}</label>
        <input
          id="vw-desc"
          data-testid="developer-vw-description"
          style={inputStyle}
          value={description}
          disabled={fieldDisabled}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="vw-type">{DEV_MSG.VW_FORM_TYPE}</label>
        <select
          id="vw-type"
          data-testid="developer-vw-type"
          style={inputStyle}
          value={canonicalViewType(type)}
          disabled={busy || protectedWrite || !isNew}
          onChange={(e) => {
            const next = e.target.value;
            setType(next);
            if (isCustomViewType(next)) {
              setUseExternalSearch(false);
              if (searchEngineType === "external") {
                setSearchEngineType("");
              }
            }
          }}
        >
          <option value={VIEW_TYPE_STANDARD}>{DEV_MSG.VW_KIND_STANDARD}</option>
          <option value={VIEW_TYPE_CUSTOM}>{DEV_MSG.VW_KIND_CUSTOM}</option>
        </select>
      </div>
      {isCustomViewType(type) ? (
        <div style={fieldStyle}>
          <label htmlFor="vw-url">{DEV_MSG.VW_FORM_URL}</label>
          <input
            id="vw-url"
            data-testid="developer-vw-url"
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={url}
            disabled={fieldDisabled}
            onChange={(e) => setUrl(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.VW_URL_HINT}
          </span>
        </div>
      ) : null}
      <div style={fieldStyle}>
        <label htmlFor="vw-df">{DEV_MSG.VW_FORM_DF}</label>
        <input
          id="vw-df"
          data-testid="developer-vw-display-format"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={displayFormatId}
          disabled={fieldDisabled}
          onChange={(e) => setDisplayFormatId(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="vw-parent-category">{DEV_MSG.VW_FORM_PARENT_CATEGORY}</label>
        <select
          id="vw-parent-category"
          data-testid="developer-vw-parent-category"
          style={inputStyle}
          value={parentCategory}
          disabled={fieldDisabled}
          onChange={(e) =>
            setParentCategory(
              parseViewParentCategory(e.target.value) ?? VIEW_PARENT_CATEGORY_DEFAULT,
            )
          }
        >
          {VIEW_PARENT_CATEGORY_VALUES.map((category) => (
            <option key={category} value={category}>
              {message(VIEW_CATEGORY_MSG[category])}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="vw-max-results">{DEV_MSG.VW_FORM_MAX_RESULTS}</label>
        <input
          id="vw-max-results"
          data-testid="developer-vw-max-results"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          inputMode="numeric"
          value={maxResultsText}
          disabled={fieldDisabled}
          onChange={(e) => setMaxResultsText(e.target.value)}
          autoComplete="off"
        />
        <span
          data-testid="developer-vw-max-results-hint"
          style={{
            color: maxResultsValid ? catalogColors.muted : "#c53030",
            fontSize: "0.85rem",
          }}
        >
          {DEV_MSG.VW_MAX_RESULTS_INVALID}
        </span>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="vw-case-sensitive"
          data-testid="developer-vw-case-sensitive"
          type="checkbox"
          checked={caseSensitive}
          disabled={fieldDisabled}
          onChange={(e) => setCaseSensitive(e.target.checked)}
        />
        <label htmlFor="vw-case-sensitive">{DEV_MSG.VW_FORM_CASE_SENSITIVE}</label>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="vw-user-customizable"
          data-testid="developer-vw-user-customizable"
          type="checkbox"
          checked={userCustomizable}
          disabled={fieldDisabled}
          onChange={(e) => setUserCustomizable(e.target.checked)}
        />
        <label htmlFor="vw-user-customizable">{DEV_MSG.VW_FORM_USER_CUSTOMIZABLE}</label>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="vw-use-external-search"
          data-testid="developer-vw-use-external-search"
          type="checkbox"
          checked={useExternalSearch && !customUrl}
          disabled={fieldDisabled || customUrl}
          onChange={(e) => {
            const checked = e.target.checked;
            setUseExternalSearch(checked);
            if (checked) {
              setSearchEngineType("external");
            } else if (searchEngineType === "external") {
              setSearchEngineType("");
            }
          }}
        />
        <label htmlFor="vw-use-external-search">{DEV_MSG.VW_FORM_USE_EXTERNAL_SEARCH}</label>
      </div>

      <fieldset
        data-testid="developer-vw-fts"
        style={{ border: `1px solid ${catalogColors.softBorder}`, borderRadius: "4px", marginBottom: "12px" }}
      >
        <legend style={{ padding: "0 4px" }}>{DEV_MSG.FTS_SECTION}</legend>
        <div style={fieldStyle}>
          <label htmlFor="vw-engine">{DEV_MSG.FTS_ENGINE}</label>
          <select
            id="vw-engine"
            data-testid="developer-vw-engine"
            style={inputStyle}
            value={searchEngineType}
            disabled={fieldDisabled}
            onChange={(e) => {
              const value = e.target.value;
              setSearchEngineType(value);
              if (value === "external") {
                setUseExternalSearch(true);
              } else if (useExternalSearch) {
                setUseExternalSearch(false);
              }
            }}
          >
            <option value="">{DEV_MSG.FTS_ENGINE_DEFAULT}</option>
            <option value="internal">{DEV_MSG.FTS_ENGINE_INTERNAL}</option>
            <option value="external">{DEV_MSG.FTS_ENGINE_EXTERNAL}</option>
          </select>
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-mode">{DEV_MSG.FTS_MODE}</label>
          <select
            id="vw-mode"
            data-testid="developer-vw-mode"
            style={inputStyle}
            value={searchMode}
            disabled={fieldDisabled}
            onChange={(e) => setSearchMode(e.target.value)}
          >
            <option value="">{DEV_MSG.FTS_MODE_DEFAULT}</option>
            <option value="simple">{DEV_MSG.FTS_MODE_SIMPLE}</option>
            <option value="advanced">{DEV_MSG.FTS_MODE_ADVANCED}</option>
          </select>
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-fulltext">{DEV_MSG.FTS_FULLTEXT}</label>
          <input
            id="vw-fulltext"
            data-testid="developer-vw-fulltext"
            style={inputStyle}
            value={fullTextQuery}
            disabled={fieldDisabled}
            onChange={(e) => setFullTextQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-folder">{DEV_MSG.FTS_FOLDER}</label>
          <input
            id="vw-folder"
            data-testid="developer-vw-folder-path"
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={folderPath}
            disabled={fieldDisabled}
            onChange={(e) => setFolderPath(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.FTS_HINT}
          </span>
        </div>
        <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
          <input
            id="vw-subfolders"
            data-testid="developer-vw-include-subfolders"
            type="checkbox"
            checked={includeSubFolders ?? folderPath.trim() !== ""}
            disabled={fieldDisabled}
            onChange={(e) => setIncludeSubFolders(e.target.checked)}
          />
          <label htmlFor="vw-subfolders">{DEV_MSG.FTS_SUBFOLDERS}</label>
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-querytype">{DEV_MSG.FTS_QUERYTYPE}</label>
          <input
            id="vw-querytype"
            data-testid="developer-vw-query-type"
            style={inputStyle}
            value={queryType}
            disabled={fieldDisabled}
            onChange={(e) => setQueryType(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-expansion">{DEV_MSG.FTS_EXPANSION}</label>
          <input
            id="vw-expansion"
            data-testid="developer-vw-expansion-level"
            style={inputStyle}
            value={expansionLevel}
            disabled={fieldDisabled}
            onChange={(e) => setExpansionLevel(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="vw-bodyfilter">{DEV_MSG.FTS_BODYFILTER}</label>
          <input
            id="vw-bodyfilter"
            data-testid="developer-vw-body-filter"
            style={inputStyle}
            value={bodyFilter}
            disabled={fieldDisabled}
            onChange={(e) => setBodyFilter(e.target.value)}
            autoComplete="off"
          />
        </div>
      </fieldset>

      {protectedWrite ? (
        <p
          data-testid="developer-vw-protected-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {DEV_MSG.VW_PROTECTED}
        </p>
      ) : null}
    </>
  );

  const saveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-vw-save"
        aria-label={DEV_MSG.VW_SAVE}
        disabled={!canSave}
        onClick={() => void handleSave()}
        style={{
          padding: "8px 16px",
          background: canSave ? catalogColors.accent : catalogColors.disabled,
          color: "#fff",
          border: "none",
          borderRadius: "4px",
          cursor: canSave ? "pointer" : "not-allowed",
        }}
      >
        {DEV_MSG.VW_SAVE}
      </button>
      {customUrl && !isNew ? (
        <button
          type="button"
          data-testid="developer-vw-execute"
          aria-label={DEV_MSG.VW_EXECUTE}
          disabled={!canExecute}
          onClick={() => void handleExecute()}
          style={{
            padding: "8px 16px",
            background: canExecute ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canExecute ? "pointer" : "not-allowed",
          }}
        >
          {executing ? DEV_MSG.VW_EXECUTING : DEV_MSG.VW_EXECUTE}
        </button>
      ) : null}
      <button
        type="button"
        data-testid="developer-vw-cancel"
        disabled={busy}
        onClick={onBack}
        style={{
          padding: "8px 16px",
          background: "transparent",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          cursor: "pointer",
        }}
      >
        {DEV_MSG.VW_CANCEL}
      </button>
      {!isNew && writeKey && !protectedWrite ? (
        <button
          type="button"
          data-testid="developer-vw-delete"
          aria-label={DEV_MSG.VW_DELETE}
          disabled={busy}
          onClick={requestDelete}
          style={{
            padding: "8px 16px",
            background: "#c53030",
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: busy ? "wait" : "pointer",
            marginLeft: "auto",
          }}
        >
          {DEV_MSG.VW_DELETE}
        </button>
      ) : null}
    </div>
  );

  const title = isNew
    ? DEV_MSG.VW_NEW
    : detail?.label || detail?.name || idOrName || DEV_MSG.VW_EDIT;

  const gapList =
    detail != null && detail.designGaps && detail.designGaps.length > 0
      ? detail.designGaps
      : [...VIEW_DESIGN_GAPS];

  if (isNew) {
    return (
      <div data-testid="developer-vw-detail">
        {error ? (
          <div role="alert" data-testid="developer-vw-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-vw-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-vw-detail-loading">{DEV_MSG.VW_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-vw-create"
            title={DEV_MSG.VW_NEW}
            titleTestId="developer-vw-detail-title"
            exitLabel={DEV_MSG.VW_BACK}
            exitTestId="developer-vw-back"
            exitAriaLabel={DEV_MSG.VW_BACK}
            onExit={onBack}
            steps={VW_CREATE_STEPS}
            stepIndex={createStep}
            onStepChange={setCreateStep}
            canAdvance={canAdvanceCreate}
            busy={busy}
          >
            {createStep === 0 ? (
              identityFields
            ) : (
              <>
                {detailsFields}
                {saveRow}
              </>
            )}
          </DeveloperCreateWizardShell>
        ) : null}
        <CatalogConfirmDialog
          open={confirmOpen}
          busy={busy}
          message={DEV_MSG.VW_DELETE_CONFIRM}
          onCancel={() => setConfirmOpen(false)}
          onConfirm={() => void handleDelete()}
        />
      </div>
    );
  }

  const tabs: DeveloperObjectTab[] =
    !loading && detail
      ? [
          {
            id: "general",
            label: DEV_MSG.VW_TAB_GENERAL,
            content: (
              <>
                {detail?.description && !dirty ? (
                  <p style={{ marginTop: 0, color: catalogColors.muted }}>{detail.description}</p>
                ) : null}
                <dl style={metaGrid}>
                  <dt>{DEV_MSG.VW_COL_GUID}</dt>
                  <dd
                    style={{ margin: 0, ...monoCell }}
                    data-testid="developer-vw-detail-guid"
                  >
                    {objectGuid || "—"}
                  </dd>
                </dl>

                {identityFields}
                {detailsFields}

                {!isNew && !loading && detail ? (
                  <ViewRenameSection
                    name={idOrName || createdKey || name}
                    detailName={detail.name || name}
                    packaged={protectedWrite}
                    inflight={inflight}
                    onRenamedSuccess={handleRenamedSuccess}
                  />
                ) : null}

                <section data-testid="developer-vw-fields">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.VW_FIELDS}</h3>
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid={
                    protectedWrite
                      ? "developer-vw-fields-readonly"
                      : customUrl
                        ? "developer-vw-fields-custom-url"
                        : undefined
                  }
                >
                  {protectedWrite
                    ? DEV_MSG.VW_FIELDS_READONLY
                    : customUrl
                      ? DEV_MSG.VW_FIELDS_CUSTOM_URL
                      : DEV_MSG.VW_FIELDS_HINT}
                </p>
                {fields.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-vw-fields-empty">
                    {DEV_MSG.VW_NONE}
                  </p>
                ) : (
                  <SimpleCatalogTable
                    tableTestId="developer-vw-fields-table"
                    rowTestId="developer-vw-field-row"
                    columns={[
                      DEV_MSG.VW_COL_FIELD,
                      DEV_MSG.VW_COL_OP,
                      DEV_MSG.VW_COL_VALUE,
                      DEV_MSG.VW_COL_FTYPE,
                      ...(fieldsEditable ? [""] : []),
                    ]}
                    rows={fields.map((f, i) => ({
                      key: `${f.fieldName ?? "f"}-${i}`,
                      dataAttrs: { "data-vw-field-name": f.fieldName || "" },
                      cells: [
                        <span key="field" style={{ fontFamily: "monospace" }}>
                          {f.fieldName || f.displayName || "—"}
                        </span>,
                        fieldsEditable ? (
                          <select
                            key="op"
                            data-testid={`developer-vw-field-op-${i}`}
                            style={inputStyle}
                            value={f.operator || "equal"}
                            disabled={fieldsTabDisabled}
                            onChange={(e) =>
                              setDraftFields(
                                patchViewFieldCriterion(draftFields, i, {
                                  operator: e.target.value,
                                }),
                              )
                            }
                          >
                            {VIEW_FIELD_OPERATORS.map((op) => (
                              <option key={op.value} value={op.value}>
                                {op.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          f.operator || "—"
                        ),
                        fieldsEditable ? (
                          <input
                            key="value"
                            data-testid={`developer-vw-field-value-${i}`}
                            style={inputStyle}
                            value={f.fieldValue || ""}
                            disabled={fieldsTabDisabled}
                            onChange={(e) =>
                              setDraftFields(
                                patchViewFieldCriterion(draftFields, i, {
                                  fieldValue: e.target.value,
                                }),
                              )
                            }
                          />
                        ) : (
                          f.fieldValue || "—"
                        ),
                        f.fieldType || "—",
                        ...(fieldsEditable
                          ? [
                              <div
                                key="actions"
                                style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}
                              >
                                <button
                                  type="button"
                                  data-testid={`developer-vw-field-up-${i}`}
                                  aria-label={DEV_MSG.VW_FIELDS_MOVE_UP}
                                  disabled={fieldsTabDisabled || i === 0}
                                  onClick={() =>
                                    setDraftFields(moveViewFieldCriterion(draftFields, i, -1))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.VW_FIELDS_MOVE_UP}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`developer-vw-field-down-${i}`}
                                  aria-label={DEV_MSG.VW_FIELDS_MOVE_DOWN}
                                  disabled={fieldsTabDisabled || i === fields.length - 1}
                                  onClick={() =>
                                    setDraftFields(moveViewFieldCriterion(draftFields, i, 1))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.VW_FIELDS_MOVE_DOWN}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`developer-vw-field-remove-${i}`}
                                  aria-label={DEV_MSG.VW_FIELDS_REMOVE}
                                  disabled={fieldsTabDisabled}
                                  onClick={() =>
                                    setDraftFields(removeViewFieldCriterion(draftFields, i))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.VW_FIELDS_REMOVE}
                                </button>
                              </div>,
                            ]
                          : []),
                      ],
                    }))}
                  />
                )}

                {fieldsEditable ? (
                  <div
                    style={{
                      marginTop: "12px",
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                      alignItems: "flex-end",
                    }}
                    data-testid="developer-vw-field-editor"
                  >
                    <FieldSourcePicker
                      selectId="vw-field-source"
                      selectTestId="developer-vw-field-source"
                      addTestId="developer-vw-field-add"
                      pickerLabel={DEV_MSG.VW_FIELDS_SOURCE_PICKER}
                      addLabel={DEV_MSG.VW_FIELDS_ADD}
                      noneLabel={DEV_MSG.VW_NONE}
                      options={availableFields}
                      value={addFieldName}
                      busy={fieldsTabDisabled}
                      canAdd={!fieldsLocked && isValidViewFieldName(addFieldName)}
                      onChange={setAddFieldName}
                      onAdd={handleAddField}
                      renderExtras={() => (
                        <>
                          <label
                            htmlFor="vw-field-add-op"
                            style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                          >
                            {DEV_MSG.VW_COL_OP}
                            <select
                              id="vw-field-add-op"
                              data-testid="developer-vw-field-add-op"
                              style={inputStyle}
                              value={addOperator}
                              disabled={fieldsTabDisabled}
                              onChange={(e) => setAddOperator(e.target.value)}
                            >
                              {VIEW_FIELD_OPERATORS.map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label
                            htmlFor="vw-field-add-value"
                            style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                          >
                            {DEV_MSG.VW_COL_VALUE}
                            <input
                              id="vw-field-add-value"
                              data-testid="developer-vw-field-add-value"
                              style={inputStyle}
                              value={addValue}
                              disabled={fieldsTabDisabled}
                              onChange={(e) => setAddValue(e.target.value)}
                            />
                          </label>
                          <label
                            htmlFor="vw-field-add-type"
                            style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                          >
                            {DEV_MSG.VW_COL_FTYPE}
                            <select
                              id="vw-field-add-type"
                              data-testid="developer-vw-field-add-type"
                              style={inputStyle}
                              value={addType}
                              disabled={fieldsTabDisabled}
                              onChange={(e) => setAddType(e.target.value)}
                            >
                              {VIEW_FIELD_TYPES.map((t) => (
                                <option key={t} value={t}>
                                  {t}
                                </option>
                              ))}
                            </select>
                          </label>
                        </>
                      )}
                    />
                    <button
                      type="button"
                      data-testid="developer-vw-fields-save"
                      aria-label={DEV_MSG.VW_FIELDS_SAVE}
                      disabled={!canSaveFields}
                      onClick={() => void handleSaveFields()}
                      style={{
                        padding: "8px 16px",
                        background: canSaveFields ? catalogColors.accent : catalogColors.disabled,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: canSaveFields ? "pointer" : "not-allowed",
                      }}
                    >
                      {busy ? DEV_MSG.VW_FIELDS_SAVING : DEV_MSG.VW_FIELDS_SAVE}
                    </button>
                  </div>
                ) : null}
              </section>

              {customUrl && !isNew ? (
                <section data-testid="developer-vw-execute-panel" style={{ marginBottom: "16px" }}>
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.VW_EXECUTE_RESULTS}</h3>
                  {executeResult == null ? (
                    <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                      {DEV_MSG.VW_URL_HINT}
                    </p>
                  ) : (executeResult.children ?? []).length === 0 ? (
                    <p
                      style={{ color: catalogColors.empty }}
                      data-testid="developer-vw-execute-empty"
                    >
                      {DEV_MSG.VW_EXECUTE_EMPTY}
                    </p>
                  ) : (
                    <SimpleCatalogTable
                      tableTestId="developer-vw-execute-results"
                      rowTestId="developer-vw-execute-row"
                      columns={[
                        DEV_MSG.VW_COL_RESULT_TITLE,
                        DEV_MSG.VW_COL_RESULT_TYPE,
                        DEV_MSG.VW_COL_RESULT_PATH,
                      ]}
                      rows={(executeResult.children ?? []).map((row, i) => ({
                        key: `${row.id ?? "r"}-${i}`,
                        cells: [
                          row.title || row.name || "—",
                          row.type || "—",
                          <span key="path" style={monoCell}>
                            {row.folderPath || "—"}
                          </span>,
                        ],
                      }))}
                    />
                  )}
                </section>
              ) : null}

              <section style={{ marginTop: "16px" }} data-testid="developer-vw-gaps">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.VW_GAPS}</h3>
                <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {gapList.map((g, i) => (
                    <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                      {formatDesignGap(g)}
                    </li>
                  ))}
                </ul>
              </section>
            </>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.VW_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={objectGuid}
              objectKind="view"
              testIdPrefix="developer-vw-acl"
            />
          ),
        },
      ]
      : [];

  const toolbarExtras = (
    <>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-vw-copy-action"
          aria-label={DEV_MSG.VW_COPY}
          disabled={busy || heldLock}
          onClick={requestCopy}
          style={{
            padding: "8px 16px",
            background: "transparent",
            color: "inherit",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy || heldLock ? "not-allowed" : "pointer",
            marginLeft: "auto",
            marginRight: "8px",
          }}
        >
          {DEV_MSG.VW_COPY}
        </button>
      ) : null}
      {customUrl && !isNew ? (
        <button
          type="button"
          data-testid="developer-vw-execute"
          aria-label={DEV_MSG.VW_EXECUTE}
          disabled={!canExecute}
          onClick={() => void handleExecute()}
          style={{
            padding: "8px 16px",
            background: canExecute ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canExecute ? "pointer" : "not-allowed",
          }}
        >
          {executing ? DEV_MSG.VW_EXECUTING : DEV_MSG.VW_EXECUTE}
        </button>
      ) : null}
      {!isNew && writeKey && !protectedWrite ? (
        <button
          type="button"
          data-testid="developer-vw-delete"
          aria-label={DEV_MSG.VW_DELETE}
          disabled={busy}
          onClick={requestDelete}
          style={{
            padding: "8px 16px",
            background: "#c53030",
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: busy ? "wait" : "pointer",
          }}
        >
          {DEV_MSG.VW_DELETE}
        </button>
      ) : null}
    </>
  );

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-vw"
      toolbarLabel={DEV_MSG.VW_LOCK_TOOLBAR}
      locked={heldLock}
      // #9072 audit: /services/views exposes no lock/unlock endpoint; PUT
      // loadViews(lock) → saveViews(release) is request-scoped (409 on
      // conflict). Keep client-only localEditMode (test-pinned).
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={anyDirty && !protectedWrite && isViewWriteReady({ isNew: false, name, type, url })}
      canEdit={!protectedWrite && detail != null}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={toolbarExtras}
    />
  );

  return (
    <>
      <DeveloperObjectEditor
        testId="developer-vw-detail"
        testIdPrefix="developer-vw"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-vw-detail-title"
        backLabel={DEV_MSG.VW_BACK}
        backAriaLabel={DEV_MSG.VW_BACK}
        backTestId="developer-vw-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-vw-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-vw-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-vw-detail-loading">{DEV_MSG.VW_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.VW_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.VW_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      {copyOpen ? (
        <DeveloperNameCopyDialog
          testIdPrefix="developer-vw-copy"
          title={DEV_MSG.VW_COPY_TITLE}
          hint={DEV_MSG.VW_COPY_HINT}
          scope={DEV_MSG.VW_COPY_SCOPE}
          sourceName={detail?.name || writeKey || ""}
          nameLabel={DEV_MSG.VW_COPY_NAME}
          nameHint={DEV_MSG.VW_NAME_HINT}
          confirmLabel={DEV_MSG.VW_COPY_CONFIRM}
          busyLabel={DEV_MSG.VW_COPYING}
          cancelLabel={DEV_MSG.VW_CANCEL}
          busy={copyBusy}
          error={copyError}
          isValidName={(n) =>
            isValidViewName(n) && n.length <= VIEW_NAME_MAX && !isPackagedCxViewName(n)
          }
          onCancel={closeCopyDialog}
          onConfirm={(targetName) => void handleCopyView(targetName)}
        />
      ) : null}
    </>
  );
}
