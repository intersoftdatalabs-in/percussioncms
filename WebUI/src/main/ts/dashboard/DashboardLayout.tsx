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
 * Two-column dashboard layout component.
 *
 * <p>Renders dashboard widgets in a responsive two-column grid using native
 * CSS Grid. Each column is a flex container that stacks widgets vertically.</p>
 *
 * <p>Note: Drag-and-drop can be added later via react-grid-layout or similar.</p>
 */

import React, { useState } from "react";
import { message, MSG } from "../i18n/message";
import { styles } from "./dashboard.styles";

export interface WidgetPosition {
  column: "left" | "right";
  order: number;
}

export interface DashboardWidget {
  id: string;
  name: string;
  component: React.ComponentType<any>;
  props?: Record<string, unknown>;
  position: WidgetPosition;
}

export interface DashboardLayoutProps {
  widgets: DashboardWidget[];
  onRemoveGadget?: (gadgetId: string) => void;
  onSettingsGadget?: (gadgetId: string) => void;
}

interface GadgetTileProps {
  widget: DashboardWidget;
  onRemoveGadget?: (gadgetId: string) => void;
  onSettingsGadget?: (gadgetId: string) => void;
}

/**
 * Single gadget tile with the classic gadget menu (Edit Settings / Delete).
 * The menu restores the legacy dashboard parity where every migrated gadget
 * exposed its settings (site selection, gadget defaults) next to delete.
 */
const GadgetTile: React.FC<GadgetTileProps> = ({ widget, onRemoveGadget, onSettingsGadget }) => {
  const [menuOpen, setMenuOpen] = useState(false);
  const showMenuButton = Boolean(onRemoveGadget || onSettingsGadget);

  return (
    <div
      data-testid={`gadget-tile-${widget.id}`}
      style={{
        position: "relative",
        marginBottom: "16px",
      }}
    >
      {/* Gadget component */}
      <widget.component {...(widget.props || {})} />

      {/* Gadget menu */}
      {showMenuButton && (
        <div style={{ position: "absolute", top: "8px", right: "8px", zIndex: 10 }}>
          <button
            type="button"
            data-testid={`gadget-menu-${widget.id}`}
            onClick={() => setMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            title={message(MSG.GADGET_MENU_TITLE)}
            aria-label={`${message(MSG.GADGET_MENU_TITLE)} — ${widget.name}`}
            style={{
              backgroundColor: "#616161",
              color: "white",
              border: "none",
              borderRadius: "50%",
              width: "28px",
              height: "28px",
              padding: "0",
              cursor: "pointer",
              fontSize: "1em",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            ⋮
          </button>
          {menuOpen && (
            <div
              role="menu"
              data-testid={`gadget-menu-popup-${widget.id}`}
              style={{
                position: "absolute",
                top: "32px",
                right: 0,
                minWidth: "160px",
                backgroundColor: "white",
                border: "1px solid #e0e0e0",
                borderRadius: "4px",
                boxShadow: "0 4px 12px rgba(0, 0, 0, 0.15)",
                padding: "4px 0",
              }}
            >
              {onSettingsGadget && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`gadget-settings-${widget.id}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onSettingsGadget(widget.id);
                  }}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    padding: "8px 16px",
                    cursor: "pointer",
                    fontSize: "0.9em",
                    color: "#333",
                  }}
                >
                  {message(MSG.GADGET_SETTINGS_TITLE)}
                </button>
              )}
              {onRemoveGadget && (
                <button
                  type="button"
                  role="menuitem"
                  data-testid={`gadget-remove-${widget.id}`}
                  onClick={() => {
                    setMenuOpen(false);
                    onRemoveGadget(widget.id);
                  }}
                  title={message(MSG.GADGET_REMOVE_TITLE)}
                  aria-label={`${message(MSG.GADGET_REMOVE_TITLE)} — ${widget.name}`}
                  style={{
                    display: "block",
                    width: "100%",
                    textAlign: "left",
                    background: "none",
                    border: "none",
                    padding: "8px 16px",
                    cursor: "pointer",
                    fontSize: "0.9em",
                    color: "#c62828",
                  }}
                >
                  {message(MSG.GADGET_REMOVE_TITLE)}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export const DashboardLayout: React.FC<DashboardLayoutProps> = ({
  widgets,
  onRemoveGadget,
  onSettingsGadget,
}) => {
  // Separate widgets by column
  const leftWidgets = widgets
    .filter((w) => w.position.column === "left")
    .sort((a, b) => a.position.order - b.position.order);

  const rightWidgets = widgets
    .filter((w) => w.position.column === "right")
    .sort((a, b) => a.position.order - b.position.order);

  return (
    <div style={styles.container}>
      <div style={styles.column}>
        {leftWidgets.map((widget) => (
          <GadgetTile
            key={widget.id}
            widget={widget}
            onRemoveGadget={onRemoveGadget}
            onSettingsGadget={onSettingsGadget}
          />
        ))}
      </div>
      <div style={styles.column}>
        {rightWidgets.map((widget) => (
          <GadgetTile
            key={widget.id}
            widget={widget}
            onRemoveGadget={onRemoveGadget}
            onSettingsGadget={onSettingsGadget}
          />
        ))}
      </div>
    </div>
  );
};
