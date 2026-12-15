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
 * Wire types and defensive normalizers for the unified Admin Doctor +
 * Variant Migration REST surfaces (#8197, #8176).
 *
 * <p>REST {@code JacksonContextResolver} enables {@code WRAP_ROOT_VALUE}, so
 * responses may arrive as a raw JSON array or wrapped as
 * {@code {"ArrayList":[…]}} / a single-item object. Every normalizer accepts
 * both shapes and never throws on unexpected data.
 */

export interface DoctorCommandSummary {
  name: string;
  description: string;
  mutating: boolean;
}

export interface DoctorCommandEntry {
  status: string;
  id: string;
  message: string;
  path: string;
  detail: string;
  sizeBytes: number;
}

export interface DoctorCommandReport {
  command: string;
  installRoot: string;
  dryRun: boolean;
  healthy: boolean | null;
  phase: string;
  checkCount: number;
  passCount: number;
  warnCount: number;
  failCount: number;
  skipCount: number;
  infoCount: number;
  candidateCount: number;
  changedCount: number;
  wouldChangeCount: number;
  failedCount: number;
  totalBytes: number;
  entries: DoctorCommandEntry[];
}

export interface DoctorFixSummary {
  fixName: string;
}

export interface DoctorFixResult {
  status?: string;
  itemId?: string;
  message?: string;
}

export interface DoctorFixReport {
  fixName: string;
  results: DoctorFixResult[];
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

function asInt(value: unknown): number {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return 0;
}

function asNullableBoolean(value: unknown): boolean | null {
  return typeof value === "boolean" ? value : null;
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

export function asDoctorCommands(payload: unknown): DoctorCommandSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "DoctorCommandSummaryList",
    "DoctorCommandSummary",
    "ArrayList",
    "doctorCommandSummaryList",
    "commands",
  ]).map((item) => ({
    name: asString(item?.name),
    description: asString(item?.description),
    mutating: item?.mutating === true,
  }));
}

function asDoctorCommandEntries(raw: unknown): DoctorCommandEntry[] {
  return asArrayOf<Record<string, unknown>>(raw, [
    "DoctorCommandEntryList",
    "DoctorCommandEntry",
    "ArrayList",
    "entries",
  ]).map((item) => ({
    status: asString(item?.status),
    id: asString(item?.id),
    message: asString(item?.message),
    path: asString(item?.path),
    detail: asString(item?.detail),
    sizeBytes: asInt(item?.sizeBytes),
  }));
}

export function asDoctorCommandReport(payload: unknown): DoctorCommandReport {
  const wrapped = asRecord(payload);
  let item: Record<string, unknown> | null = null;
  if (wrapped) {
    for (const key of [
      "DoctorCommandReport",
      "doctorCommandReport",
      "report",
    ]) {
      const nested = asRecord(wrapped[key]);
      if (nested) {
        item = nested;
        break;
      }
    }
    if (!item && ("command" in wrapped || "dryRun" in wrapped)) {
      item = wrapped;
    }
  }
  const record = item ?? {};
  return {
    command: asString(record.command),
    installRoot: asString(record.installRoot),
    dryRun: record.dryRun === true,
    healthy: asNullableBoolean(record.healthy),
    phase: asString(record.phase),
    checkCount: asInt(record.checkCount),
    passCount: asInt(record.passCount),
    warnCount: asInt(record.warnCount),
    failCount: asInt(record.failCount),
    skipCount: asInt(record.skipCount),
    infoCount: asInt(record.infoCount),
    candidateCount: asInt(record.candidateCount),
    changedCount: asInt(record.changedCount),
    wouldChangeCount: asInt(record.wouldChangeCount),
    failedCount: asInt(record.failedCount),
    totalBytes: asInt(record.totalBytes),
    entries: asDoctorCommandEntries(record.entries),
  };
}

export function asDoctorFixes(payload: unknown): DoctorFixSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "DoctorFixSummaryList",
    "DoctorFixSummary",
    "ArrayList",
    "doctorFixSummaryList",
    "fixes",
  ]).map((item) => ({ fixName: asString(item?.fixName) }));
}

function asDoctorFixResults(raw: unknown): DoctorFixResult[] {
  return asArrayOf<Record<string, unknown>>(raw, [
    "DoctorFixResultList",
    "DoctorFixResult",
    "ArrayList",
    "results",
  ]).map((item) => ({
    status: asString(item?.status),
    itemId: asString(item?.itemId),
    message: asString(item?.message),
  }));
}

export function asDoctorFixReports(payload: unknown): DoctorFixReport[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "DoctorFixReportList",
    "DoctorFixReport",
    "ArrayList",
    "doctorFixReportList",
    "reports",
  ]).map((item) => ({
    fixName: asString(item?.fixName),
    results: asDoctorFixResults(item?.results),
  }));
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
