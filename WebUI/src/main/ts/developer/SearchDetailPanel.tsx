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
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */

import React, { useEffect, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import {
  SEARCH_DESIGN_GAPS,
  SEARCH_NAME_MAX,
  SEARCH_PARENT_CATEGORY_DEFAULT,
  SEARCH_PARENT_CATEGORY_VALUES,
  SEARCH_TYPE_CUSTOM,
  SEARCH_TYPE_STANDARD,
  canonicalSearchType,
  copySearch,
  createSearch,
  deleteSearch,
  getSearchDetail,
  isCustomSearchType,
  isPackagedSearchName,
  isSearchWriteReady,
  isValidSearchMaxResultsText,
  isValidSearchName,
  isValidSearchUrl,
  normalizeSearchMaxResults,
  normalizeSearchName,
  normalizeSearchUrl,
  parseSearchMaxResultsText,
  parseSearchParentCategory,
  saveSearch,
  type SearchParentCategoryValue,
  type SearchWriteBody,
} from "../api/developer/searchesApi";
import { VIEW_CATEGORY_MSG } from "../contentExplorer/viewCatalog";
import { message } from "../i18n/message";
import type { SearchDef, SearchFieldSummary } from "../api/developer/types";
import {
  catalogColors,
  errorAlert,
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
import { SearchRenameSection } from "./SearchRenameSection";
import {
  SEARCH_FIELD_OPERATORS,
  addSearchFieldCriterion,
  catalogFieldsNotInUse,
  fieldCriteriaEqual,
  isPackagedSearch,
  isValidSearchFieldName,
  moveSearchFieldCriterion,
  normalizeSearchFields,
  removeSearchFieldCriterion,
  updateSearchFieldCriterion,
} from "./searchFieldCriteria";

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

const TYPE_OPTIONS: { value: string; kind: "standard" | "custom" | "user" }[] = [
  { value: SEARCH_TYPE_STANDARD, kind: "standard" },
  { value: SEARCH_TYPE_CUSTOM, kind: "custom" },
  { value: "Search", kind: "user" },
];

function typeLabel(kind: "standard" | "custom" | "user"): string {
  if (kind === "custom") return DEV_MSG.SR_KIND_CUSTOM;
  if (kind === "user") return DEV_MSG.SR_KIND_USER;
  return DEV_MSG.SR_KIND_STANDARD;
}

function typeFromDetail(detail: SearchDef | null, fallback: string): string {
  if (detail?.type && detail.type.trim()) return detail.type.trim();
  if (detail?.customSearch) return SEARCH_TYPE_CUSTOM;
  if (detail?.userSearch) return "Search";
  if (detail?.standardSearch) return SEARCH_TYPE_STANDARD;
  return fallback;
}

/** Create-flow wizard steps: identity first, details + create last (#7530, parent #1690). */
const SR_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.SR_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.SR_WIZ_STEP_DETAILS },
];

