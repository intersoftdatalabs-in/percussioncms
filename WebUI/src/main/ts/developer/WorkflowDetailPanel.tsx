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
import { useSpaBootstrap } from "../app/bootstrap/BootstrapContext";
import { isApiError } from "../api/client";
import { deleteWorkflow, getWorkflowDetail, getWorkflowGraph } from "../api/developer/workflowsApi";
import type { WorkflowDef } from "../api/developer/types";
import { objectGuidString } from "../api/displayFormatGuid";
import { catalogColors, detailSectionGroup, errorAlert } from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import {
  DeveloperLockToolbar,
  extractLockLocker,
  type DeveloperLockConflict,
  type DeveloperLockInfo,
} from "./DeveloperLockToolbar";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { ObjectAclSection } from "./ObjectAclSection";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  detailLoadErrorFallback,
  workflowDeleteErrorFallback,
} from "./workflowDetailHelpers";
import { WorkflowGeneralTabSection } from "./WorkflowGeneralTabSection";
import { WorkflowGraphView } from "./WorkflowGraphView";
import { WorkflowNotificationsSection } from "./WorkflowNotificationsSection";
import { WorkflowStepsTabSection } from "./WorkflowStepsTabSection";

function renderDetailLoading(
  detail: WorkflowDef | null,
  error: string | null,
): React.ReactNode {
  if (detail) {
    return undefined;
  }
  if (error) {
    return <></>;
  }
  return <div data-testid="developer-wf-detail-loading">{DEV_MSG.WF_DETAIL_LOADING}</div>;
}

