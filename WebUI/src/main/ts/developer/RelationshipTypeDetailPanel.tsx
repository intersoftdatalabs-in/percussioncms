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
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { captureDialogOpener } from "../architecture/useDialogEscape";
import { isApiError } from "../api/client";
import {
  RELATIONSHIP_TYPE_CATEGORIES,
  RELATIONSHIP_TYPE_EXECUTION_CONTEXTS,
  createRelationshipType,
  deleteRelationshipType,
  getRelationshipTypeDetail,
  isRelationshipTypeWriteReady,
  isSystemRelationshipType,
  isValidRelationshipTypeName,
  normalizeRelationshipTypeName,
  updateRelationshipType,
  type RelationshipTypeWriteBody,
} from "../api/developer/relationshipTypesApi";
import type {
  RelationshipTypeCloneOverride,
  RelationshipTypeDef,
  RelationshipTypeEffectCondition,
  RelationshipTypeEffectSummary,
  RelationshipTypePropertySummary,
} from "../api/developer/types";
import {
  backButton,
  catalogColors,
  detailSectionGroup,
  errorAlert,
  monoCell,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";

const RT_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.RT_WIZ_STEP_IDENTITY },
  { id: "behaviors", title: DEV_MSG.RT_WIZ_STEP_BEHAVIORS },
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

type ConditionRow = { variable: string; operator: string; value: string; boolean?: string };

type CloneOverrideRow = {
  fieldName: string;
  extensionRef: string;
  paramsText: string;
  conditions: ConditionRow[];
};

function parseParamsText(text: string): string[] {
  return text
    .split(",")
    .map((p) => p.trim())
    .filter((p) => p.length > 0);
}

function paramsToText(params: string[] | string | undefined): string {
  if (params == null || (Array.isArray(params) && params.length === 0)) return "";
  if (typeof params === "string") return params;
  return params.join(", ");
}

function rowsFromDetail(
  overrides: RelationshipTypeCloneOverride[] | RelationshipTypeCloneOverride | undefined,
): CloneOverrideRow[] {
  if (overrides == null) return [];
  const list = Array.isArray(overrides) ? overrides : [overrides];
  return list
    .filter(
      (o) =>
        o != null &&
        typeof o === "object" &&
        ((o.fieldName || "").trim().length > 0 ||
          (o.extensionRef || "").trim().length > 0 ||
          paramsToText(o.extensionParams).trim().length > 0),
    )
    .map((o) => ({
      fieldName: o.fieldName || "",
      extensionRef: o.extensionRef || "",
      paramsText: paramsToText(o.extensionParams),
      conditions: conditionsFromDetail(o.conditions),
    }));
}

function serializeRows(rows: CloneOverrideRow[]): string {
  return JSON.stringify(
    rows.map((r) => ({
      fieldName: r.fieldName.trim(),
      extensionRef: r.extensionRef.trim(),
      extensionParams: parseParamsText(r.paramsText),
      conditions: r.conditions.map((c) => ({
        variable: c.variable.trim(),
        operator: c.operator.trim(),
        value: c.value.trim(),
        boolean: c.boolean,
      })),
    })),
  );
}

function completeCloneRows(rows: CloneOverrideRow[]): RelationshipTypeCloneOverride[] {
  return rows
    .filter((r) => r.fieldName.trim() || r.extensionRef.trim() || r.paramsText.trim())
    .map((r) => {
      const conditions = r.conditions
        .filter((c) => c.variable.trim() || c.operator.trim() || c.value.trim())
        .map((c) => ({
          variable: c.variable.trim(),
          operator: c.operator.trim() || "=",
          value: c.value.trim(),
          booleanOperator: c.boolean,
        }));
      return {
        fieldName: r.fieldName.trim(),
        extensionRef: r.extensionRef.trim(),
        extensionParams: parseParamsText(r.paramsText),
        conditions,
        clearConditions: conditions.length === 0,
      };
    });
}

function cloneRowsIncomplete(rows: CloneOverrideRow[]): boolean {
  return completeCloneRows(rows).some(
    (r) => !(r.fieldName || "").trim() || !(r.extensionRef || "").trim(),
  );
}

function cloneConditionsIncomplete(rows: CloneOverrideRow[]): boolean {
  return rows.some((r) =>
    r.conditions.some(
      (c) =>
        (c.variable.trim() || c.operator.trim() || c.value.trim()) &&
        (!c.variable.trim() || !c.operator.trim()),
    ),
  );
}

type EffectEditorRow = {
  /** True for rows created with Add effect (PUT sends addEffect:true). */
  added: boolean;
  name: string;
  extensionRef: string;
  activationEndPoint: string;
  conditions: ConditionRow[];
  executionContexts: string[];
  functionParams: string[];
};

function conditionsFromDetail(
  conditions: RelationshipTypeEffectCondition[] | undefined,
): ConditionRow[] {
  if (conditions == null) return [];
  const list = Array.isArray(conditions) ? conditions : [conditions];
  return list
    .filter((c) => c != null && typeof c === "object")
    .map((c) => ({
      variable: c.variable || "",
      operator: c.operator || "=",
      value: c.value || "",
      boolean: c.booleanOperator || undefined,
    }))
    .filter((c) => c.variable.trim() || c.operator.trim() || c.value.trim());
}

function effectRowsFromDetail(
  effects: RelationshipTypeEffectSummary[] | undefined,
): EffectEditorRow[] {
  if (effects == null) return [];
  const list = Array.isArray(effects) ? effects : [effects];
  return list
    .filter(
      (e) =>
        e != null &&
        typeof e === "object" &&
        ((e.name || "").trim().length > 0 || (e.extensionRef || "").trim().length > 0),
    )
    .map((e) => ({
      added: false,
      name: e.name || "",
      extensionRef: e.extensionRef || "",
      activationEndPoint: e.activationEndPoint || "",
      conditions: conditionsFromDetail(e.conditions),
      executionContexts: Array.isArray(e.executionContexts)
        ? e.executionContexts.filter((x) => (x || "").trim().length > 0)
        : e.executionContexts
          ? [String(e.executionContexts)]
          : [],
      functionParams: Array.isArray(e.functionParams)
        ? e.functionParams.filter((x) => typeof x === "string")
        : [],
    }));
}

function serializeEffectRows(rows: EffectEditorRow[]): string {
  return JSON.stringify(
    rows.map((r) => ({
      added: r.added,
      name: r.name.trim(),
      extensionRef: r.extensionRef.trim(),
      activationEndPoint: r.activationEndPoint.trim(),
      conditions: r.conditions.map((c) => ({
        variable: c.variable.trim(),
        operator: c.operator.trim(),
        value: c.value.trim(),
        boolean: c.boolean,
      })),
      executionContexts: [...r.executionContexts].sort(),
      functionParams: r.functionParams,
    })),
  );
}

