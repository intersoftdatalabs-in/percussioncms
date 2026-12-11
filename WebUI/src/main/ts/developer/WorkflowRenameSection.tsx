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

import React, { useEffect, useState } from "react";
import { renameWorkflow } from "../api/developer/workflowsApi";
import { catalogColors, errorAlert } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  detailInputStyle,
  detailPrimaryBtnStyle,
  detailSmallBtnStyle,
  renameErrorFallback,
} from "./workflowDetailHelpers";
import { canOfferWorkflowRename, isWorkflowRenameReady } from "./workflowRename";

export function WorkflowRenameSection({
  name,
  detailName,
  defaultWorkflow,
  fieldsLocked = false,
  cancelToken = 0,
  inflight,
  onRenamedSuccess,
}: {
  name: string;
  detailName: string;
  defaultWorkflow?: boolean;
  fieldsLocked?: boolean;
  cancelToken?: number;
  inflight: React.MutableRefObject<boolean>;
  onRenamedSuccess: (previousName: string, newName: string) => void;
}): React.ReactElement {
  const currentName = (detailName || name).trim();
  const [renameDraft, setRenameDraft] = useState(currentName);
  const [renameBusy, setRenameBusy] = useState(false);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [renameNotice, setRenameNotice] = useState<string | null>(null);

  useEffect(() => {
    setRenameDraft(currentName);
  }, [name, currentName]);

  useEffect(() => {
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

  if (!canOfferWorkflowRename({ name: detailName || name, defaultWorkflow })) {
    return (
      <p
        data-testid="developer-wf-rename-unavailable"
        style={{ color: catalogColors.muted, fontSize: "0.9rem" }}
      >
        {DEV_MSG.WF_RENAME_PACKAGED}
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
    if (!isWorkflowRenameReady(currentName, renameDraft)) {
      setRenameError(DEV_MSG.WF_INVALID_NAME);
      setRenameNotice(null);
      return;
    }
    const next = renameDraft.trim();
    inflight.current = true;
    setRenameBusy(true);
    setRenameError(null);
    setRenameNotice(null);
    try {
      const saved = await renameWorkflow(currentName, { name: next });
      const renamed = (saved.workflowName || next).trim();
      setRenameDraft(renamed);
      setRenameNotice(DEV_MSG.WF_RENAMED);
      onRenamedSuccess(currentName, renamed);
    } catch (err: unknown) {
      setRenameError(panelErrMsg(err, renameErrorFallback(err)));
    } finally {
      inflight.current = false;
      setRenameBusy(false);
    }
  }

  const saveDisabled =
    fieldsLocked ||
    renameBusy ||
    !isWorkflowRenameReady(detailName || name, renameDraft);

  return (
    <section style={{ marginBottom: "16px" }} data-testid="developer-wf-rename">
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>{DEV_MSG.WF_RENAME_TITLE}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.WF_RENAME_HINT}
      </p>
      {renameError ? (
        <div
          role="alert"
          data-testid="developer-wf-rename-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {renameError}
        </div>
      ) : null}
      {renameNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-wf-rename-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {renameNotice}
        </div>
      ) : null}
      <label htmlFor="wf-rename-name" style={{ display: "block", marginBottom: "4px" }}>
        {DEV_MSG.WF_FORM_NAME}
      </label>
      <input
        id="wf-rename-name"
        data-testid="developer-wf-rename-name"
        style={detailInputStyle}
        value={renameDraft}
        disabled={fieldsLocked || renameBusy}
        onChange={(e) => {
          setRenameDraft(e.target.value);
          if (renameError) {
            setRenameError(null);
          }
          if (renameNotice) {
            setRenameNotice(null);
          }
        }}
        aria-label={DEV_MSG.WF_RENAME_TITLE}
      />
      <div style={{ marginTop: "8px", display: "flex", gap: "8px" }}>
        <button
          type="button"
          data-testid="developer-wf-rename-save"
          disabled={saveDisabled}
          onClick={() => void handleRename()}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {renameBusy ? DEV_MSG.WF_RENAME_BUSY : DEV_MSG.WF_RENAME_SAVE}
        </button>
        <button
          type="button"
          data-testid="developer-wf-rename-cancel"
          disabled={renameBusy}
          onClick={handleRenameCancel}
          style={detailSmallBtnStyle}
        >
          {DEV_MSG.WF_CANCEL}
        </button>
      </div>
    </section>
  );
}
