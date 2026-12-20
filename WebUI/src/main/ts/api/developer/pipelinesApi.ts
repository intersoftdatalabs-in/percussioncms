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

import { get, getBinary, post, postText, put, del } from "../client";
import { PATHS } from "../paths";
import type {
  ApplicationDetail,
  ApplicationSummary,
  ApplicationValidationResult,
  PipelineApplicationUpdateRequest,
  PipelineBinaryBytes,
  PipelineBinaryResource,
  PipelineCacheConfig,
  PipelineCreateRequest,
  PipelineDatasourceBackend,
  PipelineEnabledState,
  PipelineExecuteRequest,
  PipelineResultPage,
  PipelineExecuteResult,
  PipelineFilterGroup,
  PipelineFunctionDescriptor,
  PipelineHook,
  PipelineHooks,
  PipelineHookParam,
  PipelineHttpBackendTank,
  PipelineHttpDiagnostics,
  PipelineIrDocument,
  PipelineMapper,
  PipelineMapperGuessRequest,
  PipelineAclEntry,
  PipelineNotifierRecipient,
  PipelineNotifierTestResult,
  PipelinePageDataTank,
  PipelinePager,
  PipelineRequestTrace,
  PipelineResourceCopyRequest,
  PipelineResourceFromTableRequest,
  PipelineResourceRequest,
  PipelineSchemaCatalogEntry,
  PipelineIrResource,
  PipelineSecuritySettings,
  PipelineSelector,
  PipelineSqlBackendJoin,
  PipelineSqlBackendTable,
  PipelineSqlBackendTank,
  PipelineTestInvokeRequest,
  PipelineTestInvokeResult,
  PipelineTracingSettings,
  PipelineTransactionMode,
  PipelineUpdater,
  PipelineWebhookHooks,
} from "./types";

export interface ListApplicationsOptions {
  name?: string;
  limit?: number;
  offset?: number;
}

/** Drop pre-lifecycle catalog strings once Admin start/stop ships (Slice B). */
const STALE_LIFECYCLE_GAP = /start\s*\/\s*stop|start\/stop.*not\s+supported/i;

/** Drop pre-enable/disable catalog strings once Admin enable/disable ships (#6046). */
const STALE_ENABLED_GAP = /enable\s*\/\s*disable.*not\s+supported/i;

/** Drop pre-bundle catalog strings once bundle export/import ships (#8192). */
const STALE_BUNDLE_GAP = /auxiliary-file transfer not supported/i;

function asArray<T>(payload: unknown): T[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as T[];
  // Defensive: some CXF/XML-bridge shapes wrap a single element
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    const raw = obj.Application ?? obj.application;
    if (raw == null) return [];
    return Array.isArray(raw) ? (raw as T[]) : [raw as T];
  }
  return [];
}

/**
 * Jackson WRAP_ROOT / XML-bridge often emits a single child as an object
 * instead of a one-element array. `.map` on that object throws in catalog
 * detail (#4384 sys_cmpCaLeftnav).
 */
export function jacksonSingularAsList<T>(raw: unknown): T[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw as T[];
  if (typeof raw === "object") return [raw as T];
  return [];
}

export function jacksonSingularAsStringList(raw: unknown): string[] {
  if (raw == null) return [];
  if (Array.isArray(raw)) return raw.map((item) => String(item));
  if (typeof raw === "string") return [raw];
  return [];
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"ApplicationDetail":{…}}} so GET/POST
 * payloads bind the same as a flat ApplicationDetail.
 */
export function unwrapApplicationDetail(payload: unknown): ApplicationDetail {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Application detail not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.ApplicationDetail ?? root.applicationDetail;
  const detail = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as ApplicationDetail;
  return {
    ...detail,
    dataSets: jacksonSingularAsList(detail.dataSets),
    designGaps: withoutStalePipelineBundleGap(
      withoutStalePipelineEnabledGap(withoutStalePipelineLifecycleGap(detail.designGaps)),
    ),
  };
}

/** Drop pre-enable/disable catalog strings now that Admin enable/disable ships. */
export function withoutStalePipelineEnabledGap(
  gaps: string[] | string | undefined | null,
): string[] {
  return jacksonSingularAsStringList(gaps).filter((g) => !STALE_ENABLED_GAP.test(g));
}

/** Drop stale REST start/stop gap strings now that Slice B lifecycle ships. */
export function withoutStalePipelineLifecycleGap(
  gaps: string[] | string | undefined | null,
): string[] {
  return jacksonSingularAsStringList(gaps).filter((g) => !STALE_LIFECYCLE_GAP.test(g));
}

/** Drop stale auxiliary-file gap strings now that bundle export/import ships (#8192). */
export function withoutStalePipelineBundleGap(
  gaps: string[] | string | undefined | null,
): string[] {
  return jacksonSingularAsStringList(gaps).filter((g) => !STALE_BUNDLE_GAP.test(g));
}

/** GET /services/pipelines?name=&limit=&offset= */
export async function listApplications(
  options: ListApplicationsOptions = {},
): Promise<ApplicationSummary[]> {
  const params = new URLSearchParams();
  if (options.name) params.set("name", options.name);
  if (options.limit != null) params.set("limit", String(options.limit));
  if (options.offset != null) params.set("offset", String(options.offset));
  const q = params.toString();
  const url = q ? `${PATHS.PIPELINES}?${q}` : PATHS.PIPELINES;
  const payload = await get<unknown>(url);
  return asArray<ApplicationSummary>(payload);
}

/** GET /services/pipelines/{idOrName} — name or numeric id */
export async function getApplicationDetail(
  idOrName: string,
): Promise<ApplicationDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}`);
  return unwrapApplicationDetail(payload);
}

/**
 * POST /services/pipelines/{idOrName}/start — Admin. Idempotent when already running.
 * Returns refreshed ApplicationDetail with active=true.
 */
export async function startApplication(
  idOrName: string,
): Promise<ApplicationDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.PIPELINES}/${key}/start`);
  return unwrapApplicationDetail(payload);
}

/**
 * POST /services/pipelines/{idOrName}/stop — Admin. Idempotent when already stopped.
 * Returns refreshed ApplicationDetail with active=false.
 */
