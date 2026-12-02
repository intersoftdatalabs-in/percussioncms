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
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import {
  cloneDestFieldReason,
  cloneNameFieldReason,
  formatCloneItemError,
  isCloneRenamePartialError,
} from "./cloneItemToFolder";
import { EXPLORER_MSG } from "./messages";

export interface CloneToFolderDialogProps {
  /** Source item display name (failure copy names it). */
  itemName: string;
  defaultPath: string;
  defaultName: string;
  busy?: boolean;
  onCancel: () => void;
  /**
   * Called only after client checks pass. Rejected promises stay in the
   * dialog so the named failure remains visible (#7527).
   */
  onClone: (destPath: string, newName: string) => Promise<void>;
  /**
   * Rename-only retry for a rename-step partial failure (#7551): called
   * with the persisted generated-name copy path and the requested name so
   * retrying never duplicates the copy. When absent the dialog still shows
   * the partial message (copy path included) but offers no retry button.
   */
  onRetryRename?: (copyPath: string, newName: string) => Promise<void>;
}

function destFieldMessage(reason: "blank" | "nul"): string {
  if (reason === "nul") return message(EXPLORER_MSG.CLONE_DEST_NUL);
  return message(EXPLORER_MSG.CLONE_DEST_BLANK);
}

function nameFieldMessage(
  reason: "blank" | "nul" | "invalid" | "collision",
  newName: string,
): string {
  if (reason === "nul") return message(EXPLORER_MSG.CLONE_NAME_NUL);
  if (reason === "invalid") return message(EXPLORER_MSG.CLONE_NAME_INVALID);
  if (reason === "collision") {
    return message(EXPLORER_MSG.CLONE_NAME_COLLISION).split("{name}").join(newName);
  }
  return message(EXPLORER_MSG.CLONE_NAME_BLANK);
}

/**
 * Clone-to-folder dialog for one selected page/asset (#7527, parent #4530).
 * Destination picker plus a new-name field: blank/NUL destinations, blank /
 * NUL / invalid names, and destination collisions block before any server
 * call. Cancel and failed clones keep the dialog open with a named error.
 */
export function CloneToFolderDialog({
  itemName,
  defaultPath,
  defaultName,
  busy,
  onCancel,
  onClone,
  onRetryRename,
}: CloneToFolderDialogProps): React.ReactElement {
  const [dest, setDest] = useState(defaultPath);
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [retrying, setRetrying] = useState(false);
  // Persisted generated-name copy path from a rename-step partial failure
  // (#7551): kept so the rename-only retry targets the copy, never a
  // second copy POST.
  const [partialCopyPath, setPartialCopyPath] = useState<string | null>(null);
  const locked = busy || submitting || retrying;
  const rootRef = useRef<HTMLDivElement>(null);
  const destRef = useRef<HTMLInputElement>(null);
  const serverErrorRef = useRef<HTMLParagraphElement>(null);

  useDialogEscape(true, locked, onCancel);

  useDialogFocusTrap(true, rootRef, destRef);

  // Keep the destination text selected for overwrite (matches the copy
  // destination picker behavior).
  useEffect(() => {
    destRef.current?.select();
  }, []);

  // A failed clone names the destination or item inside this dialog, so
  // move focus to it (#7527, same rationale as #6772 for copy).
  useEffect(() => {
    if (error) {
      serverErrorRef.current?.focus();
    }
  }, [error]);

  const describedBy = error ? "explorer-clone-error" : "";
  // After a rename-step partial failure the requested name still does not
  // exist, so an ordinary resubmit would copy again and duplicate the
  // persisted copy: submit stays disabled until the rename-only retry
  // succeeds or the dialog is cancelled (#7551). Without a retry handler
  // submit stays enabled (the partial message still names the copy).
  const submitDisabled =
    locked || (partialCopyPath !== null && onRetryRename !== undefined);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-clone-title"
      data-testid="explorer-clone-to-folder"
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          const destReason = cloneDestFieldReason(dest);
          if (destReason) {
            setError(destFieldMessage(destReason));
            return;
          }
          const trimmedName = String(name ?? "").trim();
          // Collision against already-listed destination children is
          // enforced by the clone handler before any server call; the
          // field gate here covers shape only.
          const nameReason = cloneNameFieldReason(trimmedName, []);
          if (nameReason) {
            setError(nameFieldMessage(nameReason, trimmedName));
            return;
          }
          setSubmitting(true);
          setError(null);
          setPartialCopyPath(null);
          void onClone(dest.trim(), trimmedName)
            .catch((err: unknown) => {
              setError(formatCloneItemError(err, itemName));
              // Remember the persisted copy for a rename-only retry; a
              // plain resubmit would duplicate the copy (#7551).
              setPartialCopyPath(
                isCloneRenamePartialError(err) ? err.createdCopyPath : null,
              );
            })
            .finally(() => setSubmitting(false));
        }}
      >
        <h2 id="explorer-clone-title">
          {message(EXPLORER_MSG.CLONE_DEST_TITLE)}
        </h2>
        <label htmlFor="explorer-clone-dest">
          {message(EXPLORER_MSG.CLONE_DEST_LABEL)}
          <input
            id="explorer-clone-dest"
            ref={destRef}
            data-testid="explorer-clone-dest"
            value={dest}
            disabled={locked}
            aria-describedby={describedBy ? describedBy : undefined}
            onChange={(event) => setDest(event.target.value)}
          />
        </label>
        <label htmlFor="explorer-clone-name">
          {message(EXPLORER_MSG.CLONE_NAME_LABEL)}
          <input
            id="explorer-clone-name"
            data-testid="explorer-clone-name"
            value={name}
            disabled={locked}
            aria-describedby={describedBy ? describedBy : undefined}
            onChange={(event) => setName(event.target.value)}
          />
        </label>
        {error ? (
          <p
            role="alert"
            id="explorer-clone-error"
            ref={serverErrorRef}
            tabIndex={-1}
            data-testid="explorer-clone-error"
          >
            {error}
          </p>
        ) : null}
        <button
          type="submit"
          data-testid="explorer-clone-submit"
          disabled={submitDisabled}
        >
          {message(EXPLORER_MSG.CLONE_SUBMIT)}
        </button>
        {partialCopyPath && onRetryRename ? (
          <button
            type="button"
            data-testid="explorer-clone-retry-rename"
            disabled={locked}
            onClick={() => {
              const copyPath = partialCopyPath;
              const nextName = name.trim();
              setRetrying(true);
              setError(null);
              void onRetryRename(copyPath, nextName)
                .then(() => {
                  // Rename-only retry succeeded: the shell refresh shows
                  // the new name, so the dialog can close (#7551).
                  setPartialCopyPath(null);
                  onCancel();
                })
                .catch((err: unknown) => {
                  setError(formatCloneItemError(err, itemName));
                  setPartialCopyPath(
                    isCloneRenamePartialError(err)
                      ? err.createdCopyPath
                      : copyPath,
                  );
                })
                .finally(() => setRetrying(false));
            }}
          >
            {message(EXPLORER_MSG.CLONE_RETRY_RENAME)}
          </button>
        ) : null}
        <button
          type="button"
          data-testid="explorer-clone-cancel"
          disabled={locked}
          onClick={onCancel}
        >
          {message(EXPLORER_MSG.CLONE_CANCEL)}
        </button>
      </form>
    </div>
  );
}
