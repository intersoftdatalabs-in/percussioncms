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
import { updateWorkflow, type WorkflowCreateResult } from "../api/developer/workflowsApi";
import { catalogColors, errorAlert } from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  descriptionSaveErrorFallback,
  detailInputStyle,
  detailPrimaryBtnStyle,
} from "./workflowDetailHelpers";

export function WorkflowDescriptionSection({
  name,
  detailName,
  initialDescription,
  fieldsLocked = false,
  toolbarBusy = false,
  cancelToken = 0,
  inflight,
  onDescriptionUpdated,
  onDirtyChange,
  saveRef,
}: {
  name: string;
  detailName: string;
  initialDescription: string;
  fieldsLocked?: boolean;
  toolbarBusy?: boolean;
  cancelToken?: number;
  inflight: React.MutableRefObject<boolean>;
  onDescriptionUpdated: (workflowName: string | undefined, description: string) => void;
  onDirtyChange?: (dirty: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}): React.ReactElement {
  const [descriptionDraft, setDescriptionDraft] = useState(initialDescription);
  const [baselineDescription, setBaselineDescription] = useState(initialDescription);
  const [descriptionDirty, setDescriptionDirty] = useState(false);
  const [descriptionBusy, setDescriptionBusy] = useState(false);
  const [descriptionError, setDescriptionError] = useState<string | null>(null);
  const [descriptionNotice, setDescriptionNotice] = useState<string | null>(null);

  const prevNameRef = useRef(name);
  const dirtyRef = useRef(descriptionDirty);
  dirtyRef.current = descriptionDirty;

  useEffect(() => {
    const nameChanged = prevNameRef.current !== name;
    prevNameRef.current = name;
    if (nameChanged || !dirtyRef.current) {
      setDescriptionDraft(initialDescription);
      setBaselineDescription(initialDescription);
      setDescriptionDirty(false);
    }
  }, [name, initialDescription]);

  useEffect(() => {
    setDescriptionError(null);
    setDescriptionNotice(null);
  }, [name]);

  useEffect(() => {
    onDirtyChange?.(descriptionDirty);
  }, [descriptionDirty, onDirtyChange]);

  useEffect(() => {
    if (cancelToken > 0) {
      setDescriptionDraft(baselineDescription);
      setDescriptionDirty(false);
      setDescriptionError(null);
      setDescriptionNotice(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelToken]);

  if (saveRef) {
    saveRef.current = async () => {
      if (!descriptionDirty) {
        return;
      }
      const targetName = (detailName || name).trim();
      const updated: WorkflowCreateResult = await updateWorkflow(targetName, {
        name: targetName,
        description: descriptionDraft,
      });
      const next = updated.workflowDescription ?? "";
      onDescriptionUpdated(updated.workflowName, next);
      setDescriptionDraft(next);
      setBaselineDescription(next);
      setDescriptionDirty(false);
    };
  }

  function handleDescriptionChange(next: string): void {
    setDescriptionDraft(next);
    setDescriptionDirty(next !== baselineDescription);
    if (descriptionError) {
      setDescriptionError(null);
    }
    if (descriptionNotice) {
      setDescriptionNotice(null);
    }
  }

  async function handleDescriptionSave(): Promise<void> {
    if (!descriptionDirty || descriptionBusy || inflight.current) {
      return;
    }
    const targetName = (detailName || name).trim();
    if (!targetName) {
      setDescriptionError(DEV_MSG.WF_DETAIL_NAME_MISMATCH);
      return;
    }
    inflight.current = true;
    setDescriptionBusy(true);
    setDescriptionError(null);
    setDescriptionNotice(null);
    try {
      const updated: WorkflowCreateResult = await updateWorkflow(targetName, {
        name: targetName,
        description: descriptionDraft,
      });
      const next = updated.workflowDescription ?? "";
      onDescriptionUpdated(updated.workflowName, next);
      setDescriptionDraft(next);
      setBaselineDescription(next);
      setDescriptionDirty(false);
      setDescriptionNotice(DEV_MSG.WF_DETAIL_SAVED);
    } catch (err: unknown) {
      setDescriptionError(panelErrMsg(err, descriptionSaveErrorFallback(err)));
    } finally {
      inflight.current = false;
      setDescriptionBusy(false);
    }
  }

  const saveDisabled =
    fieldsLocked || !descriptionDirty || descriptionBusy || toolbarBusy;

  return (
    <section
      style={{ marginBottom: "16px" }}
      data-testid="developer-wf-description-editor"
    >
      <h3 style={{ fontSize: "1rem", margin: "0 0 4px" }}>
        {DEV_MSG.WF_DETAIL_DESCRIPTION_EDIT_LABEL}
      </h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.WF_DETAIL_DESCRIPTION_HINT}
      </p>
      {descriptionError ? (
        <div
          role="alert"
          data-testid="developer-wf-description-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {descriptionError}
        </div>
      ) : null}
      {descriptionNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-wf-description-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {descriptionNotice}
        </div>
      ) : null}
      <input
        id="wf-description-edit"
        data-testid="developer-wf-description-input"
        style={detailInputStyle}
        value={descriptionDraft}
        disabled={fieldsLocked || descriptionBusy || toolbarBusy}
        onChange={(e) => handleDescriptionChange(e.target.value)}
        aria-label={DEV_MSG.WF_DETAIL_DESCRIPTION_EDIT_LABEL}
      />
      <div style={{ marginTop: "8px" }}>
        <button
          type="button"
          data-testid="developer-wf-description-save"
          disabled={saveDisabled}
          onClick={() => void handleDescriptionSave()}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {descriptionBusy ? DEV_MSG.WF_DETAIL_SAVING : DEV_MSG.WF_DETAIL_SAVE}
        </button>
      </div>
    </section>
  );
}
