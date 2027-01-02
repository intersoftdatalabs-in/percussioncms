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

/**
 * Multi-file upload dialog for Content Explorer (#9918, parent #4530).
 *
 * <p>Keyboard and mouse operators pick one or more files without
 * drag-and-drop (the explorer toolbar's <strong>Upload files</strong> button
 * opens this dialog). Each queued file renders its own row with a live
 * progress bar, status, and per-file error/conflict reporting. An in-flight
 * batch can be canceled, failed/conflicting rows can be retried after
 * changing the duplicate-name policy, and the folder refreshes once the run
 * finishes with uploaded files. The component also accepts
 * {@code initialFiles} so OS file drops can reuse the same surface.</p>
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import {
  uploadAssetFile,
  type UploadConflictMode,
} from "../api/dashboard/shellGadgetsApi";
import { message } from "../i18n/message";
import { explorerUploadAssetTypeForFile } from "./explorerDragDrop";
import { EXPLORER_MSG } from "./messages";
import {
  appendUploadQueue,
  createUploadQueue,
  formatUploadQueueSummary,
  isUploadRetryable,
  runUploadQueue,
  summarizeUploadQueue,
  uploadEntryPercent,
  uploadEntryStatusText,
  type UploadOne,
  type UploadQueueEntry,
} from "./uploadQueue";

export interface UploadAssetsDialogProps {
  /** Target folder path (finder form) receiving the uploads. */
  folder: string;
  /** Parent busy flag (another explorer action pending). */
  busy?: boolean;
  /**
   * Files to queue and start immediately (OS drop reuse). Absent for the
   * toolbar-triggered dialog where the operator chooses files.
   */
  initialFiles?: ReadonlyArray<File>;
  /** Upload transport override for tests; defaults to uploadAssetFile. */
  uploadOne?: UploadOne;
  /** Called after a run that uploaded at least one file so the host refreshes. */
  onUploaded?: (uploadedCount: number) => void;
  onClose: () => void;
}

const defaultUploadOne: UploadOne = (file, folder, opts) =>
  uploadAssetFile({
    file,
    folder,
    assetType: explorerUploadAssetTypeForFile(file),
    conflictMode: opts.conflictMode,
    onProgress: opts.onProgress,
    signal: opts.signal,
  });

const CONFLICT_MODES: ReadonlyArray<{
  value: UploadConflictMode;
  key: string;
}> = [
  { value: "error", key: EXPLORER_MSG.UPLOAD_CONFLICT_REPORT },
  { value: "skip", key: EXPLORER_MSG.UPLOAD_CONFLICT_SKIP },
  { value: "overwrite", key: EXPLORER_MSG.UPLOAD_CONFLICT_OVERWRITE },
  { value: "uniquify", key: EXPLORER_MSG.UPLOAD_CONFLICT_KEEP_BOTH },
];

