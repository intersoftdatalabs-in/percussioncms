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
import { formatApiError, get, post, put, del } from "../../api/client";
import {
  createWorkflowStep,
  deleteWorkflowStep,
  isWorkflowStepContentValidValue,
  parseWorkflowList,
  updateWorkflowStep,
} from "../../api/developer/workflowsApi";
import { parseRoleNameList } from "../../api/jsonList";
import type { WorkflowDef } from "../../api/developer/types";
import { PATHS } from "../../api/paths";
import {
  SimpleCatalogTable,
  type SimpleCatalogRow,
} from "../../components/CatalogTable";
import { useAdminDialogs } from "../../admin/adminDialogs";
import { message } from "../../i18n/message";
import { WF_ADMIN_MSG } from "../messages";
import { WorkflowDefinition, WorkflowEditor } from "./WorkflowEditor";
import type { WorkflowStep } from "./WorkflowStepList";

/**
 * Normalize one step row (PSUiWorkflowStep or legacy admin shape) into the
 * editor model, carrying the #8401 fields (description, contentValidValue,
 * sortOrder) so they round-trip through Admin save (#8544). A missing or
 * invalid eligibility code defaults to Draft ("n"), matching Developer's
 * editor default.
 */
export function normalizeWorkflowStep(
  s: Record<string, unknown> | null | undefined,
  index: number,
): WorkflowStep {
  const row = s ?? {};
  const roleNames = Array.isArray(row.roleNames)
    ? (row.roleNames as unknown[]).filter(
        (r): r is string => typeof r === "string" && r.length > 0,
      )
    : Array.isArray(row.stepRoles)
      ? (row.stepRoles as { roleName?: string }[])
          .map((r) => (typeof r?.roleName === "string" ? r.roleName : ""))
          .filter((n) => n.length > 0)
      : [];
  const rawCode =
    typeof row.contentValidValue === "string" ? row.contentValidValue.trim().toLowerCase() : "";
  const sortOrder =
    typeof row.sortOrder === "number" &&
    Number.isSafeInteger(row.sortOrder) &&
    row.sortOrder >= 0
      ? row.sortOrder
      : undefined;
  const name = String(row.name ?? row.stepName ?? "").trim();
  return {
    name,
    // Loaded steps keep their server name as identity so an editor rename
    // syncs as an in-place update (Developer peer), never create+delete.
    ...(name ? { originalName: name } : {}),
    roleNames,
    position: typeof row.position === "number" ? row.position : index,
    description: typeof row.description === "string" ? row.description : "",
    contentValidValue: isWorkflowStepContentValidValue(rawCode) ? rawCode : "n",
    ...(sortOrder !== undefined ? { sortOrder } : {}),
  };
}

function normalizedRoleKey(roleNames: string[] | undefined): string {
  return (roleNames ?? [])
    .map((r) => r.trim().toLowerCase())
    .filter((r) => r.length > 0)
    .sort()
    .join("\n");
}

/**
 * True when any Admin-editable step field differs between the loaded step
 * and its edited counterpart. Only these payload fields count — list
 * position is not sent on update — so a metadata-only workflow save plans
 * no step writes at all. That matters: the per-step update endpoint
 * replaces a step's role-transition configuration, so rewriting unchanged
 * steps would destroy Reject/custom transitions (#8544 Erlang BLOCK).
 */
export function isWorkflowStepChanged(original: WorkflowStep, updated: WorkflowStep): boolean {
  if (original.name.trim() !== updated.name.trim()) {
    return true;
  }
  if (normalizedRoleKey(original.roleNames) !== normalizedRoleKey(updated.roleNames)) {
    return true;
  }
  if ((original.description ?? "") !== (updated.description ?? "")) {
    return true;
  }
  const originalCv = (original.contentValidValue ?? "n").trim().toLowerCase();
  const updatedCv = (updated.contentValidValue ?? "n").trim().toLowerCase();
  if (originalCv !== updatedCv) {
    return true;
  }
  return original.sortOrder !== updated.sortOrder;
}

