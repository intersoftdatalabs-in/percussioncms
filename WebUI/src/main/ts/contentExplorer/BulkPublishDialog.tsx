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
  preflightPublishSelection,
  publishSelectedItems,
  type BulkStageReportInput,
  type BulkStageRow,
  type PublishLockLookup,
  type StageItemFailure,
} from "./itemPublish";
import { EXPLORER_MSG } from "./messages";

export interface BulkPublishOutcome {
  /** True when the batch ran (confirm step accepted). */
  ran: boolean;
  /** True when at least one item was published so the list refreshes. */
  refresh: boolean;
}

export interface BulkPublishDialogProps {
  items: readonly PSPathItem[];
  /**
   * Runs the publishable rows. Defaults to the production batch call so
   * the dialog owns confirm → lock preflight → run → report; tests inject
   * a stub.
   */
  runBatch?: (eligible: PSPathItem[]) => Promise<BulkStageReportInput>;
  /**
   * Checkout-owner lookup for the bulk lock preflight (#9850). Defaults
   * to the production endpoint; tests inject a stub to hold a row without
   * stubbing the whole batch.
   */
  lookupLock?: PublishLockLookup;
  onDone: (outcome: BulkPublishOutcome) => void;
}

type Step = "confirm" | "running" | "report";

interface PreflightState {
  status: "checking" | "done";
  publishable: PSPathItem[];
  locked: StageItemFailure[];
}

