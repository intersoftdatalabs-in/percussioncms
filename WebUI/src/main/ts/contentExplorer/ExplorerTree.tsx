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
 * Folder tree for the modern Content Explorer (US1 / T018).
 *
 * <p>Lazy children load — each node fetches its children on first expand.
 * Selection is reported back via {@link ExplorerTreeProps.onSelectFolder}.
 * Empty/error states use the shared TMX keys from {@link EXPLORER_MSG}.</p>
 */

import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { formatApiError } from "../api/client";
import { findChildren } from "../api/contentExplorer/pathApi";
import { addNewFolder } from "../api/contentExplorer/folderMutations";
import type { PSPathItem } from "../api/contentExplorer/types";
import { MKD_LANG_IGNORE_ATTR } from "../i18n/mkdLangIgnore";
import { message } from "../i18n/message";
import { isSafeExplorerTreeChild } from "./folderPath";
import {
  explorerSiteDisplayName,
  isExplorerSiteRootItem,
  resolveExplorerListPath,
} from "./sitePath";
import { isFolder } from "./selection";
import {
  ExplorerTreeInlineNewFolderRow,
  formatInlineNewFolderCommitError,
  formatInlineNewFolderFieldError,
  validateInlineNewFolderName,
} from "./ExplorerTreeInlineFolder";
import type { ExplorerTreeInlineCreateState } from "./ExplorerTreeInlineFolder";
import {
  emptyStateStyle,
  errorStateStyle,
  nodeLabelStyle,
  nodeRowStyle,
  treeStyle,
  treeToolbarStyle,
  treeToolbarButtonStyle,
  toggleStyle,
} from "./styles";
import { EXPLORER_MSG } from "./messages";
import {
  EXPLORER_DROP_HIGHLIGHT_OUTLINE,
  explorerDragOverAccepts,
  explorerDropHasItemTypes,
  explorerDropIsCopy,
  parseExplorerItemDrag,
  type ExplorerDragItem,
} from "./explorerDragDrop";