export function SearchDetailPanel({
  idOrName,
  onBack,
  onSaved,
  onDeleted,
  onRenamed,
  onCopied,
}: {
  /** null = create mode */
  idOrName: string | null;
  onBack: () => void;
  onSaved?: (detail: SearchDef) => void;
  onDeleted?: () => void;
  /** Fired only after a rename POST succeeds. */
  onRenamed?: (previousName: string, renamed: SearchDef) => void;
  /** Open the newly copied search after POST /searches/{idOrName}/copy succeeds. */
  onCopied?: (detail: SearchDef) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [detail, setDetail] = useState<SearchDef | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [type, setType] = useState(SEARCH_TYPE_STANDARD);
  const [url, setUrl] = useState("");
  const [displayFormatId, setDisplayFormatId] = useState("");
  const [parentCategory, setParentCategory] = useState<SearchParentCategoryValue>(
    SEARCH_PARENT_CATEGORY_DEFAULT,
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
  const [draftFields, setDraftFields] = useState<SearchFieldSummary[]>([]);
  const [addSource, setAddSource] = useState("");
  const [addOperator, setAddOperator] = useState(SEARCH_FIELD_OPERATORS[0]?.value || "like");
  const [addValue, setAddValue] = useState("");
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
      normalizeSearchName(renamedToRef.current) === normalizeSearchName(idOrName)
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
    setLoading(true);
    getSearchDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setName(d.name || idOrName);
        setLabel(d.label || "");
        setDescription(d.description || "");
        setType(typeFromDetail(d, SEARCH_TYPE_STANDARD));
        setUrl(d.url || "");
        setDisplayFormatId(d.displayFormatId == null ? "" : String(d.displayFormatId));
        setParentCategory(
          parseSearchParentCategory(d.parentCategory) ?? SEARCH_PARENT_CATEGORY_DEFAULT,
        );
        setMaxResultsText(normalizeSearchMaxResults(d.maximumResultSize));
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
        const fields = normalizeSearchFields(d.fields);
        setDraftFields(fields);
        setAddSource(catalogFieldsNotInUse(fields)[0]?.source || "");
        setAddValue("");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.SR_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const loadedName = normalizeSearchName(detail?.name || idOrName || "");
  const loadedLabel = detail?.label || "";
  const loadedDescription = detail?.description || "";
  const loadedType = typeFromDetail(detail, SEARCH_TYPE_STANDARD);
  const loadedUrl = detail?.url || "";
  const loadedDf = detail?.displayFormatId == null ? "" : String(detail.displayFormatId);
  const loadedParentCategory =
    parseSearchParentCategory(detail?.parentCategory) ?? SEARCH_PARENT_CATEGORY_DEFAULT;
  const loadedMaxResultsText = normalizeSearchMaxResults(detail?.maximumResultSize);
  const loadedCaseSensitive = Boolean(detail?.caseSensitive);
  const loadedUserCustomizable = Boolean(detail?.userCustomizable);
  const loadedUseExternalSearch = Boolean(detail?.useExternalSearch);
  const maxResultsValid = isValidSearchMaxResultsText(maxResultsText);
  const loadedEngine = ftsText(detail?.searchEngineType);
  const loadedMode = ftsText(detail?.searchMode);
  const loadedFullText = ftsText(detail?.fullTextQuery);
  const loadedQueryType = ftsText(detail?.queryType);
  const loadedExpansion = ftsText(detail?.expansionLevel);
  const loadedBodyFilter = ftsText(detail?.bodyFilter);
  const loadedFolder = ftsText(detail?.folderPath);
  const loadedSubFolders = detail?.includeSubFolders ?? null;
  const customUrl = isCustomSearchType(type);
  const writeKey = idOrName || createdKey || normalizeSearchName(name);
  const packaged = isPackagedSearch(idOrName || createdKey || name);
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
    parentCategory !== loadedParentCategory ||
    maxResultsDirty ||
    caseSensitive !== loadedCaseSensitive ||
    userCustomizable !== loadedUserCustomizable ||
    useExternalSearch !== loadedUseExternalSearch;
  const dirty =
    isNew ||
    normalizeSearchName(name) !== loadedName ||
    label !== loadedLabel ||
    description !== loadedDescription ||
    canonicalSearchType(type) !== canonicalSearchType(loadedType) ||
    normalizeSearchUrl(url) !== normalizeSearchUrl(loadedUrl) ||
    displayFormatId !== loadedDf ||
    settingsDirty ||
    optionsDirty;
  const loadedFields = normalizeSearchFields(detail?.fields);
  const hideFieldEditor = packaged || customUrl;
  const fields = hideFieldEditor ? loadedFields : draftFields;
  const availableFields = catalogFieldsNotInUse(draftFields);
  const fieldsDirty =
    !hideFieldEditor && !isNew && !fieldCriteriaEqual(draftFields, loadedFields);
  const anyDirty = dirty || fieldsDirty;
  const fieldsLocked = !isNew && !heldLock;
  const fieldDisabled = busy || packaged || fieldsLocked;
  const fieldsTabDisabled = busy || fieldsLocked;
  const canSave =
    !busy &&
    anyDirty &&
    !packaged &&
    maxResultsValid &&
    (isNew || heldLock) &&
    isSearchWriteReady({ isNew, name, type, url });
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness
  // only (type/URL live on step 1 and the save button enforces full readiness).
  const canAdvanceCreate = !busy && !packaged && isValidSearchName(name);
  const canSaveFields = !busy && heldLock && fieldsDirty && detail != null;

  function writeBody(): SearchWriteBody {
    // The REST catalog can return displayFormatId as a JSON number (legacy
    // int-typed wire value); coerce before trim so save never throws
    // "trim is not a function". Mirrors ViewDetailPanel.
    const df = displayFormatId == null ? "" : String(displayFormatId);
    const body: SearchWriteBody = {
      name: isNew ? normalizeSearchName(name) : detail?.name || normalizeSearchName(name),
      label,
      description,
      type: canonicalSearchType(type),
      parentCategory:
        parseSearchParentCategory(parentCategory) ?? SEARCH_PARENT_CATEGORY_DEFAULT,
    };
    if (df.trim()) {
      body.displayFormatId = df.trim();
    }
    const maxResults = parseSearchMaxResultsText(maxResultsText);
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
    // FTS / folder scope: when dirty send every option (empty clears), otherwise
    // carry only the non-empty values so create keeps them.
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
    if (customUrl) {
      body.customSearch = true;
      body.url = normalizeSearchUrl(url);
    } else if (!isNew && !hideFieldEditor && fieldsDirty) {
      body.fields = draftFields;
    }
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409 && isNew) return DEV_MSG.SR_DUPLICATE;
    if (isApiError(err) && err.status === 400) {
      if (customUrl) {
        const raw =
          typeof err.body === "string"
            ? err.body
            : err.body && typeof err.body === "object" && "message" in err.body
              ? String((err.body as { message?: unknown }).message ?? "")
              : "";
        if (
          !isValidSearchUrl(url) ||
          /\burl is required\b/i.test(raw) ||
          /invalid url/i.test(raw)
        ) {
          return DEV_MSG.SR_INVALID_URL;
        }
      }
      return DEV_MSG.SR_INVALID_NAME;
    }
    if (isApiError(err) && err.status === 403) return DEV_MSG.SR_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.SR_NOT_FOUND;
    return DEV_MSG.SR_SAVE_ERROR;
  }

  function fieldsSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.SR_FIELDS_INVALID_SOURCE;
    if (isApiError(err) && err.status === 403) return DEV_MSG.SR_FIELDS_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.SR_FIELDS_NOT_FOUND;
    if (isApiError(err) && err.status === 409) return DEV_MSG.SR_FIELDS_PACKAGED;
    return DEV_MSG.SR_FIELDS_SAVE_ERROR;
  }

  function handleAddField(): void {
    if (hideFieldEditor || busy || isNew || !isValidSearchFieldName(addSource)) {
      return;
    }
    const next = addSearchFieldCriterion(draftFields, addSource, addOperator, addValue);
    setDraftFields(next);
    const stillAvailable = catalogFieldsNotInUse(next);
    setAddSource(stillAvailable[0]?.source || "");
    setAddValue("");
  }

  async function handleSaveFields(): Promise<void> {
    if (!canSaveFields || inflight.current || hideFieldEditor || !writeKey) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveSearch(writeKey, {
        name: detail?.name || writeKey,
        label: detail?.label,
        description: detail?.description,
        type: typeFromDetail(detail, type),
        displayFormatId:
          detail?.displayFormatId == null ? undefined : String(detail.displayFormatId),
        fields: draftFields,
      });
      setDetail(saved);
      const savedFields = normalizeSearchFields(saved.fields);
      setDraftFields(savedFields);
      setAddSource(catalogFieldsNotInUse(savedFields)[0]?.source || "");
      const savedAt = new Date().toISOString();
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.SR_FIELDS_SAVED);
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

  function applySaved(saved: SearchDef): void {
    setDetail(saved);
    setName(saved.name || name);
    setLabel(saved.label || "");
    setDescription(saved.description || "");
    setType(typeFromDetail(saved, SEARCH_TYPE_STANDARD));
    setUrl(saved.url || "");
    setDisplayFormatId(saved.displayFormatId == null ? "" : String(saved.displayFormatId));
    setParentCategory(
      parseSearchParentCategory(saved.parentCategory) ?? SEARCH_PARENT_CATEGORY_DEFAULT,
    );
    setMaxResultsText(normalizeSearchMaxResults(saved.maximumResultSize));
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
    const savedFields = normalizeSearchFields(saved.fields);
    setDraftFields(savedFields);
    setAddSource(catalogFieldsNotInUse(savedFields)[0]?.source || "");
    setAddValue("");
  }

  function handleEdit(): void {
    if (isNew || packaged || detail == null || busy || inflight.current) return;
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

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current || packaged) return;
    if (customUrl && !isValidSearchUrl(url)) {
      setError(DEV_MSG.SR_INVALID_URL);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved =
        isNew || !writeKey
          ? await createSearch(writeBody())
          : await saveSearch(writeKey, writeBody());
      const wasNew = isNew;
      if (isNew) {
        setCreatedKey(saved.name || normalizeSearchName(name));
      }
      applySaved(saved);
      if (wasNew) {
        setNotice(DEV_MSG.SR_SAVED);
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

  function handleRenamedSuccess(previousName: string, renamed: SearchDef): void {
    applySaved(renamed);
    // A create-then-rename without Back leaves createdKey stale; re-key it so
    // later Save/Delete target the renamed row (#8125).
    const renamedName = (renamed.name || "").trim();
    if (createdKey != null && renamedName) {
      setCreatedKey(renamedName);
    }
    renamedToRef.current = renamedName || null;
    setNotice(DEV_MSG.SR_RENAMED);
    onRenamed?.(previousName, renamed);
  }

  function copyFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) return DEV_MSG.SR_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.SR_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.SR_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.SR_NOT_FOUND;
    return DEV_MSG.SR_COPY_ERROR;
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

  async function handleCopySearch(targetName: string): Promise<void> {
    if (isNew || !detail || copyBusy || inflight.current) return;
    inflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copySearch(writeKey || detail.name || "", targetName);
      setCopyOpen(false);
      if (onCopied) {
        onCopied(copied);
      } else {
        setNotice(DEV_MSG.SR_COPIED);
      }
    } catch (err: unknown) {
      setCopyError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setCopyBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteSearch(writeKey);
      setNotice(DEV_MSG.SR_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.SR_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.SR_NOT_FOUND
            : DEV_MSG.SR_DELETE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const identityFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="sr-name">{DEV_MSG.SR_FORM_NAME}</label>
        <input
          id="sr-name"
          data-testid="developer-sr-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || busy}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        {!isNew ? (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.SR_NAME_READONLY}
          </span>
        ) : (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.SR_NAME_HINT}
          </span>
        )}
      </div>
      <div style={fieldStyle}>
        <label htmlFor="sr-label">{DEV_MSG.SR_FORM_LABEL}</label>
        <input
          id="sr-label"
          data-testid="developer-sr-label"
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
        <label htmlFor="sr-desc">{DEV_MSG.SR_FORM_DESCRIPTION}</label>
        <input
          id="sr-desc"
          data-testid="developer-sr-description"
          style={inputStyle}
          value={description}
          disabled={fieldDisabled}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="sr-type">{DEV_MSG.SR_FORM_TYPE}</label>
        <select
          id="sr-type"
          data-testid="developer-sr-type"
          style={inputStyle}
          value={type}
          disabled={fieldDisabled}
          onChange={(e) => {
            const next = e.target.value;
            setType(next);
            if (isCustomSearchType(next)) {
              setUseExternalSearch(false);
              if (searchEngineType === "external") {
                setSearchEngineType("");
              }
            }
          }}
        >
          {TYPE_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {typeLabel(opt.kind)}
            </option>
          ))}
        </select>
      </div>
      {customUrl ? (
        <div style={fieldStyle}>
          <label htmlFor="sr-url">{DEV_MSG.SR_FORM_URL}</label>
          <input
            id="sr-url"
            data-testid="developer-sr-url"
            style={{ ...inputStyle, fontFamily: "monospace" }}
            value={url}
            disabled={fieldDisabled}
            onChange={(e) => setUrl(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.SR_URL_HINT}
          </span>
        </div>
      ) : null}
      <div style={fieldStyle}>
        <label htmlFor="sr-df">{DEV_MSG.SR_FORM_DF}</label>
        <input
          id="sr-df"
          data-testid="developer-sr-display-format"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={displayFormatId}
          disabled={fieldDisabled}
          onChange={(e) => setDisplayFormatId(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="sr-parent-category">{DEV_MSG.SR_FORM_PARENT_CATEGORY}</label>
        <select
          id="sr-parent-category"
          data-testid="developer-sr-parent-category"
          style={inputStyle}
          value={parentCategory}
          disabled={fieldDisabled}
          onChange={(e) =>
            setParentCategory(
              parseSearchParentCategory(e.target.value) ?? SEARCH_PARENT_CATEGORY_DEFAULT,
            )
          }
        >
          {SEARCH_PARENT_CATEGORY_VALUES.map((category) => (
            <option key={category} value={category}>
              {message(VIEW_CATEGORY_MSG[category])}
            </option>
          ))}
        </select>
      </div>
      <div style={fieldStyle}>
        <label htmlFor="sr-max-results">{DEV_MSG.SR_FORM_MAX_RESULTS}</label>
        <input
          id="sr-max-results"
          data-testid="developer-sr-max-results"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          inputMode="numeric"
          value={maxResultsText}
          disabled={fieldDisabled}
          onChange={(e) => setMaxResultsText(e.target.value)}
          autoComplete="off"
        />
        <span
          data-testid="developer-sr-max-results-hint"
          style={{
            color: maxResultsValid ? catalogColors.muted : "#c53030",
            fontSize: "0.85rem",
          }}
        >
          {DEV_MSG.SR_MAX_RESULTS_INVALID}
        </span>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="sr-case-sensitive"
          data-testid="developer-sr-case-sensitive"
          type="checkbox"
          checked={caseSensitive}
          disabled={fieldDisabled}
          onChange={(e) => setCaseSensitive(e.target.checked)}
        />
        <label htmlFor="sr-case-sensitive">{DEV_MSG.SR_FORM_CASE_SENSITIVE}</label>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="sr-user-customizable"
          data-testid="developer-sr-user-customizable"
          type="checkbox"
          checked={userCustomizable}
          disabled={fieldDisabled}
          onChange={(e) => setUserCustomizable(e.target.checked)}
        />
        <label htmlFor="sr-user-customizable">{DEV_MSG.SR_FORM_USER_CUSTOMIZABLE}</label>
      </div>
      <div style={{ ...fieldStyle, flexDirection: "row", alignItems: "center", gap: "8px" }}>
        <input
          id="sr-use-external-search"
          data-testid="developer-sr-use-external-search"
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
        <label htmlFor="sr-use-external-search">{DEV_MSG.SR_FORM_USE_EXTERNAL_SEARCH}</label>
      </div>
      <fieldset
        data-testid="developer-sr-fts"
        style={{ border: `1px solid ${catalogColors.softBorder}`, borderRadius: "4px", marginBottom: "12px" }}
      >
        <legend style={{ padding: "0 4px" }}>{DEV_MSG.FTS_SECTION}</legend>
        <div style={fieldStyle}>
          <label htmlFor="sr-engine">{DEV_MSG.FTS_ENGINE}</label>
          <select
            id="sr-engine"
            data-testid="developer-sr-engine"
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
          <label htmlFor="sr-mode">{DEV_MSG.FTS_MODE}</label>
          <select
            id="sr-mode"
            data-testid="developer-sr-mode"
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
          <label htmlFor="sr-fulltext">{DEV_MSG.FTS_FULLTEXT}</label>
          <input
            id="sr-fulltext"
            data-testid="developer-sr-fulltext"
            style={inputStyle}
            value={fullTextQuery}
            disabled={fieldDisabled}
            onChange={(e) => setFullTextQuery(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="sr-folder">{DEV_MSG.FTS_FOLDER}</label>
          <input
            id="sr-folder"
            data-testid="developer-sr-folder-path"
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
            id="sr-subfolders"
            data-testid="developer-sr-include-subfolders"
            type="checkbox"
            checked={includeSubFolders ?? folderPath.trim() !== ""}
            disabled={fieldDisabled}
            onChange={(e) => setIncludeSubFolders(e.target.checked)}
          />
          <label htmlFor="sr-subfolders">{DEV_MSG.FTS_SUBFOLDERS}</label>
        </div>
        <div style={fieldStyle}>
          <label htmlFor="sr-querytype">{DEV_MSG.FTS_QUERYTYPE}</label>
          <input
            id="sr-querytype"
            data-testid="developer-sr-query-type"
            style={inputStyle}
            value={queryType}
            disabled={fieldDisabled}
            onChange={(e) => setQueryType(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="sr-expansion">{DEV_MSG.FTS_EXPANSION}</label>
          <input
            id="sr-expansion"
            data-testid="developer-sr-expansion-level"
            style={inputStyle}
            value={expansionLevel}
            disabled={fieldDisabled}
            onChange={(e) => setExpansionLevel(e.target.value)}
            autoComplete="off"
          />
        </div>
        <div style={fieldStyle}>
          <label htmlFor="sr-bodyfilter">{DEV_MSG.FTS_BODYFILTER}</label>
          <input
            id="sr-bodyfilter"
            data-testid="developer-sr-body-filter"
            style={inputStyle}
            value={bodyFilter}
            disabled={fieldDisabled}
            onChange={(e) => setBodyFilter(e.target.value)}
            autoComplete="off"
          />
        </div>
      </fieldset>
    </>
  );

  const saveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-sr-save"
        aria-label={DEV_MSG.SR_SAVE}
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
        {DEV_MSG.SR_SAVE}
      </button>
      <button
        type="button"
        data-testid="developer-sr-cancel"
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
        {DEV_MSG.SR_CANCEL}
      </button>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-sr-delete"
          aria-label={DEV_MSG.SR_DELETE}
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
          {DEV_MSG.SR_DELETE}
        </button>
      ) : null}
    </div>
  );

  const title = isNew
    ? DEV_MSG.SR_NEW
    : detail?.label || detail?.name || idOrName || DEV_MSG.SR_EDIT;

  const gapList =
    detail != null && detail.designGaps && detail.designGaps.length > 0
      ? detail.designGaps
      : [...SEARCH_DESIGN_GAPS];

  if (isNew) {
    return (
      <div data-testid="developer-sr-detail">
        {error ? (
          <div role="alert" data-testid="developer-sr-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-sr-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-sr-detail-loading">{DEV_MSG.SR_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-sr-create"
            title={DEV_MSG.SR_NEW}
            titleTestId="developer-sr-detail-title"
            exitLabel={DEV_MSG.SR_BACK}
            exitTestId="developer-sr-back"
            exitAriaLabel={DEV_MSG.SR_BACK}
            onExit={onBack}
            steps={SR_CREATE_STEPS}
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
          message={DEV_MSG.SR_DELETE_CONFIRM}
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
            label: DEV_MSG.SR_TAB_GENERAL,
            content: (
              <>
                {detail?.description && !dirty ? (
                  <p style={{ marginTop: 0, color: catalogColors.muted }}>{detail.description}</p>
                ) : null}

                {identityFields}
                {detailsFields}

                {!isNew && !loading && detail ? (
                  <SearchRenameSection
                    name={idOrName || createdKey || name}
                    detailName={detail.name || name}
                    packaged={packaged}
                    inflight={inflight}
                    onRenamedSuccess={handleRenamedSuccess}
                  />
                ) : null}

                <section data-testid="developer-sr-fields">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SR_FIELDS}</h3>
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid={
                    customUrl
                      ? "developer-sr-fields-custom-url"
                      : packaged
                        ? "developer-sr-fields-readonly"
                        : undefined
                  }
                >
                  {customUrl
                    ? DEV_MSG.SR_FIELDS_CUSTOM_URL
                    : packaged
                      ? DEV_MSG.SR_FIELDS_READONLY
                      : DEV_MSG.SR_FIELDS_HINT}
                </p>
                {fields.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-sr-fields-empty">
                    {DEV_MSG.SR_NONE}
                  </p>
                ) : (
                  <SimpleCatalogTable
                    tableTestId="developer-sr-fields-table"
                    rowTestId="developer-sr-field-row"
                    columns={[
                      DEV_MSG.SR_COL_FIELD,
                      DEV_MSG.SR_COL_OP,
                      DEV_MSG.SR_COL_VALUE,
                      DEV_MSG.SR_COL_FTYPE,
                      ...(hideFieldEditor ? [] : [DEV_MSG.SR_COL_ACTIONS]),
                    ]}
                    rows={fields.map((f, i) => ({
                      key: `${f.fieldName ?? "f"}-${i}`,
                      dataAttrs: { "data-sr-field-name": f.fieldName || "" },
                      cells: [
                        <span key="field" style={{ fontFamily: "monospace" }}>
                          {f.fieldName || f.displayName || "—"}
                        </span>,
                        !hideFieldEditor ? (
                          <select
                            key="op"
                            data-testid={`developer-sr-field-op-${i}`}
                            style={inputStyle}
                            value={f.operator || "like"}
                            disabled={fieldsTabDisabled}
                            onChange={(e) =>
                              setDraftFields(
                                updateSearchFieldCriterion(draftFields, i, {
                                  operator: e.target.value,
                                }),
                              )
                            }
                          >
                            {SEARCH_FIELD_OPERATORS.map((op) => (
                              <option key={op.value} value={op.value}>
                                {op.label}
                              </option>
                            ))}
                          </select>
                        ) : (
                          f.operator || "—"
                        ),
                        !hideFieldEditor ? (
                          <input
                            key="value"
                            data-testid={`developer-sr-field-value-${i}`}
                            style={inputStyle}
                            value={f.fieldValue || ""}
                            disabled={fieldsTabDisabled}
                            onChange={(e) =>
                              setDraftFields(
                                updateSearchFieldCriterion(draftFields, i, {
                                  fieldValue: e.target.value,
                                }),
                              )
                            }
                          />
                        ) : (
                          f.fieldValue || "—"
                        ),
                        f.fieldType || "—",
                        ...(hideFieldEditor
                          ? []
                          : [
                              <div
                                key="actions"
                                style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}
                              >
                                <button
                                  type="button"
                                  data-testid={`developer-sr-field-up-${i}`}
                                  aria-label={DEV_MSG.SR_FIELDS_MOVE_UP}
                                  disabled={fieldsTabDisabled || i === 0}
                                  onClick={() =>
                                    setDraftFields(moveSearchFieldCriterion(draftFields, i, -1))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.SR_FIELDS_MOVE_UP}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`developer-sr-field-down-${i}`}
                                  aria-label={DEV_MSG.SR_FIELDS_MOVE_DOWN}
                                  disabled={fieldsTabDisabled || i === fields.length - 1}
                                  onClick={() =>
                                    setDraftFields(moveSearchFieldCriterion(draftFields, i, 1))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.SR_FIELDS_MOVE_DOWN}
                                </button>
                                <button
                                  type="button"
                                  data-testid={`developer-sr-field-remove-${i}`}
                                  aria-label={DEV_MSG.SR_FIELDS_REMOVE}
                                  disabled={fieldsTabDisabled}
                                  onClick={() =>
                                    setDraftFields(removeSearchFieldCriterion(draftFields, i))
                                  }
                                  style={actionButton}
                                >
                                  {DEV_MSG.SR_FIELDS_REMOVE}
                                </button>
                              </div>,
                            ]),
                      ],
                    }))}
                  />
                )}
                {!hideFieldEditor && !isNew ? (
                  <div
                    style={{
                      marginTop: "12px",
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                      alignItems: "flex-end",
                    }}
                    data-testid="developer-sr-field-editor"
                  >
                    <FieldSourcePicker
                      selectId="sr-field-source"
                      selectTestId="developer-sr-field-source"
                      addTestId="developer-sr-field-add"
                      pickerLabel={DEV_MSG.SR_FIELDS_SOURCE_PICKER}
                      addLabel={DEV_MSG.SR_FIELDS_ADD}
                      noneLabel={DEV_MSG.SR_NONE}
                      options={availableFields}
                      value={addSource}
                      busy={fieldsTabDisabled}
                      canAdd={!fieldsLocked && isValidSearchFieldName(addSource)}
                      onChange={setAddSource}
                      onAdd={handleAddField}
                      renderExtras={() => (
                        <>
                          <label
                            htmlFor="sr-field-add-op"
                            style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                          >
                            {DEV_MSG.SR_COL_OP}
                            <select
                              id="sr-field-add-op"
                              data-testid="developer-sr-field-add-op"
                              style={inputStyle}
                              value={addOperator}
                              disabled={fieldsTabDisabled}
                              onChange={(e) => setAddOperator(e.target.value)}
                            >
                              {SEARCH_FIELD_OPERATORS.map((op) => (
                                <option key={op.value} value={op.value}>
                                  {op.label}
                                </option>
                              ))}
                            </select>
                          </label>
                          <label
                            htmlFor="sr-field-add-value"
                            style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                          >
                            {DEV_MSG.SR_COL_VALUE}
                            <input
                              id="sr-field-add-value"
                              data-testid="developer-sr-field-add-value"
                              style={inputStyle}
                              value={addValue}
                              disabled={fieldsTabDisabled}
                              onChange={(e) => setAddValue(e.target.value)}
                            />
                          </label>
                        </>
                      )}
                    />
                    <button
                      type="button"
                      data-testid="developer-sr-fields-save"
                      aria-label={DEV_MSG.SR_FIELDS_SAVE}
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
                      {busy ? DEV_MSG.SR_FIELDS_SAVING : DEV_MSG.SR_FIELDS_SAVE}
                    </button>
                  </div>
                ) : null}
              </section>

              <section style={{ marginTop: "16px" }} data-testid="developer-sr-gaps">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SR_GAPS}</h3>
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
          label: DEV_MSG.SR_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={detail.guid?.stringValue}
              objectKind="search"
              testIdPrefix="developer-sr-acl"
            />
          ),
        },
      ]
      : [];

  const deleteExtra =
    !isNew && writeKey ? (
      <>
        <button
          type="button"
          data-testid="developer-sr-copy-action"
          aria-label={DEV_MSG.SR_COPY}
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
          {DEV_MSG.SR_COPY}
        </button>
        <button
          type="button"
          data-testid="developer-sr-delete"
          aria-label={DEV_MSG.SR_DELETE}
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
          {DEV_MSG.SR_DELETE}
        </button>
      </>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-sr"
      toolbarLabel={DEV_MSG.SR_LOCK_TOOLBAR}
      locked={heldLock}
      // #9072 audit: /services/searches exposes no lock/unlock endpoint; PUT
      // loadSearches(lock) → saveSearches(release) is request-scoped
      // (409 on conflict). Keep client-only localEditMode (test-pinned).
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={anyDirty && !packaged && isSearchWriteReady({ isNew: false, name, type, url })}
      canEdit={!packaged && detail != null}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  );

  return (
    <>
      <DeveloperObjectEditor
        testId="developer-sr-detail"
        testIdPrefix="developer-sr"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-sr-detail-title"
        backLabel={DEV_MSG.SR_BACK}
        backAriaLabel={DEV_MSG.SR_BACK}
        backTestId="developer-sr-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-sr-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-sr-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-sr-detail-loading">{DEV_MSG.SR_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.SR_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.SR_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      {copyOpen ? (
        <DeveloperNameCopyDialog
          testIdPrefix="developer-sr-copy"
          title={DEV_MSG.SR_COPY_TITLE}
          hint={DEV_MSG.SR_COPY_HINT}
          scope={DEV_MSG.SR_COPY_SCOPE}
          sourceName={detail?.name || writeKey || ""}
          nameLabel={DEV_MSG.SR_COPY_NAME}
          nameHint={DEV_MSG.SR_NAME_HINT}
          confirmLabel={DEV_MSG.SR_COPY_CONFIRM}
          busyLabel={DEV_MSG.SR_COPYING}
          cancelLabel={DEV_MSG.SR_CANCEL}
          busy={copyBusy}
          error={copyError}
          isValidName={(n) =>
            isValidSearchName(n) &&
            n.length <= SEARCH_NAME_MAX &&
            !isPackagedSearchName(n)
          }
          onCancel={closeCopyDialog}
          onConfirm={(targetName) => void handleCopySearch(targetName)}
        />
      ) : null}
    </>
  );
}
