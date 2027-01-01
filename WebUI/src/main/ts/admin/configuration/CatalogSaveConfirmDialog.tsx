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
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../../architecture/useDialogEscape";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import type { SaveImpact } from "./configSaveImpact";
import { buttonStyle, tdStyle, thStyle } from "./configurationCatalogShared";

export interface CatalogSaveConfirmDialogProps {
  /** Catalog key being saved (never a secret value). */
  keyLabel: string;
  /** High-impact classification + masked before/after values for the draft. */
  impact: SaveImpact;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app pre-save confirmation with a masked diff for high-impact catalog edits (#9821).
 *
 * <p>Saving a restart-required key, rotating a secret, or completing an invalid paired
 * constraint first shows exactly what will change, secret values masked — the raw draft of
 * a secret entry is never passed to this component, so it can never reach the DOM. Mirrors
 * the rollback confirmation pattern (Escape cancels via {@code useDialogEscape}, Tab stays
 * trapped via {@code useDialogFocusTrap}, initial focus lands on Cancel so an accidental
 * Enter cannot save): both Escape and Cancel resolve to {@code onCancel} and perform zero
 * writes, leaving the draft untouched.</p>
 */
export function CatalogSaveConfirmDialog({
  keyLabel,
  impact,
  onConfirm,
  onCancel,
}: CatalogSaveConfirmDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onCancel);
  useDialogFocusTrap(true, rootRef, cancelRef);

  const titleId = "config-save-confirm-title";
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="config-save-confirm"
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
          minWidth: 320,
          maxWidth: 640,
          maxHeight: "90vh",
          overflowY: "auto",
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
          {message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_TITLE)}
        </h2>
        <p data-testid="config-save-confirm-body" style={{ margin: "0 0 8px", fontSize: 14 }}>
          {message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_BODY, [keyLabel])}
        </p>
        <ul
          data-testid="config-save-confirm-impacts"
          style={{ margin: "0 0 12px", paddingLeft: 18, fontSize: 13, color: "#92400e" }}
        >
          {impact.classes.includes("restart") && (
            <li data-testid="config-save-confirm-impact-restart">
              {message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_RESTART)}
            </li>
          )}
          {impact.classes.includes("secret") && (
            <li data-testid="config-save-confirm-impact-secret">
              {message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_SECRET)}
            </li>
          )}
          {impact.classes.includes("paired-constraint") && (
            <li data-testid="config-save-confirm-impact-paired">
              {impact.pairedConstraintMessage}
            </li>
          )}
        </ul>
        <table
          data-testid="config-save-confirm-diff"
          aria-labelledby={titleId}
          style={{ borderCollapse: "collapse", margin: "0 0 16px", fontSize: 13 }}
        >
          <thead>
            <tr>
              <th scope="col" style={thStyle}>
                {message(ADMIN_MSG.CONFIG_AUDIT_COL_KEY)}
              </th>
              <th scope="col" style={thStyle}>
                {message(ADMIN_MSG.CONFIG_AUDIT_COL_BEFORE)}
              </th>
              <th scope="col" style={thStyle}>
                {message(ADMIN_MSG.CONFIG_AUDIT_COL_AFTER)}
              </th>
            </tr>
          </thead>
          <tbody>
            <tr data-testid="config-save-confirm-diff-row">
              <td style={tdStyle}>{keyLabel}</td>
              <td data-testid="config-save-confirm-diff-before" style={tdStyle}>
                {impact.before}
              </td>
              <td data-testid="config-save-confirm-diff-after" style={tdStyle}>
                {impact.after}
              </td>
            </tr>
          </tbody>
        </table>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="config-save-confirm-cancel"
            style={buttonStyle}
            onClick={onCancel}
          >
            {message(ADMIN_MSG.CONFIG_IMPORT_CANCEL)}
          </button>
          <button type="submit" data-testid="config-save-confirm-ok" style={buttonStyle}>
            {message(ADMIN_MSG.CONFIG_SAVE_CONFIRM_OK)}
          </button>
        </div>
      </form>
    </div>
  );
}
