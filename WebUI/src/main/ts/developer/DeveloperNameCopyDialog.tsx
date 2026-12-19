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
import { useDialogEscape, useDialogFocusTrap } from "../architecture/useDialogEscape";
import { catalogColors, errorAlert } from "./catalogStyles";

export interface DeveloperNameCopyDialogProps {
  /** Test-id + aria prefix, e.g. {@code developer-df-copy}. */
  testIdPrefix: string;
  title: string;
  hint: string;
  scope: string;
  sourceName: string;
  nameLabel: string;
  nameHint: string;
  confirmLabel: string;
  busyLabel: string;
  cancelLabel: string;
  busy: boolean;
  error: string | null;
  isValidName: (name: string) => boolean;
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
  maxWidth: 520,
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
 * Shared in-app dialog for copying a Developer UI Elements design object
 * (Display Format, Search, or View) to a new unique name (#8548, parent #1690).
 * Cancel / Escape post nothing; errors stay in the dialog and leave the source
 * detail and catalog unchanged.
 */
export function DeveloperNameCopyDialog({
  testIdPrefix,
  title,
  hint,
  scope,
  sourceName,
  nameLabel,
  nameHint,
  confirmLabel,
  busyLabel,
  cancelLabel,
  busy,
  error,
  isValidName,
  onCancel,
  onConfirm,
}: DeveloperNameCopyDialogProps): React.ReactElement {
  const [name, setName] = useState("");
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const nameRef = useRef<HTMLInputElement | null>(null);
  useDialogEscape(true, busy, onCancel);
  useDialogFocusTrap(true, dialogRef, nameRef);

  const trimmed = name.trim();
  const canSubmit =
    !busy &&
    isValidName(trimmed) &&
    trimmed.toLowerCase() !== (sourceName || "").trim().toLowerCase();

  return (
    <div
      ref={dialogRef}
      style={overlayStyle}
      data-testid={`${testIdPrefix}-dialog`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${testIdPrefix}-copy-title`}
      aria-describedby={`${testIdPrefix}-copy-hint ${testIdPrefix}-copy-scope`}
    >
      <div style={panelStyle}>
        <h2 id={`${testIdPrefix}-copy-title`} style={{ marginTop: 0 }}>
          {title}
        </h2>
        <p
          id={`${testIdPrefix}-copy-hint`}
          style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
          data-testid={`${testIdPrefix}-source`}
        >
          {hint} {sourceName}
        </p>
        <p
          id={`${testIdPrefix}-copy-scope`}
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
          data-testid={`${testIdPrefix}-scope`}
        >
          {scope}
        </p>
        {error ? (
          <div role="alert" data-testid={`${testIdPrefix}-error`} style={errorAlert}>
            {error}
          </div>
        ) : null}
        <div style={{ display: "flex", flexDirection: "column", gap: 4, marginBottom: 12 }}>
          <label htmlFor={`${testIdPrefix}-name`}>{nameLabel}</label>
          <input
            id={`${testIdPrefix}-name`}
            ref={nameRef}
            data-testid={`${testIdPrefix}-name`}
            style={inputStyle}
            value={name}
            disabled={busy}
            onChange={(e) => setName(e.target.value)}
            autoComplete="off"
          />
          <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>{nameHint}</span>
        </div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid={`${testIdPrefix}-cancel`}
            disabled={busy}
            onClick={onCancel}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            data-testid={`${testIdPrefix}-confirm`}
            disabled={!canSubmit}
            onClick={() => {
              if (canSubmit) {
                onConfirm(trimmed);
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
            {busy ? busyLabel : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