function outcomeText(row: BulkStageRow): string {
  if (row.outcome === "ok") {
    return message(EXPLORER_MSG.BULK_PUBLISH_ROW_OK);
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
 * Bulk Publish Now confirm with lock preflight and per-item reporting
 * (#9850, parent #4530). One confirm shows the publishable rows, the
 * locked rows (checked out to another user) and the skipped folders
 * before anything runs; the report then names each selected row outcome
 * — published, failed with HTTP reason, locked, or skipped folder — with
 * summary counts. Replaces the transient Server-actions banner for the
 * checkbox multi-select publish flow while single-item and folder
 * Publish Now keep their own confirm flow.
 *
 * <p>The checkout lock is preflighted when the dialog opens so locked
 * rows are visible before execution and never fire a publish request;
 * the batch re-checks at run time so a row checked out while the dialog
 * was open is still skipped. Initial focus lands on Cancel; the
 * read-only report focuses Close instead.</p>
 */
export function BulkPublishDialog({
  items,
  runBatch,
  lookupLock,
  onDone,
}: BulkPublishDialogProps): React.ReactElement {
  const plan = useMemo(() => partitionStageSelection(items), [items]);
  const [step, setStep] = useState<Step>("confirm");
  const [rows, setRows] = useState<BulkStageRow[]>([]);
  const [preflight, setPreflight] = useState<PreflightState>({
    status: "checking",
    publishable: [],
    locked: [],
  });
  const rootRef = useRef<HTMLDivElement>(null);
  const okRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const busy = step === "running";

  const titleId = "explorer-bulk-publish-title";
  const listId = "explorer-bulk-publish-list";
  const lockedListId = "explorer-bulk-publish-locked-list";

  const checking = preflight.status === "checking";
  const publishable = preflight.publishable;
  const locked = preflight.locked;
  const noneEligible = plan.eligible.length === 0;
  const nonePublishable =
    !noneEligible && preflight.status === "done" && publishable.length === 0;

  useEffect(() => {
    if (plan.eligible.length === 0) {
      setPreflight({ status: "done", publishable: [], locked: [] });
      return;
    }
    let cancelled = false;
    setPreflight({ status: "checking", publishable: [], locked: [] });
    void preflightPublishSelection(plan.eligible, lookupLock)
      .then((result) => {
        if (!cancelled) {
          setPreflight({
            status: "done",
            publishable: result.publishable,
            locked: result.locked,
          });
        }
      })
      .catch(() => {
        // Fail open: every eligible row stays publishable, the batch
        // re-checks the lock before each publish (classic-Finder parity).
        if (!cancelled) {
          setPreflight({
            status: "done",
            publishable: [...plan.eligible],
            locked: [],
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [plan, lookupLock]);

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
  // Confirms focus Cancel so an accidental Enter cannot publish; the
  // read-only report focuses its Close control instead. A selection with
  // nothing publishable swaps to a Close-only action row, so focus that
  // Close control when the preflight resolves blocked.
  useEffect(() => {
    if (step === "report") {
      okRef.current?.focus();
      return;
    }
    if (step !== "confirm") {
      return;
    }
    if (noneEligible || nonePublishable) {
      okRef.current?.focus();
      return;
    }
    cancelRef.current?.focus();
  }, [step, noneEligible, nonePublishable]);

  async function confirmRun(): Promise<void> {
    if (busy || checking || nonePublishable) {
      return;
    }
    setStep("running");
    try {
      let okIds: string[];
      let failures: BulkStageReportInput["failures"];
      if (runBatch != null) {
        const stubbed = await runBatch(publishable);
        okIds = stubbed.okIds;
        failures = stubbed.failures;
      } else {
        const batch = await publishSelectedItems(publishable, { lookupLock });
        okIds = batch.publishedIds;
        failures = batch.failures;
      }
      // The batch only saw the publishable rows; locked rows and the
      // plan's folder skips belong in the same report so no selected row
      // goes unmentioned.
      setRows(
        buildBulkStageRows(items, {
          okIds,
          skippedFolders: plan.skippedFolders,
          failures: [...locked, ...failures],
        }),
      );
    } catch {
      setRows(
        buildBulkStageRows(items, {
          okIds: [],
          skippedFolders: plan.skippedFolders,
          failures: [
            ...locked,
            ...publishable.map((item) => ({
              id: (item.id ?? "").trim(),
              name:
                (item.name ?? item.path ?? item.id ?? "").trim() ||
                message(EXPLORER_MSG.BULK_STAGE_UNNAMED_ITEM),
              message: message(EXPLORER_MSG.BULK_STAGE_REQUEST_FAILED),
            })),
          ],
        }),
      );
    }
    setStep("report");
  }

  const okCount = endedOkCount;
  const failedCount = rows.filter((row) => row.outcome === "failed").length;
  const skippedCount = rows.length - okCount - failedCount;
  const summary = message(EXPLORER_MSG.BULK_PUBLISH_SUMMARY)
    .split("{ok}")
    .join(String(okCount))
    .split("{skipped}")
    .join(String(skippedCount))
    .split("{failed}")
    .join(String(failedCount));

  const title = message(EXPLORER_MSG.BULK_PUBLISH_TITLE);
  const confirmBody = message(EXPLORER_MSG.CONFIRM_PUBLISH_NOW_MULTI)
    .split("{count}")
    .join(String(publishable.length));
  const emptyBody = message(EXPLORER_MSG.PUBLISH_NOTHING_ELIGIBLE);
  const allLockedBody = message(EXPLORER_MSG.BULK_PUBLISH_NOTHING_PUBLISHABLE);
  const confirmCount = checking ? plan.eligible.length : publishable.length;

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      data-testid="explorer-bulk-publish-dialog"
      data-mode="publish"
      data-step={step}
      data-preflight={preflight.status}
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
          if (step === "confirm" && !checking && !nonePublishable) {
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
              data-testid="explorer-bulk-publish-summary"
              style={{ fontSize: 13, margin: "0 0 8px" }}
            >
              {summary}
            </p>
            {rows.length > 0 ? (
              <ul
                aria-label={message(EXPLORER_MSG.BULK_PUBLISH_REPORT_TITLE)}
                data-testid="explorer-bulk-publish-report"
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
                    data-testid="explorer-bulk-publish-report-row"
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
                data-testid="explorer-bulk-publish-report-empty"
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
                data-testid="explorer-bulk-publish-close"
                autoFocus
              >
                {message(EXPLORER_MSG.BULK_STAGE_CLOSE)}
              </button>
            </div>
          </>
        ) : (
          <>
            <p
              role="status"
              aria-live="polite"
              style={{ fontSize: 13, margin: "0 0 8px" }}
            >
              {noneEligible
                ? emptyBody
                : nonePublishable
                  ? allLockedBody
                  : checking
                    ? message(EXPLORER_MSG.BULK_PUBLISH_CHECKING_LOCK)
                    : confirmBody}
            </p>
            {!noneEligible && publishable.length > 0 ? (
              <>
                <p
                  id={listId}
                  style={{ fontSize: 13, margin: "0 0 4px" }}
                >
                  {message(EXPLORER_MSG.BULK_PUBLISH_ITEMS_LABEL)}
                </p>
                <ul
                  aria-labelledby={listId}
                  data-testid="explorer-bulk-publish-items"
                  style={{
                    fontSize: 13,
                    margin: "0 0 8px",
                    paddingLeft: 18,
                    overflowY: "auto",
                    maxHeight: 200,
                  }}
                >
                  {publishable.map((item) => (
                    <li
                      key={(item.id ?? "").trim() || item.path}
                      data-testid="explorer-bulk-publish-item"
                    >
                      {(item.name ?? item.path ?? item.id ?? "").trim() ||
                        message(EXPLORER_MSG.BULK_STAGE_UNNAMED_ITEM)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {locked.length > 0 ? (
              <>
                <p
                  id={lockedListId}
                  data-testid="explorer-bulk-publish-locked-label"
                  style={{ fontSize: 13, margin: "0 0 4px", color: "#475569" }}
                >
                  {message(EXPLORER_MSG.BULK_PUBLISH_LOCKED_LABEL)}
                </p>
                <ul
                  aria-labelledby={lockedListId}
                  data-testid="explorer-bulk-publish-locked"
                  style={{
                    fontSize: 13,
                    margin: "0 0 8px",
                    paddingLeft: 18,
                    color: "#475569",
                    overflowY: "auto",
                    maxHeight: 160,
                  }}
                >
                  {locked.map((failure) => (
                    <li
                      key={
                        (failure.id ?? "").trim() ||
                        `locked:${failure.name ?? "item"}`
                      }
                      data-testid="explorer-bulk-publish-locked-item"
                      data-outcome="locked"
                    >
                      <span>{failure.name}</span>
                      {" — "}
                      <span>{failure.message}</span>
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
            {plan.skippedFolders.length > 0 ? (
              <p
                data-testid="explorer-bulk-publish-skipped"
                style={{ fontSize: 12, margin: "0 0 4px", color: "#475569" }}
              >
                {message(EXPLORER_MSG.PUBLISH_SKIPPED_FOLDERS).replace(
                  "{names}",
                  plan.skippedFolders.join(", "),
                )}
              </p>
            ) : null}
            {busy ? (
              <p
                role="status"
                data-testid="explorer-bulk-publish-running"
                style={{ fontSize: 13, margin: "8px 0 0" }}
              >
                {message(EXPLORER_MSG.BULK_PUBLISH_RUNNING).replace(
                  "{count}",
                  String(publishable.length),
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
              {noneEligible || nonePublishable ? (
                <button
                  type="button"
                  ref={okRef}
                  data-testid="explorer-bulk-publish-close"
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
                    data-testid="explorer-bulk-publish-cancel"
                    disabled={busy}
                    onClick={() => onDone({ ran: false, refresh: false })}
                  >
                    {message(EXPLORER_MSG.CONFIRM_CANCEL)}
                  </button>
                  <button
                    type="submit"
                    ref={okRef}
                    data-testid="explorer-bulk-publish-confirm"
                    disabled={busy || checking}
                  >
                    {message(EXPLORER_MSG.BULK_PUBLISH_CONFIRM_BUTTON).replace(
                      "{count}",
                      String(confirmCount),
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
