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

/**
 * Structured design capability gap (REST-GAPS-01).
 * Wire shape on every migrated Developer detail DTO (Content Type plus its
 * nested field-control / item-exit / rule-expression DTOs, Template, Slot,
 * Shared Field group plus control properties, System Definition plus nested
 * control-properties / stylesheets / application-flow DTOs, CE Control,
 * Locale, Server Config, Pipeline Application, Application File,
 * Relationship Type, Search, View): `{ code, message }`. Backend DTOs are
 * `List<DesignGap>` (`com.percussion.rest.DesignGap`) — no raw strings.
 *
 * <p>Legacy free-text entries (bare string, single string in an array or JAXB
 * envelope) are coerced to `{ message }` only by {@link normalizeDesignGapList}
 * at API wire boundaries. DTOs and the presentation helpers below carry
 * {@link DesignGap} only (#9073).
 */
export interface DesignGap {
  code?: string;
  message?: string;
}

/**
 * Coerce one wire entry to a structured gap. Legacy free-text strings become
 * `{ message }` (blank strings drop); objects keep only string `code` /
 * `message` fields. Anything else is not a gap and returns `null`.
 */
export function toDesignGap(entry: unknown): DesignGap | null {
  if (typeof entry === "string") {
    return entry.trim() ? { message: entry } : null;
  }
  if (entry == null || typeof entry !== "object" || Array.isArray(entry)) {
    return null;
  }
  const obj = entry as Record<string, unknown>;
  const gap: DesignGap = {};
  if (typeof obj.code === "string") {
    gap.code = obj.code;
  }
  if (typeof obj.message === "string") {
    gap.message = obj.message;
  }
  return gap.code !== undefined || gap.message !== undefined ? gap : null;
}

const DESIGN_GAP_WRAP_KEYS = ["DesignGap", "designGap", "designGaps"];

/**
 * Normalize a wire {@code designGaps} payload to structured gaps — array,
 * JAXB envelope ({@code {DesignGap: …}}), single {@code {code,message}} or
 * legacy string, or empty-collection bean. This is the only wire boundary
 * that still accepts legacy strings; callers receive {@link DesignGap} only.
 */
function singleDesignGap(gap: DesignGap | null): DesignGap[] {
  return gap ? [gap] : [];
}

/** JAXB envelope ({@code {DesignGap: …}}) or {@code null} when no wrap key matches. */
function designGapsFromEnvelope(obj: Record<string, unknown>): DesignGap[] | null {
  for (const key of DESIGN_GAP_WRAP_KEYS) {
    if (!(key in obj)) {
      continue;
    }
    const inner = obj[key];
    if (inner == null) {
      continue;
    }
    if (typeof inner === "string" || Array.isArray(inner)) {
      return normalizeDesignGapList(inner);
    }
    if (typeof inner === "object") {
      return singleDesignGap(toDesignGap(inner));
    }
  }
  return null;
}

export function normalizeDesignGapList(raw: unknown): DesignGap[] {
  if (typeof raw === "string") {
    return singleDesignGap(toDesignGap(raw));
  }
  if (Array.isArray(raw)) {
    return raw
      .map((entry) => toDesignGap(entry))
      .filter((gap): gap is DesignGap => gap != null);
  }
  if (raw == null || typeof raw !== "object") {
    return [];
  }
  const obj = raw as Record<string, unknown>;
  const envelope = designGapsFromEnvelope(obj);
  if (envelope != null) {
    return envelope;
  }
  if ("empty" in obj && typeof obj.empty === "boolean") {
    const rest = Object.keys(obj).filter((k) => k !== "empty");
    if (rest.length === 0) {
      return [];
    }
  }
  return singleDesignGap(toDesignGap(obj));
}

/** Prefer human message; fall back to code. */
export function formatDesignGap(gap: DesignGap | null | undefined): string {
  if (gap == null) {
    return "";
  }
  const message = (gap.message ?? "").trim();
  if (message) {
    return message;
  }
  return (gap.code ?? "").trim();
}

/** Stable list key: code → message → index. */
export function designGapKey(gap: DesignGap | null | undefined, index: number): string {
  if (gap == null) {
    return String(index);
  }
  const code = (gap.code ?? "").trim();
  if (code) {
    return code;
  }
  const message = (gap.message ?? "").trim();
  return message || String(index);
}

/** Optional machine code for data attributes / grouping. */
export function designGapCode(gap: DesignGap | null | undefined): string | undefined {
  if (gap == null) {
    return undefined;
  }
  const code = (gap.code ?? "").trim();
  return code || undefined;
}
