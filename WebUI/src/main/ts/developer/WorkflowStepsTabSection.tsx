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
import type { WorkflowDef, WorkflowStepSummary } from "../api/developer/types";
import {
  createWorkflowStep,
  getWorkflowDetail,
  isValidWorkflowStepName,
  parseWorkflowStepSortOrder,
  updateWorkflowStep,
  WORKFLOW_STEP_CONTENT_VALID_VALUES,
} from "../api/developer/workflowsApi";
import {
  catalogColors,
  errorAlert,
  tableHeaderRow,
  tableRow,
} from "./catalogStyles";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  detailInputStyle,
  detailPrimaryBtnStyle,
  detailSmallBtnStyle,
  parseRoleNames,
  stepSaveErrorFallback,
} from "./workflowDetailHelpers";
import { formatStepTransitionNames } from "./workflowStepTransitions";
import { WorkflowStepRoleAssignmentSection } from "./WorkflowStepRoleAssignmentSection";

function formatStepRoles(step: WorkflowStepSummary): string {
  if (!Array.isArray(step.stepRoles)) {
    return "";
  }
  return step.stepRoles
    .map((r) => r.roleName)
    .filter(Boolean)
    .join(", ");
}

function contentValidLabel(code: string | undefined): string {
  switch ((code ?? "").trim().toLowerCase()) {
    case "y":
      return DEV_MSG.WF_STEP_CV_PUBLIC;
    case "n":
      return DEV_MSG.WF_STEP_CV_DRAFT;
    case "i":
      return DEV_MSG.WF_STEP_CV_IGNORE;
    case "u":
      return DEV_MSG.WF_STEP_CV_UNPUBLISH;
    case "x":
      return DEV_MSG.WF_STEP_CV_ARCHIVE;
    default:
      return "";
  }
}

function formatStepEligibility(step: WorkflowStepSummary): string {
  const label = contentValidLabel(step.contentValidValue);
  const code = (step.contentValidValue ?? "").trim();
  if (!label) {
    return code;
  }
  return code ? `${label} (${code})` : label;
}

function formatStepPerms(step: WorkflowStepSummary): string {
  return Array.isArray(step.permissionNames) ? step.permissionNames.join(", ") : "";
}

function WorkflowStepRow({
  step,
  index,
  onEdit,
}: {
  step: WorkflowStepSummary;
  index: number;
  onEdit: (stepName: string) => void;
}): React.ReactElement {
  const roles = formatStepRoles(step);
  const perms = formatStepPerms(step);
  const transitions = formatStepTransitionNames(step);

  return (
    <tr data-testid={`developer-wf-step-row-${index}`} style={tableRow}>
      <td
        style={{ padding: "8px", fontFamily: "monospace" }}
        data-testid={`developer-wf-step-name-${index}`}
      >
        {step.stepName || "—"}
      </td>
      <td
        style={{ padding: "8px" }}
        data-testid={`developer-wf-step-desc-${index}`}
      >
        {step.description || "—"}
      </td>
      <td
        style={{ padding: "8px" }}
        data-testid={`developer-wf-step-cv-${index}`}
      >
        {formatStepEligibility(step) || "—"}
      </td>
      <td
        style={{ padding: "8px" }}
        data-testid={`developer-wf-step-sort-${index}`}
      >
        {step.sortOrder != null ? String(step.sortOrder) : "—"}
      </td>
      <td style={{ padding: "8px" }}>{perms || "—"}</td>
      <td style={{ padding: "8px" }}>{roles || "—"}</td>
      <td
        style={{ padding: "8px" }}
        data-testid={`developer-wf-step-transitions-${index}`}
      >
        {transitions || "—"}
      </td>
      <td style={{ padding: "8px" }}>
        {step.stepName ? (
          <button
            type="button"
            data-testid={`developer-wf-step-edit-${index}`}
            style={detailSmallBtnStyle}
            onClick={() => onEdit(step.stepName as string)}
          >
            {DEV_MSG.WF_STEP_EDIT}
          </button>
        ) : null}
      </td>
    </tr>
  );
}