export async function stopApplication(
  idOrName: string,
): Promise<ApplicationDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.PIPELINES}/${key}/stop`);
  return unwrapApplicationDetail(payload);
}

/**
 * PUT /services/pipelines/{idOrName}/enabled — Admin classic enable/disable (#6046).
 * Persists the PSApplication enabled flag; the server applies classic lifecycle
 * (disabling stops a running app; enabling starts it on save). No-op server-side
 * when the flag already matches. Returns refreshed ApplicationDetail.
 */
export async function setApplicationEnabled(
  idOrName: string,
  enabled: boolean,
): Promise<ApplicationDetail> {
  const key = encodeURIComponent(idOrName);
  const body: PipelineEnabledState = { enabled };
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${key}/enabled`,
    wrapPipelineEnabledStateForWire(body),
  );
  return unwrapApplicationDetail(payload);
}

/**
 * DELETE /services/pipelines/{idOrName} — Admin delete (#6463, APP-08).
 * 204 on success (no body). Named failures: 400 hidden/invalid, 403 non-Admin,
 * 404 unknown, 409 running (stop first) or design lock held.
 */
export async function deletePipelineApplication(idOrName: string): Promise<void> {
  const key = encodeURIComponent(idOrName);
  await del<unknown>(`${PATHS.PIPELINES}/${key}`);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineEnabledState}. */
export const PIPELINE_ENABLED_STATE_ROOT = "PipelineEnabledState";

export function wrapPipelineEnabledStateForWire(body: PipelineEnabledState): {
  PipelineEnabledState: PipelineEnabledState;
} {
  return { [PIPELINE_ENABLED_STATE_ROOT]: body ?? {} };
}

/** Unwrap Jackson WRAP_ROOT_VALUE {@code {"PipelineIrDocument":{…}}}. */
export function unwrapPipelineIrDocument(payload: unknown): PipelineIrDocument {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline IR not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineIrDocument ?? root.pipelineIrDocument;
  const doc = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as PipelineIrDocument;
  return {
    ...doc,
    resources: jacksonSingularAsList(doc.resources),
  };
}

/** GET /services/pipelines/{idOrName}/ir — read-only pipeline-ir-v1 document */
export async function getPipelineIr(
  idOrName: string,
): Promise<PipelineIrDocument> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}/ir`);
  return unwrapPipelineIrDocument(payload);
}

export type PipelineOpenApiFormat = "yaml" | "json";

/** Published OpenAPI snapshot summary (POST …/openapi/publish). */
export interface PipelineOpenApiPublishResult {
  appName?: string;
  fileName?: string;
  format?: string;
  resourceCount?: number;
  sizeBytes?: number;
}

/** Safe download basename for OpenAPI (no path separators). */
export function openApiDownloadFilename(
  appName: string,
  format: PipelineOpenApiFormat = "yaml",
): string {
  const ext = format === "json" ? "json" : "yaml";
  const raw = (appName || "pipeline").trim() || "pipeline";
  const safe = raw
    .replace(/[\\/:*?"<>|]+/g, "_")
    .replace(/\.\./g, "_")
    .replace(/_+/g, "_")
    .replace(/^_|_$/g, "");
  return `${safe}.openapi.${ext}`;
}

/**
 * GET /services/pipelines/{idOrName}/openapi?format=yaml|json
 * Returns the document as text (JSON is pretty-printed when the body is an object).
 */
export async function getPipelineOpenApi(
  idOrName: string,
  format: PipelineOpenApiFormat = "yaml",
): Promise<string> {
  const key = encodeURIComponent(idOrName);
  const fmt = format === "json" ? "json" : "yaml";
  const accept =
    fmt === "json" ? "application/json" : "application/yaml, text/yaml, */*";
  const payload = await get<unknown>(
    `${PATHS.PIPELINES}/${key}/openapi?format=${fmt}`,
    { Accept: accept },
  );
  if (typeof payload === "string") {
    return payload;
  }
  if (payload == null) {
    throw new Error("OpenAPI document not found or empty response");
  }
  return JSON.stringify(payload, null, 2);
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"PipelineOpenApiPublishResult":{…}}} so publish
 * summaries bind the same as a flat result.
 */
export function unwrapPipelineOpenApiPublishResult(
  payload: unknown,
): PipelineOpenApiPublishResult {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("OpenAPI publish returned no snapshot summary");
  }
  const root = payload as Record<string, unknown>;
  const nested =
    root.PipelineOpenApiPublishResult ?? root.pipelineOpenApiPublishResult;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineOpenApiPublishResult;
  }
  return root as PipelineOpenApiPublishResult;
}

/**
 * POST /services/pipelines/{idOrName}/openapi/publish?format=yaml|json — Admin.
 * Writes the generated OpenAPI 3 snapshot to the file-backed IR store
 * (openapi.yaml|json); re-publish overwrites. Returns the snapshot summary.
 */
export async function publishPipelineOpenApi(
  idOrName: string,
  format: PipelineOpenApiFormat = "yaml",
): Promise<PipelineOpenApiPublishResult> {
  const key = encodeURIComponent(idOrName);
  const fmt = format === "json" ? "json" : "yaml";
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${key}/openapi/publish?format=${fmt}`,
  );
  return unwrapPipelineOpenApiPublishResult(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineExecuteRequest}. */
export const PIPELINE_EXECUTE_REQUEST_ROOT = "PipelineExecuteRequest";

/**
 * Wrap execute body for CXF UNWRAP_ROOT_VALUE. A flat `{params}` object fails
 * with HTTP 500 (root name mismatch) — peer of ACL / template wrap helpers.
 */
export function wrapPipelineExecuteRequestForWire(
  body: PipelineExecuteRequest = {},
): { PipelineExecuteRequest: PipelineExecuteRequest } {
  return { [PIPELINE_EXECUTE_REQUEST_ROOT]: body ?? {} };
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"PipelineExecuteResult":{…}}} so execute
 * responses bind the same as a flat result.
 */
export function unwrapPipelineExecuteResult(payload: unknown): PipelineExecuteResult {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline execute result not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineExecuteResult ?? root.pipelineExecuteResult;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineExecuteResult;
  }
  return root as PipelineExecuteResult;
}

/**
 * POST /services/pipelines/{app}/resources/{resource}/execute — native IR smoke invoke.
 * Body is {@link PipelineExecuteRequest} ({@code params}, {@code rows}, …) root-wrapped
 * for Jackson UNWRAP_ROOT_VALUE.
 */
/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineHttpBackendTank}. */
export const PIPELINE_HTTP_BACKEND_TANK_ROOT = "PipelineHttpBackendTank";

export function wrapPipelineHttpBackendTankForWire(
  body: PipelineHttpBackendTank,
): { PipelineHttpBackendTank: PipelineHttpBackendTank } {
  return { [PIPELINE_HTTP_BACKEND_TANK_ROOT]: body ?? {} };
}

