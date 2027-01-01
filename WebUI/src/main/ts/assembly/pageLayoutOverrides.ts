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
 * Pure page-level Layout/Style override model for the Page Visual Editor
 * (spec 998 Phase 3, T014–T015 / #8967, FR-008).
 *
 * <p>Layout mode edits widgets only inside <em>unlocked</em> page regions:
 * {@code PageAdaptor.getRegionInfo} marks a region {@code editable} when
 * the page owns it or the template region carries no widgets
 * (template-empty), and locks template-owned regions with content. The
 * helpers here fail closed — a region (or widget) whose {@code editable}
 * flag is not explicitly {@code true} is locked — and every mutation
 * returns the input unchanged for locked regions, so a locked region can
 * never be altered client-side; the server re-enforces the same gate on
 * save ({@code PageAdaptor.updateRegionInfo}). Locked regions round-trip
 * in the saved page document untouched: page overrides never mutate the
 * parent Page Template.</p>
 *
 * <p>Style mode stores the page CSS override in one marked
 * {@code <style data-perc-page-css-override>} block inside
 * {@code Page.code.head} (the public head-content contract, gap G3), so
 * save stays a lossless full-page PUT and all other head content is
 * preserved byte-for-byte outside the marked block. CSS safety checks
 * stay with the shared design sanitizer
 * ({@code sanitizeCssOverrideForPreview}); callers must refuse blocked
 * CSS before applying it here.</p>
 */

import type {
  PageRegionWire,
  PageWidgetPropertyWire,
  PageWidgetWire,
} from "../api/pages/pagesApi";
import type { AssetDropCriteriaWire } from "../api/assetDropCriteria";
import type { LayoutWidgetOption } from "../api/design/types";
import {
  isSharedAssetPath,
  sharedAssetFolderPath,
  type SharedAssetDragPayload,
} from "../contentBrowser/sharedAssetDrag";
import type { TemplatePreviewRegionInput } from "../design/pageTemplateStylePreview";
import {
  clampRegionColumnSpan,
  MAX_REGION_COLUMN_SPAN,
} from "../design/pageTemplateLayoutModel";

/** Attribute marking the page-level CSS override block in {@code code.head}. */
export const PAGE_CSS_OVERRIDE_MARKER = "data-perc-page-css-override";

/**
 * True when {@code region} is a locked template region: anything but an
 * explicit {@code editable === true} (page-owned or template-empty) is
 * read-only. Fail-closed matches the server gate, which only writes
 * regions it can prove editable.
 */
export function isPageRegionLocked(region: PageRegionWire): boolean {
  return region.editable !== true;
}

/**
 * True when {@code widget} inside {@code region} cannot be edited: the
 * region is locked, or the widget itself is flagged non-editable
 * (template widgets with content stay read-only even in an otherwise
 * editable region; the server mirrors this per-widget flag).
 */
export function isPageWidgetLocked(
  region: PageRegionWire,
  widget: PageWidgetWire,
): boolean {
  return isPageRegionLocked(region) || widget.editable === false;
}

/** Region names in document order (stable identity for panel keys/tests). */
export function pageRegionNames(regions: readonly PageRegionWire[]): string[] {
  return regions.map((region) => region.name);
}

function withRegionWidgets(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgets: PageWidgetWire[],
): PageRegionWire[] {
  return regions.map((region) =>
    region.name === regionName ? { ...region, widgets } : region,
  );
}

/**
 * Move one widget up/down inside its region. Locked regions, locked
 * widgets, unknown regions, and boundary moves return the input array
 * unchanged (same reference).
 */
export function movePageRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  direction: "up" | "down",
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const widget = region.widgets[widgetIndex];
  if (widget == null || isPageWidgetLocked(region, widget)) {
    return regions as PageRegionWire[];
  }
  const target = direction === "up" ? widgetIndex - 1 : widgetIndex + 1;
  if (target < 0 || target >= region.widgets.length) {
    return regions as PageRegionWire[];
  }
  const widgets = region.widgets.slice();
  widgets.splice(widgetIndex, 1);
  widgets.splice(target, 0, widget);
  return withRegionWidgets(regions, regionName, widgets);
}

/**
 * Move one widget to an absolute position inside its region (#9323).
 * Drag-and-drop reorder drops the dragged widget on a target row, so
 * {@code toIndex} is the final index the widget occupies. Locked regions,
 * locked source/target widgets, unknown regions, same-index moves, and
 * out-of-range/non-integer indices return the input array unchanged (same
 * reference), mirroring {@link movePageRegionWidget}.
 */
export function reorderPageRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  fromIndex: number,
  toIndex: number,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  if (
    !Number.isInteger(fromIndex) ||
    !Number.isInteger(toIndex) ||
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= region.widgets.length ||
    toIndex >= region.widgets.length
  ) {
    return regions as PageRegionWire[];
  }
  const widget = region.widgets[fromIndex];
  const target = region.widgets[toIndex];
  if (
    widget == null ||
    target == null ||
    isPageWidgetLocked(region, widget) ||
    isPageWidgetLocked(region, target)
  ) {
    return regions as PageRegionWire[];
  }
  const widgets = region.widgets.slice();
  widgets.splice(fromIndex, 1);
  widgets.splice(toIndex, 0, widget);
  return withRegionWidgets(regions, regionName, widgets);
}

function clonePageWidgetAsset(
  asset: PageWidgetWire["asset"],
): PageWidgetWire["asset"] {
  if (asset == null || typeof asset !== "object" || Array.isArray(asset)) {
    return asset;
  }
  return JSON.parse(JSON.stringify(asset)) as PageWidgetWire["asset"];
}

/**
 * Move one widget from one unlocked page region to another (#9370).
 * {@code toIndex} is the final index the widget occupies in the target
 * region; when omitted the widget is appended. Same-region moves delegate
 * to {@link reorderPageRegionWidget}. Locked source/target regions, locked
 * widgets, unknown regions, and out-of-range/non-integer indices return
 * the input unchanged (same reference). A moved widget keeps its server
 * id, but gains a region-unique instance name when its name already
 * exists in the target region (the server matches id-less widgets by
 * name, so a collision would silently reuse the existing widget).
 */
export function movePageRegionWidgetToRegion(
  regions: readonly PageRegionWire[],
  fromRegionName: string,
  fromIndex: number,
  toRegionName: string,
  toIndex?: number,
): PageRegionWire[] {
  if (
    !Number.isInteger(fromIndex) ||
    (toIndex !== undefined && !Number.isInteger(toIndex))
  ) {
    return regions as PageRegionWire[];
  }
  const source = regions.find((row) => row.name === fromRegionName);
  const target = regions.find((row) => row.name === toRegionName);
  if (
    source == null ||
    target == null ||
    isPageRegionLocked(source) ||
    isPageRegionLocked(target)
  ) {
    return regions as PageRegionWire[];
  }
  const widget = source.widgets[fromIndex];
  if (widget == null || isPageWidgetLocked(source, widget)) {
    return regions as PageRegionWire[];
  }
  if (fromRegionName === toRegionName) {
    return reorderPageRegionWidget(
      regions,
      fromRegionName,
      fromIndex,
      toIndex ?? source.widgets.length - 1,
    );
  }
  const insertAt = toIndex ?? target.widgets.length;
  if (insertAt < 0 || insertAt > target.widgets.length) {
    return regions as PageRegionWire[];
  }
  const moved: PageWidgetWire = {
    ...widget,
    asset: clonePageWidgetAsset(widget.asset),
    name: (widget.name ?? "").trim()
      ? uniquePageWidgetNamePageWide(regions, (widget.name ?? "").trim(), {
          regionName: fromRegionName,
          widgetIndex: fromIndex,
        })
      : widget.name,
  };
  const sourceWidgets = source.widgets.filter(
    (_row, index) => index !== fromIndex,
  );
  const targetWidgets = target.widgets.slice();
  targetWidgets.splice(insertAt, 0, moved);
  return regions.map((region) => {
    if (region.name === fromRegionName) {
      return { ...region, widgets: sourceWidgets };
    }
    if (region.name === toRegionName) {
      return { ...region, widgets: targetWidgets };
    }
    return region;
  });
}