function WorkflowStepsTable({
  steps,
  onEditStep,
}: {
  steps: WorkflowStepSummary[];
  onEditStep: (stepName: string) => void;
}): React.ReactElement {
  if (steps.length === 0) {
    return <p style={{ color: catalogColors.empty }}>{DEV_MSG.WF_NONE}</p>;
  }
  return (
    <div style={{ overflowX: "auto" }}>
      <table
        data-testid="developer-wf-steps-table"
        style={{ width: "100%", borderCollapse: "collapse", fontSize: "0.9rem" }}
      >
        <thead>
          <tr style={tableHeaderRow}>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_STEP}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_STEP_DESC}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_STEP_ELIGIBILITY}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_STEP_SORT}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_PERMS}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_ROLES}</th>
            <th style={{ padding: "8px" }}>{DEV_MSG.WF_COL_TRANSITIONS}</th>
            <th style={{ padding: "8px" }} />
          </tr>
        </thead>
        <tbody>
          {steps.map((s, i) => (
            <WorkflowStepRow
              key={`${s.stepName ?? "s"}-${i}`}
              step={s}
              index={i}
              onEdit={onEditStep}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function stepSaveButtonLabel(stepBusy: boolean, editingStep: string | null): string {
  if (stepBusy) {
    return DEV_MSG.WF_STEP_SAVING;
  }
  return editingStep ? DEV_MSG.WF_STEP_SAVE : DEV_MSG.WF_STEP_ADD;
}

function WorkflowStepEditorForm({
  steps,
  stepNameDraft,
  stepAfter,
  stepRolesDraft,
  stepDescriptionDraft,
  stepContentValidDraft,
  stepSortDraft,
  editingStep,
  fieldsLocked,
  stepBusy,
  stepError,
  stepNotice,
  onStepNameChange,
  onStepAfterChange,
  onStepRolesChange,
  onStepDescriptionChange,
  onStepContentValidChange,
  onStepSortChange,
  onSave,
}: {
  steps: WorkflowStepSummary[];
  stepNameDraft: string;
  stepAfter: string;
  stepRolesDraft: string;
  stepDescriptionDraft: string;
  stepContentValidDraft: string;
  stepSortDraft: string;
  editingStep: string | null;
  fieldsLocked: boolean;
  stepBusy: boolean;
  stepError: string | null;
  stepNotice: string | null;
  onStepNameChange: (next: string) => void;
  onStepAfterChange: (next: string) => void;
  onStepRolesChange: (next: string) => void;
  onStepDescriptionChange: (next: string) => void;
  onStepContentValidChange: (next: string) => void;
  onStepSortChange: (next: string) => void;
  onSave: () => void;
}): React.ReactElement {
  const saveDisabled = fieldsLocked || stepBusy || !stepNameDraft.trim();

  return (
    <div style={{ marginTop: "12px" }} data-testid="developer-wf-step-editor">
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem", margin: "0 0 8px" }}>
        {DEV_MSG.WF_STEP_HINT}
      </p>
      {stepError ? (
        <div
          role="alert"
          data-testid="developer-wf-step-error"
          style={{ ...errorAlert, marginBottom: "8px" }}
        >
          {stepError}
        </div>
      ) : null}
      {stepNotice ? (
        <div
          role="status"
          aria-live="polite"
          data-testid="developer-wf-step-notice"
          style={{ color: catalogColors.accent, marginBottom: "8px" }}
        >
          {stepNotice}
        </div>
      ) : null}
      <label htmlFor="wf-step-name" style={{ display: "block", marginBottom: 4 }}>
        {DEV_MSG.WF_STEP_NAME_LABEL}
      </label>
      <input
        id="wf-step-name"
        data-testid="developer-wf-step-name"
        style={detailInputStyle}
        value={stepNameDraft}
        disabled={fieldsLocked || stepBusy}
        onChange={(e) => onStepNameChange(e.target.value)}
        aria-label={DEV_MSG.WF_STEP_NAME_LABEL}
      />
      {!editingStep ? (
        <>
          <label htmlFor="wf-step-after" style={{ display: "block", margin: "8px 0 4px" }}>
            {DEV_MSG.WF_STEP_AFTER_LABEL}
          </label>
          <select
            id="wf-step-after"
            data-testid="developer-wf-step-after"
            style={detailInputStyle}
            value={stepAfter}
            disabled={fieldsLocked || stepBusy}
            onChange={(e) => onStepAfterChange(e.target.value)}
            aria-label={DEV_MSG.WF_STEP_AFTER_LABEL}
          >
            {steps.map((s, i) =>
              s.stepName ? (
                <option key={`${s.stepName}-${i}`} value={s.stepName}>
                  {s.stepName}
                </option>
              ) : null,
            )}
          </select>
        </>
      ) : null}
      <label htmlFor="wf-step-roles" style={{ display: "block", margin: "8px 0 4px" }}>
        {DEV_MSG.WF_STEP_ROLES_LABEL}
      </label>
      <input
        id="wf-step-roles"
        data-testid="developer-wf-step-roles"
        style={detailInputStyle}
        value={stepRolesDraft}
        disabled={fieldsLocked || stepBusy}
        onChange={(e) => onStepRolesChange(e.target.value)}
        aria-label={DEV_MSG.WF_STEP_ROLES_LABEL}
      />
      <label
        htmlFor="wf-step-content-valid"
        style={{ display: "block", margin: "8px 0 4px" }}
      >
        {DEV_MSG.WF_STEP_CV_LABEL}
      </label>
      <select
        id="wf-step-content-valid"
        data-testid="developer-wf-step-content-valid"
        style={detailInputStyle}
        value={stepContentValidDraft}
        disabled={fieldsLocked || stepBusy}
        onChange={(e) => onStepContentValidChange(e.target.value)}
        aria-label={DEV_MSG.WF_STEP_CV_LABEL}
      >
        {WORKFLOW_STEP_CONTENT_VALID_VALUES.map((code) => (
          <option key={code} value={code}>
            {contentValidLabel(code)}
          </option>
        ))}
      </select>
      <label htmlFor="wf-step-description" style={{ display: "block", margin: "8px 0 4px" }}>
        {DEV_MSG.WF_STEP_DESC_LABEL}
      </label>
      <input
        id="wf-step-description"
        data-testid="developer-wf-step-description"
        style={detailInputStyle}
        value={stepDescriptionDraft}
        disabled={fieldsLocked || stepBusy}
        onChange={(e) => onStepDescriptionChange(e.target.value)}
        aria-label={DEV_MSG.WF_STEP_DESC_LABEL}
      />
      <label htmlFor="wf-step-sort" style={{ display: "block", margin: "8px 0 4px" }}>
        {DEV_MSG.WF_STEP_SORT_LABEL}
      </label>
      <input
        id="wf-step-sort"
        data-testid="developer-wf-step-sort-order"
        type="number"
        min="0"
        max="2147483647"
        step="1"
        style={detailInputStyle}
        value={stepSortDraft}
        disabled={fieldsLocked || stepBusy}
        onChange={(e) => onStepSortChange(e.target.value)}
        aria-label={DEV_MSG.WF_STEP_SORT_LABEL}
      />
      <div style={{ marginTop: "8px" }}>
        <button
          type="button"
          data-testid="developer-wf-step-save"
          disabled={saveDisabled}
          onClick={onSave}
          style={{
            ...detailPrimaryBtnStyle,
            background: saveDisabled ? catalogColors.disabled : catalogColors.accent,
            cursor: saveDisabled ? "not-allowed" : "pointer",
          }}
        >
          {stepSaveButtonLabel(stepBusy, editingStep)}
        </button>
      </div>
    </div>
  );
}

export function WorkflowStepsTabSection({
  name,
  detailName,
  defaultWorkflow,
  steps,
  fieldsLocked = false,
  cancelToken = 0,
  inflight,
  onDetailReloaded,
}: {
  name: string;
  detailName: string;
  defaultWorkflow: boolean;
  steps: WorkflowStepSummary[];
  fieldsLocked?: boolean;
  cancelToken?: number;
  inflight: React.MutableRefObject<boolean>;
  onDetailReloaded: (detail: WorkflowDef) => void;
}): React.ReactElement {
  const [stepNameDraft, setStepNameDraft] = useState("");
  const [stepAfter, setStepAfter] = useState("");
  const [stepRolesDraft, setStepRolesDraft] = useState("Admin");
  const [stepDescriptionDraft, setStepDescriptionDraft] = useState("");
  const [stepContentValidDraft, setStepContentValidDraft] = useState("n");
  const [stepSortDraft, setStepSortDraft] = useState("");
  const [editingStep, setEditingStep] = useState<string | null>(null);
  const [stepBusy, setStepBusy] = useState(false);
  const [stepError, setStepError] = useState<string | null>(null);
  const [stepNotice, setStepNotice] = useState<string | null>(null);

  useEffect(() => {
    const firstStep = steps.find((s) => s.stepName)?.stepName ?? "";
    setStepNameDraft("");
    setStepAfter(firstStep);
    setStepRolesDraft("Admin");
    setStepDescriptionDraft("");
    setStepContentValidDraft("n");
    setStepSortDraft("");
    setEditingStep(null);
    setStepError(null);
    setStepNotice(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, cancelToken]);

  useEffect(() => {
    const firstStep = steps.find((s) => s.stepName)?.stepName;
    if (firstStep && !editingStep) {
      setStepAfter((prev) => prev || firstStep);
    }
  }, [steps, editingStep]);

  function beginEditStep(stepName: string): void {
    setEditingStep(stepName);
    setStepNameDraft(stepName);
    const current = steps.find((s) => s.stepName === stepName);
    setStepDescriptionDraft(
      typeof current?.description === "string" ? current.description : "",
    );
    setStepContentValidDraft(
      typeof current?.contentValidValue === "string" && current.contentValidValue.trim()
        ? current.contentValidValue.trim().toLowerCase()
        : "n",
    );
    setStepSortDraft(current?.sortOrder != null ? String(current.sortOrder) : "");
    setStepError(null);
    setStepNotice(null);
  }

  async function handleStepSave(): Promise<void> {
    if (stepBusy || inflight.current) {
      return;
    }
    const trimmed = stepNameDraft.trim();
    if (!isValidWorkflowStepName(trimmed)) {
      setStepError(DEV_MSG.WF_STEP_INVALID);
      return;
    }
    const sortOrder = parseWorkflowStepSortOrder(stepSortDraft);
    if (sortOrder === null) {
      setStepError(DEV_MSG.WF_STEP_SORT_INVALID);
      return;
    }
    inflight.current = true;
    setStepBusy(true);
    setStepError(null);
    setStepNotice(null);
    const roles = parseRoleNames(stepRolesDraft);
    const stepFields = {
      description: stepDescriptionDraft,
      contentValidValue: stepContentValidDraft,
      ...(sortOrder !== undefined ? { sortOrder } : {}),
    };
    try {
      if (editingStep) {
        await updateWorkflowStep(name, editingStep, {
          name: trimmed,
          roleNames: roles,
          ...stepFields,
        });
      } else {
        await createWorkflowStep(name, {
          name: trimmed,
          afterStep: stepAfter.trim() || undefined,
          roleNames: roles,
          ...stepFields,
        });
      }
      const reloaded = await getWorkflowDetail(name);
      onDetailReloaded(reloaded);
      setStepNotice(DEV_MSG.WF_STEP_SAVED);
      setStepNameDraft("");
      setStepDescriptionDraft("");
      setStepContentValidDraft("n");
      setStepSortDraft("");
      setEditingStep(null);
    } catch (err: unknown) {
      setStepError(panelErrMsg(err, stepSaveErrorFallback(err)));
    } finally {
      inflight.current = false;
      setStepBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
      <section data-testid="developer-wf-steps">
        <h3 style={{ fontSize: "1rem" }}>{DEV_MSG.WF_STEPS}</h3>
        <WorkflowStepsTable steps={steps} onEditStep={beginEditStep} />
        <WorkflowStepEditorForm
          steps={steps}
          stepNameDraft={stepNameDraft}
          stepAfter={stepAfter}
          stepRolesDraft={stepRolesDraft}
          stepDescriptionDraft={stepDescriptionDraft}
          stepContentValidDraft={stepContentValidDraft}
          stepSortDraft={stepSortDraft}
          editingStep={editingStep}
          fieldsLocked={fieldsLocked}
          stepBusy={stepBusy}
          stepError={stepError}
          stepNotice={stepNotice}
          onStepNameChange={(next) => {
            setStepNameDraft(next);
            if (stepError) {
              setStepError(null);
            }
          }}
          onStepAfterChange={setStepAfter}
          onStepRolesChange={setStepRolesDraft}
          onStepDescriptionChange={(next) => {
            setStepDescriptionDraft(next);
            if (stepError) {
              setStepError(null);
            }
          }}
          onStepContentValidChange={(next) => {
            setStepContentValidDraft(next);
            if (stepError) {
              setStepError(null);
            }
          }}
          onStepSortChange={(next) => {
            setStepSortDraft(next);
            if (stepError) {
              setStepError(null);
            }
          }}
          onSave={() => void handleStepSave()}
        />
      </section>

      <WorkflowStepRoleAssignmentSection
        workflowName={detailName}
        defaultWorkflow={defaultWorkflow}
      />
    </div>
  );
}