export function unwrapPipelineHttpBackendTank(
  payload: unknown,
): PipelineHttpBackendTank {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("HTTP backend tank not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineHttpBackendTank ?? root.pipelineHttpBackendTank;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineHttpBackendTank;
  }
  return root as PipelineHttpBackendTank;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/backendTank — Admin native IR HTTP tank.
 * Cloud / credentialed / non-local URLs are rejected by the server (HTTP 400).
 */
export async function putHttpBackendTank(
  app: string,
  resource: string,
  body: PipelineHttpBackendTank,
): Promise<PipelineHttpBackendTank> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/backendTank`,
    wrapPipelineHttpBackendTankForWire(body),
  );
  return unwrapPipelineHttpBackendTank(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineDatasourceBackend}. */
export const PIPELINE_DATASOURCE_BACKEND_ROOT = "PipelineDatasourceBackend";
export function wrapPipelineDatasourceBackendForWire(
  body: PipelineDatasourceBackend,
): { PipelineDatasourceBackend: PipelineDatasourceBackend } {
  return { [PIPELINE_DATASOURCE_BACKEND_ROOT]: body ?? {} };
}

export function unwrapPipelineDatasourceBackend(
  payload: unknown,
): PipelineDatasourceBackend {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Datasource backend not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineDatasourceBackend ?? root.pipelineDatasourceBackend;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineDatasourceBackend;
  }
  return root as PipelineDatasourceBackend;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/datasourceBackend — Admin named JDBC
 * datasource (create or update). The server connection-tests before persist and fails closed.
 */
export async function putDatasourceBackend(
  app: string,
  resource: string,
  body: PipelineDatasourceBackend,
): Promise<PipelineDatasourceBackend> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/datasourceBackend`,
    wrapPipelineDatasourceBackendForWire(body),
  );
  return unwrapPipelineDatasourceBackend(payload);
}

/**
 * DELETE /services/pipelines/{app}/resources/{resource}/datasourceBackend — Admin remove.
 * 404 when the resource has no datasource backend; the HTTP tank is never clobbered.
 */
export async function deleteDatasourceBackend(
  app: string,
  resource: string,
): Promise<PipelineDatasourceBackend> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await del<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/datasourceBackend`,
  );
  return unwrapPipelineDatasourceBackend(payload);
}

/**
 * POST /services/pipelines/{app}/resources/{resource}/datasourceBackend/test — Admin
 * connection-test without persisting. Always 200 with the named outcome.
 */
export async function testDatasourceBackendConnection(
  app: string,
  resource: string,
  body: PipelineDatasourceBackend,
): Promise<PipelineDatasourceBackend> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/datasourceBackend/test`,
    wrapPipelineDatasourceBackendForWire(body),
  );
  return unwrapPipelineDatasourceBackend(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineSqlBackendTank}. */
export const PIPELINE_SQL_BACKEND_TANK_ROOT = "PipelineSqlBackendTank";

export function wrapPipelineSqlBackendTankForWire(
  body: PipelineSqlBackendTank,
): { PipelineSqlBackendTank: PipelineSqlBackendTank } {
  const normalized: PipelineSqlBackendTank = {
    ...(body ?? {}),
    tables: Array.isArray(body?.tables) ? body.tables : [],
    joins: Array.isArray(body?.joins) ? body.joins : [],
  };
  return { [PIPELINE_SQL_BACKEND_TANK_ROOT]: normalized };
}

export function unwrapPipelineSqlBackendTank(payload: unknown): PipelineSqlBackendTank {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("SQL backend tank not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineSqlBackendTank ?? root.pipelineSqlBackendTank;
  const tank = (
    nested != null && typeof nested === "object" && !Array.isArray(nested)
      ? nested
      : root
  ) as PipelineSqlBackendTank;
  // The CXF JSON provider collapses single-element lists to bare objects;
  // normalize so one table/join never breaks array handling downstream.
  return {
    ...tank,
    tables: jacksonSingularAsList<PipelineSqlBackendTable>(tank?.tables),
    joins: jacksonSingularAsList<PipelineSqlBackendJoin>(tank?.joins),
  };
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/sqlBackendTank — Admin SQL backend
 * tables and ANSI joins. Multi-table tanks require joins; single-table tanks reject them.
 * An optional allow-listed datasource id routes execution at runtime.
 */
export async function putSqlBackendTank(
  app: string,
  resource: string,
  body: PipelineSqlBackendTank,
): Promise<PipelineSqlBackendTank> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/sqlBackendTank`,
    wrapPipelineSqlBackendTankForWire(body),
  );
  return unwrapPipelineSqlBackendTank(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineWebhookHooks}. */
export const PIPELINE_WEBHOOK_HOOKS_ROOT = "PipelineWebhookHooks";

export function wrapPipelineWebhookHooksForWire(
  body: PipelineWebhookHooks,
): { PipelineWebhookHooks: PipelineWebhookHooks } {
  return { [PIPELINE_WEBHOOK_HOOKS_ROOT]: body ?? {} };
}

export function unwrapPipelineWebhookHooks(payload: unknown): PipelineWebhookHooks {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("HTTP webhook hooks not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineWebhookHooks ?? root.pipelineWebhookHooks;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineWebhookHooks;
  }
  return root as PipelineWebhookHooks;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/webhookHooks — Admin native IR webhooks.
 * Cloud / credentialed / non-local URLs are rejected by the server (HTTP 400). Blank URLs skip.
 */
export async function putWebhookHooks(
  app: string,
  resource: string,
  body: PipelineWebhookHooks,
): Promise<PipelineWebhookHooks> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/webhookHooks`,
    wrapPipelineWebhookHooksForWire(body),
  );
  return unwrapPipelineWebhookHooks(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineFilterGroup}. */
export const PIPELINE_FILTER_GROUP_ROOT = "PipelineFilterGroup";

export function wrapPipelineFilterGroupForWire(
  body: PipelineFilterGroup,
): { PipelineFilterGroup: PipelineFilterGroup } {
  return { [PIPELINE_FILTER_GROUP_ROOT]: body ?? {} };
}

/**
 * Coerce wire scalar fields of a filter group to strings (#8424). The native IR
 * JSON is untyped: a numeric literal authored as {@code "99"} round-trips from
 * the server as the number {@code 99}, and editor state holding a number breaks
 * string-only consumers (validation {@code .trim()} checks, controlled inputs).
 * Normalizing at the wire boundary keeps editor state string-typed throughout.
 * A one-child group's {@code children} also round-trips as a singular object
 * (#8537) and is coerced back to a one-element array here.
 */
export function normalizePipelineFilterGroupWire(
  group: PipelineFilterGroup,
): PipelineFilterGroup {
  if (group == null || typeof group !== "object") {
    return group;
  }
  const out: PipelineFilterGroup = { ...group };
  if (out.type != null) out.type = String(out.type);
  if (out.op != null) out.op = String(out.op);
  if (out.leftKind != null) out.leftKind = String(out.leftKind);
  if (out.left != null) out.left = String(out.left);
  if (out.operator != null) out.operator = String(out.operator);
  if (out.rightKind != null) out.rightKind = String(out.rightKind);
  if (out.right != null) out.right = String(out.right);
  if (out.valueType != null) out.valueType = String(out.valueType);
  if (Array.isArray(out.rightValues)) {
    out.rightValues = out.rightValues
      .filter((v) => v != null)
      .map((v) => String(v));
  }
  if (out.children != null) {
    // A group with exactly one child serializes `children` as a single
    // object, not a one-element array (#8537 depth-3 groups commonly hold
    // one predicate); coercing here keeps every consumer array-typed.
    out.children = jacksonSingularAsList<unknown>(out.children).map((child) =>
      child != null && typeof child === "object"
        ? normalizePipelineFilterGroupWire(child as PipelineFilterGroup)
        : (child as PipelineFilterGroup),
    );
  }
  return out;
}

export function unwrapPipelineFilterGroup(payload: unknown): PipelineFilterGroup {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Filter group not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineFilterGroup ?? root.pipelineFilterGroup;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return normalizePipelineFilterGroupWire(nested as PipelineFilterGroup);
  }
  return normalizePipelineFilterGroupWire(root as PipelineFilterGroup);
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/filterGroup — Admin nested AND/OR groups.
 * Malformed groups, leftover credentials, and non-local HTTP backends are HTTP 400.
 */
export async function putFilterGroup(
  app: string,
  resource: string,
  body: PipelineFilterGroup,
): Promise<PipelineFilterGroup> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/filterGroup`,
    wrapPipelineFilterGroupForWire(body),
  );
  return unwrapPipelineFilterGroup(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineSelector}. */
export const PIPELINE_SELECTOR_ROOT = "PipelineSelector";

export function wrapPipelineSelectorForWire(body: PipelineSelector): {
  PipelineSelector: PipelineSelector;
} {
  return { [PIPELINE_SELECTOR_ROOT]: body ?? {} };
}

export function unwrapPipelineSelector(payload: unknown): PipelineSelector {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Selector not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineSelector ?? root.pipelineSelector;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineSelector;
  }
  return root as PipelineSelector;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/selector — Admin selector native statement
 * and DISTINCT flag. Unsafe SQL (DML/DDL, multi-statement, non-SELECT) is HTTP 400.
 */
export async function putSelector(
  app: string,
  resource: string,
  body: PipelineSelector,
): Promise<PipelineSelector> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/selector`,
    wrapPipelineSelectorForWire(body),
  );
  return unwrapPipelineSelector(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelinePageDataTank}. */
