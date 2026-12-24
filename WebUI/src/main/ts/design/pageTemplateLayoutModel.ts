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

import type {
  FlatRegionRow,
  LayoutPropertyRow,
  LayoutRegion,
  LayoutRegionChild,
  LayoutValidationIssue,
  LayoutValidationResult,
  LayoutWidgetItem,
  PageTemplateLayout,
} from "../api/design/types";

/**
 * Pure edit/validation helpers for the Design SPA CM1 page-template layout
 * editor (issue #8395, Phase D4 / G-10).
 */

export function clonePropertyRows(
  rows: readonly LayoutPropertyRow[] | undefined,
): LayoutPropertyRow[] {
  return (rows || []).map((row) => ({
    name: row.name ?? "",
    valueJson: row.valueJson ?? "",
  }));
}

export function cloneWidgetItem(widget: LayoutWidgetItem): LayoutWidgetItem {
  return {
    id: widget.id ?? "",
    definitionId: widget.definitionId ?? "",
    name: widget.name ?? "",
    description: widget.description ?? "",
    properties: clonePropertyRows(widget.properties),
    cssProperties: clonePropertyRows(widget.cssProperties),
  };
}

export function cloneRegion(region: LayoutRegion): LayoutRegion {
  return {
    kind: "region",
    regionId: region.regionId ?? "",
    startTag: region.startTag ?? "",
    endTag: region.endTag ?? "",
    cssClass: region.cssClass ?? "",
    attributes: (region.attributes || []).map((attr) => ({
      name: attr.name ?? "",
      value: attr.value ?? "",
    })),
    children: (region.children || []).map((child): LayoutRegionChild =>
      child.kind === "region"
        ? { kind: "region", region: cloneRegion(child.region) }
        : { kind: "code", templateCode: child.templateCode ?? "" },
    ),
  };
}

export function cloneLayout(layout: PageTemplateLayout): PageTemplateLayout {
  return {
    id: layout.id,
    name: layout.name,
    label: layout.label ?? "",
    description: layout.description ?? "",
    theme: layout.theme ?? "",
    cssOverride: layout.cssOverride ?? "",
    cssRegion: layout.cssRegion ?? "",
    bodyMarkup: layout.bodyMarkup ?? "",
    htmlHeader: layout.htmlHeader ?? "",
    readOnly: layout.readOnly === true,
    rootRegion: cloneRegion(layout.rootRegion),
    regionWidgets: (layout.regionWidgets || []).map((assoc) => ({
      regionId: assoc.regionId ?? "",
      widgets: (assoc.widgets || []).map(cloneWidgetItem),
    })),
    sourceXml: layout.sourceXml ?? "",
  };
}

/** Stable fingerprint of the editable layout (ignores raw source XML/readOnly). */
export function layoutSnapshot(layout: PageTemplateLayout): string {
  return JSON.stringify({
    id: layout.id,
    name: layout.name,
    label: layout.label,
    description: layout.description,
    theme: layout.theme,
    cssOverride: layout.cssOverride,
    cssRegion: layout.cssRegion,
    bodyMarkup: layout.bodyMarkup,
    htmlHeader: layout.htmlHeader,
    rootRegion: layout.rootRegion,
    regionWidgets: layout.regionWidgets,
  });
}

export function layoutsEqual(
  a: PageTemplateLayout,
  b: PageTemplateLayout,
): boolean {
  return layoutSnapshot(a) === layoutSnapshot(b);
}

/** Flatten descendants of the root region in document depth-first order. */
export function flattenRegions(root: LayoutRegion): FlatRegionRow[] {
  const rows: FlatRegionRow[] = [];
  const walk = (
    parent: LayoutRegion,
    parentRegion: LayoutRegion | null,
    path: number[],
    depth: number,
  ): void => {
    for (let i = 0; i < parent.children.length; i += 1) {
      const child = parent.children[i];
      if (!child || child.kind !== "region") continue;
      const childPath = [...path, i];
      rows.push({
        path: childPath,
        depth,
        region: child.region,
        parent: parentRegion,
      });
      walk(child.region, child.region, childPath, depth + 1);
    }
  };
  walk(root, null, [], 0);
  return rows;
}