function completeEffectRows(rows: EffectEditorRow[]): RelationshipTypeEffectSummary[] {
  return rows.map((r) => {
    const conditions = r.conditions
      .filter((c) => c.variable.trim() || c.operator.trim() || c.value.trim())
      .map((c, i, arr) => ({
        variable: c.variable.trim(),
        operator: c.operator.trim() || "=",
        value: c.value.trim(),
        booleanOperator: c.boolean ?? (i < arr.length - 1 ? "AND" : undefined),
      }));
    return {
      name: r.name.trim() || undefined,
      extensionRef: r.extensionRef.trim() || undefined,
      activationEndPoint: r.activationEndPoint.trim() || undefined,
      conditions,
      executionContexts: r.executionContexts,
      functionParams: r.functionParams,
      addEffect: r.added || undefined,
      clearConditions: conditions.length === 0,
      clearExecutionContexts: r.executionContexts.length === 0,
    };
  });
}

function effectRowsIncomplete(rows: EffectEditorRow[]): boolean {
  return rows.some((r) =>
    r.conditions.some(
      (c) =>
        (c.variable.trim() || c.operator.trim() || c.value.trim()) &&
        (!c.variable.trim() || !c.operator.trim()),
    ),
  );
}

/** Added rows must carry an extension ref — the server match/create key. */
function effectIdentityIncomplete(rows: EffectEditorRow[]): boolean {
  return rows.some((r) => r.added && !r.extensionRef.trim());
}

type UserPropRow = {
  name: string;
  value: string;
};

function userPropRowsFromDetail(
  props: RelationshipTypePropertySummary[] | undefined,
): UserPropRow[] {
  if (props == null) return [];
  const list = Array.isArray(props) ? props : [props];
  return list
    .filter((p) => p != null && typeof p === "object")
    .map((p) => ({ name: p.name || "", value: p.value ?? "" }))
    .filter((r) => r.name.trim().length > 0 || r.value.trim().length > 0);
}

function serializeUserPropRows(rows: UserPropRow[]): string {
  return JSON.stringify(
    [...rows]
      .map((r) => ({ name: r.name.trim(), value: r.value }))
      .sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
      ),
  );
}

function completeUserPropRows(rows: UserPropRow[]): RelationshipTypePropertySummary[] {
  return [...rows]
    .filter((r) => r.name.trim() || r.value.trim())
    .map((r) => ({ name: r.name.trim(), value: r.value }));
}

function userPropsIncomplete(rows: UserPropRow[]): boolean {
  return completeUserPropRows(rows).some((r) => !(r.name || "").trim());
}

function userPropsDuplicated(rows: UserPropRow[]): boolean {
  const seen = new Set<string>();
  for (const r of completeUserPropRows(rows)) {
    // Case-sensitive: PSPropertySet.getProperty uses String.equals, so
    // `slotid` and `SlotId` are distinct server-side and must stay editable.
    const key = (r.name || "").trim();
    if (!key) continue;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
}

function applyUserPropsWrite(
  body: RelationshipTypeWriteBody,
  rows: UserPropRow[],
  isNew: boolean,
): void {
  const propRows = completeUserPropRows(rows);
  // Edit PUT: always send the round-tripped list (including []). Empty
  // replaces (clears) on the server, and round-tripping keeps existing
  // user properties that older saves would otherwise drop. Create sends
  // only non-empty (create ignores empty the same way).
  if (!isNew || propRows.length > 0) {
    body.userProperties = propRows;
  }
}

/** Clone-overrides half of writeBody (#7923). */
function applyCloneOverridesWrite(
  body: RelationshipTypeWriteBody,
  overrides: RelationshipTypeCloneOverride[],
  isNew: boolean,
): void {
  // Edit PUT: always send the list (including []). Empty + clearCloneOverrides
  // clears when JAX-RS/Jackson drops cloneOverrides:[] (same pattern as item-filter clearRules).
  if (!isNew || overrides.length > 0) {
    body.cloneOverrides = overrides;
  }
  if (!isNew && overrides.length === 0) {
    body.clearCloneOverrides = true;
  }
}

/**
 * Effects half of writeBody (#7923). Tombstones first (#7928): a remove +
 * re-add of the same extension ref in one save must delete before the
 * re-add, or the server rejects the add as a duplicate of the
 * still-persisted effect.
 */
function buildEffectWriteRows(
  removedEffects: { extensionRef?: string; name?: string }[],
  effectRows: EffectEditorRow[],
): RelationshipTypeEffectSummary[] {
  const rows: RelationshipTypeEffectSummary[] = removedEffects.map((gone) => ({
    ...gone,
    removeEffect: true,
  }));
  rows.push(...completeEffectRows(effectRows));
  return rows;
}

/** Create half of the writeBody identity block (#7923). */
function applyNewIdentityWrite(
  body: RelationshipTypeWriteBody,
  name: string,
  copyFrom: string,
  category: string,
): void {
  body.name = normalizeRelationshipTypeName(name);
  const cf = normalizeRelationshipTypeName(copyFrom);
  if (cf) {
    body.copyFrom = cf;
    return;
  }
  if (category.trim()) {
    body.category = category.trim();
  }
}

/** Edit half of the writeBody identity block (#7923). */
function applyEditIdentityWrite(
  body: RelationshipTypeWriteBody,
  category: string,
  detailName: string | undefined,
): void {
  if (category.trim()) {
    body.category = category.trim();
  }
  if (detailName) {
    body.name = detailName;
  }
}

/** Identity half of writeBody (#7923): create names vs edit carry-over. */
function applyIdentityWrite(
  body: RelationshipTypeWriteBody,
  opts: {
    isNew: boolean;
    name: string;
    copyFrom: string;
    category: string;
    detailName: string | undefined;
  },
): void {
  if (opts.isNew) {
    applyNewIdentityWrite(body, opts.name, opts.copyFrom, opts.category);
    return;
  }
  applyEditIdentityWrite(body, opts.category, opts.detailName);
}

function writeErrorFallback(err: unknown, isNew: boolean): string {
  if (isApiError(err)) {
    if (err.status === 409) {
      return isNew ? DEV_MSG.RT_DUPLICATE : DEV_MSG.RT_IMMUTABLE;
    }
    if (err.status === 403) {
      return DEV_MSG.RT_FORBIDDEN;
    }
    if (err.status === 400) {
      return DEV_MSG.RT_INVALID;
    }
    if (err.status === 404) {
      return DEV_MSG.RT_NOT_FOUND;
    }
  }
  return isNew ? DEV_MSG.RT_CREATE_ERROR : DEV_MSG.RT_SAVE_ERROR;
}

function deleteErrorFallback(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 409) {
      return DEV_MSG.RT_IMMUTABLE;
    }
    if (err.status === 403) {
      return DEV_MSG.RT_FORBIDDEN;
    }
    if (err.status === 404) {
      return DEV_MSG.RT_NOT_FOUND;
    }
  }
  return DEV_MSG.RT_DELETE_ERROR;
}