/**
 * Build a fresh copy of {@code source} ready to insert into {@code regions}
 * (#9370 duplicate, #9573 copy/paste): name/type/description, property and
 * CSS-property rows, and the asset wire are deep-cloned so the copy never
 * shares mutable state with the source; the server id is dropped (the
 * server creates a fresh widget from name/type on save) while
 * {@code duplicateOfId} keeps the source identity so the server clones its
 * persisted configuration (properties/CSS/description), which the wire
 * never exposes. The instance name is uniquified page-wide
 * (#9370: asset lookup is page-wide by name, so a same-name widget in
 * another region must also be avoided). Callers guarantee a non-blank
 * name-or-type base.
 */
function preparePageWidgetCopy(
  regions: readonly PageRegionWire[],
  source: PageWidgetWire,
): PageWidgetWire {
  const baseName = (source.name ?? "").trim() || (source.type ?? "").trim();
  const copy: PageWidgetWire = {
    ...source,
    asset: clonePageWidgetAsset(source.asset),
    properties: (source.properties ?? []).map((row) => ({ ...row })),
    cssProperties: (source.cssProperties ?? []).map((row) => ({ ...row })),
    name: uniquePageWidgetNamePageWide(regions, baseName),
    editable: true,
  };
  if (source.properties === undefined) {
    delete copy.properties;
  }
  if (source.cssProperties === undefined) {
    delete copy.cssProperties;
  }
  delete copy.id;
  if (source.id) {
    copy.duplicateOfId = source.id;
  }
  // An id-less source that is itself an unsaved copy keeps its carried
  // duplicateOfId (via the spread above) so the server still clones the
  // original persisted configuration.
  return copy;
}

/**
 * Duplicate one widget inside its unlocked region (#9370), inserted
 * immediately after the source. The copy drops the server id (the server
 * creates a fresh widget from name/type on save), deep-clones the asset
 * wire, and gets a region-unique instance name so a repeated name cannot
 * silently reuse the source widget. Locked input (region, widget,
 * unknown region, bad index) returns the input unchanged.
 */
export function duplicatePageRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const widget = region.widgets[widgetIndex];
  if (widget == null || isPageWidgetLocked(region, widget)) {
    return regions as PageRegionWire[];
  }
  const baseName = (widget.name ?? "").trim() || (widget.type ?? "").trim();
  if (!baseName) {
    return regions as PageRegionWire[];
  }
  const copy = preparePageWidgetCopy(regions, widget);
  const widgets = region.widgets.slice();
  widgets.splice(widgetIndex + 1, 0, copy);
  return withRegionWidgets(regions, regionName, widgets);
}

/**
 * Internal widget clipboard snapshot (#9573, mirroring the template
 * editor's {@code WidgetClipboard} from #9489).
 *
 * <p>{@code widget} is a deep clone captured at copy time (asset wire,
 * property/CSS rows), so later edits to — or removal of — the source
 * widget never mutate the clipboard; {@code sourceRegionName} remembers
 * where the widget was copied from so a paste with no (or a stale)
 * requested target can fall back to the source region.</p>
 */
export interface PageWidgetClipboard {
  readonly widget: PageWidgetWire;
  readonly sourceRegionName: string;
}

function clonePageWidgetForClipboard(widget: PageWidgetWire): PageWidgetWire {
  // Explicit empty configuration (#9573 codex round 2): a persisted
  // widget omits properties/cssProperties/description when empty, but
  // the paste wire must carry the copy-time snapshot explicitly —
  // otherwise the server's duplicateOfId config cloning fills the gaps
  // from the source widget as it stands at save time, leaking edits
  // made after Copy (e.g. inspector property adds) into the paste.
  return {
    ...widget,
    asset: clonePageWidgetAsset(widget.asset),
    description: widget.description ?? "",
    properties: (widget.properties ?? []).map((row) => ({ ...row })),
    cssProperties: (widget.cssProperties ?? []).map((row) => ({ ...row })),
  };
}

/**
 * Copy the widget at {@code regionName}/{@code widgetIndex} onto the
 * internal clipboard (#9573), or {@code null} for unknown regions, bad
 * indices, locked regions, and locked widgets (fail-closed, mirroring
 * {@link duplicatePageRegionWidget}).
 */
export function copyPageRegionWidgetToClipboard(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
): PageWidgetClipboard | null {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return null;
  }
  const baseName =
    (target.widget.name ?? "").trim() || (target.widget.type ?? "").trim();
  if (!baseName) {
    return null;
  }
  return {
    widget: clonePageWidgetForClipboard(target.widget),
    sourceRegionName: regionName,
  };
}

/**
 * Resolve the region a paste should land in (#9573): an explicitly
 * requested target wins when it exists <em>and is unlocked</em> — a
 * locked requested target blocks the paste ({@code null}, no silent
 * fallback) so the caller can announce the lock instead of quietly
 * writing elsewhere. A missing/unknown requested target, or no
 * requested target at all, falls back to the clipboard's source region
 * when it still exists and is unlocked; otherwise {@code null}.
 */
export function resolvePageWidgetPasteRegionName(
  regions: readonly PageRegionWire[],
  clipboard: PageWidgetClipboard | null | undefined,
  requestedRegionName?: string | null,
): string | null {
  if (!clipboard) {
    return null;
  }
  const requested = requestedRegionName
    ? regions.find((row) => row.name === requestedRegionName)
    : undefined;
  if (requestedRegionName && requested != null) {
    return isPageRegionLocked(requested) ? null : requested.name;
  }
  if (clipboard.sourceRegionName) {
    const source = regions.find(
      (row) => row.name === clipboard.sourceRegionName,
    );
    if (source != null && !isPageRegionLocked(source)) {
      return source.name;
    }
  }
  return null;
}

/**
 * Paste the clipboard widget into {@code requestedRegionName} (#9573),
 * falling back to the clipboard's source region when the requested
 * target is missing/unknown (see
 * {@link resolvePageWidgetPasteRegionName}); an explicitly requested
 * <em>locked</em> target refuses the paste. Every paste prepares a
 * fresh copy against the current regions — no server id,
 * {@code duplicateOfId} set, page-unique instance name, preserved
 * type/description/properties/CSS properties/asset — so repeated
 * pastes never collide. {@code insertIndex} (when a valid integer)
 * overrides the default append-at-end position and is clamped to the
 * target region's widget list. A null clipboard, an unresolvable or
 * locked target, or a blank-named clipboard widget returns the input
 * unchanged (same reference). The result is an ordinary immutable
 * regions edit, so it flows through the bounded Layout override
 * undo/redo history like duplicate/move.
 */