function replaceRegionAtPath(
  root: LayoutRegion,
  path: readonly number[],
  updater: (region: LayoutRegion) => LayoutRegion,
): LayoutRegion {
  if (path.length === 0) {
    return updater(root);
  }
  const [head, ...rest] = path;
  const child = root.children[head];
  if (!child || child.kind !== "region") {
    return root;
  }
  const nextRegion = replaceRegionAtPath(child.region, rest, updater);
  if (nextRegion === child.region) {
    return root;
  }
  const nextChildren = root.children.slice();
  nextChildren[head] = { kind: "region", region: nextRegion };
  return { ...root, children: nextChildren };
}

function removeChildAtPath(
  root: LayoutRegion,
  parentPath: readonly number[],
  index: number,
): LayoutRegion {
  if (parentPath.length === 0) {
    return {
      ...root,
      children: root.children.filter((_child, i) => i !== index),
    };
  }
  const [head, ...rest] = parentPath;
  const child = root.children[head];
  if (!child || child.kind !== "region") {
    return root;
  }
  const nextRegion = removeChildAtPath(child.region, rest, index);
  if (nextRegion === child.region) {
    return root;
  }
  const nextChildren = root.children.slice();
  nextChildren[head] = { kind: "region", region: nextRegion };
  return { ...root, children: nextChildren };
}

function collectRegionIds(region: LayoutRegion, out: string[]): void {
  for (const child of region.children) {
    if (child.kind === "region") {
      out.push(child.region.regionId);
      collectRegionIds(child.region, out);
    }
  }
}

function collectRegionIdsBeneath(region: LayoutRegion, out: Set<string>): void {
  out.add(region.regionId);
  for (const child of region.children) {
    if (child.kind === "region") {
      collectRegionIdsBeneath(child.region, out);
    }
  }
}

/** Next unused {@code regionN} id (region1, region2, ...). */
export function nextRegionId(root: LayoutRegion): string {
  const ids: string[] = [];
  collectRegionIds(root, ids);
  const taken = new Set(ids.map((id) => id.trim().toLowerCase()));
  let n = 1;
  while (taken.has(`region${n}`)) {
    n += 1;
  }
  return `region${n}`;
}

export function createDefaultRegion(regionId: string): LayoutRegion {
  const id = regionId.trim();
  return {
    kind: "region",
    regionId: id,
    startTag: `<div class="perc-region perc-region-leaf perc-vertical hspan_12 " noAutoResize="false" id="${id}"> <div class=" perc-vertical "> `,
    endTag: " </div></div> ",
    cssClass: "",
    attributes: [],
    children: [
      {
        kind: "code",
        templateCode: `#region("${id}","","","","")`,
      },
    ],
  };
}

/**
 * Add a generated child region under the region identified by {@code parentPath}.
 * The root region itself is not a valid parent path here.
 */
export function addChildRegion(
  layout: PageTemplateLayout,
  parentPath: readonly number[],
): PageTemplateLayout {
  if (parentPath.length === 0) {
    return layout;
  }
  const newRegion = createDefaultRegion(nextRegionId(layout.rootRegion));
  const rootRegion = replaceRegionAtPath(
    layout.rootRegion,
    parentPath,
    (region) => ({
      ...region,
      children: [
        ...region.children,
        { kind: "region", region: newRegion } as LayoutRegionChild,
      ],
    }),
  );
  return { ...layout, rootRegion };
}

/** Update a region's CSS class. */
export function updateRegionCssClass(
  layout: PageTemplateLayout,
  path: readonly number[],
  cssClass: string,
): PageTemplateLayout {
  const rootRegion = replaceRegionAtPath(layout.rootRegion, path, (region) => ({
    ...region,
    cssClass,
  }));
  if (rootRegion === layout.rootRegion) return layout;
  return { ...layout, rootRegion };
}

/**
 * True when the region at {@code path} can be removed while leaving at least
 * one descendant region in the tree. Removing a subtree that contains the only
 * outer region would wipe the whole layout, so it is refused.
 */
export function canRemoveRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): boolean {
  if (path.length === 0) return false;
  const flat = flattenRegions(layout.rootRegion);
  const targetRow = flat.find((row) => samePath(row.path, path));
  if (!targetRow) return false;
  const removedIds = new Set<string>();
  collectRegionIdsBeneath(targetRow.region, removedIds);
  return flat.some((row) => !removedIds.has(row.region.regionId));
}

