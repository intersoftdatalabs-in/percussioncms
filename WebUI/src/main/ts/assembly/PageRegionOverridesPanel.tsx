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
import styles from "./AssemblyHost.module.css";
import { ASSEMBLY_MSG } from "./messages";
import {
  isPageRegionLocked,
  isPageWidgetLocked,
  PAGE_REGION_WIDGET_DRAG_MIME,
  parsePageRegionWidgetDrag,
  serializePageRegionWidgetDrag,
  widgetAssetScope,
} from "./pageLayoutOverrides";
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
  const draggingWidgetRef = useRef<WidgetDragPosition | null>(null);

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

  return (
    <section
      className={styles.overridePanel}
      data-testid="assembly-page-regions"
      aria-label={message(ASSEMBLY_MSG.PAGE_REGIONS_TITLE)}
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
                </div>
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
                      return (
                        <li
                          key={`${region.name}-${index}-${widget.id ?? widget.name ?? widget.type ?? ""}`}
                          className={styles.overrideWidgetRow}
                          data-testid={`assembly-region-widget-${region.name}-${index}`}
                          data-draggable={canReorderRow ? "true" : undefined}
                          data-dragging={isDraggingRow ? "true" : undefined}
                          data-drop-target={isDropTargetRow ? "true" : undefined}
                          draggable={canReorderRow ? true : undefined}
                          title={canReorderRow ? dragHint : undefined}
                          aria-describedby={canReorderRow ? dragHintId : undefined}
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
              disabled={saving || !dirty}
              onClick={onSave}
            >
              {message(ASSEMBLY_MSG.LAYOUT_OVERRIDE_SAVE)}
            </button>
            <button
              type="button"
              className={styles.slotBtn}
              data-testid="assembly-layout-override-discard"
              disabled={saving || !dirty}
              onClick={onDiscard}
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
    </section>
  );
}
