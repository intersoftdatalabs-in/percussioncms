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

import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { detailSectionGroup } from "./catalogStyles";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { DeveloperSlushBucket } from "./DeveloperSlushBucket";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import { listCommunities } from "../api/developer/assemblyApi";
import {
  createDisplayFormat,
  copyDisplayFormat,
  deleteDisplayFormat,
  DISPLAY_FORMAT_NAME_MAX,
  getDisplayFormatDetail,
  isDisplayFormatWriteReady,
  isValidDisplayFormatName,
  normalizeColumns,
  normalizeDisplayFormatName,
  resolveDisplayFormatObjectGuid,
  saveDisplayFormat,
  updateDisplayFormat,
  type DisplayFormatWriteBody,
} from "../api/developer/displayFormatsApi";
import type {
  CommunitySummary,
  DisplayFormat,
  DisplayFormatColumn,
  DisplayFormatProperty,
} from "../api/developer/types";
import {
  catalogColors,
  backButton,
  errorAlert,
  metaGrid,
  monoCell,
} from "./catalogStyles";
import { SimpleCatalogTable } from "./CatalogTable";
import {
  addDisplayFormatColumn,
  applyColumnSortDirection,
  catalogFieldsNotInUse,
  columnDataType,
  columnGroupingType,
  columnsEditEqual,
  columnSourceKey,
  dataTypeFlags,
  defaultSortSource,
  DISPLAY_FORMAT_RENDER_TYPES,
  GROUPING_CATEGORY,
  GROUPING_FLAT,
  isColumnAscendingSort,
  isPackagedDisplayFormat,
  isSysTitleColumn,
  isValidColumnSource,
  normalizeColumnRenderType,
  parseColumnWidth,
  SYS_TITLE_SOURCE,
  moveDisplayFormatColumn,
  reindexColumns,
  removeDisplayFormatColumn,
  updateDisplayFormatColumn,
} from "./displayFormatColumns";
import {
  communityWireKey,
  isAllCommunities,
  normalizeAllowedCommunities,
  selectedKeysFromMap,
  toAllowedCommunitiesWriteBody,
  type AllowedCommunityMap,
} from "./displayFormatCommunities";
import {
  canSaveDescriptionEdit,
  canSaveLabelEdit,
} from "./displayFormatDetailSaveGuards";
import {
  displayFormatPersistTargetKey,
  displayFormatWriteBaseMeta,
  prepareDisplayFormatColumnsWrite,
  prepareDisplayFormatPropertiesWrite,
} from "./displayFormatSavePayload";
import {
  displayFormatPropertiesEqual,
  displayFormatPropertyValueText,
  editableDisplayFormatProperties,
  isValidDisplayFormatProperties,
  parseInvalidFolderFieldNames,
  shouldShowInvalidFolderWarning,
} from "./displayFormatProperties";
import {
  displayFormatDescriptionWrite,
  savedDisplayFormatDescription,
  storedDisplayFormatDescription,
} from "./displayFormatDescription";
import { DF_DESC_MSG } from "./displayFormatDescriptionMessages";
import {
  displayFormatLabelWrite,
  savedDisplayFormatLabel,
  storedDisplayFormatLabel,
} from "./displayFormatLabel";
import { DF_LABEL_MSG } from "./displayFormatLabelMessages";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { DeveloperNameCopyDialog } from "./DeveloperNameCopyDialog";
import { DisplayFormatRenameSection } from "./DisplayFormatRenameSection";
import { panelErrMsg } from "./errors";
import { FieldSourcePicker } from "./FieldSourcePicker";
import { DEV_MSG } from "./messages";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { ObjectAclSection } from "./ObjectAclSection";

const DF_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.DF_WIZ_STEP_IDENTITY },
  { id: "columns", title: DEV_MSG.DF_WIZ_STEP_COLUMNS },
];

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