export const PIPELINE_PAGE_DATA_TANK_ROOT = "PipelinePageDataTank";

export function wrapPipelinePageDataTankForWire(body: PipelinePageDataTank): {
  PipelinePageDataTank: PipelinePageDataTank;
} {
  return { [PIPELINE_PAGE_DATA_TANK_ROOT]: body ?? {} };
}

export function unwrapPipelinePageDataTank(payload: unknown): PipelinePageDataTank {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Page Data Tank not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelinePageDataTank ?? root.pipelinePageDataTank;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelinePageDataTank;
  }
  return root as PipelinePageDataTank;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/pageTank — Admin Page Data Tank schema
 * source URL and action-type XML field. Invalid URL or over-long field is HTTP 400.
 */
export async function putPageTank(
  app: string,
  resource: string,
  body: PipelinePageDataTank,
): Promise<PipelinePageDataTank> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/pageTank`,
    wrapPipelinePageDataTankForWire(body),
  );
  return unwrapPipelinePageDataTank(payload);
}

/**
 * Unwrap a schema catalog list payload: bare array, or wrapped under the entry root /
 * `entries` keys (CXF root-name variance, same tolerance as other list parsers).
 */
export function unwrapPipelineSchemaCatalog(payload: unknown): PipelineSchemaCatalogEntry[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as PipelineSchemaCatalogEntry[];
  if (typeof payload === "object") {
    const obj = payload as Record<string, unknown>;
    for (const key of ["PipelineSchemaCatalogEntry", "entries", "schemas"] as const) {
      const raw = obj[key];
      if (Array.isArray(raw)) return raw as PipelineSchemaCatalogEntry[];
      if (raw != null && typeof raw === "object") return [raw as PipelineSchemaCatalogEntry];
    }
    return [];
  }
  throw new Error("Unexpected schema catalog payload type");
}

/**
 * GET /services/pipelines/{app}/schemas — Admin server schema catalog (PDT-05): DTD/XSD/JSON/XML
 * schema definitions from the application file tree and the server DTD directory, each with its
 * ready-to-save schemaSource file URL. Unknown application is HTTP 404.
 */
export async function listPipelineSchemas(
  app: string,
): Promise<PipelineSchemaCatalogEntry[]> {
  const appKey = encodeURIComponent(app);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${appKey}/schemas`);
  return unwrapPipelineSchemaCatalog(payload);
}

/**
 * GET /services/pipelines/functions — Admin pipeline function catalog (SEL-07/FN-01/FN-02,
 * #8551): allow-listed SQL functions, built-in mapper transforms, and registered custom UDFs.
 */
export async function listPipelineFunctions(): Promise<PipelineFunctionDescriptor[]> {
  const payload = await get<unknown>(`${PATHS.PIPELINES}/functions`);
  if (Array.isArray(payload)) return payload as PipelineFunctionDescriptor[];
  if (payload != null && typeof payload === "object") {
    const root = payload as Record<string, unknown>;
    const nested = root.PipelineFunctionDescriptor ?? root.pipelineFunctionDescriptor;
    if (nested == null) return [payload as PipelineFunctionDescriptor];
    if (Array.isArray(nested)) return nested as PipelineFunctionDescriptor[];
    return [nested as PipelineFunctionDescriptor];
  }
  return [];
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineMapper}. */
export const PIPELINE_MAPPER_ROOT = "PipelineMapper";

export function wrapPipelineMapperForWire(body: PipelineMapper): {
  PipelineMapper: PipelineMapper;
} {
  return { [PIPELINE_MAPPER_ROOT]: body ?? {} };
}