export interface ExplorerTreeProps {
  /** Roots to display (defaults to product root, fetched on first expand). */
  initialPath?: string;
  /**
   * Host root scoping (#8340). When supplied, top-level children outside
   * any allowed CMS root path are hidden (e.g. picker {@code roots="sites"}
   * or a multi-root set). Descendants stay under their allowed root.
   */
  rootPaths?: readonly string[];
  /** Currently selected folder path (controlled). */
  selectedPath: string | null;
  /** Fires when the user activates a folder row. */
  onSelectFolder: (path: string, folder: PSPathItem | null) => void;
  /**
   * Fires when the user toggles a folder. Parent uses this to refresh the
   * detail list when a new folder is selected.
   */
  onActivate?: (path: string, folder: PSPathItem) => void;
  /**
   * When this value changes (and is non-zero), reload children of the
   * selected folder, its tree parent, and the tree root even if they were
   * already loaded. Used after Create Folder (#3640), Rename (#3645 / #3652),
   * and Delete (#3646 / #3653) so the tree shows the new name (or drops the
   * deleted name) without a manual Refresh. Hosts should pass a dedicated
   * folder-mutation epoch, not the detail-list epoch.
   */
  childrenEpoch?: number;
  /**
   * Fires after an inline new-folder commit succeeds (#5882) so the host
   * can refresh surfaces the tree does not own (the detail list). The
   * tree reloads the parent node itself.
   */
  onFolderCreated?: (folder: PSPathItem) => void;
  /**
   * Fires when the user right-clicks (or keyboard-opens with the
   * context-menu key / Shift+F10) a tree folder row (#6826). The host
   * opens the server catalog context menu scoped to that folder —
   * the same surface {@code DetailList#onItemContextMenu} offers for
   * list rows. Coordinates are viewport client coordinates for menu
   * placement; keyboard opens derive them from the row rect.
   */
  onFolderContextMenu?: (
    folder: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  /**
   * In-explorer drag-and-drop (#8110). Fired when items are dropped onto
   * a folder row ({@code targetPath} is that folder). {@code copy} is
   * true when a modifier key (Ctrl / Cmd / Shift) was held.
   */
  onDropItems?: (
    items: ExplorerDragItem[],
    targetPath: string,
    copy: boolean,
    targetAccessLevel?: string | null,
  ) => void;
  /**
   * OS file drop (#8110). Fired when files from outside the browser are
   * dropped onto a folder row.
   */
  onDropFiles?: (
    files: File[],
    targetPath: string,
    targetAccessLevel?: string | null,
  ) => void;
}

/**
 * Canonical tree node key. CMS paths are URL-style {@code /} (not OS
 * separators). Collapse repository {@code //} prefixes and trailing slashes
 * so {@code //Assets} and {@code /Assets/} match {@code /Assets}.
 */
export function normalizeExplorerTreePathKey(
  path: string | null | undefined,
): string {
  const raw = String(path ?? "").trim().replace(/\\/g, "/");
  if (!raw || raw === "/") {
    return "/";
  }
  let p = raw.replace(/^[A-Za-z]:/, "");
  while (p.startsWith("//")) {
    p = p.slice(1);
  }
  if (!p.startsWith("/")) {
    p = `/${p}`;
  }
  p = p.replace(/\/{2,}/g, "/");
  return p.replace(/\/+$/, "") || "/";
}

/**
 * Parent of a CMS tree path ({@code /Sites/Foo} → {@code /Sites}).
 * Root {@code /} has no parent.
 */
export function parentExplorerTreePath(
  path: string | null | undefined,
): string | null {
  const n = normalizeExplorerTreePathKey(path);
  if (n === "/") {
    return null;
  }
  const i = n.lastIndexOf("/");
  if (i <= 0) {
    return "/";
  }
  return n.slice(0, i) || "/";
}

/** Immediate parent of a canonical tree path ({@code /} for roots). */
export function parentExplorerTreePathKey(
  path: string | null | undefined,
): string {
  return parentExplorerTreePath(path) ?? "/";
}

function pathKeyMatches(
  candidate: string | null | undefined,
  wanted: ReadonlySet<string>,
): boolean {
  if (candidate == null || String(candidate).trim().length === 0) {
    return false;
  }
  return wanted.has(normalizeExplorerTreePathKey(candidate));
}

function lookupNodeKey(
  record: Record<string, unknown>,
  path: string | null | undefined,
): string | undefined {
  const target = normalizeExplorerTreePathKey(path);
  return Object.keys(record).find(
    (key) => normalizeExplorerTreePathKey(key) === target,
  );
}

function pathItemMatchesSelected(
  item: Pick<PSPathItem, "path" | "folderPath"> | null | undefined,
  selectedPath: string | null | undefined,
): boolean {
  if (item == null || selectedPath == null || selectedPath === "") {
    return false;
  }
  const target = normalizeExplorerTreePathKey(selectedPath);
  return (
    normalizeExplorerTreePathKey(item.path) === target ||
    normalizeExplorerTreePathKey(item.folderPath) === target ||
    normalizeExplorerTreePathKey(resolveExplorerListPath(item, item.path)) ===
      target
  );
}

function resolveLoadedNodePath(
  nodes: Record<string, unknown>,
  selectedPath: string | null,
  fallback: string,
): string {
  const target = normalizeExplorerTreePathKey(selectedPath ?? fallback);
  const hit = Object.keys(nodes).find(
    (key) => normalizeExplorerTreePathKey(key) === target,
  );
  return hit ?? selectedPath ?? fallback;
}

/**
 * Node keys to force-reload on a folder-mutation epoch.
 *
 * <p>Product Explorer seeds {@code initialPath="/"} while the selected list
 * path may be a repository {@code folderPath} ({@code /Folders/$System$/Assets})
 * and the visible tree node is keyed by finder {@code path} ({@code /Assets}).
 * Reloading only {@code selectedPath} + root leaves the expanded parent's
 * children stale after Delete/Rename (#3653 / #3652). Match loaded children
 * by path <em>or</em> folderPath, and always include the tree parent of
 * {@code selectedPath} so a tree-selected deleted folder drops from its
 * parent without View → Refresh.</p>
 *
 * <p>Does not walk every loaded node — expanded siblings stay cached
 * (#3645 review).</p>
 */
export function collectChildrenEpochReloadPaths(
  nodes: Record<
    string,
    { children: ReadonlyArray<Pick<PSPathItem, "path" | "folderPath">> }
  >,
  selectedPath: string | null,
  initialPath: string,
): string[] {
  const out = new Set<string>();
  const hasNode = (key: string | null | undefined): boolean =>
    key != null && Object.prototype.hasOwnProperty.call(nodes, key);
  if (initialPath) {
    out.add(initialPath);
  }
  const selectedKey = resolveLoadedNodePath(nodes, selectedPath, initialPath);
  if (hasNode(selectedKey)) {
    out.add(selectedKey);
  }
  const wanted = new Set<string>();
  const addWanted = (p: string | null | undefined): void => {
    const n = normalizeExplorerTreePathKey(p);
    if (n !== "/") {
      wanted.add(n);
    }
  };
  addWanted(selectedPath);
  addWanted(selectedKey);
  addWanted(parentExplorerTreePath(selectedPath));
  addWanted(parentExplorerTreePath(selectedKey));

  for (const [key, state] of Object.entries(nodes)) {
    if (pathKeyMatches(key, wanted)) {
      out.add(key);
    }
    for (const child of state.children ?? []) {
      if (
        pathKeyMatches(child.path, wanted) ||
        pathKeyMatches(child.folderPath, wanted)
      ) {
        out.add(key);
        if (hasNode(child.path)) {
          out.add(child.path);
        }
      }
    }
  }
  return [...out];
}

interface NodeState {
  loaded: boolean;
  loading: boolean;
  error: string | null;
  children: PSPathItem[];
  /** Path actually sent to {@link findChildren} (folderPath vs finder id). */
  listPath?: string;
}

/**
 * Node keys to refetch after a folder mutation. Matches the selected list
 * path against tree keys <em>and</em> stored {@code listPath} values so a
 * finder id ({@code /Assets}) is not left stale when the shell selected
 * {@code //Folders/$System$/Assets} (#3652 / #3653).
 */
function collectEpochReloadKeys(
  nodes: Record<string, NodeState>,
  selectedPath: string | null,
  initialPath: string,
): string[] {
  const keys = new Set<string>();
  const addExisting = (path: string | null | undefined) => {
    const hit = lookupNodeKey(nodes, path);
    if (hit != null) {
      keys.add(hit);
    }
  };
  addExisting(initialPath);
  addExisting(selectedPath);
  addExisting(parentExplorerTreePathKey(selectedPath ?? initialPath));
  const selectedNorm = normalizeExplorerTreePathKey(
    selectedPath ?? initialPath,
  );
  for (const [key, state] of Object.entries(nodes)) {
    if (
      state.listPath != null &&
      normalizeExplorerTreePathKey(state.listPath) === selectedNorm
    ) {
      keys.add(key);
    }
    if (
      state.children.some((child) =>
        pathItemMatchesSelected(child, selectedPath),
      )
    ) {
      keys.add(key);
    }
  }
  if (keys.size === 0) {
    keys.add(normalizeExplorerTreePathKey(initialPath));
  }
  return [...keys];
}

function applyLoadedChildren(
  prev: Record<string, NodeState>,
  path: string,
  children: PSPathItem[],
  listPath: string,
): Record<string, NodeState> {
  const key =
    lookupNodeKey(prev, path) ?? normalizeExplorerTreePathKey(path);
  const oldChildren = prev[key]?.children ?? [];
  const next: Record<string, NodeState> = { ...prev };
  for (const alias of Object.keys(next)) {
    if (
      alias !== key &&
      normalizeExplorerTreePathKey(alias) === normalizeExplorerTreePathKey(key)
    ) {
      delete next[alias];
    }
  }
  next[key] = {
    loaded: true,
    loading: false,
    error: null,
    children,
    listPath,
  };
  const newPathKeys = new Set(
    children.map((child) => normalizeExplorerTreePathKey(child.path)),
  );
  for (const child of oldChildren) {
    const oldNorm = normalizeExplorerTreePathKey(child.path);
    if (newPathKeys.has(oldNorm)) {
      continue;
    }
    const stale = lookupNodeKey(next, child.path);
    if (
      stale != null &&
      normalizeExplorerTreePathKey(stale) !== normalizeExplorerTreePathKey(key)
    ) {
      delete next[stale];
    }
  }
  return next;
}

const EMPTY_STATE: NodeState = {
  loaded: false,
  loading: false,
  error: null,
  children: [],
};

/**
 * Next node map for a failed {@link findChildren} load (#5793: extracted
 * from the {@code ExplorerTree} catch branch so the component stays under
 * the cognitive-complexity gate).
 */
export function applyExplorerTreeLoadError(
  prev: Record<string, NodeState>,
  key: string,
  rootKey: string,
  msg: string,
  opts: { isRoot: boolean; force?: boolean },
): Record<string, NodeState> {
  if (!opts.isRoot && opts.force) {
    const next = { ...prev };
    const hit = lookupNodeKey(next, key);
    if (hit != null && normalizeExplorerTreePathKey(hit) !== rootKey) {
      delete next[hit];
    }
    return next;
  }
  const curKey = lookupNodeKey(prev, key) ?? key;
  return {
    ...prev,
    [curKey]: {
      loaded: true,
      loading: false,
      error: msg,
      children: [],
    },
  };
}

/**
 * Root key + state lookup shared by the error, empty, and tree render
 * paths (#5793).
 */
export function resolveExplorerTreeRoot(
  nodes: Record<string, NodeState>,
  initialPath: string,
): { rootKey: string; rootState: NodeState } {
  const rootKey =
    lookupNodeKey(nodes, initialPath) ??
    normalizeExplorerTreePathKey(initialPath);
  return { rootKey, rootState: nodes[rootKey] ?? nodes[initialPath] ?? EMPTY_STATE };
}

/**
 * Normalized keys of the rows the tree actually renders, in display
 * order (#7045 review: the roving tab stop must resolve against the
 * rendered rows, not the last-interacted key).
 *
 * <p>Mirrors {@link ExplorerTreeNodeView}: a folderish child renders its
 * {@code state.children} (guarded by {@link isSafeExplorerTreeChild})
 * only while its key is open in {@code expanded}. Pure so Vitest can
 * drive it without rendering.</p>
 */
export function collectVisibleExplorerTreeKeys(
  rootChildren: PSPathItem[],
  expanded: Record<string, boolean>,
  nodes: Record<string, NodeState>,
  rootPaths?: readonly string[],
): string[] {
  const out: string[] = [];
  const visit = (folder: PSPathItem): void => {
    const pathKey = normalizeExplorerTreePathKey(folder.path);
    out.push(pathKey);
    if (!isFolder(folder)) {
      return;
    }
    if (!(expanded[pathKey] ?? expanded[folder.path] ?? false)) {
      return;
    }
    const state =
      nodes[pathKey] ??
      nodes[lookupNodeKey(nodes, folder.path) ?? ""] ??
      EMPTY_STATE;
    for (const child of state.children.filter(
      (candidate) =>
        isSafeExplorerTreeChild(folder.path, folder.folderPath, candidate.path) &&
        explorerChildAllowedByRoots(candidate, rootPaths),
    )) {
      visit(child);
    }
  };
  for (const child of rootChildren.filter((candidate) =>
    explorerChildAllowedByRoots(candidate, rootPaths),
  )) {
    visit(child);
  }
  return out;
}

/**
 * First surfaced load error: the root error wins, otherwise the first
 * node error (#5793).
 */
export function resolveExplorerTreeError(
  nodes: Record<string, NodeState>,
  rootError: string | null,
): string | null {
  if (rootError) return rootError;
  return Object.values(nodes).find((n) => n.error)?.error ?? null;
}

/**
 * Whether a tree row counts as selected: finder path or resolved list
 * path (folderPath) matches the shell selection (#5793).
 */
export function isExplorerTreeNodeSelected(
  folder: PSPathItem,
  pathKey: string,
  selectedPath: string | null,
): boolean {
  const selectedNorm = normalizeExplorerTreePathKey(selectedPath);
  if (selectedNorm === pathKey) return true;
  const listPath = resolveExplorerListPath(folder, folder.path);
  return (
    listPath != null &&
    selectedNorm === normalizeExplorerTreePathKey(listPath)
  );
}

/**
 * Pending one-level lazy loads for expand-all (#5760, extracted #5793):
 * unloaded nodes plus loaded folder children with no node entry yet.
 * Pure — the component only iterates the result with
 * {@code ensureLoaded}.
 */
export function collectExpandAllPendingLoads(
  snapshot: Record<string, NodeState>,
): Array<{ key: string; folder: PSPathItem | null }> {
  const pending = new Map<string, PSPathItem | null>();
  for (const [key, state] of Object.entries(snapshot)) {
    if (!state.loaded && !state.loading) {
      pending.set(
        normalizeExplorerTreePathKey(key),
        findFolderItemForPath(snapshot, key),
      );
    }
  }
  for (const state of Object.values(snapshot)) {
    for (const child of state.children ?? []) {
      if (lookupNodeKey(snapshot, child.path) != null) {
        continue;
      }
      if (!isFolder(child)) {
        continue;
      }
      pending.set(normalizeExplorerTreePathKey(child.path), child);
    }
  }
  return [...pending].map(([key, folder]) => ({ key, folder }));
}

export interface ExplorerTreeRowKeyContext {
  folderish: boolean;
  isOpen: boolean;
  isSiteRoot: boolean;
  onSelect: () => void;
  onToggle: () => void;
  onExpandIfCollapsed: () => void;
}

function activateExplorerTreeRow(ctx: ExplorerTreeRowKeyContext): void {
  ctx.onSelect();
  // Site roots match label click: expand Pages without onActivate,
  // which overwrites the shell Pages path (#3696).
  if (!ctx.folderish) {
    return;
  }
  if (ctx.isSiteRoot) {
    if (!ctx.isOpen) ctx.onExpandIfCollapsed();
    return;
  }
  ctx.onToggle();
}

function stepExplorerTreeRow(
  e: React.KeyboardEvent,
  ctx: ExplorerTreeRowKeyContext,
): void {
  if (e.key === "ArrowRight") {
    e.preventDefault();
    if (ctx.folderish && !ctx.isOpen) ctx.onToggle();
    return;
  }
  if (e.key === "ArrowLeft") {
    e.preventDefault();
    if (ctx.folderish && ctx.isOpen) ctx.onToggle();
  }
}

/**
 * ARIA tree keyboard behavior for one row (#5793: extracted from the
 * inline {@code onKeyDown} so {@code ExplorerTree} stays under the
 * complexity gate). ArrowUp/ArrowDown/Home/End are handled at the tree
 * container (visible-row moves, #7035) and intentionally fall through
 * here so row focus traversal is owned in exactly one place.
 */
export function handleExplorerTreeRowKeyDown(
  e: React.KeyboardEvent,
  ctx: ExplorerTreeRowKeyContext,
): void {
  if (e.key === "Enter" || e.key === " ") {
    e.preventDefault();
    activateExplorerTreeRow(ctx);
    return;
  }
  stepExplorerTreeRow(e, ctx);
}

/**
 * Type-ahead window (#5841): printable keys typed within this span
 * accumulate into one prefix; a pause resets the buffer.
 */
export const EXPLORER_TREE_TYPE_AHEAD_TIMEOUT_MS = 1000;

export interface ExplorerTreeTypeAheadRow {
  /** Finder path of the row (the {@code tree-node-} testid suffix). */
  path: string;
  /** Visible label ({@code data-node-name}, falling back to row text). */
  label: string;
}

/**
 * Whether a keydown can extend the type-ahead buffer: one printable
 * character with no Ctrl/Meta/Alt modifier (#5841). Non-printable keys
 * (arrows, Home/End, Enter, modifiers) return false so navigation and
 * activation are untouched.
 */
export function isExplorerTreeTypeAheadKey(e: {
  key: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
}): boolean {
  if (e.ctrlKey || e.metaKey || e.altKey) {
    return false;
  }
  return e.key.length === 1;
}

/**
 * Accumulate one printable key onto the type-ahead buffer (case-folded
 * for prefix matching, #5841).
 */
export function appendExplorerTreeTypeAhead(
  buffer: string,
  key: string,
): string {
  return `${buffer}${key.toLocaleLowerCase()}`;
}

/**
 * Next visible row whose label starts with {@code buffer}, searching
 * forward from {@code startIndex} (exclusive) with wrap-around (#5841).
 * Returns {@code -1} on no match so the caller keeps the current
 * selection and focus.
 */
export function matchExplorerTreeTypeAhead(
  rows: ReadonlyArray<Pick<ExplorerTreeTypeAheadRow, "label">>,
  buffer: string,
  startIndex: number,
): number {
  const needle = buffer.toLocaleLowerCase();
  if (!needle || rows.length === 0) {
    return -1;
  }
  for (let step = 1; step <= rows.length; step++) {
    const i = (startIndex + step) % rows.length;
    if ((rows[i]?.label ?? "").toLocaleLowerCase().startsWith(needle)) {
      return i;
    }
  }
  return -1;
}

/**
 * Vertical tree row-focus moves (#7035, parent #4530). Mirrors the
 * detail-list row-move vocabulary (#5761): ArrowUp/ArrowDown step between
 * visible rows, Home/End jump to the ends. Pure so Vitest can drive it
 * without rendering.
 */
export type ExplorerTreeRowMove = "next" | "prev" | "first" | "last";

/**
 * Map a keyboard key to a tree row-focus move. Returns null for keys the
 * tree does not move on (Enter/Space/ArrowLeft/ArrowRight keep their
 * existing row paths; printable keys belong to type-ahead).
 */
export function treeRowMoveForKey(key: string): ExplorerTreeRowMove | null {
  switch (key) {
    case "ArrowDown":
      return "next";
    case "ArrowUp":
      return "prev";
    case "Home":
      return "first";
    case "End":
      return "last";
    default:
      return null;
  }
}

/**
 * Next visible-row index for a move. ArrowUp/ArrowDown clamp at the ends
 * (WAI-ARIA APG tree pattern, #7045 review) so focus never leaves the
 * tree and a repeat ArrowDown on the last row cannot silently jump the
 * selection (and the list fetch) back to the first row; Home/End jump
 * to the first/last row. An empty tree stays at 0.
 */
export function nextExplorerTreeRowIndex(
  count: number,
  current: number,
  move: ExplorerTreeRowMove,
): number {
  if (count <= 0) return 0;
  switch (move) {
    case "next":
      return Math.min(current + 1, count - 1);
    case "prev":
      return Math.max(current - 1, 0);
    case "first":
      return 0;
    case "last":
      return count - 1;
  }
}

/**
 * Whether a keydown target may receive a tree row-focus move (#7035).
 * Text-entry hosts (the inline new-folder input, search fields) keep
 * native ArrowUp/ArrowDown/Home/End behavior so typing is untouched.
 */
export function isExplorerTreeMoveTarget(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el.closest !== "function") {
    return false;
  }
  return (
    el.closest('input, textarea, select, [contenteditable="true"]') == null
  );
}

