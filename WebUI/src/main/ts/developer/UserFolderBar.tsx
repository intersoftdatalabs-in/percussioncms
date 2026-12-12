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

import React, { useState } from "react";
import type { UserFolderDomain, UserFolderNode } from "../api/developer/types";
import {
  createUserFolder,
  deleteUserFolder,
  renameUserFolder,
} from "../api/developer/userFoldersApi";
import { catalogColors } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  FOLDER_FILTER_ALL,
  FOLDER_FILTER_UNFILED,
  buildFolderOptions,
} from "./userFolders";

export interface UserFolderBarProps {
  domain: UserFolderDomain;
  testIdPrefix: string;
  nodes: readonly UserFolderNode[];
  selectedFolder: string;
  onSelectFolder: (folder: string) => void;
  onChanged: () => void | Promise<void>;
}

const barBtnStyle: React.CSSProperties = {
  padding: "5px 10px",
  borderRadius: "4px",
  border: `1px solid ${catalogColors.softBorder}`,
  background: "#fff",
  cursor: "pointer",
  fontSize: "0.85rem",
};

const inputStyle: React.CSSProperties = {
  padding: "5px 8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  fontSize: "0.88rem",
};

export interface UserFolderAssignSelectProps {
  domain: UserFolderDomain;
  testId: string;
  nodes: readonly UserFolderNode[];
  objectKey: string;
  objectGuid?: string | null;
  objectName?: string | null;
  currentFolderGuid: string;
  onMoved: () => void | Promise<void>;
}

/**
 * Per-row folder assignment dropdown for Content Types, Templates, and Slots (CD-02).
 */
export function UserFolderAssignSelect({
  domain,
  testId,
  nodes,
  objectKey,
  objectGuid,
  objectName,
  currentFolderGuid,
  onMoved,
}: UserFolderAssignSelectProps): React.ReactElement {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folders = buildFolderOptions(nodes);

  async function handleChange(nextFolderGuid: string) {
    setBusy(true);
    setError(null);
    try {
      const { moveItemToUserFolder } = await import("../api/developer/userFoldersApi");
      await moveItemToUserFolder(domain, {
        objectKey,
        objectGuid,
        objectName,
        targetFolderGuid: nextFolderGuid || null,
      });
      await onMoved();
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.FOLDER_ERROR));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "inline-flex", flexDirection: "column", gap: "2px" }}>
      <select
        data-testid={testId}
        aria-label={`${DEV_MSG.FOLDER_COL} ${objectName || objectKey}`}
        value={currentFolderGuid}
        disabled={busy}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => void handleChange(e.target.value)}
        style={{
          padding: "3px 6px",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          fontSize: "0.85rem",
          maxWidth: "180px",
        }}
      >
        <option value="">{DEV_MSG.FOLDER_UNFILED}</option>
        {folders.map((f) => (
          <option key={f.guid} value={f.guid}>
            {f.path}
          </option>
        ))}
      </select>
      {error ? (
        <span
          role="alert"
          data-testid={`${testId}-error`}
          style={{ color: catalogColors.error, fontSize: "0.78rem" }}
        >
          {error}
        </span>
      ) : null}
    </div>
  );
}

/**
 * Reusable Workbench user-folder toolbar for Content Types, Templates, and Slots (CD-02).
 * Supports filtering by folder, creating folders, renaming the selected folder, and deleting
 * the selected folder with inline confirmation.
 */
