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

import React, { useEffect, useRef, useState } from "react";
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import {
  choiceCatalogPayloadError,
  choiceCatalogsEqual,
  cloneChoiceCatalog,
  toChoiceCatalogPayload,
} from "../api/developer/contentTypeChoiceCatalog";
import { designGapCode, designGapKey, formatDesignGap } from "../api/developer/designGaps";
import {
  addSharedField,
  createSharedFieldGroup,
  deleteSharedField,
  deleteSharedFieldGroup,
  getSharedFieldControlProperties,
  getSharedFieldGroupDetail,
  getSharedFieldUsage,
  isSharedFieldAddReady,
  isSharedFieldGroupWriteReady,
  isValidGroupName,
  normalizeGroupName,
  replaceSharedFieldControlProperties,
  updateSharedFieldGroup,
  type SharedFieldGroupWriteBody,
  type SharedFieldWriteBody,
} from "../api/developer/sharedFieldsApi";
import type {
  ContentTypeChoiceCatalog,
  ContentTypeControlProperty,
  SharedFieldControlProperties,
  SharedFieldGroupDetail,
  SharedFieldSummary,
  SharedFieldUsage,
} from "../api/developer/types";
import {
  catalogColors,
  errorAlert,
  metaGrid,
  monoCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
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
import {
  cloneControlProperties,
  controlPropertiesEqual,
  toControlPropertyPayload,
} from "./contentTypeControlProperties";
import { ContentTypeFieldChoicesSection } from "./ContentTypeFieldChoicesSection";
import {
  ContentTypeFieldRulesSection,
  type ContentTypeFieldRulesHandle,
} from "./ContentTypeFieldRulesSection";
import { DesignFieldPropertiesSection } from "./DesignFieldPropertiesSection";
import {
  draftDirty,
  draftFromFieldProperties,
  fieldPropertyPatch,
  type DesignFieldPropertyDraft,
} from "./developerFieldProperties";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

/** Create-flow wizard steps: name first, file + create last (#7641, parent #1690). */
const SF_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.SF_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.SF_WIZ_STEP_DETAILS },
];

const OCCURRENCE_OPTIONS = ["optional", "required", "oneOrMore", "zeroOrMore", "count"] as const;

const DATA_TYPE_OPTIONS = ["text", "integer", "date", "datetime", "bool", "float", "binary"] as const;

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

function isLockConflict(err: unknown): boolean {
  if (!isApiError(err) || err.status !== 409) return false;
  const msg =
    typeof err.body === "string"
      ? err.body
      : err.body != null && typeof err.body === "object"
        ? JSON.stringify(err.body)
        : "";
  if (/already exists|duplicate/i.test(msg)) {
    return false;
  }
  return /design lock|locked by|lock required/i.test(msg);
}

function writeFallback(
  err: unknown,
  duplicate: boolean,
  add: boolean,
  fallback: string,
): string {
  if (isApiError(err) && err.status === 409) {
    if (isLockConflict(err)) {
      return DEV_MSG.SF_LOCK;
    }
    if (duplicate) {
      return DEV_MSG.SF_FIELD_DUPLICATE;
    }
  }
  if (isApiError(err) && err.status === 400 && add) {
    return DEV_MSG.SF_INVALID_FIELD_NAME;
  }
  return fallback;
}

/** Map a choice-catalog payload error code to its user-facing message. */
function choicePayloadErrorMessage(catalog: ContentTypeChoiceCatalog | null): string | null {
  const payloadErr = choiceCatalogPayloadError(catalog);
  if (payloadErr === "local-entries") {
    return DEV_MSG.CT_CHOICES_INVALID_LOCAL;
  }
  if (payloadErr === "global-id") {
    return DEV_MSG.CT_CHOICES_INVALID_GLOBAL;
  }
  if (payloadErr === "lookup-href") {
    return DEV_MSG.CT_CHOICES_INVALID_LOOKUP;
  }
  if (payloadErr === "table") {
    return DEV_MSG.CT_CHOICES_INVALID_TABLE;
  }
  return null;
}

