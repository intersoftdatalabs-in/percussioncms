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

/**
 * Wire types and defensive normalizers for the unified Admin Doctor REST
 * surface (#8197; supersedes the standalone RxFix surface) and the Variant
 * Migration surface (#8176).
 *
 * <p>REST {@code JacksonContextResolver} enables {@code WRAP_ROOT_VALUE}, so
 * list responses may arrive as a raw JSON array or wrapped as
 * {@code {"ArrayList":[…]}} / a single-item object. Every normalizer accepts
 * both shapes and never throws on unexpected data.
 */

/** One selectable repository fix-up module (unified Doctor surface). */
export interface DoctorFixSummary {
  fixName: string;
}

/** One result row emitted by a repository fix module. */
export interface DoctorFixResult {
  status?: string;
  itemId?: string;
  message?: string;
}

/** Per-fix result grouping emitted by Doctor preview/execute. */
export interface DoctorFixReport {
  fixName: string;
  results: DoctorFixResult[];
}

/** One entry of the unified Doctor command catalog. */
export interface DoctorCommandSummary {
  name: string;
  description: string;
  mutating: boolean;
  dryRunSupported: boolean;
  via: string;
}

/** One result row of a Doctor command run. */
export interface DoctorCommandEntry {
  path: string;
  sizeBytes: number;
  status: string;
  detail: string;
}

/** Result of one Doctor command run. */
export interface DoctorCommandReport {
  command: string;
  dryRun: boolean;
  candidateCount: number;
  deletedCount: number;
  failedCount: number;
  entries: DoctorCommandEntry[];
}

export interface VariantSummary {
  name: string;
  resource: string;
  stylesheet: string;
  contentTypes: number[];
  processed: boolean;
  newTemplateName: string;
  errors: string[];
}

export interface VariantSelection {
  name: string;
  newTemplateName?: string;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/** Accept a raw array, a wrapped {@code {root:[…]}} object, or a single item. */
function asArrayOf<T>(payload: unknown, keys: readonly string[]): T[] {
  if (payload == null) {
    return [];
  }
  if (Array.isArray(payload)) {
    return payload as T[];
  }
  const obj = asRecord(payload);
  if (!obj) {
    return [];
  }
  for (const key of keys) {
    const raw = obj[key];
    if (raw == null) {
      continue;
    }
    return Array.isArray(raw) ? (raw as T[]) : [raw as T];
  }
  return [];
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function asNumber(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function asNumberArray(value: unknown): number[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .map((v) => (typeof v === "number" ? v : Number(v)))
    .filter((v) => Number.isFinite(v));
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value
    .filter((v): v is string => typeof v === "string")
    .map((v) => v);
}

export function asDoctorFixSummaries(payload: unknown): DoctorFixSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "RxFixSummaryList",
    "RxFixSummary",
    "DoctorFixSummaryList",
    "DoctorFixSummary",
    "ArrayList",
    "rxFixSummaryList",
    "fixes",
  ]).map((item) => ({ fixName: asString(item?.fixName) }));
}

export function asDoctorFixReports(payload: unknown): DoctorFixReport[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "RxFixReportList",
    "RxFixReport",
    "DoctorFixReportList",
    "DoctorFixReport",
    "ArrayList",
    "rxFixReportList",
    "reports",
  ]).map((item) => ({
    fixName: asString(item?.fixName),
    results: asDoctorFixResults(item?.results),
  }));
}

function asDoctorFixResults(raw: unknown): DoctorFixResult[] {
  return asArrayOf<Record<string, unknown>>(raw, [
    "RxFixResultList",
    "RxFixResult",
    "DoctorFixResultList",
    "DoctorFixResult",
    "ArrayList",
  ]).map((item) => ({
    status: asString(item?.status),
    itemId: asString(item?.itemId),
    message: asString(item?.message),
  }));
}

function asBoolean(value: unknown): boolean {
  return value === true;
}

export function asDoctorCommands(payload: unknown): DoctorCommandSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "DoctorCommandSummaryList",
    "DoctorCommandSummary",
    "ArrayList",
    "commands",
  ]).map((item) => ({
    name: asString(item?.name),
    description: asString(item?.description),
    mutating: asBoolean(item?.mutating),
    dryRunSupported: asBoolean(item?.dryRunSupported),
    via: asString(item?.via),
  }));
}

export function asDoctorCommandReport(payload: unknown): DoctorCommandReport | null {
  const record = asRecord(payload);
  const body =
    record !== null && "DoctorCommandReport" in record
      ? asRecord(record["DoctorCommandReport"])
      : record;
  if (body === null) {
    return null;
  }
  return {
    command: asString(body["command"]),
    dryRun: asBoolean(body["dryRun"]),
    candidateCount: asNumber(body["candidateCount"]),
    deletedCount: asNumber(body["deletedCount"]),
    failedCount: asNumber(body["failedCount"]),
    entries: asArrayOf<Record<string, unknown>>(body["entries"], [
      "DoctorCommandEntryList",
      "DoctorCommandEntry",
      "ArrayList",
      "entries",
    ]).map((item) => ({
      path: asString(item?.path),
      sizeBytes: asNumber(item?.sizeBytes),
      status: asString(item?.status),
      detail: asString(item?.detail),
    })),
  };
}

export function asVariantSummaries(payload: unknown): VariantSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "VariantSummaryList",
    "VariantSummary",
    "ArrayList",
    "variantSummaryList",
    "variants",
  ]).map((item) => ({
    name: asString(item?.name),
    resource: asString(item?.resource),
    stylesheet: asString(item?.stylesheet),
    contentTypes: asNumberArray(item?.contentTypes),
    processed: item?.processed === true,
    newTemplateName: asString(item?.newTemplateName),
    errors: asStringArray(item?.errors),
  }));
}
