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

import React, { useEffect, useRef, useState } from "react";
import { isApiError } from "../api/client";
import {
  DISPLAY_FORMAT_NAME_MAX,
  isValidDisplayFormatName,
  normalizeDisplayFormatName,
  renameDisplayFormat,
} from "../api/developer/displayFormatsApi";
import type { DisplayFormat } from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { isDisplayFormatRenameReady } from "./displayFormatRename";
import {
  detailInputStyle,
  detailPrimaryBtnStyle,
  detailSmallBtnStyle,
} from "./workflowDetailHelpers";

function renameErrorFallback(err: unknown): string {
  if (isApiError(err) && err.status === 409) return DEV_MSG.DF_DUPLICATE;
  if (isApiError(err) && err.status === 400) return DEV_MSG.DF_INVALID_NAME;
  if (isApiError(err) && err.status === 403) return DEV_MSG.DF_RENAME_PACKAGED;
  if (isApiError(err) && err.status === 404) return DEV_MSG.DF_NOT_FOUND;
  return DEV_MSG.DF_RENAME_ERROR;
}

export function DisplayFormatRenameSection({
  name,
  detailName,
  packaged = false,
  cancelToken = 0,
  inflight,
  onRenamedSuccess,
}: {
  name: string;
  detailName: string;
  packaged?: boolean;
  cancelToken?: number;
  inflight: React.MutableRefObject<boolean>;
  onRenamedSuccess: (previousName: string, renamed: DisplayFormat) => void;
}): React.ReactElement {
  const currentName = normalizeDisplayFormatName(detailName || name);
  const [renameDraft, setRenameDraft] = useState(currentName);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameNotice, setRenameNotice] = useState<string | null>(null);
  /** Set on rename success so the parent's reselect keeps the notice. */
  const lastRenamedRef = useRef<string | null>(null);

  useEffect(() => {
    setRenameDraft(currentName);
  }, [name, currentName]);

  useEffect(() => {
    if (lastRenamedRef.current != null && (name || "").trim() === lastRenamedRef.current) {
      lastRenamedRef.current = null;
      setRenameError(null);
      return;
    }
    setRenameError(null);
    setRenameNotice(null);
  }, [name]);

  useEffect(() => {
    if (cancelToken > 0) {
      setRenameDraft(currentName);
      setRenameError(null);
      setRenameNotice(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelToken]);

  if (packaged) {
    return (
      <p
        data-testid="developer-df-rename-unavailable"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DEV_MSG.DF_RENAME_PACKAGED}
      </p>
    );
  }

  function handleRenameCancel(): void {
    if (renameBusy) {
      return;
    }
    setRenameDraft(currentName);
    setRenameError(null);
    setRenameNotice(null);
  }

  async function handleRename(): Promise<void> {
    if (renameBusy || inflight.current) {
      return;
    }
    const next = normalizeDisplayFormatName(renameDraft);
    if (!isDisplayFormatRenameReady(currentName, renameDraft)) {
      setRenameError(
        !isValidDisplayFormatName(next) || next.length > DISPLAY_FORMAT_NAME_MAX
          ? DEV_MSG.DF_INVALID_NAME
          : DEV_MSG.DF_RENAME_ERROR,
      );
      setRenameNotice(null);
      return;
    }
    inflight.current = true;
    setRenameBusy(true);
    setRenameError(null);
    setRenameNotice(null);
    try {
      const saved = await renameDisplayFormat(currentName, next);
      const renamed = normalizeDisplayFormatName(saved.name || saved.internalName || next);
      setRenameDraft(renamed);
      setRenameNotice(DEV_MSG.DF_RENAMED);
      lastRenamedRef.current = renamed;
      onRenamedSuccess(currentName, { ...saved, name: renamed });
    } catch (err: unknown) {
      setRenameError(panelErrMsg(err, renameErrorFallback(err)));
    } finally {
      inflight.current = false;
      setRenameBusy(false);
    }
  }

  const saveDisabled =
    renameBusy || !isDisplayFormatRenameReady(currentName, renameDraft);

  return (
    <section style={{ marginBottom: "16px" }} data-testid="developer-df-rename">
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.DF_RENAME_TITLE}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.DF_RENAME_HINT}
      </p>
      {renameError ? (
        <div
          role="alert"
          data-testid="developer-df-rename-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {renameError}
        </div>
      ) : null}
      {renameNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-df-rename-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {renameNotice}
        </div>
      ) : null}
      <label htmlFor="df-rename-name" style={{ display: "block", marginBottom: "4px" }}>
        {DEV_MSG.DF_COL_NAME}
      </label>
      <input
        id="df-rename-name"
        data-testid="developer-df-rename-name"
        style={detailInputStyle}
        value={renameDraft}
        disabled={renameBusy}
        onChange={(e) => {
          setRenameDraft(e.target.value);
          if (renameError) {
            setRenameError(null);
          }
          if (renameNotice) {
            setRenameNotice(null);
          }
        }}
        aria-label={DEV_MSG.DF_RENAME_TITLE}
      />
      <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
        <button
          type="button"
          data-testid="developer-df-rename-save"
          disabled={saveDisabled}
          onClick={() => void handleRename()}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {renameBusy ? DEV_MSG.DF_RENAME_BUSY : DEV_MSG.DF_RENAME_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-df-rename-cancel"
          disabled={renameBusy}
          onClick={handleRenameCancel}
          style={detailSmallBtnStyle}
        >
          {DEV_MSG.DF_CANCEL}
        </button>
      </div>
    </section>
  );
}
