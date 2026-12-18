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
import { objectGuidString } from "../api/displayFormatGuid";
import { extensionRefsForInterface, listExtensions } from "../api/developer/extensionsApi";
import {
  copyItemFilter,
  createItemFilter,
  deleteItemFilter,
  getItemFilterDetail,
  isItemFilterWriteReady,
  isValidFilterName,
  normalizeFilterName,
  renameItemFilter,
  updateItemFilter,
  type ItemFilterWriteBody,
} from "../api/developer/itemFiltersApi";
import type { ItemFilter, ItemFilterRule } from "../api/developer/types";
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
import { ObjectAclSection } from "./ObjectAclSection";
import { useDeveloperDetailActive } from "./DeveloperShellContext";
import { panelErrMsg } from "./errors";
import {
  cloneRules,
  emptyParam,
  emptyRule,
  rulesFingerprint,
  toWireRules,
} from "./itemFilterRules";
import { DEV_MSG } from "./messages";

const AUTHTYPE_OPTIONS: { value: string; label: string }[] = [
  { value: "", label: "—" },
  { value: "0", label: "All Content" },
  { value: "1", label: "All Public Content" },
  { value: "2", label: "Custom" },
  { value: "101", label: "Site Folder" },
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
  padding: "6px 10px",
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  cursor: "pointer",
  font: "inherit",
};

function authtypeValue(raw: number | undefined | null): string {
  return raw == null ? "" : String(raw);
}

/** Create-flow wizard steps: identity first, rules + create last (#7530, parent #1690). */
const IF_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.IF_WIZ_STEP_IDENTITY },
  { id: "rules", title: DEV_MSG.IF_WIZ_STEP_RULES },
];

