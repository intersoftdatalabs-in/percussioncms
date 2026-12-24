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

import React, { useEffect, useMemo, useState } from "react";
import {
  extractRestErrorMessage,
  isApiError,
  isSessionRedirectError,
} from "../api/client";
import {
  listLayoutThemes,
  listLayoutWidgets,
  loadPageTemplateLayout,
  savePageTemplateLayout,
} from "../api/design/pageTemplateLayoutApi";
import type {
  LayoutPropertyRow,
  LayoutRegion,
  LayoutThemeOption,
  LayoutValidationIssue,
  LayoutWidgetItem,
  LayoutWidgetOption,
  PageTemplateLayout,
} from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import { DESIGN_MSG } from "./messages";
import { PageTemplateStylePreviewPanel } from "./PageTemplateStylePreviewPanel";
import type { TemplatePreviewViewportId } from "./pageTemplateStylePreview";
import {
  addChildRegion,
  addWidget,
  addWidgetProperty,
  canRedoLayoutHistory,
  canRemoveRegion,
  canUndoLayoutHistory,
  canvasSelectionsEqual,
  cloneLayout,
  createLayoutHistory,
  flattenRegions,
  isLayoutDirty,
  issuesForRegionPath,
  issuesForWidget,
  moveWidget,
  pushLayoutHistory,
  redoLayoutHistory,
  regionCanvasSelection,
  removeRegion,
  removeWidget,
  removeWidgetProperty,
  resolveCanvasSelection,
  undoLayoutHistory,
  updateRegionCssClass,
  updateWidget,
  updateWidgetProperty,
  validatePageTemplateLayout,
  widgetCanvasSelection,
  widgetsForRegion,
  type LayoutCanvasSelection,
  type LayoutHistory,
  type WidgetPropertyListName,
} from "./pageTemplateLayoutModel";

function editorErrMsg(err: unknown, fallback: string): string {
  if (isSessionRedirectError(err)) return DESIGN_MSG.SESSION_REDIRECT;
  if (isApiError(err)) {
    const fromBody = extractRestErrorMessage(err.body);
    if (fromBody) return `${fallback} ${fromBody}`;
    return `${fallback} (${err.status})`;
  }
  if (err instanceof Error && err.message) return `${fallback} ${err.message}`;
  return fallback;
}

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const cardStyle: React.CSSProperties = {
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "12px",
  marginBottom: "12px",
  background: "#fafbfc",
};

const widgetCardStyle: React.CSSProperties = {
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "6px",
  padding: "10px",
  marginTop: "10px",
  background: "#fff",
};

const buttonStyle: React.CSSProperties = {
  background: "transparent",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  padding: "4px 8px",
  cursor: "pointer",
  font: "inherit",
};

function ActionButton({
  testId,
  ariaLabel,
  disabled,
  onClick,
  children,
  danger,
}: {
  testId: string;
  ariaLabel?: string;
  disabled?: boolean;
  onClick: () => void;
  children: React.ReactNode;
  danger?: boolean;
}): React.ReactElement {
  const color = danger ? catalogColors.error : catalogColors.text;
  return (
    <button
      type="button"
      data-testid={testId}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={onClick}
      style={{
        ...buttonStyle,
        color,
        borderColor: danger ? catalogColors.error : catalogColors.softBorder,
        cursor: disabled ? "not-allowed" : "pointer",
        opacity: disabled ? 0.6 : 1,
      }}
    >
      {children}
    </button>
  );
}

export interface PageTemplateLayoutEditorProps {
  idOrName: string;
  onBack: () => void;
}

/**
 * CM1 page-template layout editor (Phase D4 / G-10, issue #8395): edit the
 * region tree, add/remove/reorder/configure widgets, select the theme and CSS
 * override, validate inline, and save through
 * {@code /services/pagemanagement/template}.
 */