export function pastePageRegionWidget(
  regions: readonly PageRegionWire[],
  clipboard: PageWidgetClipboard | null | undefined,
  requestedRegionName?: string | null,
  insertIndex?: number,
): PageRegionWire[] {
  const regionName = resolvePageWidgetPasteRegionName(
    regions,
    clipboard,
    requestedRegionName,
  );
  if (!regionName || !clipboard) {
    return regions as PageRegionWire[];
  }
  const baseName =
    (clipboard.widget.name ?? "").trim() ||
    (clipboard.widget.type ?? "").trim();
  if (!baseName) {
    return regions as PageRegionWire[];
  }
  if (insertIndex !== undefined && !Number.isInteger(insertIndex)) {
    return regions as PageRegionWire[];
  }
  const target = regions.find((row) => row.name === regionName)!;
  const copy = preparePageWidgetCopy(regions, clipboard.widget);
  const widgets = target.widgets.slice();
  const at =
    insertIndex === undefined
      ? widgets.length
      : Math.max(0, Math.min(insertIndex, widgets.length));
  widgets.splice(at, 0, copy);
  return withRegionWidgets(regions, regionName, widgets);
}

/** Page-region widget clipboard shortcuts (#9573). */
export type PageWidgetShortcutAction = "copy" | "paste";

/** Structural view of a keyboard event (#9573); a real {@code KeyboardEvent} satisfies it. */
export interface PageWidgetShortcutKeyboardEvent {
  readonly key: string;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
  readonly altKey?: boolean;
  readonly shiftKey?: boolean;
}

/**
 * Structural view of a DOM event target for editable-field detection
 * (#9573, mirroring the template editor's {@code EditableKeyboardTargetLike}
 * from #9489). A real {@code HTMLElement} satisfies it; tests can pass
 * plain objects with {@code tagName}/{@code isContentEditable}/{@code closest}.
 */
export interface PageWidgetShortcutTargetLike {
  readonly tagName?: string;
  readonly isContentEditable?: boolean;
  readonly closest?: (selector: string) => unknown;
}

/**
 * True when {@code target} is (or sits inside) a text-entry surface —
 * {@code <input>}, {@code <textarea>}, {@code <select>}, or any
 * {@code contentEditable} element — so widget clipboard shortcuts must
 * never intercept typing there (#9573). The {@code closest} probe also
 * catches descendants of a contentEditable host, whose own
 * {@code isContentEditable} is true but whose tag is a plain inline element.
 */
export function isPageWidgetShortcutEditableTarget(
  target: PageWidgetShortcutTargetLike | null | undefined,
): boolean {
  if (!target) return false;
  if (target.isContentEditable === true) return true;
  const tag = (target.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
    return true;
  }
  if (typeof target.closest === "function") {
    try {
      return Boolean(
        target.closest(
          'input, textarea, select, [contenteditable=""], [contenteditable="true"], [contenteditable="plaintext-only"]',
        ),
      );
    } catch {
      return false;
    }
  }
  return false;
}

/**
 * Classify a keyboard event as a page-widget clipboard shortcut (#9573):
 * {@code Ctrl/Cmd+C} copies and {@code Ctrl/Cmd+V} pastes the focused
 * widget. Requires Ctrl or Cmd, never fires with Alt held, never fires
 * from an editable target (native text copy/paste keeps working in
 * fields), and Shift-modified {@code c}/{@code v} chords are browser/OS
 * chords that are never hijacked. Callers must still only
 * {@code preventDefault} when the action is currently doable (a widget
 * is focused / the clipboard resolves to a region), so bare browser
 * copy chords are never hijacked with nothing to act on. Undo/redo
 * stay with {@code overrideHistoryShortcutAction} (#9244).
 */
export function pageWidgetShortcutAction(
  event: PageWidgetShortcutKeyboardEvent,
  target?: PageWidgetShortcutTargetLike | null,
): PageWidgetShortcutAction | null {
  if (!event.ctrlKey && !event.metaKey) return null;
  if (event.altKey) return null;
  if (event.shiftKey) return null;
  if (isPageWidgetShortcutEditableTarget(target)) return null;
  const key = (event.key ?? "").toLowerCase();
  if (key === "c") return "copy";
  if (key === "v") return "paste";
  return null;
}


/** MIME type carrying the JSON page-region widget reorder drag payload (#9323). */
export const PAGE_REGION_WIDGET_DRAG_MIME =
  "application/x-perc-page-region-widget";

/** Drag payload for reordering a widget row inside a page region (#9323). */
export interface PageRegionWidgetDragPayload {
  regionName: string;
  widgetIndex: number;
}

/** Serializes a widget reorder drag payload for {@code DataTransfer.setData}. */
export function serializePageRegionWidgetDrag(
  payload: PageRegionWidgetDragPayload,
): string {
  return JSON.stringify(payload);
}

/**
 * Parses a dropped widget reorder payload fail-closed: malformed JSON, a
 * non-object shape, a blank region name, or an invalid index yields
 * {@code null} so a foreign drag can never reorder a region.
 */
export function parsePageRegionWidgetDrag(
  text: string | null | undefined,
): PageRegionWidgetDragPayload | null {
  if (!text || !String(text).trim()) {
    return null;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(String(text));
  } catch {
    return null;
  }
  if (parsed == null || typeof parsed !== "object" || Array.isArray(parsed)) {
    return null;
  }
  const record = parsed as Record<string, unknown>;
  const regionName =
    typeof record.regionName === "string" ? record.regionName.trim() : "";
  const widgetIndex = record.widgetIndex;
  if (
    !regionName ||
    typeof widgetIndex !== "number" ||
    !Number.isInteger(widgetIndex) ||
    widgetIndex < 0
  ) {
    return null;
  }
  return { regionName, widgetIndex };
}

/**
 * Remove one widget from an unlocked region. Locked input (region,
 * widget, unknown region, bad index) returns the input unchanged.
 */
export function removePageRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const widget = region.widgets[widgetIndex];
  if (widget == null || isPageWidgetLocked(region, widget)) {
    return regions as PageRegionWire[];
  }
  return withRegionWidgets(
    regions,
    regionName,
    region.widgets.filter((_row, index) => index !== widgetIndex),
  );
}

/**
 * Widget inspector edits (#9488): name/description and key/value property
 * rows for widgets inside <em>unlocked</em> regions, plus the region
 * {@code cssClass}. Mirrors the template editor's {@code
 * WidgetPropertiesDrawer} + {@code pageTemplateLayoutModel} helpers
 * ({@code updateWidget}/{@code addWidgetProperty}/… and
 * {@code updateRegionCssClass}) and the design validation rules:
 * non-blank page-unique widget names, required/unique property names
 * per list, and valid JSON property values. Every helper fails closed
 * like the structural edits above — locked region, locked widget,
 * unknown region, or bad index returns the input unchanged (same
 * reference) — and the server re-enforces the same gates on save.
 */

/** Property list an inspector row belongs to (#9488). */
export type PageWidgetPropertyListName = "properties" | "cssProperties";

function withRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  widget: PageWidgetWire,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null) {
    return regions as PageRegionWire[];
  }
  const widgets = region.widgets.slice();
  widgets[widgetIndex] = widget;
  return withRegionWidgets(regions, regionName, widgets);
}

/**
 * Resolve the editable widget an inspector edit targets, or {@code null}
 * when the edit must fail closed (unknown region/index, locked region,
 * or locked widget).
 */
function editablePageWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
): { region: PageRegionWire; widget: PageWidgetWire } | null {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return null;
  }
  const widget = region.widgets[widgetIndex];
  if (widget == null || isPageWidgetLocked(region, widget)) {
    return null;
  }
  return { region, widget };
}

