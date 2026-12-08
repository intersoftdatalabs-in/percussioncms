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
  buildBulkStageRows,
  partitionStageSelection,
  takedownSelectedItems,
  type BulkStageReportInput,
  type BulkStageRow,
  type TakedownLockLookup,
} from "./itemPublish";
import { EXPLORER_MSG } from "./messages";

export interface BulkTakedownOutcome {
  /** True when the batch ran (confirm step accepted). */
  ran: boolean;
  /** True when at least one item was taken down so the list refreshes. */
  refresh: boolean;
}

export interface BulkTakedownDialogProps {
  items: readonly PSPathItem[];
  /**
   * Runs the eligible rows. Defaults to the production batch call so the
   * dialog owns confirm → run → report; tests inject a stub.
   */
  runBatch?: (eligible: PSPathItem[]) => Promise<BulkStageReportInput>;
  /**
   * Checkout-owner lookup for the bulk lock preflight (#7903). Defaults to
   * the production endpoint inside {@code takedownSelectedItems}; tests
   * inject a stub to hold a row without stubbing the whole batch.
   */
  lookupLock?: TakedownLockLookup;
  onDone: (outcome: BulkTakedownOutcome) => void;
}

type Step = "confirm" | "running" | "report";

function outcomeText(row: BulkStageRow): string {
  if (row.outcome === "ok") {
    return message(EXPLORER_MSG.BULK_TAKEDOWN_ROW_OK);
  }
  if (row.outcome === "failed") {
    const base = message(EXPLORER_MSG.BULK_STAGE_ROW_FAILED);
    return row.detail ? `${base} (${row.detail})` : base;
  }
  if (row.outcome === "skipped-folder") {
    return message(EXPLORER_MSG.BULK_STAGE_ROW_SKIPPED_FOLDER);
  }
  return message(EXPLORER_MSG.BULK_STAGE_ROW_FAILED);
}

/**
 * Bulk Take Down confirm with per-item reporting (#7741, parent #4530).
 * One confirm lists every selected item, then the report names each row
 * outcome (taken down, failed with HTTP reason, skipped folders) with
 * summary counts — replacing the transient Server-actions banner for the
 * multi-select flow. Pages, Assets, and generic Items submit alike; only
 * folders are skipped (take those folders down separately).
 *
 * <p>Single-item takedown keeps {@code TakedownConfirmDialog} with its
 * linked-pages confirm; this dialog covers the checkbox multi-select
 * (two or more rows) the same way {@code BulkStageDialog} covers bulk
 * stage / remove-from-staging. Initial focus lands on Cancel (not the
 * destructive confirm) so an accidental Enter cannot take down the
 * selection; the read-only report focuses Close instead.</p>
 */
