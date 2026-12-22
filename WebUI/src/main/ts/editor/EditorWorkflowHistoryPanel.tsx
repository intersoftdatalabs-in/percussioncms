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

/**
 * Read-only workflow history/audit panel for the React Content Editor
 * host (#5829, parent #4532).
 *
 * <p>Presentational: the host loads the revisions summary (the same
 * {@code revisions/{id}} payload as restore/compare) and passes the
 * recorded transition comments down. Lists date, user, transition type,
 * and comment; an item with no recorded comments shows an explicit empty
 * state instead of a blank panel. Never restores and never transitions.
 * A load failure renders a named error alert with a retry control
 * ({@code editor-retry-workflow-history-load}) that re-runs the load for
 * the same item (#6896, parent #4532).</p>
 */

import React from "react";
import type { ItemAuditComment } from "../api/contentExplorer/itemRevisionsApi";
import { SimpleCatalogTable } from "../components/CatalogTable";
import { message } from "../i18n/message";
import styles from "./EditorHost.module.css";
import { EDITOR_MSG } from "./messages";

export interface EditorWorkflowHistoryPanelProps {
  comments: readonly ItemAuditComment[];
  loading?: boolean;
  loadErrorKey?: string | null;
  loadErrorDetail?: string;
  onRetryLoad?: () => void;
}

export function EditorWorkflowHistoryPanel({
  comments,
  loading = false,
  loadErrorKey = null,
  loadErrorDetail = "",
  onRetryLoad,
}: EditorWorkflowHistoryPanelProps): React.ReactElement {
  return (
    <div
      className={styles.form}
      id="editor-workflow-history-panel"
      data-testid="editor-workflow-history"
    >
      <h2 className={styles.label}>{message(EDITOR_MSG.WORKFLOW_HISTORY_TITLE)}</h2>
      {loading ? (
        <div
          className={styles.status}
          role="status"
          data-testid="editor-workflow-history-loading"
        >
          {message(EDITOR_MSG.WORKFLOW_HISTORY_LOADING)}
        </div>
      ) : null}
      {!loading && loadErrorKey ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-workflow-history-load-error"
        >
          {message(loadErrorKey)}
          {loadErrorDetail ? ` ${loadErrorDetail}` : ""}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-retry-workflow-history-load"
              onClick={() => onRetryLoad?.()}
            >
              {message(EDITOR_MSG.LOAD_RETRY)}
            </button>
          </div>
        </div>
      ) : null}
      {!loading && loadErrorKey == null && comments.length === 0 ? (
        <div
          className={styles.status}
          data-testid="editor-workflow-history-empty"
        >
          {message(EDITOR_MSG.WORKFLOW_HISTORY_EMPTY)}
        </div>
      ) : null}
      {!loading && loadErrorKey == null && comments.length > 0 ? (
        <SimpleCatalogTable
          tableTestId="editor-workflow-history-table"
          tableClassName={styles.tableGrid}
          rowTestId="editor-workflow-history-row"
          columns={[
            {
              label: message(EDITOR_MSG.WORKFLOW_HISTORY_DATE),
              scope: "col",
            },
            {
              label: message(EDITOR_MSG.WORKFLOW_HISTORY_USER),
              scope: "col",
            },
            {
              label: message(EDITOR_MSG.WORKFLOW_HISTORY_TYPE),
              scope: "col",
            },
            {
              label: message(EDITOR_MSG.WORKFLOW_HISTORY_COMMENT),
              scope: "col",
            },
          ]}
          rows={comments.map((entry, index) => ({
            key: `${entry.commentDate}-${entry.commenter}-${index}`,
            cells: [
              {
                content: entry.commentDate,
                testId: `editor-workflow-history-date-${index}`,
              },
              {
                content: entry.commenter,
                testId: `editor-workflow-history-user-${index}`,
              },
              {
                content: entry.commentType,
                testId: `editor-workflow-history-type-${index}`,
              },
              {
                content: entry.comment,
                testId: `editor-workflow-history-comment-${index}`,
              },
            ],
          }))}
        />
      ) : null}
    </div>
  );
}