/**
 * Keyboard focus ring for tree rows (#7035). Rows are focusable via
 * roving tabindex but inline styles cannot express {@code :focus-visible},
 * so this class carries the ring. Plain {@code :focus} is suppressed so
 * mouse clicks do not leave a sticky outline; keyboard operators still
 * get the visible ring (same pattern as the detail-list rows, #6596).
 */
const TREE_ROW_FOCUS_CSS = `
.perc-explorer-tree-row:focus {
  outline: none;
}
.perc-explorer-tree-row:focus-visible {
  outline: 2px solid var(--color-primary, #1a73e8);
  outline-offset: -2px;
}
`;

/**
 * Node loading state + lazy {@code ensureLoaded} fetch (#5793: extracted
 * hook so the component body stays under the complexity gate).
 */
function useExplorerTreeNodes(initialPath: string): {
  nodes: Record<string, NodeState>;
  nodesRef: React.MutableRefObject<Record<string, NodeState>>;
  setNodes: React.Dispatch<React.SetStateAction<Record<string, NodeState>>>;
  ensureLoaded: (
    path: string,
    folder?: PSPathItem | null,
    force?: boolean,
  ) => Promise<void>;
} {
  const [nodes, setNodes] = useState<Record<string, NodeState>>(() => ({
    [normalizeExplorerTreePathKey(initialPath)]: EMPTY_STATE,
  }));
  const nodesRef = useRef(nodes);
  nodesRef.current = nodes;

  const ensureLoaded = useCallback(
    async (path: string, folder?: PSPathItem | null, force?: boolean) => {
      const key =
        lookupNodeKey(nodesRef.current, path) ??
        normalizeExplorerTreePathKey(path);
      setNodes((prev) => {
        const curKey = lookupNodeKey(prev, key) ?? key;
        const cur = prev[curKey] ?? EMPTY_STATE;
        if (!force && (cur.loaded || cur.loading)) return prev;
        return { ...prev, [curKey]: { ...cur, loading: true, error: null } };
      });
      try {
        const existing =
          nodesRef.current[key] ??
          nodesRef.current[lookupNodeKey(nodesRef.current, path) ?? ""];
        const listPath =
          resolveExplorerListPath(folder, path) ?? existing?.listPath ?? path;
        const children = await findChildren(listPath);
        setNodes((prev) => applyLoadedChildren(prev, key, children, listPath));
      } catch (err) {
        const msg = formatApiError(err, message(EXPLORER_MSG.TREE_LOAD_ERROR));
        const rootKey = normalizeExplorerTreePathKey(initialPath);
        const isRoot = normalizeExplorerTreePathKey(key) === rootKey;
        setNodes((prev) =>
          applyExplorerTreeLoadError(prev, key, rootKey, msg, { isRoot, force }),
        );
      }
    },
    [initialPath],
  );

  return { nodes, nodesRef, setNodes, ensureLoaded };
}

