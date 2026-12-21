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

import React, { useRef } from "react";
import { useDialogEscape, useDialogFocusTrap } from "../architecture/useDialogEscape";
import { catalogColors } from "./catalogStyles";
import { DEV_MSG } from "./messages";

export interface CatalogConfirmDialogProps {
  open: boolean;
  busy: boolean;
  /** Destructive confirm sentence (catalog-specific). */
  message: string;
  /** Optional dialog heading; defaults to the destructive-delete title. */
  title?: string;
  /** Optional supporting hint; defaults to the destructive-delete hint. */
  hint?: string;
  /** Optional confirm-button label; defaults to "Delete". */
  confirmLabel?: string;
  /**
   * Submit styling. Destructive (default) uses the error color; set false for
   * non-destructive confirmations such as saving malformed XML or discarding
   * unsaved edits so the primary accent keeps destructive semantics distinct.
   */
  destructive?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

const overlayStyle: React.CSSProperties = {
  position: "fixed",
  inset: 0,
  background: "rgba(15, 23, 42, 0.45)",
  display: "flex",
  alignItems: "center",
  justifyContent: "center",
  zIndex: 1000,
  padding: 16,
};

const panelStyle: React.CSSProperties = {
  background: "#fff",
  borderRadius: 8,
  border: `1px solid ${catalogColors.headerBorder}`,
  maxWidth: 480,
  width: "100%",
  padding: "1.25rem 1.5rem",
  boxShadow: "0 8px 24px rgba(0,0,0,0.12)",
};

/**
 * In-app confirm for Developer catalog deletes (508/WCAG).
 * Peer: Design {@code DeleteTemplateDialog} + {@code useDialogEscape}.
 *
 * <p>#7822: initial focus lands on Cancel (destructive confirm — an
 * accidental Enter must not confirm) and Tab/Shift+Tab stay inside the
 * dialog, mirroring contentExplorer RecycleConfirmDialog. Escape + focus
 * return to the invoking Delete button ride the shared
 * {@code useDialogEscape} opener capture.</p>
 */
export function CatalogConfirmDialog({
  open,
  busy,
  message,
  title,
  hint,
  confirmLabel,
  destructive = true,
  onCancel,
  onConfirm,
}: CatalogConfirmDialogProps): React.ReactElement | null {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const cancelRef = useRef<HTMLButtonElement | null>(null);
  useDialogEscape(open, busy, onCancel);
  useDialogFocusTrap(open, dialogRef, cancelRef);

  if (!open) {
    return null;
  }

  return (
    <div
      ref={dialogRef}
      style={overlayStyle}
      data-testid="developer-catalog-confirm-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="developer-catalog-confirm-title"
      aria-describedby="developer-catalog-confirm-hint developer-catalog-confirm-body"
    >
      <div style={panelStyle}>
        <h2 id="developer-catalog-confirm-title" style={{ marginTop: 0 }}>
          {title ?? DEV_MSG.CATALOG_CONFIRM_TITLE}
        </h2>
        <p
          id="developer-catalog-confirm-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
        >
          {hint ?? DEV_MSG.CATALOG_CONFIRM_HINT}
        </p>
        <p id="developer-catalog-confirm-body" data-testid="developer-catalog-confirm-body">
          {message}
        </p>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="developer-catalog-confirm-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DEV_MSG.CATALOG_CONFIRM_CANCEL}
          </button>
          <button
            type="button"
            data-testid="developer-catalog-confirm-submit"
            disabled={busy}
            onClick={onConfirm}
            style={{
              background: destructive ? catalogColors.error : catalogColors.accent,
              color: "#fff",
              border: "none",
              borderRadius: 4,
              padding: "6px 12px",
              cursor: busy ? "not-allowed" : "pointer",
              font: "inherit",
            }}
          >
            {confirmLabel ?? DEV_MSG.CATALOG_CONFIRM_SUBMIT}
          </button>
        </div>
      </div>
    </div>
  );
}