/**
 * Remove the region at {@code path} (and its descendant regions) along with
 * any widget associations for removed regions. Refuses to remove the last
 * remaining descendant region (including a sole outer region with children);
 * root itself cannot be removed.
 */
export function removeRegion(
  layout: PageTemplateLayout,
  path: readonly number[],
): PageTemplateLayout {
  if (!canRemoveRegion(layout, path)) return layout;
  const target = flattenRegions(layout.rootRegion).find((row) =>
    samePath(row.path, path),
  );
  if (!target) return layout;
  const removedIds = new Set<string>();
  collectRegionIdsBeneath(target.region, removedIds);
  const parentPath = path.slice(0, -1);
  const index = path[path.length - 1];
  const rootRegion = removeChildAtPath(layout.rootRegion, parentPath, index);
  return {
    ...layout,
    rootRegion,
    regionWidgets: layout.regionWidgets.filter(
      (assoc) => !removedIds.has(assoc.regionId),
    ),
  };
}

export function samePath(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

export function regionPathKey(path: readonly number[]): string {
  return path.join(".");
}

function updateWidgetsForRegion(
  layout: PageTemplateLayout,
  regionId: string,
  updater: (widgets: LayoutWidgetItem[]) => LayoutWidgetItem[],
): PageTemplateLayout {
  const existing = layout.regionWidgets.find(
    (assoc) => assoc.regionId === regionId,
  );
  const current = existing ? existing.widgets : [];
  const nextWidgets = updater(current.map(cloneWidgetItem));
  const others = layout.regionWidgets.filter(
    (assoc) => assoc.regionId !== regionId,
  );
  return {
    ...layout,
    regionWidgets:
      nextWidgets.length > 0
        ? [...others, { regionId, widgets: nextWidgets }]
        : others,
  };
}

export function widgetsForRegion(
  layout: PageTemplateLayout,
  regionId: string,
): LayoutWidgetItem[] {
  return layout.regionWidgets.find((assoc) => assoc.regionId === regionId)
    ?.widgets ?? [];
}

export function generateWidgetId(layout: PageTemplateLayout): string {
  const taken = new Set<string>();
  for (const assoc of layout.regionWidgets) {
    for (const widget of assoc.widgets) {
      if (widget.id && widget.id.trim()) taken.add(widget.id.trim());
    }
  }
  let candidate = "";
  do {
    // Positive numeric string matching server PSWidgetItem @MatchPattern
    // (legacy Design used Math.floor(Math.random() * 1e9)).
    candidate = String(
      Math.floor(Math.random() * 900_000_000) + 100_000_000,
    );
  } while (taken.has(candidate));
  return candidate;
}

export function addWidget(
  layout: PageTemplateLayout,
  regionId: string,
  definitionId: string,
): PageTemplateLayout {
  const widget: LayoutWidgetItem = {
    id: generateWidgetId(layout),
    definitionId: definitionId.trim(),
    name: "",
    description: "",
    properties: [],
    cssProperties: [],
  };
  return updateWidgetsForRegion(layout, regionId, (widgets) => [
    ...widgets,
    widget,
  ]);
}

export function removeWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) =>
    widgets.filter((_widget, i) => i !== index),
  );
}

export function moveWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
  delta: -1 | 1,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    const target = index + delta;
    if (
      index < 0 ||
      index >= widgets.length ||
      target < 0 ||
      target >= widgets.length
    ) {
      return widgets;
    }
    const next = widgets.slice();
    const [moved] = next.splice(index, 1);
    if (moved) next.splice(target, 0, moved);
    return next;
  });
}

export function updateWidget(
  layout: PageTemplateLayout,
  regionId: string,
  index: number,
  updater: (widget: LayoutWidgetItem) => LayoutWidgetItem,
): PageTemplateLayout {
  return updateWidgetsForRegion(layout, regionId, (widgets) => {
    if (index < 0 || index >= widgets.length) return widgets;
    const next = widgets.slice();
    const current = next[index];
    if (!current) return widgets;
    next[index] = updater(current);
    return next;
  });
}