/**
 * Diff the editor's step list against the originally loaded list into
 * per-step writes for the #8401 step endpoints. Steps match by their loaded
 * identity (`originalName`, falling back to name; case-insensitive), so a
 * rename stays an in-place update under the original name — the Developer
 * peer behavior — instead of create+delete, whose delete rejects connected
 * steps with 409 after the duplicate create has already persisted.
 * Matched steps are only planned as updates when an editable field actually
 * changed. Creates carry the preceding list step as `afterStep` so
 * insertion order follows the editor order. When the loaded identity has
 * no match — e.g. a partial-save retry whose baseline already advanced to
 * the persisted name while the editor step still carries the pre-rename
 * `originalName` — matching falls back to the step's current name, so an
 * already-persisted create/rename is recognized (and, its fields being
 * unchanged, not rewritten) instead of replayed into a duplicate/not-found
 * rejection (#8544 re-review BLOCK).
 */
export function planWorkflowStepSync(
  original: WorkflowStep[],
  updated: WorkflowStep[],
): {
  creates: { step: WorkflowStep; afterStep?: string }[];
  updates: { originalName: string; step: WorkflowStep }[];
  deletes: string[];
} {
  const unmatched = [...original];
  const creates: { step: WorkflowStep; afterStep?: string }[] = [];
  const updates: { originalName: string; step: WorkflowStep }[] = [];
  updated.forEach((step, i) => {
    const identity = (step.originalName ?? step.name).trim().toLowerCase();
    let matchIndex = identity
      ? unmatched.findIndex((s) => s.name.trim().toLowerCase() === identity)
      : -1;
    if (matchIndex < 0) {
      const currentName = step.name.trim().toLowerCase();
      matchIndex = currentName
        ? unmatched.findIndex((s) => s.name.trim().toLowerCase() === currentName)
        : -1;
    }
    if (matchIndex >= 0) {
      const [existing] = unmatched.splice(matchIndex, 1);
      if (isWorkflowStepChanged(existing, step)) {
        updates.push({ originalName: existing.name, step });
      }
    } else {
      const afterStep = i > 0 ? updated[i - 1].name : undefined;
      creates.push(afterStep ? { step, afterStep } : { step });
    }
  });
  const deletes = unmatched.map((s) => s.name);
  return { creates, updates, deletes };
}

/** One step write that the server has accepted, in sync order. */
export type PersistedStepWrite =
  | { kind: "update"; originalName: string; step: WorkflowStep }
  | { kind: "create"; step: WorkflowStep }
  | { kind: "delete"; name: string };

/**
 * Advance a persisted-step baseline by one accepted write: an update lands
 * under its new name with `originalName` reset to that name, a create joins
 * the baseline under its own name, a delete leaves it. Used after every
 * successful write so a mid-sync failure leaves the baseline describing
 * exactly what the server holds (#8544 re-review BLOCK).
 */
export function applyPersistedStepWrite(
  baseline: WorkflowStep[],
  write: PersistedStepWrite,
): WorkflowStep[] {
  if (write.kind === "delete") {
    const key = write.name.trim().toLowerCase();
    return baseline.filter((s) => s.name.trim().toLowerCase() !== key);
  }
  if (write.kind === "create") {
    const key = write.step.name.trim().toLowerCase();
    if (baseline.some((s) => s.name.trim().toLowerCase() === key)) {
      return baseline;
    }
    return [...baseline, { ...write.step, originalName: write.step.name }];
  }
  const key = write.originalName.trim().toLowerCase();
  return baseline.map((s) =>
    s.name.trim().toLowerCase() === key
      ? { ...write.step, position: s.position, originalName: write.step.name }
      : s,
  );
}

/**
 * Persist the step sync plan through the per-step endpoints (same backend
 * Developer's WorkflowStepsTabSection uses). Updates and creates run first
 * (creates may anchor on updated steps); deletes run last. `onPersisted`
 * fires immediately after each accepted write — before the next write is
 * attempted — so the caller can advance its persisted baseline write by
 * write and a mid-sync failure never leaves it stale.
 */
export async function syncWorkflowSteps(
  workflowName: string,
  plan: ReturnType<typeof planWorkflowStepSync>,
  onPersisted?: (write: PersistedStepWrite) => void,
): Promise<void> {
  for (const { originalName, step } of plan.updates) {
    await updateWorkflowStep(workflowName, originalName, {
      name: step.name,
      roleNames: step.roleNames,
      description: step.description ?? "",
      contentValidValue: step.contentValidValue ?? "n",
      ...(step.sortOrder !== undefined ? { sortOrder: step.sortOrder } : {}),
    });
    onPersisted?.({ kind: "update", originalName, step });
  }
  for (const { step, afterStep } of plan.creates) {
    await createWorkflowStep(workflowName, {
      name: step.name,
      ...(afterStep ? { afterStep } : {}),
      roleNames: step.roleNames,
      description: step.description ?? "",
      contentValidValue: step.contentValidValue ?? "n",
      ...(step.sortOrder !== undefined ? { sortOrder: step.sortOrder } : {}),
    });
    onPersisted?.({ kind: "create", step });
  }
  for (const name of plan.deletes) {
    await deleteWorkflowStep(workflowName, name);
    onPersisted?.({ kind: "delete", name });
  }
}

