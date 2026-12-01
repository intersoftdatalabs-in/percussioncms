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

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  useDialogEscape,
  useDialogFocusTrap,
} from "../architecture/useDialogEscape";
import type { PSPathItem } from "../api/contentExplorer/types";
import { message } from "../i18n/message";
import {
  buildBulkWorkflowRows,
  formatBulkWorkflowSummary,
  partitionWorkflowSelection,
  type BulkWorkflowReportInput,
  type BulkWorkflowRow,
} from "./bulkWorkflowTransition";
import { EXPLORER_MSG } from "./messages";

export interface BulkWorkflowTransitionOutcome {
  /** True when the batch ran (confirm step accepted). */
  ran: boolean;
  /** True when at least one item transitioned so the list refreshes. */
  refresh: boolean;
}

export interface BulkWorkflowTransitionDialogProps {
  /** Server trigger applied to every eligible row. */
  trigger: string;
  items: readonly PSPathItem[];
  /** True when the trigger requires a non-blank comment. */
  commentRequired: boolean;
  /**
   * Runs one trigger + one comment across the eligible rows. The dialog
   * owns confirm → run → report; tests inject a stub.
   */
  runBatch: (
    eligible: PSPathItem[],
    comment?: string,
  ) => Promise<BulkWorkflowReportInput>;
  onDone: (outcome: BulkWorkflowTransitionOutcome) => void;
}

type Step = "confirm" | "running" | "report";

function outcomeText(row: BulkWorkflowRow): string {
  if (row.outcome === "ok") {
    return message(EXPLORER_MSG.BULK_WORKFLOW_ROW_OK);
  }
  if (row.outcome === "failed") {
    const base = message(EXPLORER_MSG.BULK_WORKFLOW_ROW_FAILED);
    return row.detail ? `${base} (${row.detail})` : base;
  }
  if (row.outcome === "skipped-folder") {
    return message(EXPLORER_MSG.BULK_WORKFLOW_ROW_SKIPPED_FOLDER);
  }
  return message(EXPLORER_MSG.BULK_WORKFLOW_ROW_SKIPPED_OTHER);
}

/**
 * Bulk workflow-transition confirm with comment + per-item reporting
 * (#7526, parent #4530). One trigger and one comment apply to every
 * eligible page or asset; folders and non-workflow rows are named as
 * skipped and never run. The report names each row outcome
 * (transitioned / failed with HTTP reason / skipped) with summary counts
 * — replacing the transient banner for this flow. Cancel (or Escape, or
 * a blank comment on a comment-required trigger) runs nothing.
 */
