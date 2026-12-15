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
import { detailSectionGroup } from "./catalogStyles";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { extractRestErrorMessage, isApiError } from "../api/client";
import {
  ACTION_MENU_HANDLERS,
  ACTION_MENU_PROP,
  ACTION_MENU_REFRESH_HINTS,
  ACTION_MENU_TYPE_ITEM,
  ACTION_MENU_TYPES,
  ACTION_MENU_VISIBILITY_ALIASES,
  actionMenuRowsEqual,
  copyActionMenu,
  createActionMenu,
  deleteActionMenu,
  extraActionMenuProperties,
  getActionMenuDetail,
  isActionMenuWriteReady,
  mergeActionMenuProperties,
  listActionMenus,
  normalizeActionMenuName,
  normalizeActionMenuParameters,
  normalizeUiContexts,
  normalizeVisibilityContexts,
  propertyValue,
  saveActionMenu,
  saveActionMenuChildren,
  withoutStaleActionMenuWriteGap,
  type ActionMenuWriteBody,
} from "../api/developer/actionMenusApi";
import { resolveActionMenuObjectGuid } from "../api/displayFormatGuid";
import type {
  ActionMenu,
  ActionMenuModeUIContext,
  ActionMenuParameter,
  ActionMenuProperty,
  ActionMenuVisibilityContext,
} from "../api/developer/types";
import {
  addActionMenuChild,
  catalogsNotInChildren,
  childrenOrderEqual,
  isActionMenuChildrenWritable,
  isKnownSystemActionMenuName,
  isRestUserActionMenu,
  moveActionMenuChild,
  removeActionMenuChild,
  toChildWriteBody,
  type ActionMenuChildRef,
} from "./actionMenuChildren";
import {
  catalogColors,
  backButton,
  errorAlert,
  metaGrid,
  monoCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { ActionMenuCopyDialog } from "./ActionMenuCopyDialog";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { ObjectAclSection } from "./ObjectAclSection";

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

/** Create-flow wizard steps: identity first, details + create last (#7641, parent #1690). */
const AM_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.AM_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.AM_WIZ_STEP_DETAILS },
];

const tabListStyle: React.CSSProperties = {
  display: "flex",
  flexWrap: "wrap",
  gap: "4px",
  borderBottom: `2px solid ${catalogColors.headerBorder}`,
  margin: "8px 0 16px",
};

function tabStyle(active: boolean): React.CSSProperties {
  return {
    background: "transparent",
    border: "none",
    borderBottom: active ? `2px solid ${catalogColors.accent}` : "2px solid transparent",
    marginBottom: "-2px",
    padding: "8px 12px",
    cursor: "pointer",
    color: active ? catalogColors.accent : catalogColors.text,
    font: "inherit",
  };
}

type AmTab = "usage" | "command" | "visibility";
const actionButton: React.CSSProperties = {
  padding: "4px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  background: catalogColors.surface,
  cursor: "pointer",
  font: "inherit",
};

function childrenFromDetail(detail: ActionMenu | null): ActionMenuChildRef[] {
  if (detail == null || !Array.isArray(detail.children)) {
    return [];
  }
  return detail.children.map((c) => {
    const row: ActionMenuChildRef = { name: (c.name || "").trim() };
    if (c.id != null && c.id > 0) {
      row.id = c.id;
    }
    if (c.guidString) {
      row.guidString = c.guidString;
    }
    return row;
  });
}
function typeFromDetail(detail: ActionMenu | null, fallback: string): string {
  if (detail?.menuType && detail.menuType.trim()) return detail.menuType.trim();
  return fallback;
}

function handlerFromDetail(detail: ActionMenu | null): string {
  const raw = (detail?.handler || "").trim().toUpperCase();
  return raw === "SERVER" ? "SERVER" : "CLIENT";
}

function applyLoaded(detail: ActionMenu, idOrName: string | null): {
  name: string;
  label: string;
  description: string;
  menuType: string;
  url: string;
  handler: string;
  accel: string;
  mnem: string;
  tooltip: string;
  icon: string;
  launch: string;
  multi: string;
  refresh: string;
  target: string;
  targetStyle: string;
  parameters: ActionMenuParameter[];
  extraProps: ActionMenuProperty[];
  visibility: ActionMenuVisibilityContext[];
  uiContexts: ActionMenuModeUIContext[];
} {
  const props = detail.properties || [];
  return {
    name: detail.name || idOrName || "",
    label: detail.label || "",
    description: detail.description || "",
    menuType: typeFromDetail(detail, ACTION_MENU_TYPE_ITEM),
    url: detail.url || "",
    handler: handlerFromDetail(detail),
    accel: propertyValue(props, ACTION_MENU_PROP.ACCEL),
    mnem: propertyValue(props, ACTION_MENU_PROP.MNEM),
    tooltip: propertyValue(props, ACTION_MENU_PROP.SHORT_DESC),
    icon: propertyValue(props, ACTION_MENU_PROP.ICON),
    launch: propertyValue(props, ACTION_MENU_PROP.LAUNCH),
    multi: propertyValue(props, ACTION_MENU_PROP.MULTI),
    refresh: propertyValue(props, ACTION_MENU_PROP.REFRESH),
    target: propertyValue(props, ACTION_MENU_PROP.TARGET),
    targetStyle: propertyValue(props, ACTION_MENU_PROP.TARGET_STYLE),
    parameters: normalizeActionMenuParameters(detail.parameters),
    extraProps: extraActionMenuProperties(props),
    visibility: normalizeVisibilityContexts(detail.visibilityContexts),
    uiContexts: normalizeUiContexts(detail.uiContexts),
  };
}

function trimmed(value: string | undefined | null): string {
  return (value || "").trim();
}

function hasText(value: string | undefined | null): boolean {
  return trimmed(value) !== "";
}

/** Non-blank parameters normalized for PUT (UI-03 command tab). */
function toParameterWriteRows(parameters: ActionMenuParameter[]): ActionMenuParameter[] {
  return parameters
    .filter((p) => hasText(p.name))
    .map((p) => ({
      name: trimmed(p.name),
      value: p.value || "",
      description: p.description || "",
    }));
}

/** Non-blank visibility contexts normalized for PUT (UI-03 visibility tab). */
function toVisibilityWriteRows(
  visibility: ActionMenuVisibilityContext[],
): ActionMenuVisibilityContext[] {
  return visibility
    .filter((row) => hasText(row.name) && hasText(row.value))
    .map((row) => ({
      name: trimmed(row.name),
      value: trimmed(row.value),
      description: row.description || "",
    }));
}

