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

import React, { useEffect, useRef, useState } from "react";
import { isApiError } from "../api/client";
import {
  renameSearch,
  SEARCH_NAME_MAX,
  isValidSearchName,
} from "../api/developer/searchesApi";
import type { SearchDef } from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { canOfferSearchRename, isSearchRenameReady } from "./searchRename";
import {
  detailInputStyle,
  detailPrimaryBtnStyle,
  detailSmallBtnStyle,
} from "./workflowDetailHelpers";

function renameErrorFallback(err: unknown): string {
  if (isApiError(err) && err.status === 409) return DEV_MSG.SR_DUPLICATE;
  if (isApiError(err) && err.status === 400) return DEV_MSG.SR_INVALID_NAME;
  if (isApiError(err) && err.status === 403) return DEV_MSG.SR_FORBIDDEN;
  if (isApiError(err) && err.status === 404) return DEV_MSG.SR_NOT_FOUND;
  return DEV_MSG.SR_RENAME_ERROR;
}

export function SearchRenameSection({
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
  onRenamedSuccess: (previousName: string, renamed: SearchDef) => void;
}): React.ReactElement {
  const currentName = (detailName || name).trim();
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
    // Rename-driven reselect under the new key: keep the success notice
    // instead of clearing it on the next effect flush (#8125).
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

  if (packaged || !canOfferSearchRename(detailName || name)) {
    return (
      <p
        data-testid="developer-sr-rename-unavailable"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DEV_MSG.SR_RENAME_PACKAGED}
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
    if (!isSearchRenameReady(currentName, renameDraft)) {
      setRenameError(
        !isValidSearchName(renameDraft.trim()) || renameDraft.trim().length > SEARCH_NAME_MAX
          ? DEV_MSG.SR_INVALID_NAME
          : DEV_MSG.SR_RENAME_ERROR,
      );
      setRenameNotice(null);
      return;
    }
    const next = renameDraft.trim();
    inflight.current = true;
    setRenameBusy(true);
    setRenameError(null);
    setRenameNotice(null);
    try {
      const saved = await renameSearch(currentName, { name: next });
      const renamed = (saved.name || next).trim();
      setRenameDraft(renamed);
      setRenameNotice(DEV_MSG.SR_RENAMED);
      lastRenamedRef.current = renamed;
      onRenamedSuccess(currentName, { ...saved, name: renamed });
    } catch (err: unknown) {
      setRenameError(panelErrMsg(err, renameErrorFallback(err)));
    } finally {
      inflight.current = false;
      setRenameBusy(false);
    }
  }

  const saveDisabled = renameBusy || !isSearchRenameReady(detailName || name, renameDraft);

  return (
    <section style={{ marginBottom: "16px" }} data-testid="developer-sr-rename">
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.SR_RENAME_TITLE}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.SR_RENAME_HINT}
      </p>
      {renameError ? (
        <div
          role="alert"
          data-testid="developer-sr-rename-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {renameError}
        </div>
      ) : null}
      {renameNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-sr-rename-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {renameNotice}
        </div>
      ) : null}
      <label htmlFor="sr-rename-name" style={{ display: "block", marginBottom: "4px" }}>
        {DEV_MSG.SR_COL_NAME}
      </label>
      <input
        id="sr-rename-name"
        data-testid="developer-sr-rename-name"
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
        aria-label={DEV_MSG.SR_RENAME_TITLE}
      />
      <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
        <button
          type="button"
          data-testid="developer-sr-rename-save"
          disabled={saveDisabled}
          onClick={() => void handleRename()}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {renameBusy ? DEV_MSG.SR_RENAME_BUSY : DEV_MSG.SR_RENAME_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-sr-rename-cancel"
          disabled={renameBusy}
          onClick={handleRenameCancel}
          style={detailSmallBtnStyle}
        >
          {DEV_MSG.SR_CANCEL}
        </button>
      </div>
    </section>
  );
}