export type WidgetPropertyListName = "properties" | "cssProperties";

export function addWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: [...widget[list], { name: "", valueJson: '""' }],
  }));
}

export function updateWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
  propIndex: number,
  patch: Partial<LayoutPropertyRow>,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: widget[list].map((row, i) =>
      i === propIndex ? { ...row, ...patch } : row,
    ),
  }));
}

export function removeWidgetProperty(
  layout: PageTemplateLayout,
  regionId: string,
  widgetIndex: number,
  list: WidgetPropertyListName,
  propIndex: number,
): PageTemplateLayout {
  return updateWidget(layout, regionId, widgetIndex, (widget) => ({
    ...widget,
    [list]: widget[list].filter((_row, i) => i !== propIndex),
  }));
}

const REGION_ID_RE = /^[A-Za-z][A-Za-z0-9_.-]*$/;

function regionIdIssue(rawId: string, seenIds: Set<string>): string | null {
  const id = (rawId || "").trim();
  if (!id) return "Region id is required.";
  if (!REGION_ID_RE.test(id)) {
    return `Region id '${id}' must start with a letter and use only letters, digits, '.', '_' or '-'.`;
  }
  if (seenIds.has(id.toLowerCase())) {
    return `Duplicate region id '${id}'.`;
  }
  seenIds.add(id.toLowerCase());
  return null;
}

function collectRegionIssues(
  layout: PageTemplateLayout,
  issues: LayoutValidationIssue[],
): Map<string, number[]> {
  const flat = flattenRegions(layout.rootRegion);
  if (flat.length === 0) {
    issues.push({
      path: [],
      scope: "root",
      message: "At least one region is required.",
    });
  }
  const rootChildRegions = layout.rootRegion.children.filter(
    (child) => child.kind === "region",
  ).length;
  if (rootChildRegions > 1) {
    issues.push({
      path: [],
      scope: "root",
      message: "Root region may contain at most one outer region.",
    });
  }
  const seenIds = new Set<string>();
  const regionPathById = new Map<string, number[]>();
  for (const row of flat) {
    if (!regionPathById.has(row.region.regionId)) {
      regionPathById.set(row.region.regionId, row.path);
    }
    const message = regionIdIssue(row.region.regionId, seenIds);
    if (message) {
      issues.push({ path: row.path, scope: "region", message });
    }
  }
  return regionPathById;
}

function isValidJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

function propertyIssue(
  prop: LayoutPropertyRow,
  label: string,
  names: Set<string>,
): string | null {
  const propName = (prop.name || "").trim();
  if (!propName) {
    return `${label} property name is required.`;
  }
  if (names.has(propName)) {
    return `Duplicate ${label} property '${propName}'.`;
  }
  names.add(propName);
  if (!isValidJson(prop.valueJson)) {
    return `${label} property '${propName}' value must be valid JSON.`;
  }
  return null;
}

function validatePropertyList(
  rows: readonly LayoutPropertyRow[],
  label: string,
  path: number[],
  widgetIndex: number,
  issues: LayoutValidationIssue[],
): void {
  const names = new Set<string>();
  for (const prop of rows) {
    const message = propertyIssue(prop, label, names);
    if (message) {
      issues.push({ path, widgetIndex, scope: "widget", message });
    }
  }
}

function widgetDefinitionIssue(
  definitionId: string,
  knownWidgetIds?: ReadonlySet<string>,
): string | null {
  if (!definitionId) return "Widget definition is required.";
  if (
    knownWidgetIds &&
    knownWidgetIds.size > 0 &&
    !knownWidgetIds.has(definitionId)
  ) {
    return `Unknown widget definition '${definitionId}'.`;
  }
  return null;
}

function widgetNameIssue(
  name: string,
  seenNames: Set<string>,
): string | null {
  if (!name) return null;
  if (seenNames.has(name)) return `Widget name '${name}' is already in use.`;
  seenNames.add(name);
  return null;
}

