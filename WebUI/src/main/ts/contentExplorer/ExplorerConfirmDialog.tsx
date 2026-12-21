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

import React, { useRef } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface ExplorerConfirmDialogProps {
  /** Dialog heading (already resolved via {@code message(...)} by the caller). */
  title: string;
  /** Confirm sentence (already resolved); line breaks render pre-line. */
  body: string;
  /** Stable test-id prefix: dialog, ``${prefix}-ok``, ``${prefix}-cancel``. */
  testIdPrefix: string;
  confirmLabel?: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Generic in-app confirm for Content Explorer (#8764, parent #4530).
 *
 * <p>Replaces the blocking native confirm dialog in
 * {@code ContentExplorerShell}, {@code FolderSecurityPanel} (lockout), and
 * {@code ReducedActions} (delete / purge). Mirrors {@code PurgeConfirmDialog}:
 * Escape cancels via {@code useDialogEscape}, Tab stays trapped via
 * {@code useDialogFocusTrap}, and initial focus lands on Cancel so an
 * accidental Enter cannot confirm. Enter on the focused button (or form
 * submit) confirms.</p>
 */
export function ExplorerConfirmDialog({
  title,
  body,
  testIdPrefix,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
}: ExplorerConfirmDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onCancel);
  useDialogFocusTrap(true, rootRef, cancelRef);

  const titleId = `${testIdPrefix}-title`;
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid={testIdPrefix}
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
          onConfirm();
        }}
      >
        <h2 id={titleId} style={{ fontSize: 16, margin: "0 0 12px" }}>
          {title}
        </h2>
        <p
          data-testid={`${testIdPrefix}-body`}
          style={{ margin: "0 0 16px", fontSize: 14, whiteSpace: "pre-line" }}
        >
          {body}
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid={`${testIdPrefix}-cancel`}
            onClick={onCancel}
          >
            {cancelLabel ?? message(EXPLORER_MSG.CONFIRM_CANCEL)}
          </button>
          <button type="submit" data-testid={`${testIdPrefix}-ok`}>
            {confirmLabel ?? message(EXPLORER_MSG.CONFIRM_OK)}
          </button>
        </div>
      </form>
    </div>
  );
}
