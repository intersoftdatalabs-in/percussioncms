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

import React from "react";
import type {
  FlatRegionRow,
  LayoutRegion,
  LayoutRegionChild,
  LayoutWidgetOption,
  PageTemplateLayout,
} from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import {
  encodeLayoutDrag,
  NEW_REGION_DRAG_MIME,
  readLayoutDrag,
  REGION_DRAG_MIME,
  WIDGET_MOVE_DRAG_MIME,
} from "./layoutDragDrop";
import { DESIGN_MSG } from "./messages";
import {
  canRemoveRegion,
  canSplitRegion,
  clampRegionColumnSpan,
  columnSpanForResizeDrag,
  hasFullInlineWidth,
  hasInlineWidth,
  MAX_REGION_COLUMN_SPAN,
  MIN_REGION_COLUMN_SPAN,
  regionColumnSpan,
  regionPathKey,
  widgetsForRegion,
  type RegionDropPosition,
  type RegionSplitDirection,
} from "./pageTemplateLayoutModel";

export interface LayoutCanvasProps {
  layout: PageTemplateLayout;
  flatRegions: readonly FlatRegionRow[];
  widgetOptions: readonly LayoutWidgetOption[];
  selectedRegionId: string;
  selectedWidgetId: string;
  disabled: boolean;
  onSelectRegion: (regionId: string) => void;
  onSelectWidget: (widgetId: string) => void;
  onDropRegion: (
    fromPath: readonly number[],
    targetPath: readonly number[],
    position: RegionDropPosition,
  ) => void;
  onDropNewRegion: (
    targetPath: readonly number[],
    position: RegionDropPosition,
    direction: RegionSplitDirection,
  ) => void;
  onDropWidgetDefinition: (regionId: string, definitionId: string) => void;
  onDropWidgetMove: (
    fromRegionId: string,
    fromIndex: number,
    toRegionId: string,
  ) => void;
  onSplitRegion: (
    path: readonly number[],
    direction: RegionSplitDirection,
  ) => void;
  onRemoveRegion: (path: readonly number[]) => void;
  /**
   * Resize the region at {@code path} to {@code span} columns (1–12,
   * clamped by the model). Fired once per drag release and once per
   * slider key press, so each resize is a single undo step.
   */
  onResizeRegion: (path: readonly number[], span: number) => void;
  /**
   * Selected-widget duplicate/copy/paste toolbar (#9489, extending #9370).
   * Optional so existing canvas hosts and tests keep compiling: when no
   * callback is supplied the toolbar does not render. The paste callback
   * receives the selected widget's region as its target, and
   * {@code clipboardAvailable} enables the Paste button.
   */
  onDuplicateWidget?: (regionId: string, widgetIndex: number) => void;
  onCopyWidget?: (regionId: string, widgetIndex: number) => void;
  onPasteWidget?: (regionId: string) => void;
  clipboardAvailable?: boolean;
  /** Region id currently hovered (shared with the region tree), if any. */
  hoveredRegionId?: string;
  /** Widget id currently hovered (shared with the region tree), if any. */
  hoveredWidgetId?: string;
  onHoverRegion?: (regionId: string | null) => void;
  onHoverWidget?: (
    widget: {
      regionId: string;
      widgetIndex: number;
      widgetId?: string;
    } | null,
  ) => void;
}

const zoneStyle: React.CSSProperties = {
  minHeight: 8,
  borderRadius: 3,
  border: `1px dashed ${catalogColors.softBorder}`,
  margin: "4px 0",
};

const canvasButtonStyle: React.CSSProperties = {
  padding: "2px 6px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: 4,
  background: "transparent",
  color: catalogColors.text,
  cursor: "pointer",
  font: "inherit",
  fontSize: "0.8rem",
};

/** In-flight resize-handle drag (#9245); committed once on pointer release. */
interface ResizeDragState {
  readonly pathKey: string;
  readonly path: readonly number[];
  readonly startX: number;
  readonly startSpan: number;
  /** Rendered box width (px) captured at drag start, before any preview. */
  readonly boxWidth: number;
  /** Containing-block width (px) captured at drag start (preview clamp). */
  readonly parentWidth: number;
  deltaPx: number;
  span: number;
}