export function unwrapPipelineMapper(payload: unknown): PipelineMapper {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Mapper mappings not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineMapper ?? root.pipelineMapper;
  const out =
    nested != null && typeof nested === "object" && !Array.isArray(nested)
      ? (nested as PipelineMapper)
      : (root as PipelineMapper);
  // Single-row echoes arrive as a bare object (Jackson WRITE_SINGLE_ELEM
  // unwrapping, peer #4384): normalize so row code can always `.map`.
  return { ...out, mappings: jacksonSingularAsList(out.mappings) };
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/mapper — Admin ordered mapper rows.
 * Empty mappings clear the stage. Rows feed HTTP execute projection.
 */
export async function putMapper(
  app: string,
  resource: string,
  body: PipelineMapper,
): Promise<PipelineMapper> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/mapper`,
    wrapPipelineMapperForWire(body),
  );
  return unwrapPipelineMapper(payload);
}

/** Jackson WRAP_ROOT_VALUE root for {@link PipelineMapperGuessRequest}. */
export const PIPELINE_MAPPER_GUESS_REQUEST_ROOT = "PipelineMapperGuessRequest";

/**
 * POST /services/pipelines/{app}/resources/{resource}/mapper/guess — Admin "Guess"
 * auto-mapping by name similarity (MAP-06). Read-only preview: nothing is persisted.
 */
export async function guessPipelineMapper(
  app: string,
  resource: string,
  body: PipelineMapperGuessRequest = {},
): Promise<PipelineMapper> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/mapper/guess`,
    { [PIPELINE_MAPPER_GUESS_REQUEST_ROOT]: body ?? {} },
  );
  return unwrapPipelineMapper(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineUpdater}. */
export const PIPELINE_UPDATER_ROOT = "PipelineUpdater";

export function wrapPipelineUpdaterForWire(body: PipelineUpdater): {
  PipelineUpdater: PipelineUpdater;
} {
  return { [PIPELINE_UPDATER_ROOT]: body ?? {} };
}

export function unwrapPipelineUpdater(payload: unknown): PipelineUpdater {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Updater policy not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineUpdater ?? root.pipelineUpdater;
  const out =
    nested != null && typeof nested === "object" && !Array.isArray(nested)
      ? (nested as PipelineUpdater)
      : (root as PipelineUpdater);
  // A single key column can collapse to a bare string on the CXF/Jackson wire
  // (WRITE_SINGLE_ELEM unwrapping); normalize so editor code can always join.
  if (out.keyColumns != null) {
    return { ...out, keyColumns: jacksonSingularAsStringList(out.keyColumns) };
  }
  return out;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/updater — Admin write policy.
 * All-false locks the resource (execute rejects every mutation per UPD-04).
 */
export async function putUpdater(
  app: string,
  resource: string,
  body: PipelineUpdater,
): Promise<PipelineUpdater> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/updater`,
    wrapPipelineUpdaterForWire(body),
  );
  return unwrapPipelineUpdater(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineTransactionMode}. */
export const PIPELINE_TRANSACTION_MODE_ROOT = "PipelineTransactionMode";

export function wrapPipelineTransactionModeForWire(body: PipelineTransactionMode): {
  PipelineTransactionMode: PipelineTransactionMode;
} {
  return { [PIPELINE_TRANSACTION_MODE_ROOT]: body ?? {} };
}

export function unwrapPipelineTransactionMode(payload: unknown): PipelineTransactionMode {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Transaction scope not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineTransactionMode ?? root.pipelineTransactionMode;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineTransactionMode;
  }
  return root as PipelineTransactionMode;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/transactionMode — Admin
 * transaction scope (TXN-01/TXN-02). Unknown modes fail closed with 400;
 * non-update resources are 400.
 */
export async function putTransactionMode(
  app: string,
  resource: string,
  body: PipelineTransactionMode,
): Promise<PipelineTransactionMode> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/transactionMode`,
    wrapPipelineTransactionModeForWire(body),
  );
  return unwrapPipelineTransactionMode(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineBinaryResource}. */
export const PIPELINE_BINARY_RESOURCE_ROOT = "PipelineBinaryResource";

export function wrapPipelineBinaryResourceForWire(
  body: PipelineBinaryResource,
): { PipelineBinaryResource: PipelineBinaryResource } {
  return { [PIPELINE_BINARY_RESOURCE_ROOT]: body ?? {} };
}

export function unwrapPipelineBinaryResource(payload: unknown): PipelineBinaryResource {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Binary resource not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineBinaryResource ?? root.pipelineBinaryResource;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineBinaryResource;
  }
  return root as PipelineBinaryResource;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/binaryResource — Admin native IR binary.
 * Cloud / credentialed / traversal paths are rejected by the server (HTTP 400).
 */
export async function putBinaryResource(
  app: string,
  resource: string,
  body: PipelineBinaryResource,
): Promise<PipelineBinaryResource> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/binaryResource`,
    wrapPipelineBinaryResourceForWire(body),
  );
  return unwrapPipelineBinaryResource(payload);
}

/**
 * GET /services/pipelines/{app}/resources/{resource}/binary — fixture bytes (not invented).
 * Missing/empty fixtures are HTTP 404/400.
 */
export async function retrieveBinaryResource(
  app: string,
  resource: string,
): Promise<PipelineBinaryBytes> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const out = await getBinary(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/binary`,
  );
  return {
    bytes: out.bytes,
    contentType: out.contentType,
    contentDisposition: out.contentDisposition || undefined,
    filename: parseContentDispositionFilename(out.contentDisposition),
  };
}

/** Extract the download filename from a Content-Disposition header value (BIN-03). */
export function parseContentDispositionFilename(
  header: string | null | undefined,
): string | undefined {
  if (!header) {
    return undefined;
  }
  const star = /filename\*=(?:UTF-8'')?([^;]+)/i.exec(header);
  if (star?.[1]) {
    try {
      return decodeURIComponent(star[1].trim().replace(/^"|"$/g, ""));
    } catch {
      return star[1].trim().replace(/^"|"$/g, "");
    }
  }
  const plain = /filename="([^"]+)"/i.exec(header) ?? /filename=([^;]+)/i.exec(header);
  return plain?.[1]?.trim().replace(/^"|"$/g, "") || undefined;
}

/** Jackson root for {@link PipelineApplicationUpdateRequest}. */
export const PIPELINE_APPLICATION_UPDATE_REQUEST_ROOT =
  "PipelineApplicationUpdateRequest";

