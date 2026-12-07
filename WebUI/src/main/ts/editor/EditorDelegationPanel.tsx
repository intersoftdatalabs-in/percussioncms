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
 * Edit-mode delegation (assignee change) panel on the React Content Editor
 * host (#7811 / parent #4532).
 *
 * <p>Opened from the header delegation toggle; the host loads the item's
 * current ad-hoc assignees on open. Save posts the staged draft and reloads
 * the persisted names from the server. Cancel restores the staged draft from
 * the loaded list without a request.</p>
 */

import React from "react";
import { message } from "../i18n/message";
import styles from "./EditorHost.module.css";
import { EDITOR_MSG } from "./messages";

export interface EditorDelegationPanelProps {
  current?: readonly string[];
  draft?: readonly string[];
  input?: string;
  onInputChange?: (value: string) => void;
  onAdd?: () => void;
  onRemove?: (name: string) => void;
  onSave?: () => void;
  onCancel?: () => void;
  busy?: boolean;
  saved?: boolean;
  errorKey?: string | null;
  errorDetail?: string;
  /**
   * Delegation-list load failure (#7811). When set, the panel shows a load
   * notice with retry instead of the current assignees so a failed load is
   * not mistaken for "nobody assigned".
   */
  loadFailed?: boolean;
  onRetryLoad?: () => void;
}

export function EditorDelegationPanel({
  current = [],
  draft = [],
  input = "",
  onInputChange,
  onAdd,
  onRemove,
  onSave,
  onCancel,
  busy = false,
  saved = false,
  errorKey,
  errorDetail,
  loadFailed = false,
  onRetryLoad,
}: EditorDelegationPanelProps): React.ReactElement {
  return (
    <section
      className={styles.workflow}
      data-testid="editor-workflow-delegation"
      id="editor-workflow-delegation-panel"
      aria-label={message(EDITOR_MSG.DELEGATION_LABEL)}
    >
      <div className={styles.workflowHeader}>
        <span className={styles.label}>{message(EDITOR_MSG.DELEGATION_LABEL)}</span>
      </div>
      {loadFailed ? (
        <div
          className={styles.status}
          role="alert"
          data-testid="editor-workflow-delegation-load-error"
        >
          {message(EDITOR_MSG.DELEGATION_LOAD_FAILED)}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-retry-delegation-load"
              onClick={() => onRetryLoad?.()}
            >
              {message(EDITOR_MSG.LOAD_RETRY)}
            </button>
          </div>
        </div>
      ) : (
        <>
          <p className={styles.hint} data-testid="editor-workflow-delegation-current">
            {message(EDITOR_MSG.DELEGATION_CURRENT)}:{" "}
            {current.length > 0
              ? current.join(", ")
              : message(EDITOR_MSG.DELEGATION_NONE)}
          </p>
          {draft.length > 0 ? (
            <ul className={styles.workflowActions}>
              {draft.map((name) => (
                <li key={name} data-testid={`editor-workflow-delegation-assignee-${name}`}>
                  {name}
                  <button
                    type="button"
                    className={styles.button}
                    data-testid={`editor-workflow-delegation-remove-${name}`}
                    disabled={busy}
                    aria-label={message(EDITOR_MSG.DELEGATION_REMOVE)}
                    onClick={() => onRemove?.(name)}
                  >
                    {message(EDITOR_MSG.DELEGATION_REMOVE)}
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          <label className={styles.field}>
            <span className={styles.label}>{message(EDITOR_MSG.DELEGATION_ASSIGNEES)}</span>
            <input
              className={styles.input}
              data-testid="editor-workflow-delegation-input"
              value={input}
              disabled={busy}
              onChange={(e) => onInputChange?.(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onAdd?.();
                }
              }}
            />
          </label>
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-workflow-delegation-add"
              disabled={busy}
              onClick={() => onAdd?.()}
            >
              {message(EDITOR_MSG.DELEGATION_ADD)}
            </button>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-workflow-delegation-save"
              disabled={busy}
              onClick={() => onSave?.()}
            >
              {message(
                busy ? EDITOR_MSG.DELEGATION_SAVING : EDITOR_MSG.DELEGATION_SAVE,
              )}
            </button>
            <button
              type="button"
              className={styles.button}
              data-testid="editor-workflow-delegation-cancel"
              disabled={busy}
              onClick={() => onCancel?.()}
            >
              {message(EDITOR_MSG.DELEGATION_CANCEL)}
            </button>
          </div>
          {saved ? (
            <p className={styles.status} data-testid="editor-workflow-delegation-saved" role="status">
              {message(EDITOR_MSG.DELEGATION_SAVED)}
            </p>
          ) : null}
          {errorKey ? (
            <div
              className={styles.status}
              role="alert"
              data-testid="editor-workflow-delegation-error"
            >
              {message(errorKey)}
              {errorDetail ? ` ${errorDetail}` : ""}
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}
