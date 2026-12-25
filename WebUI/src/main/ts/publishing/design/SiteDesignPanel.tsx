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

import React, { useEffect, useState } from "react";
import {
  deleteSiteProperty,
  listContexts,
  listDesignSites,
  listSiteProperties,
  putSiteProperty,
  type ContextSummary,
  type SiteDesignSummary,
  type SitePropertyDto,
} from "../../api/publishing/designApi";
import { message, MSG } from "../../i18n/message";
import {
  CONTEXT_VARIABLE_EXISTS,
  contextVariableNameListed,
  contextVariablesAfterSuccessfulCreate,
  validateContextVariable,
} from "../contextVariable";
import {
  buildContextVariableClearBody,
  contextVariablesAfterSuccessfulClear,
  mapContextVariableClearError,
  validateContextVariableClear,
} from "../contextVariableClear";
import {
  contextVariablesAfterSuccessfulDelete,
  mapContextVariableDeleteError,
  validateContextVariableDelete,
} from "../contextVariableDelete";
import {
  buildContextVariableRenameBody,
  contextVariablesAfterSuccessfulRename,
  mapContextVariableRenameError,
  validateContextVariableRename,
} from "../contextVariableRename";
import { mapContextVariableSaveError } from "../contextVariableSaveErrors";
import {
  buildContextVariableValueBody,
  contextVariablesAfterSuccessfulValueChange,
  mapContextVariableValueSaveError,
  validateContextVariableValue,
} from "../contextVariableValue";
import {
  buttonStyle,
  emptyStyle,
  errorStyle,
  formRowStyle,
  listItemStyle,
  listStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";

/** Design sites list + context variables (site properties) editor. */
export function SiteDesignPanel(): React.ReactElement {
  const [sites, setSites] = useState<SiteDesignSummary[]>([]);
  const [selectedId, setSelectedId] = useState("");
  const [contexts, setContexts] = useState<ContextSummary[]>([]);
  const [contextId, setContextId] = useState("");
  const [props, setProps] = useState<SitePropertyDto[]>([]);
  const [propName, setPropName] = useState("");
  const [propValue, setPropValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [valueTarget, setValueTarget] = useState<string | null>(null);
  const [valueDraft, setValueDraft] = useState("");
  const [valueError, setValueError] = useState<string | null>(null);
  const [valueSaving, setValueSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleteSaving, setDeleteSaving] = useState(false);
  const [renameTarget, setRenameTarget] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameSaving, setRenameSaving] = useState(false);
  const [clearTarget, setClearTarget] = useState<string | null>(null);
  const [clearError, setClearError] = useState<string | null>(null);
  const [clearSaving, setClearSaving] = useState(false);

  useEffect(() => {
    setLoading(true);
    Promise.all([listDesignSites(), listContexts()])
      .then(([s, c]) => {
        setSites(s);
        setContexts(c);
        if (s.length > 0) {
          setSelectedId(String(s[0].siteId ?? ""));
        }
        if (c.length > 0) {
          setContextId(String(c[0].contextId ?? ""));
        }
      })
      .catch(() => setError(message(MSG.PUBLISH_ERROR)))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setValueTarget(null);
    setValueDraft("");
    setValueError(null);
    setDeleteTarget(null);
    setDeleteError(null);
    setRenameTarget(null);
    setRenameDraft("");
    setRenameError(null);
    setClearTarget(null);
    setClearError(null);
    if (!selectedId || !contextId) {
      setProps([]);
      return;
    }
    listSiteProperties(selectedId, contextId)
      .then(setProps)
      .catch(() => setProps([]));
  }, [selectedId, contextId]);

  const selected = sites.find((s) => s.siteId === selectedId);
  const valueName = (valueTarget ?? "").trim();
  const valueCurrent =
    props.find((row) => (row.name ?? "").trim() === valueName)?.value ?? "";
  const valueOthers = props.filter((row) => (row.name ?? "").trim() !== valueName);
  const deleteName = (deleteTarget ?? "").trim();
  const deleteOthers = props.filter((row) => (row.name ?? "").trim() !== deleteName);
  const renameName = (renameTarget ?? "").trim();
  const renameCurrent =
    props.find((row) => (row.name ?? "").trim() === renameName)?.value ?? "";
  const renameOthers = props.filter((row) => (row.name ?? "").trim() !== renameName);
  const clearName = (clearTarget ?? "").trim();
  const clearCurrent =
    props.find((row) => (row.name ?? "").trim() === clearName)?.value ?? "";
  const clearOthers = props.filter((row) => (row.name ?? "").trim() !== clearName);

  async function saveProp(): Promise<void> {
    if (saving || valueSaving || deleteSaving || renameSaving || clearSaving) {
      return;
    }
    if (!selectedId || !contextId) {
      setError("Site, context, and property name are required");
      return;
    }
    const validated = validateContextVariable(propName, propValue);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    if (contextVariableNameListed(props, validated.name)) {
      setError(CONTEXT_VARIABLE_EXISTS);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await putSiteProperty(selectedId, {
        name: validated.name,
        contextId,
        value: validated.value,
      });
      let refreshed: SitePropertyDto[] | null = null;
      try {
        refreshed = await listSiteProperties(selectedId, contextId);
      } catch {
        refreshed = null;
      }
      setProps(
        contextVariablesAfterSuccessfulCreate(
          refreshed,
          {
            name: saved.name ?? validated.name,
            contextId: saved.contextId ?? contextId,
            value: saved.value ?? validated.value,
          },
          props,
        ),
      );
      setPropName("");
      setPropValue("");
    } catch (e) {
      setError(mapContextVariableSaveError(e));
    } finally {
      setSaving(false);
    }
  }

  function openValueChange(row: SitePropertyDto): void {
    if (valueSaving || deleteSaving || renameSaving || clearSaving) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
    setRenameTarget(null);
    setRenameDraft("");
    setRenameError(null);
    setClearTarget(null);
    setClearError(null);
    setValueTarget(row.name ?? "");
    setValueDraft("");
    setValueError(null);
  }

  function closeValueChange(): void {
    if (valueSaving) {
      return;
    }
    setValueTarget(null);
    setValueDraft("");
    setValueError(null);
  }

  async function saveValue(): Promise<void> {
    if (valueSaving || saving || deleteSaving || renameSaving || clearSaving || !valueTarget) {
      return;
    }
    if (!selectedId || !contextId) {
      setValueError("Site, context, and property name are required");
      return;
    }
    const validated = validateContextVariableValue(valueTarget, valueDraft, props);
    if (!validated.ok) {
      setValueError(validated.error);
      return;
    }
    const previous = props;
    setValueSaving(true);
    setValueError(null);
    try {
      const saved = await putSiteProperty(
        selectedId,
        buildContextVariableValueBody(validated.name, contextId, validated.value),
      );
      let refreshed: SitePropertyDto[] | null = null;
      try {
        refreshed = await listSiteProperties(selectedId, contextId);
      } catch {
        refreshed = null;
      }
      setProps(
        contextVariablesAfterSuccessfulValueChange(
          refreshed,
          {
            name: (saved.name ?? validated.name).trim(),
            contextId: saved.contextId ?? contextId,
            value: saved.value ?? validated.value,
          },
          previous,
        ),
      );
      setValueTarget(null);
      setValueDraft("");
    } catch (e) {
      setValueError(mapContextVariableValueSaveError(e));
    } finally {
      setValueSaving(false);
    }
  }

  function openDelete(row: SitePropertyDto): void {
    if (deleteSaving || valueSaving || renameSaving || clearSaving) {
      return;
    }
    const name = (row.name ?? "").trim();
    if (!name) {
      return;
    }
    setValueTarget(null);
    setValueDraft("");
    setValueError(null);
    setRenameTarget(null);
    setRenameDraft("");
    setRenameError(null);
    setClearTarget(null);
    setClearError(null);
    setDeleteTarget(name);
    setDeleteError(null);
  }

  function closeDelete(): void {
    if (deleteSaving) {
      return;
    }
    setDeleteTarget(null);
    setDeleteError(null);
  }

  async function confirmDelete(): Promise<void> {
    if (deleteSaving || saving || valueSaving || renameSaving || clearSaving || !deleteTarget) {
      return;
    }
    if (!selectedId || !contextId) {
      setDeleteError("Site, context, and property name are required");
      return;
    }
    const validated = validateContextVariableDelete(deleteTarget, props);
    if (!validated.ok) {
      setDeleteError(validated.error);
      return;
    }
    const previous = props;
    setDeleteSaving(true);
    setDeleteError(null);
    try {
      await deleteSiteProperty(selectedId, validated.name, contextId);
      let refreshed: SitePropertyDto[] | null = null;
      try {
        refreshed = await listSiteProperties(selectedId, contextId);
      } catch {
        refreshed = null;
      }
      setProps(contextVariablesAfterSuccessfulDelete(refreshed, validated.name, previous));
      setDeleteTarget(null);
    } catch (e) {
      setDeleteError(mapContextVariableDeleteError(e));
    } finally {
      setDeleteSaving(false);
    }
  }

  function openRename(row: SitePropertyDto): void {
    if (renameSaving || valueSaving || deleteSaving || clearSaving) {
      return;
    }
    const name = (row.name ?? "").trim();
    if (!name) {
      return;
    }
    setValueTarget(null);
    setValueDraft("");
    setValueError(null);
    setDeleteTarget(null);
    setDeleteError(null);
    setClearTarget(null);
    setClearError(null);
    setRenameTarget(name);
    setRenameDraft("");
    setRenameError(null);
  }

  function closeRename(): void {
    if (renameSaving) {
      return;
    }
    setRenameTarget(null);
    setRenameDraft("");
    setRenameError(null);
  }

  async function saveRename(): Promise<void> {
    if (renameSaving || saving || valueSaving || deleteSaving || clearSaving || !renameTarget) {
      return;
    }
    if (!selectedId || !contextId) {
      setRenameError("Site, context, and property name are required");
      return;
    }
    const validated = validateContextVariableRename(renameTarget, renameDraft, props);
    if (!validated.ok) {
      setRenameError(validated.error);
      return;
    }
    const previous = props;
    setRenameSaving(true);
    setRenameError(null);
    try {
      const saved = await putSiteProperty(
        selectedId,
        buildContextVariableRenameBody(validated.name, contextId, validated.newName),
      );
      let refreshed: SitePropertyDto[] | null = null;
      try {
        refreshed = await listSiteProperties(selectedId, contextId);
      } catch {
        refreshed = null;
      }
      const newName = (saved.name ?? validated.newName).trim();
      setProps(
        contextVariablesAfterSuccessfulRename(
          refreshed,
          {
            name: validated.name,
            newName,
            contextId: saved.contextId ?? contextId,
            value: saved.value || validated.value,
          },
          previous,
        ),
      );
      setRenameTarget(null);
      setRenameDraft("");
    } catch (e) {
      setRenameError(mapContextVariableRenameError(e));
    } finally {
      setRenameSaving(false);
    }
  }

  function openClear(row: SitePropertyDto): void {
    if (clearSaving || valueSaving || deleteSaving || renameSaving) {
      return;
    }
    const name = (row.name ?? "").trim();
    if (!name) {
      return;
    }
    setValueTarget(null);
    setValueDraft("");
    setValueError(null);
    setDeleteTarget(null);
    setDeleteError(null);
    setRenameTarget(null);
    setRenameDraft("");
    setRenameError(null);
    setClearTarget(name);
    setClearError(null);
  }

  function closeClear(): void {
    if (clearSaving) {
      return;
    }
    setClearTarget(null);
    setClearError(null);
  }

  async function confirmClear(): Promise<void> {
    if (clearSaving || saving || valueSaving || deleteSaving || renameSaving || !clearTarget) {
      return;
    }
    if (!selectedId || !contextId) {
      setClearError("Site, context, and property name are required");
      return;
    }
    const validated = validateContextVariableClear(clearTarget, props);
    if (!validated.ok) {
      setClearError(validated.error);
      return;
    }
    const previous = props;
    setClearSaving(true);
    setClearError(null);
    try {
      const saved = await putSiteProperty(
        selectedId,
        buildContextVariableClearBody(validated.name, contextId),
      );
      let refreshed: SitePropertyDto[] | null = null;
      try {
        refreshed = await listSiteProperties(selectedId, contextId);
      } catch {
        refreshed = null;
      }
      setProps(
        contextVariablesAfterSuccessfulClear(
          refreshed,
          {
            name: (saved.name ?? validated.name).trim(),
            contextId: saved.contextId ?? contextId,
            value: "",
          },
          previous,
        ),
      );
      setClearTarget(null);
    } catch (e) {
      setClearError(mapContextVariableClearError(e));
    } finally {
      setClearSaving(false);
    }
  }

  return (
    <div data-testid="site-design-panel">
      {loading && <p>{message(MSG.PUBLISH_LOADING)}</p>}
      {error && (
        <p style={errorStyle} role="alert" data-testid="context-variable-error">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        <label>
          {message(MSG.PUBLISH.DESIGN.SITE.SITE)}{" "}
          <select
            data-testid="context-variable-site"
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            aria-label={message(MSG.PUBLISH.DESIGN.SITE.PICKER_ARIA)}
          >
            {sites.map((s) => (
              <option key={s.siteId} value={s.siteId}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          {message(MSG.PUBLISH.DESIGN.SITE.CONTEXT_LABEL)}{" "}
          <select
            data-testid="context-variable-context"
            value={contextId}
            onChange={(e) => setContextId(e.target.value)}
            aria-label={message(MSG.PUBLISH.DESIGN.SITE.PROPERTY_CONTEXT_ARIA)}
          >
            {contexts.map((c) => (
              <option key={c.contextId} value={c.contextId}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      {selected && (
        <div style={{ marginBottom: 12, color: "#555", fontSize: "0.9rem" }}>
          <div>{message(MSG.PUBLISH.DESIGN.SITE.FOLDER_ROOT)}: {selected.folderRoot || "—"}</div>
          <div>{message(MSG.PUBLISH.DESIGN.SITE.BASE_URL)}: {selected.baseUrl || "—"}</div>
          {selected.description && <div>{selected.description}</div>}
        </div>
      )}
      <h4>{message(MSG.PUBLISH.DESIGN.SITE.CONTEXT_VARIABLES_HEADING)}</h4>
      {!loading && props.length === 0 && (
        <p style={emptyStyle}>{message(MSG.PUBLISH.DESIGN.SITE.NO_PROPERTIES)}</p>
      )}
      <ul style={listStyle} data-testid="context-variable-list">
        {props.map((p) => (
          <li key={p.name} style={listItemStyle} data-testid="context-variable-row">
            <strong data-testid="context-variable-row-name">{p.name}</strong>
            <span style={{ color: "#666" }} data-testid="context-variable-row-value">
              {p.value}
            </span>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-rename"
              onClick={() => openRename(p)}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.RENAME)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-change-value"
              onClick={() => openValueChange(p)}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CHANGE_VALUE)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-clear"
              onClick={() => openClear(p)}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CLEAR_VALUE)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-delete"
              onClick={() => openDelete(p)}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.DELETE)}
            </button>
          </li>
        ))}
      </ul>
      {deleteTarget && (
        <div data-testid="context-variable-delete-form">
          <h4>{message(MSG.PUBLISH.DESIGN.SITE.DELETE_CONTEXT_VARIABLE)}</h4>
          <p data-testid="context-variable-delete-fields-note">
            {message(MSG.PUBLISH.DESIGN.SITE.NOTE_DELETE_NAME)}
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.NAME)}: <span data-testid="context-variable-delete-name">{deleteName}</span>
          </p>
          <ul data-testid="context-variable-delete-others" style={listStyle}>
            {deleteOthers.map((row) => (
              <li key={row.name} data-testid="context-variable-delete-other">
                {row.name}: {row.value}
              </li>
            ))}
          </ul>
          {deleteError && (
            <p style={errorStyle} role="alert" data-testid="context-variable-delete-error">
              {deleteError}
            </p>
          )}
          <div style={toolbarStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="context-variable-delete-confirm"
              disabled={deleteSaving}
              onClick={() => void confirmDelete()}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.DELETE_VARIABLE)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-delete-cancel"
              disabled={deleteSaving}
              onClick={closeDelete}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CANCEL)}
            </button>
          </div>
        </div>
      )}
      {renameTarget && (
        <div data-testid="context-variable-rename-form">
          <h4>{message(MSG.PUBLISH.DESIGN.SITE.RENAME_CONTEXT_VARIABLE)}</h4>
          <p data-testid="context-variable-rename-fields-note">
            {message(MSG.PUBLISH.DESIGN.SITE.NOTE_VALUE_STAYS)}
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.NAME)}: <span data-testid="context-variable-rename-name">{renameName}</span>
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.VALUE)}: <span data-testid="context-variable-rename-value">{renameCurrent}</span>
          </p>
          <ul data-testid="context-variable-rename-others" style={listStyle}>
            {renameOthers.map((row) => (
              <li key={row.name} data-testid="context-variable-rename-other">
                {row.name}: {row.value}
              </li>
            ))}
          </ul>
          <div style={formRowStyle}>
            <label htmlFor="context-variable-rename-input">{message(MSG.PUBLISH.DESIGN.SITE.NEW_NAME)}</label>
            <input
              id="context-variable-rename-input"
              data-testid="context-variable-rename-input"
              value={renameDraft}
              onChange={(e) => setRenameDraft(e.target.value)}
            />
          </div>
          {renameError && (
            <p style={errorStyle} role="alert" data-testid="context-variable-rename-error">
              {renameError}
            </p>
          )}
          <div style={toolbarStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="context-variable-rename-save"
              disabled={renameSaving}
              onClick={() => void saveRename()}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.SAVE_NAME)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-rename-cancel"
              disabled={renameSaving}
              onClick={closeRename}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CANCEL)}
            </button>
          </div>
        </div>
      )}
      {clearTarget && (
        <div data-testid="context-variable-clear-form">
          <h4>{message(MSG.PUBLISH.DESIGN.SITE.CLEAR_CONTEXT_VARIABLE_VALUE)}</h4>
          <p data-testid="context-variable-clear-fields-note">
            {message(MSG.PUBLISH.DESIGN.SITE.NOTE_CLEAR_VALUE)}
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.NAME)}: <span data-testid="context-variable-clear-name">{clearName}</span>
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.CURRENT)}: <span data-testid="context-variable-clear-current">{clearCurrent}</span>
          </p>
          <ul data-testid="context-variable-clear-others" style={listStyle}>
            {clearOthers.map((row) => (
              <li key={row.name} data-testid="context-variable-clear-other">
                {row.name}: {row.value}
              </li>
            ))}
          </ul>
          {clearError && (
            <p style={errorStyle} role="alert" data-testid="context-variable-clear-error">
              {clearError}
            </p>
          )}
          <div style={toolbarStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="context-variable-clear-confirm"
              disabled={clearSaving}
              onClick={() => void confirmClear()}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CLEAR_VALUE)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-clear-cancel"
              disabled={clearSaving}
              onClick={closeClear}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CANCEL)}
            </button>
          </div>
        </div>
      )}
      {valueTarget && (
        <div data-testid="context-variable-value-form">
          <h4>{message(MSG.PUBLISH.DESIGN.SITE.CHANGE_CONTEXT_VARIABLE_VALUE)}</h4>
          <p data-testid="context-variable-value-fields-note">
            {message(MSG.PUBLISH.DESIGN.SITE.NOTE_NAME_STAYS)}
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.NAME)}: <span data-testid="context-variable-value-name">{valueName}</span>
          </p>
          <p>
            {message(MSG.PUBLISH.DESIGN.SITE.CURRENT)}:{" "}
            <span data-testid="context-variable-value-current">{valueCurrent}</span>
          </p>
          <ul data-testid="context-variable-value-others" style={listStyle}>
            {valueOthers.map((row) => (
              <li key={row.name} data-testid="context-variable-value-other">
                {row.name}: {row.value}
              </li>
            ))}
          </ul>
          <div style={formRowStyle}>
            <label htmlFor="context-variable-value-input">{message(MSG.PUBLISH.DESIGN.SITE.VALUE)}</label>
            <input
              id="context-variable-value-input"
              data-testid="context-variable-value-input"
              value={valueDraft}
              onChange={(e) => setValueDraft(e.target.value)}
            />
          </div>
          {valueError && (
            <p style={errorStyle} role="alert" data-testid="context-variable-value-error">
              {valueError}
            </p>
          )}
          <div style={toolbarStyle}>
            <button
              type="button"
              style={primaryButtonStyle}
              data-testid="context-variable-value-save"
              disabled={valueSaving}
              onClick={() => void saveValue()}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.SAVE_VALUE)}
            </button>
            <button
              type="button"
              style={buttonStyle}
              data-testid="context-variable-value-cancel"
              disabled={valueSaving}
              onClick={closeValueChange}
            >
              {message(MSG.PUBLISH.DESIGN.SITE.CANCEL)}
            </button>
          </div>
        </div>
      )}
      <div data-testid="context-variable-form">
        <div style={formRowStyle}>
          <label htmlFor="prop-name">{message(MSG.PUBLISH.DESIGN.SITE.NAME)}</label>
          <input
            id="prop-name"
            data-testid="context-variable-name"
            value={propName}
            onChange={(e) => setPropName(e.target.value)}
          />
        </div>
        <div style={formRowStyle}>
          <label htmlFor="prop-value">{message(MSG.PUBLISH.DESIGN.SITE.VALUE)}</label>
          <input
            id="prop-value"
            data-testid="context-variable-value"
            value={propValue}
            onChange={(e) => setPropValue(e.target.value)}
          />
        </div>
        <button
          type="button"
          style={primaryButtonStyle}
          data-testid="context-variable-save"
          disabled={saving}
          onClick={() => void saveProp()}
        >
          {message(MSG.PUBLISH.DESIGN.SITE.SAVE_PROPERTY)}
        </button>
      </div>
    </div>
  );
}
