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
import type { ItemRevisionCompare } from "../api/contentExplorer/itemRevisionsApi";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import { message } from "../i18n/message";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { EXPLORER_MSG } from "./messages";

/**
 * Read-only current-vs-revision diff shown inside the restore confirm so the
 * author verifies what will change before confirming (#7648). Never edits the
 * draft: no inputs, selects, or per-field actions — Confirm / Cancel only.
 */
export interface RestoreVerify {
  status: "loading" | "error" | "ready";
  error?: string | null;
  compare?: ItemRevisionCompare | null;
}

export interface RevisionRestoreConfirmDialogProps {
  revId: number;
  currentRevId: number;
  verify: RestoreVerify;
  onConfirm: () => void;
  onCancel: () => void;
}

/** Confirm before Explorer's revisions panel restores one older revision (#5220). */
export function RevisionRestoreConfirmDialog({
  revId,
  currentRevId,
  verify,
  onConfirm,
  onCancel,
}: RevisionRestoreConfirmDialogProps): React.ReactElement {
  const rootRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);

  useDialogEscape(true, false, onCancel);

  useDialogFocusTrap(true, rootRef, okRef);

  const fields = verify.compare?.fields ?? [];

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="revisions-restore-confirm-title"
      data-testid="revisions-restore-confirm"
      data-rev-id={String(revId)}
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
          maxWidth: 560,
          maxHeight: "90vh",
          overflow: "auto",
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(e) => {
          e.preventDefault();
          onConfirm();
        }}
      >
        <h2
          id="revisions-restore-confirm-title"
          style={{ fontSize: 16, margin: "0 0 12px" }}
        >
          {message(EXPLORER_MSG.REVISIONS_RESTORE_TITLE)}
        </h2>
        <p style={{ margin: "0 0 16px", fontSize: 14 }}>
          {message(EXPLORER_MSG.CONFIRM_RESTORE_REVISION)}{" "}
          <span data-testid="revisions-restore-confirm-rev">{revId}</span>
        </p>
        <section
          aria-label={message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_TITLE)}
          data-testid="revisions-restore-verify"
          style={{ margin: "0 0 16px" }}
        >
          <h3 style={{ fontSize: 14, margin: "0 0 8px" }}>
            {message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_TITLE)}
          </h3>
          {verify.status === "loading" ? (
            <p
              aria-live="polite"
              data-testid="revisions-restore-verify-loading"
              style={{ fontSize: 14 }}
            >
              {message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_LOADING)}
            </p>
          ) : null}
          {verify.status === "error" ? (
            <p role="alert" data-testid="revisions-restore-verify-error">
              {verify.error ??
                message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_ERROR)}
            </p>
          ) : null}
          {verify.status === "ready" && fields.length === 0 ? (
            <p data-testid="revisions-restore-verify-empty">
              {message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_EMPTY)}
            </p>
          ) : null}
          {verify.status === "ready" && fields.length > 0 ? (
            <SimpleCatalogTable
              tableTestId="revisions-restore-verify-table"
              tableStyle={{ fontSize: 14 }}
              rowTestId="revisions-restore-verify-row"
              columns={[
                message(EXPLORER_MSG.REVISIONS_COMPARE_COL_FIELD),
                {
                  label: (
                    <>
                      {message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_COL_CURRENT)}{" "}
                      (rev {currentRevId})
                    </>
                  ),
                },
                {
                  label: (
                    <>
                      {message(EXPLORER_MSG.REVISIONS_RESTORE_VERIFY_COL_REVISION)}{" "}
                      (rev {revId})
                    </>
                  ),
                },
                message(EXPLORER_MSG.REVISIONS_COL_STATUS),
              ]}
              rows={fields.map((field) => ({
                key: field.name,
                testId: `revisions-restore-verify-row-${field.name}`,
                dataAttrs: {
                  "data-testid-changed": field.changed ? "true" : "false",
                },
                cells: [
                  field.name,
                  field.leftValue,
                  field.rightValue,
                  field.changed
                    ? message(EXPLORER_MSG.REVISIONS_COMPARE_CHANGED)
                    : message(EXPLORER_MSG.REVISIONS_COMPARE_SAME),
                ],
              }))}
            />
          ) : null}
        </section>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button
            type="button"
            data-testid="revisions-restore-cancel"
            onClick={onCancel}
          >
            {message(EXPLORER_MSG.CONFIRM_CANCEL)}
          </button>
          <button type="submit" ref={okRef} data-testid="revisions-restore-ok">
            {message(EXPLORER_MSG.CONFIRM_OK)}
          </button>
        </div>
      </form>
    </div>
  );
}
