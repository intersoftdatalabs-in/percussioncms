/*
 * Copyright (c) 2026 Intersoft Data Labs, Inc.
 */

import React, { useEffect, useRef, useState } from "react";
import { deleteWorkflow, getWorkflowDetail } from "../api/developer/workflowsApi";
import type { WorkflowDef } from "../api/developer/types";
import { detailSectionGroup, errorAlert } from "./catalogStyles";
import { CatalogConfirmDialog } from "./CatalogConfirmDialog";
import { DeveloperObjectEditor, type DeveloperObjectTab } from "./DeveloperObjectEditor";
import { panelErrMsg } from "./errors";
import { DEV_MSG } from "./messages";
import {
  detailLoadErrorFallback,
  workflowDeleteErrorFallback,
} from "./workflowDetailHelpers";
import { WorkflowGeneralTabSection } from "./WorkflowGeneralTabSection";
import { WorkflowGraphView } from "./WorkflowGraphView";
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
  const [detail, setDetail] = useState<WorkflowDef | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<string>("graph");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const inflight = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError(null);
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
  }, [name]);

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

  const wfBanners = error ? (
    <div role="alert" data-testid="developer-wf-detail-error" style={errorAlert}>
      {error}
    </div>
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
          id: "general",
          label: DEV_MSG.WF_TAB_GENERAL,
          content: (
            <WorkflowGeneralTabSection
              name={name}
              detail={detail}
              inflight={inflight}
              deleteBusy={deleteBusy}
              deleteError={deleteError}
              onRequestDelete={requestDelete}
              onDefaultUpdated={handleDefaultUpdated}
              onDefaultChanged={onDefaultChanged}
              onDescriptionUpdated={handleDescriptionUpdated}
              onRenamedSuccess={handleRenamedSuccess}
            />
          ),
        },
      ]
    : [];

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
