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

import type {
  PipelineFilterGroup,
  PipelineMapper,
  PipelineMapperEntry,
  PipelineSecuritySettings,
} from "../api/developer/types";
import { DEV_MSG } from "./messages";
import { clientFilterGroupError } from "./pipelineFilterGroup";
import {
  clientHooksError,
  cloneHooksDraft,
  type PipelineHookDraft,
  type PipelineHooksDraft,
} from "./pipelineHooks";
import { clientMapperRowError } from "./pipelineMapperValidation";

/**
 * Behavior-preserving helpers for the PipelineDetailPanel section handlers
 * (#8703). These extract the repeated guard / inflight / try-catch-finally /
 * IR-refresh / draft-snapshot choreography so each panel handler stays a thin
 * wrapper with identical ordering, error messages, and selection-generation
 * guards.
 */

export interface InflightFlag {
  current: boolean;
}

export interface SectionSaveSetters {
  setError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
}

export interface SectionSaveParams extends SectionSaveSetters {
  detail: unknown;
  inflight: InflightFlag;
}

export interface ResourceGateParams extends SectionSaveParams {
  resourceInput: string;
  requiredMessage: string;
}

export interface DatasourceSaveInputs {
  resource: string;
  id: string;
}

export interface WebhookHooksSaveInputs {
  resource: string;
  preUrl: string;
  postUrl: string;
}

export interface MapperGuessInputs {
  appName: string;
  resource: string;
}

/** True when the detail is loaded and no request for this section is in flight. */
export function canStartSectionSave(detail: unknown, inflight: InflightFlag): boolean {
  return Boolean(detail) && !inflight.current;
}

function gateResourceSave(params: ResourceGateParams): string | null {
  if (!canStartSectionSave(params.detail, params.inflight)) return null;
  const resource = params.resourceInput.trim();
  if (!resource) {
    params.setError(params.requiredMessage);
    params.setNotice(null);
    return null;
  }
  return resource;
}

/** Guard + required-resource check shared by the section save handlers. */
export function prepareResourceSave(params: ResourceGateParams): string | null {
  return gateResourceSave(params);
}

export function prepareDatasourceSave(
  params: ResourceGateParams & {
    dsIdInput: string;
    idMessage: string;
  },
): DatasourceSaveInputs | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  const id = params.dsIdInput.trim();
  if (!id) {
    params.setError(params.idMessage);
    params.setNotice(null);
    return null;
  }
  return { resource, id };
}

export function prepareWebhookHooksSave(
  params: ResourceGateParams & {
    preUrlInput: string;
    postUrlInput: string;
    urlMessage: string;
  },
): WebhookHooksSaveInputs | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  const preUrl = params.preUrlInput.trim();
  const postUrl = params.postUrlInput.trim();
  if (!preUrl && !postUrl) {
    params.setError(params.urlMessage);
    params.setNotice(null);
    return null;
  }
  return { resource, preUrl, postUrl };
}

export function prepareHooksSave(
  params: ResourceGateParams & { draft: PipelineHooksDraft },
): string | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  const invalid = clientHooksError(params.draft);
  if (invalid) {
    params.setError(invalid);
    params.setNotice(null);
    return null;
  }
  return resource;
}

export function prepareFilterGroupSave(
  params: ResourceGateParams & {
    group: PipelineFilterGroup;
    saveErrorMessage: string;
  },
): string | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  let invalid: string | null;
  try {
    invalid = clientFilterGroupError(params.group);
  } catch {
    // Malformed editor state must surface as an error, never a silent no-op (#8424).
    params.setError(params.saveErrorMessage);
    params.setNotice(null);
    return null;
  }
  if (invalid) {
    params.setError(invalid);
    params.setNotice(null);
    return null;
  }
  return resource;
}

export function prepareMapperSave(
  params: ResourceGateParams & { rows: PipelineMapperEntry[] },
): string | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  const invalid = clientMapperRowError(params.rows);
  if (invalid) {
    params.setError(invalid);
    params.setNotice(null);
    return null;
  }
  return resource;
}

export function prepareMapperGuess(
  params: ResourceGateParams & { appNameFallback: string },
): MapperGuessInputs | null {
  const resource = gateResourceSave(params);
  if (resource === null) return null;
  const detail = params.detail as { name?: string } | null | undefined;
  return { appName: detail?.name || params.appNameFallback, resource };
}