export function UserFolderBar({
  domain,
  testIdPrefix,
  nodes,
  selectedFolder,
  onSelectFolder,
  onChanged,
}: UserFolderBarProps): React.ReactElement {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [renameName, setRenameName] = useState("");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const folders = buildFolderOptions(nodes);
  const activeFolder =
    selectedFolder !== FOLDER_FILTER_ALL && selectedFolder !== FOLDER_FILTER_UNFILED
      ? folders.find((f) => f.guid === selectedFolder) || null
      : null;

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) {
      setError(DEV_MSG.FOLDER_NAME_REQUIRED);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const parentGuid = activeFolder ? activeFolder.guid : null;
      const created = await createUserFolder(domain, trimmed, parentGuid);
      setCreating(false);
      setNewName("");
      await onChanged();
      if (created.guid) {
        onSelectFolder(created.guid);
      }
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.FOLDER_ERROR));
    } finally {
      setBusy(false);
    }
  }

  async function handleRenameSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeFolder) return;
    const trimmed = renameName.trim();
    if (!trimmed) {
      setError(DEV_MSG.FOLDER_NAME_REQUIRED);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await renameUserFolder(domain, activeFolder.guid, trimmed);
      setRenaming(false);
      setRenameName("");
      await onChanged();
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.FOLDER_ERROR));
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteConfirm() {
    if (!activeFolder) return;
    setBusy(true);
    setError(null);
    try {
      await deleteUserFolder(domain, activeFolder.guid);
      setConfirmDelete(false);
      onSelectFolder(FOLDER_FILTER_ALL);
      await onChanged();
    } catch (err: unknown) {
      setError(panelErrMsg(err, DEV_MSG.FOLDER_ERROR));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      data-testid={`${testIdPrefix}-folder-bar`}
      style={{
        display: "flex",
        flexDirection: "column",
        gap: "8px",
        padding: "8px 12px",
        background: "#f8fafc",
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: "6px",
        marginBottom: "10px",
      }}
    >
      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          gap: "8px",
        }}
      >
        <label
          htmlFor={`${testIdPrefix}-folder-select`}
          style={{ fontSize: "0.85rem", fontWeight: 600 }}
        >
          {DEV_MSG.FOLDER_LABEL}
        </label>
        <select
          id={`${testIdPrefix}-folder-select`}
          data-testid={`${testIdPrefix}-folder-select`}
          value={selectedFolder}
          disabled={busy}
          onChange={(e) => {
            setConfirmDelete(false);
            setRenaming(false);
            setError(null);
            onSelectFolder(e.target.value);
          }}
          style={inputStyle}
        >
          <option value={FOLDER_FILTER_ALL}>{DEV_MSG.FOLDER_ALL}</option>
          <option value={FOLDER_FILTER_UNFILED}>{DEV_MSG.FOLDER_UNFILED}</option>
          {folders.map((f) => (
            <option key={f.guid} value={f.guid}>
              {f.path}
            </option>
          ))}
        </select>

        <button
          type="button"
          data-testid={`${testIdPrefix}-folder-new-btn`}
          disabled={busy}
          onClick={() => {
            setCreating((prev) => !prev);
            setRenaming(false);
            setConfirmDelete(false);
            setError(null);
          }}
          style={barBtnStyle}
        >
          {DEV_MSG.FOLDER_NEW}
        </button>

        {activeFolder ? (
          <>
            <button
              type="button"
              data-testid={`${testIdPrefix}-folder-rename-btn`}
              disabled={busy}
              onClick={() => {
                setRenaming((prev) => !prev);
                setRenameName(activeFolder.name);
                setCreating(false);
                setConfirmDelete(false);
                setError(null);
              }}
              style={barBtnStyle}
            >
              {DEV_MSG.FOLDER_RENAME}
            </button>
            <button
              type="button"
              data-testid={`${testIdPrefix}-folder-delete-btn`}
              disabled={busy}
              onClick={() => {
                setConfirmDelete((prev) => !prev);
                setCreating(false);
                setRenaming(false);
                setError(null);
              }}
              style={{ ...barBtnStyle, color: catalogColors.error }}
            >
              {DEV_MSG.FOLDER_DELETE}
            </button>
          </>
        ) : null}
      </div>

      {creating ? (
        <form
          onSubmit={(e) => void handleCreateSubmit(e)}
          data-testid={`${testIdPrefix}-folder-create-form`}
          style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
        >
          <input
            type="text"
            data-testid={`${testIdPrefix}-folder-create-input`}
            value={newName}
            disabled={busy}
            placeholder={DEV_MSG.FOLDER_NAME_PLACEHOLDER}
            aria-label={DEV_MSG.FOLDER_NAME_PLACEHOLDER}
            onChange={(e) => setNewName(e.target.value)}
            style={inputStyle}
          />
          <button
            type="submit"
            data-testid={`${testIdPrefix}-folder-create-submit`}
            disabled={busy}
            style={{
              ...barBtnStyle,
              background: catalogColors.accent,
              color: "#fff",
              borderColor: catalogColors.accent,
            }}
          >
            {DEV_MSG.FOLDER_CREATE_SAVE}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-folder-create-cancel`}
            disabled={busy}
            onClick={() => {
              setCreating(false);
              setNewName("");
              setError(null);
            }}
            style={barBtnStyle}
          >
            {DEV_MSG.FOLDER_CANCEL}
          </button>
        </form>
      ) : null}

      {renaming && activeFolder ? (
        <form
          onSubmit={(e) => void handleRenameSubmit(e)}
          data-testid={`${testIdPrefix}-folder-rename-form`}
          style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
        >
          <input
            type="text"
            data-testid={`${testIdPrefix}-folder-rename-input`}
            value={renameName}
            disabled={busy}
            aria-label={DEV_MSG.FOLDER_RENAME}
            onChange={(e) => setRenameName(e.target.value)}
            style={inputStyle}
          />
          <button
            type="submit"
            data-testid={`${testIdPrefix}-folder-rename-submit`}
            disabled={busy}
            style={{
              ...barBtnStyle,
              background: catalogColors.accent,
              color: "#fff",
              borderColor: catalogColors.accent,
            }}
          >
            {DEV_MSG.FOLDER_RENAME_SAVE}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-folder-rename-cancel`}
            disabled={busy}
            onClick={() => {
              setRenaming(false);
              setRenameName("");
              setError(null);
            }}
            style={barBtnStyle}
          >
            {DEV_MSG.FOLDER_CANCEL}
          </button>
        </form>
      ) : null}

      {confirmDelete && activeFolder ? (
        <div
          data-testid={`${testIdPrefix}-folder-delete-confirm`}
          style={{ display: "flex", alignItems: "center", gap: "8px", flexWrap: "wrap" }}
        >
          <span style={{ fontSize: "0.85rem", color: catalogColors.error }}>
            {DEV_MSG.FOLDER_DELETE_CONFIRM}
          </span>
          <button
            type="button"
            data-testid={`${testIdPrefix}-folder-delete-confirm-btn`}
            disabled={busy}
            onClick={() => void handleDeleteConfirm()}
            style={{
              ...barBtnStyle,
              background: catalogColors.error,
              color: "#fff",
              borderColor: catalogColors.error,
            }}
          >
            {DEV_MSG.FOLDER_DELETE_YES}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-folder-delete-cancel-btn`}
            disabled={busy}
            onClick={() => setConfirmDelete(false)}
            style={barBtnStyle}
          >
            {DEV_MSG.FOLDER_CANCEL}
          </button>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          data-testid={`${testIdPrefix}-folder-error`}
          style={{ color: catalogColors.error, fontSize: "0.85rem" }}
        >
          {error}
        </div>
      ) : null}
    </div>
  );
}
