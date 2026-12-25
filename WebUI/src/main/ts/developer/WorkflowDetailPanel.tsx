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
import type { Dispatch, MutableRefObject, SetStateAction } from "react";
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

type WorkflowStepList = NonNullable<WorkflowDef["workflowSteps"]>;

function stepsOf(detail: WorkflowDef | null): WorkflowStepList {
  if (detail == null) {
    return [];
  }
  if (!Array.isArray(detail.workflowSteps)) {
    return [];
  }
  return detail.workflowSteps;
}

function renderWorkflowErrorBanner(error: string | null): React.ReactNode {
  if (!error) {
    return null;
  }
  return (
    <div role="alert" data-testid="developer-wf-detail-error" style={errorAlert}>
      {error}
    </div>
  );
}

function renderWorkflowNoticeBanner(notice: string | null): React.ReactNode {
  if (!notice) {
    return null;
  }
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="developer-wf-detail-notice"
      style={{ color: catalogColors.accent }}
    >
      {notice}
    </div>
  );
}

function renderWorkflowBanners(error: string | null, notice: string | null): React.ReactNode {
  if (!error && !notice) {
    return null;
  }
  return (
    <>
      {renderWorkflowErrorBanner(error)}
      {renderWorkflowNoticeBanner(notice)}
    </>
  );
}

function resolvePanelTitle(detail: WorkflowDef | null, name: string): string | undefined {
  if (detail == null) {
    return undefined;
  }
  return detail.workflowName || name;
}

function resolvePanelTitleTestId(detail: WorkflowDef | null): string | undefined {
  if (detail == null) {
    return undefined;
  }
  return "developer-wf-detail-title";
}

function resolveToolbarNode(
  detail: WorkflowDef | null,
  lockToolbar: React.ReactElement,
): React.ReactElement | undefined {
  if (detail == null) {
    return undefined;
  }
  return lockToolbar;
}