export function RelationshipTypeDetailPanel({
  idOrName,
  catalog,
  onBack,
  onSaved,
  onDeleted,
}: {
  /** null = create mode */
  idOrName: string | null;
  /** Catalog rows for copy-from select (optional). */
  catalog?: RelationshipTypeDef[];
  onBack: () => void;
  onSaved?: (detail: RelationshipTypeDef) => void | Promise<void>;
  onDeleted?: () => void | Promise<void>;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [createStep, setCreateStep] = useState(0);
  const [detail, setDetail] = useState<RelationshipTypeDef | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("");
  const [copyFrom, setCopyFrom] = useState("");
  const [allowCloning, setAllowCloning] = useState(false);
  const [useOwnerRevision, setUseOwnerRevision] = useState(false);
  const [useDependentRevision, setUseDependentRevision] = useState(false);
  const [cloneRows, setCloneRows] = useState<CloneOverrideRow[]>([]);
  const [effectRows, setEffectRows] = useState<EffectEditorRow[]>([]);
  /** Match keys of persisted effects removed in chrome; PUT sends removeEffect:true. */
  const [removedEffects, setRemovedEffects] = useState<
    { extensionRef?: string; name?: string }[]
  >([]);
  const [userPropRows, setUserPropRows] = useState<UserPropRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("general");
  const [loading, setLoading] = useState(idOrName != null);
  const inflight = useRef(false);

  useEffect(() => {
    if (idOrName == null) {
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
    setConfirmOpen(false);
    setLoading(true);
    getRelationshipTypeDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        setDetail(d);
        setName(d.name || "");
        setLabel(d.label || "");
        setDescription(d.description || "");
        setCategory(d.category || "");
        setCopyFrom("");
        setAllowCloning(Boolean(d.allowCloning));
        setUseOwnerRevision(Boolean(d.useOwnerRevision));
        setUseDependentRevision(Boolean(d.useDependentRevision));
        setCloneRows(rowsFromDetail(d.cloneOverrides));
        setEffectRows(effectRowsFromDetail(d.effects));
        setRemovedEffects([]);
        setUserPropRows(userPropRowsFromDetail(d.userProperties));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.RT_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const system = isSystemRelationshipType(detail);
  const userWritable = isNew || (detail != null && !system);
  const writeKey = idOrName || createdKey || normalizeRelationshipTypeName(name);

  const loadedLabel = detail?.label || "";
  const loadedDescription = detail?.description || "";
  const loadedCategory = detail?.category || "";
  const loadedAllowCloning = Boolean(detail?.allowCloning);
  const loadedUseOwnerRevision = Boolean(detail?.useOwnerRevision);
  const loadedUseDependentRevision = Boolean(detail?.useDependentRevision);
  const loadedCloneSerialized = serializeRows(rowsFromDetail(detail?.cloneOverrides));
  const loadedEffectsSerialized = serializeEffectRows(effectRowsFromDetail(detail?.effects));
  const loadedUserPropsSerialized = serializeUserPropRows(
    userPropRowsFromDetail(detail?.userProperties),
  );
  const cloneIncomplete = cloneRowsIncomplete(cloneRows);
  const cloneCondIncomplete = cloneConditionsIncomplete(cloneRows);
  const effectsIncomplete = effectRowsIncomplete(effectRows);
  const effectsIdentityIncomplete = effectIdentityIncomplete(effectRows);
  const propsIncomplete = userPropsIncomplete(userPropRows);
  const propsDuplicated = !propsIncomplete && userPropsDuplicated(userPropRows);
  const userPropsBlocked = propsIncomplete || propsDuplicated;
  const dirty =
    isNew ||
    removedEffects.length > 0 ||
    label !== loadedLabel ||
    description !== loadedDescription ||
    category !== loadedCategory ||
    allowCloning !== loadedAllowCloning ||
    useOwnerRevision !== loadedUseOwnerRevision ||
    useDependentRevision !== loadedUseDependentRevision ||
    serializeRows(cloneRows) !== loadedCloneSerialized ||
    serializeEffectRows(effectRows) !== loadedEffectsSerialized ||
    serializeUserPropRows(userPropRows) !== loadedUserPropsSerialized;

  const canSave =
    userWritable &&
    !busy &&
    dirty &&
    (isNew || heldLock) &&
    !cloneIncomplete &&
    !cloneCondIncomplete &&
    !effectsIncomplete &&
    !effectsIdentityIncomplete &&
    !userPropsBlocked &&
    isRelationshipTypeWriteReady({
      isNew,
      name,
      category,
      copyFrom,
    });

  // Step-0 Continue gate mirrors the identity half of canSave: name plus
  // category-or-copyFrom readiness. Clone rows stay on step 1 where the
  // save button enforces full readiness.
  const canAdvanceCreate =
    !busy &&
    isRelationshipTypeWriteReady({
      isNew: true,
      name,
      category,
      copyFrom,
    });

  const copyFromOptions = useMemo(() => {
    const rows = catalog ?? [];
    return [...rows]
      .filter((t) => (t.name || "").trim().length > 0)
      .sort((a, b) =>
        (a.name || "").localeCompare(b.name || "", undefined, { sensitivity: "base" }),
      );
  }, [catalog]);

  function writeBody(): RelationshipTypeWriteBody {
    const body: RelationshipTypeWriteBody = {
      label: label.trim() || undefined,
      description,
      allowCloning,
      useOwnerRevision,
      useDependentRevision,
    };
    applyCloneOverridesWrite(body, completeCloneRows(cloneRows), isNew);
    if (!isNew) {
      // Tombstones first (#7928) — see buildEffectWriteRows.
      body.effects = buildEffectWriteRows(removedEffects, effectRows);
    }
    applyUserPropsWrite(body, userPropRows, isNew);
    applyIdentityWrite(body, {
      isNew,
      name,
      copyFrom,
      category,
      detailName: detail?.name,
    });
    return body;
  }

  function applySaved(saved: RelationshipTypeDef): void {
    setDetail(saved);
    const savedName = saved.name || normalizeRelationshipTypeName(name);
    setName(savedName);
    setLabel(saved.label || "");
    setDescription(saved.description || "");
    setCategory(saved.category || "");
    setAllowCloning(Boolean(saved.allowCloning));
    setUseOwnerRevision(Boolean(saved.useOwnerRevision));
    setUseDependentRevision(Boolean(saved.useDependentRevision));
    setCloneRows(rowsFromDetail(saved.cloneOverrides));
    setEffectRows(effectRowsFromDetail(saved.effects));
    setRemovedEffects([]);
    setUserPropRows(userPropRowsFromDetail(saved.userProperties));
  }

  function handleEdit(): void {
    if (isNew || !userWritable || detail == null || busy || inflight.current) return;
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
    if (!canSave || inflight.current) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved =
        isNew || !writeKey
          ? await createRelationshipType(writeBody())
          : await updateRelationshipType(writeKey, writeBody());
      const wasNew = isNew;
      const savedName = saved.name || normalizeRelationshipTypeName(name);
      if (isNew) {
        setCreatedKey(savedName);
      }
      applySaved(saved);
      if (wasNew) {
        setNotice(DEV_MSG.RT_SAVED);
      } else {
        const savedAt = new Date().toISOString();
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
      }
      await onSaved?.(saved);
    } catch (err: unknown) {
      if (!isNew && isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, writeErrorFallback(err, isNew)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(ev: React.MouseEvent<HTMLElement>): void {
    if (isNew || !userWritable || !writeKey || inflight.current) return;
    captureDialogOpener(ev.currentTarget);
    setConfirmOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (isNew || !userWritable || !writeKey || inflight.current) return;
    setConfirmOpen(false);
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteRelationshipType(writeKey);
      setNotice(DEV_MSG.RT_DELETED);
      if (onDeleted) {
        await onDeleted();
      } else {
        onBack();
      }
    } catch (err: unknown) {
      setError(panelErrMsg(err, deleteErrorFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const effects = effectRows;
  const sysProps =
    detail != null && Array.isArray(detail.systemProperties) ? detail.systemProperties : [];
  const userProps =
    detail != null && Array.isArray(detail.userProperties) ? detail.userProperties : [];
  const gaps =
    detail != null && Array.isArray(detail.designGaps) ? detail.designGaps : [];

  const title = isNew
    ? DEV_MSG.RT_NEW
    : detail?.label || detail?.name || idOrName || DEV_MSG.RT_EDIT;

  const fieldsLocked = !isNew && !heldLock;
  const fieldsDisabled = busy || !userWritable || fieldsLocked;

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const rtHeader = (
    <header style={{ marginBottom: "16px" }}>
      {!isNew && detail?.name ? (
        <div style={{ fontFamily: "monospace", color: catalogColors.muted }}>
          {detail.name}
        </div>
      ) : null}
    </header>
  );
  const identityFields = (
    <>
      {system ? (
        <p
          data-testid="developer-rt-system-readonly"
          style={{ color: catalogColors.muted, marginBottom: "12px" }}
        >
          {DEV_MSG.RT_SYSTEM_READONLY}
        </p>
      ) : null}

      <div style={fieldStyle}>
        <label htmlFor="rt-name">{DEV_MSG.RT_FORM_NAME}</label>
        <input
          id="rt-name"
          data-testid="developer-rt-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || busy}
          readOnly={!isNew}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
          {isNew ? DEV_MSG.RT_NAME_HINT : DEV_MSG.RT_NAME_READONLY}
        </span>
        {isNew && name.trim() && !isValidRelationshipTypeName(name) ? (
          <span
            data-testid="developer-rt-name-invalid"
            style={{ color: "#c53030", fontSize: "0.85rem" }}
          >
            {DEV_MSG.RT_INVALID}
          </span>
        ) : null}
      </div>

      <div style={fieldStyle}>
        <label htmlFor="rt-label">{DEV_MSG.RT_FORM_LABEL}</label>
        <input
          id="rt-label"
          data-testid="developer-rt-label"
          style={inputStyle}
          value={label}
          disabled={fieldsDisabled}
          onChange={(e) => setLabel(e.target.value)}
        />
      </div>

      <div style={fieldStyle}>
        <label htmlFor="rt-desc">{DEV_MSG.RT_FORM_DESCRIPTION}</label>
        <input
          id="rt-desc"
          data-testid="developer-rt-description"
          style={inputStyle}
          value={description}
          disabled={fieldsDisabled}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>

      {isNew ? (
        <div style={fieldStyle}>
          <label htmlFor="rt-copy-from">{DEV_MSG.RT_FORM_COPY_FROM}</label>
          <select
            id="rt-copy-from"
            data-testid="developer-rt-copy-from"
            style={inputStyle}
            value={copyFrom}
            disabled={busy}
            onChange={(e) => {
              const next = e.target.value;
              setCopyFrom(next);
              if (next) {
                setCategory("");
              }
            }}
          >
            <option value="">{DEV_MSG.RT_COPY_NONE}</option>
            {copyFromOptions.map((t) => (
              <option key={t.name} value={t.name}>
                {t.name}
                {t.systemType ? ` (${DEV_MSG.RT_FLAG_SYSTEM})` : ""}
                {t.label && t.label !== t.name ? ` — ${t.label}` : ""}
              </option>
            ))}
          </select>
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.RT_COPY_FROM_HINT}
          </span>
        </div>
      ) : null}

      <div style={fieldStyle}>
        <label htmlFor="rt-category">{DEV_MSG.RT_FORM_CATEGORY}</label>
        <select
          id="rt-category"
          data-testid="developer-rt-category"
          style={inputStyle}
          value={category}
          disabled={fieldsDisabled || (isNew && copyFrom.trim().length > 0)}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="">{isNew ? DEV_MSG.RT_CATEGORY_REQUIRED : "—"}</option>
          {RELATIONSHIP_TYPE_CATEGORIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label} ({c.code})
            </option>
          ))}
        </select>
      </div>

      {!isNew || !copyFrom.trim() ? (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            marginBottom: "12px",
          }}
        >
          <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              type="checkbox"
              data-testid="developer-rt-allow-cloning"
              checked={allowCloning}
              disabled={fieldsDisabled}
              onChange={(e) => setAllowCloning(e.target.checked)}
            />
            {DEV_MSG.RT_FORM_ALLOW_CLONE}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              type="checkbox"
              data-testid="developer-rt-owner-revision"
              checked={useOwnerRevision}
              disabled={fieldsDisabled}
              onChange={(e) => setUseOwnerRevision(e.target.checked)}
            />
            {DEV_MSG.RT_FORM_OWNER_REV}
          </label>
          <label style={{ display: "flex", alignItems: "center", gap: "8px" }}>
            <input
              type="checkbox"
              data-testid="developer-rt-dependent-revision"
              checked={useDependentRevision}
              disabled={fieldsDisabled}
              onChange={(e) => setUseDependentRevision(e.target.checked)}
            />
            {DEV_MSG.RT_FORM_DEP_REV}
          </label>
        </div>
      ) : null}
    </>
  );
  const cloneSection = (
    <section data-testid="developer-rt-clone-overrides" style={{ marginBottom: "16px" }}>
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.RT_CLONE_OVERRIDES}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}>
        {DEV_MSG.RT_CLONE_HINT}
      </p>
      {cloneRows.length === 0 ? (
        <p
          data-testid="developer-rt-clone-empty"
          style={{ color: catalogColors.empty, margin: "0 0 8px" }}
        >
          {DEV_MSG.RT_CLONE_EMPTY}
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            data-testid="developer-rt-clone-table"
            style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
          >
            <thead>
              <tr style={tableHeaderRow}>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_CLONE_FIELD}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_CLONE_EXT}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_CLONE_PARAMS}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_CLONE_COND}</th>
                {userWritable ? <th style={{ padding: "8px" }} /> : null}
              </tr>
            </thead>
            <tbody>
              {cloneRows.map((row, i) => (
                <tr key={`clone-${i}`} style={tableRow}>
                  <td style={{ padding: "8px" }}>
                    <input
                      data-testid={`developer-rt-clone-field-${i}`}
                      aria-label={DEV_MSG.RT_CLONE_FIELD}
                      style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                      value={row.fieldName}
                      disabled={fieldsDisabled}
                      onChange={(e) => {
                        const next = [...cloneRows];
                        next[i] = { ...next[i], fieldName: e.target.value };
                        setCloneRows(next);
                      }}
                    />
                  </td>
                  <td style={{ padding: "8px" }}>
                    <input
                      data-testid={`developer-rt-clone-ext-${i}`}
                      aria-label={DEV_MSG.RT_CLONE_EXT}
                      style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                      value={row.extensionRef}
                      disabled={fieldsDisabled}
                      onChange={(e) => {
                        const next = [...cloneRows];
                        next[i] = { ...next[i], extensionRef: e.target.value };
                        setCloneRows(next);
                      }}
                    />
                  </td>
                  <td style={{ padding: "8px" }}>
                    <input
                      data-testid={`developer-rt-clone-params-${i}`}
                      aria-label={DEV_MSG.RT_CLONE_PARAMS}
                      style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                      value={row.paramsText}
                      disabled={fieldsDisabled}
                      onChange={(e) => {
                        const next = [...cloneRows];
                        next[i] = { ...next[i], paramsText: e.target.value };
                        setCloneRows(next);
                      }}
                    />
                  </td>
                  <td style={{ padding: "8px", verticalAlign: "top" }}>
                    <div data-testid={`developer-rt-clone-cond-${i}`}>
                      {row.conditions.length === 0 ? (
                        <p
                          data-testid={`developer-rt-clone-cond-empty-${i}`}
                          style={{
                            color: catalogColors.empty,
                            margin: 0,
                            fontSize: "0.85rem",
                          }}
                        >
                          {DEV_MSG.RT_CLONE_COND_EMPTY}
                        </p>
                      ) : (
                        row.conditions.map((c, ci) => (
                          <div
                            key={ci}
                            data-testid={`developer-rt-clone-cond-row-${i}-${ci}`}
                            style={{ display: "flex", gap: "4px", marginBottom: "4px" }}
                          >
                            <input
                              data-testid={`developer-rt-clone-cond-var-${i}-${ci}`}
                              value={c.variable}
                              disabled={fieldsDisabled}
                              aria-label={DEV_MSG.RT_EFFECT_COND_VAR}
                              onChange={(ev) => {
                                const next = [...cloneRows];
                                const conds = [...next[i].conditions];
                                conds[ci] = { ...conds[ci], variable: ev.target.value };
                                next[i] = { ...next[i], conditions: conds };
                                setCloneRows(next);
                              }}
                              style={{ ...inputStyle, width: "7rem" }}
                            />
                            <input
                              data-testid={`developer-rt-clone-cond-op-${i}-${ci}`}
                              value={c.operator}
                              disabled={fieldsDisabled}
                              aria-label={DEV_MSG.RT_EFFECT_COND_OP}
                              onChange={(ev) => {
                                const next = [...cloneRows];
                                const conds = [...next[i].conditions];
                                conds[ci] = { ...conds[ci], operator: ev.target.value };
                                next[i] = { ...next[i], conditions: conds };
                                setCloneRows(next);
                              }}
                              style={{ ...inputStyle, width: "4rem" }}
                            />
                            <input
                              data-testid={`developer-rt-clone-cond-value-${i}-${ci}`}
                              value={c.value}
                              disabled={fieldsDisabled}
                              aria-label={DEV_MSG.RT_EFFECT_COND_VALUE}
                              onChange={(ev) => {
                                const next = [...cloneRows];
                                const conds = [...next[i].conditions];
                                conds[ci] = { ...conds[ci], value: ev.target.value };
                                next[i] = { ...next[i], conditions: conds };
                                setCloneRows(next);
                              }}
                              style={{ ...inputStyle, width: "7rem" }}
                            />
                            {userWritable ? (
                              <button
                                type="button"
                                data-testid={`developer-rt-clone-cond-remove-${i}-${ci}`}
                                disabled={fieldsDisabled}
                                onClick={() => {
                                  const next = [...cloneRows];
                                  next[i] = {
                                    ...next[i],
                                    conditions: next[i].conditions.filter(
                                      (_, idx) => idx !== ci,
                                    ),
                                  };
                                  setCloneRows(next);
                                }}
                              >
                                {DEV_MSG.RT_CLONE_COND_REMOVE}
                              </button>
                            ) : null}
                          </div>
                        ))
                      )}
                      {userWritable ? (
                        <button
                          type="button"
                          data-testid={`developer-rt-clone-cond-add-${i}`}
                          disabled={fieldsDisabled}
                          onClick={() => {
                            const next = [...cloneRows];
                            next[i] = {
                              ...next[i],
                              conditions: [
                                ...next[i].conditions,
                                { variable: "", operator: "=", value: "" },
                              ],
                            };
                            setCloneRows(next);
                          }}
                        >
                          {DEV_MSG.RT_CLONE_COND_ADD}
                        </button>
                      ) : null}
                    </div>
                  </td>
                  {userWritable ? (
                    <td style={{ padding: "8px" }}>
                      <button
                        type="button"
                        data-testid={`developer-rt-clone-remove-${i}`}
                        aria-label={DEV_MSG.RT_CLONE_REMOVE}
                        disabled={fieldsDisabled}
                        onClick={() =>
                          setCloneRows(cloneRows.filter((_, idx) => idx !== i))
                        }
                        style={{
                          padding: "6px 10px",
                          background: "transparent",
                          border: `1px solid ${catalogColors.softBorder}`,
                          borderRadius: "4px",
                          cursor: fieldsDisabled ? "not-allowed" : "pointer",
                        }}
                      >
                        {DEV_MSG.RT_CLONE_REMOVE}
                      </button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {userWritable ? (
        <button
          type="button"
          data-testid="developer-rt-clone-add"
          disabled={fieldsDisabled}
          onClick={() =>
            setCloneRows([
              ...cloneRows,
              { fieldName: "", extensionRef: "", paramsText: "", conditions: [] },
            ])
          }
          style={{
            marginTop: "8px",
            padding: "6px 12px",
            background: "transparent",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            cursor: fieldsDisabled ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.RT_CLONE_ADD}
        </button>
      ) : null}
      {cloneIncomplete ? (
        <p
          data-testid="developer-rt-clone-incomplete"
          style={{ color: "#c53030", fontSize: "0.85rem", margin: "8px 0 0" }}
        >
          {DEV_MSG.RT_CLONE_INCOMPLETE}
        </p>
      ) : null}
      {cloneCondIncomplete ? (
        <p
          data-testid="developer-rt-clone-cond-incomplete"
          style={{ color: "#c53030", fontSize: "0.85rem", margin: "8px 0 0" }}
        >
          {DEV_MSG.RT_CLONE_COND_INCOMPLETE}
        </p>
      ) : null}
    </section>
  );
  const saveRow = (
    <>
    {userWritable ? (
      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
        <button
          type="button"
          data-testid="developer-rt-save"
          aria-label={DEV_MSG.RT_SAVE}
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
          {DEV_MSG.RT_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-rt-cancel"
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
          {DEV_MSG.RT_CANCEL}
        </button>
        {!isNew && writeKey ? (
          <button
            type="button"
            data-testid="developer-rt-delete"
            aria-label={DEV_MSG.RT_DELETE}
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
            {DEV_MSG.RT_DELETE}
          </button>
        ) : null}
      </div>
    ) : null}
    </>
  );
  const userPropsSection = (
    <section style={{ marginTop: "16px" }} data-testid="developer-rt-userprops">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.RT_USER_PROPS}</h3>
      {userWritable ? (
        <>
          <p style={{ color: catalogColors.muted, fontSize: "0.85rem", margin: "0 0 8px" }}>
            {DEV_MSG.RT_USER_PROPS_HINT}
          </p>
          {userPropRows.length === 0 ? (
            <p
              data-testid="developer-rt-userprop-empty"
              style={{ color: catalogColors.empty, margin: "0 0 8px" }}
            >
              {DEV_MSG.RT_USER_PROP_EMPTY}
            </p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                data-testid="developer-rt-userprops-table"
                style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
              >
                <thead>
                  <tr style={tableHeaderRow}>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_PROP}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_VALUE}</th>
                    <th style={{ padding: "8px" }} />
                  </tr>
                </thead>
                <tbody>
                  {userPropRows.map((row, i) => (
                    <tr key={`userprop-${i}`} style={tableRow}>
                      <td style={{ padding: "8px" }}>
                        <input
                          data-testid={`developer-rt-userprop-name-${i}`}
                          aria-label={DEV_MSG.RT_COL_PROP}
                          style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                          value={row.name}
                          disabled={fieldsDisabled}
                          onChange={(e) => {
                            const next = [...userPropRows];
                            next[i] = { ...next[i], name: e.target.value };
                            setUserPropRows(next);
                          }}
                        />
                      </td>
                      <td style={{ padding: "8px" }}>
                        <input
                          data-testid={`developer-rt-userprop-value-${i}`}
                          aria-label={DEV_MSG.RT_COL_VALUE}
                          style={{ ...inputStyle, width: "100%" }}
                          value={row.value}
                          disabled={fieldsDisabled}
                          onChange={(e) => {
                            const next = [...userPropRows];
                            next[i] = { ...next[i], value: e.target.value };
                            setUserPropRows(next);
                          }}
                        />
                      </td>
                      <td style={{ padding: "8px" }}>
                        <button
                          type="button"
                          data-testid={`developer-rt-userprop-remove-${i}`}
                          aria-label={DEV_MSG.RT_USER_PROP_REMOVE}
                          disabled={fieldsDisabled}
                          onClick={() =>
                            setUserPropRows(userPropRows.filter((_, idx) => idx !== i))
                          }
                          style={{
                            padding: "6px 10px",
                            background: "transparent",
                            border: `1px solid ${catalogColors.softBorder}`,
                            borderRadius: "4px",
                            cursor: fieldsDisabled ? "not-allowed" : "pointer",
                          }}
                        >
                          {DEV_MSG.RT_USER_PROP_REMOVE}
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
            data-testid="developer-rt-userprop-add"
            disabled={fieldsDisabled}
            onClick={() => setUserPropRows([...userPropRows, { name: "", value: "" }])}
            style={{
              marginTop: "8px",
              padding: "6px 12px",
              background: "transparent",
              border: `1px solid ${catalogColors.softBorder}`,
              borderRadius: "4px",
              cursor: fieldsDisabled ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.RT_USER_PROP_ADD}
          </button>
          {propsIncomplete ? (
            <p
              data-testid="developer-rt-userprop-incomplete"
              style={{ color: "#c53030", fontSize: "0.85rem", margin: "8px 0 0" }}
            >
              {DEV_MSG.RT_USER_PROP_INCOMPLETE}
            </p>
          ) : null}
          {!propsIncomplete && propsDuplicated ? (
            <p
              data-testid="developer-rt-userprop-incomplete"
              style={{ color: "#c53030", fontSize: "0.85rem", margin: "8px 0 0" }}
            >
              {DEV_MSG.RT_USER_PROP_DUP}
            </p>
          ) : null}
        </>
      ) : userProps.length === 0 ? (
        <p style={{ color: catalogColors.empty }}>{DEV_MSG.RT_NONE}</p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            data-testid="developer-rt-userprops-table"
            style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
          >
            <thead>
              <tr style={tableHeaderRow}>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_PROP}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_VALUE}</th>
              </tr>
            </thead>
            <tbody>
              {userProps.map((p, i) => (
                <tr key={`${p.name ?? "up"}-${i}`} style={tableRow}>
                  <td style={{ padding: "8px", fontFamily: "monospace" }}>
                    {p.name || "—"}
                  </td>
                  <td style={{ padding: "8px" }}>{p.value ?? "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
  useDeveloperDetailActive(true);

  useEffect(() => {
    setActiveTab("general");
  }, [idOrName]);

  if (isNew) {
    return (
      <div data-testid="developer-rt-detail">
        {error ? (
          <div role="alert" data-testid="developer-rt-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="developer-rt-editor-notice"
            style={{ color: "#276749" }}
          >
            {notice}
          </div>
        ) : null}
            <DeveloperCreateWizardShell
              testIdPrefix="developer-rt-create"
              title={DEV_MSG.RT_NEW}
              titleTestId="developer-rt-detail-title"
              exitLabel={DEV_MSG.RT_BACK}
              exitTestId="developer-rt-back"
              exitAriaLabel={DEV_MSG.RT_BACK}
              onExit={onBack}
              steps={RT_CREATE_STEPS}
              stepIndex={createStep}
              onStepChange={setCreateStep}
              canAdvance={canAdvanceCreate}
              busy={busy}
            >
              {createStep === 0 ? (
                identityFields
              ) : (
                <>
                  {cloneSection}
                  {userPropsSection}
                  {saveRow}
                </>
              )}
            </DeveloperCreateWizardShell>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.RT_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
      </div>
    );
  }

  const rtBanners = (
    <>
      {error ? (
        <div role="alert" data-testid="developer-rt-detail-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-rt-editor-notice"
          style={{ color: "#276749" }}
        >
          {notice}
        </div>
      ) : null}
    </>
  );

  const rtTabs: DeveloperObjectTab[] = !loading && detail
    ? [
        {
          id: "general",
          label: DEV_MSG.RT_TAB_GENERAL,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                {rtHeader}
                {identityFields}
              </div>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
        <section style={{ marginTop: "16px" }} data-testid="developer-rt-sysprops">
          <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.RT_SYS_PROPS}</h3>
          {sysProps.length === 0 ? (
            <p style={{ color: catalogColors.empty }}>{DEV_MSG.RT_NONE}</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                data-testid="developer-rt-sysprops-table"
                style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
              >
                <thead>
                  <tr style={tableHeaderRow}>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_PROP}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_VALUE}</th>
                  </tr>
                </thead>
                <tbody>
                  {sysProps.map((p, i) => (
                    <tr key={`${p.name ?? "p"}-${i}`} style={tableRow}>
                      <td style={{ padding: "8px", fontFamily: "monospace" }}>
                        {p.name || "—"}
                      </td>
                      <td style={{ padding: "8px" }}>{p.value ?? "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
              </div>
        {gaps.length > 0 ? (
        <section style={{ marginTop: "16px" }} data-testid="developer-rt-gaps">
          <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.RT_GAPS}</h3>
          <ul style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
            {gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        </section>
        ) : null}
            </div>
          ),
        },
        {
          id: "cloning",
          label: DEV_MSG.RT_TAB_CLONING,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                {cloneSection}
              </div>
            </div>
          ),
        },
        {
          id: "effects",
          label: DEV_MSG.RT_TAB_EFFECTS,
          count: effects.length,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
        <section data-testid="developer-rt-effects">
          <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.RT_EFFECTS}</h3>
          <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.RT_EFFECT_COND_HINT}
          </p>
          {effectsIncomplete ? (
            <p data-testid="developer-rt-effect-incomplete" style={errorAlert}>
              {DEV_MSG.RT_EFFECT_COND_INCOMPLETE}
            </p>
          ) : null}
          {effects.length === 0 ? (
            <p style={{ color: catalogColors.empty }}>{DEV_MSG.RT_NONE}</p>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <table
                data-testid="developer-rt-effects-table"
                style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
              >
                <thead>
                  <tr style={tableHeaderRow}>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_EFFECT}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_ENDPOINT}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_EXTREF}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_CONDITIONS}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_COL_EXECCONTEXT}</th>
                    <th style={{ padding: "8px" }}>{DEV_MSG.RT_EFFECT_PARAMS}</th>
                    {userWritable ? <th style={{ padding: "8px" }} /> : null}
                  </tr>
                </thead>
                <tbody>
                  {effects.map((e, i) => (
                    <tr key={`${e.name || e.extensionRef || "e"}-${i}`} style={tableRow}>
                      <td style={{ padding: "8px", fontFamily: "monospace" }}>
                        {e.name || "—"}
                      </td>
                      <td style={{ padding: "8px" }}>
                        {e.added ? (
                          <select
                            data-testid={`developer-rt-effect-endpoint-${i}`}
                            value={e.activationEndPoint}
                            disabled={fieldsDisabled}
                            aria-label={DEV_MSG.RT_COL_ENDPOINT}
                            onChange={(ev) => {
                              const next = [...effectRows];
                              next[i] = { ...next[i], activationEndPoint: ev.target.value };
                              setEffectRows(next);
                            }}
                            style={inputStyle}
                          >
                            <option value="owner">{DEV_MSG.RT_EFFECT_ENDPOINT_OWNER}</option>
                            <option value="dependent">
                              {DEV_MSG.RT_EFFECT_ENDPOINT_DEPENDENT}
                            </option>
                            <option value="either">{DEV_MSG.RT_EFFECT_ENDPOINT_EITHER}</option>
                          </select>
                        ) : (
                          e.activationEndPoint || "—"
                        )}
                      </td>
                      <td style={{ padding: "8px", ...monoCell, fontSize: "0.85rem" }}>
                        {e.added ? (
                          <input
                            data-testid={`developer-rt-effect-ext-${i}`}
                            value={e.extensionRef}
                            disabled={fieldsDisabled}
                            aria-label={DEV_MSG.RT_COL_EXTREF}
                            placeholder="Java/global/…"
                            onChange={(ev) => {
                              const next = [...effectRows];
                              next[i] = { ...next[i], extensionRef: ev.target.value };
                              setEffectRows(next);
                            }}
                            style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                          />
                        ) : (
                          e.extensionRef || "—"
                        )}
                      </td>
                      <td style={{ padding: "8px", verticalAlign: "top" }}>
                        {e.conditions.length === 0 ? (
                          <p
                            data-testid={`developer-rt-effect-cond-empty-${i}`}
                            style={{ color: catalogColors.empty, margin: 0 }}
                          >
                            {DEV_MSG.RT_EFFECT_COND_EMPTY}
                          </p>
                        ) : (
                          e.conditions.map((c, ci) => (
                            <div
                              key={ci}
                              data-testid={`developer-rt-effect-cond-${i}-${ci}`}
                              style={{ display: "flex", gap: "4px", marginBottom: "4px" }}
                            >
                              <input
                                data-testid={`developer-rt-effect-cond-var-${i}-${ci}`}
                                value={c.variable}
                                disabled={fieldsDisabled}
                                aria-label={DEV_MSG.RT_EFFECT_COND_VAR}
                                onChange={(ev) => {
                                  const next = [...effectRows];
                                  const conds = [...next[i].conditions];
                                  conds[ci] = { ...conds[ci], variable: ev.target.value };
                                  next[i] = { ...next[i], conditions: conds };
                                  setEffectRows(next);
                                }}
                                style={{ ...inputStyle, width: "7rem" }}
                              />
                              <input
                                data-testid={`developer-rt-effect-cond-op-${i}-${ci}`}
                                value={c.operator}
                                disabled={fieldsDisabled}
                                aria-label={DEV_MSG.RT_EFFECT_COND_OP}
                                onChange={(ev) => {
                                  const next = [...effectRows];
                                  const conds = [...next[i].conditions];
                                  conds[ci] = { ...conds[ci], operator: ev.target.value };
                                  next[i] = { ...next[i], conditions: conds };
                                  setEffectRows(next);
                                }}
                                style={{ ...inputStyle, width: "4rem" }}
                              />
                              <input
                                data-testid={`developer-rt-effect-cond-value-${i}-${ci}`}
                                value={c.value}
                                disabled={fieldsDisabled}
                                aria-label={DEV_MSG.RT_EFFECT_COND_VALUE}
                                onChange={(ev) => {
                                  const next = [...effectRows];
                                  const conds = [...next[i].conditions];
                                  conds[ci] = { ...conds[ci], value: ev.target.value };
                                  next[i] = { ...next[i], conditions: conds };
                                  setEffectRows(next);
                                }}
                                style={{ ...inputStyle, width: "7rem" }}
                              />
                              {userWritable ? (
                                <button
                                  type="button"
                                  data-testid={`developer-rt-effect-cond-remove-${i}-${ci}`}
                                  disabled={fieldsDisabled}
                                  onClick={() => {
                                    const next = [...effectRows];
                                    next[i] = {
                                      ...next[i],
                                      conditions: next[i].conditions.filter(
                                        (_, idx) => idx !== ci,
                                      ),
                                    };
                                    setEffectRows(next);
                                  }}
                                >
                                  {DEV_MSG.RT_EFFECT_COND_REMOVE}
                                </button>
                              ) : null}
                            </div>
                          ))
                        )}
                        {userWritable ? (
                          <button
                            type="button"
                            data-testid={`developer-rt-effect-cond-add-${i}`}
                            disabled={fieldsDisabled}
                            onClick={() => {
                              const next = [...effectRows];
                              next[i] = {
                                ...next[i],
                                conditions: [
                                  ...next[i].conditions,
                                  { variable: "", operator: "=", value: "" },
                                ],
                              };
                              setEffectRows(next);
                            }}
                          >
                            {DEV_MSG.RT_EFFECT_COND_ADD}
                          </button>
                        ) : null}
                      </td>
                      <td style={{ padding: "8px", verticalAlign: "top" }}>
                        <div data-testid={`developer-rt-effect-ctx-${i}`}>
                          {RELATIONSHIP_TYPE_EXECUTION_CONTEXTS.map((ctx) => {
                            const checked = e.executionContexts.includes(ctx);
                            return (
                              <label
                                key={ctx}
                                style={{ display: "block", fontSize: "0.8rem" }}
                              >
                                <input
                                  type="checkbox"
                                  data-testid={`developer-rt-effect-ctx-${i}-${ctx}`}
                                  disabled={fieldsDisabled}
                                  checked={checked}
                                  onChange={(ev) => {
                                    const next = [...effectRows];
                                    const set = new Set(next[i].executionContexts);
                                    if (ev.target.checked) {
                                      set.add(ctx);
                                    } else {
                                      set.delete(ctx);
                                    }
                                    next[i] = {
                                      ...next[i],
                                      executionContexts: Array.from(set),
                                    };
                                    setEffectRows(next);
                                  }}
                                />{" "}
                                {ctx}
                              </label>
                            );
                          })}
                        </div>
                      </td>
                      <td style={{ padding: "8px", verticalAlign: "top" }}>
                        <div data-testid={`developer-rt-effect-params-${i}`}>
                          <p
                            style={{
                              color: catalogColors.muted,
                              fontSize: "0.8rem",
                              margin: "0 0 4px",
                            }}
                          >
                            {DEV_MSG.RT_EFFECT_PARAMS_HINT}
                          </p>
                          {e.functionParams.length === 0 ? (
                            <p
                              data-testid={`developer-rt-effect-param-empty-${i}`}
                              style={{ color: catalogColors.empty, margin: "0 0 4px" }}
                            >
                              {DEV_MSG.RT_EFFECT_PARAM_EMPTY}
                            </p>
                          ) : (
                            e.functionParams.map((p, pi) => (
                              <div
                                key={pi}
                                data-testid={`developer-rt-effect-param-row-${i}-${pi}`}
                                style={{ display: "flex", gap: "4px", marginBottom: "4px" }}
                              >
                                <input
                                  data-testid={`developer-rt-effect-param-${i}-${pi}`}
                                  value={p}
                                  disabled={fieldsDisabled}
                                  aria-label={DEV_MSG.RT_COL_VALUE}
                                  onChange={(ev) => {
                                    const next = [...effectRows];
                                    const params = [...next[i].functionParams];
                                    params[pi] = ev.target.value;
                                    next[i] = { ...next[i], functionParams: params };
                                    setEffectRows(next);
                                  }}
                                  style={{
                                    ...inputStyle,
                                    fontFamily: "monospace",
                                    width: "100%",
                                  }}
                                />
                                {userWritable ? (
                                  <button
                                    type="button"
                                    data-testid={`developer-rt-effect-param-remove-${i}-${pi}`}
                                    disabled={fieldsDisabled}
                                    onClick={() => {
                                      const next = [...effectRows];
                                      next[i] = {
                                        ...next[i],
                                        functionParams: next[i].functionParams.filter(
                                          (_, idx) => idx !== pi,
                                        ),
                                      };
                                      setEffectRows(next);
                                    }}
                                  >
                                    {DEV_MSG.RT_EFFECT_PARAM_REMOVE}
                                  </button>
                                ) : null}
                              </div>
                            ))
                          )}
                          {userWritable ? (
                            <button
                              type="button"
                              data-testid={`developer-rt-effect-param-add-${i}`}
                              disabled={fieldsDisabled}
                              onClick={() => {
                                const next = [...effectRows];
                                next[i] = {
                                  ...next[i],
                                  functionParams: [...next[i].functionParams, ""],
                                };
                                setEffectRows(next);
                              }}
                            >
                              {DEV_MSG.RT_EFFECT_PARAM_ADD}
                            </button>
                          ) : null}
                        </div>
                      </td>
                      {userWritable ? (
                        <td style={{ padding: "8px", verticalAlign: "top" }}>
                          <button
                            type="button"
                            data-testid={`developer-rt-effect-remove-${i}`}
                            aria-label={DEV_MSG.RT_EFFECT_REMOVE}
                            disabled={fieldsDisabled}
                            onClick={() => {
                              if (e.added) {
                                setEffectRows(effectRows.filter((_, idx) => idx !== i));
                              } else {
                                setRemovedEffects([
                                  ...removedEffects,
                                  {
                                    extensionRef: e.extensionRef || undefined,
                                    name: e.name || undefined,
                                  },
                                ]);
                                setEffectRows(effectRows.filter((_, idx) => idx !== i));
                              }
                            }}
                            style={{
                              padding: "6px 10px",
                              background: "transparent",
                              border: `1px solid ${catalogColors.softBorder}`,
                              borderRadius: "4px",
                              cursor: fieldsDisabled ? "not-allowed" : "pointer",
                            }}
                          >
                            {DEV_MSG.RT_EFFECT_REMOVE}
                          </button>
                        </td>
                      ) : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {userWritable ? (
            <button
              type="button"
              data-testid="developer-rt-effect-add"
              disabled={fieldsDisabled}
              onClick={() =>
                setEffectRows([
                  ...effectRows,
                  {
                    added: true,
                    name: "",
                    extensionRef: "",
                    activationEndPoint: "either",
                    conditions: [],
                    executionContexts: [],
                    functionParams: [],
                  },
                ])
              }
              style={{
                marginTop: "8px",
                padding: "6px 12px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: fieldsDisabled ? "not-allowed" : "pointer",
              }}
            >
              {DEV_MSG.RT_EFFECT_ADD}
            </button>
          ) : null}
          {effectsIdentityIncomplete ? (
            <p data-testid="developer-rt-effect-identity-incomplete" style={errorAlert}>
              {DEV_MSG.RT_EFFECT_IDENTITY_INCOMPLETE}
            </p>
          ) : null}
        </section>
              </div>
            </div>
          ),
        },
        {
          id: "properties",
          label: DEV_MSG.RT_TAB_USERPROPS,
          count: userProps.length,
          content: (
            <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
              <div style={{ ...detailSectionGroup, padding: "16px" }}>
                {userPropsSection}
              </div>
            </div>
          ),
        },
      ]
    : [];

  const deleteExtra =
    !isNew && userWritable && writeKey ? (
      <button
        type="button"
        data-testid="developer-rt-delete"
        aria-label={DEV_MSG.RT_DELETE}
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
        {DEV_MSG.RT_DELETE}
      </button>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-rt"
      toolbarLabel={DEV_MSG.RT_LOCK_TOOLBAR}
      locked={heldLock}
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={
        dirty &&
        userWritable &&
        !cloneIncomplete &&
        !cloneCondIncomplete &&
        !effectsIncomplete &&
        !effectsIdentityIncomplete &&
        !userPropsBlocked &&
        isRelationshipTypeWriteReady({ isNew: false, name, category, copyFrom })
      }
      canEdit={userWritable && detail != null}
      onEdit={handleEdit}
      onSave={() => void handleSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
      extra={deleteExtra}
    />
  );

  return (
    <DeveloperObjectEditor
      testId="developer-rt-detail"
      testIdPrefix="developer-rt"
      backLabel={DEV_MSG.RT_BACK}
      backTestId="developer-rt-back"
      onBack={onBack}
      title={!loading && detail ? title : undefined}
      titleTestId={!loading && detail ? "developer-rt-detail-title" : undefined}
      toolbar={!loading && detail ? lockToolbar : undefined}
      banners={rtBanners}
      loading={
        loading || !detail ? (
          loading ? (
            <div data-testid="developer-rt-detail-loading">{DEV_MSG.RT_DETAIL_LOADING}</div>
          ) : (
            <></>
          )
        ) : undefined
      }
      tabs={rtTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.RT_TABS_LABEL}
      extra={
        <>
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.RT_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
        </>
      }
    />
  );
}
