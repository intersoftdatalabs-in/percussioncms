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
import { formatApiError, isSessionRedirectError } from "../api/client";
import {
  deleteExplorerListColumns,
  listColumnsHttpStatus,
  saveExplorerListColumns,
} from "../api/contentExplorer/listColumnsApi";
import { DISPLAY_FORMAT_FIELD_CATALOG, SYS_TITLE_SOURCE } from "../developer/displayFormatColumns";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface ExplorerListColumnsPanelProps {
  folderPath: string | null;
  /** Sources currently applied to the list (may be empty). */
  selectedSources: readonly string[];
  onSaved: (sources: string[]) => void;
  saveColumns?: (
    folderPath: string,
    columns: readonly string[],
  ) => Promise<{ columns: string[] }>;
  /** Reset-to-default seam (#9712); defaults to the DELETE list-columns call. */
  resetColumns?: (folderPath: string) => Promise<{ columns: string[] }>;
}

/**
 * Move one draft column by one slot (#8115, parent #4530). The locked
 * title source ({@link SYS_TITLE_SOURCE}) stays pinned at index 0: it
 * can never move, and no other column can move above it. Out-of-range
 * indexes and moves that would leave the list are identity. Pure so
 * Vitest can drive it without rendering.
 */
export function moveListColumn(
  draft: readonly string[],
  index: number,
  delta: -1 | 1,
): string[] {
  const pinnedFirst =
    draft.length > 0 && draft[0].toLowerCase() === SYS_TITLE_SOURCE;
  const floor = pinnedFirst ? 1 : 0;
  if (index < floor || index >= draft.length) {
    return [...draft];
  }
  if (draft[index].toLowerCase() === SYS_TITLE_SOURCE) {
    return [...draft];
  }
  const next = index + delta;
  if (next < floor || next >= draft.length) {
    return [...draft];
  }
  const copy = [...draft];
  const [row] = copy.splice(index, 1);
  copy.splice(next, 0, row);
  return copy;
}

/**
 * Catalog label for a column source, falling back to the raw source
 * when the catalog has no entry (forward-compat with server sources
 * the catalog does not know yet).
 */
export function listColumnLabel(source: string): string {
  const key = source.toLowerCase();
  return (
    DISPLAY_FORMAT_FIELD_CATALOG.find((f) => f.source === key)?.label ?? source
  );
}