/** PUT /services/pipelines/{idOrName} — edit description/requestRoot (APP-05). */
export async function updatePipelineApplicationMetadata(
  idOrName: string,
  body: PipelineApplicationUpdateRequest,
): Promise<ApplicationDetail> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(`${PATHS.PIPELINES}/${key}`, {
    [PIPELINE_APPLICATION_UPDATE_REQUEST_ROOT]: body,
  });
  return unwrapApplicationDetail(payload);
}

/** POST /services/pipelines/{idOrName}/ir/promote — materialize classic app as Native IR (APP-05). */
export async function promotePipelineToNativeIr(
  idOrName: string,
): Promise<PipelineIrDocument> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.PIPELINES}/${key}/ir/promote`, {});
  return unwrapPipelineIrDocument(payload);
}

/** POST /services/pipelines/importIr — import a validated Native IR JSON document (APP-05). */
export async function importPipelineNativeIr(
  json: string | unknown,
): Promise<ApplicationDetail> {
  const body = typeof json === "string" ? json : JSON.stringify(json);
  const payload = await postText<unknown>(`${PATHS.PIPELINES}/importIr`, body, {
    "Content-Type": "application/json",
  });
  return unwrapApplicationDetail(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineResultPage}. */
export const PIPELINE_RESULT_PAGE_ROOT = "PipelineResultPage";

export function wrapPipelineResultPageForWire(
  body: PipelineResultPage,
): { PipelineResultPage: PipelineResultPage } {
  return { [PIPELINE_RESULT_PAGE_ROOT]: body ?? {} };
}

export function unwrapPipelineResultPage(payload: unknown): PipelineResultPage {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Result page not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineResultPage ?? root.pipelineResultPage;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineResultPage;
  }
  return root as PipelineResultPage;
}

/**
 * Normalize a result-page stylesheet URI typed into Developer Pipelines.
 *
 * Slice D XSL-compatibility: classic definitions carry app-local sheets as
 * {@code file:pages/result.xsl}. The server accepts and normalizes those values, and the
 * input mirrors that here so the field shows the portable relative URI that is stored.
 * Absolute / traversal / cloud values are returned trimmed and unchanged — the server
 * remains the authority and rejects them with HTTP 400.
 */
export function normalizeStylesheetUriInput(raw: string | null | undefined): string {
  const trimmed = (raw ?? "").trim();
  const match = /^file:(.*)$/i.exec(trimmed);
  if (!match) return trimmed;
  const remainder = (match[1] ?? "").trim();
  if (!remainder || remainder.startsWith("/")) return trimmed;
  return remainder;
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/resultPage — Admin native IR result page.
 * {@code presentation: "none"} clears/disables XSL. Cloud / credentialed / traversal stylesheet
 * URIs are rejected by the server (HTTP 400).
 */
export async function putResultPage(
  app: string,
  resource: string,
  body: PipelineResultPage,
): Promise<PipelineResultPage> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/resultPage`,
    wrapPipelineResultPageForWire(body),
  );
  return unwrapPipelineResultPage(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineTracingSettings}. */
export const PIPELINE_TRACING_SETTINGS_ROOT = "PipelineTracingSettings";

export function wrapPipelineTracingSettingsForWire(
  body: PipelineTracingSettings,
): { PipelineTracingSettings: PipelineTracingSettings } {
  return { [PIPELINE_TRACING_SETTINGS_ROOT]: body ?? {} };
}

export function unwrapPipelineTracingSettings(payload: unknown): PipelineTracingSettings {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Tracing settings not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineTracingSettings ?? root.pipelineTracingSettings;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineTracingSettings;
  }
  return root as PipelineTracingSettings;
}

/**
 * PUT /services/pipelines/{idOrName}/tracing — Admin enable/disable request tracing.
 */
export async function putTracing(
  idOrName: string,
  body: PipelineTracingSettings,
): Promise<PipelineTracingSettings> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${key}/tracing`,
    wrapPipelineTracingSettingsForWire(body),
  );
  return unwrapPipelineTracingSettings(payload);
}

/**
 * GET /services/pipelines/{idOrName}/tracing — Admin tracing on/off.
 */
export async function getTracing(idOrName: string): Promise<PipelineTracingSettings> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}/tracing`);
  return unwrapPipelineTracingSettings(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineSecuritySettings}. */
export const PIPELINE_SECURITY_SETTINGS_ROOT = "PipelineSecuritySettings";

export function wrapPipelineSecuritySettingsForWire(
  body: PipelineSecuritySettings,
): { PipelineSecuritySettings: PipelineSecuritySettings } {
  return { [PIPELINE_SECURITY_SETTINGS_ROOT]: body ?? {} };
}

export function unwrapPipelineSecuritySettings(payload: unknown): PipelineSecuritySettings {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Security settings not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineSecuritySettings ?? root.pipelineSecuritySettings;
  const source = (
    nested != null && typeof nested === "object" && !Array.isArray(nested)
      ? nested
      : root
  ) as Record<string, unknown>;
  return {
    ...source,
    acl: jacksonSingularAsList<PipelineAclEntry>(source.acl),
    notifierRecipients: jacksonSingularAsList<PipelineNotifierRecipient>(
      source.notifierRecipients,
    ),
  } as PipelineSecuritySettings;
}

/**
 * PUT /services/pipelines/{idOrName}/security — Admin persist ACL, encryptor, notifier.
 */
export async function putSecurity(
  idOrName: string,
  body: PipelineSecuritySettings,
): Promise<PipelineSecuritySettings> {
  const key = encodeURIComponent(idOrName);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${key}/security`,
    wrapPipelineSecuritySettingsForWire(body),
  );
  return unwrapPipelineSecuritySettings(payload);
}

/**
 * GET /services/pipelines/{idOrName}/security — Admin ACL, encryptor, notifier settings.
 */
export async function getSecurity(idOrName: string): Promise<PipelineSecuritySettings> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}/security`);
  return unwrapPipelineSecuritySettings(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineHttpDiagnostics}. */
export const PIPELINE_HTTP_DIAGNOSTICS_ROOT = "PipelineHttpDiagnostics";

