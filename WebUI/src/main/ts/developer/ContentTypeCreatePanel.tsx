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
import { listCommunities } from "../api/developer/assemblyApi";
import {
  createContentType,
  isContentTypeCreateReady,
  normalizeContentTypeName,
  type ContentTypeCreateBody,
} from "../api/developer/contentTypesApi";
import { listWorkflows } from "../api/developer/workflowsApi";
import type { ContentTypeDetail } from "../api/developer/types";
import { catalogColors, errorAlert } from "./catalogStyles";
import {
  DeveloperCreateWizardShell,
  type DeveloperCreateWizardStep,
} from "./DeveloperCreateWizardShell";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";

const fieldStyle: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "4px",
  marginBottom: "12px",
};

const inputStyle: React.CSSProperties = {
  padding: "8px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
};

function createErrorFallback(err: unknown): string {
  if (isApiError(err)) {
    if (err.status === 409) {
      return DEV_MSG.CT_DUPLICATE;
    }
    if (err.status === 400) {
      return DEV_MSG.CT_INVALID_NAME;
    }
    if (err.status === 403) {
      return DEV_MSG.CT_FORBIDDEN;
    }
  }
  return DEV_MSG.CT_CREATE_ERROR;
}

/**
 * CD-01 create chrome: POST /services/contenttypes (name required; unique, no spaces).
 * Steps: identity → details → optional Communities & Workflows (#8348; workflows persist on
 * create, communities are reference-only — visibility is ACL-owned, CD-19).
 */