/** Set one widget's {@code name} or {@code description} (#9488). */
export function updatePageRegionWidgetField(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  field: "name" | "description",
  value: string,
): PageRegionWire[] {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return regions as PageRegionWire[];
  }
  return withRegionWidget(regions, regionName, widgetIndex, {
    ...target.widget,
    [field]: value,
  });
}

/**
 * Set an unlocked region's {@code cssClass} (#9488). Locked regions
 * (template-owned) keep the template class and return the input
 * unchanged; the style-preview sketch reads the same field.
 */
export function updatePageRegionCssClass(
  regions: readonly PageRegionWire[],
  regionName: string,
  cssClass: string,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  return regions.map((row) =>
    row.name === regionName ? { ...row, cssClass } : row,
  );
}

/**
 * Region column spans on page regions (#9711, parent #8960): the page
 * counterpart of the template editor's {@code hspan_1}..{@code hspan_12}
 * controls (#9245). A page region carries its span as a whitespace-
 * delimited {@code hspan_N} token inside its saved {@code cssClass}
 * (the class the server renders on the region wrapper), so the helpers
 * below mirror {@code pageTemplateLayoutModel}'s token semantics —
 * first token wins, out-of-range tokens report "full width", updates
 * rewrite only the span token and preserve every custom class — over
 * the plain {@code cssClass} string instead of a startTag. Full width
 * is the token-less state ({@code span === null} / the select's empty
 * option); page regions have no inline-style channel, so removing the
 * token is the whole full-width edit. Bounds clamp through the shared
 * {@code clampRegionColumnSpan} so page and template spans can never
 * disagree about the valid range.
 */
const PAGE_REGION_COLUMN_SPAN_TOKEN_RE = /^hspan_(\d+)$/;
const PAGE_REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE = /(^|\s)hspan_\d+(?=\s|$)/;

/**
 * The region's current valid {@code hspan_N} column span from its
 * {@code cssClass}, or {@code null} when no valid token is present
 * (absent, or the first span-looking token is out of range such as
 * {@code hspan_0}/{@code hspan_16} in legacy markup) — controls report
 * those as full width, mirroring {@code regionColumnSpan}. A token
 * embedded in a hyphenated custom class ({@code x-hspan_6}) is not a
 * span and never matches.
 */
export function pageRegionColumnSpan(
  region: PageRegionWire,
): number | null {
  for (const token of (region.cssClass ?? "").split(/\s+/)) {
    const match = PAGE_REGION_COLUMN_SPAN_TOKEN_RE.exec(token);
    if (!match) {
      continue;
    }
    const value = Number.parseInt(match[1] ?? "", 10);
    if (
      !Number.isInteger(value) ||
      value < 1 ||
      value > MAX_REGION_COLUMN_SPAN
    ) {
      return null;
    }
    return value;
  }
  return null;
}

/**
 * Return {@code cssClass} with its column-span token set to the clamped
 * {@code span}: the first existing {@code hspan_N} token is replaced in
 * place, otherwise the token is appended. Every other token (and the
 * original spacing around the replaced token) survives untouched.
 */
export function withPageRegionColumnSpan(
  cssClass: string,
  span: number,
): string {
  const token = `hspan_${clampRegionColumnSpan(span)}`;
  if (PAGE_REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE.test(cssClass)) {
    return cssClass.replace(
      PAGE_REGION_COLUMN_SPAN_TOKEN_IN_VALUE_RE,
      (_match, prefix: string) => `${prefix}${token}`,
    );
  }
  return cssClass.trimEnd() ? `${cssClass.trimEnd()} ${token}` : token;
}

/**
 * Return {@code cssClass} in the token-less full-width state: every
 * {@code hspan_N} token (valid or legacy out-of-range) is removed and
 * every other class token preserved in order.
 */
export function withoutPageRegionColumnSpan(cssClass: string): string {
  return cssClass
    .split(/\s+/)
    .filter((token) => token !== "")
    .filter((token) => !PAGE_REGION_COLUMN_SPAN_TOKEN_RE.test(token))
    .join(" ");
}

/**
 * Set an unlocked region's column span (#9711): {@code span} (clamped
 * to 1–12) writes/replaces its {@code hspan_N} token inside
 * {@code cssClass}; {@code null} selects full width and removes the
 * token. Locked regions, unknown regions, and no-change updates
 * (same effective class) return the input unchanged (same reference),
 * so a no-op span edit records no undo step — the result is an
 * ordinary immutable regions edit flowing through the Layout
 * override undo/redo history and the style-preview sketch like the
 * {@code cssClass} inspector edit.
 */
export function updatePageRegionColumnSpan(
  regions: readonly PageRegionWire[],
  regionName: string,
  span: number | null,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const current = region.cssClass ?? "";
  const next =
    span == null
      ? withoutPageRegionColumnSpan(current)
      : withPageRegionColumnSpan(current, span);
  if (next === current) {
    return regions as PageRegionWire[];
  }
  return regions.map((row) =>
    row.name === regionName ? { ...row, cssClass: next } : row,
  );
}

/** Keyboard resize direction for a page region column span (#9711). */
export type PageRegionColumnSpanResizeDelta = -1 | 1;

/**
 * Resize an unlocked region's column span by one column (#9711), the
 * model behind the panel's {@code Alt+[/Alt+]} chord: a token-less
 * region spans the full 12 columns, so growing it (or growing at 12 /
 * shrinking at 1) is a no-op returning the input unchanged, while
 * shrinking a token-less region writes {@code hspan_11}. A legacy
 * out-of-range token reports full width, so its first shrink replaces
 * it with a valid token; every custom class token is preserved.
 */
export function resizePageRegionColumnSpan(
  regions: readonly PageRegionWire[],
  regionName: string,
  delta: PageRegionColumnSpanResizeDelta,
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const currentSpan = pageRegionColumnSpan(region);
  const baseSpan = currentSpan ?? MAX_REGION_COLUMN_SPAN;
  const nextSpan = clampRegionColumnSpan(baseSpan + delta);
  if (currentSpan === nextSpan) {
    return regions as PageRegionWire[];
  }
  if (currentSpan === null && nextSpan === MAX_REGION_COLUMN_SPAN) {
    return regions as PageRegionWire[];
  }
  return updatePageRegionColumnSpan(regions, regionName, nextSpan);
}

/** Structural view of a keyboard event for span-resize classification (#9711). */
export interface PageRegionColumnSpanKeyboardEvent {
  readonly key: string;
  readonly altKey?: boolean;
  readonly ctrlKey?: boolean;
  readonly metaKey?: boolean;
}

/**
 * Classify a keyboard event as a page-region column-span resize
 * (#9711): {@code Alt+[} shrinks and {@code Alt+]} grows by one column,
 * mirroring the template editor's bracket chords. Requires Alt held
 * and neither Ctrl nor Cmd (those chords keep their browser/OS
 * meanings). Callers apply their own focus guards (the panel only
 * resizes from the focused region surface itself, never while typing
 * in a field).
 */
export function pageRegionColumnSpanResizeDelta(
  event: PageRegionColumnSpanKeyboardEvent,
): PageRegionColumnSpanResizeDelta | null {
  if (!event.altKey || event.ctrlKey || event.metaKey) {
    return null;
  }
  if (event.key === "[") {
    return -1;
  }
  if (event.key === "]") {
    return 1;
  }
  return null;
}

/** Append a blank property row to one widget property list (#9488). */
export function addPageRegionWidgetProperty(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  list: PageWidgetPropertyListName,
): PageRegionWire[] {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return regions as PageRegionWire[];
  }
  return withRegionWidget(regions, regionName, widgetIndex, {
    ...target.widget,
    [list]: [...(target.widget[list] ?? []), { name: "", valueJson: '""' }],
  });
}