export function PageTemplateLayoutEditor({
  idOrName,
  onBack,
}: PageTemplateLayoutEditorProps): React.ReactElement {
  const [layout, setLayout] = useState<PageTemplateLayout | null>(null);
  const [baseline, setBaseline] = useState<PageTemplateLayout | null>(null);
  const [themes, setThemes] = useState<LayoutThemeOption[]>([]);
  const [widgetOptions, setWidgetOptions] = useState<LayoutWidgetOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [validation, setValidation] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [issues, setIssues] = useState<LayoutValidationIssue[]>([]);
  const [selectedWidgetByRegion, setSelectedWidgetByRegion] = useState<
    Record<string, string>
  >({});
  const [history, setHistory] = useState<LayoutHistory | null>(null);
  const [selectedCanvas, setSelectedCanvas] =
    useState<LayoutCanvasSelection | null>(null);
  const [hoveredCanvas, setHoveredCanvas] =
    useState<LayoutCanvasSelection | null>(null);
  const [previewViewport, setPreviewViewport] =
    useState<TemplatePreviewViewportId>("desktop");
  const [previewCustomWidth, setPreviewCustomWidth] = useState("1024");
  const [themePreviewEnabled, setThemePreviewEnabled] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setValidation(null);
    setNotice(null);
    setIssues([]);
    setLayout(null);
    setBaseline(null);
    setThemes([]);
    setWidgetOptions([]);
    setSelectedWidgetByRegion({});
    setHistory(null);
    setSelectedCanvas(null);
    setHoveredCanvas(null);
    setPreviewViewport("desktop");
    setPreviewCustomWidth("1024");
    setThemePreviewEnabled(true);

    const themesPromise = listLayoutThemes().catch(() => [] as LayoutThemeOption[]);
    const widgetsPromise = listLayoutWidgets().catch(() => [] as LayoutWidgetOption[]);
    Promise.all([loadPageTemplateLayout(idOrName), themesPromise, widgetsPromise])
      .then(([loaded, themeList, widgetList]) => {
        if (cancelled) return;
        setLayout(loaded);
        setBaseline(cloneLayout(loaded));
        setHistory(createLayoutHistory(loaded));
        setThemes(themeList);
        setWidgetOptions(widgetList);
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(editorErrMsg(e, DESIGN_MSG.LAYOUT_LOAD_ERROR));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [idOrName]);

  const readOnly = layout?.readOnly === true;
  const disabled = busy || readOnly;
  const dirty = isLayoutDirty(layout, baseline);
  const flatRegions = useMemo(
    () => (layout ? flattenRegions(layout.rootRegion) : []),
    [layout],
  );
  const flatIndexByRegionId = useMemo(() => {
    const byId = new Map<string, number>();
    flatRegions.forEach((row, index) => {
      if (!byId.has(row.region.regionId)) byId.set(row.region.regionId, index);
    });
    return byId;
  }, [flatRegions]);
  const knownWidgetIds = useMemo(
    () => new Set(widgetOptions.map((option) => option.id)),
    [widgetOptions],
  );

  function patchLayout(
    updater: (current: PageTemplateLayout) => PageTemplateLayout,
  ): void {
    if (!layout) return;
    const next = updater(layout);
    if (next === layout) return;
    setLayout(next);
    setHistory((prev) =>
      prev ? pushLayoutHistory(prev, next) : createLayoutHistory(next),
    );
    setNotice(null);
    setValidation(null);
    setIssues([]);
    setError(null);
  }

  function applyHistory(nextHistory: LayoutHistory): void {
    if (nextHistory === history) return;
    setHistory(nextHistory);
    setLayout(nextHistory.present);
    setNotice(null);
    setValidation(null);
    setIssues([]);
    setError(null);
  }

  function handleUndo(): void {
    if (!history || !canUndoLayoutHistory(history)) return;
    applyHistory(undoLayoutHistory(history));
  }

  function handleRedo(): void {
    if (!history || !canRedoLayoutHistory(history)) return;
    applyHistory(redoLayoutHistory(history));
  }

  /** Dirty-state navigation guard (T006): confirm before discarding edits. */
  function handleBack(): void {
    if (dirty && !window.confirm(DESIGN_MSG.LAYOUT_DIRTY_CONFIRM)) return;
    onBack();
  }

  function selectCanvas(selection: LayoutCanvasSelection): void {
    setSelectedCanvas(selection);
  }

  function hoverCanvas(selection: LayoutCanvasSelection | null): void {
    setHoveredCanvas(selection);
  }

  // Drop stale canvas highlights when undo/removal deletes the target.
  useEffect(() => {
    if (!layout) return;
    if (
      selectedCanvas &&
      !resolveCanvasSelection(layout, selectedCanvas)
    ) {
      setSelectedCanvas(null);
    }
    if (hoveredCanvas && !resolveCanvasSelection(layout, hoveredCanvas)) {
      setHoveredCanvas(null);
    }
  }, [layout, selectedCanvas, hoveredCanvas]);

  // Browser-level dirty guard: warn on tab close/reload with unsaved edits.
  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent): void => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [dirty]);

  // Keyboard undo/redo outside editable fields (native text undo wins inside).
  useEffect(() => {
    if (!layout || disabled) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!event.ctrlKey && !event.metaKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        typeof target.closest === "function" &&
        target.closest('input, textarea, select, [contenteditable="true"]')
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      if (key === "z" && event.shiftKey) {
        event.preventDefault();
        handleRedo();
      } else if (key === "z") {
        event.preventDefault();
        handleUndo();
      } else if (key === "y") {
        event.preventDefault();
        handleRedo();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
    // Re-subscribe when the layout/history snapshot changes so undo/redo
    // always act on the latest present state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, disabled, history]);

  function handleAddWidget(regionId: string): void {
    const definitionId = selectedWidgetByRegion[regionId] || "";
    if (!definitionId) return;
    patchLayout((current) => addWidget(current, regionId, definitionId));
    setSelectedWidgetByRegion((prev) => ({ ...prev, [regionId]: "" }));
  }

  async function handleSave(): Promise<void> {
    if (!layout) return;
    const result = validatePageTemplateLayout(
      layout,
      knownWidgetIds.size > 0 ? knownWidgetIds : undefined,
    );
    if (!result.ok) {
      setIssues(result.issues);
      setValidation(result.message);
      setError(null);
      setNotice(null);
      return;
    }
    setBusy(true);
    setError(null);
    setValidation(null);
    setIssues([]);
    setNotice(null);
    try {
      const saved = await savePageTemplateLayout(layout);
      setLayout(saved);
      setBaseline(cloneLayout(saved));
      // Persisted state starts a fresh undo history epoch.
      setHistory(createLayoutHistory(saved));
      setNotice(DESIGN_MSG.LAYOUT_SAVED);
    } catch (e: unknown) {
      setError(editorErrMsg(e, DESIGN_MSG.LAYOUT_SAVE_ERROR));
    } finally {
      setBusy(false);
    }
  }

  function renderPropertyList(
    regionId: string,
    regionIndex: number,
    widgetIndex: number,
    widget: LayoutWidgetItem,
    list: WidgetPropertyListName,
    heading: string,
    testPrefix: string,
  ): React.ReactElement {
    const rows: LayoutPropertyRow[] = widget[list];
    const base = `design-layout-widget-${testPrefix}`;
    return (
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: "0.85rem", color: catalogColors.muted }}>
          {heading}
        </div>
        {rows.map((row, propIndex) => (
          <div
            key={`${base}-${regionIndex}-${widgetIndex}-${propIndex}`}
            data-testid={`${base}-row-${regionIndex}-${widgetIndex}-${propIndex}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: "8px",
              marginTop: "6px",
              alignItems: "center",
            }}
          >
            <input
              data-testid={`${base}-name-${regionIndex}-${widgetIndex}-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              style={inputStyle}
              value={row.name}
              disabled={disabled}
              onChange={(e) =>
                patchLayout((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { name: e.target.value },
                  ),
                )
              }
            />
            <input
              data-testid={`${base}-value-${regionIndex}-${widgetIndex}-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={row.valueJson}
              disabled={disabled}
              onChange={(e) =>
                patchLayout((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { valueJson: e.target.value },
                  ),
                )
              }
            />
            <ActionButton
              testId={`${base}-remove-${regionIndex}-${widgetIndex}-${propIndex}`}
              ariaLabel={DESIGN_MSG.LAYOUT_PROPERTY_REMOVE_ARIA.replace(
                "{0}",
                row.name || String(propIndex),
              )}
              disabled={disabled}
              danger
              onClick={() =>
                patchLayout((current) =>
                  removeWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                  ),
                )
              }
            >
              {DESIGN_MSG.EDITOR_BINDING_REMOVE}
            </ActionButton>
          </div>
        ))}
        <button
          type="button"
          data-testid={`${base}-add-${regionIndex}-${widgetIndex}`}
          disabled={disabled}
          onClick={() =>
            patchLayout((current) =>
              addWidgetProperty(current, regionId, widgetIndex, list),
            )
          }
          style={{
            marginTop: 6,
            padding: "4px 8px",
            background: "transparent",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            cursor: disabled ? "not-allowed" : "pointer",
            font: "inherit",
          }}
        >
          {DESIGN_MSG.LAYOUT_PROPERTY_ADD}
        </button>
      </div>
    );
  }

  /**
   * In-page visual preview canvas (T005): nested region boxes mirroring the
   * region tree. Selection/hover state is shared with the structured tree
   * below, so interacting with either view highlights the other immediately.
   * The shared iframe postMessage engine (Spec 998 T003 / #8962) can replace
   * this structured preview with a rendered-page iframe once it merges,
   * without changing the selection model.
   */
  function renderCanvasRegion(
    region: LayoutRegion,
    depth: number,
    parentSelection: LayoutCanvasSelection | null = null,
  ): React.ReactElement {
    const flatIndex = flatIndexByRegionId.get(region.regionId);
    const widgets = layout ? widgetsForRegion(layout, region.regionId) : [];
    const regionSel = regionCanvasSelection(region.regionId);
    const isSelected = canvasSelectionsEqual(selectedCanvas, regionSel);
    const isHovered = canvasSelectionsEqual(hoveredCanvas, regionSel);
    const childRegions = region.children.filter(
      (child): child is Extract<typeof child, { kind: "region" }> =>
        child.kind === "region",
    );
    return (
      <div
        key={`${region.regionId}-${depth}`}
        data-testid={
          flatIndex !== undefined
            ? `design-layout-canvas-region-${flatIndex}`
            : undefined
        }
        data-selected={isSelected || undefined}
        data-hovered={isHovered || undefined}
        style={{
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "6px",
          padding: "8px",
          marginTop: depth === 0 ? 0 : "8px",
          marginLeft: depth === 0 ? 0 : "12px",
          background: isSelected ? "#ebf4ff" : "#fff",
          outline: isSelected
            ? `2px solid ${catalogColors.accent}`
            : isHovered
              ? `2px dashed ${catalogColors.accent}`
              : "none",
          outlineOffset: "1px",
        }}
        onMouseEnter={() => hoverCanvas(regionSel)}
        onMouseLeave={() => hoverCanvas(parentSelection)}
      >
        <button
          type="button"
          data-testid={
            flatIndex !== undefined
              ? `design-layout-canvas-region-select-${flatIndex}`
              : undefined
          }
          aria-label={DESIGN_MSG.LAYOUT_CANVAS_REGION_ARIA.replace(
            "{0}",
            region.regionId,
          )}
          aria-pressed={isSelected}
          onClick={() => selectCanvas(regionSel)}
          onFocus={() => hoverCanvas(regionSel)}
          onBlur={() => hoverCanvas(null)}
          style={{
            background: "transparent",
            border: "none",
            padding: 0,
            font: "inherit",
            fontWeight: 600,
            cursor: "pointer",
            textAlign: "left",
          }}
        >
          <code>{region.regionId}</code>
          {region.cssClass ? (
            <span
              style={{
                fontWeight: 400,
                color: catalogColors.muted,
                marginLeft: "6px",
              }}
            >
              .{region.cssClass}
            </span>
          ) : null}
        </button>
        <div
          style={{
            display: "flex",
            flexWrap: "wrap",
            gap: "6px",
            marginTop: "6px",
          }}
        >
          {widgets.map((widget, widgetIndex) => {
            const widgetSel = widgetCanvasSelection(
              region.regionId,
              widgetIndex,
              widget.id ? widget.id : undefined,
            );
            const widgetSelected = canvasSelectionsEqual(selectedCanvas, widgetSel);
            const widgetHovered = canvasSelectionsEqual(hoveredCanvas, widgetSel);
            return (
              <button
                key={`${widget.id || "w"}-${widgetIndex}`}
                type="button"
                data-testid={
                  flatIndex !== undefined
                    ? `design-layout-canvas-widget-${flatIndex}-${widgetIndex}`
                    : undefined
                }
                data-selected={widgetSelected || undefined}
                data-hovered={widgetHovered || undefined}
                aria-label={DESIGN_MSG.LAYOUT_CANVAS_WIDGET_ARIA.replace(
                  "{0}",
                  widget.name || widget.definitionId || "widget",
                ).replace("{1}", region.regionId)}
                aria-pressed={widgetSelected}
                onClick={() => selectCanvas(widgetSel)}
                onFocus={() => hoverCanvas(widgetSel)}
                onBlur={() => hoverCanvas(null)}
                onMouseEnter={() => hoverCanvas(widgetSel)}
                onMouseLeave={() => hoverCanvas(regionSel)}
                style={{
                  background: widgetSelected ? "#dbeafe" : "#f7fafc",
                  border: `1px solid ${catalogColors.softBorder}`,
                  borderRadius: "4px",
                  padding: "3px 8px",
                  cursor: "pointer",
                  font: "inherit",
                  fontSize: "0.85rem",
                  outline: widgetHovered
                    ? `2px dashed ${catalogColors.accent}`
                    : "none",
                  outlineOffset: "1px",
                }}
              >
                {widget.name || widget.definitionId || "(widget)"}
              </button>
            );
          })}
        </div>
        {childRegions.map((child) =>
          renderCanvasRegion(child.region, depth + 1, regionSel),
        )}
      </div>
    );
  }

  return (
    <div data-testid="design-layout-editor" data-dirty={dirty || undefined}>
      <button
        type="button"
        data-testid="design-layout-back"
        aria-label={DESIGN_MSG.LAYOUT_BACK_ARIA}
        onClick={handleBack}
        style={{
          marginBottom: "12px",
          background: "transparent",
          border: `1px solid ${catalogColors.softBorder}`,
          borderRadius: "4px",
          padding: "6px 12px",
          cursor: "pointer",
          font: "inherit",
        }}
      >
        {DESIGN_MSG.LAYOUT_BACK}
      </button>

      {error ? (
        <div
          role="alert"
          data-testid="design-layout-error"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {error}
        </div>
      ) : null}
      {validation ? (
        <div
          role="alert"
          data-testid="design-layout-validation"
          style={{ color: catalogColors.error, marginBottom: "8px" }}
        >
          {validation}
        </div>
      ) : null}
      {notice ? (
        <div
          role="status"
          data-testid="design-layout-notice"
          style={{ color: "#276749", marginBottom: "8px" }}
        >
          {notice}
        </div>
      ) : null}
      {readOnly && layout ? (
        <div
          role="status"
          data-testid="design-layout-readonly"
          style={{
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: "4px",
            padding: "8px 12px",
            marginBottom: "8px",
            background: "#f7fafc",
          }}
        >
          {DESIGN_MSG.LAYOUT_READONLY_NOTICE}
        </div>
      ) : null}
      {loading ? (
        <div data-testid="design-layout-loading">{DESIGN_MSG.LAYOUT_LOADING}</div>
      ) : null}

      {layout ? (
        <>
          <header style={{ marginBottom: "16px" }}>
            <h2
              style={{ margin: "0 0 4px" }}
              data-testid="design-layout-title"
            >
              {layout.label || layout.name || idOrName}
            </h2>
            <div
              data-testid="design-layout-name"
              style={{
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.85rem",
                color: catalogColors.muted,
              }}
            >
              {layout.name}
              {layout.id ? ` · ${layout.id}` : ""}
            </div>
            {dirty ? (
              <div
                role="status"
                data-testid="design-layout-dirty"
                style={{
                  color: catalogColors.muted,
                  fontSize: "0.85rem",
                  marginTop: "4px",
                }}
              >
                {DESIGN_MSG.LAYOUT_DIRTY}
              </div>
            ) : null}
          </header>

          <section
            data-testid="design-layout-theme-css"
            style={{ marginBottom: "18px" }}
          >
            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_THEME_CSS}</h3>
            <div style={{ marginBottom: "10px", maxWidth: 420 }}>
              <label
                htmlFor="design-layout-theme"
                style={{ display: "block", marginBottom: 4 }}
              >
                {DESIGN_MSG.LAYOUT_THEME}
              </label>
              <select
                id="design-layout-theme"
                data-testid="design-layout-theme"
                style={inputStyle}
                value={layout.theme}
                disabled={disabled}
                onChange={(e) =>
                  patchLayout((current) => ({
                    ...current,
                    theme: e.target.value,
                  }))
                }
              >
                <option value="">{DESIGN_MSG.LAYOUT_THEME_NONE}</option>
                {layout.theme &&
                !themes.some((theme) => theme.name === layout.theme) ? (
                  <option value={layout.theme}>{layout.theme}</option>
                ) : null}
                {themes.map((theme) => (
                  <option key={theme.name} value={theme.name}>
                    {theme.name}
                  </option>
                ))}
              </select>
            </div>
            <label
              htmlFor="design-layout-css-override"
              style={{ display: "block", marginBottom: 4 }}
            >
              {DESIGN_MSG.LAYOUT_CSS_OVERRIDE}
            </label>
            <p style={{ color: catalogColors.muted, fontSize: "0.85rem" }}>
              {DESIGN_MSG.LAYOUT_CSS_OVERRIDE_HINT}
            </p>
            <textarea
              id="design-layout-css-override"
              data-testid="design-layout-css-override"
              aria-label={DESIGN_MSG.LAYOUT_CSS_OVERRIDE}
              style={{
                ...inputStyle,
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                fontSize: "0.85rem",
                minHeight: "110px",
                resize: "vertical",
                whiteSpace: "pre",
              }}
              value={layout.cssOverride}
              disabled={disabled}
              spellCheck={false}
              onChange={(e) =>
                patchLayout((current) => ({
                  ...current,
                  cssOverride: e.target.value,
                }))
              }
            />
            <PageTemplateStylePreviewPanel
              theme={layout.theme}
              themeCssFilePath={
                themes.find((option) => option.name === layout.theme)
                  ?.cssFilePath
              }
              cssOverride={layout.cssOverride}
              regions={flatRegions.map((row) => ({
                regionId: row.region.regionId,
                cssClass: row.region.cssClass,
                depth: row.depth,
              }))}
              viewport={previewViewport}
              onViewportChange={setPreviewViewport}
              customWidth={previewCustomWidth}
              onCustomWidthChange={setPreviewCustomWidth}
              themePreviewEnabled={themePreviewEnabled}
              onThemePreviewToggle={setThemePreviewEnabled}
            />
          </section>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "16px",
              alignItems: "start",
              marginBottom: "18px",
            }}
          >
            <section data-testid="design-layout-canvas">
              <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_CANVAS}</h3>
              <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
                {DESIGN_MSG.LAYOUT_CANVAS_HINT}
              </p>
              <div data-testid="design-layout-canvas-root">
                {layout.rootRegion.children
                  .filter(
                    (child): child is Extract<typeof child, { kind: "region" }> =>
                      child.kind === "region",
                  )
                  .map((child) => renderCanvasRegion(child.region, 0))}
              </div>
            </section>

            <section data-testid="design-layout-regions">
            <h3 style={{ fontSize: "1rem" }}>{DESIGN_MSG.LAYOUT_REGIONS}</h3>
            <p style={{ color: catalogColors.muted, fontSize: "0.9rem" }}>
              {DESIGN_MSG.LAYOUT_REGIONS_HINT}
            </p>
            {widgetOptions.length === 0 ? (
              <div
                data-testid="design-layout-widget-catalog-empty"
                style={{ color: catalogColors.muted, fontSize: "0.85rem" }}
              >
                {DESIGN_MSG.LAYOUT_WIDGET_CATALOG_EMPTY}
              </div>
            ) : null}

            {flatRegions.map((row, regionIndex) => {
              const region = row.region;
              const widgets = widgetsForRegion(layout, region.regionId);
              const regionErrors = issuesForRegionPath(issues, row.path);
              const selectedWidget =
                selectedWidgetByRegion[region.regionId] || "";
              const regionSel = regionCanvasSelection(region.regionId);
              const regionSelected = canvasSelectionsEqual(
                selectedCanvas,
                regionSel,
              );
              const regionHovered = canvasSelectionsEqual(
                hoveredCanvas,
                regionSel,
              );
              return (
                <div
                  key={row.path.join("-")}
                  data-testid={`design-layout-region-${regionIndex}`}
                  data-selected={regionSelected || undefined}
                  data-hovered={regionHovered || undefined}
                  style={{
                    ...cardStyle,
                    marginLeft: `${row.depth * 16}px`,
                    outline: regionSelected
                      ? `2px solid ${catalogColors.accent}`
                      : regionHovered
                        ? `2px dashed ${catalogColors.accent}`
                        : "none",
                    outlineOffset: "1px",
                  }}
                  onMouseEnter={() => hoverCanvas(regionSel)}
                  onMouseLeave={() => hoverCanvas(null)}
                  onFocus={() => hoverCanvas(regionSel)}
                >
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      gap: 8,
                      flexWrap: "wrap",
                    }}
                  >
                    <span style={{ fontWeight: 600 }}>
                      {DESIGN_MSG.LAYOUT_REGION_ID}
                    </span>
                    <button
                      type="button"
                      data-testid={`design-layout-region-select-${regionIndex}`}
                      aria-pressed={regionSelected}
                      onClick={() => selectCanvas(regionSel)}
                      style={{
                        background: "transparent",
                        border: "none",
                        padding: 0,
                        font: "inherit",
                        cursor: "pointer",
                      }}
                    >
                      <code data-testid={`design-layout-region-id-${regionIndex}`}>
                        {region.regionId}
                      </code>
                    </button>
                  </div>
                  {regionErrors.length > 0 ? (
                    <div
                      role="alert"
                      data-testid={`design-layout-region-error-${regionIndex}`}
                      style={{ color: catalogColors.error, marginTop: 6 }}
                    >
                      {regionErrors.join(" ")}
                    </div>
                  ) : null}

                  <div style={{ marginTop: 8, maxWidth: 420 }}>
                    <label
                      htmlFor={`design-layout-region-cssclass-${regionIndex}`}
                      style={{ display: "block", marginBottom: 4 }}
                    >
                      {DESIGN_MSG.LAYOUT_REGION_CSS_CLASS}
                    </label>
                    <input
                      id={`design-layout-region-cssclass-${regionIndex}`}
                      data-testid={`design-layout-region-cssclass-${regionIndex}`}
                      style={inputStyle}
                      value={region.cssClass}
                      disabled={disabled}
                      onChange={(e) =>
                        patchLayout((current) =>
                          updateRegionCssClass(
                            current,
                            row.path,
                            e.target.value,
                          ),
                        )
                      }
                    />
                  </div>

                  <div style={{ marginTop: 10, display: "flex", gap: 8 }}>
                    <ActionButton
                      testId={`design-layout-region-add-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_ADD_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled}
                      onClick={() =>
                        patchLayout((current) =>
                          addChildRegion(current, row.path),
                        )
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_ADD}
                    </ActionButton>
                    <ActionButton
                      testId={`design-layout-region-remove-${regionIndex}`}
                      ariaLabel={DESIGN_MSG.LAYOUT_REGION_REMOVE_ARIA.replace(
                        "{0}",
                        region.regionId,
                      )}
                      disabled={disabled || !canRemoveRegion(layout, row.path)}
                      danger
                      onClick={() =>
                        patchLayout((current) => removeRegion(current, row.path))
                      }
                    >
                      {DESIGN_MSG.LAYOUT_REGION_REMOVE}
                    </ActionButton>
                  </div>

                  <div style={{ marginTop: 12 }}>
                    <div
                      style={{
                        fontSize: "0.9rem",
                        fontWeight: 600,
                        color: catalogColors.muted,
                      }}
                    >
                      {DESIGN_MSG.LAYOUT_WIDGETS}
                    </div>
                    {widgets.length === 0 ? (
                      <div
                        data-testid={`design-layout-widgets-empty-${regionIndex}`}
                        style={{ color: catalogColors.empty, fontSize: "0.85rem" }}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGETS_EMPTY}
                      </div>
                    ) : null}
                    {widgets.map((widget, widgetIndex) => {
                      const widgetErrors = issuesForWidget(
                        issues,
                        row.path,
                        widgetIndex,
                      );
                      const defOptions = widgetOptions.map((option) => option);
                      const hasCurrentOption = defOptions.some(
                        (option) => option.id === widget.definitionId,
                      );
                      const widgetSel = widgetCanvasSelection(
                        region.regionId,
                        widgetIndex,
                        widget.id ? widget.id : undefined,
                      );
                      const widgetSelected = canvasSelectionsEqual(
                        selectedCanvas,
                        widgetSel,
                      );
                      const widgetHovered = canvasSelectionsEqual(
                        hoveredCanvas,
                        widgetSel,
                      );
                      return (
                        <div
                          key={`${widget.id || "new"}-${widgetIndex}`}
                          data-testid={`design-layout-widget-${regionIndex}-${widgetIndex}`}
                          data-selected={widgetSelected || undefined}
                          data-hovered={widgetHovered || undefined}
                          style={{
                            ...widgetCardStyle,
                            background: widgetSelected ? "#ebf4ff" : "#fff",
                            outline: widgetSelected
                              ? `2px solid ${catalogColors.accent}`
                              : widgetHovered
                                ? `2px dashed ${catalogColors.accent}`
                                : "none",
                            outlineOffset: "1px",
                          }}
                          onMouseEnter={() => hoverCanvas(widgetSel)}
                          onMouseLeave={() => hoverCanvas(regionSel)}
                          onFocus={(e) => {
                            // Keep the containing region card from
                            // overwriting widget focus hover (focus bubbles).
                            e.stopPropagation();
                            hoverCanvas(widgetSel);
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              justifyContent: "space-between",
                              alignItems: "center",
                              gap: 8,
                              flexWrap: "wrap",
                            }}
                          >
                            <button
                              type="button"
                              data-testid={`design-layout-widget-select-${regionIndex}-${widgetIndex}`}
                              aria-pressed={widgetSelected}
                              onClick={() => selectCanvas(widgetSel)}
                              style={{
                                background: "transparent",
                                border: "none",
                                padding: 0,
                                font: "inherit",
                                cursor: "pointer",
                                textAlign: "left",
                              }}
                            >
                              <code
                                data-testid={`design-layout-widget-def-label-${regionIndex}-${widgetIndex}`}
                              >
                                {widget.definitionId || "(none)"}
                                {widget.id ? ` · ${widget.id}` : ""}
                              </code>
                            </button>
                            <div style={{ display: "flex", gap: 6 }}>
                              <ActionButton
                                testId={`design-layout-widget-up-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_MOVE_UP_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={disabled || widgetIndex === 0}
                                onClick={() =>
                                  patchLayout((current) =>
                                    moveWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      -1,
                                    ),
                                  )
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_MOVE_UP}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-down-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_MOVE_DOWN_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                )}
                                disabled={
                                  disabled ||
                                  widgetIndex === widgets.length - 1
                                }
                                onClick={() =>
                                  patchLayout((current) =>
                                    moveWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      1,
                                    ),
                                  )
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_MOVE_DOWN}
                              </ActionButton>
                              <ActionButton
                                testId={`design-layout-widget-remove-${regionIndex}-${widgetIndex}`}
                                ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_REMOVE_ARIA.replace(
                                  "{0}",
                                  widget.name || widget.definitionId || "widget",
                                ).replace("{1}", region.regionId)}
                                disabled={disabled}
                                danger
                                onClick={() =>
                                  patchLayout((current) =>
                                    removeWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                    ),
                                  )
                                }
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_REMOVE}
                              </ActionButton>
                            </div>
                          </div>
                          {widgetErrors.length > 0 ? (
                            <div
                              role="alert"
                              data-testid={`design-layout-widget-error-${regionIndex}-${widgetIndex}`}
                              style={{
                                color: catalogColors.error,
                                marginTop: 6,
                              }}
                            >
                              {widgetErrors.join(" ")}
                            </div>
                          ) : null}

                          <div
                            style={{
                              display: "grid",
                              gridTemplateColumns:
                                "repeat(auto-fit, minmax(220px, 1fr))",
                              gap: "10px",
                              marginTop: 10,
                            }}
                          >
                            <div>
                              <label
                                htmlFor={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_DEFINITION}
                              </label>
                              <select
                                id={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-def-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.definitionId}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        definitionId: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              >
                                {!hasCurrentOption && widget.definitionId ? (
                                  <option value={widget.definitionId}>
                                    {`${DESIGN_MSG.LAYOUT_WIDGET_CURRENT} (${widget.definitionId})`}
                                  </option>
                                ) : null}
                                {defOptions.map((option) => (
                                  <option key={option.id} value={option.id}>
                                    {`${option.label || option.name} (${option.id})`}
                                  </option>
                                ))}
                              </select>
                            </div>
                            <div>
                              <label
                                htmlFor={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_NAME}
                              </label>
                              <input
                                id={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-name-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.name}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        name: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              />
                            </div>
                            <div>
                              <label
                                htmlFor={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                style={{
                                  display: "block",
                                  marginBottom: 4,
                                  fontSize: "0.85rem",
                                }}
                              >
                                {DESIGN_MSG.LAYOUT_WIDGET_DESCRIPTION}
                              </label>
                              <input
                                id={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                data-testid={`design-layout-widget-desc-${regionIndex}-${widgetIndex}`}
                                style={inputStyle}
                                value={widget.description}
                                disabled={disabled}
                                onChange={(e) =>
                                  patchLayout((current) =>
                                    updateWidget(
                                      current,
                                      region.regionId,
                                      widgetIndex,
                                      (currentWidget) => ({
                                        ...currentWidget,
                                        description: e.target.value,
                                      }),
                                    ),
                                  )
                                }
                              />
                            </div>
                          </div>

                          <div style={{ marginTop: 8 }}>
                            <div
                              style={{
                                fontSize: "0.85rem",
                                fontWeight: 600,
                                color: catalogColors.muted,
                              }}
                            >
                              {DESIGN_MSG.LAYOUT_WIDGET_CONFIG}
                            </div>
                            {renderPropertyList(
                              region.regionId,
                              regionIndex,
                              widgetIndex,
                              widget,
                              "properties",
                              DESIGN_MSG.LAYOUT_WIDGET_PROPERTIES,
                              "prop",
                            )}
                            {renderPropertyList(
                              region.regionId,
                              regionIndex,
                              widgetIndex,
                              widget,
                              "cssProperties",
                              DESIGN_MSG.LAYOUT_WIDGET_CSS_PROPERTIES,
                              "cssprop",
                            )}
                          </div>
                        </div>
                      );
                    })}

                    <div
                      style={{
                        marginTop: 10,
                        display: "flex",
                        gap: 8,
                        flexWrap: "wrap",
                        alignItems: "center",
                      }}
                    >
                      <label
                        htmlFor={`design-layout-add-widget-select-${regionIndex}`}
                        style={{ fontSize: "0.85rem" }}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGET_DEFINITION}
                      </label>
                      <select
                        id={`design-layout-add-widget-select-${regionIndex}`}
                        data-testid={`design-layout-add-widget-select-${regionIndex}`}
                        style={{ ...inputStyle, width: "auto", minWidth: 220 }}
                        value={selectedWidget}
                        disabled={disabled}
                        onChange={(e) =>
                          setSelectedWidgetByRegion((prev) => ({
                            ...prev,
                            [region.regionId]: e.target.value,
                          }))
                        }
                      >
                        <option value="">{DESIGN_MSG.LAYOUT_WIDGET_CHOOSE}</option>
                        {widgetOptions.map((option) => (
                          <option key={option.id} value={option.id}>
                            {`${option.label || option.name} (${option.id})`}
                          </option>
                        ))}
                      </select>
                      <ActionButton
                        testId={`design-layout-add-widget-${regionIndex}`}
                        ariaLabel={DESIGN_MSG.LAYOUT_WIDGET_ADD_ARIA.replace(
                          "{0}",
                          region.regionId,
                        )}
                        disabled={disabled || !selectedWidget}
                        onClick={() => handleAddWidget(region.regionId)}
                      >
                        {DESIGN_MSG.LAYOUT_WIDGET_ADD}
                      </ActionButton>
                    </div>
                  </div>
                </div>
              );
            })}
            </section>
          </div>

          <div style={{ display: "flex", gap: 8 }}>
            <ActionButton
              testId="design-layout-undo"
              ariaLabel={DESIGN_MSG.LAYOUT_UNDO_ARIA}
              disabled={
                disabled || !history || !canUndoLayoutHistory(history)
              }
              onClick={handleUndo}
            >
              {DESIGN_MSG.LAYOUT_UNDO}
            </ActionButton>
            <ActionButton
              testId="design-layout-redo"
              ariaLabel={DESIGN_MSG.LAYOUT_REDO_ARIA}
              disabled={
                disabled || !history || !canRedoLayoutHistory(history)
              }
              onClick={handleRedo}
            >
              {DESIGN_MSG.LAYOUT_REDO}
            </ActionButton>
            <button
              type="button"
              data-testid="design-layout-save"
              aria-label={DESIGN_MSG.EDITOR_SAVE}
              disabled={disabled || !dirty}
              onClick={() => void handleSave()}
              style={{
                padding: "8px 16px",
                background: dirty ? catalogColors.accent : catalogColors.disabled,
                color: "#fff",
                border: "none",
                borderRadius: "4px",
                cursor:
                  disabled || !dirty ? "not-allowed" : "pointer",
                font: "inherit",
              }}
            >
              {DESIGN_MSG.EDITOR_SAVE}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
