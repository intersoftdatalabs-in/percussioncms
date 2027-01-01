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
 * Layout-mode page region overrides (spec 998 T014 / #8967, FR-008).
 *
 * <p>Renders the page regions from the author-authorized scoped override
 * read ({@code GET /pages/{id}/layout-style-overrides}, #9052).
 * Locked template regions are visibly protected: a Locked badge, the
 * read-only hint, plain widget rows, and no edit controls. Unlocked
 * regions expose add (widget catalog pick), move up/down, and remove
 * per editable widget; every mutation is applied through the guarded
 * pure helpers in {@code pageLayoutOverrides.ts} and only persists when
 * the author saves — the parent Page Template is never touched.</p>
 */

import React, { useRef, useState } from "react";
import type { LayoutWidgetOption } from "../api/design/types";
import type {
  PageRegionWire,
  PageWidgetPropertyWire,
  PageWidgetWire,
  WidgetAssetUsageWire,
} from "../api/pages/pagesApi";
import {
  SHARED_ASSET_DRAG_MIME,
  parseSharedAssetDrag,
  type SharedAssetDragPayload,
} from "../contentBrowser/sharedAssetDrag";
import { message } from "../i18n/message";
import { DESIGN_MSG } from "../design/messages";
import {
  clampRegionColumnSpan,
  MAX_REGION_COLUMN_SPAN,
} from "../design/pageTemplateLayoutModel";
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import {
  isPageRegionLocked,
  isPageWidgetLocked,
  PAGE_REGION_WIDGET_DRAG_MIME,
  pageRegionColumnSpan,
  pageRegionColumnSpanResizeDelta,
  pageWidgetInspectorIssues,
  pageWidgetShortcutAction,
  pageWidgetsHavePropertyIssues,
  parsePageRegionWidgetDrag,
  resolvePageWidgetPasteRegionName,
  serializePageRegionWidgetDrag,
  widgetAssetScope,
  type PageWidgetClipboard,
  type PageWidgetInspectorIssueCode,
  type PageWidgetPropertyListName,
} from "./pageLayoutOverrides";
import { UnusedAssetsInspector } from "./UnusedAssetsInspector";
import { WidgetAssetBinaryControl } from "./WidgetAssetBinaryControl";
import {
  widgetAssetTypeOf,
  type ResolvedWidgetAssetBinary,
  type WidgetAssetBinaryField,
} from "./widgetAssetBinary";

export interface PageRegionOverridesPanelProps {
  /** Working-copy regions, or {@code null} when overrides are unavailable. */
  regions: readonly PageRegionWire[] | null;
  /** Widget catalog choices for the add-widget pickers (unlocked regions). */
  widgetOptions: readonly LayoutWidgetOption[];
  saving: boolean;
  dirty: boolean;
  notice: string | null;
  noticeRole: "status" | "alert";
  onMove: (regionName: string, widgetIndex: number, direction: "up" | "down") => void;
  /**
   * Drag-and-drop widget reorder inside an unlocked region (#9323).
   * Optional so panel-only callers/tests render no draggable rows;
   * AssemblyHost wires it to {@code reorderPageRegionWidget} so drops join
   * the bounded Layout override undo/redo history. Keyboard Up/Down move
   * buttons remain the accessible keyboard equivalent either way.
   */
  onReorder?: (regionName: string, fromIndex: number, toIndex: number) => void;
  /**
   * Cross-region widget move (#9370): drags and the keyboard
   * move-to-region control move a widget between unlocked regions
   * (same-region drops delegate to {@code onReorder} when wired).
   * Optional so panel-only callers/tests keep intra-region behavior;
   * locked target regions are never offered and the guarded model
   * helper refuses them again. AssemblyHost wires it into the bounded
   * Layout override undo/redo history with a live-region announcement.
   */
  onMoveToRegion?: (
    fromRegionName: string,
    fromIndex: number,
    toRegionName: string,
    toIndex?: number,
  ) => void;
  /**
   * Duplicate one widget inside its region (#9370). Optional so
   * panel-only callers/tests render no duplicate button; AssemblyHost
   * wires it to {@code duplicatePageRegionWidget} (undo/redo + notice).
   */
  onDuplicate?: (regionName: string, widgetIndex: number) => void;
  /**
   * Widget clipboard copy/paste (#9573, mirroring the template editor's
   * #9489 clipboard). Optional so panel-only callers/tests render no
   * Copy/Paste controls or shortcuts; AssemblyHost owns the internal
   * clipboard snapshot, applies pastes through
   * {@code pastePageRegionWidget} into the bounded layout undo/redo
   * history, and announces copy/paste/locked-blocked outcomes through
   * the panel notice ({@code role=status}/{@code alert}). The panel
   * tracks the focused widget/region so {@code Ctrl/Cmd+C} copies it
   * and {@code Ctrl/Cmd+V} pastes into its region — never from inside
   * a text-entry field (the pure {@code pageWidgetShortcutAction}
   * guard), and only {@code preventDefault}ing when actionable.
   */
  onCopyWidget?: (regionName: string, widgetIndex: number) => void;
  onPasteWidget?: (regionName?: string) => void;
  /** Current internal clipboard snapshot, or {@code null} when empty (#9573). */
  widgetClipboard?: PageWidgetClipboard | null;
  /**
   * Widget inspector edits (#9488): name/description fields and
   * key/value property rows for widgets inside unlocked regions,
   * mirroring the template editor's WidgetPropertiesDrawer. Optional
   * so panel-only callers/tests render no inspector; AssemblyHost
   * wires them through the guarded pageLayoutOverrides helpers into
   * the bounded layout undo/redo history. Locked regions/widgets
   * never render inspector controls.
   */
  onUpdateWidgetField?: (
    regionName: string,
    widgetIndex: number,
    field: "name" | "description",
    value: string,
  ) => void;
  onAddWidgetProperty?: (
    regionName: string,
    widgetIndex: number,
    list: PageWidgetPropertyListName,
  ) => void;
  onUpdateWidgetProperty?: (
    regionName: string,
    widgetIndex: number,
    list: PageWidgetPropertyListName,
    propIndex: number,
    patch: Partial<PageWidgetPropertyWire>,
  ) => void;
  onRemoveWidgetProperty?: (
    regionName: string,
    widgetIndex: number,
    list: PageWidgetPropertyListName,
    propIndex: number,
  ) => void;
  /**
   * Region CSS-class edit (#9488) for unlocked regions. Optional so
   * panel-only callers render no cssClass field; locked regions show
   * their template class read-only instead.
   */
  onUpdateRegionCssClass?: (regionName: string, cssClass: string) => void;
  /**
   * Region column-span edit (#9711, parent #8960): the Column span
   * select (empty = Full width, otherwise 1–12) and the
   * {@code Alt+[/Alt+]} keyboard resize on a focused unlocked region
   * report the target span here ({@code null} = full width). Optional
   * so panel-only callers/tests render no span control; AssemblyHost
   * applies it through {@code updatePageRegionColumnSpan} into the
   * bounded Layout undo/redo history (the saved {@code cssClass}
   * token also rides the live Style preview sketch). Locked regions
   * show their span read-only and are never focusable for resize.
   */
  onUpdateRegionColumnSpan?: (regionName: string, span: number | null) => void;
  onRemove: (regionName: string, widgetIndex: number) => void;
  onAdd: (regionName: string, option: LayoutWidgetOption) => void;
  onSave: () => void;
  onDiscard: () => void;
  /**
   * Bounded Layout override undo/redo (#9244). Optional so panel-only
   * callers/tests render no history buttons; AssemblyHost wires them to
   * its layout history stack with proper disabled states.
   */
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  /**
   * Widget asset scope actions (spec 998 T019 / #8969). All optional:
   * badges always render from wire scope, but promote/detach/usage
   * controls appear only when the host wires the handlers (AssemblyHost
   * wires the author-authorized Pages REST operations).
   */
  onPromoteWidgetAsset?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
    target: { name: string; folderPath: string },
  ) => void;
  onDetachWidgetAsset?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ) => void;
  onLoadWidgetAssetUsage?: (
    regionName: string,
    widgetIndex: number,
    widget: PageWidgetWire,
  ) => Promise<WidgetAssetUsageWire>;
  /** Opens the host content-browser picker to place a shared asset in the region (T020). */
  onBrowseSharedAssets?: (regionName: string) => void;
  /** Accepts a shared-asset drag payload dropped on the region (T020). */
  onDropSharedAsset?: (regionName: string, payload: SharedAssetDragPayload) => void;
  /** Key of the widget row whose asset action is in flight ({@code region:index}), if any. */
  assetActionBusyKey?: string | null;
  /** Default shared folder offered in the promote form (CMS logical path). */
  defaultSharedFolder?: string;
  /**
   * Inline widget-asset binary/image upload seams (spec 998 FR-010 / #9197).
   * Optional so the panel unit tests and callers without the asset binary
   * contract render no upload action.
   */
  assetBinaryFieldsByType?: Readonly<
    Record<string, readonly WidgetAssetBinaryField[]>
  >;
  currentUser?: string;
  pageLockOwner?: string;
  onResolveWidgetAssetBinary?: (
    widget: PageWidgetWire,
  ) => Promise<ResolvedWidgetAssetBinary>;
  onUploadWidgetAssetBinary?: (
    assetId: string,
    fieldName: string,
    file: File,
  ) => Promise<unknown>;
  onWidgetAssetBinaryUploaded?: () => void;
  /**
   * Page id for the unused/orphan assets inspector (#9843, parent #8960).
   * Optional so panel-only callers/tests render no inspector; AssemblyHost
   * passes the current page id (override payload GUID, else content id) so
   * authors can inspect and clear orphan asset-widget relationships left
   * behind by widget removal or page-template switches.
   */
  orphanPageId?: string;
}

