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

import { useMemo } from "react";
import type { DeveloperSection } from "../app/deepLinks/allowlists";
import type {
  CommunityVisibleObject,
} from "../api/developer/types";
import { useDeveloperShellContext } from "./DeveloperShellContext";
import { DEV_MSG } from "./messages";

/**
 * Cross-panel object deep-link hand-off (#8179 / parent #1690).
 *
 * Problems ("Open source") and the Community Visibility navigator hand a
 * targeted {@code (section, objectId)} selection to the shell; the peer panel
 * for {@code section} consumes it once (auto-select + open the referenced
 * object, or surface a missing-object notice) and the hand-off is cleared so
 * a later visit to the same tab does not re-open a stale object.
 */
export interface DeveloperObjectTarget {
  section: DeveloperSection;
  objectId: string;
  /** Monotonic id so repeat navigations to the same object re-trigger. */
  nonce: number;
}

/** Trimmed catalog token, or null when blank — never pass blanks downstream. */
export function normalizeObjectTargetId(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : null;
}

/**
 * Find the catalog row matching a deep-link target. Exact match first, then
 * case-insensitive (CMS names are case-sensitive tokens, but Problems rows
 * and visibility rows may differ in case from the catalog key).
 */
export function matchTargetRow<T>(
  rows: readonly T[],
  targetId: string,
  keyOf: (row: T) => string | null | undefined,
): T | undefined {
  const exact = rows.find((row) => {
    const key = keyOf(row);
    return key != null && key === targetId;
  });
  if (exact !== undefined) return exact;
  const lowered = targetId.toLowerCase();
  return rows.find((row) => {
    const key = keyOf(row);
    return key != null && key.toLowerCase() === lowered;
  });
}

/**
 * Consume-once view of the shell hand-off for one peer section. Returns null
 * outside a shell provider, when no hand-off is pending, or when the pending
 * hand-off targets a different section.
 */
export function useDeveloperObjectTarget(
  section: DeveloperSection,
): { objectId: string; consume: () => void } | null {
  const ctx = useDeveloperShellContext();
  const target = ctx?.objectTarget ?? null;
  const consume = ctx?.consumeObjectTarget;
  return useMemo(() => {
    if (!target || !consume || target.section !== section) return null;
    return { objectId: target.objectId, consume };
  }, [target, consume, section]);
}

/**
 * Missing-object notice for a consumed hand-off that matched nothing.
 * Substitutes the catalog token into {@code DEV_MSG.OBJ_TARGET_MISSING}.
 */
export function formatMissingTargetNotice(objectId: string): string {
  return DEV_MSG.OBJ_TARGET_MISSING.replace("{0}", objectId);
}

/**
 * Community visibility object type → Developer section (#8179). Keys are
 * normalized {@code ObjectTypeEnum} names (see
 * {@code communityVisibilityGroups.normalizeVisibilityTypeKey}).
 */
const COMMUNITY_TYPE_SECTIONS: Record<string, DeveloperSection> = {
  NODEDEF: "content-types",
  TEMPLATE: "templates",
  SLOT: "slots",
  DISPLAY_FORMAT: "display-formats",
  SEARCH_DEF: "searches",
  VIEW_DEF: "views",
  SITE: "sites",
  WORKFLOW: "workflows",
  ACTION: "action-menus",
  ITEM_FILTER: "item-filters",
};

/** Developer section whose catalog lists this visibility object type, if any. */
export function communityVisibilitySectionForType(
  type: string | null | undefined,
): DeveloperSection | null {
  const key = (type ?? "").trim().toUpperCase();
  if (!key) return null;
  return COMMUNITY_TYPE_SECTIONS[key] ?? null;
}

/**
 * Catalog token identifying a visible object for deep-linking: display name
 * first (matches peer-panel selection keys), then GUID string, then numeric
 * id. Peer panels surface a missing-object notice when nothing matches.
 */
export function communityVisibilityObjectId(
  o: CommunityVisibleObject,
): string | null {
  if (!o) return null;
  const name = (o.name ?? "").trim();
  if (name) return name;
  const guid = (o.guid?.stringValue ?? "").trim();
  if (guid) return guid;
  if (o.id != null) return String(o.id);
  return null;
}
