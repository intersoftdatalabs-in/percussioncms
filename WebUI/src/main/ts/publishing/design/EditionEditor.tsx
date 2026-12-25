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
import {
  associateContentList,
  copyEdition,
  createEdition,
  createEditionTask,
  deleteEdition,
  deleteEditionTask,
  disassociateContentList,
  reorderEditionContentList,
  reorderEditionTask,
  listContentLists,
  listContexts,
  listEditionContentLists,
  listEditionPublishServers,
  listEditionTaskExtensionNames,
  listEditionTasks,
  updateEdition,
  updateEditionTask,
  type ContentListSummary,
  type ContextSummary,
  type EditionSummary,
  type EditionTaskSummary,
} from "../../api/publishing/designApi";
import { isSessionRedirectError } from "../../api/client";
import { message, MSG } from "../../i18n/message";
import {
  EDITION_PRIORITY_FORM_DEFAULT,
  editionRenameBody,
  editionRenameIsNameOnly,
  validateEditionName,
} from "../editionRename";
import {
  mapEditionContentListAssociateError,
  mapEditionContentListDisassociateError,
  mapEditionContentListReorderError,
  mapEditionCopyError,
  mapEditionDeleteError,
  mapEditionSaveError,
  mapEditionTaskError,
} from "../editionSaveErrors";
import {
  buttonStyle,
  errorStyle,
  formRowStyle,
  listItemStyle,
  listStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";
import { usePublishingDialogs } from "../publishingDialogs";

/** Matches the stored default when an edition row carries no type ({@code PSEdition}). */
export const EDITION_TYPE_FORM_DEFAULT = "AUTOMATIC";

/** Active edition types offered by the selector; a stored legacy value is added per-row. */
export const EDITION_TYPE_OPTIONS = ["NORMAL", "AUTOMATIC"] as const;

/** Phase of a task: explicit {@code phase} wins, else the stored sequence sign. */
export function taskPhaseOf(task: EditionTaskSummary): "pre" | "post" {
  if (task.phase === "pre" || task.phase === "post") {
    return task.phase;
  }
  return typeof task.sequence === "number" && task.sequence < 0 ? "pre" : "post";
}

export function tasksInPhase(
  tasks: EditionTaskSummary[],
  phase: "pre" | "post",
): EditionTaskSummary[] {
  return tasks.filter((task) => taskPhaseOf(task) === phase);
}

/** Result of a successful copy, so Design can show the new row on the target site. */
export interface EditionCopiedInfo {
  targetSiteId: string;
  name?: string;
}

export interface EditionEditorProps {
  siteId: string;
  edition: EditionSummary | null;
  sites: Array<{ name: string; id: string }>;
  onSaved: () => void;
  /** When set, a successful copy uses this instead of {@link onSaved}. */
  onCopied?: (info: EditionCopiedInfo) => void;
  onCancel: () => void;
}

export function EditionEditor({
  siteId,
  edition,
  sites,
  onSaved,
  onCopied,
  onCancel,
}: EditionEditorProps): React.ReactElement {
  const [name, setName] = useState(edition?.name ?? "");
  const [comment, setComment] = useState(edition?.comment ?? "");
  const [priority, setPriority] = useState(
    edition?.priority ?? EDITION_PRIORITY_FORM_DEFAULT,
  );
  const [editionType, setEditionType] = useState(
    edition?.editionType ?? EDITION_TYPE_FORM_DEFAULT,
  );
  const [pubServerId, setPubServerId] = useState(edition?.pubServerId ?? "");
  const [servers, setServers] = useState<Array<{ id: string; name: string }>>([]);
  const [assoc, setAssoc] = useState<ContentListSummary[]>([]);
  const [allLists, setAllLists] = useState<ContentListSummary[]>([]);
  const [contexts, setContexts] = useState<ContextSummary[]>([]);
  const [pickCl, setPickCl] = useState("");
  const [pickCtx, setPickCtx] = useState("");
  const [pickAsm, setPickAsm] = useState("");
  const [tasks, setTasks] = useState<EditionTaskSummary[]>([]);
  const [extensionNames, setExtensionNames] = useState<string[]>([]);
  const [taskPhase, setTaskPhase] = useState<"pre" | "post">("pre");
  const [taskExtension, setTaskExtension] = useState("");
  const [taskContinue, setTaskContinue] = useState(false);
  const [taskParams, setTaskParams] = useState<Array<{ key: string; value: string }>>([
    { key: "", value: "" },
  ]);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const dialogs = usePublishingDialogs("publish-edition-confirm");
  const [copySiteId, setCopySiteId] = useState(siteId);
  const [copyName, setCopyName] = useState("");
  /** Bumps when an associate succeeds so an in-flight list reload cannot wipe the new row. */
  const assocLoadGen = useRef(0);
  const taskLoadGen = useRef(0);
  const serversLoadGen = useRef(0);

  useEffect(() => {
    setName(edition?.name ?? "");
    setComment(edition?.comment ?? "");
    setPriority(edition?.priority ?? EDITION_PRIORITY_FORM_DEFAULT);
    setEditionType(edition?.editionType ?? EDITION_TYPE_FORM_DEFAULT);
    setPubServerId(edition?.pubServerId ?? "");
  }, [edition]);

  useEffect(() => {
    if (!siteId.trim()) {
      setServers([]);
      return;
    }
    const gen = ++serversLoadGen.current;
    listEditionPublishServers(siteId)
      .then((rows) => {
        if (serversLoadGen.current !== gen) {
          return;
        }
        setServers(
          rows
            .map((row) => ({
              id: row.serverId == null ? "" : String(row.serverId),
              name:
                (typeof row.serverName === "string" && row.serverName) ||
                (typeof row.name === "string" && row.name) ||
                (row.serverId == null ? "" : String(row.serverId)),
            }))
            .filter((row) => row.id.length > 0),
        );
      })
      .catch(() => {
        if (serversLoadGen.current === gen) {
          setServers([]);
        }
      });
  }, [siteId]);

  function reloadAssoc(): void {
    if (!edition?.editionId) {
      setAssoc([]);
      return;
    }
    const gen = assocLoadGen.current;
    const editionId = edition.editionId;
    listEditionContentLists(editionId)
      .then((rows) => {
        if (assocLoadGen.current !== gen) {
          return;
        }
        setAssoc(rows);
      })
      .catch(() => {
        if (assocLoadGen.current !== gen) {
          return;
        }
        setAssoc([]);
      });
  }

  useEffect(() => {
    reloadAssoc();
  }, [edition?.editionId]);

  useEffect(() => {
    if (!edition?.editionId) {
      return;
    }
    listContentLists().then(setAllLists).catch(() => setAllLists([]));
    listContexts()
      .then(setContexts)
      .catch(() => setContexts([]));
  }, [edition?.editionId]);

  function reloadTasks(): void {
    if (!edition?.editionId) {
      setTasks([]);
      return;
    }
    // Bump at load start so an in-flight load for a previous edition cannot
    // overwrite this edition's task list when it resolves late.
    const gen = ++taskLoadGen.current;
    const editionId = edition.editionId;
    listEditionTasks(editionId)
      .then((rows) => {
        if (taskLoadGen.current !== gen) {
          return;
        }
        setTasks(rows);
      })
      .catch(() => {
        if (taskLoadGen.current !== gen) {
          return;
        }
        setTasks([]);
      });
  }

  useEffect(() => {
    // A task edit armed on one edition must not survive a switch to another.
    resetTaskForm();
    reloadTasks();
  }, [edition?.editionId]);

  useEffect(() => {
    if (!edition?.editionId) {
      return;
    }
    listEditionTaskExtensionNames()
      .then(setExtensionNames)
      .catch(() => setExtensionNames([]));
  }, [edition?.editionId]);

  async function handleSave(): Promise<void> {
    const named = validateEditionName(name);
    if (!named.ok) {
      setError(named.error);
      return;
    }
    if (!siteId.trim()) {
      setError("name and siteId are required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (edition?.editionId) {
        // Name-only: omit comment and priority so the server leaves them stored.
        // Content-list order is a different resource and is not written here.
        // A type or publish-server change is not a rename, so it takes the
        // full body (which also carries the current comment and priority).
        const typeUnchanged =
          editionType === (edition.editionType ?? EDITION_TYPE_FORM_DEFAULT);
        const serverUnchanged = pubServerId === (edition.pubServerId ?? "");
        const body: EditionSummary =
          editionRenameIsNameOnly(edition, comment, priority) &&
          typeUnchanged &&
          serverUnchanged
            ? editionRenameBody(edition, named.name, siteId)
            : {
                name: named.name,
                comment,
                priority,
                siteId,
                editionId: edition.editionId,
                editionType,
                pubServerId,
              };
        await updateEdition(edition.editionId, body);
      } else {
        await createEdition({
          name: named.name,
          comment,
          priority,
          siteId,
          editionType,
          pubServerId,
        });
      }
      onSaved();
    } catch (e) {
      // Mid-session expiry already navigates to React Login (client.ts);
      // keep the dirty model so the operator can retry after re-login.
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapEditionSaveError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(): Promise<void> {
    if (!edition?.editionId) {
      return;
    }
    if (!(await dialogs.confirm(message(MSG.PUBLISH_CONFIRM_DELETE_DESIGN)))) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteEdition(edition.editionId);
      onSaved();
    } catch (e) {
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapEditionDeleteError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleCopy(): Promise<void> {
    if (!edition?.editionId) {
      return;
    }
    if (!copySiteId.trim()) {
      setError(
        mapEditionCopyError({
          status: 400,
          statusText: "Bad Request",
          body: { message: "sourceEditionId and targetSiteId are required" },
        }),
      );
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const copied = await copyEdition({
        sourceEditionId: edition.editionId,
        targetSiteId: copySiteId,
        newName: copyName.trim() || undefined,
        copyContentLists: true,
      });
      const shownName = copied.name?.trim() || copyName.trim() || undefined;
      if (onCopied) {
        onCopied({ targetSiteId: copySiteId, name: shownName });
      } else {
        onSaved();
      }
    } catch (e) {
      setError(mapEditionCopyError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleAssociate(): Promise<void> {
    if (!edition?.editionId) {
      return;
    }
    if (!pickCl.trim() || !pickCtx.trim()) {
      setError(message(MSG.PUBLISH.DESIGN.EDITIONS.NEED_LIST_AND_CONTEXT));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await associateContentList(edition.editionId, {
        contentListId: pickCl,
        deliveryContextId: pickCtx,
        ...(pickAsm.trim() ? { assemblyContextId: pickAsm } : {}),
      });
      assocLoadGen.current += 1;
      const id =
        (typeof created.contentListId === "string" &&
          created.contentListId.trim()) ||
        (typeof created.contentListId === "number" &&
        Number.isFinite(created.contentListId)
          ? String(created.contentListId)
          : pickCl);
      const known = allLists.find((row) => row.contentListId === pickCl);
      const createdName =
        typeof created.name === "string" ? created.name.trim() : "";
      setAssoc((prev) => {
        if (prev.some((row) => row.contentListId === id)) {
          return prev;
        }
        return [
          ...prev,
          {
            contentListId: id,
            name: createdName || known?.name,
            listType: created.listType ?? known?.listType,
            description: created.description,
            generator: created.generator,
            url: created.url,
            deliveryContextId: created.deliveryContextId ?? pickCtx,
            assemblyContextId: created.assemblyContextId ?? (pickAsm || undefined),
          },
        ];
      });
      setPickCl("");
      setPickAsm("");
    } catch (e) {
      setError(mapEditionContentListAssociateError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleDisassociate(clId: string): Promise<void> {
    if (!edition?.editionId || !clId.trim() || saving) {
      return;
    }
    if (
      !(await dialogs.confirm(
        message(MSG.PUBLISH.DESIGN.EDITIONS.CONFIRM_REMOVE_LIST),
      ))
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await disassociateContentList(edition.editionId, clId);
      // Drop only this row after DELETE succeeds. A list reload that fails must
      // not clear every association, and an in-flight list must not restore it.
      assocLoadGen.current += 1;
      setAssoc((prev) =>
        prev.filter((row) => String(row.contentListId ?? "") !== clId),
      );
    } catch (e) {
      setError(mapEditionContentListDisassociateError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleReorder(
    clId: string,
    index: number,
    direction: -1 | 1,
  ): Promise<void> {
    if (!edition?.editionId || !clId.trim() || saving) {
      return;
    }
    const target = index + direction;
    if (target < 0 || target >= assoc.length) {
      return;
    }
    const confirmText = message(
      direction < 0
        ? MSG.PUBLISH.DESIGN.EDITIONS.CONFIRM_MOVE_UP
        : MSG.PUBLISH.DESIGN.EDITIONS.CONFIRM_MOVE_DOWN,
    );
    if (!(await dialogs.confirm(confirmText))) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await reorderEditionContentList(edition.editionId, clId, target);
      // Swap only this pair after the write succeeds. A list reload that fails
      // must not restore the previous order.
      assocLoadGen.current += 1;
      setAssoc((prev) => {
        if (index < 0 || index >= prev.length) {
          return prev;
        }
        const nextIndex = index + direction;
        if (nextIndex < 0 || nextIndex >= prev.length) {
          return prev;
        }
        if (String(prev[index]?.contentListId ?? "") !== clId) {
          return prev;
        }
        const copy = prev.slice();
        const [row] = copy.splice(index, 1);
        copy.splice(nextIndex, 0, row);
        return copy;
      });
    } catch (e) {
      setError(mapEditionContentListReorderError(e));
    } finally {
      setSaving(false);
    }
  }

  function resetTaskForm(): void {
    setEditingTaskId(null);
    setTaskExtension("");
    setTaskContinue(false);
    setTaskPhase("pre");
    setTaskParams([{ key: "", value: "" }]);
  }

  function taskParamsRecord(): Record<string, string> {
    const out: Record<string, string> = {};
    for (const row of taskParams) {
      const key = row.key.trim();
      if (key) {
        out[key] = row.value;
      }
    }
    return out;
  }

  async function handleSaveTask(): Promise<void> {
    if (!edition?.editionId) {
      return;
    }
    const extensionName = taskExtension.trim();
    if (!extensionName) {
      setError(message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_EXTENSION_REQUIRED));
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: EditionTaskSummary = {
        extensionName,
        continueOnFailure: taskContinue,
        phase: taskPhase,
        params: taskParamsRecord(),
      };
      if (editingTaskId) {
        await updateEditionTask(edition.editionId, editingTaskId, body);
      } else {
        await createEditionTask(edition.editionId, body);
      }
      taskLoadGen.current += 1;
      resetTaskForm();
      reloadTasks();
    } catch (e) {
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapEditionTaskError(e));
    } finally {
      setSaving(false);
    }
  }

  function handleEditTask(task: EditionTaskSummary): void {
    if (!task.taskId) {
      return;
    }
    setEditingTaskId(String(task.taskId));
    setTaskExtension(task.extensionName ?? "");
    setTaskContinue(Boolean(task.continueOnFailure));
    setTaskPhase(taskPhaseOf(task));
    const rows = Object.entries(task.params ?? {}).map(([key, value]) => ({
      key,
      value: String(value),
    }));
    setTaskParams(rows.length > 0 ? rows : [{ key: "", value: "" }]);
  }

  async function handleDeleteTask(task: EditionTaskSummary): Promise<void> {
    if (!edition?.editionId || !task.taskId || saving) {
      return;
    }
    if (
      !(await dialogs.confirm(
        message(MSG.PUBLISH.DESIGN.EDITIONS.CONFIRM_REMOVE_TASK),
      ))
    ) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await deleteEditionTask(edition.editionId, String(task.taskId));
      taskLoadGen.current += 1;
      if (editingTaskId === String(task.taskId)) {
        resetTaskForm();
      }
      reloadTasks();
    } catch (e) {
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapEditionTaskError(e));
    } finally {
      setSaving(false);
    }
  }

  async function handleReorderTask(
    task: EditionTaskSummary,
    phaseTasks: EditionTaskSummary[],
    index: number,
    direction: -1 | 1,
  ): Promise<void> {
    if (!edition?.editionId || !task.taskId || saving) {
      return;
    }
    const target = index + direction;
    if (target < 0 || target >= phaseTasks.length) {
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await reorderEditionTask(edition.editionId, String(task.taskId), target);
      taskLoadGen.current += 1;
      reloadTasks();
    } catch (e) {
      if (isSessionRedirectError(e)) {
        return;
      }
      setError(mapEditionTaskError(e));
    } finally {
      setSaving(false);
    }
  }

  function updateTaskParamRow(
    index: number,
    field: "key" | "value",
    value: string,
  ): void {
    setTaskParams((prev) =>
      prev.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    );
  }

  const assocIds = new Set(assoc.map((a) => a.contentListId));
  const available = allLists.filter((l) => l.contentListId && !assocIds.has(l.contentListId));
  const preTasks = tasksInPhase(tasks, "pre");
  const postTasks = tasksInPhase(tasks, "post");
  const typeOptions: string[] = (
    EDITION_TYPE_OPTIONS as readonly string[]
  ).includes(editionType)
    ? [...EDITION_TYPE_OPTIONS]
    : [editionType, ...EDITION_TYPE_OPTIONS];
  const contextNameById = (id: string | undefined): string | undefined =>
    id ? contexts.find((c) => String(c.contextId ?? "") === id)?.name : undefined;

  function renderTaskList(
    phaseTasks: EditionTaskSummary[],
    listTestId: string,
    emptyTestId: string,
  ): React.ReactNode {
    if (phaseTasks.length === 0) {
      return (
        <p style={{ color: "#666" }} data-testid={emptyTestId}>
          {message(MSG.PUBLISH.DESIGN.EDITIONS.TASKS_NONE)}
        </p>
      );
    }
    return (
      <ul style={listStyle} data-testid={listTestId}>
        {phaseTasks.map((task, index) => {
          const paramsText = Object.entries(task.params ?? {})
            .map(([key, value]) => `${key}=${value}`)
            .join(", ");
          return (
            <li
              key={task.taskId ?? task.extensionName}
              style={listItemStyle}
              data-testid={
                task.taskId ? `edition-task-row-${task.taskId}` : undefined
              }
            >
              <span>
                <span
                  data-testid={
                    task.taskId ? `edition-task-name-${task.taskId}` : undefined
                  }
                >
                  {task.extensionName}
                </span>{" "}
                {paramsText && (
                  <span
                    style={{ color: "#888" }}
                    data-testid={
                      task.taskId
                        ? `edition-task-params-${task.taskId}`
                        : undefined
                    }
                  >
                    ({paramsText})
                  </span>
                )}{" "}
                {task.continueOnFailure && (
                  <span style={{ color: "#888" }}>
                    {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_CONTINUE_ON_FAILURE)}
                  </span>
                )}
              </span>
              {task.taskId && (
                <span style={{ display: "flex", gap: 8 }}>
                  <button
                    type="button"
                    data-testid={`edition-task-move-up-${task.taskId}`}
                    style={buttonStyle}
                    disabled={saving || index === 0}
                    aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_UP)}
                    onClick={() =>
                      void handleReorderTask(task, phaseTasks, index, -1)
                    }
                  >
                    {message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_UP)}
                  </button>
                  <button
                    type="button"
                    data-testid={`edition-task-move-down-${task.taskId}`}
                    style={buttonStyle}
                    disabled={saving || index === phaseTasks.length - 1}
                    aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_DOWN)}
                    onClick={() =>
                      void handleReorderTask(task, phaseTasks, index, 1)
                    }
                  >
                    {message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_DOWN)}
                  </button>
                  <button
                    type="button"
                    data-testid={`edition-task-edit-${task.taskId}`}
                    style={buttonStyle}
                    disabled={saving}
                    aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.EDIT_TASK)}
                    onClick={() => handleEditTask(task)}
                  >
                    {message(MSG.PUBLISH.DESIGN.EDITIONS.EDIT_TASK)}
                  </button>
                  <button
                    type="button"
                    data-testid={`edition-task-remove-${task.taskId}`}
                    style={buttonStyle}
                    disabled={saving}
                    onClick={() => void handleDeleteTask(task)}
                  >
                    {message(MSG.PUBLISH.DESIGN.EDITIONS.REMOVE)}
                  </button>
                </span>
              )}
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <div data-testid="edition-editor">
      {dialogs.element}
      <h3>
        {edition?.editionId
          ? message(MSG.PUBLISH.DESIGN.EDITIONS.EDIT_EDITION)
          : message(MSG.PUBLISH.DESIGN.EDITIONS.CREATE_EDITION)}
      </h3>
      <div style={formRowStyle}>
        <label htmlFor="ed-name">* {message(MSG.PUBLISH.DESIGN.EDITIONS.NAME)}</label>
        <input
          id="ed-name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="ed-comment">{message(MSG.PUBLISH.DESIGN.EDITIONS.COMMENT)}</label>
        <input
          id="ed-comment"
          value={comment}
          onChange={(e) => setComment(e.target.value)}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="ed-priority">{message(MSG.PUBLISH.DESIGN.EDITIONS.PRIORITY_LABEL)}</label>
        <input
          id="ed-priority"
          type="number"
          min={1}
          max={5}
          value={priority}
          onChange={(e) => setPriority(Number(e.target.value))}
        />
      </div>
      <div style={formRowStyle}>
        <label htmlFor="ed-type">
          {message(MSG.PUBLISH.DESIGN.EDITIONS.EDITION_TYPE)}
        </label>
        <select
          id="ed-type"
          data-testid="edition-type"
          value={editionType}
          onChange={(e) => setEditionType(e.target.value)}
        >
          {typeOptions.map((value) => (
            <option key={value} value={value}>
              {value === "NORMAL"
                ? message(MSG.PUBLISH.DESIGN.EDITIONS.EDITION_TYPE_NORMAL)
                : value === "AUTOMATIC"
                  ? message(MSG.PUBLISH.DESIGN.EDITIONS.EDITION_TYPE_AUTOMATIC)
                  : value}
            </option>
          ))}
        </select>
      </div>
      <div style={formRowStyle}>
        <label htmlFor="ed-pub-server">
          {message(MSG.PUBLISH.DESIGN.EDITIONS.PUBLISH_SERVER)}
        </label>
        <select
          id="ed-pub-server"
          data-testid="edition-pub-server"
          value={pubServerId}
          onChange={(e) => setPubServerId(e.target.value)}
          aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.PUBLISH_SERVER_ARIA)}
        >
          <option value="">
            {message(MSG.PUBLISH.DESIGN.EDITIONS.PUBLISH_SERVER_NONE)}
          </option>
          {pubServerId.trim() &&
            !servers.some((s) => s.id === pubServerId) && (
              <option value={pubServerId}>{pubServerId}</option>
            )}
          {servers.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>

      {edition?.editionId && (
        <div style={{ marginTop: 12 }}>
          <h4>{message(MSG.PUBLISH.DESIGN.EDITIONS.ASSOCIATED_LISTS)}</h4>
          {assoc.length === 0 ? (
            <p style={{ color: "#666" }} data-testid="edition-assoc-empty">
              {message(MSG.PUBLISH.DESIGN.EDITIONS.ASSOCIATED_LISTS_NONE)}
            </p>
          ) : (
            <ul style={listStyle} data-testid="edition-assoc-list">
              {assoc.map((c, index) => (
                <li
                  key={c.contentListId ?? c.name}
                  style={listItemStyle}
                  data-testid={
                    c.contentListId
                      ? `edition-assoc-row-${c.contentListId}`
                      : undefined
                  }
                >
                  <span>
                    <span
                      data-testid={
                        c.contentListId
                          ? `edition-assoc-name-${c.contentListId}`
                          : undefined
                      }
                    >
                      {c.name}
                    </span>{" "}
                    <span style={{ color: "#888" }}>({c.listType})</span>{" "}
                    {c.assemblyContextId && (
                      <span
                        style={{ color: "#888" }}
                        data-testid={
                          c.contentListId
                            ? `edition-assoc-assembly-${c.contentListId}`
                            : undefined
                        }
                      >
                        {message(MSG.PUBLISH.DESIGN.EDITIONS.ASSEMBLY_CONTEXT)}:{" "}
                        {contextNameById(c.assemblyContextId) ??
                          c.assemblyContextId}
                      </span>
                    )}
                  </span>
                  {c.contentListId && (
                    <span style={{ display: "flex", gap: 8 }}>
                      <button
                        type="button"
                        data-testid={`edition-move-up-${c.contentListId}`}
                        style={buttonStyle}
                        disabled={saving || index === 0}
                        aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_UP)}
                        onClick={() =>
                          void handleReorder(String(c.contentListId), index, -1)
                        }
                      >
                        {message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_UP)}
                      </button>
                      <button
                        type="button"
                        data-testid={`edition-move-down-${c.contentListId}`}
                        style={buttonStyle}
                        disabled={saving || index === assoc.length - 1}
                        aria-label={message(
                          MSG.PUBLISH.DESIGN.EDITIONS.MOVE_DOWN,
                        )}
                        onClick={() =>
                          void handleReorder(String(c.contentListId), index, 1)
                        }
                      >
                        {message(MSG.PUBLISH.DESIGN.EDITIONS.MOVE_DOWN)}
                      </button>
                      <button
                        type="button"
                        data-testid={`edition-disassociate-${c.contentListId}`}
                        style={buttonStyle}
                        disabled={saving}
                        onClick={() =>
                          void handleDisassociate(String(c.contentListId))
                        }
                      >
                        {message(MSG.PUBLISH.DESIGN.EDITIONS.REMOVE)}
                      </button>
                    </span>
                  )}
                </li>
              ))}
            </ul>
          )}
          <div style={toolbarStyle}>
            <label htmlFor="ed-assoc-cl">
              {message(MSG.PUBLISH.DESIGN.EDITIONS.SELECT_LIST)}
            </label>
            <select
              id="ed-assoc-cl"
              data-testid="edition-assoc-content-list"
              value={pickCl}
              onChange={(e) => setPickCl(e.target.value)}
              aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.ASSOCIATE_LIST_ARIA)}
            >
              <option value="">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.SELECT_LIST)}
              </option>
              {available.map((l) => (
                <option key={l.contentListId} value={l.contentListId}>
                  {l.name}
                </option>
              ))}
            </select>
            <label htmlFor="ed-assoc-ctx">
              {message(MSG.PUBLISH.DESIGN.EDITIONS.SELECT_CONTEXT)}
            </label>
            <select
              id="ed-assoc-ctx"
              data-testid="edition-assoc-context"
              value={pickCtx}
              onChange={(e) => setPickCtx(e.target.value)}
              aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.DELIVERY_CONTEXT_ARIA)}
            >
              <option value="">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.SELECT_CONTEXT)}
              </option>
              {contexts.map((c) => (
                <option key={c.contextId} value={String(c.contextId ?? "")}>
                  {c.name}
                </option>
              ))}
            </select>
            <label htmlFor="ed-assoc-asm">
              {message(MSG.PUBLISH.DESIGN.EDITIONS.ASSEMBLY_CONTEXT)}
            </label>
            <select
              id="ed-assoc-asm"
              data-testid="edition-assoc-assembly-context"
              value={pickAsm}
              onChange={(e) => setPickAsm(e.target.value)}
              aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.ASSEMBLY_CONTEXT)}
            >
              <option value="">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.SELECT_ASSEMBLY_CONTEXT)}
              </option>
              {contexts.map((c) => (
                <option key={c.contextId} value={String(c.contextId ?? "")}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              data-testid="edition-associate"
              style={buttonStyle}
              disabled={saving}
              onClick={() => void handleAssociate()}
            >
              {message(MSG.PUBLISH.DESIGN.EDITIONS.ASSOCIATE)}
            </button>
          </div>
        </div>
      )}

      {edition?.editionId && (
        <div style={{ marginTop: 12 }} data-testid="edition-tasks">
          <h4>{message(MSG.PUBLISH.DESIGN.EDITIONS.PRE_TASKS)}</h4>
          {renderTaskList(preTasks, "edition-tasks-pre-list", "edition-tasks-pre-empty")}
          <h4>{message(MSG.PUBLISH.DESIGN.EDITIONS.POST_TASKS)}</h4>
          {renderTaskList(postTasks, "edition-tasks-post-list", "edition-tasks-post-empty")}
          <div style={{ marginTop: 8 }}>
            <div style={formRowStyle}>
              <label htmlFor="ed-task-phase">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PHASE)}
              </label>
              <select
                id="ed-task-phase"
                data-testid="edition-task-phase"
                value={taskPhase}
                onChange={(e) =>
                  setTaskPhase(e.target.value === "post" ? "post" : "pre")
                }
              >
                <option value="pre">
                  {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PHASE_PRE)}
                </option>
                <option value="post">
                  {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PHASE_POST)}
                </option>
              </select>
            </div>
            <div style={formRowStyle}>
              <label htmlFor="ed-task-extension">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_EXTENSION)}
              </label>
              <input
                id="ed-task-extension"
                data-testid="edition-task-extension"
                value={taskExtension}
                placeholder={message(
                  MSG.PUBLISH.DESIGN.EDITIONS.TASK_EXTENSION_PLACEHOLDER,
                )}
                list="edition-task-extensions"
                onChange={(e) => setTaskExtension(e.target.value)}
              />
              <datalist id="edition-task-extensions">
                {extensionNames.map((name) => (
                  <option key={name} value={name} />
                ))}
              </datalist>
            </div>
            <div style={formRowStyle}>
              <label htmlFor="ed-task-continue">
                {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_CONTINUE_ON_FAILURE)}
              </label>
              <input
                id="ed-task-continue"
                data-testid="edition-task-continue"
                type="checkbox"
                checked={taskContinue}
                onChange={(e) => setTaskContinue(e.target.checked)}
              />
            </div>
            <div style={formRowStyle}>
              <span>{message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PARAMS)}</span>
            </div>
            {taskParams.map((row, index) => (
              <div style={formRowStyle} key={index}>
                <label htmlFor={`ed-task-param-key-${index}`}>
                  {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PARAM_NAME)}
                </label>
                <input
                  id={`ed-task-param-key-${index}`}
                  data-testid={`edition-task-param-key-${index}`}
                  value={row.key}
                  onChange={(e) => updateTaskParamRow(index, "key", e.target.value)}
                />
                <label htmlFor={`ed-task-param-value-${index}`}>
                  {message(MSG.PUBLISH.DESIGN.EDITIONS.TASK_PARAM_VALUE)}
                </label>
                <input
                  id={`ed-task-param-value-${index}`}
                  data-testid={`edition-task-param-value-${index}`}
                  value={row.value}
                  onChange={(e) =>
                    updateTaskParamRow(index, "value", e.target.value)
                  }
                />
                <button
                  type="button"
                  data-testid={`edition-task-param-remove-${index}`}
                  style={buttonStyle}
                  aria-label={message(MSG.PUBLISH.DESIGN.EDITIONS.REMOVE_PARAM)}
                  onClick={() =>
                    setTaskParams((prev) =>
                      prev.length > 1
                        ? prev.filter((_, i) => i !== index)
                        : [{ key: "", value: "" }],
                    )
                  }
                >
                  {message(MSG.PUBLISH.DESIGN.EDITIONS.REMOVE)}
                </button>
              </div>
            ))}
            <div style={toolbarStyle}>
              <button
                type="button"
                data-testid="edition-task-param-add"
                style={buttonStyle}
                onClick={() =>
                  setTaskParams((prev) => [...prev, { key: "", value: "" }])
                }
              >
                {message(MSG.PUBLISH.DESIGN.EDITIONS.ADD_PARAM)}
              </button>
              <button
                type="button"
                data-testid="edition-task-save"
                style={buttonStyle}
                disabled={saving}
                onClick={() => void handleSaveTask()}
              >
                {editingTaskId
                  ? message(MSG.PUBLISH.DESIGN.EDITIONS.SAVE_TASK)
                  : message(MSG.PUBLISH.DESIGN.EDITIONS.ADD_TASK)}
              </button>
              {editingTaskId && (
                <button
                  type="button"
                  data-testid="edition-task-cancel-edit"
                  style={buttonStyle}
                  onClick={() => resetTaskForm()}
                >
                  {message(MSG.PUBLISH_BACK)}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {edition?.editionId && (
        <div style={{ marginTop: 16, borderTop: "1px solid #eee", paddingTop: 12 }}>
          <h4>{message(MSG.PUBLISH.DESIGN.EDITIONS.COPY_TO_SITE_HEADING)}</h4>
          <div style={formRowStyle}>
            <label htmlFor="copy-site">{message(MSG.PUBLISH.DESIGN.EDITIONS.TARGET_SITE)}</label>
            <select
              id="copy-site"
              value={copySiteId}
              onChange={(e) => setCopySiteId(e.target.value)}
            >
              {sites.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </div>
          <div style={formRowStyle}>
            <label htmlFor="copy-name">{message(MSG.PUBLISH.DESIGN.EDITIONS.NEW_NAME_OPTIONAL)}</label>
            <input
              id="copy-name"
              value={copyName}
              onChange={(e) => setCopyName(e.target.value)}
            />
          </div>
          <button
            type="button"
            data-testid="edition-copy"
            style={buttonStyle}
            disabled={saving}
            onClick={() => void handleCopy()}
          >
            {message(MSG.PUBLISH.DESIGN.EDITIONS.COPY_EDITION)}
          </button>
        </div>
      )}

      {error && (
        <p style={errorStyle} role="alert">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        <button
          type="button"
          data-testid="edition-save"
          style={primaryButtonStyle}
          disabled={saving}
          onClick={() => void handleSave()}
        >
          {message(MSG.PUBLISH_SAVE)}
        </button>
        <button type="button" style={buttonStyle} onClick={onCancel}>
          {message(MSG.PUBLISH_BACK)}
        </button>
        {edition?.editionId && (
          <button
            type="button"
            data-testid="edition-delete"
            style={buttonStyle}
            disabled={saving}
            onClick={() => void handleDelete()}
          >
            {message(MSG.PUBLISH.DESIGN.EDITIONS.DELETE)}
          </button>
        )}
      </div>
    </div>
  );
}