export function ContentTypeCreatePanel({
  onBack,
  onCreated,
}: {
  onBack: () => void;
  onCreated?: (detail: ContentTypeDetail) => void;
}): React.ReactElement {
  const [name, setName] = useState("");
  const [label, setLabel] = useState("");
  const [description, setDescription] = useState("");
  const [enabled, setEnabled] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const inflight = useRef(false);

  // Optional Communities & Workflows step (#8348). Workflows are saved on create; the
  // community list is reference-only because content-type community visibility is ACL-owned
  // (CD-19), not a create-time design property.
  const [workflowNames, setWorkflowNames] = useState<string[]>([]);
  const [selectedWorkflows, setSelectedWorkflows] = useState<string[]>([]);
  const [defaultWorkflowName, setDefaultWorkflowName] = useState("");
  const [workflowsLoading, setWorkflowsLoading] = useState(true);
  const [workflowsError, setWorkflowsError] = useState(false);
  const [communityNames, setCommunityNames] = useState<string[]>([]);
  const [communitiesLoading, setCommunitiesLoading] = useState(true);
  const [communitiesError, setCommunitiesError] = useState(false);

  useEffect(() => {
    let cancelled = false;
    listWorkflows()
      .then((list) => {
        if (cancelled) return;
        setWorkflowNames(
          (list || [])
            .map((w) => (typeof w.workflowName === "string" ? w.workflowName.trim() : ""))
            .filter((n) => n.length > 0),
        );
      })
      .catch(() => {
        if (!cancelled) setWorkflowsError(true);
      })
      .finally(() => {
        if (!cancelled) setWorkflowsLoading(false);
      });
    listCommunities()
      .then((list) => {
        if (cancelled) return;
        setCommunityNames(
          (list || [])
            .map((c) => (typeof c.name === "string" ? c.name.trim() : ""))
            .filter((n) => n.length > 0),
        );
      })
      .catch(() => {
        if (!cancelled) setCommunitiesError(true);
      })
      .finally(() => {
        if (!cancelled) setCommunitiesLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const canSave = !busy && isContentTypeCreateReady({ name });

  function writeBody(): ContentTypeCreateBody {
    const body: ContentTypeCreateBody = {
      name: normalizeContentTypeName(name),
      enabled,
    };
    const trimmedLabel = label.trim();
    if (trimmedLabel) {
      body.label = trimmedLabel;
    }
    if (description.trim()) {
      body.description = description;
    }
    if (selectedWorkflows.length > 0) {
      body.allowedWorkflows = selectedWorkflows.map((n) => ({ name: n, label: n }));
      const defName = selectedWorkflows.includes(defaultWorkflowName)
        ? defaultWorkflowName
        : selectedWorkflows[0];
      body.defaultWorkflow = { name: defName, label: defName };
    }
    return body;
  }

  function toggleWorkflow(name: string, checked: boolean) {
    const next = checked
      ? [...selectedWorkflows, name]
      : selectedWorkflows.filter((n) => n !== name);
    setSelectedWorkflows(next);
    // Keep the default radio in sync with the payload: checking the first workflow
    // makes it default; unchecking the default promotes the first remaining pick.
    if (checked && !next.includes(defaultWorkflowName)) {
      setDefaultWorkflowName(name);
    } else if (!checked && defaultWorkflowName === name) {
      setDefaultWorkflowName(next[0] || "");
    }
  }

  async function handleCreate(): Promise<void> {
    if (!canSave || inflight.current) {
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await createContentType(writeBody());
      setNotice(DEV_MSG.CT_CREATED);
      onCreated?.(saved);
    } catch (err: unknown) {
      setError(panelErrMsg(err, createErrorFallback(err)));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  return (
    <div data-testid="developer-ct-create">
      <DeveloperCreateWizardShell
        testIdPrefix="developer-ct-create"
        title={DEV_MSG.CT_NEW}
        titleTestId="developer-ct-create-title"
        exitLabel={DEV_MSG.CT_BACK}
        exitTestId="developer-ct-create-back"
        exitAriaLabel={DEV_MSG.CT_BACK}
        onExit={onBack}
        steps={CT_CREATE_STEPS}
        stepIndex={step}
        onStepChange={setStep}
        canAdvance={canSave}
        busy={busy}
        alerts={
          <>
            {error ? (
              <div
                role="alert"
                data-testid="developer-ct-create-error"
                style={errorAlert}
              >
                {error}
              </div>
            ) : null}

            {notice ? (
              <div
                data-testid="developer-ct-create-notice"
                style={{ color: "#276749" }}
              >
                {notice}
              </div>
            ) : null}
          </>
        }
      >
        {step === 0 ? (
          <>
            <div style={fieldStyle}>
              <label htmlFor="ct-create-name">{DEV_MSG.CT_FORM_NAME}</label>
              <input
                id="ct-create-name"
                data-testid="developer-ct-create-name"
                style={{ ...inputStyle, fontFamily: "monospace" }}
                value={name}
                disabled={busy}
                onChange={(e) => setName(e.target.value)}
                autoComplete="off"
              />
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.CT_NAME_HINT}
              </span>
            </div>
            <div style={fieldStyle}>
              <label htmlFor="ct-create-label">{DEV_MSG.CT_FORM_LABEL}</label>
              <input
                id="ct-create-label"
                data-testid="developer-ct-create-label"
                style={inputStyle}
                value={label}
                disabled={busy}
                onChange={(e) => setLabel(e.target.value)}
              />
            </div>
          </>
        ) : step === 1 ? (
          <>
            <div style={fieldStyle}>
              <label htmlFor="ct-create-desc">
                {DEV_MSG.CT_FORM_DESCRIPTION}
              </label>
              <input
                id="ct-create-desc"
                data-testid="developer-ct-create-description"
                style={inputStyle}
                value={description}
                disabled={busy}
                onChange={(e) => setDescription(e.target.value)}
              />
            </div>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: "8px",
                marginBottom: "12px",
              }}
            >
              <input
                id="ct-create-enabled"
                type="checkbox"
                data-testid="developer-ct-create-enabled"
                checked={enabled}
                disabled={busy}
                onChange={(e) => setEnabled(e.target.checked)}
              />
              <label htmlFor="ct-create-enabled">
                {DEV_MSG.CT_FORM_ENABLED}
              </label>
            </div>
          </>
        ) : (
          <>
            <div style={fieldStyle}>
              <span style={{ fontWeight: 600 }}>{DEV_MSG.CT_WIZ_WORKFLOWS}</span>
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.CT_WIZ_WORKFLOWS_HINT}
              </span>
              {workflowsLoading ? (
                <p data-testid="developer-ct-create-workflows-loading">
                  {DEV_MSG.CT_WIZ_WORKFLOWS_LOADING}
                </p>
              ) : workflowsError ? (
                <p
                  data-testid="developer-ct-create-workflows-error"
                  style={{ color: catalogColors.error }}
                >
                  {DEV_MSG.CT_WIZ_WORKFLOWS_ERROR}
                </p>
              ) : workflowNames.length === 0 ? (
                <p data-testid="developer-ct-create-workflows-empty">
                  {DEV_MSG.CT_WIZ_WORKFLOWS_EMPTY}
                </p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {workflowNames.map((wfName, i) => {
                    const selected = selectedWorkflows.includes(wfName);
                    return (
                      <li
                        key={`ct-create-wf-${i}`}
                        data-testid={`developer-ct-create-workflow-${i}`}
                        data-workflow-name={wfName}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: "8px",
                          padding: "4px 0",
                        }}
                      >
                        <input
                          id={`ct-create-wf-${i}`}
                          type="checkbox"
                          data-testid={`developer-ct-create-workflow-select-${i}`}
                          checked={selected}
                          disabled={busy}
                          onChange={(e) => toggleWorkflow(wfName, e.target.checked)}
                        />
                        <label htmlFor={`ct-create-wf-${i}`}>{wfName}</label>
                        <label
                          style={{
                            display: "inline-flex",
                            alignItems: "center",
                            gap: "4px",
                            color: catalogColors.muted,
                            fontSize: "0.85rem",
                          }}
                        >
                          <input
                            type="radio"
                            name="ct-create-default-workflow"
                            data-testid={`developer-ct-create-workflow-default-${i}`}
                            checked={selected && defaultWorkflowName === wfName}
                            disabled={busy || !selected}
                            onChange={() => setDefaultWorkflowName(wfName)}
                          />
                          {DEV_MSG.CT_WIZ_DEFAULT_WORKFLOW}
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
            <div style={fieldStyle}>
              <span style={{ fontWeight: 600 }}>{DEV_MSG.CT_WIZ_COMMUNITIES}</span>
              <span style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
                {DEV_MSG.CT_WIZ_COMMUNITIES_HINT}
              </span>
              {communitiesLoading ? (
                <p data-testid="developer-ct-create-communities-loading">
                  {DEV_MSG.CT_WIZ_COMMUNITIES_LOADING}
                </p>
              ) : communitiesError ? (
                <p
                  data-testid="developer-ct-create-communities-error"
                  style={{ color: catalogColors.error }}
                >
                  {DEV_MSG.CT_WIZ_COMMUNITIES_ERROR}
                </p>
              ) : communityNames.length === 0 ? (
                <p data-testid="developer-ct-create-communities-empty">
                  {DEV_MSG.CT_WIZ_COMMUNITIES_EMPTY}
                </p>
              ) : (
                <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
                  {communityNames.map((cName, i) => (
                    <li
                      key={`ct-create-community-${i}`}
                      data-testid={`developer-ct-create-community-${i}`}
                    >
                      {cName}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div
              style={{
                display: "flex",
                gap: "8px",
                flexWrap: "wrap",
                marginBottom: "16px",
              }}
            >
              <button
                type="button"
                data-testid="developer-ct-create-save"
                aria-label={DEV_MSG.CT_CREATE_SAVE}
                disabled={!canSave}
                onClick={() => void handleCreate()}
                style={{
                  padding: "8px 16px",
                  background: canSave
                    ? catalogColors.accent
                    : catalogColors.disabled,
                  color: "#fff",
                  border: "none",
                  borderRadius: "4px",
                  cursor: canSave ? "pointer" : "not-allowed",
                }}
              >
                {DEV_MSG.CT_CREATE_SAVE}
              </button>
              <button
                type="button"
                data-testid="developer-ct-create-cancel"
                disabled={busy}
                onClick={onBack}
                style={{
                  padding: "8px 16px",
                  background: "transparent",
                  border: `1px solid ${catalogColors.softBorder}`,
                  borderRadius: "4px",
                  cursor: "pointer",
                }}
              >
                {DEV_MSG.CT_CANCEL}
              </button>
            </div>
          </>
        )}
      </DeveloperCreateWizardShell>
    </div>
  );
}

const CT_CREATE_STEPS: readonly DeveloperCreateWizardStep[] = [
  { id: "identity", title: DEV_MSG.CT_WIZ_STEP_IDENTITY },
  { id: "details", title: DEV_MSG.CT_WIZ_STEP_DETAILS },
  { id: "communitiesWorkflows", title: DEV_MSG.CT_WIZ_STEP_COMMUNITIES_WORKFLOWS },
];