/** Inspector validation codes → TMX keys (#9488 codex round). */
const INSPECTOR_ISSUE_MSG: Record<PageWidgetInspectorIssueCode, string> = {
  "widget-name-required": ASSEMBLY_MSG.WIDGET_INSPECTOR_NAME_REQUIRED,
  "widget-name-duplicate": ASSEMBLY_MSG.WIDGET_INSPECTOR_NAME_DUPLICATE,
  "property-name-required": ASSEMBLY_MSG.WIDGET_INSPECTOR_PROPERTY_NAME_REQUIRED,
  "property-duplicate": ASSEMBLY_MSG.WIDGET_INSPECTOR_PROPERTY_DUPLICATE,
  "property-value-invalid-json":
    ASSEMBLY_MSG.WIDGET_INSPECTOR_PROPERTY_VALUE_INVALID_JSON,
};

/**
 * Stable touched-widget identity (#9488 codex round): server id when
 * the widget has one (survives reorder/move edits), else its position.
 * Position-keyed tracking alone let a structural move strand the
 * touched mark on another widget and bypass the Save gate.
 */
function inspectorIdentityFor(
  regionName: string,
  widgetIndex: number,
  widget: PageWidgetWire,
): string {
  const id = (widget.id ?? "").trim();
  return id ? `id:${id}` : `pos:${regionName}:${widgetIndex}`;
}

function widgetLabel(widget: PageWidgetWire): string {
  const primary = widget.name?.trim() || widget.type?.trim() || widget.id?.trim();
  return primary || message(ASSEMBLY_MSG.REGION_WIDGET);
}

function widgetAssetName(widget: PageWidgetWire): string {
  const asset = widget.asset;
  if (asset != null && typeof asset === "object" && !Array.isArray(asset)) {
    const record = asset as Record<string, unknown>;
    const name = String(record.name ?? record.Name ?? "").trim();
    if (name) {
      return name;
    }
  }
  return (widget.name ?? "").trim();
}

type UsageDrawerState = WidgetAssetUsageWire | "loading" | "error";

interface WidgetDragPosition {
  regionName: string;
  index: number;
}