/** Non-blank mode/UI contexts normalized for PUT (UI-03 visibility tab). */
function toUiContextWriteRows(uiContexts: ActionMenuModeUIContext[]): ActionMenuModeUIContext[] {
  return uiContexts
    .filter((row) => hasText(row.modeId) && hasText(row.contextId))
    .map((row) => ({
      modeId: trimmed(row.modeId),
      contextId: trimmed(row.contextId),
      modeName: row.modeName || "",
      contextName: row.contextName || "",
      description: row.description || "",
    }));
}

/**
 * Partial-overlay guard: empty collections are not authoritative when GET
 * could not overlay design visibility/uiContexts — PUT must omit them.
 */
function overlayWriteRows<T>(rows: T[], overlayPartial: boolean): T[] | undefined {
  if (overlayPartial && rows.length === 0) {
    return undefined;
  }
  return rows;
}

export function ActionMenuDetailPanel({
  idOrName,
  catalogGuid,
  onBack,
  onSaved,
  onDeleted,
  onCopied,
}: {
  /** null = create mode */
  idOrName: string | null;
  /** GUID from catalog list row when detail wire omits stringValue (#3380). */
  catalogGuid?: string | null;
  onBack: () => void;
  onSaved?: (detail: ActionMenu) => void;
  onDeleted?: () => void;
  /** Called with the created user copy after POST /actions/{idOrName}/copy succeeds. */
  onCopied?: (copied: ActionMenu) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  /** Create-flow wizard step (0 = identity, 1 = details and create). */
  const [createStep, setCreateStep] = useState(0);
  const [detail, setDetail] = useState<ActionMenu | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [menuType, setMenuType] = useState(ACTION_MENU_TYPE_ITEM);
  const [url, setUrl] = useState("");
  const [handler, setHandler] = useState<string>("CLIENT");
  const [accel, setAccel] = useState("");
  const [mnem, setMnem] = useState("");
  const [tooltip, setTooltip] = useState("");
  const [icon, setIcon] = useState("");
  const [launch, setLaunch] = useState("");
  const [multi, setMulti] = useState("");
  const [refresh, setRefresh] = useState("");
  const [target, setTarget] = useState("");
  const [targetStyle, setTargetStyle] = useState("");
  const [parameters, setParameters] = useState<ActionMenuParameter[]>([]);
  const [extraProps, setExtraProps] = useState<ActionMenuProperty[]>([]);
  const [visibility, setVisibility] = useState<ActionMenuVisibilityContext[]>([]);
  const [uiContexts, setUiContexts] = useState<ActionMenuModeUIContext[]>([]);
  const [tab, setTab] = useState<AmTab>("usage");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [copyOpen, setCopyOpen] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);
  const [copyError, setCopyError] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<string>("general");
  const [loading, setLoading] = useState(idOrName != null);
  const [draftChildren, setDraftChildren] = useState<ActionMenuChildRef[]>([]);
  const [catalog, setCatalog] = useState<ActionMenu[]>([]);
  const [addChildName, setAddChildName] = useState("");
  const inflight = useRef(false);

  function hydrate(d: ActionMenu, key: string | null, preserveCollections = false): void {
    const loaded = applyLoaded(d, key);
    const keepCollections = preserveCollections || Boolean(d.partialOverlay);
    setName(loaded.name);
    setLabel(loaded.label);
    setDescription(loaded.description);
    setMenuType(loaded.menuType);
    setUrl(loaded.url);
    setHandler(loaded.handler);
    setAccel(loaded.accel);
    setMnem(loaded.mnem);
    setTooltip(loaded.tooltip);
    setIcon(loaded.icon);
    setLaunch(loaded.launch);
    setMulti(loaded.multi);
    setRefresh(loaded.refresh);
    setTarget(loaded.target);
    setTargetStyle(loaded.targetStyle);
    if (d.parameters != null && d.parameters.length > 0) {
      setParameters(loaded.parameters);
    } else if (d.parameters != null && d.parameters.length === 0 && !keepCollections) {
      setParameters([]);
    }
    setExtraProps(loaded.extraProps);
    if (d.visibilityContexts != null && d.visibilityContexts.length > 0) {
      setVisibility(loaded.visibility);
    } else if (
      d.visibilityContexts != null &&
      d.visibilityContexts.length === 0 &&
      !keepCollections
    ) {
      setVisibility([]);
    }
    if (d.uiContexts != null && d.uiContexts.length > 0) {
      setUiContexts(loaded.uiContexts);
    } else if (d.uiContexts != null && d.uiContexts.length === 0 && !keepCollections) {
      setUiContexts([]);
    }
  }

  useEffect(() => {
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    setCreatedKey(null);
    setConfirmOpen(false);
    setCopyOpen(false);
    setCopyError(null);
    if (idOrName == null) {
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setDraftChildren([]);
    setAddChildName("");
    setLoading(true);
    getActionMenuDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        hydrate(d, idOrName);
        setDraftChildren(childrenFromDetail(d));
        setAddChildName("");
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.AM_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const loaded = detail != null ? applyLoaded(detail, idOrName) : null;
  const loadedName = normalizeActionMenuName(detail?.name || idOrName || "");
  const dirty =
    isNew ||
    loaded == null ||
    normalizeActionMenuName(name) !== loadedName ||
    label !== loaded.label ||
    description !== loaded.description ||
    menuType !== loaded.menuType ||
    url !== loaded.url ||
    handler !== loaded.handler ||
    accel !== loaded.accel ||
    mnem !== loaded.mnem ||
    tooltip !== loaded.tooltip ||
    icon !== loaded.icon ||
    launch !== loaded.launch ||
    multi !== loaded.multi ||
    refresh !== loaded.refresh ||
    target !== loaded.target ||
    targetStyle !== loaded.targetStyle ||
    !actionMenuRowsEqual(parameters, loaded.parameters) ||
    !actionMenuRowsEqual(visibility, loaded.visibility) ||
    !actionMenuRowsEqual(uiContexts, loaded.uiContexts);
  const fieldsLocked = !isNew && !heldLock;
  const fieldDisabled = busy || fieldsLocked;
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness.
  const canAdvanceCreate =
    !busy && isActionMenuWriteReady({ isNew: true, name });
  const writeKey = createdKey || idOrName || normalizeActionMenuName(name);
  const objectGuid = resolveActionMenuObjectGuid(detail, catalogGuid);
  const restUser =
    isRestUserActionMenu(detail) ||
    createdKey != null ||
    (detail != null && !isKnownSystemActionMenuName(detail.name || writeKey));
  const childrenWritable = isActionMenuChildrenWritable({
    isNew,
    isRestUser: restUser,
    menuType: typeFromDetail(detail, menuType),
    url: detail?.url || "",
  });
  const loadedChildren = childrenFromDetail(detail);
  const children = childrenWritable ? draftChildren : loadedChildren;
  const childrenDirty = childrenWritable && !childrenOrderEqual(draftChildren, loadedChildren);
  const anyDirty = dirty || childrenDirty;
  const canSave = !busy && (isNew ? dirty : anyDirty) && (isNew || heldLock) && isActionMenuWriteReady({ isNew, name });
  const canSaveChildren = !fieldDisabled && childrenDirty && Boolean(writeKey);
  const availableChildren = catalogsNotInChildren(catalog, draftChildren, {
    name: writeKey,
    id: detail?.id,
    guidString: objectGuid,
  });

  useEffect(() => {
    if (isNew) {
      return;
    }
    let cancelled = false;
    listActionMenus()
      .then((rows) => {
        if (!cancelled) setCatalog(rows);
      })
      .catch(() => {
        if (!cancelled) setCatalog([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, idOrName, createdKey]);

  function identityBody(): ActionMenuWriteBody {
    const body: ActionMenuWriteBody = {
      name: isNew ? normalizeActionMenuName(name) : detail?.name || normalizeActionMenuName(name),
      label,
      description,
      menuType,
    };
    if (url.trim()) {
      body.url = url.trim();
    }
    return body;
  }

  function ui03Body(): ActionMenuWriteBody {
    const body = identityBody();
    body.handler = handler;
    body.url = url.trim();
    const overlayPartial = Boolean(detail?.partialOverlay);
    const paramRows = overlayWriteRows(toParameterWriteRows(parameters), overlayPartial);
    if (paramRows !== undefined) {
      body.parameters = paramRows;
    }
    body.properties = mergeActionMenuProperties(extraProps, {
      [ACTION_MENU_PROP.ACCEL]: accel,
      [ACTION_MENU_PROP.MNEM]: mnem,
      [ACTION_MENU_PROP.SHORT_DESC]: tooltip,
      [ACTION_MENU_PROP.ICON]: icon,
      [ACTION_MENU_PROP.LAUNCH]: launch,
      [ACTION_MENU_PROP.MULTI]: multi,
      [ACTION_MENU_PROP.REFRESH]: refresh,
      [ACTION_MENU_PROP.TARGET]: target,
      [ACTION_MENU_PROP.TARGET_STYLE]: targetStyle,
    });
    const visRows = overlayWriteRows(toVisibilityWriteRows(visibility), overlayPartial);
    if (visRows !== undefined) {
      body.visibilityContexts = visRows;
    }
    const uiRows = overlayWriteRows(toUiContextWriteRows(uiContexts), overlayPartial);
    if (uiRows !== undefined) {
      body.uiContexts = uiRows;
    }
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) {
      const fromBody = extractRestErrorMessage(err.body);
      if (fromBody) return fromBody;
      return isNew ? DEV_MSG.AM_DUPLICATE : DEV_MSG.AM_SYSTEM;
    }
    if (isApiError(err) && err.status === 400) {
      if (isNew) return DEV_MSG.AM_INVALID_NAME;
      const fromBody = extractRestErrorMessage(err.body);
      return fromBody || DEV_MSG.AM_SAVE_ERROR;
    }
    if (isApiError(err) && err.status === 403) return DEV_MSG.AM_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.AM_NOT_FOUND;
    return DEV_MSG.AM_SAVE_ERROR;
  }

  function handleEdit(): void {
    if (isNew || detail == null || busy || inflight.current) return;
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
      hydrate(detail, detail.name || name, false);
      if (loaded) {
        setParameters(loaded.parameters);
        setVisibility(loaded.visibility);
        setUiContexts(loaded.uiContexts);
      }
      setDraftChildren(childrenFromDetail(detail));
    }
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

function resolvePersistKey(saved: ActionMenu, persistedName: string): string {
  if (saved.id != null && saved.id > 0) return String(saved.id);
  return resolveActionMenuObjectGuid(saved) || persistedName;
}

function hasFollowUpUi03(
  followUp: ActionMenuWriteBody,
  textFields: readonly string[],
): boolean {
  return (
    followUp.handler === "SERVER" ||
    (followUp.parameters?.length ?? 0) > 0 ||
    (followUp.visibilityContexts?.length ?? 0) > 0 ||
    (followUp.uiContexts?.length ?? 0) > 0 ||
    textFields.some((v) => v.trim() !== "")
  );
}

  async function saveExistingActionMenu(): Promise<ActionMenu | null> {
    let propsSaved: ActionMenu | null = null;
    let saved: ActionMenu | null = null;
    if (dirty) {
      propsSaved = await saveActionMenu(writeKey, ui03Body());
      saved = propsSaved;
    }
    if (!childrenDirty) return saved;
    try {
      return await saveActionMenuChildren(writeKey, toChildWriteBody(draftChildren));
    } catch (childErr: unknown) {
      if (propsSaved) {
        const propsPersistedName = (propsSaved.name || "").trim() || name;
        setDetail(propsSaved);
        hydrate(propsSaved, propsPersistedName, true);
        onSaved?.(propsSaved);
        setNotice(DEV_MSG.AM_PARTIAL_PROPS_SAVED);
      }
      throw childErr;
    }
  }

  async function saveFollowUpWithRollback(
    persistKey: string,
    followUp: ActionMenuWriteBody,
  ): Promise<ActionMenu> {
    try {
      return await saveActionMenu(persistKey, followUp);
    } catch (followUpErr: unknown) {
      try {
        await deleteActionMenu(persistKey);
      } catch (rollbackErr: unknown) {
        console.error("Action menu create rollback DELETE failed", rollbackErr);
        setNotice(DEV_MSG.AM_CREATE_ROLLBACK_FAILED);
      }
      throw followUpErr;
    }
  }

  async function saveCreatedActionMenu(): Promise<{
    saved: ActionMenu;
    persistedName: string;
  } | null> {
    let saved = await createActionMenu(identityBody());
    const persistedName = (saved.name || "").trim();
    if (!persistedName) {
      setError(DEV_MSG.AM_MISSING_PERSISTED_NAME);
      return null;
    }
    const persistKey = resolvePersistKey(saved, persistedName);
    setCreatedKey(persistKey);
    const followUp = ui03Body();
    followUp.name = persistedName;
    if (
      hasFollowUpUi03(followUp, [
        accel,
        mnem,
        tooltip,
        icon,
        launch,
        multi,
        refresh,
        target,
        targetStyle,
      ])
    ) {
      saved = await saveFollowUpWithRollback(persistKey, followUp);
    }
    return { saved, persistedName };
  }

  function applySaveSuccess(
    saved: ActionMenu,
    persistedName: string,
    creating: boolean,
  ): void {
    setDetail(saved);
    hydrate(saved, persistedName, true);
    setDraftChildren(childrenFromDetail(saved));
    if (creating) {
      setNotice(DEV_MSG.AM_SAVED);
    } else {
      const savedAt = new Date().toISOString();
      setHeldLock(false);
      setLockConflict(null);
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
    }
    onSaved?.(saved);
  }

  function handleSaveError(err: unknown): void {
    const isConflict = isApiError(err) && err.status === 409;
    if (isConflict && !isNew) {
      setHeldLock(false);
      setLockInfo(null);
      setLockConflict({ locker: extractLockLocker(err) });
    }
    setError(isConflict ? saveFallback(err) : panelErrMsg(err, saveFallback(err)));
  }

  async function handleSave(): Promise<void> {
    if (!canSave || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const creating = isNew || !writeKey;
      if (creating) {
        const created = await saveCreatedActionMenu();
        if (!created) return;
        applySaveSuccess(created.saved, created.persistedName, true);
        return;
      }
      const saved = await saveExistingActionMenu();
      if (!saved) return;
      const persistedName = (saved.name || "").trim();
      if (!persistedName) {
        setError(DEV_MSG.AM_MISSING_PERSISTED_NAME);
        return;
      }
      applySaveSuccess(saved, persistedName, false);
    } catch (err: unknown) {
      handleSaveError(err);
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  function requestCopy(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || busy || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setCopyError(null);
    setCopyOpen(true);
  }

  function closeCopyDialog(): void {
    if (copyBusy) return;
    setCopyOpen(false);
    setCopyError(null);
  }

  function copyFallback(err: unknown): string {
    if (isApiError(err)) {
      if (err.status === 409) {
        return extractRestErrorMessage(err.body) || DEV_MSG.AM_DUPLICATE;
      }
      if (err.status === 400) {
        return extractRestErrorMessage(err.body) || DEV_MSG.AM_INVALID_NAME;
      }
      if (err.status === 403) return DEV_MSG.AM_FORBIDDEN;
      if (err.status === 404) return DEV_MSG.AM_NOT_FOUND;
    }
    return DEV_MSG.AM_COPY_ERROR;
  }

  async function handleCopyToUser(targetName: string): Promise<void> {
    if (!writeKey || copyBusy || inflight.current) return;
    inflight.current = true;
    setCopyBusy(true);
    setCopyError(null);
    try {
      const copied = await copyActionMenu(writeKey, targetName);
      setCopyOpen(false);
      const copiedKey = (copied.name || targetName || "").trim();
      setNotice(DEV_MSG.AM_COPIED);
      if (onCopied) {
        onCopied(copied);
      } else {
        setCreatedKey(copiedKey);
        setDetail(copied);
        hydrate(copied, copiedKey, true);
        setDraftChildren(childrenFromDetail(copied));
      }
    } catch (err: unknown) {
      setCopyError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setCopyBusy(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteActionMenu(writeKey);
      onDeleted?.();
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.AM_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.AM_NOT_FOUND
            : isApiError(err) && err.status === 409
              ? DEV_MSG.AM_SYSTEM
              : DEV_MSG.AM_DELETE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function childrenSaveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) {
      const fromBody = extractRestErrorMessage(err.body);
      if (fromBody && /system/i.test(fromBody)) return DEV_MSG.AM_SYSTEM;
      return fromBody || DEV_MSG.AM_SYSTEM;
    }
    if (isApiError(err) && err.status === 400) {
      const fromBody = extractRestErrorMessage(err.body);
      return fromBody || DEV_MSG.AM_CHILDREN_INVALID;
    }
    if (isApiError(err) && err.status === 403) return DEV_MSG.AM_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.AM_NOT_FOUND;
    return DEV_MSG.AM_CHILDREN_SAVE_ERROR;
  }

  async function handleSaveChildren(): Promise<void> {
    if (!canSaveChildren || !writeKey || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveActionMenuChildren(writeKey, toChildWriteBody(draftChildren));
      setDetail(saved);
      setDraftChildren(childrenFromDetail(saved));
      setNotice(DEV_MSG.AM_CHILDREN_SAVED);
      onSaved?.(saved);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setError(childrenSaveFallback(err));
      } else {
        setError(panelErrMsg(err, childrenSaveFallback(err)));
      }
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function handleAddChild(): void {
    const candidate = availableChildren.find(
      (row) => (row.name || "").trim() === addChildName.trim(),
    );
    if (!candidate) return;
    setDraftChildren(addActionMenuChild(draftChildren, candidate));
    setAddChildName("");
  }

  // Shared step bodies: edit mode renders them flat; create mode renders
  // them inside the wizard shell (#7641, parent #1690). Testids unchanged.
  const identityFields = (
    <>
          <div style={fieldStyle}>
            <label htmlFor="am-name">{DEV_MSG.AM_FORM_NAME}</label>
            <input
              id="am-name"
              data-testid="developer-am-name"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={name}
              disabled={!isNew || busy}
              onChange={(e) => setName(e.target.value)}
              autoComplete="off"
            />
            {!isNew ? (
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.AM_NAME_READONLY}
              </span>
            ) : (
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.AM_NAME_HINT}
              </span>
            )}
          </div>
          <div style={fieldStyle}>
            <label htmlFor="am-label">{DEV_MSG.AM_FORM_LABEL}</label>
            <input
              id="am-label"
              data-testid="developer-am-label"
              style={inputStyle}
              value={label}
              disabled={fieldDisabled}
              onChange={(e) => setLabel(e.target.value)}
            />
          </div>
          <div style={fieldStyle}>
            <label htmlFor="am-desc">{DEV_MSG.AM_FORM_DESCRIPTION}</label>
            <input
              id="am-desc"
              data-testid="developer-am-description"
              style={inputStyle}
              value={description}
              disabled={fieldDisabled}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
    </>
  );

  const detailsFields = (
    <>
          <div style={fieldStyle}>
            <label htmlFor="am-type">{DEV_MSG.AM_FORM_TYPE}</label>
            <select
              id="am-type"
              data-testid="developer-am-type"
              style={inputStyle}
              value={menuType}
              disabled={fieldDisabled}
              onChange={(e) => setMenuType(e.target.value)}
            >
              {ACTION_MENU_TYPES.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>

          <div
            role="tablist"
            aria-label={DEV_MSG.AM_TAB_USAGE}
            data-testid="developer-am-tabs"
            style={tabListStyle}
          >
            {(
              [
                ["usage", DEV_MSG.AM_TAB_USAGE],
                ["command", DEV_MSG.AM_TAB_COMMAND],
                ["visibility", DEV_MSG.AM_TAB_VISIBILITY],
              ] as const
            ).map(([id, labelText]) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`developer-am-tab-${id}`}
                data-testid={`developer-am-tab-${id}`}
                aria-selected={tab === id}
                aria-controls={`developer-am-panel-${id}`}
                onClick={() => setTab(id)}
                style={tabStyle(tab === id)}
              >
                {labelText}
              </button>
            ))}
          </div>

          {tab === "usage" ? (
            <section
              role="tabpanel"
              id="developer-am-panel-usage"
              data-testid="developer-am-panel-usage"
              aria-labelledby="developer-am-tab-usage"
            >
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.AM_USAGE_HINT}</p>
              <div style={fieldStyle}>
                <label htmlFor="am-handler">{DEV_MSG.AM_FORM_HANDLER}</label>
                <select
                  id="am-handler"
                  data-testid="developer-am-handler"
                  style={inputStyle}
                  value={handler}
                  disabled={fieldDisabled}
                  onChange={(e) => setHandler(e.target.value)}
                >
                  {ACTION_MENU_HANDLERS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-accel">{DEV_MSG.AM_FORM_ACCEL}</label>
                <input
                  id="am-accel"
                  data-testid="developer-am-accel"
                  style={inputStyle}
                  value={accel}
                  disabled={fieldDisabled}
                  onChange={(e) => setAccel(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-mnem">{DEV_MSG.AM_FORM_MNEM}</label>
                <input
                  id="am-mnem"
                  data-testid="developer-am-mnem"
                  style={inputStyle}
                  value={mnem}
                  disabled={fieldDisabled}
                  onChange={(e) => setMnem(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-tooltip">{DEV_MSG.AM_FORM_TOOLTIP}</label>
                <input
                  id="am-tooltip"
                  data-testid="developer-am-tooltip"
                  style={inputStyle}
                  value={tooltip}
                  disabled={fieldDisabled}
                  onChange={(e) => setTooltip(e.target.value)}
                />
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-icon">{DEV_MSG.AM_FORM_ICON}</label>
                <input
                  id="am-icon"
                  data-testid="developer-am-icon"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  value={icon}
                  disabled={fieldDisabled}
                  onChange={(e) => setIcon(e.target.value)}
                  autoComplete="off"
                />
              </div>
              {yesNoSelect("am-launch", "developer-am-launch", DEV_MSG.AM_FORM_LAUNCH, launch, setLaunch)}
              {yesNoSelect("am-multi", "developer-am-multiselect", DEV_MSG.AM_FORM_MULTI, multi, setMulti)}
              <div style={fieldStyle}>
                <label htmlFor="am-refresh">{DEV_MSG.AM_FORM_REFRESH}</label>
                <select
                  id="am-refresh"
                  data-testid="developer-am-refresh"
                  style={inputStyle}
                  value={refresh}
                  disabled={fieldDisabled}
                  onChange={(e) => setRefresh(e.target.value)}
                >
                  <option value="">{DEV_MSG.AM_UNSET}</option>
                  {ACTION_MENU_REFRESH_HINTS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>
            </section>
          ) : null}

          {tab === "command" ? (
            <section
              role="tabpanel"
              id="developer-am-panel-command"
              data-testid="developer-am-panel-command"
              aria-labelledby="developer-am-tab-command"
            >
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.AM_COMMAND_HINT}
              </p>
              <div style={fieldStyle}>
                <label htmlFor="am-url">{DEV_MSG.AM_FORM_URL}</label>
                <input
                  id="am-url"
                  data-testid="developer-am-url"
                  style={{ ...inputStyle, fontFamily: "monospace" }}
                  value={url}
                  disabled={fieldDisabled}
                  onChange={(e) => setUrl(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-target">{DEV_MSG.AM_FORM_TARGET}</label>
                <input
                  id="am-target"
                  data-testid="developer-am-target"
                  style={inputStyle}
                  value={target}
                  disabled={fieldDisabled}
                  onChange={(e) => setTarget(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <div style={fieldStyle}>
                <label htmlFor="am-target-style">{DEV_MSG.AM_FORM_TARGET_STYLE}</label>
                <input
                  id="am-target-style"
                  data-testid="developer-am-target-style"
                  style={inputStyle}
                  value={targetStyle}
                  disabled={fieldDisabled}
                  onChange={(e) => setTargetStyle(e.target.value)}
                  autoComplete="off"
                />
              </div>
              <section data-testid="developer-am-params">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_PARAMS}</h3>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.AM_PARAMS_HINT}</p>
                {parameters.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-am-params-empty">
                    {DEV_MSG.AM_NONE}
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-am-params-table"
                      style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_PARAM}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_VALUE}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_ACTIONS}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parameters.map((p, i) => (
                          <tr
                            key={`param-${i}`}
                            data-testid={`developer-am-param-row-${i}`}
                            style={tableRow}
                          >
                            <td style={{ padding: "8px" }}>
                              <input
                                data-testid={`developer-am-param-name-${i}`}
                                aria-label={DEV_MSG.AM_COL_PARAM}
                                style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                                value={p.name || ""}
                                disabled={fieldDisabled}
                                onChange={(e) => {
                                  const next = [...parameters];
                                  next[i] = { ...p, name: e.target.value };
                                  setParameters(next);
                                }}
                              />
                            </td>
                            <td style={{ padding: "8px" }}>
                              <input
                                data-testid={`developer-am-param-value-${i}`}
                                aria-label={DEV_MSG.AM_COL_VALUE}
                                style={{ ...inputStyle, width: "100%" }}
                                value={p.value || ""}
                                disabled={fieldDisabled}
                                onChange={(e) => {
                                  const next = [...parameters];
                                  next[i] = { ...p, value: e.target.value };
                                  setParameters(next);
                                }}
                              />
                            </td>
                            <td style={{ padding: "8px" }}>
                              <button
                                type="button"
                                data-testid={`developer-am-param-remove-${i}`}
                                aria-label={DEV_MSG.AM_REMOVE_PARAM}
                                disabled={fieldDisabled}
                                onClick={() => setParameters(parameters.filter((_, j) => j !== i))}
                              >
                                {DEV_MSG.AM_REMOVE_PARAM}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <button
                  type="button"
                  data-testid="developer-am-param-add"
                  disabled={fieldDisabled}
                  onClick={() => setParameters([...parameters, { name: "", value: "" }])}
                  style={{ marginTop: "8px" }}
                >
                  {DEV_MSG.AM_ADD_PARAM}
                </button>
              </section>
              {extraProps.length > 0 ? (
                <section style={{ marginTop: "16px" }} data-testid="developer-am-props">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_PROPS}</h3>
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-am-props-table"
                      style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_PROP}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_VALUE}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {extraProps.map((p, i) => (
                          <tr
                            key={`${p.name ?? "prop"}-${i}`}
                            data-testid={`developer-am-prop-row-${i}`}
                            style={tableRow}
                          >
                            <td style={{ padding: "8px", fontFamily: "monospace" }}>
                              {p.name || "—"}
                            </td>
                            <td style={{ padding: "8px" }}>{p.value || "—"}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </section>
              ) : (
                <section style={{ marginTop: "16px" }} data-testid="developer-am-props">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_PROPS}</h3>
                  <p style={{ color: catalogColors.empty }} data-testid="developer-am-props-empty">
                    {DEV_MSG.AM_NONE}
                  </p>
                </section>
              )}
            </section>
          ) : null}

          {tab === "visibility" ? (
            <section
              role="tabpanel"
              id="developer-am-panel-visibility"
              data-testid="developer-am-panel-visibility"
              aria-labelledby="developer-am-tab-visibility"
            >
              <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_VIS_CONTEXTS}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.AM_VIS_HINT}</p>
              {visibility.length === 0 ? (
                <p style={{ color: catalogColors.empty }} data-testid="developer-am-vis-empty">
                  {DEV_MSG.AM_NONE}
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-am-vis-table"
                    style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_CONTEXT}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_VALUE}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_ACTIONS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {visibility.map((row, i) => (
                        <tr
                          key={`vis-${i}`}
                          data-testid={`developer-am-vis-row-${i}`}
                          style={tableRow}
                        >
                          <td style={{ padding: "8px" }}>
                            <select
                              data-testid={`developer-am-vis-name-${i}`}
                              aria-label={DEV_MSG.AM_COL_CONTEXT}
                              style={inputStyle}
                              value={row.name || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...visibility];
                                next[i] = { ...row, name: e.target.value };
                                setVisibility(next);
                              }}
                            >
                              <option value="">{DEV_MSG.AM_UNSET}</option>
                              {ACTION_MENU_VISIBILITY_ALIASES.map((alias) => (
                                <option key={alias} value={alias}>
                                  {alias}
                                </option>
                              ))}
                              {["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11"].map(
                                (id) => (
                                  <option key={`vis-id-${id}`} value={id}>
                                    {id}
                                  </option>
                                ),
                              )}
                            </select>
                          </td>
                          <td style={{ padding: "8px" }}>
                            <input
                              data-testid={`developer-am-vis-value-${i}`}
                              aria-label={DEV_MSG.AM_COL_VALUE}
                              style={inputStyle}
                              value={row.value || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...visibility];
                                next[i] = { ...row, value: e.target.value };
                                setVisibility(next);
                              }}
                            />
                          </td>
                          <td style={{ padding: "8px" }}>
                            <button
                              type="button"
                              data-testid={`developer-am-vis-remove-${i}`}
                              aria-label={DEV_MSG.AM_REMOVE_VIS}
                              disabled={fieldDisabled}
                              onClick={() => setVisibility(visibility.filter((_, j) => j !== i))}
                            >
                              {DEV_MSG.AM_REMOVE_VIS}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <button
                type="button"
                data-testid="developer-am-vis-add"
                disabled={fieldDisabled}
                onClick={() => setVisibility([...visibility, { name: "community", value: "" }])}
                style={{ marginTop: "8px" }}
              >
                {DEV_MSG.AM_ADD_VIS}
              </button>

              <h3 style={{ fontSize: "1rem", marginTop: "16px" }}>{DEV_MSG.AM_UI_CONTEXTS}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>{DEV_MSG.AM_UI_HINT}</p>
              {uiContexts.length === 0 ? (
                <p style={{ color: catalogColors.empty }} data-testid="developer-am-uictx-empty">
                  {DEV_MSG.AM_NONE}
                </p>
              ) : (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-am-uictx-table"
                    style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_MODE_ID}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_MODE_NAME}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_CTX_ID}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_CTX_NAME}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.AM_COL_ACTIONS}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {uiContexts.map((row, i) => (
                        <tr
                          key={`uictx-${i}`}
                          data-testid={`developer-am-uictx-row-${i}`}
                          style={tableRow}
                        >
                          <td style={{ padding: "8px" }}>
                            <input
                              data-testid={`developer-am-uictx-mode-${i}`}
                              aria-label={DEV_MSG.AM_COL_MODE_ID}
                              style={{ ...inputStyle, fontFamily: "monospace" }}
                              value={row.modeId || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...uiContexts];
                                next[i] = { ...row, modeId: e.target.value };
                                setUiContexts(next);
                              }}
                            />
                          </td>
                          <td style={{ padding: "8px" }}>
                            <input
                              data-testid={`developer-am-uictx-mode-name-${i}`}
                              aria-label={DEV_MSG.AM_COL_MODE_NAME}
                              style={inputStyle}
                              value={row.modeName || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...uiContexts];
                                next[i] = { ...row, modeName: e.target.value };
                                setUiContexts(next);
                              }}
                            />
                          </td>
                          <td style={{ padding: "8px" }}>
                            <input
                              data-testid={`developer-am-uictx-context-${i}`}
                              aria-label={DEV_MSG.AM_COL_CTX_ID}
                              style={{ ...inputStyle, fontFamily: "monospace" }}
                              value={row.contextId || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...uiContexts];
                                next[i] = { ...row, contextId: e.target.value };
                                setUiContexts(next);
                              }}
                            />
                          </td>
                          <td style={{ padding: "8px" }}>
                            <input
                              data-testid={`developer-am-uictx-context-name-${i}`}
                              aria-label={DEV_MSG.AM_COL_CTX_NAME}
                              style={inputStyle}
                              value={row.contextName || ""}
                              disabled={fieldDisabled}
                              onChange={(e) => {
                                const next = [...uiContexts];
                                next[i] = { ...row, contextName: e.target.value };
                                setUiContexts(next);
                              }}
                            />
                          </td>
                          <td style={{ padding: "8px" }}>
                            <button
                              type="button"
                              data-testid={`developer-am-uictx-remove-${i}`}
                              aria-label={DEV_MSG.AM_REMOVE_UI}
                              disabled={fieldDisabled}
                              onClick={() => setUiContexts(uiContexts.filter((_, j) => j !== i))}
                            >
                              {DEV_MSG.AM_REMOVE_UI}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <button
                type="button"
                data-testid="developer-am-uictx-add"
                disabled={fieldDisabled}
                onClick={() =>
                  setUiContexts([...uiContexts, { modeId: "", contextId: "", modeName: "", contextName: "" }])
                }
                style={{ marginTop: "8px" }}
              >
                {DEV_MSG.AM_ADD_UI}
              </button>
            </section>
          ) : null}

    </>
  );

  const saveRow = (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", margin: "16px 0" }}>
            <button
              type="button"
              data-testid="developer-am-save"
              aria-label={DEV_MSG.AM_SAVE}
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
              {DEV_MSG.AM_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-am-cancel"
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
              {DEV_MSG.AM_CANCEL}
            </button>
            {!isNew && writeKey ? (
              <button
                type="button"
                data-testid="developer-am-delete"
                aria-label={DEV_MSG.AM_DELETE}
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
                {DEV_MSG.AM_DELETE}
              </button>
            ) : null}
          </div>
  );

  const title = isNew
    ? DEV_MSG.AM_NEW
    : detail?.label || detail?.name || idOrName || DEV_MSG.AM_EDIT;

  const gapList =
    detail != null && detail.designGaps && detail.designGaps.length > 0
      ? withoutStaleActionMenuWriteGap(detail.designGaps)
      : [];

  function yesNoSelect(
    id: string,
    testId: string,
    labelText: string,
    value: string,
    onChange: (next: string) => void,
  ): React.ReactElement {
    return (
      <div style={fieldStyle}>
        <label htmlFor={id}>{labelText}</label>
        <select
          id={id}
          data-testid={testId}
          style={inputStyle}
          value={value}
          disabled={fieldDisabled}
          onChange={(e) => onChange(e.target.value)}
        >
          <option value="">{DEV_MSG.AM_UNSET}</option>
          <option value="yes">{DEV_MSG.AM_YES}</option>
          <option value="no">{DEV_MSG.AM_NO}</option>
        </select>
      </div>
    );
  }

  const childrenHint = !restUser
    ? DEV_MSG.AM_CHILDREN_READONLY
    : childrenWritable
      ? DEV_MSG.AM_CHILDREN_HINT
      : DEV_MSG.AM_CHILDREN_NEED_CASCADE;


  useDeveloperDetailActive(true);

  useEffect(() => {
    setEditorTab("general");
  }, [idOrName]);

  if (isNew) {
    return (
      <div data-testid="developer-am-detail">
        {error ? (
          <div role="alert" data-testid="developer-am-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div data-testid="developer-am-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}
            <DeveloperCreateWizardShell
              testIdPrefix="developer-am-create"
              title={DEV_MSG.AM_NEW}
              titleTestId="developer-am-detail-title"
              exitLabel={DEV_MSG.AM_BACK}
              exitTestId="developer-am-back"
              exitAriaLabel={DEV_MSG.AM_BACK}
              onExit={onBack}
              steps={AM_CREATE_STEPS}
              stepIndex={createStep}
              onStepChange={setCreateStep}
              canAdvance={canAdvanceCreate}
              busy={busy}
            >
              {createStep === 0 ? (
                <>{identityFields}</>
              ) : (
                <>
                  {detailsFields}
                  {saveRow}
                </>
              )}
            </DeveloperCreateWizardShell>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.AM_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      </div>
    );
  }

  const amBanners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-am-detail-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div data-testid="developer-am-editor-notice" style={{ color: "#276749" }}>
          {notice}
        </div>
      ) : null}
    </>
  );

  const amTabs: DeveloperObjectTab[] = !loading && detail
    ? [
        {
          id: "general",
          label: DEV_MSG.AM_TAB_USAGE,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
          <header style={{ marginBottom: "16px" }}>
            {!isNew && detail?.description && !dirty ? (
              <p style={{ marginTop: "8px", color: catalogColors.muted }}>{detail.description}</p>
            ) : null}
            {!isNew && objectGuid ? (
              <dl style={metaGrid}>
                <dt>{DEV_MSG.AM_COL_GUID}</dt>
                <dd
                  style={{ margin: 0, ...monoCell }}
                  data-testid="developer-am-detail-guid"
                >
                  {objectGuid}
                </dd>
                <dt>{DEV_MSG.AM_COL_HANDLER}</dt>
                <dd style={{ margin: 0 }} data-testid="developer-am-meta-handler">
                  {handler || "—"}
                </dd>
                <dt>{DEV_MSG.AM_COL_SORT}</dt>
                <dd style={{ margin: 0 }}>
                  {detail?.sortRank != null ? String(detail.sortRank) : "—"}
                </dd>
              </dl>
            ) : !isNew ? (
              <dl style={metaGrid}>
                <dt>{DEV_MSG.AM_COL_GUID}</dt>
                <dd
                  style={{ margin: 0, ...monoCell }}
                  data-testid="developer-am-detail-guid"
                >
                  —
                </dd>
              </dl>
            ) : null}
          </header>
                {identityFields}
                {detailsFields}
              </div>
            </div>
          ),
        },
        {
          id: "children",
          label: DEV_MSG.AM_TAB_CHILDREN,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <section data-testid="developer-am-children">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_CHILDREN}</h3>
                <p
                  style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
                  data-testid={
                    childrenWritable ? "developer-am-children-hint" : "developer-am-children-readonly"
                  }
                >
                  {childrenHint}
                </p>
                {children.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-am-children-empty">
                    {DEV_MSG.AM_CHILDREN_EMPTY}
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-am-children-table"
                      style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_CHILDREN_COL_NAME}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.AM_CHILDREN_COL_LABEL}</th>
                          {childrenWritable ? (
                            <th style={{ padding: "8px" }}>{DEV_MSG.AM_CHILDREN_COL_ACTIONS}</th>
                          ) : null}
                        </tr>
                      </thead>
                      <tbody>
                        {children.map((c, i) => (
                          <tr
                            key={`${c.name ?? "child"}-${i}`}
                            data-testid={`developer-am-child-row-${i}`}
                            data-am-child-name={c.name || ""}
                            style={tableRow}
                          >
                            <td style={{ padding: "8px", fontFamily: "monospace" }}>
                              {c.name || "—"}
                            </td>
                            <td style={{ padding: "8px" }}>
                              {catalog.find(
                                (row) =>
                                  (row.name || "").trim().toLowerCase() ===
                                  (c.name || "").trim().toLowerCase(),
                              )?.label || "—"}
                            </td>
                            {childrenWritable ? (
                              <td style={{ padding: "8px" }}>
                                <div style={{ display: "flex", gap: "4px", flexWrap: "wrap" }}>
                                  <button
                                    type="button"
                                    data-testid={`developer-am-child-up-${i}`}
                                    aria-label={DEV_MSG.AM_CHILDREN_MOVE_UP}
                                    disabled={fieldDisabled || i === 0}
                                    onClick={() =>
                                      setDraftChildren(moveActionMenuChild(draftChildren, i, -1))
                                    }
                                    style={actionButton}
                                  >
                                    {DEV_MSG.AM_CHILDREN_MOVE_UP}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`developer-am-child-down-${i}`}
                                    aria-label={DEV_MSG.AM_CHILDREN_MOVE_DOWN}
                                    disabled={fieldDisabled || i === children.length - 1}
                                    onClick={() =>
                                      setDraftChildren(moveActionMenuChild(draftChildren, i, 1))
                                    }
                                    style={actionButton}
                                  >
                                    {DEV_MSG.AM_CHILDREN_MOVE_DOWN}
                                  </button>
                                  <button
                                    type="button"
                                    data-testid={`developer-am-child-remove-${i}`}
                                    aria-label={DEV_MSG.AM_CHILDREN_REMOVE}
                                    disabled={fieldDisabled}
                                    onClick={() =>
                                      setDraftChildren(removeActionMenuChild(draftChildren, i))
                                    }
                                    style={actionButton}
                                  >
                                    {DEV_MSG.AM_CHILDREN_REMOVE}
                                  </button>
                                </div>
                              </td>
                            ) : null}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                {childrenWritable ? (
                  <div
                    style={{
                      marginTop: "12px",
                      display: "flex",
                      gap: "8px",
                      flexWrap: "wrap",
                      alignItems: "flex-end",
                    }}
                    data-testid="developer-am-children-editor"
                  >
                    <label
                      htmlFor="am-child-add"
                      style={{ display: "flex", flexDirection: "column", gap: "4px" }}
                    >
                      {DEV_MSG.AM_CHILDREN_ADD_PICKER}
                      <select
                        id="am-child-add"
                        data-testid="developer-am-child-source"
                        style={inputStyle}
                        value={addChildName}
                        disabled={fieldDisabled || availableChildren.length === 0}
                        onChange={(e) => setAddChildName(e.target.value)}
                      >
                        <option value="">
                          {availableChildren.length ? "—" : DEV_MSG.AM_NONE}
                        </option>
                        {availableChildren.map((row) => (
                          <option key={row.name || String(row.id)} value={row.name || ""}>
                            {row.label ? `${row.label} (${row.name})` : row.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      data-testid="developer-am-child-add"
                      aria-label={DEV_MSG.AM_CHILDREN_ADD}
                      disabled={fieldDisabled || !addChildName.trim()}
                      onClick={handleAddChild}
                      style={{
                        ...actionButton,
                        padding: "8px 12px",
                        background: addChildName.trim()
                          ? catalogColors.accent
                          : catalogColors.disabled,
                        color: "#fff",
                        border: "none",
                        cursor: addChildName.trim() && !busy ? "pointer" : "not-allowed",
                      }}
                    >
                      {DEV_MSG.AM_CHILDREN_ADD}
                    </button>
                    <button
                      type="button"
                      data-testid="developer-am-children-save"
                      aria-label={DEV_MSG.AM_CHILDREN_SAVE}
                      disabled={!canSaveChildren}
                      onClick={() => void handleSaveChildren()}
                      style={{
                        padding: "8px 16px",
                        background: canSaveChildren ? catalogColors.accent : catalogColors.disabled,
                        color: "#fff",
                        border: "none",
                        borderRadius: "4px",
                        cursor: canSaveChildren ? "pointer" : "not-allowed",
                      }}
                    >
                      {busy ? DEV_MSG.AM_CHILDREN_SAVING : DEV_MSG.AM_CHILDREN_SAVE}
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    data-testid="developer-am-children-save"
                    aria-label={DEV_MSG.AM_CHILDREN_SAVE}
                    disabled
                    style={{
                      marginTop: "12px",
                      padding: "8px 16px",
                      background: catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: "not-allowed",
                    }}
                  >
                    {DEV_MSG.AM_CHILDREN_SAVE}
                  </button>
                )}
              </section>
            </div>
          ),
        },
        {
          id: "security",
          label: DEV_MSG.AM_TAB_SECURITY,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <ObjectAclSection
                objectGuid={objectGuid}
                objectKind="action-menu"
                testIdPrefix="developer-am-acl"
              />
              </div>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <section style={{ marginTop: "16px" }} data-testid="developer-am-gaps">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.AM_GAPS}</h3>
                <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {gapList.map((g) => (
                    <li key={g}>{g}</li>
                  ))}
                </ul>
              </section>
              </div>
            </div>
          ),
        },
      ]
    : [];

  const deleteExtra =
    !isNew && writeKey ? (
      <>
        <button
          type="button"
          data-testid="developer-am-copy-to-user"
          aria-label={DEV_MSG.AM_COPY_TO_USER}
          disabled={busy}
          onClick={requestCopy}
          style={{
            padding: "8px 16px",
            background: catalogColors.surface,
            color: catalogColors.text,
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: busy ? "wait" : "pointer",
            marginLeft: "auto",
          }}
        >
          {DEV_MSG.AM_COPY_TO_USER}
        </button>
        <button
          type="button"
          data-testid="developer-am-delete"
          aria-label={DEV_MSG.AM_DELETE}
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
          {DEV_MSG.AM_DELETE}
        </button>
      </>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-am"
      toolbarLabel={DEV_MSG.AM_LOCK_TOOLBAR}
      locked={heldLock}
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={anyDirty && isActionMenuWriteReady({ isNew: false, name })}
      canEdit={detail != null}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  );

  return (
    <DeveloperObjectEditor
      testId="developer-am-detail"
      testIdPrefix="developer-am-editor"
      backLabel={DEV_MSG.AM_BACK}
      backAriaLabel={DEV_MSG.AM_BACK}
      backTestId="developer-am-back"
      onBack={onBack}
      title={!loading && detail ? title : undefined}
      titleTestId={!loading && detail ? "developer-am-detail-title" : undefined}
      toolbar={!loading && detail ? lockToolbar : undefined}
      banners={amBanners}
      loading={
        loading || !detail ? (
          loading ? (
            <div data-testid="developer-am-detail-loading">{DEV_MSG.AM_DETAIL_LOADING}</div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={amTabs}
      activeTab={editorTab}
      onTabChange={setEditorTab}
      tabListLabel={DEV_MSG.AM_TABS_LABEL}
      extra={
        <>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.AM_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      {copyOpen ? (
        <ActionMenuCopyDialog
          sourceName={detail?.name || writeKey}
          busy={copyBusy}
          error={copyError}
          onCancel={closeCopyDialog}
          onConfirm={(targetName) => void handleCopyToUser(targetName)}
        />
      ) : null}
        </>
      }
    />
  );
}