/** Patch one property row's {@code name} or {@code valueJson} (#9488). */
export function updatePageRegionWidgetProperty(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  list: PageWidgetPropertyListName,
  propIndex: number,
  patch: Partial<PageWidgetPropertyWire>,
): PageRegionWire[] {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return regions as PageRegionWire[];
  }
  const rows = target.widget[list] ?? [];
  if (propIndex < 0 || propIndex >= rows.length) {
    return regions as PageRegionWire[];
  }
  return withRegionWidget(regions, regionName, widgetIndex, {
    ...target.widget,
    [list]: rows.map((row, index) =>
      index === propIndex ? { ...row, ...patch } : row,
    ),
  });
}

/** Remove one property row from one widget property list (#9488). */
export function removePageRegionWidgetProperty(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
  list: PageWidgetPropertyListName,
  propIndex: number,
): PageRegionWire[] {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return regions as PageRegionWire[];
  }
  const rows = target.widget[list] ?? [];
  if (propIndex < 0 || propIndex >= rows.length) {
    return regions as PageRegionWire[];
  }
  return withRegionWidget(regions, regionName, widgetIndex, {
    ...target.widget,
    [list]: rows.filter((_row, index) => index !== propIndex),
  });
}

function isValidPropertyJson(raw: string): boolean {
  try {
    JSON.parse(raw);
    return true;
  } catch {
    return false;
  }
}

/**
 * One inspector validation finding (#9488): a stable {@code code} plus
 * substitution args. The panel routes codes through TMX {@code
 * message()} keys, so the pure model never emits display text.
 */
export type PageWidgetInspectorIssueCode =
  | "widget-name-required"
  | "widget-name-duplicate"
  | "property-name-required"
  | "property-duplicate"
  | "property-value-invalid-json";

export interface PageWidgetInspectorIssue {
  code: PageWidgetInspectorIssueCode;
  args: string[];
}

function pagePropertyListIssues(
  rows: readonly PageWidgetPropertyWire[] | undefined,
  issues: PageWidgetInspectorIssue[],
): void {
  const names = new Set<string>();
  for (const row of rows ?? []) {
    const propName = (row.name ?? "").trim();
    if (!propName) {
      issues.push({ code: "property-name-required", args: [] });
      continue;
    }
    if (names.has(propName)) {
      issues.push({ code: "property-duplicate", args: [propName] });
      continue;
    }
    names.add(propName);
    if (!isValidPropertyJson(row.valueJson ?? "")) {
      issues.push({ code: "property-value-invalid-json", args: [propName] });
    }
  }
}

/**
 * True when any editable widget carries invalid property rows (#9488
 * codex round): property rows loaded from the server are always valid
 * (map-derived names/values), so invalid rows can only come from the
 * inspector — gating Save on them page-wide cannot wedge legacy data,
 * and it cannot be bypassed by structurally moving a touched widget.
 */
