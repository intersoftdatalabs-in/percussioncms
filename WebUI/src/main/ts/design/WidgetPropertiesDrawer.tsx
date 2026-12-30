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

import React, { useEffect, useRef } from "react";
import type {
  LayoutPropertyRow,
  LayoutWidgetItem,
  LayoutWidgetOption,
  PageTemplateLayout,
} from "../api/design/types";
import { catalogColors } from "../developer/catalogStyles";
import {
  captureFocusRestorer,
  focusFirstFocusable,
  handleFocusTrapKeyDown,
} from "../visualCanvas";
import { widgetOptionLabel } from "./layoutDragDrop";
import { DESIGN_MSG } from "./messages";
import {
  addWidgetProperty,
  removeWidgetProperty,
  updateWidget,
  updateWidgetProperty,
  type WidgetPropertyListName,
} from "./pageTemplateLayoutModel";

export interface WidgetPropertiesDrawerProps {
  regionId: string;
  widgetIndex: number;
  widget: LayoutWidgetItem;
  widgetOptions: readonly LayoutWidgetOption[];
  /** Validation messages for this widget (issuesForWidget). */
  errors: readonly string[];
  disabled: boolean;
  /**
   * Consulted once on mount: return true when the editor itself is
   * restoring focus to a widget control for the mutation that opened
   * this drawer (#9572 duplicate). The drawer then skips its initial
   * focus grab, or the two restores race (the drawer may mount in a
   * later commit than the editor's restore) and focus lands
   * nondeterministically. The opener is still captured so closing the
   * drawer restores focus normally. A callback (not a boolean prop) so
   * the editor's pending-restore signal is consumed at mount time,
   * whenever that commit lands.
   */
  shouldSuppressInitialFocus?: () => boolean;
  onClose: () => void;
  onPatch: (
    updater: (current: PageTemplateLayout) => PageTemplateLayout,
  ) => void;
}

const inputStyle: React.CSSProperties = {
  padding: "7px",
  border: `1px solid ${catalogColors.softBorder}`,
  borderRadius: "4px",
  font: "inherit",
  width: "100%",
  boxSizing: "border-box",
};

const sectionLabelStyle: React.CSSProperties = {
  fontSize: "0.8rem",
  fontWeight: 600,
  color: catalogColors.muted,
  marginTop: 10,
};

/**
 * Contextual widget configuration & properties drawer for the CM1
 * page-template layout editor (Spec 998 T008 / FR-003, #8964). Shown when a
 * widget is clicked on the canvas; edits flow through the same
 * {@code pageTemplateLayoutModel} helpers and validation as the region tree.
 */
