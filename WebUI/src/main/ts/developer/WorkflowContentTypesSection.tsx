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

import React, { useEffect, useMemo, useState } from "react";
import type { NamedObjectRef } from "../api/developer/types";
import {
  getWorkflowAllowedContentTypes,
  setWorkflowAllowedContentTypes,
} from "../api/developer/workflowsApi";
import { catalogColors, errorAlert, tableRow } from "./catalogStyles";
import {
  cloneNamedObjectRefs,
  namedObjectRefsEqual,
  refKey,
} from "./contentTypeWorkflows";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import { buildAllowedContentTypesReplaceBody } from "./workflowContentTypes";
import {
  buildContentTypeRef,
  detailInputStyle,
  detailPrimaryBtnStyle,
  detailSmallBtnStyle,
  hasContentTypeEntry,
  isAllowedContentTypeInput,
} from "./workflowDetailHelpers";

function WorkflowContentTypesList({
  contentTypes,
  busy,
  onRemove,
}: {
  contentTypes: NamedObjectRef[];
  busy: boolean;
  onRemove: (index: number) => void;
}): React.ReactElement {
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {contentTypes.map((ct, i) => (
        <li
          key={refKey(ct, i)}
          data-testid={`developer-wf-ct-row-${i}`}
          style={{
            ...tableRow,
            display: "flex",
            alignItems: "center",
            gap: 12,
            padding: "6px 0",
          }}
        >
          <span>
            {ct.label || ct.name || "—"}
            {ct.name ? (
              <span
                style={{
                  fontFamily: "monospace",
                  color: catalogColors.empty,
                  marginLeft: "8px",
                  fontSize: "0.85rem",
                }}
              >
                {ct.name}
              </span>
            ) : null}
          </span>
          <button
            type="button"
            data-testid={`developer-wf-ct-remove-${i}`}
            aria-label={`${DEV_MSG.CT_ASSOC_REMOVE} ${ct.name || ct.label || `row ${i}`}`}
            disabled={busy}
            onClick={() => onRemove(i)}
            style={{
              ...detailSmallBtnStyle,
              marginLeft: "auto",
              cursor: busy ? "not-allowed" : "pointer",
            }}
          >
            {DEV_MSG.CT_ASSOC_REMOVE}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function WorkflowContentTypesSection({
  name,
  fieldsLocked = false,
  toolbarBusy = false,
  cancelToken = 0,
  onDirtyChange,
  onBusyChange,
  saveRef,
}: {
  name: string;
  fieldsLocked?: boolean;
  toolbarBusy?: boolean;
  cancelToken?: number;
  onDirtyChange?: (dirty: boolean) => void;
  onBusyChange?: (busy: boolean) => void;
  saveRef?: React.MutableRefObject<(() => Promise<void>) | null>;
}): React.ReactElement {
  const [contentTypes, setContentTypes] = useState<NamedObjectRef[]>([]);
  const [baselineContentTypes, setBaselineContentTypes] = useState<NamedObjectRef[]>([]);
  const [ctLoading, setCtLoading] = useState(false);
  const [ctError, setCtError] = useState<string | null>(null);
  const [newCtName, setNewCtName] = useState("");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setNotice(null);
    setNewCtName("");
    setContentTypes([]);
    setBaselineContentTypes([]);
    setCtError(null);
    setCtLoading(true);

    getWorkflowAllowedContentTypes(name)
      .then((list) => {
        if (cancelled) {
          return;
        }
        const cloned = cloneNamedObjectRefs(list);
        setContentTypes(cloned);
        setBaselineContentTypes(cloneNamedObjectRefs(cloned));
      })
      .catch((err: unknown) => {
        if (cancelled) {
          return;
        }
        setCtError(panelErrMsg(err, DEV_MSG.WF_CT_LOAD_ERROR));
        setContentTypes([]);
        setBaselineContentTypes([]);
      })
      .finally(() => {
        if (!cancelled) {
          setCtLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [name]);

  const dirty = useMemo(
    () => !namedObjectRefsEqual(contentTypes, baselineContentTypes),
    [contentTypes, baselineContentTypes],
  );

  useEffect(() => {
    onDirtyChange?.(dirty);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    onBusyChange?.(busy || ctLoading);
  }, [busy, ctLoading, onBusyChange]);

  useEffect(() => {
    if (cancelToken > 0) {
      setContentTypes(cloneNamedObjectRefs(baselineContentTypes));
      setNewCtName("");
      setCtError(null);
      setNotice(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cancelToken]);

  if (saveRef) {
    saveRef.current = async () => {
      if (!dirty) {
        return;
      }
      const saved = await setWorkflowAllowedContentTypes(
        name,
        buildAllowedContentTypesReplaceBody(contentTypes),
      );
      const cloned = cloneNamedObjectRefs(saved);
      setContentTypes(cloned);
      setBaselineContentTypes(cloneNamedObjectRefs(cloned));
    };
  }

  const trimmedCtInput = newCtName.trim();
  const ctInputValid = !trimmedCtInput || isAllowedContentTypeInput(trimmedCtInput);
  const canAddContentType =
    !fieldsLocked && !!trimmedCtInput && ctInputValid && !busy && !ctLoading && !toolbarBusy;
  const saveDisabled = fieldsLocked || !dirty || busy || ctLoading || toolbarBusy;

  function addContentType(): void {
    const trimmed = newCtName.trim();
    if (!trimmed || busy || ctLoading) {
      return;
    }
    if (!isAllowedContentTypeInput(trimmed)) {
      setCtError(DEV_MSG.WF_CT_NAME_INVALID);
      return;
    }
    if (hasContentTypeEntry(contentTypes, trimmed)) {
      setCtError(DEV_MSG.WF_CT_DUP);
      return;
    }
    setCtError(null);
    setNotice(null);
    setContentTypes((prev) => [...prev, buildContentTypeRef(trimmed)]);
    setNewCtName("");
  }

  function removeContentType(index: number): void {
    if (busy) {
      return;
    }
    setCtError(null);
    setNotice(null);
    setContentTypes((prev) => prev.filter((_, i) => i !== index));
  }

  async function saveContentTypes(): Promise<void> {
    if (!dirty || busy) {
      return;
    }
    setBusy(true);
    setCtError(null);
    setNotice(null);
    try {
      const saved = await setWorkflowAllowedContentTypes(
        name,
        buildAllowedContentTypesReplaceBody(contentTypes),
      );
      const cloned = cloneNamedObjectRefs(saved);
      setContentTypes(cloned);
      setBaselineContentTypes(cloneNamedObjectRefs(cloned));
      setNotice(DEV_MSG.WF_CT_SAVE_SUCCESS);
    } catch (err: unknown) {
      setCtError(panelErrMsg(err, DEV_MSG.WF_CT_SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function handleCtInputChange(value: string): void {
    setNewCtName(value);
    if (ctError === DEV_MSG.WF_CT_NAME_INVALID || ctError === DEV_MSG.WF_CT_DUP) {
      setCtError(null);
    }
  }

  return (
    <section
      style={{ marginTop: "16px", marginBottom: "16px" }}
      data-testid="developer-wf-content-types"
    >
      <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.WF_CONTENT_TYPES}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DEV_MSG.WF_CONTENT_TYPES_HINT}
      </p>
      {ctError ? (
        <div
          role="alert"
          data-testid="developer-wf-ct-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {ctError}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-wf-ct-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {notice}
        </div>
      ) : null}
      {!ctInputValid ? (
        <div
          role="alert"
          data-testid="developer-wf-ct-name-invalid"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {DEV_MSG.WF_CT_NAME_INVALID}
        </div>
      ) : null}
      {ctLoading ? (
        <div data-testid="developer-wf-ct-loading">{DEV_MSG.WF_CT_LOADING}</div>
      ) : contentTypes.length === 0 ? (
        <p style={{ color: catalogColors.empty }} data-testid="developer-wf-ct-empty">
          {DEV_MSG.WF_NONE}
        </p>
      ) : (
        <WorkflowContentTypesList
          contentTypes={contentTypes}
          busy={fieldsLocked || busy || toolbarBusy}
          onRemove={removeContentType}
        />
      )}
      <div
        style={{
          marginTop: "12px",
          display: "grid",
          gridTemplateColumns: "1fr auto",
          gap: "8px",
          alignItems: "end",
        }}
      >
        <div>
          <label htmlFor="wf-ct-add" style={{ display: "block", marginBottom: 4 }}>
            {DEV_MSG.WF_CT_ADD_LABEL}
          </label>
          <input
            id="wf-ct-add"
            data-testid="developer-wf-ct-add-name"
            style={detailInputStyle}
            placeholder={DEV_MSG.WF_CT_NAME_PLACEHOLDER}
            value={newCtName}
            onChange={(e) => handleCtInputChange(e.target.value)}
            disabled={fieldsLocked || busy || ctLoading || toolbarBusy}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addContentType();
              }
            }}
          />
        </div>
        <button
          type="button"
          data-testid="developer-wf-ct-add"
          disabled={!canAddContentType}
          onClick={addContentType}
          style={{
            ...detailSmallBtnStyle,
            padding: "8px 12px",
            cursor: !canAddContentType ? "not-allowed" : "pointer",
          }}
        >
          {DEV_MSG.CT_ASSOC_ADD}
        </button>
      </div>
      <div style={{ marginTop: "12px" }}>
        <button
          type="button"
          data-testid="developer-wf-ct-save"
          disabled={saveDisabled}
          onClick={() => void saveContentTypes()}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {busy ? DEV_MSG.WF_CT_SAVING : DEV_MSG.WF_CT_SAVE}
        </button>
      </div>
    </section>
  );
}