export function WorkflowDetailPanel({
  name,
  onBack,
  onDeleted,
  onDefaultChanged,
  onRenamed,
}: {
  name: string;
  onBack: () => void;
  onDeleted?: () => void;
  onDefaultChanged?: (workflowName: string) => void;
  onRenamed?: (previousName: string, newName: string) => void;
}): React.ReactElement {
  const bootstrap = useSpaBootstrap();
  const [detail, setDetail] = useState<WorkflowDef | null>(null);
  const [heldLock, setHeldLock] = useState(false);
  const [lockInfo, setLockInfo] = useState<DeveloperLockInfo | null>(null);
  const [lockConflict, setLockConflict] = useState<DeveloperLockConflict | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [cancelToken, setCancelToken] = useState(0);
  const [descriptionDirty, setDescriptionDirty] = useState(false);
  const [ctDirty, setCtDirty] = useState(false);
  const [ctBusy, setCtBusy] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("graph");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [workflowGuid, setWorkflowGuid] = useState<string | undefined>(undefined);
  const inflight = useRef(false);
  const descriptionSaveRef = useRef<(() => Promise<void>) | null>(null);
  const ctSaveRef = useRef<(() => Promise<void>) | null>(null);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setHeldLock(false);
    setLockInfo(null);
    setLockConflict(null);
    setError(null);
    setNotice(null);
    setConfirmDeleteOpen(false);
    setDeleteError(null);

    getWorkflowDetail(name)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(panelErrMsg(err, detailLoadErrorFallback(err)));
        }
      });

    return () => {
      cancelled = true;
    };
  }, [name]);

  useEffect(() => {
    setActiveTab("graph");
    setWorkflowGuid(undefined);
    let cancelled = false;
    getWorkflowGraph(name)
      .then((g) => {
        if (!cancelled) {
          setWorkflowGuid(objectGuidString(g.guid));
        }
      })
      .catch(() => {
        if (!cancelled) {
          setWorkflowGuid(undefined);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [name]);

  const fieldsLocked = !heldLock;
  const anyDirty = descriptionDirty || ctDirty;
  const toolbarBusy = busy || deleteBusy || ctBusy;

  function handleEdit(): void {
    if (detail == null || toolbarBusy || inflight.current) {
      return;
    }
    setError(null);
    setNotice(null);
    setLockConflict(null);
    setHeldLock(true);
    setLockInfo((prev) => ({
      locker: (bootstrap.userName || "").trim() || null,
      lockAcquiredTime: new Date().toISOString(),
      lastSaveTime: prev?.lastSaveTime ?? null,
    }));
  }

  function handleCancelEdit(): void {
    if (toolbarBusy || inflight.current) {
      return;
    }
    setHeldLock(false);
    setLockConflict(null);
    setLockInfo((prev) =>
      prev?.lastSaveTime ? { lastSaveTime: prev.lastSaveTime } : null,
    );
    setCancelToken((t) => t + 1);
    setError(null);
    setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
  }

  async function handleToolbarSave(): Promise<void> {
    if (!heldLock || !anyDirty || toolbarBusy || inflight.current) {
      return;
    }
    const targetName = (detail?.workflowName || name).trim();
    if (!targetName) {
      setError(DEV_MSG.WF_DETAIL_NAME_MISMATCH);
      return;
    }
    inflight.current = true;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (descriptionDirty && descriptionSaveRef.current) {
        await descriptionSaveRef.current();
      }
      if (ctDirty && ctSaveRef.current) {
        await ctSaveRef.current();
      }
      const savedAt = new Date().toISOString();
      setHeldLock(false);
      setLockConflict(null);
      setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
      setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
    } catch (err: unknown) {
      if (isApiError(err) && err.status === 409) {
        setHeldLock(false);
        setLockInfo(null);
        setLockConflict({ locker: extractLockLocker(err) });
      }
      setError(panelErrMsg(err, DEV_MSG.WF_DETAIL_SAVE_ERROR));
    } finally {
      inflight.current = false;
      setBusy(false);
    }
  }

  function requestDelete(): void {
    if (inflight.current || deleteBusy) {
      return;
    }
    setDeleteError(null);
    setConfirmDeleteOpen(true);
  }

  async function handleDelete(): Promise<void> {
    if (inflight.current || deleteBusy) {
      return;
    }
    inflight.current = true;
    setDeleteBusy(true);
    setConfirmDeleteOpen(false);
    setDeleteError(null);
    try {
      await deleteWorkflow(name);
      onDeleted?.();
    } catch (err: unknown) {
      setDeleteError(panelErrMsg(err, workflowDeleteErrorFallback(err)));
    } finally {
      inflight.current = false;
      setDeleteBusy(false);
    }
  }

  function handleDefaultUpdated(resolvedName: string): void {
    setDetail((prev) =>
      prev == null
        ? prev
        : ({
            ...prev,
            workflowName: resolvedName || prev.workflowName,
            defaultWorkflow: true,
          } as WorkflowDef),
    );
  }

  function handleDescriptionUpdated(
    workflowName: string | undefined,
    description: string,
  ): void {
    setDetail((prev) =>
      prev == null
        ? prev
        : ({
            ...prev,
            workflowName: workflowName || prev.workflowName,
            workflowDescription: description,
          } as WorkflowDef),
    );
  }

  function handleRenamedSuccess(previousName: string, renamed: string): void {
    setDetail((prev) =>
      prev == null
        ? prev
        : ({
            ...prev,
            workflowName: renamed,
          } as WorkflowDef),
    );
    onRenamed?.(previousName, renamed);
  }

  const steps =
    detail != null && Array.isArray(detail.workflowSteps) ? detail.workflowSteps : [];

  const wfBanners =
    error || notice ? (
      <>
        {error ? (
          <div role="alert" data-testid="developer-wf-detail-error" style={errorAlert}>
            {error}
          </div>
        ) : null}
        {notice ? (
          <div
            role="status"
            aria-live="polite"
            data-testid="developer-wf-detail-notice"
            style={{ color: catalogColors.accent }}
          >
            {notice}
          </div>
        ) : null}
      </>
    ) : null;

  const wfTabs: DeveloperObjectTab[] = detail
    ? [
        {
          id: "steps",
          label: DEV_MSG.WF_TAB_STEPS,
          count: steps.length,
          content: (
            <WorkflowStepsTabSection
              name={name}
              detailName={(detail.workflowName || name).trim()}
              defaultWorkflow={detail.defaultWorkflow === true}
              steps={steps}
              fieldsLocked={fieldsLocked}
              cancelToken={cancelToken}
              inflight={inflight}
              onDetailReloaded={setDetail}
            />
          ),
        },
        {
          id: "graph",
          label: DEV_MSG.WF_TAB_GRAPH,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <WorkflowGraphView workflowName={name} />
            </div>
          ),
        },
        {
          id: "notifications",
          label: DEV_MSG.WF_TAB_NOTIFICATIONS,
          content: (
            <div style={{ ...detailSectionGroup, padding: "16px" }}>
              <WorkflowNotificationsSection
                name={name}
                readOnly={detail.defaultWorkflow === true}
              />
            </div>
          ),
        },
        {
          id: "general",
          label: DEV_MSG.WF_TAB_GENERAL,
          content: (
            <WorkflowGeneralTabSection
              name={name}
              detail={detail}
              fieldsLocked={fieldsLocked}
              toolbarBusy={toolbarBusy}
              cancelToken={cancelToken}
              inflight={inflight}
              deleteBusy={deleteBusy}
              deleteError={deleteError}
              onRequestDelete={requestDelete}
              onDefaultUpdated={handleDefaultUpdated}
              onDefaultChanged={onDefaultChanged}
              onDescriptionUpdated={handleDescriptionUpdated}
              onRenamedSuccess={handleRenamedSuccess}
              onDescriptionDirtyChange={setDescriptionDirty}
              descriptionSaveRef={descriptionSaveRef}
              onCtDirtyChange={setCtDirty}
              onCtBusyChange={setCtBusy}
              ctSaveRef={ctSaveRef}
            />
          ),
        },
        {
          id: "security",
          label: DEV_MSG.WF_TAB_SECURITY,
          content: (
            <ObjectAclSection
              objectGuid={workflowGuid}
              objectKind="workflow"
              testIdPrefix="developer-wf-acl"
            />
          ),
        },
      ]
    : [];

  const lockToolbar = (
    <DeveloperLockToolbar
      prefix="developer-wf"
      toolbarLabel={DEV_MSG.WF_LOCK_TOOLBAR}
      locked={heldLock}
      localEditMode
      lockInfo={lockInfo}
      conflict={lockConflict}
      busy={toolbarBusy}
      dirty={anyDirty}
      canEdit={detail != null}
      onEdit={handleEdit}
      onSave={() => void handleToolbarSave()}
      onCancel={handleCancelEdit}
      onRetry={handleEdit}
    />
  );

  return (
    <DeveloperObjectEditor
      testId="developer-wf-detail"
      testIdPrefix="developer-wf"
      backLabel={DEV_MSG.WF_BACK}
      backAriaLabel={DEV_MSG.WF_BACK}
      backTestId="developer-wf-back"
      onBack={onBack}
      title={detail ? detail.workflowName || name : undefined}
      titleTestId={detail ? "developer-wf-detail-title" : undefined}
      toolbar={detail ? lockToolbar : undefined}
      banners={wfBanners}
      loading={renderDetailLoading(detail, error)}
      tabs={wfTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.WF_TABS_LABEL}
      extra={
        detail ? (
          <CatalogConfirmDialog
            open={confirmDeleteOpen}
            busy={deleteBusy}
            message={DEV_MSG.WF_DETAIL_DELETE_CONFIRM}
            onCancel={() => setConfirmDeleteOpen(false)}
            onConfirm={() => void handleDelete()}
          />
        ) : undefined
      }
    />
  );
}
