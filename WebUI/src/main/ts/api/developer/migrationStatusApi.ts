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
 * See the License for the specific terms and conditions of the License.
 */

/**
 * Typed client for the operator legacy definition-XML migration readiness
 * status (rest {@code LegacyDefinitionXmlMigrationResource}, parent #2626,
 * UI slice #7632).
 *
 * <pre>
 *   GET  /services/migration/legacy-definition-xml/status
 * </pre>
 *
 * AuthZ (server): Admin role only (403 otherwise). Fail-closed-safe for the
 * Design legacy banner: any failure (forbidden, unavailable, offline) means
 * the caller keeps the assembler-id heuristic and renders no live counts —
 * this module never swallows the error, the banner decides the fallback.
 *
 * <p>Wire root follows the rest {@code JacksonContextResolver}
 * WRAP/UNWRAP_ROOT_VALUE contract (same as templateVersionsApi): the live
 * body arrives wrapped in its {@code LegacyDefinitionXmlStatus} root; readers
 * also accept a flat body so unit tests and already-unwrapped proxies keep
 * working.
 */

import { get } from "../client";
import { PATHS } from "../paths";

/** Jackson root for the migration status body (WRAP_VALUE on GET). */
export const MIGRATION_STATUS_ROOT = "LegacyDefinitionXmlStatus";

/**
 * Normalized operator migration-readiness status (mirrors rest
 * {@code LegacyDefinitionXmlStatus}; the banner only needs the fields below,
 * so the bounded file listing is intentionally not modeled here).
 */
export interface MigrationStatus {
  generatedAt?: string | null;
  detectionRan: boolean;
  detectionSource?: string | null;
  stale: boolean;
  clean: boolean;
  legacyFileCount: number;
  malformedFileCount: number;
  widgetCount: number;
  pageCount: number;
  gadgetCount: number;
  otherXmlCount: number;
  guidanceDocIds: string[];
  summary?: string | null;
  findingsTruncated: boolean;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/** Coerce a wire count to a non-negative whole number (missing/garbage → 0). */
export function toNonNegativeCount(value: unknown): number {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 0) {
    return 0;
  }
  return Math.floor(n);
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((v): v is string => typeof v === "string");
}

/**
 * Normalize a status response to a flat {@link MigrationStatus}. Prefers the
 * {@code {"LegacyDefinitionXmlStatus": {…}}} envelope (live GET shape); also
 * accepts a flat body.
 */
export function unwrapMigrationStatus(payload: unknown): MigrationStatus {
  const root = asRecord(payload);
  const nested =
    root == null ? null : asRecord(root[MIGRATION_STATUS_ROOT]);
  const body = (nested ?? root ?? {}) as Partial<MigrationStatus> & {
    generatedAt?: unknown;
    detectionSource?: unknown;
    summary?: unknown;
  };
  return {
    generatedAt:
      typeof body.generatedAt === "string" ? body.generatedAt : null,
    detectionRan: body.detectionRan === true,
    detectionSource:
      typeof body.detectionSource === "string" ? body.detectionSource : null,
    stale: body.stale === true,
    clean: body.clean === true,
    legacyFileCount: toNonNegativeCount(body.legacyFileCount),
    malformedFileCount: toNonNegativeCount(body.malformedFileCount),
    widgetCount: toNonNegativeCount(body.widgetCount),
    pageCount: toNonNegativeCount(body.pageCount),
    gadgetCount: toNonNegativeCount(body.gadgetCount),
    otherXmlCount: toNonNegativeCount(body.otherXmlCount),
    guidanceDocIds: toStringArray(body.guidanceDocIds),
    summary: typeof body.summary === "string" ? body.summary : null,
    findingsTruncated: body.findingsTruncated === true,
  };
}

/**
 * GET /services/migration/legacy-definition-xml/status — normalized status.
 * Throws {@code ApiError} / {@code SessionRedirectError} on failure; the
 * Design banner treats every failure as heuristic fallback (#7632).
 */
export async function getMigrationStatus(): Promise<MigrationStatus> {
  const payload = await get<unknown>(
    PATHS.MIGRATION_LEGACY_DEFINITION_XML_STATUS,
  );
  return unwrapMigrationStatus(payload);
}
