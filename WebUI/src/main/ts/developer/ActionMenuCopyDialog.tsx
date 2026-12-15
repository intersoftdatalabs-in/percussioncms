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

import React, { useRef, useState } from "react";
import {
  isActionMenuWriteReady,
  normalizeActionMenuName,
} from "../api/developer/actionMenusApi";
import { useDialogEscape, useDialogFocusTrap } from "../architecture/useDialogEscape";
import { catalogColors, errorAlert } from "./catalogStyles";
import { DEV_MSG } from "./messages";

export interface ActionMenuCopyDialogProps {
  sourceName: string;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: (targetName: string) => void;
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

const inputStyle: React.CSSProperties = {
  padding: 8,
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: 4,
  font: "inherit",
  fontFamily: "monospace",
};

/**
 * In-app dialog for Copy to User (UI-02 §8.3). Cancel posts nothing; errors
 * stay in the dialog and leave the source detail and catalog unchanged.
 */
export function ActionMenuCopyDialog({
  sourceName,
  busy,
  error,
  onCancel,
  onConfirm,
}: ActionMenuCopyDialogProps): React.ReactElement {
  const [name, setName] = useState("");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  useDialogEscape(true, busy, onCancel);
  useDialogFocusTrap(true, dialogRef, nameRef);

  const normalized = normalizeActionMenuName(name);
  const canSubmit = !busy && isActionMenuWriteReady({ isNew: true, name });

  return (
    <div
      ref={dialogRef}
      style={overlayStyle}
      data-testid="developer-am-copy-dialog"
      role="dialog"
      aria-modal="true"
      aria-labelledby="developer-am-copy-title"
      aria-describedby="developer-am-copy-hint"
    >
      <div style={panelStyle}>
        <h2 id="developer-am-copy-title" style={{ marginTop: 0 }}>
          {DEV_MSG.AM_COPY_TITLE}
        </h2>
        <p
          id="developer-am-copy-hint"
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          data-testid="developer-am-copy-source"
        >
          {DEV_MSG.AM_COPY_HINT} {sourceName}
        </p>
        {error ? (
          <div role="alert" data-testid="developer-am-copy-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
          <label htmlFor="am-copy-name">{DEV_MSG.AM_COPY_NAME}</label>
          <input
            id="am-copy-name"
            ref={nameRef}
            data-testid="developer-am-copy-name"
            style={inputStyle}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
            {DEV_MSG.AM_NAME_HINT}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid="developer-am-copy-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            {DEV_MSG.AM_CANCEL}
          </button>
          <button
            type="button"
            data-testid="developer-am-copy-confirm"
            disabled={!canSubmit}
            onClick={() => {
              if (canSubmit) {
                onConfirm(normalized);
              }
            }}
            style={{
              background: canSubmit ? catalogColors.accent : catalogColors.disabled,
              color: "#fff",
              border: "none",
              borderRadius: 4,
              padding: "6px 12px",
              cursor: canSubmit ? "pointer" : "not-allowed",
              font: "inherit",
            }}
          >
            {busy ? DEV_MSG.AM_COPYING : DEV_MSG.AM_COPY_TO_USER}
          </button>
        </div>
      </div>
    </div>
  );
}