/**
 * Visual layout canvas for CM1 page templates (Spec 998 T007/T008, #8964).
 * Nested region boxes mirror the region tree; region drags reorder/nest/split
 * via drop zones, palette widgets drop onto a region, and clicking a widget
 * opens the contextual properties drawer. Every drag has a keyboard
 * equivalent in {@code PageTemplateLayoutEditor}'s region tree.
 */
export function LayoutCanvas({
  layout,
  flatRegions,
  widgetOptions,
  selectedRegionId,
  selectedWidgetId,
  disabled,
  onSelectRegion,
  onSelectWidget,
  onDropRegion,
  onDropNewRegion,
  onDropWidgetDefinition,
  onDropWidgetMove,
  onSplitRegion,
  onRemoveRegion,
  onResizeRegion,
  onDuplicateWidget,
  onCopyWidget,
  onPasteWidget,
  clipboardAvailable = false,
  hoveredRegionId = "",
  hoveredWidgetId = "",
  onHoverRegion,
  onHoverWidget,
}: LayoutCanvasProps): React.ReactElement {
  const [resizeDrag, setResizeDrag] =
    React.useState<ResizeDragState | null>(null);
  const flatIndexByPath = new Map<string, number>();
  flatRegions.forEach((row, index) => {
    flatIndexByPath.set(regionPathKey(row.path), index);
  });

  /**
   * Commit a resize unless it would only restate the current effective
   * width (#9290): the span token must match AND no inline {@code width:}
   * override may pin the rendered page narrower — a same-span resize with
   * an inline width still commits so the model can strip that override.
   * For a token-less region (reported full width), a 12-column resize
   * likewise commits only when an inline width is present and does not
   * already enforce {@code width:100%}; with no inline width it would
   * merely materialize the equivalent {@code hspan_12} token and dirty the
   * layout for no visual change.
   */
  function commitResize(
    region: LayoutRegion,
    path: readonly number[],
    span: number,
  ): void {
    const target = clampRegionColumnSpan(span);
    const current = regionColumnSpan(region);
    if (current === target && !hasInlineWidth(region)) return;
    if (
      current === null &&
      target === MAX_REGION_COLUMN_SPAN &&
      (!hasInlineWidth(region) || hasFullInlineWidth(region))
    ) {
      return;
    }
    onResizeRegion(path, target);
  }

  function handleDrop(
    event: React.DragEvent<HTMLDivElement>,
    targetPath: readonly number[],
    targetRegionId: string,
    position: RegionDropPosition,
  ): void {
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    const payload = readLayoutDrag(event.dataTransfer);
    if (!payload) return;
    if (payload.kind === "region") {
      onDropRegion(payload.path, targetPath, position);
    } else if (payload.kind === "new-region") {
      onDropNewRegion(targetPath, position, payload.direction);
    } else if (payload.kind === "widget" && position === "inside") {
      onDropWidgetDefinition(targetRegionId, payload.definitionId);
    } else if (payload.kind === "widget-move" && position === "inside") {
      onDropWidgetMove(
        payload.regionId,
        payload.widgetIndex,
        targetRegionId,
      );
    }
  }

  function dropZoneProps(
    targetPath: readonly number[],
    targetRegionId: string,
    position: RegionDropPosition,
    testId: string,
    label: string,
  ): React.HTMLAttributes<HTMLDivElement> & { "data-testid": string } {
    return {
      "data-testid": testId,
      "aria-label": label,
      onDragOver: (event: React.DragEvent<HTMLDivElement>) => {
        if (disabled) return;
        event.preventDefault();
        event.stopPropagation();
        // The dropEffect must intersect the source's effectAllowed or the
        // browser silently rejects the drop before onDrop fires. Payload
        // data is protected during dragover, but the MIME `types` list is
        // readable: region/widget-move drags are move sources, while palette
        // widgets and the new-region chip are copy sources. (An unconditional
        // "move" here made every copy drop a no-op in a real browser.)
        const transfer = event.dataTransfer;
        if (transfer) {
          const types = Array.from(transfer.types ?? []);
          transfer.dropEffect =
            types.includes(REGION_DRAG_MIME) ||
            types.includes(WIDGET_MOVE_DRAG_MIME)
              ? "move"
              : "copy";
        }
      },
      onDrop: (event: React.DragEvent<HTMLDivElement>) =>
        handleDrop(event, targetPath, targetRegionId, position),
    };
  }

  function renderRegion(
    region: LayoutRegion,
    path: readonly number[],
    parentRegionId: string | null = null,
  ): React.ReactElement {
    const key = regionPathKey(path);
    const flatIndex = flatIndexByPath.get(key) ?? -1;
    const widgets = widgetsForRegion(layout, region.regionId);
    // Selected-widget toolbar (#9489): index of the selected widget when it
    // lives in this region, else -1. The toolbar only renders when the host
    // wires at least one widget action callback.
    const selectedWidgetIndex =
      selectedWidgetId !== ""
        ? widgets.findIndex((widget) => widget.id === selectedWidgetId)
        : -1;
    const selectedWidget =
      selectedWidgetIndex >= 0 ? widgets[selectedWidgetIndex] : undefined;
    const showWidgetToolbar = Boolean(
      selectedWidget &&
        (onDuplicateWidget || onCopyWidget || onPasteWidget),
    );
    const selectedWidgetLabel = selectedWidget
      ? selectedWidget.name ||
        selectedWidget.definitionId ||
        `widget ${selectedWidgetIndex + 1}`
      : "";
    const selected = selectedRegionId === region.regionId;
    const hovered = hoveredRegionId === region.regionId;
    const canSplit = canSplitRegion(layout, path);
    const canRemove = canRemoveRegion(layout, path);
    // Column-span (#9245/#9290): a missing token reports full width (12);
    // the explicit "Full width (no span)" choice enforces it in saved
    // markup with inline width:100% so floated regions do not shrink. The
    // box width below is the visual column indicator — it tracks an
    // in-flight drag preview first, then the region's saved span.
    const savedSpan = regionColumnSpan(region);
    const inResizeDrag = resizeDrag?.pathKey === key;
    const displaySpan = inResizeDrag
      ? resizeDrag.span
      : (savedSpan ?? MAX_REGION_COLUMN_SPAN);
    // Drag preview geometry (#9245): the box tracks the pointer in pixels
    // from its captured starting size, so starting a drag never rescales
    // the box (nested boxes rest at automatic width) and the grip moves
    // at exactly the pointer's rate.
    const dragPreviewWidthPx = inResizeDrag
      ? Math.max(
          0,
          Math.min(
            resizeDrag.parentWidth > 0
              ? resizeDrag.parentWidth
              : Number.POSITIVE_INFINITY,
            resizeDrag.boxWidth + resizeDrag.deltaPx,
          ),
        )
      : null;

    return (
      <div key={key} style={{ marginBottom: 8 }}>
        <div
          {...dropZoneProps(
            path,
            region.regionId,
            "before",
            `design-layout-canvas-drop-${flatIndex}-before`,
            DESIGN_MSG.LAYOUT_CANVAS_DROP_BEFORE.replace("{0}", region.regionId),
          )}
          style={zoneStyle}
        />
        <div
          data-testid={`design-layout-canvas-region-${flatIndex}`}
          data-region-id={region.regionId}
          data-selected={selected || undefined}
          data-hovered={hovered || undefined}
          onMouseEnter={() => onHoverRegion?.(region.regionId)}
          onMouseLeave={() => onHoverRegion?.(parentRegionId)}
          aria-label={DESIGN_MSG.LAYOUT_CANVAS_REGION_ARIA.replace(
            "{0}",
            region.regionId,
          )}
          draggable={!disabled}
          onDragStart={(event) => {
            if (disabled) return;
            event.stopPropagation();
            event.dataTransfer?.setData(
              REGION_DRAG_MIME,
              encodeLayoutDrag({
                kind: "region",
                path: [...path],
                regionId: region.regionId,
              }),
            );
            if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
          }}
          style={{
            position: "relative",
            boxSizing: "border-box",
            // Visual column indicator: the TOP-LEVEL box occupies
            // displaySpan/12 of the canvas at rest. Nested boxes keep block
            // width at rest — theme hspan widths are absolute (80px/column),
            // so compounding percentages down the tree would misrepresent
            // both settled and published nested widths; the span chip
            // carries the nested value instead. During a drag the preview
            // tracks the pointer in pixels (see dragPreviewWidthPx).
            width:
              dragPreviewWidthPx !== null
                ? `${dragPreviewWidthPx}px`
                : path.length === 1 && savedSpan !== null
                  ? `${(displaySpan / MAX_REGION_COLUMN_SPAN) * 100}%`
                  : undefined,
            border: `1px solid ${
              selected ? catalogColors.accent : catalogColors.softBorder
            }`,
            borderRadius: 6,
            padding: 8,
            paddingRight: 20,
            background: selected ? "#f0f7ff" : "#fff",
            // Tree->canvas hover must be visible, not only data-hovered:
            // dashed accent outline mirrors the region tree convention.
            outline:
              hovered && !selected
                ? `2px dashed ${catalogColors.accent}`
                : "none",
            outlineOffset: "1px",
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              flexWrap: "wrap",
            }}
          >
            <button
              type="button"
              data-testid={`design-layout-canvas-region-select-${flatIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_CANVAS_SELECT_REGION_ARIA.replace(
                "{0}",
                region.regionId,
              )}
              aria-pressed={selected}
              onClick={(event) => {
                event.stopPropagation();
                onSelectRegion(region.regionId);
              }}
              style={{
                ...canvasButtonStyle,
                fontWeight: 600,
              }}
            >
              {region.regionId}
            </button>
            <span
              aria-hidden="true"
              data-testid={`design-layout-canvas-resize-value-${flatIndex}`}
              style={{ color: catalogColors.muted, fontSize: "0.8rem" }}
            >
              {`${displaySpan}/${MAX_REGION_COLUMN_SPAN}`}
            </span>
            <button
              type="button"
              draggable={!disabled}
              data-testid={`design-layout-canvas-split-chip-${flatIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_CANVAS_NEW_REGION_ARIA}
              disabled={disabled}
              onDragStart={(event) => {
                event.stopPropagation();
                event.dataTransfer?.setData(
                  NEW_REGION_DRAG_MIME,
                  encodeLayoutDrag({
                    kind: "new-region",
                    direction: "horizontal",
                  }),
                );
                if (event.dataTransfer) event.dataTransfer.effectAllowed = "copy";
              }}
              style={{ ...canvasButtonStyle, cursor: disabled ? "not-allowed" : "grab" }}
            >
              {DESIGN_MSG.LAYOUT_CANVAS_NEW_REGION}
            </button>
            <button
              type="button"
              data-testid={`design-layout-canvas-split-h-${flatIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_CANVAS_SPLIT_H_ARIA.replace(
                "{0}",
                region.regionId,
              )}
              disabled={disabled || !canSplit}
              onClick={(event) => {
                event.stopPropagation();
                onSplitRegion(path, "horizontal");
              }}
              style={{ ...canvasButtonStyle, opacity: disabled || !canSplit ? 0.6 : 1 }}
            >
              {DESIGN_MSG.LAYOUT_CANVAS_SPLIT_H}
            </button>
            <button
              type="button"
              data-testid={`design-layout-canvas-split-v-${flatIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_CANVAS_SPLIT_V_ARIA.replace(
                "{0}",
                region.regionId,
              )}
              disabled={disabled || !canSplit}
              onClick={(event) => {
                event.stopPropagation();
                onSplitRegion(path, "vertical");
              }}
              style={{ ...canvasButtonStyle, opacity: disabled || !canSplit ? 0.6 : 1 }}
            >
              {DESIGN_MSG.LAYOUT_CANVAS_SPLIT_V}
            </button>
            <button
              type="button"
              data-testid={`design-layout-canvas-remove-${flatIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_CANVAS_REMOVE_ARIA.replace(
                "{0}",
                region.regionId,
              )}
              disabled={disabled || !canRemove}
              onClick={(event) => {
                event.stopPropagation();
                onRemoveRegion(path);
              }}
              style={{
                ...canvasButtonStyle,
                color: catalogColors.error,
                opacity: disabled || !canRemove ? 0.6 : 1,
              }}
            >
              {DESIGN_MSG.LAYOUT_CANVAS_REMOVE}
            </button>
          </div>

          <div
            {...dropZoneProps(
              path,
              region.regionId,
              "inside",
              `design-layout-canvas-drop-${flatIndex}-inside`,
              DESIGN_MSG.LAYOUT_CANVAS_DROP_INSIDE.replace(
                "{0}",
                region.regionId,
              ),
            )}
            style={{ marginTop: 8, minHeight: 24 }}
          >
            {widgets.length === 0 ? (
              <div
                data-testid={`design-layout-canvas-widgets-empty-${flatIndex}`}
                style={{ color: catalogColors.empty, fontSize: "0.8rem" }}
              >
                {DESIGN_MSG.LAYOUT_WIDGETS_EMPTY}
              </div>
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {widgets.map((widget, widgetIndex) => {
                  const label =
                    widget.name || widget.definitionId || `widget ${widgetIndex + 1}`;
                  const widgetSelected =
                    selectedWidgetId !== "" && selectedWidgetId === widget.id;
                  const widgetHovered =
                    hoveredWidgetId !== "" && hoveredWidgetId === widget.id;
                  return (
                    <button
                      key={`${widget.id || "new"}-${widgetIndex}`}
                      type="button"
                      draggable={!disabled}
                      data-selected={widgetSelected || undefined}
                      data-hovered={widgetHovered || undefined}
                      onMouseEnter={() =>
                        onHoverWidget?.({
                          regionId: region.regionId,
                          widgetIndex,
                          widgetId: widget.id ? widget.id : undefined,
                        })
                      }
                      onMouseLeave={() => onHoverRegion?.(region.regionId)}
                      onFocus={() =>
                        onHoverWidget?.({
                          regionId: region.regionId,
                          widgetIndex,
                          widgetId: widget.id ? widget.id : undefined,
                        })
                      }
                      onBlur={() => onHoverRegion?.(region.regionId)}
                      data-testid={`design-layout-canvas-widget-${flatIndex}-${widgetIndex}`}
                      aria-label={DESIGN_MSG.LAYOUT_CANVAS_WIDGET_ARIA.replace(
                        "{0}",
                        label,
                      ).replace("{1}", region.regionId)}
                      aria-pressed={widgetSelected}
                      onClick={(event) => {
                        event.stopPropagation();
                        onSelectRegion(region.regionId);
                        onSelectWidget(widget.id);
                      }}
                      onDragStart={(event) => {
                        if (disabled) return;
                        event.stopPropagation();
                        event.dataTransfer?.setData(
                          WIDGET_MOVE_DRAG_MIME,
                          encodeLayoutDrag({
                            kind: "widget-move",
                            regionId: region.regionId,
                            widgetIndex,
                          }),
                        );
                        if (event.dataTransfer) {
                          event.dataTransfer.effectAllowed = "move";
                        }
                      }}
                      style={{
                        padding: "4px 8px",
                        border: `1px solid ${
                          widgetSelected
                            ? catalogColors.accent
                            : catalogColors.softBorder
                        }`,
                        borderRadius: 4,
                        background: widgetSelected ? "#e8f1fb" : "#f7fafc",
                        color: catalogColors.text,
                        cursor: disabled ? "not-allowed" : "pointer",
                        font: "inherit",
                        fontSize: "0.85rem",
                        // Dashed accent outline makes tree->canvas widget
                        // hover visible (mirrors the region tree cards).
                        outline:
                          widgetHovered && !widgetSelected
                            ? `2px dashed ${catalogColors.accent}`
                            : "none",
                        outlineOffset: "1px",
                      }}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {showWidgetToolbar && selectedWidget ? (
            <div
              data-testid={`design-layout-canvas-widget-toolbar-${flatIndex}`}
              style={{
                display: "flex",
                gap: 6,
                flexWrap: "wrap",
                marginTop: 8,
              }}
            >
              {onDuplicateWidget ? (
                <button
                  type="button"
                  data-testid={`design-layout-canvas-widget-duplicate-${flatIndex}-${selectedWidgetIndex}`}
                  aria-label={DESIGN_MSG.LAYOUT_WIDGET_DUPLICATE_ARIA.replace(
                    "{0}",
                    selectedWidgetLabel,
                  )}
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onDuplicateWidget(region.regionId, selectedWidgetIndex);
                  }}
                  style={{
                    ...canvasButtonStyle,
                    opacity: disabled ? 0.6 : 1,
                  }}
                >
                  {DESIGN_MSG.LAYOUT_WIDGET_DUPLICATE}
                </button>
              ) : null}
              {onCopyWidget ? (
                <button
                  type="button"
                  data-testid={`design-layout-canvas-widget-copy-${flatIndex}-${selectedWidgetIndex}`}
                  aria-label={DESIGN_MSG.LAYOUT_WIDGET_COPY_ARIA.replace(
                    "{0}",
                    selectedWidgetLabel,
                  )}
                  disabled={disabled}
                  onClick={(event) => {
                    event.stopPropagation();
                    onCopyWidget(region.regionId, selectedWidgetIndex);
                  }}
                  style={{
                    ...canvasButtonStyle,
                    opacity: disabled ? 0.6 : 1,
                  }}
                >
                  {DESIGN_MSG.LAYOUT_WIDGET_COPY}
                </button>
              ) : null}
              {onPasteWidget ? (
                <button
                  type="button"
                  data-testid={`design-layout-canvas-widget-paste-${flatIndex}-${selectedWidgetIndex}`}
                  aria-label={DESIGN_MSG.LAYOUT_WIDGET_PASTE_ARIA.replace(
                    "{0}",
                    region.regionId,
                  )}
                  disabled={disabled || !clipboardAvailable}
                  onClick={(event) => {
                    event.stopPropagation();
                    onPasteWidget(region.regionId);
                  }}
                  style={{
                    ...canvasButtonStyle,
                    opacity: disabled || !clipboardAvailable ? 0.6 : 1,
                  }}
                >
                  {DESIGN_MSG.LAYOUT_WIDGET_PASTE}
                </button>
              ) : null}
            </div>
          ) : null}

          <div
            data-testid={`design-layout-canvas-children-${flatIndex}`}
            style={{ marginTop: 8, marginLeft: 16 }}
          >
            {region.children.map((child: LayoutRegionChild, childIndex) =>
              child.kind === "region"
                ? renderRegion(
                    child.region,
                    [...path, childIndex],
                    region.regionId,
                  )
                : null,
            )}
          </div>

          {/* Resize handle (#9245): right-edge grip. Pointer drag previews
              the span (box width + chip) and commits once on release;
              keyboard use follows the ARIA slider pattern (arrows ±1,
              Home/End). Region drags start on the box body, so the grip
              stops propagation to keep the two gestures apart. */}
          <div
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label={DESIGN_MSG.LAYOUT_CANVAS_RESIZE_ARIA.replace(
              "{0}",
              region.regionId,
            ).replace("{1}", String(displaySpan))}
            aria-valuemin={MIN_REGION_COLUMN_SPAN}
            aria-valuemax={MAX_REGION_COLUMN_SPAN}
            aria-valuenow={displaySpan}
            aria-valuetext={DESIGN_MSG.LAYOUT_REGION_COLUMN_SPAN_OPTION.replace(
              "{0}",
              String(displaySpan),
            )}
            aria-disabled={disabled || undefined}
            data-testid={`design-layout-canvas-resize-${flatIndex}`}
            onPointerDown={(event) => {
              if (disabled) return;
              event.preventDefault();
              event.stopPropagation();
              onSelectRegion(region.regionId);
              const box =
                event.currentTarget.parentElement ?? event.currentTarget;
              const boxWidth = box.getBoundingClientRect().width;
              const parentWidth =
                box.parentElement?.getBoundingClientRect().width ?? 0;
              try {
                event.currentTarget.setPointerCapture?.(event.pointerId);
              } catch {
                // Pointer capture is a progressive enhancement; the
                // handle still receives moves while hovered without it.
              }
              setResizeDrag({
                pathKey: key,
                path: [...path],
                startX: event.clientX,
                startSpan: displaySpan,
                boxWidth,
                parentWidth,
                deltaPx: 0,
                span: displaySpan,
              });
            }}
            onPointerMove={(event) => {
              if (!inResizeDrag) return;
              event.preventDefault();
              event.stopPropagation();
              setResizeDrag((prev) =>
                prev && prev.pathKey === key
                  ? {
                      ...prev,
                      deltaPx: event.clientX - prev.startX,
                      span: columnSpanForResizeDrag(
                        prev.startSpan,
                        event.clientX - prev.startX,
                        prev.boxWidth,
                      ),
                    }
                  : prev,
              );
            }}
            onPointerUp={(event) => {
              if (!inResizeDrag) return;
              event.stopPropagation();
              const finalSpan = resizeDrag?.span;
              setResizeDrag(null);
              if (finalSpan !== undefined) {
                commitResize(region, path, finalSpan);
              }
            }}
            onPointerCancel={(event) => {
              if (!inResizeDrag) return;
              event.stopPropagation();
              setResizeDrag(null);
            }}
            onKeyDown={(event) => {
              if (disabled) return;
              const baseSpan = savedSpan ?? MAX_REGION_COLUMN_SPAN;
              let nextSpan: number | null = null;
              if (event.key === "ArrowRight" || event.key === "ArrowUp") {
                nextSpan = baseSpan + 1;
              } else if (
                event.key === "ArrowLeft" ||
                event.key === "ArrowDown"
              ) {
                nextSpan = baseSpan - 1;
              } else if (event.key === "Home") {
                nextSpan = MIN_REGION_COLUMN_SPAN;
              } else if (event.key === "End") {
                nextSpan = MAX_REGION_COLUMN_SPAN;
              }
              if (nextSpan === null) return;
              event.preventDefault();
              event.stopPropagation();
              onSelectRegion(region.regionId);
              commitResize(region, path, nextSpan);
            }}
            style={{
              position: "absolute",
              top: 0,
              right: 0,
              bottom: 0,
              width: 14,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              cursor: disabled ? "not-allowed" : "ew-resize",
              touchAction: "none",
              color: catalogColors.muted,
              fontSize: "0.7rem",
              userSelect: "none",
            }}
          >
            <span aria-hidden="true">{"↔"}</span>
          </div>
        </div>
        <div
          {...dropZoneProps(
            path,
            region.regionId,
            "after",
            `design-layout-canvas-drop-${flatIndex}-after`,
            DESIGN_MSG.LAYOUT_CANVAS_DROP_AFTER.replace("{0}", region.regionId),
          )}
          style={zoneStyle}
        />
      </div>
    );
  }

  const rootRegions = layout.rootRegion.children
    .map((child, childIndex) => ({ child, childIndex }))
    .filter(
      (entry): entry is { child: { kind: "region"; region: LayoutRegion }; childIndex: number } =>
        entry.child.kind === "region",
    );

  return (
    <section
      data-testid="design-layout-canvas"
      aria-label={DESIGN_MSG.LAYOUT_CANVAS}
      style={{ marginBottom: "18px" }}
    >
      <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_CANVAS}</h3>
      <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
        {DESIGN_MSG.LAYOUT_CANVAS_HINT}
      </p>
      {rootRegions.length === 0 ? (
        <div
          data-testid="design-layout-canvas-empty"
          style={{ color: catalogColors.empty, fontSize: "0.85rem" }}
        >
          {DESIGN_MSG.LAYOUT_WIDGETS_EMPTY}
        </div>
      ) : (
        rootRegions.map(({ child, childIndex }) =>
          renderRegion(child.region, [childIndex]),
        )
      )}
      {widgetOptions.length === 0 ? (
        <div
          data-testid="design-layout-canvas-catalog-empty"
          style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
        >
          {DESIGN_MSG.LAYOUT_WIDGET_CATALOG_EMPTY}
        </div>
      ) : null}
    </section>
  );
}
