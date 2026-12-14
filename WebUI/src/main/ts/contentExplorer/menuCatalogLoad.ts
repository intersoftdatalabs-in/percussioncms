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
 * Explorer toolbar catalog load (#3379 / parent #2730).
 *
 * <p>Always starts from {@code GET /actions/find} so MENU parents stay
 * nested. {@code POST /actions/find/types} is a flat content-type list
 * and must never replace the cascade (that dump is what human QA saw on
 * #2783). Extra type menus are merged under an existing New/Content MENU
 * or dropped — they are not appended as top-level toolbar buttons.</p>
 */

import {
  findActions,
  findAllowedContentTypeMenus,
  findAllowedTemplateMenus,
  mapActionMenusToMenuActions,
} from "../api/contentExplorer/actionMenuApi";
import {
  parseExplorerContentId,
} from "../api/contentExplorer/pathItemId";
import type { MenuAction, PSPathItem } from "../api/contentExplorer/types";
import { SPA_SHELL_UI_MODE_NAME } from "./menuVisibility";
import { isWorkflowEligibleItem } from "./workflowEligibility";

export { parseExplorerContentId };

function isCascadeParent(action: MenuAction): boolean {
  const type = (action.menuType ?? "").toUpperCase();
  return type === "MENU" || type === "CONTEXTMENU" || type === "DYNAMICMENU";
}

function collectActionNames(actions: MenuAction[], into: Set<string>): void {
  for (const action of actions) {
    if (action?.name) {
      into.add(action.name);
    }
    if (action.children?.length) {
      collectActionNames(action.children, into);
    }
  }
}

/**
 * Normalized {@code name} keys that host leftover content-type MENUITEMs.
 * Underscores/spaces/hyphens are stripped before compare, so {@code new_item}
 * matches {@code newitem}. Include common synonyms (create) for localized or
 * custom New/Create menus.
 */
export const NEW_ITEM_HOST_PREFERRED_KEYS: readonly string[] = [
  "new",
  "newitem",
  "contenttypes",
  "content",
  "create",
  "create_new_item",
  "createnewitem",
];

export function isNewItemHostName(name: string | undefined | null): boolean {
  const key = (name ?? "").replace(/[\s_-]/g, "").toLowerCase();
  return (NEW_ITEM_HOST_PREFERRED_KEYS as readonly string[]).includes(key);
}

/** Normalized names of Preview MENU parents that host template children. */
export const PREVIEW_HOST_PREFERRED_KEYS: readonly string[] = [
  "itempreview",
  "enterprisepreview",
  "corporatepreview",
  "preview",
  "slotitempreview",
];

/** Normalized names of Active Assembly MENU parents that host AA templates. */
export const AA_HOST_PREFERRED_KEYS: readonly string[] = [
  "itemactiveassembly",
  "enterpriseitemactiveassembly",
  "corporateitemactiveassembly",
  "itemassembly",
];

const NEW_ITEM_HOST_LABEL = /new|create/i;

function findNewItemHost(tree: MenuAction[]): MenuAction | null {
  const stack = [...tree];
  let fallback: MenuAction | null = null;
  while (stack.length > 0) {
    const node = stack.shift()!;
    if (isCascadeParent(node)) {
      const key = node.name.replace(/[\s_-]/g, "").toLowerCase();
      if (
        NEW_ITEM_HOST_PREFERRED_KEYS.includes(key) ||
        NEW_ITEM_HOST_LABEL.test(node.label ?? node.name)
      ) {
        return node;
      }
      if (fallback == null) {
        fallback = node;
      }
    }
    if (node.children?.length) {
      stack.push(...node.children);
    }
  }
  return fallback;
}

function cloneAction(action: MenuAction): MenuAction {
  return {
    ...action,
    children: action.children?.map(cloneAction),
  };
}

/**
 * Merge per-content-type menus into the cascading {@code find()} tree
 * without flattening. Pure: does not mutate inputs.
 */
export function mergeContentTypeMenusIntoCatalog(
  tree: MenuAction[],
  typeMenus: MenuAction[],
): MenuAction[] {
  if (typeMenus.length === 0) {
    return tree.slice();
  }
  const out = tree.map(cloneAction);
  const known = new Set<string>();
  collectActionNames(out, known);

  const extraParents: MenuAction[] = [];
  const extraLeaves: MenuAction[] = [];
  for (const menu of typeMenus) {
    if (!menu?.name || known.has(menu.name)) {
      continue;
    }
    const copy = cloneAction(menu);
    if ((copy.children?.length ?? 0) > 0 || isCascadeParent(copy)) {
      extraParents.push(copy);
    } else {
      extraLeaves.push(copy);
    }
  }

  if (extraLeaves.length > 0) {
    const host = findNewItemHost(out) ?? extraParents.find(isCascadeParent);
    if (host) {
      host.children = [...(host.children ?? []), ...extraLeaves];
    }
    // Else drop leftover leaves — do not dump them as top-level buttons.
  }

  return extraParents.length > 0 ? [...out, ...extraParents] : out;
}

function findPreviewHost(tree: MenuAction[]): MenuAction | null {
  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.shift()!;
    if (isCascadeParent(node)) {
      const key = node.name.replace(/[\s_-]/g, "").toLowerCase();
      if (PREVIEW_HOST_PREFERRED_KEYS.includes(key)) {
        return node;
      }
    }
    if (node.children?.length) {
      stack.push(...node.children);
    }
  }
  return null;
}

/**
 * Merge template preview menus under an existing Preview MENU parent.
 * Does not flatten leftover leaves onto the toolbar.
 */
export function mergeTemplateMenusIntoCatalog(
  tree: MenuAction[],
  templateMenus: MenuAction[],
): MenuAction[] {
  if (templateMenus.length === 0) {
    return tree.slice();
  }
  const out = tree.map(cloneAction);
  const known = new Set<string>();
  collectActionNames(out, known);
  const extra: MenuAction[] = [];
  for (const menu of templateMenus) {
    if (!menu?.name || known.has(menu.name)) {
      continue;
    }
    extra.push(cloneAction(menu));
  }
  if (extra.length === 0) {
    return out;
  }
  const host = findPreviewHost(out);
  if (host) {
    host.children = [...(host.children ?? []), ...extra];
    return out;
  }
  return out;
}

function findAaHost(tree: MenuAction[]): MenuAction | null {
  const stack = [...tree];
  while (stack.length > 0) {
    const node = stack.shift()!;
    if (isCascadeParent(node)) {
      const key = node.name.replace(/[\s_-]/g, "").toLowerCase();
      if (AA_HOST_PREFERRED_KEYS.includes(key)) {
        return node;
      }
    }
    if (node.children?.length) {
      stack.push(...node.children);
    }
  }
  return null;
}

/**
 * Merge {@code isAA} template menus under an Active Assembly MENU parent.
 * Same template names may also live under Preview — they are still attached
 * here so AA children open the assembly host.
 */
export function mergeAaTemplateMenusIntoCatalog(
  tree: MenuAction[],
  templateMenus: MenuAction[],
): MenuAction[] {
  if (templateMenus.length === 0) {
    return tree.slice();
  }
  const out = tree.map(cloneAction);
  const extra = templateMenus.filter((m) => m?.name).map(cloneAction);
  const host = findAaHost(out);
  if (!host || extra.length === 0) {
    return out;
  }
  const existing = new Set((host.children ?? []).map((c) => c.name));
  host.children = [
    ...(host.children ?? []),
    ...extra.filter((e) => !existing.has(e.name)),
  ];
  return out;
}

/**
 * Catalog actions retired from the modern Explorer (#8116, parent #4530).
 * {@code aa_table_editor} is an Active Assembly main-area (IAMAIN-only)
 * entry with no SPA host; it is dropped from the catalog so the toolbar
 * and context menu never offer a dead stub. Dispatch keeps an explicit
 * retired message for stale references (see the dispatch guard in
 * actionDispatch, which imports {@link RETIRED_CATALOG_ACTION_NAMES}).
 */
export const RETIRED_CATALOG_ACTION_NAMES: readonly string[] = [
  "aa_table_editor",
];

/** Normalized key for retired-action compare (case/space/dash/underscore blind). */
function retiredActionKey(name: string | undefined | null): string {
  return (name ?? "").replace(/[\s_-]/g, "").toLowerCase();
}

/** True when the catalog name is a retired Explorer action. */
export function isRetiredCatalogActionName(
  name: string | undefined | null,
): boolean {
  const key = retiredActionKey(name);
  return RETIRED_CATALOG_ACTION_NAMES.some(
    (retired) => retiredActionKey(retired) === key,
  );
}

/**
 * Drop retired actions from a menu tree, recursively. Pure: returns a new
 * tree and never mutates the input.
 */
export function removeRetiredCatalogActions(
  tree: MenuAction[],
): MenuAction[] {
  const prune = (actions: MenuAction[]): MenuAction[] => {
    const out: MenuAction[] = [];
    for (const action of actions) {
      if (isRetiredCatalogActionName(action?.name)) {
        continue;
      }
      const children = action.children?.length
        ? prune(action.children)
        : action.children;
      out.push(
        children === action.children ? action : { ...action, children },
      );
    }
    return out;
  };
  return prune(tree);
}

/**
 * Product default for Explorer toolbar / context-menu catalog load.
 *
 * <p>Always uses the cascading {@code GET /actions/find} tree scoped to
 * the SPA shell UI mode ({@code ?uiMode=} carries the shell claim, #6619:
 * menus scoped exclusively to other Workbench modes never reach the
 * toolbar). Per-content-type menus from
 * {@code POST /actions/find/types} are merged under existing MENU
 * parents — they never replace the cascade (that replacement dumped
 * children as top-level toolbar buttons). Desktop-only / surface
 * enablement is applied by the shell after load via
 * {@link filterToolbarActions} / {@link filterContextMenuActions}.</p>
 */
export async function loadExplorerMenuCatalog(
  item: PSPathItem | null,
): Promise<MenuAction[]> {
  const menus = await findActions({ uiMode: SPA_SHELL_UI_MODE_NAME });
  const tree = removeRetiredCatalogActions(
    mapActionMenusToMenuActions(menus),
  );
  const contentId =
    item && isWorkflowEligibleItem(item)
      ? parseExplorerContentId(item.id)
      : null;
  if (contentId == null) {
    return tree;
  }
  let merged = tree;
  try {
    const typeMenus = mapActionMenusToMenuActions(
      await findAllowedContentTypeMenus([contentId]),
    );
    merged = mergeContentTypeMenusIntoCatalog(merged, typeMenus);
  } catch (err: unknown) {
    console.warn(
      "[ContentExplorerShell] content-type menus load failed; keeping find() cascade",
      err instanceof Error ? err.message : String(err),
    );
  }
  try {
    const templateMenus = mapActionMenusToMenuActions(
      await findAllowedTemplateMenus(contentId, false),
    );
    merged = mergeTemplateMenusIntoCatalog(merged, templateMenus);
  } catch (err: unknown) {
    console.warn(
      "[ContentExplorerShell] template menus load failed; keeping catalog",
      err instanceof Error ? err.message : String(err),
    );
  }
  try {
    const aaMenus = mapActionMenusToMenuActions(
      await findAllowedTemplateMenus(contentId, true),
    );
    return mergeAaTemplateMenusIntoCatalog(merged, aaMenus);
  } catch (err: unknown) {
    console.warn(
      "[ContentExplorerShell] AA template menus load failed; keeping catalog",
      err instanceof Error ? err.message : String(err),
    );
    return merged;
  }
}