export function guessMapperPayload(documentFields: string[]): { documentFields?: string[] } {
  return documentFields.length > 0 ? { documentFields } : {};
}

export function mapperGuessDoneNotice(guessed: PipelineMapper | null | undefined): string {
  const count = (guessed?.mappings || []).length;
  return `${DEV_MSG.PIPE_MAPPER_GUESS_DONE} (${count})`;
}

export function prepareSecuritySaveBody(
  detail: unknown,
  inflight: InflightFlag,
  built: { body: PipelineSecuritySettings } | { error: string },
  setError: (message: string | null) => void,
  setNotice: (message: string | null) => void,
): PipelineSecuritySettings | null {
  if (!canStartSectionSave(detail, inflight)) return null;
  if ("error" in built) {
    setError(built.error);
    setNotice(null);
    return null;
  }
  return built.body;
}

/** Saved echo message wins when trimmed non-blank, else the fallback message. */
export function savedConnectionNotice(
  message: string | null | undefined,
  fallback: string,
): string {
  return message && message.trim() ? message : fallback;
}

export function datasourceSavedId(savedId: string | undefined, currentId: string): string {
  return savedId || currentId;
}

export function orUndefined(value: string): string | undefined {
  return value || undefined;
}

export function applyIfPresent<T>(value: T | null | undefined, apply: (value: T) => void): void {
  if (value) apply(value);
}

export function applyDatasourceTestOutcome(
  outcome: { connectionOk?: boolean; connectionMessage?: string | null },
  setNotice: (message: string) => void,
  setError: (message: string) => void,
  messages: { ok: string; failed: string },
): void {
  const fallback = outcome.connectionOk ? messages.ok : messages.failed;
  const message = savedConnectionNotice(outcome.connectionMessage, fallback);
  if (outcome.connectionOk) {
    setNotice(message);
  } else {
    setError(message);
  }
}

export interface HooksSnapshotPatch {
  hooksPre: PipelineHookDraft[];
  hooksPost: PipelineHookDraft[];
}

export function hooksSnapshotPatch(draft: PipelineHooksDraft): HooksSnapshotPatch {
  const snapshotDraft = cloneHooksDraft(draft);
  return { hooksPre: snapshotDraft.pre, hooksPost: snapshotDraft.post };
}

/**
 * Apply a partial draft-snapshot patch when the snapshot exists. The patch can
 * be a factory so clones (e.g. hooks or filter JSON) are only built when the
 * snapshot ref is populated, matching the pre-refactor inline guards.
 */
export function mergeDraftSnapshot<T extends object>(
  ref: { current: T | null },
  patch: Partial<T> | (() => Partial<T>),
): void {
  if (!ref.current) return;
  const resolved = typeof patch === "function" ? patch() : patch;
  ref.current = Object.assign({}, ref.current, resolved) as T;
}

function beginSectionSave(ctx: {
  inflight: InflightFlag;
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
  setNotice: (message: string | null) => void;
}): void {
  ctx.inflight.current = true;
  ctx.setBusy(true);
  ctx.setError(null);
  ctx.setNotice(null);
}

function settleSectionSave(ctx: { inflight: InflightFlag; setBusy: (busy: boolean) => void }): void {
  ctx.inflight.current = false;
  ctx.setBusy(false);
}

function notifySectionConflict(
  ctx: {
    conflict?: (err: unknown) => void;
    skipConflictWhen?: (err: unknown) => boolean;
  },
  err: unknown,
): void {
  if (!ctx.conflict) return;
  if (ctx.skipConflictWhen?.(err) === true) return;
  ctx.conflict(err);
}

export interface SectionSaveContext<T> extends SectionSaveSetters {
  gen: number;
  isCurrent: (gen: number) => boolean;
  inflight: InflightFlag;
  setBusy: (busy: boolean) => void;
  skipIrRefresh?: boolean;
  refreshIr?: () => Promise<void>;
  refreshAfterSettle?: boolean;
  persist: () => Promise<T>;
  onSaved: (saved: T) => void | Promise<void>;
  errorMessage: (err: unknown) => string;
  conflict?: (err: unknown) => void;
  skipConflictWhen?: (err: unknown) => boolean;
}