export function pageWidgetsHavePropertyIssues(
  regions: readonly PageRegionWire[],
): boolean {
  const issues: PageWidgetInspectorIssue[] = [];
  for (const region of regions) {
    if (isPageRegionLocked(region)) {
      continue;
    }
    for (const widget of region.widgets) {
      if (isPageWidgetLocked(region, widget)) {
        continue;
      }
      pagePropertyListIssues(widget.properties, issues);
      pagePropertyListIssues(widget.cssProperties, issues);
      if (issues.length > 0) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Validation messages for one inspector-edited widget (#9488), mirroring
 * the template editor's {@code issuesForWidget} rules: a non-blank name
 * that is unique across the page (case-insensitive, matching the
 * server's page-wide by-name asset lookup), plus per-list required /
 * unique property names and valid JSON values. Locked or unknown
 * widgets have no inspector and therefore no issues.
 */
export function pageWidgetInspectorIssues(
  regions: readonly PageRegionWire[],
  regionName: string,
  widgetIndex: number,
): PageWidgetInspectorIssue[] {
  const target = editablePageWidget(regions, regionName, widgetIndex);
  if (target == null) {
    return [];
  }
  const issues: PageWidgetInspectorIssue[] = [];
  const name = (target.widget.name ?? "").trim();
  if (!name) {
    issues.push({ code: "widget-name-required", args: [] });
  } else {
    const lowered = name.toLowerCase();
    const duplicate = regions.some((region) =>
      region.widgets.some(
        (widget, index) =>
          !(region.name === regionName && index === widgetIndex) &&
          (widget.name ?? "").trim().toLowerCase() === lowered,
      ),
    );
    if (duplicate) {
      issues.push({ code: "widget-name-duplicate", args: [name] });
    }
  }
  pagePropertyListIssues(target.widget.properties, issues);
  pagePropertyListIssues(target.widget.cssProperties, issues);
  return issues;
}

/**
 * First unused instance name for {@code base} inside {@code region}:
 * {@code base}, {@code base 2}, {@code base 3}, ... The server matches
 * id-less widgets by name already present in the region
 * ({@code PageAdaptor.findWidget}), so a repeated catalog name would
 * silently reuse the existing widget instead of creating a new one.
 */
export function uniquePageWidgetName(
  region: PageRegionWire,
  base: string,
): string {
  const taken = new Set(
    region.widgets.map((widget) => (widget.name ?? "").trim()).filter(Boolean),
  );
  if (!taken.has(base)) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base} ${suffix}`)) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

/**
 * First name unused across the whole page (case-insensitive, matching
 * the server's page-wide asset lookup by widget name, #9370):
 * {@code base}, {@code base 2}, {@code base 3}, ... Optionally skips
 * one widget instance (the widget being moved) by reference identity
 * of region+index via {@code exclude}.
 */
export function uniquePageWidgetNamePageWide(
  regions: readonly PageRegionWire[],
  base: string,
  exclude?: { regionName: string; widgetIndex: number },
): string {
  const taken = new Set<string>();
  for (const region of regions) {
    region.widgets.forEach((widget, index) => {
      if (
        exclude &&
        region.name === exclude.regionName &&
        index === exclude.widgetIndex
      ) {
        return;
      }
      const name = (widget.name ?? "").trim().toLowerCase();
      if (name) {
        taken.add(name);
      }
    });
  }
  if (!taken.has(base.toLowerCase())) {
    return base;
  }
  let suffix = 2;
  while (taken.has(`${base} ${suffix}`.toLowerCase())) {
    suffix += 1;
  }
  return `${base} ${suffix}`;
}

/**
 * Append a newly placed widget to an unlocked region. {@code type} is
 * the widget <em>definition id</em> (the server passes it to
 * {@code setDefinitionId}); the new widget carries no server id
 * ({@code PageAdaptor.updateRegionInfo} creates it from name/type on
 * save), is editable, and gets a region-unique instance name. Locked
 * input returns the input unchanged; a blank type is refused.
 */
export function addPageRegionWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  widget: Pick<PageWidgetWire, "name" | "type"> & {
    scope?: string;
    asset?: PageWidgetWire[string];
  },
): PageRegionWire[] {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return regions as PageRegionWire[];
  }
  const type = (widget.type ?? "").trim();
  const name = (widget.name ?? "").trim() || type;
  if (!type || !name) {
    return regions as PageRegionWire[];
  }
  const next: PageWidgetWire = {
    name: uniquePageWidgetName(region, name),
    type,
    editable: true,
    ...(widget.scope ? { scope: widget.scope } : {}),
    ...(widget.asset !== undefined ? { asset: widget.asset } : {}),
  };
  return withRegionWidgets(regions, regionName, [...region.widgets, next]);
}

/** Shared vs. local asset scope of one page widget (spec 998 T019 / #8969, FR-010). */
export type PageWidgetAssetScope = "shared" | "local";

/**
 * Derives a widget's asset scope fail-closed: the server {@code scope}
 * field wins (normalized case-insensitively); otherwise a wire
 * {@code asset.folderPath} under the CMS {@code Assets/} root means
 * shared, and any other present asset means local. Widgets without an
 * asset (or with an empty asset record) have no scope ({@code null}) —
 * callers render no badge and offer no promote/detach for them.
 */
export function widgetAssetScope(
  widget: PageWidgetWire,
): PageWidgetAssetScope | null {
  const scope = String(widget.scope ?? "").trim().toLowerCase();
  if (scope === "shared" || scope === "local") {
    return scope;
  }
  const asset = widget.asset;
  if (asset == null || typeof asset !== "object" || Array.isArray(asset)) {
    return null;
  }
  const record = asset as Record<string, unknown>;
  if (Object.keys(record).length === 0) {
    return null;
  }
  const folderPath = String(record.folderPath ?? record.FolderPath ?? "").trim();
  const assetName = String(record.name ?? record.Name ?? "").trim();
  if ((folderPath && isSharedAssetPath(folderPath)) || isSharedAssetPath(`${folderPath}/${assetName}`)) {
    return "shared";
  }
  return "local";
}

/** Catalog tokens an asset content type is compatible with (normalized, alphanumeric only). */
const ASSET_TYPE_TOKENS: Record<string, string[]> = {
  percimageasset: ["image"],
  percfileasset: ["file", "attachment"],
  percrichtextasset: ["richtext"],
  percrawhtmlasset: ["html", "rawhtml"],
  percsimpletextasset: ["text", "simpletext"],
};

function normalizeOptionToken(value: string | undefined): string {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/**
 * First catalog widget compatible with a dragged shared asset, or
 * {@code null}. Compatibility is by asset content type: an option
 * matches when its type/name/label/id (normalized) equals the asset
 * type or contains the asset type's catalog token (image / file /
 * richtext / html / text). An asset without a known type never matches
 * — placement fails closed rather than guessing a widget definition.
 * Since #9844 this heuristic only picks the catalog definition for the
 * new widget; {@link assetDropCriteriaVerdict} is the authoritative
 * placement gate and runs first in {@link placeSharedAssetWidget}.
 */
export function compatibleWidgetOptionForAsset(
  payload: SharedAssetDragPayload,
  widgetOptions: readonly LayoutWidgetOption[],
): LayoutWidgetOption | null {
  const assetType = normalizeOptionToken(payload.type);
  if (!assetType) {
    return null;
  }
  const tokens = ASSET_TYPE_TOKENS[assetType] ?? [assetType];
  for (const option of widgetOptions) {
    const candidates = [option.type, option.name, option.label, option.id]
      .map(normalizeOptionToken)
      .filter((candidate) => candidate.length > 0);
    const matches = candidates.some(
      (candidate) =>
        candidate === assetType ||
        tokens.some(
          (token) => candidate.includes(token) || (candidate.length >= 3 && token.includes(candidate)),
        ),
    );
    if (matches) {
      return option;
    }
  }
  return null;
}

/** Why a shared-asset placement was refused (#9844); absent when placed. */
export type AssetPlacementRefusalReason =
  | "locked-region"
  | "lookup-failed"
  | "incompatible"
  | "no-compatible-widget";

/**
 * Server-authoritative verdict for one shared asset against the page's
 * widget drop criteria (#9844, parent #8960): {@code allowed} only when
 * at least one server criteria entry lists the asset's content type in
 * its {@code supportedCtypes}. A {@code null} criteria list means the
 * lookup failed or has not completed — placement fails closed with
 * {@code lookup-failed} instead of falling back to the client token
 * heuristic. A blank asset type can never match a server-supported
 * content type and reads as {@code incompatible}.
 */
export function assetDropCriteriaVerdict(
  payload: SharedAssetDragPayload,
  criteria: readonly AssetDropCriteriaWire[] | null,
): { allowed: true } | { allowed: false; reason: AssetPlacementRefusalReason } {
  if (criteria == null) {
    return { allowed: false, reason: "lookup-failed" };
  }
  const assetType = normalizeOptionToken(payload.type);
  if (!assetType) {
    return { allowed: false, reason: "incompatible" };
  }
  const tokens = ASSET_TYPE_TOKENS[assetType] ?? [assetType];
  for (const entry of criteria) {
    for (const supported of entry.supportedCtypes ?? []) {
      const normalized = normalizeOptionToken(supported);
      if (
        normalized === assetType ||
        (normalized.length > 0 && tokens.includes(normalized))
      ) {
        return { allowed: true };
      }
    }
  }
  return { allowed: false, reason: "incompatible" };
}

/** Outcome of placing a shared asset into a region. */
export interface PageAssetPlacementResult {
  regions: PageRegionWire[];
  placed: boolean;
  /** Refusal reason when {@code placed} is false (#9844); absent on success. */
  reason?: AssetPlacementRefusalReason;
}

/**
 * Places a dragged/picked shared asset into an unlocked region as a new
 * asset-backed widget (spec 998 T020 / #8969): the widget definition is
 * the catalog-compatible option for the asset type, and the asset wire
 * carries the shared folder/name so the page save creates the shared
 * relationship (existing {@code PageAdaptor.updateSharedAsset} path).
 * Locked regions and incompatible assets return the input unchanged
 * with {@code placed: false} (fail-closed, mirroring the add gate).
 *
 * <p>Placement additionally requires the server-authoritative drop
 * criteria verdict (#9844): {@code dropCriteria} is the resolved list
 * for the edited page, or {@code null} when the lookup failed / has not
 * completed — either way placement refuses instead of trusting the
 * catalog token heuristic alone. The heuristic still picks <em>which</em>
 * catalog definition the new widget uses, because the server criteria
 * carry no definition id; the server list only authorizes (or refuses)
 * the asset content type.</p>
 */
export function placeSharedAssetWidget(
  regions: readonly PageRegionWire[],
  regionName: string,
  payload: SharedAssetDragPayload,
  widgetOptions: readonly LayoutWidgetOption[],
  dropCriteria: readonly AssetDropCriteriaWire[] | null,
): PageAssetPlacementResult {
  const region = regions.find((row) => row.name === regionName);
  if (region == null || isPageRegionLocked(region)) {
    return {
      regions: regions as PageRegionWire[],
      placed: false,
      reason: "locked-region",
    };
  }
  const verdict = assetDropCriteriaVerdict(payload, dropCriteria);
  if (!verdict.allowed) {
    return {
      regions: regions as PageRegionWire[],
      placed: false,
      reason: verdict.reason,
    };
  }
  const option = compatibleWidgetOptionForAsset(payload, widgetOptions);
  if (option == null) {
    return {
      regions: regions as PageRegionWire[],
      placed: false,
      reason: "no-compatible-widget",
    };
  }
  const asset: Record<string, unknown> = {
    name: payload.name,
    folderPath: sharedAssetFolderPath(payload),
    scope: "shared",
    ...(payload.assetId ? { id: payload.assetId } : {}),
    ...(payload.type ? { type: payload.type } : {}),
  };
  return {
    regions: addPageRegionWidget(regions, regionName, {
      name: payload.name,
      type: option.id,
      scope: "shared",
      asset,
    }),
    placed: true,
  };
}

/**
 * Merge the author's working regions onto a freshly re-fetched page
 * document before the full-page PUT (Codex P1/P2): fresh locked regions
 * always win (template content is server-owned), unlocked regions take
 * the working copy with fresh widget assets/scopes spliced back in,
 * fresh-only regions are preserved, and working-only regions (deleted
 * server-side meanwhile) are dropped — submitting one breaks the
 * server asset pass after the page itself has saved.
 */
/** Inspector-field equality for the baseline-aware merge (#9488). */
function inspectorFieldsEqual(a: PageWidgetWire, b: PageWidgetWire): boolean {
  return (
    (a.name ?? "") === (b.name ?? "") &&
    (a.description ?? "") === (b.description ?? "") &&
    JSON.stringify(a.properties ?? []) === JSON.stringify(b.properties ?? []) &&
    JSON.stringify(a.cssProperties ?? []) === JSON.stringify(b.cssProperties ?? [])
  );
}

/**
 * Baseline index for the inspector merge (#9488 codex round 4): widgets
 * by server id and regions by name from the saved baseline document.
 */
function baselineInspectorIndex(baselineRegions?: readonly PageRegionWire[]): {
  byId: Map<string, PageWidgetWire>;
  regionByName: Map<string, PageRegionWire>;
} {
  const byId = new Map<string, PageWidgetWire>();
  const regionByName = new Map<string, PageRegionWire>();
  if (baselineRegions != null) {
    for (const baselineRegion of baselineRegions) {
      regionByName.set(baselineRegion.name, baselineRegion);
      for (const baselineWidget of baselineRegion.widgets) {
        const id = (baselineWidget.id ?? "").trim();
        if (id && !byId.has(id)) {
          byId.set(id, baselineWidget);
        }
      }
    }
  }
  return { byId, regionByName };
}

/**
 * Copies fresh inspector fields onto {@code mergedWidget} when the
 * working widget still equals its baseline (#9488 codex round 4);
 * author-edited fields keep their working values.
 */
function applyBaselineInspectorFields(
  mergedWidget: PageWidgetWire,
  match: PageWidgetWire,
  baselineWidget: PageWidgetWire | undefined,
  workingWidget: PageWidgetWire,
): void {
  if (baselineWidget == null || !inspectorFieldsEqual(baselineWidget, workingWidget)) {
    return;
  }
  if (match.name === undefined) {
    delete mergedWidget.name;
  } else {
    mergedWidget.name = match.name;
  }
  if (match.description === undefined) {
    delete mergedWidget.description;
  } else {
    mergedWidget.description = match.description;
  }
  if (match.properties === undefined) {
    delete mergedWidget.properties;
  } else {
    mergedWidget.properties = match.properties;
  }
  if (match.cssProperties === undefined) {
    delete mergedWidget.cssProperties;
  } else {
    mergedWidget.cssProperties = match.cssProperties;
  }
}

/** Shared lookups and name-allocation state for one working-region merge. */
interface MergeWorkingRegionContext {
  freshById: Map<string, PageWidgetWire>;
  baselineWidgetById: Map<string, PageWidgetWire>;
  baselineRegionByName: Map<string, PageRegionWire>;
  freshNames: Set<string>;
  reservedNames: Set<string>;
  allocatedNames: Set<string>;
}

/**
 * Page-wide fresh widget index by trimmed server id (first occurrence
 * wins; #9370 cross-region moves): a widget moved to another region
 * keeps its server id, so fresh asset/scope lookup falls back to this
 * index when the destination region has no match — otherwise a stale
 * working asset snapshot would be resubmitted and overwrite newer
 * content on save.
 */
function freshWidgetsById(
  freshRegions: readonly PageRegionWire[],
): Map<string, PageWidgetWire> {
  const freshById = new Map<string, PageWidgetWire>();
  for (const freshRegion of freshRegions) {
    for (const freshWidget of freshRegion.widgets) {
      const id = (freshWidget.id ?? "").trim();
      if (id && !freshById.has(id)) {
        freshById.set(id, freshWidget);
      }
    }
  }
  return freshById;
}

/**
 * Lower-cased widget names across {@code regions} (trimmed, blanks
 * skipped), matching the server's page-wide by-name asset lookup
 * (#9370).
 */
function normalizedWidgetNameSet(
  regions: readonly PageRegionWire[],
): Set<string> {
  const names = new Set<string>();
  for (const region of regions) {
    for (const row of region.widgets) {
      const name = (row.name ?? "").trim().toLowerCase();
      if (name) {
        names.add(name);
      }
    }
  }
  return names;
}

/**
 * Renames an id-less working widget whose name collides with a
 * persisted fresh name (#9370): id-less widgets are always newly
 * added/duplicated, so the server must create a fresh instance
 * instead of reusing the namesake (and never adopt a same-name fresh
 * widget's asset). Allocation is stem-based against persisted plus
 * working names and names already allocated by this merge, so two
 * renames in one merge cannot collide with each other or any row
 * (a colliding "Hero 2" becomes "Hero 3", not "Hero 2 2"). Widgets
 * without a collision keep their identity.
 */
function uniquifyIdlessWidgetName(
  widget: PageWidgetWire,
  context: MergeWorkingRegionContext,
): PageWidgetWire {
  const name = (widget.name ?? "").trim();
  if (!name || !context.freshNames.has(name.toLowerCase())) {
    return widget;
  }
  const stem = name.replace(/ \d+$/, "");
  let candidate = stem;
  let suffix = 2;
  while (
    context.reservedNames.has(candidate.toLowerCase()) ||
    context.allocatedNames.has(candidate.toLowerCase())
  ) {
    candidate = `${stem} ${suffix}`;
    suffix += 1;
  }
  context.allocatedNames.add(candidate.toLowerCase());
  return { ...widget, name: candidate };
}

/**
 * Splices the fresh asset/scope onto {@code mergedWidget}: fresh
 * values are authoritative for existing widgets, and when the fresh
 * widget carries none (removed server-side since load) the stale
 * working value is deleted, not retained.
 */
function spliceFreshAssetAndScope(
  mergedWidget: PageWidgetWire,
  match: PageWidgetWire,
): void {
  if (match.asset === undefined) {
    delete mergedWidget.asset;
  } else {
    mergedWidget.asset = match.asset;
  }
  if (match.scope === undefined) {
    delete mergedWidget.scope;
  } else {
    mergedWidget.scope = match.scope;
  }
}

/**
 * Merges one working widget onto the fresh document: id-less widgets
 * only get the rename collision guard; widgets with a server id take
 * the fresh asset/scope (matched in-region first, then page-wide by
 * id for cross-region moves) plus any baseline-untouched inspector
 * fields. Identity matching mirrors the server: id when the working
 * widget carries one, else name.
 */
function mergeWorkingWidget(
  widget: PageWidgetWire,
  fresh: PageRegionWire,
  context: MergeWorkingRegionContext,
): PageWidgetWire {
  if (!widget.id) {
    return uniquifyIdlessWidgetName(widget, context);
  }
  const match =
    fresh.widgets.find((row) => row.id === widget.id) ??
    context.freshById.get(widget.id);
  if (match == null) {
    return widget;
  }
  const mergedWidget: PageWidgetWire = { ...widget };
  spliceFreshAssetAndScope(mergedWidget, match);
  // Untouched inspector fields take the fresh values (baseline-aware
  // merge, #9488 codex round 4); edited fields keep working values.
  applyBaselineInspectorFields(
    mergedWidget,
    match,
    context.baselineWidgetById.get((widget.id ?? "").trim()),
    widget,
  );
  return mergedWidget;
}

/**
 * Merges one unlocked region: the working copy (widget order/content)
 * with fresh widget assets spliced back in, plus the baseline-aware
 * region cssClass (#9488): when the author never touched the class
 * (working == baseline) the fresh server value wins.
 */
function mergeWorkingRegion(
  fresh: PageRegionWire,
  working: PageRegionWire,
  context: MergeWorkingRegionContext,
): PageRegionWire {
  const widgets = working.widgets.map((widget) =>
    mergeWorkingWidget(widget, fresh, context),
  );
  const mergedRegion: PageRegionWire = { ...working, widgets };
  const baselineRegion = context.baselineRegionByName.get(fresh.name);
  if (
    baselineRegion != null &&
    (baselineRegion.cssClass ?? "") === (working.cssClass ?? "")
  ) {
    if (fresh.cssClass === undefined) {
      delete mergedRegion.cssClass;
    } else {
      mergedRegion.cssClass = fresh.cssClass;
    }
  }
  return mergedRegion;
}

export function mergeWorkingPageRegions(
  freshRegions: readonly PageRegionWire[],
  workingRegions: readonly PageRegionWire[],
  baselineRegions?: readonly PageRegionWire[],
): PageRegionWire[] {
  const workingByName = new Map(workingRegions.map((row) => [row.name, row]));
  // Baseline-aware inspector merge (#9488 codex round 4): when the
  // caller passes the saved baseline, inspector fields the author never
  // touched (working == baseline, matched by server id) take the fresh
  // server values, so an unrelated reorder save from a stale tab cannot
  // silently overwrite another tab's newer name/description/properties.
  // Fields the author actually edited keep the working values. Without
  // a baseline the index is empty, so every lookup below is a no-op.
  const baseline = baselineInspectorIndex(baselineRegions);
  const freshNames = normalizedWidgetNameSet(freshRegions);
  const reservedNames = normalizedWidgetNameSet(workingRegions);
  for (const name of freshNames) {
    reservedNames.add(name);
  }
  const context: MergeWorkingRegionContext = {
    freshById: freshWidgetsById(freshRegions),
    baselineWidgetById: baseline.byId,
    baselineRegionByName: baseline.regionByName,
    freshNames,
    reservedNames,
    allocatedNames: new Set<string>(),
  };
  // Fresh locked regions always win (template content is server-owned);
  // unlocked regions take the working copy; fresh-only regions are
  // preserved; working-only regions (deleted server-side meanwhile)
  // are dropped — PageAdaptor.updateAssetInfo dereferences every
  // submitted region in the merged tree and would fail the save after
  // page persistence if an unknown region rode along (Codex P2).
  return freshRegions.map((fresh) => {
    if (isPageRegionLocked(fresh)) {
      return fresh;
    }
    const working = workingByName.get(fresh.name);
    if (working == null) {
      return fresh;
    }
    return mergeWorkingRegion(fresh, working, context);
  });
}

/**
 * Stable fingerprint of the editable override state (region cssClass
 * plus widget identity/order and inspector fields — name, description,
 * and both property row lists, #9488; assets and other preserved fields
 * do not affect dirty state). Mirrors the design layout snapshot peer.
 */
export function pageRegionsSnapshot(regions: readonly PageRegionWire[]): string {
  return JSON.stringify(
    regions.map((region) => ({
      name: region.name,
      cssClass: region.cssClass ?? "",
      widgets: region.widgets.map((widget) => ({
        id: widget.id ?? "",
        name: widget.name ?? "",
        type: widget.type ?? "",
        description: widget.description ?? "",
        properties: widget.properties ?? [],
        cssProperties: widget.cssProperties ?? [],
      })),
    })),
  );
}

/** True when working regions differ from the saved baseline. */
export function pageRegionsDirty(
  baseline: readonly PageRegionWire[],
  working: readonly PageRegionWire[],
): boolean {
  return pageRegionsSnapshot(baseline) !== pageRegionsSnapshot(working);
}

const PAGE_STYLE_BLOCK_RE =
  /<style\b[^>]*\bdata-perc-page-css-override\b[^>]*>([\s\S]*?)<\/style\s*>/i;

/** CSS text of the marked page override block in {@code head}, or "" when absent. */
export function extractPageCssOverride(head: string | null | undefined): string {
  if (!head) {
    return "";
  }
  const match = PAGE_STYLE_BLOCK_RE.exec(head);
  return match?.[1]?.trim() ?? "";
}

const CSS_BREAKOUT_TAG_RE = /<\s*\/?\s*(?:style|script)\b[^>]*>|<!--/gi;

/**
 * Remove markup that could terminate the surrounding {@code <style>}
 * element (or open a script/comment context) from operator-supplied CSS.
 * Runs until stable so nested spellings (e.g. {@code <</style>style>})
 * cannot reassemble a breakout sequence after one pass. Defense in depth:
 * callers still gate CSS through the design CSS sanitizer and refuse
 * blocked payloads before calling {@link applyPageCssOverrideToHead}.
 */
function neutralizeCssBreakoutTags(css: string): string {
  let neutralized = css;
  let previous: string;
  do {
    previous = neutralized;
    neutralized = neutralized.replace(CSS_BREAKOUT_TAG_RE, "");
  } while (neutralized !== previous);
  return neutralized;
}

/**
 * Write {@code css} into the marked override block of {@code head}:
 * replaces the existing marked block, appends one when absent, and
 * removes the block entirely for blank CSS. All other head content is
 * preserved. Callers gate {@code css} through the design CSS sanitizer
 * first and must not call this with blocked payloads; as defense in depth
 * this writer also neutralizes style/script breakout tags in {@code css}.
 */
export function applyPageCssOverrideToHead(
  head: string | null | undefined,
  css: string,
): string {
  const current = head ?? "";
  const safeCss = neutralizeCssBreakoutTags(css);
  const block = safeCss.trim()
    ? `<style ${PAGE_CSS_OVERRIDE_MARKER}>${safeCss}</style>`
    : "";
  const existing = PAGE_STYLE_BLOCK_RE.exec(current);
  if (existing) {
    return (
      current.slice(0, existing.index) +
      block +
      current.slice(existing.index + existing[0].length)
    );
  }
  if (!block) {
    return current;
  }
  return current ? `${current}\n${block}` : block;
}

/** True when {@code css} differs from the saved baseline override. */
export function pageStyleDirty(baselineCss: string, workingCss: string): boolean {
  return baselineCss.trim() !== workingCss.trim();
}

/**
 * Sketch regions and their widgets for the shared style-preview panel:
 * every page region in document order, locked ones included (the preview
 * shows the page shape; only Layout mode edits it). Widgets are carried so the
 * sketch annotates them ({@code data-widget-id}) and Style-mode selection
 * / hover sync can target them (#9406); a widget without an id keeps an
 * empty id and is left unselectable rather than inventing one. The
 * region {@code cssClass} rides the sketch (#9488) instead of the former
 * constant "" so an inspector-edited class shows in the preview.
 */
export function pageRegionsForStylePreview(
  regions: readonly PageRegionWire[],
): TemplatePreviewRegionInput[] {
  return regions.map((region) => ({
    regionId: region.name,
    cssClass: region.cssClass ?? "",
    depth: 0,
    widgets: (region.widgets ?? []).map((widget) => ({
      widgetId: widget.id ?? "",
      name: widget.name ?? "",
    })),
  }));
}
