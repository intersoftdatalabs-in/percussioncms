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

import React, { useState } from "react";
import {
  copyContentList,
  type ContentListSummary,
} from "../../api/publishing/designApi";
import {
  suggestedContentListCopyName,
  validateContentListCopyName,
} from "../contentListCopy";
import { mapContentListSaveError } from "../contentListSaveErrors";
import { useDirtyForm } from "../dirtyFormContext";
import {
  buttonStyle,
  errorStyle,
  formRowStyle,
  primaryButtonStyle,
  toolbarStyle,
} from "../publishing.styles";
import { message, MSG } from "../../i18n/message";

export interface ContentListCopyPanelProps {
  source: ContentListSummary;
  onCopied: (created: ContentListSummary) => Promise<void> | void;
  onCancel: () => void;
}

/**
 * Confirm a new name, then copy one content list. Cancel and a blank name do
 * not call the server. The new row is the caller's job after copy succeeds.
 */
export function ContentListCopyPanel({
  source,
  onCopied,
  onCancel,
}: ContentListCopyPanelProps): React.ReactElement {
  const [name, setName] = useState(suggestedContentListCopyName(source.name));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const { setDirty, confirmIfDirty } = useDirtyForm();

  async function handleCancel(): Promise<void> {
    if (saving) {
      return;
    }
    if (!(await confirmIfDirty())) {
      return;
    }
    setDirty(false);
    onCancel();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLInputElement>): void {
    if (e.key === "Escape") {
      // Keep the discard dialog from receiving this same keydown (it mounts
      // during this event and would immediately cancel itself on window).
      e.stopPropagation();
      handleCancel();
    }
  }

  async function handleCopy(): Promise<void> {
    if (!source.contentListId || saving) {
      return;
    }
    const validated = validateContentListCopyName(name);
    if (!validated.ok) {
      setError(validated.error);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const created = await copyContentList({
        sourceContentListId: source.contentListId,
        newName: validated.name,
      });
      setDirty(false);
      await onCopied(created);
    } catch (e) {
      setError(mapContentListSaveError(e));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div data-testid="contentlist-copy">
      <h3>{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.COPY_CONTENT_LIST)}</h3>
      <p>{message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.SOURCE)}: {source.name ?? source.contentListId}</p>
      <div style={formRowStyle}>
        <label htmlFor="contentlist-copy-name">* {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.NEW_NAME)}</label>
        <input
          id="contentlist-copy-name"
          value={name}
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            setDirty(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>
      {error && (
        <p style={errorStyle} role="alert">
          {error}
        </p>
      )}
      <div style={toolbarStyle}>
        <button
          type="button"
          style={primaryButtonStyle}
          data-testid="contentlist-copy-submit"
          disabled={saving}
          onClick={() => void handleCopy()}
        >
          {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.COPY_CONTENT_LIST)}
        </button>
        <button
          type="button"
          style={buttonStyle}
          data-testid="contentlist-copy-cancel"
          disabled={saving}
          onClick={handleCancel}
        >
          {message(MSG.PUBLISH.DESIGN.CONTENT_LISTS.CANCEL)}
        </button>
      </div>
    </div>
  );
}