export function BulkWorkflowTransitionDialog({
  trigger,
  items,
  commentRequired,
  runBatch,
  onDone,
}: BulkWorkflowTransitionDialogProps): React.ReactElement {
  const plan = useMemo(() => partitionWorkflowSelection(items), [items]);
  const [step, setStep] = useState<Step>("confirm");
  const [rows, setRows] = useState<BulkWorkflowRow[]>([]);
  const [comment, setComment] = useState("");
  const [commentError, setCommentError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const busy = step === "running";

  const trimmedTrigger = String(trigger ?? "").trim() || "transition";

  const endedOkCount = rows.filter((row) => row.outcome === "ok").length;

  useDialogEscape(true, busy, () => {
    if (busy) {
      return;
    }
    if (step === "report") {
      // Dismissing the read-only report keeps the completed outcome:
      // the batch already ran, so Escape matches Close instead of
      // claiming a cancel that never happened.
      onDone({ ran: true, refresh: endedOkCount > 0 });
      return;
    }
    onDone({ ran: false, refresh: false });
  });

  useDialogFocusTrap(true, rootRef, okRef);

  // Re-anchor initial focus when the wizard step swaps the actions, and
  // move focus to the comment box when a required comment is missing.
  useEffect(() => {
    if (step === "confirm" && commentRequired) {
      commentRef.current?.focus();
    } else {
      okRef.current?.focus();
    }
  }, [step, commentRequired]);

  const eligible = plan.eligible;
  const noneEligible = eligible.length === 0;
  const skippedNames = [...plan.skippedFolders, ...plan.skippedOther];

  async function confirmRun(): Promise<void> {
    if (busy || noneEligible) {
      return;
    }
    const trimmed = comment.trim();
    if (commentRequired && trimmed.length === 0) {
      setCommentError(message(EXPLORER_MSG.WORKFLOW_COMMENT_REQUIRED));
      commentRef.current?.focus();
      return;
    }
    setCommentError(null);
    setStep("running");
    try {
      const batch = await runBatch(
        eligible,
        trimmed.length > 0 ? trimmed : void 0,
      );
      setRows(
        buildBulkWorkflowRows(items, {
          okIds: batch.okIds,
          skippedFolders: plan.skippedFolders,
          skippedOther: plan.skippedOther,
          failures: batch.failures,
        }),
      );
    } catch {
      setRows(
        buildBulkWorkflowRows(items, {
          okIds: [],
          skippedFolders: plan.skippedFolders,
          skippedOther: plan.skippedOther,
          failures: eligible.map((item) => ({
            id: (item.id ?? "").trim(),
            name:
              (item.name ?? item.path ?? item.id ?? "").trim() ||
              message(EXPLORER_MSG.BULK_WORKFLOW_UNNAMED_ITEM),
            message: message(EXPLORER_MSG.BULK_WORKFLOW_REQUEST_FAILED),
          })),
        }),
      );
    }
    setStep("report");
  }

  const okCount = rows.filter((row) => row.outcome === "ok").length;
  const failedCount = rows.filter((row) => row.outcome === "failed").length;
  const skippedCount = rows.length - okCount - failedCount;
  const summary = formatBulkWorkflowSummary(
    message(EXPLORER_MSG.BULK_WORKFLOW_SUMMARY),
    okCount,
    skippedCount,
    failedCount,
  );

  const title = message(EXPLORER_MSG.BULK_WORKFLOW_TITLE)
    .split("{trigger}")
    .join(trimmedTrigger);
  const confirmBody = message(EXPLORER_MSG.BULK_WORKFLOW_CONFIRM_BODY)
    .split("{count}")
    .join(String(eligible.length))
    .split("{trigger}")
    .join(trimmedTrigger);
  const emptyBody = message(EXPLORER_MSG.BULK_WORKFLOW_NOTHING_ELIGIBLE);
  const commentId = "explorer-bulk-workflow-comment";
  const commentHintId = "explorer-bulk-workflow-comment-hint";
  const commentErrorId = "explorer-bulk-workflow-comment-error";
  const listId = "explorer-bulk-workflow-list";

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby="explorer-bulk-workflow-title"
      data-testid="explorer-bulk-workflow-dialog"
      data-trigger={trimmedTrigger}
      data-step={step}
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
          maxWidth: 520,
          width: "min(520px, calc(100vw - 48px))",
          maxHeight: "calc(100vh - 96px)",
          display: "flex",
          flexDirection: "column",
          padding: 16,
          borderRadius: 8,
          boxShadow: "0 8px 24px rgba(0,0,0,0.18)",
        }}
        onSubmit={(ev) => {
          ev.preventDefault();
          if (step === "confirm" && !noneEligible) {
            void confirmRun();
          } else if (step === "report") {
            onDone({ ran: true, refresh: okCount > 0 });
          }
        }}
      >
        <h2 id="explorer-bulk-workflow-title" style={{ fontSize: 16, margin: "0 0 12px" }}>
          {title}
        </h2>
        {step === "report" ? (
          <>
            <p
              role="status"
              data-testid="explorer-bulk-workflow-summary"
              style={{ fontSize: 13, margin: "0 0 8px" }}
            >
              {summary}
            </p>
            {rows.length > 0 ? (
              <ul
                aria-label={message(EXPLORER_MSG.BULK_WORKFLOW_REPORT_TITLE)}
                data-testid="explorer-bulk-workflow-report"
                style={{
                  fontSize: 13,
                  margin: "0 0 8px",
                  paddingLeft: 18,
                  overflowY: "auto",
                  maxHeight: 240,
                }}
              >
                {rows.map((row, index) => (
                  <li
                    key={`${row.name}-${index}`}
                    data-testid="explorer-bulk-workflow-report-row"
                    data-outcome={row.outcome}
                  >
                    <span>{row.name}</span>
                    {" — "}
                    <span>{outcomeText(row)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p
                data-testid="explorer-bulk-workflow-report-empty"
                style={{ fontSize: 13, margin: "0 0 8px" }}
              >
                {message(EXPLORER_MSG.BULK_WORKFLOW_REPORT_EMPTY)}
              </p>
            )}
            <div
              style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}
            >
              <button
                type="submit"
                ref={okRef}
                data-testid="explorer-bulk-workflow-close"
                autoFocus
              >
                {message(EXPLORER_MSG.BULK_WORKFLOW_CLOSE)}
              </button>
            </div>
          </>
        ) : (
          <>
            <p style={{ fontSize: 13, margin: "0 0 8px" }}>
              {noneEligible ? emptyBody : confirmBody}
            </p>
            {!noneEligible ? (
              <>
                <p
                  id={listId}
                  style={{ fontSize: 13, margin: "0 0 4px" }}
                >
                  {message(EXPLORER_MSG.BULK_WORKFLOW_ITEMS_LABEL)}
                </p>
                <ul
                  aria-labelledby={listId}
                  data-testid="explorer-bulk-workflow-items"
                  style={{
                    fontSize: 13,
                    margin: "0 0 8px",
                    paddingLeft: 18,
                    overflowY: "auto",
                    maxHeight: 200,
                  }}
                >
                  {eligible.map((item) => (
                    <li
                      key={(item.id ?? "").trim() || item.path}
                      data-testid="explorer-bulk-workflow-item"
                    >
                      {(item.name ?? item.path ?? item.id ?? "").trim() ||
                        message(EXPLORER_MSG.BULK_WORKFLOW_UNNAMED_ITEM)}
                    </li>
                  ))}
                </ul>
                <div style={{ margin: "0 0 8px" }}>
                  <label
                    htmlFor={commentId}
                    style={{ fontSize: 13, display: "block", margin: "0 0 4px" }}
                  >
                    {message(EXPLORER_MSG.BULK_WORKFLOW_COMMENT_LABEL)}
                    {commentRequired ? " *" : ""}
                  </label>
                  <textarea
                    id={commentId}
                    ref={commentRef}
                    data-testid="explorer-bulk-workflow-comment"
                    value={comment}
                    onChange={(ev) => {
                      setComment(ev.target.value);
                      if (commentError) {
                        setCommentError(null);
                      }
                    }}
                    aria-describedby={
                      commentError
                        ? `${commentHintId} ${commentErrorId}`
                        : commentHintId
                    }
                    aria-invalid={commentError ? true : false}
                    rows={3}
                    style={{ width: "100%", fontSize: 13 }}
                  />
                  <p
                    id={commentHintId}
                    style={{ fontSize: 12, margin: "4px 0 0", color: "#475569" }}
                  >
                    {message(EXPLORER_MSG.BULK_WORKFLOW_COMMENT_HINT)}
                  </p>
                  {commentError ? (
                    <p
                      id={commentErrorId}
                      role="alert"
                      data-testid="explorer-bulk-workflow-comment-error"
                      style={{ fontSize: 13, margin: "4px 0 0", color: "#b91c1c" }}
                    >
                      {commentError}
                    </p>
                  ) : null}
                </div>
              </>
            ) : null}
            {skippedNames.length > 0 ? (
              <p
                data-testid="explorer-bulk-workflow-skipped"
                style={{ fontSize: 12, margin: "0 0 4px", color: "#475569" }}
              >
                {message(EXPLORER_MSG.BULK_WORKFLOW_SKIPPED).replace(
                  "{names}",
                  skippedNames.join(", "),
                )}
              </p>
            ) : null}
            {busy ? (
              <p
                role="status"
                data-testid="explorer-bulk-workflow-running"
                style={{ fontSize: 13, margin: "8px 0 0" }}
              >
                {message(EXPLORER_MSG.BULK_WORKFLOW_RUNNING)
                  .replace("{count}", String(eligible.length))
                  .replace("{trigger}", trimmedTrigger)}
              </p>
            ) : null}
            <div
              style={{
                display: "flex",
                justifyContent: "flex-end",
                gap: 8,
                marginTop: 8,
              }}
            >
              {noneEligible ? (
                <button
                  type="button"
                  ref={okRef}
                  data-testid="explorer-bulk-workflow-close"
                  autoFocus
                  onClick={() => onDone({ ran: false, refresh: false })}
                >
                  {message(EXPLORER_MSG.BULK_WORKFLOW_CLOSE)}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    data-testid="explorer-bulk-workflow-cancel"
                    disabled={busy}
                    onClick={() => onDone({ ran: false, refresh: false })}
                  >
                    {message(EXPLORER_MSG.CONFIRM_CANCEL)}
                  </button>
                  <button
                    type="submit"
                    ref={okRef}
                    data-testid="explorer-bulk-workflow-confirm"
                    disabled={busy}
                  >
                    {message(EXPLORER_MSG.BULK_WORKFLOW_CONFIRM_BUTTON)
                      .replace("{count}", String(eligible.length))
                      .replace("{trigger}", trimmedTrigger)}
                  </button>
                </>
              )}
            </div>
          </>
        )}
      </form>
    </div>
  );
}