/**
 * PSUiWorkflow wire shape for the workflowmanagement create/update endpoints:
 * the JAXB provider expects the {@code Workflow} root wrapper (legacy
 * PercWorkflowService sends the same shape) and the whole-workflow body
 * carries no steps — steps persist via {@link syncWorkflowSteps}.
 */
export function toWorkflowWirePayload(
  wf: WorkflowDefinition,
  previousWorkflowName: string,
): Record<string, unknown> {
  return {
    Workflow: {
      workflowName: wf.name,
      previousWorkflowName,
      previousStepName: "",
      workflowDescription: "",
      defaultWorkflow: wf.isDefault,
      stagingRoleNames: wf.stagingRoleId ?? "",
    },
  };
}

/**
 * Map a workflowmanagement row (PSUiWorkflow / WorkflowDef, or legacy admin shape)
 * into the WorkflowSection editor model.
 */
export function toWorkflowDefinition(
  item: WorkflowDef | Record<string, unknown> | null | undefined,
): WorkflowDefinition {
  if (item == null || typeof item !== "object") {
    return { name: "", isDefault: false, steps: [] };
  }
  const o = item as Record<string, unknown>;
  const name = String(o.name ?? o.workflowName ?? "").trim();
  const isDefault = Boolean(o.isDefault ?? o.defaultWorkflow ?? false);
  const stagingRaw = o.stagingRoleId ?? o.stagingRoleNames;
  const stagingRoleId =
    typeof stagingRaw === "string" && stagingRaw.trim().length > 0
      ? stagingRaw
      : undefined;

  let steps: WorkflowStep[] = [];
  if (Array.isArray(o.steps)) {
    steps = (o.steps as Record<string, unknown>[]).map((s, i) => normalizeWorkflowStep(s, i));
  } else if (Array.isArray(o.workflowSteps)) {
    steps = (o.workflowSteps as Record<string, unknown>[]).map((s, i) =>
      normalizeWorkflowStep(s, i),
    );
  }

  return { name, isDefault, stagingRoleId, steps };
}