interface WorkflowDeleteDialogArgs {
  confirmDeleteOpen: boolean;
  deleteBusy: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

function renderDeleteConfirm(
  detail: WorkflowDef | null,
  args: WorkflowDeleteDialogArgs,
): React.ReactNode {
  if (detail == null) {
    return undefined;
  }
  return (
    <CatalogConfirmDialog
      open={args.confirmDeleteOpen}
      busy={args.deleteBusy}
      message={DEV_MSG.WF_DETAIL_DELETE_CONFIRM}
      onCancel={args.onCancel}
      onConfirm={args.onConfirm}
    />
  );
}

interface WorkflowDetailResetSetters {
  setDetail: (value: WorkflowDef | null) => void;
  setHeldLock: (value: boolean) => void;
  setLockInfo: (value: DeveloperLockInfo | null) => void;
  setLockConflict: (value: DeveloperLockConflict | null) => void;
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
  setConfirmDeleteOpen: (value: boolean) => void;
  setDeleteError: (value: string | null) => void;
}

function resetWorkflowDetailState(setters: WorkflowDetailResetSetters): void {
  setters.setDetail(null);
  setters.setHeldLock(false);
  setters.setLockInfo(null);
  setters.setLockConflict(null);
  setters.setError(null);
  setters.setNotice(null);
  setters.setConfirmDeleteOpen(false);
  setters.setDeleteError(null);
}

interface Cancellable {
  cancelled: boolean;
}

function settleWorkflowDetail(
  guard: Cancellable,
  loaded: WorkflowDef,
  setDetail: (value: WorkflowDef | null) => void,
): void {
  if (!guard.cancelled) {
    setDetail(loaded);
  }
}

function settleWorkflowDetailError(
  guard: Cancellable,
  err: unknown,
  setError: (value: string | null) => void,
): void {
  if (!guard.cancelled) {
    setError(panelErrMsg(err, detailLoadErrorFallback(err)));
  }
}

function loadWorkflowDetail(
  name: string,
  guard: Cancellable,
  setters: Pick<WorkflowDetailResetSetters, "setDetail" | "setError">,
): void {
  getWorkflowDetail(name)
    .then((loaded) => {
      settleWorkflowDetail(guard, loaded, setters.setDetail);
    })
    .catch((err: unknown) => {
      settleWorkflowDetailError(guard, err, setters.setError);
    });
}

function settleWorkflowGuid(
  guard: Cancellable,
  guid: string | undefined,
  setWorkflowGuid: (value: string | undefined) => void,
): void {
  if (!guard.cancelled) {
    setWorkflowGuid(guid);
  }
}

function loadWorkflowGuid(
  name: string,
  guard: Cancellable,
  setWorkflowGuid: (value: string | undefined) => void,
): void {
  getWorkflowGraph(name)
    .then((graph) => {
      settleWorkflowGuid(guard, objectGuidString(graph.guid), setWorkflowGuid);
    })
    .catch(() => {
      settleWorkflowGuid(guard, undefined, setWorkflowGuid);
    });
}

function lockInfoOnEdit(
  prev: DeveloperLockInfo | null,
  userName: string,
): DeveloperLockInfo {
  return {
    locker: userName.trim() || null,
    lockAcquiredTime: new Date().toISOString(),
    lastSaveTime: prev?.lastSaveTime ?? null,
  };
}

function retainLastSaveTime(prev: DeveloperLockInfo | null): DeveloperLockInfo | null {
  if (prev?.lastSaveTime) {
    return { lastSaveTime: prev.lastSaveTime };
  }
  return null;
}

interface WorkflowEditDeps {
  detail: WorkflowDef | null;
  toolbarBusy: boolean;
  inflight: { current: boolean };
}

function canBeginEdit(deps: WorkflowEditDeps): boolean {
  if (deps.detail == null) {
    return false;
  }
  if (deps.toolbarBusy) {
    return false;
  }
  return !deps.inflight.current;
}

interface WorkflowEditSetters {
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
  setLockConflict: (value: DeveloperLockConflict | null) => void;
  setHeldLock: (value: boolean) => void;
  setLockInfo: Dispatch<SetStateAction<DeveloperLockInfo | null>>;
}

function beginLocalEdit(setters: WorkflowEditSetters, userName: string): void {
  setters.setError(null);
  setters.setNotice(null);
  setters.setLockConflict(null);
  setters.setHeldLock(true);
  setters.setLockInfo((prev) => lockInfoOnEdit(prev, userName));
}

function startLocalEdit(
  deps: WorkflowEditDeps,
  setters: WorkflowEditSetters,
  userName: string,
): void {
  if (!canBeginEdit(deps)) {
    return;
  }
  beginLocalEdit(setters, userName);
}

function cancelStateBusy(deps: WorkflowEditDeps): boolean {
  if (deps.toolbarBusy) {
    return true;
  }
  return deps.inflight.current;
}

interface WorkflowCancelEditSetters {
  setHeldLock: (value: boolean) => void;
  setLockConflict: (value: DeveloperLockConflict | null) => void;
  setLockInfo: Dispatch<SetStateAction<DeveloperLockInfo | null>>;
  setCancelToken: Dispatch<SetStateAction<number>>;
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
}

function discardLocalEdit(setters: WorkflowCancelEditSetters): void {
  setters.setHeldLock(false);
  setters.setLockConflict(null);
  setters.setLockInfo((prev) => retainLastSaveTime(prev));
  setters.setCancelToken((token) => token + 1);
  setters.setError(null);
  setters.setNotice(DEV_MSG.LOCK_EDIT_DISCARDED_LOCAL);
}

function cancelLocalEdit(deps: WorkflowEditDeps, setters: WorkflowCancelEditSetters): void {
  if (cancelStateBusy(deps)) {
    return;
  }
  discardLocalEdit(setters);
}

function resolveToolbarTargetName(detail: WorkflowDef | null, name: string): string {
  if (detail?.workflowName) {
    return detail.workflowName.trim();
  }
  return name.trim();
}

function persistWorkflowSaves(args: {
  descriptionDirty: boolean;
  ctDirty: boolean;
  descriptionSaveRef: MutableRefObject<(() => Promise<void>) | null>;
  ctSaveRef: MutableRefObject<(() => Promise<void>) | null>;
}): Promise<void> {
  if (args.descriptionDirty && args.descriptionSaveRef.current) {
    return args.descriptionSaveRef.current().then(() => persistContentTypeSave(args));
  }
  return persistContentTypeSave(args);
}

function persistContentTypeSave(args: {
  ctDirty: boolean;
  ctSaveRef: MutableRefObject<(() => Promise<void>) | null>;
}): Promise<void> {
  if (args.ctDirty && args.ctSaveRef.current) {
    return args.ctSaveRef.current();
  }
  return Promise.resolve();
}

interface WorkflowSaveSetters {
  setBusy: (value: boolean) => void;
  setError: (value: string | null) => void;
  setNotice: (value: string | null) => void;
  setHeldLock: (value: boolean) => void;
  setLockConflict: (value: DeveloperLockConflict | null) => void;
  setLockInfo: Dispatch<SetStateAction<DeveloperLockInfo | null>>;
}

function applyToolbarSaveConflict(
  err: unknown,
  setters: Pick<WorkflowSaveSetters, "setHeldLock" | "setLockInfo" | "setLockConflict">,
): void {
  if (!isApiError(err)) {
    return;
  }
  if (err.status !== 409) {
    return;
  }
  setters.setHeldLock(false);
  setters.setLockInfo(null);
  setters.setLockConflict({ locker: extractLockLocker(err) });
}

function applyToolbarSaveSuccess(
  setters: Pick<WorkflowSaveSetters, "setHeldLock" | "setLockConflict" | "setLockInfo" | "setNotice">,
): void {
  const savedAt = new Date().toISOString();
  setters.setHeldLock(false);
  setters.setLockConflict(null);
  setters.setLockInfo((prev) => ({ ...(prev ?? {}), lastSaveTime: savedAt }));
  setters.setNotice(DEV_MSG.LOCK_SAVED_LOCAL);
}

interface WorkflowSaveDeps {
  name: string;
  detail: WorkflowDef | null;
  heldLock: boolean;
  anyDirty: boolean;
  toolbarBusy: boolean;
  inflight: { current: boolean };
  descriptionDirty: boolean;
  ctDirty: boolean;
  descriptionSaveRef: MutableRefObject<(() => Promise<void>) | null>;
  ctSaveRef: MutableRefObject<(() => Promise<void>) | null>;
}

function canRunToolbarSave(deps: WorkflowSaveDeps): boolean {
  if (!deps.heldLock) {
    return false;
  }
  if (!deps.anyDirty) {
    return false;
  }
  if (deps.toolbarBusy) {
    return false;
  }
  return !deps.inflight.current;
}

async function runToolbarSave(
  deps: WorkflowSaveDeps,
  setters: WorkflowSaveSetters,
): Promise<void> {
  if (!canRunToolbarSave(deps)) {
    return;
  }
  const targetName = resolveToolbarTargetName(deps.detail, deps.name);
  if (!targetName) {
    setters.setError(DEV_MSG.WF_DETAIL_NAME_MISMATCH);
    return;
  }
  deps.inflight.current = true;
  setters.setBusy(true);
  setters.setError(null);
  setters.setNotice(null);
  try {
    await persistWorkflowSaves(deps);
    applyToolbarSaveSuccess(setters);
  } catch (err: unknown) {
    applyToolbarSaveConflict(err, setters);
    setters.setError(panelErrMsg(err, DEV_MSG.WF_DETAIL_SAVE_ERROR));
  } finally {
    deps.inflight.current = false;
    setters.setBusy(false);
  }
}

interface WorkflowDeleteDeps {
  name: string;
  deleteBusy: boolean;
  inflight: { current: boolean };
  onDeleted?: () => void;
}

function canTouchDelete(deps: Pick<WorkflowDeleteDeps, "deleteBusy" | "inflight">): boolean {
  if (deps.inflight.current) {
    return false;
  }
  return !deps.deleteBusy;
}

interface WorkflowDeleteSetters {
  setDeleteError: (value: string | null) => void;
  setConfirmDeleteOpen: (value: boolean) => void;
  setDeleteBusy: (value: boolean) => void;
}

function requestWorkflowDelete(
  deps: Pick<WorkflowDeleteDeps, "deleteBusy" | "inflight">,
  setters: Pick<WorkflowDeleteSetters, "setDeleteError" | "setConfirmDeleteOpen">,
): void {
  if (!canTouchDelete(deps)) {
    return;
  }
  setters.setDeleteError(null);
  setters.setConfirmDeleteOpen(true);
}

async function confirmWorkflowDelete(
  deps: WorkflowDeleteDeps,
  setters: WorkflowDeleteSetters,
): Promise<void> {
  if (!canTouchDelete(deps)) {
    return;
  }
  deps.inflight.current = true;
  setters.setDeleteBusy(true);
  setters.setConfirmDeleteOpen(false);
  setters.setDeleteError(null);
  try {
    await deleteWorkflow(deps.name);
    deps.onDeleted?.();
  } catch (err: unknown) {
    setters.setDeleteError(panelErrMsg(err, workflowDeleteErrorFallback(err)));
  } finally {
    deps.inflight.current = false;
    setters.setDeleteBusy(false);
  }
}

type DetailUpdater = (prev: WorkflowDef | null) => WorkflowDef | null;
type DetailSetter = (update: WorkflowDef | null | DetailUpdater) => void;

function applyDefaultWorkflowUpdate(setDetail: DetailSetter, resolvedName: string): void {
  setDetail((prev) => {
    if (prev == null) {
      return prev;
    }
    return {
      ...prev,
      workflowName: resolvedName || prev.workflowName,
      defaultWorkflow: true,
    } as WorkflowDef;
  });
}

function applyDescriptionUpdate(
  setDetail: DetailSetter,
  workflowName: string | undefined,
  description: string,
): void {
  setDetail((prev) => {
    if (prev == null) {
      return prev;
    }
    return {
      ...prev,
      workflowName: workflowName || prev.workflowName,
      workflowDescription: description,
    } as WorkflowDef;
  });
}

function applyRenameSuccess(
  setDetail: DetailSetter,
  renamed: string,
  onRenamed: ((previousName: string, newName: string) => void) | undefined,
  previousName: string,
): void {
  setDetail((prev) => {
    if (prev == null) {
      return prev;
    }
    return {
      ...prev,
      workflowName: renamed,
    } as WorkflowDef;
  });
  onRenamed?.(previousName, renamed);
}

interface WorkflowStepsTabArgs {
  name: string;
  detailName: string;
  defaultWorkflow: boolean;
  steps: WorkflowStepList;
  fieldsLocked: boolean;
  cancelToken: number;
  inflight: MutableRefObject<boolean>;
  onDetailReloaded: (detail: WorkflowDef) => void;
}

function renderStepsTabContent(args: WorkflowStepsTabArgs): React.ReactNode {
  return (
    <WorkflowStepsTabSection
      name={args.name}
      detailName={args.detailName}
      defaultWorkflow={args.defaultWorkflow}
      steps={args.steps}
      fieldsLocked={args.fieldsLocked}
      cancelToken={args.cancelToken}
      inflight={args.inflight}
      onDetailReloaded={args.onDetailReloaded}
    />
  );
}

function renderGraphTabContent(name: string): React.ReactNode {
  return (
    <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <WorkflowGraphView workflowName={name} />
    </div>
  );
}

function renderNotificationsTabContent(name: string, readOnly: boolean): React.ReactNode {
  return (
    <div style={{ ...detailSectionGroup, padding: "16px" }}>
      <WorkflowNotificationsSection name={name} readOnly={readOnly} />
    </div>
  );
}

interface WorkflowGeneralTabArgs {
  name: string;
  detail: WorkflowDef;
  fieldsLocked: boolean;
  toolbarBusy: boolean;
  cancelToken: number;
  inflight: MutableRefObject<boolean>;
  deleteBusy: boolean;
  deleteError: string | null;
  onRequestDelete: () => void;
  onDefaultUpdated: (resolvedName: string) => void;
  onDefaultChanged?: (workflowName: string) => void;
  onDescriptionUpdated: (workflowName: string | undefined, description: string) => void;
  onRenamedSuccess: (previousName: string, renamed: string) => void;
  onDescriptionDirtyChange: (dirty: boolean) => void;
  descriptionSaveRef: MutableRefObject<(() => Promise<void>) | null>;
  onCtDirtyChange: (dirty: boolean) => void;
  onCtBusyChange: (busy: boolean) => void;
  ctSaveRef: MutableRefObject<(() => Promise<void>) | null>;
}

function renderGeneralTabContent(args: WorkflowGeneralTabArgs): React.ReactNode {
  return (
    <WorkflowGeneralTabSection
      name={args.name}
      detail={args.detail}
      fieldsLocked={args.fieldsLocked}
      toolbarBusy={args.toolbarBusy}
      cancelToken={args.cancelToken}
      inflight={args.inflight}
      deleteBusy={args.deleteBusy}
      deleteError={args.deleteError}
      onRequestDelete={args.onRequestDelete}
      onDefaultUpdated={args.onDefaultUpdated}
      onDefaultChanged={args.onDefaultChanged}
      onDescriptionUpdated={args.onDescriptionUpdated}
      onRenamedSuccess={args.onRenamedSuccess}
      onDescriptionDirtyChange={args.onDescriptionDirtyChange}
      descriptionSaveRef={args.descriptionSaveRef}
      onCtDirtyChange={args.onCtDirtyChange}
      onCtBusyChange={args.onCtBusyChange}
      ctSaveRef={args.ctSaveRef}
    />
  );
}

function renderSecurityTabContent(workflowGuid: string | undefined): React.ReactNode {
  return (
    <ObjectAclSection
      objectGuid={workflowGuid}
      objectKind="workflow"
      testIdPrefix="developer-wf-acl"
    />
  );
}

interface BuildWorkflowTabsArgs extends WorkflowGeneralTabArgs {
  steps: WorkflowStepList;
  workflowGuid: string | undefined;
  onDetailReloaded: (detail: WorkflowDef) => void;
}

function buildWorkflowTabs(args: BuildWorkflowTabsArgs): DeveloperObjectTab[] {
  const detailName = (args.detail.workflowName || args.name).trim();
  const packagedDefault = args.detail.defaultWorkflow === true;
  return [
    {
      id: "steps",
      label: DEV_MSG.WF_TAB_STEPS,
      count: args.steps.length,
      content: renderStepsTabContent({
        name: args.name,
        detailName,
        defaultWorkflow: packagedDefault,
        steps: args.steps,
        fieldsLocked: args.fieldsLocked,
        cancelToken: args.cancelToken,
        inflight: args.inflight,
        onDetailReloaded: args.onDetailReloaded,
      }),
    },
    {
      id: "graph",
      label: DEV_MSG.WF_TAB_GRAPH,
      content: renderGraphTabContent(args.name),
    },
    {
      id: "notifications",
      label: DEV_MSG.WF_TAB_NOTIFICATIONS,
      content: renderNotificationsTabContent(args.name, packagedDefault),
    },
    {
      id: "general",
      label: DEV_MSG.WF_TAB_GENERAL,
      content: renderGeneralTabContent(args),
    },
    {
      id: "security",
      label: DEV_MSG.WF_TAB_SECURITY,
      content: renderSecurityTabContent(args.workflowGuid),
    },
  ];
}

function buildWorkflowTabsOrEmpty(
  detail: WorkflowDef | null,
  args: Omit<BuildWorkflowTabsArgs, "detail">,
): DeveloperObjectTab[] {
  if (detail == null) {
    return [];
  }
  return buildWorkflowTabs({ ...args, detail });
}

interface WorkflowLockToolbarArgs {
  heldLock: boolean;
  lockInfo: DeveloperLockInfo | null;
  conflict: DeveloperLockConflict | null;
  toolbarBusy: boolean;
  anyDirty: boolean;
  canEdit: boolean;
  onEdit: () => void;
  onSave: () => void;
  onCancel: () => void;
  onRetry: () => void;
}

function renderWorkflowLockToolbar(args: WorkflowLockToolbarArgs): React.ReactElement {
  return (
    <DeveloperLockToolbar
      prefix="developer-wf"
      toolbarLabel={DEV_MSG.WF_LOCK_TOOLBAR}
      locked={args.heldLock}
      // #9072 audit: /services/workflows exposes no lock/unlock endpoint; PUT
      // and graph writes acquire/release the workflow design lock per request
      // (409 on conflict). Keep client-only localEditMode (test-pinned).
      localEditMode
      lockInfo={args.lockInfo}
      conflict={args.conflict}
      busy={args.toolbarBusy}
      dirty={args.anyDirty}
      canEdit={args.canEdit}
      onEdit={args.onEdit}
      onSave={args.onSave}
      onCancel={args.onCancel}
      onRetry={args.onRetry}
    />
  );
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
    const guard: Cancellable = { cancelled: false };
    resetWorkflowDetailState({
      setDetail,
      setHeldLock,
      setLockInfo,
      setLockConflict,
      setError,
      setNotice,
      setConfirmDeleteOpen,
      setDeleteError,
    });
    loadWorkflowDetail(name, guard, { setDetail, setError });
    return () => {
      guard.cancelled = true;
    };
  }, [name]);

  useEffect(() => {
    setActiveTab("graph");
    setWorkflowGuid(undefined);
    const guard: Cancellable = { cancelled: false };
    loadWorkflowGuid(name, guard, setWorkflowGuid);
    return () => {
      guard.cancelled = true;
    };
  }, [name]);

  const userName = bootstrap.userName || "";
  const fieldsLocked = !heldLock;
  const anyDirty = descriptionDirty || ctDirty;
  const toolbarBusy = busy || deleteBusy || ctBusy;
  const editDeps: WorkflowEditDeps = { detail, toolbarBusy, inflight };
  const saveDeps: WorkflowSaveDeps = {
    name,
    detail,
    heldLock,
    anyDirty,
    toolbarBusy,
    inflight,
    descriptionDirty,
    ctDirty,
    descriptionSaveRef,
    ctSaveRef,
  };
  const saveSetters: WorkflowSaveSetters = {
    setBusy,
    setError,
    setNotice,
    setHeldLock,
    setLockConflict,
    setLockInfo,
  };
  const deleteDeps: WorkflowDeleteDeps = { name, deleteBusy, inflight, onDeleted };
  const deleteSetters: WorkflowDeleteSetters = {
    setDeleteError,
    setConfirmDeleteOpen,
    setDeleteBusy,
  };
  const steps = stepsOf(detail);
  const wfBanners = renderWorkflowBanners(error, notice);
  const wfTabs = buildWorkflowTabsOrEmpty(detail, {
    name,
    steps,
    fieldsLocked,
    toolbarBusy,
    cancelToken,
    inflight,
    deleteBusy,
    deleteError,
    workflowGuid,
    onDetailReloaded: setDetail,
    onRequestDelete: () => requestWorkflowDelete(deleteDeps, deleteSetters),
    onDefaultUpdated: (resolvedName) => applyDefaultWorkflowUpdate(setDetail, resolvedName),
    onDefaultChanged,
    onDescriptionUpdated: (workflowName, description) =>
      applyDescriptionUpdate(setDetail, workflowName, description),
    onRenamedSuccess: (previousName, renamed) =>
      applyRenameSuccess(setDetail, renamed, onRenamed, previousName),
    onDescriptionDirtyChange: setDescriptionDirty,
    descriptionSaveRef,
    onCtDirtyChange: setCtDirty,
    onCtBusyChange: setCtBusy,
    ctSaveRef,
  });
  const lockToolbar = renderWorkflowLockToolbar({
    heldLock,
    lockInfo,
    conflict: lockConflict,
    toolbarBusy,
    anyDirty,
    canEdit: detail != null,
    onEdit: () => startLocalEdit(editDeps, { setError, setNotice, setLockConflict, setHeldLock, setLockInfo }, userName),
    onSave: () => void runToolbarSave(saveDeps, saveSetters),
    onCancel: () =>
      cancelLocalEdit(editDeps, {
        setHeldLock,
        setLockConflict,
        setLockInfo,
        setCancelToken,
        setError,
        setNotice,
      }),
    onRetry: () => startLocalEdit(editDeps, { setError, setNotice, setLockConflict, setHeldLock, setLockInfo }, userName),
  });

  return (
    <DeveloperObjectEditor
      testId="developer-wf-detail"
      testIdPrefix="developer-wf"
      backLabel={DEV_MSG.WF_BACK}
      backAriaLabel={DEV_MSG.WF_BACK}
      backTestId="developer-wf-back"
      onBack={onBack}
      title={resolvePanelTitle(detail, name)}
      titleTestId={resolvePanelTitleTestId(detail)}
      toolbar={resolveToolbarNode(detail, lockToolbar)}
      banners={wfBanners}
      loading={renderDetailLoading(detail, error)}
      tabs={wfTabs}
      activeTab={activeTab}
      onTabChange={setActiveTab}
      tabListLabel={DEV_MSG.WF_TABS_LABEL}
      extra={renderDeleteConfirm(detail, {
        confirmDeleteOpen,
        deleteBusy,
        onCancel: () => setConfirmDeleteOpen(false),
        onConfirm: () => void confirmWorkflowDelete(deleteDeps, deleteSetters),
      })}
    />
  );
}