function validateOneWidget(
  widget: LayoutWidgetItem,
  path: number[],
  widgetIndex: number,
  knownWidgetIds: ReadonlySet<string> | undefined,
  seenNames: Set<string>,
  issues: LayoutValidationIssue[],
): void {
  const definitionMessage = widgetDefinitionIssue(
    (widget.definitionId || "").trim(),
    knownWidgetIds,
  );
  if (definitionMessage) {
    issues.push({
      path,
      widgetIndex,
      scope: "widget",
      message: definitionMessage,
    });
  }
  const nameMessage = widgetNameIssue((widget.name || "").trim(), seenNames);
  if (nameMessage) {
    issues.push({ path, widgetIndex, scope: "widget", message: nameMessage });
  }
  validatePropertyList(widget.properties, "Widget", path, widgetIndex, issues);
  validatePropertyList(
    widget.cssProperties,
    "CSS",
    path,
    widgetIndex,
    issues,
  );
}

function validateWidgetAssociations(
  layout: PageTemplateLayout,
  regionPathById: Map<string, number[]>,
  knownWidgetIds: ReadonlySet<string> | undefined,
  issues: LayoutValidationIssue[],
): void {
  const seenNames = new Set<string>();
  for (const assoc of layout.regionWidgets) {
    const path = regionPathById.get(assoc.regionId) ?? [];
    if (!regionPathById.has(assoc.regionId)) {
      issues.push({
        path,
        scope: "region",
        message: `Widget associations reference unknown region '${assoc.regionId}'.`,
      });
    }
    assoc.widgets.forEach((widget, widgetIndex) =>
      validateOneWidget(
        widget,
        path,
        widgetIndex,
        knownWidgetIds,
        seenNames,
        issues,
      ),
    );
  }
}

/**
 * Validate the editable layout before save:
 * area/region tree shape (non-empty valid unique ids, at most one outer
 * region under the root), widget definition ids (when catalog is known),
 * unique non-blank widget names (server rejects duplicates), and valid JSON
 * widget property values.
 */
export function validatePageTemplateLayout(
  layout: PageTemplateLayout,
  knownWidgetIds?: ReadonlySet<string>,
): LayoutValidationResult {
  const issues: LayoutValidationIssue[] = [];
  const regionPathById = collectRegionIssues(layout, issues);
  validateWidgetAssociations(layout, regionPathById, knownWidgetIds, issues);
  const ok = issues.length === 0;
  return {
    ok,
    message: ok
      ? ""
      : Array.from(new Set(issues.map((issue) => issue.message))).join(" "),
    issues,
  };
}

export function issuesForRegionPath(
  issues: readonly LayoutValidationIssue[],
  path: readonly number[],
): string[] {
  return issues
    .filter(
      (issue) =>
        issue.scope === "region" &&
        issue.widgetIndex == null &&
        samePath(issue.path, path),
    )
    .map((issue) => issue.message);
}

export function issuesForWidget(
  issues: readonly LayoutValidationIssue[],
  path: readonly number[],
  widgetIndex: number,
): string[] {
  return issues
    .filter(
      (issue) =>
        issue.scope === "widget" &&
        issue.widgetIndex === widgetIndex &&
        samePath(issue.path, path),
    )
    .map((issue) => issue.message);
}

/**
 * Visual-canvas selection + undo/redo history + dirty checks (Spec 998
 * T005–T006 / #8963). Pure immutable helpers over {@link PageTemplateLayout}:
 * every model updater already returns new objects without mutating its input,
 * so history entries can safely hold layout references.
 */

/** True when {@code layout} differs from the last loaded/saved baseline. */
export function isLayoutDirty(
  layout: PageTemplateLayout | null | undefined,
  baseline: PageTemplateLayout | null | undefined,
): boolean {
  if (!layout || !baseline) return false;
  return !layoutsEqual(layout, baseline);
}

export interface LayoutHistory {
  readonly past: readonly PageTemplateLayout[];
  readonly present: PageTemplateLayout;
  readonly future: readonly PageTemplateLayout[];
}

/** Maximum retained undo steps; oldest entries are dropped beyond this cap. */
export const MAX_LAYOUT_HISTORY = 100;

export function createLayoutHistory(
  initial: PageTemplateLayout,
): LayoutHistory {
  return { past: [], present: initial, future: [] };
}

export function canUndoLayoutHistory(history: LayoutHistory): boolean {
  return history.past.length > 0;
}

export function canRedoLayoutHistory(history: LayoutHistory): boolean {
  return history.future.length > 0;
}

