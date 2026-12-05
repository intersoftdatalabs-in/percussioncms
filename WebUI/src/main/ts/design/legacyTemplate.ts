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

import { templateAssemblerShortId } from "../developer/templateAssembler";
import {
  toNonNegativeCount,
  type MigrationStatus,
} from "../api/developer/migrationStatusApi";
import { DESIGN_MSG } from "./messages";

/**
 * Short assembler ids that mark a template as legacy-backed for Design-UI
 * deprecation surfacing (parent #2626 shim-6, issue #7611).
 *
 * <p>Only the compatibility XSL path qualifies. Modern text assemblers
 * (HTML-first, Markdown, Velocity), purpose assemblers (Page, Binary,
 * Dispatch, Database), and unknown custom extensions are not legacy-backed:
 * the banner must not fire for templates that are already on a supported
 * path or that the catalog cannot classify.
 */
export const LEGACY_BACKED_ASSEMBLER_IDS: readonly string[] = [
  "legacyAssembler",
];

/**
 * Runbook pointers surfaced by the legacy-backed banner. The Design SPA
 * cannot deep-link the product-docs site, so the banner names the stable
 * page ids / titles the operator opens in help.
 */
export const LEGACY_RUNBOOK_PAGE_ID = "admin-legacy-definition-xml-upgrade-path";
export const LEGACY_RUNBOOK_PAGE_TITLE = "Legacy definition XML upgrade path";
export const LEGACY_XSL_PAGE_ID = "admin-xsl-legacy-assembler";
export const LEGACY_XSL_PAGE_TITLE = "XSL and legacyAssembler support";

/**
 * True when a raw template-detail assembler value resolves to a
 * legacy-backed assembler. Blank, missing, non-string, and non-legacy
 * values yield {@code false}.
 */
export function isLegacyBackedAssembler(raw: unknown): boolean {
  const shortId = templateAssemblerShortId(raw);
  if (shortId == null) {
    return false;
  }
  return (LEGACY_BACKED_ASSEMBLER_IDS as readonly string[]).includes(shortId);
}

/**
 * True when a template detail is legacy-backed (deprecation banner applies).
 * Nullish details yield {@code false} so the banner never fires before the
 * editor load completes.
 */
export function isLegacyBackedTemplate(
  detail: { assembler?: string } | null | undefined,
): boolean {
  if (detail == null) {
    return false;
  }
  return isLegacyBackedAssembler(detail.assembler);
}

/**
 * Live per-kind counts the legacy banner renders when the operator migration
 * status endpoint is reachable (Admin session with a completed detection,
 * #7632 / parent #2626).
 */
export interface LiveMigrationCounts {
  legacyFileCount: number;
  malformedFileCount: number;
  widgetCount: number;
  pageCount: number;
  gadgetCount: number;
  clean: boolean;
  stale: boolean;
}

/**
 * Resolve banner migration state to live counts, or {@code null} when the
 * banner must keep the assembler-id heuristic body (fail-closed-safe
 * fallback): missing status, unreachable endpoint, or a status whose
 * detection never ran. A stale (failed-rescan fallback) status still
 * resolves to counts — the banner annotates them as last-known instead
 * of hiding them (#7638 / parent #2626).
 */
export function toLiveMigrationCounts(
  status: MigrationStatus | null | undefined,
): LiveMigrationCounts | null {
  if (status == null || status.detectionRan !== true) {
    return null;
  }
  return {
    legacyFileCount: toNonNegativeCount(status.legacyFileCount),
    malformedFileCount: toNonNegativeCount(status.malformedFileCount),
    widgetCount: toNonNegativeCount(status.widgetCount),
    pageCount: toNonNegativeCount(status.pageCount),
    gadgetCount: toNonNegativeCount(status.gadgetCount),
    clean: status.clean === true,
    stale: status.stale === true,
  };
}

/**
 * Human-readable provenance for the DAO detection that produced a migration
 * status, or {@code null} when the banner must keep the heuristic fallback
 * (missing status or a detection that never ran). Stale (failed-rescan
 * fallback) takes precedence over the raw source so operators never mistake
 * last-known counts for a fresh scan (#7646 / parent #2626).
 *
 * <p>Each label resolves through a {@code DESIGN_MSG} key (TMX-registered in
 * {@code CmsUi.tmx}, English fallback after {@code @}) so non-English
 * sessions translate the value while the banner keeps wrapping it in
 * {@code DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE} (#7655 / parent #2626).
 * The {@code UNAVAILABLE} source stays a literal: it only surfaces when a
 * detection ran yet reported no source, so it is a degraded-state marker
 * rather than a localizable provenance value.
 */
export function detectionProvenanceLabel(
  status: MigrationStatus | null | undefined,
): string | null {
  if (status == null || status.detectionRan !== true) {
    return null;
  }
  if (status.stale === true) {
    return DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_LAST_KNOWN;
  }
  switch (status.detectionSource) {
    case "LAST_POLL":
      return DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_LAST_POLL;
    case "ON_DEMAND":
      return DESIGN_MSG.LEGACY_BANNER_LIVE_PROVENANCE_ON_DEMAND;
    case "UNAVAILABLE":
      return "Detection unavailable";
    default:
      return null;
  }
}

/**
 * Known DAO detection sources (mirrors rest
 * {@code LegacyDefinitionXmlStatus#getDetectionSource}).
 */
const KNOWN_DETECTION_SOURCES: readonly string[] = [
  "LAST_POLL",
  "ON_DEMAND",
  "UNAVAILABLE",
];

/**
 * Count detection-source transitions across an ordered status history: the
 * number of times consecutive known sources differ (e.g. LAST_POLL →
 * ON_DEMAND). Missing statuses, detections that never ran, and blank/unknown
 * sources contribute no step and do not break the run — only consecutive
 * known sources are compared. Consecutive duplicates are not transitions.
 * Empty / single-known-source histories yield {@code 0}.
 * (#7646 / parent #2626, DAO rescan-provenance counter.)
 */
export function countDetectionSourceTransitions(
  history: readonly (MigrationStatus | null | undefined)[] | null | undefined,
): number {
  if (history == null) {
    return 0;
  }
  let transitions = 0;
  let previous: string | null = null;
  for (const entry of history) {
    if (entry == null || entry.detectionRan !== true) {
      continue;
    }
    const raw = entry.detectionSource;
    const source =
      typeof raw === "string" &&
      (KNOWN_DETECTION_SOURCES as readonly string[]).includes(raw)
        ? raw
        : null;
    if (source == null) {
      continue;
    }
    if (previous != null && previous !== source) {
      transitions += 1;
    }
    previous = source;
  }
  return transitions;
}
