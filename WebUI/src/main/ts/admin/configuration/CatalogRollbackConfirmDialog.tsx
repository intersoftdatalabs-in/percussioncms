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
import type { ConfigurationCatalogRollbackDiff } from "../../api/configcatalog";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../../architecture/useDialogEscape";
import { message } from "../../i18n/message";
import { ADMIN_MSG } from "../messages";
import { buttonStyle, tdStyle, thStyle } from "./configurationCatalogShared";

export interface CatalogRollbackConfirmDialogProps {
  /** Masked file-wide affected-keys preview (#9702) for the pending rollback. */
  diff: ConfigurationCatalogRollbackDiff;
  /** Confirm button label (latest-change vs targeted-backup wording). */
  confirmLabel: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * In-app rollback confirmation with the masked affected-keys diff table (#9702).
 *
 * <p>Rollback restores the entire source file, so — unlike the former immediate
 * rollback clicks — the operator must see and confirm every catalog key that
 * will revert (the requested key plus sibling keys), secret-masked, before any
 * API write runs. Mirrors the shared Admin confirm pattern (Escape cancels via
 * {@code useDialogEscape}, Tab stays trapped via {@code useDialogFocusTrap},
 * initial focus lands on Cancel so an accidental Enter cannot roll back): both
 * Escape and Cancel resolve to {@code onCancel} and perform zero writes.</p>
 */
export function CatalogRollbackConfirmDialog({
  diff,
  confirmLabel,
  onConfirm,
  onCancel,
}: CatalogRollbackConfirmDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onCancel);
  useDialogFocusTrap(true, rootRef, cancelRef);

  const siblingCount =
    diff.siblingChangedCount ??
    diff.rows.filter((row) => row.key !== diff.key).length;
  const titleId = "config-rollback-confirm-title";
  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="config-rollback-confirm"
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
          {message(ADMIN_MSG.CONFIG_ROLLBACK_CONFIRM_TITLE)}
        </h2>
        <p data-testid="config-rollback-confirm-body" style={{ margin: "0 0 8px", fontSize: 14 }}>
          {message(ADMIN_MSG.CONFIG_ROLLBACK_CONFIRM_BODY, [
            diff.key ?? "",
            diff.sourceFile ?? "",
          ])}
        </p>
        {siblingCount > 0 && (
          <p
            role="alert"
            data-testid="config-rollback-confirm-siblings"
            style={{ margin: "0 0 12px", fontSize: 14, color: "#92400e", fontWeight: 600 }}
          >
            {message(ADMIN_MSG.CONFIG_ROLLBACK_CONFIRM_SIBLINGS, [String(siblingCount)])}
          </p>
        )}
        {diff.rows.length === 0 ? (
          <p data-testid="config-rollback-diff-empty" style={{ margin: "0 0 16px", fontSize: 14 }}>
            {message(ADMIN_MSG.CONFIG_ROLLBACK_DIFF_EMPTY)}
          </p>
        ) : (
          <table
            data-testid="config-rollback-diff-table"
            aria-labelledby={titleId}
            style={{ borderCollapse: "collapse", margin: "0 0 16px", fontSize: 13 }}
          >
            <thead>
              <tr>
                <th scope="col" style={thStyle}>
                  {message(ADMIN_MSG.CONFIG_IMPORT_COL_KEY)}
                </th>
                <th scope="col" style={thStyle}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_BEFORE)}
                </th>
                <th scope="col" style={thStyle}>
                  {message(ADMIN_MSG.CONFIG_HISTORY_AFTER)}
                </th>
              </tr>
            </thead>
            <tbody>
              {diff.rows.map((row) => (
                <tr key={row.key} data-testid={`config-rollback-diff-row-${row.key ?? ""}`}>
                  <td style={tdStyle}>{row.key ?? ""}</td>
                  <td style={tdStyle}>{row.currentValue ?? ""}</td>
                  <td style={tdStyle}>{row.backupValue ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            ref={cancelRef}
            data-testid="config-rollback-confirm-cancel"
            style={buttonStyle}
            onClick={onCancel}
          >
            {message(ADMIN_MSG.CONFIG_IMPORT_CANCEL)}
          </button>
          <button type="submit" data-testid="config-rollback-confirm-ok" style={buttonStyle}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  );
}