export function DisplayFormatDetailPanel({
  idOrName,
  catalogGuid,
  onBack,
  onSaved,
  onDeleted,
  onColumnsSaved,
  onRenamed,
  onCopied,
}: {
  /** null = create mode */
  idOrName: string | null;
  /** GUID from catalog list row when detail payload omits stringValue (#2951). */
  catalogGuid?: string | null;
  onBack: () => void;
  onSaved?: (detail: DisplayFormat) => void;
  onDeleted?: () => void;
  onColumnsSaved?: (detail: DisplayFormat) => void;
  /** Fired only after a rename POST succeeds. */
  onRenamed?: (previousName: string, renamed: DisplayFormat) => void;
  /** Open the newly copied format after POST /displayformats/{idOrName}/copy succeeds. */
  onCopied?: (detail: DisplayFormat) => void;
}): React.ReactElement {
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [createStep, setCreateStep] = useState(0);
  const [detail, setDetail] = useState<DisplayFormat | null>(null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [descriptionShown, setDescriptionShown] = useState("");
  const [descriptionEditing, setDescriptionEditing] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [labelShown, setLabelShown] = useState("");
  const [labelEditing, setLabelEditing] = useState(false);
  const [labelDraft, setLabelDraft] = useState("");
  const [labelError, setLabelError] = useState<string | null>(null);
  const [labelNotice, setLabelNotice] = useState<string | null>(null);
  const [labelBusy, setLabelBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<string>("general");
  const bootstrap = useSpaBootstrap();
  const [loading, setLoading] = useState(idOrName != null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [draftColumns, setDraftColumns] = useState<DisplayFormatColumn[]>([]);
  const [draftProperties, setDraftProperties] = useState<DisplayFormatProperty[]>([]);
  const [draftValidForFolder, setDraftValidForFolder] = useState(false);
  const [draftValidForViewsAndSearches, setDraftValidForViewsAndSearches] =
    useState(false);
  const [draftValidForRelatedContent, setDraftValidForRelatedContent] =
    useState(false);
  const [sortSource, setSortSource] = useState("");
  const [addSource, setAddSource] = useState("");
  const [communityCatalog, setCommunityCatalog] = useState<CommunitySummary[]>([]);
  const [loadedCommunityMap, setLoadedCommunityMap] = useState<AllowedCommunityMap>({});
  const [allCommunities, setAllCommunities] = useState(true);
  const [selectedCommunityKeys, setSelectedCommunityKeys] = useState<Set<string>>(
    () => new Set(),
  );
  const inflight = useRef(false);
  const descriptionInflight = useRef(false);
  const labelInflight = useRef(false);
  const labelEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const descriptionEditButtonRef = useRef<HTMLButtonElement | null>(null);
  const labelWasEditingRef = useRef(false);
  const descriptionWasEditingRef = useRef(false);
  /** Set on rename success so the parent's reselect under the new key skips refetch. */
  const renamedToRef = useRef<string | null>(null);

  useEffect(() => {
    if (
      idOrName != null &&
      renamedToRef.current != null &&
      normalizeDisplayFormatName(renamedToRef.current).toLowerCase() ===
        normalizeDisplayFormatName(idOrName).toLowerCase()
    ) {
      renamedToRef.current = null;
      setLoading(false);
      return;
    }
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    setCopyOpen(false);
    setCopyError(null);
    if (idOrName == null) {
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setDraftColumns([]);
    setDraftProperties([]);
    setDraftValidForFolder(false);
    setDraftValidForViewsAndSearches(false);
    setDraftValidForRelatedContent(false);
    setSortSource("");
    setAddSource("");
    setLoadedCommunityMap({});
    setAllCommunities(true);
    setSelectedCommunityKeys(new Set());
    setLoading(true);
    getDisplayFormatDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setName(d.name || d.internalName || idOrName);
        setLabel(d.label || d.displayName || "");
        setLabelShown(storedDisplayFormatLabel(d.label || d.displayName));
        setLabelEditing(false);
        setLabelDraft("");
        setLabelError(null);
        setLabelNotice(null);
        const loadedDesc = storedDisplayFormatDescription(d.description);
        setDescription(loadedDesc);
        setDescriptionShown(loadedDesc);
        setDescriptionEditing(false);
        setDescriptionDraft("");
        setDescriptionError(null);
        setDescriptionNotice(null);
        const cols = reindexColumns(normalizeColumns(d.columns));
        setDraftColumns(cols);
        setDraftProperties(editableDisplayFormatProperties(d.properties));
        setDraftValidForFolder(d.validForFolder === true);
        setDraftValidForViewsAndSearches(d.validForViewsAndSearches === true);
        setDraftValidForRelatedContent(d.validForRelatedContent === true);
        setSortSource(defaultSortSource(cols, d.sortedColumnNames));
        setAddSource(catalogFieldsNotInUse(cols)[0]?.source || "");
        const communities = normalizeAllowedCommunities(d.allowedCommunities);
        setLoadedCommunityMap(communities);
        setAllCommunities(isAllCommunities(communities));
        setSelectedCommunityKeys(new Set(Object.keys(communities)));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.DF_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  useEffect(() => {
    if (idOrName != null) {
      return;
    }
    const seeded = addDisplayFormatColumn([], SYS_TITLE_SOURCE);
    setDraftColumns(seeded);
    setSortSource(SYS_TITLE_SOURCE);
    setAddSource(catalogFieldsNotInUse(seeded)[0]?.source || "");
  }, [idOrName]);

  // #6733: when an inline set-label / set-description editor closes (Escape,
  // Cancel, or save), the input unmounts and focus would fall back to
  // <body>. Return focus to the invoking edit button so keyboard and
  // screen-reader users keep their place on the page. Layout effect (same
  // as useDialogEscape) so focus lands before paint with no body flash.
  useLayoutEffect(() => {
    if (labelWasEditingRef.current && !labelEditing) {
      const btn = labelEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    labelWasEditingRef.current = labelEditing;
  }, [labelEditing]);

  useLayoutEffect(() => {
    if (descriptionWasEditingRef.current && !descriptionEditing) {
      const btn = descriptionEditButtonRef.current;
      if (btn && !btn.disabled && typeof btn.focus === "function") {
        btn.focus();
      }
    }
    descriptionWasEditingRef.current = descriptionEditing;
  }, [descriptionEditing]);

  const loadedName = normalizeDisplayFormatName(detail?.name || detail?.internalName || idOrName || "");
  const loadedLabel = detail?.label || detail?.displayName || "";
  const loadedDescription = storedDisplayFormatDescription(detail?.description);
  const loadedValidForFolder = detail?.validForFolder === true;
  const loadedValidForViewsAndSearches = detail?.validForViewsAndSearches === true;
  const loadedValidForRelatedContent = detail?.validForRelatedContent === true;
  const usageDirty =
    !isNew &&
    detail != null &&
    (draftValidForFolder !== loadedValidForFolder ||
      draftValidForViewsAndSearches !== loadedValidForViewsAndSearches ||
      draftValidForRelatedContent !== loadedValidForRelatedContent);
  const dirty =
    isNew ||
    normalizeDisplayFormatName(name) !== loadedName ||
    label !== loadedLabel ||
    description !== loadedDescription ||
    usageDirty;
  const loadedProperties = editableDisplayFormatProperties(detail?.properties);
  const propertiesDirty =
    !isNew &&
    detail != null &&
    !displayFormatPropertiesEqual(draftProperties, loadedProperties);
  const propertiesValid = isValidDisplayFormatProperties(draftProperties);
  // Property validity gates only writes that carry `properties`: on create when
  // draft rows are present, and on an existing format only when the property
  // draft differs from the loaded set. Unrelated saves omit `properties` (the
  // server preserves the stored set), so a legacy empty-valued property that
  // the native API permits must not block label/column/community edits, while
  // an invalid row that would be written is blocked before any mutate call
  // instead of being silently discarded or rejected by the server (#9458).
  const propertyWriteValid = isNew
    ? draftProperties.length === 0 || propertiesValid
    : !propertiesDirty || propertiesValid;
  const canSaveProperties =
    !busy && propertiesDirty && detail != null && propertiesValid;
  const hasCreateColumn =
    !isNew || draftColumns.some((c) => isValidColumnSource(c.source));
  const canSave =
    !busy &&
    dirty &&
    isDisplayFormatWriteReady({ isNew, name }) &&
    hasCreateColumn &&
    propertyWriteValid;
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness
  // plus property validity (the property editor lives on the identity step).
  // Columns stay on step 1 where the save button enforces full readiness.
  const canAdvanceCreate =
    !busy && isDisplayFormatWriteReady({ isNew: true, name }) && propertyWriteValid;
  const writeKey = idOrName || createdKey || normalizeDisplayFormatName(name);
  const loadedColumns = useMemo(
    () => (detail != null ? reindexColumns(normalizeColumns(detail.columns)) : []),
    [detail],
  );
  const packaged = isPackagedDisplayFormat(idOrName || createdKey || name);
  const columns = packaged ? loadedColumns : draftColumns;
  const availableFields = catalogFieldsNotInUse(draftColumns);
  const loadedSortSource = defaultSortSource(loadedColumns, detail?.sortedColumnNames);
  const columnsDirty =
    !packaged &&
    !isNew &&
    (!columnsEditEqual(draftColumns, loadedColumns) ||
      columnSourceKey(sortSource) !== columnSourceKey(loadedSortSource));
  const canSaveColumns = !busy && columnsDirty && detail != null;
  const objectGuid = resolveDisplayFormatObjectGuid(detail, catalogGuid);
  const loadedCommunityKeys = useMemo(
    () => selectedKeysFromMap(loadedCommunityMap, communityCatalog),
    [loadedCommunityMap, communityCatalog],
  );
  const loadedAllCommunities = isAllCommunities(loadedCommunityMap);
  const communitiesDirty =
    !packaged &&
    !isNew &&
    (allCommunities !== loadedAllCommunities ||
      (!allCommunities &&
        (selectedCommunityKeys.size !== loadedCommunityKeys.size ||
          [...selectedCommunityKeys].some((k) => !loadedCommunityKeys.has(k)))));
  const communitiesValid =
    !communitiesDirty || allCommunities || selectedCommunityKeys.size > 0;
  const canSaveCommunities =
    !busy && communitiesDirty && detail != null && (allCommunities || selectedCommunityKeys.size > 0);
  const fieldsLocked = !isNew && (packaged || !heldLock);
  const anyDirty = dirty || columnsDirty || communitiesDirty || propertiesDirty;

  useEffect(() => {
    if (packaged || isNew) {
      return;
    }
    let cancelled = false;
    listCommunities()
      .then((rows) => {
        if (!cancelled) setCommunityCatalog(rows);
      })
      .catch(() => {
        if (!cancelled) setCommunityCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, [packaged, isNew, idOrName]);

  useEffect(() => {
    if (communityCatalog.length === 0) {
      return;
    }
    setSelectedCommunityKeys(selectedKeysFromMap(loadedCommunityMap, communityCatalog));
  }, [communityCatalog, loadedCommunityMap]);

  function writeBody(): DisplayFormatWriteBody {
    const body: DisplayFormatWriteBody = {
      name: isNew
        ? normalizeDisplayFormatName(name)
        : detail?.name || detail?.internalName || normalizeDisplayFormatName(name),
      label,
      description,
    };
    if (isNew) {
      Object.assign(body, prepareDisplayFormatColumnsWrite(draftColumns, sortSource).payload);
      if (draftProperties.length > 0) {
        Object.assign(body, prepareDisplayFormatPropertiesWrite(draftProperties));
      }
    } else {
      if (usageDirty) {
        body.validForFolder = draftValidForFolder;
        body.validForViewsAndSearches = draftValidForViewsAndSearches;
        body.validForRelatedContent = draftValidForRelatedContent;
      }
      if (propertiesDirty) {
        Object.assign(body, prepareDisplayFormatPropertiesWrite(draftProperties));
      }
    }
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409 && isNew) return DEV_MSG.DF_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.DF_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
    return DEV_MSG.DF_SAVE_ERROR;
  }

  function columnsSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.DF_COLUMNS_INVALID_SOURCE;
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_COLUMNS_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_COLUMNS_NOT_FOUND;
    if (isApiError(err) && err.status === 409) return DEV_MSG.DF_COLUMNS_CONFLICT;
    return DEV_MSG.DF_COLUMNS_SAVE_ERROR;
  }

  function communitiesSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.DF_COMMUNITIES_UNKNOWN;
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_COMMUNITIES_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
    return DEV_MSG.DF_COMMUNITIES_SAVE_ERROR;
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

  function syncUsageDraftsFrom(format: DisplayFormat | null): void {
    setDraftValidForFolder(format?.validForFolder === true);
    setDraftValidForViewsAndSearches(format?.validForViewsAndSearches === true);
    setDraftValidForRelatedContent(format?.validForRelatedContent === true);
  }

  function handleCancelEdit(): void {
    if (isNew || busy || inflight.current) return;
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    if (detail) {
      setName(detail.name || detail.internalName || idOrName || "");
      setLabel(detail.label || detail.displayName || "");
      syncUsageDraftsFrom(detail);
      setLabelShown(storedDisplayFormatLabel(detail.label || detail.displayName));
      setLabelEditing(false);
      setLabelDraft("");
      setLabelError(null);
      const savedDesc = storedDisplayFormatDescription(detail.description);
      setDescription(savedDesc);
      setDescriptionShown(savedDesc);
      setDescriptionEditing(false);
      setDescriptionDraft("");
      setDescriptionError(null);
      const cols = reindexColumns(normalizeColumns(detail.columns));
      setDraftColumns(cols);
      setDraftProperties(editableDisplayFormatProperties(detail.properties));
      setSortSource(defaultSortSource(cols, detail.sortedColumnNames));
      setAddSource(catalogFieldsNotInUse(cols)[0]?.source || "");
      const communities = normalizeAllowedCommunities(detail.allowedCommunities);
      setLoadedCommunityMap(communities);
      setAllCommunities(isAllCommunities(communities));
      setSelectedCommunityKeys(selectedKeysFromMap(communities, communityCatalog));
    }
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
  }

  function applySavedMetaState(saved: DisplayFormat): void {
    setDetail(saved);
    if (isNew) {
      setCreatedKey(saved.name || saved.internalName || normalizeDisplayFormatName(name));
    }
    setName(saved.name || saved.internalName || name);
    setLabel(saved.label || saved.displayName || "");
    setLabelShown(storedDisplayFormatLabel(saved.label || saved.displayName));
    setLabelEditing(false);
    setLabelDraft("");
    const savedDescription = storedDisplayFormatDescription(saved.description);
    setDescription(savedDescription);
    setDescriptionShown(savedDescription);
    setDescriptionEditing(false);
    setDescriptionDraft("");
    syncUsageDraftsFrom(saved);
    setDraftProperties(editableDisplayFormatProperties(saved.properties));
  }

  function applySavedColumnsState(saved: DisplayFormat): void {
    setDetail(saved);
    const cols = reindexColumns(normalizeColumns(saved.columns));
    setDraftColumns(cols);
    setSortSource(defaultSortSource(cols, saved.sortedColumnNames));
    setAddSource(catalogFieldsNotInUse(cols)[0]?.source || "");
  }

  function applySavedCommunitiesState(saved: DisplayFormat): void {
    setDetail(saved);
    const communities = normalizeAllowedCommunities(saved.allowedCommunities);
    setLoadedCommunityMap(communities);
    setAllCommunities(isAllCommunities(communities));
    setSelectedCommunityKeys(selectedKeysFromMap(communities, communityCatalog));
  }

  function applySavedFormatState(saved: DisplayFormat): void {
    applySavedMetaState(saved);
    applySavedColumnsState(saved);
    applySavedCommunitiesState(saved);
  }

  async function persistPrimaryFormat(
    onStepSaved?: (saved: DisplayFormat) => void,
  ): Promise<DisplayFormat | null> {
    if (!isNew && writeKey && !dirty && !propertiesDirty) {
      return null;
    }
    const created = isNew || !writeKey;
    const saved = created
      ? await createDisplayFormat(writeBody())
      : await saveDisplayFormat(writeKey, writeBody());
    if (isNew) {
      applySavedFormatState(saved);
      return saved;
    }
    applySavedMetaState(saved);
    if (!columnsDirty) {
      applySavedColumnsState(saved);
    }
    if (!communitiesDirty) {
      applySavedCommunitiesState(saved);
    }
    onStepSaved?.(saved);
    return saved;
  }

  async function persistColumnsChange(
    targetKey: string,
    baseMeta: DisplayFormatWriteBody,
    usageDirtyBefore: boolean,
    onStepSaved?: (saved: DisplayFormat) => void,
  ): Promise<DisplayFormat> {
    const saved = await updateDisplayFormat(targetKey, {
      ...baseMeta,
      ...prepareDisplayFormatColumnsWrite(draftColumns, sortSource).payload,
    });
    applySavedColumnsState(saved);
    if (!usageDirtyBefore) {
      syncUsageDraftsFrom(saved);
    }
    if (!communitiesDirty) {
      applySavedCommunitiesState(saved);
    }
    onStepSaved?.(saved);
    return saved;
  }

  async function persistCommunitiesChange(
    targetKey: string,
    baseMeta: DisplayFormatWriteBody,
    onStepSaved?: (saved: DisplayFormat) => void,
  ): Promise<DisplayFormat> {
    const saved = await updateDisplayFormat(targetKey, {
      ...baseMeta,
      allowedCommunities: toAllowedCommunitiesWriteBody(
        allCommunities,
        communityCatalog,
        selectedCommunityKeys,
      ),
    });
    applySavedCommunitiesState(saved);
    onStepSaved?.(saved);
    return saved;
  }

  async function persistDisplayFormatChanges(
    onStepSaved?: (saved: DisplayFormat) => void,
  ): Promise<DisplayFormat | null> {
    const usageDirtyBefore = usageDirty;
    let saved = await persistPrimaryFormat(onStepSaved);
    if (isNew) {
      return saved;
    }
    const targetKey = displayFormatPersistTargetKey(writeKey, saved, name);
    if (!targetKey) {
      return saved;
    }
    const baseMeta = displayFormatWriteBaseMeta(saved ?? detail, targetKey);
    if (columnsDirty) {
      saved = await persistColumnsChange(targetKey, baseMeta, usageDirtyBefore, onStepSaved);
    }
    if (communitiesDirty) {
      saved = await persistCommunitiesChange(targetKey, baseMeta, onStepSaved);
    }
    return saved;
  }

  function isSaveReady(): boolean {
    if (inflight.current || descriptionInflight.current || labelInflight.current) {
      return false;
    }
    if (isNew) {
      return canSave;
    }
    return (
      !busy &&
      !packaged &&
      heldLock &&
      anyDirty &&
      communitiesValid &&
      propertyWriteValid &&
      !labelEditing &&
      !descriptionEditing &&
      isDisplayFormatWriteReady({ isNew: false, name })
    );
  }

  async function handleSave(): Promise<void> {
    if (!isSaveReady()) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    let lastSaved: DisplayFormat | null = null;
    try {
      const saved = await persistDisplayFormatChanges((stepSaved) => {
        lastSaved = stepSaved;
      });
      if (saved) {
        if (isNew) {
          setNotice(DEV_MSG.DF_SAVED);
        } else {
          const savedAt = new Date().toISOString();
          setHeldLock(false);
          setLockConflict(null);
          setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
          setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
        }
        onSaved?.(saved);
      }
    } catch (err: unknown) {
      if (lastSaved) {
        onSaved?.(lastSaved);
      }
      if (!isNew && isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      const fallback =
        propertiesDirty && isApiError(err) && err.status === 400
          ? DEV_MSG.DF_PROPS_INVALID
          : saveFallback(err);
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function descriptionSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DF_DESC_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return DF_DESC_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return DF_DESC_MSG.CONFLICT;
    return DF_DESC_MSG.ERROR;
  }

  function startDescriptionEdit(): void {
    if (
      isNew ||
      !detail ||
      busy ||
      descriptionBusy ||
      labelBusy ||
      descriptionInflight.current ||
      labelInflight.current ||
      labelEditing ||
      inflight.current
    ) {
      return;
    }
    setDescriptionDraft(descriptionShown);
    setDescriptionError(null);
    setDescriptionNotice(null);
    setDescriptionEditing(true);
  }

  function cancelDescriptionEdit(): void {
    if (descriptionBusy || descriptionInflight.current) return;
    setDescriptionEditing(false);
    setDescriptionDraft("");
    setDescriptionError(null);
  }

  function handleDescriptionKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelDescriptionEdit();
    }
  }

  async function handleDescriptionSave(): Promise<void> {
    if (
      !canSaveDescriptionEdit({
        isNew,
        hasDetail: detail != null,
        hasWriteKey: !!writeKey,
        descriptionEditing,
        labelEditing,
        busy,
        descriptionBusy,
        labelBusy,
        descriptionInflight: descriptionInflight.current,
        labelInflight: labelInflight.current,
        inflight: inflight.current,
      })
    ) {
      return;
    }
    if (detail == null) {
      return;
    }
    const sent = displayFormatDescriptionWrite(detail, descriptionDraft);
    if (sent === "unchanged") {
      setDescriptionEditing(false);
      setDescriptionDraft("");
      setDescriptionError(null);
      return;
    }
    descriptionInflight.current = true;
    setDescriptionBusy(true);
    setBusy(true);
    setDescriptionError(null);
    setDescriptionNotice(null);
    const previousShown = descriptionShown;
    try {
      const saved = await updateDisplayFormat(writeKey, sent);
      const accepted = savedDisplayFormatDescription(sent, detail, saved);
      if (accepted == null) {
        setDescriptionShown(previousShown);
        setDescription(previousShown);
        setDescriptionError(DF_DESC_MSG.ERROR);
        setDescriptionNotice(null);
        return;
      }
      const nextDetail: DisplayFormat = { ...detail, ...saved, description: accepted };
      setDetail(nextDetail);
      setDescriptionShown(accepted);
      setDescription(accepted);
      setName(nextDetail.name || nextDetail.internalName || name);
      setLabel(nextDetail.label || nextDetail.displayName || label);
      setLabelShown(storedDisplayFormatLabel(nextDetail.label || nextDetail.displayName || label));
      setDescriptionEditing(false);
      setDescriptionDraft("");
      setDescriptionNotice(accepted ? DF_DESC_MSG.SAVED : DF_DESC_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setDescriptionShown(previousShown);
      setDescription(previousShown);
      setDescriptionError(panelErrMsg(err, descriptionSaveFallback(err)));
      setDescriptionNotice(null);
    } finally {
      descriptionInflight.current = false;
      setDescriptionBusy(false);
      setBusy(false);
    }
  }

  function labelSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DF_LABEL_MSG.INVALID;
    if (isApiError(err) && err.status === 403) return DF_LABEL_MSG.FORBIDDEN;
    if (isApiError(err) && err.status === 409) return DF_LABEL_MSG.CONFLICT;
    return DF_LABEL_MSG.ERROR;
  }

  function startLabelEdit(): void {
    if (
      isNew ||
      !detail ||
      busy ||
      labelBusy ||
      descriptionBusy ||
      labelInflight.current ||
      descriptionInflight.current ||
      descriptionEditing ||
      inflight.current
    ) {
      return;
    }
    setLabelDraft(labelShown);
    setLabelError(null);
    setLabelNotice(null);
    setLabelEditing(true);
  }

  function cancelLabelEdit(): void {
    if (labelBusy || labelInflight.current) return;
    setLabelEditing(false);
    setLabelDraft("");
    setLabelError(null);
  }

  function handleLabelKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      cancelLabelEdit();
    }
  }

  async function handleLabelSave(): Promise<void> {
    if (
      !canSaveLabelEdit({
        isNew,
        hasDetail: detail != null,
        hasWriteKey: !!writeKey,
        labelEditing,
        descriptionEditing,
        busy,
        descriptionBusy,
        labelBusy,
        descriptionInflight: descriptionInflight.current,
        labelInflight: labelInflight.current,
        inflight: inflight.current,
      })
    ) {
      return;
    }
    if (detail == null) {
      return;
    }
    const sent = displayFormatLabelWrite(detail, labelDraft);
    if (sent === "unchanged") {
      setLabelEditing(false);
      setLabelDraft("");
      setLabelError(null);
      return;
    }
    labelInflight.current = true;
    setLabelBusy(true);
    setBusy(true);
    setLabelError(null);
    setLabelNotice(null);
    setError(null);
    setNotice(null);
    const previousShown = labelShown;
    const previousLabel = label;
    try {
      const saved = await updateDisplayFormat(writeKey, sent);
      const accepted = savedDisplayFormatLabel(sent, detail, saved);
      if (accepted == null) {
        setLabel(previousLabel);
        setLabelShown(previousShown);
        setLabelError(DF_LABEL_MSG.ERROR);
        setLabelNotice(null);
        return;
      }
      const nextDetail: DisplayFormat = {
        ...detail,
        ...saved,
        label: accepted,
        displayName: accepted,
      };
      setDetail(nextDetail);
      setLabel(accepted);
      setLabelShown(accepted);
      setName(nextDetail.name || nextDetail.internalName || name);
      const nextDescription = storedDisplayFormatDescription(nextDetail.description);
      setDescription(nextDescription);
      setDescriptionShown(nextDescription);
      setLabelEditing(false);
      setLabelDraft("");
      setLabelNotice(sent.label ? DF_LABEL_MSG.SAVED : DF_LABEL_MSG.CLEARED);
      onSaved?.(nextDetail);
    } catch (err: unknown) {
      setLabel(previousLabel);
      setLabelShown(previousShown);
      setLabelError(panelErrMsg(err, labelSaveFallback(err)));
      setLabelNotice(null);
    } finally {
      labelInflight.current = false;
      setLabelBusy(false);
      setBusy(false);
    }
  }

  function copyFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) return DEV_MSG.DF_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.DF_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
    return DEV_MSG.DF_COPY_ERROR;
  }

  function requestCopy(ev: React.MouseEvent<HTMLElement>): void {
    if (!detail || busy || heldLock || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setCopyError(null);
    setCopyOpen(true);
  }

  function closeCopyDialog(): void {
    if (copyBusy) return;
    setCopyOpen(false);
    setCopyError(null);
  }

  async function handleCopyDisplayFormat(targetName: string): Promise<void> {
    if (!detail || copyBusy || inflight.current) return;
    inflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copyDisplayFormat(writeKey || detail.name || "", targetName);
      setCopyOpen(false);
      if (onCopied) {
        onCopied(copied);
      } else {
        setNotice(DEV_MSG.DF_COPIED);
      }
    } catch (err: unknown) {
      setCopyError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setCopyBusy(false);
    }
  }

  function handleRenamedSuccess(previousName: string, renamed: DisplayFormat): void {
    applySavedMetaState(renamed);
    applySavedColumnsState(renamed);
    applySavedCommunitiesState(renamed);
    const renamedName = normalizeDisplayFormatName(renamed.name || renamed.internalName);
    if (createdKey != null && renamedName) {
      setCreatedKey(renamedName);
    }
    renamedToRef.current = renamedName || null;
    setNotice(DEV_MSG.DF_RENAMED);
    onRenamed?.(previousName, { ...renamed, name: renamedName });
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  function deleteSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
    if (isApiError(err) && err.status === 409) return DEV_MSG.DF_SAVE_ERROR;
    return DEV_MSG.DF_DELETE_ERROR;
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteDisplayFormat(writeKey);
      setNotice(DEV_MSG.DF_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(panelErrMsg(err, deleteSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function handleAddColumn(): void {
    if (packaged || busy || !isValidColumnSource(addSource)) {
      return;
    }
    const next = addDisplayFormatColumn(draftColumns, addSource);
    setDraftColumns(next);
    const stillAvailable = catalogFieldsNotInUse(next);
    setAddSource(stillAvailable[0]?.source || "");
  }

  function handleRemoveColumn(index: number): void {
    if (packaged || busy) {
      return;
    }
    const next = removeDisplayFormatColumn(draftColumns, index);
    setDraftColumns(next);
    setSortSource(defaultSortSource(next, sortSource));
  }

  function handleSetDefaultSort(source: string): void {
    if (packaged || busy || !isValidColumnSource(source)) {
      return;
    }
    setSortSource(source);
  }

  function handleSetSortDirection(source: string, ascending: boolean): void {
    if (packaged || busy) {
      return;
    }
    setDraftColumns(applyColumnSortDirection(draftColumns, source, ascending));
  }

  function handleColumnPropertyChange(
    index: number,
    patch: Partial<
      Pick<
        DisplayFormatColumn,
        | "displayName"
        | "renderType"
        | "width"
        | "categorized"
        | "groupingType"
        | "textType"
        | "numberType"
        | "dateType"
        | "imageType"
      >
    >,
  ): void {
    if (packaged || busy || fieldsLocked) {
      return;
    }
    setDraftColumns((prev) => updateDisplayFormatColumn(prev, index, patch));
  }

  async function handleSaveColumns(): Promise<void> {
    if (
      !canSaveColumns ||
      inflight.current ||
      descriptionInflight.current ||
      labelInflight.current ||
      packaged ||
      !writeKey
    ) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    const usageDirtyBefore = usageDirty;
    try {
      const columnsWrite = prepareDisplayFormatColumnsWrite(draftColumns, sortSource);
      const saved = await updateDisplayFormat(writeKey, {
        ...displayFormatWriteBaseMeta(detail, writeKey),
        ...columnsWrite.payload,
      });
      setDetail(saved);
      const cols = reindexColumns(normalizeColumns(saved.columns));
      setDraftColumns(cols);
      if (!usageDirtyBefore) {
        syncUsageDraftsFrom(saved);
      }
      setSortSource(
        defaultSortSource(cols, saved.sortedColumnNames || columnsWrite.defaultSource),
      );
      setNotice(DEV_MSG.DF_COLUMNS_SAVED);
      onColumnsSaved?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, columnsSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function handleToggleAllCommunities(checked: boolean): void {
    if (packaged || busy || isNew) {
      return;
    }
    if (checked) {
      setAllCommunities(true);
      setSelectedCommunityKeys(new Set());
      return;
    }
    setAllCommunities(false);
  }

  function handleToggleCommunity(community: CommunitySummary, checked: boolean): void {
    if (packaged || busy || isNew) {
      return;
    }
    const key = communityWireKey(community);
    if (!key) {
      return;
    }
    setSelectedCommunityKeys((prev) => {
      const next = new Set(prev);
      if (checked) {
        next.add(key);
      } else {
        next.delete(key);
      }
      if (next.size === 0) {
        setAllCommunities(true);
        return next;
      }
      setAllCommunities(false);
      return next;
    });
  }

  async function handleSaveCommunities(): Promise<void> {
    if (
      !canSaveCommunities ||
      inflight.current ||
      descriptionInflight.current ||
      labelInflight.current ||
      packaged ||
      !writeKey
    ) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateDisplayFormat(writeKey, {
        name: detail?.name || detail?.internalName || writeKey,
        label: detail?.label || detail?.displayName,
        displayName: detail?.displayName || detail?.label,
        description: detail?.description,
        allowedCommunities: toAllowedCommunitiesWriteBody(
          allCommunities,
          communityCatalog,
          selectedCommunityKeys,
        ),
      });
      setDetail(saved);
      const communities = normalizeAllowedCommunities(saved.allowedCommunities);
      setLoadedCommunityMap(communities);
      setAllCommunities(isAllCommunities(communities));
      setSelectedCommunityKeys(selectedKeysFromMap(communities, communityCatalog));
      setNotice(DEV_MSG.DF_COMMUNITIES_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, communitiesSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function propertiesSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 400) return DEV_MSG.DF_PROPS_INVALID;
    if (isApiError(err) && err.status === 403) return DEV_MSG.DF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
    if (isApiError(err) && err.status === 409) return DEV_MSG.DF_SAVE_ERROR;
    return DEV_MSG.DF_PROPS_SAVE_ERROR;
  }

  function handlePropertyNameChange(index: number, value: string): void {
    if (packaged || busy || fieldsLocked) {
      return;
    }
    setDraftProperties((prev) =>
      prev.map((row, i) => (i === index ? { ...row, propertyName: value } : row)),
    );
  }

  function handlePropertyValueChange(index: number, value: string): void {
    if (packaged || busy || fieldsLocked) {
      return;
    }
    setDraftProperties((prev) =>
      prev.map((row, i) =>
        i === index ? { ...row, propertyValue: value, propertyValues: undefined } : row,
      ),
    );
  }

  function handleAddProperty(): void {
    if (packaged || busy || fieldsLocked) {
      return;
    }
    setDraftProperties((prev) => [...prev, { propertyName: "", propertyValue: "" }]);
  }

  function handleRemoveProperty(index: number): void {
    if (packaged || busy || fieldsLocked) {
      return;
    }
    setDraftProperties((prev) => prev.filter((_, i) => i !== index));
  }

  async function handleSaveProperties(): Promise<void> {
    if (
      !canSaveProperties ||
      inflight.current ||
      descriptionInflight.current ||
      labelInflight.current ||
      packaged ||
      !writeKey
    ) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await updateDisplayFormat(writeKey, {
        ...displayFormatWriteBaseMeta(detail, writeKey),
        ...prepareDisplayFormatPropertiesWrite(draftProperties),
      });
      setDetail(saved);
      setDraftProperties(editableDisplayFormatProperties(saved.properties));
      setNotice(DEV_MSG.DF_PROPS_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, propertiesSaveFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const title = isNew
    ? DEV_MSG.DF_NEW
    : detail?.label || detail?.displayName || detail?.name || idOrName || DEV_MSG.DF_EDIT;
  const dfHeader = (
    <header style={{ marginBottom: "16px" }}>
      {!isNew && detail?.description && !dirty ? (
        <p style={{ marginTop: "8px", color: catalogColors.muted }}>{detail.description}</p>
      ) : null}
      {!isNew && detail ? (
        <dl style={metaGrid}>
          <dt>{DEV_MSG.DF_COL_GUID}</dt>
          <dd
            style={{ margin: 0, ...monoCell }}
            data-testid="developer-df-detail-guid"
          >
            {objectGuid || "—"}
          </dd>
          <dt>{DEV_MSG.DF_COL_USAGE}</dt>
          <dd style={{ margin: 0 }}>
            {[
              detail.validForFolder ? DEV_MSG.DF_USAGE_FOLDER : null,
              detail.validForViewsAndSearches ? DEV_MSG.DF_USAGE_VIEWS : null,
              detail.validForRelatedContent ? DEV_MSG.DF_USAGE_RELATED : null,
            ]
              .filter(Boolean)
              .join(", ") || "—"}
          </dd>
        </dl>
      ) : null}
    </header>
  );
  const propertiesSection = (
    <section
      data-testid="developer-df-properties"
      aria-label={DEV_MSG.DF_PROPS}
      style={{ marginBottom: "16px" }}
    >
      <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.DF_PROPS}</h3>
      <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
        {DEV_MSG.DF_PROPS_HINT}
      </p>
      {draftProperties.length === 0 ? (
        <p
          style={{ color: catalogColors.empty, fontSize: "0.9rem" }}
          data-testid="developer-df-properties-empty"
        >
          {DEV_MSG.DF_PROPS_EMPTY}
        </p>
      ) : packaged ? (
        draftProperties.map((row, i) => (
          <p
            key={`prop-${i}`}
            data-testid={`developer-df-property-row-${i}`}
            data-df-property-name={row.propertyName || ""}
            style={{ marginTop: 0, fontSize: "0.9rem" }}
          >
            {row.propertyName}: {displayFormatPropertyValueText(row)}
          </p>
        ))
      ) : (
        draftProperties.map((row, i) => (
          <div
            key={`prop-${i}`}
            data-testid={`developer-df-property-row-${i}`}
            data-df-property-name={row.propertyName || ""}
            style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "8px" }}
          >
            <input
              type="text"
              data-testid={`developer-df-property-name-${i}`}
              aria-label={DEV_MSG.DF_PROP_NAME}
              style={{ ...inputStyle, marginBottom: 0 }}
              value={row.propertyName || ""}
              disabled={busy || fieldsLocked}
              autoComplete="off"
              onChange={(e) => handlePropertyNameChange(i, e.target.value)}
            />
            <input
              type="text"
              data-testid={`developer-df-property-value-${i}`}
              aria-label={DEV_MSG.DF_PROP_VALUE}
              style={{ ...inputStyle, marginBottom: 0 }}
              value={displayFormatPropertyValueText(row)}
              disabled={busy || fieldsLocked}
              autoComplete="off"
              onChange={(e) => handlePropertyValueChange(i, e.target.value)}
            />
            <button
              type="button"
              data-testid={`developer-df-property-remove-${i}`}
              aria-label={DEV_MSG.DF_PROPS_REMOVE}
              disabled={busy || fieldsLocked}
              onClick={() => handleRemoveProperty(i)}
              style={actionButton}
            >
              {DEV_MSG.DF_PROPS_REMOVE}
            </button>
          </div>
        ))
      )}
      {!packaged ? (
        <button
          type="button"
          data-testid="developer-df-property-add"
          aria-label={DEV_MSG.DF_PROPS_ADD}
          disabled={busy || fieldsLocked}
          onClick={handleAddProperty}
          style={actionButton}
        >
          {DEV_MSG.DF_PROPS_ADD}
        </button>
      ) : null}
      {!packaged && draftProperties.length > 0 && !propertiesValid ? (
        <div
          role="alert"
          data-testid="developer-df-properties-invalid"
          style={{ ...errorAlert, marginTop: "8px" }}
        >
          {DEV_MSG.DF_PROPS_INVALID}
        </div>
      ) : null}
      {!isNew && !packaged ? (
        <button
          type="button"
          data-testid="developer-df-properties-save"
          aria-label={DEV_MSG.DF_PROPS_SAVE}
          disabled={!canSaveProperties || fieldsLocked}
          onClick={() => void handleSaveProperties()}
          style={{
            display: "block",
            marginTop: "12px",
            padding: "8px 16px",
            background: canSaveProperties ? catalogColors.accent : catalogColors.disabled,
            color: "#fff",
            border: "none",
            borderRadius: "4px",
            cursor: canSaveProperties ? "pointer" : "not-allowed",
          }}
        >
          {DEV_MSG.DF_PROPS_SAVE}
        </button>
      ) : null}
    </section>
  );
  const identityFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="df-name">{DEV_MSG.DF_FORM_NAME}</label>
        <input
          id="df-name"
          data-testid="developer-df-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || busy}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        {!isNew ? (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.DF_NAME_READONLY}
          </span>
        ) : (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.DF_NAME_HINT}
          </span>
        )}
      </div>
      <div style={fieldStyle}>
        <label htmlFor="df-label">{DEV_MSG.DF_FORM_LABEL}</label>
        <input
          id="df-label"
          data-testid="developer-df-label"
          style={inputStyle}
          value={label}
          disabled={busy || fieldsLocked}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="df-desc">{DEV_MSG.DF_FORM_DESCRIPTION}</label>
        <input
          id="df-desc"
          data-testid="developer-df-description"
          style={inputStyle}
          value={description}
          disabled={busy || fieldsLocked}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      {propertiesSection}
    </>
  );
  const editOnlySections = (
    <>
      {!isNew &&
      detail &&
      !heldLock &&
      !busy &&
      !anyDirty &&
      !labelEditing &&
      !descriptionEditing &&
      !labelBusy &&
      !descriptionBusy ? (
        <DisplayFormatRenameSection
          name={writeKey}
          detailName={detail.name || detail.internalName || name}
          packaged={packaged}
          inflight={inflight}
          onRenamedSuccess={handleRenamedSuccess}
        />
      ) : null}
      {!isNew && detail ? (
        <section
          data-testid="developer-df-set-label"
          aria-label={DF_LABEL_MSG.ACTION}
          style={{ marginBottom: "16px" }}
        >
          <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DF_LABEL_MSG.ACTION}</h3>
          <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
            {DF_LABEL_MSG.HINT}
          </p>
          <p
            data-testid="developer-df-set-label-text"
            data-df-label={labelShown}
            style={{ marginTop: 0 }}
          >
            {labelShown}
          </p>
          {labelError ? (
            <div role="alert" data-testid="developer-df-set-label-error" style={errorAlert}>
              {labelError}
            </div>
          ) : null}
          {labelNotice ? (
            <div role="status" data-testid="developer-df-set-label-notice" style={{ color: "#276749" }}>
              {labelNotice}
            </div>
          ) : null}
          {labelEditing ? (
            <div data-testid="developer-df-set-label-editor">
              <label htmlFor="df-set-label-input">{DF_LABEL_MSG.FIELD}</label>
              <input
                id="df-set-label-input"
                data-testid="developer-df-set-label-input"
                style={inputStyle}
                value={labelDraft}
                disabled={labelBusy}
                autoFocus
                onChange={(e) => setLabelDraft(e.target.value)}
                onKeyDown={handleLabelKeyDown}
              />
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                <button
                  type="button"
                  data-testid="developer-df-set-label-save"
                  aria-label={DF_LABEL_MSG.SAVE}
                  disabled={labelBusy}
                  onClick={() => void handleLabelSave()}
                  style={{
                    padding: "8px 16px",
                    background: catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: labelBusy ? "wait" : "pointer",
                  }}
                >
                  {DF_LABEL_MSG.SAVE}
                </button>
                <button
                  type="button"
                  data-testid="developer-df-set-label-cancel"
                  disabled={labelBusy}
                  onClick={cancelLabelEdit}
                  style={{
                    padding: "8px 16px",
                    background: "transparent",
                    border: `1px solid ${catalogColors.softBorder}`,
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  {DEV_MSG.DF_CANCEL}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              ref={labelEditButtonRef}
              data-testid="developer-df-set-label-edit"
              aria-label={DF_LABEL_MSG.ACTION}
              disabled={busy || labelBusy || fieldsLocked}
              onClick={startLabelEdit}
              style={{
                padding: "4px 10px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: busy ? "wait" : "pointer",
              }}
            >
              {DF_LABEL_MSG.ACTION}
            </button>
          )}
        </section>
      ) : null}

      {!isNew && detail ? (
        <section
          data-testid="developer-df-set-description"
          aria-label={DF_DESC_MSG.ACTION}
          style={{ marginBottom: "16px" }}
        >
          <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DF_DESC_MSG.ACTION}</h3>
          <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
            {DF_DESC_MSG.HINT}
          </p>
          <p
            data-testid="developer-df-set-description-text"
            data-df-description={descriptionShown}
            style={{ marginTop: 0 }}
          >
            {descriptionShown}
          </p>
          {descriptionError ? (
            <div
              role="alert"
              data-testid="developer-df-set-description-error"
              style={errorAlert}
            >
              {descriptionError}
            </div>
          ) : null}
          {descriptionNotice ? (
            <div
              role="status"
              data-testid="developer-df-set-description-notice"
              style={{ color: "#276749" }}
            >
              {descriptionNotice}
            </div>
          ) : null}
          {descriptionEditing ? (
            <div data-testid="developer-df-set-description-editor">
              <label htmlFor="df-set-description-input">{DF_DESC_MSG.FIELD}</label>
              <input
                id="df-set-description-input"
                data-testid="developer-df-set-description-input"
                style={inputStyle}
                value={descriptionDraft}
                disabled={descriptionBusy}
                autoFocus
                onChange={(e) => setDescriptionDraft(e.target.value)}
                onKeyDown={handleDescriptionKeyDown}
              />
              <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                <button
                  type="button"
                  data-testid="developer-df-set-description-save"
                  aria-label={DF_DESC_MSG.SAVE}
                  disabled={descriptionBusy}
                  onClick={() => void handleDescriptionSave()}
                  style={{
                    padding: "8px 16px",
                    background: catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: descriptionBusy ? "wait" : "pointer",
                  }}
                >
                  {DF_DESC_MSG.SAVE}
                </button>
                <button
                  type="button"
                  data-testid="developer-df-set-description-cancel"
                  disabled={descriptionBusy}
                  onClick={cancelDescriptionEdit}
                  style={{
                    padding: "8px 16px",
                    background: "transparent",
                    border: `1px solid ${catalogColors.softBorder}`,
                    borderRadius: "4px",
                    cursor: "pointer",
                  }}
                >
                  {DEV_MSG.DF_CANCEL}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              ref={descriptionEditButtonRef}
              data-testid="developer-df-set-description-edit"
              aria-label={DF_DESC_MSG.ACTION}
              disabled={busy || descriptionBusy || fieldsLocked}
              onClick={startDescriptionEdit}
              style={{
                padding: "4px 10px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: busy ? "wait" : "pointer",
              }}
            >
              {DF_DESC_MSG.ACTION}
            </button>
          )}
        </section>
      ) : null}

      {!isNew && detail ? (
        <section
          data-testid="developer-df-usage-flags"
          aria-label={DEV_MSG.DF_USAGE_TITLE}
          style={{ marginBottom: "16px" }}
        >
          <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.DF_USAGE_TITLE}</h3>
          <p style={{ color: catalogColors.muted, marginTop: 0, fontSize: "0.9rem" }}>
            {DEV_MSG.DF_USAGE_HINT}
          </p>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
            <input
              type="checkbox"
              data-testid="developer-df-usage-folder"
              aria-label={DEV_MSG.DF_USAGE_FOLDER}
              checked={draftValidForFolder}
              disabled={busy || fieldsLocked}
              onChange={(e) => setDraftValidForFolder(e.target.checked)}
            />
            {DEV_MSG.DF_USAGE_FOLDER}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "6px" }}>
            <input
              type="checkbox"
              data-testid="developer-df-usage-views"
              aria-label={DEV_MSG.DF_USAGE_VIEWS}
              checked={draftValidForViewsAndSearches}
              disabled={busy || fieldsLocked}
              onChange={(e) => setDraftValidForViewsAndSearches(e.target.checked)}
            />
            {DEV_MSG.DF_USAGE_VIEWS}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              type="checkbox"
              data-testid="developer-df-usage-related"
              aria-label={DEV_MSG.DF_USAGE_RELATED}
              checked={draftValidForRelatedContent}
              disabled={busy || fieldsLocked}
              onChange={(e) => setDraftValidForRelatedContent(e.target.checked)}
            />
            {DEV_MSG.DF_USAGE_RELATED}
          </label>
          {shouldShowInvalidFolderWarning(
            draftValidForFolder,
            detail.invalidFolderFieldNames,
          ) ? (
            <div
              role="alert"
              data-testid="developer-df-invalid-folder-warning"
              style={{
                marginTop: "8px",
                padding: "8px",
                border: "1px solid #d69e2e",
                borderRadius: "4px",
                background: "#fef9e7",
                color: "#744210",
                fontSize: "0.9rem",
              }}
            >
              {DEV_MSG.DF_INVALID_FOLDER_WARNING}{" "}
              <span data-testid="developer-df-invalid-folder-names">
                {parseInvalidFolderFieldNames(detail.invalidFolderFieldNames).join(", ")}
              </span>
            </div>
          ) : null}
        </section>
      ) : null}
    </>
  );
  const saveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-df-save"
        aria-label={DEV_MSG.DF_SAVE}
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
        {DEV_MSG.DF_SAVE}
      </button>
      <button
        type="button"
        data-testid="developer-df-cancel"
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
        {DEV_MSG.DF_CANCEL}
      </button>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-df-delete"
          aria-label={DEV_MSG.DF_DELETE}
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
          {DEV_MSG.DF_DELETE}
        </button>
      ) : null}
    </div>
  );
  const columnsSection = (
    <section data-testid="developer-df-columns">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.DF_COLUMNS}</h3>
      <p
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        data-testid={packaged ? "developer-df-columns-readonly" : undefined}
      >
        {packaged ? DEV_MSG.DF_COLUMNS_READONLY : DEV_MSG.DF_COLUMNS_HINT}
      </p>
      {columns.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid="developer-df-columns-empty">
          {DEV_MSG.DF_NONE}
        </p>
      ) : (
        <SimpleCatalogTable
          tableTestId="developer-df-columns-table"
          rowTestId="developer-df-column-row"
          columns={[
            DEV_MSG.DF_COL_POS,
            DEV_MSG.DF_COL_SOURCE,
            DEV_MSG.DF_COL_COL_LABEL,
            DEV_MSG.DF_COL_RENDER,
            DEV_MSG.DF_COL_DATATYPE,
            DEV_MSG.DF_COL_WIDTH,
            DEV_MSG.DF_COL_CATEGORIZED,
            DEV_MSG.DF_COL_SORT,
            DEV_MSG.DF_COL_SORT_DIR,
            ...(packaged ? [] : [DEV_MSG.DF_COL_ACTIONS]),
          ]}
          rows={columns.map((c, i) => ({
            key: `${c.source ?? "col"}-${c.position ?? i}-${i}`,
            dataAttrs: { "data-df-column-source": c.source || "" },
            cells: [
              c.position != null ? String(c.position) : "—",
              <span key="source" style={{ fontFamily: "monospace" }}>
                {c.source || "—"}
              </span>,
              packaged ? (
                c.displayName || "—"
              ) : (
                <input
                  key="label"
                  type="text"
                  data-testid={`developer-df-column-label-${i}`}
                  aria-label={DEV_MSG.DF_COL_COL_LABEL}
                  style={inputStyle}
                  value={c.displayName || ""}
                  disabled={busy || fieldsLocked}
                  onChange={(e) =>
                    handleColumnPropertyChange(i, { displayName: e.target.value })
                  }
                />
              ),
              packaged ? (
                c.renderType || "—"
              ) : (
                <select
                  key="render"
                  data-testid={`developer-df-column-render-${i}`}
                  aria-label={DEV_MSG.DF_COL_RENDER}
                  style={inputStyle}
                  value={normalizeColumnRenderType(c.renderType)}
                  disabled={busy || fieldsLocked}
                  onChange={(e) =>
                    handleColumnPropertyChange(i, {
                      renderType: e.target.value,
                      ...dataTypeFlags(e.target.value),
                    })
                  }
                >
                  {DISPLAY_FORMAT_RENDER_TYPES.map((renderType) => (
                    <option key={renderType} value={renderType}>
                      {renderType === "Text"
                        ? DEV_MSG.DF_RENDER_TEXT
                        : renderType === "Number"
                          ? DEV_MSG.DF_RENDER_NUMBER
                          : renderType === "Date"
                            ? DEV_MSG.DF_RENDER_DATE
                            : DEV_MSG.DF_RENDER_IMAGE}
                    </option>
                  ))}
                </select>
              ),
              <span key="datatype" data-testid={`developer-df-column-datatype-${i}`}>
                {columnDataType(c) === "Text"
                  ? DEV_MSG.DF_RENDER_TEXT
                  : columnDataType(c) === "Number"
                    ? DEV_MSG.DF_RENDER_NUMBER
                    : columnDataType(c) === "Date"
                      ? DEV_MSG.DF_RENDER_DATE
                      : DEV_MSG.DF_RENDER_IMAGE}
              </span>,
              packaged ? (
                c.width != null && c.width > 0 ? (
                  String(c.width)
                ) : (
                  "—"
                )
              ) : (
                <input
                  key="width"
                  type="number"
                  min={0}
                  inputMode="numeric"
                  data-testid={`developer-df-column-width-${i}`}
                  aria-label={DEV_MSG.DF_COL_WIDTH}
                  style={{ ...inputStyle, width: "84px" }}
                  value={c.width != null && c.width > 0 ? String(c.width) : ""}
                  disabled={busy || fieldsLocked}
                  onChange={(e) =>
                    handleColumnPropertyChange(i, {
                      width: parseColumnWidth(e.target.value),
                    })
                  }
                />
              ),
              packaged ? (
                columnGroupingType(c) === GROUPING_CATEGORY ? (
                  DEV_MSG.DF_GROUP_CATEGORIZED
                ) : (
                  DEV_MSG.DF_GROUP_FLAT
                )
              ) : (
                <select
                  key="categorized"
                  data-testid={`developer-df-column-categorized-${i}`}
                  aria-label={DEV_MSG.DF_COL_CATEGORIZED}
                  style={inputStyle}
                  value={String(columnGroupingType(c))}
                  disabled={busy || fieldsLocked}
                  onChange={(e) => {
                    const groupingType =
                      e.target.value === String(GROUPING_CATEGORY)
                        ? GROUPING_CATEGORY
                        : GROUPING_FLAT;
                    handleColumnPropertyChange(i, {
                      groupingType,
                      categorized: groupingType === GROUPING_CATEGORY,
                    });
                  }}
                >
                  <option value={String(GROUPING_FLAT)}>{DEV_MSG.DF_GROUP_FLAT}</option>
                  <option value={String(GROUPING_CATEGORY)}>
                    {DEV_MSG.DF_GROUP_CATEGORIZED}
                  </option>
                </select>
              ),
              packaged ? (
                columnSourceKey(c.source) === columnSourceKey(sortSource) ? (
                  <span key="sort" data-testid={`developer-df-column-sort-readonly-${i}`}>
                    {DEV_MSG.DF_SORT_DEFAULT}
                  </span>
                ) : (
                  "—"
                )
              ) : (
                <label key="sort" style={{ display: "flex", alignItems: "center", gap: "4px" }}>
                  <input
                    type="radio"
                    name="developer-df-default-sort"
                    data-testid={`developer-df-column-sort-${i}`}
                    aria-label={DEV_MSG.DF_SORT_DEFAULT}
                    checked={columnSourceKey(c.source) === columnSourceKey(sortSource)}
                    disabled={busy || fieldsLocked || !c.source}
                    onChange={() => handleSetDefaultSort(c.source || "")}
                  />
                  {DEV_MSG.DF_SORT_DEFAULT}
                </label>
              ),
              packaged ? (
                <span key="sort-dir" data-testid={`developer-df-column-sort-dir-readonly-${i}`}>
                  {isColumnAscendingSort(c) ? DEV_MSG.DF_SORT_ASC : DEV_MSG.DF_SORT_DESC}
                </span>
              ) : (
                <select
                  key="sort-dir"
                  data-testid={`developer-df-column-sort-dir-${i}`}
                  aria-label={DEV_MSG.DF_COL_SORT_DIR}
                  style={inputStyle}
                  value={isColumnAscendingSort(c) ? "asc" : "desc"}
                  disabled={busy || fieldsLocked}
                  onChange={(e) =>
                    handleSetSortDirection(c.source || "", e.target.value === "asc")
                  }
                >
                  <option value="asc">{DEV_MSG.DF_SORT_ASC}</option>
                  <option value="desc">{DEV_MSG.DF_SORT_DESC}</option>
                </select>
              ),
              ...(packaged
                ? []
                : [
                    <div
                      key="actions"
                      style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}
                    >
                      <button
                        type="button"
                        data-testid={`developer-df-column-up-${i}`}
                        aria-label={DEV_MSG.DF_COLUMNS_MOVE_UP}
                        disabled={busy || fieldsLocked || i === 0}
                        onClick={() =>
                          setDraftColumns(moveDisplayFormatColumn(draftColumns, i, -1))
                        }
                        style={actionButton}
                      >
                        {DEV_MSG.DF_COLUMNS_MOVE_UP}
                      </button>
                      <button
                        type="button"
                        data-testid={`developer-df-column-down-${i}`}
                        aria-label={DEV_MSG.DF_COLUMNS_MOVE_DOWN}
                        disabled={busy || fieldsLocked || i === columns.length - 1}
                        onClick={() =>
                          setDraftColumns(moveDisplayFormatColumn(draftColumns, i, 1))
                        }
                        style={actionButton}
                      >
                        {DEV_MSG.DF_COLUMNS_MOVE_DOWN}
                      </button>
                      <button
                        type="button"
                        data-testid={`developer-df-column-remove-${i}`}
                        aria-label={DEV_MSG.DF_COLUMNS_REMOVE}
                        disabled={busy || fieldsLocked || isSysTitleColumn(c)}
                        onClick={() => handleRemoveColumn(i)}
                        style={actionButton}
                      >
                        {DEV_MSG.DF_COLUMNS_REMOVE}
                      </button>
                    </div>,
                  ]),
            ],
          }))}
        />
      )}

      {!packaged ? (
        <div
          style={{
            marginTop: "12px",
            display: "flex",
            gap: "8px",
            flexWrap: "wrap",
            alignItems: "flex-end",
          }}
          data-testid="developer-df-column-editor"
        >
          <FieldSourcePicker
            selectId="df-column-source"
            selectTestId="developer-df-column-source"
            addTestId="developer-df-column-add"
            pickerLabel={DEV_MSG.DF_COLUMNS_SOURCE_PICKER}
            addLabel={DEV_MSG.DF_COLUMNS_ADD}
            noneLabel={DEV_MSG.DF_NONE}
            options={availableFields}
            value={addSource}
            busy={busy || fieldsLocked}
            canAdd={isValidColumnSource(addSource)}
            onChange={setAddSource}
            onAdd={handleAddColumn}
          />
          {!isNew ? (
          <button
            type="button"
            data-testid="developer-df-columns-save"
            aria-label={DEV_MSG.DF_COLUMNS_SAVE}
            disabled={!canSaveColumns || fieldsLocked}
            onClick={() => void handleSaveColumns()}
            style={{
              padding: "8px 16px",
              background: canSaveColumns ? catalogColors.accent : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: canSaveColumns ? "pointer" : "not-allowed",
            }}
          >
            {busy ? DEV_MSG.DF_COLUMNS_SAVING : DEV_MSG.DF_COLUMNS_SAVE}
          </button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
  const communitySection = (
    <>
    {detail ? (
    <>
    <section style={{ marginTop: "16px" }} data-testid="developer-df-communities">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.DF_COMMUNITIES}</h3>
      <p
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        data-testid={packaged ? "developer-df-communities-readonly" : undefined}
      >
        {packaged ? DEV_MSG.DF_COMMUNITIES_READONLY : DEV_MSG.DF_COMMUNITIES_HINT}
      </p>
      {packaged ? (
        <p style={{ fontSize: "0.9rem" }} data-testid="developer-df-communities-all-label">
          {DEV_MSG.DF_COMMUNITIES_ALL}
        </p>
      ) : (
        <div data-testid="developer-df-community-editor">
          <label
            style={{ display: "flex", alignItems: "center", gap: "8px", marginBottom: "8px" }}
          >
            <input
              type="checkbox"
              data-testid="developer-df-communities-all"
              checked={allCommunities}
              disabled={busy || fieldsLocked}
              onChange={(e) => handleToggleAllCommunities(e.target.checked)}
            />
            {DEV_MSG.DF_COMMUNITIES_ALL}
          </label>
          <DeveloperSlushBucket
            testIdPrefix="developer-df-comm-slush"
            items={communityCatalog.map((c, i) => {
              const key = communityWireKey(c) || `comm-${i}`;
              const checked =
                !allCommunities &&
                [...selectedCommunityKeys].some(
                  (k) => k === key || k === c.name || (c.id != null && k === String(c.id)),
                );
              return {
                key,
                label: c.label || c.name || key,
                subtitle: c.name || undefined,
                selected: checked,
                checkboxTestId: `developer-df-community-${c.name || key}`,
                checkboxAriaLabel: c.label || c.name || key,
                dataAttributes: { "data-community-key": key },
              };
            })}
            disabled={busy || fieldsLocked || allCommunities}
            onToggle={(key, nextSelected) => {
              const idx = communityCatalog.findIndex(
                (c, i) => (communityWireKey(c) || `comm-${i}`) === key,
              );
              if (idx >= 0) {
                handleToggleCommunity(communityCatalog[idx], nextSelected);
              }
            }}
            onToggleMany={(keys, nextSelected) => {
              for (const k of keys) {
                const idx = communityCatalog.findIndex(
                  (c, i) => (communityWireKey(c) || `comm-${i}`) === k,
                );
                if (idx >= 0) {
                  handleToggleCommunity(communityCatalog[idx], nextSelected);
                }
              }
            }}
          />
          <button
            type="button"
            data-testid="developer-df-communities-save"
            aria-label={DEV_MSG.DF_COMMUNITIES_SAVE}
            disabled={!canSaveCommunities || fieldsLocked}
            onClick={() => void handleSaveCommunities()}
            style={{
              marginTop: "12px",
              padding: "8px 16px",
              background: canSaveCommunities ? catalogColors.accent : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: "4px",
              cursor: canSaveCommunities ? "pointer" : "not-allowed",
            }}
          >
            {busy ? DEV_MSG.DF_COMMUNITIES_SAVING : DEV_MSG.DF_COMMUNITIES_SAVE}
          </button>
        </div>
      )}
    </section>
    </>
    ) : null}
    </>
  );

  useDeveloperDetailActive(true);

  useEffect(() => {
    setActiveTab("general");
  }, [idOrName]);

  if (isNew) {
    return (
      <div data-testid="developer-df-detail">
        {error ? (
          <div role="alert" data-testid="developer-df-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div data-testid="developer-df-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}
            <DeveloperCreateWizardShell
              testIdPrefix="developer-df-create"
              title={DEV_MSG.DF_NEW}
              titleTestId="developer-df-detail-title"
              exitLabel={DEV_MSG.DF_BACK}
              exitTestId="developer-df-back"
              exitAriaLabel={DEV_MSG.DF_BACK}
              onExit={onBack}
              steps={DF_CREATE_STEPS}
              stepIndex={createStep}
              onStepChange={setCreateStep}
              canAdvance={canAdvanceCreate}
              busy={busy}
            >
              {createStep === 0 ? (
                identityFields
              ) : (
                <>
                  {columnsSection}
                  {saveRow}
                </>
              )}
            </DeveloperCreateWizardShell>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.DF_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      </div>
    );
  }

  const dfBanners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-df-detail-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div data-testid="developer-df-editor-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
    </>
  );

  const dfTabs: DeveloperObjectTab[] = !loading && detail
    ? [
        {
          id: "general",
          label: DEV_MSG.DF_TAB_GENERAL,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                {dfHeader}
                {identityFields}
                {editOnlySections}
              </div>
            </div>
          ),
        },
        {
          id: "columns",
          label: DEV_MSG.DF_TAB_COLUMNS,
          count: draftColumns.length,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
              {columnsSection}
            </div>
          ),
        },
        {
          id: "communities",
          label: DEV_MSG.DF_TAB_COMMUNITIES,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
              {communitySection}
            </div>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.DF_TAB_SECURITY,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
    <ObjectAclSection
      objectGuid={objectGuid}
      objectKind="display-format"
      testIdPrefix="developer-df-acl"
    />
            </div>
          ),
        },
      ]
    : [];

  const deleteExtra =
    !isNew && !loading && detail != null && writeKey ? (
      <>
        <button
          type="button"
          data-testid="developer-df-copy-action"
          aria-label={DEV_MSG.DF_COPY}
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
          }}
        >
          {DEV_MSG.DF_COPY}
        </button>
        <button
          type="button"
          data-testid="developer-df-delete"
          aria-label={DEV_MSG.DF_DELETE}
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
          {DEV_MSG.DF_DELETE}
        </button>
      </>
    ) : null;

  const lockToolbar =
    !loading && detail ? (
      <DeveloperLockToolbar
        prefix="developer-df"
        toolbarLabel={DEV_MSG.DF_LOCK_TOOLBAR}
        locked={heldLock}
        lockInfo={lockInfo}
        conflict={lockConflict}
        busy={busy}
        dirty={
          anyDirty &&
          communitiesValid &&
          propertyWriteValid &&
          !labelEditing &&
          !descriptionEditing &&
          isDisplayFormatWriteReady({ isNew: false, name })
        }
        canEdit={detail != null && !packaged}
        onEdit={handleEdit}
        onSave={() => void handleSave()}
        onCancel={handleCancelEdit}
        onRetry={handleEdit}
        extra={deleteExtra}
      />
    ) : undefined;

  return (
    <DeveloperObjectEditor
      testId="developer-df-detail"
      testIdPrefix="developer-df"
      backLabel={DEV_MSG.DF_BACK}
      backTestId="developer-df-back"
      onBack={onBack}
      toolbar={lockToolbar}
      title={!loading && detail ? title : undefined}
      titleTestId={!loading && detail ? "developer-df-detail-title" : undefined}
      banners={dfBanners}
      loading={
        loading || !detail ? (
          loading ? (
            <div data-testid="developer-df-detail-loading">{DEV_MSG.DF_DETAIL_LOADING}</div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={dfTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.DF_TABS_LABEL}
      extra={
        <>
          <CatalogConfirmDialog
            open={confirmOpen}
            busy={busy}
            message={DEV_MSG.DF_DELETE_CONFIRM}
            onCancel={() => setConfirmOpen(false)}
            onConfirm={() => void handleDelete()}
          />
          {copyOpen ? (
            <DeveloperNameCopyDialog
              testIdPrefix="developer-df-copy"
              title={DEV_MSG.DF_COPY_TITLE}
              hint={DEV_MSG.DF_COPY_HINT}
              scope={DEV_MSG.DF_COPY_SCOPE}
              sourceName={detail?.name || detail?.internalName || writeKey || ""}
              nameLabel={DEV_MSG.DF_COPY_NAME}
              nameHint={DEV_MSG.DF_NAME_HINT}
              confirmLabel={DEV_MSG.DF_COPY_CONFIRM}
              busyLabel={DEV_MSG.DF_COPYING}
              cancelLabel={DEV_MSG.DF_CANCEL}
              busy={copyBusy}
              error={copyError}
              isValidName={(n) =>
                isValidDisplayFormatName(n) &&
                n.length <= DISPLAY_FORMAT_NAME_MAX &&
                !isPackagedDisplayFormat(n)
              }
              onCancel={closeCopyDialog}
              onConfirm={(targetName) => void handleCopyDisplayFormat(targetName)}
            />
          ) : null}
        </>
      }
    />
  );
}