export function unwrapPipelineHttpDiagnostics(payload: unknown): PipelineHttpDiagnostics {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("HTTP diagnostics not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineHttpDiagnostics ?? root.pipelineHttpDiagnostics;
  const source = (
    nested != null && typeof nested === "object" && !Array.isArray(nested) ? nested : root
  ) as Record<string, unknown>;
  return {
    ...source,
    allowedHosts: jacksonSingularAsStringList(source.allowedHosts),
    invalidEntries: jacksonSingularAsStringList(source.invalidEntries),
  } as PipelineHttpDiagnostics;
}

/**
 * GET /services/pipelines/http-diagnostics[?target=] — effective server.properties host
 * allow-list plus an optional candidate URL/host evaluation (#8550).
 */
export async function getHttpDiagnostics(
  target?: string,
): Promise<PipelineHttpDiagnostics> {
  const trimmed = (target || "").trim();
  const path = trimmed
    ? `${PATHS.PIPELINES}/http-diagnostics?target=${encodeURIComponent(trimmed)}`
    : `${PATHS.PIPELINES}/http-diagnostics`;
  const payload = await get<unknown>(path);
  return unwrapPipelineHttpDiagnostics(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineNotifierTestResult}. */
export const PIPELINE_NOTIFIER_TEST_RESULT_ROOT = "PipelineNotifierTestResult";

export function unwrapPipelineNotifierTestResult(payload: unknown): PipelineNotifierTestResult {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Notifier test result not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineNotifierTestResult ?? root.pipelineNotifierTestResult;
  const source = (
    nested != null && typeof nested === "object" && !Array.isArray(nested) ? nested : root
  ) as Record<string, unknown>;
  return source as PipelineNotifierTestResult;
}

/**
 * POST /services/pipelines/{idOrName}/security/notifier-test — send one test notification
 * through the persisted notifier; structured sent/failed/skipped result (#8550).
 */
export async function testNotifier(
  idOrName: string,
): Promise<PipelineNotifierTestResult> {
  const key = encodeURIComponent(idOrName);
  const payload = await post<unknown>(`${PATHS.PIPELINES}/${key}/security/notifier-test`, {});
  return unwrapPipelineNotifierTestResult(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineRequestTrace}. */
export const PIPELINE_REQUEST_TRACE_ROOT = "PipelineRequestTrace";

export function unwrapPipelineRequestTrace(payload: unknown): PipelineRequestTrace {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Last request trace not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineRequestTrace ?? root.pipelineRequestTrace;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineRequestTrace;
  }
  return root as PipelineRequestTrace;
}

/**
 * GET /services/pipelines/{idOrName}/lastTrace — last fail-closed request trace.
 * HTTP 404 when none.
 */
/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelinePager}. */
export const PIPELINE_PAGER_ROOT = "PipelinePager";

export function unwrapPipelinePager(payload: unknown): PipelinePager {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline pager not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelinePager ?? root.pipelinePager;
  const pager = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as PipelinePager;
  return {
    ...pager,
    sort: jacksonSingularAsList(pager.sort),
  };
}

/**
 * GET /services/pipelines/{app}/resources/{resource}/pager — read-only
 * result-pager settings (PAG-01/PAG-02). HTTP 404 when the application or
 * resource is not visible.
 */
export async function getPager(app: string, resource: string): Promise<PipelinePager> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await get<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/pager`,
  );
  return unwrapPipelinePager(payload);
}

/** PUT /services/pipelines/{app}/resources/{resource}/pager (PAG-01/PAG-02). */
export async function putPager(
  app: string,
  resource: string,
  body: PipelinePager,
): Promise<PipelinePager> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/pager`,
    { [PIPELINE_PAGER_ROOT]: body },
  );
  return unwrapPipelinePager(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineCacheConfig}. */
export const PIPELINE_CACHE_CONFIG_ROOT = "PipelineCacheConfig";

export function unwrapPipelineCacheConfig(payload: unknown): PipelineCacheConfig {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline cache config not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineCacheConfig ?? root.pipelineCacheConfig;
  const cfg = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as PipelineCacheConfig;
  return {
    ...cfg,
    additionalKeys: jacksonSingularAsStringList(cfg.additionalKeys),
    dependencies: jacksonSingularAsStringList(cfg.dependencies),
  };
}

/** GET /services/pipelines/{app}/resources/{resource}/cache (CCH-01/CCH-02). */
export async function getCacheConfig(
  app: string,
  resource: string,
): Promise<PipelineCacheConfig> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await get<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/cache`,
  );
  return unwrapPipelineCacheConfig(payload);
}

/** PUT /services/pipelines/{app}/resources/{resource}/cache (CCH-01/CCH-02). */
export async function putCacheConfig(
  app: string,
  resource: string,
  body: PipelineCacheConfig,
): Promise<PipelineCacheConfig> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/cache`,
    { [PIPELINE_CACHE_CONFIG_ROOT]: body },
  );
  return unwrapPipelineCacheConfig(payload);
}

/** POST /services/pipelines — create blank pipeline application (APP-01). */
export async function createPipelineApplication(
  body: PipelineCreateRequest,
): Promise<ApplicationDetail> {
  const payload = await post<unknown>(PATHS.PIPELINES, {
    PipelineCreateRequest: body,
  });
  return unwrapApplicationDetail(payload);
}

export function unwrapPipelineIrResource(payload: unknown): PipelineIrResource {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline resource response was empty");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineResourceIr ?? root.pipelineResourceIr;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineIrResource;
  }
  return root as PipelineIrResource;
}

/** POST /services/pipelines/{app}/resources — create native resource (APP-03). */
export async function createPipelineResource(
  app: string,
  body: PipelineResourceRequest,
): Promise<PipelineIrResource> {
  const appKey = encodeURIComponent(app);
  const payload = await post<unknown>(`${PATHS.PIPELINES}/${appKey}/resources`, {
    PipelineResourceRequest: body,
  });
  return unwrapPipelineIrResource(payload);
}

/** Jackson WRAP_ROOT_VALUE root for {@link PipelineResourceCopyRequest}. */
export const PIPELINE_RESOURCE_COPY_REQUEST_ROOT = "PipelineResourceCopyRequest";

/**
 * POST /services/pipelines/{app}/resources/{resource}/copy — Admin duplicate an
 * existing native resource under a new name (UI-P-06, #8552).
 */
export async function copyPipelineResource(
  app: string,
  resource: string,
  body: PipelineResourceCopyRequest,
): Promise<PipelineIrResource> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/copy`,
    { [PIPELINE_RESOURCE_COPY_REQUEST_ROOT]: body },
  );
  return unwrapPipelineIrResource(payload);
}

/** Jackson WRAP_ROOT_VALUE root for {@link PipelineResourceFromTableRequest}. */
export const PIPELINE_RESOURCE_FROM_TABLE_REQUEST_ROOT = "PipelineResourceFromTableRequest";

/**
 * POST /services/pipelines/{app}/resources/fromTable — Admin create a resource from
 * a live JDBC table (§4): SQL backend tank + starter COLUMN mappings from metadata.
 */
export async function createPipelineResourceFromTable(
  app: string,
  body: PipelineResourceFromTableRequest,
): Promise<PipelineIrResource> {
  const appKey = encodeURIComponent(app);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/fromTable`,
    { [PIPELINE_RESOURCE_FROM_TABLE_REQUEST_ROOT]: body },
  );
  return unwrapPipelineIrResource(payload);
}