export function ItemFilterDetailPanel({
  idOrName,
  onBack,
  onSaved,
  onDeleted,
}: {
  /** null = create mode */
  idOrName: string | null;
  onBack: () => void;
  onSaved?: (detail: ItemFilter) => void;
  onDeleted?: () => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const isNew = idOrName == null && createdKey == null;
  const [detail, setDetail] = useState<ItemFilter | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [parentName, setParentName] = useState("");
  const [legacyAuthtype, setLegacyAuthtype] = useState("");
  const [draftRules, setDraftRules] = useState<ItemFilterRule[]>([]);
  const [loadedRulesFp, setLoadedRulesFp] = useState(() => rulesFingerprint([]));
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(idOrName != null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  /** Registered IPSItemFilterRule extension refs for the rule-name datalist (#8402). */
  const [ruleOptions, setRuleOptions] = useState<string[]>([]);
  const [copyEditing, setCopyEditing] = useState(false);
  const [copyDraft, setCopyDraft] = useState("");
  const [renameEditing, setRenameEditing] = useState(false);
  const [renameDraft, setRenameDraft] = useState("");
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  /** Create-flow wizard step (0 = identity, 1 = rules and create). */
  const [createStep, setCreateStep] = useState(0);
  const [activeTab, setActiveTab] = useState<string>("general");
  useDeveloperDetailActive(true);
  const inflight = useRef(false);

  useEffect(() => {
    setActiveTab("general");
    // writeKey prefers createdKey (post copy/rename); reset it when the route
    // target changes so a stale committed name cannot override the new idOrName.
    setCreatedKey(null);
    setHeldLock(false);
    setCopyEditing(false);
    setCopyDraft("");
    setRenameEditing(false);
    setRenameDraft("");
    setLockInfo(null);
    setLockConflict(null);
    if (idOrName == null) {
      setDraftRules([]);
      setLoadedRulesFp(rulesFingerprint([]));
      return;
    }
    let cancelled = false;
    setDetail(null);
    setError(null);
    setNotice(null);
    setLoading(true);
    getItemFilterDetail(idOrName)
      .then((d) => {
        if (cancelled) return;
        const rules = cloneRules(d.rules);
        setDetail(d);
        setName(d.name || idOrName);
        setDescription(d.description || "");
        setParentName(d.parentFilter?.name || "");
        setLegacyAuthtype(authtypeValue(d.legacyAuthtype));
        setDraftRules(rules);
        setLoadedRulesFp(rulesFingerprint(rules));
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(panelErrMsg(err, DEV_MSG.IF_DETAIL_ERROR));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const loadedName = normalizeFilterName(detail?.name || idOrName || "");
  const loadedDescription = detail?.description || "";
  const loadedParent = detail?.parentFilter?.name || "";
  const loadedAuthtype = authtypeValue(detail?.legacyAuthtype);
  const rulesDirty = rulesFingerprint(draftRules) !== loadedRulesFp;
  const dirty =
    isNew ||
    normalizeFilterName(name) !== loadedName ||
    description !== loadedDescription ||
    parentName.trim() !== loadedParent ||
    legacyAuthtype !== loadedAuthtype ||
    rulesDirty;
  const canSave =
    !busy &&
    dirty &&
    isItemFilterWriteReady({ isNew, name }) &&
    (isNew || heldLock);
  const fieldsLocked = !isNew && !heldLock;
  const fieldDisabled = busy || fieldsLocked;
  // Step-0 Continue gate mirrors the identity half of canSave: name readiness
  // only (rules live on step 1 and may stay empty — empty clears on write).
  const canAdvanceCreate =
    !busy && isItemFilterWriteReady({ isNew: true, name });
  // createdKey first: after an in-panel rename/copy/create the panel tracks the
  // committed name there while the route prop (idOrName) still holds the old key (#8402).
  const writeKey = createdKey || idOrName || normalizeFilterName(name);

  // #8402: registered item-filter rule extensions for the rule-name datalist. Load
  // failures leave empty options — rule inputs stay free-text (custom fallback preserved).
  useEffect(() => {
    // Load in create mode too (detail stays null until save) so the wizard's
    // rule picker has suggestions; on edit wait for the loaded detail.
    if (!isNew && detail == null) {
      return;
    }
    let cancelled = false;
    listExtensions()
      .then((list) => {
        if (!cancelled) {
          setRuleOptions(extensionRefsForInterface(list, "IPSItemFilterRule"));
        }
      })
      .catch(() => {
        if (!cancelled) setRuleOptions([]);
      });
    return () => {
      cancelled = true;
    };
  }, [isNew, detail?.name]);

  function applySaved(saved: ItemFilter): void {
    const rules = cloneRules(saved.rules);
    setDetail(saved);
    setName(saved.name || name);
    setDescription(saved.description || "");
    setParentName(saved.parentFilter?.name || "");
    setLegacyAuthtype(authtypeValue(saved.legacyAuthtype));
    setDraftRules(rules);
    setLoadedRulesFp(rulesFingerprint(rules));
  }

  function writeBody(): ItemFilterWriteBody {
    const body: ItemFilterWriteBody = {
      name: isNew ? normalizeFilterName(name) : detail?.name || normalizeFilterName(name),
      description,
    };
    if (legacyAuthtype) {
      const parsed = Number(legacyAuthtype);
      if (!Number.isNaN(parsed)) {
        body.legacyAuthtype = parsed;
      }
    }
    const parent = parentName.trim();
    if (parent) {
      body.parentFilter = { name: parent };
    } else if (!isNew) {
      body.parentFilter = {};
    }
    // Always send rules on write so add/edit/clear persist. Empty + clearRules
    // clears (some JAX-RS paths drop rules:[] before the adaptor).
    const wireRules = toWireRules(draftRules);
    body.rules = wireRules;
    if (wireRules.length === 0) {
      body.clearRules = true;
    }
    return body;
  }

  function saveFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409 && isNew) return DEV_MSG.IF_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.IF_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.IF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.IF_NOT_FOUND;
    return DEV_MSG.IF_SAVE_ERROR;
  }

  function handleEdit(): void {
    if (isNew || detail == null || busy || inflight.current) return;
    setError(null);
    setNotice(null);
    // Copy/Rename act on the committed filter; close open inline editors so they
    // cannot run mid-edit and silently discard unsaved changes (#8402 review).
    setCopyEditing(false);
    setRenameEditing(false);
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
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED);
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
          ? await createItemFilter(writeBody())
          : await updateItemFilter(writeKey, writeBody());
      const wasNew = isNew;
      if (isNew) {
        setCreatedKey(saved.name || normalizeFilterName(name));
      }
      applySaved(saved);
      if (wasNew) {
        setNotice(DEV_MSG.IF_SAVED);
      } else {
        const savedAt = new Date().toISOString();
        setHeldLock(false);
        setLockConflict(null);
        setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
        setNotice(DEV_MSG.LOCK_SAVED_RELEASED);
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
      await deleteItemFilter(writeKey);
      setNotice(DEV_MSG.IF_DELETED);
      onDeleted?.();
    } catch (err: unknown) {
      const fallback =
        isApiError(err) && err.status === 403
          ? DEV_MSG.IF_FORBIDDEN
          : isApiError(err) && err.status === 404
            ? DEV_MSG.IF_NOT_FOUND
            : DEV_MSG.IF_DELETE_ERROR;
      setError(panelErrMsg(err, fallback));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  const copyReady =
    !busy &&
    !heldLock &&
    isValidFilterName(copyDraft) &&
    normalizeFilterName(copyDraft).toLowerCase() !== loadedName.toLowerCase();
  const renameReady =
    !busy &&
    !heldLock &&
    isValidFilterName(renameDraft) &&
    normalizeFilterName(renameDraft) !== loadedName;

  function copyFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) return DEV_MSG.IF_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.IF_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.IF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.IF_NOT_FOUND;
    return DEV_MSG.IF_COPY_ERROR;
  }

  function renameFallback(err: unknown): string {
    if (isApiError(err) && err.status === 409) return DEV_MSG.IF_DUPLICATE;
    if (isApiError(err) && err.status === 400) return DEV_MSG.IF_INVALID_NAME;
    if (isApiError(err) && err.status === 403) return DEV_MSG.IF_FORBIDDEN;
    if (isApiError(err) && err.status === 404) return DEV_MSG.IF_NOT_FOUND;
    return DEV_MSG.IF_RENAME_ERROR;
  }

  async function handleCopy(): Promise<void> {
    if (isNew || !writeKey || inflight.current || !copyReady) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const copied = await copyItemFilter(writeKey, normalizeFilterName(copyDraft));
      setCopyEditing(false);
      setCopyDraft("");
      setCreatedKey(copied.name || normalizeFilterName(copyDraft));
      applySaved(copied);
      setNotice(DEV_MSG.IF_COPIED);
      onSaved?.(copied);
    } catch (err: unknown) {
      setError(panelErrMsg(err, copyFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  async function handleRename(): Promise<void> {
    if (isNew || !writeKey || inflight.current || !renameReady) return;
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const renamed = await renameItemFilter(writeKey, normalizeFilterName(renameDraft));
      setRenameEditing(false);
      setRenameDraft("");
      setCreatedKey(renamed.name || normalizeFilterName(renameDraft));
      applySaved(renamed);
      setNotice(DEV_MSG.IF_RENAMED);
      onSaved?.(renamed);
    } catch (err: unknown) {
      setError(panelErrMsg(err, renameFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function updateRule(index: number, patch: Partial<ItemFilterRule>): void {
    setDraftRules((prev) =>
      prev.map((r, i) => (i === index ? { ...r, ...patch } : r)),
    );
  }

  function updateRuleParam(
    ruleIndex: number,
    paramIndex: number,
    patch: { name?: string; value?: string },
  ): void {
    setDraftRules((prev) =>
      prev.map((r, i) => {
        if (i !== ruleIndex) return r;
        const params = [...(r.params || [])];
        params[paramIndex] = { ...params[paramIndex], ...patch };
        return { ...r, params };
      }),
    );
  }

  // Create-wizard step bodies (#7530, parent #1690). Edit mode renders the
  // same blocks flat below, so panel testids never change between modes.
  const identityFields = (
    <>
      <div style={fieldStyle}>
        <label htmlFor="if-name">{DEV_MSG.IF_FORM_NAME}</label>
        <input
          id="if-name"
          data-testid="developer-if-name"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={name}
          disabled={!isNew || busy}
          onChange={(e) => setName(e.target.value)}
          autoComplete="off"
        />
        {!isNew ? (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.IF_NAME_READONLY}
          </span>
        ) : (
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.IF_NAME_HINT}
          </span>
        )}
      </div>
      <div style={fieldStyle}>
        <label htmlFor="if-desc">{DEV_MSG.IF_FORM_DESCRIPTION}</label>
        <input
          id="if-desc"
          data-testid="developer-if-description"
          style={inputStyle}
          value={description}
          disabled={fieldDisabled}
          onChange={(e) => setDescription(e.target.value)}
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="if-parent">{DEV_MSG.IF_FORM_PARENT}</label>
        <input
          id="if-parent"
          data-testid="developer-if-parent"
          style={{ ...inputStyle, fontFamily: "monospace" }}
          value={parentName}
          disabled={fieldDisabled}
          onChange={(e) => setParentName(e.target.value)}
          autoComplete="off"
        />
      </div>
      <div style={fieldStyle}>
        <label htmlFor="if-authtype">{DEV_MSG.IF_FORM_AUTHTYPE}</label>
        <select
          id="if-authtype"
          data-testid="developer-if-authtype"
          style={inputStyle}
          value={legacyAuthtype}
          disabled={fieldDisabled}
          onChange={(e) => setLegacyAuthtype(e.target.value)}
        >
          {AUTHTYPE_OPTIONS.map((opt) => (
            <option key={opt.value || "none"} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>
    </>
  );

  const saveRow = (
    <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginBottom: "16px" }}>
      <button
        type="button"
        data-testid="developer-if-save"
        aria-label={DEV_MSG.IF_SAVE}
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
        {DEV_MSG.IF_SAVE}
      </button>
      <button
        type="button"
        data-testid="developer-if-cancel"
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
        {DEV_MSG.IF_CANCEL}
      </button>
      {!isNew && writeKey ? (
        <button
          type="button"
          data-testid="developer-if-delete"
          aria-label={DEV_MSG.IF_DELETE}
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
          {DEV_MSG.IF_DELETE}
        </button>
      ) : null}
    </div>
  );

  const rulesSection = (
    <section data-testid="developer-if-rules">
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.IF_RULES}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DEV_MSG.IF_RULES_HINT}
      </p>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DEV_MSG.IF_RULE_PICKER_HINT}
      </p>
      <datalist id="developer-if-rule-options" data-testid="developer-if-rule-options">
        {ruleOptions.map((ref) => (
          <option key={ref} value={ref} />
        ))}
      </datalist>
      {draftRules.length === 0 ? (
        <p
          style={{ color: catalogColors.empty }}
          data-testid="developer-if-rules-empty"
        >
          {DEV_MSG.IF_NONE}
        </p>
      ) : (
        <div style={{ overflowX: "auto" }}>
          <table
            data-testid="developer-if-rules-table"
            style={{
              width: "100%",
              borderCollapse: "collapse",
              fontSize: "0.9rem",
            }}
          >
            <thead>
              <tr style={tableHeaderRow}>
                <th style={{ padding: "8px" }}>{DEV_MSG.IF_COL_RULE}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.IF_COL_PARAMS}</th>
                <th style={{ padding: "8px" }}>{DEV_MSG.IF_COL_ACTIONS}</th>
              </tr>
            </thead>
            <tbody>
              {draftRules.map((r, i) => (
                <tr
                  key={r.ruleId?.stringValue || `draft-rule-${i}`}
                  data-testid={`developer-if-rule-row-${i}`}
                  style={tableRow}
                >
                  <td style={{ padding: "8px", verticalAlign: "top" }}>
                    <input
                      data-testid={`developer-if-rule-name-${i}`}
                      style={{ ...inputStyle, fontFamily: "monospace", width: "100%" }}
                      value={r.name ?? ""}
                      disabled={fieldDisabled}
                      onChange={(e) => updateRule(i, { name: e.target.value })}
                      autoComplete="off"
                      aria-label={DEV_MSG.IF_COL_RULE}
                      list="developer-if-rule-options"
                    />
                  </td>
                  <td style={{ padding: "8px", verticalAlign: "top" }}>
                    <div data-testid={`developer-if-rule-params-${i}`}>
                      {(r.params || []).map((p, pi) => (
                        <div
                          key={`param-${i}-${pi}`}
                          data-testid={`developer-if-rule-param-${i}-${pi}`}
                          style={{
                            display: "flex",
                            gap: "6px",
                            flexWrap: "wrap",
                            marginBottom: "6px",
                            alignItems: "center",
                          }}
                        >
                          <input
                            data-testid={`developer-if-rule-param-name-${i}-${pi}`}
                            style={{ ...inputStyle, fontFamily: "monospace", flex: "1 1 100px" }}
                            value={p.name ?? ""}
                            disabled={fieldDisabled}
                            placeholder={DEV_MSG.IF_PARAM_NAME}
                            onChange={(e) =>
                              updateRuleParam(i, pi, { name: e.target.value })
                            }
                            autoComplete="off"
                          />
                          <input
                            data-testid={`developer-if-rule-param-value-${i}-${pi}`}
                            style={{ ...inputStyle, flex: "1 1 100px" }}
                            value={p.value ?? ""}
                            disabled={fieldDisabled}
                            placeholder={DEV_MSG.IF_PARAM_VALUE}
                            onChange={(e) =>
                              updateRuleParam(i, pi, { value: e.target.value })
                            }
                            autoComplete="off"
                          />
                          <button
                            type="button"
                            data-testid={`developer-if-rule-param-remove-${i}-${pi}`}
                            aria-label={DEV_MSG.IF_PARAM_REMOVE}
                            disabled={fieldDisabled}
                            onClick={() =>
                              updateRule(i, {
                                params: (r.params || []).filter((_, idx) => idx !== pi),
                              })
                            }
                            style={actionButton}
                          >
                            {DEV_MSG.IF_PARAM_REMOVE}
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        data-testid={`developer-if-rule-param-add-${i}`}
                        aria-label={DEV_MSG.IF_PARAM_ADD}
                        disabled={fieldDisabled}
                        onClick={() =>
                          updateRule(i, {
                            params: [...(r.params || []), emptyParam()],
                          })
                        }
                        style={actionButton}
                      >
                        {DEV_MSG.IF_PARAM_ADD}
                      </button>
                    </div>
                  </td>
                  <td style={{ padding: "8px", verticalAlign: "top" }}>
                    <button
                      type="button"
                      data-testid={`developer-if-rule-remove-${i}`}
                      aria-label={DEV_MSG.IF_RULE_REMOVE}
                      disabled={fieldDisabled}
                      onClick={() =>
                        setDraftRules((prev) => prev.filter((_, idx) => idx !== i))
                      }
                      style={actionButton}
                    >
                      {DEV_MSG.IF_RULE_REMOVE}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div
        style={{
          marginTop: "12px",
          display: "flex",
          gap: "8px",
          flexWrap: "wrap",
        }}
      >
        <button
          type="button"
          data-testid="developer-if-rule-add"
          aria-label={DEV_MSG.IF_RULE_ADD}
          disabled={fieldDisabled}
          onClick={() => setDraftRules((prev) => [...prev, emptyRule()])}
          style={{
            ...actionButton,
            padding: "8px 12px",
            background: fieldDisabled ? catalogColors.disabled : catalogColors.accent,
            color: "#fff",
            border: "none",
            cursor: fieldDisabled ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.IF_RULE_ADD}
        </button>
        {draftRules.length > 0 ? (
          <button
            type="button"
            data-testid="developer-if-rules-clear"
            aria-label={DEV_MSG.IF_RULES_CLEAR}
            disabled={fieldDisabled}
            onClick={() => setDraftRules([])}
            style={actionButton}
          >
            {DEV_MSG.IF_RULES_CLEAR}
          </button>
        ) : null}
      </div>
    </section>
  );

  const title = isNew
    ? DEV_MSG.IF_NEW
    : detail?.name || idOrName || DEV_MSG.IF_EDIT;

  if (isNew) {
    return (
      <div data-testid="developer-if-detail">
        {error ? (
          <div role="alert" data-testid="developer-if-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}

        {notice ? (
          <div data-testid="developer-if-editor-notice" style={{ color: "#276749" }}>
            {notice}
          </div>
        ) : null}

        {loading ? (
          <div data-testid="developer-if-detail-loading">{DEV_MSG.IF_DETAIL_LOADING}</div>
        ) : null}

        {!loading ? (
          <DeveloperCreateWizardShell
            testIdPrefix="developer-if-create"
            title={DEV_MSG.IF_NEW}
            titleTestId="developer-if-detail-title"
            exitLabel={DEV_MSG.IF_BACK}
            exitTestId="developer-if-back"
            exitAriaLabel={DEV_MSG.IF_BACK}
            onExit={onBack}
            steps={IF_CREATE_STEPS}
            stepIndex={createStep}
            onStepChange={setCreateStep}
            canAdvance={canAdvanceCreate}
            busy={busy}
          >
            {createStep === 0 ? (
              identityFields
            ) : (
              <>
                {rulesSection}
                {saveRow}
              </>
            )}
          </DeveloperCreateWizardShell>
        ) : null}
        <CatalogConfirmDialog
          open={confirmOpen}
          busy={busy}
          message={DEV_MSG.IF_DELETE_CONFIRM}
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
            label: DEV_MSG.IF_TAB_GENERAL,
            content: (
              <>
                {detail?.filterId?.stringValue ? (
                  <dl style={metaGrid}>
                    <dt>{DEV_MSG.IF_COL_GUID}</dt>
                    <dd style={{ margin: 0, ...monoCell }}>{detail.filterId.stringValue}</dd>
                  </dl>
                ) : null}
                {identityFields}
                <section data-testid="developer-if-copy" style={{ marginTop: "16px" }}>
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.IF_COPY}</h3>
                  <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {DEV_MSG.IF_COPY_HINT}
                  </p>
                  {copyEditing ? (
                    <>
                      <label htmlFor="if-copy-name" style={{ display: "block", marginBottom: 4 }}>
                        {DEV_MSG.IF_COPY_NAME}
                      </label>
                      <input
                        id="if-copy-name"
                        data-testid="developer-if-copy-name"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={copyDraft}
                        disabled={busy}
                        autoComplete="off"
                        autoFocus
                        onChange={(e) => setCopyDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-if-copy-save"
                          disabled={!copyReady}
                          onClick={() => void handleCopy()}
                          style={{
                            padding: "8px 16px",
                            background: copyReady ? catalogColors.accent : catalogColors.disabled,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: copyReady ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.IF_COPY_SAVE}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-if-copy-cancel"
                          disabled={busy}
                          onClick={() => {
                            setCopyEditing(false);
                            setCopyDraft("");
                          }}
                          style={actionButton}
                        >
                          {DEV_MSG.IF_CANCEL}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-if-copy-edit"
                      aria-label={DEV_MSG.IF_COPY}
                      disabled={busy || heldLock}
                      onClick={() => {
                        setCopyDraft("");
                        setCopyEditing(true);
                      }}
                      style={actionButton}
                    >
                      {DEV_MSG.IF_COPY}
                    </button>
                  )}
                </section>
                <section data-testid="developer-if-rename" style={{ marginTop: "16px" }}>
                  <h3 style={{ fontSize: "1rem", marginBottom: "8px" }}>{DEV_MSG.IF_RENAME}</h3>
                  <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                    {DEV_MSG.IF_RENAME_HINT}
                  </p>
                  {renameEditing ? (
                    <>
                      <label htmlFor="if-rename-name" style={{ display: "block", marginBottom: 4 }}>
                        {DEV_MSG.IF_FORM_NAME}
                      </label>
                      <input
                        id="if-rename-name"
                        data-testid="developer-if-rename-name"
                        style={{ ...inputStyle, fontFamily: "monospace" }}
                        value={renameDraft}
                        disabled={busy}
                        autoComplete="off"
                        autoFocus
                        onChange={(e) => setRenameDraft(e.target.value)}
                      />
                      <div style={{ display: "flex", gap: "8px", flexWrap: "wrap", marginTop: "8px" }}>
                        <button
                          type="button"
                          data-testid="developer-if-rename-save"
                          disabled={!renameReady}
                          onClick={() => void handleRename()}
                          style={{
                            padding: "8px 16px",
                            background: renameReady ? catalogColors.accent : catalogColors.disabled,
                            color: "#fff",
                            border: "none",
                            borderRadius: "4px",
                            cursor: renameReady ? "pointer" : "not-allowed",
                          }}
                        >
                          {DEV_MSG.IF_RENAME}
                        </button>
                        <button
                          type="button"
                          data-testid="developer-if-rename-cancel"
                          disabled={busy}
                          onClick={() => {
                            setRenameEditing(false);
                            setRenameDraft("");
                          }}
                          style={actionButton}
                        >
                          {DEV_MSG.IF_CANCEL}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      data-testid="developer-if-rename-edit"
                      aria-label={DEV_MSG.IF_RENAME}
                      disabled={busy || heldLock}
                      onClick={() => {
                        setRenameDraft("");
                        setRenameEditing(true);
                      }}
                      style={actionButton}
                    >
                      {DEV_MSG.IF_RENAME}
                    </button>
                  )}
                </section>
              </>
            ),
          },
          {
            id: "rules",
            label: DEV_MSG.IF_TAB_RULES,
            count: draftRules.length,
            content: rulesSection,
          },
          {
            id: "security",
            label: DEV_MSG.IF_TAB_SECURITY,
            content: (
              <ObjectAclSection
                objectGuid={objectGuidString(detail?.filterId)}
                objectKind="item-filter"
                testIdPrefix="developer-if-acl"
              />
            ),
          },
        ]
      : [];

  const deleteExtra =
    !isNew && !loading && detail != null && writeKey ? (
      <button
        type="button"
        data-testid="developer-if-delete"
        aria-label={DEV_MSG.IF_DELETE}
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
        {DEV_MSG.IF_DELETE}
      </button>
    ) : null;

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-if"
      toolbarLabel={DEV_MSG.IF_LOCK_TOOLBAR}
      locked={heldLock}
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={busy}
      dirty={dirty && isItemFilterWriteReady({ isNew: false, name })}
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
        testId="developer-if-detail"
        testIdPrefix="developer-if"
        title={!loading && detail ? title : undefined}
        titleTestId="developer-if-detail-title"
        backLabel={DEV_MSG.IF_BACK}
        backAriaLabel={DEV_MSG.IF_BACK}
        backTestId="developer-if-back"
        onBack={onBack}
        toolbar={!loading && detail ? lockToolbar : undefined}
        banners={
          <>
            {error ? (
              <div role="alert" data-testid="developer-if-detail-error" style={errorAlert}>
                {error}
              </div>
            ) : null}

            {notice ? (
              <div data-testid="developer-if-editor-notice" style={{ color: "#276749" }}>
                {notice}
              </div>
            ) : null}
          </>
        }
        loading={
          loading ? (
            <div data-testid="developer-if-detail-loading">{DEV_MSG.IF_DETAIL_LOADING}</div>
          ) : undefined
        }
        tabListLabel={DEV_MSG.IF_TABS_LABEL}
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={setActiveTab}
      />
      <CatalogConfirmDialog
        open={confirmOpen}
        busy={busy}
        message={DEV_MSG.IF_DELETE_CONFIRM}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  );
}