export function SharedFieldGroupDetailPanel({
  name,
  onBack,
  onSaved,
  onDeleted,
}: {
  /** null = create mode */
  name: string | null;
  onBack: () => void;
  onSaved?: (detail: SharedFieldGroupDetail) => void;
  onDeleted?: () => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [pathKey, setPathKey] = useState<string | null>(name);
  const isNew = name == null && pathKey == null;
  /** Create-flow wizard step (0 = name, 1 = file and create). */
  const [createStep, setCreateStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("fields");
  useDeveloperDetailActive(true);
  const [detail, setDetail] = useState<SharedFieldGroupDetail | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [groupName, setGroupName] = useState("");
  const [filename, setFilename] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [pendingDeleteField, setPendingDeleteField] = useState<string | null>(null);
  const [loading, setLoading] = useState(name != null);
  const [newName, setNewName] = useState("");
  const [newDataType, setNewDataType] = useState("text");
  const [newOccurrence, setNewOccurrence] = useState("optional");
  const [newLabel, setNewLabel] = useState("");
  const [newControl, setNewControl] = useState("");
  const [newStorageSize, setNewStorageSize] = useState("");
  const [selectedFieldName, setSelectedFieldName] = useState("");
  const [selectedPropFieldName, setSelectedPropFieldName] = useState("");
  const [fieldPropDrafts, setFieldPropDrafts] = useState<
    Record<string, DesignFieldPropertyDraft>
  >({});
  const [fieldPropInitials, setFieldPropInitials] = useState<
    Record<string, DesignFieldPropertyDraft>
  >({});
  const [controlName, setControlName] = useState<string | null>(null);
  const [controlProps, setControlProps] = useState<ContentTypeControlProperty[]>([]);
  const [controlPropsInitial, setControlPropsInitial] = useState<
    ContentTypeControlProperty[]
  >([]);
  const [choiceCatalog, setChoiceCatalog] = useState<ContentTypeChoiceCatalog | null>(null);
  const [choiceCatalogInitial, setChoiceCatalogInitial] =
    useState<ContentTypeChoiceCatalog | null>(null);
  const [controlPropsLoading, setControlPropsLoading] = useState(false);
  const [controlPropsError, setControlPropsError] = useState<string | null>(null);
  const [usage, setUsage] = useState<SharedFieldUsage | null>(null);
  const [usageLoading, setUsageLoading] = useState(false);
  const [usageError, setUsageError] = useState<string | null>(null);
  const [newPropName, setNewPropName] = useState("");
  const [newPropValue, setNewPropValue] = useState("");
  const [fieldRulesDirty, setFieldRulesDirty] = useState(false);
  const fieldRulesRef = useRef<ContentTypeFieldRulesHandle | null>(null);
  const inflight = useRef(false);

  function applyDetail(d: SharedFieldGroupDetail): void {
    setDetail(d);
    const fields = d.fields || [];
    const names = fields.map((f) => f.name).filter((n): n is string => !!n);
    setSelectedFieldName((prev) => {
      if (prev && names.includes(prev)) {
        return prev;
      }
      return names[0] || "";
    });
    const drafts: Record<string, DesignFieldPropertyDraft> = {};
    for (const f of fields) {
      if (f.name) {
        drafts[f.name] = draftFromFieldProperties(f);
      }
    }
    const initials: Record<string, DesignFieldPropertyDraft> = {};
    for (const [k, v] of Object.entries(drafts)) {
      initials[k] = { ...v };
    }
    setFieldPropDrafts(drafts);
    setFieldPropInitials(initials);
    setSelectedPropFieldName((prev) => {
      if (prev && drafts[prev]) {
        return prev;
      }
      return names[0] || "";
    });
  }

  useEffect(() => {
    setActiveTab("fields");
    setPathKey(name);
    if (name == null) {
      return;
    }
    let cancelled = false;
    setDetail(null);
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    setError(null);
    setNotice(null);
    setLoading(true);
    getSharedFieldGroupDetail(name)
      .then((d) => {
        if (cancelled) return;
        applyDetail(d);
        setGroupName(d.name || name);
        setFilename(d.filename || "");
        setPathKey(d.name || name);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.SF_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  const loadedName = normalizeGroupName(detail?.name || name || "");
  const loadedFilename = (detail?.filename || "").trim();
  const dirty =
    isNew ||
    normalizeGroupName(groupName) !== loadedName ||
    filename.trim() !== loadedFilename;
  // Step-0 Continue gate mirrors the identity half of canSave: group-name
  // readiness only (filename stays optional until the details step).
  const canAdvanceCreate = !busy && isValidGroupName(groupName);

  const fieldsLocked = !isNew && !heldLock;
  const fieldDisabled = busy || fieldsLocked;
  const controlPropsDirty = !controlPropertiesEqual(controlProps, controlPropsInitial);
  const choicesDirty = !choiceCatalogsEqual(choiceCatalog, choiceCatalogInitial);
  const fieldPropsDirty = (detail?.fields || []).some((f) => {
    if (!f.name) return false;
    const initial = fieldPropInitials[f.name];
    const draft = fieldPropDrafts[f.name];
    return !!initial && !!draft && draftDirty(initial, draft);
  });
  const anyDirty =
    dirty || controlPropsDirty || choicesDirty || fieldRulesDirty || fieldPropsDirty;
  const canSave =
    !busy &&
    (isNew || heldLock) &&
    (dirty || fieldPropsDirty) &&
    isSharedFieldGroupWriteReady({ name: groupName, filename });
  const writeKey = pathKey || normalizeGroupName(groupName);
  const canAdd = !isNew && !!writeKey && !fieldDisabled && isSharedFieldAddReady(newName);
  const canSaveControl =
    !fieldDisabled &&
    !controlPropsLoading &&
    !!writeKey &&
    !!selectedFieldName &&
    (controlPropsDirty || choicesDirty);

  useEffect(() => {
    if (isNew || !writeKey || !selectedFieldName) {
      setControlProps([]);
      setControlPropsInitial([]);
      setChoiceCatalog(null);
      setChoiceCatalogInitial(null);
      setControlName(null);
      setControlPropsError(null);
      setControlPropsLoading(false);
      return;
    }
    let cancelled = false;
    setControlPropsLoading(true);
    setControlPropsError(null);
    getSharedFieldControlProperties(writeKey, selectedFieldName)
      .then((loaded) => {
        if (cancelled) return;
        const props = cloneControlProperties(loaded.properties);
        setControlProps(props);
        setControlPropsInitial(cloneControlProperties(props));
        const choices = cloneChoiceCatalog(loaded.choices);
        setChoiceCatalog(choices);
        setChoiceCatalogInitial(cloneChoiceCatalog(choices));
        setControlName(loaded.control || null);
        setNewPropName("");
        setNewPropValue("");
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setControlProps([]);
        setControlPropsInitial([]);
        setChoiceCatalog(null);
        setChoiceCatalogInitial(null);
        setControlName(null);
        setControlPropsError(panelErrMsg(e, DEV_MSG.SF_CONTROL_PROPS_ERROR));
      })
      .finally(() => {
        if (!cancelled) setControlPropsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, writeKey, selectedFieldName]);

  useEffect(() => {
    if (isNew || !writeKey || !selectedFieldName) {
      setUsage(null);
      setUsageError(null);
      setUsageLoading(false);
      return;
    }
    let cancelled = false;
    setUsageLoading(true);
    setUsageError(null);
    getSharedFieldUsage(writeKey, selectedFieldName)
      .then((loaded) => {
        if (cancelled) return;
        setUsage(loaded);
        setUsageLoading(false);
      })
      .catch((e: unknown) => {
        if (cancelled) return;
        setUsage(null);
        setUsageLoading(false);
        setUsageError(panelErrMsg(e, DEV_MSG.SF_USAGE_ERROR));
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, writeKey, selectedFieldName]);

  function writeBody(): SharedFieldGroupWriteBody {
    const body: SharedFieldGroupWriteBody = {
      name: normalizeGroupName(groupName),
    };
    const fn = filename.trim();
    if (fn) {
      body.filename = fn;
    }
    return body;
  }

  function buildFieldPropPatches(): SharedFieldSummary[] {
    const patches: SharedFieldSummary[] = [];
    for (const f of detail?.fields || []) {
      if (!f.name) continue;
      const initial = fieldPropInitials[f.name];
      const draft = fieldPropDrafts[f.name];
      if (!initial || !draft || !draftDirty(initial, draft)) continue;
      patches.push({ name: f.name, ...fieldPropertyPatch(initial, draft) });
    }
    return patches;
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
      applyDetail(detail);
      setGroupName(detail.name || name || "");
      setFilename(detail.filename || "");
    }
    setControlProps(cloneControlProperties(controlPropsInitial));
    setChoiceCatalog(cloneChoiceCatalog(choiceCatalogInitial));
    fieldRulesRef.current?.reset();
    setFieldRulesDirty(false);
    const resetDrafts: Record<string, DesignFieldPropertyDraft> = {};
    for (const [k, v] of Object.entries(fieldPropInitials)) {
      resetDrafts[k] = { ...v };
    }
    setFieldPropDrafts(resetDrafts);
    setNewName("");
    setNewLabel("");
    setNewControl("");
    setNewStorageSize("");
    setNewPropName("");
    setNewPropValue("");
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

  function validateChoiceCatalog(): boolean {
    const message = choicePayloadErrorMessage(choiceCatalog);
    if (message) {
      setError(message);
      return false;
    }
    return true;
  }

  function applySavedControlProperties(saved: SharedFieldControlProperties): void {
    const nextProps = cloneControlProperties(saved.properties);
    setControlProps(nextProps);
    setControlPropsInitial(cloneControlProperties(nextProps));
    const nextChoices = cloneChoiceCatalog(saved.choices ?? choiceCatalog);
    setChoiceCatalog(nextChoices);
    setChoiceCatalogInitial(cloneChoiceCatalog(nextChoices));
    setControlName(saved.control || null);
  }

  function savePreconditionsMet(): boolean {
    if (isNew) {
      return canSave && !inflight.current;
    }
    if (busy || !heldLock || !anyDirty || inflight.current) {
      return false;
    }
    return !dirty || isSharedFieldGroupWriteReady({ name: groupName, filename });
  }

  // Persist edited field rules before a possible group rename so the PUT
  // still targets the existing group name, then reload from the new name.
  async function persistGroupEdits(wasNew: boolean): Promise<string> {
    const currentKey = writeKey;
    if (!wasNew && currentKey && fieldRulesDirty) {
      await fieldRulesRef.current?.save();
    }
    if (!wasNew && currentKey && !dirty && !fieldPropsDirty) {
      return currentKey;
    }
    let body = writeBody();
    if (!wasNew && fieldPropsDirty) {
      const patches = buildFieldPropPatches();
      if (patches.length > 0) {
        body = { ...body, fields: patches };
      }
    }
    const saved =
      wasNew || !currentKey
        ? await createSharedFieldGroup(writeBody())
        : await updateSharedFieldGroup(currentKey, body);
    applyDetail(saved);
    const savedName = saved.name || normalizeGroupName(groupName);
    setPathKey(savedName);
    setGroupName(savedName);
    setFilename(saved.filename || filename);
    onSaved?.(saved);
    return savedName;
  }

  async function persistControlProperties(
    wasNew: boolean,
    activeKey: string,
  ): Promise<void> {
    if (wasNew || !activeKey || !selectedFieldName) {
      return;
    }
    if (!controlPropsDirty && !choicesDirty) {
      return;
    }
    const body: {
      properties: ReturnType<typeof toControlPropertyPayload>;
      choices?: ContentTypeChoiceCatalog;
    } = { properties: toControlPropertyPayload(controlProps) };
    if (choicesDirty) {
      body.choices = toChoiceCatalogPayload(choiceCatalog);
    }
    const savedCtrl = await replaceSharedFieldControlProperties(
      activeKey,
      selectedFieldName,
      body,
    );
    applySavedControlProperties(savedCtrl);
  }

  function applySaveOutcome(wasNew: boolean): void {
    if (wasNew) {
      setNotice(DEV_MSG.SF_SAVED);
      return;
    }
    const savedAt = new Date().toISOString();
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
    setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
  }

  function applySaveError(err: unknown, wasNew: boolean): void {
    if (!wasNew && isApiError(err) && err.status === 409) {
      setHeldLock(false);
      setLockInfo(null);
      setLockConflict({ locker: extractLockLocker(err) });
    }
    const fallback =
      isApiError(err) && err.status === 409 && wasNew
        ? DEV_MSG.SF_DUPLICATE
        : DEV_MSG.SF_SAVE_ERROR;
    setError(panelErrMsg(err, fallback));
  }

  async function handleSave(): Promise<void> {
    if (!savePreconditionsMet()) {
      return;
    }
    if (!isNew && choicesDirty && !validateChoiceCatalog()) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const wasNew = isNew;
      const activeKey = await persistGroupEdits(wasNew);
      await persistControlProperties(wasNew, activeKey);
      applySaveOutcome(wasNew);
    } catch (err: unknown) {
      applySaveError(err, isNew);
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleAdd(): Promise<void> {
    if (!canAdd || inflight.current || !writeKey) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body: SharedFieldWriteBody = {
        name: newName.trim(),
        dataType: newDataType,
        occurrence: newOccurrence,
      };
      if (newLabel.trim()) {
        body.label = newLabel.trim();
      }
      if (newControl.trim()) {
        body.control = newControl.trim();
      }
      if (newStorageSize.trim()) {
        body.storageSize = newStorageSize.trim();
      }
      const saved = await addSharedField(writeKey, body);
      applyDetail(saved);
      setSelectedFieldName(newName.trim());
      setNewName("");
      setNewDataType("text");
      setNewOccurrence("optional");
      setNewLabel("");
      setNewControl("");
      setNewStorageSize("");
      setNotice(DEV_MSG.SF_ADDED);
      onSaved?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, writeFallback(err, true, true, DEV_MSG.SF_ADD_ERROR)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function setControlPropValue(index: number, value: string): void {
    setControlProps((prev) => prev.map((p, i) => (i === index ? { ...p, value } : p)));
  }

  function removeControlProp(index: number): void {
    setControlProps((prev) => prev.filter((_, i) => i !== index));
  }

  function addControlProp(): void {
    const propName = newPropName.trim();
    if (!propName) return;
    if (controlProps.some((p) => (p.name || "").toLowerCase() === propName.toLowerCase())) {
      return;
    }
    setControlProps((prev) => [...prev, { name: propName, value: newPropValue }]);
    setNewPropName("");
    setNewPropValue("");
  }

  async function handleSaveControlProperties(): Promise<void> {
    if (!canSaveControl || inflight.current || !writeKey || !selectedFieldName) return;
    if (choicesDirty && !validateChoiceCatalog()) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body: {
        properties: ContentTypeControlProperty[];
        choices?: ContentTypeChoiceCatalog;
      } = { properties: toControlPropertyPayload(controlProps) };
      if (choicesDirty) {
        body.choices = toChoiceCatalogPayload(choiceCatalog);
      }
      const saved = await replaceSharedFieldControlProperties(
        writeKey,
        selectedFieldName,
        body,
      );
      applySavedControlProperties(saved);
      const savedAt = new Date().toISOString();
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.SF_CONTROL_PROPS_SAVED);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(
        panelErrMsg(err, writeFallback(err, false, false, DEV_MSG.SF_CONTROL_PROPS_SAVE_ERROR)),
      );
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setPendingDeleteField(null);
    setConfirmOpen(true);
  }

  function requestDeleteField(ev: React.MouseEvent<HTMLElement>, fieldName: string): void {
    if (!fieldName || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(false);
    setPendingDeleteField(fieldName);
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteSharedFieldGroup(writeKey);
      setNotice(DEV_MSG.SF_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.SF_DELETE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleDeleteField(): Promise<void> {
    const fieldName = pendingDeleteField;
    if (!fieldName || !writeKey || inflight.current) return;
    setPendingDeleteField(null);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    let deleted = false;
    try {
      await deleteSharedField(writeKey, fieldName);
      deleted = true;
      const saved = await getSharedFieldGroupDetail(writeKey);
      applyDetail(saved);
      setNotice(DEV_MSG.SF_FIELD_DELETED);
      onSaved?.(saved);
    } catch (err: unknown) {
      if (deleted) {
        setDetail((prev) =>
          prev == null
            ? prev
            : {
                ...prev,
                fields: (prev.fields || []).filter((f) => f.name !== fieldName),
              },
        );
        setSelectedFieldName((prev) => (prev === fieldName ? "" : prev));
      }
      setError(panelErrMsg(err, writeFallback(err, false, false, DEV_MSG.SF_FIELD_DELETE_ERROR)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  // Shared step bodies: edit mode renders them flat; create mode renders
  // them inside the wizard shell (#7641, parent #1690). Testids unchanged.
  const identityFields = (
    <>
          <div style={fieldStyle}>
            <label htmlFor="sf-name">{DEV_MSG.SF_FORM_NAME}</label>
            <input
              id="sf-name"
              data-testid="developer-sf-name"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={groupName}
              disabled={fieldDisabled}
              onChange={(e) => setGroupName(e.target.value)}
              autoComplete="off"
            />
          </div>
    </>
  );

  const detailsFields = (
    <>
          <div style={fieldStyle}>
            <label htmlFor="sf-filename">{DEV_MSG.SF_FORM_FILENAME}</label>
            <input
              id="sf-filename"
              data-testid="developer-sf-filename"
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={filename}
              disabled={fieldDisabled}
              onChange={(e) => setFilename(e.target.value)}
              autoComplete="off"
            />
            <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
              {DEV_MSG.SF_FILENAME_HINT}
            </span>
          </div>

    </>
  );

  const saveRow = (
          <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
            <button
              type="button"
              data-testid="developer-sf-save"
              aria-label={DEV_MSG.SF_SAVE}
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
              {DEV_MSG.SF_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-sf-cancel"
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
              {DEV_MSG.SF_CANCEL}
            </button>
            {!isNew && writeKey ? (
              <button
                type="button"
                data-testid="developer-sf-delete"
                aria-label={DEV_MSG.SF_DELETE}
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
                {DEV_MSG.SF_DELETE}
              </button>
            ) : null}
          </div>
  );

  const title = isNew
    ? DEV_MSG.SF_NEW
    : detail?.name || name || DEV_MSG.SF_EDIT;
  const fields = detail?.fields || [];
  const confirmOpenAny = confirmOpen || pendingDeleteField != null;

  if (isNew) {
    return (
      <div data-testid="developer-sf-detail">
        {error ? (
          <div role="alert" data-testid="developer-sf-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-sf-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-sf-detail-loading">{DEV_MSG.SF_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-sf-create"
            title={DEV_MSG.SF_NEW}
            titleTestId="developer-sf-detail-title"
            exitLabel={DEV_MSG.SF_BACK}
            exitTestId="developer-sf-back"
            exitAriaLabel={DEV_MSG.SF_BACK}
            onExit={onBack}
            steps={SF_CREATE_STEPS}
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
        ) : null}
        <CatalogConfirmDialog
          open={confirmOpenAny}
          busy={busy}
          message={
            pendingDeleteField != null
              ? DEV_MSG.SF_FIELD_DELETE_CONFIRM
              : DEV_MSG.SF_DELETE_CONFIRM
          }
          onCancel={() => {
            setConfirmOpen(false);
            setPendingDeleteField(null);
          }}
          onConfirm={() =>
            pendingDeleteField != null ? void handleDeleteField() : void handleDelete()
          }
        />
      </div>
    );
  }

  const tabs: DeveloperObjectTab[] =
    !loading && detail
      ? [
          {
            id: "fields",
            label: DEV_MSG.SF_TAB_FIELDS,
            count: (detail.fields || []).length,
            content: (
              <>
                {detail?.filename ? (
                  <dl style={metaGrid}>
                    <dt>{DEV_MSG.SF_COL_FILENAME}</dt>
                    <dd style={{ margin: 0, ...monoCell }}>{detail.filename}</dd>
                  </dl>
                ) : null}

                {identityFields}
                {detailsFields}

                <section
                  data-testid="developer-sf-add"
                  style={{
                  marginBottom: "16px",
                  padding: "12px",
                  border: `1px solid ${catalogColors.headerBorder}`,
                  borderRadius: "4px",
                }}
              >
                <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{DEV_MSG.SF_ADD}</h3>
                <div
                  style={{
                    display: "flex",
                    flexWrap: "wrap",
                    gap: "12px",
                    alignItems: "flex-end",
                  }}
                >
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-name">{DEV_MSG.SF_NEW_NAME}</label>
                    <input
                      id="sf-new-name"
                      data-testid="developer-sf-new-name"
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={newName}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewName(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-datatype">{DEV_MSG.SF_NEW_DATATYPE}</label>
                    <select
                      id="sf-new-datatype"
                      data-testid="developer-sf-new-datatype"
                      style={inputStyle}
                      value={newDataType}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewDataType(e.target.value)}
                    >
                      {DATA_TYPE_OPTIONS.map((dt) => (
                        <option key={dt} value={dt}>
                          {dt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-occurrence">{DEV_MSG.SF_NEW_OCCURRENCE}</label>
                    <select
                      id="sf-new-occurrence"
                      data-testid="developer-sf-new-occurrence"
                      style={inputStyle}
                      value={newOccurrence}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewOccurrence(e.target.value)}
                    >
                      {OCCURRENCE_OPTIONS.map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-label">{DEV_MSG.SF_NEW_LABEL}</label>
                    <input
                      id="sf-new-label"
                      data-testid="developer-sf-new-label"
                      style={inputStyle}
                      value={newLabel}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewLabel(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-control">{DEV_MSG.SF_NEW_CONTROL}</label>
                    <input
                      id="sf-new-control"
                      data-testid="developer-sf-new-control"
                      style={{ ...inputStyle, fontFamily: "monospace" }}
                      value={newControl}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewControl(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <div style={{ ...fieldStyle, marginBottom: 0 }}>
                    <label htmlFor="sf-new-storage-size">{DEV_MSG.SF_NEW_STORAGE_SIZE}</label>
                    <input
                      id="sf-new-storage-size"
                      data-testid="developer-sf-new-storage-size"
                      style={inputStyle}
                      value={newStorageSize}
                      disabled={fieldDisabled}
                      onChange={(e) => setNewStorageSize(e.target.value)}
                      autoComplete="off"
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-sf-add-btn"
                    aria-label={DEV_MSG.SF_ADD}
                    disabled={!canAdd}
                    onClick={() => void handleAdd()}
                    style={{
                      padding: "8px 16px",
                      background: canAdd ? catalogColors.accent : catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: canAdd ? "pointer" : "not-allowed",
                    }}
                  >
                    {DEV_MSG.SF_ADD}
                  </button>
                </div>
              </section>

              <section style={{ marginBottom: "16px" }} data-testid="developer-sf-fields">
                <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SF_FIELDS}</h3>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {DEV_MSG.SF_FIELDS_HINT}
                </p>
                {fields.length === 0 ? (
                  <p
                    style={{ color: catalogColors.empty }}
                    data-testid="developer-sf-fields-empty"
                  >
                    {DEV_MSG.SF_NONE}
                  </p>
                ) : (
                  <div style={{ overflowX: "auto" }}>
                    <table
                      data-testid="developer-sf-fields-table"
                      style={{
                        width: "100%",
                        borderCollapse: "collapse",
                        fontSize: "0.9rem",
                      }}
                    >
                      <thead>
                        <tr style={tableHeaderRow}>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_FIELD}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_DATATYPE}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_OCCURRENCE}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_REQUIRED}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_SEARCH}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_READONLY}</th>
                          <th style={{ padding: "8px" }}>{DEV_MSG.SF_COL_ACTIONS}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {fields.map((f, i) => (
                          <tr
                            key={f.name || `f-${i}`}
                            data-testid={`developer-sf-field-row-${i}`}
                            data-sf-field={f.name || undefined}
                            style={tableRow}
                          >
                            <td style={{ padding: "8px", fontFamily: "monospace" }}>
                              {f.name || "—"}
                            </td>
                            <td style={{ padding: "8px" }}>{f.dataType || "—"}</td>
                            <td style={{ padding: "8px" }}>{f.occurrence || "—"}</td>
                            <td style={{ padding: "8px" }}>
                              {f.required == null
                                ? "—"
                                : f.required
                                  ? DEV_MSG.YES
                                  : DEV_MSG.NO}
                            </td>
                            <td style={{ padding: "8px" }}>
                              {f.searchable == null
                                ? "—"
                                : f.searchable
                                  ? DEV_MSG.YES
                                  : DEV_MSG.NO}
                            </td>
                            <td style={{ padding: "8px" }}>
                              {f.readOnly == null
                                ? "—"
                                : f.readOnly
                                  ? DEV_MSG.YES
                                  : DEV_MSG.NO}
                            </td>
                            <td style={{ padding: "8px" }}>
                              <button
                                type="button"
                                data-testid="developer-sf-field-delete"
                                aria-label={`${DEV_MSG.SF_FIELD_DELETE} ${f.name || ""}`}
                                disabled={fieldDisabled || !f.name}
                                onClick={(ev) => requestDeleteField(ev, f.name || "")}
                                style={{
                                  padding: "4px 10px",
                                  background: "#c53030",
                                  color: "#fff",
                                  border: "none",
                                  borderRadius: "4px",
                                  cursor: busy || !f.name ? "not-allowed" : "pointer",
                                }}
                              >
                                {DEV_MSG.SF_FIELD_DELETE}
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <DesignFieldPropertiesSection
                testPrefix="developer-sf"
                fields={fields}
                selectedFieldName={selectedPropFieldName}
                onSelectField={setSelectedPropFieldName}
                draft={
                  selectedPropFieldName
                    ? fieldPropDrafts[selectedPropFieldName]
                    : undefined
                }
                disabled={fieldDisabled}
                onChange={(next) => {
                  if (!selectedPropFieldName) return;
                  setFieldPropDrafts((prev) => ({
                    ...prev,
                    [selectedPropFieldName]: next,
                  }));
                }}
              />

              <section
                data-testid="developer-sf-control-props"
                style={{
                  marginBottom: "16px",
                  padding: "12px",
                  border: `1px solid ${catalogColors.headerBorder}`,
                  borderRadius: "4px",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: "12px",
                    flexWrap: "wrap",
                  }}
                >
                  <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{DEV_MSG.SF_CONTROL_PROPS}</h3>
                  <button
                    type="button"
                    data-testid="developer-sf-cp-save"
                    aria-label={DEV_MSG.SF_CONTROL_PROPS_SAVE}
                    disabled={!canSaveControl}
                    onClick={() => void handleSaveControlProperties()}
                    style={{
                      padding: "8px 16px",
                      background: canSaveControl ? catalogColors.accent : catalogColors.disabled,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor: canSaveControl ? "pointer" : "not-allowed",
                    }}
                  >
                    {DEV_MSG.SF_CONTROL_PROPS_SAVE}
                  </button>
                </div>
                <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                  {DEV_MSG.SF_CONTROL_PROPS_HINT}
                </p>
                <div style={{ marginBottom: "12px" }}>
                  <label htmlFor="sf-cp-field" style={{ display: "block", marginBottom: 4 }}>
                    {DEV_MSG.SF_CONTROL_PROPS_FIELD}
                  </label>
                  <select
                    id="sf-cp-field"
                    data-testid="developer-sf-cp-field"
                    aria-label={DEV_MSG.SF_CONTROL_PROPS_FIELD}
                    style={inputStyle}
                    value={selectedFieldName}
                    disabled={busy || controlPropsDirty || choicesDirty}
                    onChange={(e) => {
                      if (busy || controlPropsDirty || choicesDirty) return;
                      setSelectedFieldName(e.target.value);
                      setNotice(null);
                    }}
                  >
                    {fields.filter((f) => !!f.name).length === 0 ? (
                      <option value="">{DEV_MSG.SF_CONTROL_PROPS_NO_FIELD}</option>
                    ) : (
                      fields
                        .filter((f) => !!f.name)
                        .map((f) => (
                          <option key={f.name} value={f.name}>
                            {f.name}
                          </option>
                        ))
                    )}
                  </select>
                </div>
                {controlName ? (
                  <p
                    data-testid="developer-sf-cp-control"
                    style={{
                      color: catalogColors.muted,
                      fontSize: "0.9rem",
                      fontFamily: "monospace",
                    }}
                  >
                    {DEV_MSG.SF_CONTROL_PROPS_CONTROL}: {controlName}
                  </p>
                ) : null}
                {controlPropsError ? (
                  <p
                    role="status"
                    data-testid="developer-sf-cp-error"
                    style={{ color: catalogColors.error }}
                  >
                    {controlPropsError}
                  </p>
                ) : null}
                {controlPropsLoading ? (
                  <p data-testid="developer-sf-cp-loading" style={{ color: catalogColors.muted }}>
                    {DEV_MSG.SF_CONTROL_PROPS_LOADING}
                  </p>
                ) : null}
                {!controlPropsLoading && selectedFieldName && controlProps.length === 0 ? (
                  <p style={{ color: catalogColors.empty }} data-testid="developer-sf-cp-empty">
                    {DEV_MSG.SF_CONTROL_PROPS_EMPTY}
                  </p>
                ) : null}
                {!controlPropsLoading && controlProps.length > 0 ? (
                  <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                    {controlProps.map((p, i) => (
                      <li
                        key={`${p.name || "prop"}-${i}`}
                        data-testid={`developer-sf-cp-row-${i}`}
                        style={{
                          display: "grid",
                          gridTemplateColumns: "1fr 1fr auto",
                          gap: 8,
                          alignItems: "center",
                          padding: "6px 0",
                        }}
                      >
                        <span
                          data-testid={`developer-sf-cp-name-${i}`}
                          style={{ fontFamily: "monospace" }}
                        >
                          {p.name}
                        </span>
                        <input
                          type="text"
                          data-testid={`developer-sf-cp-value-${i}`}
                          aria-label={`${DEV_MSG.SF_CONTROL_PROPS_VALUE} ${p.name || i}`}
                          style={inputStyle}
                          value={p.value || ""}
                          disabled={fieldDisabled}
                          onChange={(e) => setControlPropValue(i, e.target.value)}
                        />
                        <button
                          type="button"
                          data-testid={`developer-sf-cp-remove-${i}`}
                          aria-label={`${DEV_MSG.SF_CONTROL_PROPS_REMOVE} ${p.name || i}`}
                          disabled={fieldDisabled}
                          onClick={() => removeControlProp(i)}
                          style={{
                            padding: "4px 10px",
                            background: "#c53030",
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: busy ? "not-allowed" : "pointer",
                          }}
                        >
                          {DEV_MSG.SF_CONTROL_PROPS_REMOVE}
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <div
                  style={{
                    marginTop: "12px",
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr auto",
                    gap: "8px",
                    alignItems: "end",
                  }}
                >
                  <div>
                    <label htmlFor="sf-cp-add-name" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SF_CONTROL_PROPS_NAME}
                    </label>
                    <input
                      id="sf-cp-add-name"
                      type="text"
                      autoComplete="off"
                      data-testid="developer-sf-cp-add-name"
                      style={inputStyle}
                      placeholder={DEV_MSG.SF_CONTROL_PROPS_NAME_PLACEHOLDER}
                      value={newPropName}
                      disabled={fieldDisabled || !selectedFieldName}
                      onChange={(e) => setNewPropName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addControlProp();
                        }
                      }}
                    />
                  </div>
                  <div>
                    <label htmlFor="sf-cp-add-value" style={{ display: "block", marginBottom: 4 }}>
                      {DEV_MSG.SF_CONTROL_PROPS_VALUE}
                    </label>
                    <input
                      id="sf-cp-add-value"
                      type="text"
                      autoComplete="off"
                      data-testid="developer-sf-cp-add-value"
                      style={inputStyle}
                      placeholder={DEV_MSG.SF_CONTROL_PROPS_VALUE_PLACEHOLDER}
                      value={newPropValue}
                      disabled={fieldDisabled || !selectedFieldName}
                      onChange={(e) => setNewPropValue(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addControlProp();
                        }
                      }}
                    />
                  </div>
                  <button
                    type="button"
                    data-testid="developer-sf-cp-add"
                    disabled={fieldDisabled || !selectedFieldName || !newPropName.trim()}
                    onClick={addControlProp}
                    style={{
                      padding: "8px 16px",
                      background:
                        busy || !selectedFieldName || !newPropName.trim()
                          ? catalogColors.disabled
                          : catalogColors.accent,
                      color: "#fff",
                      border: "none",
                      borderRadius: "4px",
                      cursor:
                        busy || !selectedFieldName || !newPropName.trim()
                          ? "not-allowed"
                          : "pointer",
                    }}
                  >
                    {DEV_MSG.SF_CONTROL_PROPS_ADD}
                  </button>
                </div>
                <ContentTypeFieldChoicesSection
                  catalog={choiceCatalog}
                  canEdit={!fieldDisabled && !!selectedFieldName && !controlPropsLoading}
                  onChange={setChoiceCatalog}
                />
              </section>

              {writeKey ? (
                <div
                  style={{
                    marginBottom: "16px",
                    padding: "12px",
                    border: `1px solid ${catalogColors.headerBorder}`,
                    borderRadius: "4px",
                  }}
                >
                  <ContentTypeFieldRulesSection
                    ref={fieldRulesRef}
                    target="sharedField"
                    idOrName={writeKey}
                    fields={fields}
                    canEdit={heldLock && !busy}
                    onDirtyChange={setFieldRulesDirty}
                    onLockLost={() => {
                      setHeldLock(false);
                      setLockInfo(null);
                    }}
                    testIdPrefix="developer-sf-fr"
                    sectionTestId="developer-sf-field-rule-expressions"
                    hint={DEV_MSG.SF_FIELD_RULES_HINT}
                  />
                </div>
              ) : null}

              {detail.designGaps && detail.designGaps.length > 0 ? (
                <section data-testid="developer-sf-gaps">
                  <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.SF_GAPS}</h3>
                  <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {detail.designGaps.map((g, i) => (
                      <li key={designGapKey(g, i)} data-gap-code={designGapCode(g)}>
                        {formatDesignGap(g)}
                      </li>
                    ))}
                  </ul>
                </section>
              ) : null}
            </>
          ),
        },
        {
          id: "usage",
          label: DEV_MSG.SF_TAB_USAGE,
          content: (
            <section
              data-testid="developer-sf-usage"
              style={{
                marginBottom: "16px",
                padding: "12px",
                border: `1px solid ${catalogColors.headerBorder}`,
                borderRadius: "4px",
              }}
            >
              <h3 style={{ fontSize: "1rem", marginTop: 0 }}>{DEV_MSG.SF_USAGE}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DEV_MSG.SF_USAGE_HINT}
              </p>
              <p
                data-testid="developer-sf-usage-field"
                style={{ fontFamily: "monospace", fontSize: "0.9rem" }}
              >
                {DEV_MSG.SF_USAGE_FIELD}: {selectedFieldName}
                {!usageLoading && !usageError && usage?.usedBy
                  ? usage.usedBy.length === 1
                    ? ` — ${DEV_MSG.SF_USAGE_COUNT_SINGULAR}`
                    : ` — ${usage.usedBy.length} ${DEV_MSG.SF_USAGE_COUNT_PLURAL}`
                  : null}
              </p>
              {usageLoading ? (
                <p data-testid="developer-sf-usage-loading" style={{ color: catalogColors.muted }}>
                  {DEV_MSG.SF_USAGE_LOADING}
                </p>
              ) : null}
              {usageError ? (
                <p
                  role="status"
                  data-testid="developer-sf-usage-error"
                  style={{ color: catalogColors.error }}
                >
                  {usageError}
                </p>
              ) : null}
              {!usageLoading && !usageError && usage?.usedBy?.length === 0 ? (
                <p style={{ color: catalogColors.empty }} data-testid="developer-sf-usage-empty">
                  {DEV_MSG.SF_USAGE_EMPTY}
                </p>
              ) : null}
              {!usageLoading && !usageError && (usage?.usedBy?.length || 0) > 0 ? (
                <div style={{ overflowX: "auto" }}>
                  <table
                    data-testid="developer-sf-usage-table"
                    style={{
                      width: "100%",
                      borderCollapse: "collapse",
                      fontSize: "0.9rem",
                    }}
                  >
                    <thead>
                      <tr style={tableHeaderRow}>
                        <th style={{ padding: "8px" }}>{DEV_MSG.SF_USAGE_COL_TYPE}</th>
                        <th style={{ padding: "8px" }}>{DEV_MSG.SF_USAGE_COL_ID}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(usage?.usedBy || []).map((entry, i) => (
                        <tr
                          key={entry.contentTypeName || `u-${i}`}
                          data-testid={`developer-sf-usage-row-${i}`}
                          data-ct-name={entry.contentTypeName || undefined}
                          style={tableRow}
                        >
                          <td style={{ padding: "8px", fontFamily: "monospace" }}>
                            {entry.contentTypeName || "—"}
                          </td>
                          <td style={{ padding: "8px" }}>
                            {entry.contentTypeId != null ? entry.contentTypeId : "—"}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </section>
          ),
        },
      ]
      : [];

  const deleteExtra =
    !isNew && writeKey ? (
      <button
        type="button"
        data-testid="developer-sf-delete"
        aria-label={DEV_MSG.SF_DELETE}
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
        {DEV_MSG.SF_DELETE}
      </button>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-sf"
      toolbarLabel={DEV_MSG.SF_LOCK_TOOLBAR}
      locked={heldLock}
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={anyDirty && (!dirty || isSharedFieldGroupWriteReady({ name: groupName, filename }))}
      canEdit={detail != null}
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
        testId="developer-sf-detail"
        testIdPrefix="developer-sf"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-sf-detail-title"
        backLabel={DEV_MSG.SF_BACK}
        backAriaLabel={DEV_MSG.SF_BACK}
        backTestId="developer-sf-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-sf-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-sf-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-sf-detail-loading">{DEV_MSG.SF_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.SF_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpenAny}
        busy={busy}
        message={
          pendingDeleteField != null
            ? DEV_MSG.SF_FIELD_DELETE_CONFIRM
            : DEV_MSG.SF_DELETE_CONFIRM
        }
        onCancel={() => {
          setConfirmOpen(false);
          setPendingDeleteField(null);
        }}
        onConfirm={() =>
          pendingDeleteField != null ? void handleDeleteField() : void handleDelete()
        }
      />
    </>
  );
}
