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

import React, { useEffect, useState } from "react";
import {
  compareTemplateVersions,
  listTemplateVersions,
  restoreTemplateVersion,
  type TemplateVersionComparison,
  type TemplateVersionSnapshot,
} from "../api/developer/templateVersionsApi";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import { lockTemplate, unlockTemplate } from "../api/developer/assemblyApi";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";

function historyErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    if (err.status === 403) return DESIGN_MSG.HIST_FORBIDDEN;
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

function isLockedError(err: unknown): boolean {
  return isApiError(err) && err.status === 409;
}

/** Compact one-line summary: label · assembler · outputFormat · bindings/slots counts. */
export function formatVersionSummary(v: TemplateVersionSnapshot): string {
  const parts: string[] = [];
  const head = [v.label, v.assembler, v.outputFormat]
    .map((s) => (s == null ? "" : String(s).trim()))
    .filter((s) => s.length > 0);
  if (head.length > 0) parts.push(head.join(" · "));
  const counts: string[] = [];
  if (v.bindingCount != null)
    counts.push(fill(DESIGN_MSG.HIST_SUMMARY_BINDINGS, v.bindingCount));
  if (v.slotCount != null)
    counts.push(fill(DESIGN_MSG.HIST_SUMMARY_SLOTS, v.slotCount));
  if (counts.length > 0) parts.push(counts.join(", "));
  if (parts.length === 0) return DESIGN_MSG.HIST_SUMMARY_UNKNOWN;
  return parts.join(" — ");
}

function formatCapturedAt(raw: string | null | undefined): string {
  if (raw == null || String(raw).trim().length === 0) return DESIGN_MSG.NONE;
  const d = new Date(String(raw));
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString();
}

function fill(template: string, ...args: Array<string | number>): string {
  let out = template;
  args.forEach((a, i) => {
    out = out.split(`{${i}}`).join(String(a));
  });
  return out;
}

const panelSection: React.CSSProperties = {
  marginBottom: "16px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "12px 14px",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
  fontSize: "0.9rem",
};

const thStyle: React.CSSProperties = {
  textAlign: "left",
  padding: "6px 8px",
  borderBottom: `1px solid ${catalogColors.softBorder}`,
  color: catalogColors.muted,
  fontWeight: 600,
};

const tdStyle: React.CSSProperties = {
  padding: "6px 8px",
  borderBottom: `1px solid ${catalogColors.softBorder}`,
  verticalAlign: "top",
};

const monoCell: React.CSSProperties = {
  fontFamily: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
  fontSize: "0.85rem",
};

export interface RestoreResult {
  fromRevision: number;
  snapshot: TemplateVersionSnapshot;
}

/**
 * Design template version history (#7570 / parent #7546).
 * Revision list (revision, actor, timestamp, summary) backed by
 * {@code GET /services/template-versions}, field-level compare of two
 * revisions, and restore (confirm + unsaved-changes guard) that writes a new
 * head revision so history stays append-only.
 */