export interface ExplorerTreeNodeViewProps {
  folder: PSPathItem;
  depth: number;
  expanded: Record<string, boolean>;
  nodes: Record<string, NodeState>;
  /** Optional host root scoping (#8340), threaded through recursion. */
  rootPaths?: readonly string[];
  selectedPath: string | null;
  onSelectFolder: (path: string, folder: PSPathItem) => void;
  onToggle: (path: string, folder: PSPathItem) => void;
  onExpandIfCollapsed: (path: string, folder: PSPathItem) => void;
  /** Open inline new-folder row; rendered under the matching parent (#5882). */
  inlineCreate?: ExplorerTreeInlineCreateState | null;
  /**
   * Roving-tabindex anchor for arrow-key row navigation (#7035). The row
   * whose key equals this value is the single tab stop; every other row
   * renders {@code tabIndex=-1}. Threaded through the recursion so nested
   * rows resolve the same anchor.
   */
  tabStopKey?: string | null;
  /**
   * Right-click / keyboard context-menu on this row (#6826). Threaded
   * through recursion so every depth opens the folder-scoped menu.
   */
  onFolderContextMenu?: (
    folder: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  /**
   * In-explorer item drop on this row (#8110). Threaded through
   * recursion so every depth accepts drops.
   */
  onDropItems?: (
    items: ExplorerDragItem[],
    targetPath: string,
    copy: boolean,
    targetAccessLevel?: string | null,
  ) => void;
  /**
   * OS file drop on this row (#8110). Threaded through recursion so
   * every depth accepts file uploads.
   */
  onDropFiles?: (
    files: File[],
    targetPath: string,
    targetAccessLevel?: string | null,
  ) => void;
}

/**
 * Drop-target MIME types for one tree row, read defensively (#8110,
 * extracted #8132 from {@code ExplorerTreeNodeView} so the row component
 * stays under the complexity gate). Some browsers throw when
 * {@code dataTransfer} is touched outside a real drag — fall back to an
 * empty list so the row simply declines the hover.
 */
export function readExplorerTreeDragTypes(
  dataTransfer: DataTransfer | null | undefined,
): string[] {
  try {
    return Array.from(dataTransfer?.types ?? []).map((t) => String(t));
  } catch {
    return [];
  }
}

/**
 * Drop-target dragover gate for one tree row (#8110, extracted #8132).
 * Returns true when the hovered row accepts the drag (and marks the
 * event handled with the copy/move effect); false leaves the event
 * untouched so the browser shows the not-allowed cursor.
 */
export function acceptExplorerTreeDragOver(
  e: React.DragEvent,
  dropEnabled: boolean,
): boolean {
  if (!dropEnabled) {
    return false;
  }
  if (!explorerDragOverAccepts(readExplorerTreeDragTypes(e.dataTransfer))) {
    return false;
  }
  e.preventDefault();
  e.stopPropagation();
  try {
    e.dataTransfer.dropEffect = explorerDropIsCopy(e) ? "copy" : "move";
  } catch {
    /* ignore */
  }
  return true;
}

/**
 * OS files carried by a drop event, read defensively (extracted #8132).
 */
export function readExplorerTreeDropFiles(
  dataTransfer: DataTransfer | null | undefined,
): File[] {
  try {
    return Array.from(dataTransfer?.files ?? []);
  } catch {
    return [];
  }
}

/** Drop routing for one tree row (extracted #8132). */
export interface ExplorerTreeDropTarget {
  path: string;
  accessLevel?: string | null;
  onDropItems?: (
    items: ExplorerDragItem[],
    targetPath: string,
    copy: boolean,
    targetAccessLevel?: string | null,
  ) => void;
  onDropFiles?: (
    files: File[],
    targetPath: string,
    targetAccessLevel?: string | null,
  ) => void;
}

/**
 * Route one row drop: OS files win over an internal item drag (#8110,
 * extracted #8132). An unparseable item drag (dragover accepts text/plain
 * compat payloads it cannot inspect) surfaces the invalid-drop status via
 * {@code onDropItems([], ...)} instead of a silent no-op (#8135, parent
 * #4530); a drop with neither payload otherwise stays a no-op — the
 * dragover gate already declined the hover, but a programmatic drop can
 * still land.
 */
export function fireExplorerTreeDrop(
  e: React.DragEvent,
  target: ExplorerTreeDropTarget,
): void {
  e.preventDefault();
  e.stopPropagation();
  const files = readExplorerTreeDropFiles(e.dataTransfer);
  if (files.length > 0 && target.onDropFiles) {
    target.onDropFiles(files, target.path, target.accessLevel);
    return;
  }
  if (!target.onDropItems) {
    return;
  }
  const items = parseExplorerItemDrag(e.dataTransfer);
  if (items && items.length > 0) {
    target.onDropItems(
      items,
      target.path,
      explorerDropIsCopy(e),
      target.accessLevel,
    );
    return;
  }
  // Unparseable item drag (dragover accepts text/plain compat payloads
  // it cannot inspect): surface the invalid-drop status instead of a
  // silent no-op (#8135, parent #4530).
  if (explorerDropHasItemTypes(readExplorerTreeDragTypes(e.dataTransfer))) {
    target.onDropItems([], target.path, explorerDropIsCopy(e), target.accessLevel);
  }
}

/**
 * Keyboard context-menu open for one tree row (#6826, extracted #8132):
 * the context-menu key or Shift+F10 selects the row and opens the
 * folder-scoped server menu anchored just below the row start, since
 * there is no pointer. Without a host handler this is a plain selection.
 */
export function openExplorerTreeKeyboardContextMenu(
  row: HTMLElement,
  onSelect: () => void,
  folder: PSPathItem,
  onFolderContextMenu?: (
    folder: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void,
): void {
  onSelect();
  if (!onFolderContextMenu) {
    return;
  }
  const rect = row.getBoundingClientRect();
  onFolderContextMenu(folder, rect.left + 24, rect.bottom + 4);
}

/**
 * Right-click on one tree row: selects the row (DCE nav-pane parity) and
 * opens the folder-scoped server catalog menu (#6826, extracted #8132).
 * Without a host handler this is a plain selection, like a left click.
 */
export function openExplorerTreeRowContextMenu(
  e: React.MouseEvent,
  path: string,
  folder: PSPathItem,
  onSelectFolder: (path: string, folder: PSPathItem) => void,
  onFolderContextMenu?: (
    folder: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void,
): void {
  e.preventDefault();
  onSelectFolder(path, folder);
  onFolderContextMenu?.(folder, e.clientX, e.clientY);
}

/**
 * Left-click on one tree row: always selects; a collapsed site root also
 * expands so Pages content appears (#3696, extracted #8132).
 */
export function selectExplorerTreeNodeRow(
  path: string,
  folder: PSPathItem,
  opts: {
    siteRoot: boolean;
    isOpen: boolean;
    onSelectFolder: (path: string, folder: PSPathItem) => void;
    onExpandIfCollapsed: (path: string, folder: PSPathItem) => void;
  },
): void {
  opts.onSelectFolder(path, folder);
  if (opts.siteRoot && !opts.isOpen) {
    opts.onExpandIfCollapsed(path, folder);
  }
}

/**
 * Disclosure-toggle click on one tree row (extracted #8132). The click
 * must not also select the row, and leaves cannot toggle.
 */
export function toggleExplorerTreeNodeRow(
  e: React.MouseEvent,
  folderish: boolean,
  path: string,
  folder: PSPathItem,
  onToggle: (path: string, folder: PSPathItem) => void,
): void {
  e.stopPropagation();
  if (folderish) {
    onToggle(path, folder);
  }
}

/**
 * Key handling for one tree row (extracted #8132). The context-menu key
 * (or Shift+F10) opens the folder menu and is consumed here so the host
 * handler stays optional; every other key keeps the shared row-key
 * semantics ({@link handleExplorerTreeRowKeyDown}).
 */
export function handleExplorerTreeNodeKeyDown(
  e: React.KeyboardEvent,
  ctx: ExplorerTreeRowKeyContext & {
    folder: PSPathItem;
    onFolderContextMenu?: (
      folder: PSPathItem,
      clientX: number,
      clientY: number,
    ) => void;
  },
): void {
  // Keyboard equivalent of right-click (#6826): the context-menu key or
  // Shift+F10. Handled here (not in the shared row-key helper) so the
  // host handler stays optional and unit-testable per row without
  // changing shared key semantics.
  if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
    e.preventDefault();
    e.stopPropagation();
    openExplorerTreeKeyboardContextMenu(
      e.currentTarget as HTMLElement,
      ctx.onSelect,
      ctx.folder,
      ctx.onFolderContextMenu,
    );
    return;
  }
  handleExplorerTreeRowKeyDown(e, ctx);
}

/**
 * Row background for one tree row (extracted #8132): the drop-target
 * highlight wraps the shared selected/depth style without duplicating it.
 */
export function explorerTreeNodeRowStyle(
  selected: boolean,
  depth: number,
  dropOver: boolean,
  folderish: boolean,
): React.CSSProperties {
  const base = nodeRowStyle(selected, depth);
  if (!dropOver || !folderish) {
    return base;
  }
  return {
    ...base,
    outline: EXPLORER_DROP_HIGHLIGHT_OUTLINE,
    outlineOffset: "-2px",
  };
}

/**
 * Props for the open-descendant subtree of one tree row (extracted #8132
 * so {@code ExplorerTreeNodeView} stays under the complexity gate).
 * Mirrors the row's thread-through props; recursion still goes through
 * {@code ExplorerTreeNodeView}.
 */
export interface ExplorerTreeNodeChildrenProps {
  folder: PSPathItem;
  pathKey: string;
  state: NodeState;
  depth: number;
  expanded: Record<string, boolean>;
  nodes: Record<string, NodeState>;
  /** Optional host root scoping (#8340), threaded through recursion. */
  rootPaths?: readonly string[];
  selectedPath: string | null;
  onSelectFolder: (path: string, folder: PSPathItem) => void;
  onToggle: (path: string, folder: PSPathItem) => void;
  onExpandIfCollapsed: (path: string, folder: PSPathItem) => void;
  inlineCreate?: ExplorerTreeInlineCreateState | null;
  tabStopKey?: string | null;
  onFolderContextMenu?: (
    folder: PSPathItem,
    clientX: number,
    clientY: number,
  ) => void;
  onDropItems?: (
    items: ExplorerDragItem[],
    targetPath: string,
    copy: boolean,
    targetAccessLevel?: string | null,
  ) => void;
  onDropFiles?: (
    files: File[],
    targetPath: string,
    targetAccessLevel?: string | null,
  ) => void;
}

/**
 * Open descendants + inline new-folder row for one tree row (extracted
 * #8132). The caller renders this only when the row is open
 * ({@code folderish && isOpen}); the cycle guard skips self-path or
 * ancestor payloads that would recurse forever.
 */
export function ExplorerTreeNodeChildren({
  folder,
  pathKey,
  state,
  depth,
  expanded,
  nodes,
  rootPaths,
  selectedPath,
  onSelectFolder,
  onToggle,
  onExpandIfCollapsed,
  inlineCreate = null,
  tabStopKey = null,
  onFolderContextMenu,
  onDropItems,
  onDropFiles,
}: ExplorerTreeNodeChildrenProps): React.ReactElement | null {
  const path = folder.path;
  // Guard against self-path or ancestor cycles from a bad API payload
  // (would recurse forever in render). Accept name vs FOLDER_ROOT
  // prefix mismatch on sample sites (#3001 / #3326).
  const visibleChildren = state.children.filter(
    (child) =>
      isSafeExplorerTreeChild(path, folder.folderPath, child.path) &&
      explorerChildAllowedByRoots(child, rootPaths),
  );
  return (
    <>
      {visibleChildren.map((child) => (
        <ExplorerTreeNodeView
          key={normalizeExplorerTreePathKey(child.path)}
          folder={child}
          depth={depth + 1}
          expanded={expanded}
          nodes={nodes}
          rootPaths={rootPaths}
          selectedPath={selectedPath}
          onSelectFolder={onSelectFolder}
          onToggle={onToggle}
          onExpandIfCollapsed={onExpandIfCollapsed}
          inlineCreate={inlineCreate}
          tabStopKey={tabStopKey}
          onFolderContextMenu={onFolderContextMenu}
          onDropItems={onDropItems}
          onDropFiles={onDropFiles}
        />
      ))}
      {inlineCreate?.parentKey === pathKey ? (
        <ExplorerTreeInlineNewFolderRow
          depth={depth + 1}
          error={inlineCreate.error}
          busy={inlineCreate.busy}
          onCommit={inlineCreate.onCommit}
          onCancel={inlineCreate.onCancel}
        />
      ) : null}
    </>
  );
}

/**
 * One tree row + its open descendants (#5793: extracted from the nested
 * {@code renderNode} closure so {@code ExplorerTree} stays under the
 * complexity gate). Recursion goes through this component, not the
 * parent.
 */
export function ExplorerTreeNodeView({
  folder,
  depth,
  expanded,
  nodes,
  rootPaths,
  selectedPath,
  onSelectFolder,
  onToggle,
  onExpandIfCollapsed,
  inlineCreate = null,
  tabStopKey = null,
  onFolderContextMenu,
  onDropItems,
  onDropFiles,
}: ExplorerTreeNodeViewProps): React.ReactElement {
  const path = folder.path;
  const pathKey = normalizeExplorerTreePathKey(path);
  const isOpen = expanded[pathKey] ?? expanded[path] ?? false;
  const state =
    nodes[pathKey] ??
    nodes[lookupNodeKey(nodes, path) ?? ""] ??
    EMPTY_STATE;
  const folderish = isFolder(folder);
  const selected = isExplorerTreeNodeSelected(folder, pathKey, selectedPath);
  const nodeName = explorerSiteDisplayName(folder) || folder.name || "";
  const siteRoot = folderish && isExplorerSiteRootItem(folder);
  /**
   * Drop-target highlight (#8110). Local per row so hovering one folder
   * does not repaint the tree; cleared on leave / drop.
   */
  const [dropOver, setDropOver] = useState(false);
  const dropEnabled = folderish && (onDropItems != null || onDropFiles != null);
  const dropTarget: ExplorerTreeDropTarget = {
    path,
    accessLevel: folder.accessLevel,
    onDropItems,
    onDropFiles,
  };

  // data-node-name is finder SITENAME / folder leaf; path may be a GUID
  // (#3684 / #3001). Playwright matches folded names against testid,
  // visible label, data-node-name, and data-folder-path.
  return (
    <div
      key={pathKey}
      data-testid={`tree-node-${path}`}
      data-node-name={nodeName}
      data-folder-path={folder.folderPath || ""}
    >
      <div
        role="treeitem"
        aria-expanded={folderish ? isOpen : undefined}
        aria-selected={selected}
        aria-level={depth + 1}
        className="perc-explorer-tree-row"
        tabIndex={tabStopKey != null && pathKey === tabStopKey ? 0 : -1}
        data-drop-folder-path={folderish ? path : undefined}
        style={explorerTreeNodeRowStyle(selected, depth, dropOver, folderish)}
        onDragOver={
          dropEnabled
            ? (e) => {
                if (acceptExplorerTreeDragOver(e, dropEnabled)) {
                  setDropOver(true);
                }
              }
            : undefined
        }
        onDragLeave={
          dropEnabled
            ? () => {
                setDropOver(false);
              }
            : undefined
        }
        onDrop={
          dropEnabled
            ? (e) => {
                setDropOver(false);
                fireExplorerTreeDrop(e, dropTarget);
              }
            : undefined
        }
        onClick={() =>
          selectExplorerTreeNodeRow(path, folder, {
            siteRoot,
            isOpen,
            onSelectFolder,
            onExpandIfCollapsed,
          })
        }
        onContextMenu={(e) =>
          openExplorerTreeRowContextMenu(
            e,
            path,
            folder,
            onSelectFolder,
            onFolderContextMenu,
          )
        }
        onKeyDown={(e) =>
          handleExplorerTreeNodeKeyDown(e, {
            folderish,
            isOpen,
            isSiteRoot: siteRoot,
            onSelect: () => onSelectFolder(path, folder),
            onToggle: () => onToggle(path, folder),
            onExpandIfCollapsed: () => onExpandIfCollapsed(path, folder),
            folder,
            onFolderContextMenu,
          })
        }
      >
        <span
          style={toggleStyle}
          onClick={(e) =>
            toggleExplorerTreeNodeRow(e, folderish, path, folder, onToggle)
          }
          aria-hidden="true"
          data-testid={folderish ? `tree-toggle-${path}` : undefined}
        >
          {folderish ? (isOpen ? "▾" : "▸") : " "}
        </span>
        <span
          style={nodeLabelStyle}
          title={folder.path}
          {...{ [MKD_LANG_IGNORE_ATTR]: "1" as const }}
        >
          {nodeName || folder.path}
        </span>
      </div>
      {folderish && isOpen ? (
        <ExplorerTreeNodeChildren
          folder={folder}
          pathKey={pathKey}
          state={state}
          depth={depth}
          expanded={expanded}
          nodes={nodes}
          rootPaths={rootPaths}
          selectedPath={selectedPath}
          onSelectFolder={onSelectFolder}
          onToggle={onToggle}
          onExpandIfCollapsed={onExpandIfCollapsed}
          inlineCreate={inlineCreate}
          tabStopKey={tabStopKey}
          onFolderContextMenu={onFolderContextMenu}
          onDropItems={onDropItems}
          onDropFiles={onDropFiles}
        />
      ) : null}
    </div>
  );
}

export interface ExplorerTreeToolbarProps {
  onExpandAll: () => void;
  onCollapseAll: () => void;
  /** Opens the inline new-folder row at the selected location (#5882). */
  onNewFolder?: () => void;
}

/** Expand-all / collapse-all toolbar (#5760, extracted #5793). */
export function ExplorerTreeToolbar({
  onExpandAll,
  onCollapseAll,
  onNewFolder,
}: ExplorerTreeToolbarProps): React.ReactElement {
  return (
    <div data-testid="explorer-tree-expand-toolbar" style={treeToolbarStyle}>
      <button
        type="button"
        data-testid="tree-expand-all"
        aria-label={message(EXPLORER_MSG.TREE_EXPAND_ALL)}
        style={treeToolbarButtonStyle}
        onClick={onExpandAll}
      >
        {message(EXPLORER_MSG.TREE_EXPAND_ALL)}
      </button>
      <button
        type="button"
        data-testid="tree-collapse-all"
        aria-label={message(EXPLORER_MSG.TREE_COLLAPSE_ALL)}
        style={treeToolbarButtonStyle}
        onClick={onCollapseAll}
      >
        {message(EXPLORER_MSG.TREE_COLLAPSE_ALL)}
      </button>
      {onNewFolder ? (
        <button
          type="button"
          data-testid="tree-new-folder"
          aria-label={message(EXPLORER_MSG.TREE_NEW_FOLDER)}
          style={treeToolbarButtonStyle}
          onClick={onNewFolder}
        >
          {message(EXPLORER_MSG.TREE_NEW_FOLDER)}
        </button>
      ) : null}
    </div>
  );
}

/**
 * Minimum node shape for expand-all / collapse-all state math (#5760).
 * Only loaded children paths matter — selection and fetch state are
 * untouched by either action.
 */
export interface ExplorerTreeChildSnapshot {
  children: ReadonlyArray<{
    path: string;
    folderPath?: string | null;
  }>;
}

/**
 * Every known tree key (loaded node keys + their children paths),
 * canonicalized. Expand-all reveals exactly these loaded descendants —
 * it never prefetches the whole hierarchy (#5760).
 */
export function collectLoadedExplorerTreeKeys(
  nodes: Record<string, ExplorerTreeChildSnapshot>,
): string[] {
  const out = new Set<string>();
  for (const [key, state] of Object.entries(nodes)) {
    if (key != null && String(key).trim().length > 0) {
      out.add(normalizeExplorerTreePathKey(key));
    }
    for (const child of state?.children ?? []) {
      if (child?.path != null && String(child.path).trim().length > 0) {
        out.add(normalizeExplorerTreePathKey(child.path));
      }
    }
  }
  return [...out];
}

/**
 * Expand-all reducer: mark every loaded key expanded, keep prior extras.
 * Pure — the component triggers one-level lazy loads for expanded but
 * unloaded subtrees separately (#5760).
 */
export function applyExpandAllExplorerTree(
  prev: Record<string, boolean>,
  nodes: Record<string, ExplorerTreeChildSnapshot>,
): Record<string, boolean> {
  const next: Record<string, boolean> = { ...prev };
  for (const key of collectLoadedExplorerTreeKeys(nodes)) {
    next[key] = true;
  }
  return next;
}

/**
 * Collapse-all reducer: collapse to roots — only the product root stays
 * expanded so top-level folders remain visible (#5760).
 */
export function applyCollapseAllExplorerTree(
  initialPath: string,
): Record<string, boolean> {
  return { [normalizeExplorerTreePathKey(initialPath)]: true };
}

function findFolderItemForPath(
  nodes: Record<string, NodeState>,
  path: string,
): PSPathItem | null {
  const target = normalizeExplorerTreePathKey(path);
  for (const state of Object.values(nodes)) {
    for (const child of state.children) {
      if (normalizeExplorerTreePathKey(child.path) === target) {
        return child;
      }
      if (
        child.folderPath &&
        normalizeExplorerTreePathKey(child.folderPath) === target
      ) {
        return child;
      }
    }
  }
  return null;
}

/**
 * Visible tree rows in display order, excluding the open inline
 * new-folder row (#5882). Shared by type-ahead (#5841) and arrow-key
 * moves (#7035) so both navigate the same live row set.
 */
function listVisibleTreeItems(container: HTMLElement): Element[] {
  return Array.from(container.querySelectorAll('[role="treeitem"]')).filter(
    (el) =>
      el.getAttribute("data-testid") !== "tree-inline-new-folder" &&
      el.closest('[data-testid="tree-inline-new-folder"]') == null,
  );
}

/**
 * Arrow-key row move at the tree container (#7035, parent #4530): DOM
 * focus and selection move together across the visible rows (clamped at
 * the ends per the WAI-ARIA APG tree pattern, #7045 review); Home/End
 * jump to the first/last row. Consumes the key (returns true) on a
 * successful move. Text-entry targets keep native behavior via
 * {@link isExplorerTreeMoveTarget}.
 */
function moveExplorerTreeFocus(
  container: HTMLElement,
  key: string,
  target: EventTarget | null,
  onMove: (path: string, folder: PSPathItem | null) => void,
  findFolder: (path: string) => PSPathItem | null,
): boolean {
  const move = treeRowMoveForKey(key);
  if (!move || !isExplorerTreeMoveTarget(target)) {
    return false;
  }
  const items = listVisibleTreeItems(container);
  if (items.length === 0) {
    return false;
  }
  const active = document.activeElement as HTMLElement | null;
  const activeItem = active?.closest?.('[role="treeitem"]');
  // No row focused yet: ArrowDown/Home land on the first row,
  // ArrowUp/End on the last row.
  const current = activeItem
    ? items.indexOf(activeItem)
    : move === "next" || move === "first"
      ? -1
      : items.length;
  const next = nextExplorerTreeRowIndex(items.length, current, move);
  const host = (items[next] as HTMLElement).closest?.(
    '[data-testid^="tree-node-"]',
  );
  const testid = host?.getAttribute("data-testid") ?? "";
  const path = testid.startsWith("tree-node-")
    ? testid.slice("tree-node-".length)
    : "";
  if (!path) {
    return false;
  }
  (items[next] as HTMLElement).focus();
  onMove(path, findFolder(path));
  return true;
}

function explorerPathMatchesRoot(
  path: string | null | undefined,
  root: string,
): boolean {
  const normalizedPath = normalizeExplorerTreePathKey(path);
  const normalizedRoot = normalizeExplorerTreePathKey(root);
  if (normalizedRoot === "/") {
    return true;
  }
  if (
    normalizedPath === normalizedRoot ||
    normalizedPath.startsWith(`${normalizedRoot}/`)
  ) {
    return true;
  }
  // Ancestor container of a configured root stays visible so a nested
  // multi-root (e.g. /Sites/SiteA + /Assets/Images) can drill down to it.
  if (normalizedRoot.startsWith(`${normalizedPath}/`)) {
    return true;
  }
  // CM1 Assets root maps onto the repository //Folders/$System$/Assets folder.
  if (
    normalizedRoot === "/Assets" ||
    normalizedRoot.startsWith("/Assets/")
  ) {
    const repo =
      "/Folders/$System$/Assets" + normalizedRoot.slice("/Assets".length);
    if (
      normalizedPath === repo ||
      normalizedPath.startsWith(`${repo}/`)
    ) {
      return true;
    }
  }
  return false;
}

function explorerChildAllowedByRoots(
  child: Pick<PSPathItem, "path" | "folderPath">,
  rootPaths: readonly string[] | undefined,
): boolean {
  if (!rootPaths || rootPaths.length === 0) {
    return true;
  }
  return rootPaths.some(
    (root) =>
      explorerPathMatchesRoot(child.path, root) ||
      explorerPathMatchesRoot(child.folderPath, root),
  );
}

export function ExplorerTree({
  initialPath = "/",
  rootPaths,
  selectedPath,
  onSelectFolder,
  onActivate,
  childrenEpoch = 0,
  onFolderCreated,
  onFolderContextMenu,
  onDropItems,
  onDropFiles,
}: ExplorerTreeProps): React.ReactElement {
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => ({
    [normalizeExplorerTreePathKey(initialPath)]: true,
  }));
  const { nodes, nodesRef, ensureLoaded } = useExplorerTreeNodes(initialPath);
  const selectedPathRef = useRef(selectedPath);
  selectedPathRef.current = selectedPath;
  const onFolderCreatedRef = useRef(onFolderCreated);
  onFolderCreatedRef.current = onFolderCreated;
  const treeRef = useRef<HTMLDivElement | null>(null);
  const typeAheadRef = useRef<{
    buffer: string;
    timer: ReturnType<typeof setTimeout> | null;
  }>({ buffer: "", timer: null });

  /**
   * Roving-tabindex anchor (#7035): normalized path of the tab-stop row.
   * Every in-tree selection (click, Enter/Space, type-ahead, arrow keys)
   * funnels through {@code handleSelectFolder} so the tab stop follows
   * the operator; the shell-provided selection (or the first root child)
   * covers the pre-interaction render.
   */
  const [focusKey, setFocusKey] = useState<string | null>(null);

  /**
   * Selection funnel (#7035): keeps the roving tab stop on the selected
   * row and reports the selection to the shell.
   */
  const handleSelectFolder = useCallback(
    (path: string, folder: PSPathItem | null) => {
      setFocusKey(normalizeExplorerTreePathKey(path));
      onSelectFolder(path, folder);
    },
    [onSelectFolder],
  );

  /**
   * External-selection reset (#7045 review): `selectedPath` can change
   * without keyboard interaction (breadcrumb segment, list double-click
   * into a folder). `tabStopKey` below prefers `focusKey` while it is
   * still visible, so a stale `focusKey` would keep the tab stop on the
   * previously arrowed row. Clearing it lets the selection branch move
   * the tab stop to the newly selected row. Selection follows focus, so
   * `focusKey` always equals `selectedPath` after a keyboard move and the
   * clear loses nothing.
   */
  useEffect(() => {
    setFocusKey(null);
  }, [selectedPath]);

  useEffect(
    () => () => {
      if (typeAheadRef.current.timer) {
        clearTimeout(typeAheadRef.current.timer);
        typeAheadRef.current.timer = null;
      }
    },
    [],
  );

  useEffect(() => {
    void ensureLoaded(initialPath);
  }, [ensureLoaded, initialPath]);

  useEffect(() => {
    if (!childrenEpoch) {
      return;
    }
    const snapshot = nodesRef.current;
    const toReload = [
      ...new Set([
        ...collectChildrenEpochReloadPaths(
          snapshot,
          selectedPathRef.current,
          initialPath,
        ),
        ...collectEpochReloadKeys(
          snapshot,
          selectedPathRef.current,
          initialPath,
        ),
      ]),
    ];
    setExpanded((prev) => {
      const next = { ...prev };
      for (const reloadPath of toReload) {
        next[normalizeExplorerTreePathKey(reloadPath)] = true;
      }
      return next;
    });
    for (const reloadPath of toReload) {
      // Pass the PathItem when we have it so force-reload uses
      // folderPath (Assets → //Folders/$System$/Assets) not the finder key.
      void ensureLoaded(
        reloadPath,
        findFolderItemForPath(snapshot, reloadPath),
        true,
      );
    }
    // Reload selected + its listing parent + root. Keep the parent expanded
    // so rename/delete is visible without View → Refresh. selectedPath is
    // read from a ref so selection clicks after an epoch bump do not re-run
    // this effect (#3640). Do not walk every loaded node (#3645 review).
  }, [childrenEpoch, ensureLoaded, initialPath]);

  const toggle = useCallback(
    (path: string, folder: PSPathItem) => {
      const key = normalizeExplorerTreePathKey(path);
      setExpanded((prev) => ({
        ...prev,
        [key]: !(prev[key] ?? prev[path] ?? false),
      }));
      const node = nodes[key] ?? nodes[lookupNodeKey(nodes, path) ?? ""];
      if (!node?.loaded) {
        void ensureLoaded(key, folder);
      }
      onActivate?.(path, folder);
    },
    [ensureLoaded, nodes, onActivate],
  );

  /**
   * Open a collapsed node without toggling closed and without listing the
   * site root. Site label click drills Pages in the shell; expanding here
   * only reveals the Pages tree child so it can highlight (#3696).
   */
  const expandIfCollapsed = useCallback(
    (path: string, folder: PSPathItem) => {
      const key = normalizeExplorerTreePathKey(path);
      setExpanded((prev) => {
        if (prev[key] ?? prev[path] ?? false) {
          return prev;
        }
        return { ...prev, [key]: true };
      });
      const node = nodes[key] ?? nodes[lookupNodeKey(nodes, path) ?? ""];
      if (!node?.loaded) {
        void ensureLoaded(key, folder);
      }
    },
    [ensureLoaded, nodes],
  );

  /**
   * Expand-all (#5760): reveal loaded descendants client-side. Expanded
   * but unloaded subtrees lazy-load one level (no whole-hierarchy
   * prefetch). Selection is untouched — no {@code onSelectFolder} or
   * {@code onActivate} call.
   */
  const expandAll = useCallback(() => {
    const snapshot = nodesRef.current;
    setExpanded((prev) => applyExpandAllExplorerTree(prev, snapshot));
    for (const { key, folder } of collectExpandAllPendingLoads(snapshot)) {
      void ensureLoaded(key, folder);
    }
  }, [ensureLoaded]);

  /**
   * Collapse-all (#5760): collapse to roots. Client-side only; selection
   * and loaded children are preserved.
   */
  const collapseAll = useCallback(() => {
    setExpanded(() => applyCollapseAllExplorerTree(initialPath));
  }, [initialPath]);

  /**
   * Inline new-folder row (#5882). The row opens under the selected
   * folder (or the tree root with no selection) so the operator types
   * the name at the tree location: Enter commits, Escape cancels and
   * leaves the tree unchanged.
   */
  const [inlineParent, setInlineParent] = useState<{
    key: string;
    path: string;
    item: PSPathItem | null;
  } | null>(null);
  const inlineParentRef = useRef<typeof inlineParent>(null);
  inlineParentRef.current = inlineParent;
  const [inlineError, setInlineError] = useState<string | null>(null);
  const [inlineBusy, setInlineBusy] = useState(false);

  const startInlineCreate = useCallback(() => {
    const snapshot = nodesRef.current;
    const selected = selectedPathRef.current;
    const item = selected ? findFolderItemForPath(snapshot, selected) : null;
    const hit = selected ? lookupNodeKey(snapshot, selected) : undefined;
    // Create against the folder's LIST path (repository folderPath, not
    // the finder id): POST /rest/folders/create rejects finder ids such
    // as /Assets with "Parent path is not a folder" (#5882 QA). This
    // mirrors the dialog flow, whose parent comes from the shell list
    // selection. Site /Pages browse chrome is deliberately excluded —
    // it is a virtual listing, not a creatable parent.
    const parentPath =
      (item ? resolveExplorerListPath(item, item.path) : null) ??
      hit ??
      selected ??
      initialPath;
    // Render anchor stays on the finder path (the visible node key); the
    // POST parent above is the list path. They differ for roots such as
    // /Assets (finder) vs //Folders/$System$/Assets (repository).
    const key = normalizeExplorerTreePathKey(
      item?.path ?? hit ?? selected ?? initialPath,
    );
    setInlineParent({ key, path: parentPath, item });
    setInlineError(null);
    setInlineBusy(false);
    setExpanded((prev) => ({ ...prev, [key]: true }));
    const node = snapshot[key];
    if (!node?.loaded) {
      void ensureLoaded(key, item);
    }
  }, [ensureLoaded, initialPath]);

  const commitInlineCreate = useCallback(
    async (name: string) => {
      const pending = inlineParentRef.current;
      if (!pending) {
        return;
      }
      const reason = validateInlineNewFolderName(name);
      if (reason) {
        setInlineError(formatInlineNewFolderFieldError(reason));
        return;
      }
      const trimmed = String(name ?? "").trim();
      setInlineBusy(true);
      setInlineError(null);
      try {
        const created = await addNewFolder(pending.path, trimmed);
        setInlineParent(null);
        setInlineBusy(false);
        setInlineError(null);
        setExpanded((prev) => ({ ...prev, [pending.key]: true }));
        // Reload the parent node only on success — a failed commit
        // (notably 409) keeps the row open with no tree refresh.
        await ensureLoaded(pending.key, pending.item ?? created ?? null, true);
        onFolderCreatedRef.current?.(created);
      } catch (err) {
        setInlineBusy(false);
        setInlineError(formatInlineNewFolderCommitError(err, trimmed));
      }
    },
    [ensureLoaded],
  );

  /** Escape: close the row with no POST and no reload. */
  const cancelInlineCreate = useCallback(() => {
    setInlineParent(null);
    setInlineError(null);
    setInlineBusy(false);
  }, []);

  /**
   * Classic Explorer type-ahead (#5841): printable keys typed while the
   * tree is focused accumulate for ~1s into a prefix; focus jumps to the
   * next visible row whose label starts with the prefix (wrap-around) and
   * selection follows focus. Vertical moves (ArrowUp/ArrowDown/Home/End,
   * #7035) run first so focus and selection step together; non-printable
   * keys, modified keys, and keys already handled by the row
   * (Enter/Space/arrows) are ignored. No match keeps the current
   * selection. Zero new REST — client-side only.
   */
  const onTreeTypeAheadKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.defaultPrevented) {
        return;
      }
      const container = treeRef.current;
      if (!container) {
        return;
      }
      // Vertical moves own ArrowUp/ArrowDown/Home/End (#7035); rows let
      // these keys bubble here so focus and selection move together.
      if (
        moveExplorerTreeFocus(
          container,
          e.key,
          e.target,
          handleSelectFolder,
          (path) => findFolderItemForPath(nodesRef.current, path),
        )
      ) {
        e.preventDefault();
        return;
      }
      if (!isExplorerTreeTypeAheadKey(e)) {
        return;
      }
      // The open inline new-folder row is a peer treeitem (ARIA ownership)
      // but must not steal type-ahead focus or selection (#5882).
      const items = listVisibleTreeItems(container);
      if (items.length === 0) {
        return;
      }
      const state = typeAheadRef.current;
      if (state.timer) {
        clearTimeout(state.timer);
      }
      state.buffer = appendExplorerTreeTypeAhead(state.buffer, e.key);
      state.timer = setTimeout(() => {
        state.buffer = "";
        state.timer = null;
      }, EXPLORER_TREE_TYPE_AHEAD_TIMEOUT_MS);
      const active = document.activeElement as HTMLElement | null;
      const activeItem = active?.closest?.('[role="treeitem"]');
      const startIndex = activeItem ? items.indexOf(activeItem) : -1;
      const rows: ExplorerTreeTypeAheadRow[] = items.map((el) => {
        const host = el.closest('[data-testid^="tree-node-"]');
        const named = host?.getAttribute("data-node-name") ?? "";
        const label =
          named.trim() || (el.textContent ?? "").trim();
        const testid = host?.getAttribute("data-testid") ?? "";
        return {
          label,
          path: testid.startsWith("tree-node-")
            ? testid.slice("tree-node-".length)
            : "",
        };
      });
      const hit = matchExplorerTreeTypeAhead(
        rows,
        state.buffer,
        startIndex,
      );
      if (hit < 0 || !rows[hit]?.path) {
        return;
      }
      e.preventDefault();
      (items[hit] as HTMLElement).focus();
      handleSelectFolder(
        rows[hit].path,
        findFolderItemForPath(nodesRef.current, rows[hit].path),
      );
    },
    [handleSelectFolder, nodesRef],
  );

  const { rootState, rootKey } = resolveExplorerTreeRoot(nodes, initialPath);
  const error = useMemo(
    () => resolveExplorerTreeError(nodes, rootState.error),
    [nodes, rootState.error],
  );

  const visibleRootChildren = useMemo(() => {
    if (!rootPaths || rootPaths.length === 0) {
      return rootState.children;
    }
    return rootState.children.filter((child) =>
      explorerChildAllowedByRoots(child, rootPaths),
    );
  }, [rootState.children, rootPaths]);

  /**
   * Effective roving tab stop (#7035, #7045 review): resolved against the
   * rendered rows so the tree always keeps exactly one tab stop. The last
   * interacted row wins while it is still visible; otherwise the shell
   * selection wins while visible; otherwise the first visible row. A
   * focusKey naming a collapsed, not-yet-loaded, deleted, or renamed row
   * no longer strands every row at tabIndex=-1, and an external selection
   * change (breadcrumb, list double-click into a folder) moves the tab
   * stop to the newly selected row instead of staying on the old row.
   */
  const visibleRowKeys = useMemo(
    () =>
      collectVisibleExplorerTreeKeys(
        visibleRootChildren,
        expanded,
        nodes,
        rootPaths,
      ),
    [visibleRootChildren, expanded, nodes, rootPaths],
  );
  const tabStopKey = useMemo(() => {
    if (visibleRowKeys.length === 0) {
      return null;
    }
    if (focusKey) {
      const focusNorm = normalizeExplorerTreePathKey(focusKey);
      if (visibleRowKeys.includes(focusNorm)) {
        return focusNorm;
      }
    }
    if (selectedPath) {
      const selectedNorm = normalizeExplorerTreePathKey(selectedPath);
      if (visibleRowKeys.includes(selectedNorm)) {
        return selectedNorm;
      }
    }
    return visibleRowKeys[0];
  }, [focusKey, selectedPath, visibleRowKeys]);

  const inlineCreate: ExplorerTreeInlineCreateState | null = inlineParent
    ? {
        parentKey: inlineParent.key,
        error: inlineError,
        busy: inlineBusy,
        onCommit: (name) => {
          void commitInlineCreate(name);
        },
        onCancel: cancelInlineCreate,
      }
    : null;

  if (error) {
    // Not role=tree: axe aria-required-children fails when there are no treeitems.
    return (
      <div style={treeStyle} data-testid="explorer-tree">
        <div style={errorStateStyle} role="alert" data-testid="explorer-tree-error">
          {error}
        </div>
      </div>
    );
  }

  if (rootState.loaded && visibleRootChildren.length === 0) {
    return (
      <>
        <ExplorerTreeToolbar
          onExpandAll={expandAll}
          onCollapseAll={collapseAll}
          onNewFolder={startInlineCreate}
        />
        <div style={treeStyle} data-testid="explorer-tree">
          <div style={emptyStateStyle} data-testid="explorer-tree-empty">
            {message(EXPLORER_MSG.TREE_EMPTY)}
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <ExplorerTreeToolbar
        onExpandAll={expandAll}
        onCollapseAll={collapseAll}
        onNewFolder={startInlineCreate}
      />
      <div
        style={treeStyle}
        role="tree"
        data-testid="explorer-tree"
        ref={treeRef}
        onKeyDown={onTreeTypeAheadKeyDown}
      >
      <style>{TREE_ROW_FOCUS_CSS}</style>
      {rootState.loading && visibleRootChildren.length === 0 && (
        <div style={emptyStateStyle}>{message(EXPLORER_MSG.TREE_LOADING)}</div>
      )}
      {visibleRootChildren.map((child) => (
        <ExplorerTreeNodeView
          key={normalizeExplorerTreePathKey(child.path)}
          folder={child}
          depth={0}
          expanded={expanded}
          nodes={nodes}
          rootPaths={rootPaths}
          selectedPath={selectedPath}
          onSelectFolder={handleSelectFolder}
          onToggle={toggle}
          onExpandIfCollapsed={expandIfCollapsed}
          inlineCreate={inlineCreate}
          tabStopKey={tabStopKey}
          onFolderContextMenu={onFolderContextMenu}
          onDropItems={onDropItems}
          onDropFiles={onDropFiles}
        />
      ))}
      {inlineCreate &&
      normalizeExplorerTreePathKey(inlineCreate.parentKey) ===
        normalizeExplorerTreePathKey(rootKey) ? (
        <ExplorerTreeInlineNewFolderRow
          depth={0}
          error={inlineCreate.error}
          busy={inlineCreate.busy}
          onCommit={inlineCreate.onCommit}
          onCancel={inlineCreate.onCancel}
        />
      ) : null}
      </div>
    </>
  );
}