export function ExplorerListColumnsPanel({
  folderPath,
  selectedSources,
  onSaved,
  saveColumns = saveExplorerListColumns,
  resetColumns = deleteExplorerListColumns,
}: ExplorerListColumnsPanelProps): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<string[]>(() =>
    selectedSources.length > 0 ? [...selectedSources] : [SYS_TITLE_SOURCE],
  );
  const [error, setError] = useState<string | null>(null);
  const [httpStatus, setHttpStatus] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  /** In-app reset confirmation (#9712); never a native window.confirm. */
  const [confirmingReset, setConfirmingReset] = useState(false);
  /**
   * Folder the confirmation was opened for (#9712 Codex round-2 P2). The
   * shell reuses this panel across folder navigation, so confirming must
   * target the folder that opened the confirmation — never a folder the
   * operator navigated to afterwards.
   */
  const [confirmFolder, setConfirmFolder] = useState<string | null>(null);
  /** Custom columns active = a saved overlay is currently applied. */
  const hasCustomColumns = selectedSources.length > 0;
  const resetTriggerRef = useRef<HTMLButtonElement>(null);
  const resetConfirmRef = useRef<HTMLDivElement>(null);
  const restoreResetFocusRef = useRef(false);
  const folderPathRef = useRef(folderPath);
  folderPathRef.current = folderPath;

  // Move keyboard focus into the alertdialog when it opens so assistive
  // technology announces the confirmation (#9712 Codex P2). Cancel/error
  // paths restore focus to the Reset trigger once it is enabled again:
  // focusing a still-busy (disabled) button is ignored, so the restore is
  // deferred until busy clears.
  useEffect(() => {
    if (!busy && restoreResetFocusRef.current) {
      restoreResetFocusRef.current = false;
      resetTriggerRef.current?.focus();
    }
    if (confirmingReset) {
      resetConfirmRef.current?.focus();
    }
  }, [busy, confirmingReset]);

  // Navigating to another folder dismisses a pending reset confirmation
  // bound to the previous folder.
  useEffect(() => {
    setConfirmingReset(false);
    setConfirmFolder(null);
  }, [folderPath]);

  function closeResetConfirm(): void {
    setConfirmingReset(false);
    setConfirmFolder(null);
    restoreResetFocusRef.current = true;
  }

  const selected = useMemo(() => new Set(draft.map((s) => s.toLowerCase())), [draft]);

  function toggle(source: string): void {
    if (source === SYS_TITLE_SOURCE) return;
    setDraft((prev) => {
      const key = source.toLowerCase();
      if (prev.some((s) => s.toLowerCase() === key)) {
        return prev.filter((s) => s.toLowerCase() !== key);
      }
      return [...prev, source];
    });
  }

  function move(index: number, delta: -1 | 1): void {
    setDraft((prev) => moveListColumn(prev, index, delta));
  }

  async function apply(): Promise<void> {
    setError(null);
    setHttpStatus(null);
    const path = folderPath?.trim() ?? "";
    if (!path) {
      setHttpStatus(400);
      setError(message(EXPLORER_MSG.LIST_COLUMNS_NEED_FOLDER));
      return;
    }
    setBusy(true);
    try {
      const saved = await saveColumns(path, draft);
      const next = saved.columns.length > 0 ? saved.columns : draft;
      onSaved(next);
      setOpen(false);
    } catch (err) {
      if (isSessionRedirectError(err)) return;
      const status = listColumnsHttpStatus(err);
      setHttpStatus(status);
      const detail = formatApiError(err, message(EXPLORER_MSG.LIST_COLUMNS_SAVE_ERROR));
      const withStatus =
        status != null && !detail.includes(`HTTP ${status}`)
          ? `${detail} (HTTP ${status})`
          : detail;
      setError(withStatus);
    } finally {
      setBusy(false);
    }
  }

  async function confirmReset(): Promise<void> {
    setError(null);
    setHttpStatus(null);
    // Bind to the folder that opened the confirmation, not the current prop.
    const path = confirmFolder ?? folderPath?.trim() ?? "";
    if (!path) {
      closeResetConfirm();
      setHttpStatus(400);
      setError(message(EXPLORER_MSG.LIST_COLUMNS_NEED_FOLDER));
      return;
    }
    setBusy(true);
    try {
      await resetColumns(path);
      setConfirmingReset(false);
      setConfirmFolder(null);
      // If the operator navigated mid-flight, the cleared overlay belongs
      // to the captured folder; do not blank the new folder's columns.
      if ((folderPathRef.current?.trim() ?? "") === path) {
        // Empty sources reload the shared display-format defaults immediately.
        onSaved([]);
      }
      setOpen(false);
    } catch (err) {
      if (isSessionRedirectError(err)) return;
      closeResetConfirm();
      const status = listColumnsHttpStatus(err);
      setHttpStatus(status);
      const detail = formatApiError(err, message(EXPLORER_MSG.LIST_COLUMNS_RESET_ERROR));
      const withStatus =
        status != null && !detail.includes(`HTTP ${status}`)
          ? `${detail} (HTTP ${status})`
          : detail;
      setError(withStatus);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div data-testid="explorer-list-columns">
      <button
        type="button"
        data-testid="explorer-list-columns-open"
        onClick={() => {
          setDraft(selectedSources.length > 0 ? [...selectedSources] : [SYS_TITLE_SOURCE]);
          setError(null);
          setHttpStatus(null);
          setConfirmingReset(false);
          setConfirmFolder(null);
          setOpen((v) => !v);
        }}
      >
        {message(EXPLORER_MSG.LIST_COLUMNS_OPEN)}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label={message(EXPLORER_MSG.LIST_COLUMNS_OPEN)}
          data-testid="explorer-list-columns-dialog"
        >
          <ul style={{ listStyle: "none", margin: "8px 0", padding: 0 }}>
            {DISPLAY_FORMAT_FIELD_CATALOG.map((field) => {
              const locked = field.source === SYS_TITLE_SOURCE;
              return (
                <li key={field.source}>
                  <label>
                    <input
                      type="checkbox"
                      data-testid={`explorer-list-column-${field.source}`}
                      checked={locked || selected.has(field.source)}
                      disabled={locked || busy}
                      onChange={() => toggle(field.source)}
                    />{" "}
                    {field.label}
                  </label>
                </li>
              );
            })}
          </ul>
          {/*
           * Ordered save preview (#8115): the draft in save order with
           * accessible move-up / move-down controls per column. The
           * locked title column stays pinned first; Apply persists this
           * order and the detail list renders it immediately.
           */}
          <div data-testid="explorer-list-columns-order">
            <span>{message(EXPLORER_MSG.LIST_COLUMNS_ORDER_LABEL)}</span>
            <ol style={{ listStyle: "decimal", margin: "4px 0 8px 20px", padding: 0 }}>
              {draft.map((source, index) => {
                const locked = source.toLowerCase() === SYS_TITLE_SOURCE;
                const pinnedFirst =
                  draft.length > 0 &&
                  draft[0].toLowerCase() === SYS_TITLE_SOURCE;
                const label = listColumnLabel(source);
                const upDisabled =
                  locked || busy || index <= (pinnedFirst ? 1 : 0);
                const downDisabled = locked || busy || index >= draft.length - 1;
                return (
                  <li
                    // Draft sources are unique: the server rejects
                    // duplicates (HTTP 400) and toggle() never adds one.
                    // Keying by source (not index) keeps keyboard focus
                    // on the moved row's controls across reorders.
                    key={source}
                    data-testid={`explorer-list-columns-order-item-${source}`}
                  >
                    <span>{label}</span>{" "}
                    <button
                      type="button"
                      data-testid={`explorer-list-column-move-up-${source}`}
                      aria-label={`${label}: ${message(EXPLORER_MSG.LIST_COLUMNS_MOVE_UP)}`}
                      title={message(EXPLORER_MSG.LIST_COLUMNS_MOVE_UP)}
                      disabled={upDisabled}
                      onClick={() => move(index, -1)}
                    >
                      {message(EXPLORER_MSG.LIST_COLUMNS_MOVE_UP)}
                    </button>{" "}
                    <button
                      type="button"
                      data-testid={`explorer-list-column-move-down-${source}`}
                      aria-label={`${label}: ${message(EXPLORER_MSG.LIST_COLUMNS_MOVE_DOWN)}`}
                      title={message(EXPLORER_MSG.LIST_COLUMNS_MOVE_DOWN)}
                      disabled={downDisabled}
                      onClick={() => move(index, 1)}
                    >
                      {message(EXPLORER_MSG.LIST_COLUMNS_MOVE_DOWN)}
                    </button>
                  </li>
                );
              })}
            </ol>
          </div>
          <button
            type="button"
            data-testid="explorer-list-columns-apply"
            disabled={busy}
            onClick={() => void apply()}
          >
            {message(EXPLORER_MSG.LIST_COLUMNS_APPLY)}
          </button>{" "}
          {hasCustomColumns ? (
            <>
              <button
                type="button"
                ref={resetTriggerRef}
                data-testid="explorer-list-columns-reset"
                disabled={busy}
                onClick={() => {
                  setError(null);
                  setHttpStatus(null);
                  setConfirmFolder(folderPath?.trim() ?? "");
                  setConfirmingReset(true);
                }}
              >
                {message(EXPLORER_MSG.LIST_COLUMNS_RESET)}
              </button>
              {confirmingReset ? (
                <div
                  role="alertdialog"
                  ref={resetConfirmRef}
                  tabIndex={-1}
                  aria-labelledby="explorer-list-columns-reset-confirm-text"
                  data-testid="explorer-list-columns-reset-confirm"
                >
                  <p id="explorer-list-columns-reset-confirm-text">
                    {message(EXPLORER_MSG.LIST_COLUMNS_RESET_CONFIRM)}
                  </p>
                  <button
                    type="button"
                    data-testid="explorer-list-columns-reset-confirm-yes"
                    disabled={busy}
                    onClick={() => void confirmReset()}
                  >
                    {message(EXPLORER_MSG.LIST_COLUMNS_RESET)}
                  </button>{" "}
                  <button
                    type="button"
                    data-testid="explorer-list-columns-reset-confirm-cancel"
                    disabled={busy}
                    onClick={() => closeResetConfirm()}
                  >
                    {message(EXPLORER_MSG.CONFIRM_CANCEL)}
                  </button>
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
      {error ? (
        <p
          role="alert"
          data-testid="explorer-list-columns-error"
          data-http-status={httpStatus ?? ""}
        >
          {error}
        </p>
      ) : null}
    </div>
  );
}
