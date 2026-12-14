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

/**
 * Explorer Lifecycle Analysis panel (#8116, parent #4530). Native SPA
 * replacement for the classic {@code Lifecycle_Analysis} catalog action
 * (an `.xls` template download): one panel with revision history,
 * workflow (audit) history, and publishing history for the selected page
 * or asset, composed client-side from the existing itemmanagement REST
 * endpoints — no new backend surface.
 */

import React, { useEffect, useRef, useState } from "react";
import { formatApiError } from "../api/client";
import {
  currentRevisionId,
  fetchItemRevisions,
  isRecordedAuditComment,
  type ItemRevisionsSummary,
} from "../api/contentExplorer/itemRevisionsApi";
import { fetchItemPublishingHistory } from "../api/publishing/itemHistoryApi";
import type { ItemPublishingHistory } from "../publishing/itemHistory";
import { message } from "../i18n/message";
import { EXPLORER_MSG } from "./messages";

export interface LifecycleAnalysisPanelProps {
  itemId: string;
  itemLabel?: string;
  loadRevisions?: (itemId: string) => Promise<ItemRevisionsSummary>;
  loadPublishingHistory?: (
    itemId: string,
  ) => Promise<ItemPublishingHistory[]>;
  ariaLabel?: string;
  className?: string;
}

type SectionState<T> =
  | { kind: "loading" }
  | { kind: "ok"; data: T }
  | { kind: "error"; message: string };

function toErrorMessage(err: unknown): string {
  return formatApiError(err, message(EXPLORER_MSG.LIFECYCLE_ERROR));
}

