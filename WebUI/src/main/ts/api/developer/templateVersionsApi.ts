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
 * Typed client for the durable template version history REST API
 * (rest TemplateVersionResource, #7546 slice #7569, UI slice #7570).
 *
 * <pre>
 *   GET  /services/template-versions?templateId={id}
 *   GET  /services/template-versions/{templateId}/{revision}
 *   GET  /services/template-versions/{templateId}/compare?from={v}&to={v}
 *   POST /services/template-versions/{templateId}/restore   {"TemplateVersionRestoreRequest":{"revision": N}}
 * </pre>
 *
 * AuthZ (server): reads need the Admin role or role property
 * {@code sys_securityAuditLogViewer}; restore needs the Admin role plus the
 * template design-session lock held by the current user (HTTP 409 otherwise).
 *
 * <p>Wire roots follow the rest {@code JacksonContextResolver}
 * WRAP/UNWRAP_ROOT_VALUE contract (same as TemplateDetail/action menus):
 * the restore request must be wrapped in its {@code TemplateVersionRestoreRequest}
 * root (a flat body fails deserialization); the comparison response arrives
 * wrapped in its {@code TemplateVersionComparison} root; single
 * {@code PSTemplateVersion} bodies (GET one, POST restore) arrive wrapped in
 * their {@code PSTemplateVersion} root; version lists arrive as
 * {@code {"ArrayList": [...]}}. Readers prefer each envelope and still accept
 * a flat body so unit tests and already-unwrapped proxies keep working.
 */

import { get, post } from "../client";
import { PATHS } from "../paths";

/** One durable template revision (mirrors {@code PSTemplateVersion}). */
export interface TemplateVersionSnapshot {
  templateId: number;
  templateName?: string | null;
  versionNumber: number;
  actor?: string | null;
  capturedAt?: string | null;
  designXml?: string | null;
  label?: string | null;
  assembler?: string | null;
  outputFormat?: string | null;
  bindingCount?: number | null;
  slotCount?: number | null;
  templateTextLength?: number | null;
}

/** Field-level change notes between two revisions. */
export interface TemplateVersionComparison {
  templateId: number;
  fromRevision: number;
  toRevision: number;
  notes: string[];
}

/** Jackson / JAXB root for {@code TemplateVersionRestoreRequest} (UNWRAP_ROOT_VALUE on POST). */
export const TEMPLATE_VERSION_RESTORE_ROOT = "TemplateVersionRestoreRequest";

/** Jackson root for single {@code PSTemplateVersion} bodies (GET one, POST restore). */
export const TEMPLATE_VERSION_SNAPSHOT_ROOT = "PSTemplateVersion";

/** Jackson root for {@code TemplateVersionComparison} (WRAP_ROOT_VALUE on GET compare). */
export const TEMPLATE_VERSION_COMPARISON_ROOT = "TemplateVersionComparison";

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value != null && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

/**
 * Wire JSON for POST restore — a flat body fails UNWRAP_ROOT_VALUE
 * deserialization on the server, so the revision nests under its root.
 */
export function wrapRestoreForWire(
  revision: number,
): Record<string, { revision: number }> {
  return { [TEMPLATE_VERSION_RESTORE_ROOT]: { revision } };
}

/**
 * Normalize a GET compare response to a flat {@link TemplateVersionComparison}.
 * Prefers the {@code {"TemplateVersionComparison": {…}}} envelope; also accepts
 * a flat body (unit tests / proxies that already unwrapped). Notes tolerate the
 * JAXB single-element collapse: one note arrives as a bare string, several as
 * an array (same variance as #6477 slot/binding collections).
 */
export function unwrapComparison(payload: unknown): TemplateVersionComparison {
  const root = asRecord(payload);
  const nested = root == null ? null : asRecord(root[TEMPLATE_VERSION_COMPARISON_ROOT]);
  const body = (nested ?? root ?? {}) as Partial<TemplateVersionComparison> & {
    notes?: unknown;
  };
  const rawNotes = body.notes;
  const notes = Array.isArray(rawNotes)
    ? rawNotes.filter((n): n is string => typeof n === "string")
    : typeof rawNotes === "string"
      ? [rawNotes]
      : [];
  return {
    templateId: typeof body.templateId === "number" ? body.templateId : NaN,
    fromRevision: typeof body.fromRevision === "number" ? body.fromRevision : NaN,
    toRevision: typeof body.toRevision === "number" ? body.toRevision : NaN,
    notes,
  };
}

/** Envelope keys a version-list response may nest the array under. */
const VERSION_LIST_WRAP_KEYS = [
  "ArrayList",
  "arrayList",
  "items",
  "versions",
] as const;

function asSnapshotArray(payload: unknown): TemplateVersionSnapshot[] {
  if (payload == null) return [];
  if (Array.isArray(payload)) return payload as TemplateVersionSnapshot[];
  const root = asRecord(payload);
  if (root) {
    for (const key of VERSION_LIST_WRAP_KEYS) {
      const nested = root[key];
      if (Array.isArray(nested)) return nested as TemplateVersionSnapshot[];
    }
    return [payload as TemplateVersionSnapshot];
  }
  return [];
}

/**
 * Normalize a single-version response to a flat {@link TemplateVersionSnapshot}.
 * Prefers the {@code {"PSTemplateVersion": {…}}} envelope (live GET one and
 * POST restore shape); also accepts a flat body.
 */
export function unwrapSnapshot(payload: unknown): TemplateVersionSnapshot {
  const root = asRecord(payload);
  const nested =
    root == null ? null : asRecord(root[TEMPLATE_VERSION_SNAPSHOT_ROOT]);
  return (nested ?? root ?? {}) as unknown as TemplateVersionSnapshot;
}

/** GET /services/template-versions?templateId={id} — oldest revision first. */
export async function listTemplateVersions(
  templateId: number,
): Promise<TemplateVersionSnapshot[]> {
  const q = new URLSearchParams({ templateId: String(templateId) });
  const payload = await get<unknown>(
    `${PATHS.TEMPLATE_VERSIONS}?${q.toString()}`,
  );
  return asSnapshotArray(payload);
}

/** GET /services/template-versions/{templateId}/{revision}. */
export async function getTemplateVersion(
  templateId: number,
  revision: number,
): Promise<TemplateVersionSnapshot> {
  const payload = await get<unknown>(
    `${PATHS.TEMPLATE_VERSIONS}/${templateId}/${revision}`,
  );
  return unwrapSnapshot(payload);
}

/**
 * GET /services/template-versions/{templateId}/compare?from={v}&to={v} —
 * field-level change notes from one revision to another.
 */
export async function compareTemplateVersions(
  templateId: number,
  fromRevision: number,
  toRevision: number,
): Promise<TemplateVersionComparison> {
  const q = new URLSearchParams({
    from: String(fromRevision),
    to: String(toRevision),
  });
  const payload = await get<unknown>(
    `${PATHS.TEMPLATE_VERSIONS}/${templateId}/compare?${q.toString()}`,
  );
  return unwrapComparison(payload);
}

/**
 * POST /services/template-versions/{templateId}/restore — writes a new head
 * revision from the stored definition (history stays append-only). The caller
 * must hold the template design-session lock ({@code lockTemplate}); HTTP 409
 * when another session holds it. Returns the newly written snapshot.
 */
export async function restoreTemplateVersion(
  templateId: number,
  revision: number,
): Promise<TemplateVersionSnapshot> {
  const payload = await post<unknown>(
    `${PATHS.TEMPLATE_VERSIONS}/${templateId}/restore`,
    wrapRestoreForWire(revision),
  );
  return unwrapSnapshot(payload);
}