/**
 * Record {@code next} as the new present. No-op edits (snapshot-equal to the
 * current present) return the same history reference so callers can skip
 * re-renders; a fresh edit always clears the redo future.
 */
export function pushLayoutHistory(
  history: LayoutHistory,
  next: PageTemplateLayout,
  maxPast: number = MAX_LAYOUT_HISTORY,
): LayoutHistory {
  if (layoutsEqual(history.present, next)) {
    return history;
  }
  const past = [...history.past, history.present];
  while (past.length > maxPast) {
    past.shift();
  }
  return { past, present: next, future: [] };
}

export function undoLayoutHistory(history: LayoutHistory): LayoutHistory {
  const previous = history.past[history.past.length - 1];
  if (!previous) return history;
  return {
    past: history.past.slice(0, -1),
    present: previous,
    future: [history.present, ...history.future],
  };
}

export function redoLayoutHistory(history: LayoutHistory): LayoutHistory {
  const next = history.future[0];
  if (!next) return history;
  return {
    past: [...history.past, history.present],
    present: next,
    future: history.future.slice(1),
  };
}

/**
 * Identity of a region or widget targeted from the visual canvas or tree.
 * Widget selections carry the widget's stable {@code id} when known so the
 * selection follows the widget across reorder/remove instead of silently
 * transferring to whichever widget lands at the same array index.
 */
export type LayoutCanvasSelection =
  | { readonly kind: "region"; readonly regionId: string }
  | {
      readonly kind: "widget";
      readonly regionId: string;
      readonly widgetIndex: number;
      readonly widgetId?: string;
    };

export function regionCanvasSelection(
  regionId: string,
): LayoutCanvasSelection {
  return { kind: "region", regionId };
}

export function widgetCanvasSelection(
  regionId: string,
  widgetIndex: number,
  widgetId?: string,
): LayoutCanvasSelection {
  return widgetId
    ? { kind: "widget", regionId, widgetIndex, widgetId }
    : { kind: "widget", regionId, widgetIndex };
}

export function canvasSelectionsEqual(
  a: LayoutCanvasSelection | null | undefined,
  b: LayoutCanvasSelection | null | undefined,
): boolean {
  if (a == null || b == null) return a == null && b == null;
  if (a.kind !== b.kind || a.regionId !== b.regionId) return false;
  if (a.kind === "widget" && b.kind === "widget") {
    if (a.widgetId !== undefined || b.widgetId !== undefined) {
      return a.widgetId === b.widgetId;
    }
    return a.widgetIndex === b.widgetIndex;
  }
  return a.kind === "region" && b.kind === "region";
}

/**
 * Path of the region with {@code regionId} ({@code []} for the root region
 * itself), or {@code null} when no region carries that id.
 */
export function findRegionPathById(
  root: LayoutRegion,
  regionId: string,
): number[] | null {
  if (!regionId) return null;
  if (root.regionId === regionId) return [];
  const row = flattenRegions(root).find(
    (candidate) => candidate.region.regionId === regionId,
  );
  return row ? [...row.path] : null;
}

export interface ResolvedCanvasSelection {
  readonly path: number[];
  readonly widgetIndex?: number;
}

/**
 * Resolve a canvas selection against a concrete layout. Returns {@code null}
 * when the region (or widget index) no longer exists — e.g. after undo or
 * region removal — so views can drop stale highlights.
 */
export function resolveCanvasSelection(
  layout: PageTemplateLayout,
  selection: LayoutCanvasSelection,
): ResolvedCanvasSelection | null {
  const path = findRegionPathById(layout.rootRegion, selection.regionId);
  if (!path) return null;
  if (selection.kind === "region") {
    return { path };
  }
  const widgets = widgetsForRegion(layout, selection.regionId);
  if (selection.widgetId !== undefined) {
    const foundIndex = widgets.findIndex(
      (widget) => widget.id === selection.widgetId,
    );
    return foundIndex >= 0 ? { path, widgetIndex: foundIndex } : null;
  }
  if (
    selection.widgetIndex < 0 ||
    selection.widgetIndex >= widgets.length
  ) {
    return null;
  }
  return { path, widgetIndex: selection.widgetIndex };
}