export function TemplateVersionHistoryPanel({
  templateId,
  templateKey,
  hasUnsavedChanges,
  refreshKey,
  actionsDisabled,
  onBusyChange,
  onRestored,
}: {
  /** Numeric template row id for the version-history REST endpoints. */
  templateId: number;
  /** REST idOrName used for the design-session lock around restore. */
  templateKey: string;
  /** Editor dirtiness — restore confirm warns before discarding edits. */
  hasUnsavedChanges: boolean;
  /**
   * Bumped by the host editor after every successful template save so the
   * list picks up the newly recorded revision without a remount (#7570).
   */
  refreshKey?: number;
  /** Host editor save/delete in flight — restore and compare stay disabled. */
  actionsDisabled?: boolean;
  /** Notifies the host editor when a restore starts/finishes (Save guards). */
  onBusyChange?: (busy: boolean) => void;
  /** Called with the newly written head snapshot after a restore. */
  onRestored?: (restored: RestoreResult) => void;
}): React.ReactElement {
  const [versions, setVersions] = useState<TemplateVersionSnapshot[] | null>(
    null,
  );
  const [versionsError, setVersionsError] = useState<string | null>(null);
  const [reloadTick, setReloadTick] = useState(0);
  const [fromRev, setFromRev] = useState<string>("");
  const [toRev, setToRev] = useState<string>("");
  // True once the user picks From/To explicitly — untouched defaults track
  // the newest pair so a fresh second revision compares 1 → 2 (#7570).
  const compareTouchedRef = React.useRef(false);
  const [comparison, setComparison] =
    useState<TemplateVersionComparison | null>(null);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareBusy, setCompareBusy] = useState(false);
  const [restoreTarget, setRestoreTarget] = useState<number | null>(null);
  const [restoreBusy, setRestoreBusy] = useState(false);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // A new template (or template switch) resets explicit compare picks so the
  // defaults below recompute for the fresh list instead of reusing stale rows.
  useEffect(() => {
    compareTouchedRef.current = false;
  }, [templateId]);

  useEffect(() => {
    let cancelled = false;
    setVersions(null);
    setVersionsError(null);
    setComparison(null);
    setCompareError(null);
    setRestoreTarget(null);
    setRestoreError(null);
    listTemplateVersions(templateId)
      .then((list) => {
        if (cancelled) return;
        const sorted = [...list].sort(
          (a, b) => a.versionNumber - b.versionNumber,
        );
        setVersions(sorted);
        if (compareTouchedRef.current) return;
        if (sorted.length >= 2) {
          setFromRev(String(sorted[sorted.length - 2].versionNumber));
          setToRev(String(sorted[sorted.length - 1].versionNumber));
        } else if (sorted.length === 1) {
          setFromRev(String(sorted[0].versionNumber));
          setToRev(String(sorted[0].versionNumber));
        }
      })
      .catch((e: unknown) => {
        if (!cancelled) {
          setVersionsError(historyErrMsg(e, DESIGN_MSG.HIST_ERROR));
          setVersions([]);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [templateId, reloadTick, refreshKey]);

  async function handleCompare(): Promise<void> {
    const from = Number(fromRev);
    const to = Number(toRev);
    if (!Number.isInteger(from) || !Number.isInteger(to)) return;
    setCompareBusy(true);
    setCompareError(null);
    setComparison(null);
    try {
      const result = await compareTemplateVersions(templateId, from, to);
      setComparison(result);
    } catch (e: unknown) {
      setCompareError(historyErrMsg(e, DESIGN_MSG.HIST_COMPARE_ERROR));
    } finally {
      setCompareBusy(false);
    }
  }

  async function handleRestoreConfirm(): Promise<void> {
    if (restoreTarget == null) return;
    const target = restoreTarget;
    setRestoreBusy(true);
    if (onBusyChange) onBusyChange(true);
    setRestoreError(null);
    // Set only on success; the editor is notified after the lock is released
    // so its resync never overlaps the unlock (Codex round 2).
    let restored: RestoreResult | null = null;
    let acquiredLock = false;
    try {
      await lockTemplate(templateKey);
      acquiredLock = true;
      const snapshot = await restoreTemplateVersion(templateId, target);
      restored = { fromRevision: target, snapshot };
      setRestoreTarget(null);
      setReloadTick((n) => n + 1);
    } catch (e: unknown) {
      if (isLockedError(e)) {
        setRestoreError(DESIGN_MSG.HIST_RESTORE_LOCKED);
      } else {
        setRestoreError(historyErrMsg(e, DESIGN_MSG.HIST_RESTORE_ERROR));
      }
    } finally {
      if (acquiredLock) {
        try {
          await unlockTemplate(templateKey);
        } catch {
          // Best-effort; the restore PUT already applied or failed on its own.
        }
      }
      setRestoreBusy(false);
      if (onBusyChange) onBusyChange(false);
    }
    if (restored && onRestored) onRestored(restored);
  }

  const revisions = (versions ?? []).map((v) => v.versionNumber);

  return (
    <section
      data-testid="design-tpl-history"
      aria-label={DESIGN_MSG.HIST_TITLE}
      style={panelSection}
    >
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>
        {DESIGN_MSG.HIST_TITLE}
      </h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", marginTop: 0 }}>
        {DESIGN_MSG.HIST_HINT}
      </p>

      {versions == null && (
        <div data-testid="design-tpl-history-loading">
          {DESIGN_MSG.HIST_LOADING}
        </div>
      )}
      {versionsError && (
        <div
          data-testid="design-tpl-history-error"
          role="alert"
          style={{ color: catalogColors.error }}
        >
          {versionsError}
        </div>
      )}
      {versions != null && !versionsError && versions.length === 0 && (
        <div data-testid="design-tpl-history-empty">{DESIGN_MSG.HIST_EMPTY}</div>
      )}
      {versions != null && !versionsError && versions.length > 0 && (
        <>
          <div style={{ overflowX: "auto" }}>
            <table data-testid="design-tpl-history-table" style={tableStyle}>
              <thead>
                <tr>
                  <th style={thStyle}>{DESIGN_MSG.HIST_COL_REVISION}</th>
                  <th style={thStyle}>{DESIGN_MSG.HIST_COL_ACTOR}</th>
                  <th style={thStyle}>{DESIGN_MSG.HIST_COL_CAPTURED}</th>
                  <th style={thStyle}>{DESIGN_MSG.HIST_COL_SUMMARY}</th>
                  <th style={thStyle}>{DESIGN_MSG.HIST_COL_ACTIONS}</th>
                </tr>
              </thead>
              <tbody>
                {versions.map((v) => (
                  <tr
                    key={v.versionNumber}
                    data-testid="design-tpl-history-row"
                    data-revision={v.versionNumber}
                  >
                    <td style={{ ...tdStyle, ...monoCell }}>{v.versionNumber}</td>
                    <td style={tdStyle}>
                      {v.actor && String(v.actor).trim()
                        ? String(v.actor)
                        : DESIGN_MSG.NONE}
                    </td>
                    <td style={{ ...tdStyle, ...monoCell }}>
                      {formatCapturedAt(v.capturedAt)}
                    </td>
                    <td style={tdStyle}>{formatVersionSummary(v)}</td>
                    <td style={tdStyle}>
                      <button
                        type="button"
                        data-testid={`design-tpl-history-restore-${v.versionNumber}`}
                        aria-label={fill(
                          DESIGN_MSG.HIST_RESTORE_ARIA,
                          v.versionNumber,
                        )}
                        disabled={restoreBusy || actionsDisabled}
                        onClick={() => {
                          setRestoreError(null);
                          setRestoreTarget(v.versionNumber);
                        }}
                        style={{
                          background: "transparent",
                          border: `1px solid ${catalogColors.softBorder}`,
                          borderRadius: "4px",
                          padding: "4px 8px",
                          cursor: restoreBusy ? "not-allowed" : "pointer",
                          font: "inherit",
                        }}
                      >
                        {DESIGN_MSG.HIST_RESTORE}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {revisions.length >= 2 && (
            <div
              style={{ marginTop: "12px" }}
              data-testid="design-tpl-history-compare"
            >
              <div
                style={{
                  display: "flex",
                  flexWrap: "wrap",
                  gap: "8px",
                  alignItems: "flex-end",
                }}
              >
                <label style={{ fontSize: "0.9rem" }}>
                  {DESIGN_MSG.HIST_COMPARE_FROM}{" "}
                  <select
                    data-testid="design-tpl-history-compare-from"
                    aria-label={DESIGN_MSG.HIST_COMPARE_FROM}
                    value={fromRev}
                    disabled={compareBusy}
                    onChange={(e) => {
                      compareTouchedRef.current = true;
                      setFromRev(e.target.value);
                    }}
                    style={{ font: "inherit", padding: "4px 8px" }}
                  >
                    {revisions.map((r) => (
                      <option key={r} value={String(r)}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label style={{ fontSize: "0.9rem" }}>
                  {DESIGN_MSG.HIST_COMPARE_TO}{" "}
                  <select
                    data-testid="design-tpl-history-compare-to"
                    aria-label={DESIGN_MSG.HIST_COMPARE_TO}
                    value={toRev}
                    disabled={compareBusy}
                    onChange={(e) => {
                      compareTouchedRef.current = true;
                      setToRev(e.target.value);
                    }}
                    style={{ font: "inherit", padding: "4px 8px" }}
                  >
                    {revisions.map((r) => (
                      <option key={r} value={String(r)}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <button
                  type="button"
                  data-testid="design-tpl-history-compare-run"
                  disabled={compareBusy || restoreBusy || actionsDisabled}
                  onClick={() => void handleCompare()}
                  style={{
                    padding: "6px 12px",
                    background: catalogColors.accent,
                    color: "#fff",
                    border: "none",
                    borderRadius: "4px",
                    cursor: compareBusy ? "not-allowed" : "pointer",
                    font: "inherit",
                  }}
                >
                  {DESIGN_MSG.HIST_COMPARE_RUN}
                </button>
              </div>
              {compareBusy && (
                <div data-testid="design-tpl-history-compare-loading">
                  {DESIGN_MSG.HIST_COMPARE_LOADING}
                </div>
              )}
              {compareError && (
                <div
                  data-testid="design-tpl-history-compare-error"
                  role="alert"
                  style={{ color: catalogColors.error, marginTop: "8px" }}
                >
                  {compareError}
                </div>
              )}
              {comparison && !compareBusy && !compareError && (
                <div
                  data-testid="design-tpl-history-compare-notes"
                  style={{ marginTop: "8px" }}
                >
                  <strong style={{ fontSize: "0.9rem" }}>
                    {fill(
                      DESIGN_MSG.HIST_COMPARE_TITLE,
                      comparison.fromRevision,
                      comparison.toRevision,
                    )}
                  </strong>
                  {comparison.notes.length === 0 ? (
                    <p style={{ color: catalogColors.muted }}>
                      {DESIGN_MSG.HIST_COMPARE_EMPTY}
                    </p>
                  ) : (
                    <ul style={{ margin: "6px 0 0", paddingLeft: "20px" }}>
                      {comparison.notes.map((note, i) => (
                        <li
                          key={`note-${i}`}
                          style={{ ...monoCell, marginBottom: "2px" }}
                        >
                          {note}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {restoreTarget != null && (
        <div
          data-testid="design-tpl-history-restore-confirm"
          role="alertdialog"
          aria-label={fill(DESIGN_MSG.HIST_RESTORE_ARIA, restoreTarget)}
          style={{
            marginTop: "12px",
            border: `1px solid ${catalogColors.error}`,
            borderRadius: "4px",
            padding: "10px 12px",
            background: "#fff5f5",
          }}
        >
          <p style={{ margin: "0 0 8px" }}>
            {fill(DESIGN_MSG.HIST_RESTORE_CONFIRM, restoreTarget)}
          </p>
          {hasUnsavedChanges && (
            <p
              data-testid="design-tpl-history-restore-unsaved"
              style={{
                margin: "0 0 8px",
                color: catalogColors.error,
                fontWeight: 600,
              }}
            >
              {DESIGN_MSG.HIST_RESTORE_UNSAVED}
            </p>
          )}
          {restoreError && (
            <p
              data-testid="design-tpl-history-restore-error"
              role="alert"
              style={{ margin: "0 0 8px", color: catalogColors.error }}
            >
              {restoreError}
            </p>
          )}
          <div style={{ display: "flex", gap: "8px" }}>
            <button
              type="button"
              data-testid="design-tpl-history-restore-confirm-yes"
              disabled={restoreBusy || actionsDisabled}
              onClick={() => void handleRestoreConfirm()}
              style={{
                padding: "6px 12px",
                background: catalogColors.error,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor: restoreBusy ? "not-allowed" : "pointer",
                font: "inherit",
              }}
            >
              {restoreBusy
                ? DESIGN_MSG.HIST_RESTORE_BUSY
                : hasUnsavedChanges
                  ? DESIGN_MSG.HIST_RESTORE_DISCARD
                  : DESIGN_MSG.HIST_RESTORE_CONFIRM_YES}
            </button>
            <button
              type="button"
              data-testid="design-tpl-history-restore-cancel"
              disabled={restoreBusy}
              onClick={() => {
                setRestoreTarget(null);
                setRestoreError(null);
              }}
              style={{
                padding: "6px 12px",
                background: "transparent",
                border: `1px solid ${catalogColors.softBorder}`,
                borderRadius: "4px",
                cursor: restoreBusy ? "not-allowed" : "pointer",
                font: "inherit",
              }}
            >
              {DESIGN_MSG.HIST_RESTORE_CANCEL}
            </button>
          </div>
        </div>
      )}
      {restoreTarget == null && restoreError && (
        <div
          data-testid="design-tpl-history-restore-error"
          role="alert"
          style={{ color: catalogColors.error, marginTop: "8px" }}
        >
          {restoreError}
        </div>
      )}
    </section>
  );
}
