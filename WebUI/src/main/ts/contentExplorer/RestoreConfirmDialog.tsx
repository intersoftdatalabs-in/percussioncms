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
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";
import { moveDestContainsNul, moveDestIsBlank } from "./moveDest";

export interface RestoreConfirmDialogProps {
  /**
   * Called on confirm. When the destination picker is shown
   * ({@link RestoreConfirmDialogProps.targetFolderPath} provided) the
   * argument is the trimmed destination folder path — the original parent by
   * default, or the operator's alternate selection (#9919). Without the
   * picker the argument is {@code undefined} (original-parent restore).
   */
  onConfirm: (targetFolderPath?: string) => void;
  onCancel: () => void;
  /**
   * Single-item restore names the recycled row so the operator can verify
   * the round-trip target before confirming (#6470). Absent keeps the
   * multi-select confirm text.
   */
  itemName?: string;
  /**
   * Initial destination folder path for the single-item "restore to another
   * folder" picker (#9919): the item's original parent, or {@code ""} when
   * it cannot be derived. Only when this prop is provided (including as
   * {@code ""}) is the picker rendered; bulk confirm omits it.
   */
  targetFolderPath?: string;
  /**
   * True when the original parent folder could not be derived (missing or
   * purged): the dialog highlights that an alternate folder must be chosen
   * (#9919).
   */
  originalParentMissing?: boolean;
}

/** One confirm for Content → Restore selected (#4884). */
export function RestoreConfirmDialog({
  onConfirm,
  onCancel,
  itemName,
  targetFolderPath,
  originalParentMissing,
}: RestoreConfirmDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const destRef = useRef<HTMLInputElement>(null);
  const errorRef = useRef<HTMLParagraphElement>(null);
  const showPicker = targetFolderPath !== undefined;
  const [dest, setDest] = useState(targetFolderPath ?? "");
  const [error, setError] = useState<string | null>(null);

  useDialogEscape(true, false, onCancel);

  // Bulk confirm: initial focus lands on Cancel, not Restore, so an
  // accidental Enter cannot confirm (#7003 contract, #7037). With the
  // destination picker the dest field takes focus instead, matching the
  // move/copy destination pickers.
  useDialogFocusTrap(true, rootRef, showPicker ? destRef : cancelRef);

  useEffect(() => {
    if (showPicker) {
      destRef.current?.select();
    }
  }, [showPicker]);

  useEffect(() => {
    if (error) {
      errorRef.current?.focus();
    }
  }, [error]);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-restore-confirm-title"
      data-testid="explorer-restore-confirm"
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
      <form
        style={{
          background: "#fff",
          color: "#0f172a",
          minWidth: 280,
          maxWidth: 480,
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          if (showPicker) {
            // U+0000 stays in the dialog (#9919). A blank destination also
            // stays — unless the original parent could not be derived, in
            // which case blank confirms an original-parent restore attempt
            // (the server remains the authority and rejects cleanly when
            // the original folder is gone).
            if (moveDestContainsNul(dest)) {
              setError(message(EXPLORER_MSG.MOVE_DEST_NUL));
              return;
            }
            if (moveDestIsBlank(dest)) {
              if (originalParentMissing) {
                setError(null);
                onConfirm(undefined);
                return;
              }
              setError(message(EXPLORER_MSG.MOVE_DEST_BLANK));
              return;
            }
            setError(null);
            onConfirm(dest.trim());
            return;
          }
          onConfirm();
        }}
      >
        <h2
          id="explorer-restore-confirm-title"
          style={{ fontSize: 16, margin: "0 0 12px" }}
        >
          {message(EXPLORER_MSG.ACTION_RESTORE)}
        </h2>
        <p style={{ margin: "0 0 16px", fontSize: 14 }}>
          {itemName
            ? `${message(EXPLORER_MSG.CONFIRM_RESTORE_SINGLE)} ${itemName}`
            : message(EXPLORER_MSG.MULTI_RESTORE_CONFIRM)}
        </p>
        {showPicker ? (
          <>
            {originalParentMissing ? (
              <p
                role="alert"
                data-testid="explorer-restore-original-missing"
                style={{ margin: "0 0 12px", fontSize: 14, color: "#b91c1c" }}
              >
                {message(EXPLORER_MSG.RESTORE_ORIGINAL_MISSING)}
              </p>
            ) : null}
            <label
              htmlFor="explorer-restore-dest"
              style={{ display: "block", fontSize: 13, margin: "0 0 16px" }}
            >
              {message(EXPLORER_MSG.MOVE_DEST_LABEL)}
              <input
                ref={destRef}
                id="explorer-restore-dest"
                data-testid="explorer-restore-dest"
                value={dest}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? "explorer-restore-dest-error" : undefined}
                onChange={(e) => {
                  setDest(e.target.value);
                  setError(null);
                }}
                style={{ display: "block", width: "100%", marginTop: 6, padding: 6 }}
              />
            </label>
          </>
        ) : null}
        {error ? (
          <p
            role="alert"
            id="explorer-restore-dest-error"
            ref={errorRef}
            tabIndex={-1}
            data-testid="explorer-restore-dest-error"
            style={{ color: "#b91c1c", fontSize: 13, margin: "0 0 16px" }}
          >
            {error}
          </p>
        ) : null}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="explorer-restore-cancel"
            onClick={onCancel}
          >
            {message(EXPLORER_MSG.CONFIRM_CANCEL)}
          </button>
          <button type="submit" ref={okRef} data-testid="explorer-restore-ok">
            {message(EXPLORER_MSG.CONFIRM_OK)}
          </button>
        </div>
      </form>
    </div>
  );
}