export const WorkflowSection: React.FC = () => {
  const [workflows, setWorkflows] = useState<WorkflowDefinition[]>([]);
  const [availableRoles, setAvailableRoles] = useState<string[]>([]);
  const [selectedWorkflow, setSelectedWorkflow] = useState<WorkflowDefinition | null>(null);
  // Mirror of the persisted baseline for use inside the async save flow,
  // where React state may not yet have re-rendered between writes. The
  // baseline advances after every accepted write (see handleSave), so a
  // retry after a mid-sync failure replans only un-persisted operations.
  const selectedWorkflowRef = useRef<WorkflowDefinition | null>(null);
  const setPersistedBaseline = (wf: WorkflowDefinition | null) => {
    selectedWorkflowRef.current = wf;
    setSelectedWorkflow(wf);
  };
  const [isEditing, setIsEditing] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const dialogs = useAdminDialogs("workflow-confirm");

  const loadData = async () => {
    setIsLoading(true);
    setError(null);
    try {
      // Role names for the workflow editor come from user/roles (GET), not
      // role/find. POST role/find expects PSStringWrapper root "psstring"
      // ({ psstring: { value } }); a bare { name: "" } body fails Jackson with
      // "Root name ('name') does not match expected ('psstring')" (#2701).
      //
      // Workflow metadata is often a Jackson root wrapper ({ Workflow: [...] }),
      // not a bare array — parseWorkflowList unwraps before map (#2959).
      const [wfPayload, rolesRes] = await Promise.all([
        get<unknown>(PATHS.WORKFLOW_METADATA),
        get<unknown>(PATHS.USER_ROLES).catch(() => null),
      ]);
      const parsed = parseWorkflowList(wfPayload);
      const list = Array.isArray(parsed)
        ? parsed.map((row) => toWorkflowDefinition(row))
        : [];
      setWorkflows(list);
      setAvailableRoles(parseRoleNameList(rolesRes));
    } catch {
      setWorkflows([]);
      setError(message(WF_ADMIN_MSG.ERROR_GENERIC));
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreate = () => {
    setPersistedBaseline(null);
    setIsEditing(true);
  };

  const handleEdit = async (wf: WorkflowDefinition) => {
    // The metadata list carries no steps (getWorkflowMetadataList returns
    // name/default/staging only); load the full workflow so existing steps
    // and their #8401 fields show in the editor (#8544).
    let detail: WorkflowDefinition = wf;
    try {
      const payload = await get<unknown>(
        `${PATHS.WORKFLOWS}${encodeURIComponent(wf.name)}`,
      );
      let node: unknown = payload;
      while (
        node != null &&
        typeof node === "object" &&
        !Array.isArray(node) &&
        node instanceof Object &&
        "Workflow" in (node as Record<string, unknown>) &&
        (node as Record<string, unknown>).Workflow != null &&
        typeof (node as Record<string, unknown>).Workflow === "object" &&
        !Array.isArray((node as Record<string, unknown>).Workflow)
      ) {
        node = (node as Record<string, unknown>).Workflow;
      }
      if (node != null && typeof node === "object" && !Array.isArray(node)) {
        const mapped = toWorkflowDefinition(node as Record<string, unknown>);
        if (mapped.name) {
          detail = mapped;
        }
      }
    } catch {
      // Fall back to the list row (no steps) rather than blocking the editor.
    }
    setPersistedBaseline(detail);
    setIsEditing(true);
  };

  const handleDelete = async (wf: WorkflowDefinition) => {
    if (wf.isDefault) {
      setError(message(WF_ADMIN_MSG.CANNOT_DELETE_DEFAULT));
      return;
    }
    if (!(await dialogs.confirm(message(WF_ADMIN_MSG.CONFIRM_DELETE_WORKFLOW, [wf.name])))) return;

    setError(null);
    try {
      await del(`${PATHS.WORKFLOWS}${encodeURIComponent(wf.name)}`);
      await loadData();
    } catch (err: unknown) {
      // US1-AC6/FR-019: surface the server's in-flight/system-workflow 409
      // explanation instead of a generic failure (ApiError is a plain object).
      setError(formatApiError(err, message(WF_ADMIN_MSG.DELETE_FAILED)));
    }
  };

  const handleSave = async (wf: WorkflowDefinition) => {
    // The baseline tracks exactly what the server has persisted and is
    // advanced after EVERY accepted write (workflow POST/PUT, then each
    // step write via syncWorkflowSteps' onPersisted) BEFORE the next write
    // is attempted. A mid-sync failure therefore leaves the baseline at the
    // persisted state — created steps present, renamed steps under their
    // new names, a formerly-new workflow identified — so the retry plan
    // contains only not-yet-persisted operations instead of replaying
    // persisted creates/renames/the workflow POST into duplicate/not-found
    // rejections (Developer peer reloads its detail after each write;
    // #8544 re-review BLOCK). Only this snapshot moves: the editor keeps
    // its own form state, so unsaved edits survive a baseline advance.
    let baseline = selectedWorkflowRef.current;
    setError(null);
    try {
      // PSUiWorkflow wire shape ({Workflow:{...}} root wrapper) — the legacy
      // editor shape ({name,isDefault,...}) bound to nothing, so saves never
      // persisted (#8544).
      const payload = toWorkflowWirePayload(wf, baseline?.name ?? wf.name);
      if (baseline) {
        await put(`${PATHS.WORKFLOWS}${encodeURIComponent(wf.name)}`, payload);
        baseline = {
          ...baseline,
          name: wf.name,
          isDefault: wf.isDefault,
          stagingRoleId: wf.stagingRoleId,
        };
        setPersistedBaseline(baseline);
      } else {
        await post(`${PATHS.WORKFLOWS}${encodeURIComponent(wf.name)}`, payload);
        baseline = {
          name: wf.name,
          isDefault: wf.isDefault,
          stagingRoleId: wf.stagingRoleId,
          steps: [],
        };
        setPersistedBaseline(baseline);
      }
      // Step fields (incl. #8401 description/contentValidValue/sortOrder)
      // persist through the per-step endpoints, as in Developer.
      const plan = planWorkflowStepSync(baseline.steps, wf.steps);
      if (plan.creates.length > 0 || plan.updates.length > 0 || plan.deletes.length > 0) {
        await syncWorkflowSteps(wf.name, plan, (write) => {
          if (!baseline) return;
          baseline = { ...baseline, steps: applyPersistedStepWrite(baseline.steps, write) };
          setPersistedBaseline(baseline);
        });
      }
      setIsEditing(false);
      await loadData();
    } catch {
      setError(message(WF_ADMIN_MSG.SAVE_FAILED));
    }
  };

  if (isLoading) {
    return <div style={{ padding: "24px" }}>{message(WF_ADMIN_MSG.LOADING)}</div>;
  }

  if (isEditing) {
    return (
      <>
        {error && (
          <div
            role="alert"
            data-testid="workflow-error"
            style={{ color: "#d9534f", marginBottom: "16px", padding: "12px", background: "#fdf7f7" }}
          >
            {error}
          </div>
        )}
        <WorkflowEditor
          workflow={selectedWorkflow}
          availableRoles={availableRoles}
          onSave={handleSave}
          onCancel={() => {
            setError(null);
            setIsEditing(false);
          }}
        />
        {dialogs.element}
      </>
    );
  }

  return (
    <div className="perc-workflow-section" data-testid="perc-workflow-section">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: "16px" }}>
        <h3>{message(WF_ADMIN_MSG.WORKFLOWS_TITLE)}</h3>
        <button
          type="button"
          className="perc-button-primary"
          onClick={handleCreate}
          data-testid="create-workflow-button"
        >
          {message(WF_ADMIN_MSG.CREATE_WORKFLOW)}
        </button>
      </div>

      {error && (
        <div role="alert" data-testid="workflow-error" style={{ color: "#d9534f", marginBottom: "16px", padding: "12px", background: "#fdf7f7" }}>
          {error}
        </div>
      )}

      <SimpleCatalogTable
        tableTestId="perc-workflow-table"
        tableClassName="perc-table"
        rowTestId="workflow-row"
        columns={[
          message(WF_ADMIN_MSG.WORKFLOW_NAME),
          message(WF_ADMIN_MSG.IS_DEFAULT),
          message(WF_ADMIN_MSG.STAGING_ROLE),
          { label: message(WF_ADMIN_MSG.TABLE_ACTIONS), style: { textAlign: "right" } },
        ]}
        rows={
          workflows.length === 0
            ? [
                {
                  key: "empty",
                  testId: null,
                  cells: [
                    {
                      content: message(WF_ADMIN_MSG.NO_WORKFLOWS_FOUND),
                      colSpan: 4,
                      style: { padding: "16px", textAlign: "center", color: "#666" },
                    },
                  ],
                } satisfies SimpleCatalogRow,
              ]
            : workflows.map(
                (wf): SimpleCatalogRow => ({
                  key: wf.name,
                  testId: `workflow-row-${wf.name}`,
                  cells: [
                    { content: wf.name, style: { fontWeight: 600 } },
                    wf.isDefault ? (
                      <span style={{ background: "#5cb85c", color: "#fff", padding: "2px 8px", borderRadius: "10px", fontSize: "12px" }}>
                        {message(WF_ADMIN_MSG.IS_DEFAULT)}
                      </span>
                    ) : (
                      "-"
                    ),
                    wf.stagingRoleId || <em>{message(WF_ADMIN_MSG.NONE)}</em>,
                    {
                      content: (
                        <>
                          <button
                            type="button"
                            onClick={() => handleEdit(wf)}
                            style={{ marginRight: "8px" }}
                            data-testid={`edit-wf-${wf.name}`}
                          >
                            {message(WF_ADMIN_MSG.EDIT)}
                          </button>
                          <button
                            type="button"
                            disabled={wf.isDefault}
                            onClick={() => handleDelete(wf)}
                            style={{ color: wf.isDefault ? "#ccc" : "#d9534f" }}
                            data-testid={`delete-wf-${wf.name}`}
                          >
                            {message(WF_ADMIN_MSG.DELETE)}
                          </button>
                        </>
                      ),
                      style: { textAlign: "right" },
                    },
                  ],
                }),
              )
        }
      />
      {dialogs.element}
    </div>
  );
};
