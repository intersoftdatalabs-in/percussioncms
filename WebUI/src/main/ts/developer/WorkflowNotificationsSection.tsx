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
import { isApiError } from "../api/client";
import {
  NOTIFICATION_STATE_ROLE_TYPES,
  createWorkflowNotificationDef,
  deleteWorkflowNotificationDef,
  getWorkflowGraph,
  listWorkflowNotificationDefs,
  listWorkflowTransitionNotifications,
  removeWorkflowTransitionNotification,
  setWorkflowTransitionNotification,
  updateWorkflowNotificationDef,
} from "../api/developer/workflowsApi";
import type {
  WorkflowGraph,
  WorkflowNotificationDef,
  WorkflowTransitionNotification,
} from "../api/developer/types";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { catalogColors, errorAlert, tableRow } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { detailPrimaryBtnStyle, detailSmallBtnStyle } from "./workflowDetailHelpers";

/** One regular transition a notification can be attached to. */
type TransitionOption = {
  key: string;
  from: string;
  label: string;
  to: string;
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const labelStyle: React.CSSProperties = {
  display: "block",
  marginTop: "8px",
  color: catalogColors.muted,
  fontSize: "0.9rem",
};

function transitionKey(from: string, label: string, to: string): string {
  return `${from}\u0000${label}\u0000${to}`;
}

/** Regular transitions only: aging edges omit approvalsRequired. */
function regularTransitions(graph: WorkflowGraph | null): TransitionOption[] {
  const edges = graph?.edges ?? [];
  const seen = new Set<string>();
  const out: TransitionOption[] = [];
  for (const edge of edges) {
    if (typeof edge.approvalsRequired !== "number") {
      continue;
    }
    if (!edge.from || !edge.label) {
      continue;
    }
    const to = (edge.to ?? "").trim();
    const key = transitionKey(edge.from, edge.label, to);
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    out.push({ key, from: edge.from, label: edge.label, to });
  }
  return out;
}

function splitAddresses(raw: string): string[] {
  return raw
    .split(",")
    .map((value) => value.trim())
    .filter((value) => value.length > 0);
}

function writeBody(subject: string, description: string, body: string) {
  return {
    subject: subject.trim(),
    description: description.trim(),
    body: body.trim(),
  };
}

function mutationError(err: unknown, fallback: string): string {
  if (isApiError(err) && err.status === 403) {
    return DEV_MSG.WF_NOTIF_FORBIDDEN;
  }
  return panelErrMsg(err, fallback);
}

/**
 * Notification definitions (subject/body/description) and transition notification assignment for
 * one workflow (slice 81). Saves one definition or one attachment per action, like the graph
 * editor. Packaged and system-default workflows stay read-only.
 */
export function WorkflowNotificationsSection({
  name,
  readOnly = false,
}: {
  name: string;
  readOnly?: boolean;
}): React.ReactElement {
  const [defs, setDefs] = useState<WorkflowNotificationDef[]>([]);
  const [defsLoading, setDefsLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [graph, setGraph] = useState<WorkflowGraph | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [subjectDraft, setSubjectDraft] = useState("");
  const [descriptionDraft, setDescriptionDraft] = useState("");
  const [bodyDraft, setBodyDraft] = useState("");
  const [pendingDelete, setPendingDelete] = useState<number | null>(null);

  const [selectedKey, setSelectedKey] = useState("");
  const [attachments, setAttachments] = useState<WorkflowTransitionNotification[]>([]);
  const [attachmentsLoading, setAttachmentsLoading] = useState(false);
  const [attachError, setAttachError] = useState<string | null>(null);
  const [attachDefId, setAttachDefId] = useState<string>("");
  const [attachType, setAttachType] = useState("NO_STATE_RECIPIENTS");
  const [attachTo, setAttachTo] = useState("");
  const [attachCc, setAttachCc] = useState("");

  // Tracks the workflow this instance currently shows so a mutation that settles after the parent
  // switches workflows cannot write its result into the newly selected workflow's state. Assigning
  // during render (not in an effect) closes the microtask window between the prop change and the
  // effect flush that a stale promise could otherwise fall into.
  const nameRef = useRef(name);
  nameRef.current = name;
  const isCurrentWorkflow = (requestedName: string) => nameRef.current === requestedName;

  // Hidden until the graph resolves so a packaged workflow never flashes writable controls; a
  // failed graph load also keeps them hidden (the server still enforces 403).
  const locked = readOnly || graph === null || graph.packaged === true;
  const transitions = useMemo(() => regularTransitions(graph), [graph]);
  const selected = useMemo(
    () => transitions.find((option) => option.key === selectedKey) ?? null,
    [transitions, selectedKey],
  );

  useEffect(() => {
    let cancelled = false;
    setDefs([]);
    setGraph(null);
    setDefsLoading(true);
    setLoadError(null);
    setError(null);
    setNotice(null);
    setPendingDelete(null);
    setEditorOpen(false);
    setEditingId(null);
    setAttachments([]);
    setSelectedKey("");
    setAttachDefId("");
    setAttachType("NO_STATE_RECIPIENTS");
    setAttachTo("");
    setAttachCc("");
    setAttachError(null);
    Promise.all([listWorkflowNotificationDefs(name), getWorkflowGraph(name)])
      .then(([loadedDefs, loadedGraph]) => {
        if (cancelled) {
          return;
        }
        setDefs(loadedDefs);
        setGraph(loadedGraph);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(panelErrMsg(err, DEV_MSG.WF_NOTIF_LOAD_ERROR));
        }
      })
      .finally(() => {
        if (!cancelled) {
          setDefsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  useEffect(() => {
    // Clear the previous transition's rows first so they are never shown or acted on under the
    // newly selected transition while (or if) its own read is in flight.
    setAttachments([]);
    if (!selected) {
      setAttachmentsLoading(false);
      setAttachError(null);
      return;
    }
    let cancelled = false;
    setAttachmentsLoading(true);
    setAttachError(null);
    listWorkflowTransitionNotifications(name, selected.from, selected.label, selected.to || undefined)
      .then((list) => {
        if (!cancelled) {
          setAttachments(list.notifications ?? []);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setAttachError(
            panelErrMsg(err, DEV_MSG.WF_NOTIF_TRANSITION_LOAD_ERROR),
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setAttachmentsLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name, selected]);

  const openCreate = () => {
    setNotice(null);
    setError(null);
    setEditorOpen(true);
    setEditingId(null);
    setSubjectDraft("");
    setDescriptionDraft("");
    setBodyDraft("");
  };

  const openEdit = (def: WorkflowNotificationDef) => {
    if (def.notificationId == null) {
      return;
    }
    setNotice(null);
    setError(null);
    setEditorOpen(true);
    setEditingId(def.notificationId);
    setSubjectDraft(def.subject ?? "");
    setDescriptionDraft(def.description ?? "");
    setBodyDraft(def.body ?? "");
  };

  const closeEditor = () => {
    setEditorOpen(false);
    setEditingId(null);
    setError(null);
  };

  /** Re-reads the selected transition so attached rows show the updated definition text. */
  const reloadAttachments = async () => {
    if (!selected) {
      return;
    }
    const requestedName = name;
    setAttachmentsLoading(true);
    try {
      const list = await listWorkflowTransitionNotifications(
        requestedName,
        selected.from,
        selected.label,
        selected.to || undefined,
      );
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      setAttachments(list.notifications ?? []);
    } catch (err) {
      if (isCurrentWorkflow(requestedName)) {
        setAttachError(panelErrMsg(err, DEV_MSG.WF_NOTIF_TRANSITION_LOAD_ERROR));
      }
    } finally {
      if (isCurrentWorkflow(requestedName)) {
        setAttachmentsLoading(false);
      }
    }
  };

  const saveDefinition = async () => {
    if (subjectDraft.trim().length === 0) {
      setError(DEV_MSG.WF_NOTIF_SUBJECT_REQUIRED);
      return;
    }
    const requestedName = name;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const body = writeBody(subjectDraft, descriptionDraft, bodyDraft);
      if (editingId == null) {
        await createWorkflowNotificationDef(requestedName, body);
        if (!isCurrentWorkflow(requestedName)) {
          return;
        }
        setNotice(DEV_MSG.WF_NOTIF_CREATED);
      } else {
        await updateWorkflowNotificationDef(requestedName, editingId, body);
        if (!isCurrentWorkflow(requestedName)) {
          return;
        }
        setNotice(DEV_MSG.WF_NOTIF_UPDATED);
      }
      const refreshed = await listWorkflowNotificationDefs(requestedName);
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      setDefs(refreshed);
      if (editingId != null) {
        await reloadAttachments();
        if (!isCurrentWorkflow(requestedName)) {
          return;
        }
      }
      setEditorOpen(false);
      setEditingId(null);
    } catch (err) {
      if (isCurrentWorkflow(requestedName)) {
        setError(mutationError(err, DEV_MSG.WF_NOTIF_ERROR));
      }
    } finally {
      // busy always clears: this handler's mutation is the one that set it, and the response is
      // irrelevant to whichever workflow is selected now.
      setBusy(false);
    }
  };

  const confirmDeleteDefinition = async () => {
    if (pendingDelete == null) {
      return;
    }
    const requestedName = name;
    const targetId = pendingDelete;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await deleteWorkflowNotificationDef(requestedName, targetId);
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      const refreshed = await listWorkflowNotificationDefs(requestedName);
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      setDefs(refreshed);
      setAttachments((rows) => rows.filter((row) => row.notificationId !== targetId));
      if (String(targetId) === attachDefId) {
        setAttachDefId("");
      }
      if (editingId === targetId) {
        setEditorOpen(false);
        setEditingId(null);
      }
      setNotice(DEV_MSG.WF_NOTIF_DELETED);
    } catch (err) {
      if (isCurrentWorkflow(requestedName)) {
        setError(mutationError(err, DEV_MSG.WF_NOTIF_DELETE_ERROR));
      }
    } finally {
      // Close the modal on every path so a failed delete does not leave it over the alert.
      setPendingDelete(null);
      setBusy(false);
    }
  };

  const attach = async () => {
    if (!selected) {
      return;
    }
    const parsed = Number(attachDefId);
    if (!Number.isFinite(parsed) || parsed <= 0) {
      setAttachError(
        defs.length === 0 ? DEV_MSG.WF_NOTIF_NO_DEFS : DEV_MSG.WF_NOTIF_SELECT_DEF,
      );
      return;
    }
    const requestedName = name;
    setBusy(true);
    setAttachError(null);
    setNotice(null);
    try {
      const list = await setWorkflowTransitionNotification(
        requestedName,
        selected.from,
        selected.label,
        {
          notificationId: parsed,
          stateRoleRecipientType: attachType,
          recipients: splitAddresses(attachTo),
          ccRecipients: splitAddresses(attachCc),
        },
        selected.to || undefined,
      );
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      setAttachments(list.notifications ?? []);
      setNotice(DEV_MSG.WF_NOTIF_ATTACHED);
    } catch (err) {
      if (isCurrentWorkflow(requestedName)) {
        setAttachError(mutationError(err, DEV_MSG.WF_NOTIF_ATTACH_ERROR));
      }
    } finally {
      setBusy(false);
    }
  };

  const detach = async (notificationId: number | undefined) => {
    if (!selected || notificationId == null) {
      return;
    }
    const requestedName = name;
    setBusy(true);
    setAttachError(null);
    setNotice(null);
    try {
      const list = await removeWorkflowTransitionNotification(
        requestedName,
        notificationId,
        selected.from,
        selected.label,
        selected.to || undefined,
      );
      if (!isCurrentWorkflow(requestedName)) {
        return;
      }
      setAttachments(list.notifications ?? []);
      setNotice(DEV_MSG.WF_NOTIF_DETACHED);
    } catch (err) {
      if (isCurrentWorkflow(requestedName)) {
        setAttachError(mutationError(err, DEV_MSG.WF_NOTIF_DETACH_ERROR));
      }
    } finally {
      setBusy(false);
    }
  };

  const startUpdate = (row: WorkflowTransitionNotification) => {
    if (row.notificationId == null) {
      return;
    }
    setAttachDefId(String(row.notificationId));
    setAttachType(row.stateRoleRecipientType ?? "NO_STATE_RECIPIENTS");
    setAttachTo((row.recipients ?? []).join(", "));
    setAttachCc((row.ccRecipients ?? []).join(", "));
    setAttachError(null);
  };

  /**
   * Clears the attach form. Draft values were typed for one transition, so switching the selected
   * transition (or clearing the selection) must not carry them into the next Attach action. This is
   * display state only — no write happens without an explicit Attach click.
   */
  const clearAttachDraft = () => {
    setAttachDefId("");
    setAttachType("NO_STATE_RECIPIENTS");
    setAttachTo("");
    setAttachCc("");
    setAttachError(null);
  };

  return (
    <div data-testid="developer-wf-notif-section">
      <h3 style={{ marginTop: 0 }}>{DEV_MSG.WF_NOTIF_TITLE}</h3>
      <p style={{ color: catalogColors.muted }}>{DEV_MSG.WF_NOTIF_HINT}</p>
      {loadError ? (
        <div role="alert" data-testid="developer-wf-notif-load-error" style={errorAlert}>
          {loadError}
        </div>
      ) : null}
      {error ? (
        <div role="alert" data-testid="developer-wf-notif-error" style={errorAlert}>
          {error}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-wf-notif-notice"
          style={{ color: catalogColors.accent }}
        >
          {notice}
        </div>
      ) : null}
      {defsLoading ? (
        <p data-testid="developer-wf-notif-loading">{DEV_MSG.WF_LOADING}</p>
      ) : null}
      {!defsLoading && defs.length === 0 ? (
        <p data-testid="developer-wf-notif-empty" style={{ color: catalogColors.empty }}>
          {DEV_MSG.WF_NOTIF_EMPTY}
        </p>
      ) : null}
      {defs.length > 0 ? (
        <ul
          data-testid="developer-wf-notif-list"
          style={{ listStyle: "none", padding: 0, margin: 0 }}
        >
          {defs.map((def, i) => (
            <li
              key={`${def.notificationId ?? "n"}-${i}`}
              data-testid={`developer-wf-notif-row-${i}`}
              style={{
                ...tableRow,
                display: "flex",
                alignItems: "center",
                gap: 12,
                padding: "6px 0",
              }}
            >
              <span>
                <strong>{def.description || "—"}</strong>
                <span style={{ marginLeft: 8, color: catalogColors.muted }}>
                  {def.subject || "—"}
                </span>
              </span>
              {!locked ? (
                <span style={{ marginLeft: "auto" }}>
                  <button
                    type="button"
                    data-testid={`developer-wf-notif-edit-${i}`}
                    style={detailSmallBtnStyle}
                    disabled={busy}
                    onClick={() => openEdit(def)}
                  >
                    {DEV_MSG.WF_NOTIF_EDIT}
                  </button>
                  <button
                    type="button"
                    data-testid={`developer-wf-notif-delete-${i}`}
                    style={{ ...detailSmallBtnStyle, marginLeft: 8 }}
                    disabled={busy}
                    onClick={() => {
                      setError(null);
                      setNotice(null);
                      setPendingDelete(def.notificationId ?? null);
                    }}
                  >
                    {DEV_MSG.WF_NOTIF_DELETE}
                  </button>
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      {!locked && !editorOpen ? (
        <button
          type="button"
          data-testid="developer-wf-notif-add"
          style={{ ...detailPrimaryBtnStyle, marginTop: 12 }}
          disabled={busy}
          onClick={openCreate}
        >
          {DEV_MSG.WF_NOTIF_ADD}
        </button>
      ) : null}

      {!locked && editorOpen ? (
        <div data-testid="developer-wf-notif-editor" style={{ marginTop: 12 }}>
          <label style={labelStyle} htmlFor="developer-wf-notif-description">
            {DEV_MSG.WF_NOTIF_DESCRIPTION}
          </label>
          <input
            id="developer-wf-notif-description"
            data-testid="developer-wf-notif-description"
            style={inputStyle}
            value={descriptionDraft}
            disabled={busy}
            onChange={(ev) => setDescriptionDraft(ev.target.value)}
          />
          <label style={labelStyle} htmlFor="developer-wf-notif-subject">
            {DEV_MSG.WF_NOTIF_SUBJECT}
          </label>
          <input
            id="developer-wf-notif-subject"
            data-testid="developer-wf-notif-subject"
            style={inputStyle}
            value={subjectDraft}
            disabled={busy}
            onChange={(ev) => setSubjectDraft(ev.target.value)}
          />
          <label style={labelStyle} htmlFor="developer-wf-notif-body">
            {DEV_MSG.WF_NOTIF_BODY}
          </label>
          <textarea
            id="developer-wf-notif-body"
            data-testid="developer-wf-notif-body"
            style={{ ...inputStyle, minHeight: 72 }}
            value={bodyDraft}
            disabled={busy}
            onChange={(ev) => setBodyDraft(ev.target.value)}
          />
          <div style={{ marginTop: 12 }}>
            <button
              type="button"
              data-testid="developer-wf-notif-save"
              style={detailPrimaryBtnStyle}
              disabled={busy}
              onClick={() => void saveDefinition()}
            >
              {DEV_MSG.WF_NOTIF_SAVE}
            </button>
            <button
              type="button"
              data-testid="developer-wf-notif-cancel"
              style={{ ...detailSmallBtnStyle, marginLeft: 8 }}
              disabled={busy}
              onClick={closeEditor}
            >
              {DEV_MSG.WF_NOTIF_CANCEL}
            </button>
          </div>
        </div>
      ) : null}

      <h3 style={{ marginTop: 24 }}>{DEV_MSG.WF_NOTIF_TRANSITION_TITLE}</h3>
      <p style={{ color: catalogColors.muted }}>{DEV_MSG.WF_NOTIF_TRANSITION_HINT}</p>
      {transitions.length === 0 ? (
        <p data-testid="developer-wf-notif-no-transitions" style={{ color: catalogColors.empty }}>
          {DEV_MSG.WF_NOTIF_NO_TRANSITIONS}
        </p>
      ) : (
        <>
          <label style={labelStyle} htmlFor="developer-wf-notif-transition-select">
            {DEV_MSG.WF_NOTIF_TRANSITION_SELECT}
          </label>
          <select
            id="developer-wf-notif-transition-select"
            data-testid="developer-wf-notif-transition-select"
            style={inputStyle}
            value={selectedKey}
            disabled={busy}
            onChange={(ev) => {
              setNotice(null);
              clearAttachDraft();
              setSelectedKey(ev.target.value);
            }}
          >
            <option value="">—</option>
            {transitions.map((option) => (
              <option key={option.key} value={option.key}>
                {option.from} — {option.label}
                {option.to ? ` → ${option.to}` : ""}
              </option>
            ))}
          </select>

          {selected ? (
            <div data-testid="developer-wf-notif-attachments" style={{ marginTop: 12 }}>
              {attachError ? (
                <div
                  role="alert"
                  data-testid="developer-wf-notif-attach-error"
                  style={errorAlert}
                >
                  {attachError}
                </div>
              ) : null}
              {attachmentsLoading ? (
                <p data-testid="developer-wf-notif-attaching-loading">{DEV_MSG.WF_LOADING}</p>
              ) : null}
              {!attachmentsLoading && attachments.length === 0 ? (
                <p
                  data-testid="developer-wf-notif-transition-empty"
                  style={{ color: catalogColors.empty }}
                >
                  {DEV_MSG.WF_NOTIF_TRANSITION_EMPTY}
                </p>
              ) : null}
              {attachments.length > 0 ? (
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {attachments.map((row, i) => (
                    <li
                      key={`${row.notificationId ?? "n"}-${i}`}
                      data-testid={`developer-wf-notif-attached-${i}`}
                      style={{
                        ...tableRow,
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "6px 0",
                      }}
                    >
                      <span>
                        <strong>{row.description || row.subject || "—"}</strong>
                        <span style={{ marginLeft: 8, color: catalogColors.muted }}>
                          {row.stateRoleRecipientType || "NO_STATE_RECIPIENTS"}
                        </span>
                        {(row.recipients ?? []).length > 0 ? (
                          <span style={{ marginLeft: 8, color: catalogColors.muted }}>
                            TO: {(row.recipients ?? []).join(", ")}
                          </span>
                        ) : null}
                        {(row.ccRecipients ?? []).length > 0 ? (
                          <span style={{ marginLeft: 8, color: catalogColors.muted }}>
                            CC: {(row.ccRecipients ?? []).join(", ")}
                          </span>
                        ) : null}
                      </span>
                      {!locked ? (
                        <span style={{ marginLeft: "auto" }}>
                          <button
                            type="button"
                            data-testid={`developer-wf-notif-update-${i}`}
                            style={detailSmallBtnStyle}
                            disabled={busy || attachmentsLoading}
                            onClick={() => startUpdate(row)}
                          >
                            {DEV_MSG.WF_NOTIF_UPDATE}
                          </button>
                          <button
                            type="button"
                            data-testid={`developer-wf-notif-detach-${i}`}
                            style={{ ...detailSmallBtnStyle, marginLeft: 8 }}
                            disabled={busy || attachmentsLoading}
                            onClick={() => void detach(row.notificationId)}
                          >
                            {DEV_MSG.WF_NOTIF_DETACH}
                          </button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}

              {!locked ? (
                <div style={{ marginTop: 12 }}>
                  <label style={labelStyle} htmlFor="developer-wf-notif-attach-def">
                    {DEV_MSG.WF_NOTIF_TITLE}
                  </label>
                  <select
                    id="developer-wf-notif-attach-def"
                    data-testid="developer-wf-notif-attach-def"
                    style={inputStyle}
                    value={attachDefId}
                    disabled={busy || defs.length === 0}
                    onChange={(ev) => setAttachDefId(ev.target.value)}
                  >
                    <option value="">—</option>
                    {defs.map((def) => (
                      <option key={def.notificationId} value={String(def.notificationId)}>
                        {def.description || def.subject || String(def.notificationId)}
                      </option>
                    ))}
                  </select>
                  <label style={labelStyle} htmlFor="developer-wf-notif-attach-type">
                    {DEV_MSG.WF_NOTIF_TYPE}
                  </label>
                  <select
                    id="developer-wf-notif-attach-type"
                    data-testid="developer-wf-notif-attach-type"
                    style={inputStyle}
                    value={attachType}
                    disabled={busy}
                    onChange={(ev) => setAttachType(ev.target.value)}
                  >
                    {NOTIFICATION_STATE_ROLE_TYPES.map((type) => (
                      <option key={type.value} value={type.value}>
                        {type.label}
                      </option>
                    ))}
                  </select>
                  <label style={labelStyle} htmlFor="developer-wf-notif-attach-to">
                    {DEV_MSG.WF_NOTIF_RECIPIENTS}
                  </label>
                  <input
                    id="developer-wf-notif-attach-to"
                    data-testid="developer-wf-notif-attach-to"
                    style={inputStyle}
                    value={attachTo}
                    disabled={busy}
                    onChange={(ev) => setAttachTo(ev.target.value)}
                  />
                  <label style={labelStyle} htmlFor="developer-wf-notif-attach-cc">
                    {DEV_MSG.WF_NOTIF_CC}
                  </label>
                  <input
                    id="developer-wf-notif-attach-cc"
                    data-testid="developer-wf-notif-attach-cc"
                    style={inputStyle}
                    value={attachCc}
                    disabled={busy}
                    onChange={(ev) => setAttachCc(ev.target.value)}
                  />
                  <div style={{ marginTop: 12 }}>
                    <button
                      type="button"
                      data-testid="developer-wf-notif-attach"
                      style={detailPrimaryBtnStyle}
                      disabled={busy || defs.length === 0 || !attachDefId}
                      onClick={() => void attach()}
                    >
                      {DEV_MSG.WF_NOTIF_ATTACH}
                    </button>
                  </div>
                  {defs.length === 0 ? (
                    <p style={{ color: catalogColors.empty }}>{DEV_MSG.WF_NOTIF_NO_DEFS}</p>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}
        </>
      )}

      <CatalogConfirmDialog
        open={pendingDelete != null}
        busy={busy}
        message={DEV_MSG.WF_NOTIF_DELETE_CONFIRM}
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => void confirmDeleteDefinition()}
      />
    </div>
  );
}