function formatCellDate(value: unknown): string {
  if (value == null) {
    return "";
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  return String(value);
}

export function LifecycleAnalysisPanel(
  props: LifecycleAnalysisPanelProps,
): React.JSX.Element {
  const {
    itemId,
    itemLabel,
    loadRevisions = fetchItemRevisions,
    loadPublishingHistory = fetchItemPublishingHistory,
    ariaLabel,
    className,
  } = props;
  const regionLabel = ariaLabel ?? message(EXPLORER_MSG.LIFECYCLE_PANEL_REGION);
  const [revisions, setRevisions] = useState<SectionState<ItemRevisionsSummary>>({
    kind: "loading",
  });
  const [publishing, setPublishing] = useState<
    SectionState<ItemPublishingHistory[]>
  >({ kind: "loading" });
  const liveId = useRef(itemId);
  liveId.current = itemId;

  useEffect(() => {
    let cancelled = false;
    setRevisions({ kind: "loading" });
    setPublishing({ kind: "loading" });
    const target = itemId;
    loadRevisions(target).then(
      (data) => {
        if (!cancelled && liveId.current === target) {
          setRevisions({ kind: "ok", data });
        }
      },
      (err: unknown) => {
        if (!cancelled && liveId.current === target) {
          setRevisions({ kind: "error", message: toErrorMessage(err) });
        }
      },
    );
    loadPublishingHistory(target).then(
      (data) => {
        if (!cancelled && liveId.current === target) {
          setPublishing({ kind: "ok", data });
        }
      },
      (err: unknown) => {
        if (!cancelled && liveId.current === target) {
          setPublishing({ kind: "error", message: toErrorMessage(err) });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [itemId, loadRevisions, loadPublishingHistory]);

  const panelStyle: React.CSSProperties = {
    border: "1px solid #ccc",
    padding: 12,
    background: "#fff",
  };
  const tableStyle: React.CSSProperties = { width: "100%" };

  const revisionsDone = revisions.kind !== "loading";
  const publishingDone = publishing.kind !== "loading";
  if (!revisionsDone || !publishingDone) {
    return (
      <section
        role="region"
        aria-label={regionLabel}
        data-testid="explorer-lifecycle-panel"
        data-testid-state="loading"
        className={className}
        style={panelStyle}
      >
        <p aria-live="polite">{message(EXPLORER_MSG.LIFECYCLE_LOADING)}</p>
      </section>
    );
  }

  if (revisions.kind === "error" && publishing.kind === "error") {
    return (
      <section
        role="region"
        aria-label={regionLabel}
        data-testid="explorer-lifecycle-panel"
        data-testid-state="error"
        className={className}
        style={panelStyle}
      >
        <p role="alert" data-testid="lifecycle-load-error">
          {message(EXPLORER_MSG.LIFECYCLE_ERROR)}
        </p>
      </section>
    );
  }

  const summary =
    revisions.kind === "ok" ? revisions.data : null;
  const headRev = summary != null ? currentRevisionId(summary) : 0;
  const auditComments =
    summary != null ? summary.comments.filter(isRecordedAuditComment) : [];
  const pubRows = publishing.kind === "ok" ? publishing.data : [];

  return (
    <section
      role="region"
      aria-label={regionLabel}
      data-testid="explorer-lifecycle-panel"
      data-testid-state="ok"
      className={className}
      style={panelStyle}
    >
      <header style={{ marginBottom: 8 }}>
        <h2
          style={{ margin: 0, fontSize: "1rem" }}
          data-testid="lifecycle-panel-title"
        >
          {message(EXPLORER_MSG.LIFECYCLE_TITLE)}
          {itemLabel ? (
            <span style={{ fontWeight: 400, marginLeft: 8, color: "#555" }}>
              — {itemLabel}
            </span>
          ) : null}
        </h2>
      </header>

      <h3 data-testid="lifecycle-revisions-heading">
        {message(EXPLORER_MSG.LIFECYCLE_SECTION_REVISIONS)}
      </h3>
      {revisions.kind === "error" ? (
        <p role="alert" data-testid="lifecycle-revisions-error">
          {revisions.message}
        </p>
      ) : summary == null || summary.revisions.length === 0 ? (
        <p data-testid="lifecycle-revisions-empty">
          {message(EXPLORER_MSG.LIFECYCLE_EMPTY_REVISIONS)}
        </p>
      ) : (
        <table data-testid="lifecycle-revisions-table" style={tableStyle}>
          <thead>
            <tr>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_REV)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_DATE)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_USER)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_STATUS)}</th>
            </tr>
          </thead>
          <tbody>
            {summary.revisions.map((rev) => (
              <tr key={rev.revId} data-testid={`lifecycle-revision-row-${rev.revId}`}>
                <td>
                  {rev.revId}
                  {headRev === rev.revId ? (
                    <span
                      style={{ marginLeft: 8, color: "#555" }}
                      data-testid="lifecycle-revisions-current"
                    >
                      {message(EXPLORER_MSG.REVISIONS_CURRENT)}
                    </span>
                  ) : null}
                </td>
                <td>{rev.lastModifiedDate}</td>
                <td>{rev.lastModifier}</td>
                <td>{rev.status}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 data-testid="lifecycle-workflow-heading">
        {message(EXPLORER_MSG.LIFECYCLE_SECTION_WORKFLOW)}
      </h3>
      {revisions.kind === "error" ? (
        <p role="alert" data-testid="lifecycle-audit-error">
          {revisions.message}
        </p>
      ) : auditComments.length === 0 ? (
        <p data-testid="lifecycle-audit-empty">
          {message(EXPLORER_MSG.LIFECYCLE_EMPTY_WORKFLOW)}
        </p>
      ) : (
        <table data-testid="lifecycle-audit-table" style={tableStyle}>
          <thead>
            <tr>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_DATE)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_USER)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_TYPE)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_COMMENT)}</th>
            </tr>
          </thead>
          <tbody>
            {auditComments.map((c, i) => (
              <tr key={`${c.commentDate}-${i}`} data-testid={`lifecycle-audit-row-${i}`}>
                <td data-testid={`lifecycle-audit-date-${i}`}>{c.commentDate}</td>
                <td data-testid={`lifecycle-audit-user-${i}`}>{c.commenter}</td>
                <td data-testid={`lifecycle-audit-type-${i}`}>{c.commentType}</td>
                <td data-testid={`lifecycle-audit-comment-${i}`}>{c.comment}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h3 data-testid="lifecycle-publishing-heading">
        {message(EXPLORER_MSG.LIFECYCLE_SECTION_PUBLISHING)}
      </h3>
      {publishing.kind === "error" ? (
        <p role="alert" data-testid="lifecycle-pubhistory-error">
          {publishing.message}
        </p>
      ) : pubRows.length === 0 ? (
        <p data-testid="lifecycle-pubhistory-empty">
          {message(EXPLORER_MSG.LIFECYCLE_EMPTY_PUBLISHING)}
        </p>
      ) : (
        <table data-testid="lifecycle-pubhistory-table" style={tableStyle}>
          <thead>
            <tr>
              <th scope="col">{message(EXPLORER_MSG.LIFECYCLE_COL_SERVER)}</th>
              <th scope="col">{message(EXPLORER_MSG.LIFECYCLE_COL_LOCATION)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_REV)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_DATE)}</th>
              <th scope="col">{message(EXPLORER_MSG.LIFECYCLE_COL_OPERATION)}</th>
              <th scope="col">{message(EXPLORER_MSG.REVISIONS_COL_STATUS)}</th>
            </tr>
          </thead>
          <tbody>
            {pubRows.map((row, i) => (
              <tr key={`${row.server ?? ""}-${row.location ?? ""}-${i}`} data-testid={`lifecycle-pubhistory-row-${i}`}>
                <td>{row.server ?? ""}</td>
                <td>{row.location ?? ""}</td>
                <td>
                  {row.revisionId == null || row.revisionId === ""
                    ? ""
                    : String(row.revisionId)}
                </td>
                <td>{formatCellDate(row.publishedDate)}</td>
                <td>{row.operation ?? ""}</td>
                <td>{row.status ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