export function UploadAssetsDialog({
  folder,
  busy,
  initialFiles,
  uploadOne = defaultUploadOne,
  onUploaded,
  onClose,
}: UploadAssetsDialogProps): React.ReactElement {
  const [entries, setEntries] = useState<UploadQueueEntry[]>([]);
  const [running, setRunning] = useState(false);
  const [conflictMode, setConflictMode] = useState<UploadConflictMode>("error");
  const [summary, setSummary] = useState<{
    text: string;
    outcome: "success" | "partial" | "none";
  } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const startRef = useRef<HTMLButtonElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const wasRunningRef = useRef(running);
  const abortRef = useRef<AbortController | null>(null);
  const entriesRef = useRef<UploadQueueEntry[]>([]);
  const mountedRef = useRef(true);
  const initialRanRef = useRef(false);

  useEffect(() => {
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useDialogEscape(true, running, () => {
    if (!running) {
      onClose();
    }
  });
  useDialogFocusTrap(true, rootRef, fileInputRef);

  const applyEntries = useCallback((next: UploadQueueEntry[]) => {
    entriesRef.current = next;
    setEntries(next);
  }, []);

  const applyEntryPatch = useCallback(
    (id: string, patch: Partial<UploadQueueEntry>) => {
      const next = entriesRef.current.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      );
      entriesRef.current = next;
      setEntries(next);
    },
    [],
  );

  const startRun = useCallback(
    async (toRun: UploadQueueEntry[], onlyRetryable: boolean) => {
      if (abortRef.current) {
        return;
      }
      const controller = new AbortController();
      abortRef.current = controller;
      setRunning(true);
      setSummary(null);
      try {
        await runUploadQueue(toRun, {
          folder,
          conflictMode,
          signal: controller.signal,
          uploadOne,
          onEntry: applyEntryPatch,
          onlyRetryable,
        });
      } finally {
        abortRef.current = null;
        if (mountedRef.current) {
          setRunning(false);
          const outcome = formatUploadQueueSummary(
            entriesRef.current,
            folder,
          );
          setSummary({ text: outcome.text, outcome: outcome.outcome });
          if (outcome.uploaded > 0) {
            onUploaded?.(outcome.uploaded);
          }
        }
      }
    },
    [applyEntryPatch, conflictMode, folder, onUploaded, uploadOne],
  );

  useEffect(() => {
    if (initialRanRef.current || !initialFiles || initialFiles.length === 0) {
      return;
    }
    initialRanRef.current = true;
    const initialEntries = createUploadQueue(initialFiles, 0);
    applyEntries(initialEntries);
    void startRun(initialEntries, false);
    // Only the first mount should auto-start the provided drop files.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onFilesPicked = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const picked = event.target.files ? Array.from(event.target.files) : [];
      event.target.value = "";
      if (picked.length === 0) {
        return;
      }
      setSummary(null);
      applyEntries(appendUploadQueue(entriesRef.current, picked));
    },
    [applyEntries],
  );

  const counts = summarizeUploadQueue(entries);
  const hasQueued = entries.some((entry) => entry.status === "queued");
  const hasRetryable = entries.some(isUploadRetryable);
  const locked = Boolean(busy) && !running;

  // Keep keyboard focus stable across the running-state button swap (#9940
  // Codex [P2]): Start/Retry/Close unmount when a run starts and Cancel
  // unmounts when it ends, which would drop focus to <body>. When focus was
  // lost with the unmounted control, move it to the logical successor
  // (Cancel while running; Retry, then Start, then Close when idle) so the
  // operator can keep tabbing / cancel without hunting from the top.
  useEffect(() => {
    if (wasRunningRef.current === running) {
      return;
    }
    wasRunningRef.current = running;
    const root = rootRef.current;
    const active = document.activeElement;
    if (
      root &&
      active instanceof HTMLElement &&
      active !== document.body &&
      root.contains(active) &&
      !active.hasAttribute("disabled")
    ) {
      return;
    }
    let successor: HTMLButtonElement | null = null;
    if (running) {
      successor = cancelRef.current;
    } else if (hasRetryable) {
      successor = retryRef.current;
    } else if (hasQueued && !locked) {
      successor = startRef.current;
    } else {
      successor = closeRef.current;
    }
    successor?.focus();
  }, [running, hasRetryable, hasQueued, locked]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-upload-title"
      data-testid="explorer-upload-dialog"
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(15,23,42,0.45)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        zIndex: 40,
      }}
    >
      <div
        style={{
          background: "#fff",
          color: "#0f172a",
          width: 560,
          maxWidth: "calc(100vw - 32px)",
          maxHeight: "calc(100vh - 48px)",
          overflow: "auto",
          padding: 16,
          borderRadius: 8,
        }}
      >
        <h2
          id="explorer-upload-title"
          style={{ fontSize: 16, margin: "0 0 8px" }}
        >
          {message(EXPLORER_MSG.UPLOAD_FILES)}
        </h2>
        <p
          data-testid="explorer-upload-folder"
          style={{ margin: "0 0 12px", fontSize: 13, color: "#475569" }}
        >
          {message(EXPLORER_MSG.LIST_LOAD_ERROR_FOLDER).replace(
            "{path}",
            folder || "/",
          )}
        </p>

        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: 12,
            alignItems: "flex-end",
            marginBottom: 12,
          }}
        >
          <label style={{ fontSize: 13 }}>
            {message(EXPLORER_MSG.UPLOAD_CHOOSE_FILES)}
            <input
              ref={fileInputRef}
              type="file"
              multiple
              disabled={running || locked}
              data-testid="explorer-upload-file-input"
              aria-label={message(EXPLORER_MSG.UPLOAD_CHOOSE_FILES)}
              onChange={onFilesPicked}
              style={{ display: "block", marginTop: 4 }}
            />
          </label>
          <label style={{ fontSize: 13 }}>
            {message(EXPLORER_MSG.UPLOAD_CONFLICT_POLICY)}
            <select
              data-testid="explorer-upload-conflict-mode"
              value={conflictMode}
              disabled={running || locked}
              onChange={(ev) =>
                setConflictMode(ev.target.value as UploadConflictMode)
              }
              style={{ display: "block", marginTop: 4, padding: 4 }}
            >
              {CONFLICT_MODES.map((mode) => (
                <option key={mode.value} value={mode.value}>
                  {message(mode.key)}
                </option>
              ))}
            </select>
          </label>
        </div>

        <ul
          data-testid="explorer-upload-list"
          aria-label={message(EXPLORER_MSG.UPLOAD_FILES)}
          style={{ listStyle: "none", margin: "0 0 12px", padding: 0 }}
        >
          {entries.map((entry) => {
            const percent = uploadEntryPercent(entry);
            return (
              <li
                key={entry.id}
                data-testid="explorer-upload-row"
                data-file-name={entry.fileName}
                data-status={entry.status}
                style={{
                  border: "1px solid #e2e8f0",
                  borderRadius: 6,
                  padding: 8,
                  marginBottom: 8,
                }}
              >
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    gap: 8,
                    fontSize: 13,
                    fontWeight: 600,
                  }}
                >
                  <span data-testid="explorer-upload-file-name">
                    {entry.fileName}
                  </span>
                  <span>{percent}%</span>
                </div>
                <progress
                  data-testid="explorer-upload-progress"
                  max={100}
                  value={percent}
                  aria-label={`${message(EXPLORER_MSG.UPLOAD_PROGRESS)}: ${entry.fileName}`}
                  style={{ width: "100%", marginTop: 6 }}
                />
                <div
                  data-testid="explorer-upload-status"
                  style={{
                    fontSize: 12,
                    marginTop: 4,
                    color:
                      entry.status === "failed" || entry.status === "conflict"
                        ? "#991b1b"
                        : "#334155",
                  }}
                >
                  {uploadEntryStatusText(entry)}
                </div>
              </li>
            );
          })}
        </ul>

        <div
          role="status"
          aria-live="polite"
          data-testid="explorer-upload-summary"
          data-outcome={summary?.outcome ?? ""}
          style={{ fontSize: 13, minHeight: 18, marginBottom: 12 }}
        >
          {summary?.text ?? ""}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "flex-end",
            gap: 8,
          }}
        >
          {running ? (
            <button
              ref={cancelRef}
              type="button"
              data-testid="explorer-upload-cancel"
              onClick={() => abortRef.current?.abort()}
            >
              {message(EXPLORER_MSG.CONFIRM_CANCEL)}
            </button>
          ) : (
            <>
              {hasRetryable ? (
                <button
                  ref={retryRef}
                  type="button"
                  data-testid="explorer-upload-retry"
                  disabled={counts.pending > 0 ? false : locked}
                  onClick={() => void startRun(entriesRef.current, true)}
                >
                  {message(EXPLORER_MSG.UPLOAD_RETRY_FAILED)}
                </button>
              ) : null}
              <button
                ref={startRef}
                type="button"
                data-testid="explorer-upload-start"
                disabled={!hasQueued || locked}
                onClick={() => void startRun(entriesRef.current, false)}
              >
                {message(EXPLORER_MSG.UPLOAD_FILES)}
              </button>
              <button
                ref={closeRef}
                type="button"
                data-testid="explorer-upload-close"
                disabled={locked}
                onClick={onClose}
              >
                {message(EXPLORER_MSG.UPLOAD_CLOSE)}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
