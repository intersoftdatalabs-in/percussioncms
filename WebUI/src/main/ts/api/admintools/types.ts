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
 * Wire types and defensive normalizers for the Admin RxFix + Variant Migration
 * REST surfaces (#8176).
 *
 * <p>REST {@code JacksonContextResolver} enables {@code WRAP_ROOT_VALUE}, so
 * list responses may arrive as a raw JSON array or wrapped as
 * {@code {"ArrayList":[…]}} / a single-item object. Every normalizer accepts
 * both shapes and never throws on unexpected data.
 */

export interface RxFixSummary {
  fixName: string;
}

export interface RxFixResult {
  status?: string;
  itemId?: string;
  message?: string;
}

export interface RxFixReport {
  fixName: string;
  results: RxFixResult[];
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

export function asRxFixSummaries(payload: unknown): RxFixSummary[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "RxFixSummaryList",
    "RxFixSummary",
    "ArrayList",
    "rxFixSummaryList",
    "fixes",
  ]).map((item) => ({ fixName: asString(item?.fixName) }));
}

export function asRxFixReports(payload: unknown): RxFixReport[] {
  return asArrayOf<Record<string, unknown>>(payload, [
    "RxFixReportList",
    "RxFixReport",
    "ArrayList",
    "rxFixReportList",
    "reports",
  ]).map((item) => ({
    fixName: asString(item?.fixName),
    results: asRxFixResults(item?.results),
  }));
}

function asRxFixResults(raw: unknown): RxFixResult[] {
  return asArrayOf<Record<string, unknown>>(raw, [
    "RxFixResultList",
    "RxFixResult",
    "ArrayList",
  ]).map((item) => ({
    status: asString(item?.status),
    itemId: asString(item?.itemId),
    message: asString(item?.message),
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