export function WidgetPropertiesDrawer({
  regionId,
  widgetIndex,
  widget,
  widgetOptions,
  errors,
  disabled,
  shouldSuppressInitialFocus,
  onClose,
  onPatch,
}: WidgetPropertiesDrawerProps): React.ReactElement {
  const drawerRef = useRef<HTMLElement | null>(null);
  const restoreFocusRef = useRef<(() => boolean) | null>(null);
  // Capture the opener before moving focus into the drawer and restore it
  // when the drawer closes (#9069, shared visualCanvas focus helpers).
  useEffect(() => {
    restoreFocusRef.current = captureFocusRestorer(document);
    if (shouldSuppressInitialFocus?.() !== true) {
      focusFirstFocusable(drawerRef.current);
    }
    return () => {
      const restore = restoreFocusRef.current;
      restoreFocusRef.current = null;
      if (!restore) return;
      // Only restore when focus is still inside (or already lost from)
      // the drawer: an editor-side focus restore for a widget mutation
      // (#9572 remove/move) may have legitimately moved focus elsewhere
      // before this unmount, and yanking it back to the opener would
      // undo that restore. Closing via the drawer Close button keeps
      // focus inside, so the #9069 opener restore still applies.
      const active = document.activeElement;
      const drawer = drawerRef.current;
      if (
        active == null ||
        active === document.body ||
        (drawer != null && drawer.contains(active))
      ) {
        restore();
      }
    };
  }, []);
  const option = widgetOptions.find(
    (candidate) => candidate.id === widget.definitionId,
  );
  const hasCurrentOption =
    Boolean(widget.definitionId) &&
    widgetOptions.some((candidate) => candidate.id === widget.definitionId);
  const bindingNames = [
    ...widget.properties.map((row) => row.name.trim()),
    ...widget.cssProperties.map((row) => row.name.trim()),
  ].filter((name) => name.length > 0);
  const widgetLabel = widget.name || widget.definitionId || "widget";

  function renderPropertyList(
    list: WidgetPropertyListName,
    heading: string,
    testIdPrefix: string,
  ): React.ReactElement {
    const rows: LayoutPropertyRow[] = widget[list];
    return (
      <div style={{ marginTop: 10 }}>
        <div style={{ fontSize: "0.85rem", color: catalogColors.muted }}>
          {heading}
        </div>
        {rows.map((row, propIndex) => (
          <div
            key={`${testIdPrefix}-${propIndex}`}
            data-testid={`${testIdPrefix}-row-${propIndex}`}
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 1fr auto",
              gap: "8px",
              marginTop: "6px",
              alignItems: "center",
            }}
          >
            <input
              data-testid={`${testIdPrefix}-name-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_NAME}
              style={inputStyle}
              value={row.name}
              disabled={disabled}
              onChange={(event) =>
                onPatch((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { name: event.target.value },
                  ),
                )
              }
            />
            <input
              data-testid={`${testIdPrefix}-value-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              placeholder={DESIGN_MSG.LAYOUT_PROPERTY_VALUE}
              style={{ ...inputStyle, fontFamily: "monospace" }}
              value={row.valueJson}
              disabled={disabled}
              onChange={(event) =>
                onPatch((current) =>
                  updateWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                    { valueJson: event.target.value },
                  ),
                )
              }
            />
            <button
              type="button"
              data-testid={`${testIdPrefix}-remove-${propIndex}`}
              aria-label={DESIGN_MSG.LAYOUT_PROPERTY_REMOVE_ARIA.replace(
                "{0}",
                row.name || String(propIndex),
              )}
              disabled={disabled}
              onClick={() =>
                onPatch((current) =>
                  removeWidgetProperty(
                    current,
                    regionId,
                    widgetIndex,
                    list,
                    propIndex,
                  ),
                )
              }
              style={{
                padding: "4px 8px",
                border: `1px solid ${catalogColors.error}`,
                borderRadius: 4,
                background: "transparent",
                color: catalogColors.error,
                cursor: disabled ? "not-allowed" : "pointer",
                font: "inherit",
                opacity: disabled ? 0.6 : 1,
              }}
            >
              {DESIGN_MSG.EDITOR_BINDING_REMOVE}
            </button>
          </div>
        ))}
        <button
          type="button"
          data-testid={`${testIdPrefix}-add`}
          disabled={disabled}
          onClick={() =>
            onPatch((current) =>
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
            opacity: disabled ? 0.6 : 1,
          }}
        >
          {DESIGN_MSG.LAYOUT_PROPERTY_ADD}
        </button>
      </div>
    );
  }

  return (
    <aside
      ref={drawerRef}
      data-testid="design-layout-drawer"
      role="complementary"
      aria-label={`${DESIGN_MSG.LAYOUT_DRAWER_TITLE}: ${widgetLabel}`}
      onKeyDown={(event) => {
        handleFocusTrapKeyDown(event, drawerRef.current);
      }}
      style={{
        border: `1px solid ${catalogColors.softBorder}`,
        borderRadius: 6,
        padding: 12,
        marginTop: 12,
        background: "#fff",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          gap: 8,
        }}
      >
        <h3 style={{ margin: 0, fontSize: "1rem" }}>
          {DESIGN_MSG.LAYOUT_DRAWER_TITLE}
        </h3>
        <button
          type="button"
          data-testid="design-layout-drawer-close"
          aria-label={DESIGN_MSG.LAYOUT_DRAWER_CLOSE_ARIA}
          onClick={onClose}
          style={{
            padding: "4px 8px",
            border: `1px solid ${catalogColors.softBorder}`,
            borderRadius: 4,
            background: "transparent",
            color: catalogColors.text,
            cursor: "pointer",
            font: "inherit",
          }}
        >
          {DESIGN_MSG.LAYOUT_DRAWER_CLOSE}
        </button>
      </div>

      {errors.length > 0 ? (
        <div
          role="alert"
          data-testid="design-layout-drawer-error"
          style={{ color: catalogColors.error, marginTop: 8 }}
        >
          {errors.join(" ")}
        </div>
      ) : null}

      <div style={{ marginTop: 10 }}>
        <label
          htmlFor="design-layout-drawer-def"
          style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
        >
          {DESIGN_MSG.LAYOUT_WIDGET_DEFINITION}
        </label>
        <select
          id="design-layout-drawer-def"
          data-testid="design-layout-drawer-def"
          style={inputStyle}
          value={widget.definitionId}
          disabled={disabled}
          onChange={(event) =>
            onPatch((current) =>
              updateWidget(current, regionId, widgetIndex, (currentWidget) => ({
                ...currentWidget,
                definitionId: event.target.value,
              })),
            )
          }
        >
          {!hasCurrentOption && widget.definitionId ? (
            <option value={widget.definitionId}>
              {`${DESIGN_MSG.LAYOUT_WIDGET_CURRENT} (${widget.definitionId})`}
            </option>
          ) : null}
          {widgetOptions.map((candidate) => (
            <option key={candidate.id} value={candidate.id}>
              {`${widgetOptionLabel(candidate)} (${candidate.id})`}
            </option>
          ))}
        </select>
      </div>

      <div style={{ marginTop: 10 }}>
        <label
          htmlFor="design-layout-drawer-name"
          style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
        >
          {DESIGN_MSG.LAYOUT_WIDGET_NAME}
        </label>
        <input
          id="design-layout-drawer-name"
          data-testid="design-layout-drawer-name"
          style={inputStyle}
          value={widget.name}
          disabled={disabled}
          onChange={(event) =>
            onPatch((current) =>
              updateWidget(current, regionId, widgetIndex, (currentWidget) => ({
                ...currentWidget,
                name: event.target.value,
              })),
            )
          }
        />
      </div>

      <div style={{ marginTop: 10 }}>
        <label
          htmlFor="design-layout-drawer-desc"
          style={{ display: "block", marginBottom: 4, fontSize: "0.85rem" }}
        >
          {DESIGN_MSG.LAYOUT_WIDGET_DESCRIPTION}
        </label>
        <input
          id="design-layout-drawer-desc"
          data-testid="design-layout-drawer-desc"
          style={inputStyle}
          value={widget.description}
          disabled={disabled}
          onChange={(event) =>
            onPatch((current) =>
              updateWidget(current, regionId, widgetIndex, (currentWidget) => ({
                ...currentWidget,
                description: event.target.value,
              })),
            )
          }
        />
      </div>

      <div style={sectionLabelStyle}>
        {DESIGN_MSG.LAYOUT_DRAWER_DISPLAY_OPTIONS}
      </div>
      <dl
        data-testid="design-layout-drawer-display"
        style={{
          display: "grid",
          gridTemplateColumns: "auto 1fr",
          gap: "4px 10px",
          margin: "6px 0 0",
          fontSize: "0.85rem",
        }}
      >
        <dt style={{ color: catalogColors.muted }}>
          {DESIGN_MSG.LAYOUT_DRAWER_WIDGET_ID}
        </dt>
        <dd
          data-testid="design-layout-drawer-widget-id"
          style={{ margin: 0 }}
        >
          {widget.id || "—"}
        </dd>
        <dt style={{ color: catalogColors.muted }}>
          {DESIGN_MSG.LAYOUT_DRAWER_TYPE}
        </dt>
        <dd data-testid="design-layout-drawer-type" style={{ margin: 0 }}>
          {option?.type || "—"}
        </dd>
        <dt style={{ color: catalogColors.muted }}>
          {DESIGN_MSG.LAYOUT_DRAWER_REGION}
        </dt>
        <dd data-testid="design-layout-drawer-region" style={{ margin: 0 }}>
          {regionId}
        </dd>
        <dt style={{ color: catalogColors.muted }}>
          {DESIGN_MSG.LAYOUT_DRAWER_POSITION}
        </dt>
        <dd data-testid="design-layout-drawer-position" style={{ margin: 0 }}>
          {widgetIndex + 1}
        </dd>
      </dl>

      <div style={sectionLabelStyle}>
        {DESIGN_MSG.LAYOUT_DRAWER_BINDINGS}
      </div>
      <div
        data-testid="design-layout-drawer-bindings"
        style={{ fontSize: "0.85rem", marginTop: 4 }}
      >
        <div style={{ color: catalogColors.muted }}>
          {DESIGN_MSG.LAYOUT_DRAWER_EDITABLE_BINDINGS}
        </div>
        {bindingNames.length === 0 ? (
          <div data-testid="design-layout-drawer-bindings-empty">
            {DESIGN_MSG.LAYOUT_DRAWER_NO_BINDINGS}
          </div>
        ) : (
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {bindingNames.map((name, index) => (
              <li key={`${name}-${index}`}>{name}</li>
            ))}
          </ul>
        )}
      </div>

      {renderPropertyList(
        "properties",
        DESIGN_MSG.LAYOUT_WIDGET_PROPERTIES,
        "design-layout-drawer-prop",
      )}
      {renderPropertyList(
        "cssProperties",
        DESIGN_MSG.LAYOUT_WIDGET_CSS_PROPERTIES,
        "design-layout-drawer-cssprop",
      )}

      {disabled ? (
        <div
          data-testid="design-layout-drawer-readonly"
          style={{ color: catalogColors.muted, fontSize: "0.85rem", marginTop: 10 }}
        >
          {DESIGN_MSG.LAYOUT_DRAWER_READONLY}
        </div>
      ) : null}
    </aside>
  );
}