/**
 * Run one section save: mark inflight/busy, clear error/notice, persist, guard
 * the stale selection generation, apply the saved state, best-effort IR
 * refresh, and map failures through the supplied error/conflict callbacks.
 *
 * `refreshAfterSettle` reproduces handlers that release the inflight guard in
 * `finally` before refreshing IR (map/filter saves); default refreshes inside
 * the try block like the other pipeline section saves.
 */
export async function runSectionSave<T>(ctx: SectionSaveContext<T>): Promise<boolean> {
  const { gen } = ctx;
  beginSectionSave(ctx);
  let savedOk = false;
  try {
    const saved = await ctx.persist();
    if (!ctx.isCurrent(gen)) return false;
    await ctx.onSaved(saved);
    if (!ctx.refreshAfterSettle && !ctx.skipIrRefresh && ctx.refreshIr) {
      await ctx.refreshIr();
    }
    savedOk = true;
  } catch (err: unknown) {
    if (!ctx.isCurrent(gen)) return false;
    notifySectionConflict(ctx, err);
    ctx.setError(ctx.errorMessage(err));
    return false;
  } finally {
    if (ctx.isCurrent(gen)) settleSectionSave(ctx);
  }
  if (savedOk && ctx.refreshAfterSettle && !ctx.skipIrRefresh && ctx.refreshIr) {
    await ctx.refreshIr();
  }
  return savedOk;
}

export interface SectionActionContext<T> extends SectionSaveSetters {
  gen: number;
  isCurrent: (gen: number) => boolean;
  inflight: InflightFlag;
  setBusy: (busy: boolean) => void;
  skipIrRefresh?: boolean;
  refreshIr?: () => Promise<void>;
  perform: () => Promise<T>;
  onSuccess: (result: T) => void | Promise<void>;
  errorMessage: (err: unknown) => string;
  conflict?: (err: unknown) => void;
  skipConflictWhen?: (err: unknown) => boolean;
}

/** Void-action sibling of `runSectionSave` used by test/delete/guess flows. */
export async function runSectionAction<T>(ctx: SectionActionContext<T>): Promise<void> {
  const { gen } = ctx;
  beginSectionSave(ctx);
  try {
    const result = await ctx.perform();
    if (!ctx.isCurrent(gen)) return;
    await ctx.onSuccess(result);
    if (!ctx.skipIrRefresh && ctx.refreshIr) await ctx.refreshIr();
  } catch (err: unknown) {
    if (!ctx.isCurrent(gen)) return;
    notifySectionConflict(ctx, err);
    ctx.setError(ctx.errorMessage(err));
  } finally {
    if (ctx.isCurrent(gen)) settleSectionSave(ctx);
  }
}

export interface HttpTargetCheckContext<T> {
  gen: number;
  isCurrent: (gen: number) => boolean;
  busy: boolean;
  target: string;
  seqRef: { current: number };
  setBusy: (busy: boolean) => void;
  setError: (message: string | null) => void;
  setDiagnostics: (diagnostics: T) => void;
  fetchDiagnostics: (target: string) => Promise<T>;
  errorMessage: (err: unknown) => string;
}

/**
 * HTTP target diagnostics check with the stale-response sequence guard (#8550):
 * a late verdict for a previous target/app never lands under the current one.
 */
export async function runHttpTargetCheck<T>(ctx: HttpTargetCheckContext<T>): Promise<void> {
  if (ctx.busy) return;
  const target = ctx.target.trim();
  if (!target) return;
  const seq = ++ctx.seqRef.current;
  ctx.setBusy(true);
  ctx.setError(null);
  try {
    const diagnostics = await ctx.fetchDiagnostics(target);
    // Discard stale responses: the panel stays mounted across app switches, so a late
    // verdict for the previous application's target must never render under the new one (#8550).
    if (!ctx.isCurrent(ctx.gen) || seq !== ctx.seqRef.current) return;
    ctx.setDiagnostics(diagnostics);
  } catch (err: unknown) {
    if (!ctx.isCurrent(ctx.gen) || seq !== ctx.seqRef.current) return;
    ctx.setError(ctx.errorMessage(err));
  } finally {
    if (ctx.isCurrent(ctx.gen) && seq === ctx.seqRef.current) {
      ctx.setBusy(false);
    }
  }
}