export function BulkTakedownDialog({
  items,
  runBatch,
  lookupLock,
  onDone,
}: BulkTakedownDialogProps): React.ReactElement {
  const plan = useMemo(() => partitionStageSelection(items), [items]);
  const [step, setStep] = useState<Step>("confirm");
  const [rows, setRows] = useState<BulkStageRow[]>([]);
  const rootRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const busy = step === "running";

  const titleId = "explorer-bulk-takedown-title";
  const listId = "explorer-bulk-takedown-list";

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

  useDialogFocusTrap(true, rootRef, cancelRef);

  // Re-anchor initial focus when the wizard step swaps the actions.
  // Destructive confirms focus Cancel so an accidental Enter cannot
  // confirm (#7741, same safeguard as TakedownConfirmDialog); the
  // read-only report focuses its Close control instead.
  useEffect(() => {
    if (step === "report") {
      okRef.current?.focus();
    } else {
      cancelRef.current?.focus();
    }
  }, [step]);

  const eligible = plan.eligible;
  const noneEligible = eligible.length === 0;

  async function confirmRun(): Promise<void> {
    if (busy || noneEligible) {
      return;
    }
    setStep("running");
    try {
      let okIds: string[];
      let failures: BulkStageReportInput["failures"];
      if (runBatch != null) {
        const stubbed = await runBatch(eligible);
        okIds = stubbed.okIds;
        failures = stubbed.failures;
      } else {
        const batch = await takedownSelectedItems(eligible, { lookupLock });
        okIds = batch.takenDownIds;
        failures = batch.failures;
      }
      // The batch only saw the eligible rows; the plan's folder skips
      // belong in the same report so no selected row goes unmentioned.
      setRows(
        buildBulkStageRows(items, {
          okIds,
          skippedFolders: plan.skippedFolders,
          failures,
        }),
      );
    } catch {
      setRows(
        buildBulkStageRows(items, {
          okIds: [],
          skippedFolders: plan.skippedFolders,
          failures: eligible.map((item) => ({
            id: (item.id ?? "").trim(),
            name:
              (item.name ?? item.path ?? item.id ?? "").trim() ||
              message(EXPLORER_MSG.BULK_STAGE_UNNAMED_ITEM),
            message: message(EXPLORER_MSG.BULK_STAGE_REQUEST_FAILED),
          })),
        }),
      );
    }
    setStep("report");
  }

  const okCount = endedOkCount;
  const failedCount = rows.filter((row) => row.outcome === "failed").length;
  const skippedCount = rows.length - okCount - failedCount;
  const summary = message(EXPLORER_MSG.BULK_TAKEDOWN_SUMMARY)
    .split("{ok}")
    .join(String(okCount))
    .split("{skipped}")
    .join(String(skippedCount))
    .split("{failed}")
    .join(String(failedCount));

  const title = message(EXPLORER_MSG.BULK_TAKEDOWN_TITLE);
  const confirmBody = message(EXPLORER_MSG.CONFIRM_TAKEDOWN_MULTI)
    .split("{count}")
    .join(String(eligible.length));
  const emptyBody = message(EXPLORER_MSG.TAKEDOWN_NOTHING_ELIGIBLE);

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="explorer-bulk-takedown-dialog"
      data-mode="takedown"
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
        <h2 id={titleId} style={{ fontSize: 16, margin: "0 0 12px" }}>
          {title}
        </h2>
        {step === "report" ? (
          <>
            <p
              role="status"
              data-testid="explorer-bulk-takedown-summary"
              style={{ fontSize: 13, margin: "0 0 8px" }}
            >
              {summary}
            </p>
            {rows.length > 0 ? (
              <ul
                aria-label={message(EXPLORER_MSG.BULK_TAKEDOWN_REPORT_TITLE)}
                data-testid="explorer-bulk-takedown-report"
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
                    data-testid="explorer-bulk-takedown-report-row"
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
                data-testid="explorer-bulk-takedown-report-empty"
                style={{ fontSize: 13, margin: "0 0 8px" }}
              >
                {message(EXPLORER_MSG.BULK_STAGE_REPORT_EMPTY)}
              </p>
            )}
            <div
              style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}
            >
              <button
                type="submit"
                ref={okRef}
                data-testid="explorer-bulk-takedown-close"
                autoFocus
              >
                {message(EXPLORER_MSG.BULK_STAGE_CLOSE)}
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
                  {message(EXPLORER_MSG.BULK_TAKEDOWN_ITEMS_LABEL)}
                </p>
                <ul
                  aria-labelledby={listId}
                  data-testid="explorer-bulk-takedown-items"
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
                      data-testid="explorer-bulk-takedown-item"
                    >
                      {(item.name ?? item.path ?? item.id ?? "").trim() ||
                        message(EXPLORER_MSG.BULK_STAGE_UNNAMED_ITEM)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {plan.skippedFolders.length > 0 ? (
              <p
                data-testid="explorer-bulk-takedown-skipped"
                style={{ fontSize: 12, margin: "0 0 4px", color: "#475569" }}
              >
                {message(EXPLORER_MSG.TAKEDOWN_SKIPPED_FOLDERS).replace(
                  "{names}",
                  plan.skippedFolders.join(", "),
                )}
              </p>
            ) : null}
            {busy ? (
              <p
                role="status"
                data-testid="explorer-bulk-takedown-running"
                style={{ fontSize: 13, margin: "8px 0 0" }}
              >
                {message(EXPLORER_MSG.BULK_TAKEDOWN_RUNNING).replace(
                  "{count}",
                  String(eligible.length),
                )}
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
                  data-testid="explorer-bulk-takedown-close"
                  autoFocus
                  onClick={() => onDone({ ran: false, refresh: false })}
                >
                  {message(EXPLORER_MSG.BULK_STAGE_CLOSE)}
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    ref={cancelRef}
                    data-testid="explorer-bulk-takedown-cancel"
                    disabled={busy}
                    onClick={() => onDone({ ran: false, refresh: false })}
                  >
                    {message(EXPLORER_MSG.CONFIRM_CANCEL)}
                  </button>
                  <button
                    type="submit"
                    ref={okRef}
                    data-testid="explorer-bulk-takedown-confirm"
                    disabled={busy}
                  >
                    {message(EXPLORER_MSG.BULK_TAKEDOWN_CONFIRM_BUTTON).replace(
                      "{count}",
                      String(eligible.length),
                    )}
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