export function PageRegionOverridesPanel({
  regions,
  widgetOptions,
  saving,
  dirty,
  notice,
  noticeRole,
  onMove,
  onReorder,
  onMoveToRegion,
  onDuplicate,
  onCopyWidget,
  onPasteWidget,
  widgetClipboard = null,
  onUpdateWidgetField,
  onAddWidgetProperty,
  onUpdateWidgetProperty,
  onRemoveWidgetProperty,
  onUpdateRegionCssClass,
  onUpdateRegionColumnSpan,
  onRemove,
  onAdd,
  onSave,
  onDiscard,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  onPromoteWidgetAsset,
  onDetachWidgetAsset,
  onLoadWidgetAssetUsage,
  onBrowseSharedAssets,
  onDropSharedAsset,
  assetActionBusyKey = null,
  defaultSharedFolder,
  assetBinaryFieldsByType,
  currentUser,
  pageLockOwner,
  onResolveWidgetAssetBinary,
  onUploadWidgetAssetBinary,
  onWidgetAssetBinaryUploaded,
  orphanPageId,
}: PageRegionOverridesPanelProps): React.ReactElement {
  const [addSelection, setAddSelection] = useState<Record<string, string>>({});
  const [promoteKey, setPromoteKey] = useState<string | null>(null);
  const [promoteName, setPromoteName] = useState("");
  const [promoteFolder, setPromoteFolder] = useState("");
  const [usageByKey, setUsageByKey] = useState<Record<string, UsageDrawerState>>({});
  /** Widget drag reorder state (#9323): source + hovered drop target. */
  const [draggingWidget, setDraggingWidget] = useState<WidgetDragPosition | null>(null);
  const [dropTargetWidget, setDropTargetWidget] = useState<WidgetDragPosition | null>(null);
  /** Region-level append drop target for cross-region drags (#9370). */
  const [dropTargetRegion, setDropTargetRegion] = useState<string | null>(null);
  /** Keyboard move-to-region destination per widget row (#9370). */
  const [moveDestinationByKey, setMoveDestinationByKey] = useState<Record<string, string>>({});
  /**
   * Last focused widget row + region for the clipboard shortcuts
   * (#9573): {@code Ctrl/Cmd+C} copies the focused widget,
   * {@code Ctrl/Cmd+V} pastes into the focused widget's region (else
   * the focused region, else the clipboard source fallback in the
   * host). Re-validated against the current regions at shortcut time,
   * so structural edits that shift indices fail closed instead of
   * copying/pasting the wrong widget.
   */
  const [focusedWidget, setFocusedWidget] = useState<WidgetDragPosition | null>(null);
  const [focusedRegionName, setFocusedRegionName] = useState<string | null>(null);
  /** Open widget-inspector row key ({@code region:index}, #9488). */
  const [inspectorKey, setInspectorKey] = useState<string | null>(null);
  /**
   * Inspector widgets the author has edited, by stable identity
   * ({@code id:<serverId>} or {@code pos:<region>:<index>} for unsaved
   * widgets, #9488 codex round): name validation gates panel Save only
   * for touched widgets, so pre-existing server data (e.g. legacy
   * duplicate names) can never wedge unrelated layout saves — while
   * property-row validity gates page-wide (see
   * {@code pageWidgetsHavePropertyIssues}).
   */
  const [inspectorTouchedKeys, setInspectorTouchedKeys] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const draggingWidgetRef = useRef<WidgetDragPosition | null>(null);

  const markInspectorTouched = (key: string): void => {
    setInspectorTouchedKeys((prev) => {
      if (prev.has(key)) {
        return prev;
      }
      const next = new Set(prev);
      next.add(key);
      return next;
    });
  };

  // Touched identities deliberately persist for the panel's lifetime
  // (#9488 codex round 3): clearing them when dirty flips false (undo
  // to baseline) would let a redo restore an invalid name with no
  // touched mark and Save enabled. Stale marks on now-valid widgets
  // are inert because the gate always re-evaluates current issues.

  const inspectorSaveBlocked =
    regions != null &&
    (pageWidgetsHavePropertyIssues(regions) ||
      // Unsaved (id-less) widgets exist only because this session created
      // them, so their completeness can gate page-wide: name validation
      // survives structural moves that would strand position identities
      // (#9488 codex round 2). Persisted widgets keep the touched gate.
      regions.some(
        (region) =>
          !isPageRegionLocked(region) &&
          region.widgets.some(
            (widget, index) =>
              !(widget.id ?? "").trim() &&
              !isPageWidgetLocked(region, widget) &&
              pageWidgetInspectorIssues(regions, region.name, index).length > 0,
          ),
      ) ||
      [...inspectorTouchedKeys].some((identity) => {
        // Resolve the touched identity against the current regions so a
        // reorder/move between edit and save cannot strand the gate.
        if (identity.startsWith("id:")) {
          const widgetId = identity.slice("id:".length);
          for (const region of regions) {
            const widgetIndex = region.widgets.findIndex(
              (widget) => (widget.id ?? "").trim() === widgetId,
            );
            if (widgetIndex >= 0) {
              return (
                pageWidgetInspectorIssues(regions, region.name, widgetIndex)
                  .length > 0
              );
            }
          }
          return false;
        }
        if (identity.startsWith("pos:")) {
          const rest = identity.slice("pos:".length);
          const separator = rest.lastIndexOf(":");
          if (separator < 0) {
            return false;
          }
          const regionName = rest.slice(0, separator);
          const widgetIndex = Number(rest.slice(separator + 1));
          return (
            Number.isInteger(widgetIndex) &&
            pageWidgetInspectorIssues(regions, regionName, widgetIndex).length > 0
          );
        }
        return false;
      }));

  const clearWidgetDrag = (): void => {
    draggingWidgetRef.current = null;
    setDraggingWidget(null);
    setDropTargetWidget(null);
    setDropTargetRegion(null);
  };

  /**
   * True when {@code source} names a movable widget in the current
   * working regions: the source region exists and is unlocked and the
   * widget itself is editable. Fail-closed for cross-region payloads
   * naming unknown/locked sources (#9370).
   */
  const isMovableDragSource = (source: WidgetDragPosition | null): boolean => {
    if (source == null || regions == null) {
      return false;
    }
    const sourceRegion = regions.find((row) => row.name === source.regionName);
    if (sourceRegion == null || isPageRegionLocked(sourceRegion)) {
      return false;
    }
    const sourceWidget = sourceRegion.widgets[source.index];
    return sourceWidget != null && !isPageWidgetLocked(sourceRegion, sourceWidget);
  };

  /**
   * Resolve the dragged widget row for a drag event, fail-closed: shared
   * asset drags are never interpreted as widget reorders, malformed or
   * foreign payloads return null, and during dragover (where browsers hide
   * getData()) the in-component drag source ref is the fallback.
   */
  const widgetDragSource = (event: React.DragEvent): WidgetDragPosition | null => {
    const types = Array.from(event.dataTransfer?.types ?? []).map(String);
    if (types.includes(SHARED_ASSET_DRAG_MIME)) {
      return null;
    }
    let raw = "";
    try {
      raw = event.dataTransfer?.getData(PAGE_REGION_WIDGET_DRAG_MIME) ?? "";
    } catch {
      raw = "";
    }
    const parsed = parsePageRegionWidgetDrag(raw);
    if (parsed != null) {
      return { regionName: parsed.regionName, index: parsed.widgetIndex };
    }
    if (types.length > 0 && !types.includes(PAGE_REGION_WIDGET_DRAG_MIME)) {
      return null;
    }
    return draggingWidgetRef.current;
  };

  const beginWidgetDrag = (
    event: React.DragEvent<HTMLLIElement>,
    regionName: string,
    index: number,
  ): void => {
    const source: WidgetDragPosition = { regionName, index };
    draggingWidgetRef.current = source;
    setDraggingWidget(source);
    setDropTargetWidget(null);
    try {
      event.dataTransfer.setData(
        PAGE_REGION_WIDGET_DRAG_MIME,
        serializePageRegionWidgetDrag({
          regionName,
          widgetIndex: index,
        }),
      );
      event.dataTransfer.effectAllowed = "move";
    } catch {
      // DataTransfer is absent in some test/browser gestures; the ref keeps the source.
    }
  };

  // Accessible names are composed from the translated visible label so
  // they always contain it (WCAG 2.5.3 label-in-name, #9259): the TMX
  // sentence for the aria explanation does not necessarily contain the
  // visible Undo/Redo wording in every locale (e.g. de Redo).
  const undoLabel = DESIGN_MSG.LAYOUT_UNDO;
  const redoLabel = DESIGN_MSG.LAYOUT_REDO;

  const openPromoteForm = (key: string, widget: PageWidgetWire): void => {
    setPromoteKey(key);
    setPromoteName(widgetAssetName(widget));
    setPromoteFolder(defaultSharedFolder?.trim() || "Assets/shared");
  };

  const loadUsage = (key: string, regionName: string, index: number, widget: PageWidgetWire): void => {
    if (onLoadWidgetAssetUsage == null) {
      return;
    }
    setUsageByKey((prev) => ({ ...prev, [key]: "loading" }));
    void onLoadWidgetAssetUsage(regionName, index, widget)
      .then((usage) => setUsageByKey((prev) => ({ ...prev, [key]: usage })))
      .catch(() => setUsageByKey((prev) => ({ ...prev, [key]: "error" })));
  };

  /**
   * Widget clipboard shortcuts (#9573): {@code Ctrl/Cmd+C} copies the
   * focused widget, {@code Ctrl/Cmd+V} pastes into the focused
   * widget's region (else the focused region). Classification and the
   * editable-target guard live in {@code pageWidgetShortcutAction} —
   * native copy/paste inside text inputs is never intercepted — and
   * the browser default is only prevented when the action can act
   * (an editable widget is focused / the clipboard resolves to a
   * region), so bare browser copy chords are never hijacked with
   * nothing to act on. An explicitly focused <em>locked</em> region
   * still routes to the host paste handler (which announces the lock)
   * instead of leaving the chord silently dead. Undo/redo chords stay
   * with the host's override-history dispatcher (#9244).
   */
  const handleWidgetClipboardKeyDown = (event: React.KeyboardEvent): void => {
    if (saving || regions == null) {
      return;
    }
    const action = pageWidgetShortcutAction(
      event,
      event.target as unknown as Parameters<typeof pageWidgetShortcutAction>[1],
    );
    if (!action) {
      return;
    }
    if (action === "copy") {
      if (!onCopyWidget || focusedWidget == null) {
        return;
      }
      const region = regions.find(
        (row) => row.name === focusedWidget.regionName,
      );
      const widget = region?.widgets[focusedWidget.index];
      if (region == null || widget == null || isPageWidgetLocked(region, widget)) {
        return;
      }
      event.preventDefault();
      onCopyWidget(region.name, focusedWidget.index);
      return;
    }
    if (!onPasteWidget || widgetClipboard == null) {
      return;
    }
    const requestedRegionName =
      focusedWidget?.regionName ?? focusedRegionName ?? undefined;
    const resolved = resolvePageWidgetPasteRegionName(
      regions,
      widgetClipboard,
      requestedRegionName,
    );
    if (resolved != null) {
      event.preventDefault();
      onPasteWidget(resolved);
      return;
    }
    // Explicit locked target: let the host announce the block.
    const requestedRegion = requestedRegionName
      ? regions.find((row) => row.name === requestedRegionName)
      : undefined;
    if (requestedRegion != null && isPageRegionLocked(requestedRegion)) {
      event.preventDefault();
      onPasteWidget(requestedRegion.name);
    }
  };

  return (
    <section
      className={styles.overridePanel}
      data-testid="assembly-page-regions"
      aria-label={message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
      onKeyDown={handleWidgetClipboardKeyDown}
    >
      <h3 className={styles.overrideTitle}>
        {message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
      </h3>
      {regions == null ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-unavailable">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_UNAVAILABLE)}
        </p>
      ) : regions.length === 0 ? (
        <p className={styles.overrideNote} data-testid="assembly-page-regions-empty">
          {message(ASSEMBLY_MSG.PAGE_REGIONS_EMPTY)}
        </p>
      ) : (
        <>
          {onUpdateRegionColumnSpan ? (
            <p
              className={styles.overrideNote}
              data-testid="assembly-page-regions-column-span-hint"
            >
              {message(ASSEMBLY_MSG.REGION_COLUMN_SPAN_HINT)}
            </p>
          ) : null}
          {regions.map((region) => {
            const locked = isPageRegionLocked(region);
            const selectedOptionId = addSelection[region.name] ?? "";
            const selectedOption = widgetOptions.find(
              (option) => option.id === selectedOptionId,
            );
            const dragHintId = `assembly-region-drag-hint-${region.name}`;
            const hasDraggableWidget =
              !locked &&
              (onReorder != null || onMoveToRegion != null) &&
              region.widgets.some((widget) => !isPageWidgetLocked(region, widget));
            const dragHint = onMoveToRegion
              ? message(ASSEMBLY_MSG.REGION_WIDGET_DRAG_HINT)
              : message(ASSEMBLY_MSG.SLOT_DRAG_HINT);
            const otherUnlockedRegions = (regions ?? []).filter(
              (row) => row.name !== region.name && !isPageRegionLocked(row),
            );
            // Column span (#9711): parsed from the region cssClass token;
            // token-less/invalid reports full width like the template editor.
            const currentSpan = pageRegionColumnSpan(region);
            const spanLabel =
              currentSpan == null
                ? message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_UNSPECIFIED)
                : message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_OPTION, [
                    String(currentSpan),
                  ]);
            const spanControlEnabled =
              !locked && onUpdateRegionColumnSpan != null;
            return (
              <div
                key={region.name}
                className={styles.overrideRegion}
                data-testid={`assembly-region-${region.name}`}
                data-locked={locked ? "true" : "false"}
                data-shared-asset-drop={
                  !locked && onDropSharedAsset ? "true" : undefined
                }
                data-widget-drop-target={
                  !locked && dropTargetRegion === region.name ? "true" : undefined
                }
                tabIndex={spanControlEnabled ? 0 : undefined}
                aria-keyshortcuts={
                  spanControlEnabled ? "Alt+[ Alt+]" : undefined
                }
                onKeyDown={
                  spanControlEnabled
                    ? (event) => {
                        // Keyboard column-span resize (#9711), mirroring
                        // the template layout tree: only the focused
                        // region surface itself resizes, never a chord
                        // typed into a descendant field/control.
                        if (
                          event.target !== event.currentTarget ||
                          saving
                        ) {
                          return;
                        }
                        const delta =
                          pageRegionColumnSpanResizeDelta(event);
                        if (delta == null) {
                          return;
                        }
                        event.preventDefault();
                        const baseSpan =
                          currentSpan ?? MAX_REGION_COLUMN_SPAN;
                        const nextSpan = clampRegionColumnSpan(
                          baseSpan + delta,
                        );
                        if (currentSpan === nextSpan) {
                          return;
                        }
                        if (
                          currentSpan === null &&
                          nextSpan === MAX_REGION_COLUMN_SPAN
                        ) {
                          return;
                        }
                        onUpdateRegionColumnSpan?.(region.name, nextSpan);
                      }
                    : undefined
                }
                onFocusCapture={() => {
                  setFocusedRegionName(region.name);
                  // Focus entering this region from a widget row in a
                  // different region clears the stale widget focus
                  // (#9573 codex round): the region capture runs before
                  // the row's own capture, so focusing a row here still
                  // re-sets focusedWidget below, while focusing region
                  // controls (e.g. Paste) targets this region instead
                  // of a previously focused widget's region.
                  if (focusedWidget?.regionName !== region.name) {
                    setFocusedWidget(null);
                  }
                }}
                onDragOver={
                  locked
                    ? undefined
                    : (event) => {
                        const types = Array.from(event.dataTransfer.types ?? []).map(String);
                        if (types.includes(SHARED_ASSET_DRAG_MIME)) {
                          if (onDropSharedAsset) {
                            event.preventDefault();
                            event.dataTransfer.dropEffect = "copy";
                          }
                          return;
                        }
                        // Cross-region widget append drop (#9370): row
                        // handlers stop propagation, so this fires only
                        // outside widget rows (empty regions / gaps).
                        if (
                          !saving &&
                          onMoveToRegion &&
                          isMovableDragSource(widgetDragSource(event))
                        ) {
                          const source = widgetDragSource(event)!;
                          if (source.regionName !== region.name) {
                            event.preventDefault();
                            event.stopPropagation();
                            try {
                              event.dataTransfer.dropEffect = "move";
                            } catch {
                              // Drop effect is best-effort feedback only.
                            }
                            setDropTargetRegion(region.name);
                          }
                        }
                      }
                }
                onDrop={
                  locked
                    ? undefined
                    : (event) => {
                        const types = Array.from(
                          event.dataTransfer.types ?? [],
                        ).map(String);
                        if (types.includes(SHARED_ASSET_DRAG_MIME)) {
                          // Shared-asset drops are handled here; widget
                          // row reorders stop propagation on the row (#9323).
                          if (!onDropSharedAsset) {
                            return;
                          }
                          event.preventDefault();
                          const payload = parseSharedAssetDrag(
                            event.dataTransfer.getData(SHARED_ASSET_DRAG_MIME),
                          );
                          if (payload != null) {
                            onDropSharedAsset(region.name, payload);
                          }
                          return;
                        }
                        if (saving || !onMoveToRegion) {
                          return;
                        }
                        const source = widgetDragSource(event);
                        if (
                          source == null ||
                          source.regionName === region.name ||
                          !isMovableDragSource(source)
                        ) {
                          return;
                        }
                        event.preventDefault();
                        event.stopPropagation();
                        clearWidgetDrag();
                        onMoveToRegion(
                          source.regionName,
                          source.index,
                          region.name,
                          region.widgets.length,
                        );
                      }
                }
              >
                <div className={styles.overrideRegionHead}>
                  <strong>{region.name}</strong>
                  {locked ? (
                    <span
                      className={styles.overrideBadgeLocked}
                      data-testid={`assembly-region-${region.name}-locked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_LOCKED)}
                    </span>
                  ) : (
                    <span
                      className={styles.overrideBadgeUnlocked}
                      data-testid={`assembly-region-${region.name}-unlocked`}
                    >
                      {message(ASSEMBLY_MSG.REGION_UNLOCKED)}
                    </span>
                  )}
                  {locked ? (
                    <span className={styles.overrideNote}>
                      {message(ASSEMBLY_MSG.REGION_LOCKED_HINT)}
                    </span>
                  ) : onDropSharedAsset ? (
                    <span
                      className={styles.overrideNote}
                      data-testid={`assembly-region-${region.name}-asset-drop-hint`}
                    >
                      {message(ASSEMBLY_MSG.ASSET_DROP_HINT)}
                    </span>
                  ) : null}
                  {hasDraggableWidget ? (
                    <span
                      id={dragHintId}
                      className={styles.srOnly}
                      data-testid={`assembly-region-drag-hint-${region.name}`}
                    >
                      {dragHint}
                    </span>
                  ) : null}
                  {onPasteWidget ? (
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`assembly-region-widget-paste-${region.name}`}
                      aria-label={message(DESIGN_MSG.LAYOUT_WIDGET_PASTE_ARIA, [
                        region.name,
                      ])}
                      disabled={saving || widgetClipboard == null}
                      onClick={() => onPasteWidget(region.name)}
                    >
                      {message(DESIGN_MSG.LAYOUT_WIDGET_PASTE)}
                    </button>
                  ) : null}
                </div>
                {!locked && onUpdateRegionCssClass ? (
                  <span className={styles.overrideAddRow}>
                    <label htmlFor={`assembly-region-cssclass-${region.name}`}>
                      {message(DESIGN_MSG.LAYOUT_REGION_CSS_CLASS)}
                    </label>
                    <input
                      id={`assembly-region-cssclass-${region.name}`}
                      className={styles.slotBtn}
                      data-testid={`assembly-region-cssclass-${region.name}`}
                      value={region.cssClass ?? ""}
                      disabled={saving}
                      onChange={(event) =>
                        onUpdateRegionCssClass(region.name, event.target.value)
                      }
                    />
                  </span>
                ) : locked && region.cssClass ? (
                  <span
                    className={styles.overrideNote}
                    data-testid={`assembly-region-cssclass-${region.name}-readonly`}
                  >
                    {`${message(DESIGN_MSG.LAYOUT_REGION_CSS_CLASS)}: ${region.cssClass}`}
                  </span>
                ) : null}
                {!locked && onUpdateRegionColumnSpan ? (
                  <span className={styles.overrideAddRow}>
                    <label
                      htmlFor={`assembly-region-column-span-${region.name}`}
                    >
                      {message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN)}
                    </label>
                    <select
                      id={`assembly-region-column-span-${region.name}`}
                      className={styles.slotBtn}
                      data-testid={`assembly-region-column-span-${region.name}`}
                      aria-label={message(
                        DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_ARIA,
                        [region.name],
                      )}
                      value={currentSpan ?? ""}
                      disabled={saving}
                      onChange={(event) =>
                        onUpdateRegionColumnSpan(
                          region.name,
                          event.target.value
                            ? Number(event.target.value)
                            : null,
                        )
                      }
                    >
                      <option value="">
                        {message(
                          DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_UNSPECIFIED,
                        )}
                      </option>
                      {Array.from(
                        { length: MAX_REGION_COLUMN_SPAN },
                        (_unused, i) => i + 1,
                      ).map((span) => (
                        <option key={span} value={span}>
                          {message(
                            DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_OPTION,
                            [String(span)],
                          )}
                        </option>
                      ))}
                    </select>
                  </span>
                ) : locked && onUpdateRegionColumnSpan ? (
                  <span
                    className={styles.overrideNote}
                    data-testid={`assembly-region-column-span-${region.name}-readonly`}
                  >
                    {`${message(DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN)}: ${spanLabel}`}
                  </span>
                ) : null}
                {region.widgets.length > 0 ? (
                  <ul className={styles.overrideWidgetList}>
                    {region.widgets.map((widget, index) => {
                      const label = widgetLabel(widget);
                      const editableWidget = !isPageWidgetLocked(region, widget);
                      const canReorderRow =
                        editableWidget &&
                        (onReorder != null || onMoveToRegion != null) &&
                        !saving;
                      const widgetKey = `${region.name}:${index}`;
                      const moveDestination = moveDestinationByKey[widgetKey] ?? "";
                      const isDraggingRow =
                        draggingWidget?.regionName === region.name &&
                        draggingWidget.index === index;
                      const isDropTargetRow =
                        dropTargetWidget?.regionName === region.name &&
                        dropTargetWidget.index === index;
                      const assetScope = widgetAssetScope(widget);
                      const assetKey = `${region.name}:${index}`;
                      const assetBusy = assetActionBusyKey === assetKey;
                      const usage = usageByKey[assetKey];
                      const assetType = widgetAssetTypeOf(widget);
                      const knownBinaryFields = assetType
                        ? assetBinaryFieldsByType?.[assetType]
                        : undefined;
                      // Typed assets show the upload action only when their
                      // asset content type has image/file fields; legacy
                      // wires without a type resolve lazily on click.
                      const binaryFieldsKnown =
                        assetType === "" ||
                        (knownBinaryFields != null &&
                          knownBinaryFields.length > 0);
                      const inspectorIdentity = inspectorIdentityFor(
                        region.name,
                        index,
                        widget,
                      );
                      const inspectorOpen =
                        editableWidget && inspectorKey === assetKey;
                      const inspectorId = `assembly-region-widget-inspector-${region.name}-${index}`;
                      const inspectorIssues = inspectorOpen
                        ? pageWidgetInspectorIssues(regions ?? [], region.name, index)
                        : [];
                      const renderInspectorPropertyList = (
                        list: PageWidgetPropertyListName,
                        heading: string,
                        testIdPrefix: string,
                      ): React.ReactElement => {
                        const rows = widget[list] ?? [];
                        return (
                          <span>
                            <span className={styles.overrideNote}>{heading}</span>
                            {rows.map((row, propIndex) => (
                              <span
                                key={`${testIdPrefix}-${propIndex}`}
                                className={styles.overrideAddRow}
                                data-testid={`${inspectorId}-${testIdPrefix}-row-${propIndex}`}
                              >
                                <input
                                  data-testid={`${inspectorId}-${testIdPrefix}-name-${propIndex}`}
                                  aria-label={message(DESIGN_MSG.LAYOUT_PROPERTY_NAME)}
                                  placeholder={message(DESIGN_MSG.LAYOUT_PROPERTY_NAME)}
                                  className={styles.slotBtn}
                                  value={row.name}
                                  disabled={saving || !onUpdateWidgetProperty}
                                  onChange={(event) => {
                                    markInspectorTouched(inspectorIdentity);
                                    onUpdateWidgetProperty?.(
                                      region.name,
                                      index,
                                      list,
                                      propIndex,
                                      { name: event.target.value },
                                    );
                                  }}
                                />
                                <input
                                  data-testid={`${inspectorId}-${testIdPrefix}-value-${propIndex}`}
                                  aria-label={message(DESIGN_MSG.LAYOUT_PROPERTY_VALUE)}
                                  placeholder={message(DESIGN_MSG.LAYOUT_PROPERTY_VALUE)}
                                  className={styles.slotBtn}
                                  value={row.valueJson}
                                  disabled={saving || !onUpdateWidgetProperty}
                                  onChange={(event) => {
                                    markInspectorTouched(inspectorIdentity);
                                    onUpdateWidgetProperty?.(
                                      region.name,
                                      index,
                                      list,
                                      propIndex,
                                      { valueJson: event.target.value },
                                    );
                                  }}
                                />
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`${inspectorId}-${testIdPrefix}-remove-${propIndex}`}
                                  aria-label={message(
                                    DESIGN_MSG.LAYOUT_PROPERTY_REMOVE_ARIA,
                                    [row.name || String(propIndex)],
                                  )}
                                  disabled={saving || !onRemoveWidgetProperty}
                                  onClick={() => {
                                    markInspectorTouched(inspectorIdentity);
                                    onRemoveWidgetProperty?.(
                                      region.name,
                                      index,
                                      list,
                                      propIndex,
                                    );
                                  }}
                                >
                                  {message(DESIGN_MSG.EDITOR_BINDING_REMOVE)}
                                </button>
                              </span>
                            ))}
                            <button
                              type="button"
                              className={styles.slotBtn}
                              data-testid={`${inspectorId}-${testIdPrefix}-add`}
                              disabled={saving || !onAddWidgetProperty}
                              onClick={() => {
                                markInspectorTouched(inspectorIdentity);
                                onAddWidgetProperty?.(region.name, index, list);
                              }}
                            >
                              {message(DESIGN_MSG.LAYOUT_PROPERTY_ADD)}
                            </button>
                          </span>
                        );
                      };
                      return (
                        <li
                          // No name in the row key (#9488 codex round): renaming an
                          // unsaved widget must not remount its row and drop
                          // inspector input focus after every character.
                          key={`${region.name}-${index}-${widget.id ?? widget.type ?? ""}`}
                          className={styles.overrideWidgetRow}
                          data-testid={`assembly-region-widget-${region.name}-${index}`}
                          data-draggable={canReorderRow ? "true" : undefined}
                          data-dragging={isDraggingRow ? "true" : undefined}
                          data-drop-target={isDropTargetRow ? "true" : undefined}
                          draggable={canReorderRow ? true : undefined}
                          title={canReorderRow ? dragHint : undefined}
                          aria-describedby={canReorderRow ? dragHintId : undefined}
                          onFocusCapture={() =>
                            setFocusedWidget({
                              regionName: region.name,
                              index,
                            })
                          }
                          onBlurCapture={(event) => {
                            // Focus leaving this row entirely clears the
                            // shortcut widget focus (#9573 codex round 2):
                            // a remembered index must never copy/paste
                            // after structural edits (e.g. Undo) shift a
                            // different widget into it. Moving between
                            // controls inside the row keeps the focus.
                            const next = event.relatedTarget as Node | null;
                            if (next == null || !event.currentTarget.contains(next)) {
                              setFocusedWidget(null);
                            }
                          }}
                          onDragStart={
                            canReorderRow
                              ? (event) =>
                                  beginWidgetDrag(event, region.name, index)
                              : undefined
                          }
                          onDragOver={
                            canReorderRow
                              ? (event) => {
                                  const source = widgetDragSource(event);
                                  // Cross-region drops (#9370) require the
                                  // move-to-region handler; same-region drops
                                  // accept either reorder/move handler. The
                                  // source widget must be movable fail-closed.
                                  const sameRegion = source?.regionName === region.name;
                                  if (
                                    source == null ||
                                    (sameRegion && source.index === index) ||
                                    (!sameRegion && onMoveToRegion == null) ||
                                    !isMovableDragSource(source)
                                  ) {
                                    return;
                                  }
                                  event.preventDefault();
                                  event.stopPropagation();
                                  try {
                                    event.dataTransfer.dropEffect = "move";
                                  } catch {
                                    // Drop effect is best-effort feedback only.
                                  }
                                  setDropTargetWidget({
                                    regionName: region.name,
                                    index,
                                  });
                                }
                              : undefined
                          }
                          onDragLeave={
                            canReorderRow
                              ? () =>
                                  setDropTargetWidget((current) =>
                                    current?.regionName === region.name &&
                                    current.index === index
                                      ? null
                                      : current,
                                  )
                              : undefined
                          }
                          onDrop={
                            canReorderRow
                              ? (event) => {
                                  const source = widgetDragSource(event);
                                  // Foreign drags (notably shared-asset drops)
                                  // bubble to the region drop handler.
                                  if (source == null || !isMovableDragSource(source)) {
                                    return;
                                  }
                                  event.preventDefault();
                                  event.stopPropagation();
                                  const fromRegionName = source.regionName;
                                  const fromIndex = source.index;
                                  clearWidgetDrag();
                                  if (fromIndex < 0) {
                                    return;
                                  }
                                  if (fromRegionName === region.name) {
                                    if (fromIndex !== index) {
                                      if (onReorder) {
                                        onReorder(region.name, fromIndex, index);
                                      } else {
                                        onMoveToRegion?.(
                                          fromRegionName,
                                          fromIndex,
                                          region.name,
                                          index,
                                        );
                                      }
                                    }
                                  } else {
                                    // Cross-region drop inserts before the
                                    // target row in the unlocked target (#9370).
                                    onMoveToRegion?.(
                                      fromRegionName,
                                      fromIndex,
                                      region.name,
                                      index,
                                    );
                                  }
                                }
                              : undefined
                          }
                          onDragEnd={canReorderRow ? clearWidgetDrag : undefined}
                        >
                          {canReorderRow ? (
                            <span
                              className={styles.overrideDragHandle}
                              data-testid={`assembly-region-widget-drag-handle-${region.name}-${index}`}
                              aria-hidden="true"
                            >
                              ⠿
                            </span>
                          ) : null}
                          <span>{label}</span>
                          {assetScope != null ? (
                            <span
                              className={
                                assetScope === "shared"
                                  ? styles.overrideBadgeUnlocked
                                  : styles.overrideBadgeLocked
                              }
                              data-testid={`assembly-region-widget-asset-scope-${region.name}-${index}`}
                              data-scope={assetScope}
                            >
                              {message(
                                assetScope === "shared"
                                  ? ASSEMBLY_MSG.ASSET_SCOPE_SHARED
                                  : ASSEMBLY_MSG.ASSET_SCOPE_LOCAL,
                              )}
                            </span>
                          ) : null}
                          {editableWidget ? (
                            <>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-up-${region.name}-${index}`}
                                disabled={saving || index === 0}
                                onClick={() => onMove(region.name, index, "up")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_UP)}
                                {" "}
                                <span className={styles.srOnly}>{label}</span>
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-down-${region.name}-${index}`}
                                disabled={saving || index >= region.widgets.length - 1}
                                onClick={() => onMove(region.name, index, "down")}
                              >
                                {message(ASSEMBLY_MSG.SLOT_MOVE_DOWN)}
                                {" "}
                                <span className={styles.srOnly}>{label}</span>
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-remove-${region.name}-${index}`}
                                aria-label={message(
                                  ASSEMBLY_MSG.REGION_WIDGET_REMOVE_LABEL,
                                  [label],
                                )}
                                disabled={saving}
                                onClick={() => onRemove(region.name, index)}
                              >
                                {message(ASSEMBLY_MSG.SLOT_REMOVE)}
                              </button>
                              {onDuplicate ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-duplicate-${region.name}-${index}`}
                                  aria-label={message(
                                    ASSEMBLY_MSG.REGION_WIDGET_DUPLICATE_LABEL,
                                    [label],
                                  )}
                                  disabled={saving}
                                  onClick={() => onDuplicate(region.name, index)}
                                >
                                  {message(ASSEMBLY_MSG.REGION_WIDGET_DUPLICATE)}
                                  {" "}
                                  <span className={styles.srOnly}>{label}</span>
                                </button>
                              ) : null}
                              {onCopyWidget ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-copy-${region.name}-${index}`}
                                  aria-label={message(
                                    DESIGN_MSG.LAYOUT_WIDGET_COPY_ARIA,
                                    [label],
                                  )}
                                  disabled={saving}
                                  onClick={() => onCopyWidget(region.name, index)}
                                >
                                  {message(DESIGN_MSG.LAYOUT_WIDGET_COPY)}
                                  {" "}
                                  <span className={styles.srOnly}>{label}</span>
                                </button>
                              ) : null}
                              {onUpdateWidgetField ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-properties-${region.name}-${index}`}
                                  aria-expanded={inspectorOpen}
                                  aria-controls={inspectorId}
                                  disabled={saving}
                                  onClick={() =>
                                    setInspectorKey((current) =>
                                      current === assetKey ? null : assetKey,
                                    )
                                  }
                                >
                                  {message(DESIGN_MSG.LAYOUT_DRAWER_TITLE)}
                                  {" "}
                                  <span className={styles.srOnly}>{label}</span>
                                </button>
                              ) : null}
                              {assetScope === "local" && onPromoteWidgetAsset ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-promote-${region.name}-${index}`}
                                  disabled={saving || assetBusy}
                                  onClick={() => openPromoteForm(assetKey, widget)}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_PROMOTE)}
                                </button>
                              ) : null}
                              {assetScope === "shared" && onDetachWidgetAsset ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-detach-${region.name}-${index}`}
                                  disabled={saving || assetBusy}
                                  onClick={() =>
                                    onDetachWidgetAsset(region.name, index, widget)
                                  }
                                >
                                  {message(ASSEMBLY_MSG.ASSET_DETACH)}
                                </button>
                              ) : null}
                              {assetScope != null && onLoadWidgetAssetUsage ? (
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`assembly-region-widget-asset-usage-${region.name}-${index}`}
                                  disabled={saving || assetBusy || usage === "loading"}
                                  aria-expanded={usage != null && usage !== "loading"}
                                  onClick={() => loadUsage(assetKey, region.name, index, widget)}
                                >
                                  {message(ASSEMBLY_MSG.ASSET_USAGE)}
                                </button>
                              ) : null}
                              {assetScope != null &&
                              binaryFieldsKnown &&
                              onResolveWidgetAssetBinary != null &&
                              onUploadWidgetAssetBinary != null ? (
                                <WidgetAssetBinaryControl
                                  regionName={region.name}
                                  widgetIndex={index}
                                  assetScope={assetScope}
                                  disabled={saving || assetBusy}
                                  currentUser={currentUser}
                                  pageLockOwner={pageLockOwner}
                                  resolveBinary={() =>
                                    onResolveWidgetAssetBinary(widget)
                                  }
                                  uploadBinary={onUploadWidgetAssetBinary}
                                  onDetach={
                                    assetScope === "shared" &&
                                    onDetachWidgetAsset != null
                                      ? () =>
                                          onDetachWidgetAsset(
                                            region.name,
                                            index,
                                            widget,
                                          )
                                      : undefined
                                  }
                                  onUploaded={onWidgetAssetBinaryUploaded}
                                />
                              ) : null}
                            </>
                          ) : null}
                          {editableWidget && onMoveToRegion && otherUnlockedRegions.length > 0 ? (
                            <span className={styles.overrideAddRow}>
                              <label
                                htmlFor={`assembly-region-widget-move-region-${region.name}-${index}`}
                              >
                                {message(DESIGN_MSG.LAYOUT_WIDGET_MOVE_DESTINATION)}
                              </label>
                              <select
                                id={`assembly-region-widget-move-region-${region.name}-${index}`}
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-region-${region.name}-${index}`}
                                value={moveDestination}
                                disabled={saving}
                                onChange={(event) =>
                                  setMoveDestinationByKey((prev) => ({
                                    ...prev,
                                    [widgetKey]: event.target.value,
                                  }))
                                }
                              >
                                <option value="">
                                  {message(
                                    DESIGN_MSG.LAYOUT_WIDGET_MOVE_DESTINATION_CHOOSE,
                                  )}
                                </option>
                                {otherUnlockedRegions.map((row) => (
                                  <option key={row.name} value={row.name}>
                                    {row.name}
                                  </option>
                                ))}
                              </select>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-move-to-region-${region.name}-${index}`}
                                aria-label={
                                  // WCAG 2.5.3 label-in-name (#9370): the
                                  // accessible name must contain the visible
                                  // "Move to region" text contiguously, even
                                  // while no destination is chosen yet.
                                  moveDestination
                                    ? `${message(DESIGN_MSG.LAYOUT_WIDGET_MOVE_TO_REGION)} ${moveDestination} — ${message(ASSEMBLY_MSG.REGION_WIDGET_MOVE_TO_REGION_LABEL, [label, moveDestination])}`
                                    : `${message(DESIGN_MSG.LAYOUT_WIDGET_MOVE_TO_REGION)} ${label}`
                                }
                                disabled={saving || !moveDestination}
                                onClick={() => {
                                  if (!moveDestination) {
                                    return;
                                  }
                                  onMoveToRegion(region.name, index, moveDestination);
                                  setMoveDestinationByKey((prev) => {
                                    const next = { ...prev };
                                    delete next[widgetKey];
                                    return next;
                                  });
                                }}
                              >
                                {message(DESIGN_MSG.LAYOUT_WIDGET_MOVE_TO_REGION)}
                              </button>
                            </span>
                          ) : null}
                          {inspectorOpen && onUpdateWidgetField ? (
                            <span
                              id={inspectorId}
                              className={styles.assetUsageDrawer}
                              data-testid={inspectorId}
                              role="region"
                              aria-label={`${message(DESIGN_MSG.LAYOUT_DRAWER_TITLE)}: ${label}`}
                              onKeyDown={(event) => {
                                if (event.key === "Escape") {
                                  setInspectorKey(null);
                                }
                              }}
                            >
                              <span className={styles.overrideAddRow}>
                                <strong>
                                  {message(DESIGN_MSG.LAYOUT_DRAWER_TITLE)}
                                </strong>
                                <button
                                  type="button"
                                  className={styles.slotBtn}
                                  data-testid={`${inspectorId}-close`}
                                  aria-label={message(
                                    DESIGN_MSG.LAYOUT_DRAWER_CLOSE_ARIA,
                                  )}
                                  onClick={() => setInspectorKey(null)}
                                >
                                  {message(DESIGN_MSG.LAYOUT_DRAWER_CLOSE)}
                                </button>
                              </span>
                              {inspectorIssues.length > 0 ? (
                                <span
                                  role="alert"
                                  data-testid={`${inspectorId}-error`}
                                >
                                  {inspectorIssues
                                    .map((issue) =>
                                      message(
                                        INSPECTOR_ISSUE_MSG[issue.code],
                                        issue.args,
                                      ),
                                    )
                                    .join(" ")}
                                </span>
                              ) : null}
                              <span className={styles.overrideAddRow}>
                                <label htmlFor={`${inspectorId}-name-input`}>
                                  {message(DESIGN_MSG.LAYOUT_WIDGET_NAME)}
                                </label>
                                <input
                                  id={`${inspectorId}-name-input`}
                                  className={styles.slotBtn}
                                  data-testid={`${inspectorId}-name`}
                                  value={widget.name ?? ""}
                                  disabled={saving}
                                  onChange={(event) => {
                                    markInspectorTouched(inspectorIdentity);
                                    onUpdateWidgetField(
                                      region.name,
                                      index,
                                      "name",
                                      event.target.value,
                                    );
                                  }}
                                />
                              </span>
                              <span className={styles.overrideAddRow}>
                                <label htmlFor={`${inspectorId}-description-input`}>
                                  {message(DESIGN_MSG.LAYOUT_WIDGET_DESCRIPTION)}
                                </label>
                                <input
                                  id={`${inspectorId}-description-input`}
                                  className={styles.slotBtn}
                                  data-testid={`${inspectorId}-description`}
                                  value={widget.description ?? ""}
                                  disabled={saving}
                                  onChange={(event) => {
                                    markInspectorTouched(inspectorIdentity);
                                    onUpdateWidgetField(
                                      region.name,
                                      index,
                                      "description",
                                      event.target.value,
                                    );
                                  }}
                                />
                              </span>
                              {renderInspectorPropertyList(
                                "properties",
                                message(DESIGN_MSG.LAYOUT_WIDGET_PROPERTIES),
                                "prop",
                              )}
                              {renderInspectorPropertyList(
                                "cssProperties",
                                message(DESIGN_MSG.LAYOUT_WIDGET_CSS_PROPERTIES),
                                "cssprop",
                              )}
                            </span>
                          ) : null}
                          {promoteKey === assetKey && editableWidget ? (
                            <span
                              className={styles.overrideAddRow}
                              data-testid={`assembly-region-widget-asset-promote-form-${region.name}-${index}`}
                            >
                              <label
                                htmlFor={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_NAME_LABEL)}
                              </label>
                              <input
                                id={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-name-${region.name}-${index}`}
                                value={promoteName}
                                disabled={saving || assetBusy}
                                onChange={(event) => setPromoteName(event.target.value)}
                              />
                              <label
                                htmlFor={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_FOLDER_LABEL)}
                              </label>
                              <input
                                id={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-folder-${region.name}-${index}`}
                                value={promoteFolder}
                                disabled={saving || assetBusy}
                                onChange={(event) => setPromoteFolder(event.target.value)}
                              />
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-confirm-${region.name}-${index}`}
                                disabled={
                                  saving || assetBusy || !promoteName.trim() || !promoteFolder.trim()
                                }
                                onClick={() => {
                                  onPromoteWidgetAsset?.(region.name, index, widget, {
                                    name: promoteName.trim(),
                                    folderPath: promoteFolder.trim(),
                                  });
                                  setPromoteKey(null);
                                }}
                              >
                                {message(ASSEMBLY_MSG.ASSET_PROMOTE_CONFIRM)}
                              </button>
                              <button
                                type="button"
                                className={styles.slotBtn}
                                data-testid={`assembly-region-widget-asset-promote-cancel-${region.name}-${index}`}
                                disabled={saving || assetBusy}
                                onClick={() => setPromoteKey(null)}
                              >
                                {message(ASSEMBLY_MSG.SLOT_CANCEL)}
                              </button>
                            </span>
                          ) : null}
                          {usage != null ? (
                            <span
                              className={styles.assetUsageDrawer}
                              data-testid={`assembly-region-widget-asset-usage-panel-${region.name}-${index}`}
                              role="region"
                              aria-label={message(ASSEMBLY_MSG.ASSET_USAGE)}
                            >
                              {usage === "loading" ? (
                                <span role="status">{message(ASSEMBLY_MSG.ASSET_USAGE_LOADING)}</span>
                              ) : usage === "error" ? (
                                <span role="alert">{message(ASSEMBLY_MSG.ASSET_USAGE_FAILED)}</span>
                              ) : (
                                <>
                                  <span>
                                    {usage.referencingPages.length > 0
                                      ? `${message(ASSEMBLY_MSG.ASSET_USAGE_PAGES)}: ${usage.referencingPages.join(", ")}`
                                      : message(ASSEMBLY_MSG.ASSET_USAGE_NONE)}
                                  </span>
                                  {usage.referencingTemplates.length > 0 ? (
                                    <span>
                                      {`${message(ASSEMBLY_MSG.ASSET_USAGE_TEMPLATES)}: ${usage.referencingTemplates.join(", ")}`}
                                    </span>
                                  ) : null}
                                  {assetScope === "shared" &&
                                  (usage.usageCount ??
                                    usage.referencingPages.length +
                                      usage.referencingTemplates.length) >
                                    1 ? (
                                    <span role="alert">
                                      {message(ASSEMBLY_MSG.ASSET_USAGE_SHARED_WARNING)}
                                    </span>
                                  ) : null}
                                </>
                              )}
                            </span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
                {!locked ? (
                  <div className={styles.overrideAddRow}>
                    <label htmlFor={`assembly-region-add-type-${region.name}`}>
                      {message(ASSEMBLY_MSG.REGION_WIDGET_TYPE_LABEL)}
                    </label>
                    <select
                      id={`assembly-region-add-type-${region.name}`}
                      data-testid={`assembly-region-add-type-${region.name}`}
                      value={selectedOptionId}
                      disabled={saving || widgetOptions.length === 0}
                      onChange={(event) =>
                        setAddSelection((prev) => ({
                          ...prev,
                          [region.name]: event.target.value,
                        }))
                      }
                    >
                      <option value="">{message(ASSEMBLY_MSG.REGION_WIDGET)}</option>
                      {widgetOptions.map((option) => (
                        <option key={option.id} value={option.id}>
                          {option.label?.trim() || option.name}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className={styles.slotBtn}
                      data-testid={`assembly-region-add-${region.name}`}
                      disabled={saving || selectedOption == null}
                      onClick={() => {
                        if (selectedOption != null) {
                          onAdd(region.name, selectedOption);
                        }
                      }}
                    >
                      {message(ASSEMBLY_MSG.REGION_WIDGET_ADD)}
                    </button>
                    {onBrowseSharedAssets ? (
                      <button
                        type="button"
                        className={styles.slotBtn}
                        data-testid={`assembly-region-browse-shared-${region.name}`}
                        disabled={saving}
                        onClick={() => onBrowseSharedAssets(region.name)}
                      >
                        {message(ASSEMBLY_MSG.ASSET_BROWSE_BUTTON)}
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })}
          <div className={styles.overrideActions}>
            {onUndo ? (
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-layout-override-undo"
                aria-label={`${undoLabel} — ${message(ASSEMBLY_MSG.OVERRIDE_UNDO_ARIA)}`}
                disabled={saving || !canUndo}
                onClick={onUndo}
              >
                {undoLabel}
              </button>
            ) : null}
            {onRedo ? (
              <button
                type="button"
                className={styles.slotBtn}
                data-testid="assembly-layout-override-redo"
                aria-label={`${redoLabel} — ${message(ASSEMBLY_MSG.OVERRIDE_REDO_ARIA)}`}
                disabled={saving || !canRedo}
                onClick={onRedo}
              >
                {redoLabel}
              </button>
            ) : null}
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-save"
              disabled={saving || !dirty || inspectorSaveBlocked}
              onClick={onSave}
            >
              {message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_SAVE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-discard"
              disabled={saving || !dirty}
              onClick={() => {
                // Explicit discard clears touched identities (#9488
                // codex round 4) so restored legacy names cannot block
                // later unrelated saves; undo/redo keep them (above).
                setInspectorTouchedKeys(new Set());
                onDiscard();
              }}
            >
              {message(ASSEMBLY_MSG.SLOT_CANCEL)}
            </button>
            {notice ? (
              <span role={noticeRole} data-testid="assembly-layout-override-notice">
                {notice}
              </span>
            ) : null}
          </div>
        </>
      )}
      {orphanPageId ? (
        // Keyed by page: switching pages remounts the inspector so no pending
        // load/clear from the previous page can land in the new page's list (#9843).
        <UnusedAssetsInspector key={orphanPageId} pageId={orphanPageId} />
      ) : null}
    </section>
  );
}
