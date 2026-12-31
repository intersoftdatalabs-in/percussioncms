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
 * Pure persisted page-template switch model for the visual editor
 * (#9661, parent #8960).
 *
 * <p>The AssemblyHost preview template selector only changes the
 * preview assembly template; it never writes the page's persisted
 * {@code templateid}. This module owns the two decisions the
 * persisted switch needs before the existing page
 * {@code changeTemplate} PUT is sent:</p>
 * <ul>
 *   <li>which saved page-owned (unlocked) region overrides exist and
 *       which of them may not map onto a target template, for the
 *       confirmation warning; and</li>
 *   <li>whether the live session state allows the switch at all
 *       (page item, edit session, clean drafts, no competing write).</li>
 * </ul>
 *
 * <p>Region names are CMS logical region identifiers, never OS paths,
 * so the only normalization here is surrounding-whitespace trimming.</p>
 */

import type { PageRegionWire } from "../api/pages/pagesApi";
import { isPageRegionLocked } from "./pageLayoutOverrides";

/**
 * Saved page-owned region overrides at risk on a template switch:
 * unlocked regions (page-owned, or template-empty per the server's
 * {@code editable} flag) that carry at least one widget. Locked
 * template regions round-trip from the template definition itself, so
 * they are never page-owned overrides. Names keep document order and
 * are de-duplicated; blank names are skipped.
 */
export function pageOwnedOverrideRegionNames(
  regions: readonly PageRegionWire[],
): string[] {
  const names: string[] = [];
  const seen = new Set<string>();
  for (const region of regions) {
    const name = (region.name ?? "").trim();
    if (!name || seen.has(name)) {
      continue;
    }
    if (isPageRegionLocked(region)) {
      continue;
    }
    if ((region.widgets ?? []).length === 0) {
      continue;
    }
    seen.add(name);
    names.push(name);
  }
  return names;
}

/** Region-override summary for one prospective target template. */
export interface PageTemplateSwitchWarning {
  /** Every saved page-owned override region, in document order. */
  overrideNames: string[];
  /**
   * Overrides that may not map onto the target. When the target layout
   * is known this is the override set minus the target regions; when
   * it is unknown ({@code targetKnown=false}) every override is at
   * risk because nothing could be checked.
   */
  atRiskNames: string[];
  /** True when the target template's region names were loaded. */
  targetKnown: boolean;
  /**
   * True when the saved page regions were loaded. False when the
   * override document itself could not be read: no override names
   * are known, and the dialog warns generically instead of implying
   * the page has no overrides (Codex P2 round 3, #9661).
   */
  sourceKnown: boolean;
}

/**
 * Summarize the override risk for one target template.
 * {@code targetRegionNames} is {@code null} when the target layout
 * could not be loaded (the dialog then warns generically instead of
 * naming only the unmapped regions).
 */
export function summarizePageTemplateSwitch(
  regions: readonly PageRegionWire[],
  targetRegionNames: readonly string[] | null,
): PageTemplateSwitchWarning {
  const overrideNames = pageOwnedOverrideRegionNames(regions);
  if (targetRegionNames == null) {
    return {
      overrideNames,
      atRiskNames: [...overrideNames],
      targetKnown: false,
      sourceKnown: true,
    };
  }
  const target = new Set(
    targetRegionNames.map((name) => (name ?? "").trim()).filter(Boolean),
  );
  return {
    overrideNames,
    atRiskNames: overrideNames.filter((name) => !target.has(name)),
    targetKnown: true,
    sourceKnown: true,
  };
}

/** Why a persisted page-template switch refuses to start. */
export type PageTemplateSwitchBlockReason =
  | "not-page"
  | "preview-only"
  | "dirty"
  | "checked-out"
  | "write-locked"
  | "blank"
  | "unchanged"
  | "forbidden";

/**
 * Session guards for the persisted switch (#9661 acceptance 3).
 * Returns the first blocking reason, or {@code null} when the switch
 * may proceed. Order matters for the notice copy: a dirty session is
 * reported before a competing write so the author saves/discards
 * first, and the checkout lock outranks a transient busy flag.
 * {@code writeLocked} covers the host write locks that already
 * serialize same-item writes (revision write, publish action, slot
 * mutation, widget-asset scope change, in-flight saves).
 */
/** Session-only guards (no selection check) for opening the dialog. */
export function pageTemplateSwitchSessionBlockReason(input: {
  isPage: boolean;
  previewOnly: boolean;
  dirty: boolean;
  checkedOutToOther: boolean;
  writeLocked: boolean;
}): PageTemplateSwitchBlockReason | null {
  if (!input.isPage) {
    return "not-page";
  }
  if (input.previewOnly) {
    return "preview-only";
  }
  if (input.dirty) {
    return "dirty";
  }
  if (input.checkedOutToOther) {
    return "checked-out";
  }
  if (input.writeLocked) {
    return "write-locked";
  }
  return null;
}

export function pageTemplateSwitchBlockReason(input: {
  isPage: boolean;
  previewOnly: boolean;
  dirty: boolean;
  checkedOutToOther: boolean;
  writeLocked: boolean;
  selectedId: string;
  currentId: string;
  allowedIds: readonly string[];
}): PageTemplateSwitchBlockReason | null {
  const sessionBlock = pageTemplateSwitchSessionBlockReason(input);
  if (sessionBlock != null) {
    return sessionBlock;
  }
  const selected = (input.selectedId ?? "").trim();
  if (!selected) {
    return "blank";
  }
  const current = (input.currentId ?? "").trim();
  if (current && selected === current) {
    return "unchanged";
  }
  const allowed = new Set(
    input.allowedIds.map((id) => (id ?? "").trim()).filter(Boolean),
  );
  if (!allowed.has(selected)) {
    return "forbidden";
  }
  return null;
}