/** PUT /services/pipelines/{app}/resources/{resource} — update/rename resource (APP-03). */
export async function updatePipelineResource(
  app: string,
  resource: string,
  body: PipelineResourceRequest,
): Promise<PipelineIrResource> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}`,
    { PipelineResourceRequest: body },
  );
  return unwrapPipelineIrResource(payload);
}

/** DELETE /services/pipelines/{app}/resources/{resource} — delete native resource (APP-03). */
export async function deletePipelineResource(
  app: string,
  resource: string,
): Promise<void> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  await del<unknown>(`${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}`);
}

export async function getLastTrace(idOrName: string): Promise<PipelineRequestTrace> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}/lastTrace`);
  return unwrapPipelineRequestTrace(payload);
}

export async function executeResource(
  app: string,
  resource: string,
  body: PipelineExecuteRequest = {},
): Promise<PipelineExecuteResult> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/execute`,
    wrapPipelineExecuteRequestForWire(body),
  );
  return unwrapPipelineExecuteResult(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineTestInvokeRequest}. */
export const PIPELINE_TEST_INVOKE_REQUEST_ROOT = "PipelineTestInvokeRequest";

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineTestInvokeResult}. */
export const PIPELINE_TEST_INVOKE_RESULT_ROOT = "PipelineTestInvokeResult";

export function wrapPipelineTestInvokeRequestForWire(
  body: PipelineTestInvokeRequest = {},
): { PipelineTestInvokeRequest: PipelineTestInvokeRequest } {
  return { [PIPELINE_TEST_INVOKE_REQUEST_ROOT]: body ?? {} };
}

export function unwrapPipelineTestInvokeResult(
  payload: unknown,
): PipelineTestInvokeResult {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Pipeline test-invoke result not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineTestInvokeResult ?? root.pipelineTestInvokeResult;
  if (nested != null && typeof nested === "object" && !Array.isArray(nested)) {
    return nested as PipelineTestInvokeResult;
  }
  return root as PipelineTestInvokeResult;
}

/**
 * POST /services/pipelines/{app}/resources/{resource}/testInvoke — try-it with a sample
 * payload. Read-only without explicit confirm: update-kind resources need
 * {@code confirm: true}, otherwise the server answers 400 and nothing executes. The
 * response carries the execute result plus the trace link.
 */
export async function testInvokeResource(
  app: string,
  resource: string,
  body: PipelineTestInvokeRequest = {},
): Promise<PipelineTestInvokeResult> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await post<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/testInvoke`,
    wrapPipelineTestInvokeRequestForWire(body),
  );
  return unwrapPipelineTestInvokeResult(payload);
}

/**
 * Unwrap Jackson WRAP_ROOT_VALUE {@code {"ApplicationValidationResult":{…}}}.
 */
export function unwrapApplicationValidationResult(
  payload: unknown,
): ApplicationValidationResult {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Application validation result not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested =
    root.ApplicationValidationResult ?? root.applicationValidationResult;
  const result = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as ApplicationValidationResult;
  const problems = result.problems;
  return {
    ...result,
    problems: Array.isArray(problems) ? problems : problems == null ? [] : [problems],
  };
}

/**
 * GET /services/pipelines/{idOrName}/validation — Admin problems summary (wave 3 REST).
 * Callers should feature-detect: treat HTTP 404 as “not deployed yet” soft-empty.
 */
export async function getApplicationValidation(
  idOrName: string,
): Promise<ApplicationValidationResult> {
  const key = encodeURIComponent(idOrName);
  const payload = await get<unknown>(`${PATHS.PIPELINES}/${key}/validation`);
  return unwrapApplicationValidationResult(payload);
}

/** Jackson WRAP/UNWRAP_ROOT_VALUE root for {@link PipelineHooks}. */
export const PIPELINE_HOOKS_ROOT = "PipelineHooks";

export function wrapPipelineHooksForWire(
  body: PipelineHooks,
): { PipelineHooks: PipelineHooks } {
  const normalized: PipelineHooks = {
    pre: Array.isArray(body?.pre) ? body.pre : [],
    post: Array.isArray(body?.post) ? body.post : [],
  };
  return { [PIPELINE_HOOKS_ROOT]: normalized };
}

function normalizeHookWire(raw: unknown): PipelineHook {
  const hook = (raw != null && typeof raw === "object" && !Array.isArray(raw)
    ? raw
    : {}) as PipelineHook;
  return {
    ...hook,
    parameters: jacksonSingularAsList<PipelineHookParam>(hook.parameters),
  };
}

export function unwrapPipelineHooks(payload: unknown): PipelineHooks {
  if (payload == null || typeof payload !== "object" || Array.isArray(payload)) {
    throw new Error("Lifecycle hooks not found or empty response");
  }
  const root = payload as Record<string, unknown>;
  const nested = root.PipelineHooks ?? root.pipelineHooks;
  const hooks = (nested != null && typeof nested === "object" && !Array.isArray(nested)
    ? nested
    : root) as PipelineHooks;
  return {
    pre: jacksonSingularAsList<PipelineHook>(hooks.pre).map(normalizeHookWire),
    post: jacksonSingularAsList<PipelineHook>(hooks.post).map(normalizeHookWire),
  };
}

/** GET /services/pipelines/{app}/resources/{resource}/hooks — Admin ordered hooks. */
export async function getHooks(app: string, resource: string): Promise<PipelineHooks> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await get<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/hooks`,
  );
  return unwrapPipelineHooks(payload);
}

/**
 * PUT /services/pipelines/{app}/resources/{resource}/hooks — Admin full-replace of ordered
 * lifecycle hooks. Blank/unsafe refs, malformed conditions, and invalid params are 400.
 */
export async function putHooks(
  app: string,
  resource: string,
  body: PipelineHooks,
): Promise<PipelineHooks> {
  const appKey = encodeURIComponent(app);
  const resourceKey = encodeURIComponent(resource);
  const payload = await put<unknown>(
    `${PATHS.PIPELINES}/${appKey}/resources/${resourceKey}/hooks`,
    wrapPipelineHooksForWire(body),
  );
  return unwrapPipelineHooks(payload);
}
